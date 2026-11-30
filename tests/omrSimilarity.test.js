import test from 'node:test'
import assert from 'node:assert/strict'
import { similarPairs, seatsNear, similarityMatrix } from '../src/lib/omrSimilarity.js'

const L = 'ABCD'
const key = Array.from({ length: 60 }, (_, i) => L[i % 4])
// independent students: each picks a pseudo-random option with their own seed
const rnd = (s, i) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x) }
const indep = s => key.map((k, i) => (rnd(s, i) < 0.5 ? k : L[Math.floor(rnd(s + 50, i) * 4)]))
const rows = Array.from({ length: 12 }, (_, s) => ({ id: s + 1, name: 'S' + (s + 1), resp: indep(s + 1) }))

test('independent students produce no suspicious pairs', () => {
  assert.equal(similarPairs(rows, key).pairs.length, 0)
})

test('a pair sharing many wrong answers is found, strongest first', () => {
  const a = rows[0].resp, copy = [...a]
  for (let i = 0; i < 60; i += 9) copy[i] = key[i]                              // the copier gets a few right on their own
  const withCopy = [...rows, { id: 99, name: 'Copier', resp: copy }]
  const res = similarPairs(withCopy, key)
  assert.ok(res.pairs.length >= 1)
  const top = res.pairs[0]
  assert.deepEqual([top.a.id, top.b.id].sort((x, y) => x - y), [1, 99]); assert.ok(top.common >= 10); assert.ok(top.z >= 3); assert.ok(top.run >= 2)
})

test('bonus and unkeyed questions are ignored; right answers never count', () => {
  const k = ['A', '*', '', 'B']
  const same = ['C', 'C', 'C', 'C'], also = ['C', 'C', 'C', 'C']
  const res = similarPairs([{ id: 1, name: 'x', resp: same }, { id: 2, name: 'y', resp: also }, ...Array.from({ length: 10 }, (_, s) => ({ id: s + 3, name: 'o', resp: ['A', 'B', 'D', 'B'] }))], k, null, { minCommon: 2, minZ: 0 })
  assert.equal(res.pairs[0].common, 2)                                         // only Q1 and Q4 are keyed and wrong
})

test('seating: next to each other, same room', () => {
  assert.equal(seatsNear({ room: 'R1', seat: 'C4' }, { room: 'R1', seat: 'C5' }), true)
  assert.equal(seatsNear({ room: 'R1', seat: 'C4' }, { room: 'R1', seat: 'D5' }), true)
  assert.equal(seatsNear({ room: 'R1', seat: 'C4' }, { room: 'R1', seat: 'C6' }), false)
  assert.equal(seatsNear({ room: 'R1', seat: 'C4' }, { room: 'R2', seat: 'C5' }), false)
  const a = rows[0].resp, withCopy = [...rows, { id: 99, name: 'Copier', resp: [...a] }]
  const res = similarPairs(withCopy, key, id => (id === 1 ? { room: 'R1', seat: 'C4' } : id === 99 ? { room: 'R1', seat: 'C5' } : null))
  assert.equal(res.pairs[0].near, true)
  const csv = similarityMatrix(res); assert.equal(csv[0][8], 'Seated together'); assert.equal(csv[1][8], 'yes')
})
