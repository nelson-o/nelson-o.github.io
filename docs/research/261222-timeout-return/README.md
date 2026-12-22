# A quote on Back

Run from the repository root with the frozen dependencies and a **full** Chromium executable.
This is a local experiment with a fictional quote, no account and no application requests.
It serves two documents on an ephemeral IPv4 loopback port and closes the server on exit.

```sh
bun ci
/usr/bin/chromium --version
CHROMIUM=/usr/bin/chromium node docs/research/261222-timeout-return/run.mjs > /tmp/return.jsonl
```

Recorded December 22, 2026 (Taipei) on Debian 13 x64 with Bun 1.3.2 for installation,
Node 24.22.2, Playwright 1.59.1 and Debian Chromium 151.0.7922.173-1~deb13u1 in headless mode.
The repository lockfile cannot pin a system browser. Check the two version rows.
Each browser launch gets a new profile and each sample its own context. The second launch
omits just [one Playwright argument](https://github.com/microsoft/playwright/blob/v1.59.1/packages/playwright-core/src/server/chromium/chromiumSwitches.ts).
The runner checks the argument with a browser-level CDP session. It requires no request interception.

The default Back control spends four seconds on Details. The second launch repeats six
cases three times. Start arms the timer and holds a local value. In the foreground its
timeout listener attempts the commit. For history traversals the original page makes that
decision synchronously in persisted pageshow. Early, cancel and replace use half a second
on Details. Late uses four seconds. Cancel aborts the manual source and replace changes
the current request identity and shows 47 before leaving. The old quote must leave 47 intact. Reload replaces the armed document directly.

## Reading samples.jsonl

- All durations are milliseconds. Node measures `away` with its monotonic clock after Details
  loads and before asking for Back. Zero means no trip. The page records `hide`, `decision`
  and the raw timer's `timeout` with Date.now() relative to Start. These include navigation overhead.
- `persisted` comes from pageshow. `same` compares a random in-memory marker against the initial one.
  A new document must have neither indicator and gets no decision. Cache misses fail the
  requested restores instead of becoming timing data.
- `timerAborted` observes the raw timer. `aborted` observes the combined signal. `shown` reads
  the output element immediately after the decision. The harness asserts the outcome.
  It allows an already aborted late return and records the reason. It never accepts a late quote.
- `gap` is the raw timer listener's performance.now() minus the decision's performance.now()
  in the same document, rounded to 0.1 ms. Negative values denote an earlier listener.
  Node polls for saved records, never for the timing of an event. Cancel and replace end
  after the decision. A missing timer field there means unobserved.
- Check exit status and all 21 cases before comparing. A browser can decline to cache a page.
  This experiment neither requires exact delays nor infers timer internals from callback order.

See the [DOM timeout algorithm](https://dom.spec.whatwg.org/#dom-abortsignal-timeout),
[HTML wait](https://html.spec.whatwg.org/multipage/timers-and-user-prompts.html#run-steps-after-a-timeout)
and [page transition event](https://html.spec.whatwg.org/multipage/nav-history-apis.html#dom-pagetransitionevent-persisted).
