# What survived Save?

Run from the repository root on Linux x64 with Node 24.22.2 and Bun 1.3.2.
Only tool installation needs the network. All trial data is disposable. No site,
real credentials, service, model or external database is needed.

```sh
bun ci
node node_modules/playwright/cli.js install --only-shell chromium
D=docs/research/261224-save-receipt
node "$D/run.mjs" > /tmp/save.jsonl && node "$D/audit.mjs" /tmp/save.jsonl
node "$D/audit.mjs" "$D/first.jsonl"
node "$D/audit.mjs" "$D/replay.jsonl"
```

Use the exit status. Discard incomplete runs. Compare classified results, not
timestamps. An overloaded host can change the early reload or miss a scheduled
sample. A pilot tried to finish reloading before starting the first API read.
It missed that schedule. The recorded protocol runs both observers independently.

## Contract fixed before scoring

Use a new temporary SQLite file and ephemeral loopback HTTP server per trial.
All four values begin daily. Change A's digest to weekly once. At 1,500 ms from
starting the Playwright click only A.digest may differ. Three outcomes meet this
state contract, including a 503 after a commit. That response still fails a UX
contract. The remaining eight miss the target or change something else. None
of these frequencies is a production estimate.

| Mode | Intended intervention | Snapshot |
| --- | --- | --- |
| immediate | Commit and reply 200 | WDDD |
| delayed | Reply 202 and commit after 600 ms | WDDD |
| error-after-write | Commit then reply 503 | WDDD |
| local | Browser storage only, no POST | DDDD |
| noop | Reply 200 without writing | DDDD |
| wrong-user | Write B.digest | DDWD |
| wrong-key | Write A.alerts | DWDD |
| revert | Commit then compensate after 600 ms | DDDD |
| spill | Write A.digest and B.digest | WDWD |
| dropped | Reply 202 and never process | DDDD |
| late | Reply 202 and commit after 1,900 ms | DDDD |

D and W denote daily and weekly in order A.digest, A.alerts, B.digest, B.alerts.
Timers are scheduled from handling the request. The separate read-only connection
opens at or just after the deadline. Reject a post-cutoff write before that
snapshot. Check late again at 2,900 ms and require WDDD. The independent audit
reconstructs the snapshot from completed writes and compares it to the file
observation and predeclared labels. These are single-writer checks. They do
not simulate a crash, replication or concurrent users.

## Observations

Debian 13 x64, Node 24.22.2 (SQLite 3.53.4), Playwright 1.59.1, headless Chromium
147.0.7727.15, en-US, 390 × 700 CSS pixels, DPR 1, no throttling. Five interleaved
rounds per file, each visiting every case exactly once in a rotating order. The
driver uses a real select, Save button and browser reload. A local value shadows
the initial GET on reload after a 200 or a local-only edit. Two separate clean
contexts log in independently before Save. Each must get 401 before login.
The synthetic login only assigns a random cookie to a fixture account.
The readers use the contexts' HTTP clients, not the editor or its local storage.
All responses specify no-store.

Each JSON line contains the UI status, Save response (null when absent), reloaded
value, three A reads [elapsed ms, digest, alerts] scheduled at 300/750/1,100 ms,
B's response immediately after the third read, reload/guard/snapshot times and
the server's [elapsed ms, account, key, value] commit log. Elapsed times are
rounded monotonic milliseconds. The six booleans in order are Saved, Save 2xx,
weekly on reload, weekly in any A read, weekly in the last A read, then the
last A read plus unchanged A.alerts and both B values. All rules share the same
observations. The last rule can miss a write between the two GETs or after
its final check. The GETs are not an atomic snapshot.

## Cutoff handling and interpretation

Three development pilots stopped early. The first serialized the reload and API
reads. A later pilot left 200 ms after scheduling the last A read. Even with
400 ms of headroom one pilot missed the B deadline. None contributes to the
table. The final procedure logs any late observer as an excluded attempt and
resets that case from scratch, with a limit of three attempts. This applies
only to the measurement clock. A late **write** stays a failure at 1,500 ms.
An unexpected snapshot, a page error or ambiguous commit timing fails the run.
The truth check can complete after 1,500 ms, so the audit also checks the
write log rather than assigning the snapshot an artificial timestamp.

In the first complete file the six pairs (false pass, false failure) are
(30,10), (35,5), (30,5), (10,0), (5,0), (0,0). The denominators are 40 bad
states and 15 good states per file. For example, round 1 of revert records a
write at 45 ms, reload at 272 ms, a fresh weekly response at 312 ms, and a
compensating write at 646 ms. The first read alone would approve the change.
Read the raw lines for timing differences on replay.

Both full runs had zero exclusions or retries. All six verdicts matched case by case between the two runs.
