import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  MILB_STANDINGS_LEAGUES,
  __resetMlbClientStateForTests,
  getTeamAffiliates,
  getMinorLeagueTeamOverview,
  getMinorLeagueTeamSchedule,
} from "../client/src/api/mlb.js";
import {
  TEAMS,
  sortTeamsByLeagueDivisionName,
} from "../client/src/constants/data.js";

const overviewSource = readFileSync(
  path.resolve(import.meta.dirname, "../client/src/pages/OverviewPage.jsx"),
  "utf8"
);
const mlbSource = readFileSync(
  path.resolve(import.meta.dirname, "../client/src/api/mlb.js"),
  "utf8"
);

afterEach(() => {
  vi.unstubAllGlobals();
  __resetMlbClientStateForTests();
});

describe("minor-league team overview contract", () => {
  it("sorts MLB teams by league, division, then alphabetical name", () => {
    const ordered = sortTeamsByLeagueDivisionName(Object.entries(TEAMS));
    const labels = ordered.map(([, team]) => `${team.div}:${team.name}`);
    expect(labels.slice(0, 3)).toEqual([
      "AL Central:Chicago White Sox",
      "AL Central:Cleveland Guardians",
      "AL Central:Detroit Tigers",
    ]);
    expect(labels.findIndex(label => label.startsWith("AL "))).toBeLessThan(
      labels.findIndex(label => label.startsWith("NL "))
    );
  });

  it("keeps Triple-A on the MLB Stats API sport and standings mapping", () => {
    expect(MILB_STANDINGS_LEAGUES[11]).toBe("117,112");
    expect(mlbSource).toContain("/teams/${mlbTeamId}/affiliates");
    expect(mlbSource).toContain("getMinorLeagueTeamOverview");
  });

  it("exposes affiliate selection and preserves the MLB parent overview", () => {
    expect(overviewSource).toContain("Select minor league affiliate");
    expect(overviewSource).toContain("Minor-League Affiliate Overview");
    expect(overviewSource).toContain("Affiliated with {team.name}");
    expect(overviewSource).toContain(
      "The MLB parent overview remains available above."
    );
    expect(typeof getTeamAffiliates).toBe("function");
    expect(typeof getMinorLeagueTeamOverview).toBe("function");
  });

  it("keeps only competitive official affiliates in the selector", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            teams: [
              {
                id: 135,
                parentOrgId: 135,
                sport: { id: 1, name: "Major League Baseball" },
                league: { id: 104 },
              },
              {
                id: 3284,
                parentOrgId: 135,
                sport: { id: 21, name: "Minor League Baseball" },
                league: { id: 5468 },
              },
              {
                id: 3285,
                parentOrgId: 135,
                sport: { id: 21, name: "Minor League Baseball" },
                league: {},
              },
              {
                id: 4904,
                name: "El Paso Chihuahuas",
                abbreviation: "ELP",
                parentOrgId: 135,
                sport: { id: 11, name: "Triple-A" },
                league: { id: 112, name: "Pacific Coast League" },
              },
            ],
          }),
          { status: 200 }
        )
      )
    );

    await expect(getTeamAffiliates(135, 2099)).resolves.toEqual([
      {
        id: 4904,
        name: "El Paso Chihuahuas",
        abbr: "ELP",
        level: "Triple-A",
        levelId: 11,
        league: "Pacific Coast League",
      },
    ]);
  });

  it("reports an unavailable affiliate overview when no official metadata or metrics were returned", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ teams: [], stats: [] }), {
          status: 200,
        })
      )
    );
    await expect(
      getMinorLeagueTeamOverview(4904, 11, 2098)
    ).resolves.toBeNull();
  });

  it("maps official affiliate hitting and pitching metric keys without substituting values", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async url => {
        const payload = String(url).includes("group=hitting")
          ? {
              stats: [
                {
                  group: { displayName: "hitting" },
                  splits: [{ stat: { ops: ".797", homeRuns: 148 } }],
                },
              ],
            }
          : String(url).includes("group=pitching")
            ? {
                stats: [
                  {
                    group: { displayName: "pitching" },
                    splits: [{ stat: { era: "6.52", strikeOuts: 959 } }],
                  },
                ],
              }
            : {
                teams: [
                  {
                    id: 4904,
                    name: "El Paso Chihuahuas",
                    abbreviation: "ELP",
                    sport: { name: "Triple-A" },
                    league: { name: "Pacific Coast League" },
                    venue: { name: "Southwest University Park" },
                  },
                ],
              };
        return new Response(JSON.stringify(payload), { status: 200 });
      })
    );

    await expect(
      getMinorLeagueTeamOverview(4904, 11, 2096)
    ).resolves.toMatchObject({
      id: 4904,
      name: "El Paso Chihuahuas",
      level: "Triple-A",
      hitting: { ops: 0.797, homeRuns: 148 },
      pitching: { era: 6.52, strikeOuts: 959 },
      source: "MLB Stats API",
      freshness: "live",
    });
  });

  it("allows a recognized rookie-level schedule request while retaining explicit source-gap state for an empty offseason window", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ dates: [] }), { status: 200 })
      );
    vi.stubGlobal("fetch", fetchMock);
    const schedule = await getMinorLeagueTeamSchedule(410, 16, 2097, 14);
    expect(schedule).toMatchObject({
      games: [],
      status: "source-gap",
      source: "MLB Stats API",
    });
    expect(fetchMock.mock.calls[0][0]).toContain("sportIds=16");
  });
});
