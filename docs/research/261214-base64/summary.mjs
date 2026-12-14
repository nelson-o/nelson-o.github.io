import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const captureDir = process.argv[2] ?? fileURLToPath(new URL(".", import.meta.url));
const binaries = ["chromium", "bun"];
const fixtureHash = createHash("sha256").update(readFileSync(new URL("fixture.mjs", import.meta.url))).digest("hex");
const names = ["atobNew", "fromNew", "atobReuse", "setReuse"];
const sizes = new Map([[64, 131072], [4097, 8192], [262143, 128]]);
const datasets = binaries.map((name) => JSON.parse(readFileSync(join(captureDir, name + ".json"), "utf8")));
assert.deepEqual(datasets[0].semantics, datasets[1].semantics);

function median(values) {
  assert.equal(values.length, 16);
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[7] + sorted[8]) / 2;
}

function verify({ host, semantics, samples }) {
  assert.equal(host.fixtureSHA256, fixtureHash);
  assert.equal(semantics.length, 15);
  assert.equal(samples.length, 192);
  for (const row of semantics) {
    assert.equal(row.matchesSpec, JSON.stringify(row.result) === JSON.stringify(row.expected));
    let decoded;
    try {
      decoded = Array.from(atob(row.input), (ch) => ch.charCodeAt(0));
    } catch (error) {
      decoded = error.name;
    }
    assert.deepEqual(row.fallback, decoded);
  }
  const mismatches = semantics.filter((row) => !row.matchesSpec);
  console.log("Capacity discrepancies:", JSON.stringify(mismatches));
  for (let i = 0; i < samples.length; i += 12) {
    const round = samples.slice(i, i + 12);
    for (const [size, count] of sizes) {
      const rows = round.filter((row) => row.size === size);
      assert.equal(rows.length, 4);
      assert.deepEqual(new Set(rows.map((row) => row.name)), new Set(names));
      for (const row of rows) {
        assert.equal(row.iterations, count);
        assert(Number.isFinite(row.elapsedMs) && row.elapsedMs > 0);
        assert.equal(row.checksum, rows[0].checksum);
      }
    }
  }
}

for (const [index, data] of datasets.entries()) {
  console.log(binaries[index]);
  verify(data);
  for (const [size, iterations] of sizes) {
    const rows = data.samples.filter((row) => row.size === size);
    const timings = names.map((name) => {
      const entries = rows.filter((row) => row.name === name);
      for (let pos = 0; pos < 4; pos++)
        assert.equal(rows.filter((row, i) => i % 4 === pos && row.name === name).length, 4);
      return entries.map((row) => row.elapsedMs * 1000 / iterations);
    });
    for (const i of [0, 2]) {
      const left = timings[i], right = timings[i + 1];
      const ratios = left.map((time, round) => time / right[round]);
      console.log(size, names[i], names[i + 1],
        "median us/op", median(left).toFixed(4), median(right).toFixed(4),
        "median paired ratio", median(ratios).toFixed(2),
        "typed faster", ratios.filter((ratio) => ratio > 1).length,
        "typed range", Math.min(...right).toFixed(4), Math.max(...right).toFixed(4));
    }
  }
}
const stripTime = ({ size, name, iterations, checksum }) => [size, name, iterations, checksum];
assert.deepEqual(datasets[0].samples.map(stripTime), datasets[1].samples.map(stripTime));
