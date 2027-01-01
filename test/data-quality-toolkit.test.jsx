import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  buildReconciliationRows,
  buildDataQualityPayload,
  buildDataQualityCsv,
  buildTeamDataQualityPayload,
  buildTeamDataQualityCsv,
} from "../client/src/lib/dataQuality.js";
import DataSourceStatusCenter, {
  resolveProviderRow,
} from "../client/src/components/DataSourceStatusCenter.jsx";
import {
  filterAndSortNcaaGames,
  getNcaaCacheTooltipCopy,
} from "../client/src/pages/OtherPages.jsx";
import { filterAndSortBoxscoreGames } from "../client/src/pages/PlayersPage.jsx";

describe("data-quality reconciliation and export helpers", () => {
  it("classifies verified aggregate and boxscore metrics without inventing missing values", () => {
    const rows = buildReconciliationRows({
      aggregate: {
        avg: 0.3,
        obp: 0.36,
        slg: 0.5,
        ops: 0.86,
        homeRuns: 20,
        plateAppearances: 300,
      },
      boxscore: {
        avg: 0.3,
        obp: 0.358,
        slg: 0.5,
        ops: 0.858,
        homeRuns: 19,
        plateAppearances: 295,
      },
      isPitcher: false,
    });
    expect(rows.find(row => row.metric === "AVG").status).toBe("match");
    expect(rows.find(row => row.metric === "OBP").status).toBe("variance");
    expect(rows.find(row => row.metric === "Home Runs").variance).toBe(-1);
    const incomplete = buildReconciliationRows({
      aggregate: { era: 3.4 },
      boxscore: { era: null },
      isPitcher: true,
    });
    expect(
      incomplete.every(row =>
        ["incomplete", "match", "variance"].includes(row.status)
      )
    ).toBe(true);
    expect(incomplete.find(row => row.metric === "ERA").status).toBe(
      "incomplete"
    );
  });

  it("includes source and freshness metadata in both structured and CSV exports", () => {
    const payload = buildDataQualityPayload({
      player: {
        id: 7,
        fullName: "Verified Player",
        statSeason: 2026,
        stats: {},
        aggregateRetrievedAt: "2026-08-15T00:00:00.000Z",
        boxscoreSplits: {
          retrievedAt: "2026-08-15T00:05:00.000Z",
          source: "MLB Stats API boxscores",
          games: 12,
          requestedGames: 20,
        },
      },
      rows: [
        {
          metric: "OPS",
          aggregate: 0.8,
          boxscore: 0.79,
          variance: -0.01,
          status: "variance",
        },
      ],
    });
    const csv = buildDataQualityCsv(payload);
    expect(payload.sources.aggregate.retrievedAt).toContain("2026-08-15");
    expect(payload.sources.boxscore.games).toBe(12);
    expect(csv).toContain("aggregate_retrieved_at");
    expect(csv).toContain("Verified Player");
    expect(csv).toContain("variance");
  });

  it("exports current team metrics with separate source timestamps", () => {
    const payload = buildTeamDataQualityPayload({
      team: {
        id: 119,
        abbr: "LAD",
        name: "Los Angeles Dodgers",
        season: 2026,
        ops: 0.755,
        era: 3.4,
        hr: 122,
      },
      liveTeamDataUpdatedAt: "2026-08-15T00:00:00.000Z",
      teamPlayersUpdatedAt: "2026-08-15T00:01:00.000Z",
      teamModelData: {
        teamWar: 28.6,
        source: "FanGraphs",
        retrievedAt: "2026-08-15T00:02:00.000Z",
        freshness: "live",
      },
      teamSavantData: {
        exitVelocity: 89.4,
        source: "Baseball Savant",
        retrievedAt: "2026-08-15T00:03:00.000Z",
      },
    });
    const csv = buildTeamDataQualityCsv(payload);
    expect(payload.team.name).toBe("Los Angeles Dodgers");
    expect(payload.sources.teamModels.retrievedAt).toContain("00:02");
    expect(csv).toContain("teamWar");
    expect(csv).toContain("FanGraphs");
    expect(csv).toContain("2026-08-15T00:03:00.000Z");
  });

  it("exports a visible provisional Team WAR value with its calculated provenance", () => {
    const payload = buildTeamDataQualityPayload({
      team: { id: 135, abbr: "SD", name: "San Diego Padres", season: 2026 },
      teamWarDisplay: 33,
      teamWarDisplaySource:
        "MLB Stats API standings · provisional record-based estimate",
      teamWarDisplayFreshness: "calculated",
    });
    expect(payload.metrics.teamWar).toBe(33);
    expect(payload.sources.teamWar).toMatchObject({
      source: "MLB Stats API standings · provisional record-based estimate",
      freshness: "calculated",
    });
    expect(buildTeamDataQualityCsv(payload)).toContain(
      "provisional record-based estimate"
    );
  });
});

describe("date/team navigation helpers", () => {
  it("filters and sorts NCAA games by date and team", () => {
    const games = [
      {
        startDate: "2026-05-03",
        away: { name: "Beta" },
        home: { name: "Alpha" },
      },
      {
        startDate: "2026-05-01",
        away: { name: "Gamma" },
        home: { name: "Delta" },
      },
    ];
    expect(filterAndSortNcaaGames(games, { date: "2026-05-03" })).toHaveLength(
      1
    );
    expect(filterAndSortNcaaGames(games, { team: "delta" })[0].away.name).toBe(
      "Gamma"
    );
    expect(
      filterAndSortNcaaGames(games, { sort: "date-asc" })[0].startDate
    ).toBe("2026-05-01");
  });
  it("explains the exact verified NCAA cache timestamp without implying a live refresh", () => {
    expect(
      getNcaaCacheTooltipCopy({
        cachedAt: "2026-08-27T05:30:00.000Z",
        staleReason: "upstream-rate-limit",
      })
    ).toBe(
      "Cached NCAA data was last verified and stored at 2026-08-27 05:30 UTC. The live NCAA source is temporarily rate-limited. This view shows only that recent verified snapshot and does not estimate missing scores."
    );
  });
  it("filters and sorts MLB boxscore games by date and opponent", () => {
    const games = [
      {
        date: "2026-05-03T00:00:00Z",
        opponent: "Beta",
        batting: { ops: 0.81 },
      },
      {
        date: "2026-05-01T00:00:00Z",
        opponent: "Alpha",
        batting: { ops: 0.72 },
      },
    ];
    expect(
      filterAndSortBoxscoreGames(games, { date: "2026-05-01" })[0].opponent
    ).toBe("Alpha");
    expect(
      filterAndSortBoxscoreGames(games, { team: "beta", sort: "team-desc" })[0]
        .batting.ops
    ).toBe(0.81);
  });
});

describe("data-source status center", () => {
  it("resolves display providers from their mapped freshness keys", () => {
    const rows = new Map([
      ["mlb-scores", { lastSuccess: 1_700_000_000_000 }],
      ["mlb-stats", { lastSuccess: 1_700_000_100_000 }],
      ["boxscore", { lastSuccess: 1_700_000_200_000 }],
    ]);
    expect(
      resolveProviderRow({ feedKeys: ["mlb-scores", "mlb-stats"] }, rows)
    ).toEqual({ lastSuccess: 1_700_000_100_000 });
    expect(resolveProviderRow({ feedKeys: ["boxscore"] }, rows)).toEqual({
      lastSuccess: 1_700_000_200_000,
    });
    expect(
      resolveProviderRow({ feedKeys: ["roster-insights"] }, rows)
    ).toBeNull();
  });

  it("shows connected provider state when canonical freshness keys are present", () => {
    const view = render(
      <DataSourceStatusCenter
        settings={{ enabled: true, displayMode: "relative" }}
        successes={{
          "mlb-stats": Date.now(),
          boxscore: Date.now(),
          savant: Date.now(),
          ncaa: Date.now(),
          "roster-insights": Date.now(),
        }}
      />
    );
    expect(screen.getAllByText(/Last success/)).toHaveLength(5);
    expect(
      screen.queryByText("No successful response recorded")
    ).not.toBeInTheDocument();
    view.unmount();
  });

  it("uses the independent retry callback when Settings provides one", async () => {
    const user = userEvent.setup();
    const retryProvider = vi
      .fn()
      .mockResolvedValue("MLB schedule and standings refreshed.");
    const view = render(
      <DataSourceStatusCenter
        settings={{ enabled: true, displayMode: "relative" }}
        successes={{}}
        onRetryProvider={retryProvider}
      />
    );
    await user.click(
      view.getAllByRole("button", { name: "Retry MLB Stats API" })[0]
    );
    expect(retryProvider).toHaveBeenCalledWith("mlb");
    expect(
      await screen.findByText(/MLB schedule and standings refreshed/)
    ).toBeInTheDocument();
    view.unmount();
  });

  it("shows independent providers and dispatches only the selected retry event", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    window.addEventListener("skip-provider-retry", retry);
    const view = render(
      <DataSourceStatusCenter
        settings={{ enabled: true, displayMode: "relative" }}
        successes={{}}
      />
    );
    expect(view.getAllByText("MLB Stats API").length).toBeGreaterThan(0);
    expect(view.getAllByText("MLB boxscore feed").length).toBeGreaterThan(0);
    expect(view.getAllByText("NCAA feed").length).toBeGreaterThan(0);
    await user.click(
      view.getAllByRole("button", { name: "Retry NCAA feed" })[0]
    );
    expect(retry.mock.calls[0][0].detail.provider).toBe("ncaa");
    await user.click(
      view.getAllByRole("button", { name: "Retry MLB boxscore feed" })[0]
    );
    expect(retry.mock.calls[1][0].detail.provider).toBe("boxscore");
    expect(retry).toHaveBeenCalledTimes(2);
    window.removeEventListener("skip-provider-retry", retry);
  });
});
