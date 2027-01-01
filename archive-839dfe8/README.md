# Archive filter review · #155 · 2027-01-01

[Main 839dfe837a5806d9c3c29048e6346132c31085f4](https://github.com/nelson-o/nelson-o.github.io/commit/839dfe837a5806d9c3c29048e6346132c31085f4), local production export after #329. No source changes. Each image shows the filter panel with keyboard focus on Series.

Run `bun install --frozen-lockfile`, `bun run build` and `PORT=4391 bun run preview`. In Chromium 147.0.7727.15 on Linux, open a fresh context per case, DPR 1, height 900 CSS px, matching system theme and localStorage `nelson-theme`. Open `/<locale>/posts/?section=ideas&topic=agents&series=agentic-delivery&year=2026`. Wait for open filters and document.fonts.ready. Focus the summary and press Tab three times. Capture the details element with reduced motion and animations disabled.

| Locale | Theme | 320 | 390 | 768 | 1280 |
| --- | --- | --- | --- | --- | --- |
| en | light | [320](en-light-320.png) | [390](en-light-390.png) | [768](en-light-768.png) | [1280](en-light-1280.png) |
| en | dark | [320](en-dark-320.png) | [390](en-dark-390.png) | [768](en-dark-768.png) | [1280](en-dark-1280.png) |
| zh-tw | light | [320](zh-tw-light-320.png) | [390](zh-tw-light-390.png) | [768](zh-tw-light-768.png) | [1280](zh-tw-light-1280.png) |
| zh-tw | dark | [320](zh-tw-dark-320.png) | [390](zh-tw-dark-390.png) | [768](zh-tw-dark-768.png) | [1280](zh-tw-dark-1280.png) |
| zh-cn | light | [320](zh-cn-light-320.png) | [390](zh-cn-light-390.png) | [768](zh-cn-light-768.png) | [1280](zh-cn-light-1280.png) |
| zh-cn | dark | [320](zh-cn-dark-320.png) | [390](zh-cn-dark-390.png) | [768](zh-cn-dark-768.png) | [1280](zh-cn-dark-1280.png) |
| ja | light | [320](ja-light-320.png) | [390](ja-light-390.png) | [768](ja-light-768.png) | [1280](ja-light-1280.png) |
| ja | dark | [320](ja-dark-320.png) | [390](ja-dark-390.png) | [768](ja-dark-768.png) | [1280](ja-dark-1280.png) |

All 32 reviewed panels show the blue focus ring and a separate summary with the selected names. Long select labels can show ellipses, including Japanese Series at the widest viewport. The native menu, screen reader speech and physical device behavior were outside this check.

## Interaction samples

Repeat under both motion preferences without disabling animations. From the summary press Tab then Shift+Tab. Record summary and the next five Tab stops. Check active identity, focus-visible, 2px solid outline, clearance to viewport and hit testing at center. Hover each select and Clear. Check the border changes to the accent. With Clear still focused press Enter and verify query removal, restored total and retained focus. The 64 runs passed these checks. No search-index request occurred. The JSON records computed colors, ratios, hit checks and results. Ratios use the panel behind text and the control surface composited over the panel where translucent. This does not evaluate native menus or the entire page.

[Observations](observations.json) · [PNG checksums](SHA256SUMS)
