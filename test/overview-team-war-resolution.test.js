import { describe, expect, it } from "vitest";
import {
  getTeamSwarUnavailableReason,
  resolveOverviewTeamWar,
  estimateTeamWarComponentsFromRuns,
  estimateTeamBaserunningRuns,
  estimateTeamOaaFromDefenseWar,
} from "../client/src/pages/OverviewPage.jsx";

describe("Overview Team WAR source resolution", () => {
  it("keeps the current display single-source when no second team record exists", () => {
    expect(
      resolveOverviewTeamWar(
        {
          swar: {
            value: 42.4,
            mode: "single-source",
            sources: [
              {
                sourceId: "fangraphs",
                source: "FanGraphs",
                value: 42.4,
                season: 2026,
              },
            ],
          },
        },
        2026
      )
    ).toMatchObject({
      value: 42.4,
      mode: "single-source",
      sourceLabel: "FanGraphs",
    });
  });

  it("averages only a distinct, explicit same-season second team record", () => {
    expect(
      resolveOverviewTeamWar(
        {
          swar: {
            value: 41.3,
            mode: "blended",
            sources: [
              {
                sourceId: "fangraphs",
                source: "FanGraphs",
                value: 42.4,
                season: 2026,
              },
              {
                sourceId: "baseball-reference",
                source: "Baseball-Reference",
                value: 40.2,
                season: 2026,
              },
            ],
          },
        },
        2026
      )
    ).toMatchObject({ value: 41.3, mode: "blended" });

    expect(
      resolveOverviewTeamWar(
        {
          swar: {
            value: 42.4,
            mode: "single-source",
            sources: [
              {
                sourceId: "fangraphs",
                source: "FanGraphs",
                value: 42.4,
                season: 2026,
              },
            ],
          },
        },
        2026
      )
    ).toMatchObject({ value: 42.4, mode: "single-source" });
  });

  it("names the precise provider condition when the backend has no current team-WAR input", () => {
    expect(
      getTeamSwarUnavailableReason({ statuses: { teamWar: "unparsed" } })
    ).toMatch(/FanGraphs returned no parseable current-season Team WAR/i);
    expect(
      getTeamSwarUnavailableReason({
        statuses: { teamWar: "upstream-unavailable" },
      })
    ).toMatch(/temporarily upstream-unavailable/i);
    expect(
      getTeamSwarUnavailableReason({ statuses: { teamWar: "unavailable" } })
    ).toMatch(/no verified current-season Team WAR/i);
  });

  it("derives component WAR from the current team aggregate population without claiming provider WAR", () => {
    expect(
      estimateTeamWarComponentsFromRuns({ rs: 800, ra: 700 }, [
        { rs: 700, ra: 700 },
        { rs: 750, ra: 750 },
      ])
    ).toEqual({ offenseWar: 7.5, defenseWar: 2.5, population: 2 });
  });

  it("returns empty derived components when no valid population exists", () => {
    expect(estimateTeamWarComponentsFromRuns({ rs: 800, ra: 700 }, [])).toEqual(
      {
        offenseWar: null,
        defenseWar: null,
        population: 0,
      }
    );
  });

  it("labels simple BsR and OAA fallbacks as estimates in their source calculations", () => {
    expect(estimateTeamBaserunningRuns(20, 5)).toBe(2);
    expect(estimateTeamOaaFromDefenseWar(1.5)).toBe(20);
    expect(estimateTeamBaserunningRuns(20, null)).toBeNull();
  });
});
