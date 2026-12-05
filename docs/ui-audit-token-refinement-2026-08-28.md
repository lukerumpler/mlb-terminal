# UI Audit Token Refinement — 2026-08-28

## Scope

This targeted refinement applies the supplied UI audit’s lowest-risk consolidation recommendation: a named stacking-order scale and motion rules for actual button controls. It deliberately does **not** alter baseball data, source provenance, sWAR availability, or the existing prohibition on data-card hover mechanics.

## Implemented Rules

| Concern | Shared rule | Applied outcome |
| --- | --- | --- |
| Overlay order | `Z_INDEX` export and matching `--skip-z-*` CSS custom properties | Modal, drawer, command palette, popover, mobile chrome, and chart layers now have named meanings. |
| Chart tooltips | `WARM_TOOLTIP` owns the documented high Recharts layer | Chart wrappers no longer repeat the `9999` literal. |
| Button feedback | A 160 ms transform/box-shadow transition behind a hover-capable, reduced-motion-safe media query | Standard buttons have lightweight hover/press feedback; generic data cards are not selected. |
| Motion preference | `prefers-reduced-motion: reduce` removes the shared control transition | Users who request less motion do not receive the new effect. |

## Visual Review

The desktop Overview at **1280 × 720** remains compact and data-first: the command header, metric strip, source note, workspace rail, executive summary, and detail cards have no layout shift or visual overlap. The explicit sWAR unavailable status remains intact.

The mobile Overview at **375 × 812** retains readable navigation, team identity, action controls, headline metrics, source explanation, and the compact briefing switcher. The shared hover treatment is intentionally inactive on touch-only interaction and no data cards gained a general hover motion rule.

## Guardrails

The new token scale is additive. It does not claim that every historical layer value has been migrated, and it leaves component-specific layout layers alone where they are not overlays. Future refactors should use the named values instead of introducing new raw overlay stack numbers.
