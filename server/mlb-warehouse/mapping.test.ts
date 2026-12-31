import { describe, expect, it } from "vitest";
import { MLB_WAREHOUSE_MAPPING, mapProviderNeutralPitch } from "./mapping.js";

describe("provider-neutral warehouse mapping", () => {
  it("keeps absent, null, empty, and malformed measurements unknown", () => {
    const mapped = mapProviderNeutralPitch({
      absent: "unrelated",
      startSpeed: null,
      spinRate: undefined,
      breakVertical: "",
      breakHorizontal: "   ",
    });

    expect(mapped.startSpeed).toBeNull();
    expect(mapped.spinRate).toBeNull();
    expect(mapped.breakVertical).toBeNull();
    expect(mapped.breakHorizontal).toBeNull();
    expect(
      mapProviderNeutralPitch({
        startSpeed: "not-a-number",
        spinRate: "0x10",
        breakVertical: true,
        breakHorizontal: Number.NaN,
      })
    ).toMatchObject({
      startSpeed: null,
      spinRate: null,
      breakVertical: null,
      breakHorizontal: null,
    });
  });

  it("preserves numeric and string zero as actual zero", () => {
    expect(
      mapProviderNeutralPitch({
        startSpeed: 0,
        spinRate: "0",
        breakVertical: "-0",
        breakHorizontal: ".0",
      })
    ).toMatchObject({
      startSpeed: 0,
      spinRate: 0,
      breakVertical: -0,
      breakHorizontal: 0,
    });
  });

  it("declares HBP and sacrifice-fly totals against supported season columns", () => {
    expect(MLB_WAREHOUSE_MAPPING.fields.hitByPitch).toContain(
      "mlb_season_stat_snapshots.hit_by_pitch"
    );
    expect(MLB_WAREHOUSE_MAPPING.fields.sacrificeFlies).toContain(
      "mlb_season_stat_snapshots.sac_flies"
    );
  });
});
