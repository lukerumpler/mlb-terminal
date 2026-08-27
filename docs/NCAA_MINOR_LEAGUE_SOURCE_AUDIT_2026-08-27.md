# NCAA and Minor-League Source Audit — 2026-08-27

## Official source observations

The official NCAA Division I scoreboard currently presents the 2027 Baseball Championship schedule rather than active regular-season scoring. This is an expected offseason state and must remain visibly unavailable rather than being replaced with invented current-game data. [1] The official NCAA Division I statistics page, however, currently displays verified 2026 leader and team-stat tables through games of June 22, 2026. It is a usable factual reference for validating values when the active NCAA season is complete. [2]

The application’s unofficial `ncaa-api.henrygd.me` mirror returned HTTP 404 for the historical May 2026 scoreboard route used in an initial probe. The product must therefore treat that response as an upstream/source gap, retain only a clearly labeled bounded cache when one exists, and never represent the mirror as a live score source after it fails.

The mirror’s maintained documentation confirms that its routes deliberately match NCAA.com paths and that its public demo is limited to five requests per second per IP. [3] A second documented current-stat endpoint also returned HTTP 404 during this audit. This supports the existing unavailable-state policy rather than an unverified route rewrite: the NCAA panel must remain source-aware while the mirror has no active response.

## Minor-league affiliate observation

The official MLB Stats API’s 2026 Padres affiliate directory returned verified full-season affiliates, including El Paso (Triple-A, sport ID 11), San Antonio (Double-A, 12), Fort Wayne (High-A, 13), Lake Elsinore (Single-A, 14), and rookie-level clubs (16). It also contained non-competitive organization, alternate-site, and prospects records under a generic Minor League Baseball sport ID (21). [4] The selector now accepts only a current parent organization’s competitive levels 11–16 with a verified league ID; it excludes the generic organization records.

The selected-affiliate overview adapter formerly treated an all-failed metadata/stat request as populated because it checked the keys of a prebuilt metric object instead of whether any verified metric value existed. It now returns an explicit unavailable state when no official team metadata or stats were obtained. The separate on-demand mapping audit now compares those retained official affiliate league IDs to the standings configuration before use. Current official 2026 team directories validate Triple-A `117,112`; Double-A `113,111,109`; High-A `116,118,126`; Single-A `110,122,123`; and Rookie `121,124,130`. [7] [8] Rookie-level standings may therefore use the exact approved official league ID; the corresponding ACL and DSL standings endpoints return regular-season records. [9] [10] A missing or unconfigured relationship remains a source gap and makes no standings request.

The current official 2026 El Paso response verifies the exact season fields mapped in the affiliate overview: `.797` OPS and `148` home runs from the hitting record, plus `6.52` ERA and `959` strikeouts from the pitching record. [5] [6] A regression test now uses these source-shaped values to prevent accidental field-name swaps, rounding changes, or invented substitutions.

## Cache-time transparency

The NCAA proxy now records the ISO timestamp at which a successful upstream response was verified and returns it only as response metadata. When a later refresh fails inside the bounded stale window, the NCAA Watch badge changes to `Cached NCAA ⓘ`. Hovering or keyboard-focusing the badge explains the precise verified cache time, the observed transient reason, and that SKIP is displaying a prior verified snapshot—not a live update or estimate.

## Responsive review

The current 375 × 812 Team Overview shell retained its mobile navigation, compact selector controls, and readable source-status hierarchy after the NCAA and affiliate changes. The automated Overview visual check identified an unrelated fixture drift in changed provider-explanation copy after newer shared-main source-transparency work. The difference image is limited to the affected source-status copy and controls; it does not indicate clipping or a change to live baseball data. The reviewed source-safe Overview reference was updated to reflect the intentionally improved provider-status explanation.

## References

[1]: https://www.ncaa.com/scoreboard/baseball/d1 "NCAA Division I Baseball Scoreboard"
[2]: https://www.ncaa.com/stats/baseball/d1 "NCAA Division I Baseball Statistics"
[3]: https://github.com/henrygd/ncaa-api "henrygd/ncaa-api documentation"
[4]: https://statsapi.mlb.com/api/v1/teams/135/affiliates?season=2026 "Official MLB Stats API: 2026 San Diego Padres affiliates"
[5]: https://statsapi.mlb.com/api/v1/teams/4904/stats?stats=season&group=hitting&season=2026&sportIds=11 "Official MLB Stats API: 2026 El Paso hitting"
[6]: https://statsapi.mlb.com/api/v1/teams/4904/stats?stats=season&group=pitching&season=2026&sportIds=11 "Official MLB Stats API: 2026 El Paso pitching"
[7]: https://statsapi.mlb.com/api/v1/teams?sportId=11&season=2026 "Official MLB Stats API: 2026 Triple-A team directory"
[8]: https://statsapi.mlb.com/api/v1/teams?sportId=16&season=2026 "Official MLB Stats API: 2026 Rookie team directory"
[9]: https://statsapi.mlb.com/api/v1/standings?leagueId=121&season=2026&standingsTypes=regularSeason "Official MLB Stats API: 2026 Arizona Complex League standings"
[10]: https://statsapi.mlb.com/api/v1/standings?leagueId=130&season=2026&standingsTypes=regularSeason "Official MLB Stats API: 2026 Dominican Summer League standings"
