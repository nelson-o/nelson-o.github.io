import { chromium } from '@playwright/test'
import sharp from 'sharp'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'

const require = createRequire(import.meta.url)
const browser = await chromium.launch()
const versions = { node: process.version, playwright: require('@playwright/test/package.json').version,
  chromium: browser.version(), sharp: sharp.versions.sharp }
const viewport = { width: 390, height: 480 }

function measure() {
  const target = document.querySelector('time')
  const rect = r => [r.left, r.top, r.right, r.bottom]
  const range = new Range()
  range.selectNodeContents(target)
  const fragments = [...range.getClientRects()].map(rect)
  const clips = []
  for (let element = target; element; element = element.parentElement) {
    if (getComputedStyle(element).overflow !== 'hidden') continue
    // Only untransformed, borderless overflow boxes in this fixture.
    clips.push([element.localName, rect(element.getBoundingClientRect())])
  }
  const root = document.documentElement
  return { fragments, clips, page: [root.scrollWidth, root.clientWidth],
    font: getComputedStyle(target).fontSize, time: target.textContent,
    lead: document.querySelector('span').textContent, box: rect(target.getBoundingClientRect()) }
}

async function sample(page, key) {
  const visible = await page.locator('time').isVisible()
  const geometry = await page.evaluate(measure)
  const frames = []
  for (const flags of ['', 'blank', 'reference', 'reference blank']) {
    await page.evaluate(flags => {
      for (const name of ['blank', 'reference'])
        document.body.classList.toggle(name, flags.includes(name))
    }, flags)
    const check = await page.evaluate(measure)
    assert.deepEqual(check.fragments, geometry.fragments)
    assert.deepEqual(check.box, geometry.box)
    const png = await page.screenshot()
    if (process.env.CAPTURES && !flags) await writeFile(process.env.CAPTURES + '/' + key + '.png', png)
    const data = await sharp(png).removeAlpha().raw().toBuffer()
    assert.equal(data.length, viewport.width * viewport.height * 3)
    frames.push(data)
  }
  await page.evaluate(() => document.body.classList.remove('blank', 'reference'))
  // The only change in each pair is the time's foreground color.
  function mask(a, b) {
    const m = Buffer.alloc(a.length / 3)
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) m[Math.floor(i / 3)] = 1
    return m
  }
  const actual = mask(frames[0], frames[1])
  const reference = mask(frames[2], frames[3])
  const sum = m => m.reduce((a, b) => a + b, 0)
  const hash = m => createHash('sha256').update(m).digest('hex')
  assert(sum(reference) > 0)
  return { visible, ...geometry, pixels: [sum(actual), sum(reference)], hashes: [hash(actual), hash(reference)] }
}

const order = ['wrap-en','wide-fr','tail-en','stack-fr','cover-en','short-fr',
  'wide-en','wrap-fr','short-en','cover-fr','stack-en','tail-fr']
try {
  for (let round = 0; round < 3; round++) {
    const sequence = round === 0 ? order : round === 1 ? order.toReversed() : order.slice(5).concat(order.slice(0,5))
    for (const key of sequence) {
      const page = await browser.newPage({ viewport, locale: 'en-US', deviceScaleFactor: 1 })
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      try {
        const url = new URL('museum.html', import.meta.url)
        url.hash = key
        await page.goto(url.href)
        await page.evaluate(() => document.fonts.ready)
        const small = await sample(page, key + '-16')
        await page.getByRole('button').click()
        const large = await sample(page, key + '-32')
        assert.deepEqual(errors, [])
        console.log(JSON.stringify({ versions, viewport, round, key, small, large }))
      } finally { await page.close() }
    }
  }
} finally { await browser.close() }
