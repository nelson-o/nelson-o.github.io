import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const dir = process.argv[2] ?? ".";
const fixture = createHash("sha256").update(readFileSync(new URL("./fixture.mjs", import.meta.url))).digest("hex");
for (const mode of ["browser", "shell"]) {
  for (const seed of [17, 42, 91]) {
    const record = JSON.parse(readFileSync(dir + "/" + mode + "-" + seed + ".json", "utf8"));
    assert.equal(record.env.fixture, fixture);
    assert.equal(record.seed, seed);
    assert.equal(record.env.mode, mode);
    assert.equal(record.controls.length, 17);
    assert.equal(record.utcErrors, 7);
    assert.equal(record.rows, 4096);
    assert.equal(record.samples.length, 108);
    for (const width of [1, 4]) {
      const medians = [];
      for (const name of ["temporal", "parts", "display"]) {
        const runs = record.samples.filter(s => s.width === width && s.name === name);
        assert.deepEqual(runs.map(s => s.round), Array.from({ length: 18 }, (_, i) => i - 3));
        assert(runs.every(s => Number.isFinite(s.ms) && s.ms > 0));
        const ms = runs.slice(3).map(s => s.ms).sort((a, b) => a - b);
        medians.push(ms[7].toFixed(2));
      }
      console.log(mode, seed, width, ...medians);
    }
  }
}
