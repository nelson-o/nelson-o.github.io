# Does the result change on a newer Chromium build?

14 December 2026. [Debian Chromium](https://packages.debian.org/trixie/chromium) 156.0.8078.149-1~deb13u1, headless on Linux x64, reproduced all 39 earlier observations. The browser identified V8 15.6.75.103 through the DevTools protocol. The package came from Debian 13 stable-security. That identifies the distribution channel, without claiming the latest upstream Chrome or V8. Direct Chrome for Testing and Mozilla version-feed requests returned HTTP 403.

## What the browser returned

The [capture](browser.json) contains 42 cases, two Test262 files in two JavaScript modes each and a separate Blob experiment. A fresh process repeated every result. All three decoder options (`loose`, `strict` and `stop-before-partial`) agreed on these inputs with alphabet `base64`.

| Input | Capacity | Observed | Final bytes, hex |
| --- | ---: | --- | --- |
| `QUJDREVG` or `QUJDREVG!` | 3 | read 4, written 3 | 41 42 43 |
| `QUJD!` or `QUJD!!!!` | 3 | SyntaxError | 41 42 43 |
| `QUJD!` or `QUJD!!!!` | 4 | SyntaxError | 41 42 43 cc |

The [full-quartet return](https://github.com/tc39/ecma262/blob/7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1/spec.html#L43804-L43811) predicts success when the array is exactly full. With one spare slot, the decoder reaches the invalid character and the throw is expected. No count object is returned on an exception. The 18 prediction mismatches were confined to exact-fill cases. The new three cases add the four-slot control for the single `!` suffix.

The official [trailing-garbage.js](https://github.com/tc39/test262/blob/e4a5a93b463b02653ce963c58c9fabbfaec528d3/test/built-ins/Uint8Array/prototype/setFromBase64/trailing-garbage.js) failed in both script modes. The default script exposed the first failing input as `aaaa#` in loose decoding mode. The empty-array control passed twice. This scoped check cannot identify an implementation cause. A proposed prior v8-dev report could not be read and is excluded from the evidence.

## Does a Blob preserve decoded bytes?

The [File API's Blob constructor](https://www.w3.org/TR/FileAPI/#constructorBlob) takes a copy of bytes from a buffer source. For each valid input the page compared a Blob made from the allocating decoder with a Blob made from a view of a reused seven-byte destination at offset one. It used strict decoding, checked the input count and expected output length, and passed precisely the written range to the constructor.

```js
const { read, written } = dest.setFromBase64(text, options);
if (read !== text.length || written !== expectedLength) throw new Error("Incomplete decode");
const snapshot = new Blob([dest.subarray(0, written)]);
```

Both paths created the first Blob before the second decode. The page deferred every Blob read until after the overwrite. The first pair still held `00 ff 80 41 42`. The second pair contained exactly `78 79`. The reused array still had `80 41 42` beyond the new output. Passing the entire array would include those stale bytes. Guard bytes were unchanged. This tests observable snapshot behavior only, without timing or memory-allocation claims.

## Limits

The [Debian Firefox ESR](https://packages.debian.org/trixie/firefox-esr) binary reported 153.9.0esr (package 153.9.0esr-1~deb13u1, build 20261202012535). An isolated headless launch with a fresh profile logged `Sandbox: writing /proc/self/uid_map: EROFS` and did not reach a loopback smoke page before the 14-second timeout. No Firefox result was obtained. The [WebKit expectations file](https://chromium.googlesource.com/external/github.com/WebKit/webkit/+/e34ff35ba2aa7188004c6e2c546f09d356c2a9f3/JSTests/test262/expectations.yaml#586) at that revision lists SyntaxError for the trailing-garbage test in both script modes. This is source evidence only. Native Safari was unavailable on Linux.

## Reproduce

Use this directory, the site's frozen dependencies, Node 24.19.0, Playwright 1.59.1 and Debian 13 amd64. The package hashes below were verified through Debian's signed trixie-security InRelease dated 13 December 2026 22:15:18 UTC. Extract to temporary storage. The browser context runs offline. The driver records Test262 failures as observations, so inspect the file results separately from the command's exit status.

```sh
set -eu
d=$(mktemp -d)
rev=e4a5a93b463b02653ce963c58c9fabbfaec528d3
gh api "repos/tc39/test262/tarball/$rev" > "$d/suite.tar.gz"
tar -xzf "$d/suite.tar.gz" -C "$d" --strip-components=1 --wildcards \
  '*/test/built-ins/Uint8Array/prototype/setFromBase64/*' '*/harness/*'
base=https://deb.debian.org/debian-security/pool/updates/main/c/chromium
for pkg in chromium chromium-common; do
  curl -fsSL "$base/${pkg}_156.0.8078.149-1~deb13u1_amd64.deb" -o "$d/$pkg.deb"
done
echo "1d901a16f457fd451e817d84a806f67e74575c13b59a9ada23fe9040fac32399  $d/chromium.deb" | sha256sum -c -
echo "e2fc6da8ca5ca6687f22335ab1033a345b8ca5e9035c51f35b7ba5c4e97110e3  $d/chromium-common.deb" | sha256sum -c -
for pkg in chromium chromium-common; do
  dpkg-deb -x "$d/$pkg.deb" "$d/browsers"
done
node browser.mjs "$d/browsers/usr/lib/chromium/chromium" "$d" > "$d/capture.json"
node -e 'const a=require("node:assert/strict"),x=require(process.argv[1]),y=require("./browser.json"); for(const r of [x,y]) delete r.metadata.started; a.deepEqual(x,y)' "$d/capture.json"
```
