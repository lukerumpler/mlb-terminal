# Mobile Visual Regression Checks

SKIP now has two complementary checks for the most important phone-sized workspace shells: a browser-driven screenshot comparison and fast layout assertions. The suite uses a **375 × 812** touch-capable viewport, reduced motion, light theme, and intentionally unavailable provider responses. This is deliberate: it tests the application’s source-aware loading and unavailable-state layout without treating changing baseball statistics, timestamps, or provider availability as a design regression.

| Workspace              | Screenshot state                                                          | Fast assertions                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Overview               | Initial team workspace with live providers intentionally unavailable      | No horizontal overflow; menu, quick workspace rail, and bottom navigation remain usable                                      |
| Players                | Player search landing state with live providers intentionally unavailable | Same mobile shell checks; search remains visible                                                                             |
| Intelligence           | Intelligence landing state with live providers intentionally unavailable  | Same mobile shell checks; provenance panel remains visible                                                                   |
| Settings               | Preferences workspace with live providers intentionally unavailable       | Same mobile shell checks; default-team control remains visible                                                               |
| Player Profile fixture | Existing isolated, explicitly non-live preview page                       | No horizontal overflow; menu and quick workspace rail remain usable; live ticker/bottom navigation stay intentionally absent |

Run the comparison with the development service running:

```bash
pnpm test:mobile-visual
```

The normal command downloads the approved baseline images from permanent project storage and fails if a screenshot changes by more than **1,200 pixels**. At this 375 × 812 viewport, that is approximately **0.3940%** of the image. The allowance absorbs browser text anti-aliasing and minor rendering variation, while remaining small enough to flag meaningful visual shifts. A failure writes a difference image under `/tmp/` for inspection; it never adds images to the source repository.

## Initial Baseline Review

The initial 375 × 812 review confirmed that all five workspace shells render without clipping the top bar, primary content, workspace rail, source-aware status copy, or bottom navigation where that navigation is expected. The quick workspace rail is intentionally horizontally scrollable on a narrow screen; its partially visible final chip is therefore an affordance, not an overflow defect. Provider-dependent areas display loading or unavailable states rather than retained live values, and the isolated Player Profile preview explicitly identifies its fixture status.

When an intentional mobile redesign is approved, record candidate images instead:

```bash
pnpm test:mobile-visual:record
```

This writes five candidate images outside the repository at `/home/ubuntu/webdev-static-assets/skip-mobile-visual-baselines/`. Review them at the fixed phone size, upload only approved replacements to permanent project storage, and update the corresponding `baselineUrl` in `test/helpers/mobileVisualConfig.js`. Then rerun the normal comparison and the regular test suite. Do not accept a changed baseline merely because live statistics, a provider response, or a timestamp changed; those inputs are intentionally disabled by this suite.

The normal `pnpm test` command includes `test/mobile-layout-render.test.jsx`, which directly renders the 375-pixel phone shell in an offline provider state. It verifies the menu, quick workspace rail, five-item bottom navigation, Talent navigation, no lazy-load fallback, and the separate non-live Player Profile preview. The browser screenshot comparison is opt-in so it does not make every developer test cycle launch Chromium. Before a release that changes the mobile shell, run both `pnpm test` and `pnpm test:mobile-visual` alongside the standard type, formatting, and build checks.
