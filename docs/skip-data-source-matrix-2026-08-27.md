# SKIP Data Source Matrix

**Status date:** 2026-08-27  
**Purpose:** Make every SKIP source decision answer four separate questions: **what it covers**, **how SKIP would ingest it**, **how authoritative it is for that data**, and **whether SKIP is authorized to use it that way**. Technical accessibility is not proof of production permission.

## Operating rule

> A source may be visible in a browser and still be unsuitable for automated production collection. SKIP treats missing authorization as a source gap, not as a reason to scrape, infer, proxy, or relabel a metric.

MLB’s published site terms prohibit automated scripts that collect information from MLB Digital Properties and restrict reproduction, distribution, and display beyond personal, non-commercial use without written permission. Baseball Savant links to these same terms. Consequently, this matrix labels public MLB and Savant surfaces as technically accessible but **authorization under review** for automated production ingestion. [1] [2]

## Current source matrix

| Source | Coverage | Technical ingestion approach | Authority for that coverage | Authorization / usage status | Current SKIP position |
|---|---|---|---|---|---|
| **MLB Stats API** | Team/player identity, schedules, standings, game state, box scores, play-by-play, and standard splits. | Existing server-side operational API adapter; normalize at the backend boundary. | MLB-controlled operational baseball data. | **Under review.** Public accessibility does not establish permission for automated production collection or display. [1] | Technically active foundation; do not expand automated use until the operating basis is documented. |
| **MLB Data Lookup Service** | Legacy player, team, roster, transaction, injury, leader, and statistical lookup surface described by independent discovery material. | Do not build new dependencies until an official contract and operating status are confirmed. | Potentially MLB-originated legacy surface; current official production contract not verified. | **Research required.** API Evangelist is discovery documentation, not a license or provider authorization. [8] | Research-only. |
| **Baseball Savant / Statcast** | Pitch-, batted-ball-, tracking-, fielding-, running-, and bat-tracking data; official CSV field documentation describes event-level records. [2] [3] | Current adapter is on-demand server aggregation. A future durable raw-event store requires explicit permission and a documented retention/refresh plan. | MLB’s Statcast measurement and metric surface. [3] | **Under review.** Savant is an MLB Digital Property subject to MLB terms; scheduled or bulk collection is not approved by public technical access alone. [1] [2] | Existing usage must be separately audited; no new scheduled collector is approved. |
| **Baseball-Reference / Sports Reference** | Player reference, historical, and advanced-stat pages. | The advanced player HTML route has been removed from SKIP; its former sWAR/wRC+ fallback is unavailable. | Sports Reference’s presentation and compiled statistical data. | **Not authorized for the removed route.** Sports Reference says not to create tools from scraped site data without permission and identifies paid custom-data access as a commercial process. [4] [5] | Advanced-data scraper disabled. The separate player-identity route remains a distinct surface requiring its own review. |
| **FanGraphs** | Public team models, projections, playoff odds, and advanced analytical presentations. | Existing server adapter is blocked by Cloudflare before parsing Team WAR. Do not bypass it. | FanGraphs for its own published analytical metrics. | **Authorized access required.** Its terms restrict access outside its provided interface. [6] | Public-page retrieval remains an explicit provider-blocked/unavailable state pending authorized access or a product decision. |
| **Retrosheet** | Historical games, play-by-play, rosters, and schedules. | Prefer source-provided bulk releases with provenance retained per file and season. | Primary historical game-record archive for the material it publishes. | **Evaluate before production use.** Confirm the current license/attribution terms for the exact release. | Candidate for historical layers only; not a live Team WAR source. |
| **Sportradar MLB API** | Licensed schedules, standings, teams, rosters, transactions, injuries, game and season statistics, with an optional Statcast product. | Authenticated server-side commercial API; provider key remains server-only. | Contracted commercial feed for the endpoints licensed. | **Licensed option.** API authentication is required, but its current public schema documents WAR only for player paths—not a canonical total Team WAR field. [7] | Candidate for other data needs; not selected for Team sWAR without written field confirmation. |
| **SportsDataIO MLB API** | Commercial scores, odds, projections, statistics, news, and images. | Authenticated subscription API; provider key remains server-only. | Contracted commercial feed for subscribed fields. | **Licensed option.** Exact Team WAR field and display/cache rights must be confirmed before selection. [9] | Not connected; not a Team sWAR input. |
| **Sports Info Solutions / Sports Direct** | Commercial sports datasets referenced by Sports Reference for paid-data seekers. | Contract-specific authenticated delivery; normalize through a server adapter. | Depends on purchased dataset and agreement. | **Commercial inquiry required.** Sports Reference names these providers but does not grant SKIP any right through that referral. [5] | Potential future analytical-data options. |
| **API Evangelist MLB profile** | Independent catalog of discoverable MLB API surfaces and links. | Documentation/research input only; never call it for baseball data. | Independent discovery source, not an MLB data provider. [8] | No authorization or data rights conveyed. | Retain in the research set only. |

## Reviewed public wrappers and code projects

| Resource | Coverage and technical method | Authority | Authorization / usage status | SKIP decision |
|---|---|---|---|---|
| **APIs.io MLB Statcast listing** | Descriptive entry linking to Baseball Savant documentation and leaderboards; it does not publish a provider API base URL or contract. [11] | Independent catalog. | It conveys no MLB/Statcast data rights. | **Research-only.** |
| **coperyan/statcast-api** | MIT-licensed Python request client that retrieves and locally stores Baseball Savant data. It is not a Team WAR provider. [10] | Open-source code project. | The code license does not grant underlying MLB/Statcast rights. | **Architecture reference only; do not run or integrate.** |
| **Apify Baseball Savant actor** | Community marketplace actor priced per scraped pitch-level record and leaderboard result. [12] | Third-party scraper operator. | An actor token permits actor use, not a provider data sublicense; no MLB authorization is stated. | **Not suitable.** |
| **Parse Baseball Savant wrapper** | Independent maintained wrapper with two batting-only endpoints for leaderboards and player power stats. Parse explicitly says it is not an official Baseball Savant API. [13] | Third-party wrapper operator. | Reliability monitoring does not establish data-use permission; no Team WAR field is documented. | **Not suitable.** |
| **alanrkessler/savantscraper** | GPL-3.0 Python scraper that loops through Savant search queries and writes CSV or SQLite data. Its own README warns that scraping may not be welcomed. [14] | Open-source code project. | GPL governs code, not underlying data access; the project does not document MLB authorization. | **Not suitable.** |

## Current product consequences

The Player Profile retains its **sWAR** and **wRC+** slots, but the disabled Baseball-Reference fallback now yields an explicit unavailable record: `Authorized advanced-stat source not connected`. SKIP does not replace it with zero, an approximation, or a client-side calculation.

Team sWAR remains unavailable whenever the existing FanGraphs adapter cannot obtain an authorized, verified current-season Team WAR value. Its server response distinguishes a source-table parsing change from an upstream protection block; it does not manufacture a fallback value.

## Future ingestion design: conditional, not approved

The `coperyan/statcast-api` project is useful as a **design reference** for a separated client → normalization → durable event store → aggregation pipeline, but it is not an authorized source or a direct production dependency. [10] If SKIP later receives explicit permission to ingest Statcast data, an implementation should:

1. store raw event records in durable object storage with immutable source metadata;
2. normalize typed Player, Team, Game, and Venue records on the server before analytics;
3. derive player and team aggregations from retained records rather than repeatedly requesting historical data; and
4. run refreshes through a platform-managed background job, not an in-process timer, with idempotency, bounded retention, and provenance preserved.

This is an architecture direction only. It does not authorize collection, retention, or scheduled refreshes.

## References

[1] [MLB Terms of Use](https://www.mlb.com/official-information/terms-of-use)

[2] [Baseball Savant: Statcast Search CSV Documentation](https://baseballsavant.mlb.com/csv-docs)

[3] [MLB Glossary: Statcast](https://www.mlb.com/glossary/statcast)

[4] [Sports Reference Terms of Use, Section 5](https://www.sports-reference.com/termsofuse.html)

[5] [Sports Reference: SR and Data Use](https://www.sports-reference.com/data_use.html)

[6] [FanGraphs Terms of Service](https://www.fangraphs.com/about/terms-of-service)

[7] [Sportradar MLB Seasonal Statistics](https://developer.sportradar.com/baseball/reference/mlb-seasonal-statistics)

[8] [API Evangelist: Major League Baseball Profile](https://github.com/api-evangelist/major-league-baseball)

[9] [SportsDataIO MLB Data API Documentation](https://sportsdata.io/developers/api-documentation/mlb)

[10] [coperyan/statcast-api](https://github.com/coperyan/statcast-api)

[11] [APIs.io: MLB Statcast (Baseball Savant)](https://apis.io/apis/major-league-baseball/mlb-statcast-baseball-savant/)

[12] [Apify: Baseball Savant Statcast Pitch Data Scraper](https://apify.com/jungle_synthesizer/baseball-savant-statcast-pitch-data-scraper/api/cli)

[13] [Parse: Baseball Savant MLB API](https://parse.bot/marketplace/50643271-6bc7-4b1c-b277-6f25b5e724d5/baseballsavant-mlb-com-api)

[14] [alanrkessler/savantscraper](https://github.com/alanrkessler/savantscraper)
