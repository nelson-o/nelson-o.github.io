# Did the narrow exhibit fetch the wide image?

A synthetic ticket-free exhibition called Arcades. The page, the two sizes of the original tiled artwork and the HTTP receipts are generated locally. No requests to a public gallery and no added dependencies.

## Reproduce

From the repository root with Bun 1.3.2, Node 24.19.0, Python 3.12.14 and Chromium system libraries. The recordings used Debian 13 x86-64, Playwright 1.59.1, headless Chromium 147.0.7727.15 and Sharp 0.34.5.

```sh
bun install --frozen-lockfile
node node_modules/playwright/cli.js install chromium --only-shell
cd docs/research/261230-exhibit-image
python3 audit.py first.jsonl
python3 audit.py replay.jsonl
node run.mjs > /tmp/gallery.jsonl
python3 audit.py /tmp/gallery.jsonl
```

Each file begins with an environment and image manifest. Each subsequent line records one pair of visits. Eight rounds rotate the starting case. Every pair starts a loopback HTTP server and a fresh desktop context at 1×, en-US, height 900, service workers blocked. No route interception, cache clearing or timing mocks. The first navigation opens the exhibit. The visitor then follows **View detail** to another document on the same origin with the same picture URLs. HTML is no-store and PNGs have a one-hour freshness lifetime. The second visit measures reuse within that context. It is neither a reload nor a second independent cold sample.

## Independent expectations

This fixture wants exactly one small body on a fresh narrow visit, one wide body at desktop width and no new image bodies on the second document. Only PNG responses are in scope. This is an intentionally narrow product rule for these two 1× layouts.

| Width | Mode | Markup | Intended outcome on first visit |
| --- | --- | --- | --- |
| 390 | plain | Width candidates and correct sizes | Small only |
| 390 | matched | Same, with responsive preload | Small only |
| 390 | wrong | Sizes always says 1280px | Fault, overstates the slot |
| 390 | fixed | Correct sizes with unconditional wide preload | Fault, asks for wide |
| 390 | picture | Wide source only matches from 1320px, small fallback | Small only |
| 390 | extra | Same picture plus unconditional wide preload | Fault, asks for wide |
| 1360 | picture | Wide source now matches | Wide only |
| 1360 | extra | Same with the wide preload | Wide only |

The Python audit defines these labels separately from the JavaScript. The two desktop controls check whether rejecting every wide request gives a false alarm. A pilot with width candidates showed variable currentSrc. The final design keeps that variant and adds the picture pair to separate the selected image from the speculative load. Only the final design is scored.

## What each observer records

- After load, image decode and a 250 ms wait, the driver takes an element screenshot and then reads the DOM and same-origin Resource Timing. It checks screenshot dimensions against the box and hashes the decoded RGB pixels. The reference comes directly from the generated pixel array. Every small pixel spans a 4 × 4 block in the wide image. This makes downscaling deliberately hard to distinguish. No claim about arbitrary photographs follows.
- Playwright observes image response URLs, statuses and Content-Length. The server records each PNG on response finish, including path, body length and SHA-256. A finished response is a server-side receipt, not a packet trace. The browser records provide independent cross-checks. Bodies have no HTTP content coding.
- Resource Timing retains initiator, encodedBodySize, transferSize and deliveryType for both documents. The audit checks the two full URL-path lists with multiplicity, image lengths and first-visit server receipts. It checks for cache delivery, zero reported transfer and no second server send on the warm visit. The 300-byte addition in the cold transfer field is a convention, not measured HTTP framing.
- A failed response, missing pair or disagreement between the observers warrants investigation. The audit prints the selection and score distribution rather than pinning an exact currentSrc outcome for the unconstrained width candidates. Inspect both raw files. A different engine, scheduling or cache policy may change the observations.

## Recorded comparison

Both runs gave these counts per 64 cold visits (24 faulty, 40 healthy). The two recordings are independent launches. Order within the two-image response lists and individual selections can vary.

| Acceptance rule | False passes | False failures |
| --- | ---: | ---: |
| Expected size | 24 | 0 |
| Expected RGB | 24 | 0 |
| Expected currentSrc | 14 | 0 |
| Only img initiators, exactly the target | 16 | 16 |
| Reject every wide file | 0 | 16 |
| Exact PNG list and matching server receipts | 0 | 0 |

The two PNGs were 2,434 and 26,773 bytes. In each run the narrow picture controls received 2,434 versus 29,207 body bytes, with identical currentSrc and RGB. The less constrained fixed case selected small six times and wide twice on cold visits. Each run had 80 warm PNG entries over 64 second documents and no new PNG sends. This measures resource identity and body bytes, not a production bandwidth or rendering-time gain.

See [HTML images](https://html.spec.whatwg.org/multipage/images.html), [the current request](https://html.spec.whatwg.org/multipage/embedded-content.html), [responsive preload](https://web.dev/articles/preload-responsive-images) and [Resource Timing](https://www.w3.org/TR/resource-timing/).
