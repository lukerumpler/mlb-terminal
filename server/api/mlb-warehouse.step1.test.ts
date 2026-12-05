import { describe, expect, it } from "vitest";
import {
  MLB_WAREHOUSE_PROVIDER,
  mapProviderNeutralPitch,
  toMlbGamePk,
  createMlbWarehouseQueries,
} from "../mlb-warehouse/queries";

describe("provider-neutral MLB warehouse mapping", () => {
  it("uses the approved provider key and only maps numeric game identifiers", () => {
    expect(MLB_WAREHOUSE_PROVIDER).toBe("MLB Stats API");
    expect(toMlbGamePk("631220")).toBe(631220);
    expect(toMlbGamePk("game-631220")).toBeNull();
    expect(toMlbGamePk(null)).toBeNull();
  });

  it("preserves missing source measurements as null instead of zero", () => {
    const mapped = mapProviderNeutralPitch({
      providerGameId: "631220",
      startSpeed: null,
      spinRate: undefined,
      breakVertical: "",
      breakHorizontal: "95.4",
      batterProviderId: null,
      pitcherProviderId: "476454",
    });
    expect(mapped).toMatchObject({
      providerGameId: "631220",
      startSpeed: null,
      spinRate: null,
      breakVertical: null,
      breakHorizontal: 95.4,
      batterProviderId: null,
      pitcherProviderId: "476454",
    });
  });

  it("exposes every read method required by the route contract", () => {
    const queries = createMlbWarehouseQueries({} as any);
    expect(Object.keys(queries).sort()).toEqual([
      "getGame",
      "getGamePitches",
      "getIngestionStatus",
      "getPlayerArsenal",
      "getPlayerPitches",
      "getTeamGames",
    ]);
  });
});
