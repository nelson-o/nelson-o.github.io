import { chromium } from 'playwright';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const files = JSON.parse(readFileSync(new URL('./editions.json', import.meta.url)));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const types = { '/': 'text/html', '/rooms.mjs': 'text/javascript', '/build.json': 'application/json' };
// The server selects one edition at a time. Change it only between completed steps.
const sequences = ['BBBB', 'BAAB', 'BBAB', 'BBBC', 'BCCB', 'BABB', 'BBCB'];
const viewport = { width: 390, height: 700 };
const browser = await chromium.launch();
const reverse = process.argv.includes('--reverse');
console.log(JSON.stringify({ chromium: browser.version(), node: process.version, viewport, reverse }));
try {
  for (let round = 0; round < 5; ++round) {
    for (let j = 0; j < sequences.length; ++j) {
      const step = (j + 3 * round) % sequences.length;
      const plan = sequences[reverse ? sequences.length - 1 - step : step];
      console.log(JSON.stringify({ round, plan, ...await visit(plan) }));
    }
  }
} finally {
  await browser.close();
}

async function visit(plan) {
  const origin = [], responses = [], errors = [];
  let serving = plan[0];
  const server = createServer((req, res) => {
    const path = req.url;
    const body = files[serving][path];
    if (!body || req.method !== 'GET') {
      errors.push(path);
      res.writeHead(404).end();
      return;
    }
    origin.push([path, serving, sha(body)]);
    res.writeHead(200, { 'Content-Type': types[path], 'Cache-Control': 'no-store' }).end(body);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  async function probe() {
    const res = await fetch(base + '/build.json', { redirect: 'error' });
    const bytes = await res.text();
    return [res.status, JSON.parse(bytes).release, sha(bytes)];
  }
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  try {
    const first = await probe();
    serving = plan[1];
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('requestfailed', req => errors.push(req.url()));
    page.on('response', res => responses.push(new URL(res.url()).pathname));
    const doc = await page.goto(base + '/');
    const html = sha(await doc.body());
    const meta = await page.locator('meta[name="release"]').getAttribute('content');
    const out = page.locator('output');
    assert.equal(await out.textContent(), '');
    assert.deepEqual(responses, ['/']);
    assert.equal(origin.length, 2);
    serving = plan[2];
    const pending = page.waitForResponse(base + '/rooms.mjs');
    await page.getByRole('button', { name: 'Find choir room', exact: true }).click();
    const scriptResponse = await pending;
    const code = sha(await scriptResponse.body());
    await out.waitFor({ state: 'visible' });
    const room = await out.innerText();
    serving = plan[3];
    const last = await probe();
    assert.deepEqual(errors, []);
    assert.deepEqual(responses, ['/', '/rooms.mjs']);
    return { first, meta, responses, statuses: [doc.status(), scriptResponse.status()], html, code, room, last, origin };
  } finally {
    await context.close();
    server.close();
    server.closeAllConnections();
  }
}
