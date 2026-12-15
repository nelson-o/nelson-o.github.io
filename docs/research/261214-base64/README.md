# Base64 into a new byte array or a reusable buffer?

Local pilot, 14 December 2026. The decision starts with who owns the bytes. If a caller keeps the result, each decode needs independent storage. If a parser finishes with one block before reading the next, it can reuse a scratch buffer. For the smallest input in Chromium, the choice changed which implementation was faster.

## What happens on a bad input?

Try this in the two measured runtimes.

```js
for (const capacity of [6, 3]) {
  const out = new Uint8Array(capacity).fill(0xcc);
  try {
    console.log(out.setFromBase64("QUJD!!!!", { lastChunkHandling: "strict" }));
  } catch (error) {
    console.log(error.name);
  }
  console.log([...out]);
}
```

Both threw `SyntaxError` in both cases. Six slots held `41 42 43 cc cc cc` in hex. The first three bytes spell ABC. The [ECMAScript 2026 setter](https://tc39.es/ecma262/2026/multipage/indexed-collections.html#sec-uint8array.prototype.setfrombase64) writes decoded bytes before propagating a decoding error. A caught exception can therefore leave a mixture of new and old data.

**The three-slot case merits a separate check.** Both left `41 42 43` and threw. The [2026 FromBase64 algorithm](https://tc39.es/ecma262/2026/multipage/indexed-collections.html#sec-frombase64) returns successfully when a complete quartet exactly fills the destination. That predicts `{ read: 4, written: 3 }` here. This was the only return/error mismatch in 15 setter cases in each runtime, repeated in both captures. The fixture flags it explicitly and checks every destination byte independently. With the same capacity, `QUJDREVG!` did return 4 and 3 in both runtimes. A successful call can leave an invalid suffix unread. The [independent follow-up](./capacity/README.md) checks this boundary against Test262 and a third engine family.

Two more cases explain why the timings use canonical inputs only.

- `QUJDRB==` has nonzero unused bits. Loose decoding and `atob` yielded ABCD. Strict decoding threw after the setter wrote ABC into a six-byte destination.
- `QUJDRA` lacks padding. Loose decoding produced ABCD, strict failed and `stop-before-partial` consumed four characters and wrote ABC. Strict still accepted ASCII whitespace in `QUJD RA==`.

Keep the destination private until decoding succeeds. For a complete message, check that the whole input was consumed and the written count matches the expected length before sharing the written region. If a consumer holds on to that region, a future write can change what it sees. Where whole-input strict validation matters more than reuse, `Uint8Array.fromBase64(text, { lastChunkHandling: "strict" })` avoids a caller-supplied capacity boundary.

## Paired measurements

Times are medians of 16 batch averages in microseconds per decode. Each pair reads **atob plus byte copy / typed-array method**. The final column counts rounds where the typed-array method took less time in the first capture and the replay, respectively. Compare within a row.

| Runtime | Decoded bytes | Destination | First (µs) | Replay (µs) | Faster rounds out of 16 |
| --- | ---: | --- | ---: | ---: | ---: |
| Chromium | 64 | New | 0.358 / 0.626 | 0.364 / 0.735 | 0, 0 |
| Chromium | 64 | Reused | 0.299 / 0.172 | 0.316 / 0.185 | 16, 16 |
| Chromium | 4,097 | New | 14.264 / 3.162 | 15.613 / 3.857 | 16, 16 |
| Chromium | 4,097 | Reused | 9.814 / 0.305 | 9.998 / 0.317 | 16, 16 |
| Chromium | 262,143 | New | 876.563 / 146.094 | 871.484 / 166.016 | 16, 16 |
| Chromium | 262,143 | Reused | 684.375 / 10.156 | 687.109 / 10.156 | 16, 16 |
| Bun | 64 | New | 0.150 / 0.081 | 0.131 / 0.081 | 16, 16 |
| Bun | 64 | Reused | 0.110 / 0.083 | 0.131 / 0.079 | 16, 16 |
| Bun | 4,097 | New | 6.325 / 1.119 | 5.190 / 1.110 | 16, 16 |
| Bun | 4,097 | Reused | 4.555 / 0.222 | 5.946 / 0.212 | 16, 16 |
| Bun | 262,143 | New | 386.312 / 44.512 | 284.617 / 39.029 | 15, 16 |
| Bun | 262,143 | Reused | 286.534 / 9.778 | 356.711 / 9.483 | 16, 16 |

Bun favored both typed-array paths at 64 bytes. With larger inputs both runtimes favored them on median, but individual batches varied. For example, Bun's first 262,143-byte allocating typed-array batches ranged from 34.7 to 686.6 µs per operation. The shortest Chromium batch lasted only 1.2 ms. Timer resolution, shared CPU scheduling, JIT and garbage collection can affect these measurements. Their individual contributions were not measured.

## How to repeat

Start in the site checkout with its frozen dependencies. The Linux driver expects Debian Chromium 151.0.7922.173 at `/usr/bin/chromium` (V8 15.1.206.23), Playwright 1.59.1, Node 24.19.0 and Bun 1.3.2. The original machine ran Debian 13 x64, kernel 6.18.64, AMD EPYC 9V74, with a cgroup CPU quota of 400000 µs per 100000 µs. Each JSON records UTC start, binary and fixture SHA-256, engine revision, probes and samples in execution order.

```sh
set -eu
dir=docs/research/261214-base64
node "$dir/summary.mjs"
node "$dir/summary.mjs" "$dir/replay"
bun install --frozen-lockfile
capture=$(mktemp -d)
node "$dir/run.mjs" > "$capture/chromium.json"
bun "$dir/run.mjs" > "$capture/bun.json"
node "$dir/summary.mjs" "$capture"
```

The Node driver ran the fixture in a fresh offline headless Chromium page with service workers blocked and no cross-origin isolation. Node itself lacked both typed-array methods. Bun ran the same function directly in a separate process. Each capture ran Chromium then Bun. A second capture used fresh processes. The summary checks the fixture hash, semantic agreement, baseline results against Node's `atob`, balanced positions, sample counts and matching checksums. It also reports median paired ratios by dividing the baseline time by the typed-array time within each round before taking the median.

- The new-output baseline calls `atob`, allocates an exact-length array and copies bytes with an indexed `charCodeAt` loop. Its counterpart calls `Uint8Array.fromBase64`. The reuse baseline makes the same copy into existing storage. Its counterpart uses `setFromBase64` and checks both counts on every call. Reuse still permits intermediate strings and result objects.
- Four distinct inputs rotate per size. An LCG seeded with `0xb64` generates bytes and `btoa` encodes them outside the timer. The three sizes require two, one and zero padding characters. All 48 method/input combinations per process must match the original bytes and expected ownership before timing. Two sentinel bytes on each side of the destination must survive all probes and batches.
- Each cell warms up twice. The schedule uses seed `0x261214`, shuffled sizes and four blocks of rotated method orders. Each method occupies each position four times. Batches contain 131,072, 8,192 or 128 operations in ascending size order. The timer includes a varying byte read and checksum addition per call. Each batch checksum is compared to the original source bytes after timing.
- Only valid standard-alphabet inputs with default decoding were timed. The 768 retained batches measure repeated in-memory decoding. They cannot predict application latency, allocation volume, invalid-input throughput, mobile performance or Safari behavior.

## Standards and support checked 14 December 2026

The [TC39 proposal](https://github.com/tc39/proposal-arraybuffer-base64) reached Stage 4. MDN records September 2025 Baseline availability for [fromBase64](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Uint8Array/fromBase64) and [setFromBase64](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Uint8Array/setFromBase64). Check both methods in the actual runtime. [HTML's atob](https://html.spec.whatwg.org/multipage/webappapis.html#dom-atob) uses [forgiving Base64 decoding](https://infra.spec.whatwg.org/#forgiving-base64-decode), so a byte-for-byte match on valid data does not make it a strict validator.
