# SKIP Data Foundation — Source Governance

The approved implementation begins with a **normalized identity and source-governance foundation**, not new commercial feeds. The immediate scope is limited to schema, exact provider-identity mapping, and cross-instance request coordination. It does not ingest Statcast, historical play-by-play, or commercial provider data into production tables yet.

| Proposed source | Verified role | Safe immediate use | Constraint retained in implementation |
|---|---|---|---|
| MLB Stats API | Current operational identity and team/game context | Continue as canonical MLBAM identifier source | Public endpoint remains subject to caching, cooldowns, and transparent unavailable states |
| Chadwick Register | Cross-provider identity authority | Store its UUID and mapped MLBAM, FanGraphs, Baseball-Reference, and Retrosheet identifiers when an exact verified record is imported | Public extract is periodic rather than daily, and identifiers can evolve for sparse historical records; keep source version and provenance |
| Retrosheet | Historical games and play-by-play | Reserve as a later bulk historical-ingestion source | Not used for live 2026 game state; its event files require intentional bulk processing and coverage review |
| Baseball Savant | Official Statcast layer | Continue cached daily snapshots and request validation | Do not make it a high-frequency operational feed or bypass its daily budget |
| Sportradar / SportsDataIO | Potential commercial operational redundancy | Evaluate later field-by-field and only with explicit credentials/license approval | No source code or fallback claims are added until a license and source contract are selected |

> The canonical player key in SKIP remains an internal surrogate key. MLBAM remains the operational provider identifier, while a Chadwick UUID is stored as an external identity authority with provenance. This prevents a source-specific identifier from becoming the platform's only long-term key.

The verified Chadwick public Register is distributed under the Open Data Commons Attribution License, offers MLBAM, FanGraphs, Baseball-Reference, and Retrosheet cross-references, and is updated roughly weekly. Its public extract is delayed from the fuller paid/daily offering, so SKIP must record the import version and avoid presenting it as live roster data. [1]

Retrosheet provides historical event files and related team, roster, player, ballpark, and game data. Its detailed events are suitable for a later historical batch pipeline, not a request-time live fallback. [2] [3]

## References

[1] [Chadwick Baseball Bureau Persons Register](https://github.com/chadwickbureau/register)

[2] [Retrosheet Play-by-Play Data Files](https://www.retrosheet.org/game.htm)

[3] [Retrosheet Event File Documentation](https://www.retrosheet.org/eventfile.htm)
