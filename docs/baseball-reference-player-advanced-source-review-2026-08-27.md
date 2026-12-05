# Baseball-Reference Player Advanced-Data Route: Source and Terms Review

## Scope and current implementation

SKIP’s current `GET /api/player-advanced` endpoint accepts a player name and season, issues a server-side HTML request to Baseball-Reference’s public search endpoint, identifies an exact player link where possible, and parses text for `WAR` and `wRC+`. The result is delivered as `Baseball-Reference player summary`; its WAR is passed to the server-owned sWAR resolver as a single purportedly verified source. The browser calls this endpoint through `getBaseballReferenceAdvancedSafe()` as a fallback for Player Profile advanced metrics. When data is returned, the profile can display an sWAR value and a wRC+ provenance label that attributes Baseball-Reference.

| Area | Current behavior | Why it matters |
|---|---|---|
| Server request | Fetches `https://www.baseball-reference.com/search/search.fcgi?search=<player>` with a browser-like User-Agent and 8-second timeout. | This is automated public-site retrieval, not a documented data API. |
| Parsed metrics | Extracts summary-page text matching `WAR` and `wRC+`; output is tied to the requested season. | The parser may return data that is displayed as verified source-backed metrics. |
| sWAR contract | Sends parsed WAR to `resolveSwar()` with `sourceId: baseball-reference` and `verified: true`. | A term or source-authority issue flows directly into the Player Profile’s source-transparent WAR display. |
| Browser fallback | Uses the endpoint only when the official MLB advanced split lacks a field. | Disabling the route would retain Player Profile functionality but leave those advanced metrics unavailable unless an authorized provider is connected. |

## Official source-use boundary

Sports Reference’s terms describe its content as owned or licensed data and state that, without express written permission, users may not use automated means such as scripts, bots, scrapers, or data miners “in a manner that adversely impacts site performance or access.” They also prohibit using site data to create a material substitute or competing service. The associated data-use guidance makes the practical policy explicit: users should not create websites or tools based on data scraped from Sports Reference sites without permission. [1] [2]

> “This means that you should not create websites or tools based on data you scrape from Sports Reference or any of our sites ... without our permission.” — Sports Reference, *SR and Data Use* [2]

The same guidance says custom data requests require at least a $5,000 minimum commitment and directs prospective paid-data users to third-party data suppliers, including Sports Info Solutions and Sports Direct. This is a commercial-access lead, not an authorization for SKIP’s existing HTML parser. [2]

## Assessment

The current route is an automated HTML retrieval from a public Baseball-Reference interface. It is **not** backed by an explicit written permission, a licensed data agreement, or a supported provider API credential in this project. Therefore, it should not remain described as a verified fallback for production use. No effort should be made to work around upstream blocks or change request headers to preserve access.

The available evidence supports a controlled remediation: keep the normal Player Profile intact, retire or hard-disable the automated route, remove its `verified` attribution from any fallback path, and return an explicit unavailable state for sWAR and wRC+ until an authorized provider is connected. This does not require a client-side calculation or substitute value.

## Decision required before implementation

This review recommends disabling the unauthorised Baseball-Reference player advanced-data retrieval. Before implementation, confirm whether to:

1. hard-disable it now, so missing advanced Player Profile values become explicitly unavailable; or
2. provide a written Sports Reference/Stathead authorization or supported commercial data endpoint that permits SKIP’s display and caching use.

## References

[1] [Sports Reference Terms of Use, Section 5](https://www.sports-reference.com/termsofuse.html)

[2] [Sports Reference: SR and Data Use](https://www.sports-reference.com/data_use.html)
