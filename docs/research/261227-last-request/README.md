# Did another request start after opt-out?

A fictional island map offers optional statistics. Only POST /stats is optional.
POST /choice with body off is the required preference save. The local HTTP
server acknowledges that save. The page stores its choice in localStorage.
There is no remote collector, credential, provider, or production data.

## Run from the repository root

Debian 13 x86-64, Node 24.19.0, Bun 1.3.2, Python 3.12.14, Playwright 1.59.1,
bundled headless Chromium 147.0.7727.15. The audit checks recorded versions.

```sh
bun install --frozen-lockfile
node node_modules/playwright/cli.js install chromium --only-shell
cd docs/research/261227-last-request
python3 audit.py observations.jsonl
python3 audit.py replay.jsonl
node run.mjs > /tmp/island.jsonl
python3 audit.py /tmp/island.jsonl
```

Each run rotates five modes over five rounds, then reverses the first order.
A visit starts a new loopback server and a fresh desktop context (390 × 640,
en-US, service workers blocked). The driver observes real HTTP without route
interception. It clicks the checkbox on, opens the map, switches statistics
off, waits for the saved choice, opens the legend and reloads. The driver
waits for both actions to complete and checks browser requests for failures.
Timeouts, incomplete traces or missing controls invalidate the run.

## Independent plan

The optional bodies below are in issue order. Each visit must also have a
single /choice POST between the pre-click marker and confirmed Off, with no
optional starts in that interval. No further POST is expected after the
legend completes through reading the reloaded page. These boundaries cover
the fixture's known work, not future activity.

| Mode | Before opt-out click | After confirmed Off | Interpretation |
| --- | --- | --- | --- |
| fast | map-open, map-ready | none | Ordinary healthy control |
| guard | map-open | none | Late response, current setting checked |
| queued | map-open | map-ready | Continuation uses old choice |
| repeat | map-open | map-open | Identical payload sent twice |
| listener | map-open | legend | Later click uses old choice |

In the four held modes the server reads the entire map-open POST before
the driver unchecks the box. The browser request observer must have seen
the same start. The server releases its reply only after the saved state
is observed. A repeated map-open receives a normal reply. In fast, the
driver waits for both earlier optional requests to finish before unchecking.
No sleep duration defines the order.

Each JSONL line contains one visit. Browser issued records include a per-visit
request number, method, path and body. Response and finished share the number.
The server records received after reading the body. These observers can report
callbacks in different orders within a phase. Never use array adjacency or a
difference in clocks to infer wire timing. The Python audit reads JSONL only,
checking expected traffic independently against each stream in the controlled
windows, preserving multiplicity. Screen and storage samples include checkbox
state, stored value and status text.

## Results per recording

Each recording contains 12 healthy and 18 faulty visits. Both yielded these
counts. A miss means accepting a seeded fault. A false alarm rejects a control.

| Rule for acceptance | Misses | False alarms |
| --- | ---: | ---: |
| Off in UI and storage through reload | 18 | 0 |
| No POST from the opt-out click onward | 0 | 12 |
| No optional completion after confirmation | 0 | 6 |
| No previously unseen optional body after confirmation | 6 | 0 |
| No optional start from confirmation through map ready | 6 | 0 |
| No optional start from confirmation through reload | 0 | 0 |

The fixture defines a new-send rule. It does not require aborting an existing
request or erasing earlier data. This measures scripted checks on one local
page, not legal compliance, autonomous model performance, support in other
engines, real devices or provider behavior. A different application must
define its own request classification, cutover and observation window.

[Playwright request events](https://playwright.dev/docs/api/class-request) ·
[Fetch](https://fetch.spec.whatwg.org/) ·
[HTML Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html)
