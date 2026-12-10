import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const require = createRequire(import.meta.url);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
const measurements = [];
const fixture = readFileSync(new URL("fixture.html", import.meta.url), "utf8");
const median = values => [...values].sort((a,b) => a-b)[Math.floor(values.length/2)];

try {
  assert.equal(browser.version(), "151.0.7922.173");
  for (let round = 0; round < 6; round++) {
    for (const load of (round % 2 ? [24, 0] : [0, 24])) {
      for (const mode of (round % 2 ? ["fallback", "timeline"] : ["timeline", "fallback"])) {
        const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
        await page.setContent(fixture);
        await page.evaluate(mode => window.setup(mode), mode);
        const parity = [];
        for (const offset of [0, 1800, 3600, 5400, 7200, 0]) {
          await page.evaluate(y => scrollTo(0, y), offset);
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
          const sample = await page.evaluate(() => window.sample());
          assert.equal(sample.y, offset);
          assert.ok(Math.abs(sample.width - 800 * offset / 7200) <= 1);
          parity.push(sample.width);
        }
        const cdp = await page.context().newCDPSession(page);
        await page.evaluate(ms => window.start(ms), load);
        await cdp.send("Input.synthesizeScrollGesture", { x: 400, y: 400, yDistance: -2400, speed: 1600, gestureSourceType: "mouse", preventFling: true });
        const result = await page.evaluate(() => window.stop());
        assert.ok(Math.abs(result.y - 2400) <= 2);
        assert.ok(Math.abs(result.width - 800 * result.y / 7200) <= 1);
        measurements.push({round: round+1, mode, load, parity, ...result});
        await page.close();
      }
    }
  }
  const summary = [];
  for (const load of [0,24]) for (const mode of ["timeline","fallback"]) {
    const rows = measurements.filter(r => r.mode === mode && r.load === load);
    const middle = field => (median(rows.map(r=>r[field])) + [...rows].sort((a,b)=>a[field]-b[field])[2][field])/2;
    summary.push({mode,load,medianP95Ms:middle("p95Ms"),medianWrites:middle("writes"),medianBusyMs:middle("busyMs")});
  }
  console.log(JSON.stringify({browser:browser.version(),playwright:require("playwright/package.json").version,node:process.version,summary,measurements},null,2));
} finally { await browser.close(); }
