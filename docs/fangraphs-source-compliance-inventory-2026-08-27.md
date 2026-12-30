# FanGraphs Source-Compliance Inventory — 2026-08-27

## Canonical project findings

| Surface | Canonical path | Current upstream | Result | Decision boundary |
|---|---|---|---|---|
| Team model | `server/api/fangraphs-models.js` | FanGraphs playoff odds, Team depth chart, and legacy aggregate leaderboards | This is the only canonical FanGraphs network adapter. It is pre-existing and currently communicates provider-blocked or unavailable states rather than creating a substitute metric. | Retain pending an explicit product decision; do not bypass access controls. |
| FanGraphs player advanced adapter | No matching file exists under `server/` | None | The user-supplied `fangraphs-player-advanced.js` test proposal does not correspond to a file or route in the current shared SKIP project. | No FanGraphs player adapter can be disabled because none is present. |
| Player advanced adapter | `server/api/player-advanced.js` | Baseball-Reference search and player summary | This is a separate provider and is not the FanGraphs path described in the supplied proposal. Existing source assessment documentation already notes that automated Baseball-Reference live retrieval requires separate authorization. | Do not alter without a separate, explicit user decision. |

## Result

The supplied proposal correctly establishes a useful principle—unapproved upstream access should result in a truthful provider-blocked state rather than an attempted bypass—but it cannot be applied verbatim because its target adapter is absent from the canonical project. The active FanGraphs Team model has already been changed to identify upstream protection and retain sWAR as unavailable. No browser cookies, header workarounds, residential proxies, headless challenge-solving, or other access-control evasion will be added.

The remaining decision is product-level: either retire the pre-existing FanGraphs Team model surfaces, or obtain provider-authorized server access. Separately, the Baseball-Reference player route must be evaluated under its own provider terms and cannot be assumed covered by a FanGraphs remediation decision.

## `coperyan/statcast-api` assessment

| Criterion | Verified finding | SKIP decision |
|---|---|---|
| What it collects | The repository’s `client.py` calls Baseball Savant’s `/statcast_search/csv` endpoint and returns a pitch-level `pandas` DataFrame. | It is a **Statcast collection helper**, not a Team WAR provider. |
| Team WAR coverage | Its README and client contain no Team WAR endpoint, WAR calculation, or source-normalized team aggregate. | It cannot supply an independent exact-season Team WAR input for sWAR. |
| Implementation suitability | The client uses a fixed daily query, `requests.get(..., timeout=None)`, in-memory DataFrame processing, and local collection workflow. | Do not install or copy its request implementation into SKIP. SKIP’s existing bounded timeout, validation, cache, cooldown, and normalized-provider conventions are safer. |
| Open-source license | The GitHub metadata identifies an MIT license for this code. | The code license does **not** grant rights to ingest, store, or redistribute the upstream Baseball Savant data. |
| Maintenance posture | Public metadata shows the last push was September 2022, with three stars and four forks. | Treat it as a conceptual reference only, not a production dependency. |

The repository does suggest a useful future architecture: preserve authorized Statcast events at pitch granularity, validate and normalize them server-side, then derive SKIP-specific player, team, and game analytics. That is a distinct future ingestion project; it neither resolves the FanGraphs access restriction nor produces a source-backed Team WAR value.

### References

1. [Repository README](https://github.com/coperyan/statcast-api)
2. [Repository client implementation](https://raw.githubusercontent.com/coperyan/statcast-api/main/baseball_savant/client.py)
3. [Repository metadata and license](https://api.github.com/repos/coperyan/statcast-api)
