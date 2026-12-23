import test from 'node:test'
import assert from 'node:assert/strict'
import { chapterAnalysis, chapterMatrix, planMap, PLAN_SERIES, comingTests, revisionList, revisionGroups, classComparison, averagesOf, teacherNeeds } from '../src/lib/chapterAnalysis.js'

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
  assert.equal(chapterMatrix(r.students, s => revisionList(s, new Map())).length, 3)
})

test('change across tests of the same chapter; one test gives no change', () => {
  const { students: [s] } = chapterAnalysis([row('A', 3, { Mathematics: 20 }), row('A', 1, { Mathematics: 40 }), row('A', 2, { Mathematics: 25 })], plan)
  const by = Object.fromEntries(s.chapters.map(c => [c.chapter, c]))
  assert.equal(Object.values(by).find(c => c.tests.length === 2).change, -40); assert.equal(by['Lines & Angles'].change, null)
})
test('coming tests: only future dates without results, soonest first', () => {
  const tests = [{ no: 1, date: '2026-12-01' }, { no: 2, date: '2026-12-20' }, { no: 3, date: '2026-12-23' }]
  assert.deepEqual(comingTests(plan, tests, new Set(), '2026-12-23').get('mathematics|fractions'), [{ no: 3, date: '2026-12-23' }])
  assert.equal(comingTests(plan, tests, new Set([3]), '2026-12-23').size, 0)
})
test('priority: weak and asked again is high, weak alone medium, passed but far behind the class is watch', () => {
  const { students } = chapterAnalysis([row('A', 1, { Mathematics: 10, Science: 25 }), row('A', 2, { Mathematics: 15 })], plan)
  const avg = new Map([['mathematics|fractions', 22], ['science|light sound', 70], ['mathematics|lines and angles', 32]])
  const l = revisionList(students[0], avg, new Map([['mathematics|fractions', [{ no: 3, date: '2026-12-24' }]]]))
  assert.deepEqual(l.map(c => [c.chapter, c.priority]), [['Fractions', 'high'], ['Lines & Angles', 'medium'], ['Light + Sound', 'watch']])
  assert.deepEqual(l[0].why, ['below 40%', 'asked again in PMT-03'])
})
test('class comparison and revision groups', () => {
  const { students } = chapterAnalysis([row('A', 1, { Mathematics: 10 }), row('B', 1, { Mathematics: 5 }), row('C', 1, { Mathematics: 40 }, { batch: 'Leader' })], plan)
  const cmp = classComparison(students)
  assert.deepEqual([cmp.batches, cmp.rows[0].gap, cmp.rows[0].lowest, cmp.rows[0].cells.Achiever.weak], [['Achiever', 'Leader'], 65, 'Achiever', 2])
  assert.equal(averagesOf(cmp, 'Leader').get('mathematics|fractions'), 80)
  assert.deepEqual(revisionGroups(students).map(g => g.list.map(x => x.sid)), [['B', 'A']])
})

test('teacher needs: whole class, small group or one by one, for each class separately', () => {
  const many = (n, weak, batch) => Array.from({ length: n }, (_, i) => row(batch + i, 1, { Mathematics: i < weak ? 5 : 45 }, { batch }))
  const need = rows => teacherNeeds(chapterAnalysis(rows, plan).students)
  const r = need([...many(6, 3, 'Achiever'), ...many(7, 3, 'Leader'), ...many(2, 2, 'Champion'), ...many(4, 0, 'Udaan')])
  assert.deepEqual(r.subjects[0].items.map(x => [x.batch, x.need]), [['Achiever', 'class'], ['Leader', 'group'], ['Champion', 'one']])
  assert.deepEqual([r.total, r.withWeak, r.reteach, r.subjects[0].weakStudents, r.subjects[0].students], [19, 8, 1, 8, 19])
})
test('students who need most help: every subject, or only one', () => {
  const r = teacherNeeds(chapterAnalysis([row('A', 1, { Mathematics: 5, Science: 5 }), row('B', 1, { Mathematics: 5, Science: 45 })], plan).students)
  assert.deepEqual(r.help.map(h => [h.sid, h.spread, h.subjects]), [['A', 'all', ['Mathematics', 'Science']], ['B', 'one', ['Mathematics']]])
})
