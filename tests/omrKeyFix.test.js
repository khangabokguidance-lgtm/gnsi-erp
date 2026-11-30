import test from 'node:test'
import assert from 'node:assert/strict'
import { applyKeyFix, fixImpact, fixText } from '../src/lib/omrKeyFix.js'

const sections = [{ label: 'All', q: 4 }]
const key = ['A', 'B', 'C', 'D']
const rows = [{ resp: ['A', 'B', 'C', 'D'] }, { resp: ['A', 'B', 'D', 'D'] }, { resp: ['A', 'B', 'C', ''] }]

test('a fix changes one answer, accepts either / bonus, and rejects bad input', () => {
  const f = applyKeyFix(key, { q: 3, to: 'd' }, 4); assert.equal(f.ok, true); assert.deepEqual(f.key, ['A', 'B', 'D', 'D']); assert.equal(f.from, 'C')
  assert.deepEqual(applyKeyFix(key, { q: 2, to: 'ba' }, 4).key, ['A', 'AB', 'C', 'D'])
  assert.equal(applyKeyFix(key, { q: 1, to: '*' }, 4).key[0], '*')
  assert.equal(applyKeyFix(key, { q: 9, to: 'A' }, 4).ok, false); assert.equal(applyKeyFix(key, { q: 1, to: 'Z' }, 4).ok, false)
  assert.deepEqual(key, ['A', 'B', 'C', 'D'])      // the old key is not touched
})
test('impact counts who gains and who loses', () => {
  const f = applyKeyFix(key, { q: 3, to: 'D' }, 4)
  const im = fixImpact(rows, key, f.key, sections, { right: 2, wrong: 0 })
  assert.deepEqual([im.up, im.down, im.same, im.gain, im.loss], [1, 2, 0, 2, 4])
  const bonus = fixImpact(rows, key, applyKeyFix(key, { q: 4, to: '*' }, 4).key, sections, { right: 1, wrong: 0 })
  assert.equal(bonus.up, 1); assert.equal(bonus.down, 0)
})
test('fixText reads well', () => { assert.match(fixText({ q: 5, from: 'A', to: 'AB' }), /Q5: A → AB \(either\)/); assert.match(fixText({ q: 5, from: 'A', to: '*' }), /bonus/) })
