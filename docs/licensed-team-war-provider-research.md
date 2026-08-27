# Licensed Team WAR Provider Research

## Initial official findings — 2026-08-27

| Provider | Evidence reviewed | Current finding | Decision status |
|---|---|---|---|
| SportsDataIO | [MLB API developer portal](https://sportsdata.io/developers/api-documentation/mlb) | Uses an API subscription key through the `Ocp-Apim-Subscription-Key` header or query parameter. Access is subscription-gated, but the dynamically rendered public documentation reviewed so far does not establish a current team-level WAR field. | Do not select until the exact licensed field is confirmed. |
| Sportradar | [MLB v8 overview](https://developer.sportradar.com/baseball/reference/mlb-overview), [Seasonal Statistics schema](https://developer.sportradar.com/baseball/reference/mlb-seasonal-statistics.md), and [advanced-data announcement](https://sportradar.com/content-hub/blog/sportradars-advanced-api-evolving-mlbs-experience/) | The authenticated commercial MLB product provides season-to-date team and roster statistics, with an official 12-hour cache/5-minute post-game update cadence. Its field dictionary defines `war`, `bwar`, and `fwar` only beneath **player** hitting or pitching paths; the documented Team Hitting and Team Pitching paths contain no canonical team-total WAR field. A change-log sample includes a `war` attribute in a team-statistics payload, but the current field dictionary neither defines it for Team nor identifies it as total Team WAR. | Not selected: no documented, contract-safe exact-season Team WAR metric to ingest. |
| Baseball-Reference | [Data coverage](https://www.baseball-reference.com/about/coverage.shtml) | Public pages contain relevant Team WAR figures, but prior source review identified its restriction against unlicensed use. | Excluded unless the user holds an explicit commercial data license and provides approved API/data-feed access. |

## Non-negotiable integration contract

The selected provider must be independent of FanGraphs, commercially licensed for SKIP dashboard display and permitted caching, and expose a documented current-season Team WAR field. Its server adapter must produce SKIP's normalized Team metric envelope: `metric`, `sourceId`, `source`, `sourceMetric`, `teamAbbr`, `season`, `value`, `observedAt`, `freshness`, `coverage`, `status`, and `methodology`. Provider credentials remain server-side; a failed, stale, mismatched-season, or non-licensed response remains unavailable rather than becoming a proxy or estimate.

## Current blocker

No configured SportsDataIO or Sportradar connector is available in this task. Sportradar’s official overview also states that all API calls require authentication. More importantly, the official Sportradar seasonal-statistics schema examined lists `war` only beneath player hitting and pitching paths, not a documented Team WAR path. SKIP must not sum player WAR to manufacture a provider Team WAR, so a license credential alone is insufficient. The next valid route is a provider whose contract explicitly includes current-season team-level WAR, such as a separately licensed Baseball-Reference/Stathead data feed if its agreement supplies a supported data-delivery endpoint and permits this use.
