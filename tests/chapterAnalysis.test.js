import test from 'node:test'
import assert from 'node:assert/strict'
import { chapterAnalysis, chapterMatrix, planMap, PLAN_SERIES } from '../src/lib/chapterAnalysis.js'

const plan = planMap([
  { test_no: 1, subject: 'Mathematics', chapter: 'Fractions' }, { test_no: 2, subject: 'Mathematics', chapter: 'Lines & Angles' },
  { test_no: 3, subject: 'Mathematics', chapter: 'fractions ' }, { test_no: 1, subject: 'Science', chapter: 'Light; Sound' }, { test_no: 2, subject: 'Science', chapter: ' ' },
])
const row = (sid, test_no, marks, o = {}) => ({ series: PLAN_SERIES, sid, student_name: sid, gcc_no: '1', batch: 'Achiever', test_no, marks, max_marks: { Mathematics: 50, Science: 50 }, ...o })

test('the marks of a subject count for the planned chapter, and a repeated chapter is added together', () => {
  const { students: [s] } = chapterAnalysis([row('A', 1, { Mathematics: 10 }), row('A', 2, { Mathematics: 40 }), row('A', 3, { Mathematics: 20 })], plan)
  assert.deepEqual(s.chapters.map(c => [c.chapter, c.got, c.max, c.pct, c.weak, c.tests]), [['Fractions', 30, 100, 30, true, [1, 3]], ['Lines & Angles', 40, 50, 80, false, [2]]])
  assert.deepEqual(s.weak.map(c => c.chapter), ['Fractions'])
})
test('missing marks are not zero, a real zero is, and unplanned tests are reported', () => {
  const r = chapterAnalysis([row('A', 1, { Mathematics: null, Science: 0 }), row('A', 2, { Science: 30 })], plan)
  assert.deepEqual(r.students[0].chapters.map(c => [c.chapter, c.pct]), [['Light + Sound', 0]])
  assert.deepEqual(r.unplanned, ['PMT 2 · Science'])
})
test('exactly the pass mark is not weak; a class pass mark is used; latest class wins', () => {
  const rows = [row('A', 1, { Mathematics: 20 }), row('B', 1, { Mathematics: 20 }), row('B', 2, { Mathematics: 50 }, { batch: 'Leader' })]
  const by = Object.fromEntries(chapterAnalysis(rows, plan, { passPct: 40, passByBatch: { Leader: 50 } }).students.map(s => [s.sid, s]))
  assert.equal(by.A.weak.length, 0); assert.equal(by.B.batch, 'Leader'); assert.equal(by.B.weak.length, 1)
})
test('other series never use the plan; class view and CSV', () => {
  assert.equal(chapterAnalysis([row('A', 1, { Mathematics: 5 }, { series: 'Pre Mock Test 2026' })], plan).students.length, 0)
  const r = chapterAnalysis([row('A', 1, { Mathematics: 5 }), row('B', 1, { Mathematics: 45 })], plan)
  assert.deepEqual([r.chapters[0].pct, r.chapters[0].students, r.chapters[0].weakNames], [50, 2, ['A']])
  assert.equal(chapterMatrix(r.students).length, 3)
})
