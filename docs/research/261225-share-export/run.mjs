import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'

const cases = ['original','drop','swap','day','reordered','month','duplicate','item']
if (process.argv[2] === '--reverse') cases.reverse()
const html = await readFile(new URL('./export.html', import.meta.url))
const server = createServer((req,res) => {
  if (req.url !== '/') return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end(html)
})
const browser = await chromium.launch()
const settings = {viewport:{width:390,height:700},deviceScaleFactor:1,locale:'en-US',acceptDownloads:true}
const environment = {node:process.version,chromium:browser.version(),settings}
async function trial(scenario) {
  const context = await browser.newContext(settings)
  const folder = await mkdtemp(join(tmpdir(),'outing-'))
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    let events = 0
    page.on('download', () => events++)
    const response = await page.goto('http://127.0.0.1:'+server.address().port+'/#'+scenario)
    assert.equal(response.status(),200)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button',{name:'Download CSV'}).click()
    ])
    const path = join(folder,'receipt.csv')
    await download.saveAs(path)
    const failure = await download.failure()
    assert.equal(failure,null)
    const bytes = await readFile(path)
    assert.deepEqual(errors,[])
    return {events,failure,file:download.suggestedFilename(),length:bytes.length,
      sha256:createHash('sha256').update(bytes).digest('hex'),base64:bytes.toString('base64')}
  } finally {
    await context.close()
    await rm(folder,{recursive:true,force:true})
  }
}
try {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  for (let round=0; round<8; round++) {
    for (let position=0; position<8; position++) {
      const scenario = cases[(round*3+position)%8]
      const info = {started:new Date().toISOString(),round,position,scenario,...environment}
      try {
        console.log(JSON.stringify({...info,...await trial(scenario)}))
      } catch (error) {
        console.log(JSON.stringify({...info,inconclusive:true}))
        throw error
      }
    }
  }
} finally {
  server.close()
  await browser.close()
}
