// Independent release manifest and fault expectations. No fixture imports.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const A = ['09:00','11:00'], B = ['09:00','14:00']
// Document, controller, lazy bytes, displayed slots after acceptance.
const expected = {
  healthy:['B','B','B',B],
  early:['A','A','A',A],
  shell:['A','B','B',B],
  chunk:['B','B','A',A],
  'wrong-id':['B','B','B',['09:00','15:00']],
  reverse:['B','B','B',['14:00','09:00']]
}
const rows = readFileSync(process.argv[2],'utf8').trim().split('\n').map(line=>JSON.parse(line))
assert.equal(rows.length,30)
const order = new Map()
const keys = new Set(), errors = new Map()
function score(name, pass, good) {
  if (!errors.has(name)) errors.set(name,[0,0])
  if (pass!==good) errors.get(name)[Number(good)]++
}
function checkWorker(state, ctrl, waiting) {
  assert.deepEqual(state.controller,[ctrl,'activated'])
  assert.deepEqual(state.readyActive,state.controller)
  assert.deepEqual(state.waiting,waiting?[waiting,'installed']:null)
}
for (const row of rows) {
  assert(row.supported && !row.inconclusive)
  const {mode,round,a,b,initial,before,after,reopen,warm,requests}=row
  assert(Number.isInteger(round) && round>=1 && round<=5)
  keys.add(round+'/'+mode)
  const [doc,ctrl,chunk,visible]=expected[mode]
  for (const path of ['/calendar','/worker.js','/slots.js']) {
    assert.equal(a[path][0],200)
    assert.equal(b[path][0],200)
    assert.notEqual(a[path][1],b[path][1])
    for (const version of ['A','B']) {
      assert(requests.some(([v,p,source])=>v===version && p===path && source==='browser'))
    }
  }
  checkWorker(initial,'A',null)
  assert.deepEqual(initial.buckets,['calendar-A'])
  assert.deepEqual(warm,[200,true,a['/calendar'][1]])
  checkWorker(before,'A','B')
  assert.deepEqual(before.buckets,['calendar-A','calendar-B'])
  assert.equal(before.title,'Appointments · A')
  assert.deepEqual(before.module,[200,true,a['/slots.js'][1]])
  assert.deepEqual(before.ids,A)
  checkWorker(after,ctrl,mode==='early'?'B':null)
  assert.deepEqual(after.buckets,before.buckets)
  assert.equal(after.title,'Appointments · '+doc)
  assert.deepEqual(reopen,[200,true,(doc==='A'?a:b)['/calendar'][1]])
  assert.deepEqual(after.module,[200,true,(chunk==='A'?a:b)['/slots.js'][1]])
  assert.deepEqual(after.ids,visible)
  const steps=after.steps.map(([name])=>name)
  assert(steps.includes('accepted'))
  // MessagePort and controllerchange can be observed in either order.
  // Require both between acceptance and reload; preserve their raw ordering.
  const events=steps.slice(steps.indexOf('accepted')+1,steps.indexOf('reopen'))
  order.set(events.join(' > '),(order.get(events.join(' > '))??0)+1)
  assert.deepEqual(events.slice().sort(),mode==='early'?['still-waiting']:['activating','controllerchange'])
  assert.deepEqual(steps.slice(steps.indexOf('accepted')-2),[
    'waiting','module-A','accepted',
    ...events,
    'reopen','opened-'+doc,'ready','module-'+chunk
  ])
  const good=mode==='healthy'
  const page=after.title==='Appointments · B'
  const worker=after.controller[0]==='B'
  const exact=JSON.stringify(after.ids)===JSON.stringify(B)
  const bytes=after.module[2]===b['/slots.js'][1]
  score('server',Object.values(b).every(([status])=>status===200),good)
  score('page',page,good)
  score('controller',worker,good)
  score('page+controller+count',page && worker && after.ids.length===2,good)
  score('page+controller+count+bytes',page && worker && after.ids.length===2 && bytes,good)
  score('ordered slots alone',exact,good)
  score('page+controller+ordered slots',page && worker && exact,good)
  score('B required before acceptance',before.controller[0]==='B',true)
}
assert.equal(keys.size,30)
console.log('False passes, false failures')
for (const [name,pair] of errors) console.log(name,...pair)
console.log('Before reload',Object.fromEntries(order))
