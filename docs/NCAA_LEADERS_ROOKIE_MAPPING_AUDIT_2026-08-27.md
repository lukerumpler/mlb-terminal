# NCAA Leaders and Rookie Standings Mapping Audit — 2026-08-27

## Official NCAA leader snapshot

The NCAA Division I baseball statistics page currently publishes **individual** batting-average and earned-run-average leader tables through games of Monday, June 22, 2026. [1] The top published batting-average row is Tanner Mally of Western Michigan at `.446`; the top published ERA row is Jackson Flora of UC Santa Barbara at `1.06`. [1]

SKIP displays these values only as an explicitly dated **official reference snapshot**. The cards remain visible if the NCAA mirror is loading or unavailable, but they do not replace the live-score, ranking, cache, or error state. They are not projected data and are never refreshed by the unofficial mirror. This preserves useful college context without implying a live NCAA feed.

## Rookie standings mapping boundary

The official MLB affiliate directory identifies competitive minor-league clubs using their sport and league records; it also contains generic organization records that must not be treated as teams or standings competitions. [2] SKIP’s on-demand mapping audit compares an organization’s already-loaded official affiliate `leagueId` values against the standings configuration used for each level. It reports one of three explicit outcomes: **verified mapping**, **mapping mismatch**, or **not yet mapped**. Running the audit itself makes no standings request and does not calculate wins or losses.

Official 2026 team-directory and standings responses now verify these configured league sets: Triple-A `117,112`; Double-A `113,111,109`; High-A `116,118,126`; Single-A `110,122,123`; and Rookie `121,124,130`. [3] [4] [5] [6] [7] The rookie endpoints return regular-season standings records for the Arizona Complex League and Dominican Summer League, so SKIP now permits the exact official league ID attached to a selected rookie affiliate. [8] [9] It will still return **not yet mapped** and avoid a standings call when an affiliate has no approved level/league relationship.

| Level                      | Official league IDs verified for 2026 | SKIP audit behavior                                                                     |
| -------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------- |
| Triple-A                   | `117`, `112`                          | Verifies official affiliate metadata before standings use.                              |
| Double-A                   | `113`, `111`, `109`                   | Verifies official affiliate metadata before standings use.                              |
| High-A                     | `116`, `118`, `126`                   | Verifies official affiliate metadata before standings use.                              |
| Single-A                   | `110`, `122`, `123`                   | Verifies official affiliate metadata before standings use.                              |
| Rookie                     | `121`, `124`, `130`                   | Uses the selected affiliate’s verified official league ID, including ACL and DSL clubs. |
| No configured relationship | None                                  | Reports **not yet mapped** and makes no standings request.                              |

## Implementation and validation

The NCAA Watch panel now keeps an independently sourced two-card leader reference visible while the mirror-backed scoreboard or rankings are loading, stale-cached, or unavailable. It names the data as an **official reference snapshot**, exposes the NCAA.com source link, identifies the Division I season and through-games date, and does not mix the two values into mirror-derived score or ranking data.

The Team Overview standings tab now passes a selected affiliate’s retained `leagueId` to the official standings adapter. If that supplied ID does not belong to the approved level configuration, the adapter returns `mapping-mismatch` without requesting a standings endpoint. The visible audit is a local comparison of already-loaded official affiliate metadata; opening it does not add another standings request.

| Validation activity                                 | Result                                                       |
| --------------------------------------------------- | ------------------------------------------------------------ |
| NCAA snapshot and mapping-adapter regression suites | 22 tests passed.                                             |
| Formatting and TypeScript gates                     | Passed.                                                      |
| Production build                                    | Passed.                                                      |
| Fixed 375 × 812 visual suite                        | 5 comparisons passed.                                        |
| Complete Vitest suite                               | 169 files and 743 tests passed; 3 configured skips remained. |

The desktop and 375px Team Overview reviews found no visual overflow or source-status regression. Recent failed network entries were the intentional `503` responses from the fixed visual fixture, which explicitly disables live provider data; no unexpected application fault was present in the reviewed log window.

## References

[1]: https://www.ncaa.com/stats/baseball/d1 "NCAA Division I Baseball Statistics"
[2]: https://statsapi.mlb.com/api/v1/teams/135/affiliates?season=2026 "Official MLB Stats API: 2026 San Diego Padres affiliates"
[3]: https://statsapi.mlb.com/api/v1/teams?sportId=11&season=2026 "Official MLB Stats API: 2026 Triple-A team directory"
[4]: https://statsapi.mlb.com/api/v1/teams?sportId=12&season=2026 "Official MLB Stats API: 2026 Double-A team directory"
[5]: https://statsapi.mlb.com/api/v1/teams?sportId=13&season=2026 "Official MLB Stats API: 2026 High-A team directory"
[6]: https://statsapi.mlb.com/api/v1/teams?sportId=14&season=2026 "Official MLB Stats API: 2026 Single-A team directory"
[7]: https://statsapi.mlb.com/api/v1/teams?sportId=16&season=2026 "Official MLB Stats API: 2026 Rookie team directory"
[8]: https://statsapi.mlb.com/api/v1/standings?leagueId=121&season=2026&standingsTypes=regularSeason "Official MLB Stats API: 2026 Arizona Complex League standings"
[9]: https://statsapi.mlb.com/api/v1/standings?leagueId=130&season=2026&standingsTypes=regularSeason "Official MLB Stats API: 2026 Dominican Summer League standings"
