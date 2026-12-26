import { chromium, expect } from '@playwright/test'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const require = createRequire(import.meta.url)
const modes = ['plain', 'short', 'split', 'crossed', 'date', 'conflict', 'status', 'visible']
const replay = process.argv.includes('--reverse')
const browser = await chromium.launch()
const viewport = { width: 390, height: 700 }
const versions = {
  node: process.version, playwright: require('@playwright/test/package.json').version,
  chromium: browser.version(), sharp: sharp.versions.sharp,
}

async function read(page, session) {
  const { root } = await session.send('DOM.getDocument')
  const list = page.getByRole('list')
  const buttons = list.locator('button')
  await expect(buttons).toHaveCount(2)
  const rows = []
  for (const button of await buttons.all()) {
    const id = await button.getAttribute('id')
    assert.match(id, /^(A17|B42)$/)
    const { nodeId } = await session.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#' + id })
    const { nodes } = await session.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false })
    assert.equal(nodes.length, 1)
    const [ax] = nodes
    assert.equal(ax.ignored, false)
    assert.equal(ax.role.value, 'button')
    const name = ax.name.value
    const description = ax.description?.value ?? ''
    // Cross-check the reading with Playwright. The audit supplies expected facts separately.
    await expect(button).toHaveAccessibleName(name)
    await expect(button).toHaveAccessibleDescription(description)
    rows.push({ id, visible: await button.innerText(), role: ax.role.value, name, description })
  }
  const { data, info } = await sharp(await list.screenshot()).removeAlpha().raw()
    .toBuffer({ resolveWithObject: true })
  return { rows, size: [info.width, info.height, info.channels],
    rgb: createHash('sha256').update(data).digest('hex') }
}

async function visit(mode) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'en-US' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  try {
    const url = new URL('parcels.html', import.meta.url)
    url.hash = mode
    await page.goto(url.href)
    const session = await page.context().newCDPSession(page)
    await session.send('Accessibility.enable')
    await page.evaluate(() => document.fonts.ready)
    const before = await read(page, session)
    await page.getByRole('button', { name: 'Refresh', exact: true }).click()
    await page.waitForSelector('body[data-refreshed=yes]', { state: 'attached' })
    const after = await read(page, session)
    assert.deepEqual(errors, [])
    return { before, after }
  } finally {
    await page.close()
  }
}

try {
  const plan = []
  for (let round = 0; round < 4; round++) {
    for (const mode of modes.slice(round).concat(modes.slice(0, round))) plan.push({ mode, round })
  }
  for (const step of replay ? plan.reverse() : plan) {
    const result = await visit(step.mode)
    console.log(JSON.stringify({ versions, viewport, replay, ...step, ...result }))
  }
} finally {
  await browser.close()
}
