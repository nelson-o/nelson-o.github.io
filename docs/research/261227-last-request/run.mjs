import { chromium, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'

const html = await readFile(new URL('map.html', import.meta.url))
const browser = await chromium.launch()
const versions = { node: process.version, chromium: browser.version(),
  playwright: createRequire(import.meta.url)('@playwright/test/package.json').version }
const viewport = { width: 390, height: 640 }

async function visit(mode) {
  const timeline = [], errors = [], requests = new Map()
  const record = (...event) => timeline.push(event)
  let release
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    if (req.method === 'GET' && req.url === '/') {
      res.setHeader('Content-Type', 'text/html')
      return res.end(html)
    }
    if (req.method !== 'POST' || !['/stats', '/choice'].includes(req.url)) {
      res.writeHead(404).end()
      return
    }
    let body = ''
    for await (const chunk of req) body += chunk
    record('received', req.url, body)
    if (mode !== 'fast' && body === 'map-open' && !release) {
      release = () => res.end('ok')
    } else res.end('ok')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const origin = 'http://127.0.0.1:' + server.address().port
  const page = await browser.newPage({ viewport, locale: 'en-US', serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  page.on('pageerror', e => errors.push(e.message))
  page.on('requestfailed', req => errors.push(req.url()))
  page.on('request', req => {
    const url = new URL(req.url())
    if (url.origin !== origin) errors.push('unexpected origin')
    if (req.method() === 'GET' && url.pathname === '/') return
    const id = requests.size + 1
    requests.set(req, id)
    record('issued', id, req.method(), url.pathname + url.search, req.postData())
  })
  page.on('response', res => {
    if (requests.has(res.request())) record('response', requests.get(res.request()), res.status())
  })
  page.on('requestfinished', req => {
    if (requests.has(req)) record('finished', requests.get(req))
  })
  const toggle = page.getByRole('checkbox', { name: 'Optional map statistics' })
  const state = async name => record(name, await toggle.isChecked(),
    await page.evaluate(() => localStorage.getItem('statistics')), await page.locator('#choice').innerText())
  const finished = () => timeline.filter(([event]) => event === 'finished').length
  try {
    await page.goto(origin + '/#' + mode)
    await state('fresh')
    await toggle.check()
    await state('enabled')
    await page.getByRole('button', { name: 'Open map' }).click()
    if (mode === 'fast') {
      await expect(page.locator('#map')).toHaveText('Map ready')
      await expect.poll(finished).toBe(2)
    } else {
      await expect.poll(() => Boolean(release) && requests.size === 1).toBe(true)
    }
    record('before-click')
    await toggle.uncheck()
    await expect(page.locator('#choice')).toHaveText('Saved off')
    await state('off')
    if (release) {
      record('release')
      release()
    }
    await expect(page.locator('#map')).toHaveText('Map ready')
    record('map-ready')
    await page.getByRole('button', { name: 'Show legend' }).click()
    await expect(page.locator('#key')).toHaveText('Blue means water')
    await expect.poll(finished).toBe(requests.size)
    record('legend-ready')
    await page.reload()
    await state('reloaded')
    assert.deepEqual(errors, [])
    return timeline
  } finally {
    await page.close()
    server.closeAllConnections()
    server.close()
  }
}

try {
  const order = ['fast', 'queued', 'guard', 'listener', 'repeat']
  for (let round = 0; round < 6; round++) {
    const modes = round === 5 ? order.toReversed() : order.slice(round).concat(order.slice(0, round))
    for (const mode of modes) {
      const timeline = await visit(mode)
      console.log(JSON.stringify({ versions, viewport, round, mode, timeline }))
    }
  }
} finally { await browser.close() }
