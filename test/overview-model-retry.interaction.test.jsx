import React from "react";
import { describe, expect, it, beforeEach, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../client/src/components/BallparkWeatherPanel.jsx", () => ({
  default: () => null,
}));

let feedAttempt = 0;
let savantMode = "pending";
let partialAggregate = false;

vi.mock("../client/src/api/mlb.js", async () => {
  const actual = await vi.importActual("../client/src/api/mlb.js");
  return {
    ...actual,
    getTodaysGames: vi.fn().mockResolvedValue([]),
    getStandings: vi.fn(async () =>
      feedAttempt > 0
        ? {
            SD: [
              {
                id: 135,
                abbr: "SD",
                w: 73,
                l: 48,
                pct: 0.603,
                rs: 606,
                ra: 464,
                diff: 142,
              },
            ],
          }
        : Promise.reject(new Error("MLB feed stalled"))
    ),
    getAllTeamStats: vi.fn(async group =>
      partialAggregate && group === "hitting"
        ? {
            135: {
              teamId: 135,
              teamAbbr: "SD",
              teamName: "San Diego Padres",
              ops: 0.802,
              homeRuns: 98,
              era: 2.98,
              whip: 1.06,
              strikeOuts: 628,
              stolenBases: 54,
            },
          }
        : feedAttempt > 0
          ? {
              135: {
                teamId: 135,
                teamAbbr: "SD",
                teamName: "San Diego Padres",
                ops: 0.802,
                homeRuns: 98,
                era: 2.98,
                whip: 1.06,
                strikeOuts: 628,
                stolenBases: 54,
              },
            }
          : Promise.reject(new Error(`MLB ${group} feed stalled`))
    ),
    getTeamPlayerStats: vi.fn().mockResolvedValue([]),
    getTeamRecentPlayerStats: vi.fn().mockResolvedValue([]),
    getTeamExitVelocity: vi.fn(() =>
      savantMode === "pending" ? new Promise(() => {}) : Promise.resolve([])
    ),
    getTeamBattedBalls: vi.fn(() =>
      savantMode === "pending"
        ? new Promise(() => {})
        : Promise.resolve(
            savantMode === "empty"
              ? []
              : [
                  {
                    hc_x: 125,
                    hc_y: 210,
                    bb_type: "fly_ball",
                    launch_speed: 101.4,
                    xwoba: 0.512,
                  },
                ]
          )
    ),
    getTeamBattedBallsAgainst: vi.fn(() =>
      savantMode === "pending"
        ? new Promise(() => {})
        : Promise.resolve(
            savantMode === "empty"
              ? []
              : [
                  {
                    hc_x: 118,
                    hc_y: 205,
                    bb_type: "line_drive",
                    launch_speed: 96.2,
                    xwoba: 0.365,
                  },
                ]
          )
    ),
    getPlayerContactPoints: vi.fn().mockResolvedValue([]),
    getPitcherPitches: vi.fn().mockResolvedValue([]),
    fetchTeamFinancials: vi.fn().mockResolvedValue(null),
    getTeamModelSources: vi.fn(async () => ({
      found: false,
      retired: true,
      source: "Authorized Team WAR source not connected",
      access: "authorization-required",
      playoffOdds: null,
      teamWar: null,
      teamWarMissReason: "authorization-required",
      statuses: {
        playoffOdds: "authorization-required",
        teamWar: "authorization-required",
      },
    })),
  };
});

import OverviewPage from "../client/src/pages/OverviewPage.jsx";
import * as mlbApi from "../client/src/api/mlb.js";
import {
  saveTeamAggregateCache,
  saveTeamPlayersCache,
} from "../client/src/lib/teamDataCache.js";

describe("Team Overview model source and retry interaction", () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    feedAttempt = 0;
    savantMode = "pending";
    partialAggregate = false;
    localStorage.clear();
  });

  it("shows a page-shaped Team Overview skeleton during the initial aggregate fetch", async () => {
    localStorage.clear();
    render(<OverviewPage defaultTeamKey="sd" />);
    expect(
      screen.getByRole("status", { name: "Loading team overview" })
    ).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText(/Loading verified team data/i)).toBeInTheDocument();
    expect(
      document.querySelector(".skip-overview-skeleton-briefing")
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Season overview", { exact: false })
    ).toBeInTheDocument();
  });

  it("removes the visible Sources control while preserving inline source context", async () => {
    render(<OverviewPage defaultTeamKey="sd" />);
    expect(
      screen.queryByRole("button", { name: "Open source provenance" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText("SOURCES", { exact: true })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Source provenance" })
    ).not.toBeInTheDocument();
  });

  it("uses a fresh same-session team cache without repeating aggregate or roster requests", async () => {
    saveTeamAggregateCache(
      {
        byAbbr: {
          SD: {
            standings: {
              id: 135,
              abbr: "SD",
              w: 73,
              l: 48,
              pct: 0.603,
              rs: 606,
              ra: 464,
              diff: 142,
            },
            hitting: { teamId: 135, teamAbbr: "SD", ops: 0.802 },
            pitching: { teamId: 135, teamAbbr: "SD", era: 2.98 },
          },
        },
        byId: {},
      },
      2026
    );
    saveTeamPlayersCache(135, 2026, {
      hitting: [{ id: 1, name: "Cached hitter" }],
      pitching: [{ id: 2, name: "Cached pitcher" }],
    });
    render(<OverviewPage defaultTeamKey="sd" />);
    await waitFor(() =>
      expect(
        screen.getByText("Season overview", { exact: false })
      ).toBeInTheDocument()
    );
    expect(mlbApi.getStandings).not.toHaveBeenCalled();
    expect(mlbApi.getAllTeamStats).not.toHaveBeenCalled();
    expect(mlbApi.getTeamPlayerStats).not.toHaveBeenCalled();
  });

  it("does not re-request the global daily schedule when the selected team changes", async () => {
    const user = userEvent.setup();
    render(<OverviewPage defaultTeamKey="sd" />);
    await waitFor(() => expect(mlbApi.getTodaysGames).toHaveBeenCalledTimes(1));

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Select team" }),
      "sf"
    );

    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Select team" })).toHaveValue(
        "sf"
      )
    );
    expect(mlbApi.getTodaysGames).toHaveBeenCalledTimes(1);
  });

  it("keeps an explicit official-schedule panel visible when MLB returns no games", async () => {
    const user = userEvent.setup();
    render(<OverviewPage defaultTeamKey="sd" />);

    await user.click(screen.getByRole("button", { name: "Operations" }));
    expect(await screen.findByText("Today's Schedule")).toBeInTheDocument();
    expect(screen.getAllByText("No games today").length).toBeGreaterThan(0);
    expect(
      screen.getByText(/official MLB schedule returned no games for today/i)
    ).toBeInTheDocument();
  });

  it("commits available aggregate data when one provider fails instead of waiting for all feeds", async () => {
    partialAggregate = true;
    render(<OverviewPage defaultTeamKey="sd" />);
    expect((await screen.findAllByText(".802", { exact: false })).length).toBeGreaterThan(0);
    await waitFor(() => expect(mlbApi.getAllTeamStats).toHaveBeenCalledWith("pitching"));
    expect(screen.queryByRole("status", { name: "Loading team overview" })).not.toBeInTheDocument();
  });

  it("updates the roster sort when quick filters are clicked", async () => {
    const user = userEvent.setup();
    render(<OverviewPage defaultTeamKey="sd" />);
    await user.click(screen.getByRole("button", { name: "Roster" }));
    const sortSelect = screen.getByRole("combobox", {
      name: "Sort roster insights by player statistic",
    });
    await user.click(screen.getByRole("button", { name: "Fantasy leaders" }));
    expect(
      screen.getByRole("button", { name: "Fantasy leaders" })
    ).toHaveAttribute("aria-pressed", "true");
    expect(sortSelect).toHaveValue("fantasyPoints");
    await user.click(
      screen.getByRole("button", { name: "Recent performance" })
    );
    expect(sortSelect).toHaveValue("recentOps");
  });

  it("filters the roster table by player name and reverses the active metric sort", async () => {
    const user = userEvent.setup();
    saveTeamPlayersCache(135, 2026, {
      hitting: [
        {
          id: 1,
          name: "Sample Hitter",
          position: "CF",
          stat: { ops: 0.912, plateAppearances: 180 },
        },
        {
          id: 2,
          name: "Other Batter",
          position: "RF",
          stat: { ops: 0.801, plateAppearances: 150 },
        },
      ],
      pitching: [],
    });
    render(<OverviewPage defaultTeamKey="sd" />);
    await user.click(screen.getByRole("button", { name: "Roster" }));

    const table = await screen.findByRole("table", {
      name: "Roster insights sorted by OPS",
    });
    expect(table).toBeInTheDocument();

    const search = screen.getByRole("textbox", {
      name: "Filter roster insights by player name",
    });
    await user.type(search, "hitter");
    expect(
      screen.getByRole("rowheader", { name: "Sample Hitter" })
    ).toBeInTheDocument();

    const direction = screen.getByRole("button", {
      name: /Reverse roster insights sort direction; currently descending/i,
    });
    await user.click(direction);
    expect(direction).toHaveTextContent("ASC ↑");
    expect(direction).toHaveAttribute("aria-pressed", "true");
  });

  it("shows explicit loading states for Batted Ball Profile and Pitch Arsenal while Savant is pending", async () => {
    const user = userEvent.setup();
    render(<OverviewPage defaultTeamKey="sd" />);
    await user.click(screen.getByRole("button", { name: "Performance" }));
    expect(
      await screen.findByText("Team batted-ball rows")
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Team pitch arsenal rows")
    ).toBeInTheDocument();
  });

  it("renders verified team spray and opponent contact-quality rollups when Savant returns rows", async () => {
    savantMode = "ready";
    const user = userEvent.setup();
    render(<OverviewPage defaultTeamKey="sd" />);
    await user.click(screen.getByRole("button", { name: "Performance" }));
    expect(
      await screen.findByRole("img", {
        name: "Verified Baseball Savant batted-ball spray coordinates",
      })
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Opponent Statcast feed unavailable")
    ).not.toBeInTheDocument();
    expect(await screen.findByText("0.365")).toBeInTheDocument();
  });

  it("shows explicit unavailable states when Savant returns no verified rows", async () => {
    savantMode = "empty";
    const user = userEvent.setup();
    render(<OverviewPage defaultTeamKey="sd" />);
    await user.click(screen.getByRole("button", { name: "Performance" }));
    expect(
      await screen.findByText("Team batted-ball rows")
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Team pitch arsenal rows")
    ).toBeInTheDocument();
  });

  it("shows Team WAR unavailable without an approved snapshot instead of estimating it", async () => {
    const { container } = render(<OverviewPage defaultTeamKey="sd" />);
    const warScope = screen.getByTestId("team-war-source-scope");
    expect(warScope).toHaveTextContent(/^Team WAR unavailable$/);
    expect(warScope).not.toHaveTextContent(/estimate|provisional/i);
    expect(document.body.textContent).toContain("Team WAR unavailable");
    expect(document.body.textContent).not.toMatch(
      /provisional record-based estimate/i
    );
    expect(container.querySelectorAll(".skip-status-estimated")).toHaveLength(0);
  });

  it("does not show a divisional WAR average without approved snapshots", async () => {
    const snapshotRequest = vi
      .spyOn(mlbApi, "getApprovedTeamWarSnapshots")
      .mockResolvedValueOnce({ ready: false, snapshots: [] });
    const user = userEvent.setup();
    render(<OverviewPage defaultTeamKey="sd" />);
    await user.click(screen.getByRole("button", { name: "Performance" }));
    await waitFor(() => expect(snapshotRequest).toHaveBeenCalled());
    expect(screen.getByTestId("team-war-source-scope")).toHaveTextContent(
      /^Team WAR unavailable$/
    );
    expect(screen.queryByText(/div avg/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("table", { name: "Exact divisional WAR values" })
    ).not.toBeInTheDocument();
  });

  it("propagates approved stored division rows into the Divisional WAR comparison", async () => {
    vi.spyOn(mlbApi, "getApprovedTeamWarSnapshots").mockResolvedValueOnce({
      ready: true,
      snapshots: [
        { teamAbbreviation: "LAD", displayName: "Los Angeles Dodgers", totalWar: 31.4, provider: "approved-export" },
        { teamAbbreviation: "SD", displayName: "San Diego Padres", totalWar: 21.0, provider: "approved-export" },
      ],
    });
    const user = userEvent.setup();
    render(<OverviewPage defaultTeamKey="sd" />);
    await user.click(screen.getByRole("button", { name: "Performance" }));

    expect(await screen.findByText("2 teams")).toBeInTheDocument();
    expect(screen.getByText(/SD highlighted/i)).toBeInTheDocument();
    const exactValuesTable = screen.getByRole("table", { name: "Exact divisional WAR values" });
    expect(exactValuesTable).toHaveTextContent("LAD");
    expect(exactValuesTable).toHaveTextContent("+31.4");
    expect(exactValuesTable).toHaveTextContent("SD");
  });

  it("keeps Team WAR unavailable after standings load and retry without an approved export", async () => {
    const user = userEvent.setup();
    render(<OverviewPage defaultTeamKey="sd" />);
    expect(screen.getByTestId("team-war-source-scope")).toHaveTextContent(
      /^Team WAR unavailable$/
    );

    await waitFor(
      () =>
        expect(
          screen.getByRole("button", { name: "RETRY" })
        ).toBeInTheDocument(),
      { timeout: 14000, interval: 100 }
    );
    feedAttempt = 1;
    await user.click(screen.getByRole("button", { name: "RETRY" }));

    expect(await screen.findByText("LIVE MLB DATA")).toBeInTheDocument();
    expect(
      (await screen.findAllByText(/MLB Stats API/)).length
    ).toBeGreaterThan(0);
    expect(screen.getByTestId("team-war-source-scope")).toHaveTextContent(
      /^Team WAR unavailable$/
    );
    expect(document.body.textContent).not.toMatch(
      /provisional record-based estimate/i
    );
  });
});
