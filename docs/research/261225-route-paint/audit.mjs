import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

// This comparison never reads the renderer or its routing table.
const expected = ['Harbor\nFerry 08:40\nPier 7','rgb(0, 96, 84)']
const hill = ['Hill\nBus 08:10\nBay 2','rgb(71, 51, 94)']
const views = {
  healthy:expected, 'paint-first':expected, late:expected, stale:hill,
  wrong:['Lake\nFerry 09:10\nPier 4','rgb(20, 68, 118)'],
  'old-color':[expected[0],hill[1]], zoom:hill, enlarge:hill
}
const good = new Set(['healthy','paint-first','late'])
const view = s=>[s.text,s.bg]
const counters = {}, timings = {}
function score(rule,pass,truth) {
  const pair = counters[rule] ??= [0,0]
  if (pass!==truth) pair[Number(truth)]++
}
function time(key,value) {
  assert(Number.isFinite(value))
  ;(timings[key] ??= []).push(value)
}
const [env,...rows] = readFileSync(process.argv[2],'utf8').trim().split('\n').map(s=>JSON.parse(s))
for (const t of ['interaction-contentful-paint','soft-navigation']) assert(env.supported.includes(t))
assert.equal(rows.length,45)
const counts = {}
for (let i=0;i<5;i++) {
  const [base,...tests] = rows.slice(i*9,i*9+9)
  assert.equal(base.mode,'direct')
  assert.equal(base.round,i)
  assert.deepEqual(view(base.first),expected)
  assert.equal(base.first.url,'/harbor')
  assert.equal(base.hard.length,1)
  assert.equal(new URL(base.hard[0][0]).pathname,'/harbor')
  assert(!base.records.some(e=>e.entryType==='soft-navigation'))
  assert.deepEqual(tests.map(t=>t.mode).sort(),Object.keys(views).sort())
  for (const {mode,round,hard,first,observations,marks,records} of tests) {
    assert.equal(round,i)
    assert.equal(hard.length,1)
    assert.equal(new URL(hard[0][0]).pathname,'/hill')
    assert.deepEqual(view(first),hill)
    const [early,end] = observations
    const ref = marks.click ?? marks.zoom
    assert(early.start-ref>=400 && end.start-ref>=1250)
    assert.deepEqual(view(end),views[mode])
    const paints = records.filter(e=>e.entryType==='interaction-contentful-paint')
    const soft = records.filter(e=>e.entryType==='soft-navigation')
    const matches = soft.filter(e=>new URL(e.name).pathname==='/harbor')
    const joined = paints.filter(e=>matches.some(n=>n.interactionId===e.interactionId))
    const byNav = paints.filter(e=>matches.some(n=>n.navigationId===e.navigationId))
    const bucket=counts[mode]??={soft:0,paint:0,interaction:0,navigation:0}
    bucket.soft+=soft.length
    bucket.paint+=paints.length
    bucket.interaction+=joined.length
    bucket.navigation+=byNav.length
    if (mode==='zoom'||mode==='enlarge') {
      assert.equal(end.url,'/hill')
      assert.notEqual(end.sha256,first.sha256)
      assert.equal(end.scale,mode==='zoom'?1.5:1)
      continue
    }
    assert.equal(end.url,'/harbor')
    assert.equal(end.scale,1)
    if (mode==='late') {
      assert.equal(early.text,'Looking up\ndepartures…')
      assert(early.end<marks.harbor && end.start>marks.harbor)
      time('late URL',marks.url-ref)
      time('early sample ends',early.end-ref)
      time('final sample ends',end.end-ref)
    }
    const truth = good.has(mode)
    const url=end.url==='/harbor'
    const text=end.text===expected[0]
    const visual=end.sha256===base.first.sha256
    score('URL',url,truth)
    score('soft + paint by navigation ID',url&&byNav.length>0,truth)
    score('soft + matching interaction paint',url&&joined.length>0,truth)
    score('URL + final text',url&&text,truth)
    score('URL + final text + reference card',url&&text&&visual,truth)
    for(const e of joined) {
      assert(e.interactionId>0)
      time(mode+' '+e.target,e.presentationTime-ref)
      if(mode==='paint-first') {
        time('presentation before URL',marks.url-e.presentationTime)
        assert.equal(e.navigationId,hard[0][1])
      }
    }
  }
}
if (!counts.healthy.interaction) throw Error('No positive interaction control')
console.log('Entry counts',counts)
console.log('False passes out of 15, false failures out of 15',counters)
for(const [key,t] of Object.entries(timings)) {
  const sorted=t.slice().sort((a,b)=>a-b)
  console.log(key,t.map(n=>+n.toFixed(1)),'median',+((sorted[(t.length-1)>>1]+sorted[t.length>>1])/2).toFixed(1))
}
