# SKIP Baseball Intelligence Terminal — Next-Step Plan

**Prepared by:** Manus AI  
**Date:** 2026-09-03  
**Scope:** Review of `mlb-terminal-ui-batch-2.bundle` and `new-conversation-handoff.md` against the restored managed mainline.

## Assessment

The supplied bundle is a complete, verified Git bundle containing `feat/ui-batch-1` at `c003428`, based on bundled main `e16fa8b`. Its UI branch contains eleven commits through 2026-09-03 and changes 56 files relative to its bundled main. It is a mature UI feature lineage, not a small patch: it includes sidebar and terminology changes, pitch-chart v2, Workshop View controls, Team WAR hero emphasis, League Team WAR presentation, transport-error hardening, Lahman support, and a broad set of regressions and documentation.

The bundle was reviewed without checking it out or applying it to the managed project. The restored managed mainline is a separate, newer lineage with reliability, source-registry, Low Data Mode, provider-readiness, and component-extraction work. The safe approach is selective comparison and verification rather than a wholesale branch replacement.

The handoff explicitly identifies two product decisions that should not be silently implemented. First, Intel Feed and Intelligence have different purposes: Intel Feed currently answers “what is happening?” while Intelligence answers “what does it mean?” Second, a Team WAR rank or percentile requires either a verified 30-team data collection strategy or a grounded methodology; the interface must not invent thresholds or rank unavailable data.

## Priority sequence

| Priority | Work | Reason and completion gate |
| --- | --- | --- |
| P0 | Establish a green current-main baseline | Run formatting, TypeScript, production build, full tests, and current responsive checks before importing more UI work. The preceding reconciliation exposed a missing `getDivisionalWarFill` export and an asynchronous `window` teardown error; verify whether the restored mainline still has either issue and fix only confirmed defects. |
| P1 | Decide the Intel/Intelligence information architecture | Recommended default: Intel Feed is source-backed current events, transactions, and news with freshness badges; Intelligence is the analytical workspace for comparisons, metrics, explanations, and team/player decisions. Search should be the cross-workspace entry point, not a third competing feed. No route rename should occur until this decision is accepted. |
| P2 | Complete responsive and Low Data QA | Test 375×812, 768×1024, 1024×768, and 1440px or wider. Check sidebar width, ticker clipping, touch scrolling, navigation, TeamLogo loading, Operations refresh behavior, Settings, and the player-profile preview. Preserve explicit request budgets, no new polling, source-aware unavailable states, and deferred bundles. |
| P3 | Rebuild Players Quick Access | Add a compact Recent + Most Searched module after the search and information architecture decisions. Keep search history bounded and local, exclude inactive players, avoid sending unnecessary requests, and deep-link names to verified player profiles. |
| P4 | Expand League comparison columns | Add fixed Offense, Pitching, and Defense columns beside Team WAR only where the displayed rows have verified, season-matched values. Missing values remain unavailable; the existing selectable comparison controls should not be removed until the fixed-column layout is validated on mobile. |
| P5 | Add post-game scouting report generation | Connect the existing pitch-chart notes, grades, sequence, catcher/pitcher view, and target-zone information to a shareable report that links back to the relevant Player Profile. Label the report as generated from the selected game/session and show missing evidence instead of filling gaps. |
| P6 | Revisit Team WAR rank or percentile | Do this only after a provider and refresh-cadence decision. Preferred safe path: an authorized, season-matched 30-team response with explicit source and timestamp. Until then, show Team WAR value and verified comparison context without a fabricated rank or percentile. |

## Verification checklist before each release

The implementation must pass the focused feature tests, formatting, TypeScript, production build, and full Vitest suite. Responsive screenshots should be reviewed at all four target widths, with the fixed 375px mobile visual gate run twice for determinism. Source contracts must remain fail-closed: authorization-required, disabled, stale, reference-snapshot, source-gap, and unavailable states cannot be relabeled as live or verified. Low Data Mode must pause nonessential automatic requests and must not add polling or background collectors. The final change set should pass `git diff --check`, have a clean upstream relationship, and be saved through the managed checkpoint workflow.

## First decision requested

Choose whether to accept the recommended Intel/Intelligence model in P1. If accepted, implementation should begin with a small navigation/content contract and tests before visual redesign. If the priority is immediate coding without an information-architecture decision, start with P0 baseline repair followed by P2 responsive QA instead; do not begin the Quick Access or tab redesign until the Intel distinction is settled.
