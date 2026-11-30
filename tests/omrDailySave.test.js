import test from 'node:test'
import assert from 'node:assert/strict'
import { planDailySave } from '../src/lib/omrMarks.js'

const roster = [{ id: 1, name: 'Asha Devi', gcc: '809', batch: 'Achiever' }, { id: 2, name: 'Bimal Singh', gcc: '810', batch: 'Achiever' }, { id: 3, name: 'Chitra', gcc: '811', batch: 'Brave' }]
const res = (m, r, g, k) => ({ sections: [{ label: 'Mathematics', marks: m }, { label: 'Reasoning', marks: r }, { label: 'English Grammar', marks: g }, { label: 'General Knowledge', marks: k }] })
test('students are averaged per batch and subject, capped at the maximum', () => {
  const p = planDailySave({ test: { no: 4 }, roster, who: 'Admin', results: [{ who: '0809', result: res(60, 20, 10, 5) }, { who: '810', result: res(30, 10, 99, -3) }, { who: '0811', result: res(12, 4, 6, 8) }, { who: 'Nobody', result: res(1, 1, 1, 1) }] })
  assert.equal(p.matchedCount, 3); assert.equal(p.unmatched.length, 1)
  const a = p.rows.find(r => r.batch === 'Achiever')
  assert.deepEqual([a.test_no, a.maths, a.reasoning, a.grammar, a.gk], [4, 45, 15, 15, 2.5])
  assert.equal(p.rows.find(r => r.batch === 'Brave').maths, 12)
})
test('a batch that already has a row keeps its name and is flagged as replaced', () => {
  const p = planDailySave({ test: { no: 4 }, roster, existing: [{ test_no: 4, batch: 'achiever ', maths: 1, reasoning: 1, grammar: 1, gk: 1 }], results: [{ who: '809', result: res(10, 5, 5, 5) }] })
  assert.equal(p.batches[0].replaced, true); assert.equal(p.rows[0].batch, 'achiever ')
})
