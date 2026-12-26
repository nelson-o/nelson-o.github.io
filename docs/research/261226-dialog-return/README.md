# Which Details button got Enter?

From the repository root, on Debian 13 x86-64 with Bun 1.3.2 and Node 24.19.0:

```sh
bun install --frozen-lockfile
node node_modules/playwright/cli.js install chromium --only-shell
cd docs/research/261226-dialog-return
node audit.mjs first.jsonl replay.jsonl
node run.mjs > /tmp/room-first.jsonl
node run.mjs --reverse > /tmp/room-replay.jsonl
node audit.mjs /tmp/room-first.jsonl /tmp/room-replay.jsonl
```

The recorded runs used Playwright 1.59.1 and its default headless Chromium
147.0.7727.15. The audit checks those versions. Each run launches a new browser.
Every journey uses a fresh desktop context at 390 × 700 CSS pixels, scale 1,
en-US, and the local HTML file. No application server or real room data.
To inspect one case by hand, open `rooms.html#first/AB`, Tab twice, press
Enter, Escape, then Enter again. Change the fragment and reload to start over.

## Contract and controls

Alder is on Floor 2 and Birch is on Floor 5. Tab twice reaches the
second Details button. The first modal opens synchronously. Escape cancels
without deleting a room. After the directory refresh, focus must be on the
same room's Details button. The next Enter must activate that row once
and open the original room and floor. A replacement button is acceptable.

| Mode | Change in the first animation frame requested by the close listener | Keyboard result for AB |
| --- | --- | --- |
| native | Leave both controls alone | Birch, Floor 5 |
| replace | Replace and reverse both rows, restore by room | Birch, Floor 5 |
| first | Focus the first button | Alder, Floor 2 |
| lost | Replace both rows without focus repair | No dialog |
| swapped | Preserve focus, swap the handlers’ room mapping | Alder, Floor 2 |
| cancel-out | Focus the first button and swap the mapping | Birch, Floor 5 via Alder |

The first two modes are healthy. All four others violate the contract.
The runner observes focus in the close event and after the refresh marker.
The marker carries no expected answer. This fixture has no later async work.
Timeouts, script errors, unexpected traces or missing pairs stop the audit.
The last dialog is read immediately because rendering is synchronous here.
The trace contains keydown and click in capture order with target and
`isTrusted`. It does not record all DOM events or prove human input.

## Comparison

Four rounds rotate modes and alternate starting list order (AB, BA).
Each pair tests the untouched keyboard and a locator targeted at the expected
row in separate contexts. Starting arm alternates. The second run reverses
the full sequence. The audit verifies ordered inputs, targets, modal contents
and agreement before the two arms diverge. It reads only the JSON lines,
with its own expected rows and intervention outcomes.

Across both runs, each rule gets 16 healthy and 32 faulty cases. Counts below
are false passes / false failures. The locator result uses the locator arm.
All other checks use the untouched keyboard arm.

| Check | Counts |
| --- | --- |
| Focused row during close | 32 / 0 |
| Button text after refresh | 24 / 0 |
| Same DOM object | 8 / 8 |
| Correct row and label after refresh | 8 / 0 |
| Exact dialog after locator Enter | 16 / 0 |
| Exact dialog after keyboard Enter | 8 / 0 |
| Row, Enter and click targets, exact dialog | 0 / 0 |

The cases are selected counterexamples, with equal repetition for reproducibility.
No prevalence, timing, model accuracy, full accessibility or cross-browser
claims follow. For cases where deletion changes the next task, write a new
focus contract first. See the [W3C pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/),
[HTML dialog steps](https://html.spec.whatwg.org/multipage/interactive-elements.html#close-the-dialog)
and [Playwright locator behavior](https://playwright.dev/docs/api/class-locator#locator-press).
