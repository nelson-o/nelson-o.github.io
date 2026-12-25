import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { chromium } from 'playwright'

const playwright = createRequire(import.meta.url)('playwright/package.json').version
const modes = ['native', 'first', 'replace', 'lost', 'swapped', 'cancel-out']
const reverse = process.argv.includes('--reverse')
const browser = await chromium.launch()
const viewport = { width: 390, height: 700 }
const env = { node: process.version, playwright, chromium: browser.version(), viewport }

async function journey(mode, order, arm) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'en-US' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(4000)
  try {
    const url = new URL('rooms.html', import.meta.url)
    url.hash = mode + '/' + order
    await page.goto(url.href)
    await page.evaluate(() => {
      const describe = el => el.closest('li')?.firstChild.textContent ?? el.tagName
      window.trace = []
      for (const event of ['keydown', 'click']) {
        document.addEventListener(event, e => {
          window.trace.push([e.key ?? 'click', describe(e.target), e.isTrusted])
        }, true)
      }
      document.querySelector('dialog').addEventListener('close', () => {
        window.atClose = describe(document.activeElement)
      })
    })
    const key = name => page.keyboard.press(name)
    const facts = () => page.evaluate(() => {
      const active = document.activeElement
      const dialog = document.querySelector('dialog')
      return {
        rows: [...document.querySelectorAll('li')].map(li => li.firstChild.textContent),
        focus: active.closest('li')?.firstChild.textContent ?? active.tagName,
        label: active.tagName === 'BUTTON' ? active.innerText : null,
        sameNode: active === window.original,
        details: dialog.matches(':modal') && dialog.checkVisibility()
          ? [dialog.querySelector('h2').innerText, dialog.querySelector('p').innerText] : null,
      }
    })
    await key('Tab')
    await key('Tab')
    await page.evaluate(() => { window.original = document.activeElement })
    const start = await facts()
    await key('Enter')
    const opened = await facts()
    await key('Escape')
    await page.waitForSelector('body[data-settled=yes]', { state: 'attached' })
    const settled = await facts()
    if (arm === 'keyboard') await key('Enter')
    else {
      const name = order === 'AB' ? 'Birch' : 'Alder'
      await page.getByRole('listitem').filter({ hasText: name })
        .getByRole('button', { name: 'Details', exact: true }).press('Enter')
    }
    // The example's click handler updates all visible fields synchronously.
    const final = await facts()
    const events = await page.evaluate(() => ({ atClose: window.atClose, trace: window.trace }))
    assert.deepEqual(errors, [])
    return { start, opened, ...events, settled, final }
  } finally {
    await page.close()
  }
}

try {
  for (let i = 0; i < 4; i++) {
    const round = reverse ? 3 - i : i
    const order = round % 2 ? 'BA' : 'AB'
    const rotation = modes.slice(round).concat(modes.slice(0, round))
    if (reverse) rotation.reverse()
    for (const [j, mode] of rotation.entries()) {
      const arms = ['keyboard', 'locator']
      if ((i + j) % 2 === Number(reverse)) arms.reverse()
      for (const arm of arms) {
        const facts = await journey(mode, order, arm)
        console.log(JSON.stringify({ ...env, reverse, round, order, mode, arm, ...facts }))
      }
    }
  }
} finally {
  await browser.close()
}
