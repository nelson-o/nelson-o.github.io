import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import { openCalendar } from './calendar.mjs'

const modes = ['healthy','early','shell','chunk','wrong-id','reverse']
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
async function probe(url) {
  const files = {}
  for (const path of ['/calendar','/worker.js','/slots.js']) {
    const res = await fetch(url+path,{headers:{'x-probe':'1'}})
    files[path] = [res.status,hash(await res.arrayBuffer().then(b=>Buffer.from(b)))]
  }
  return files
}
async function inspect(page) {
  return page.evaluate(async () => {
    const sw = navigator.serviceWorker, reg = window.registration
    const query = w => w && new Promise(resolve=>{
      const c = new MessageChannel()
      c.port1.onmessage = e => { c.port1.close(); resolve([e.data,w.state]) }
      w.postMessage('version',[c.port2])
    })
    const ready = await sw.ready
    return {title:document.querySelector('h1').textContent,
      controller:await query(sw.controller), readyActive:await query(ready.active),
      waiting:await query(reg.waiting), buckets:(await caches.keys()).sort(),
      steps:JSON.parse(sessionStorage.steps)}
  })
}
async function capture(page, path, action) {
  const [res] = await Promise.all([
    page.waitForResponse(r=>new URL(r.url()).pathname===path && !r.request().serviceWorker()),
    action()
  ])
  return [res.status(),res.fromServiceWorker(),hash(await res.body())]
}
async function show(page) {
  const moduleResponse = await capture(page,'/slots.js',()=>page.getByRole('button',{name:'Show appointments'}).click())
  await page.locator('ol[data-complete=yes]').waitFor({state:'attached'})
  const ids = await page.locator('li:visible').allTextContents()
  return {module:moduleResponse,ids,...await inspect(page)}
}
async function trial(browser,mode,round) {
  const server = await openCalendar(mode)
  const context = await browser.newContext({viewport:{width:390,height:700},locale:'en-US',
    deviceScaleFactor:1,serviceWorkers:'allow'})
  const page = await context.newPage(), errors = []
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(8000)
  const url = server.url+'/calendar'
  let timer
  async function journey() {
    const a = await probe(server.url)
    await page.goto(url)
    const supported = await page.evaluate(()=>isSecureContext && 'serviceWorker' in navigator &&
      'caches' in window && 'MessageChannel' in window)
    assert(supported,'Missing required browser capability')
    const settled = () => page.waitForFunction(()=>window.registration &&
      navigator.serviceWorker.controller?.state==='activated')
    await settled()
    const warm = await capture(page,'/calendar',()=>page.reload())
    await settled()
    const initial = await inspect(page)
    server.deploy()
    const b = await probe(server.url)
    await page.evaluate(()=>window.check())
    await page.waitForFunction(()=>window.registration.waiting?.state==='installed')
    const before = await show(page)
    const reopen = await capture(page,'/calendar',()=>page.getByRole('button',{name:'Update and reopen'}).click())
    await settled()
    const after = await show(page)
    assert.deepEqual(errors,[])
    return {round,mode,supported,a,b,warm,initial,before,reopen,after,requests:server.requests}
  }
  try {
    return await Promise.race([journey(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Lifecycle timed out')),20000)
    })])
  } finally {
    clearTimeout(timer)
    await context.close()
    server.close()
  }
}
const browser = await chromium.launch()
console.error(process.version,browser.version())
try {
  for(let i=0;i<5;i++)for(let j=0;j<modes.length;j++){
    const mode=modes[(i+j*5)%modes.length]
    try { console.log(JSON.stringify(await trial(browser,mode,i+1))) }
    catch(e) {
      console.log(JSON.stringify({mode,round:i+1,inconclusive:true}))
      throw e
    }
  }
} finally {await browser.close()}
