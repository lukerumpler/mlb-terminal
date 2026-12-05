import { describe, expect, it } from "vitest";
import {
  canRunWarehouseIngestion,
  clampWarehousePage,
  clampWarehousePageSize,
  getWarehouseReadiness,
  isWarehouseGameClaimEligible,
  validateWarehouseGame,
  validateWarehousePitch,
} from "./warehouse-contract";

const GAME = {
  provider: "future-authorized-provider",
  providerGameId: "game-001",
  season: 2026,
  officialDate: "2026-04-01",
  sourceVersion: "contract-v1",
  sourceUrl: "https://provider.example/games/game-001",
};

const PITCH = {
  provider: "future-authorized-provider",
  providerGameId: "game-001",
  atBatIndex: 0,
  pitchIndex: 0,
  startSpeed: 95.4,
  spinRate: 2_400,
  sourceVersion: "contract-v1",
  sourceUrl: "https://provider.example/games/game-001",
};

describe("warehouse readiness boundary", () => {
  it("is not live or runnable by default", () => {
    const readiness = getWarehouseReadiness({
      provider: "MLB Stats API",
      authorizationState: "not_authorized",
      enabled: false,
    });
    expect(readiness).toMatchObject({
      status: "not-authorized",
      enabled: false,
      liveData: false,
    });
    expect(
      canRunWarehouseIngestion({
        provider: "MLB Stats API",
        authorizationState: "not_authorized",
        enabled: false,
      })
    ).toBe(false);
  });

  it("requires both authorization and an explicit enablement", () => {
    expect(
      canRunWarehouseIngestion({
        provider: "future-provider",
        authorizationState: "authorized",
        enabled: false,
      })
    ).toBe(false);
    expect(
      canRunWarehouseIngestion({
        provider: "future-provider",
        authorizationState: "authorized",
        enabled: true,
      })
    ).toBe(true);
  });
});

describe("warehouse record validation", () => {
  it("accepts a source-bearing game record", () => {
    expect(validateWarehouseGame(GAME)).toEqual({
      ok: true,
      value: {
        ...GAME,
        homeTeamMlbId: null,
        awayTeamMlbId: null,
        status: null,
        observedAt: null,
      },
    });
  });

  it("rejects invalid dates, seasons, and missing provenance", () => {
    expect(
      validateWarehouseGame({ ...GAME, officialDate: "2026-02-30" })
    ).toMatchObject({ ok: false, code: "invalid_date" });
    expect(validateWarehouseGame({ ...GAME, season: 0 })).toMatchObject({
      ok: false,
      code: "invalid_season",
    });
    expect(validateWarehouseGame({ ...GAME, sourceVersion: "" })).toMatchObject(
      { ok: false, code: "missing_field" }
    );
  });

  it("accepts finite pitch measurements and rejects non-finite values", () => {
    expect(validateWarehousePitch(PITCH)).toMatchObject({ ok: true });
    expect(
      validateWarehousePitch({ ...PITCH, spinRate: Number.NaN })
    ).toMatchObject({ ok: false, code: "non_finite_value" });
    expect(validateWarehousePitch({ ...PITCH, atBatIndex: -1 })).toMatchObject({
      ok: false,
      code: "invalid_index",
    });
  });
});

describe("warehouse pagination and claims", () => {
  it("never sends unsafe pagination values to SQL", () => {
    expect(clampWarehousePageSize(Number.NaN)).toBe(50);
    expect(clampWarehousePageSize(Number.POSITIVE_INFINITY)).toBe(50);
    expect(clampWarehousePageSize(10_000)).toBe(250);
    expect(clampWarehousePage(Number.NaN)).toBe(1);
    expect(clampWarehousePage(1e300)).toBe(100_000);
    expect(
      Number.isSafeInteger(
        (clampWarehousePage(1e300) - 1) * clampWarehousePageSize(250)
      )
    ).toBe(true);
  });

  it("claims pending and stale work but respects completed and attempt-capped work", () => {
    const now = new Date("2026-04-01T12:00:00Z");
    expect(
      isWarehouseGameClaimEligible(
        { ingestionStatus: "pending", attemptCount: 0, lastAttemptAt: null },
        now
      )
    ).toBe(true);
    expect(
      isWarehouseGameClaimEligible(
        { ingestionStatus: "complete", attemptCount: 1, lastAttemptAt: now },
        now
      )
    ).toBe(false);
    expect(
      isWarehouseGameClaimEligible(
        { ingestionStatus: "failed", attemptCount: 3, lastAttemptAt: now },
        now
      )
    ).toBe(false);
    expect(
      isWarehouseGameClaimEligible(
        {
          ingestionStatus: "processing",
          attemptCount: 1,
          lastAttemptAt: new Date(now.getTime() - 31 * 60_000),
        },
        now
      )
    ).toBe(true);
    expect(
      isWarehouseGameClaimEligible(
        {
          ingestionStatus: "processing",
          attemptCount: 1,
          lastAttemptAt: new Date(now.getTime() - 1_000),
        },
        now
      )
    ).toBe(false);
  });
});
