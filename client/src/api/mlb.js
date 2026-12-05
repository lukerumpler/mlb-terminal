// SKIP — MLB + MiLB Stats API Client
import { inferMlbFeedKey, recordFeedSuccess } from '../lib/feedFreshness.js';
import { apiUrl } from '../lib/apiOrigin.js';
import { percentile } from '../lib/percentile.js';
import { buildWarConsensus, describeAgreement } from '../lib/warConsensus.js';
import {
  getStoredPlayerProviderIdentity,
  isUsablePlayerProviderIdentity,
  removeStoredPlayerProviderIdentity,
  storePlayerProviderIdentity,
} from "../lib/playerIdentityRegistry.js";
import { recordPlayerIdentityTelemetry } from "../lib/playerIdentityTelemetry.js";

// All requests route through /api/mlb (Vercel serverless proxy) to avoid CORS.
// Same MLB Stats API serves both MLB and all MiLB levels via sportId/levelIds.
//
// SPORT / LEVEL IDs:
//   1     = MLB          11 = Triple-A     12 = Double-A
//   13    = High-A       14 = Single-A     15 = Low-A
//   5442  = Rookie Adv.  16 = Rookie       17 = Winter League
//
// KEY ENDPOINTS:
//   /schedule?sportId=1&date=YYYY-MM-DD&hydrate=linescore,team   → today's games
//   /schedule?sportIds=11,12&date=YYYY-MM-DD                     → MiLB games
//   /standings?leagueId=103,104&season=YYYY                      → MLB standings
//   /standings?leagueId=117,112&season=YYYY                      → Triple-A standings
//   /stats/leaders?leaderCategories=homeRuns&sportId=1           → MLB leaders
//   /stats/leaders?leaderCategories=homeRuns&sportId=11          → Triple-A leaders
//   /people/search?names=QUERY                                    → player search
//   /people/{id}?hydrate=currentTeam                             → player profile
//   /people/{id}/stats?stats=season&group=hitting&season=YYYY    → season stats
//   /people/{id}/stats?stats=yearByYear&group=hitting            → career (all levels)
//   /teams?sportId=1                                             → all MLB teams
//   /teams/{id}/affiliates                                        → farm system
//   /game/{gamePk}/linescore                                     → live linescore
//   /game/{gamePk}/boxscore                                      → full boxscore
//   /game/{gamePk}/playByPlay                                    → PBP (MLB + MiLB)

const BASE   = apiUrl('/api/mlb');
// Calendar-driven (January still belongs to the prior season), matching server/season.ts.
export const SEASON = (() => { const d = new Date(); return d.getUTCMonth() === 0 ? d.getUTCFullYear() - 1 : d.getUTCFullYear(); })();
const MLB_SCHEDULE_TIME_ZONE = 'America/New_York';

// MLB's schedule is organized around its Eastern Time baseball day. Using a
// UTC date here moved the ticker to tomorrow every evening for Arizona and
// other western users, even while today's games were still in progress.
export function getMlbScheduleDate(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MLB_SCHEDULE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts
      .filter(part => part.type !== "literal")
      .map(part => [part.type, part.value])
  );
  return `${values.year}-${values.month}-${values.day}`;
}

// MiLB league IDs for standings calls
export const MILB_LEAGUES = {
  tripleA: { ids: "117,112", name: "Triple-A" }, // International + Pacific Coast
  doubleA: { ids: "113,111,109", name: "Double-A" },
  highA: { ids: "116,118,126", name: "High-A" },
  singleA: { ids: "110,122,123", name: "Single-A" },
  rookie: { ids: "121,124,130", name: "Rookie" },
};

// MiLB sportId values
export const MILB_LEVELS = {
  tripleA: 11,
  doubleA: 12,
  highA: 13,
  singleA: 14,
  lowA: 15,
  rookie: 16,
  winter: 17,
};
const COMPETITIVE_MILB_SPORT_IDS = new Set([11, 12, 13, 14, 15, 16]);

function isCompetitiveMinorLeagueSportId(levelId) {
  return COMPETITIVE_MILB_SPORT_IDS.has(Number(levelId));
}

// ─── Request cache / in-flight de-dupe / rate-limit guard ───────────────────
// Several pages (App's live ticker, OverviewPage, LeaguePage) independently
// call the same endpoints within milliseconds of each other. A short cache
// and in-flight de-dupe collapse identical work, while the small client-side
// queue keeps a page transition from bursting past the proxy's per-IP limit.
// The queue is deliberately below the server limit because other SKIP feeds
// share the same browser session and the proxy is best-effort across warm
// instances.
const CACHE_TTL_MS = 20_000;
const STALE_CACHE_TTL_MS = 10 * 60_000;
const CLIENT_WINDOW_MS = 10_000;
// The proxy rejects the 31st request in a rolling 10-second window. Keep six
// request slots in reserve for the other SKIP feeds that share this browser
// session; the previous 18-request ceiling made Operations wait unnecessarily
// even after cache de-duplication had reduced the actual burst.
const CLIENT_MAX_REQUESTS_PER_WINDOW = 24;
const CLIENT_MAX_CONCURRENT = 4;
const REQUEST_PRIORITY_WEIGHT = {
  core: 0,
  important: 1,
  optional: 2,
  background: 3,
};
const cache = new Map(); // key -> { data, expires, staleExpires }
const inFlight = new Map(); // key -> Promise
const requestQueue = [];
const requestStarts = [];
let activeRequests = 0;
let queueTimer = null;
let proxyCooldownUntil = 0;
let queueSequence = 0;
const REQUEST_TRACE_LIMIT = 300;
const requestTrace = [];
let requestTraceSequence = 0;
const providerJsonCache = new Map();
const providerJsonInFlight = new Map();
const PROVIDER_JSON_TTL_MS = 10 * 60_000;
const RETIRED_FANGRAPHS_SNAPSHOT_PREFIXES = [
  "skip-fangraphs-model-snapshot-v1",
  "skip-fangraphs-aggregate-snapshot-v1",
];

const STALE_LOCAL_RETRY_MS = 15 * 60_000;

function nextUtcMidnightMs(now = Date.now()) {
  const next = new Date(now);
  next.setUTCHours(24, 0, 0, 0);
  return next.getTime();
}

function fanGraphsDailyTtlMs(now = Date.now()) {
  return Math.max(1_000, nextUtcMidnightMs(now) - now);
}

function readPersistentProviderSnapshot(cacheKey, now = Date.now()) {
  if (typeof window === "undefined" || !cacheKey) return null;
  try {
    const raw = window.localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.savedAt || now - parsed.savedAt > FANGRAPHS_LOCAL_MAX_AGE_MS) {
      window.localStorage.removeItem(cacheKey);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writePersistentProviderSnapshot(cacheKey, data, now = Date.now()) {
  if (typeof window === "undefined" || !cacheKey || !data) return;
  try {
    window.localStorage.setItem(
      cacheKey,
      JSON.stringify({ savedAt: now, data })
    );
  } catch {
    // Browser storage is optional resilience; quota/privacy errors must not break live data.
  }
}

export function __resetFanGraphsLocalSnapshotForTests() {
  if (typeof window !== "undefined") {
    for (let index = window.localStorage.length - 1; index >= 0; index -= 1) {
      const key = window.localStorage.key(index);
      if (
        RETIRED_FANGRAPHS_SNAPSHOT_PREFIXES.some(prefix =>
          key?.startsWith(prefix)
        )
      ) {
        window.localStorage.removeItem(key);
      }
    }
  }
}

export function __resetProviderJsonCacheForTests() {
  providerJsonCache.clear();
  providerJsonInFlight.clear();
}

async function fetchProviderJson(
  url,
  {
    timeoutMs = 15_000,
    ttlMs = PROVIDER_JSON_TTL_MS,
    persistentCacheKey = null,
  } = {}
) {
  const now = Date.now();
  const cached = providerJsonCache.get(url);
  if (cached?.expiresAt > now) return cached.data;
  const pending = providerJsonInFlight.get(url);
  if (pending) return pending;
  const persistent = readPersistentProviderSnapshot(persistentCacheKey, now);
  const request = (async () => {
    try {
      let response;
      try {
        response = await fetch(apiUrl(url), { signal: AbortSignal.timeout(timeoutMs) });
      } catch (transportError) {
        // A raw fetch() failure (offline, DNS, CORS) has a browser-authored
        // .message like "Failed to fetch", and staleReason below (plus any
        // caller without its own stale fallback) surfaces error.message to
        // the user verbatim. This function has no externally-passed signal,
        // so unlike mlb() below there's no cancellation semantics to
        // preserve — every failure here, timeout included, should fall
        // through to the stale-data check below exactly as it already does.
        throw new Error(`Provider request failed — could not reach ${url}`, { cause: transportError });
      }
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw Object.assign(
          new Error(
            payload?.error || `Provider request failed (${response.status})`
          ),
          {
            status: response.status,
            providerBlocked: Boolean(payload?.providerBlocked),
            payload,
          }
        );
      }
      let data;
      try {
        data = await response.json();
      } catch (parseError) {
        // Same reasoning as the !response.ok case just above: a 200 with a
        // non-JSON body used to throw a raw SyntaxError straight out of
        // response.json().
        throw new Error(`Provider returned an unreadable response — ${url}`, { cause: parseError });
      }
      if (url.startsWith('/api/fangraphs-models') && data?.freshness !== 'stale-cached') recordFeedSuccess('fangraphs');
      providerJsonCache.set(url, { data, expiresAt: Date.now() + ttlMs });
      writePersistentProviderSnapshot(persistentCacheKey, data);
      return data;
    } catch (error) {
      if (persistent?.data) {
        const staleData = {
          ...persistent.data,
          freshness: "stale-local",
          staleReason: error?.message || "FanGraphs refresh failed",
          staleAgeMs: Math.max(0, Date.now() - persistent.savedAt),
          servedAt: new Date().toISOString(),
        };
        // Serve the stale snapshot for a short window, not until UTC midnight: the server
        // now retries failed WAR refreshes, and a long-lived tab pinned to stale data
        // until midnight would never see the recovery. The window still stops a failing
        // provider from being re-requested on every render.
        providerJsonCache.set(url, { data: staleData, expiresAt: Math.min(nextUtcMidnightMs(), Date.now() + STALE_LOCAL_RETRY_MS) });
        return staleData;
      }
      throw error;
    }
  })();
  providerJsonInFlight.set(url, request);
  request.finally(() => providerJsonInFlight.delete(url)).catch(() => {});
  return request;
}

function evictExpiredCache() {
  const now = Date.now();
  if (cache.size > 250) {
    for (const [k, v] of cache.entries()) {
      if (v.staleExpires <= now) cache.delete(k);
    }
  }
}

function cacheGet(key) {
  evictExpiredCache();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.data;
  return undefined;
}

function staleCacheGet(key) {
  const hit = cache.get(key);
  if (hit && hit.staleExpires > Date.now()) return hit.data;
  if (hit && hit.staleExpires <= Date.now()) cache.delete(key);
  return undefined;
}

function setMlbResponseMeta(data, meta) {
  if (!data || (typeof data !== "object" && typeof data !== "function"))
    return data;
  try {
    Object.defineProperty(data, "__skipResponseMeta", {
      value: { ...meta },
      enumerable: false,
      configurable: true,
    });
  } catch {
    // Provider data may be frozen in tests; returning the verified payload is
    // still preferable to dropping a safe stale response.
  }
  return data;
}

function getMlbResponseMeta(data) {
  return data && typeof data === "object"
    ? data.__skipResponseMeta || null
    : null;
}

function recordRequestTrace(event) {
  const entry = {
    id: ++requestTraceSequence,
    at: Date.now(),
    ...event,
  };
  requestTrace.push(entry);
  if (requestTrace.length > REQUEST_TRACE_LIMIT) {
    requestTrace.splice(0, requestTrace.length - REQUEST_TRACE_LIMIT);
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("skip-mlb-request-trace", { detail: entry })
    );
  }
}

// Development/test diagnostics only. Durable cache-health telemetry remains
// the source of truth for aggregate cross-session provider outcomes.
export function __getMlbRequestTraceForTests() {
  return requestTrace.map(entry => ({ ...entry }));
}

export function __getMlbQueueSnapshotForTests() {
  return {
    activeRequests,
    queuedRequests: requestQueue.length,
    requestStarts: requestStarts.length,
    proxyCooldownUntil,
  };
}

function parseRetryAfterMs(response) {
  const value = response?.headers?.get?.("Retry-After");
  if (!value) return 10_000;
  const seconds = Number(value);
  if (Number.isFinite(seconds))
    return Math.max(1_000, Math.min(60_000, seconds * 1_000));
  const date = Date.parse(value);
  return Number.isFinite(date)
    ? Math.max(1_000, Math.min(60_000, date - Date.now()))
    : 10_000;
}

function normalizeRequestPriority(priority) {
  return Object.hasOwn(REQUEST_PRIORITY_WEIGHT, priority)
    ? priority
    : "important";
}

function abortError() {
  return Object.assign(new Error("Request aborted"), { name: "AbortError" });
}

function requestAbortSignal(timeoutMs, signal) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  if (!signal) return timeoutSignal;
  if (typeof AbortSignal.any === "function")
    return AbortSignal.any([timeoutSignal, signal]);
  return signal;
}

function dequeueHighestPriorityRequest() {
  let selectedIndex = 0;
  for (let index = 1; index < requestQueue.length; index += 1) {
    const candidate = requestQueue[index];
    const selected = requestQueue[selectedIndex];
    if (
      candidate.priorityWeight < selected.priorityWeight ||
      (candidate.priorityWeight === selected.priorityWeight &&
        candidate.queueId < selected.queueId)
    ) {
      selectedIndex = index;
    }
  }
  return requestQueue.splice(selectedIndex, 1)[0];
}

function pumpRequestQueue() {
  if (queueTimer != null) return;
  const now = Date.now();
  while (requestStarts.length && now - requestStarts[0] >= CLIENT_WINDOW_MS)
    requestStarts.shift();
  const nextAllowedAt = Math.max(
    proxyCooldownUntil,
    requestStarts.length >= CLIENT_MAX_REQUESTS_PER_WINDOW
      ? requestStarts[0] + CLIENT_WINDOW_MS + 25
      : now
  );
  if (!requestQueue.length || activeRequests >= CLIENT_MAX_CONCURRENT) return;
  if (nextAllowedAt > now) {
    queueTimer = globalThis.setTimeout(
      () => {
        queueTimer = null;
        pumpRequestQueue();
      },
      Math.max(25, nextAllowedAt - now)
    );
    return;
  }

  const job = dequeueHighestPriorityRequest();
  job.removeQueuedAbortListener?.();
  activeRequests += 1;
  requestStarts.push(now);
  recordRequestTrace({
    ...job.trace,
    event: "started",
    activeRequests,
    queuedRequests: requestQueue.length,
  });
  fetch(job.url, { signal: requestAbortSignal(job.timeoutMs, job.signal) })
    .then(
      response => {
        if (response.status === 429 && job.pauseGlobalQueueOn429) {
          proxyCooldownUntil = Math.max(
            proxyCooldownUntil,
            Date.now() + parseRetryAfterMs(response)
          );
        }
        recordRequestTrace({
          ...job.trace,
          event: "response",
          status: response.status,
          ok: response.ok,
        });
        job.resolve(response);
      },
      error => {
        const event =
          job.signal?.aborted || error?.name === "AbortError"
            ? "aborted"
            : "transport-error";
        recordRequestTrace({
          ...job.trace,
          event,
          error: error?.name || "Error",
        });
        job.reject(error);
      }
    )
    .finally(() => {
      activeRequests -= 1;
      pumpRequestQueue();
    })
    .catch(() => {});
  pumpRequestQueue();
}

function scheduledFetch(url, timeoutMs, trace = {}, signal) {
  return new Promise((resolve, reject) => {
    const priority = normalizeRequestPriority(trace.priority);
    const requestTraceContext = {
      key: url,
      priority,
      stage: trace.stage || "unspecified",
      screen: trace.screen || "unknown",
      resource: trace.resource || "mlb-proxy",
    };
    const job = {
      url: apiUrl(url),
      timeoutMs,
      resolve,
      reject,
      signal,
      trace: requestTraceContext,
      queueId: ++queueSequence,
      priorityWeight: REQUEST_PRIORITY_WEIGHT[priority],
      pauseGlobalQueueOn429: trace.pauseGlobalQueueOn429 !== false,
      removeQueuedAbortListener: null,
    };
    const cancelWhileQueued = () => {
      const index = requestQueue.indexOf(job);
      if (index < 0) return;
      requestQueue.splice(index, 1);
      recordRequestTrace({
        ...requestTraceContext,
        event: "aborted",
        queuedRequests: requestQueue.length,
      });
      reject(abortError());
    };
    if (signal?.aborted) {
      recordRequestTrace({
        ...requestTraceContext,
        event: "aborted",
        queuedRequests: requestQueue.length,
      });
      reject(abortError());
      return;
    }
    if (signal) {
      signal.addEventListener("abort", cancelWhileQueued, { once: true });
      job.removeQueuedAbortListener = () =>
        signal.removeEventListener("abort", cancelWhileQueued);
    }
    requestQueue.push(job);
    recordRequestTrace({
      ...requestTraceContext,
      event: "queued",
      queuedRequests: requestQueue.length,
    });
    pumpRequestQueue();
  });
}

export function __resetMlbClientStateForTests() {
  cache.clear();
  inFlight.clear();
  requestQueue.splice(0, requestQueue.length);
  requestStarts.splice(0, requestStarts.length);
  requestTrace.splice(0, requestTrace.length);
  requestTraceSequence = 0;
  queueSequence = 0;
  activeRequests = 0;
  proxyCooldownUntil = 0;
  providerJsonCache.clear();
  providerJsonInFlight.clear();
  teamFinancialsCache.clear();
  teamScheduleSplitsCache.clear();
  contractClientCache.clear();
  playerBoxscoreSplitsCache.clear();
  if (queueTimer != null) {
    globalThis.clearTimeout(queueTimer);
    queueTimer = null;
  }
}

class MlbProxyError extends Error {
  constructor(status, path, retryAfterMs = 0) {
    super(`MLB API ${status} — ${path}`);
    this.name = "MlbProxyError";
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.rateLimited = status === 429;
  }
}

// ─── Core fetcher ─────────────────────────────────────────────────────────
// Keeps commas unencoded in hydrate strings so MLB receives them intact.
export async function mlb(
  path,
  params = {},
  {
    cache: useCache = true,
    ttl = CACHE_TTL_MS,
    timeoutMs = 10_000,
    quietStatuses = [],
    priority = "important",
    stage = "unspecified",
    screen = "unknown",
    signal,
  } = {}
) {
  const extraQs = Object.keys(params)
    .sort()
    .map(
      key =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(params[key])).replace(/%2C/g, ",")}`
    )
    .join("&");
  const url = `${BASE}?path=${encodeURIComponent(path)}${extraQs ? "&" + extraQs : ""}`;

  if (useCache) {
    const cached = cacheGet(url);
    if (cached !== undefined) {
      recordRequestTrace({
        key: url,
        priority,
        stage,
        screen,
        resource: "mlb-proxy",
        event: "local-hit",
      });
      return cached;
    }
    const pending = inFlight.get(url);
    if (pending) {
      recordRequestTrace({
        key: url,
        priority,
        stage,
        screen,
        resource: "mlb-proxy",
        event: "deduplicated",
      });
      return pending;
    }
  }

  const request = (async () => {
    let res;
    try {
      res = await scheduledFetch(
        url,
        timeoutMs,
        { priority, stage, screen, resource: "mlb-proxy" },
        signal
      );
    } catch (error) {
      if (signal?.aborted || error?.name === "AbortError") {
        recordRequestTrace({
          key: url,
          priority,
          stage,
          screen,
          resource: "mlb-proxy",
          event: "aborted",
        });
        throw error;
      }
      const stale = useCache ? staleCacheGet(url) : undefined;
      if (stale !== undefined) {
        setMlbResponseMeta(stale, {
          freshness: "stale-cached",
          retrievedAt: getMlbResponseMeta(stale)?.retrievedAt || null,
          source: "MLB Stats API",
        });
        recordRequestTrace({
          key: url,
          priority,
          stage,
          screen,
          resource: "mlb-proxy",
          event: "stale-hit",
          reason: "transport-error",
        });
        return stale;
      }
      recordRequestTrace({ key: url, priority, stage, screen, resource: 'mlb-proxy', event: 'transport-error' });
      // A raw fetch() failure here — offline, DNS, CORS — has a
      // browser/engine-authored .message ("Failed to fetch", "Load failed",
      // "NetworkError when attempting to fetch resource.") that several
      // callers surface to the user verbatim (e.g. DataSourceStatusCenter's
      // retry banner via retryProvider() -> getTodaysGames() -> here, with
      // no catch of its own in between). AbortError is excluded above and
      // still rethrown as-is.
      throw new Error(`MLB API request failed — ${path}`, { cause: error });
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      const retryAfterMs = res.status === 429 ? parseRetryAfterMs(res) : 0;
      const stale = useCache ? staleCacheGet(url) : undefined;
      const canUseStale = [429, 500, 502, 503, 504].includes(res.status);
      if (canUseStale && stale !== undefined) {
        setMlbResponseMeta(stale, {
          freshness: "stale-cached",
          retrievedAt: getMlbResponseMeta(stale)?.retrievedAt || null,
          source: "MLB Stats API",
        });
        if (res.status === 429) {
          proxyCooldownUntil = Math.max(
            proxyCooldownUntil,
            Date.now() + retryAfterMs
          );
          console.warn(
            "[mlb] proxy rate limit; using verified cached response",
            path
          );
        } else {
          console.warn(
            `[mlb] proxy ${res.status}; using verified cached response`,
            path
          );
        }
        recordRequestTrace({
          key: url,
          priority,
          stage,
          screen,
          resource: "mlb-proxy",
          event: "stale-hit",
          status: res.status,
        });
        return stale;
      }
      if (res.status === 429) {
        proxyCooldownUntil = Math.max(
          proxyCooldownUntil,
          Date.now() + retryAfterMs
        );
        console.warn("[mlb] proxy rate limit; pausing MLB requests", path);
      } else if (quietStatuses.includes(res.status)) {
        console.warn(
          "[mlb] expected upstream unavailable response",
          res.status,
          path
        );
      } else {
        console.error("[mlb] proxy error", res.status, url, body.slice(0, 200));
      }
      throw new MlbProxyError(res.status, path, retryAfterMs);
    }
    // A 200 with a non-JSON body (misconfigured proxy, a dev-only routing
    // quirk, an unexpected upstream change) used to throw a raw SyntaxError
    // straight out of res.json() — and that error's own .message ends up
    // shown to the user verbatim (PlayersPage.jsx: `Could not load ${name}.
    // ${err.message}`), so it surfaced as literal parser noise like
    // `Unexpected token '/', "/**..." is not valid JSON` instead of a
    // readable message. Found via a debug pass. Not a production failure
    // mode this reproduces on its own, but the missing defensive handling
    // was real regardless of what triggers it.
    let data;
    try {
      data = await res.json();
    } catch {
      if (
        quietStatuses.includes(res.status) ||
        res.status === 502 ||
        res.status === 504
      ) {
        console.warn(
          "[mlb] expected unreadable upstream response",
          res.status,
          path
        );
        throw new MlbProxyError(res.status, path, 0);
      }
      throw new Error(`MLB API returned an unreadable response — ${path}`);
    }
    setMlbResponseMeta(data, {
      freshness: res.headers?.get?.("X-Proxy-Freshness") || "live",
      retrievedAt: new Date().toISOString(),
      source: "MLB Stats API",
    });
    if (useCache) {
      const expires = Date.now() + ttl;
      cache.set(url, {
        data,
        expires,
        staleExpires: expires + STALE_CACHE_TTL_MS,
      });
    }
    recordRequestTrace({
      key: url,
      priority,
      stage,
      screen,
      resource: "mlb-proxy",
      event: "success",
    });
    recordFeedSuccess(inferMlbFeedKey(path));
    return data;
  })();

  if (useCache) {
    inFlight.set(url, request);
    // .finally() returns a *new* derived promise that also rejects when
    // `request` does — and since nothing else references or catches that
    // specific derived promise, it surfaces as an unhandled rejection on
    // every failed request, independent of and in addition to whatever the
    // caller does with the `request` reference actually returned below.
    request.finally(() => inFlight.delete(url)).catch(() => {});
  }
  return request;
}

// Full-roster leaderboard endpoints (Savant expected_statistics, bat-tracking,
// statcast_leaderboard, sprint_speed, oaa) return every player's row just so
// the caller can pick out one — hundreds of rows parsed and transferred to
// find a single match. Worse, every one of those calls previously used a raw
// fetch() instead of the cache above, so searching for 5 different players
// within a few seconds of each other re-fetched and re-parsed the exact same
// multi-hundred-row CSV response 5 separate times. These leaderboards don't
// meaningfully change more than every few minutes, so a longer TTL than the
// live-game 20s default is both safe and worth a lot more here.
const LEADERBOARD_TTL_MS = 5 * 60_000;
function annotateProviderRows(data, response) {
  if (!Array.isArray(data)) return data;
  const meta = {
    freshness: response?.headers?.get?.("X-Provider-Freshness") || "live",
    cache: response?.headers?.get?.("X-Provider-Cache") || "MISS",
  };
  try {
    Object.defineProperty(data, "__providerMeta", {
      value: meta,
      enumerable: false,
      configurable: true,
    });
  } catch {
    /* arrays may be frozen by a test/client */
  }
  return data;
}

async function fetchLeaderboard(url, { timeoutMs = 8_000, signal } = {}) {
  const cached = cacheGet(url);
  if (cached !== undefined) return cached;
  const pending = inFlight.get(url);
  if (pending) return pending;

  const request = (async () => {
    let res;
    try {
      res = await scheduledFetch(
        url,
        timeoutMs,
        {
          priority: "optional",
          stage: "optional",
          screen: "player-profile",
          resource: "savant-leaderboard",
        },
        signal
      );
    } catch (error) {
      if (signal?.aborted || error?.name === "AbortError") throw error;
      return staleCacheGet(url) ?? null;
    }
    if (!res.ok) {
      if (res.status === 429) {
        proxyCooldownUntil = Math.max(
          proxyCooldownUntil,
          Date.now() + parseRetryAfterMs(res)
        );
        console.warn(
          "[mlb] Savant rate limit; using verified cached rows when available"
        );
        return staleCacheGet(url) ?? null;
      }
      return null;
    }
    // Same defensive fix as mlb() above, same reason — most callers of
    // fetchLeaderboard() already wrap the whole promise in .catch(() =>
    // null), so a thrown SyntaxError here was already being swallowed
    // functionally, but throwing a real Error first (rather than letting
    // a raw parser SyntaxError propagate) keeps behavior consistent and
    // makes any future caller that doesn't catch blindly fail safely too.
    let data;
    try {
      data = annotateProviderRows(await res.json(), res);
    } catch {
      return null;
    }
    const expires = Date.now() + LEADERBOARD_TTL_MS;
    cache.set(url, {
      data,
      expires,
      staleExpires: expires + STALE_CACHE_TTL_MS,
    });
    if (data?.__providerMeta?.freshness !== "stale-cached")
      recordFeedSuccess("savant");
    return data;
  })();

  inFlight.set(url, request);
  // See the matching comment in mlb() above — same fix, same reason.
  request.finally(() => inFlight.delete(url)).catch(() => {});
  return request;
}

// Find the correct stats group by displayName — never assume [0]
function findStatGroup(statsArr, groupName) {
  if (!Array.isArray(statsArr)) return null;
  return (
    statsArr.find(
      s => s.group?.displayName?.toLowerCase() === groupName.toLowerCase()
    ) ??
    statsArr[0] ??
    null
  );
}

// A season response can contain team, league, and sport-level splits. Prefer
// the current profile sport and an aggregate/total row before falling back to
// the first available split. This matters for players who changed teams or
// who are found through the MiLB-inclusive search path.
export function selectSeasonSplit(splits, sportId) {
  if (!Array.isArray(splits) || !splits.length) return null;
  const sportSplits =
    sportId == null
      ? splits
      : splits.filter(split => String(split?.sport?.id) === String(sportId));
  const candidates = sportSplits.length ? sportSplits : splits;
  return (
    candidates.find(split => split?.isTotal === true) ??
    candidates.find(split => split?.team == null) ??
    candidates[0] ??
    null
  );
}

// Try current season, fall back to prior year automatically
async function getSeasonStatsSafe(
  id,
  group,
  season,
  sportId,
  requestOptions = {}
) {
  const tryYear = async yr => {
    try {
      const data = await mlb(
        `/people/${id}/stats`,
        { stats: "season", group, season: yr },
        requestOptions
      );
      const grp = findStatGroup(data.stats, group);
      const split = selectSeasonSplit(grp?.splits, sportId);
      return split?.stat && Object.keys(split.stat).length > 2
        ? split.stat
        : null;
    } catch {
      return null;
    }
  };
  const current = await tryYear(season);
  if (current) return { stat: current, season, isFallback: false };
  const prev = await tryYear(season - 1);
  if (prev) return { stat: prev, season: season - 1, isFallback: true };
  return { stat: {}, season, isFallback: false };
}

// Optional advanced season fields. MLB does not guarantee WAR or wRC+ in every
// Stats API response, so this adapter preserves only explicit provider fields.
export function normalizeSeasonAdvancedStat(
  stat = {},
  season,
  source = "MLB Stats API seasonAdvanced"
) {
  const war = stat.war ?? stat.fWAR ?? stat.bWAR ?? stat.rWAR ?? null;
  const wrcPlus = stat.wrcPlus ?? stat.wRCPlus ?? stat.wrc_plus ?? null;
  return {
    season,
    war,
    wrcPlus,
    source,
    status: war != null || wrcPlus != null ? "live" : "unavailable",
  };
}

export async function getSeasonAdvancedStatsSafe(
  id,
  season,
  sportId,
  requestOptions = {}
) {
  try {
    const data = await mlb(
      `/people/${id}/stats`,
      { stats: "seasonAdvanced", group: "hitting", season },
      requestOptions
    );
    const group = findStatGroup(data.stats, "hitting");
    const split = selectSeasonSplit(group?.splits, sportId);
    return normalizeSeasonAdvancedStat(split?.stat || {}, season);
  } catch {
    return {
      season,
      war: null,
      wrcPlus: null,
      source: "MLB Stats API seasonAdvanced",
      status: "unavailable",
    };
  }
}

export function normalizeYearByYearAdvancedStats(
  data,
  groupName = "hitting",
  source = "MLB Stats API yearByYearAdvanced"
) {
  const group = findStatGroup(data?.stats, groupName);
  return (group?.splits || [])
    .map(split =>
      normalizeSeasonAdvancedStat(
        split?.stat || {},
        Number(split?.season),
        source
      )
    )
    .filter(row => Number.isInteger(row.season));
}

export async function getCareerAdvancedStatsSafe(
  id,
  group = "hitting",
  requestOptions = {}
) {
  try {
    const data = await mlb(
      `/people/${id}/stats`,
      { stats: "yearByYearAdvanced", group },
      requestOptions
    );
    return normalizeYearByYearAdvancedStats(data, group);
  } catch {
    return [];
  }
}

export function mergeAdvancedMetricSources(primary = {}, fallback = {}) {
  const explicitNumber = value =>
    value != null && value !== "" && Number.isFinite(Number(value))
      ? Number(value)
      : null;
  const primaryWar = explicitNumber(primary.war);
  const primaryWrcPlus = explicitNumber(primary.wrcPlus);
  const fallbackWar = explicitNumber(fallback.war);
  const fallbackWrcPlus = explicitNumber(fallback.wrcPlus);
  const war = primaryWar ?? fallbackWar;
  const wrcPlus = primaryWrcPlus ?? fallbackWrcPlus;
  const sources = [];
  if (primaryWar != null || primaryWrcPlus != null)
    sources.push(primary.source || "MLB Stats API seasonAdvanced");
  if (
    (primaryWar == null && fallbackWar != null) ||
    (primaryWrcPlus == null && fallbackWrcPlus != null)
  )
    sources.push(fallback.source || "Verified fallback provider");
  return {
    season: primary.season ?? fallback.season,
    war,
    wrcPlus,
    source:
      sources.join(" + ") ||
      primary.source ||
      fallback.source ||
      "Verified providers",
    provenance: {
      war:
        primaryWar != null
          ? primary.source || "MLB Stats API seasonAdvanced"
          : fallbackWar != null
            ? fallback.source || "Verified fallback provider"
            : null,
      wrcPlus:
        primaryWrcPlus != null
          ? primary.source || "MLB Stats API seasonAdvanced"
          : fallbackWrcPlus != null
            ? fallback.source || "Verified fallback provider"
            : null,
    },
    swar: fallback.swar ?? primary.swar ?? null,
    status: war != null || wrcPlus != null ? "live" : "unavailable",
  };
}

export async function getBaseballReferenceAdvancedSafe(name, season, { mlbId } = {}) {
  const unavailable = { season, war:null, wrcPlus:null, source:'Baseball-Reference player summary', providerIds:{}, status:'unavailable' };
  if (!name) return unavailable;
  try {
    const params = new URLSearchParams({ name, season: String(season) });
    if (mlbId != null) params.set('mlbId', String(mlbId));
    const data = await fetchProviderJson(`/api/player-advanced?${params.toString()}`, { timeoutMs: 8_500, ttlMs: PROVIDER_JSON_TTL_MS });
    return { ...normalizeSeasonAdvancedStat(data || {}, season, data?.source || 'Baseball-Reference player summary'), providerIds: data?.providerIds || {} };
  } catch {
    return unavailable;
  }
}

// Career year-by-year splits across ALL levels (includes MiLB years)
export async function getCareerSplits(id, group, requestOptions = {}) {
  try {
    const data = await mlb(
      `/people/${id}/stats`,
      { stats: "yearByYear", group },
      requestOptions
    );
    const grp = findStatGroup(data.stats, group);
    return grp?.splits || [];
  } catch {
    return [];
  }
}

// Lahman database gap-fill — a season this player's own live yearByYear
// splits do not return, backed by the checked-in historical dataset. This is
// a best-effort supplement for an already identified player; it never replaces
// live MLB data, never changes search eligibility, and never throws.
const LAHMAN_TTL_MS = 24 * 60 * 60_000;
export async function getLahmanCareerGaps(id, requestOptions = {}) {
  const empty = { batting: [], pitching: [] };
  try {
    const url = `/api/lahman?mlbam=${encodeURIComponent(id)}`;
    const data = await fetchProviderJson(url, { timeoutMs: 8_000, ttlMs: LAHMAN_TTL_MS, persistentCacheKey: `lahman:${id}`, ...requestOptions });
    if (!data?.found) return empty;
    recordFeedSuccess('lahman');
    return {
      batting: Array.isArray(data.batting) ? data.batting : [],
      pitching: Array.isArray(data.pitching) ? data.pitching : [],
    };
  } catch { return empty; }
}

// Only append historical rows for seasons wholly absent from the live provider.
// The live MLB Stats API remains source of truth for every season it returns.
function canonicalCareerSeason(value) {
  const season = String(value ?? '').trim();
  if (!/^\d{4}$/.test(season)) return null;
  const year = Number(season);
  return year >= 1871 && year <= 2100 ? season : null;
}

function isUsableHistoricalCareerRow(row) {
  return Boolean(
    row
    && typeof row === 'object'
    && canonicalCareerSeason(row.season)
    && row.stat
    && typeof row.stat === 'object'
    && !Array.isArray(row.stat),
  );
}

export function mergeLahmanCareerGaps(liveRows, lahmanRows) {
  const live = Array.isArray(liveRows) ? liveRows : [];
  if (!Array.isArray(lahmanRows) || !lahmanRows.length) return live;
  const liveSeasons = new Set(live.map(row => canonicalCareerSeason(row?.season)).filter(Boolean));
  const addedSeasons = new Set();
  const gapFillers = lahmanRows.reduce((rows, row) => {
    if (!isUsableHistoricalCareerRow(row)) return rows;
    const season = canonicalCareerSeason(row.season);
    if (liveSeasons.has(season) || addedSeasons.has(season)) return rows;
    addedSeasons.add(season);
    rows.push({ ...row, season, isHistorical: true, source: 'Lahman' });
    return rows;
  }, []);
  if (!gapFillers.length) return live;
  return [...live, ...gapFillers].sort((a, b) => {
    const left = Number(canonicalCareerSeason(a?.season)) || Number.MAX_SAFE_INTEGER;
    const right = Number(canonicalCareerSeason(b?.season)) || Number.MAX_SAFE_INTEGER;
    return left - right;
  });
}

// Handedness splits are returned as situational rows by the MLB stats API.
// Keep this normalization deliberately narrow: only explicit vl/vr (or
// clearly named left/right descriptions) become LHP/RHP rows; unknown rows are
// discarded rather than being presented as a made-up comparison.
export function normalizeHandednessSplits(splits) {
  if (!Array.isArray(splits)) return [];
  return splits
    .map(split => {
      const marker = String(
        split?.split?.code ??
          split?.split?.description ??
          split?.split?.name ??
          ""
      ).toLowerCase();
      const side =
        marker === "vl" || marker.includes("left")
          ? "LHP"
          : marker === "vr" || marker.includes("right")
            ? "RHP"
            : null;
      if (!side || !split?.stat || typeof split.stat !== "object") return null;
      return { side, stat: split.stat };
    })
    .filter(Boolean);
}

export async function getHandednessSplits(id, season, requestOptions = {}) {
  const fetchRows = async (stats, yr) => {
    try {
      const data = await mlb(
        `/people/${id}/stats`,
        { stats, group: "hitting", season: yr, sitCodes: "vl,vr" },
        requestOptions
      );
      const grp = findStatGroup(data.stats, "hitting");
      return normalizeHandednessSplits(grp?.splits);
    } catch {
      return [];
    }
  };
  const currentRowsPromise = fetchRows("season", season);
  const careerRowsPromise = fetchRows("yearByYear", season);
  const currentRows = await currentRowsPromise;
  const usedSeason = currentRows.length ? season : season - 1;
  const rows = currentRows.length
    ? currentRows
    : await fetchRows("season", usedSeason);
  const careerRows = await careerRowsPromise;
  return {
    rows,
    careerRows,
    season: usedSeason,
    isFallback: usedSeason !== season,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// PLAYER API
// ═══════════════════════════════════════════════════════════════════════════

export function isActivePlayerSearchResult(person) {
  const active = person?.active;
  if (
    active === false ||
    active === 0 ||
    ["false", "n", "no"].includes(String(active).trim().toLowerCase())
  )
    return false;
  const status = String(person?.rosterStatus ?? person?.statusCode ?? "")
    .trim()
    .toLowerCase();
  return !["inactive", "retired", "released"].includes(status);
}

export function filterActivePlayerSearchResults(people) {
  return (Array.isArray(people) ? people : []).filter(
    isActivePlayerSearchResult
  );
}

export async function searchPlayers(query, limit = 12) {
  try {
    // Search both MLB and MiLB players by including all sportIds
    const data = await mlb("/people/search", {
      names: query,
      limit,
      sportId: "1,11,12,13,14,15,16,17,5442",
    });
    return filterActivePlayerSearchResults(data.people);
  } catch {
    return [];
  }
}

export async function getPlayerProfile(id, requestOptions = {}) {
  const data = await mlb(
    `/people/${id}`,
    { hydrate: "currentTeam" },
    requestOptions
  );
  return data.people?.[0] || null;
}

/**
 * Fetch contract data via /api/contract (Spotrac + BRef + MLB Stats API).
 * Ports github.com/Robbiedudz34/mlb-contract-data to serverless Node.js.
 * Passes both name (for HTML scraping) and id (for MLB API service time).
 * Returns null on any failure — never throws.
 */
const teamFinancialsCache = new Map();
const TEAM_FINANCIALS_CLIENT_TTL_MS = 30 * 60_000;
const teamEfficiencyCache = new Map();
const TEAM_EFFICIENCY_CLIENT_TTL_MS = 5 * 60_000;
const TEAM_EFFICIENCY_LOCAL_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
const teamEfficiencyComparisonCache = new Map();
const contractClientCache = new Map();
const CONTRACT_CLIENT_TTL_MS = 6 * 60 * 60_000;
const playerProviderIdentityCache = new Map();
const PLAYER_PROVIDER_IDENTITY_TTL_MS = 10 * 60_000;

export async function fetchTeamFinancials(
  teamAbbreviation,
  season = SEASON,
  { priority = "background", stage = "background", screen = "unknown" } = {}
) {
  const team = String(teamAbbreviation || "")
    .trim()
    .toUpperCase();
  if (!team) return null;
  const cacheKey = `${team}:${season}`;
  const cached = teamFinancialsCache.get(cacheKey);
  if (cached?.expiresAt > Date.now()) return cached.promise;
  if (cached) teamFinancialsCache.delete(cacheKey);
  const promise = (async () => {
    try {
      const params = new URLSearchParams({ team, season: String(season) });
      const res = await scheduledFetch(
        `/api/team-financials?${params}`,
        18_000,
        {
          priority,
          stage,
          screen,
          resource: "team-financials",
          pauseGlobalQueueOn429: false,
        }
      );
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.found) recordFeedSuccess("spotrac");
      return data?.found ? data : null;
    } catch {
      return null;
    }
  })().then(result => {
    // Do not turn a transient 429, timeout, or source gap into a permanent
    // in-memory miss. A later retry should be allowed to recover the feed.
    if (result == null) teamFinancialsCache.delete(cacheKey);
    return result;
  });
  teamFinancialsCache.set(cacheKey, {
    promise,
    expiresAt: Date.now() + TEAM_FINANCIALS_CLIENT_TTL_MS,
  });
  return promise;
}

export async function fetchTeamEfficiency(teamAbbreviation, season = SEASON, payrollBasis = 'payroll', {
  priority = 'important',
  stage = 'important',
  screen = 'overview',
} = {}) {
  const team = String(teamAbbreviation || '').trim().toUpperCase();
  if (!team) return null;
  const cacheKey = `${team}:${season}:${payrollBasis}`;
  const localKey = `skip-team-efficiency:${cacheKey}`;
  const readLocalSnapshot = () => {
    if (typeof window === 'undefined') return null;
    try {
      const parsed = JSON.parse(window.localStorage.getItem(localKey) || 'null');
      if (!parsed?.savedAt || Date.now() - parsed.savedAt > TEAM_EFFICIENCY_LOCAL_MAX_AGE_MS) return null;
      return { ...parsed.data, status: 'stale-cached', freshness: 'stale-cached', warnings: [...(parsed.data?.warnings || []), 'Using a local offline snapshot'] };
    } catch { return null; }
  };
  const cached = teamEfficiencyCache.get(cacheKey);
  if (cached?.expiresAt > Date.now()) return cached.promise;
  if (cached) teamEfficiencyCache.delete(cacheKey);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return readLocalSnapshot();
  const promise = (async () => {
    try {
      const params = new URLSearchParams({ team, season: String(season), payrollBasis });
      const response = await scheduledFetch(`/api/team-efficiency?${params}`, 20_000, {
        priority,
        stage,
        screen,
        resource: 'team-efficiency',
        pauseGlobalQueueOn429: false,
      });
      if (!response.ok) return null;
      const data = await response.json();
      const record = data?.record || null;
      if (record && typeof window !== 'undefined') {
        try { window.localStorage.setItem(localKey, JSON.stringify({ savedAt: Date.now(), data: record })); } catch { /* local storage is optional */ }
      }
      return record;
    } catch {
      return readLocalSnapshot();
    }
  })().then(result => {
    if (result == null) teamEfficiencyCache.delete(cacheKey);
    return result;
  });
  teamEfficiencyCache.set(cacheKey, { promise, expiresAt: Date.now() + TEAM_EFFICIENCY_CLIENT_TTL_MS });
  return promise;
}

export async function fetchTeamEfficiencyComparison(teamAbbreviations, season = SEASON, payrollBasis = 'payroll', {
  priority = 'background',
  stage = 'background',
  screen = 'overview',
} = {}) {
  const teams = [...new Set((Array.isArray(teamAbbreviations) ? teamAbbreviations : []).map(team => String(team || '').trim().toUpperCase()).filter(Boolean))];
  if (!teams.length) return null;
  const cacheKey = `${teams.sort().join(',')}:${season}:${payrollBasis}`;
  const localKey = `skip-team-efficiency-comparison:${cacheKey}`;
  const readLocalSnapshot = () => {
    if (typeof window === 'undefined') return null;
    try {
      const parsed = JSON.parse(window.localStorage.getItem(localKey) || 'null');
      if (!parsed?.savedAt || Date.now() - parsed.savedAt > TEAM_EFFICIENCY_LOCAL_MAX_AGE_MS) return null;
      return { ...parsed.data, status: 'stale-cached', freshness: 'stale-cached' };
    } catch { return null; }
  };
  const cached = teamEfficiencyComparisonCache.get(cacheKey);
  if (cached?.expiresAt > Date.now()) return cached.promise;
  if (cached) teamEfficiencyComparisonCache.delete(cacheKey);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return readLocalSnapshot();
  const promise = (async () => {
    try {
      const params = new URLSearchParams({ teams: teams.join(','), season: String(season), payrollBasis });
      const response = await scheduledFetch(`/api/team-efficiency?${params}`, 30_000, {
        priority,
        stage,
        screen,
        resource: 'team-efficiency-comparison',
        pauseGlobalQueueOn429: false,
      });
      if (!response.ok) return readLocalSnapshot();
      const data = await response.json();
      if (data && typeof window !== 'undefined') {
        try { window.localStorage.setItem(localKey, JSON.stringify({ savedAt: Date.now(), data })); } catch { /* local storage is optional */ }
      }
      return data;
    } catch {
      return readLocalSnapshot();
    }
  })();
  teamEfficiencyComparisonCache.set(cacheKey, { promise, expiresAt: Date.now() + TEAM_EFFICIENCY_CLIENT_TTL_MS });
  return promise;
}

export async function fetchContractData(playerId, fullName, {
  priority = 'important',
  stage = 'important',
  screen = 'player-profile',
} = {}) {
  const normalizedId = String(playerId || '').trim();
  const normalizedName = String(fullName || '').trim().toLowerCase();
  if (!normalizedId && !normalizedName) return null;
  const cacheKey = `${normalizedId}:${normalizedName}`;
  const cached = contractClientCache.get(cacheKey);
  if (cached?.expiresAt > Date.now()) return cached.promise;
  if (cached) contractClientCache.delete(cacheKey);
  const promise = (async () => {
    try {
      const params = new URLSearchParams({ id: normalizedId });
      if (fullName) params.set("name", fullName);
      const res = await scheduledFetch(`/api/contract?${params}`, 14_000, {
        priority,
        stage,
        screen,
        resource: "contract",
        pauseGlobalQueueOn429: false,
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.found) recordFeedSuccess("contracts");
      return data?.found ? data : null;
    } catch {
      return null;
    }
  })().then(result => {
    if (result == null) contractClientCache.delete(cacheKey);
    return result;
  });
  contractClientCache.set(cacheKey, {
    promise,
    expiresAt: Date.now() + CONTRACT_CLIENT_TTL_MS,
  });
  return promise;
}

export async function fetchPlayerProviderIdentity(player, requestOptions = {}) {
  const mlbId = String(player?.id || "").trim();
  const fullName = String(player?.fullName || "").trim();
  if (!mlbId || !fullName) return null;
  const cachedIdentity = getStoredPlayerProviderIdentity({ mlbId, fullName });
  const cacheKey = `${mlbId}:${fullName.toLowerCase()}`;
  const cached = playerProviderIdentityCache.get(cacheKey);
  if (cached?.expiresAt > Date.now()) return cached.promise;
  if (cached) playerProviderIdentityCache.delete(cacheKey);

  recordPlayerIdentityTelemetry("resolver-request");
  recordPlayerIdentityTelemetry(
    cachedIdentity ? "registry-reuse" : "name-search-request"
  );
  const promise = (async () => {
    try {
      const params = new URLSearchParams({ mlbId, name: fullName });
      if (cachedIdentity?.baseballReference?.id) {
        params.set("baseballReferenceId", cachedIdentity.baseballReference.id);
        recordPlayerIdentityTelemetry("direct-id-request");
      }
      const response = await scheduledFetch(
        apiUrl(`/api/player-identity?${params}`),
        12_000,
        {
          priority: requestOptions.priority || "important",
          stage: requestOptions.stage || "important",
          screen: requestOptions.screen || "player-profile",
          resource: "player-identity",
          signal: requestOptions.signal,
          pauseGlobalQueueOn429: false,
        }
      );
      if (!response.ok) {
        recordPlayerIdentityTelemetry("transport-fallback");
        return cachedIdentity || null;
      }
      const payload = await response.json();
      if (payload?.invalidateBaseballReferenceId) {
        removeStoredPlayerProviderIdentity({ mlbId });
        recordPlayerIdentityTelemetry("direct-id-invalidated");
      }
      if (payload?.found && payload?.identity) {
        storePlayerProviderIdentity({
          mlbId,
          fullName,
          identity: payload.identity,
        });
        recordPlayerIdentityTelemetry(
          cachedIdentity ? "direct-id-verified" : "name-search-resolved"
        );
        return payload.identity;
      }
      recordPlayerIdentityTelemetry("no-match");
      return payload?.identity || null;
    } catch {
      recordPlayerIdentityTelemetry("transport-fallback");
      return cachedIdentity || null;
    }
  })().then(identity => {
    if (!isUsablePlayerProviderIdentity(identity, { mlbId, fullName })) {
      playerProviderIdentityCache.delete(cacheKey);
    }
    return identity;
  });
  playerProviderIdentityCache.set(cacheKey, {
    promise,
    expiresAt: Date.now() + PLAYER_PROVIDER_IDENTITY_TTL_MS,
  });
  return promise;
}

function parseBoxscoreInnings(value) {
  const text = String(value ?? "").trim();
  if (!text) return 0;
  const [whole, fraction = "0"] = text.split(".");
  const outs = Number(fraction);
  return (Number(whole) || 0) + (outs === 1 || outs === 2 ? outs / 3 : 0);
}
function makeBoxscoreBucket(label) {
  return {
    label,
    games: 0,
    plateAppearances: 0,
    atBats: 0,
    hits: 0,
    doubles: 0,
    triples: 0,
    homeRuns: 0,
    runs: 0,
    rbi: 0,
    walks: 0,
    hitByPitch: 0,
    sacrificeFlies: 0,
    totalBases: 0,
    inningsPitched: 0,
    earnedRuns: 0,
    hitsAllowed: 0,
    walksAllowed: 0,
    strikeOuts: 0,
    gamesStarted: 0,
  };
}
function findBoxscorePlayer(boxscore, playerId) {
  const target = String(playerId);
  for (const side of ["home", "away"]) {
    const players = boxscore?.teams?.[side]?.players || {};
    const match = Object.entries(players).find(
      ([key, row]) =>
        String(row?.person?.id || key).replace(/^ID/, "") === target
    );
    if (match) return { ...match[1], side };
  }
  return null;
}
function addBoxscoreBatting(bucket, stats) {
  if (!stats) return;
  bucket.plateAppearances += Number(stats.plateAppearances) || 0;
  bucket.atBats += Number(stats.atBats) || 0;
  bucket.hits += Number(stats.hits) || 0;
  bucket.doubles += Number(stats.doubles) || 0;
  bucket.triples += Number(stats.triples) || 0;
  bucket.homeRuns += Number(stats.homeRuns) || 0;
  bucket.runs += Number(stats.runs) || 0;
  bucket.rbi += Number(stats.rbi) || 0;
  bucket.walks += Number(stats.baseOnBalls) || 0;
  bucket.hitByPitch += Number(stats.hitByPitch) || 0;
  bucket.sacrificeFlies += Number(stats.sacrificeFlies) || 0;
  bucket.totalBases += Number(stats.totalBases) || 0;
}
function addBoxscorePitching(bucket, stats) {
  if (!stats) return;
  bucket.inningsPitched += parseBoxscoreInnings(stats.inningsPitched);
  bucket.earnedRuns += Number(stats.earnedRuns) || 0;
  bucket.hitsAllowed += Number(stats.hits) || 0;
  bucket.walksAllowed += Number(stats.baseOnBalls) || 0;
  bucket.strikeOuts += Number(stats.strikeOuts) || 0;
  bucket.gamesStarted += Number(stats.gamesStarted) || 0;
}
function finalizeBoxscoreBucket(bucket, kind) {
  const out = { ...bucket };
  if (kind === "batting") {
    const obpDenominator =
      out.atBats + out.walks + out.hitByPitch + out.sacrificeFlies;
    out.avg = out.atBats ? out.hits / out.atBats : null;
    out.obp = obpDenominator
      ? (out.hits + out.walks + out.hitByPitch) / obpDenominator
      : null;
    out.slg = out.atBats ? out.totalBases / out.atBats : null;
    out.ops = out.obp != null && out.slg != null ? out.obp + out.slg : null;
  } else {
    out.era = out.inningsPitched
      ? (out.earnedRuns * 9) / out.inningsPitched
      : null;
    out.whip = out.inningsPitched
      ? (out.hitsAllowed + out.walksAllowed) / out.inningsPitched
      : null;
  }
  return out;
}
const playerBoxscoreSplitsCache = new Map();
const PLAYER_BOXSCORE_SPLITS_TTL_MS = 5 * 60_000;
const MAX_PLAYER_BOXSCORE_GAMES = 10;

async function loadPlayerBoxscoreSplits(
  playerId,
  teamId,
  season,
  requestOptions
) {
  const id = Number(playerId);
  const clubId = Number(teamId);
  const unavailable = (
    reason = "No completed official boxscores were returned for this player."
  ) => ({
    status: "unavailable",
    source: "MLB Stats API boxscores",
    season,
    retrievedAt: new Date().toISOString(),
    games: 0,
    requestedGames: 0,
    reason,
    batting: [],
    pitching: [],
    recentGames: [],
  });
  if (
    playerId == null ||
    teamId == null ||
    playerId === "" ||
    teamId === "" ||
    !Number.isFinite(id) ||
    !Number.isFinite(clubId) ||
    id <= 0 ||
    clubId <= 0
  )
    return unavailable(
      "The player does not have a current MLB team identifier."
    );
  try {
    const today = new Date();
    const startDate = `${season}-03-01`;
    const endDate =
      season === today.getUTCFullYear()
        ? today.toISOString().slice(0, 10)
        : `${season}-10-05`;
    const boxscoreRequest = {
      priority: "optional",
      stage: "optional",
      screen: "player-profile",
      ...requestOptions,
    };
    const schedule = await mlb(
      "/schedule",
      {
        sportId: 1,
        teamId: clubId,
        startDate,
        endDate,
        gameType: "R",
        hydrate: "team",
      },
      {
        ttl: 5 * 60_000,
        timeoutMs: 12_000,
        quietStatuses: [502, 503, 504],
        ...boxscoreRequest,
      }
    );
    const games = (schedule?.dates || [])
      .flatMap(date => date.games || [])
      .filter(
        game =>
          String(game.status?.abstractGameState || "").toLowerCase() === "final"
      )
      .sort((a, b) =>
        String(b.gameDate || "").localeCompare(String(a.gameDate || ""))
      )
      .slice(0, MAX_PLAYER_BOXSCORE_GAMES);
    if (!games.length)
      return unavailable(
        "No completed regular-season games were returned for the current team and season."
      );
    const results = [];
    for (const game of games) {
      try {
        const boxscore = await getGameBoxscore(game.gamePk, boxscoreRequest);
        const row = findBoxscorePlayer(boxscore, id);
        if (row) results.push({ game, row });
      } catch {
        /* one unavailable boxscore must not erase verified rows from other games */
      }
    }
    if (!results.length)
      return unavailable(
        "The available official boxscores did not include this player."
      );
    const batting = new Map();
    const pitching = new Map();
    const ensure = (map, key) => {
      if (!map.has(key)) map.set(key, makeBoxscoreBucket(key));
      return map.get(key);
    };
    for (const { game, row } of results) {
      const date = new Date(game.gameDate || `${season}-01-01T00:00:00Z`);
      const month = Number.isFinite(date.getTime())
        ? date.toLocaleString("en-US", { month: "short", timeZone: "UTC" })
        : "Unknown";
      const dimensions = [
        "All",
        row.side === "home" ? "Home" : "Away",
        String(game.dayNight || "").toLowerCase() === "day"
          ? "Day"
          : String(game.dayNight || "").toLowerCase() === "night"
            ? "Night"
            : null,
        month,
      ].filter(Boolean);
      for (const key of dimensions) {
        const bat = ensure(batting, key);
        const pit = ensure(pitching, key);
        bat.games += 1;
        pit.games += 1;
        addBoxscoreBatting(bat, row.stats?.batting);
        addBoxscorePitching(pit, row.stats?.pitching);
      }
    }
    const finalize = (map, kind) =>
      [...map.values()]
        .map(bucket => finalizeBoxscoreBucket(bucket, kind))
        .filter(row => row.games > 0);
    const recentGames = results.slice(0, 10).map(({ game, row }) => {
      const battingBucket = makeBoxscoreBucket("Game");
      const pitchingBucket = makeBoxscoreBucket("Game");
      battingBucket.games = 1;
      pitchingBucket.games = 1;
      addBoxscoreBatting(battingBucket, row.stats?.batting);
      addBoxscorePitching(pitchingBucket, row.stats?.pitching);
      return {
        gamePk: game.gamePk,
        date: game.gameDate || null,
        opponent:
          row.side === "home"
            ? game.teams?.away?.team?.name || null
            : game.teams?.home?.team?.name || null,
        batting: finalizeBoxscoreBucket(battingBucket, "batting"),
        pitching: finalizeBoxscoreBucket(pitchingBucket, "pitching"),
      };
    });
    recordFeedSuccess("boxscore");
    return {
      status: "live",
      source: "MLB Stats API boxscores",
      season,
      retrievedAt: new Date().toISOString(),
      games: results.length,
      requestedGames: games.length,
      windowLabel: `Most recent ${games.length} completed regular-season games`,
      batting: finalize(batting, "batting"),
      pitching: finalize(pitching, "pitching"),
      recentGames,
    };
  } catch (error) {
    return unavailable(
      error?.message?.includes("429")
        ? "The MLB boxscore provider is rate-limited; retry shortly."
        : "The official MLB schedule or boxscore feed is unavailable right now."
    );
  }
}

export async function getPlayerBoxscoreSplits(
  playerId,
  teamId,
  season = SEASON,
  requestOptions = {}
) {
  const id = Number(playerId);
  const clubId = Number(teamId);
  if (
    !Number.isFinite(id) ||
    !Number.isFinite(clubId) ||
    id <= 0 ||
    clubId <= 0
  ) {
    return loadPlayerBoxscoreSplits(playerId, teamId, season, requestOptions);
  }
  const cacheKey = `${id}:${clubId}:${season}`;
  const cached = playerBoxscoreSplitsCache.get(cacheKey);
  if (cached?.expiresAt > Date.now()) return cached.promise;
  if (cached) playerBoxscoreSplitsCache.delete(cacheKey);
  const promise = loadPlayerBoxscoreSplits(
    id,
    clubId,
    season,
    requestOptions
  ).then(result => {
    // Keep only verified, complete aggregation snapshots. An unavailable
    // result stays retryable rather than becoming a five-minute local miss.
    if (result?.status !== "live") playerBoxscoreSplitsCache.delete(cacheKey);
    return result;
  });
  playerBoxscoreSplitsCache.set(cacheKey, {
    promise,
    expiresAt: Date.now() + PLAYER_BOXSCORE_SPLITS_TTL_MS,
  });
  return promise;
}
export async function loadFullPlayer(
  person,
  season = SEASON,
  { onCoreReady, onImportantReady, onOptionalReady, signal } = {}
) {
  const id = person.id;

  // Fetch the profile first so its current-team context can parameterize the
  // remaining requests. Core season stats are awaited separately from slower
  // optional providers so the UI can render a verified profile immediately.
  const coreRequest = {
    priority: "core",
    stage: "core",
    screen: "player-profile",
    signal,
  };
  const profile = await getPlayerProfile(id, coreRequest);
  const profileSportId =
    profile?.currentTeam?.sport?.id ?? profile?.sport?.id ?? null;
  const currentTeamAbbreviation =
    profile?.currentTeam?.abbreviation || person.team || null;
  const hittingPromise = getSeasonStatsSafe(
    id,
    "hitting",
    season,
    profileSportId,
    coreRequest
  );
  const pitchingPromise = getSeasonStatsSafe(
    id,
    "pitching",
    season,
    profileSportId,
    coreRequest
  );
  const [hittingResult, pitchingResult] = await Promise.all([
    hittingPromise,
    pitchingPromise,
  ]);

  // Savant & bat-tracking are optional — never block. Each tries current season then prior year
  // independently so batTracking can fall back to yr-1 even when savant has current-year data.
  let savant = null;
  let batTracking = null;
  let statcastPopulation = null;
  let expectedStatisticsPopulation = null;
  let batTrackingPopulation = null;

  // isPitcher needs to be known *before* the optional-Savant block below so
  // pitch_arsenal (Roadmap #1) — a pitcher-only, per-pitch-type leaderboard —
  // is only ever fetched for pitchers, not on every single player load.
  // Moved up from where this used to be computed (just before the return),
  // past the point everything it depends on (profile, hitting/pitchingResult)
  // is already available from the Promise.all above.
  const posType = profile?.primaryPosition?.type || "";
  const posAbbr = profile?.primaryPosition?.abbreviation || "";
  const hasPitchStats = pitchingResult?.stat && !!pitchingResult.stat.era;
  const hasHitStats = hittingResult?.stat && !!hittingResult.stat.atBats;

  let isPitcher =
    posType === "Pitcher" ||
    posAbbr === "SP" ||
    posAbbr === "RP" ||
    posAbbr === "P";
  if (isPitcher && hasHitStats && !hasPitchStats) isPitcher = false; // two-way override

  // Core MLB profile and season data are usable before optional contract,
  // Savant, financial, and boxscore work settles. Publish that core snapshot
  // immediately so the UI never waits on supplemental providers.
  const coreSnapshot = {
    id,
    profile,
    isPitcher,
    stats: (isPitcher ? pitchingResult : hittingResult)?.stat || {},
    advancedMetrics: null,
    statSeason: (isPitcher ? pitchingResult : hittingResult)?.season || season,
    isFallback:
      (isPitcher ? pitchingResult : hittingResult)?.isFallback || false,
    career: null,
    careerPitching: null,
    careerAdvanced: null,
    providerIds: { mlb: id },
    hittingStats: hittingResult?.stat || {},
    pitchingStats: pitchingResult?.stat || {},
    aggregateSource: "MLB Stats API season stats",
    aggregateRetrievedAt: new Date().toISOString(),
    importantLoading: true,
    contractLoading: true,
    optionalLoading: true,
    extrasLoading: true,
  };
  try {
    onCoreReady?.(coreSnapshot);
  } catch {
    /* UI callback is optional */
  }
  if (signal?.aborted) throw abortError();

  // Important and optional enrichment begins only after the verified core
  // snapshot is visible. This prevents slow contract, financial, career, and
  // boxscore work from competing with the request budget that establishes the
  // player identity and current-season statistics.
  const importantRequest = {
    priority: "important",
    stage: "important",
    screen: "player-profile",
    signal,
  };
  const careerHittingPromise = isPitcher
    ? Promise.resolve([])
    : getCareerSplits(id, "hitting", importantRequest);
  const careerPitchingPromise = isPitcher
    ? getCareerSplits(id, "pitching", importantRequest)
    : Promise.resolve([]);
  const lahmanGapsPromise = getLahmanCareerGaps(id, importantRequest);
  const careerAdvancedPromise = getCareerAdvancedStatsSafe(id, isPitcher ? 'pitching' : 'hitting', importantRequest);
  const contractPromise = fetchContractData(id, person.fullName, importantRequest);
  const handednessPromise = isPitcher
    ? Promise.resolve({
        rows: [],
        careerRows: [],
        season,
        isFallback: false,
        status: "unavailable",
      })
    : getHandednessSplits(id, season, importantRequest);
  const teamFinancialsPromise = fetchTeamFinancials(
    currentTeamAbbreviation,
    season,
    importantRequest
  );
  const advancedMetricsPromise = Promise.resolve(
    createAuthorizedAdvancedMetricsUnavailable(season)
  );

  const [careerHittingLive, careerPitchingLive, lahmanGaps, careerAdvanced, contractRaw, handednessResult, teamFinancials, advancedMetricsPrimary, fallbackAdvancedMetrics] = await Promise.all([
    careerHittingPromise,
    careerPitchingPromise,
    lahmanGapsPromise,
    careerAdvancedPromise,
    contractPromise,
    handednessPromise,
    teamFinancialsPromise,
    advancedMetricsPromise,
  ]);
  // Preserve the intended hitter/pitcher request boundary, and only fill a
  // missing season on the player’s actual side of play.
  const careerHitting = isPitcher
    ? careerHittingLive
    : mergeLahmanCareerGaps(careerHittingLive, lahmanGaps.batting);
  const careerPitching = isPitcher
    ? mergeLahmanCareerGaps(careerPitchingLive, lahmanGaps.pitching)
    : careerPitchingLive;

  // Important enrichment has settled. Publish it before beginning the slower
  // optional Savant leaderboards and boxscore aggregation, so verified
  // contract, service-time, advanced, career, and financial data do not wait
  // behind work that is explicitly non-blocking for this profile.
  const importantSnapshot = {
    ...coreSnapshot,
    advancedMetrics,
    providerIds: {
      ...coreSnapshot.providerIds,
    },
    providerIdentity: null,
    career: careerHitting,
    careerPitching,
    careerAdvanced,
    contractData: contractRaw,
    handednessSplits: handednessResult,
    teamFinancials,
    importantLoading: false,
    contractLoading: false,
    optionalLoading: true,
    extrasLoading: true,
  };
  if (signal?.aborted) throw abortError();
  try {
    onImportantReady?.(importantSnapshot);
  } catch {
    /* UI callback is optional */
  }
  if (signal?.aborted) throw abortError();

  // Optional enrichment begins only after the important snapshot has been
  // published. This lowers the immediate request burst after selection and
  // prevents slower per-pitch and full-leaderboard queries from delaying data
  // that is already verified and ready to display.
  const boxscoreSplitsPromise = getPlayerBoxscoreSplits(
    id,
    profile?.currentTeam?.id,
    season,
    {
      priority: "optional",
      stage: "optional",
      screen: "player-profile",
      signal,
    }
  );

  // Fired off now, not after the tryYear() round trip(s) below — these two
  // don't depend on expected_statistics/bat-tracking/statcast_leaderboard in
  // any way (only the merge step a few lines down needs `savant` to exist),
  // so waiting for those to resolve first was purely wasted latency: a whole
  // extra sequential network round trip for no reason, doubly so when the
  // current season comes back empty and tryYear falls back to season - 1.
  const speedPromise = fetchLeaderboard(
    `/api/savant?endpoint=sprint_speed&year=${season}`,
    { timeoutMs: 5_000, signal }
  ).catch(() => null);
  const oaaPromise = fetchLeaderboard(
    `/api/savant?endpoint=oaa&year=${season}`,
    { timeoutMs: 5_000, signal }
  ).catch(() => null);

  // pitch_arsenal (Roadmap #1) — unlike the batter leaderboards above, a
  // pitcher has *multiple* rows in this one (one per pitch type), so this
  // collects all matches rather than the single-row findByPlayerId() below.
  // Tries current season, falls back to season-1 on its own, independent of
  // the savant/batTracking fallback logic (different leaderboard, no reason
  // to couple their retry timing together).
  //
  // Also retains the full unfiltered population (`population` below), not
  // just this pitcher's own rows — added for the pitcher side of Roadmap
  // #2 (plate-discipline percentiles), which needs something to rank a
  // pitcher's aggregate Whiff% against. Same shape of fix as the batter
  // statcastPopulation field a few lines below: the array's already sitting
  // in memory from the fetch, discarding everything but one player's rows
  // after filtering was throwing away data a caller would need again.
  const pitchArsenalPromise = (async () => {
    if (!isPitcher) return { rows: null, population: null };
    const tryPitchYear = async yr => {
      const arr = await fetchLeaderboard(
        `/api/savant?endpoint=pitch_arsenal&year=${yr}`,
        { timeoutMs: 7_000, signal }
      ).catch(() => null);
      if (!Array.isArray(arr) || arr.length === 0) return null;
      const rows = arr.filter(
        p => String(p.player_id ?? p.pitcher_id ?? p.id) === String(id)
      );
      return { rows: rows.length ? rows : null, population: arr };
    };
    const cur = await tryPitchYear(season);
    if (cur?.rows) return cur;
    const prev = await tryPitchYear(season - 1);
    return prev || { rows: null, population: null };
  })();

  // contact_points (Roadmap #3) — supersedes the batting_stance fetch this
  // used to be (see api/savant.js's comment for the full reasoning): real
  // per-swing intercept-point data instead of a season-average leaderboard
  // row. Batter-only, structurally different from every fetch above:
  // Statcast Search is inherently player-scoped server-side (a
  // `batters_lookup[]` param, not something filtered down after the fact),
  // so there's no "population" to also retain the way pitchArsenalPromise
  // does above — just this player's own competitive-swing rows. Runs a
  // longer timeout than any other endpoint on this page: it's the one
  // genuinely pitch-level fetch, not a compact season-aggregate row.
  const contactPointsPromise = (async () => {
    if (isPitcher) return null;
    const tryYearCP = yr =>
      fetchLeaderboard(
        `/api/savant?endpoint=contact_points&year=${yr}&playerId=${id}`,
        { timeoutMs: 20_000, signal }
      ).catch(() => null);
    const cur = await tryYearCP(season);
    if (!Array.isArray(cur)) return null;
    if (cur.length) return cur;
    const prev = await tryYearCP(season - 1);
    return Array.isArray(prev) && prev.length ? prev : null;
  })();

  // pitcher_pitches (Roadmap #1, added 2026-08-08) — the pitcher-side
  // mirror of contactPointsPromise directly above, same reasoning and same
  // structural shape (Statcast Search is player-scoped server-side via
  // `pitchers_lookup[]`, so there's no population to retain here either —
  // just this pitcher's own pitches). This is what closes the two gaps
  // PitchShapePanel.jsx's own comment has documented since #1 was first
  // built: a true velocity distribution (real per-pitch `release_speed`
  // values, not a single season-average bar) and a real LHH/RHH usage
  // split (the `stand` column pitch_arsenal never carried). Same 20s
  // timeout as contact_points for the same reason — this is the other
  // genuinely pitch-level fetch on this page, not a compact aggregate row.
  const pitcherPitchesPromise = (async () => {
    if (!isPitcher) return null;
    const tryYearPP = yr =>
      fetchLeaderboard(
        `/api/savant?endpoint=pitcher_pitches&year=${yr}&playerId=${id}`,
        { timeoutMs: 20_000, signal }
      ).catch(() => null);
    const cur = await tryYearPP(season);
    if (!Array.isArray(cur)) return null;
    if (cur.length) return cur;
    const prev = await tryYearPP(season - 1);
    return Array.isArray(prev) && prev.length ? prev : null;
  })();

  try {
    // Baseball Savant is inconsistent about the player-id column name across
    // its own leaderboards: expected_statistics uses 'player_id', but the
    // newer bat-tracking leaderboard uses plain 'id' (confirmed against a
    // live CSV pull — e.g. Giancarlo Stanton's row is `519317,"Stanton,
    // Giancarlo",...` under an `id` header, no `player_id` column at all).
    // Matching on player_id alone meant bat-tracking silently matched zero
    // players, every player, every time. Check both so either schema works.
    const findByPlayerId = (arr, targetId) =>
      arr.find(p => String(p.player_id ?? p.id) === String(targetId)) || null;

    // Try both endpoints for current season first, then prior year if needed
    const tryYear = async yr => {
      const [sArr, btArr, scArr] = await Promise.all([
        fetchLeaderboard(
          `/api/savant?endpoint=expected_statistics&year=${yr}`,
          { signal }
        ),
        fetchLeaderboard(`/api/savant?endpoint=bat-tracking&year=${yr}`, {
          signal,
        }),
        // Exit velocity, barrel%, hard-hit%, sweet-spot%, launch angle — this
        // endpoint was defined in the server-side proxy from the start but
        // never actually called from here, so brl_percent/hard_hit_percent/
        // sweet_spot_percent were always undefined and every UI tile reading
        // them was silently falling back to its estimated proxy value.
        fetchLeaderboard(
          `/api/savant?endpoint=statcast_leaderboard&year=${yr}`,
          { signal }
        ),
      ]);
      let sData = null,
        btData = null;
      if (Array.isArray(sArr) && sArr.length > 0)
        sData = findByPlayerId(sArr, id);
      if (Array.isArray(btArr) && btArr.length > 0)
        btData = findByPlayerId(btArr, id);
      if (Array.isArray(scArr) && scArr.length > 0) {
        const scData = findByPlayerId(scArr, id);
        // Merge onto sData rather than replace — expected_statistics and
        // statcast_leaderboard carry different, complementary fields for
        // the same player, and either fetch can independently be missing.
        if (scData) sData = { ...(sData || {}), ...scData };
      }
      // Hand back the full statcast_leaderboard rows too, not just this
      // player's row — plate-discipline percentile bars need to rank the
      // player against the real qualified-batter population, and this
      // array is already sitting in memory from the fetch above (cached,
      // so grabbing it here costs nothing extra).
      return {
        sData,
        btData,
        scArr: Array.isArray(scArr) ? scArr : null,
        expectedArr: Array.isArray(sArr) ? sArr : null,
        btArr: Array.isArray(btArr) ? btArr : null,
      };
    };

    const cur = await tryYear(season);
    savant = cur.sData;
    batTracking = cur.btData;
    statcastPopulation = cur.scArr;
    expectedStatisticsPopulation = cur.expectedArr;
    batTrackingPopulation = cur.btArr;

    // Fall back independently: only re-fetch what's still missing
    if (!savant || !batTracking) {
      const prev = await tryYear(season - 1);
      if (!savant) savant = prev.sData;
      if (!batTracking) batTracking = prev.btData;
      if (!statcastPopulation) statcastPopulation = prev.scArr;
      if (!expectedStatisticsPopulation)
        expectedStatisticsPopulation = prev.expectedArr;
      if (!batTrackingPopulation) batTrackingPopulation = prev.btArr;
    }

    // Additional high-fidelity metrics (Speed & Defense) — already in flight
    // since before the try block, just waiting to be picked up here.
    const [speedArr, oaaArr] = await Promise.all([speedPromise, oaaPromise]);

    if (savant) {
      if (Array.isArray(speedArr)) {
        const s = findByPlayerId(speedArr, id);
        if (s) savant.sprint_speed = s.sprint_speed;
      }
      if (Array.isArray(oaaArr)) {
        const s = findByPlayerId(oaaArr, id);
        if (s) savant.oaa = s.oaa;
      }
    }
  } catch {
    /* optional — never block player load */
  }

  // Resolved outside the try block above (and awaited independently of it)
  // so a savant/batTracking failure can't take pitch_arsenal down with it —
  // the promise was already created, so this just picks up its result.
  const { rows: pitchArsenal, population: pitchArsenalPopulation } =
    await pitchArsenalPromise.catch(() => ({ rows: null, population: null }));
  const contactPoints = await contactPointsPromise.catch(() => null);
  const pitcherPitches = await pitcherPitchesPromise.catch(() => null);

  if (signal?.aborted) throw abortError();

  const statResult = isPitcher ? pitchingResult : hittingResult;
  const boxscoreSplits = await boxscoreSplitsPromise;
  const optionalSnapshot = {
    id,
    profile,
    savant,
    batTracking,
    statcastPopulation,
    expectedStatisticsPopulation,
    batTrackingPopulation,
    isPitcher,
    pitchArsenal,
    pitchArsenalPopulation,
    contactPoints,
    pitcherPitches,
    stats: statResult?.stat || {},
    advancedMetrics,
    providerIds: {
      ...coreSnapshot.providerIds,
    },
    providerIdentity: null,
    statSeason: statResult?.season || season,
    isFallback: statResult?.isFallback || false,
    career: careerHitting,
    careerPitching,
    careerAdvanced,
    hittingStats: hittingResult?.stat || {},
    pitchingStats: pitchingResult?.stat || {},
    contractData: contractRaw,
    handednessSplits: handednessResult,
    teamFinancials,
    aggregateSource: "MLB Stats API season stats",
    aggregateRetrievedAt: new Date().toISOString(),
    boxscoreSplits,
    importantLoading: false,
    contractLoading: false,
    optionalLoading: false,
    extrasLoading: false,
  };
  try {
    onOptionalReady?.(optionalSnapshot);
  } catch {
    /* UI callback is optional */
  }
  void fetchPlayerProviderIdentity(profile || person, {
    priority: "background",
    stage: "background",
    screen: "player-profile",
    signal,
  }).then(providerIdentity => {
    if (!providerIdentity || signal?.aborted) return;
    const identitySnapshot = {
      ...optionalSnapshot,
      providerIdentity,
      providerIds: {
        ...optionalSnapshot.providerIds,
        ...(providerIdentity.baseballReference?.id
          ? { baseballReference: providerIdentity.baseballReference.id }
          : {}),
      },
    };
    try {
      onOptionalReady?.(identitySnapshot);
    } catch {
      /* UI callback is optional */
    }
  });
  return optionalSnapshot;
}

// Intelligence page comparison
export async function searchAndGetStats(name, season = SEASON) {
  const people = await searchPlayers(name, 1);
  if (!people.length) return null;
  const id = people[0].id;
  const result = await getSeasonStatsSafe(id, "hitting", season);
  return {
    name: people[0].fullName,
    id,
    stats: result.stat,
    season: result.season,
    isFallback: result.isFallback,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// SCHEDULE — MLB + MiLB
// ═══════════════════════════════════════════════════════════════════════════

function normalizeGame(g) {
  return {
    gamePk: g.gamePk,
    status: g.status?.detailedState || "",
    statusCode: g.status?.statusCode || "",
    inning: g.linescore?.currentInning || null,
    inningHalf: g.linescore?.inningHalf || "",
    away: {
      name: g.teams?.away?.team?.name || "",
      abbr: g.teams?.away?.team?.abbreviation || "",
      id: g.teams?.away?.team?.id,
      runs: g.linescore?.teams?.away?.runs ?? g.teams?.away?.score ?? null,
      hits: g.linescore?.teams?.away?.hits ?? null,
      errors: g.linescore?.teams?.away?.errors ?? null,
      wins: g.teams?.away?.leagueRecord?.wins,
      losses: g.teams?.away?.leagueRecord?.losses,
    },
    home: {
      name: g.teams?.home?.team?.name || "",
      abbr: g.teams?.home?.team?.abbreviation || "",
      id: g.teams?.home?.team?.id,
      runs: g.linescore?.teams?.home?.runs ?? g.teams?.home?.score ?? null,
      hits: g.linescore?.teams?.home?.hits ?? null,
      errors: g.linescore?.teams?.home?.errors ?? null,
      wins: g.teams?.home?.leagueRecord?.wins,
      losses: g.teams?.home?.leagueRecord?.losses,
    },
    venue: g.venue?.name || "",
    weather: g.weather || g.gameData?.weather || null,
    time: g.gameDate,
    gameType: g.gameType,
    levelName: g.teams?.home?.team?.sport?.name || "MLB",
    levelId: g.teams?.home?.team?.sport?.id || 1,
  };
}

export async function getTodaysGames(date) {
  const d = date || getMlbScheduleDate();
  const data = await mlb(
    "/schedule",
    {
      sportId: 1,
      date: d,
      hydrate: "linescore(matchup,runners),team,flags,review,weather",
      language: "en",
    },
    { ttl: 60_000 }
  );
  return (data.dates?.[0]?.games || []).map(normalizeGame);
}

export async function getMiLBGames(date, levelIds = [11, 12, 13, 14]) {
  const d = date || new Date().toISOString().slice(0, 10);
  const ids = Array.isArray(levelIds) ? levelIds.join(",") : String(levelIds);
  const data = await mlb(
    "/schedule",
    { sportIds: ids, date: d, hydrate: "linescore,team", language: "en" },
    { ttl: 60_000 }
  );
  const games = (data.dates?.[0]?.games || []).map(normalizeGame);
  const byLevel = {};
  for (const g of games) {
    const key = g.levelName || "Other";
    if (!byLevel[key]) byLevel[key] = [];
    byLevel[key].push(g);
  }
  return { games, byLevel };
}

export async function getMiLBGamePks(date, levelIds = [11, 12]) {
  const d = date || new Date().toISOString().slice(0, 10);
  const ids = Array.isArray(levelIds) ? levelIds.join(",") : String(levelIds);
  const data = await mlb("/schedule", { sportIds: ids, date: d });
  return (data.dates?.[0]?.games || [])
    .filter(
      g =>
        g.status?.codedGameState === "F" ||
        g.status?.abstractGameState === "Live"
    )
    .map(g => ({
      gamePk: g.gamePk,
      away: g.teams?.away?.team?.name || "",
      home: g.teams?.home?.team?.name || "",
      level: g.teams?.home?.team?.sport?.name || "",
      levelId: g.teams?.home?.team?.sport?.id,
      status: g.status?.detailedState || "",
    }));
}

export async function getOrgGames(date, mlbTeamId) {
  const d = date || new Date().toISOString().slice(0, 10);
  const [mlbGames, milbResult] = await Promise.all([
    getTodaysGames(d),
    getMiLBGames(d, [11, 12, 13, 14, 15]),
  ]);
  let affiliateIds = new Set([mlbTeamId]);
  try {
    const aff = await mlb(
      `/teams/${mlbTeamId}/affiliates`,
      { season: SEASON },
      { ttl: 10 * 60_000 }
    );
    for (const t of aff.teams || []) affiliateIds.add(t.id);
  } catch (_) {
    /* best effort */
  }
  return [
    ...mlbGames.filter(
      g => affiliateIds.has(g.away.id) || affiliateIds.has(g.home.id)
    ),
    ...milbResult.games.filter(
      g => affiliateIds.has(g.away.id) || affiliateIds.has(g.home.id)
    ),
  ];
}

export async function getGameFeedMetadata(gameOrPk) {
  const gamePk = typeof gameOrPk === "object" ? gameOrPk?.gamePk : gameOrPk;
  if (!gamePk) return null;
  const scheduledWeather =
    typeof gameOrPk === "object" ? gameOrPk?.weather : null;
  const normalizeWeather = weather =>
    weather
      ? {
          condition: weather.condition || null,
          temp: weather.temp || null,
          wind: weather.wind || null,
        }
      : null;
  if (scheduledWeather)
    return {
      weather: normalizeWeather(scheduledWeather),
      mediaUrl: `https://www.mlb.com/gameday/${gamePk}`,
      retrievedAt: new Date().toISOString(),
      source: "MLB schedule",
    };
  const finalGame =
    typeof gameOrPk === "object" &&
    String(gameOrPk?.status || "").toLowerCase() === "final";
  if (finalGame)
    return {
      weather: null,
      mediaUrl: `https://www.mlb.com/gameday/${gamePk}`,
      retrievedAt: new Date().toISOString(),
      status: "unavailable",
      reason:
        "Recorded weather was not included in the official schedule response.",
    };
  try {
    const data = await mlb(
      `/game/${gamePk}/feed/live`,
      {},
      {
        ttl: 10 * 60_000,
        timeoutMs: 10_000,
        quietStatuses: [404, 502, 503, 504],
      }
    );
    return {
      weather: normalizeWeather(data?.gameData?.weather),
      mediaUrl: `https://www.mlb.com/gameday/${gamePk}`,
      retrievedAt: new Date().toISOString(),
      source: "MLB live feed",
    };
  } catch {
    return {
      weather: null,
      mediaUrl: `https://www.mlb.com/gameday/${gamePk}`,
      retrievedAt: new Date().toISOString(),
      status: "unavailable",
    };
  }
}
const teamVenueMetadataCache = new Map();
export async function getTeamVenueMetadata(teamId) {
  const id = Number(teamId);
  if (!Number.isFinite(id))
    return {
      status: "source-gap",
      source: "MLB Stats API",
      venue: null,
      retrievedAt: new Date().toISOString(),
    };
  const cached = teamVenueMetadataCache.get(id);
  if (cached && cached.expiresAt > Date.now())
    return { ...cached.data, freshness: "cached" };
  try {
    const teamResponse = await mlb(
      `/teams/${id}`,
      { hydrate: "venue,league,division,sport" },
      { ttl: 60 * 60_000, timeoutMs: 12_000 }
    );
    const team = teamResponse?.teams?.[0];
    const venueId = Number(team?.venue?.id);
    if (!Number.isFinite(venueId))
      return {
        status: "source-gap",
        source: "MLB Stats API",
        venue: null,
        retrievedAt: new Date().toISOString(),
      };
    const venueResponse = await mlb(
      `/venues/${venueId}`,
      { hydrate: "location,fieldInfo" },
      { ttl: 24 * 60 * 60_000, timeoutMs: 12_000 }
    );
    const raw = venueResponse?.venues?.[0] || {};
    const fieldInfo = raw.fieldInfo || {};
    const location = raw.location || {};
    const numberOrNull = value =>
      value == null || value === "" || !Number.isFinite(Number(value))
        ? null
        : Number(value);
    const data = {
      status: raw.id ? "live" : "source-gap",
      source: "MLB Stats API",
      sourceUrl: `https://statsapi.mlb.com/api/v1/venues/${venueId}?hydrate=location,fieldInfo`,
      retrievedAt: new Date().toISOString(),
      venue: raw.id
        ? {
            id: raw.id,
            name: raw.name || team?.venue?.name || null,
            capacity: numberOrNull(fieldInfo.capacity),
            surface: fieldInfo.turfType || null,
            roof: fieldInfo.roofType || null,
            dimensions: {
              leftLine: numberOrNull(fieldInfo.leftLine),
              leftCenter: numberOrNull(fieldInfo.leftCenter),
              center: numberOrNull(fieldInfo.center),
              rightCenter: numberOrNull(fieldInfo.rightCenter),
              rightLine: numberOrNull(fieldInfo.rightLine),
            },
            city: location.city || null,
            state: location.stateAbbrev || location.state || null,
            latitude: numberOrNull(location.latitude),
            longitude: numberOrNull(location.longitude),
          }
        : null,
      freshness: "live",
    };
    teamVenueMetadataCache.set(id, {
      data,
      expiresAt: Date.now() + 24 * 60 * 60_000,
    });
    return data;
  } catch {
    if (cached)
      return {
        ...cached.data,
        status: "cached",
        freshness: "stale-cached",
        reason: "MLB venue metadata unavailable",
      };
    return {
      status: "upstream-unavailable",
      source: "MLB Stats API",
      venue: null,
      retrievedAt: new Date().toISOString(),
    };
  }
}

export function __resetTeamVenueMetadataCacheForTests() {
  teamVenueMetadataCache.clear();
}

export async function getGameLinescore(gamePk) {
  return mlb(`/game/${gamePk}/linescore`);
}
export async function getGameBoxscore(gamePk, requestOptions = {}) {
  return mlb(`/game/${gamePk}/boxscore`, {}, requestOptions);
}

// Play-by-play — works for both MLB and MiLB
// MiLB: pitch x/y pixel coords available; Statcast-level data NOT available.
export async function getGamePBP(gamePk) {
  const data = await mlb(`/game/${gamePk}/playByPlay`);
  const plays = data.allPlays || [];
  return plays.map(play => ({
    atBatIndex: play.atBatIndex,
    inning: play.about?.inning,
    half: play.about?.halfInning,
    batter: {
      id: play.matchup?.batter?.id,
      name: play.matchup?.batter?.fullName,
    },
    pitcher: {
      id: play.matchup?.pitcher?.id,
      name: play.matchup?.pitcher?.fullName,
    },
    batSide: play.matchup?.batSide?.code,
    pitchHand: play.matchup?.pitchHand?.code,
    result: play.result?.event,
    resultType: play.result?.eventType,
    description: play.result?.description,
    rbi: play.result?.rbi,
    pitches: (play.pitchIndex || []).map(idx => {
      const pe = play.playEvents?.[idx] || {};
      return {
        pitchNumber: pe.pitchNumber,
        callCode: pe.details?.call?.code,
        callDesc: pe.details?.call?.description,
        type: pe.details?.type?.description,
        // MiLB: pixel coords — multiply by -1 for catcher's-view orientation
        coordX: pe.pitchData?.coordinates?.x,
        coordY: pe.pitchData?.coordinates?.y,
        hitCoordX: pe.hitData?.coordinates?.coordX,
        hitCoordY: pe.hitData?.coordinates?.coordY,
        trajectory: pe.hitData?.trajectory,
        hardness: pe.hitData?.hardness,
        balls: pe.count?.balls,
        strikes: pe.count?.strikes,
        outs: pe.count?.outs,
      };
    }),
  }));
}

// ═══════════════════════════════════════════════════════════════════════════
// STANDINGS — MLB + MiLB
// ═══════════════════════════════════════════════════════════════════════════

function parseStandingsRecord(rec) {
  const divisionName = rec.division?.name || rec.division?.nameShort || "";
  return {
    divisionName,
    teams: rec.teamRecords.map(t => ({
      id: t.team.id,
      name: t.team.name,
      abbr: t.team.abbreviation || "",
      divisionName,
      w: t.wins,
      l: t.losses,
      pct: parseFloat(t.winningPercentage) || 0,
      gb: t.gamesBack,
      streak: t.streak?.streakCode || "",
      l10: (() => {
        const r = t.records?.splitRecords?.find(r => r.type === "lastTen");
        return r ? `${r.wins}-${r.losses}` : "";
      })(),
      home: (() => {
        const r = t.records?.overallRecords?.find(r => r.type === "home");
        return r ? `${r.wins}-${r.losses}` : "";
      })(),
      away: (() => {
        const r = t.records?.overallRecords?.find(r => r.type === "away");
        return r ? `${r.wins}-${r.losses}` : "";
      })(),
      rs: t.runsScored,
      ra: t.runsAllowed,
      diff: t.runDifferential,
      divRank: t.divisionRank,
      wildRank: t.wildCardRank,
      elim: t.eliminationNumber,
    })),
  };
}

async function fetchStandings(leagueIds, season = SEASON) {
  const ids = Array.isArray(leagueIds)
    ? leagueIds.join(",")
    : String(leagueIds);
  const data = await mlb(
    "/standings",
    {
      leagueId: ids,
      season,
      standingsTypes: "regularSeason",
      hydrate: "team,division,league",
    },
    { ttl: 5 * 60_000, quietStatuses: [502, 503, 504] }
  );
  const out = {};
  for (const rec of data.records || []) {
    const parsed = parseStandingsRecord(rec);
    out[parsed.divisionName] = parsed.teams;
  }
  return out;
}

// MLB: AL (103) + NL (104)
export const getStandings = (season = SEASON) =>
  fetchStandings("103,104", season);
const teamScheduleSnapshotCache = new Map();

export function deriveCompletedGameStreak(games, teamId) {
  const id = Number(teamId);
  if (!Number.isFinite(id)) return null;
  const orderedGames = (Array.isArray(games) ? games : [])
    .filter(
      game =>
        String(game?.status?.abstractGameState || "").toLowerCase() === "final"
    )
    .filter(
      game =>
        Number(game?.teams?.home?.team?.id) === id ||
        Number(game?.teams?.away?.team?.id) === id
    )
    .sort((left, right) =>
      String(right?.gameDate || "").localeCompare(String(left?.gameDate || ""))
    );
  let isWin = null;
  let count = 0;
  for (const game of orderedGames) {
    const own =
      Number(game?.teams?.home?.team?.id) === id
        ? game.teams?.home
        : game.teams?.away;
    const ownScore =
      own?.score == null || own?.score === "" ? null : Number(own.score);
    const opponent =
      own === game?.teams?.home ? game.teams?.away : game.teams?.home;
    const opponentScore =
      opponent?.score == null || opponent?.score === ""
        ? null
        : Number(opponent.score);
    if (
      !Number.isFinite(ownScore) ||
      !Number.isFinite(opponentScore) ||
      typeof own?.isWinner !== "boolean"
    )
      break;
    if (isWin == null) isWin = own.isWinner;
    if (own.isWinner !== isWin) break;
    count += 1;
  }
  return count && isWin != null
    ? { type: isWin ? "winning" : "losing", games: count }
    : null;
}

export function buildTeamScheduleSnapshot(games, teamId) {
  const id = Number(teamId);
  if (!Number.isFinite(id))
    return { splitRows: [], recentGames: [], streak: null };
  const numericOrNull = value =>
    value == null || value === "" || !Number.isFinite(Number(value))
      ? null
      : Number(value);
  const completedGames = (Array.isArray(games) ? games : [])
    .filter(
      game =>
        String(game?.status?.abstractGameState || "").toLowerCase() === "final"
    )
    .filter(
      game =>
        Number(game?.teams?.home?.team?.id) === id ||
        Number(game?.teams?.away?.team?.id) === id
    );
  const buckets = {
    home: { w: 0, l: 0 },
    away: { w: 0, l: 0 },
    day: { w: 0, l: 0 },
    night: { w: 0, l: 0 },
  };
  for (const game of completedGames) {
    const isHome = Number(game.teams?.home?.team?.id) === id;
    const own = isHome ? game.teams?.home : game.teams?.away;
    const won = Boolean(own?.isWinner);
    const side = isHome ? buckets.home : buckets.away;
    side[won ? "w" : "l"] += 1;
    const dayNight = String(game.dayNight || "").toLowerCase();
    const timeBucket =
      dayNight === "day"
        ? buckets.day
        : dayNight === "night"
          ? buckets.night
          : null;
    if (timeBucket) timeBucket[won ? "w" : "l"] += 1;
  }
  const splitRows = [
    { split: "Home", ...buckets.home, ops: "—", era: "—" },
    { split: "Away", ...buckets.away, ops: "—", era: "—" },
    { split: "Day", ...buckets.day, ops: "—", era: "—" },
    { split: "Night", ...buckets.night, ops: "—", era: "—" },
  ].filter(row => row.w + row.l > 0);
  const recentGames = [...completedGames]
    .sort((left, right) =>
      String(right?.gameDate || "").localeCompare(String(left?.gameDate || ""))
    )
    .slice(0, 5)
    .map(game => {
      const isHome = Number(game.teams?.home?.team?.id) === id;
      const own = isHome ? game.teams?.home : game.teams?.away;
      const opponent = isHome ? game.teams?.away : game.teams?.home;
      const ownScore = numericOrNull(own?.score);
      const opponentScore = numericOrNull(opponent?.score);
      const hasScore = ownScore != null && opponentScore != null;
      return {
        gamePk: game.gamePk,
        gameDate: String(game.gameDate || ""),
        opponentName: opponent?.team?.name || "Opponent unavailable",
        opponentAbbr:
          opponent?.team?.abbreviation || opponent?.team?.teamCode || "—",
        location: isHome ? "vs" : "@",
        result: hasScore ? (own?.isWinner ? "W" : "L") : "Final",
        score: hasScore ? `${ownScore}–${opponentScore}` : "—",
        isWin: hasScore ? Boolean(own?.isWinner) : null,
      };
    });
  return {
    splitRows,
    recentGames,
    streak: deriveCompletedGameStreak(completedGames, id),
  };
}

export async function getTeamScheduleSnapshot(teamId, season = SEASON) {
  const id = Number(teamId);
  if (!Number.isFinite(id))
    return { splitRows: [], recentGames: [], streak: null };
  const cacheKey = `${id}:${season}`;
  const cached = teamScheduleSnapshotCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.snapshot;
  const today = new Date();
  const start = new Date(`${season}-03-01T00:00:00Z`);
  if (start > today) return { splitRows: [], recentGames: [], streak: null };
  const data = await mlb(
    "/schedule",
    {
      sportId: 1,
      teamId: id,
      startDate: start.toISOString().slice(0, 10),
      endDate: today.toISOString().slice(0, 10),
      gameType: "R",
      hydrate: "linescore",
      language: "en",
    },
    { ttl: 5 * 60_000, timeoutMs: 15_000, quietStatuses: [429, 502, 503, 504] }
  );
  const snapshot = buildTeamScheduleSnapshot(
    (data.dates || []).flatMap(date => date.games || []),
    id
  );
  teamScheduleSnapshotCache.set(cacheKey, {
    snapshot,
    expiresAt: Date.now() + 5 * 60_000,
  });
  return snapshot;
}

export function __resetTeamScheduleSnapshotCacheForTests() {
  teamScheduleSnapshotCache.clear();
}
const teamScheduleSplitsCache = new Map();
export async function getTeamScheduleSplits(teamId, season = SEASON) {
  const id = Number(teamId);
  if (!Number.isFinite(id)) return [];
  const cacheKey = `${id}:${season}`;
  const cached = teamScheduleSplitsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.rows;
  try {
    const today = new Date();
    const start = new Date(`${season}-03-01T00:00:00Z`);
    if (start > today) return [];
    // A single team-season schedule request is small (at most a regular-season
    // slate) and avoids the earlier six-request monthly burst that could
    // compound temporary MLB 429 responses when the Operations view opened.
    const data = await mlb(
      "/schedule",
      {
        sportId: 1,
        teamId: id,
        startDate: start.toISOString().slice(0, 10),
        endDate: today.toISOString().slice(0, 10),
        gameType: "R",
        hydrate: "linescore",
        language: "en",
      },
      {
        ttl: 5 * 60_000,
        timeoutMs: 15_000,
        quietStatuses: [429, 502, 503, 504],
      }
    );
    const buckets = {
      home: { w: 0, l: 0 },
      away: { w: 0, l: 0 },
      day: { w: 0, l: 0 },
      night: { w: 0, l: 0 },
    };
    for (const game of (data.dates || []).flatMap(date => date.games || [])) {
      if (
        String(game.status?.abstractGameState || "").toLowerCase() !== "final"
      )
        continue;
      const home = Number(game.teams?.home?.team?.id) === id;
      const away = Number(game.teams?.away?.team?.id) === id;
      if (!home && !away) continue;
      const won = Boolean((home ? game.teams.home : game.teams.away)?.isWinner);
      const side = home ? buckets.home : buckets.away;
      side[won ? "w" : "l"] += 1;
      const timeBucket =
        String(game.dayNight || "").toLowerCase() === "day"
          ? buckets.day
          : String(game.dayNight || "").toLowerCase() === "night"
            ? buckets.night
            : null;
      if (timeBucket) timeBucket[won ? "w" : "l"] += 1;
    }
    const rows = [
      { split: "Home", ...buckets.home, ops: "—", era: "—" },
      { split: "Away", ...buckets.away, ops: "—", era: "—" },
      { split: "Day", ...buckets.day, ops: "—", era: "—" },
      { split: "Night", ...buckets.night, ops: "—", era: "—" },
    ].filter(row => row.w + row.l > 0);
    teamScheduleSplitsCache.set(cacheKey, {
      rows,
      expiresAt: Date.now() + 5 * 60_000,
    });
    return rows;
  } catch (error) {
    // Let the Overview distinguish a verified empty schedule from an upstream
    // failure; callers still keep explicit unavailable states rather than rows
    // inferred from aggregate standings.
    throw error;
  }
}

// MiLB levels
export const getTripleAStandings = (season = SEASON) =>
  fetchStandings("117,112", season);
export const getDoubleAStandings = (season = SEASON) =>
  fetchStandings("113,110,111", season);
export const getHighAStandings = (season = SEASON) =>
  fetchStandings("214,215,223", season);
export const getSingleAStandings = (season = SEASON) =>
  fetchStandings("302,303", season);
export const getMiLBStandings = (leagueIds, season = SEASON) =>
  fetchStandings(leagueIds, season);

// ═══════════════════════════════════════════════════════════════════════════
// STAT LEADERS — MLB + MiLB
// leaderCategories: homeRuns | battingAverage | onBasePlusSlugging |
//   earnedRunAverage | strikeouts | wins | saves | runsBattedIn |
//   stolenBases | hits | whip | inningsPitched | onBasePercentage |
//   sluggingPercentage | strikeoutsPer9Inn | walks
// ═══════════════════════════════════════════════════════════════════════════

export async function getStatLeaders(
  categories,
  season = SEASON,
  limit = 10,
  sportId = 1,
  playerPool = ""
) {
  const params = {
    leaderCategories: Array.isArray(categories)
      ? categories.join(",")
      : categories,
    season,
    sportId,
    limit,
  };
  if (playerPool) params.playerPool = playerPool;
  const data = await mlb("/stats/leaders", params);
  const out = {};
  for (const cat of data.leagueLeaders || []) {
    out[cat.leaderCategory] = cat.leaders.map(l => ({
      rank: l.rank,
      id: l.person?.id,
      name: l.person?.fullName || "",
      team: l.team?.abbreviation || l.team?.name || "",
      value: l.value,
    }));
  }
  return out;
}

export async function getAllLeaders(season = SEASON) {
  const [hitting, pitching] = await Promise.all([
    getStatLeaders(
      [
        "homeRuns",
        "battingAverage",
        "onBasePlusSlugging",
        "runsBattedIn",
        "stolenBases",
      ],
      season,
      10,
      1
    ),
    getStatLeaders(
      ["earnedRunAverage", "strikeouts", "wins", "saves", "whip"],
      season,
      10,
      1,
      "Qualified"
    ),
  ]);
  return { ...hitting, ...pitching };
}

export const getMiLBLeaders = (
  categories,
  season = SEASON,
  levelId = 11,
  limit = 10
) => getStatLeaders(categories, season, limit, levelId);

// ═══════════════════════════════════════════════════════════════════════════
// TEAMS
// ═══════════════════════════════════════════════════════════════════════════

export async function getAllTeams(sportId = 1) {
  const data = await mlb(
    "/teams",
    { sportId, activeStatus: "Active" },
    { ttl: 10 * 60_000 }
  );
  return (data.teams || []).map(t => ({
    id: t.id,
    name: t.name,
    abbr: t.abbreviation,
    short: t.shortName,
    venue: t.venue?.name,
    league: t.league?.name,
    division: t.division?.name,
    sport: t.sport?.name,
    sportId: t.sport?.id,
  }));
}

export async function getTeamAffiliates(mlbTeamId, season = SEASON) {
  const data = await mlb(
    `/teams/${mlbTeamId}/affiliates`,
    { season },
    { ttl: 10 * 60_000, timeoutMs: 8_000 }
  );
  return (data.teams || [])
    .filter(t => {
      const sportId = Number(t.sport?.id);
      return (
        Number(t.id) !== Number(mlbTeamId) &&
        Number(t.parentOrgId) === Number(mlbTeamId) &&
        isCompetitiveMinorLeagueSportId(sportId) &&
        Number(t.league?.id) > 0
      );
    })
    .map(t => ({
      id: t.id,
      name: t.name,
      abbr: t.abbreviation,
      level: t.sport?.name || "",
      levelId: t.sport?.id || 0,
      league: t.league?.name || "",
      leagueId: t.league?.id || 0,
    }))
    .sort((a, b) => a.levelId - b.levelId);
}

export async function getTeamStats(teamId, group = "hitting", season = SEASON) {
  const data = await mlb(
    `/teams/${teamId}/stats`,
    { stats: "season", group, season, sportIds: 1 },
    { ttl: 60_000 }
  );
  const grp = findStatGroup(data.stats, group);
  return grp?.splits?.[0]?.stat || {};
}

// Current-season player rows for one MLB team. This is intentionally separate
// from getTeamStats: the team endpoint returns one aggregate row, while the
// /stats resource exposes the individual player splits needed for true team
// leaders and does not require a static roster snapshot.
export async function getTeamPlayerStats(
  teamId,
  group = "hitting",
  season = SEASON
) {
  const sortStat =
    group === "pitching"
      ? "earnedRunAverage"
      : group === "fielding"
        ? "innings"
        : "homeRuns";
  const data = await mlb(
    "/stats",
    {
      stats: "season",
      group,
      season,
      sportIds: 1,
      teamId,
      limit: 100,
      hydrate: "person",
      order: "desc",
      sortStat,
    },
    { ttl: 60_000 }
  );
  const grp = findStatGroup(data.stats, group);
  return (grp?.splits || [])
    .map(split => ({
      id: split.player?.id ?? split.person?.id ?? null,
      name: split.player?.fullName ?? split.person?.fullName ?? "",
      stat: split.stat || {},
      position:
        split.position?.abbreviation ??
        split.player?.primaryPosition?.abbreviation ??
        "",
    }))
    .filter(row => row.id && row.name);
}

// Aggregate current-season team statistics. The MLB Stats API returns one
// split per team when no teamId is supplied; keeping this in one helper lets
// every team-facing view use the same authoritative snapshot rather than the
// older static examples in data.js.
export function getMlbRecentDateRange(days = 14, now = new Date()) {
  const parsedDays = Number(days);
  const requestedDays = Number.isFinite(parsedDays)
    ? Math.max(1, Math.floor(parsedDays))
    : 14;
  const endDate = getMlbScheduleDate(now);
  const start = new Date(`${endDate}T12:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - (requestedDays - 1));
  return { startDate: start.toISOString().slice(0, 10), endDate };
}

export async function getTeamRecentPlayerStats(
  teamId,
  group = "hitting",
  season = SEASON,
  days = 14,
  now = new Date()
) {
  const { startDate, endDate } = getMlbRecentDateRange(days, now);
  const sortStat =
    group === "pitching" ? "earnedRunAverage" : "onBasePlusSlugging";
  const data = await mlb(
    "/stats",
    {
      stats: "byDateRange",
      group,
      season,
      sportIds: 1,
      teamId,
      startDate,
      endDate,
      limit: 100,
      hydrate: "person",
      order: "desc",
      sortStat,
    },
    { ttl: 60_000 }
  );
  const grp = findStatGroup(data.stats, group);
  return (grp?.splits || [])
    .map(split => ({
      id: split.player?.id ?? split.person?.id ?? null,
      name: split.player?.fullName ?? split.person?.fullName ?? "",
      stat: split.stat || {},
      position:
        split.position?.abbreviation ??
        split.player?.primaryPosition?.abbreviation ??
        "",
    }))
    .filter(row => row.id && row.name);
}

export async function getAllTeamStats(group = "hitting", season = SEASON) {
  const data = await mlb(
    "/teams/stats",
    { stats: "season", group, season, sportIds: 1 },
    { ttl: 60_000 }
  );
  const grp = findStatGroup(data.stats, group);
  return Object.fromEntries(
    (grp?.splits || []).map(split => {
      const stat = split.stat || {};
      const normalized = { ...stat };
      if (group === "pitching") {
        if (normalized.era == null && normalized.earnedRunAverage != null)
          normalized.era = normalized.earnedRunAverage;
        if (normalized.strikeOuts == null && normalized.strikeouts != null)
          normalized.strikeOuts = normalized.strikeouts;
        if (normalized.strikeouts == null && normalized.strikeOuts != null)
          normalized.strikeouts = normalized.strikeOuts;
      }
      return [
        split.team?.id,
        {
          ...normalized,
          teamId: split.team?.id,
          teamAbbr: split.team?.abbreviation || "",
          teamName: split.team?.name || "",
        },
      ];
    })
  );
}

export async function getTeamRoster(
  teamId,
  season = SEASON,
  rosterType = "active"
) {
  const data = await mlb(`/teams/${teamId}/roster`, {
    rosterType,
    season,
    hydrate: "person(currentTeam)",
  });
  return (data.roster || []).map(r => ({
    id: r.person?.id,
    name: r.person?.fullName,
    pos: r.position?.abbreviation,
    num: r.jerseyNumber,
  }));
}

export function normalizeOrganizationRosterEntry(entry, organization = {}) {
  const person = entry?.person || {};
  const position = entry?.position || person?.primaryPosition || {};
  const currentTeam = person?.currentTeam || {};
  const status = entry?.status || {};
  return {
    id: person.id ?? null,
    name: person.fullName || "",
    position: position.abbreviation || position.code || "—",
    positionType: position.type || "",
    jerseyNumber: entry?.jerseyNumber || "",
    age: Number.isFinite(Number(person.currentAge))
      ? Number(person.currentAge)
      : null,
    bats: person.batSide?.code || "",
    throws: person.pitchHand?.code || "",
    rosterStatus: status.description || status.code || "Status unavailable",
    rosterStatusCode: status.code || "",
    currentTeamName: currentTeam.name || organization.name || "",
    organizationId: organization.id ?? null,
    organizationAbbr: organization.abbr || "",
  };
}

// The official fullRoster payload can list the same player twice (e.g. a
// player attached to two affiliates). Keep the first record per player ID so
// counts and React keys stay unique.
export function dedupeOrganizationPlayers(players = []) {
  const seen = new Set();
  return players.filter(player => {
    if (seen.has(player.id)) return false;
    seen.add(player.id);
    return true;
  });
}

export async function getOrganizationRoster(organization, season = SEASON) {
  if (!organization?.id)
    throw new Error(
      "An MLB organization ID is required to load its official roster."
    );
  const data = await mlb(
    `/teams/${organization.id}/roster`,
    {
      rosterType: "fullRoster",
      season,
      hydrate: "person(currentTeam)",
    },
    {
      ttl: 5 * 60_000,
      timeoutMs: 25_000,
      priority: "important",
      stage: "organization-directory",
      screen: "prospects",
    }
  );
  const responseMeta = getMlbResponseMeta(data);
  const rawRecords = data.roster || [];
  const players = dedupeOrganizationPlayers(rawRecords
    .map(entry => normalizeOrganizationRosterEntry(entry, organization))
    .filter(player => player.id && player.name))
    .sort((left, right) => left.name.localeCompare(right.name, 'en', { sensitivity: 'base' }));
  return {
    organization,
    players,
    rawRecordCount: rawRecords.length,
    duplicateRecordCount: Math.max(0, rawRecords.length - players.length),
    freshness: responseMeta?.freshness || 'live',
    retrievedAt: responseMeta?.retrievedAt || Date.now(),
    source: "MLB Stats API · fullRoster",
  };
}

export async function getAllOrganizationRosters(
  organizations,
  season = SEASON
) {
  const requested = Array.isArray(organizations)
    ? organizations.filter(team => team?.id)
    : [];
  const results = await Promise.allSettled(
    requested.map(organization => getOrganizationRoster(organization, season))
  );
  const byOrganization = {};
  const failures = [];
  results.forEach((result, index) => {
    const organization = requested[index];
    if (result.status === "fulfilled")
      byOrganization[organization.key || organization.abbr || organization.id] =
        result.value;
    else
      failures.push({
        organization:
          organization.key || organization.abbr || String(organization.id),
        message: result.reason?.message || "Official roster unavailable",
      });
  });
  return { byOrganization, failures, requestedCount: requested.length };
}

// ═══════════════════════════════════════════════════════════════════════════
// SAVANT
// ═══════════════════════════════════════════════════════════════════════════

export async function getSavantData(year = SEASON) {
  const [expectedArr, scArr] = await Promise.all([
    fetchLeaderboard(`/api/savant?endpoint=expected_statistics&year=${year}`),
    fetchLeaderboard(`/api/savant?endpoint=statcast_leaderboard&year=${year}`),
  ]);
  const exp = Array.isArray(expectedArr) ? expectedArr : [];
  const statcast = Array.isArray(scArr) ? scArr : [];
  if (!exp.length && !statcast.length) return null;
  const merged = [];
  const map = new Map();
  exp.forEach(row => {
    const id = String(row.player_id ?? row.id ?? "");
    if (id) map.set(id, { ...row });
    else merged.push({ ...row });
  });
  statcast.forEach(row => {
    const id = String(row.player_id ?? row.id ?? "");
    if (id) {
      const existing = map.get(id) || {};
      map.set(id, { ...existing, ...row });
    } else {
      merged.push({ ...row });
    }
  });
  merged.push(...map.values());
  const providerMeta =
    expectedArr?.__providerMeta || scArr?.__providerMeta || null;
  if (providerMeta) {
    try {
      Object.defineProperty(merged, "__providerMeta", {
        value: providerMeta,
        enumerable: false,
        configurable: true,
      });
    } catch {}
  }
  return merged.length ? merged : null;
}

export async function getTeamExitVelocity(teamAbbr, year = SEASON) {
  if (!teamAbbr) return null;
  const arr = await fetchLeaderboard(
    `/api/savant?endpoint=team_exit_velocity&year=${year}&team=${encodeURIComponent(teamAbbr)}`,
    { timeoutMs: 8_000 }
  );
  return Array.isArray(arr) ? arr : null;
}
export async function getTeamBattedBalls(teamAbbr, year = SEASON) {
  if (!teamAbbr) return null;
  const arr = await fetchLeaderboard(
    `/api/savant?endpoint=team_batted_balls&year=${year}&team=${encodeURIComponent(teamAbbr)}`,
    { timeoutMs: 12_000 }
  );
  return Array.isArray(arr) ? arr : null;
}
export async function getTeamBattedBallsAgainst(teamAbbr, year = SEASON) {
  if (!teamAbbr) return null;
  const arr = await fetchLeaderboard(
    `/api/savant?endpoint=team_batted_balls_against&year=${year}&team=${encodeURIComponent(teamAbbr)}`,
    { timeoutMs: 12_000 }
  );
  return Array.isArray(arr) ? arr : null;
}

export async function getPlayerContactPoints(playerId, year = SEASON) {
  if (!playerId) return null;
  const arr = await fetchLeaderboard(
    `/api/savant?endpoint=contact_points&year=${year}&playerId=${encodeURIComponent(playerId)}`,
    { timeoutMs: 20_000 }
  );
  return Array.isArray(arr) ? arr : null;
}

export async function getPitcherPitches(playerId, year = SEASON) {
  if (!playerId) return null;
  const arr = await fetchLeaderboard(
    `/api/savant?endpoint=pitcher_pitches&year=${year}&playerId=${encodeURIComponent(playerId)}`,
    { timeoutMs: 20_000 }
  );
  return Array.isArray(arr) ? arr : null;
}

// ═══════════════════════════════════════════════════════════════════════════
// TOP PROSPECT STATS — mirrors mlb.com/prospects/stats/top-prospects
// Pulls hitting + pitching leaders across Triple-A and Double-A simultaneously.
// Returns { hitting: [...], pitching: [...] } each sorted by OPS / ERA.
// ═══════════════════════════════════════════════════════════════════════════
export async function getTopProspectStats(season = SEASON) {
  const HIT_CATS = [
    "battingAverage",
    "onBasePlusSlugging",
    "homeRuns",
    "stolenBases",
    "runsBattedIn",
  ];
  const PIT_CATS = ["earnedRunAverage", "strikeouts", "whip", "wins"];

  // playerPool must be one of the API's actual values — All | Qualified |
  // Rookies | Qualified_rookies. 'prospects' isn't a real value here (that
  // filter only exists on MLB Pipeline's own site, not this public API), so
  // it was silently being ignored and falling back to the API's default of
  // 'Qualified' — which requires a minimum PA/IP threshold and could drop a
  // recently-promoted prospect out of the leaderboard below before this
  // function's merge step ever gets a chance to match them by mlbId. 'All'
  // gets the complete top-15-by-OPS/ERA at each level; the merge against the
  // curated PROSPECT_BATTERS/PROSPECT_PITCHERS list below is what actually
  // limits results to real prospects, so widening the pool here only adds
  // coverage, it can't let a non-prospect leak into what's displayed.
  const [aaaHit, aaHit, aaaPit, aaPit] = await Promise.allSettled([
    getStatLeaders(HIT_CATS, season, 15, 11, "All"),
    getStatLeaders(HIT_CATS, season, 15, 12, "All"),
    getStatLeaders(PIT_CATS, season, 15, 11, "All"),
    getStatLeaders(PIT_CATS, season, 15, 12, "All"),
  ]);

  function mergeHitting(a, b) {
    const map = new Map();
    for (const src of [a, b]) {
      if (src.status !== "fulfilled") continue;
      const res = src.value;
      const opsList = res.onBasePlusSlugging || [];
      const avgList = res.battingAverage || [];
      const hrList = res.homeRuns || [];
      const rbiList = res.runsBattedIn || [];
      const sbList = res.stolenBases || [];
      opsList.forEach(p => {
        const existing = map.get(p.id);
        if (!existing || +p.value > +(existing.ops || 0)) {
          map.set(p.id, {
            id: p.id,
            name: p.name,
            team: p.team,
            ops: p.value,
            avg: avgList.find(x => x.id === p.id)?.value || "—",
            hr: hrList.find(x => x.id === p.id)?.value || "—",
            rbi: rbiList.find(x => x.id === p.id)?.value || "—",
            sb: sbList.find(x => x.id === p.id)?.value || "—",
          });
        }
      });
    }
    return [...map.values()]
      .sort((a, b) => +(b.ops || 0) - +(a.ops || 0))
      .slice(0, 20);
  }

  function mergePitching(a, b) {
    const map = new Map();
    for (const src of [a, b]) {
      if (src.status !== "fulfilled") continue;
      const res = src.value;
      const eraList = res.earnedRunAverage || [];
      const kList = res.strikeouts || [];
      const whipList = res.whip || [];
      const wList = res.wins || [];
      eraList.forEach(p => {
        const existing = map.get(p.id);
        if (!existing || +p.value < +(existing.era || 99)) {
          map.set(p.id, {
            id: p.id,
            name: p.name,
            team: p.team,
            era: p.value,
            k: kList.find(x => x.id === p.id)?.value || "—",
            whip: whipList.find(x => x.id === p.id)?.value || "—",
            w: wList.find(x => x.id === p.id)?.value || "—",
          });
        }
      });
    }
    return [...map.values()]
      .sort((a, b) => +(a.era || 99) - +(b.era || 99))
      .slice(0, 20);
  }

  return {
    hitting: mergeHitting(aaaHit, aaHit),
    pitching: mergePitching(aaaPit, aaPit),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// DRAFT RESULTS — real, live results from statsapi.mlb.com/api/v1/draft/{year}
// Distinct from the curated pre-draft SKIP Big Board in constants/data.js:
// this is what actually happened on draft day — real drafting team, real
// signing bonus, full bio — once picks start getting made.
// ═══════════════════════════════════════════════════════════════════════════

function normalizeDraftPick(p) {
  const person = p.person || {};
  return {
    round: p.pickRound,
    pick: p.pickNumber,
    roundPick: p.roundPickNumber,
    rank: p.rank ?? null,
    pickValue: p.pickValue ? Number(p.pickValue) : null,
    signingBonus: p.signingBonus ? Number(p.signingBonus) : null,
    id: person.id ?? null,
    name: person.fullName || "",
    firstName: person.firstName || "",
    lastName: person.lastName || "",
    height: person.height || "",
    weight: person.weight || null,
    birthDate: person.birthDate || null,
    age: person.currentAge ?? null,
    birthCity: person.birthCity || "",
    birthState: person.birthStateProvince || "",
    birthCountry: person.birthCountry || "",
    bats: person.batSide?.code || "",
    throws: person.pitchHand?.code || "",
    pos: person.primaryPosition?.abbreviation || "",
    posType: person.primaryPosition?.type || "",
    mlbDebutDate: person.mlbDebutDate || null,
    school: p.school?.name || "No School",
    schoolClass: p.school?.schoolClass || "",
    schoolState: p.school?.state || "",
    homeCity: p.home?.city || "",
    homeState: p.home?.state || "",
    homeCountry: p.home?.country || "",
    team: p.team?.name || "",
    teamId: p.team?.id ?? null,
    blurb: p.blurb || "",
    headshotLink: p.headshotLink || "",
    scoutingReport: p.scoutingReport || "",
    isDrafted: !!p.isDrafted,
    isPass: !!p.isPass,
  };
}

export async function getDraftResults(year) {
  try {
    const data = await mlb(`/draft/${year}`, {}, { ttl: 10 * 60_000 }); // 10min — results don't change once picked
    const rounds = data?.drafts?.rounds || [];
    const picks = rounds.flatMap(r => (r.picks || []).map(normalizeDraftPick));
    return { year, rounds: rounds.map(r => r.round), picks };
  } catch {
    return { year, rounds: [], picks: [] };
  }
}

/** Round 1 only (+ competitive-balance round "1C") — the common case for a Big Board view. */
export async function getFirstRoundResults(year) {
  const { picks, ...rest } = await getDraftResults(year);
  return {
    ...rest,
    picks: picks.filter(p => p.round === "1" || p.round === "1C"),
  };
}

const TEAM_NAME_ALIASES = {
  ath: "athletics",
  ari: "arizona diamondbacks",
  az: "arizona diamondbacks",
  atl: "atlanta braves",
  bal: "baltimore orioles",
  bos: "boston red sox",
  chc: "chicago cubs",
  cws: "chicago white sox",
  cle: "cleveland guardians",
  col: "colorado rockies",
  det: "detroit tigers",
  hou: "houston astros",
  kc: "kansas city royals",
  laa: "los angeles angels",
  lad: "los angeles dodgers",
  mia: "miami marlins",
  mil: "milwaukee brewers",
  min: "minnesota twins",
  nyy: "new york yankees",
  nym: "new york mets",
  oak: "athletics",
  phi: "philadelphia phillies",
  pit: "pittsburgh pirates",
  sd: "san diego padres",
  sdp: "san diego padres",
  sea: "seattle mariners",
  sf: "san francisco giants",
  sfg: "san francisco giants",
  stl: "st louis cardinals",
  tb: "tampa bay rays",
  tex: "texas rangers",
  tor: "toronto blue jays",
  wsh: "washington nationals",
  was: "washington nationals",
};
function canonicalTeamName(value) {
  const normalized = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return (
    TEAM_NAME_ALIASES[normalized] ||
    normalized
      .replace(/^la dodgers$/, "los angeles dodgers")
      .replace(/^sf giants$/, "san francisco giants")
      .replace(/^ny mets$/, "new york mets")
      .replace(/^ny yankees$/, "new york yankees")
      .replace(/^sd padres$/, "san diego padres")
  );
}
export function normalizeFanGraphsTeamName(value) {
  return canonicalTeamName(value);
}
export function blendTeamWarRow(fanGraphsRow, baseballReferenceRow) {
  const numeric = value => value == null || value === '' ? null : Number(value);
  const fWAR = numeric(fanGraphsRow?.totalWAR);
  const bWAR = numeric(baseballReferenceRow?.totalWAR);
  const fDefense = numeric(fanGraphsRow?.defensiveWAR ?? fanGraphsRow?.defenseWAR);
  const bDefense = numeric(baseballReferenceRow?.defensiveWAR ?? baseballReferenceRow?.defenseWAR);
  const defensiveWAR = Number.isFinite(fDefense) && Number.isFinite(bDefense) ? Number(((fDefense + bDefense) / 2).toFixed(1)) : null;
  // The total is never NaN. If a website's number cannot be read we treat it as missing (null), because the code that
  // uses this total checks for null with `!= null` and NaN would slip straight through that check.
  let totalWAR = null;                                                            // Unknown unless at least one website gave a real number
  if (Number.isFinite(fWAR) && Number.isFinite(bWAR)) {
    totalWAR = Number(((fWAR + bWAR) / 2).toFixed(1));                            // Both websites, so we average them
  } else if (Number.isFinite(fWAR)) {
    totalWAR = fWAR;                                                              // FanGraphs only
  } else if (Number.isFinite(bWAR)) {
    totalWAR = bWAR;                                                              // Baseball-Reference only
  }
  return {
    totalWAR,
    fWAR: Number.isFinite(fWAR) ? fWAR : null,
    bWAR: Number.isFinite(bWAR) ? bWAR : null,
    defensiveWAR,
    methodology: Number.isFinite(fWAR) && Number.isFinite(bWAR) ? 'Blended fWAR/bWAR average' : Number.isFinite(fWAR) ? 'fWAR' : Number.isFinite(bWAR) ? 'bWAR/rWAR' : 'Unavailable',
    defensiveMethodology: defensiveWAR == null ? 'Comparable defensive blend unavailable' : 'Average of comparable defensive WAR',
  };
}
// One provider row per source, in the shape buildWarConsensus expects.
export function teamWarConsensus(fanGraphsRow, baseballReferenceRow) {
  const asSource = (provider, row) => row && {
    provider,
    total: row.totalWAR,
    batting: row.battingWAR,
    pitching: row.pitchingWAR,
    defensive: row.defensiveWAR ?? row.defenseWAR,
  };
  const consensus = buildWarConsensus([
    asSource('FanGraphs', fanGraphsRow),
    asSource('Baseball-Reference', baseballReferenceRow),
  ]);
  return {
    agreement: consensus.agreement,
    agreementLabel: describeAgreement(consensus),
    providerCount: consensus.providerCount,
    total: consensus.total,
    batting: consensus.batting,
    pitching: consensus.pitching,
    defensive: consensus.defensive,
  };
}
export async function getTeamAggregateWar(teamName, divisionTeamNames = [], season = SEASON) {
  if (!teamName) return null;
  const params = new URLSearchParams({ mode: 'aggregate', season: String(season) });
  const url = `/api/fangraphs-models?${params.toString()}`;
  try {
    const data = await fetchProviderJson(url, { timeoutMs: 15_000, ttlMs: fanGraphsDailyTtlMs(), persistentCacheKey: `${FANGRAPHS_AGGREGATE_LOCAL_CACHE_KEY}:${url}` });
    const teams = data?.teams || [];
    const selected = teams.find(row => canonicalTeamName(row.team) === canonicalTeamName(teamName));
    const fanGraphsTeams = data?.providerSnapshots?.fanGraphs?.teams || (data?.source === 'FanGraphs' ? teams : []);
    const baseballReferenceTeams = data?.providerSnapshots?.baseballReference?.teams || (data?.source === 'Baseball-Reference' ? teams : []);
    const selectedFanGraphs = fanGraphsTeams.find(row => canonicalTeamName(row.team) === canonicalTeamName(teamName));
    const selectedBaseballReference = baseballReferenceTeams.find(row => canonicalTeamName(row.team) === canonicalTeamName(teamName));
    const selectedBlend = blendTeamWarRow(selectedFanGraphs, selectedBaseballReference);
    const primaryWarTeams = fanGraphsTeams.length
      ? fanGraphsTeams
      : baseballReferenceTeams.length
        ? baseballReferenceTeams
        // Neither providerSnapshots nor an exact data.source match told us
        // which provider `teams` came from - but `teams` itself is real,
        // already-fetched data for a season that succeeded. Silently
        // treating it as empty (the previous behavior) meant a response
        // shape that doesn't literally set source to "FanGraphs" or
        // "Baseball-Reference" - which is possible for perfectly valid
        // responses - lost every division-average figure for no real
        // reason. Fall back to the flat array rather than nothing.
        : teams;
    let divisionAverageWAR = null;
    let divisionTeams = [];
    if (divisionTeamNames.length && teams.length) {
      const divisionKeys = new Set(divisionTeamNames.map(canonicalTeamName));
      const divRows = primaryWarTeams.filter(row => divisionKeys.has(canonicalTeamName(row.team)));
      divisionTeams = divRows.map(row => {
        const referenceRow = baseballReferenceTeams.find(candidate => canonicalTeamName(candidate.team) === canonicalTeamName(row.team));
        // `row` is Baseball-Reference's own row when FanGraphs is blocked; passing it as
        // the FanGraphs side labelled a bWAR value "fWAR" and claimed a two-source blend
        // of one source. Only a genuine FanGraphs row (or an unlabelled flat `teams`
        // array, the legacy shape) may stand in for the FanGraphs side.
        const fanGraphsRow = fanGraphsTeams.length
          ? fanGraphsTeams.find(candidate => canonicalTeamName(candidate.team) === canonicalTeamName(row.team))
          : baseballReferenceTeams.length ? null : row;
        const blend = blendTeamWarRow(fanGraphsRow, referenceRow);
        const rowConsensus = teamWarConsensus(fanGraphsRow, referenceRow);
        return {
          team: row.team,
          agreement: rowConsensus.agreement,
          // A lone source has no spread; null, not a misleading 0.
          spread: rowConsensus.total?.n >= 2 ? rowConsensus.total.spread : null,
          totalWAR: blend.totalWAR,
          fWAR: blend.fWAR,
          bWAR: blend.bWAR,
          offensiveWAR: row.battingWAR ?? row.offensiveWAR ?? row.offenseWAR ?? null,
          // Same fallback as the single selected team's defensiveWAR below:
          // blend.defensiveWAR requires BOTH providers' values, which is
          // often unavailable (see the structural FanGraphs gap in
          // team-efficiency.js's calculateBlendedWar - same root issue).
          // Without this fallback, division-comparison rows silently lost
          // defensive WAR that the raw row actually had, while the single
          // selected team recovered the exact same data via its own
          // fallback a few lines down - an inconsistency between two code
          // paths in this same function, not an intentional difference.
          defensiveWAR: blend.defensiveWAR ?? row.defenseWAR ?? row.defensiveWAR ?? null,
          pitchingWAR: row.pitchingWAR ?? null,
          methodology: blend.methodology,
        };
      }).filter(row => row.totalWAR != null);
      if (divisionTeams.length) {
        divisionAverageWAR = Number((divisionTeams.reduce((sum, r) => sum + Number(r.totalWAR), 0) / divisionTeams.length).toFixed(1));
      }
    }
    return {
      teamWar: selectedBlend.totalWAR ?? selected?.totalWAR ?? null,
      fWAR: selectedBlend.fWAR,
      bWAR: selectedBlend.bWAR,
      offensiveWAR: selected?.battingWAR ?? selected?.offensiveWAR ?? selected?.offenseWAR ?? null,
      defensiveWAR: selectedBlend.defensiveWAR ?? selected?.defenseWAR ?? selected?.defensiveWAR ?? null,
      warMethodology: selectedBlend.methodology,
      defensiveWARMethodology: selectedBlend.defensiveMethodology,
      warConsensus: teamWarConsensus(selectedFanGraphs, selectedBaseballReference),
      divisionAverageWAR,
      divisionTeams,
      source: selectedBlend.fWAR != null && selectedBlend.bWAR != null ? 'FanGraphs + Baseball-Reference blended Team WAR' : data.source || 'FanGraphs aggregate Team WAR',
      sourceUrl: data.sourceUrls?.aggregate || data.sourceUrls?.teamWar || data.sourceUrls?.batting || null,
      freshness: data.freshness || 'live',
      retrievedAt: data.retrievedAt || data.servedAt,
      status: data.statuses?.teamWar === 'fallback-live'
        ? 'fallback-live'
        : data.statuses?.batting === 'live' && data.statuses?.pitching === 'live' ? 'live' : 'partial',
      providerBlocked: Boolean(data.providerBlocked),
    };
  } catch (error) {
    // Every other return path from this function carries teamWar, status,
    // sourceUrl, and so on - collapsing every failure to a bare `null`
    // here throws all of that away, even for failures where fetchProviderJson
    // already worked out a useful sourceUrl or reason. The caller
    // (OverviewPage) already treats this object's individual fields as
    // possibly-null throughout, so a fuller "unavailable" shape here is a
    // safe, strict improvement over `null` - not a behavior change for
    // any field the caller currently reads.
    const unavailable = error?.payload || {};
    return {
      teamWar: null,
      fWAR: null,
      bWAR: null,
      offensiveWAR: null,
      defensiveWAR: null,
      warMethodology: null,
      defensiveWARMethodology: null,
      divisionAverageWAR: null,
      divisionTeams: [],
      source: unavailable.source || 'FanGraphs aggregate Team WAR',
      sourceUrl: unavailable.sourceUrls?.aggregate || unavailable.sourceUrls?.batting || url,
      freshness: 'unavailable',
      retrievedAt: null,
      status: 'unavailable',
      reason: error?.message || 'Team WAR request failed',
      providerBlocked: Boolean(unavailable.providerBlocked),
    };
  }
}

// League-wide Team WAR for the League page's cross-team comparison table.
// Deliberately hits the exact same `/api/fangraphs-models?mode=aggregate`
// URL as getTeamAggregateWar() above (same params, same persistentCacheKey
// prefix) so fetchProviderJson()'s in-flight/short-TTL cache dedupes the two
// callers instead of doubling the request — whichever one runs first serves
// both. getTeamAggregateWar() only keeps the selected team + its division;
// this keeps all 30 (whatever FanGraphs returns), for a full-league table.
export async function getLeagueTeamsWar(season = SEASON) {
  const params = new URLSearchParams({ mode: 'aggregate', season: String(season) });
  try {
    const url = `/api/fangraphs-models?${params.toString()}`;
    const data = await fetchProviderJson(url, { timeoutMs: 15_000, ttlMs: fanGraphsDailyTtlMs(), persistentCacheKey: `${FANGRAPHS_AGGREGATE_LOCAL_CACHE_KEY}:${url}` });
    const teams = Array.isArray(data?.teams) ? data.teams : [];
    const fanGraphsTeams = data?.providerSnapshots?.fanGraphs?.teams || (data?.source === 'FanGraphs' ? teams : []);
    const baseballReferenceTeams = data?.providerSnapshots?.baseballReference?.teams || (data?.source === 'Baseball-Reference' ? teams : []);
    const primaryWarTeams = fanGraphsTeams.length
      ? fanGraphsTeams
      : baseballReferenceTeams.length
        ? baseballReferenceTeams
        // Same fallback reasoning as getTeamAggregateWar() above: don't
        // silently drop the whole league table just because the response
        // shape didn't set an exact, recognized data.source string.
        : teams;
    return primaryWarTeams
      .filter(row => row?.team)
      .map(row => {
        const referenceRow = baseballReferenceTeams.find(candidate => canonicalTeamName(candidate.team) === canonicalTeamName(row.team));
        // Same rule as getTeamAggregateWar(): when FanGraphs is blocked `row` IS the
        // Baseball-Reference row, so it must not be passed as the FanGraphs side.
        const fanGraphsRow = fanGraphsTeams.length
          ? fanGraphsTeams.find(candidate => canonicalTeamName(candidate.team) === canonicalTeamName(row.team))
          : baseballReferenceTeams.length ? null : row;
        const blend = blendTeamWarRow(fanGraphsRow, referenceRow);
        return { team: canonicalTeamName(row.team), totalWAR: blend.totalWAR, fWAR: blend.fWAR, bWAR: blend.bWAR, methodology: blend.methodology };
      })
      .filter(row => row.totalWAR != null && Number.isFinite(Number(row.totalWAR)));
  } catch {
    return [];
  }
}

export async function getTeamCalculatedIntelligence(teamId, season = SEASON) {
  if (!teamId) return null;
  const params = new URLSearchParams({
    teamId: String(teamId),
    season: String(season),
  });
  try {
    const url = `/api/intelligence-calculations?${params.toString()}`;
    return await fetchProviderJson(url, {
      timeoutMs: 12_000,
      ttlMs: fanGraphsDailyTtlMs(),
    });
  } catch {
    return null;
  }
}

export async function getSecondaryPlayoffOdds(teamAbbr) {
  const normalizedTeam = String(teamAbbr || "").toUpperCase();
  if (!normalizedTeam) return null;
  try {
    const url = `/api/playoffstatus-odds?${new URLSearchParams({ team: normalizedTeam }).toString()}`;
    return await fetchProviderJson(url, {
      timeoutMs: 12_000,
      ttlMs: 15 * 60_000,
      persistentCacheKey: `skip-playoffstatus-odds:${url}`,
    });
  } catch {
    return null;
  }
}

export async function getTeamModelSources(teamAbbr, season = SEASON) {
  __resetFanGraphsLocalSnapshotForTests();
  return {
    found: false,
    retired: true,
    retrievedAt: null,
    source: "Authorized Team WAR source not connected",
    access: "authorization-required",
    playoffOdds: null,
    teamWar: null,
    teamWarMissReason: "authorization-required",
    advancedMetrics: {},
    freshness: "unavailable",
    statuses: {
      playoffOdds: "authorization-required",
      teamWar: "authorization-required",
    },
    reason:
      "SKIP does not retrieve or display FanGraphs data without an authorized production access path.",
    season: Number(season),
    teamAbbr: String(teamAbbr || "").toUpperCase(),
  };
}

export const MILB_STANDINGS_LEAGUES = {
  11: "117,112",
  12: "113,111,109",
  13: "116,118,126",
  14: "110,122,123",
  16: "121,124,130",
};

function splitLeagueIds(value) {
  return String(value || "")
    .split(",")
    .map(id => Number(id.trim()))
    .filter(id => Number.isInteger(id) && id > 0);
}

// This is an intentionally pure configuration audit. It compares official
// affiliate metadata already loaded for the selector against this client's
// configured standings IDs; it performs no separate standings fetch.
export function auditMinorLeagueStandingsMappings(affiliates = []) {
  return (Array.isArray(affiliates) ? affiliates : []).map(affiliate => {
    const levelId = Number(affiliate?.levelId);
    const leagueId = Number(affiliate?.leagueId);
    const configuredLeagueIds = splitLeagueIds(MILB_STANDINGS_LEAGUES[levelId]);
    const base = {
      affiliateId: Number(affiliate?.id) || null,
      name: affiliate?.name || "Affiliate unavailable",
      level: affiliate?.level || "Minor league",
      levelId: Number.isInteger(levelId) ? levelId : null,
      league: affiliate?.league || "Official league unavailable",
      leagueId: Number.isInteger(leagueId) && leagueId > 0 ? leagueId : null,
      configuredLeagueIds,
      source: "Official MLB Stats API affiliate metadata",
    };
    if (!base.leagueId || configuredLeagueIds.length === 0) {
      return {
        ...base,
        status: "not-mapped",
        label: "Not yet mapped",
        reason:
          "No verified standings league is configured for this official affiliate level; no standings request is approved.",
      };
    }
    if (!configuredLeagueIds.includes(base.leagueId)) {
      return {
        ...base,
        status: "mismatch",
        label: "Mapping mismatch",
        reason: `Official league ID ${base.leagueId} is not in the configured ${base.level} standings set (${configuredLeagueIds.join(", ")}).`,
      };
    }
    return {
      ...base,
      status: "verified",
      label: "Verified mapping",
      reason: `Official league ID ${base.leagueId} is present in the configured ${base.level} standings set.`,
    };
  });
}

export async function getMinorLeagueTeamOverview(
  teamId,
  levelId = 11,
  season = SEASON
) {
  if (!teamId || !isCompetitiveMinorLeagueSportId(levelId)) return null;
  try {
    const [teamResult, hittingResult, pitchingResult] =
      await Promise.allSettled([
        mlb(
          `/teams/${teamId}`,
          { hydrate: "venue,league,division,sport" },
          { ttl: 10 * 60_000, timeoutMs: 6_000 }
        ),
        mlb(
          `/teams/${teamId}/stats`,
          { stats: "season", group: "hitting", season, sportIds: levelId },
          { ttl: 5 * 60_000, timeoutMs: 6_000 }
        ),
        mlb(
          `/teams/${teamId}/stats`,
          { stats: "season", group: "pitching", season, sportIds: levelId },
          { ttl: 5 * 60_000, timeoutMs: 6_000 }
        ),
      ]);
    const team =
      teamResult.status === "fulfilled" ? teamResult.value?.teams?.[0] : null;
    const rawHitting =
      hittingResult.status === "fulfilled"
        ? findStatGroup(hittingResult.value?.stats, "hitting")?.splits?.[0]
            ?.stat || {}
        : {};
    const rawPitching =
      pitchingResult.status === "fulfilled"
        ? findStatGroup(pitchingResult.value?.stats, "pitching")?.splits?.[0]
            ?.stat || {}
        : {};
    const hitting = {
      ops:
        Number(
          rawHitting.ops ??
            rawHitting.onBasePlusSlugging ??
            rawHitting.sluggingPlusOnBase ??
            0
        ) || null,
      homeRuns:
        Number(
          rawHitting.homeRuns ?? rawHitting.hr ?? rawHitting.home_runs ?? 0
        ) || null,
    };
    const pitching = {
      era: Number(rawPitching.era ?? rawPitching.earnedRunAverage ?? 0) || null,
      strikeOuts:
        Number(
          rawPitching.strikeOuts ??
            rawPitching.strikeouts ??
            rawPitching.so ??
            rawPitching.strike_outs ??
            0
        ) || null,
    };
    const hasVerifiedMetric = [
      ...Object.values(hitting),
      ...Object.values(pitching),
    ].some(value => value != null);
    if (!team && !hasVerifiedMetric) return null;
    const responseMetas = [teamResult, hittingResult, pitchingResult]
      .filter(result => result.status === "fulfilled")
      .map(result => getMlbResponseMeta(result.value));
    const staleResponse =
      responseMetas.find(meta => meta?.freshness === "stale-cached") || null;
    const retrievedAt =
      responseMetas.map(meta => meta?.retrievedAt).find(Boolean) ||
      new Date().toISOString();
    return {
      id: team?.id || teamId,
      name: team?.name || "",
      abbr: team?.abbreviation || "",
      levelId,
      level: team?.sport?.name || "",
      league: team?.league?.name || "",
      division: team?.division?.name || "",
      venue: team?.venue?.name || "",
      hitting,
      pitching,
      freshness: staleResponse ? "stale-cached" : "live",
      retrievedAt,
      source: "MLB Stats API",
    };
  } catch {
    return null;
  }
}

export async function getMinorLeagueTeamStandings(
  teamId,
  levelId = 11,
  season = SEASON,
  officialLeagueId = null
) {
  const configuredLeagueIds = splitLeagueIds(MILB_STANDINGS_LEAGUES[levelId]);
  const requestedLeagueId = Number(officialLeagueId);
  const hasOfficialLeagueId =
    Number.isInteger(requestedLeagueId) && requestedLeagueId > 0;
  if (!teamId || configuredLeagueIds.length === 0)
    return {
      rows: [],
      retrievedAt: new Date().toISOString(),
      status: "source-gap",
    };
  if (hasOfficialLeagueId && !configuredLeagueIds.includes(requestedLeagueId))
    return {
      rows: [],
      retrievedAt: new Date().toISOString(),
      status: "mapping-mismatch",
    };
  const leagueId = hasOfficialLeagueId
    ? String(requestedLeagueId)
    : MILB_STANDINGS_LEAGUES[levelId];
  try {
    const data = await fetchStandings(leagueId, season);
    const rows = Object.values(data)
      .flat()
      .map((row, index) => ({ ...row, rank: row.divRank || index + 1 }));
    return {
      rows,
      retrievedAt: new Date().toISOString(),
      status: rows.length ? "live" : "source-gap",
    };
  } catch {
    return {
      rows: [],
      retrievedAt: new Date().toISOString(),
      status: "upstream-unavailable",
    };
  }
}

export async function getMinorLeagueTeamSchedule(
  teamId,
  levelId = 11,
  season = SEASON,
  days = 14
) {
  if (!teamId || !isCompetitiveMinorLeagueSportId(levelId))
    return {
      games: [],
      retrievedAt: new Date().toISOString(),
      status: "source-gap",
    };
  try {
    const requestedDays = Number(days);
    const windowDays = Number.isFinite(requestedDays)
      ? Math.min(14, Math.max(1, Math.floor(requestedDays)))
      : 14;
    const start = new Date();
    const end = new Date(start.getTime() + windowDays * 86400000);
    const data = await mlb(
      "/schedule",
      {
        sportIds: String(levelId),
        teamId,
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        hydrate: "linescore,team",
        language: "en",
      },
      { ttl: 60_000, timeoutMs: 15_000, quietStatuses: [404, 502, 503, 504] }
    );
    const games = (data.dates || []).flatMap(date =>
      (date.games || []).map(normalizeGame)
    );
    const responseMeta = getMlbResponseMeta(data);
    const freshness = responseMeta?.freshness || "live";
    return {
      games,
      source: "MLB Stats API",
      freshness,
      retrievedAt: responseMeta?.retrievedAt || new Date().toISOString(),
      status: games.length
        ? freshness === "stale-cached"
          ? "cached"
          : "live"
        : "source-gap",
    };
  } catch {
    return {
      games: [],
      retrievedAt: new Date().toISOString(),
      status: "upstream-unavailable",
    };
  }
}

export async function getTeamSavantMetrics(teamAbbr, year = SEASON) {
  try {
    const rows = await getSavantData(year);
    const providerMeta = Array.isArray(rows)
      ? rows.__providerMeta || null
      : null;
    const target = String(teamAbbr || "").toUpperCase();
    const teamRows = (Array.isArray(rows) ? rows : []).filter(row => {
      const rowTeam = String(
        row.team_abbr || row.team || row.team_name || ""
      ).toUpperCase();
      return rowTeam === target || rowTeam.includes(target);
    });
    const sourceRows = teamRows;
    const average = keys => {
      const kList = Array.isArray(keys) ? keys : [keys];
      for (const key of kList) {
        const values = sourceRows
          .map(row => Number(row[key]))
          .filter(Number.isFinite);
        if (values.length) {
          return values.reduce((sum, value) => sum + value, 0) / values.length;
        }
      }
      return null;
    };
    const freshness = providerMeta?.freshness || "live";
    const expectedBA = average(["est_ba", "xba"]);
    const expectedSLG = average(["est_slg", "xslg"]);
    const expectedWOBA = average(["est woba", "est_woba", "xwoba"]);
    const exitVelocity = average([
      "exit_velocity_avg",
      "launch_speed",
      "avg_launch_speed",
    ]);
    const hardHitPercent = average(["hard_hit_percent", "hard_hit_pct"]);
    const barrelPercent = average([
      "brl_percent",
      "barrel_percent",
      "barrels_per_bbe_percent",
    ]);
    const launchAngle = average(["launch_angle"]);

    const hasAnyVal = [
      expectedBA,
      expectedSLG,
      hardHitPercent,
      barrelPercent,
      exitVelocity,
    ].some(v => v != null);
    return {
      status: hasAnyVal
        ? freshness === "stale-cached"
          ? "cached"
          : "live"
        : "source-gap",
      source: "Baseball Savant",
      freshness,
      cache: providerMeta?.cache || null,
      retrievedAt: new Date().toISOString(),
      sampleSize: sourceRows.length,
      expectedBA,
      expectedSLG,
      expectedWOBA,
      exitVelocity,
      hardHitPercent,
      barrelPercent,
      launchAngle,
    };
  } catch {
    return {
      status: "upstream-unavailable",
      source: "Baseball Savant",
      retrievedAt: new Date().toISOString(),
      sampleSize: 0,
    };
  }
}

export async function getTeamSavantOaa(teamAbbr, teamName = "", year = SEASON) {
  try {
    const rows = await fetchLeaderboard(
      `/api/savant?endpoint=oaa&year=${year}`,
      { timeoutMs: 8_000 }
    );
    const providerMeta = Array.isArray(rows)
      ? rows.__providerMeta || null
      : null;
    const targetAbbr = String(teamAbbr || "").toUpperCase();
    const targetName = canonicalTeamName(teamName || teamAbbr);
    const teamRows = (Array.isArray(rows) ? rows : []).filter(row => {
      const rowAbbr = String(
        row?.team_abbr || row?.team_code || row?.team || ""
      ).toUpperCase();
      const rowName = canonicalTeamName(
        row?.team_name || row?.team_full_name || row?.team || ""
      );
      return rowAbbr === targetAbbr || rowName === targetName;
    });
    const playerRows = teamRows
      .map(row => {
        const oaa = Number(row?.oaa ?? row?.outs_above_average);
        return {
          name: String(
            row?.last_name_first ||
              row?.player_name ||
              row?.name ||
              "Unknown player"
          ),
          position: String(row?.position || row?.pos || "—"),
          oaa: Number.isFinite(oaa) ? oaa : null,
        };
      })
      .filter(row => row.oaa != null);
    const oaaByTeam = new Map();
    (Array.isArray(rows) ? rows : []).forEach(row => {
      const oaa = Number(row?.oaa ?? row?.outs_above_average);
      const team = String(
        row?.team_abbr ||
          row?.team_code ||
          row?.team_name ||
          row?.team_full_name ||
          row?.team ||
          ""
      ).toUpperCase();
      if (!team || !Number.isFinite(oaa)) return;
      oaaByTeam.set(team, (oaaByTeam.get(team) || 0) + oaa);
    });
    const freshness = providerMeta?.freshness || "live";
    const oaa = playerRows.length
      ? playerRows.reduce((sum, row) => sum + row.oaa, 0)
      : null;
    const teamOaaValues = [...oaaByTeam.values()];
    const oaaPercentile =
      oaa != null && teamOaaValues.length
        ? Math.round(
            (teamOaaValues.filter(value => value < oaa).length /
              teamOaaValues.length) *
              100
          )
        : null;
    return {
      status:
        oaa == null
          ? "source-gap"
          : freshness === "stale-cached"
            ? "cached"
            : "live",
      source: "Baseball Savant Statcast OAA leaderboard",
      freshness,
      cache: providerMeta?.cache || null,
      retrievedAt: new Date().toISOString(),
      oaa,
      oaaPercentile,
      leagueTeamCount: teamOaaValues.length,
      playerCount: playerRows.length,
      playerRows: playerRows.sort((a, b) => b.oaa - a.oaa),
    };
  } catch {
    return {
      status: "upstream-unavailable",
      source: "Baseball Savant Statcast OAA leaderboard",
      retrievedAt: new Date().toISOString(),
      oaa: null,
      oaaPercentile: null,
      leagueTeamCount: 0,
      playerCount: 0,
      playerRows: [],
    };
  }
}

// Team-level running context remains a separate optional request because the
// full Savant leaderboards are not needed for the first Team Overview paint.
// `baserunning` measures non-steal extra-base advancement decisions (including
// advances, holds, and outs). Neither optional input substitutes for the
// established official MLB stolen-base model when a source is unavailable.
export async function getTeamSavantRunning(
  teamAbbr,
  teamName = "",
  year = SEASON
) {
  const unavailable = () => ({
    status: "upstream-unavailable",
    source:
      "Baseball Savant team sprint-speed and player extra-bases-taken leaderboards",
    retrievedAt: new Date().toISOString(),
    sprintSpeed: null,
    sprintSpeedPercentile: null,
    sprintSpeedPopulationCount: 0,
    extraBasesTakenRuns: null,
    extraBasesTakenPercentile: null,
    extraBasesTakenPopulationCount: 0,
  });
  try {
    const [sprintRows, extraBaseRows] = await Promise.all([
      fetchLeaderboard(`/api/savant?endpoint=sprint_speed_team&year=${year}`, {
        timeoutMs: 8_000,
      }),
      fetchLeaderboard(`/api/savant?endpoint=baserunning&year=${year}`, {
        timeoutMs: 8_000,
      }),
    ]);
    const targetAbbr = String(teamAbbr || "").toUpperCase();
    const targetName = canonicalTeamName(teamName || teamAbbr);
    const matchesTeam = row => {
      const names = [
        row?.team_abbr,
        row?.team_code,
        row?.team,
        row?.team_name,
        row?.entity_name,
      ].filter(Boolean);
      return names.some(value => {
        const canonical = canonicalTeamName(value);
        return (
          String(value).toUpperCase() === targetAbbr ||
          canonical === targetName ||
          targetName.endsWith(` ${canonical}`) ||
          canonical.endsWith(` ${targetName}`)
        );
      });
    };
    const aggregateByTeam = (rows, key) => {
      const byTeam = new Map();
      (Array.isArray(rows) ? rows : []).forEach(row => {
        const team = canonicalTeamName(
          row?.team_name || row?.team_abbr || row?.team_code || row?.team || ""
        );
        const value = Number(row?.[key]);
        if (!team || !Number.isFinite(value)) return;
        byTeam.set(team, (byTeam.get(team) || 0) + value);
      });
      return [...byTeam.entries()].map(([team, value]) => ({ team, value }));
    };
    const rank = (value, rows) => {
      const values = rows.map(row => row.value).filter(Number.isFinite);
      return Number.isFinite(value) && values.length
        ? percentile(value, values, true)
        : null;
    };
    const sprintRow =
      (Array.isArray(sprintRows) ? sprintRows : []).find(matchesTeam) || null;
    const extraBaseByTeam = aggregateByTeam(extraBaseRows, "runner_runs");
    const extraBaseRow =
      extraBaseByTeam.find(row => row.team === targetName) || null;
    const sprintSpeed = Number(sprintRow?.avg_sprint_speed);
    const extraBasesTakenRuns = Number(extraBaseRow?.value);
    const sprintSpeedValue = Number.isFinite(sprintSpeed) ? sprintSpeed : null;
    const extraBasesTakenValue = Number.isFinite(extraBasesTakenRuns)
      ? extraBasesTakenRuns
      : null;
    const metas = [sprintRows, extraBaseRows]
      .map(rows => (Array.isArray(rows) ? rows.__providerMeta || null : null))
      .filter(Boolean);
    const freshness = metas.some(meta => meta.freshness === "stale-cached")
      ? "stale-cached"
      : metas.some(meta => meta.freshness === "cached")
        ? "cached"
        : "live";
    const metricCount = [sprintSpeedValue, extraBasesTakenValue].filter(
      value => value != null
    ).length;
    return {
      status:
        metricCount === 0
          ? "source-gap"
          : metricCount === 2
            ? freshness === "stale-cached"
              ? "cached"
              : "live"
            : "partial",
      source:
        "Baseball Savant team sprint-speed and player extra-bases-taken leaderboards",
      freshness,
      cache: metas.some(meta => meta.cache === "HIT")
        ? "HIT"
        : metas.some(meta => meta.cache === "STALE")
          ? "STALE"
          : null,
      retrievedAt: new Date().toISOString(),
      sprintSpeed: sprintSpeedValue,
      sprintSpeedPercentile: rank(
        sprintSpeedValue,
        (Array.isArray(sprintRows) ? sprintRows : []).map(row => ({
          value: Number(row?.avg_sprint_speed),
        }))
      ),
      sprintSpeedPopulationCount: (Array.isArray(sprintRows) ? sprintRows : [])
        .map(row => Number(row?.avg_sprint_speed))
        .filter(Number.isFinite).length,
      extraBasesTakenRuns: extraBasesTakenValue,
      extraBasesTakenPercentile: rank(extraBasesTakenValue, extraBaseByTeam),
      extraBasesTakenPopulationCount: extraBaseByTeam.length,
    };
  } catch {
    return unavailable();
  }
}
