// Re-score exported observations without importing either the server or the driver.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const [file] = process.argv.slice(2)
const raw = readFileSync(file,'utf8').trim().split('\n').map(line=>JSON.parse(line))
const rows = raw.filter(r=>!r.excluded)
for (const r of raw.filter(r=>r.excluded)) assert(Math.max(r.guardMs,r.reloadMs)>=1500)
console.log('Out of window',raw.length-rows.length)
assert.equal(rows.length,55)
const labels = new Set(['immediate','delayed','error-after-write'])
const totals = Array.from({length:6},()=>[0,0])
const byCase = new Map()
for (const r of rows) {
  const {round,mode,reads,other,toast,http,reload,truth,commits} = r
  assert(round>=1 && round<=5)
  if(!byCase.has(mode)) byCase.set(mode,new Set())
  byCase.get(mode).add(round)
  // Replay committed changes including any reversal. Ignore changes after the cutoff.
  const state = {A:{digest:'daily',alerts:'daily'},B:{digest:'daily',alerts:'daily'}}
  for(const [t,account,key,value] of commits) if(t<=1500) state[account][key]=value
  const values = [...Object.values(state.A),...Object.values(state.B)]
  assert.equal(values.map(v=>v[0].toUpperCase()).join(''),truth)
  const good = labels.has(mode)
  assert.equal(good,truth==='WDDD')
  assert.equal(reads.length,3)
  assert(r.guardMs < 1500 && r.reloadMs < 1500 && r.observedMs >= 1500)
  assert.equal(other.account,'B')
  const last = reads[2][1]==='weekly'
  const results = [toast==='Saved',[200,202].includes(http),reload==='weekly',
    reads.map(x=>x[1]).includes('weekly'),last,
    last && [reads[2][2],other.digest,other.alerts].every(v=>v==='daily')]
  assert.deepEqual(results,r.rules)
  results.forEach((v,i)=>{ if(good!==v) totals[i][Number(good)]++ })
  if(mode==='late')assert(commits[0][0]>1500)
}
assert.equal(byCase.size,11)
for(const [key,set] of byCase){
  assert.equal(set.size,5)
  const trials = rows.filter(r=>r.mode===key)
  console.log(key,trials[0].truth,totals.map((_,i)=>trials.filter(r=>r.rules[i]).length))
}
console.log('False pass / false fail',totals)
for(const key of ['reloadMs','guardMs','observedMs']){
  const values=rows.map(r=>r[key])
  console.log(key,Math.min(...values),Math.max(...values))
}
