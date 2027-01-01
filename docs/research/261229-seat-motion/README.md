# Did seat B7 stay put?

This is a local, fictional seat finder. Open `seats.html#late` and press **Find my seat** with reduced motion enabled. B7 should get an outline and the page should report “Your seat is B7”. Under this fixture's policy the button may change the seat's color but must leave its top edge within 0.5 CSS px of the pre-click position during the observation. That tolerance belongs to this test.

## Replay

Recorded December 29, 2026, Taipei. Debian 13 x86-64, Bun 1.3.2, Node 24.19.0, Python 3.12.14, Playwright 1.59.1 and its headless Chromium 147.0.7727.15. From the repository root with browser system libraries available:

```sh
bun install --frozen-lockfile
node node_modules/playwright/cli.js install chromium --only-shell
cd docs/research/261229-seat-motion
python3 audit.py first.jsonl
python3 audit.py replay.jsonl
node run.mjs > /tmp/seat-trace.jsonl
python3 audit.py /tmp/seat-trace.jsonl
```

The two recordings are separate browser launches. Each has five rounds of 15 fresh desktop contexts, 390 × 640 at 1×, en-US, service workers blocked. The driver interleaves visits by stepping seven places modulo 15 and advancing the start by four each round. The local file needs no server, account, external resource, screenshot animation suppression or timer mock.

## Expected behavior by construction

The audit assigns expected outcomes from the planned fault and the input sequence, without inspecting the fixture's implementation classes. Each row gets both preference paths. In startup the browser requests reduction from navigation. In switch the driver changes no-preference to reduce after load, waits for the query to match, then clicks. The separate normal control clicks **still** without requesting reduction and must observe a 32 px lift and return.

| Fragment | Startup | Switch | Implementation |
| --- | --- | --- | --- |
| still | pass | pass | Outline and message |
| tint | pass | pass | Also changes background color over 300 ms |
| seat | fail | fail | CSS lift on B7 |
| wrapper | fail | fail | CSS lift on its parent |
| script | fail | fail | Script writes the transform each frame |
| late | fail | fail | Same script scheduled after 400 ms |
| cached | pass | fail | Uses the load-time choice for a CSS lift |

## Reading the traces

A capture listener samples the initial top edge before the page's click handler. Each following row records elapsed milliseconds since the click (0.1 ms precision), B7's viewport top (0.001 CSS px precision), its computed animation name and the length of the document animation list. Stop at the first callback at or after 900 ms. All checks require the trusted click, final message, gold fill and B7 alone outlined. The short check uses samples at or before 300 ms. Both animation checks use every sample.

Missing visits, wrong preferences, bad selection, failed positive controls, or missing endpoints invalidate the comparison. Sample gaps over 50 ms, including the first interval from the click, make that whole visit inconclusive for every method. The initial pilot audit was written to stop at the first such gap. Both recordings are retained in full. To report the coverage loss the final audit lists each inconclusive visit separately, scores only the identical remaining subset across methods and requires at least two usable repetitions per condition. The lifts have a roughly 100 ms plateau. The audit also requires the expected 32 px excursion in every planted motion case, within 0.01 px, and less than 0.01 px drift in stationary controls. A different outcome deserves inspection, never a silent rerun to get a preferred score.

These are browser geometry readings at callbacks, not a recording of pixels displayed. They cannot rule out motion between callbacks, after the window, in another axis or inside a fixed-size canvas. The static fixture doesn't scroll. Don't apply the viewport coordinate test blindly to a scrolling page.

## Observations

The first run scored 42 faulty and 23 healthy reduced-motion visits. The replay scored 43 and 25. Five and two respectively were inconclusive. All ten normal controls worked. The two columns give false passes / false failures on scored visits only.

| Check | First | Replay |
| --- | --- | --- |
| Preference and correct result | 42 / 0 | 43 / 0 |
| Final position | 42 / 0 | 43 / 0 |
| No CSS animation name on B7 | 28 / 9 | 28 / 10 |
| Empty document animation list | 18 / 9 | 18 / 10 |
| Position through 300 ms | 9 / 0 | 9 / 0 |
| Position through the full window | 0 / 0 | 0 / 0 |

The excerpt in the article is round 0, late, switch in first.jsonl. Compare the nearby readings with the raw pre-click top. The 32 px plateau lasts about 100 ms by design. A shorter excursion could evade this method even on visits that meet the sampling limit.
