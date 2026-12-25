# Which departure did the browser present?

The page runs only on loopback. The URL fragment chooses one intervention
before a real button click (except for direct entry and the scale control).
No route mocking, screenshots from a live service, or API polyfill.

## Rerun

Debian 13 x86-64, Bun 1.3.2, Node 24.19.0, Playwright 1.59.1.
The measured browser is Debian chromium 151.0.7922.173-1~deb13u1.
The SHA-256 of /usr/lib/chromium/chromium was
`d387400aaf740ccb75e5e996a34aa0940e6e97683a4eabd6ae34c1eed6804723`.
Use a machine with that browser installed. The example uses Playwright's
headless defaults with an explicit executable path, no added feature flag.
probe.jsonl records launch switches (excluding temporary profile paths)
from separate launches with the same options. The bundled headless browser
147.0.7727.15 was used only for a support check here. It exposed neither
required entry type. Missing support stops the runner before scoring.

From the repository root:

```sh
bun ci
node node_modules/playwright/cli.js install --only-shell chromium
cd docs/research/261225-route-paint
node audit.mjs first.jsonl
node audit.mjs replay.jsonl
export CHROMIUM=/usr/bin/chromium
node probe.mjs
tmp=$(mktemp -d)
node run.mjs > "$tmp/a.jsonl" && node audit.mjs "$tmp/a.jsonl"
node run.mjs --reverse > "$tmp/b.jsonl" && node audit.mjs "$tmp/b.jsonl"
```

For local visual inspection only, create a fresh directory and pass its path
in CAPTURES. A single round with ROUNDS=1 is a pilot, not a scored run.
Keep PNGs out of the repository. Hashes are compared only against the same
round's direct reference, never across machines or browser installations.

## What should happen

Five rounds per recording. Each starts with a fresh hard load of /harbor
and then eight fresh /hill documents. Rotate by three positions every round.
Replay starts from the reversed list. Viewport 390 × 700 CSS px, DPR 1,
en-US desktop. Each document has one hard navigation. The six Harbor clicks
should end with /harbor, the exact text Harbor / Ferry 08:40 / Pier 7,
and the teal departure card. Both the label and color are contractual in
this fictional station. The independent audit checks the reference against
literal text and RGB and verifies each planned intervention separately.

| Journey | Intervention | Expected final verdict |
| --- | --- | --- |
| healthy | Push URL, then render Harbor | Pass |
| paint-first | Render Harbor, request URL push after 260 ms | Pass |
| late | Push, show lookup text, request Harbor after 700 ms | Pass at final sample |
| stale | Push, keep Hill | Fail |
| wrong | Push, render Lake | Fail |
| old-color | Push, render Harbor text with Hill color | Fail |
| zoom | CDP page scale 1.5, no button or URL change | Separate control |
| enlarge | Enlarge Hill text via button, no URL change | Separate control |

## Read the records

Line one is the environment. Each subsequent line records a fresh context.
The hard array stores document URL, navigation ID and start time. Observer
records are the entries' JSON plus callback time (seen) and element ID
(target). The page marks its click handler entry, return from pushState
and DOM replacements independently. Times are milliseconds in one document's
performance time origin. For each interaction paint joined to the target
soft navigation by interactionId, subtract handler entry from presentationTime.
No inference from callback arrival, URL timing, or the duration of a sleep.
A missing paint is not zero. Audit prints the samples and medians within
each run. It also counts joins by navigationId for comparison.

Two samples start no earlier than 400 and 1250 ms after handler entry
(or the mark before the scale command). Each includes start, end, URL,
viewport scale, rendered heading, computed background and SHA-256 of the PNG
crop at (20,90), 350 × 280 CSS px. The audit checks that the early sample
finished before the late DOM replacement. These are bounded observations,
not an exact first-correct-frame detector. The observer gets another 150 ms
after the final sample. The matching-entry rule uses the whole recorded window.
A missing or partial recording, a timeout or a failed control is inconclusive.

The cases are selected examples with one interaction per document. No
physical pinch gesture, cross-engine support test, network delay distribution,
field performance, Web Vitals score or model accuracy is implied.

## Recorded observations

Per file, the URL rule accepted all 15 faulty clicks. Requiring a soft entry
plus a paint joined by navigation ID accepted ten and rejected five healthy
clicks. Joining by interaction ID accepted ten faults and no longer rejected
any healthy clicks. Final URL and text missed the five old-color cases.
Adding the same-round reference crop caught them. No score includes the
direct, enlarge or scale controls. Scale changed the crop without either
entry. Enlarge produced interaction paint alone. The stale case had neither.

For the late case, median offsets in milliseconds (first / reverse) were
0.4 / 0.4 for the URL mark, 19.0 / 15.6 for the lookup presentation and
715.0 / 711.6 for Harbor. The 700 ms timer is a fixture input. In the
paint-first case Harbor preceded the URL mark by 248.7 / 250.1 ms at the
median. Never use a missing entry as proof of no visual change.
