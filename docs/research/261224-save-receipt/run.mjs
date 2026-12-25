import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import { DatabaseSync } from 'node:sqlite'
import { chromium } from 'playwright'
import { start } from './editor.mjs'

// Independently specified final state, in A.digest, A.alerts, B.digest, B.alerts order.
const cases = {
  immediate:'WDDD', delayed:'WDDD', 'error-after-write':'WDDD',
  local:'DDDD', noop:'DDDD', 'wrong-user':'DDWD', 'wrong-key':'DWDD',
  revert:'DDDD', spill:'WDWD', dropped:'DDDD', late:'DDDD'
}
function snapshot(file) {
  const db = new DatabaseSync(file, { readOnly:true })
  try {
    const rows = db.prepare('SELECT account, digest, alerts FROM prefs ORDER BY account').all()
    assert.deepEqual(rows.map(r=>r.account), ['A','B'])
    return rows.flatMap(r=>[r.digest,r.alerts]).map(v=>{
      assert(['daily','weekly'].includes(v))
      return v === 'weekly' ? 'W' : 'D'
    }).join('')
  } finally { db.close() }
}
const viewport = {width:390,height:700}
async function trial(browser, mode, round) {
  const dir = mkdtempSync(tmpdir()+'/save-'), file = dir+'/prefs.sqlite'
  const s = await start(file, mode), contexts = []
  async function login(account) {
    const c = await browser.newContext({viewport,deviceScaleFactor:1, locale:'en-US'})
    contexts.push(c)
    assert.equal((await c.request.get(s.url+'/preferences')).status(),401)
    assert.equal((await c.request.post(s.url+'/login/'+account)).status(),204)
    return c
  }
  async function until(ms) {
    while (s.elapsed() < ms) await wait(ms-s.elapsed())
  }
  try {
    const writer = await login('A'), reader = await login('A'), guard = await login('B')
    const page = await writer.newPage(), codes = [], errors = []
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{ if (r.url()===s.url+'/save') codes.push(r.status()) })
    await page.goto(s.url)
    const field = page.getByLabel('Digest')
    await page.waitForFunction(()=>!document.querySelector('select').disabled)
    assert.equal(await field.inputValue(),'daily')
    assert.equal(snapshot(file),'DDDD')
    await field.selectOption('weekly')
    s.begin()
    // The read clock must not depend on how long the UI takes to reload.
    const sample = async () => {
      const reads = []
      for (const ms of [300,750,1100]) {
        await until(ms)
        const res = await reader.request.get(s.url+'/preferences')
        assert.equal(res.status(),200)
        const row = await res.json()
        assert.equal(row.account,'A')
        reads.push([s.elapsed(),row.digest,row.alerts])
      }
      const other = await (await guard.request.get(s.url+'/preferences')).json()
      assert.equal(other.account,'B')
      const guardMs = s.elapsed()
      return {reads,other,guardMs}
    }
    const interact = async () => {
      await page.getByRole('button',{name:'Save'}).click()
      const status = page.locator('output')
      await status.waitFor({state:'visible'})
      const toast = await status.innerText()
      await page.reload()
      await page.waitForFunction(()=>!document.querySelector('select').disabled)
      const reload = await field.inputValue(), reloadMs = s.elapsed()
      assert.equal(codes.length,mode==='local'?0:1)
      return {toast,reload,reloadMs}
    }
    const [{reads,other,guardMs},{toast,reload,reloadMs}] = await Promise.all([sample(),interact()])
    await until(1500)
    const truth = snapshot(file), observedMs = s.elapsed()
    if (Math.max(guardMs,reloadMs)>=1500) {
      return {round,mode,toast,http:codes[0]??null,reload,reloadMs,reads,other,guardMs,
        observedMs,commits:s.commits,excluded:'observer missed cutoff'}
    }
    assert.equal(truth,cases[mode])
    assert(s.commits.every(([ms])=>ms<1500),'Ambiguous deadline')
    if (mode==='late') {
      await until(2900)
      assert.equal(snapshot(file),'WDDD')
      assert(s.commits[0][0]>1500)
    }
    assert.deepEqual(errors,[])
    const [,digest,alerts] = reads.at(-1)
    const exact = digest==='weekly'
    const rules = [toast==='Saved',codes[0]>=200 && codes[0]<300,reload==='weekly',
      reads.some(r=>r[1]==='weekly'),exact,
      exact && alerts==='daily' && other.digest==='daily' && other.alerts==='daily']
    return {round,mode,toast,http:codes[0]??null,reload,reloadMs,reads,other,guardMs,
      observedMs,truth,commits:s.commits,rules}
  } finally {
    await Promise.all(contexts.map(c=>c.close()))
    s.close()
    rmSync(dir,{recursive:true})
  }
}
const browser = await chromium.launch(), modes = Object.keys(cases)
console.error(process.version,browser.version(),process.versions.sqlite,viewport)
const counts = Array.from({length:6},()=>[0,0])
try {
  for(let i=0;i<5;i++)for(let j=0;j<modes.length;j++){
    let r
    for(let attempt=1;attempt<=3;attempt++){
      r = await trial(browser,modes[(i*3+j*7)%modes.length],i+1)
      console.log(JSON.stringify({attempt,...r}))
      if(!r.excluded) break
    }
    assert(!r.excluded,'Missed three observation windows')
    r.rules.forEach((pass,k)=>{
      if(pass !== (r.truth==='WDDD')) counts[k][pass?0:1]++
    })
  }
  console.error('False pass / false fail',counts)
} finally { await browser.close() }
