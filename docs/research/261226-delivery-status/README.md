# Which parcel was delivered?

The synthetic list starts with A17 expected January 9, 2027 and B42 expected
January 10. One click on Refresh moves B42 to the top, now expected January 11.
A17 is now delivered January 9. The English strings and date grammar are fixed
for this example. The two actions must each expose their own current fact once.
It can follow the action and ID in the name, or occupy the description when
the name contains just the action and ID. We do not infer equal speech from
those two placements. A product requiring a status in the name needs a
different contract.

## Repeat locally

From the repository root on Debian 13 x86-64 with Bun 1.3.2, Node 24.19.0
and Python 3.12.14:

```sh
bun install --frozen-lockfile
node node_modules/playwright/cli.js install chromium --only-shell
cd docs/research/261226-delivery-status
python3 audit.py first.jsonl replay.jsonl
node run.mjs > /tmp/parcels-first.jsonl
node run.mjs --reverse > /tmp/parcels-replay.jsonl
python3 audit.py /tmp/parcels-first.jsonl /tmp/parcels-replay.jsonl
```

The supplied recordings use Playwright 1.59.1 with bundled headless Chromium
147.0.7727.15 and sharp 0.34.5. The audit checks versions. The driver opens
a local HTML file in a fresh desktop context per trial (390 × 700 CSS pixels,
scale 1, en-US). Visit `parcels.html#crossed` manually and click Refresh to
inspect the swapped descriptions. Reload after changing the fragment.

## Controls and measurements

| Fragment | After Refresh |
| --- | --- |
| plain | Both facts come from button content. |
| split | Each button references its own title and status separately. |
| short | A17 gets an explicit name with no status or date. |
| status | A17's explicit name retains Expected instead of Delivered. |
| date | B42's explicit name retains day 10 instead of 11. |
| crossed | Description references follow the original row order. |
| conflict | A17's current name and a referenced hidden previous status disagree. |
| visible | A17 retains the old status in visible content and in its name. |

Each recording rotates all eight variants over four rounds. The second
launch reverses the entire sequence. Both readings of each trial include
the button fields from Chromium's Accessibility.getPartialAXTree and
visible innerText. Playwright's name and description assertions check
agreement with Chromium, including empty descriptions. They do not supply
the expected business facts. Screenshot digests cover decoded RGB bytes
of the list plus separately recorded dimensions. The pixel rule compares
against the plain case in the same round, never across machines. Font
differences can change hashes across environments.

Python reads only the two JSONL files. It verifies the input state, the
intended interventions, row order and completeness before reporting
results. The verdict is per list. A failed browser read, timeout or missing
trial stops the experiment. For the 16 healthy and 48 faulty visits, the
results are false passes / false failures.

| Check | Counts |
| --- | --- |
| List pixels match | 40 / 0 |
| Visible fields match | 40 / 0 |
| Both buttons have names | 48 / 0 |
| Both facts found anywhere in names and descriptions | 16 / 0 |
| Full exact name, ignoring description | 8 / 8 |
| Expected fact present somewhere on the right button | 8 / 0 |
| One exact fact per ID, checking both fields | 0 / 0 |

The last rule parses the two allowed placements for the fixed English
grammar. It rejects competing values. This is an example of a product
decision, not a general accessibility rule or natural-language parser.
Repeated cases give no estimate of prevalence or model skill. The fixture
does not measure announcements, live regions, other engines or real devices.

[W3C computation](https://www.w3.org/TR/2018/REC-accname-1.1-20181218/) ·
[Playwright assertions](https://playwright.dev/docs/api/class-locatorassertions) ·
[Chromium protocol](https://chromedevtools.github.io/devtools-protocol/tot/Accessibility/)
