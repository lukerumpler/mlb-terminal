import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../client/src/api/naturalSearch.js", () => ({
  routeNaturalLanguageSearch: vi.fn(),
}));

vi.mock("../client/src/api/mlb.js", async () => {
  const actual = await vi.importActual("../client/src/api/mlb.js");
  return { ...actual, searchPlayers: vi.fn() };
});

import CommandPalette from "../client/src/components/CommandPalette.jsx";
import { routeNaturalLanguageSearch } from "../client/src/api/naturalSearch.js";
import { searchPlayers } from "../client/src/api/mlb.js";
import {
  getTeamAggregateWar,
  __resetMlbClientStateForTests,
} from "../client/src/api/mlb.js";
import { SEARCH_ANALYTICS_STORAGE_KEY } from "../client/src/lib/searchAnalytics.js";
import { readFileSync } from "node:fs";
import path from "node:path";

const chartSource = readFileSync(
  path.resolve(import.meta.dirname, "../client/src/components/OverviewCharts.jsx"),
  "utf8"
);
const overviewSource = readFileSync(
  path.resolve(import.meta.dirname, "../client/src/pages/OverviewPage.jsx"),
  "utf8"
);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  __resetMlbClientStateForTests();
  localStorage.clear();
});

describe("natural-language search", () => {
  it("shows a structured AI route and opens a verified team overview", async () => {
    const user = userEvent.setup();
    routeNaturalLanguageSearch.mockResolvedValueOnce({
      intent: "team",
      tab: "overview",
      entity: "Los Angeles Dodgers",
      metric: "WAR",
      interpretation:
        "Open the verified Dodgers team overview for the requested WAR context.",
      generated: true,
    });
    const opened = vi.fn();
    window.addEventListener("skip-open-team", opened);
    render(
      <CommandPalette
        onNavigate={vi.fn()}
        onOpenProspect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    await user.type(
      screen.getByRole("combobox", {
        name: "Search pages, prospects, or ask SKIP",
      }),
      "Dodgers team WAR"
    );
    await user.click(screen.getByRole("button", { name: "ASK SKIP" }));
    expect(
      await screen.findByText("AI ROUTE · VERIFIED DESTINATION")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Open the verified Dodgers team overview for the requested WAR context."
      )
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /Los Angeles Dodgers/i })
    );
    expect(opened).toHaveBeenCalled();
    window.removeEventListener("skip-open-team", opened);
  });

  it("resolves a player route through the verified MLB player search before navigation", async () => {
    const user = userEvent.setup();
    routeNaturalLanguageSearch.mockResolvedValueOnce({
      intent: "player",
      tab: "players",
      entity: "Juan Soto",
      metric: "OPS",
      interpretation:
        "Open the verified player profile for the requested OPS context.",
      generated: true,
    });
    searchPlayers.mockResolvedValueOnce([{ id: 123, fullName: "Juan Soto" }]);
    const opened = vi.fn();
    window.addEventListener("skip-open-player", opened);
    render(
      <CommandPalette
        onNavigate={vi.fn()}
        onOpenProspect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    await user.type(
      screen.getByRole("combobox", {
        name: "Search pages, prospects, or ask SKIP",
      }),
      "Juan Soto OPS"
    );
    await user.click(screen.getByRole("button", { name: "ASK SKIP" }));
    await user.click(await screen.findByRole("button", { name: /Juan Soto/i }));
    await waitFor(() =>
      expect(searchPlayers).toHaveBeenCalledWith("Juan Soto", 5)
    );
    expect(opened).toHaveBeenCalled();
    window.removeEventListener("skip-open-player", opened);
  });

  it("does not open an inactive player returned by the verified search route", async () => {
    const user = userEvent.setup();
    routeNaturalLanguageSearch.mockResolvedValueOnce({
      intent: "player",
      tab: "players",
      entity: "Inactive Player",
      metric: "OPS",
      interpretation: "Open the verified player profile for the requested OPS context.",
    });
    searchPlayers.mockResolvedValueOnce([{ id: 456, fullName: "Inactive Player", active: false }]);
    render(
      <CommandPalette
        onNavigate={vi.fn()}
        onOpenProspect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    await user.type(screen.getByRole("combobox", { name: "Search pages, prospects, or ask SKIP" }), "Inactive Player OPS");
    await user.click(screen.getByRole("button", { name: "ASK SKIP" }));
    await user.click(await screen.findByRole("button", { name: /Inactive Player/i }));
    expect(await screen.findByText(/No verified player match was found/i)).toBeInTheDocument();
  });

  it("keeps AI unavailable states explicit instead of inventing a destination", async () => {
    const user = userEvent.setup();
    routeNaturalLanguageSearch.mockRejectedValueOnce(
      new Error("Natural-language search is unavailable.")
    );
    render(
      <CommandPalette
        onNavigate={vi.fn()}
        onOpenProspect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    await user.type(
      screen.getByRole("combobox", {
        name: "Search pages, prospects, or ask SKIP",
      }),
      "unknown baseball thing"
    );
    await user.click(screen.getByRole("button", { name: "ASK SKIP" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Natural-language search is unavailable."
    );
  });

  it("shows common queries and shortcut hints from local analytics, with a clear action", async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      SEARCH_ANALYTICS_STORAGE_KEY,
      JSON.stringify([
        {
          query: "dodgers team war",
          count: 3,
          lastUsedAt: Date.now(),
          intent: "team",
          metric: "WAR",
          tab: "overview",
          status: "resolved",
        },
      ])
    );
    render(
      <CommandPalette
        onNavigate={vi.fn()}
        onOpenProspect={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(
      screen.getByRole("region", { name: "Common search queries" })
    ).toBeInTheDocument();
    expect(screen.getByText("Prioritize a WAR shortcut")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Clear local search analytics" })
    );
    expect(
      screen.queryByRole("region", { name: "Common search queries" })
    ).not.toBeInTheDocument();
    localStorage.setItem(
      SEARCH_ANALYTICS_STORAGE_KEY,
      JSON.stringify([
        {
          query: "dodgers team war",
          count: 3,
          lastUsedAt: Date.now(),
          intent: "team",
          metric: "WAR",
          tab: "overview",
          status: "resolved",
        },
      ])
    );
    window.dispatchEvent(new CustomEvent("skip-search-analytics-updated"));
    expect(
      await screen.findByRole("region", { name: "Common search queries" })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /dodgers team war/i }));
    expect(
      screen.getByRole("combobox", {
        name: "Search pages, prospects, or ask SKIP",
      })
    ).toHaveValue("dodgers team war");
  });
});

describe("divisional WAR comparison data and tooltip contract", () => {
  it("returns an explicit unavailable aggregate contract without requesting FanGraphs", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await getTeamAggregateWar(
      "Los Angeles Dodgers",
      ["Los Angeles Dodgers", "San Diego Padres"],
      2026
    );
    expect(result).toMatchObject({
      teamWar: null,
      offensiveWAR: null,
      defensiveWAR: null,
      divisionAverageWAR: null,
      divisionTeams: [],
      status: "authorization-required",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/war-snapshots?scope=team&season=2026");
    expect(fetchMock.mock.calls[0][0]).not.toContain("fangraphs-models");
  });

  it("does not fabricate divisional Team WAR data from team names or a prior aggregate response", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = await getTeamAggregateWar(
      "Los Angeles Dodgers",
      ["Los Angeles Dodgers", "San Diego Padres"],
      2026
    );
    expect(result.divisionTeams).toEqual([]);
    expect(result.teamWar).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/war-snapshots");
    expect(fetchMock.mock.calls[0][0]).not.toContain("fangraphs-models");
  });

  it("keeps every WAR component unavailable when no authorized Team WAR source is connected", async () => {
    const result = await getTeamAggregateWar(
      "Los Angeles Dodgers",
      ["Los Angeles Dodgers"],
      2026
    );
    expect(result.defensiveWAR).toBeNull();
    expect(result.offensiveWAR).toBeNull();
    expect(result.teamWar).toBeNull();
    expect(result.divisionTeams).toEqual([]);
  });

  it("contains exact offensive and defensive WAR hover labels and honest unavailable copy", () => {
    expect(chartSource).toContain("Offensive WAR");
    expect(chartSource).toContain("Defensive WAR");
    expect(chartSource).toContain(
      "Separate defensive WAR is unavailable because an authorized Team WAR"
    );
    expect(chartSource).toContain("source is not connected.");
  });

  it("renders visible total-WAR labels and supports selected-team emphasis", () => {
    expect(chartSource).toContain("LabelList");
    expect(chartSource).toContain("selectedTeam");
    expect(chartSource).toContain("formatter={formatWarValue}");
  });

  it("contains the exact-value table and an explicit unavailable FanGraphs metric contract", () => {
    expect(overviewSource).toContain('aria-label="Exact divisional WAR values"');
    expect(overviewSource).toContain("fanGraphsMetricStatus");
    expect(overviewSource).toContain("does not verify this missing metric");
    expect(overviewSource).toContain("Provider blocked · no verified rows");
  });
});
