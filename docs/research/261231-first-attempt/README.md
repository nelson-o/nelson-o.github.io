# Whose click is in the trace?

Fictional gallery, one read-only action. Each attempt starts a loopback HTTP server and uses a new Chromium context. The server is closed before teardown. No real site, account, remote analytics or external assets. A real, unforced Playwright click must trigger a trusted event and display exactly **Gallery 14**.

## Reproduce

Recorded December 31, 2026 (Taipei), Debian 13 x86-64, Node 24.19.0, Bun 1.3.2, Python 3.12.14 and Playwright Test 1.59.1 with headless Chromium 147.0.7727.15, 390 × 700 CSS pixels. On Linux with Chromium system libraries installed, from the repo root:

```sh
bun install --frozen-lockfile
node node_modules/playwright/cli.js install chromium --only-shell
cd docs/research/261231-first-attempt
python3 audit.py attempts.jsonl
sh run.sh > /tmp/new-attempts.jsonl
python3 audit.py /tmp/new-attempts.jsonl
```

Use Python with assertions enabled. The script prints a temporary directory to stderr. Keep those local reports and trace archives private. To inspect a first failure in the first pair, substitute its directory for ROOT below:

```sh
node ../../../node_modules/playwright/cli.js show-trace ROOT/1:retain-on-failure/guide-0-busy/trace.zip
```

The four independent runner invocations alternate order by pair (A, B, B, A). A uses `on-first-retry`, B uses `retain-on-failure`. Each invocation uses one worker at a time, one allowed retry and three rounds, rotating the five cases by two positions. Every retry serves the plain page by construction. Failures are expected on attempt zero. The runner should exit successfully with six first passes and nine flaky tests. An unexpected retry, ordinary failure, absent observation or trace mismatch fails the separate audit.

## Controlled cases

The body marker means the page finished consuming the response, even on HTTP 503. It does not require an enabled button. The click has a 1,000 ms deadline. The overall test has a separate 10 s timeout.

| First visit | GET /guide | Button | Intended first outcome |
| --- | --- | --- | --- |
| plain | 200 | Enabled | Guide opens |
| slow | 200 | Enable after a 180 ms timer | Guide opens |
| busy | 503 | Stays disabled | Click times out |
| locked | 200 | Stays disabled | Click times out |
| cover | 200 | Enabled under a transparent div | Click times out |

The gallery has no second transaction. A successful retry says nothing about whether repeating a write would be safe. The fixture selects each first condition deliberately and never infers the cause of an uncontrolled failure.

## Reading the observations

Each JSON line represents one attempt. Identify it by batch, policy, case (round and mode) and zero-based attempt. Worker indices are local to each launch. The JSON reporter supplies outcome, status, worker and whole-attempt duration in ms. Durations are diagnostic context, not a speed comparison. The attachment records Chromium's request events for exactly /guide, substituting the status code for the response event, plus the button state, element hit at its center and output text just before and after the click. Sampling the center alone cannot prove all click points are obstructed.

A null trace means no trace attachment. For each attached ZIP, extract.py independently reads the response status from the network file, joins the single click to its completion by call ID, and keeps only its error flag and distinct disabled or interception log lines. This reader targets the recorded Playwright version's internal archive format. Check the format before changing versions. The compact records omit local filesystem paths, image data and dynamic ports. The raw ZIPs are regenerated locally.

audit.py does not import the server. Its separate table checks the planted conditions, exactly one matching HTTP sequence, the click and output, actual retry worker replacement and the presence and contents of the expected traces. It accepts a slow control that has already become enabled by the first sample. The labels are used for scoring only. To distinguish the observed failures without knowing the case name, first check response status, then disabled state and pointer interception. Missing or contradictory evidence should stay unresolved.

Per invocation there were 15 tests and 24 attempts. A kept nine successful retries and zero failed clicks. B kept nine failed clicks including three 503s, three disabled buttons after a 200 and three pointer obstructions after a 200. Each pair was repeated with the order reversed. Playwright's result and call logs remain separate evidence even when a trace is missing.

[Retry behavior](https://playwright.dev/docs/test-retries) · [Trace settings](https://playwright.dev/docs/api/class-testoptions#test-options-trace) · [Request events](https://playwright.dev/docs/api/class-request) · [Actionability](https://playwright.dev/docs/actionability)
