# Which expense kept its share?

A deliberately small fictional browser export. The fixture binds to loopback
only. No real data, sign-in, model calls or changes to the website. The
experiment compares acceptance checks on the same saved bytes.

## Repeat

Debian 13 x86-64, Node 24.19.0, Bun 1.3.2, Playwright 1.59.1, headless Chromium
147.0.7727.15, Python 3.12.14 (standard library). From the repository root:

```sh
bun ci
node node_modules/playwright/cli.js install --only-shell chromium
cd docs/research/261225-share-export
python3 audit.py
scratch=$(mktemp -d)
node run.mjs > "$scratch/a.jsonl" &&
  node run.mjs --reverse > "$scratch/b.jsonl" &&
  python3 audit.py "$scratch/a.jsonl" "$scratch/b.jsonl"
```

Use a normal Python invocation with assertions enabled. The first command in
this directory checks the archived recordings. Leave first.jsonl in place.
Its first file is the frozen reference for the byte comparison only. The
semantic audit uses its own literal examples and imports no producer code.

Each process runs eight rounds of eight fresh contexts. Each intervention
occupies each position once. The replay reverses the starting sequence. The
fragment selects a controlled intervention in export.html. The driver opens
the page, arms the download event, clicks Download CSV and waits for saveAs.
Each line includes the UTC trial start (for provenance only), browser settings,
event count, failure value, suggested filename, byte length, SHA-256 and the
complete saved bytes as Base64. The audit recomputes length and digest. No
latency inference. The 390 × 700 desktop viewport has DPR 1 and en-US locale.

## Acceptance and negative controls

UTF-8 CSV with a fixed header. Parse the four expense records with Python's
csv reader, preserving leading zeros in IDs. The day is a calendar date.
Amounts are nonnegative integer cents. Field equality is exact after parsing.
The row order is immaterial. Require distinct IDs and the full multiset of
records, including multiplicities. The audit separately confirms the intended
changed rows before counting any verdict. A parser or acquisition error stops
the audit. Never score a partial file as if it were a semantic disagreement.

Each cell below means that the rule accepts (+) or rejects (-) the download.
Only the first two cases should pass. All downloads started and completed.
Both total checks compare cost and requested share. The grouped check uses
joint year-month and payer keys. ID+money requires unique IDs and exact
cost/share pairs for each ID. The rules are alternatives, not cumulative.

| Intervention | Event | Totals | Grouped | ID+money | Bytes | Full rows |
| --- | --- | --- | --- | --- | --- | --- |
| Original | + | + | + | + | + | + |
| Reversed rows | + | + | + | + | - | + |
| Drop 04 | + | - | - | - | - | - |
| Move 01 to March 3 | + | + | - | - | - | - |
| Exchange 01 and 02 shares | + | + | + | - | - | - |
| Move 01 to February 4 | + | + | + | + | - | - |
| Give 02 the ID 01 | + | + | + | - | - | - |
| Rename train to bus | + | + | + | + | - | - |

In each 64-download recording the six checks missed 48, 40, 32, 24, 0 and 0
of 48 wrong files respectively. The byte comparison rejected eight of 16
valid exports. Its reference is one of the original files, not a held-out
sample. The reverse-order replay uses that same reference. No file truncation,
network failure or spreadsheet import is in these denominators. This is a
fixed comparison of chosen faults, not an estimate of production error rates.

To inspect the first swapped download from the repository evidence:

```sh
python3 - <<'PY'
import base64, json
with open('first.jsonl') as f:
    row = next(r for r in map(json.loads, f) if r['scenario'] == 'swap')
print(base64.b64decode(row['base64']).decode())
PY
```
