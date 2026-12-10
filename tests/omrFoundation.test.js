import test from 'node:test'
import assert from 'node:assert/strict'
import { foundationKit } from '../src/lib/omrFoundation.js'

const tests = [{ id: 't1', test_no: 1, title: 'Test 01', test_date: '2026-12-07', locked: false }, { id: 't2', test_no: 2, title: 'Test 02', test_date: '2026-12-14', locked: true }]
const papers = { t1: [{ subject: 'Maths', questions: 4, marks_each: 2 }, { subject: 'English', questions: 3, marks_each: 1 }] }
const roster = [{ id: 's1', name: 'Asha Devi', gcc: '809', batch: 'Udaan', batchKey: 'udaan' }, { id: 's2', name: 'Bimal Singh', gcc: '1114', batch: 'Pragati', batchKey: 'pragati' }]
const q = (subject, position, answer) => ({ id: `${subject}${position}`, subject, position, answer, question: 'q', option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd' })

test('tests, sections and marks follow the test papers', () => {
  const K = foundationKit({ tests, papersByTest: papers }), ts = K.tests()
  assert.equal(ts.length, 2); assert.equal(ts[0].tid, 't1'); assert.equal(ts[0].no, 1)
  assert.deepEqual(K.sections(ts[0]), [{ label: 'Maths', q: 4 }, { label: 'English', q: 3 }])
  assert.deepEqual(K.marks(2, 0.5, ts[0]).by, { Maths: { right: 2, wrong: 0.5 }, English: { right: 1, wrong: 0.5 } })
})

test('answer key comes from the saved questions in paper order, short subjects are reported', () => {
  const K = foundationKit({ tests, papersByTest: papers }), t = K.tests()[0], secs = K.sections(t)
  const qs = [q('Maths', 1, 'B'), q('Maths', 2, 'C'), q('Maths', 3, 'A'), q('Maths', 4, 'D'), q('English', 1, 'A'), q('English', 2, 'B')]
  const { key, short } = K.key(t, secs, 'A', qs)
  assert.deepEqual(key, ['B', 'C', 'A', 'D', 'A', 'B', ''])
  assert.deepEqual(short, [{ label: 'English', have: 2, need: 3 }])
})

test('saving builds one marks row per student and subject, capped at the maximum, and counts replaced marks', () => {
  const K = foundationKit({ tests, papersByTest: papers, allMarks: [{ test_id: 't1', student_id: 's1', subject: 'Maths', marks: 3 }] })
  const t = K.tests()[0]
  const plan = K.plan({ test: t, roster, who: 'Admin', checked: [
    { who: '0809', result: { sections: [{ label: 'Maths', marks: 99 }, { label: 'English', marks: -1 }] } },
    { who: 'Nobody Here', result: { sections: [] } },
  ] })
  assert.equal(plan.matchedCount, 1); assert.equal(plan.unmatched.length, 1); assert.equal(plan.replaced, 1)
  assert.equal(plan.rows.length, 2)
  assert.equal(plan.rows.find(r => r.subject === 'Maths').marks, 8)       // capped at 4 × 2
  assert.equal(plan.rows.find(r => r.subject === 'English').marks, 0)     // never negative
  assert.equal(plan.rows[0].student_id, 's1'); assert.equal(plan.rows[0].batch, 'Udaan')
})

test('a second sheet for the same student is not saved twice', () => {
  const K = foundationKit({ tests, papersByTest: papers }), t = K.tests()[0]
  const plan = K.plan({ test: t, roster, who: 'Admin', checked: [{ who: '0809', result: { sections: [{ label: 'Maths', marks: 2 }] } }, { who: '0809', result: { sections: [{ label: 'Maths', marks: 4 }] } }] })
  assert.equal(plan.rows.length, 1); assert.equal(plan.unmatched.length, 1)
})

test('history sums every subject of earlier tests as a percentage', () => {
  const marks = [
    { test_id: 't1', student_id: 's1', student_name: 'Asha Devi', gcc_no: '809', subject: 'Maths', marks: 6 },
    { test_id: 't1', student_id: 's1', student_name: 'Asha Devi', gcc_no: '809', subject: 'English', marks: 3 },
  ]
  const K = foundationKit({ tests, papersByTest: papers, allMarks: marks })
  const h = K.history(K.tests()[1], roster)
  assert.equal(h.get('s1')[0].pct, 81.8)      // 9 of (4×2 + 3×1 = 11)
})

test('a class with its own paper is capped at that paper’s maximum', () => {
  const all = { t1: [...papers.t1.map(p => ({ ...p, class_name: '' })), { subject: 'Maths', questions: 4, marks_each: 5, class_name: 'Udaan' }] }
  const K = foundationKit({ tests, papersByTest: papers, allPapersByTest: all }), t = K.tests()[0]
  const plan = K.plan({ test: t, roster, who: 'A', checked: [{ who: '0809', result: { sections: [{ label: 'Maths', marks: 99 }] } }, { who: '1114', result: { sections: [{ label: 'Maths', marks: 99 }] } }] })
  assert.equal(plan.rows.find(r => r.student_id === 's1').marks, 20)   // Udaan: 4 × 5
  assert.equal(plan.rows.find(r => r.student_id === 's2').marks, 8)    // Pragati: shared paper, 4 × 2
})

test('marks become one result per student and test with the class paper maximum, absent subjects left out', async () => {
  const { marksAsResults } = await import('../src/lib/omrFoundation.js')
  const all = { t1: [...papers.t1.map(p => ({ ...p, class_name: '' })), { subject: 'Maths', questions: 4, marks_each: 5, class_name: 'Udaan' }] }
  const tt = tests.map(t => ({ ...t }))
  const res = marksAsResults({ tests: tt, allPapersByTest: all, allMarks: [
    { test_id: 't1', student_id: 's1', student_name: 'Asha', gcc_no: '809', batch: 'Udaan', subject: 'Maths', marks: 12 },
    { test_id: 't1', student_id: 's1', student_name: 'Asha', gcc_no: '809', batch: 'Udaan', subject: 'English', marks: 2 },
    { test_id: 't1', student_id: 's1', student_name: 'Asha', gcc_no: '809', batch: 'Udaan', subject: 'GK', marks: null, absent: true },
  ] })
  assert.equal(res.length, 1); assert.equal(res[0].total, 14); assert.equal(res[0].max_total, 23)   // Udaan Maths 4×5 + English 3×1
  assert.deepEqual(Object.keys(res[0].marks), ['Maths', 'English'])
})

test('a class with its own paper is marked with its own marks per question', () => {
  const tests = [{ id: 't1', test_no: 1 }]
  const shared = [{ subject: 'EVS', questions: 25, marks_each: 2 }]
  const kit = foundationKit({ tests, papersByTest: { t1: shared }, allPapersByTest: { t1: [...shared, { subject: 'EVS', questions: 25, marks_each: 4, class_name: 'Pragati' }] } })
  const t = { tid: 't1' }
  assert.equal(kit.marks(2, 0, t).by.EVS.right, 2)
  assert.equal(kit.marks(2, 0, t, 'Udaan').by.EVS.right, 2)
  assert.equal(kit.marks(2, 0, t, 'Pragati').by.EVS.right, 4)
})
