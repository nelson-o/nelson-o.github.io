# When can a returning calendar say it updated?

This synthetic exercise runs on a disposable loopback HTTP origin. Nothing
registers a service worker on the site. No network access beyond loopback,
real accounts, booking data, deployment or model calls are needed after setup.

## Replay from the repository root

Debian 13 x64, Node 24.22.2, Bun 1.3.2, Playwright 1.59.1, headless Chromium
147.0.7727.15. The browser uses a 390 × 700 CSS pixel desktop viewport, en-US,
DPR 1, default cache and service workers enabled. No route interception.

```sh
bun ci
node node_modules/playwright/cli.js install --only-shell chromium
D=docs/research/261224-calendar-update
node "$D/run.mjs" > /tmp/calendar.jsonl && node "$D/audit.mjs" /tmp/calendar.jsonl
node "$D/audit.mjs" "$D/first.jsonl"
node "$D/audit.mjs" "$D/replay.jsonl"
```

An unsupported capability, page error or timeout ends the run as inconclusive.
Check exit status. Never score a partial file. Each journey has a 20 s watchdog,
with an 8 s default Playwright action timeout. Neither is an update SLA.

## Independent contract

The reviewer owns two manifests. Read the heading, ask the controlling worker
its identity through MessageChannel, then compare visible ordered slot IDs.
A allows 09:00 followed by 11:00. B requires 09:00 followed by 14:00. These
are the literal display strings and the fixture's slot IDs. This test requires
a matching shell and controller because the calendar explicitly promises both
after an update. It is not a universal requirement to rebuild every asset.

Each trial has a clean context and new server. Install A and reload under A,
switch the server to B, probe all three B resources outside the browser, then
call registration.update(). The old tab must still work while B waits. Click
Show appointments, accept Update and reopen, then click Show appointments on
the reopened page. The two versioned caches hold a document and a module at
stable URLs, populated during install. Only clicking Show dynamically imports
and executes the module in that document. Both caches are retained for this
test. This is not a production cache management recipe.

| Intervention | Heading | Controller | Module bytes | Visible IDs after acceptance |
| --- | --- | --- | --- | --- |
| healthy | B | B | B | 09:00, 14:00 |
| early, reload without activating B | A | A | A | 09:00, 11:00 |
| shell, B serves A's document | A | B | B | 09:00, 14:00 |
| chunk, B serves A's module | B | B | A | 09:00, 11:00 |
| wrong-id, B supplies the wrong second ID | B | B | B | 09:00, 15:00 |
| reverse, B sorts backwards | B | B | B | 14:00, 09:00 |

In early, the waiting worker acknowledges the message without calling
skipWaiting. The UI wrongly reopens on that reply. Inspect the live A
controller, B waiting and completed A action after reopen. A timeout alone
would supply none of that evidence. In the other paths both the reply and
controllerchange must arrive before reload. The event listener is installed
before sending the message. The initial audit assumed the reply would arrive
first. The raw traces disproved that assumption. The audit checks both
signals between acceptance and reload, in either order.

## Reading the evidence

Each file covers five rotations through all six interventions. Each line
records one journey. In a and b, each direct probe is [HTTP status, SHA-256].
Warm navigation, reopen and module records include a middle boolean from
Playwright response.fromServiceWorker(). The hashes cover the actual response
bodies. B means the B bytes served for that trial, including a deliberately
incorrect B implementation. The server log distinguishes direct probes and
browser requests. The browser steps are [event, Date.now() in ms], in recorded
order. The message named activating records when the page received the reply,
not the instant the browser activated a worker. Use event order, not timing,
to compare reruns. The worker's script URL stays constant across versions.

The audit imports neither the server nor the driver. It requires all 30 unique
round/case pairs, checks independent per-case outcomes, version transitions,
cache names, intercepted bytes and the negative controls, then counts decisions
on those same observations. The direct-probe rule means all three origin
requests returned 200 after switching to B. Their bytes also differ from A.
The separate pre-acceptance rule scores 30 valid waiting tabs. No real-world
fault frequency, release latency or autonomous agent quality is estimated.

In each recording the page saw the activation reply first 19 times, the
controller change first six times, and only the still-waiting reply five
times. Event order can vary across runs. As negative controls for the checker,
reverse the first row's after.ids, replace after.module's digest with the
before.module digest, remove controllerchange from after.steps, or clear
before.waiting. Each change in isolation should make the audit fail.
