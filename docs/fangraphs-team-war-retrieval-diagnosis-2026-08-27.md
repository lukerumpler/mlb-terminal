# FanGraphs Team WAR Retrieval Diagnosis — 2026-08-27

## Verified observations

| Observation | Evidence | Result |
|---|---|---|
| FanGraphs publishes a current Team WAR table | Rendered [FanGraphs Team WAR depth-charts page](https://www.fangraphs.com/depthcharts.aspx?position=Team) in the connected browser | The page includes a `Team / … / Bat / Pit / WAR` table. The Padres row lists Bat `4.2`, Pit `2.7`, and Team WAR `7.0`. |
| SKIP’s parser supports the observed table shape | Current `parseFanGraphsModelHtml()` maps headers to normalized keys and reads the `war` column from the matching team row | The parser logic is capable of parsing a regular HTML table shaped like the browser-visible source. |
| The production-style server request cannot obtain that table | Direct request from the sandbox with both SKIP’s declared user agent and a standard Chromium-style user agent | Both responses were HTTP `403`, contained the title `Just a moment...` and Cloudflare challenge markup, contained no `<table>` elements, and contained no Padres row. |
| The previous archive is not the canonical project state | The supplied ZIP’s relevant sources are dated 2026-08-22, while the active shared project has later source-integrity changes | The archive contains an older `WAR Proxy` UI path and a `teamWarMissReason` addition. The current canonical Team Overview tests explicitly require no `WAR Proxy` presentation. |

## Confirmed cause and boundary

The primary current failure is **not** the Team WAR table parser and is not established as a JavaScript/AJAX rendering problem. The direct server request receives a Cloudflare challenge before it can access the page table. Changing headers did not resolve the challenge. A connected browser can render the page after its browser context completes that challenge, but production SKIP must not reuse a user’s browser cookies, bypass anti-bot controls, or turn a browser session into a server data feed.

The official [FanGraphs Terms of Service](https://www.fangraphs.com/about/terms-of-service) reviewed on this date did not establish an automated server-access grant for the public Team WAR page. Public browser visibility is therefore not treated as permission to automate retrieval, cache the data, or bypass the provider’s protection. FanGraphs’ own [2026 service update](https://blogs.fangraphs.com/the-state-of-fangraphs-2026/) also describes its use of agreements with its data providers; it is not an authorization for downstream use by SKIP.

The appropriate short-term code improvement is source-transparent diagnostics that classify an upstream block distinctly from an `unparsed` table. It does not create a live Team WAR value and must keep sWAR unavailable until server-authorized source access succeeds. A durable live integration still requires a provider-authorized access path or explicit rights for automated retrieval and display.
