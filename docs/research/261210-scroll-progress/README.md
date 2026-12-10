# Round 1 · Scroll-linked reading progress

From the repository root on Debian 13 x86-64, install the locked dependencies and provide the Chromium binary used for the run. The script checks the browser version, launches it headless and uses a fresh browser context for every trial. No website or remote assets are required during measurement.

```sh
bun install --frozen-lockfile
CHROMIUM=/usr/bin/chromium node docs/research/261210-scroll-progress/bench.mjs > /tmp/scroll-progress.json
```

Reference run: Chromium 151.0.7922.173, Node 24.19.0, Playwright 1.59.1, one shared Linux host with a four-CPU quota. The HTML fixture has an 800 × 600 viewport, DPR 1 and a 7,200 CSS px scroll range. It fixes layout intentionally; a production fallback needs to refresh its range when content or viewport size changes.

Each row in results.json records one run in execution order. Before the gesture, settled widths at offsets 0/1800/3600/5400/7200/0 must equal 0/200/400/600/800/0 within 1 CSS px. The browser receives a CDP mouse-source gesture for 2,400 px at a requested 1,600 px/s. Both implementations must finish within 2 scroll px and 1 bar px of their respective targets. A separate observer measures successive main-thread rAF timestamp gaps during the gesture. p95 uses the nearest rank within each run, followed by the median across six runs. Writes count fallback style assignments during that window, excluding setup and final settling. The browser may still do animation work when that counter is zero. busyMs and tasks record actual synthetic timer work. wallMs includes driver handoff and is not input latency.

Inspect the per-run samples before interpreting the summary. This test cannot measure presented frames, mid-scroll visual lag, GPU residency or field responsiveness. Absolute timings depend on host scheduling. No browser other than the recorded Chromium build was benchmarked.
