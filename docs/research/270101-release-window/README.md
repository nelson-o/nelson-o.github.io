# Which release did the choir test?

A synthetic static music school site has three complete file sets. The verification target is B. Can a probe before and after a fresh browser visit tell whether the page and the first interaction both used B?

## Reproduce

Recorded January 1, 2027 in Asia/Taipei. Debian 13 x86-64, Node 24.19.0, Python 3.12.14, Bun 1.3.2, Playwright 1.59.1, bundled headless Chromium 147.0.7727.15. From the repo root with Chromium system libraries installed:

```sh
bun install --frozen-lockfile
node node_modules/playwright/cli.js install chromium --only-shell
cd docs/research/270101-release-window
python3 audit.py first.jsonl replay.jsonl
node run.mjs > /tmp/choir-one.jsonl
node run.mjs --reverse > /tmp/choir-two.jsonl
python3 audit.py /tmp/choir-one.jsonl /tmp/choir-two.jsonl
```

Run Python with assertions enabled. Each invocation starts a new browser. Five rounds rotate the seven schedules by three places per round, with the second invocation traversing the list in the opposite direction. Each visit uses a new loopback HTTP server, a new context at 390 × 700 CSS pixels, no service workers, no interception, no compression and no-store responses. The browser uses its desktop defaults apart from the stated settings. No public deployment or account is involved.

## Controls

Read four letters from left to right. A Node GET of /build.json comes first, then a browser GET of /, a browser GET of /rooms.mjs on the trusted **Find choir room** click, then another Node GET of /build.json after the visible room is read. All use the same origin per visit. The test driver selects the complete file set between steps. No sleeps or random routing. It checks that there was no room request before the click.

| Schedule | What the browser received | Expected output | Counts toward testing B? |
| --- | --- | --- | --- |
| BBBB | B page, B module | Studio 7 | Yes |
| BBBC | B page, B module, then a newer probe | Studio 7 | Yes |
| BAAB | A page, A module | Studio 4 | No, coherent A |
| BCCB | C page, C module | Studio 7 | No, coherent C |
| BABB | A page, B module | Studio 7 | No, mixed |
| BBAB | B page, A module | Studio 4 | No, mixed |
| BBCB | B page, C module | Studio 7 | No, mixed |

The audit has its own table of intended labels and outputs. It checks all seven schedules once per round and cross-checks every planned step against the server receipts and the response bytes observed by each client. A missing request, timeout, unexpected response or incomplete control invalidates the run. It is never scored as a pass. The five candidate rules in checks() do not see the plan labels or use server receipts to make decisions.

## Read the records

Each JSONL file begins with runtime settings. Each following line is one complete visit. The first and last fields are [HTTP status, release, SHA-256] for the probes. The browser records its meta tag, ordered response paths, statuses, actual HTML and module body hashes, and visible output. The origin field contains [path, selected release, body hash] for every request. editions.json holds exact UTF-8 response strings. manifest.json is a fixed pre-run inventory of their hashes, independent of the running server. This is a byte comparison within a known fixture, not provenance authentication.

## Results per launch

Each launch included 10 B journeys, 10 journeys on another complete release and 15 mixed journeys. A false attribution credits B for a non-B visit. A miss discards a visit that did exercise B.

| Rule | False attribution / 25 | Missed B / 10 |
| --- | ---: | ---: |
| Initial probe B | 25 | 0 |
| Both probes B | 25 | 5 |
| Studio 7 | 15 | 0 |
| B page marker and Studio 7 | 5 | 0 |
| Both B response bodies and Studio 7 | 0 | 0 |

The post-click probe answers a separate question about what an endpoint served later. A different answer can justify a new run without invalidating the historical observation. Real deployments may deliberately reuse identical files or vary HTML. Define a compatible inventory first. This fixture deliberately has unique bytes for each release at each path. No claims about CDN behavior, reliability, real users or model accuracy follow.

[HTTP GET](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.3.1) · [Browser contexts](https://playwright.dev/docs/api/class-browser#browser-new-context) · [Response body](https://playwright.dev/docs/api/class-response#response-body)
