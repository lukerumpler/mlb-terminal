# SKIP Pre-Launch Checklist Assessment — 2026-08-28

## Executive Assessment

The supplied checklist is directionally strong. A synchronized code review and visual review at **768 × 1024**, **1024 × 768**, and **1280 × 720** confirm that SKIP is functional at the tested widths, but it does **not yet have a dedicated tablet treatment** between compact mobile and the desktop shell. The most valuable pre-launch work is therefore a narrow tablet-and-low-data release, not a broad visual rewrite.

The concurrent authorized-feed branch briefly reported four missing database imports during the shared fast-forward. A subsequent source inspection and `pnpm check` confirmed the exports and imports now match; TypeScript is currently clean. That transient synchronization state is **not** a current release blocker.

## Verified Checklist Findings

| Checklist area | Current evidence | Assessment | Recommendation |
| --- | --- | --- | --- |
| Tablet breakpoint | `App.jsx` only switches compact navigation at `max-width: 720px`. The 768px portrait preview keeps the 196px desktop rail and wraps `Operations` to a second line. | **Confirmed launch risk.** Usable, but not intentionally tablet-designed. | Add a 768–1023px tier: modestly narrow the rail, stabilize workspace tabs, relax dense grid columns, and test 768×1024 plus 1024×768. |
| Team WAR metric cell | Current 1024px and 1280px previews show the full Team WAR/sWAR cell with no right-edge clipping. | **Guard holds at tested widths.** | Retain a regression for both widths while tablet work proceeds. |
| Low Data Mode: Overview polling | The Operations/Petco interval is fixed at 60 seconds in `OverviewPage.jsx` and does not read `lowDataMode`. | **Confirmed gap.** | Scale or suppress this background refresh when Low Data Mode is enabled, while preserving a manual refresh path and visible freshness state. |
| Low Data Mode: team logos | `TeamLogo.jsx` always emits an MLB Static SVG image and has no low-data condition. | **Confirmed gap.** | In Low Data Mode, show the existing textual badge fallback rather than request a logo image. Do not invent a logo or alter team identity data. |
| Team-logo caching | The component has no explicit application cache. Browsers may cache the stable image URL, but that is browser behavior rather than a SKIP guarantee. | **Partially addressed only by browser cache.** | Prioritize low-data suppression first. Evaluate an application-level solution only if network tracing shows repeated revalidation is material; do not store image bytes in application data. |
| Leader requests | `getAllLeaders()` has no helper-level memo. Its two exact MLB requests pass through a shared 20-second cache and in-flight de-duplication layer. | **Partially mitigated.** Simultaneous calls collapse; later page visits can fetch again. | Add a focused request-trace test before deciding whether a longer leader-specific cache is worth its freshness trade-off. |
| Shared type, spacing, and radius scales | Current shared exports include colors, layout grid, layer, and motion tokens, but no `TYPE`, `SPACE`, or radius scale. Inline component values remain common. | **Confirmed consistency opportunity, not a launch blocker.** | Add scales incrementally through common components after tablet and low-data work; do not globally replace every inline value in one release. |
| Sidebar density and hero-to-metric space | The desktop rail remains fixed at 196px. At 1280px, the headline and metric strip are readable, but the layout has room for a measured tightening pass. | **Valid refinement.** | Include a small rail-width reduction and headline-spacing review in the tablet/layout release, retaining full labels. |
| Touch cues and targets | Mobile is compact; tablet remains in desktop treatment. The current visual check alone cannot establish all 44px target sizes. | **Needs component-level verification.** | Audit controls in the new tablet tier and add tests for critical navigation/action hit areas. |
| Chart weight in Low Data Mode | The checklist correctly identifies a potential performance question, but current evidence does not quantify whether chart bundles or animation are the dominant mobile cost. | **Not yet proven.** | Run a bundle and network measurement before replacing interactive charts with static summaries. |

## Source-Integrity Status

At all tested widths, Team WAR and sWAR remain explicitly unavailable because an authorized exact-season Team WAR provider is not connected. No Pythagorean estimate, stale FanGraphs result, inferred total, or consensus-shaped record appears as sWAR. The launch recommendations above do not require any new baseball-data provider or source call.

## Recommended Release Order

1. **Tablet release:** Add the 768–1023px layout tier, preserve all headline metrics, stabilize the workspace rail, and verify the two iPad orientations.
2. **Low Data Mode release:** Gate the Overview refresh and TeamLogo image path; add request-level regression coverage for both.
3. **Density release:** Introduce shared type, spacing, and radius tokens in common components; tighten the sidebar and headline transition without truncating labels.
4. **Measured performance release:** Use bundle/network evidence to decide whether low-data chart substitution or a longer leader cache is justified.

## Deferred Dependency

Live sWAR remains a separate commercial/source-authorization dependency. It requires a provider whose license explicitly permits dashboard display and caching of exact-season Team WAR, followed by a secure server-only credential integration.
