# Remove the large tee

A deterministic browser exercise for a verification agent. The fictional shop is an in-memory
document with synchronous DOM updates. No site build, network requests, storage or accounts
are needed after installing the tools. This measures test rules and records no model trials.

## Replay

From the repository root, with Bun 1.3.2 and Node 24.22.2 on Linux x64:

```sh
bun ci
node node_modules/playwright/cli.js install --only-shell chromium
node docs/research/261223-checkout-button/run.mjs > /tmp/cart.csv
diff -u docs/research/261223-checkout-button/samples.csv /tmp/cart.csv
```

Pass an empty local directory path after `run.mjs` to save round one's mouse captures.
The script prints the environment, first round and aggregate error counts to stderr.
Check its exit status. A disagreement with the independent labels on the final rule
fails the run after emitting the observations. Investigate differences before reusing results.

Recorded on December 23, 2026 (Taipei) with Debian 13 x64, Liberation Sans, Playwright
1.59.1 and its headless Chromium 147.0.7727.15, 390 × 600 CSS pixels, scale 1, desktop
mouse and keyboard, en-US, light theme, reduced motion. Pixel counts depend on the renderer
and installed fonts. All screenshot comparisons use the same browser launch.

## Contract before measurement

The shopper starts with size S and size L. Removing L must leave only the visible S line,
with the expected ID and label and a count of one. The target must receive one trusted
click via each of three routes. The two acceptable variants are named in the runner,
independently of the injected handler and its output. The badge color is unconstrained.

Each of seven rounds rotates the starting variant by one. Within each variant the first
input rotates too. Each path gets a fresh browser context. For the mouse path, send a
coordinate click at the button center if present. For the keyboard, use Tab until the
button or the sizing link, then Enter or Space only on the intended button. No forced
focus, scripted DOM click, touch emulation or retries. No target means no activation.

The unit of scoring is a variant in one round. Require all three paths unless explicitly
testing mouse alone. These are repeated controls, not independent samples of real sites.
A false pass accepts a broken variant. A false fail rejects a permitted one.

| Variant | Expected | Before pixels | DOM | Click | Click + count | After pixels | Mouse exact | All exact |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| normal | pass | pass | pass | pass | pass | pass | pass | pass |
| tint, allowed recolor | pass | fail | pass | pass | pass | fail | pass | pass |
| missing L button | fail | fail | fail | fail | fail | fail | fail | fail |
| glass, transparent shield | fail | pass | pass | fail | fail | fail | fail | fail |
| skip, L outside Tab order | fail | pass | pass | fail | fail | fail | pass | fail |
| inert, handler returns | fail | pass | pass | pass | fail | fail | fail | fail |
| wrong, removes first line | fail | pass | pass | pass | pass | fail | fail | fail |
| False passes / 35 | | 28 | 28 | 14 | 7 | 0 | 7 | 0 |
| False fails / 14 | | 7 | 0 | 0 | 0 | 7 | 0 | 0 |

All seven rounds agreed. Read [samples.csv](samples.csv) in execution order.

- `pre` and `post` count viewport pixels with at least one unequal decoded RGBA channel.
  Zero passes. References are static renders of S+L and S alone from the normal template,
  never a candidate's click result. Post captures preserve the resulting focus state.
- `dom` requires one visible, enabled button named Remove tee L. `focus` records Tab stops
  (A is the sizing link). `clicks` records trusted click targets in the capture phase.
- `count` is the output text. `remaining` pairs each line ID with its displayed label.
  `exact` requires the intended click, count, surviving identity, text and visibility.
  `mouseOnly` scores only this predicate on the mouse path.
- A row records immediate client state. The test cannot establish a persisted order,
  complete accessibility, visual design quality or behavior in another browser.
