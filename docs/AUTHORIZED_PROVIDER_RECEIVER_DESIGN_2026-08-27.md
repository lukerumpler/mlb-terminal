# Authorized Provider Receiver: Design and Onboarding Boundary

**Status:** Approved architecture. The receiver foundation will be implemented **disabled by default**. No BATS, TrackMan, Rapsodo, Hawk-Eye, or club/MLB feed is connected, queried, simulated, or displayed by this design.

## Purpose

SKIP is being prepared to accept data only after a club or authorized vendor supplies a written data-access agreement, the real feed contract, and credentials. The receiver is designed to treat each incoming vendor message as an evidence-bearing source record, not as an automatically trusted baseball fact.

The first implementation is deliberately narrow. It will accept a future signed event into a durable receipt ledger and object storage, validate its generic envelope, and leave it **pending normalization**. It will not make vendor requests, calculate a metric, match a player by name, or expose an incoming payload to the application interface.

## Verified vendor constraints

| Provider | Publicly documented delivery fact | Readiness implication | Current SKIP status |
|---|---|---|---|
| TrackMan | Its B1 play-by-play feed uses internet-reachable webhooks for session and ball-event messages; messages have unique session/play identifiers, and the portable documentation says it has no retry or buffering when delivery fails. [1] | A future adapter must respond quickly, make receipt writes idempotent, and perform a post-session reconciliation rather than assuming every live event arrived. | Receiver-compatible after an authorized club supplies its exact configuration and terms. |
| TrackMan | The Data API is an optional, contract-controlled product. TrackMan says API access requires organization-specific credentials and Data API terms. [2] | Credentials remain server-side and the API adapter stays disabled until contract and secrets are present. | Not connected. |
| Hawk-Eye | Hawk-Eye publicly describes live, delayed, play-by-play, and summary feeds, but does not publish a baseball customer webhook/API contract on the referenced page. [3] | SKIP must not assume a signature header, payload shape, event identifier, or delivery protocol. | Contract required; not connected. |
| Rapsodo | The public baseball FAQ describes product/session behavior but does not provide an authorized team-feed integration contract on the referenced page. [4] | SKIP can prepare common pitch and batted-ball structures but must wait for the team’s actual export/feed specification. | Contract required; not connected. |
| BATS and club/MLB streams | No authorized feed specification has been supplied to SKIP. | No endpoint behavior, metric mapping, player match, or refresh frequency may be assumed. | Contract required; not connected. |

## Operating model

The selected model is a **live-feed-ready receiver**. It is not a promise of a permanent live connection. The first version provides a safe handoff point; actual vendor activation occurs only after a provider-specific adapter is reviewed.

| Stage | What SKIP will do | What it will not do |
|---|---|---|
| Provider registry | List approved future providers with expected transport and an explicit `not authorized` / `disabled` state. | Treat a public product page as permission or invent credentials. |
| Endpoint receipt | Verify the provider is enabled, verify the configured signature over the original request bytes, derive an idempotency key, and save the raw payload to object storage. | Parse an unverified body, log a secret, or store raw payload bytes in relational columns. |
| Receipt ledger | Store provider key, vendor event ID or content hash, contract/schema version, received time, source payload key, checksum, and processing status. | Present the receipt as a verified player metric. |
| Normalization queue boundary | Place accepted receipts in `pending` state for a provider adapter to normalize later. | Transform unknown vendor fields or auto-match people by name. |
| Metric layer | Store only validated, unit-bearing measurements tied to a source field and source event. | Turn tracking measurements into WAR, scouting grades, projections, or other derived claims without a separately documented model. |

## Implemented normalization boundary

The readiness foundation now includes a **provider-neutral normalizer**. It receives only a canonical envelope from a future, reviewed vendor adapter; it does not attempt to parse a raw TrackMan, BATS, Rapsodo, Hawk-Eye, or club payload itself. This distinction is intentional: each team’s contracted field map, metric definition, identifier rules, and quality flags must be reviewed before a provider-specific adapter can produce the canonical envelope.

| Guardrail | Implemented behavior |
|---|---|
| Approved field map | Every measurement source-field must match an approved metric family, metric key, and unit before any tracking record is written. |
| Unit/value validation | A measurement must have a documented non-empty unit and finite numeric value. Undocumented, duplicate, or mismatched fields are rejected. |
| Exact identity linkage | Participant links occur only when a supplied exact MLB identifier already resolves to `player_master`; all other participants remain explicitly unmatched. Names are never used for matching. |
| Repeat safety | Sessions, vendor events, and source fields use unique durable keys; repeat normalization will not duplicate a source-field measurement. |
| Receipt lineage | Every normalized session, participant, event, and measurement retains the accepted receipt reference. The source receipt changes to `normalized` only after the worker completes. |
| Interpretation boundary | The normalizer writes source observations only. It does not infer a scouting grade, projection, health conclusion, WAR figure, or missing field. |

## Provider-neutral record model

The future database model will preserve an audit trail from a displayed measurement back to the authenticated vendor message that supplied it.

| Record | Key fields | Purpose and guardrail |
|---|---|---|
| Provider integration | Provider key, transport type, contract version, authorization state, enabled state, signature profile, activation timestamps | An endpoint is inert until the integration is explicitly authorized and enabled. Secrets are referenced by environment-variable name only, never stored here. |
| Event receipt | Provider key, vendor event ID/content fingerprint, event type, observed/received times, source-payload key, SHA-256, processing status, rejection reason | The durable idempotency and audit boundary. Raw body lives in object storage, not the database. |
| Tracking session | Provider session ID, activity type, observed start/end, location label, contract version, source receipt | Represents a practice, bullpen, game, or other vendor-defined session without assuming its vocabulary. |
| Participant identity claim | Session participant ID, role, provider ID, optional existing `player_master` link, match method/status | An unknown participant remains unmatched. Only exact approved identifiers can link to MLB-backed master data. |
| Tracking event | Vendor event/play ID, session ID, event category, observed time, receipt reference | Holds one source event or play. The event must retain the vendor’s identifier and source payload reference. |
| Measurement observation | Event reference, metric family/key, numerical value, unit, vendor source-field name, quality state, observed time | Allows pitch, batted-ball, biomechanics, and workload values without confusing metrics that share a label but not definition or units. |

## Security and integrity rules

> **No authorization, no ingestion. No valid signature, no receipt. No exact identity, no player link. No documented metric definition, no displayed metric.**

The receiver will be mounted before generic JSON parsing so a future adapter can validate the provider’s signature against original request bytes. It will reject disabled providers before storage, use an idempotency key so retries do not create duplicate events, and store raw payloads in private object storage with only an object key and checksum in the relational ledger. The platform’s existing durable lease/caching policies remain separate from club-feed receipt handling.

No raw provider payload will be shown on the public dashboard. The Settings interface displays a **readiness-only** status so a user can distinguish available architecture from a live authorized integration.

## Team onboarding checklist

When a team is ready, the first implementation step is not “paste an API key.” The team must provide the following for the particular provider:

1. Written authorization and the named organization/data owner covered by it.
2. Current API, webhook, file-export, or stream documentation and the contract/schema version.
3. The exact transport: push endpoint, pull API, file drop, or a vendor-specific combination.
4. Authentication and signature details, including the header name, signing algorithm, replay/idempotency identifier, test environment, and IP/network requirements.
5. Metric definitions, units, coordinate-system conventions, quality flags, session/player identifier definitions, and allowed retention/use rules.
6. A limited non-production test feed or export approved by the team, followed by adapter-specific validation before production activation.

## References

[1] [TrackMan Baseball, “B1 App | Trackman Data Feeds: Live Play-by-Play.”](https://support.trackmanbaseball.com/hc/en-us/articles/5089771759003-B1-App-Trackman-Data-Feeds-Live-Play-by-Play)  
[2] [TrackMan Baseball, “Data | Data API Introduction.”](https://support.trackmanbaseball.com/hc/en-us/articles/5089419125403-Data-Data-API-Introduction)  
[3] [Hawk-Eye Innovations, “Data.”](https://www.hawkeyeinnovations.com/data)  
[4] [Rapsodo, “Baseball FAQ.”](https://rapsodo.com/pages/baseball-frequently-asked-questions-faq)
