import test from 'node:test'
import assert from 'node:assert/strict'
import { INTAKE_STATES, readIntake, setIntake, intakeCounts, intakeKey, parseKey, planKey, replaceText, planReplace } from '../src/lib/missionSainikTools.js'

test('intake register: set, clear back to nothing, count by state, survive bad data', () => {
  const k = intakeKey(3, 'Mathematics')
  let m = setIntake({}, k, { s: 'received', on: '2026-12-01' }); assert.equal(m[k].s, 'received')
  m = setIntake(m, k, { s: 'typing' }); assert.equal(m[k].on, '2026-12-01')
  assert.deepEqual(intakeCounts(m, [k, '1|Science']), { typing: 1, '': 1 })
  assert.deepEqual(setIntake(m, k, { s: '', on: '', n: '' }), {})
  assert.deepEqual(readIntake('nope'), {}); assert.equal(INTAKE_STATES[0][1], 'Not received')
})

test('answer key formats: 1-B, 1.B, 1(B), 1:b, and a plain run of letters', () => {
  assert.deepEqual(parseKey('1-B 2-C, 3.A 4(D) 5:b').key, { 1: 'B', 2: 'C', 3: 'A', 4: 'D', 5: 'B' })
  assert.deepEqual(parseKey('B C D A').key, { 1: 'B', 2: 'C', 3: 'D', 4: 'A' })
  assert.deepEqual(parseKey('BCDA').key, { 1: 'B', 2: 'C', 3: 'D', 4: 'A' })
  assert.equal(parseKey('hello world').count, 0)
  assert.deepEqual(parseKey('1-A 1-B').repeated, [1])
})

test('key plan shows what changes, what has no key and keys beyond the questions', () => {
  const qs = [{ answer: 'A' }, { answer: 'B' }, { answer: '' }]
  const p = planKey(qs, { 1: 'A', 2: 'C', 4: 'D' })
  assert.equal(p.changed, 1); assert.equal(p.same, 1); assert.equal(p.missing, 1); assert.deepEqual(p.beyond, [4])
  assert.equal(p.rows[1].from, 'B'); assert.equal(p.rows[1].to, 'C')
})

test('replace: case, whole word, special characters, counting', () => {
  assert.deepEqual(replaceText('Rs 5 and rs 6', 'rs', '₹'), { text: '₹ 5 and ₹ 6', n: 2 })
  assert.equal(replaceText('Rs 5 and rs 6', 'RS', '₹', { caseSensitive: true }).n, 0)
  assert.equal(replaceText('cat concat', 'cat', 'dog', { wholeWord: true }).text, 'dog concat')
  assert.equal(replaceText('a.b (x) a+b', '(x)', '[y]').text, 'a.b [y] a+b'); assert.equal(replaceText('abc', '', 'x').n, 0)
})

test('plan: only chosen fields, never touches picture data, skips locked papers', () => {
  const qs = [
    { id: 1, test_no: 1, question: 'Teh cat', option_a: '[[img:data:image/png;base64,Teh]]Teh', option_b: 'x', explanation: 'Teh end' },
    { id: 2, test_no: 2, question: 'Teh dog' }, { id: 3, test_no: 3, question: 'fine' },
  ]
  const p = planReplace(qs, 'Teh', 'The', { caseSensitive: true, locked: q => q.test_no === 2 })
  assert.equal(p.hits.length, 1); assert.equal(p.skippedLocked, 1); assert.equal(p.total, 3)
  assert.equal(p.hits[0].patch.option_a, '[[img:data:image/png;base64,Teh]]The')
  assert.equal(planReplace(qs, 'Teh', 'The', { fields: ['question'] }).hits[0].n, 1)
})
