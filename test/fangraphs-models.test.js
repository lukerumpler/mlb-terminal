import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  default as handler,
  __resetFanGraphsProviderStateForTests,
  parseFanGraphsModelHtml,
  parseFanGraphsAggregateWarHtml,
  isFanGraphsProviderBlockedResponse,
  diagnoseFanGraphsTeamWarMiss,
} from "../server/api/fangraphs-models.js";

const overviewSource = readFileSync(
  path.resolve(import.meta.dirname, "../client/src/pages/OverviewPage.jsx"),
  "utf8"
);

function response() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(name, value) {
      this.headers[name] = String(value);
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  __resetFanGraphsProviderStateForTests();
});

describe("FanGraphs model source adapter", () => {
  it("parses team playoff odds and team WAR when the upstream exposes HTML tables", () => {
    const oddsHtml =
      "<p>Updated: Monday, August 17, 2026 11:50 PM ET</p><table><tr><th>Team</th><th>Playoff Odds</th><th>Projected Wins</th><th>Projected Losses</th></tr><tr><td>LAD</td><td>87.5%</td><td>95.4</td><td>66.6</td></tr></table>";
    const warHtml =
      "<table><tr><th>Team</th><th>WAR</th><th>Off WAR</th><th>Def WAR</th></tr><tr><td>LAD</td><td>42.7</td><td>29.1</td><td>8.4</td></tr></table>";
    const result = parseFanGraphsModelHtml({ oddsHtml, warHtml }, "LAD", 2026);
    expect(result.playoffOdds).toBe(87.5);
    expect(result.teamWar).toBe(42.7);
    expect(result.source).toBe("FanGraphs fixture parser only");
    expect(result.season).toBe(2026);
    expect(result.advancedMetrics.projectedWins).toBe(95.4);
    expect(result.advancedMetrics.projectedLosses).toBe(66.6);
    expect(result.advancedMetrics.offenseWar).toBe(29.1);
    expect(result.advancedMetrics.defenseWar).toBe(8.4);
    expect(result.providerUpdatedText).toBe(
      "Monday, August 17, 2026 11:50 PM ET"
    );
    expect(result.teamWarMissReason).toBeNull();
  });

  it("parses the live FanGraphs Team depth-chart column order for the Padres", () => {
    const warHtml =
      "<table><tr><th>Team</th><th>C</th><th>1B</th><th>2B</th><th>SS</th><th>3B</th><th>LF</th><th>CF</th><th>RF</th><th>DH</th><th>SP</th><th>RP</th><th>Bat</th><th>Pit</th><th>WAR</th></tr><tr><td>Padres</td><td>0.5</td><td>0.3</td><td>0.4</td><td>0.6</td><td>0.6</td><td>0.2</td><td>0.7</td><td>0.9</td><td>0.1</td><td>1.7</td><td>1.0</td><td>4.2</td><td>2.7</td><td>7.0</td></tr></table>";
    const result = parseFanGraphsModelHtml(
      { oddsHtml: "", warHtml },
      "SD",
      2026
    );

    expect(result.teamWar).toBe(7.0);
    expect(result.teamWarMissReason).toBeNull();
  });

  it("parses aggregate batting and pitching WAR by header name and computes total WAR", () => {
    const battingHtml =
      "<table><tr><th>Team</th><th>WAR</th></tr><tr><td>Los Angeles Dodgers</td><td>24.3</td></tr><tr><td>New York Yankees</td><td>21.1</td></tr></table>";
    const pitchingHtml =
      "<table><tr><th>Team</th><th>WAR</th></tr><tr><td>Los Angeles Dodgers</td><td>18.1</td></tr><tr><td>New York Yankees</td><td>17.2</td></tr></table>";
    const result = parseFanGraphsAggregateWarHtml(
      { battingHtml, pitchingHtml },
      2026
    );
    expect(result.teams).toContainEqual({
      team: "Los Angeles Dodgers",
      battingWAR: 24.3,
      pitchingWAR: 18.1,
      totalWAR: 42.4,
    });
    expect(result.teams).toContainEqual({
      team: "New York Yankees",
      battingWAR: 21.1,
      pitchingWAR: 17.2,
      totalWAR: 38.3,
    });
  });

  it("classifies Cloudflare challenge bodies as provider-blocked but not ordinary 403 pages", () => {
    expect(
      isFanGraphsProviderBlockedResponse(
        403,
        "<title>Just a moment...</title> Cloudflare challenge"
      )
    ).toBe(true);
    expect(
      isFanGraphsProviderBlockedResponse(403, "<html>Access denied</html>")
    ).toBe(false);
    expect(
      isFanGraphsProviderBlockedResponse(502, "<title>Just a moment...</title>")
    ).toBe(false);
  });

  it("returns null model values when the source markup is blocked or changed", () => {
    const result = parseFanGraphsModelHtml(
      { oddsHtml: "<html>challenge</html>", warHtml: "" },
      "LAD",
      2026
    );
    expect(result.playoffOdds).toBeNull();
    expect(result.teamWar).toBeNull();
    expect(result.advancedMetrics.projectedWins).toBeNull();
    expect(result.teamWarMissReason).toBe("no-tables");
  });

  it("classifies Team WAR parser misses without confusing changed markup and missing values with upstream protection", () => {
    const noTeamRow =
      "<table><tr><th>Team</th><th>WAR</th></tr><tr><td>LAD</td><td>7.0</td></tr></table>";
    const noWarValue =
      "<table><tr><th>Team</th><th>WAR</th></tr><tr><td>Padres</td><td>—</td></tr></table>";
    expect(diagnoseFanGraphsTeamWarMiss("<html>challenge</html>", "SD")).toBe(
      "no-tables"
    );
    expect(diagnoseFanGraphsTeamWarMiss(noTeamRow, "SD")).toBe("no-team-row");
    expect(diagnoseFanGraphsTeamWarMiss(noWarValue, "SD")).toBe("no-war-value");
  });

  it("does not call FanGraphs when the retired endpoint is requested", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("<title>Just a moment...</title> Cloudflare challenge", {
            status: 403,
          })
      )
    );
    const result = response();

    await handler(
      {
        method: "GET",
        url: "/api/fangraphs-models?team=SD&season=2026",
        headers: {},
        socket: { remoteAddress: "198.51.100.8" },
      },
      result
    );

    expect(fetch).not.toHaveBeenCalled();
    expect(result.statusCode).toBe(410);
    expect(result.body).toMatchObject({
      retired: true,
      access: "authorization-required",
      teamWarMissReason: "authorization-required",
    });
    expect(result.body.teamWar).toBeNull();
  });
});

describe("Overview model freshness and retry contract", () => {
  it("keeps Team Overview on the source-transparent Team WAR model boundary", () => {
    expect(overviewSource).toContain("getTeamModelSources");
    expect(overviewSource).toContain("authorization-required");
    expect(overviewSource).toContain(
      "authorized current-season Team WAR provider is not connected"
    );
    expect(overviewSource).toContain("setMlbRetryToken");
    expect(overviewSource).toMatch(/>\s*RETRY\s*<\/button>/);
  });
});
