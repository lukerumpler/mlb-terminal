# WAR Source Assessment — 2026-08-26

## Public source findings

| Coverage | Source | Evidence | Integration note |
|---|---|---|---|
| Current MLB player WAR leaders | ESPN MLB WAR Leaders | The current seasonal leaderboard exposes player, WAR, offensive, and defensive fields, and attributes WAR data to Baseball-Reference. | Can support a transparent public leaderboard fallback, but player identity matching and rate/terms compliance must be handled explicitly. |
| Current player WAR leaders | Baseball-Reference MLB Leaders | The 2026 leader page exposes combined, position-player, and pitcher WAR leader categories. | Existing SKIP player provider already uses Baseball-Reference player summary data; any expanded parser must preserve unavailability when a named player is not returned. |
| Team/position WAR context | Baseball-Reference Team Position Comparison | Current season page exposes team WAR-related position tables and explains that WAR/WAA values are prorated from player-team totals. | Suitable for labelled team-position context; it must not be mislabeled as the same metric as FanGraphs Team WAR. |
| Current Team WAR | FanGraphs Team WAR / aggregate pages | Existing SKIP integration reads FanGraphs Team WAR, but known upstream blocking can make this unavailable. | Retain explicit unavailable and stale-cache behavior; do not replace with a proxy while the source is absent. |

## Constraints

- MLB Stats API does not publish a canonical WAR field, so it cannot provide a verified replacement for WAR displays by itself.
- FanGraphs WAR, Baseball-Reference WAR, and ESPN’s Baseball-Reference-provided WAR should not be combined in one comparison population without a visible source label.
- Prospect `projWar` and fixed historical trade `netWAR` are distinct, non-live datasets. They need scope labels rather than substitution with current-season player WAR.

## Blended-WAR activation boundary

SKIP's shared resolver averages WAR only after it receives at least two finite, distinct-source records for the exact selected player or team season. It lists those source inputs and otherwise renders the sole verified source or **Unavailable**. This is a calculation rule, not a second live feed: the current Team Overview payload has no populated, independently verified Baseball-Reference Team WAR record, so its live display remains FanGraphs-only when available and otherwise remains unavailable. No ESPN mirror, alias, proxy, or estimated value is treated as a second source.

## Team Overview status on 2026-08-26

The current backend response for San Diego was a cached FanGraphs model with `teamWar: null` and status `unparsed`; therefore the server had no verified first input from which to produce a single-source sWAR, much less a blend. ESPN’s current WAR page is a **player** leaderboard and explicitly uses Baseball-Reference data, so it is a mirror rather than an independent team-WAR source. Baseball-Reference’s public 2026 value pages do show team batting and pitching WAR totals, but their footer states that use without license or authorization is prohibited. SKIP will not automate or import that page as a live backend feed. A second source can activate only after an independently licensed or expressly permitted team-WAR feed is available.

## Test-only Team sWAR blend fixture

The backend includes an isolated **synthetic test fixture** solely to exercise the server-owned two-source Team sWAR calculation. Its source label states “Synthetic test fixture — not live data,” it is not imported by any API route, and it rejects every environment except `NODE_ENV=test`. The fixture is therefore not a provider, does not affect cached or live Team Overview responses, and must never be interpreted as a verified baseball statistic.

## sWAR material-disagreement indicator

The sWAR source-detail drawer displays a compact **Material source disagreement** review cue only when the spread between the highest and lowest verified exact-season source inputs is at least **1.0 WAR**. The cue shows the exact spread and leaves the transparent equal-weight sWAR calculation unchanged. It never selects a preferred provider, modifies an input, or appears for immaterial spreads, single-source values, or unavailable values.

## Sources

- https://www.espn.com/mlb/war/leaders
- https://www.baseball-reference.com/leagues/MLB-leaders.shtml
- https://www.baseball-reference.com/leagues/team_compare.cgi
- https://www.fangraphs.com/depthcharts.aspx?position=Team
- https://www.baseball-reference.com/leagues/majors/2026-value-batting.shtml
- https://www.baseball-reference.com/leagues/majors/2026-value-pitching.shtml

## Browser verification

The full ESPN seasonal route was successfully rendered in the connected browser on 2026-08-26. The route accepted the `count/151` pagination position and displayed ranks 151 onward with player, WAR, OFF, DEF, WAA, TRPG, ORPG, RAA, and WAAWP columns. The page explicitly attributes its WAR data to Baseball-Reference. This confirms a human browser can access the table, but it does not establish a deployable server-to-server API: direct server probes returned only ESPN shell markup, while direct FanGraphs requests returned a Cloudflare challenge.
