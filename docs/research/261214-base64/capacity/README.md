# What happens to the first invalid character after the buffer fills?

See the [Chromium 156 follow-up](browser.md) for the browser rerun and Blob snapshot controls.

14 December 2026. This follow-up isolates a correctness question from the [timing pilot](../README.md). Only one of three engine families returned the predicted count pair on all the tested exact-fill inputs. All four builds wrote the same bytes.

## A five-character reproduction

```js
const bytes = new Uint8Array(3).fill(0xcc);
try {
  console.log(bytes.setFromBase64("QUJD!", {
    alphabet: "base64", lastChunkHandling: "strict"
  }));
} catch (error) {
  console.log(error.name);
}
console.log([...bytes]);
```

The current [ECMAScript source for the setter](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L43519-L43542) supplies the byte length to the decoder. After decoding `QUJD` the [full-quartet branch](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L43804-L43811) has three bytes and advances the input position to four. With exactly three slots it returns there. With a fourth slot it continues, encounters `!` and reports an error. The setter copies the prefix before throwing. The [published 2026 algorithm](https://tc39.es/ecma262/2026/multipage/indexed-collections.html#sec-frombase64) and [current draft](https://tc39.es/ecma262/multipage/indexed-collections.html#sec-frombase64) agree on this boundary. A [zero-length destination](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L43739-L43740) returns immediately.

## Observations

All rows use the standard `base64` alphabet and a fresh standalone array. Each was run with `lastChunkHandling` set explicitly to `loose`, `strict` and `stop-before-partial`. The observed results were identical across these options within each build. In the table, 4/3 means four characters read and three bytes written. A throw yields no count object. Byte values are hexadecimal.

| Input | Slots | Chromium 151 | Bun 1.3.2 | Bun 1.4.5 | SpiderMonkey 140 | Final bytes in every build |
| --- | ---: | --- | --- | --- | --- | --- |
| `QUJD` | 3 | 4/3 | 4/3 | 4/3 | 4/3 | 41 42 43 |
| `QUJDREVG` | 3 | 4/3 | 4/3 | 4/3 | 4/3 | 41 42 43 |
| `QUJDREVG!` | 3 | 4/3 | 4/3 | 4/3 | 4/3 | 41 42 43 |
| `QUJD!` | 3 | SyntaxError | SyntaxError | SyntaxError | 4/3 | 41 42 43 |
| `QUJD!!!!` | 3 | SyntaxError | SyntaxError | SyntaxError | 4/3 | 41 42 43 |
| `QUJD!!!!` | 4 | SyntaxError | SyntaxError | SyntaxError | SyntaxError | 41 42 43 cc |
| `QUJD!!!!` | 6 | SyntaxError | SyntaxError | SyntaxError | SyntaxError | 41 42 43 cc cc cc |
| `!` | 0 | 0/0 | SyntaxError | 0/0 | 0/0 | empty |
| `aaaa#` through `aaaaaaa#` (4–7 a's) | 3 | SyntaxError | SyntaxError | SyntaxError | 4/3 | 69 a6 9a |
| `aaaaaaaa#` | 3 | 4/3 | 4/3 | 4/3 | 4/3 | 69 a6 9a |

The practical consequence is that neither a successful bounded write nor the bytes left behind tell a caller whether the entire input was valid. Keep scratch data private until success and check consumption before using it as a whole message. The position-dependent behavior alone does not identify the implementation cause.

## Independent Test262 cross-check

[TC39's test change](https://github.com/tc39/test262/pull/4605) covers the exact **boundary**. The pinned [trailing-garbage.js](https://github.com/tc39/test262/blob/e4a5a93b463b02653ce963c58c9fabbfaec528d3/test/built-ins/Uint8Array/prototype/setFromBase64/trailing-garbage.js) uses `aaaa#` and longer strings, a three-byte array, the default alphabet and all three handling options. It expects 4/3 and checks all bytes. It does not literally test `QUJD!!!!`. The custom rows independently test that spelling and finish every case even when a Test262 file stops at its first failure.

| Official file | Chromium | Bun 1.3.2 | Bun 1.4.5 | SpiderMonkey |
| --- | --- | --- | --- | --- |
| trailing-garbage.js | Fail | Fail | Fail | Pass |
| trailing-garbage-empty.js | Pass | Fail | Pass | Pass |
| target-size.js | Pass | Pass | Pass | Pass |
| writes-up-to-error.js | Pass | Pass | Pass | Pass |

Each cell agreed in both default and strict JavaScript script modes. These modes are separate from the decoder's final-chunk option. In the default script, the failures were uncaught SyntaxErrors on `aaaa#` or the empty target with `#`, both at `loose`. Strict script variables stay local to eval. The strict results record the thrown errors without inferring which iteration failed.

[check.mjs](./check.mjs) runs four unmodified, hash-checked files and their Test262 harness dependencies as separate global eval scripts in a fresh page or CLI process per file and script mode. This is a focused harness, not a complete Test262 run. [results.json](./results.json) records 156 individual inputs and 32 file executions. A second run reproduced the full results object. The collector saves discrepancies as evidence. Its exit code alone does not certify passing tests.

## Builds and replay

The Linux x64 host and offline Playwright 1.59.1 setup match the pilot. The driver is Node 24.19.0. Debian Chromium 151.0.7922.173-1~deb13u1 reported V8 15.1.206.23. [Google's release record](https://chromereleases.googleblog.com/2026/08/stable-channel-update-for-desktop_0404570826.html) identifies the matching upstream version. [Bun 1.3.2](https://github.com/oven-sh/bun/releases/tag/bun-v1.3.2) and [1.4.5](https://github.com/oven-sh/bun/releases/tag/bun-v1.4.5) both use [JavaScriptCore](https://bun.com/docs/runtime) with different WebKit revisions. The independent [Debian SpiderMonkey shell](https://packages.debian.org/sid/libmozjs-140-dev) reported JavaScript-C140.17.0. Binary hashes and engine revisions are in the capture. There were no Firefox browser, Safari, mobile, alternate-alphabet or latest V8 checks. No new timings were taken.

Run from this directory after the site's frozen dependency install. Use the same Chromium binary at `/usr/bin/chromium`. The steps below extract the other binaries into temporary storage without installing packages. The Debian digest came from the amd64 package index checked against the signed sid InRelease dated 14 December 2026. Bun archive digests came from the official release assets.

```sh
set -eu
d=$(mktemp -d)
rev=e4a5a93b463b02653ce963c58c9fabbfaec528d3
gh api "repos/tc39/test262/tarball/$rev" > "$d/suite.tar.gz"
tar -xzf "$d/suite.tar.gz" -C "$d" --strip-components=1 --wildcards \
  '*/test/built-ins/Uint8Array/prototype/setFromBase64/*' '*/harness/*'
curl -fsSL https://deb.debian.org/debian/pool/main/m/mozjs140/libmozjs-140-dev_140.17.0-1_amd64.deb -o "$d/moz.deb"
echo "a74cfa3d4a5e23c5cee31ff21daeee03d07494838796899ca75bc5a2d05762fb  $d/moz.deb" | sha256sum -c -
dpkg-deb -x "$d/moz.deb" "$d/moz"
for v in 1.3.2 1.4.5; do
  curl -fsSL "https://github.com/oven-sh/bun/releases/download/bun-v$v/bun-linux-x64.zip" -o "$d/$v.zip"
done
echo "0cb56a4484bd7764a3eef9b9e67ab457840981287b46794974d1e6612cbf6709  $d/1.3.2.zip" | sha256sum -c -
echo "94559b3b528995a49452f9f2404cec74f2efd7d06e0a000a8cd214b02c3666eb  $d/1.4.5.zip" | sha256sum -c -
for v in 1.3.2 1.4.5; do
  unzip -q "$d/$v.zip" bun-linux-x64/bun -d "$d/$v"
done
node check.mjs "$d" "$d/moz/usr/lib/x86_64-linux-gnu/mozjs-140/js140" \
  "$d/1.3.2/bun-linux-x64/bun" "$d/1.4.5/bun-linux-x64/bun" > "$d/results.json"
node -e 'const a=require("node:assert/strict"); a.deepEqual(require(process.argv[1]).results, require("./results.json").results)' "$d/results.json"
```
