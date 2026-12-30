import { applyCors, isRateLimited, rateLimitResponse } from "./_shared.js";

import { createHash } from "node:crypto";
import { readDurableCache, writeDurableCache } from "../durable-cache";
import {
  canAttemptProvider,
  hasAttemptedProviderToday,
  nextUtcMidnightMs,
  recordProviderAttempt,
  secondsUntilNextProviderAttempt,
  settleProviderAttempt,
  utcDayKey,
} from "./daily-provider-policy.js";
import { currentMlbSeason, isPlausibleSeason } from "../season.ts";
import {
  PROVIDER_REASON,
  providerError,
  upstreamMetadata,
  upstreamMetadataFromError,
  upstreamMetadataFromSettled,
} from "./provider-errors.js";
import {
  ANCHOR_CLOSE,
  CELL_BLOCK,
  CELL_CLOSE,
  CELL_WITH_ATTRS_BLOCK,
  ROW_BLOCK,
  ROW_CLOSE,
  TABLE_BLOCK,
  TABLE_CLOSE,
  closedBlocks,
  upToLastClose,
} from "./html-scan.js";

const TEAM_CODE = /^[A-Z]{2,3}$/;
const ODDS_URL = "https://www.fangraphs.com/standings/playoff-odds/fg/mlb";
const WAR_URL = "https://www.fangraphs.com/depthcharts.aspx?position=Team";
const AGGREGATE_WAR_URL = (season, stats) =>
  `https://www.fangraphs.com/leaders-legacy.aspx?pos=all&stats=${stats}&lg=all&qual=y&type=8&season=${season}&season1=${season}&month=0&ind=0&team=0%2Cts&rost=0&age=0%2C100&filter=&players=&page=1_50`;
const BASEBALL_REFERENCE_TEAM_WAR_URL = season =>
  `https://www.baseball-reference.com/leagues/team_compare.cgi?year=${season}&lg=MLB&stat=WAR`;
const UA = "Mozilla/5.0 (compatible; SKIPBaseball/1.0)";
const STALE_TTL_MS = 60 * 60_000;
const DEFAULT_COOLDOWN_MS = 30_000;
const FANGRAPHS_FAILURE_COOLDOWN_MS = 15_000;
const modelCache = new Map();
const modelInFlight = new Map();
const aggregateWarCache = new Map();
const aggregateWarInFlight = new Map();
const aggregateBackfillInFlight = new Map(); // A Baseball-Reference-only retry that is running right now
let fanGraphsCooldownUntil = 0;
const modelFailureCooldownUntil = new Map();
const modelDailyAttemptDay = new Map();
const aggregateAttempts = new Map();
/**
 * Retained as a migration-safe boundary for legacy callers. FanGraphs Team WAR
 * is not served as verified production data without an authorized source.
 */
export function ensureBackendTeamSwar(data) {
  if (!data || typeof data !== "object") return data;
  return {
    ...data,
    source: "Authorized Team WAR source not connected",
    teamWar: null,
    swar: { value: null, mode: "unavailable", sources: [] },
    statuses: { ...(data.statuses || {}), teamWar: "authorization-required" },
  };
}

const TEAM_NAME_ALIASES = {
  ARI: ["Diamondbacks"],
  ATH: ["Athletics"],
  ATL: ["Braves"],
  BAL: ["Orioles"],
  BOS: ["Red Sox"],
  CHC: ["Cubs"],
  CIN: ["Reds"],
  CLE: ["Guardians"],
  COL: ["Rockies"],
  CWS: ["White Sox"],
  DET: ["Tigers"],
  HOU: ["Astros"],
  KC: ["Royals"],
  KCR: ["Royals"],
  LAA: ["Angels"],
  LAD: ["Dodgers"],
  MIA: ["Marlins"],
  MIL: ["Brewers"],
  MIN: ["Twins"],
  NYM: ["Mets"],
  NYY: ["Yankees"],
  OAK: ["Athletics"],
  PHI: ["Phillies"],
  PIT: ["Pirates"],
  SD: ["Padres"],
  SEA: ["Mariners"],
  SF: ["Giants"],
  STL: ["Cardinals"],
  TB: ["Rays"],
  TEX: ["Rangers"],
  TOR: ["Blue Jays"],
  WSH: ["Nationals"],
};

export function __seedFanGraphsModelCacheForTests(
  teamAbbr,
  season,
  data,
  { expiresAt, staleExpiresAt } = {}
) {
  modelCache.set(modelKey(teamAbbr, season), {
    data,
    expiresAt: expiresAt ?? Date.now() - 1,
    staleExpiresAt: staleExpiresAt ?? Date.now() + 60_000,
  });
}

export function __resetFanGraphsProviderStateForTests() {
  modelCache.clear();
  modelInFlight.clear();
  aggregateWarCache.clear();
  aggregateWarInFlight.clear();
  aggregateBackfillInFlight.clear();
  modelFailureCooldownUntil.clear();
  modelDailyAttemptDay.clear();
  aggregateAttempts.clear();
  fanGraphsCooldownUntil = 0;
}

export function isFanGraphsProviderBlockedResponse(status, body) {
  return (
    Number(status) === 403 &&
    /cloudflare|just a moment|challenge/i.test(String(body || ""))
  );
}

function parseRetryAfterMs(response) {
  const value = response?.headers?.get?.("Retry-After");
  if (!value) return DEFAULT_COOLDOWN_MS;
  const seconds = Number(value);
  if (Number.isFinite(seconds))
    return Math.max(1_000, Math.min(120_000, seconds * 1_000));
  const date = Date.parse(value);
  return Number.isFinite(date)
    ? Math.max(1_000, Math.min(120_000, date - Date.now()))
    : DEFAULT_COOLDOWN_MS;
}

function durableFanGraphsKey(scope) {
  return `fangraphs:${createHash("sha256").update(scope).digest("hex")}`;
}

function modelKey(teamAbbr, season) {
  return `${teamAbbr}:${season}`;
}

function staleModel(cacheEntry) {
  return cacheEntry && cacheEntry.staleExpiresAt > Date.now()
    ? cacheEntry
    : null;
}

function stripTags(value) {
  return String(value || "")
    .replace(/<[^<>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function cellsFromRow(row) {
  return closedBlocks(row, CELL_BLOCK, CELL_CLOSE).map(match =>
    stripTags(match[1])
  );
}

function tablesFromHtml(html) {
  return closedBlocks(html, TABLE_BLOCK, TABLE_CLOSE).map(match => match[1]);
}

// Providers print negative WAR with ASCII hyphens, Unicode minus signs
// (U+2212, en/em dashes) or accounting parentheses. Reading "\u22121.2" as 1.2 would
// silently flip the sign, so normalise before matching.
function normalizeNegatives(value) {
  return String(value ?? "")
    .replace(/[\u2212\u2013\u2014\u2012]/g, "-")
    .replace(/,/g, "")
    .replace(/^\s*\((\d+(?:\.\d+)?)\)\s*$/, "-$1");
}

function numeric(value) {
  const match = normalizeNegatives(value).match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : null;
}

// League/total rows are not teams and must not become WAR entries.
const NON_TEAM_ROW = /^(total|totals|league|lg|mlb|average|avg|al|nl)$/i;

function findTeamRow(html, teamAbbr) {
  for (const table of tablesFromHtml(html)) {
    for (const row of closedBlocks(table, ROW_BLOCK, ROW_CLOSE)) {
      const cells = cellsFromRow(row[1]);
      if (cells.some(cell => matchesTeamName(cell, teamAbbr))) return cells;
    }
  }
  return null;
}

function parsePercentage(value) {
  const match = String(value || "").match(/(\d+(?:\.\d+)?)\s*%/);
  return match ? Number(match[1]) : null;
}

function normalizeMetricKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function matchesTeamName(cell, teamAbbr) {
  const upper = String(teamAbbr).toUpperCase();
  const aliases = [upper, ...(TEAM_NAME_ALIASES[upper] || [])];
  return aliases.some(alias =>
    new RegExp(
      `(?:^|\\s)${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`,
      "i"
    ).test(cell)
  );
}

function findTeamRowDetails(html, teamAbbr) {
  for (const table of tablesFromHtml(html)) {
    const tableRows = closedBlocks(table, ROW_BLOCK, ROW_CLOSE);
    const headerMatch = tableRows[0];
    const headers = headerMatch ? cellsFromRow(headerMatch[1]) : [];
    for (const row of tableRows) {
      const cells = cellsFromRow(row[1]);
      if (cells.some(cell => matchesTeamName(cell, teamAbbr))) {
        const metrics = {};
        cells.forEach((cell, index) => {
          const key = normalizeMetricKey(headers[index]);
          const value = numeric(cell);
          if (key && value != null) metrics[key] = value;
        });
        return { cells, metrics };
      }
    }
  }
  return null;
}

export function diagnoseFanGraphsTeamWarMiss(html, teamAbbr) {
  const tables = tablesFromHtml(html);
  if (!tables.length) return "no-tables";
  if (!findTeamRow(html, teamAbbr)) return "no-team-row";
  return "no-war-value";
}

export function parseFanGraphsProviderUpdatedText(html) {
  const text = stripTags(html);
  const match = text.match(/\bUpdated:\s*([^\n]+?\b(?:ET|EST|EDT))\b/i);
  return match ? match[1].trim() : null;
}

export function parseFanGraphsModelHtml(
  { oddsHtml, warHtml },
  teamAbbr,
  season = currentMlbSeason()
) {
  const oddsDetails = findTeamRowDetails(oddsHtml, teamAbbr);
  const warDetails = findTeamRowDetails(warHtml, teamAbbr);
  const oddsRow = oddsDetails?.cells || findTeamRow(oddsHtml, teamAbbr);
  const warRow = warDetails?.cells || findTeamRow(warHtml, teamAbbr);
  const metrics = {
    ...(oddsDetails?.metrics || {}),
    ...(warDetails?.metrics || {}),
  };
  const pick = (...keys) =>
    keys.map(key => metrics[key]).find(value => value != null) ?? null;
  const playoffOdds =
    pick(
      "make_playoffs",
      "playoff_odds",
      "make_postseason",
      "postseason_odds"
    ) ??
    (oddsRow
      ? (oddsRow.map(parsePercentage).find(value => value != null) ?? null)
      : null);
  const teamWar =
    pick("war", "team_war", "total_war") ??
    (warRow
      ? (warRow.map(numeric).find(value => value != null) ?? null)
      : null);
  return {
    playoffOdds,
    teamWar,
    teamWarMissReason:
      teamWar == null ? diagnoseFanGraphsTeamWarMiss(warHtml, teamAbbr) : null,
    season,
    teamAbbr,
    source: "FanGraphs fixture parser only",
    sourceUrls: { playoffOdds: ODDS_URL, teamWar: WAR_URL },
    providerUpdatedText: parseFanGraphsProviderUpdatedText(oddsHtml),
    advancedMetrics: {
      projectedWins: pick("projected_wins", "proj_w", "wins", "w"),
      projectedLosses: pick("projected_losses", "proj_l", "losses", "l"),
      projectedRuns: pick("projected_runs", "runs", "r"),
      projectedRunsAllowed: pick(
        "projected_runs_allowed",
        "runs_allowed",
        "ra"
      ),
      offenseWar: pick("offense_war", "off_war", "batting_war"),
      defenseWar: pick("defense_war", "def_war", "fielding_war"),
      bullpenWar: pick("bullpen_war", "relief_war"),
      projectedWrcPlus: pick("projected_wrc_plus", "wrc_plus"),
      projectedFip: pick("projected_fip", "fip"),
    },
  };
}

export function parseFanGraphsAggregateWarHtml(
  { battingHtml, pitchingHtml },
  season = currentMlbSeason()
) {
  const parseRows = html => {
    const rows = new Map();
    for (const table of tablesFromHtml(html)) {
      const matches = closedBlocks(table, ROW_BLOCK, ROW_CLOSE);
      if (!matches.length) continue;
      const headers = cellsFromRow(matches[0][1]);
      const teamIndex = headers.findIndex(
        header =>
          normalizeMetricKey(header) === "team" ||
          normalizeMetricKey(header).includes("team")
      );
      const warIndex = headers.findIndex(
        header =>
          normalizeMetricKey(header) === "war" ||
          normalizeMetricKey(header).endsWith("_war")
      );
      if (teamIndex < 0 || warIndex < 0) continue;
      for (const match of matches.slice(1)) {
        const cells = cellsFromRow(match[1]);
        const team = cells[teamIndex];
        const war = numeric(cells[warIndex]);
        if (
          team &&
          !NON_TEAM_ROW.test(team) &&
          war != null &&
          !rows.has(team)
        ) {
          rows.set(team, war);
        }
      }
      if (rows.size) break;
    }
    return rows;
  };
  const batting = parseRows(battingHtml);
  const pitching = parseRows(pitchingHtml);
  const names = new Set([...batting.keys(), ...pitching.keys()]);
  return {
    season,
    teams: [...names].map(team => ({
      team,
      battingWAR: batting.get(team) ?? null,
      pitchingWAR: pitching.get(team) ?? null,
      totalWAR:
        batting.has(team) && pitching.has(team)
          ? Number((batting.get(team) + pitching.get(team)).toFixed(1))
          : null,
    })),
  };
}

export function parseBaseballReferenceTeamWarHtml(
  html,
  season = currentMlbSeason()
) {
  const teams = [];
  const seen = new Set();
  const strip = value =>
    String(value || "")
      .replace(/<[^<>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  // Expand colspan so a header like <th colspan=2> keeps later columns aligned
  // with their data cells.
  const expandedCells = (rowHtml, transform) => {
    const out = [];
    for (const match of closedBlocks(
      rowHtml,
      CELL_WITH_ATTRS_BLOCK,
      CELL_CLOSE
    )) {
      const span = Math.min(
        Math.max(
          Number((match[2].match(/colspan\s*=\s*["']?(\d+)/i) || [])[1]) || 1,
          1
        ),
        20
      );
      const value = transform(strip(match[3]));
      for (let i = 0; i < span; i += 1) out.push(value);
    }
    return out;
  };
  const tables = tablesFromHtml(html);
  for (const tableHtml of tables) {
    const rows = closedBlocks(tableHtml, ROW_BLOCK, ROW_CLOSE);
    // The real header row is the one that names a WAR or team column; an
    // over-header row (grouped columns) must not be mistaken for it.
    let headers = [];
    for (const row of rows) {
      if (!/<th/i.test(row[1])) continue;
      const candidate = expandedCells(row[1], value => value.toLowerCase());
      if (candidate.some(h => /war|^tm$|^team$/.test(h))) {
        headers = candidate;
        break;
      }
    }
    const warHeaderIndex = headers.findIndex(header =>
      /^(t?war|total war|war total)$/.test(header)
    );
    const defensiveIndex = headers.findIndex(
      header => /def|fld|field|dwar/.test(header) && !/off/.test(header)
    );
    const columnIndex = pattern =>
      headers.findIndex(header => pattern.test(header));
    // FanGraphs' "batting WAR" is position-player WAR (it includes defense and
    // positional adjustment), so only a comparable Baseball-Reference column may
    // fill battingWAR. oWAR is the offence-only component: keep it separate and
    // never average it with FanGraphs batting WAR.
    const battingIndex = columnIndex(
      /^(batting war|bat war|position war|position players war|pos war)$/
    );
    const offensiveIndex = columnIndex(/^(owar|offensive war|off war)$/);
    const pitchingIndex = columnIndex(/^(pitching war|pit war|pwar)$/);
    for (const rowMatch of rows) {
      const rowHtml = rowMatch[1];
      const teamLink = upToLastClose(rowHtml, ANCHOR_CLOSE).match(
        new RegExp(
          `<a[^<>]+href=["']/teams/[^/<>]+/${season}\\.shtml[^"'<>]*["'][^<>]*>([\\s\\S]*?)<\\/a>`,
          "i"
        )
      );
      if (!teamLink) continue;
      const team = strip(teamLink[1]);
      if (!team || NON_TEAM_ROW.test(team) || seen.has(team)) continue;
      const cells = expandedCells(rowHtml, value => value);
      const teamIndex = cells.findIndex(cell => cell === team);
      const at = index =>
        index >= 0 && index < cells.length ? numeric(cells[index]) : null;
      const totalWar =
        warHeaderIndex >= 0 && warHeaderIndex < cells.length
          ? at(warHeaderIndex)
          : teamIndex >= 0
            ? at(teamIndex + 1)
            : null;
      if (totalWar == null) continue;
      const defensiveWAR = at(defensiveIndex);
      const offensiveWAR = at(offensiveIndex);
      seen.add(team);
      teams.push({
        team,
        battingWAR: at(battingIndex),
        pitchingWAR: at(pitchingIndex),
        totalWAR: totalWar,
        ...(defensiveWAR != null ? { defensiveWAR } : {}),
        ...(offensiveWAR != null ? { offensiveWAR } : {}),
        season,
      });
    }
  }
  return teams;
}

async function loadBaseballReferenceAggregateWar(
  season,
  { timeoutMs = 10_000 } = {}
) {
  const sourceUrl = BASEBALL_REFERENCE_TEAM_WAR_URL(season);
  const html = await fetchHtml(sourceUrl, "Baseball-Reference", timeoutMs);
  const teams = parseBaseballReferenceTeamWarHtml(html, season);
  if (!teams.length) {
    const error = new Error(
      "Baseball-Reference aggregate Team WAR unavailable"
    );
    error.status = 502;
    throw error;
  }
  return {
    found: true,
    season,
    teams,
    source: "Baseball-Reference",
    sourceUrls: { aggregate: sourceUrl },
    retrievedAt: new Date().toISOString(),
    freshness: "live",
    fallback: true,
    statuses: {
      batting: "not-provided",
      pitching: "not-provided",
      teamWar: "fallback-live",
    },
  };
}

async function fetchHtml(url, provider = "FanGraphs", timeoutMs = 10_000) {
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml,*/*",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      const retryAfterMs =
        response.status === 429 ? parseRetryAfterMs(response) : 0;
      let providerBlocked = false;
      if (response.status === 403) {
        const body = await response.text().catch(() => "");
        providerBlocked = isFanGraphsProviderBlockedResponse(
          response.status,
          body
        );
      }
      throw Object.assign(
        new Error(`${provider} returned HTTP ${response.status}`),
        {
          status: response.status,
          retryAfterMs,
          providerBlocked,
          errorType: "http",
          provider,
          url,
        }
      );
    }
    return response.text();
  } catch (error) {
    if (!error?.errorType) {
      error.errorType = error?.name === "AbortError" ? "timeout" : "network";
    }
    if (!error.provider) error.provider = provider;
    if (!error.url) error.url = url;
    throw error;
  }
}

// Section: Asking only Baseball-Reference again
// A refresh where FanGraphs answered but Baseball-Reference did not leaves bWAR missing. FanGraphs already gave us its data for
// the day (and it is the provider we protect the most), so we never ask it again. We only ask Baseball-Reference again,
// inside the same budget as any other retry (PROVIDER_RETRY_MAX_PER_DAY attempts, PROVIDER_RETRY_MIN_GAP_SECONDS apart).

function baseballReferenceBackfillDue(key, cached) {
  const snapshots = cached.data?.providerSnapshots;
  if (!snapshots?.fanGraphs || snapshots.baseballReference) {
    return false; // Nothing is missing, or FanGraphs is the one that is missing
  }
  if (cached.fromDurable) {
    return false; // Another instance made this snapshot, its own budget is not ours to spend
  }
  return canAttemptProvider(aggregateAttempts.get(key), Date.now()); // Still inside the daily budget and past the minimum gap
}

async function backfillBaseballReference(key, season, cached) {
  /*
  Our "backfillBaseballReference" is a function that asks Baseball-Reference again for a snapshot that is missing it. When we give it:
                  the cache key, the season, and the snapshot we already have (it has FanGraphs but not Baseball-Reference)
  it returns to us:
                  the snapshot with Baseball-Reference filled in, or the same snapshot if Baseball-Reference is still down
  */
  aggregateAttempts.set(
    key,
    recordProviderAttempt(aggregateAttempts.get(key), Date.now())
  ); // Count this attempt and mark it as running
  let outcome = "partial"; // Still missing unless it works
  let data = cached.data;
  try {
    const baseballReference = await loadBaseballReferenceAggregateWar(season, {
      timeoutMs: 5_000,
    }); // A shorter wait, because a visitor is waiting on this
    data = {
      ...cached.data,
      providerSnapshots: {
        ...cached.data.providerSnapshots,
        baseballReference,
      },
      statuses: { ...cached.data.statuses, baseballReference: "live" },
    };
    outcome = "success"; // Both providers are in now, so this is final for the day
    aggregateWarCache.set(key, { ...cached, data }); // Same freshness as before, it still ends at UTC midnight
    void writeDurableCache({
      cacheKey: durableFanGraphsKey(`aggregate-blended-v3:${season}`),
      source: data.source || "FanGraphs",
      data,
      freshUntil: new Date(cached.expiresAt),
      staleUntil: new Date(cached.staleExpiresAt),
      lastAttemptDay: utcDayKey(),
    });
  } catch (error) {
    if (error?.providerBlocked) {
      outcome = "blocked"; // A block is final for the day, retrying it only makes it last longer
    }
  }
  aggregateAttempts.set(
    key,
    settleProviderAttempt(aggregateAttempts.get(key), outcome)
  );
  return data;
}

export async function loadAggregateWar(season) {
  const key = String(season);
  let cached = aggregateWarCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    const backfill = aggregateBackfillInFlight.get(key); // Someone is already asking Baseball-Reference again
    if (backfill) {
      return { data: await backfill, cache: "COALESCED" }; // Wait for that one answer instead of asking again
    }
    if (baseballReferenceBackfillDue(key, cached)) {
      const attempt = backfillBaseballReference(key, season, cached);
      aggregateBackfillInFlight.set(key, attempt);
      try {
        return { data: await attempt, cache: "MISS" }; // We went upstream, so this is not a plain hit
      } finally {
        if (aggregateBackfillInFlight.get(key) === attempt) {
          aggregateBackfillInFlight.delete(key);
        }
      }
    }
    return { data: cached.data, cache: "HIT" };
  }
  if (
    process.env.NODE_ENV !== "test" &&
    (!cached || cached.expiresAt <= Date.now())
  ) {
    const durable = await readDurableCache(
      durableFanGraphsKey(`aggregate-blended-v3:${season}`)
    );
    if (durable) {
      cached = {
        data: durable.data,
        expiresAt: new Date(durable.freshUntil).getTime(),
        staleExpiresAt: new Date(durable.staleUntil).getTime(),
        fromDurable: true, // Another instance made this one, so we do not retry on its behalf
      };
      aggregateWarCache.set(key, cached);
      if (cached.expiresAt > Date.now())
        return { data: cached.data, cache: "DURABLE-HIT" };
    }
  }
  const day = utcDayKey();
  const existing = aggregateWarInFlight.get(key);
  if (existing) return { data: await existing, cache: "COALESCED" };
  const attemptState = aggregateAttempts.get(key);
  if (!canAttemptProvider(attemptState, Date.now())) {
    if (cached)
      return {
        data: { ...cached.data, freshness: "daily-cached" },
        cache: "DAILY",
      };
    const wait = secondsUntilNextProviderAttempt(attemptState, Date.now());
    throw providerError(
      PROVIDER_REASON.RETRY_GATED,
      "FanGraphs aggregate daily refresh already attempted",
      {
        status: 429,
        retryAfterSeconds:
          wait ?? Math.ceil((nextUtcMidnightMs() - Date.now()) / 1000),
      }
    );
  }
  if (fanGraphsCooldownUntil > Date.now()) {
    if (cached && cached.staleExpiresAt > Date.now())
      return {
        data: {
          ...cached.data,
          freshness: "stale-cached",
          staleReason: "FanGraphs rate limit cooldown",
        },
        cache: "STALE",
      };
    throw providerError(
      PROVIDER_REASON.COOLDOWN,
      "FanGraphs aggregate rate limit cooldown active",
      {
        status: 429,
        retryAfterSeconds: Math.ceil(
          (fanGraphsCooldownUntil - Date.now()) / 1000
        ),
      }
    );
  }
  aggregateAttempts.set(key, recordProviderAttempt(attemptState, Date.now()));
  let baseballReferenceBlocked = false; // Did Baseball-Reference actively block us in this refresh?
  let baseballReferenceError = null;
  const request = (async () => {
    // Baseball-Reference does not depend on FanGraphs, so we ask it right now instead of waiting for FanGraphs to finish.
    // A cold load then takes as long as the slower website instead of both added together. We still make exactly one
    // Baseball-Reference request per refresh, because this same request is also our backup further down.
    // We catch its failure right here, so an error that shows up while FanGraphs is still loading can never become an
    // unhandled rejection that nobody was waiting for.
    const baseballReferenceAttempt = loadBaseballReferenceAggregateWar(
      season
    ).then(
      value => value, // It worked, keep the answer
      error => {
        baseballReferenceBlocked = Boolean(error?.providerBlocked); // Remember if it is a block, a block is final for the day
        baseballReferenceError = error;
        return null; // It failed, keep null instead of an error
      }
    );
    const [battingResult, pitchingResult] = await Promise.allSettled([
      fetchHtml(AGGREGATE_WAR_URL(season, "bat")),
      fetchHtml(AGGREGATE_WAR_URL(season, "pit")),
    ]);
    const throttled = [battingResult, pitchingResult].filter(
      result => result.status === "rejected" && result.reason?.status === 429
    );
    if (throttled.length)
      fanGraphsCooldownUntil = Math.max(
        fanGraphsCooldownUntil,
        Date.now() +
          Math.max(
            ...throttled.map(
              result => result.reason?.retryAfterMs || DEFAULT_COOLDOWN_MS
            )
          )
      );
    const parsed = parseFanGraphsAggregateWarHtml(
      {
        battingHtml:
          battingResult.status === "fulfilled" ? battingResult.value : "",
        pitchingHtml:
          pitchingResult.status === "fulfilled" ? pitchingResult.value : "",
      },
      season
    );
    const hasRows = parsed.teams.some(team => team.totalWAR != null);
    if (!hasRows) {
      const baseballReference = await baseballReferenceAttempt;
      if (baseballReference) {
        return {
          ...baseballReference,
          providerSnapshots: {
            fanGraphs: null,
            baseballReference,
          },
        };
      }
      // Preserve the FanGraphs error contract when both providers fail.
      // The caller will serve an already-cached aggregate snapshot if one exists.
      const providerBlocked = [battingResult, pitchingResult].some(
        result => result.status === "rejected" && result.reason?.providerBlocked
      );
      const reason = throttled.length
        ? PROVIDER_REASON.RATE_LIMITED
        : providerBlocked || baseballReferenceBlocked
          ? PROVIDER_REASON.PROVIDER_BLOCKED
          : PROVIDER_REASON.PROVIDER_ERROR;
      const upstream = [
        upstreamMetadataFromSettled(battingResult, {
          source: "fanGraphs-batting",
          url: AGGREGATE_WAR_URL(season, "bat"),
        }),
        upstreamMetadataFromSettled(pitchingResult, {
          source: "fanGraphs-pitching",
          url: AGGREGATE_WAR_URL(season, "pit"),
        }),
        baseballReferenceError
          ? upstreamMetadataFromError(baseballReferenceError, {
              source: "baseballReference-team-war",
              url: BASEBALL_REFERENCE_TEAM_WAR_URL(season),
            })
          : upstreamMetadata({
              source: "baseballReference-team-war",
              url: BASEBALL_REFERENCE_TEAM_WAR_URL(season),
              status: 200,
            }),
      ];
      const message = providerBlocked
        ? "FanGraphs provider blocked the aggregate WAR request"
        : "FanGraphs aggregate Team WAR unavailable";
      const error = providerError(reason, message, {
        status: throttled.length ? 429 : 502,
        retryAfterSeconds: throttled.length
          ? Math.ceil(
              Math.max(
                ...throttled.map(
                  result => result.reason?.retryAfterMs || DEFAULT_COOLDOWN_MS
                )
              ) / 1000
            )
          : undefined,
        upstream,
        detail: message,
      });
      /* Keep this diagnostic branch explicit: the aggregate parser must never
       * turn an empty or blocked provider response into a plausible-looking WAR. */
      error.providerBlocked = providerBlocked;
      throw error;
    }
    const baseballReference = await baseballReferenceAttempt;
    const fanGraphs = {
      found: hasRows,
      season,
      teams: parsed.teams,
      source: "FanGraphs",
      sourceUrls: {
        batting: AGGREGATE_WAR_URL(season, "bat"),
        pitching: AGGREGATE_WAR_URL(season, "pit"),
      },
      retrievedAt: new Date().toISOString(),
      freshness: "live",
    };
    return {
      ...fanGraphs,
      providerSnapshots: { fanGraphs, baseballReference },
      statuses: {
        batting:
          battingResult.status === "fulfilled" && battingResult.value
            ? "live"
            : "upstream-unavailable",
        pitching:
          pitchingResult.status === "fulfilled" && pitchingResult.value
            ? "live"
            : "upstream-unavailable",
        baseballReference: baseballReference ? "live" : "upstream-unavailable",
      },
    };
  })();
  aggregateWarInFlight.set(key, request);
  try {
    const data = await request;
    // FanGraphs answered but Baseball-Reference did not: we may ask Baseball-Reference again later, unless it blocked us
    const onlyBaseballReferenceMissing =
      Boolean(data.providerSnapshots?.fanGraphs) &&
      !data.providerSnapshots?.baseballReference;
    let outcome = "success";
    if (onlyBaseballReferenceMissing) {
      outcome = baseballReferenceBlocked ? "blocked" : "partial";
    }
    aggregateAttempts.set(
      key,
      settleProviderAttempt(aggregateAttempts.get(key), outcome)
    );
    const expiresAt = nextUtcMidnightMs();
    const staleExpiresAt = expiresAt + STALE_TTL_MS;
    aggregateWarCache.set(key, {
      data,
      expiresAt,
      staleExpiresAt,
    });
    void writeDurableCache({
      cacheKey: durableFanGraphsKey(`aggregate-blended-v3:${season}`),
      source: data.source || "FanGraphs",
      data,
      freshUntil: new Date(expiresAt),
      staleUntil: new Date(staleExpiresAt),
      lastAttemptDay: day,
    });
    return { data, cache: "MISS" };
  } catch (error) {
    // A block (Cloudflare challenge) is final for the day; any other failure may be
    // retried later within the bounded budget.
    aggregateAttempts.set(
      key,
      settleProviderAttempt(
        aggregateAttempts.get(key),
        error.providerBlocked ? "blocked" : "failed"
      )
    );
    if (cached && cached.staleExpiresAt > Date.now())
      return {
        data: {
          ...cached.data,
          freshness: "stale-cached",
          staleReason:
            error.status === 429
              ? "FanGraphs rate limit"
              : "FanGraphs upstream unavailable",
        },
        cache: "STALE",
      };
    throw error;
  } finally {
    if (aggregateWarInFlight.get(key) === request)
      aggregateWarInFlight.delete(key);
  }
}

function retiredFanGraphsResponse({ season, teamAbbr, aggregate = false }) {
  if (aggregate) {
    return {
      found: false,
      retired: true,
      season,
      teams: [],
      source: "FanGraphs retrieval disabled pending authorization",
      access: "authorization-required",
      freshness: "unavailable",
      statuses: {
        batting: "authorization-required",
        pitching: "authorization-required",
      },
      reason:
        "SKIP does not retrieve or serve FanGraphs data without an authorized production access path.",
    };
  }
  return {
    found: false,
    retired: true,
    season,
    teamAbbr,
    source: "Authorized Team WAR source not connected",
    access: "authorization-required",
    freshness: "unavailable",
    playoffOdds: null,
    teamWar: null,
    teamWarMissReason: "authorization-required",
    advancedMetrics: {},
    statuses: {
      playoffOdds: "authorization-required",
      teamWar: "authorization-required",
    },
    swar: { value: null, mode: "unavailable", sources: [] },
    reason:
      "SKIP does not retrieve or serve FanGraphs data without an authorized production access path.",
  };
}

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET")
    return res.status(405).json({ error: "Method not allowed" });
  const url = new URL(req.url, "https://placeholder.invalid");
  const teamAbbr = String(url.searchParams.get("team") || "")
    .trim()
    .toUpperCase();
  const seasonValue = Number(
    url.searchParams.get("season") || currentMlbSeason()
  );
  const season = Number.isInteger(seasonValue)
    ? seasonValue
    : currentMlbSeason();
  // Each distinct season is an upstream fetch and a cache key; bound it.
  if (!isPlausibleSeason(season)) {
    return res.status(400).json({
      error: `season must be an integer from 1901 to ${currentMlbSeason() + 1}`,
    });
  }
  if (url.searchParams.get("mode") === "aggregate") {
    return res.status(410).json({
      ...retiredFanGraphsResponse({ season, aggregate: true }),
      servedAt: new Date().toISOString(),
    });
  }
  if (!TEAM_CODE.test(teamAbbr))
    return res
      .status(400)
      .json({ error: "Missing or invalid team abbreviation" });
  return res.status(410).json({
    ...retiredFanGraphsResponse({ season, teamAbbr }),
    servedAt: new Date().toISOString(),
  });
  if (url.searchParams.get("mode") === "aggregate") {
    if (isRateLimited(req, "fangraphs")) return rateLimitResponse(res);
    try {
      const result = await loadAggregateWar(season);
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=3600, stale-while-revalidate=1800"
      );
      res.setHeader("X-Provider-Cache", result.cache);
      return res
        .status(200)
        .json({ ...result.data, servedAt: new Date().toISOString() });
    } catch (error) {
      if (error?.retryAfterSeconds)
        res.setHeader("Retry-After", String(error.retryAfterSeconds));
      return res.status(error?.status || 502).json({
        found: false,
        season,
        teams: [],
        statuses: { batting: "unavailable", pitching: "unavailable" },
        providerBlocked: Boolean(error?.providerBlocked),
        reason: error?.reason || PROVIDER_REASON.PROVIDER_ERROR,
        error: error?.providerBlocked
          ? "FanGraphs provider blocked the aggregate WAR request"
          : "FanGraphs aggregate Team WAR unavailable",
        detail: error?.detail || error?.message,
        retryAfterSeconds: error?.retryAfterSeconds ?? null,
        upstream: error?.upstream || [],
      });
    }
  }
  if (!TEAM_CODE.test(teamAbbr))
    return res
      .status(400)
      .json({ error: "Missing or invalid team abbreviation" });

  const key = modelKey(teamAbbr, season);
  let cached = modelCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=900, stale-while-revalidate=1800"
    );
    res.setHeader("X-Provider-Cache", "HIT");
    return res.status(200).json({
      ...cached.data,
      freshness: "cached",
      servedAt: new Date().toISOString(),
    });
  }
  if (
    process.env.NODE_ENV !== "test" &&
    (!cached || cached.expiresAt <= Date.now())
  ) {
    const durable = await readDurableCache(
      durableFanGraphsKey(`model:${teamAbbr}:${season}`)
    );
    if (durable) {
      cached = {
        data: durable.data,
        expiresAt: new Date(durable.freshUntil).getTime(),
        staleExpiresAt: new Date(durable.staleUntil).getTime(),
      };
      modelCache.set(key, cached);
      if (cached.expiresAt > Date.now()) {
        res.setHeader("X-Provider-Cache", "DURABLE-HIT");
        return res.status(200).json({
          ...cached.data,
          freshness: "cached",
          servedAt: new Date().toISOString(),
        });
      }
    }
  }

  const day = utcDayKey();
  const existing = modelInFlight.get(key);
  if (existing) {
    try {
      const data = await existing;
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=900, stale-while-revalidate=1800"
      );
      res.setHeader("X-Provider-Cache", "COALESCED");
      return res.status(200).json({
        ...data,
        freshness: "live",
        servedAt: new Date().toISOString(),
      });
    } catch (error) {
      if (error?.retryAfterSeconds)
        res.setHeader("Retry-After", String(error.retryAfterSeconds));
      return res.status(error?.status || 502).json(
        error?.payload || {
          error: error?.message || "FanGraphs request failed",
          providerBlocked: Boolean(error?.providerBlocked),
          reason: error?.reason || PROVIDER_REASON.PROVIDER_ERROR,
          detail: error?.detail || error?.message,
          upstream: error?.upstream || [],
        }
      );
    }
  }

  if (hasAttemptedProviderToday(modelDailyAttemptDay.get(key), Date.now())) {
    if (cached) {
      res.setHeader("X-Provider-Cache", "DAILY");
      return res.status(200).json({
        ...cached.data,
        freshness: "daily-cached",
        servedAt: new Date().toISOString(),
      });
    }
    const staleDaily = staleModel(cached);
    if (staleDaily) {
      res.setHeader("X-Provider-Cache", "STALE");
      return res.status(200).json({
        ...staleDaily.data,
        freshness: "stale-cached",
        servedAt: new Date().toISOString(),
        staleReason: "FanGraphs daily refresh already attempted",
      });
    }
    const retryAfterSeconds = Math.ceil(
      (nextUtcMidnightMs() - Date.now()) / 1000
    );
    res.setHeader("Retry-After", String(retryAfterSeconds));
    return res.status(429).json({
      error: "FanGraphs daily refresh already attempted",
      reason: PROVIDER_REASON.RETRY_GATED,
      detail:
        "The provider refresh has already been attempted for the current UTC day.",
      retryAfter: retryAfterSeconds,
      retryAfterSeconds,
      upstream: [],
    });
  }

  const stale = staleModel(cached);
  if (fanGraphsCooldownUntil > Date.now()) {
    if (stale) {
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=60, stale-while-revalidate=300"
      );
      res.setHeader("X-Provider-Cache", "STALE");
      return res.status(200).json({
        ...stale.data,
        freshness: "stale-cached",
        servedAt: new Date().toISOString(),
        staleReason: "FanGraphs rate limit cooldown",
      });
    }
    const retryAfter = Math.ceil((fanGraphsCooldownUntil - Date.now()) / 1000);
    res.setHeader("Retry-After", String(retryAfter));
    return res.status(429).json({
      error: "FanGraphs rate limit cooldown active",
      reason: PROVIDER_REASON.COOLDOWN,
      detail:
        "FanGraphs returned a rate-limit response; the proxy is waiting before retrying.",
      retryAfter,
      retryAfterSeconds: retryAfter,
      upstream: [],
    });
  }
  const failureUntil = modelFailureCooldownUntil.get(key) || 0;
  if (failureUntil > Date.now()) {
    if (stale) {
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=60, stale-while-revalidate=300"
      );
      res.setHeader("X-Provider-Cache", "STALE");
      return res.status(200).json({
        ...stale.data,
        freshness: "stale-cached",
        servedAt: new Date().toISOString(),
        staleReason: "FanGraphs recent upstream failure",
      });
    }
    const retryAfter = Math.ceil((failureUntil - Date.now()) / 1000);
    res.setHeader("Retry-After", String(retryAfter));
    return res.status(429).json({
      error: "FanGraphs temporary upstream cooldown active",
      reason: PROVIDER_REASON.COOLDOWN,
      detail:
        "A recent FanGraphs failure is being cooled down before another request.",
      retryAfter,
      retryAfterSeconds: retryAfter,
      upstream: [],
    });
  }
  if (failureUntil) modelFailureCooldownUntil.delete(key);

  if (isRateLimited(req, "fangraphs")) return rateLimitResponse(res);
  modelDailyAttemptDay.set(key, day);
  const upstreamRequest = (async () => {
    const retrievedAt = new Date().toISOString();
    const [oddsResult, warResult] = await Promise.allSettled([
      fetchHtml(ODDS_URL),
      fetchHtml(WAR_URL),
    ]);
    const throttledResults = [oddsResult, warResult].filter(
      result => result.status === "rejected" && result.reason?.status === 429
    );
    const rateLimited = throttledResults.length > 0;
    if (rateLimited) {
      const cooldownMs = Math.max(
        ...throttledResults.map(
          result => result.reason?.retryAfterMs || DEFAULT_COOLDOWN_MS
        )
      );
      fanGraphsCooldownUntil = Math.max(
        fanGraphsCooldownUntil,
        Date.now() + cooldownMs
      );
    }
    const parsed = parseFanGraphsModelHtml(
      {
        oddsHtml: oddsResult.status === "fulfilled" ? oddsResult.value : "",
        warHtml: warResult.status === "fulfilled" ? warResult.value : "",
      },
      teamAbbr,
      season
    );
    if (
      !parsed.found &&
      oddsResult.status === "rejected" &&
      warResult.status === "rejected"
    ) {
      const retryAfter = rateLimited
        ? Math.ceil(
            Math.max(
              ...throttledResults.map(
                result => result.reason?.retryAfterMs || DEFAULT_COOLDOWN_MS
              )
            ) / 1000
          )
        : undefined;
      const providerBlocked = [oddsResult, warResult].some(
        result => result.status === "rejected" && result.reason?.providerBlocked
      );
      const reason = rateLimited
        ? PROVIDER_REASON.RATE_LIMITED
        : providerBlocked
          ? PROVIDER_REASON.PROVIDER_BLOCKED
          : PROVIDER_REASON.PROVIDER_ERROR;
      const upstream = [
        upstreamMetadataFromSettled(oddsResult, {
          source: "fanGraphs-playoff-odds",
          url: ODDS_URL,
        }),
        upstreamMetadataFromSettled(warResult, {
          source: "fanGraphs-depth-charts",
          url: WAR_URL,
        }),
      ];
      const message = rateLimited
        ? "FanGraphs rate limited both model sources"
        : providerBlocked
          ? "FanGraphs provider blocked the model request"
          : "FanGraphs model sources unavailable";
      const error = providerError(reason, message, {
        status: rateLimited ? 429 : 502,
        retryAfterSeconds: retryAfter,
        upstream,
        detail: message,
      });
      error.providerBlocked = providerBlocked;
      throw error;
    }
    return {
      found: parsed.playoffOdds != null || parsed.teamWar != null,
      retrievedAt,
      source: parsed.source,
      sourceUrls: parsed.sourceUrls,
      season,
      teamAbbr,
      playoffOdds: parsed.playoffOdds,
      teamWar: parsed.teamWar,
      advancedMetrics: parsed.advancedMetrics,
      statuses: {
        playoffOdds:
          parsed.playoffOdds != null
            ? "live"
            : oddsResult.status === "fulfilled"
              ? "unparsed"
              : "upstream-unavailable",
        teamWar:
          parsed.teamWar != null
            ? "live"
            : warResult.status === "fulfilled"
              ? "unparsed"
              : "upstream-unavailable",
      },
      freshness: "live",
    };
  })();
  modelInFlight.set(key, upstreamRequest);
  try {
    const data = await upstreamRequest;
    modelFailureCooldownUntil.delete(key);
    const expiresAt = nextUtcMidnightMs();
    const staleExpiresAt = expiresAt + STALE_TTL_MS;
    modelCache.set(key, {
      data,
      expiresAt,
      staleExpiresAt,
    });
    void writeDurableCache({
      cacheKey: durableFanGraphsKey(`model:${teamAbbr}:${season}`),
      source: "FanGraphs",
      data,
      freshUntil: new Date(expiresAt),
      staleUntil: new Date(staleExpiresAt),
      lastAttemptDay: day,
    });
    if (modelCache.size > 200)
      modelCache.delete(modelCache.keys().next().value);
    res.setHeader(
      "Cache-Control",
      "public, s-maxage=900, stale-while-revalidate=1800"
    );
    res.setHeader("X-Provider-Cache", "MISS");
    return res
      .status(200)
      .json({ ...data, servedAt: new Date().toISOString() });
  } catch (error) {
    if (error?.status >= 500)
      modelFailureCooldownUntil.set(
        key,
        Date.now() + FANGRAPHS_FAILURE_COOLDOWN_MS
      );
    const fallback = staleModel(cached);
    if (fallback) {
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=60, stale-while-revalidate=300"
      );
      res.setHeader("X-Provider-Cache", "STALE");
      return res.status(200).json({
        ...fallback.data,
        freshness: "stale-cached",
        servedAt: new Date().toISOString(),
        staleReason:
          error?.status === 429
            ? "FanGraphs rate limit"
            : error?.providerBlocked
              ? "FanGraphs provider blocked the request"
              : "FanGraphs upstream unavailable",
      });
    }
    if (error?.retryAfterSeconds)
      res.setHeader("Retry-After", String(error.retryAfterSeconds));
    return res.status(error?.status || 502).json(
      error?.payload || {
        error: error?.message || "FanGraphs request failed",
        providerBlocked: Boolean(error?.providerBlocked),
        reason: error?.reason || PROVIDER_REASON.PROVIDER_ERROR,
        detail: error?.detail || error?.message,
        upstream: error?.upstream || [],
      }
    );
  } finally {
    if (modelInFlight.get(key) === upstreamRequest) modelInFlight.delete(key);
  }
}
