# Which offer belongs to the lantern?

One fictional shop, two URL-selected regional editions. Both use the heading Dune Lantern. The catalog below is a test contract, including the different currencies. There is no exchange-rate conversion, purchase, outside service or search engine involved.

| Query on /lantern | Selected size | SKU | Price | Currency | Availability |
| --- | --- | --- | ---: | --- | --- |
| ?size=small | Small | LN-S | 38.00 | USD | InStock |
| ?size=large | Large | LN-L | 67.50 | CAD | OutOfStock |

## Reproduce

Recorded Dec 30, 2026 in Asia/Taipei with Debian 13 x86-64, Node 24.19.0, Bun 1.3.2, Python 3.12.14, Playwright 1.59.1 and its headless Chromium 147.0.7727.15. From the project root with Chromium system libraries installed:

```sh
bun install --frozen-lockfile
node node_modules/playwright/cli.js install chromium --only-shell
cd docs/research/261230-variant-offer
python3 audit.py first.jsonl replay.jsonl
node run.mjs > /tmp/lantern.jsonl
python3 audit.py /tmp/lantern.jsonl
```

Each run starts a new browser and HTTP server on loopback. Five rounds cover 11 modes × 2 paths. Step seven places through 22 combinations, shifting the start by five per round. Each visit uses a fresh context, 390 × 700 CSS px, 1× desktop, en-US, service workers blocked. The mode is set outside the URL. The two paths stay fixed. The server disables HTTP caching.

The browser navigates directly to each URL. Its actual navigation response supplies the original HTML, without a second document fetch. The page applies a local data response, then sets a completion marker. The driver checks the final heading, selected link and offer lines for visibility and viewport bounds, reads them and collects all final JSON-LD script text. It checks for page errors, unexpected requests and redirects. Neither script clicks a cart or contacts a real shop.

Each file has one environment header. A body record stores a unique string and its SHA-256. Visit records reference those strings as **html** for the original document and **dom** for the list of final scripts. The **ui** fields come from Chromium. The port varies between runs. The independent Python audit parses the saved HTML, verifies body hashes, reconstructs the expected absolute URLs and checks a separately authored catalog. It never imports the page generator.

## Controls

| Mode | Source | After the data update |
| --- | --- | --- |
| plain | Correct group | Same |
| reordered | Correct, reversed product order and numeric prices | Same |
| sku | Swap only SKU values | Same |
| offers | Exchange complete nested offers including URLs | Same |
| price | Swap only amounts | Same |
| priceCurrency | Swap only currencies | Same |
| availability | Swap only stock states | Same |
| repair | Exchanged offers | Correct |
| regress | Correct | Exchanged offers |
| missing | No JSON-LD block | None |
| malformed | Truncated JSON | Same |

The strict local contract requires exactly one product for the selected SKU with the expected size and nested offer URL, decimal amount, currency and stock state in each snapshot. The final selected link and visible offer must also match. Decimal equality accepts 38 and "38.00". Group order is immaterial. The field-only check even compares multiplicity across the whole group, but discards which product owns which values. The first-product rule demands the expected tuple in slot zero in both snapshots.

The shape check recognizes only this controlled nested ProductGroup with two Products and one Offer each. Missing and malformed scripts are counted separately. Unexpected structures, incomplete visits or broken controls stop the audit. This is neither a JSON-LD expansion algorithm nor a Schema.org or rich-result validator. A real graph using references, multiple sellers, locales or price tiers needs different resolution rules. The client step is simple JavaScript, with no claim about framework hydration or crawler rendering.

## Recorded result per run

Both runs had 20 healthy visits, 50 persistent association mistakes, 10 client repairs, 10 client regressions, 10 missing blocks and 10 malformed blocks. The UI matched on all 110. Each count below refers to a single run, not pooled samples.

| Rule | Faulty visits accepted | Healthy visits rejected |
| --- | ---: | ---: |
| Visible selection alone | 90 | 0 |
| Both scripts parse and have the expected shape | 70 | 0 |
| Same values per field in both snapshots | 70 | 0 |
| First product matches in both | 0 | 10 |
| Exact source | 10 | 0 |
| Exact final | 10 | 0 |
| Exact source, final and visible selection | 0 | 0 |

The checks compare planted cases in this finite fixture. No inference about crawling, indexing, rankings, eligibility, citations, or autonomous discovery follows.
