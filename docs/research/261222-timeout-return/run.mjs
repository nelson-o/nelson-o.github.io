import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'

const timeout = 3000
const home = `<!doctype html><meta charset="utf-8"><title>Quote</title>
<button>Start</button><a href="/away">Details</a><output></output>
<script>
const marker = crypto.randomUUID()
const clock = () => performance.now()
const output = document.querySelector('output')
const receipt = window.receipt = { marker }
let current, quote

function decide() {
  const { signal, deadline } = quote
  const at = clock()
  const now = Date.now()
  const timerAborted = quote.timer.aborted
  const status = current !== quote ? 'superseded'
    : signal.aborted ? signal.reason.name
    : now >= deadline ? 'expired' : 'accepted'
  if (current === quote) output.textContent = status === 'accepted' ? quote.value : '—'
  receipt.decision = { elapsed: now - quote.start, aborted: signal.aborted, status,
    shown: output.textContent, timerAborted, at }
}

onpageshow = event => {
  receipt.persisted = event.persisted
  if (event.persisted && quote) decide()
}
onpagehide = () => { if (quote) receipt.hide = Date.now() - quote.start }
document.querySelector('button').onclick = () => {
  const mode = location.search.slice(1)
  const start = Date.now()
  const timer = AbortSignal.timeout(${timeout})
  const controller = new AbortController()
  const signal = AbortSignal.any([timer, controller.signal])
  current = quote = { start, deadline: start + ${timeout}, value: '42', signal, timer }
  timer.onabort = () => {
    receipt.abort = { at: clock(), elapsed: Date.now() - start, reason: timer.reason.name }
    if (mode === 'foreground') decide()
  }
  if (mode === 'cancel') controller.abort()
  if (mode === 'replace') {
    current = { value: '47' }
    output.textContent = current.value
  }
}
</script>`
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(req.url === '/away' ? '<!doctype html><title>Details</title><p>Details</p>' : home)
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port

async function waitFor(page, predicate) {
  for (let i = 0; i < 160; i++) {
    const state = await page.evaluate(() => window.receipt).catch(error => {
      if (!error.message.includes('Execution context was destroyed')) throw error
    })
    if (state && predicate(state)) return state
    await sleep(50)
  }
  throw Error('Expected event missing')
}

async function sample(browser, mode) {
  const page = await browser.newPage()
  try {
    await page.goto(origin + '/?' + mode)
    const initial = await waitFor(page, s => s.persisted === false)
    await page.getByRole('button', { name: 'Start' }).click()
    let away = 0
    if (mode === 'reload') {
      await page.reload()
    } else if (mode !== 'foreground') {
      await page.getByRole('link', { name: 'Details' }).click()
      await page.waitForURL(origin + '/away')
      const before = performance.now()
      await sleep(['late', 'default'].includes(mode) ? 4000 : 500)
      away = Math.round(performance.now() - before)
      await page.evaluate(() => history.back())
    }
    const s = await waitFor(page, s => s.persisted !== undefined &&
      (mode !== 'foreground' || s.decision))
    const same = initial.marker === s.marker
    const row = { mode, away, persisted: s.persisted, same }
    if (['default', 'reload'].includes(mode)) {
      assert(!same && !s.persisted && !s.decision, 'Expected a new document')
      return row
    }
    assert(same && s.persisted === (mode !== 'foreground'), 'Document was not retained')
    const d = s.decision
    if (mode === 'early' || mode === 'cancel' || mode === 'replace') assert(d.elapsed < timeout)
    if (mode === 'late') assert(d.elapsed >= timeout)
    const expected = { early: 'accepted', cancel: 'AbortError', replace: 'superseded',
      foreground: 'TimeoutError', late: d.aborted ? 'TimeoutError' : 'expired' }
    assert.equal(d.status, expected[mode])
    assert.equal(d.timerAborted, d.status === 'TimeoutError')
    assert.equal(d.aborted, d.timerAborted || mode === 'cancel')
    assert.equal(d.shown, mode === 'early' ? '42' : mode === 'replace' ? '47' : '—')
    Object.assign(row, { hide: s.hide, decision: d.elapsed, aborted: d.aborted,
      timerAborted: d.timerAborted, status: d.status, shown: d.shown })
    if (!['cancel', 'replace'].includes(mode)) {
      const { abort } = await waitFor(page, s => s.abort)
      assert.equal(abort.reason, 'TimeoutError')
      Object.assign(row, { timeout: abort.elapsed, reason: abort.reason,
        gap: Math.round((abort.at - d.at) * 10) / 10 })
    }
    return row
  } finally {
    await page.close()
  }
}

const flag = '--disable-back-forward-cache'
const executablePath = process.env.CHROMIUM || '/usr/bin/chromium'
try {
  for (const defaults of [true, false]) {
    const browser = await chromium.launch({ executablePath,
      ...(defaults ? {} : { ignoreDefaultArgs: [flag] }) })
    try {
      const session = await browser.newBrowserCDPSession()
      const args = await session.send('Browser.getBrowserCommandLine')
      assert.equal(args.arguments.includes(flag), defaults)
      console.log(JSON.stringify({ node: process.version, platform: process.platform,
        arch: process.arch, playwright: createRequire(import.meta.url)('playwright/package.json').version,
        chromium: browser.version(), disableBackForwardCache: defaults }))
      for (let round = 1; round <= 3; round++) {
        const modes = defaults ? ['default'] : ['foreground', 'early', 'late', 'reload', 'cancel', 'replace']
        for (const mode of modes) console.log(JSON.stringify({ round, ...await sample(browser, mode) }))
      }
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
