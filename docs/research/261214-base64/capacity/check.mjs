import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const [root, shell, bun132, bun145] = process.argv.slice(2);
assert(bun145, "Expected Test262 root, js140, Bun 1.3.2 and Bun 1.4.5 paths");
const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const revision = "e4a5a93b463b02653ce963c58c9fabbfaec528d3";
const tests = "test/built-ins/Uint8Array/prototype/setFromBase64/";
const hashes = {
  "sta.js": "1930c54af79455c484799f43e9a28e2b2f15c40d0917c9941ca54e26db243f35",
  "assert.js": "206e274ca325eb8a652e3911c3fbd090e2480d11ed7579dc17a5d17a2360ed48",
  "compareArray.js": "3330423fe116cd96db70077d194471319ae9767ba1c8e2f73d7c133c5204509d",
  "trailing-garbage.js": "a71b45ce1744bcc73f624aee88c8a5ca4b2948cb0dabc71c1286b0ab5bbf219e",
  "trailing-garbage-empty.js": "c7e378a945b612e14ab04299db6bb7cd221ce7669428e94c40858666757d0fa5",
  "target-size.js": "646f826c39f8651da4b46939164bfaeaf2269498b42826626b1ac295d62b4a11",
  "writes-up-to-error.js": "c1f06229af8b358201443040644db1c219028dcce782247a23fd52c5d8c83ebf",
};
function load(dir, file) {
  const path = join(root, dir, file);
  assert.equal(sha(path), hashes[file], file);
  return readFileSync(path, "utf8");
}
const base = ["sta.js", "assert.js"].map((name) => load("harness", name));
const probes = {};
for (const file of Object.keys(hashes).slice(3)) {
  const source = load(tests, file);
  const setup = source.includes("includes: [compareArray.js]")
    ? [...base, load("harness", "compareArray.js")] : base;
  for (const mode of ["default", "strict"]) {
    const script = mode === "strict" ? '"use strict";\n' + source : source;
    probes[file + "/" + mode] = [...setup, script];
  }
}

// No shared state, subarray or timed loop from the performance pilot.
function observe() {
  const results = [];
  for (const [input, capacity] of [
    ["QUJD", 3], ["QUJDREVG", 3], ["QUJDREVG!", 3], ["QUJD!", 3],
    ["QUJD!!!!", 3], ["QUJD!!!!", 4], ["QUJD!!!!", 6], ["!", 0],
    ["aaaa#", 3], ["aaaaa#", 3], ["aaaaaa#", 3], ["aaaaaaa#", 3], ["aaaaaaaa#", 3],
  ]) {
    for (const lastChunkHandling of ["loose", "strict", "stop-before-partial"]) {
      const options = { alphabet: "base64", lastChunkHandling };
      const out = new Uint8Array(capacity).fill(204);
      let outcome;
      try {
        outcome = out.setFromBase64(input, options);
      } catch (error) {
        outcome = { error: error.name };
      }
      results.push({ input, capacity, ...options, outcome, bytes: Array.from(out) });
    }
  }
  return results;
}

// Separate global scripts for the harness and test. Each invocation gets a fresh page or process.
function evaluate(scripts) {
  try {
    for (const script of scripts) globalThis.eval(script);
    return { passed: true };
  } catch (error) {
    return { passed: false, error: String(error), input: globalThis.valid ?? globalThis.string, handling: globalThis.lastChunkHandling };
  }
}

async function capture(run) {
  const rows = await run(observe);
  assert.equal(rows.length, 39);
  const test262 = {};
  for (const [name, scripts] of Object.entries(probes)) test262[name] = await run(evaluate, scripts);
  return { rows, test262 };
}
function cli(binary, digest) {
  assert.equal(sha(binary), digest);
  const invoke = (source) => execFileSync(binary, ["-e", source], { encoding: "utf8" }).trim();
  const version = execFileSync(binary, ["--version"], { encoding: "utf8" }).trim();
  const engine = JSON.parse(invoke('console.log(JSON.stringify(globalThis.Bun ? {revision:Bun.revision,webkit:process.versions.webkit} : {}))'));
  const run = (fn, scripts = []) => JSON.parse(invoke(
    "console.log(JSON.stringify((" + fn + ")(" + JSON.stringify(scripts) + ")))"
  ));
  return { metadata: { version, ...engine, digest }, run };
}

const binaries = {
  spidermonkey: cli(shell, "3525a340d99114f82019645f55dbe74e99f144880660893ae10ed8254412fa7b"),
  bun132: cli(bun132, "89ec564b446d8e6c19622bc969700e7918b1eab9a09a479e9a9f7dda29462b8c"),
  bun145: cli(bun145, "f05d28a3862f4b84395c7fa32480b835dd47482e80b7e7a49a115227f0c06083"),
};
const started = new Date().toISOString();
const results = {};
const digest = sha("/usr/lib/chromium/chromium");
assert.equal(digest, "d387400aaf740ccb75e5e996a34aa0940e6e97683a4eabd6ae34c1eed6804723");
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", headless: true });
try {
  const context = await browser.newContext({ offline: true, serviceWorkers: "block" });
  const cdp = await browser.newBrowserCDPSession();
  const { product, jsVersion, revision } = await cdp.send("Browser.getVersion");
  const data = await capture(async (fn, scripts) => {
    const page = await context.newPage();
    try { return await page.evaluate(fn, scripts); } finally { await page.close(); }
  });
  results.chromium = { metadata: { product, jsVersion, revision, digest }, ...data };
} finally {
  await browser.close();
}
for (const [name, { metadata, run }] of Object.entries(binaries)) {
  results[name] = { metadata, ...await capture(run) };
}
// Predictions only for the small, enumerated vectors above. Report mismatches as data.
for (const { rows } of Object.values(results)) {
  for (const row of rows) {
    const { capacity, input } = row;
    const prefix = input.startsWith("aaaa") ? [105, 166, 154] : [65, 66, 67];
    const bytes = capacity === 0 ? [] : prefix.concat(Array(capacity - 3).fill(204));
    assert.deepEqual(row.bytes, bytes);
    const predicted = capacity === 0 ? { read: 0, written: 0 } :
      capacity === 3 ? { read: 4, written: 3 } : { error: "SyntaxError" };
    row.matchesPrediction = JSON.stringify(row.outcome) === JSON.stringify(predicted);
  }
}
const header = { started, revision, driver: process.version, script: sha(new URL(import.meta.url)) };
const sections = Object.entries(results).map(([name, { metadata, rows, test262 }]) => {
  const lines = rows.map((row) => JSON.stringify(row)).join(",\n      ");
  const cases = Object.entries(test262).map(([key, value]) => JSON.stringify(key) + ": " + JSON.stringify(value));
  return `    "${name}": {
    "metadata": ${JSON.stringify(metadata)},
    "rows": [
      ${lines}
    ],
    "test262": {
      ${cases.join(",\n      ")}
    }
  }`;
});
console.log(`{
  "header": ${JSON.stringify(header)},
  "results": {
${sections.join(",\n")}
  }
}`);
