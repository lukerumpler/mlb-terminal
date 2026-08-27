// api/ncaa.js — Vercel Serverless Proxy for NCAA API (henrygd/ncaa-api)
// Proxies requests to https://ncaa-api.henrygd.me to avoid CORS.
// Public API: 5 req/sec per IP — use self-hosted instance for production.
//
// Frontend calls: GET /api/ncaa?path=/scoreboard/baseball/d1/2026/05/all-conf
// This proxy strips `path=` and forwards everything else as-is.
import { applyCors, isRateLimited, rateLimitResponse } from "./_shared.js";

// NOTE: the per-IP limiter below only throttles a single caller hammering
// this proxy — it can't protect the *upstream's* 5 req/sec-per-IP cap
// (line 3) from being exceeded in aggregate once many different users hit
// this endpoint concurrently, since Vercel functions share/rotate egress
// IPs. If NCAA data starts getting rate-limited under real traffic, that's
// why — the real fix is a shared counter (Vercel KV / Upstash) across all
// invocations, not per-client throttling.

const NCAA_BASE = "https://ncaa-api.henrygd.me";
const responseCache = new Map();
const inFlightRequests = new Map();
const upstreamFailureUntil = new Map();
const NCAA_FAILURE_COOLDOWN_MS = 30_000;

const CACHE_RULES = {
  "/scoreboard": { s: 30, swr: 15 }, // live scores — short TTL
  "/game": { s: 60, swr: 30 }, // box scores / PBP
  "/stats": { s: 300, swr: 120 }, // stat leaders
  "/standings": { s: 300, swr: 120 },
  "/rankings": { s: 600, swr: 300 },
  "/schedule": { s: 600, swr: 300 },
  "/news": { s: 300, swr: 120 },
  "/brackets": { s: 60, swr: 30 },
  default: { s: 180, swr: 90 },
};

function getCacheRule(path) {
  for (const [prefix, rule] of Object.entries(CACHE_RULES)) {
    if (prefix !== "default" && path.startsWith(prefix)) return rule;
  }
  return CACHE_RULES.default;
}

export function __resetNcaaProxyStateForTests() {
  responseCache.clear();
  inFlightRequests.clear();
  upstreamFailureUntil.clear();
}

function setProxyHeaders(
  res,
  rule,
  source,
  cacheStatus,
  freshness = "fresh",
  cachedAt = null
) {
  res.setHeader(
    "Cache-Control",
    `public, s-maxage=${rule.s}, stale-while-revalidate=${rule.swr}`
  );
  res.setHeader("X-Proxy-Source", source);
  res.setHeader("X-Proxy-Cache", cacheStatus);
  res.setHeader("X-Proxy-Freshness", freshness);
  if (cachedAt) res.setHeader("X-Proxy-Cached-At", cachedAt);
}

function getStaleEntry(entry) {
  return entry && entry.staleExpiresAt > Date.now() ? entry : null;
}

function shouldCooldown(error) {
  return error?.status === 429 || Number(error?.status) >= 500;
}

function staleReasonFor(error) {
  return error?.status === 429 ? "upstream-rate-limit" : "upstream-unavailable";
}

function serveStale(res, rule, entry, reason) {
  setProxyHeaders(
    res,
    rule,
    entry.source,
    "STALE",
    "stale-cached",
    entry.cachedAt
  );
  res.setHeader("X-Proxy-Stale-Reason", reason);
  res.setHeader(
    "Cache-Control",
    "public, s-maxage=60, stale-while-revalidate=300"
  );
  return res.status(200).json(entry.data);
}

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET")
    return res.status(405).json({ error: "Method not allowed" });
  const urlObj = new URL(req.url, "https://placeholder.invalid");
  const path = urlObj.searchParams.get("path");

  if (!path) {
    return res.status(400).json({
      error: "Missing required query param: path",
      example: "/api/ncaa?path=/scoreboard/baseball/d1/2026/05/all-conf",
    });
  }

  if (!path.startsWith("/") || path.includes("://")) {
    return res.status(400).json({ error: "Invalid path parameter" });
  }

  // Forward extra params (e.g. page=2) stripping the path= param
  const rawQuery = req.url.includes("?") ? req.url.split("?")[1] : "";
  const forwardedQs = rawQuery
    .split("&")
    .filter(p => !p.startsWith("path="))
    .join("&");

  const ncaaUrl = `${NCAA_BASE}${path}${forwardedQs ? "?" + forwardedQs : ""}`;
  const rule = getCacheRule(path);
  const cacheKey = `${path}?${forwardedQs}`;
  const cached = responseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    setProxyHeaders(res, rule, cached.source, "HIT", "fresh", cached.cachedAt);
    return res.status(200).json(cached.data);
  }
  if (cached && !getStaleEntry(cached)) responseCache.delete(cacheKey);
  const existingRequest = inFlightRequests.get(cacheKey);
  if (existingRequest) {
    try {
      const data = await existingRequest;
      setProxyHeaders(res, rule, ncaaUrl, "COALESCED");
      return res.status(200).json(data);
    } catch (error) {
      if (getStaleEntry(cached))
        return serveStale(res, rule, cached, staleReasonFor(error));
      return res
        .status(error?.status || 502)
        .json(error?.payload || { error: "NCAA upstream request failed" });
    }
  }

  const failureUntil = upstreamFailureUntil.get(cacheKey) || 0;
  if (failureUntil > Date.now()) {
    if (getStaleEntry(cached))
      return serveStale(res, rule, cached, "recent-upstream-failure");
    const retryAfter = Math.ceil((failureUntil - Date.now()) / 1000);
    res.setHeader("Retry-After", String(retryAfter));
    return res.status(503).json({
      error: "NCAA resource temporary upstream cooldown active",
      retryAfter,
      path,
    });
  }
  if (failureUntil) upstreamFailureUntil.delete(cacheKey);
  if (isRateLimited(req, "ncaa")) {
    if (getStaleEntry(cached))
      return serveStale(res, rule, cached, "local-rate-limit");
    return rateLimitResponse(res);
  }

  const upstreamRequest = (async () => {
    let ncaaRes;
    try {
      ncaaRes = await fetch(ncaaUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SKIPBaseball/1.0)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(12_000),
      });
    } catch (err) {
      const isTimeout =
        err.name === "TimeoutError" || err.name === "AbortError";
      console.error("[ncaa-proxy] fetch error:", err.message);
      throw {
        status: isTimeout ? 504 : 502,
        payload: {
          error: isTimeout ? "NCAA API timed out" : "Failed to reach NCAA API",
          detail: err.message,
          url: ncaaUrl,
        },
      };
    }

    if (!ncaaRes.ok) {
      const body = await ncaaRes.text().catch(() => "");
      const retryAfter = ncaaRes.headers?.get?.("Retry-After");
      throw {
        status: ncaaRes.status,
        retryAfter,
        payload: {
          error: `NCAA API responded with ${ncaaRes.status}`,
          url: ncaaUrl,
          body: body.slice(0, 500),
        },
      };
    }

    let data;
    try {
      data = await ncaaRes.json();
    } catch (err) {
      throw {
        status: 502,
        payload: { error: "NCAA API returned non-JSON response", url: ncaaUrl },
      };
    }
    return data;
  })();
  inFlightRequests.set(cacheKey, upstreamRequest);
  try {
    const data = await upstreamRequest;
    responseCache.set(cacheKey, {
      data,
      source: ncaaUrl,
      cachedAt: new Date().toISOString(),
      expiresAt: Date.now() + rule.s * 1000,
      staleExpiresAt: Date.now() + (rule.s + rule.swr) * 1000,
    });
    if (responseCache.size > 300)
      responseCache.delete(responseCache.keys().next().value);
    setProxyHeaders(res, rule, ncaaUrl, "MISS");
    return res.status(200).json(data);
  } catch (error) {
    if (shouldCooldown(error))
      upstreamFailureUntil.set(cacheKey, Date.now() + NCAA_FAILURE_COOLDOWN_MS);
    if (getStaleEntry(cached))
      return serveStale(res, rule, cached, staleReasonFor(error));
    if (error?.retryAfter) res.setHeader("Retry-After", error.retryAfter);
    return res
      .status(error?.status || 502)
      .json(error?.payload || { error: "NCAA upstream request failed" });
  } finally {
    if (inFlightRequests.get(cacheKey) === upstreamRequest)
      inFlightRequests.delete(cacheKey);
  }
}
