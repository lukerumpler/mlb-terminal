# Project TODO

- [x] Complete the attached UI-audit review alongside current SKIP integration boundaries, runtime logs, request behavior, and build health.
- [x] Prioritize the highest-value compatible accessibility, design-system, reliability, and integration improvements from the audit.
- [x] Implement selected audit fixes and a configuration-compatible integration without fabricating baseball data or obscuring unavailable states.
- [x] Add regression coverage and validate integration success, provider failure, unavailable behavior, accessibility, and responsive UI states.
- [x] Run type checks, linting, supported full tests, production build, and desktop/mobile verification, then publish a live checkpoint.

- [x] Preserve all seven Overview headline metrics at the compact mobile breakpoint instead of hiding Playoff Odds and Team WAR.
- [x] Correct warm-palette secondary text contrast and raise the sub-8px status text to a readable minimum.
- [x] Replace Intelligence’s static labeled-as-projection tables with live MLB leader data and explicit loading/unavailable states.
- [x] Remove the fabricated named-player injury-risk claims and superseded hardcoded trade simulator.
- [x] Add regression coverage for the audit P0 fixes and live Intelligence leader integration.

- [x] Resolve the fallback-route full-suite regression with a regular-expression SPA fallback compatible with the running Express server.

- [x] Add rendered regression coverage for the Intelligence live-leader unavailable state.
- [x] Verify the live-leader Intelligence panels at desktop and compact mobile widths.
- [x] Document the actual regular-expression SPA fallback contract that supports the running Express version.
- [x] Save and publish the final validated audit-driven checkpoint.

- [x] Inventory all player, team, leader-table, trade, and report WAR displays and trace their current sources.
- [x] Select verified source paths for each WAR type and document any metric that must remain explicitly unavailable.
- [x] Integrate source-backed WAR values throughout supported SKIP views without replacing unavailable data with proxies or static examples.
- [x] Add regression coverage for available, unavailable, and source-failure WAR states across responsive views.
- [x] Run type checks, linting, supported full tests, production build, and desktop/mobile verification, then publish a live checkpoint.

- [x] Remove the calculated Team WAR proxy from all live WAR display paths so only source-backed Team WAR or explicit unavailability is shown.

- [x] Update Team WAR regressions to require verified values or explicit unavailability rather than a calculated proxy.
- [x] Preserve provider-free Overview test rendering after the concurrent ballpark-weather query integration.

- [x] Scope prospect and historical WAR labels to their supported datasets or show explicit unavailability rather than implying live current-season WAR.
- [x] Document the remaining public-provider access limitation and future-ready integration boundary without requesting a paid service.

- [x] Update the historical net WAR sorting regression for the explicit fixed-dataset label.
- [x] Diagnose and resolve the concurrent Scouting Notes interaction timeout before final WAR integrity validation.

- [x] Repair the Scouting Notes tRPC module import so the page can load in the routed app and direct regression suite.

- [x] Normalize the shared authentication hook’s tRPC import path so provider-backed pages resolve in production and tests.

- [x] Keep the direct Scouting Notes persistence regression local-first by stubbing authentication and sync outside the application provider tree.

- [x] Reconcile the roster-insights interaction selector with the current Team Overview workspace navigation.
- [x] Reconcile the playoff-odds source-contract assertion with the verified-only Team WAR explanatory copy.

- [x] Save and publish the validated WAR source-integrity update as a live checkpoint.

- [x] Audit current player and team WAR source records for compatible same-season dual-source coverage.
- [x] Define the blended-WAR identity matching, calculation, provenance, single-source fallback, and unavailable-state contract.
- [x] Implement blended WAR displays only where two verified source values are available for the same player or team season.
- [x] Add regression coverage for dual-source averages, zero values, single-source fallback, source disagreement, and unavailable states.
- [x] Run type checks, linting, supported full tests, production build, desktop/mobile verification, and publish a live checkpoint.

- [x] Correct the Player Profile blended-WAR season fallback so it uses the existing imported season constant and cannot break profile rendering.

- [x] Scope current blended-WAR support to the shared resolution contract until an actual second same-season team source is integrated.
- [x] Add regression coverage proving Team Overview remains single-source or unavailable without a populated second verified Team WAR record.
- [x] Save and publish the validated blended-WAR contract update as a live checkpoint.

- [x] Add explicit user-facing Team WAR scope copy stating that the current live display is single-source FanGraphs or unavailable until a second verified same-season feed is connected.
- [x] Add runtime coverage proving Team Overview stays single-source without a second record and blends only two distinct same-season provider records.
- [x] Save and publish the fully scoped and runtime-validated blended-WAR update as a live checkpoint.

- [x] Align the WAR source-contract test with the extracted runtime Team Overview resolver.

- [x] Replace the external production health probe with a protocol-independent configured-origin test and deterministic cache-health CORS handler coverage.
- [x] Add a non-skipped automated assertion for the cache-health endpoint's Access-Control-Allow-Origin and Vary behavior in a reproducible test environment.

- [x] Reconcile the Roster insights interaction selector with the current app navigation after the final full-suite regression.

- [x] Add a compact accessible sWAR source-detail drawer to the supported WAR displays.
- [x] Show every verified blend input, source label, exact same-season calculation, and truthful single-source or unavailable explanation.
- [x] Add a mobile-width Team Overview interaction test proving the visible sWAR trigger opens the drawer and retains the calculation, verified inputs, and close control.
- [x] Re-run the supported suite and save the final validated sWAR drawer checkpoint after true responsive trigger coverage is added.

- [x] Update the Team Overview retry interaction assertion to use the new sWAR metric label.

- [x] Define and document a material sWAR source-disagreement threshold using only verified exact-season inputs.
- [x] Add a compact disagreement indicator to the sWAR drawer only when the verified input spread meets that threshold.
- [x] Add regression coverage for material, immaterial, single-source, unavailable, and mobile drawer disagreement states, then validate and publish.

- [x] Review the supplied WAR methodology specification against current verified player and team source coverage.
- [x] Add only source-transparent methodology and comparison enhancements that do not claim proprietary formulas or fabricate component data.
- [x] Add regression coverage, validate responsive behavior, and publish the compatible WAR methodology enhancement.

- [x] Reconcile the Knowledge WAR Methodology regression with the existing accessible Panel title markup.

- [x] Move verified exact-season sWAR blending, single-source fallback, unavailable handling, and material-disagreement calculation into a backend contract.
- [x] Update supported client sWAR displays to consume the backend calculation without accepting client-computed proxies.
- [x] Add backend, client-contract, and responsive regression coverage; validate and publish the backend sWAR calculation update.

- [x] Reconcile legacy Team Overview fixture and source-integrity assertions with the backend-owned sWAR payload boundary.

- [x] Reconcile Player Profile sWAR coverage-gap and race-condition expectations with the backend-owned sWAR payload boundary.
- [x] Prevent unavailable backend sWAR values from coercing to a displayed zero in Player Profile.

- [x] Trace and explain the current Team Overview sWAR unavailable state from provider response through the backend contract.
- [x] Research and integrate a compliant independent, verified same-season team-WAR source if one is technically and policy-accessible.
- [x] Add source-pairing, unavailable-state, and live-blend regression coverage; validate and publish the Team Overview sWAR update or document the external blocker.

- [x] Prevent null legacy Team WAR cache values from being coerced to a backend single-source sWAR zero.

- [x] Load the lightweight Team WAR provider status for the Overview headline without waiting for the deferred Performance workspace.

- [x] Reconcile Team Overview local-fallback expectations with the intentional initial lightweight sWAR provider request.

- [x] Reconcile compact-navigation tests with the intentional initial lightweight sWAR provider request while retaining deferred aggregate work.

- [x] Add an explicitly synthetic, test-only backend Team WAR fixture provider behind a test-only gate.
- [x] Exercise the server-owned Team sWAR blend using synthetic FanGraphs and independent provider inputs without exposing the fixture in production responses.
- [x] Add production-exclusion and source-label regressions, validate, and publish the test-only blending harness.

- [x] Align the test-only Team WAR fixture with the supplied normalized `value/source/timestamp/freshness/coverage/methodology` backend data envelope.
- [x] Confirm the fixture remains isolated from production routes, caches, and normalized live Team Overview responses.

- [x] Reconcile or document the concurrent App-shell static-contract test failures that block full-suite validation of this release.

- [ ] Verify a commercially licensed independent Team WAR provider, its permitted use, exact-season Team WAR field, and current integration access.
- [ ] Obtain the selected provider's API credential and confirm the required license tier permits SKIP dashboard display and caching.
- [ ] Implement the server-side normalized Team WAR adapter and source-transparent backend sWAR integration without exposing provider credentials to the browser.
- [ ] Add licensed-provider success, failure, season-match, cache, and Team Overview regressions; validate and publish the live integration.

- [x] Compare the supplied live FanGraphs evidence and reference archive with the canonical shared Team WAR implementation without importing unverified archive changes.
- [x] Capture the current server-side FanGraphs retrieval response and distinguish no-table, no-team-row, blocked-response, or stale-cache failure modes.
- [x] Implement the smallest evidence-backed FanGraphs Team WAR retrieval repair while retaining source labels, exact-season checks, and explicit unavailable fallback.
- [x] Add regression coverage for the confirmed live table shape and production failure diagnostics, validate the real Team Overview result, and publish the repair.

- [x] Inventory all current FanGraphs network retrieval paths, their API routes, caches, and affected Team Overview or Player Profile displays.
- [x] Hard-disable unapproved FanGraphs retrieval without using browser cookies, header workarounds, proxies, or alternate access-control evasion.
- [x] Preserve explicit provider-blocked or unavailable UI states and remove any stale FanGraphs snapshot that could be presented as fresh verified data.
- [x] Add no-network regressions for each retired FanGraphs retrieval path, validate affected screens, document the remaining licensing requirement, and publish the remediation.

- [x] Verify whether the supplied `fangraphs-player-advanced` path exists in the canonical project and distinguish it from current player advanced-data providers.
- [x] Preserve the pre-existing FanGraphs Team model retrieval boundary pending the user’s explicit product decision; do not bypass protection or present a proxy.
- [x] Request an explicit decision before changing the separate Baseball-Reference player advanced-data route, because it is not the FanGraphs path identified in the supplied proposal.
- [x] Ask the user whether to retain, disable, or separately review the Baseball-Reference player advanced-data route before changing its source behavior.

- [x] Inventory the Baseball-Reference player advanced-data request, cache, normalized output, and UI consumers.
- [x] Review Baseball-Reference’s official terms and any authorized commercial data-access path relevant to server retrieval, display, and caching.
- [x] Compare the canonical route with the documented permitted-use boundary without altering existing data behavior prematurely.
- [x] Implement and test only the evidence-supported source-compliance remediation, then validate affected screens and publish.

- [x] Remove the Baseball-Reference server request and cached client fallback from Player Profile loading while keeping sWAR and wRC+ metric slots visibly unavailable.
- [x] Change affected Player Profile provenance and coverage copy to state that an authorized advanced-stat source is not connected.
- [x] Rebuild the SKIP data source matrix around coverage, technical ingestion, authority, and authorization/usage status; classify API Evangelist as discovery documentation only.
- [x] Verify the matrix’s source claims against official provider documentation and distinguish public technical access from production authorization.
- [x] Save a checkpoint and publish the validated Baseball-Reference source-compliance remediation after the completed full-suite and visual checks.

- [x] Review Sportradar’s official baseball overview and seasonal/team statistics schema for a provider-authorized exact-season Team WAR field.
- [x] Verify required Sportradar license access and whether a corresponding SKIP credential or connector is already configured.
- [x] Document whether Sportradar can replace the blocked Team WAR retrieval path and define the compliant integration prerequisite.

- [x] Review `coperyan/statcast-api` for its actual upstream access method, maintenance posture, license, and production suitability.
- [x] Verify whether the repository returns an independent exact-season Team WAR metric or only Statcast event and batted-ball data.
- [x] Document whether the repository can contribute to the authorized Team WAR solution without replacing source-provider licensing requirements.

- [x] Inspect the six supplied Statcast, MLB API, scraper-wrapper, and marketplace resources for actual upstream calls, licensing, maintenance, and stated use constraints.
- [x] Verify the relevant official MLB and Baseball Savant terms so tool or repository licenses are not mistaken for data-use authorization.
- [x] Classify each resource as production-eligible, conditional on written authorization, research-only, or not suitable for SKIP’s backend-first architecture.
- [x] Publish the evidence-led assessment and update the source matrix without integrating an unapproved scraper or bypass mechanism.

- [x] Review the supplied WAR methodology, the retired Team WAR proxy, and current server sWAR contract to identify which inputs are actually available and authorized.
- [x] Define a non-deceptive backend-derived metric contract that does not relabel an estimate or standings proxy as verified source-transparent sWAR.
- [x] Implement the approved backend calculation only if a documented input basis and distinct metric label are available; otherwise preserve explicit sWAR unavailability.
- [x] Add server, client-boundary, null-safety, provenance, and Team Overview regression coverage for the approved WAR-related output, then validate and publish.

- [x] Define a reusable backend consensus gate that accepts only authorized, equivalent, exact-season metric records and reports agreement without claiming a 95% accuracy guarantee.
- [x] Require at least 65% eligible-source agreement for a consensus output, retain every source input and rejected-record reason, and prevent incompatible metric families from blending.
- [x] Keep source-transparent sWAR restricted to provider WAR inputs; label any future calculated metric as model-derived and expose its separate provenance and confidence state.

- [x] Save and publish the completed FanGraphs production-retirement remediation after verifying the final tracked state.

- [x] Add explicit client-boundary and Team Overview regression coverage proving an unexposed consensus or derived record cannot be displayed as sWAR, then publish the server-only boundary.

- [x] Review the newly supplied attachment; it is a UI and formatting audit, not Team WAR provider documentation, so it does not change the authorized sWAR-source requirement.

- [x] Compare the supplied UI audit with the current token, status, overlay, and control implementations; select only non-duplicative, low-risk consolidation targets.
- [x] Create named shared z-index and interaction tokens that preserve the warm SKIP visual language and respect reduced-motion preferences.
- [x] Migrate the highest-impact overlays, chart tooltips, and shared control states to the new tokens without changing data-card hover behavior or metric semantics.
- [x] Add regression coverage, complete desktop and mobile visual review, run the full quality gate, and publish the design-system refinement.

- [x] Add interface-layer token tests, complete 1280px and 375px Overview review, and pass the full test, type, formatting, lint, and production-build gate.

- [x] Verify the pre-launch checklist’s type, spacing, sidebar, radius, Team WAR, and tablet-layout claims against the current SKIP implementation.
- [x] Inspect the cited Low Data Mode, team-logo, leader-fetch, and Overview refresh paths for real bandwidth or cache gaps without adding any new source calls.
- [x] Document a verified launch-readiness assessment with a ranked, safely scoped implementation order for the next release.

- [x] Inspect the four concurrent authorized-feed TypeScript import errors, identify whether the shared branch is internally incomplete or needs a non-destructive compatibility repair, and report the launch impact without replacing the provider design.
