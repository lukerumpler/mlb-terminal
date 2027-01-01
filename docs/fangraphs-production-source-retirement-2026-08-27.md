# FanGraphs Production Source Retirement

**Date:** 2026-08-27  
**Scope:** SKIP — Baseball Intelligence Terminal  
**Decision:** Retire all production FanGraphs retrieval, stale-snapshot, refresh, and health-probe paths pending an authorized production access agreement.

## Decision record

FanGraphs may remain a research reference and a fixture-parser target for regression tests, but SKIP does not make network requests to FanGraphs, reuse browser sessions, serve historical FanGraphs snapshots, or represent FanGraphs values as current production data. This decision follows the project’s source-integrity policy and FanGraphs’ access terms, which limit access to the provided interface unless otherwise authorized.[1]

| Surface | Production state after retirement | User-facing behavior |
|---|---|---|
| Team model route | Returns `410` with `authorization-required`; makes no upstream request | Team WAR and provider-backed model values are unavailable |
| Aggregate/divisional Team WAR | Returns no rows; makes no upstream request | Comparison panel states that an authorized Team WAR source is not connected |
| Browser persistence | Clears retired FanGraphs local snapshots | No stale historical Team WAR or playoff-odds values are displayed |
| Feed health and manual refresh | No FanGraphs provider entry, retry action, or release-health probe | Only active, separately governed providers are refreshed or monitored |
| Historical-markup parser | Fixture-only test utility, disconnected from routes and caches | Not a source, provider, or fallback |

## Metric boundary

> **sWAR remains a verified-provider metric, not a calculated replacement-level estimate.**

The retirement does not substitute MLB standings-derived Pythagorean values, Baseball Savant tracking data, a consensus-framework output, or any prior cached number for Team WAR. The Team Overview now shows an **Authorization required** semantic status and explains that no authorized current-season Team WAR provider is connected. A zero remains valid only when it arrives in a verified, exact-season provider record; an absent record remains unavailable.

The reusable backend consensus gate is separate. It can assess agreement only among authorized, metric-equivalent, exact-season records and may be used later after each input’s rights and methodology are documented. Its **65% agreement gate is a data-consistency condition, not a 95% accuracy or truth guarantee**. No consensus result feeds `resolveSwar()` unless it is a genuine verified provider WAR record under the existing sWAR contract.

## Verification requirements

This retirement requires regression coverage proving that both server and browser paths make **zero** FanGraphs requests; that old local snapshots are removed rather than served; that the Team Overview remains responsive on desktop and mobile; and that explicit unavailable states do not coerce values to zero. The production health smoke check now probes only active sources.

## Visual validation

The Team Overview was reviewed at **1280 × 720** and **375 × 812**. At desktop width, the headline presents `Unavailable` for sWAR with the concise authorized-provider-not-connected explanation; the surrounding verified MLB and independently sourced postseason context remain legible. At mobile width, the headline stays compact without substituting or clipping a value, and the source-detail trigger remains available for the expanded unavailable explanation.

## Re-enablement criteria

Re-enablement requires a documented, authorized production data path, an exact metric and methodology definition, expected freshness and entity/season coverage, provenance fields, and tests proving that source data reaches the server only through that approved integration. Public page visibility, a browser session, challenge clearance, a parser fixture, a wrapper, or a scraper cannot satisfy those criteria.

## References

[1] [FanGraphs Terms of Service](https://www.fangraphs.com/terms)
