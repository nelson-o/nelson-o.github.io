# Can you see all of 18:45?

The museum is fictional. Test only the last-entry time. The English and French
cards have 220 CSS px for the text. Click the button to enlarge the sentence
from 16 to 32 CSS px. Browser zoom stays at its default. For manual inspection
open `museum.html#wide-en` or `museum.html#wide-fr`, reloading after a hash change.

## Repeat

Debian 13 x86-64, Bun 1.3.2, Node 24.19.0, Python 3.12.14, Playwright 1.59.1,
headless Chromium 147.0.7727.15, sharp 0.34.5. The CSS requests Liberation
Sans. The local regular face reported by fontconfig had SHA-256
`bade59d822652f76e6941aa87b40a87c13d1cc70db98ededb5011127efafd1d3`.
The exact counts can change with fonts. From the repository root:

```sh
bun install --frozen-lockfile
node node_modules/playwright/cli.js install chromium --only-shell
fc-match 'Liberation Sans' -f '%{file}' | xargs -0 sha256sum
cd docs/research/261227-clipped-hours
python3 audit.py observations.jsonl
node run.mjs > /tmp/museum.jsonl
python3 audit.py /tmp/museum.jsonl
```

To inspect the rendered states, set CAPTURES to a fresh directory before
running the driver. It keeps the latest ordinary frame for each state.
No account or remote fixture required.

## Design and observations

Each of three rounds visits the twelve mode/language combinations once
in fresh desktop contexts (en-US, 390 × 480 CSS px, scale 1). The second
round reverses the first, the third rotates it by five. Each visit records
the initial state and the state after one real click. The following
expectations live separately in the Python audit.

| Mode | CSS intervention | 16 px | 32 px |
| --- | --- | --- | --- |
| wrap | Natural line breaks | complete | complete |
| stack | Time starts a new line | complete | complete |
| wide | One unbroken line inside a clipping section | complete | incomplete |
| short | Section keeps the original 24 px height | complete | incomplete |
| tail | Time clips itself at 60 px | complete | incomplete |
| cover | White pseudo-element covers the end | incomplete | incomplete |

One JSONL row per visit. Rectangles are [left, top, right, bottom] in CSS
pixels. The driver selects the text inside the time element using a Range.
It records clips from the time itself outwards, just overflow:hidden in this
fixture with no borders or transforms on the clipping elements. The audit
requires all fragments to lie within the screenshot. Page width pairs are
scrollWidth and clientWidth on the document element.

The four viewport screenshots per state are ordinary, time color transparent,
reference, reference with time color transparent. The reference removes the
clip and cover, retaining dimensions, line breaks and position. A changed
time box or Range stops the run. Within each pair mark every pixel where
any RGB channel differs. The record includes counts and SHA-256 digests of
these one-byte-per-pixel masks in actual/reference order. An empty reference
fails. A match requires the same mask, beyond equal counts. No cross-machine
pixel baseline. The audit stops on disagreement with the prescribed controls.

| Check | Missed out of 30 incomplete | Rejected out of 42 complete |
| --- | ---: | ---: |
| Page fits horizontally | 30 | 0 |
| Playwright visibility plus exact DOM time | 30 | 0 |
| Range fits the time element | 24 | 0 |
| Range fits every clipping box | 12 | 0 |
| Same time pixels as the matched reference | 0 | 0 |

This compares check designs on seeded states. It does not score agents,
readability, screen readers, browser zoom, physical devices or other engines.
The paired mask tests the contribution of one known string to a static
scene. It cannot recognize an incorrect time painted in both frames. Keep
the separate content assertion. Moving backgrounds or layout changes break
this comparison.

[CSSOM View, 16 September 2025](https://www.w3.org/TR/2025/WD-cssom-view-1-20250916/) ·
[CSS Overflow](https://www.w3.org/TR/css-overflow-3/) ·
[Playwright visibility](https://playwright.dev/docs/actionability)
