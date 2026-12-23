import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'
import { cart } from './cart.mjs'

// Contract fixed outside the shop. Labels never depend on what the page reports.
const truth = { normal: true, tint: true, missing: false, glass: false,
  skip: false, inert: false, wrong: false }
const cases = Object.keys(truth)
const paths = ['mouse', 'Enter', 'Space']
const options = { viewport: { width: 390, height: 600 }, deviceScaleFactor: 1,
  locale: 'en-US', colorScheme: 'light', reducedMotion: 'reduce' }
const rows = []
const scores = []
const capture = process.argv[2]
if (capture) await mkdir(capture, { recursive: true })
const browser = await chromium.launch()
console.error(JSON.stringify({ node: process.version, os: process.platform, arch: process.arch,
  playwright: createRequire(import.meta.url)('playwright/package.json').version,
  chromium: browser.version(), ...options }))

async function open(html) {
  const page = await browser.newPage(options)
  await page.setContent(html)
  await page.evaluate(() => document.fonts.ready)
  return page
}

async function screenshot(page, file) {
  const png = await page.screenshot({ animations: 'disabled' })
  if (capture && file) await writeFile(capture + '/' + file + '.png', png)
  return png.toString('base64')
}

async function compare(page, image, reference) {
  return page.evaluate(async ([a, b]) => {
    async function pixels(url) {
      const img = new Image()
      img.src = 'data:image/png;base64,' + url
      await img.decode()
      const canvas = document.createElement('canvas')
      canvas.width = img.width
      canvas.height = img.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      return ctx.getImageData(0, 0, img.width, img.height).data
    }
    const [one, two] = await Promise.all([pixels(a), pixels(b)])
    if (one.length !== two.length) throw Error('Mismatched dimensions')
    let n = 0
    for (let i = 0; i < one.length; i += 4) {
      if (one[i] !== two[i] || one[i+1] !== two[i+1] ||
          one[i+2] !== two[i+2] || one[i+3] !== two[i+3]) n++
    }
    return n
  }, [image, reference])
}

async function reference(sizes) {
  const p = await open(cart('normal', sizes))
  try { return await screenshot(p) } finally { await p.close() }
}

async function journey(round, variant, path, before, after) {
  const p = await open(cart(variant))
  const errors = []
  p.on('pageerror', error => errors.push(error.message))
  try {
    const target = p.getByRole('button', { name: 'Remove tee L', exact: true })
    const dom = await target.count() === 1 && await target.isVisible() && await target.isEnabled()
    assert.deepEqual(await p.locator('li span').allTextContents(), ['Everyday tee · S', 'Everyday tee · L'])
    assert.equal(await p.locator('output').innerText(), '2')
    const name = round === 1 && path === 'mouse' ? variant : ''
    const pre = await compare(p, await screenshot(p, name && name + '-before'), before)
    await p.evaluate(() => {
      window.hits = []
      document.addEventListener('click', e => {
        if (e.isTrusted) window.hits.push(e.target.getAttribute('aria-label') || e.target.id)
      }, true)
    })
    let trace = []
    if (path === 'mouse') {
      const box = dom && await target.boundingBox()
      if (box) await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
    } else {
      // Start at the document, stop at the end marker. Never focus a locator by script.
      for (let i = 0; i < 3; i++) {
        await p.keyboard.press('Tab')
        const focus = await p.evaluate(() =>
          document.activeElement.getAttribute('aria-label') || document.activeElement.tagName)
        trace.push(focus)
        if (focus === 'A') break
        if (focus === 'Remove tee L') {
          await p.keyboard.press(path)
          break
        }
      }
    }
    const hits = await p.evaluate(() => window.hits)
    const hit = hits.length === 1 && hits[0] === 'Remove tee L'
    const count = await p.locator('output').innerText()
    const remaining = await p.locator('li').evaluateAll(items =>
      items.map(item => item.dataset.line + '/' + item.querySelector('span').innerText))
    const post = await compare(p, await screenshot(p, name && name + '-after'), after)
    assert.deepEqual(errors, [])
    const exact = hit && count === '1' && remaining.length === 1 &&
      remaining[0] === 'tee-S/Everyday tee · S' && await p.locator('li span').isVisible()
    rows.push({ round, variant, path, pre, dom, focus: trace.join('>'), clicks: hits.join('|'),
      count, remaining: remaining.join('|'), post, exact })
    return { pixels: pre === 0, dom, hit, count: hit && count === '1',
      after: post === 0, mouseOnly: path !== 'mouse' || exact, exact }
  } finally { await p.close() }
}

try {
  const before = await reference(['S', 'L'])
  const after = await reference(['S'])
  for (let r = 0; r < cases.length; r++) {
    for (let i = 0; i < cases.length; i++) {
      const variant = cases[(i + r) % cases.length]
      const observations = []
      for (let j = 0; j < paths.length; j++) {
        observations.push(await journey(r + 1, variant, paths[(j + r + cases.indexOf(variant)) % 3], before, after))
      }
      const result = { round: r + 1, variant, expected: truth[variant] }
      for (const key of Object.keys(observations[0])) {
        result[key] = observations.every(o => o[key])
      }
      scores.push(result)
    }
  }
  function csv(records) {
    const fields = Object.keys(records[0])
    const encode = x => '"' + String(x).replaceAll('"', '""') + '"'
    return [fields.join(','), ...records.map(row => fields.map(k => encode(row[k])).join(','))].join('\n') + '\n'
  }
  process.stdout.write(csv(rows))
  console.error(csv(scores.slice(0, cases.length)))
  for (const key of Object.keys(scores[0]).slice(3)) {
    const falsePass = scores.filter(s => !s.expected && s[key]).length
    const falseFail = scores.filter(s => s.expected && !s[key]).length
    console.error(key, { falsePass, falseFail })
  }
  assert.equal(rows.length, 147)
  assert(scores.every(s => s.expected === s.exact), 'Inspect discrepancies before interpreting this run')
} finally { await browser.close() }
