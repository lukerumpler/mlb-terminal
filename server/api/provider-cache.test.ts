import { afterEach, describe, expect, it, vi } from "vitest";

const { readDurableCache, writeDurableCache } = vi.hoisted(() => ({
  readDurableCache: vi.fn().mockResolvedValue(null),
  writeDurableCache: vi.fn().mockResolvedValue(false),
}));
vi.mock("../durable-cache", () => ({ readDurableCache, writeDurableCache }));

import fangraphsHandler, {
  __resetFanGraphsProviderStateForTests,
  parseBaseballReferenceTeamWarHtml,
} from "./fangraphs-models.js";
import savantHandler, { __resetSavantStateForTests } from "./savant.js";
import ncaaHandler, { __resetNcaaProxyStateForTests } from "./ncaa.js";

type MockResponse = {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  setHeader: (name: string, value: string) => void;
  status: (code: number) => MockResponse;
  json: (payload: unknown) => MockResponse;
  end: () => MockResponse;
};

function response(): MockResponse {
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

function req(url: string) {
  const parsed = new URL(url, "https://skipbasebal-mm6hz9ps.manus.space");
  return {
    method: "GET",
    url,
    query: Object.fromEntries(parsed.searchParams.entries()),
    headers: {
      origin: "https://skipbasebal-mm6hz9ps.manus.space",
      "x-forwarded-for": "198.51.100.33",
    },
    socket: { remoteAddress: "198.51.100.33" },
  };
}

function html(team: string, odds: string, war: string) {
  return `<table><tr><th>Team</th><th>Playoff Odds</th><th>Team WAR</th></tr><tr><td>${team}</td><td>${odds}</td><td>${war}</td></tr></table>`;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  __resetSavantStateForTests();
  __resetFanGraphsProviderStateForTests();
  __resetNcaaProxyStateForTests();
});

describe("retired FanGraphs provider", () => {
  it("keeps parsing Baseball-Reference totals as a parser utility", () => {
    const body = `<table><tr><th>Rk</th><th>Total</th><th>All P</th></tr><tr><td>1</td><td><a href="/teams/SDP/2026.shtml">San Diego Padres</a></td><td>12.4</td><td>7.1</td></tr></table>`;
    expect(parseBaseballReferenceTeamWarHtml(body, 2026)).toEqual([
      expect.objectContaining({
        team: "San Diego Padres",
        battingWAR: null,
        pitchingWAR: null,
        totalWAR: 12.4,
      }),
    ]);
  });

  it("returns unavailable aggregate metadata without fetching any provider", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = response();
    await fangraphsHandler(
      req("/api/fangraphs-models?mode=aggregate&season=2026"),
      result
    );
    expect(result.statusCode).toBe(410);
    expect(result.body).toMatchObject({
      found: false,
      retired: true,
      season: 2026,
      teams: [],
      source: "FanGraphs retrieval disabled pending authorization",
      access: "authorization-required",
      freshness: "unavailable",
      statuses: {
        batting: "authorization-required",
        pitching: "authorization-required",
      },
    });
    expect(result.body.reason).toMatch(/authorized production access path/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns Team WAR unavailable until an authorized source connects, without fetching", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const result = response();
    await fangraphsHandler(
      req("/api/fangraphs-models?team=LAD&season=2026"),
      result
    );
    expect(result.statusCode).toBe(410);
    expect(result.body).toMatchObject({
      found: false,
      retired: true,
      season: 2026,
      teamAbbr: "LAD",
      source: "Authorized Team WAR source not connected",
      access: "authorization-required",
      freshness: "unavailable",
      playoffOdds: null,
      teamWar: null,
      teamWarMissReason: "authorization-required",
      statuses: {
        playoffOdds: "authorization-required",
        teamWar: "authorization-required",
      },
      swar: { value: null, mode: "unavailable", sources: [] },
    });
    expect(result.body.reason).toMatch(/authorized production access path/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("NCAA proxy error handling", () => {
  it("returns the upstream status without serializing the response object", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("NOT_FOUND", { status: 404 }))
    );
    const result = response();
    await ncaaHandler(req("/api/ncaa?path=/scores"), result);
    expect(result.statusCode).toBe(404);
    expect(result.body).toMatchObject({
      error: "NCAA API responded with 404",
      url: "https://ncaa-api.henrygd.me/scores",
    });
  });

  it("serves a source-labeled stale NCAA snapshot when a later refresh fails", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-08-26T00:00:00.000Z"));
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            standings: { conferences: [{ name: "Verified NCAA sample" }] },
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          }
        )
      )
      .mockResolvedValueOnce(
        new Response("busy", { status: 429, headers: { "Retry-After": "9" } })
      );
    vi.stubGlobal("fetch", fetchMock);

    const url = "/api/ncaa?path=/standings/baseball/d1&season=2099";
    const live = response();
    await ncaaHandler(req(url), live);
    expect(live.statusCode).toBe(200);
    expect(live.headers["X-Proxy-Freshness"]).toBe("fresh");

    vi.setSystemTime(new Date("2026-08-26T00:05:01.000Z"));
    const stale = response();
    await ncaaHandler(req(url), stale);
    expect(stale.statusCode).toBe(200);
    expect(stale.headers["X-Proxy-Cache"]).toBe("STALE");
    expect(stale.headers["X-Proxy-Freshness"]).toBe("stale-cached");
    expect(stale.headers["X-Proxy-Stale-Reason"]).toBe("upstream-rate-limit");
    expect(stale.headers["X-Proxy-Cached-At"]).toBe("2026-08-26T00:00:00.000Z");
    expect(stale.body).toMatchObject({
      standings: { conferences: [{ name: "Verified NCAA sample" }] },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("Baseball Savant provider cache", () => {
  it("serves repeated leaderboard reads from the provider cache", async () => {
    const csv = "player_id,launch_speed\n1,96.2\n";
    const fetchMock = vi.fn(
      async () =>
        new Response(csv, {
          status: 200,
          headers: { "content-type": "text/csv" },
        })
    );
    vi.stubGlobal("fetch", fetchMock);
    const first = response();
    const second = response();
    const url = "/api/savant?endpoint=team_exit_velocity&year=2013&team=TST";
    await savantHandler(req(url), first);
    await savantHandler(req(url), second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(second.headers["X-Provider-Cache"]).toBe("HIT");
    expect(second.body).toEqual([
      {
        launch_speed: 96.2,
        launch_angle: null,
        launch_speed_angle: null,
        bb_type: null,
        events: null,
        game_date: null,
      },
    ]);
  });

  it("trims verified team batted-ball rows for spray and contact rollups", async () => {
    const csv =
      "hc_x,hc_y,bb_type,launch_speed,estimated_woba_using_speedangle,events\n125,210,fly_ball,101.4,0.512,home_run\n";
    const fetchMock = vi.fn(
      async () =>
        new Response(csv, {
          status: 200,
          headers: { "content-type": "text/csv" },
        })
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = response();
    await savantHandler(
      req("/api/savant?endpoint=team_batted_balls&year=2011&team=LAD"),
      result
    );
    expect(result.statusCode).toBe(200);
    expect(result.body).toEqual([
      {
        hc_x: 125,
        hc_y: 210,
        bb_type: "fly_ball",
        launch_speed: 101.4,
        launch_angle: null,
        launch_speed_angle: null,
        xwoba: 0.512,
        events: "home_run",
      },
    ]);
  });

  it("serves verified stale Savant rows when a refresh connection terminates", async () => {
    vi.useFakeTimers();
    const csv = "player_id,launch_speed\n1,96.2\n";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(csv, {
          status: 200,
          headers: { "content-type": "text/csv" },
        })
      )
      .mockRejectedValueOnce(
        Object.assign(new Error("terminated"), { name: "AbortError" })
      );
    vi.stubGlobal("fetch", fetchMock);
    const url = "/api/savant?endpoint=team_exit_velocity&year=2010&team=LAX";
    const first = response();
    await savantHandler(req(url), first);
    vi.advanceTimersByTime(24 * 60 * 60_000 + 1);
    const stale = response();
    await savantHandler(req(url), stale);
    expect(stale.statusCode).toBe(200);
    expect(stale.headers["X-Provider-Cache"]).toBe("STALE");
    expect(stale.headers["X-Provider-Freshness"]).toBe("stale-cached");
    expect(stale.body).toEqual([
      {
        launch_speed: 96.2,
        launch_angle: null,
        launch_speed_angle: null,
        bb_type: null,
        events: null,
        game_date: null,
      },
    ]);
  });

  it("returns a bounded 429 with Retry-After when no verified Savant fallback exists", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("busy", { status: 429, headers: { "Retry-After": "8" } })
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = response();
    await savantHandler(req("/api/savant?endpoint=oaa&year=2012"), result);
    expect(result.statusCode).toBe(429);
    expect(result.headers["Retry-After"]).toBe("8");
    expect(result.body).toMatchObject({ error: "Savant returned 429" });
  });
});
