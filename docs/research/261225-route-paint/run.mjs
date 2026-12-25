import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { readFile,writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { chromium } from 'playwright'

const browser = await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium'})
const opts = {viewport:{width:390,height:700},deviceScaleFactor:1,locale:'en-US'}
const clip = {x:20,y:90,width:350,height:280}
const cases = ['healthy','stale','paint-first','wrong','late','zoom','old-color','enlarge']
if (process.argv.includes('--reverse')) cases.reverse()
const html = await readFile(new URL('./board.html',import.meta.url))
const server = createServer((req,res)=>{
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end(html)
})
async function capture(page, name) {
  const start = await page.evaluate(()=>performance.now())
  const png = await page.screenshot({clip})
  const snap = await page.evaluate(()=>({
    end: performance.now(), url: location.pathname, scale: visualViewport.scale,
    text: document.querySelector('h1').innerText, bg:getComputedStyle(document.querySelector('main')).backgroundColor
  }))
  if (process.env.CAPTURES) await writeFile(process.env.CAPTURES+'/'+name+'.png',png)
  return {start,...snap,sha256:createHash('sha256').update(png).digest('hex')}
}
async function visit(mode,round) {
  const page = await browser.newPage(opts)
  const errors = []
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(6000)
  try {
    const path = mode==='direct'?'/harbor':'/hill#'+mode
    await page.goto('http://127.0.0.1:'+server.address().port+path)
    await page.evaluate(()=>document.fonts.ready)
    await page.waitForFunction(()=>window.records.some(r=>r.entryType==='largest-contentful-paint'))
    const first = await capture(page,round+'-'+mode+'-start')
    const observations = []
    if (mode!=='direct') {
      if (mode==='zoom') {
        const cdp = await page.context().newCDPSession(page)
        await page.evaluate(()=>{window.marks.zoom=performance.now()})
        await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.5})
      } else {
        await page.getByRole('button',{name:mode==='enlarge'?'Enlarge':'Harbor'}).click()
      }
      for (const ms of [400,1250]) {
        await page.waitForFunction(t=>performance.now()-(window.marks.click??window.marks.zoom)>=t,ms)
        observations.push(await capture(page,round+'-'+mode+'-'+ms))
      }
      await page.waitForTimeout(150)
    }
    const trace=await page.evaluate(()=>({
      marks:window.marks, records:window.records,
      hard:performance.getEntriesByType('navigation').map(e=>[e.name,e.navigationId,e.startTime])
    }))
    assert.deepEqual(errors,[])
    return {round,mode,first,observations,...trace}
  } finally { await page.close() }
}
try {
  const probe=await browser.newPage()
  const supported=await probe.evaluate(()=>PerformanceObserver.supportedEntryTypes)
  await probe.close()
  console.log(JSON.stringify({browser:browser.version(),node:process.version,opts,clip,supported}))
  for(const type of ['soft-navigation','interaction-contentful-paint'])assert(supported.includes(type),type+' unavailable')
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  for (let r=0;r<Number(process.env.ROUNDS||5);r++) {
    console.log(JSON.stringify(await visit('direct',r)))
    for(let i=0;i<cases.length;i++)console.log(JSON.stringify(await visit(cases[(i+r*3)%cases.length],r)))
  }
} finally {
  server.close()
  await browser.close()
}
