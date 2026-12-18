# Round 3 · Which day gets the event?

17 December 2026, Taipei. The input is an integer epoch millisecond and a zone index. Each method writes one ISO calendar date string per event. The browser ran offline on a blank page. No polyfills, personal records or network activity enter the timed loop.

## Reproduce

From a checkout containing this directory, install the site's locked dependencies with Bun 1.3.2. The driver used Node 24.19.0 and Playwright 1.59.1. On Debian 13 x64 the browser executable was /usr/lib/chromium/chromium (151.0.7922.173, V8 15.1.206.23). Use the actual executable, since the driver records its SHA-256. The second runtime was the standalone Debian SpiderMonkey shell JavaScript-C140.17.0. No Firefox browser or Safari was measured. Each JSON file records the exact binary hash, fixture hash, host CPU model and sample order. The host was shared, without CPU pinning.

```sh
bun install --frozen-lockfile
cd docs/research/261217-local-day
node summary.mjs
python3 check.py
```

To repeat on Linux x64, supply a Temporal-capable Chromium binary. The shell can be extracted locally without installation. Keep the recorded files intact.

```sh
set -eu
d=$(mktemp -d)
curl -fsSL https://deb.debian.org/debian/pool/main/m/mozjs140/libmozjs-140-dev_140.17.0-1_amd64.deb -o "$d/moz.deb"
echo "a74cfa3d4a5e23c5cee31ff21daeee03d07494838796899ca75bc5a2d05762fb  $d/moz.deb" | sha256sum -c -
dpkg-deb -x "$d/moz.deb" "$d/moz"
browser=/usr/lib/chromium/chromium
shell=$d/moz/usr/lib/x86_64-linux-gnu/mozjs-140/js140
for seed in 17 42 91; do
  if [ "$seed" = 17 ]; then modes="browser shell"; else modes="shell browser"; fi
  for mode in $modes; do
    bin=$browser
    if [ "$mode" = shell ]; then bin=$shell; fi
    node run.mjs "$mode" "$bin" "$seed" > "$d/$mode-$seed.json"
  done
done
node summary.mjs "$d"
```

## What the numbers mean

Each process checks 17 fixed examples, including explicit offsets and both occurrences of 01:30 at the autumn clock change. UTC date slicing fails seven. A 2024-only offset schedule supplies the expected strings for 4,096 equally spaced UTC instants, first in New York alone, then cycling New York, Taipei, Kathmandu and Kiritimati. Python 3.12.14 with system tzdata 2026b checked the examples and the schedule independently. The Python check uses the saved controls and mirrors the input formula. It does not certify either runtime's internal time-zone database. Never extend those constants to other years or places.

Before timing, every method must match every expected string, including the locale-dependent shortcut. A mismatch stops the run. Each round shuffles the two workloads, then shuffles the three methods within each workload. Seeds vary order only. Each new process runs three warm-up rounds and 15 measured rounds. All 648 batches are retained, including 108 warm-ups (negative rounds). Each batch measures the loop, conversions, method calls and stores in a preallocated result array via performance.now(). Checks compare every returned string after the clock stops. Parsing, formatter construction, expected outputs, result-array allocation, browser startup and rendering are excluded. GC, scheduling, timer resolution and deferred string work can affect results.

Summary columns are runtime, seed, zone count, then median milliseconds per 4,096 strings for Temporal, cached formatToParts with field assembly and cached sv-SE format. Two decimal places are for display. The locale shortcut only qualifies on these outputs. A different locale pattern can invalidate it. For each runtime and workload the article takes the middle of the three process medians. This is a warm batch comparison, with no claim about cold latency or a universal winner.

See [TC39 Temporal](https://tc39.es/proposal-temporal/), [ECMA-402](https://tc39.es/ecma402/#sec-intl.datetimeformat.prototype.formattoparts) and [IANA time-zone data](https://www.iana.org/time-zones).
