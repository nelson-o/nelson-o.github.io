import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const [binary, root] = process.argv.slice(2);
assert(root, "Pass the Chromium binary and extracted Test262 root");
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
function read(file, digest) {
  assert.equal(sha(file), digest, String(file));
  return readFileSync(file, "utf8");
}
const digest = sha(binary);
assert.equal(digest, "694181a5c37e85e61eda9bf8d6ca7c36e4eeb9a925a60b2aaaf8901b4a799332");
const pilot = JSON.parse(read(new URL("./results.json", import.meta.url),
  "3a179b97d06ab3b3a0df5623cbae7697d301503b1951ba7675c17497f9be1c4d"));
const vectors = pilot.results.chromium.rows.map(({ input, capacity, alphabet, lastChunkHandling }) =>
  ({ input, capacity, alphabet, lastChunkHandling }));
assert.equal(vectors.length, 39);
for (const lastChunkHandling of ["loose", "strict", "stop-before-partial"]) {
  vectors.push({input: "QUJD!", capacity: 4, alphabet: "base64", lastChunkHandling});
}
const harness = [
  read(join(root, "harness/sta.js"), "1930c54af79455c484799f43e9a28e2b2f15c40d0917c9941ca54e26db243f35"),
  read(join(root, "harness/assert.js"), "206e274ca325eb8a652e3911c3fbd090e2480d11ed7579dc17a5d17a2360ed48"),
];
const tests = {
  "trailing-garbage.js": "a71b45ce1744bcc73f624aee88c8a5ca4b2948cb0dabc71c1286b0ab5bbf219e",
  "trailing-garbage-empty.js": "c7e378a945b612e14ab04299db6bb7cd221ce7669428e94c40858666757d0fa5",
};

function probe(cases) {
  return cases.map(({ input, capacity, alphabet, lastChunkHandling }) => {
    const dest = new Uint8Array(capacity).fill(0xcc);
    let outcome;
    try {
      outcome = dest.setFromBase64(input, { alphabet, lastChunkHandling });
    } catch (error) {
      outcome = { error: error.name };
    }
    return { input, capacity, alphabet, lastChunkHandling, outcome, bytes: [...dest] };
  });
}

async function snapshot() {
  const buffer = new Uint8Array(9).fill(0xcc);
  const dest = buffer.subarray(1, 8);
  const options = { alphabet: "base64", lastChunkHandling: "strict" };
  const records = ["AP+AQUI=", "eHk="].map((text) => {
    const decoded = Uint8Array.fromBase64(text, options);
    const { read, written } = dest.setFromBase64(text, options);
    const allocated = new Blob([decoded]);
    const reused = new Blob([dest.subarray(0, written)]);
    return { text, read, written, backing: [...buffer], allocated, reused };
  });
  // Read every Blob only after the shorter decode has overwritten the shared destination.
  const inspect = async (blob) => ({ size: blob.size, bytes: [...new Uint8Array(await blob.arrayBuffer())] });
  return Promise.all(records.map(async ({ allocated, reused, ...rest }) =>
    ({ ...rest, allocated: await inspect(allocated), reused: await inspect(reused) })));
}

const started = new Date().toISOString();
const browser = await chromium.launch({ executablePath: binary, headless: true });
try {
  const ctx = await browser.newContext({ offline: true, serviceWorkers: "block" });
  const cdp = await browser.newBrowserCDPSession();
  const { product, revision, jsVersion } = await cdp.send("Browser.getVersion");
  const page = await ctx.newPage();
  const rows = await page.evaluate(probe, vectors);
  for (const row of rows) {
    const { capacity, input } = row;
    const bytes = input.startsWith("aaaa") ? [105, 166, 154] : [65, 66, 67];
    assert.deepEqual(row.bytes, capacity ? bytes.concat(Array(capacity - 3).fill(204)) : []);
    const prediction = capacity === 0 ? { read: 0, written: 0 } :
      capacity === 3 ? { read: 4, written: 3 } : { error: "SyntaxError" };
    row.matchesPrediction = JSON.stringify(row.outcome) === JSON.stringify(prediction);
  }
  const blobs = await page.evaluate(snapshot);
  const expected = [[0, 255, 128, 65, 66], [120, 121]];
  const storage = Array(9).fill(204);
  for (const [i, record] of blobs.entries()) {
    assert.equal(record.read, record.text.length);
    assert.equal(record.written, expected[i].length);
    storage.splice(1, record.written, ...expected[i]);
    assert.deepEqual(record.backing, storage);
    assert.deepEqual(record.allocated, { size: expected[i].length, bytes: expected[i] });
    assert.deepEqual(record.reused, record.allocated);
  }
  const test262 = {};
  for (const [name, hash] of Object.entries(tests)) {
    const file = read(join(root, "test/built-ins/Uint8Array/prototype/setFromBase64", name), hash);
    for (const mode of ["default", "strict"]) {
      const fresh = await ctx.newPage();
      const source = mode === "strict" ? '"use strict";\n' + file : file;
      test262[name + "/" + mode] = await fresh.evaluate((scripts) => {
        try {
          for (const script of scripts) globalThis.eval(script);
          return { passed: true };
        } catch (error) {
          return { passed: false, error: String(error), input: globalThis.valid ?? globalThis.string,
            handling: globalThis.lastChunkHandling };
        }
      }, [...harness, source]);
      await fresh.close();
    }
  }
  const metadata = { started, product, revision, jsVersion, digest, driver: process.version,
    script: sha(new URL(import.meta.url)), test262Revision: pilot.header.revision };
  const formatted = JSON.stringify({ metadata, test262, blobs }, null, 2);
  console.log(formatted.slice(0, -2) + ',\n  "rows": [\n    ' +
    rows.map((row) => JSON.stringify(row)).join(",\n    ") + "\n  ]\n}");
} finally {
  await browser.close();
}
