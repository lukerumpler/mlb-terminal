import { beforeEach, describe, expect, it, vi } from "vitest";

// Step 1 end to end: the REAL route and the REAL (stub) query module. Only the
// database layer is faked. Until the warehouse schema is reconciled, every view
// must answer controlled JSON 503 `warehouse-schema-unavailable`, never data,
// never a 500, never HTML.
const getDb = vi.fn();
vi.mock("../db.ts", () => ({ getDb: () => getDb() }));

// @ts-expect-error JavaScript handler has no separate declaration file.
import handler from "./mlb-warehouse.js";
import {
  WarehouseSchemaUnavailableError,
  createMlbWarehouseQueries,
  isWarehouseSchemaUnavailable,
} from "../mlb-warehouse/queries.ts";

let nextIp = 0;
function call(query: Record<string, unknown>, method = "GET") {
  const res: any = {
    status: vi.fn().mockReturnThis(),
    end: vi.fn(),
    json: vi.fn().mockReturnThis(),
    setHeader: vi.fn(),
  };
  const headers = {
    "x-forwarded-for": `192.0.2.${++nextIp % 250}-s1-${nextIp}`,
  };
  return handler({ method, query, headers }, res).then(() => res);
}
const body = (res: any) => res.json.mock.calls[0][0];
const code = (res: any) => res.status.mock.calls[0][0];

const VALID_REQUESTS: Array<[string, Record<string, string>]> = [
  ["status", { view: "status", season: "2026" }],
  ["arsenal", { view: "arsenal", player: "476454", season: "2026" }],
  ["pitches", { view: "pitches", player: "476454", season: "2026" }],
  ["game", { view: "game", game: "631220" }],
  ["team-games", { view: "team-games", team: "147", season: "2026" }],
];

beforeEach(() => {
  vi.clearAllMocks();
  getDb.mockResolvedValue({});
});

describe("Step 1: route without a reconciled schema", () => {
  it.each(VALID_REQUESTS)(
    "%s answers 503 warehouse-schema-unavailable as JSON",
    async (_name, query) => {
      const res = await call(query);
      expect(code(res)).toBe(503);
      expect(body(res)).toMatchObject({
        available: false,
        reason: "warehouse-schema-unavailable",
      });
      expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    }
  );

  it("does not log an expected unavailable state as an error", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await call({ view: "status", season: "2026" });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("still answers 400 for a bad view or bad input before the database", async () => {
    for (const query of [
      { view: "bogus" },
      { view: "arsenal", season: "2026" },
    ]) {
      const res = await call(query);
      expect(code(res)).toBe(400);
      expect(body(res)).toHaveProperty("error");
    }
    expect(getDb).not.toHaveBeenCalled();
  });

  it("keeps database-not-configured distinct from schema-unavailable", async () => {
    getDb.mockResolvedValue(null);
    const res = await call({ view: "status", season: "2026" });
    expect(code(res)).toBe(503);
    expect(body(res).reason).toBe("database-not-configured");
  });

  it("never returns an unknown game as 404 while the schema is missing", async () => {
    const res = await call({ view: "game", game: "1" });
    expect(code(res)).toBe(503);
  });
});

describe("Step 1: stub query module contract", () => {
  it("every method rejects with the typed, code-tagged error", async () => {
    const q = createMlbWarehouseQueries();
    const calls = [
      q.getIngestionStatus(2026),
      q.getPlayerArsenal(1, 2026),
      q.getPlayerPitches(1, 2026, {}),
      q.getGame(1),
      q.getGamePitches(1, {}),
      q.getTeamGames(1, 2026, 10),
    ];
    for (const p of calls) {
      await expect(p).rejects.toBeInstanceOf(WarehouseSchemaUnavailableError);
      await expect(p).rejects.toMatchObject({
        code: "WAREHOUSE_SCHEMA_UNAVAILABLE",
      });
    }
  });

  it("detection works on the code alone and ignores ordinary errors", () => {
    expect(
      isWarehouseSchemaUnavailable(new WarehouseSchemaUnavailableError())
    ).toBe(true);
    expect(
      isWarehouseSchemaUnavailable({ code: "WAREHOUSE_SCHEMA_UNAVAILABLE" })
    ).toBe(true);
    expect(
      isWarehouseSchemaUnavailable(new Error("Table x doesn't exist"))
    ).toBe(false);
    expect(isWarehouseSchemaUnavailable(null)).toBe(false);
    expect(isWarehouseSchemaUnavailable("WAREHOUSE_SCHEMA_UNAVAILABLE")).toBe(
      false
    );
  });
});
