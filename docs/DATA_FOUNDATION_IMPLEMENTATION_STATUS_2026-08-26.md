# SKIP Data Foundation: Implementation Status

**Date:** August 26, 2026  
**Scope:** Safe foundations for reliable baseball data, provider attribution, and low-request operations.  
**Status:** Implemented and release-validated. No new commercial or unlicensed provider has been connected.

## What This Release Solves

SKIP now has a durable place to store **baseball entities**, **provider-specific player identifiers**, **import provenance**, and a short-lived **cross-instance request lease**. These foundations make it safer to connect approved sources later without relying on player names as keys or allowing multiple autoscaled API instances to request the same provider simultaneously.

The release intentionally does **not** invent a missing baseball metric, turn a scrape into a live operational feed, or schedule a bulk public-data download. MLB remains the operational source of truth; Savant stays analytical and daily refreshed; FanGraphs and other scraped sources remain optional enrichment with their existing once-per-UTC-day boundaries.

## Implemented Data Model

| Record | Implemented fields and purpose | Source-of-truth boundary | Current use |
|---|---|---|---|
| `player_master` | MLBAM ID, display name, birth date, bats/throws, primary position, active state, first/last verification times | MLB operational identity | Ready for MLB-backed upserts; not populated from a name match. |
| `team_master` | MLB team ID, name, abbreviation, league, division, active state, verification times | MLB club structure | Ready for MLB-backed upserts. |
| `venue_master` | MLB venue ID, name, city/state, surface, roof, verification times | MLB venue metadata | Ready for MLB-backed upserts. |
| `game_master` | MLB game PK, schedule time, game type/status, team and venue foreign keys, verification times | MLB schedule/game feed | Ready for MLB-backed upserts. |
| `player_provider_identities` | Player master link, provider name/ID, source/version, match method, confidence, verification time | Exact identifier crosswalk only | Stores source-attributed identity claims, never a guessed name match. |
| `source_imports` | Source/version/URL/checksum, record count, import time, notes | Import provenance | Audits a future approved import. |
| `provider_request_leases` | Lease key, owner token, expiration, timestamps | Application coordination—not baseball data | Coordinates short upstream work across deployed instances. |

## Chadwick Register Crosswalk

Chadwick’s Register provides public player identifiers, including MLBAM, FanGraphs, Baseball-Reference, and Retrosheet references. This release adds a conservative parser and ingestion service using the following rules:

1. A row is eligible only when it has an **exact numeric MLBAM ID**.
2. A provider claim is written only if that MLBAM ID already resolves to an existing MLB-backed `player_master` record.
3. Rows without the required exact identifier are ignored. No name matching, fuzzy matching, or automatic conflict resolution occurs.
4. Every accepted import requires a source version and source URL, and records its declared row count and optional checksum in `source_imports`.
5. The service does not fetch Chadwick during page loads or scheduled Savant warm-ups. An import must be deliberately invoked with a reviewed source artifact and version.

This respects the Register’s public-data role while retaining the slower, versioned nature of that source. Chadwick’s public Register documents identifiers and data distribution; it is not used as a replacement for MLB’s current roster, schedule, or game state. [1]

## Request-Coordination Behavior

The scheduled Savant cache warmer now obtains a durable, short lease before provider work begins. When another deployed instance owns the lease, the route returns **HTTP 202 Accepted** and makes no duplicate upstream request. It preserves the existing requirements:

| Situation | Result |
|---|---|
| Caller lacks the cron credential | The protected route rejects the request. |
| First scheduled instance obtains lease | It runs the existing daily Savant warm-up, subject to the existing daily cache policy. |
| Second instance observes an active lease | It returns `202` and does not call Savant. |
| Warm-up throws an upstream error | It returns a retryable `500`; the lease is released in cleanup. |
| Database coordination is temporarily unavailable | The helper falls back safely to the current in-process protections rather than blocking all refreshes. |

The lease is a **duplicate-work control**, not a freshness override. It cannot bypass the once-per-UTC-day Savant policy or turn a stale/unavailable response into verified baseball data.

## Deferred Sources and Approval Gates

| Source or capability | Why it is deferred | Approval needed before implementation |
|---|---|---|
| Retrosheet event files | Historical batch research is valuable, but it is not an in-game fallback or a daily operations feed. Retrosheet publishes historical game/event materials under its own data-use expectations. [2] | Define the historical research questions, batch cadence, storage footprint, and attribution presentation. |
| Sportradar or SportsDataIO | Neither credentials nor a commercial license has been supplied. | User selects a vendor, supplies authorized credentials, and approves field/refresh budget. |
| High-frequency live feeds | Would conflict with the present daily Savant and once-daily scrape boundaries. | A written product requirement, a licensed operational feed, cost approval, and updated request budgeting. |
| Automated Chadwick download | Public source updates should be versioned and reviewed; automatic ingestion could hide provenance changes. | A pinned source artifact/version, checksum policy, and a safe operational trigger. |

## Validation Evidence

The additive migration was applied without destructive database changes. The seven normalized master-data and coordination tables were queried successfully afterward. Regression coverage now verifies the exact-MBLAM parser, conservative ingestion behavior, source versioning, lease-held skip behavior, lease cleanup, protected scheduled access, one trusted refresh, and retryable failure handling.

The complete release gate passed with **156 test files and 682 tests**, with one configured environment-only test file and three tests skipped. Formatting, TypeScript checking, production build, and the production dependency audit also passed.

## Next Safe Step

The one remaining operational verification is observing a successful callback from the existing daily `daily-savant-morning-refresh` schedule at **09:00 UTC**. That job must not be duplicated. After one current-deployment callback is logged successfully, the scheduled-refresh setup can be marked as demonstrated in production.

## References

[1] [Chadwick Baseball Bureau, “The Chadwick Baseball Bureau Register.”](https://github.com/chadwickbureau/register)  
[2] [Retrosheet, “Data Use.”](https://www.retrosheet.org/data-use)
