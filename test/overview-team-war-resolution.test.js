import { describe, expect, it } from "vitest";
import { resolveOverviewTeamWar } from "../client/src/pages/OverviewPage.jsx";

describe("Overview Team WAR source resolution", () => {
  it("keeps the current display single-source when no second team record exists", () => {
    expect(resolveOverviewTeamWar({ teamWar: 42.4 }, 2026)).toMatchObject({
      value: 42.4,
      mode: "single-source",
      sourceLabel: "FanGraphs",
    });
  });

  it("averages only a distinct, explicit same-season second team record", () => {
    expect(
      resolveOverviewTeamWar(
        {
          teamWar: 42.4,
          baseballReference: { teamWar: 40.2, season: 2026 },
        },
        2026
      )
    ).toMatchObject({ value: 41.3, mode: "blended" });

    expect(
      resolveOverviewTeamWar(
        {
          teamWar: 42.4,
          baseballReference: { teamWar: 99.9, season: 2025 },
        },
        2026
      )
    ).toMatchObject({ value: 42.4, mode: "single-source" });
  });
});
