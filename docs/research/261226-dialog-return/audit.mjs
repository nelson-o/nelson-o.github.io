import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Independent of the HTML and the runner. Row order is part of the input.
const modes = ['native', 'replace', 'first', 'lost', 'swapped', 'cancel-out']
const floors = { Alder: 'Floor 2', Birch: 'Floor 5' }
const match = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const scores = {}
let previous

function score(check, pass, healthy) {
  const counts = scores[check] ??= { passHealthy: 0, falseFail: 0, falsePass: 0, rejectBroken: 0 }
  const category = healthy ? (pass ? 'passHealthy' : 'falseFail') : (pass ? 'falsePass' : 'rejectBroken')
  counts[category]++
}

const files = process.argv.slice(2)
assert.equal(files.length, 2)
for (const [i, file] of files.entries()) {
  const records = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  const pairs = new Map()
  const sequence = []
  assert.equal(records.length, 48)
  for (const r of records) {
    assert.equal(r.reverse, Boolean(i))
    assert.deepEqual([r.node, r.playwright, r.chromium, r.viewport.width, r.viewport.height],
      ['v24.19.0', '1.59.1', '147.0.7727.15', 390, 700])
    assert.ok(modes.includes(r.mode) && ['keyboard', 'locator'].includes(r.arm))
    assert.ok([0, 1, 2, 3].includes(r.round))
    assert.equal(r.order, r.round % 2 ? 'BA' : 'AB')
    const id = r.round + '/' + r.mode
    sequence.push(id + '/' + r.arm)
    if (!pairs.has(id)) pairs.set(id, {})
    assert.ok(!pairs.get(id)[r.arm])
    pairs.get(id)[r.arm] = r
  }
  assert.equal(pairs.size, 24)
  if (previous) assert.deepEqual(sequence, previous.reverse())
  previous = sequence
  for (const { keyboard: k, locator: l } of pairs.values()) {
    const [other, target] = k.order === 'AB' ? ['Alder', 'Birch'] : ['Birch', 'Alder']
    const wanted = [target, floors[target]]
    const healthy = ['native', 'replace'].includes(k.mode)
    const event = (type, row) => [type, row, true]
    const activation = row => [event('Enter', row), event('click', row)]
    const prefix = [event('Tab', 'BODY'), event('Tab', other), ...activation(target), event('Escape', 'BUTTON')]
    assert.deepEqual(k.settled, l.settled)
    for (const r of [k, l]) {
      assert.deepEqual(r.start.rows, [other, target])
      assert.equal(r.start.focus, target)
      assert.equal(r.start.label, 'Details')
      assert.deepEqual(r.opened.details, wanted)
      assert.equal(r.opened.label, 'Close')
      assert.deepEqual(r.trace.slice(0, 5), prefix)
      assert.equal(r.atClose, target)
      assert.equal(r.settled.details, null)
      assert.deepEqual(r.settled.rows, r.mode === 'replace' ? [target, other] : [other, target])
      // Verify the intervention actually happened before scoring any rule.
      const focus = { first: other, lost: 'BODY', 'cancel-out': other }[r.mode] ?? target
      assert.equal(r.settled.focus, focus)
      const receiver = r.arm === 'keyboard' ? focus : target
      const expected = receiver === 'BODY' ? [event('Enter', 'BODY')] : activation(receiver)
      assert.deepEqual(r.trace.slice(5), expected)
      const expectedRoom = r.arm === 'keyboard'
        ? { first: other, lost: null, swapped: other } : { swapped: other, 'cancel-out': other }
      const room = r.mode in expectedRoom ? expectedRoom[r.mode] : target
      assert.deepEqual(r.final.details, room ? [room, floors[room]] : null)
    }
    const focusOk = k.settled.focus === target && k.settled.label === 'Details'
    const resultOk = match(k.final.details, wanted)
    score('row at close', k.atClose === target, healthy)
    score('label after refresh', k.settled.label === 'Details', healthy)
    score('original node', k.settled.sameNode, healthy)
    score('row after refresh', focusOk, healthy)
    score('locator result', match(l.final.details, wanted), healthy)
    score('keyboard result', resultOk, healthy)
    score('row + key + click + result',
      focusOk && match(k.trace.slice(5), activation(target)) && resultOk, healthy)
  }
}
console.table(scores)
