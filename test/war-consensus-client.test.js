import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getLeagueTeamsWar,
  getTeamAggregateWar,
  teamWarConsensus,
  __resetProviderJsonCacheForTests,
} from "../client/src/api/mlb.js";

const json = data =>
  new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const approvedSnapshots = {
  available: true,
  snapshots: [
    {
      season: 2026,
      teamAbbreviation: "SD",
      displayName: "San Diego Padres",
      totalWar: "40.0",
      offensiveWar: "25.0",
      defensiveWar: "3.0",
      pitchingWar: "12.0",
    },
    {
      season: 2026,
      teamAbbreviation: "LAD",
      displayName: "Los Angeles Dodgers",
      totalWar: "45.0",
      offensiveWar: "28.0",
      defensiveWar: "2.0",
      pitchingWar: "15.0",
    },
  ],
};

const fanGraphsRow = {
  team: "San Diego Padres",
  battingWAR: 25,
  pitchingWAR: 15,
  totalWAR: 40,
};
const baseballReferenceRow = {
  team: "San Diego Padres",
  pitchingWAR: 13,
  totalWAR: 36,
};

describe("approved Team WAR snapshot client", () => {
  beforeEach(() => {
    localStorage.clear();
    __resetProviderJsonCacheForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    __resetProviderJsonCacheForTests();
  });

  it("keeps the pure two-source consensus helper separate from network access", () => {
    const consensus = teamWarConsensus(fanGraphsRow, baseballReferenceRow);
    expect(consensus).toMatchObject({
      agreement: "moderate",
      providerCount: 2,
      total: { value: 38, spread: 4 },
      pitching: { value: 14, n: 2 },
      batting: { value: 25, n: 1, providers: ["FanGraphs"] },
    });
    expect(consensus.agreementLabel).toMatch(/Sources differ/);
  });

  it("maps only approved snapshot values into the selected team and division", async () => {
    const fetchMock = vi.fn(async () => json(approvedSnapshots));
    vi.stubGlobal("fetch", fetchMock);

    const result = await getTeamAggregateWar(
      "San Diego Padres",
      ["San Diego Padres", "Los Angeles Dodgers"],
      2026
    );

    expect(result).toMatchObject({
      teamWar: 40,
      divisionAverageWAR: 42.5,
      status: "approved-snapshot",
      source: "Approved stored Team WAR snapshot",
    });
    expect(result.divisionTeams).toEqual([
      {
        team: "San Diego Padres",
        totalWAR: 40,
        offensiveWAR: 25,
        defensiveWAR: 3,
        pitchingWAR: 12,
      },
      {
        team: "Los Angeles Dodgers",
        totalWAR: 45,
        offensiveWAR: 28,
        defensiveWAR: 2,
        pitchingWAR: 15,
      },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/api/war-snapshots?scope=team&season=2026"
    );
  });

  it("keeps WAR unavailable and league rows empty when no approved snapshot exists", async () => {
    const fetchMock = vi.fn(async () => json({ available: false, snapshots: [] }));
    vi.stubGlobal("fetch", fetchMock);

    const selected = await getTeamAggregateWar(
      "San Diego Padres",
      ["San Diego Padres", "Los Angeles Dodgers"],
      2026
    );
    expect(selected).toMatchObject({
      teamWar: null,
      divisionAverageWAR: null,
      divisionTeams: [],
      status: "authorization-required",
      source: "Authorized Team WAR source not connected",
    });
    expect(await getLeagueTeamsWar(2026)).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls.every(([url]) =>
      String(url).includes("/api/war-snapshots?scope=team&season=2026")
    )).toBe(true);
  });

  it("uses only approved snapshots for the league WAR rows", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(approvedSnapshots)));
    expect(await getLeagueTeamsWar(2026)).toEqual([
      { team: "san diego padres", totalWAR: 40 },
      { team: "los angeles dodgers", totalWAR: 45 },
    ]);
  });
});
