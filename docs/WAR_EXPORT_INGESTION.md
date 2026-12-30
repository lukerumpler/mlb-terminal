# Secure WAR export ingestion

The project stores provider-owned WAR observations in two versioned tables: `war_snapshot_versions` records the immutable export identity and provenance, while `war_snapshots` stores one player-season or team-season observation for that export. A new export never overwrites an older version. Replaying the same export is idempotent because the provider, scope, season, and SHA-256 content hash identify the existing version.

The connector is deliberately fail-closed. It accepts an approved CSV or JSON export from FanGraphs or Baseball-Reference only when all of these server-side environment variables are configured: `WAR_EXPORT_PROVIDER` (`fangraphs` or `baseball-reference`), `WAR_EXPORT_AUTHORIZATION_STATE=authorized`, `WAR_EXPORT_ENABLED=true`, `WAR_EXPORT_SOURCE_URL`, `WAR_EXPORT_SOURCE_VERSION`, and `WAR_EXPORT_INGEST_TOKEN`. The token is never stored in the database or returned by the API.

The ingestion endpoint is `POST /api/war-snapshots`. It requires the `x-war-ingest-token` header and a JSON body containing `provider`, `scope` (`player` or `team`), `season`, and `export` as a CSV or JSON string. The supplied provider, source URL, and source version must match the configured connector exactly. The parser rejects oversized files, duplicate provider identifiers, malformed CSV/JSON, missing identifiers, and rows without at least one supported metric. Supported fields include total WAR, batting WAR, pitching WAR, defensive WAR, offensive WAR, and wRC+.

The read endpoint is `GET /api/war-snapshots?scope=player|team&season=YYYY`. It returns the stored observations with source and readiness metadata. Before authorization and enablement, POST returns `503` and GET reports `ready: false`; no upstream scraping or automatic provider retrieval is performed.

For a real provider connection, obtain written authorization or an approved export delivery from the provider, place the secret token in server environment storage, configure the variables above, and send exports through the protected endpoint. Do not put credentials in `.env` files committed to the repository.
