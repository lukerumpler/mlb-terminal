# Statcast and MLB Resource Assessment

**Assessment date:** 2026-08-27  
**Decision standard:** A tool can be technically useful without being a production-eligible data source. SKIP needs an explicit basis for automated collection, storage, caching, display, and downstream analytics before a source moves beyond research.

## Summary

None of the six supplied resources is an independent, licensed **Team WAR** feed. Four are clearly public-site scraper or wrapper paths, one is an independent API catalog, and one is a small open-source client over Baseball Savant. Their software or marketplace terms do **not** establish MLB/Statcast data rights.

MLB’s terms prohibit using automated scripts to collect information from MLB Digital Properties, and Baseball Savant links to those terms. The public Statcast CSV documentation explains the data fields, not a separate production ingestion license. [1] [2]

## Resource-by-resource assessment

| Resource | What it is | Stated upstream / collection method | Technical and maintenance signal | Data-rights conclusion | SKIP classification |
|---|---|---|---|---|---|
| **APIs.io MLB Statcast entry** | Independent catalog entry. | Links to Baseball Savant documentation and leaderboards; describes public Statcast surfaces as commonly scraped or queried. [3] | No provider API base URL or authenticated feed contract is published in the entry. | It is not MLB documentation or an authorization grant. | **Research-only catalog.** Useful for discovery, not ingestion. |
| **coperyan/statcast-api** | Small Python client under the MIT code license. | Its README states that it retrieves Statcast data from Baseball Savant and includes a client for requests plus local transformation/storage. [4] | 3 stars, 22 commits, no releases; GitHub shows its latest visible commit as roughly four years old. [4] | MIT covers the project’s code, not Baseball Savant’s data or automated-access permission. | **Architecture/reference only.** Do not integrate or run against Savant. |
| **API Evangelist MLB profile** | Independent third-party profile, not software or an MLB service. | The README says it does not operate, host, resell, support, or affiliate with the profiled API; it compiles public material available without credentials. [5] | Recently maintained descriptive catalog with no software, installable package, or data feed. [5] | It expressly conveys no provider authorization. | **Research-only catalog.** |
| **Apify Baseball Savant Statcast Pitch Data Scraper** | Community marketplace actor sold per scraped record. | It states that it scrapes Baseball Savant pitch-level data and optional expected-stat leaderboards. [6] | Community-maintained, 0 ratings at inspection, and priced per 1,000 scraped records. [6] | An Apify token authorizes use of the actor, not a sublicense to MLB/Statcast data. No MLB authorization is stated. | **Not suitable.** Do not connect or call. |
| **Parse Baseball Savant wrapper** | Managed independent REST wrapper over public Baseball Savant data. | Parse explicitly says it is **not** an official BaseballSavant API; the listed endpoints cover batting leaderboards and individual power stats. [7] | The listing states monitoring/repair of its wrapper endpoints, but it has two batting-only endpoints at inspection. [7] | Stability maintenance does not resolve source permissions. No Team WAR endpoint is documented. | **Not suitable.** No integration. |
| **alanrkessler/savantscraper** | Python scraper under GPL-3.0. | It loops over Baseball Savant search queries, collects pitch events, and writes CSV or SQLite data; the project itself warns that web scraping may not be welcomed by the owner. [8] | 65 stars, 29 commits, no releases; its visible latest commit is roughly seven years old. [8] | GPL governs reuse of the code; it does not grant the required MLB/Statcast data rights. | **Not suitable.** Do not integrate or run. |

## Direct-code confirmation

The inspected `savantscraper.py` source builds requests directly against `https://baseballsavant.mlb.com/statcast_search/csv`. Its import routine loops through seasons, clubs, and home/road splits before writing the returned records to local SQLite. This confirms that it is a bulk public-search collector, not a licensed Statcast feed, and is therefore incompatible with SKIP’s current authorization boundary. [8]

## Architecture implication for SKIP

The `coperyan/statcast-api` and `savantscraper` designs demonstrate an understandable technical pattern—request events, normalize rows, then store and aggregate. That pattern aligns in principle with SKIP’s backend-first data architecture, but it is **not approved to implement** against Baseball Savant under the current evidence.

If an authorized Statcast feed becomes available, SKIP should isolate it behind a server-side adapter and maintain a provenance envelope on each stored metric: source ID, source metric, observed time, freshness, coverage, methodology, license/access basis, and status. A provider’s raw event feed still would not create a canonical Team WAR value; Team WAR must be received from an authorized provider as its own documented metric or remain unavailable.

## Recommendation

Keep all six resources out of SKIP’s production dependency graph. Retain APIs.io and API Evangelist as documented discovery aids only. Use the two code repositories as conceptual references only if a future written MLB/Statcast authorization permits a raw-event pipeline. Do not use the marketplace scraper/wrapper products as a way around the provider’s access or usage restrictions.

## References

[1] [MLB Terms of Use](https://www.mlb.com/official-information/terms-of-use)

[2] [Baseball Savant Statcast Search CSV Documentation](https://baseballsavant.mlb.com/csv-docs)

[3] [APIs.io: MLB Statcast (Baseball Savant)](https://apis.io/apis/major-league-baseball/mlb-statcast-baseball-savant/)

[4] [coperyan/statcast-api](https://github.com/coperyan/statcast-api)

[5] [API Evangelist: Major League Baseball](https://github.com/api-evangelist/major-league-baseball)

[6] [Apify: Baseball Savant Statcast Pitch Data Scraper](https://apify.com/jungle_synthesizer/baseball-savant-statcast-pitch-data-scraper/api/cli)

[7] [Parse: Baseball Savant MLB API](https://parse.bot/marketplace/50643271-6bc7-4b1c-b277-6f25b5e724d5/baseballsavant-mlb-com-api)

[8] [alanrkessler/savantscraper](https://github.com/alanrkessler/savantscraper)
