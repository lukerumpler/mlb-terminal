import { describe, expect, it } from "vitest";
import { resolveBlendedWar } from "../client/src/lib/warSources.js";

describe("blended WAR source resolution", () => {
  it("averages two distinct verified sources for the requested season", () => {
    expect(
      resolveBlendedWar({
        season: 2026,
        candidates: [
          { sourceId: "baseball-reference", source: "Baseball-Reference", value: 3.2, season: 2026 },
          { sourceId: "fangraphs", source: "FanGraphs", value: 2.6, season: 2026 },
        ],
      })
    ).toMatchObject({
      value: 2.9,
      mode: "blended",
      sourceLabel: "Blended WAR · Baseball-Reference + FanGraphs",
    });
  });

  it("retains a verified zero and labels a single source instead of manufacturing a blend", () => {
    expect(
      resolveBlendedWar({
        season: 2026,
        candidates: [
          { sourceId: "fangraphs", source: "FanGraphs", value: 0, season: 2026 },
        ],
      })
    ).toMatchObject({ value: 0, mode: "single-source", sourceLabel: "FanGraphs" });
  });

  it("does not double-count one source or use a mismatched-season value", () => {
    const duplicate = resolveBlendedWar({
      season: 2026,
      candidates: [
        { sourceId: "fangraphs", source: "FanGraphs", value: 2.1, season: 2026 },
        { sourceId: "fangraphs", source: "FanGraphs mirror", value: 9.9, season: 2026 },
      ],
    });
    expect(duplicate).toMatchObject({ value: 2.1, mode: "single-source" });

    expect(
      resolveBlendedWar({
        season: 2026,
        candidates: [{ sourceId: "baseball-reference", source: "Baseball-Reference", value: 4.5, season: 2025 }],
      })
    ).toMatchObject({ value: null, mode: "unavailable", sources: [] });
  });
});
