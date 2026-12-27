// Adding a Foundation test that is missing from the list: its number, its papers and its place on the report card.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newTestPlan, freeTestNo, SUBJECTS } from '../src/missionFoundationData.js'
import { marksAsResults } from '../src/lib/omrFoundation.js'
import { studentSheet } from '../src/lib/missionSainikStudentResults.js'

const today = '2026-12-27'
const tests = [{ id: 'b', test_no: 2, title: 'Knowledge Based Test II', test_date: '2026-12-14', duration_min: 90 }]
const base = { title: ' Knowledge Based  Test I ', date: '2026-12-07', no: 1, batches: ['Udaan', 'Pragati'], tests, today }

test('a past test copies the papers but not the chapters, and is not late work', () => {
  const sourcePapers = [{ id: 'x', test_id: 'b', subject: 'EVS', questions: 20, marks_each: 1, syllabus: 'Water', status: 'Pending', class_name: '' }, { subject: 'EVS', questions: 10, marks_each: 2, class_name: 'Pragati' }]
  const { test: t, papers } = newTestPlan({ ...base, source: tests[0], sourcePapers })
  assert.deepEqual([t.title, t.test_no, t.status, t.duration_min], ['Knowledge Based Test I', 1, 'Conducted', 90])
  assert.deepEqual(papers.map(p => [p.subject, p.questions, p.marks_each, p.class_name, p.status]), [['EVS', 20, 1, '', 'Approved'], ['EVS', 10, 2, 'Pragati', 'Approved']])
  assert.ok(papers.every(p => !('id' in p) && !('test_id' in p) && !('syllabus' in p)))
  assert.deepEqual(Object.keys(papers[0]), Object.keys(papers[1]))
})

test('default subjects without a source; a future test is Planned', () => {
  const { test: t, papers } = newTestPlan({ ...base, date: '2027-02-01' })
  assert.equal(t.status, 'Planned')
  assert.deepEqual(papers.map(p => p.subject), SUBJECTS.map(s => s.label))
  assert.ok(papers.every(p => p.status === 'Pending'))
})

test('refuses a used number, a used name and missing details', () => {
  assert.match(newTestPlan({ ...base, no: 2 }).error, /already used by Knowledge Based Test II/)
  assert.match(newTestPlan({ ...base, title: 'knowledge based test ii' }).error, /already in the list/)
  for (const bad of [{ title: ' ' }, { date: '' }, { no: 0 }, { batches: [] }]) assert.ok(newTestPlan({ ...base, ...bad }).error)
})

test('the lowest free number is offered', () => {
  assert.equal(freeTestNo(tests), 1)
  assert.equal(freeTestNo([{ test_no: 1 }, { test_no: 2 }]), 3)
})

test('an earlier test added later comes first on the report card', () => {
  const all = [{ id: 'a', test_no: 9, title: 'KBT I', test_date: '2026-12-07' }, ...tests]
  const allMarks = ['b', 'a'].map(id => ({ test_id: id, student_id: 's', student_name: 'A', gcc_no: '1', batch: 'Udaan', subject: 'EVS', marks: 10 }))
  const papers = [{ subject: 'EVS', questions: 25, marks_each: 2 }]
  const rows = marksAsResults({ tests: all, allMarks, allPapersByTest: { a: papers, b: papers } })
  assert.deepEqual(studentSheet(rows, { gcc: '1', name: 'A', batch: 'Udaan' }).tests.map(t => t.name), ['KBT I', 'Knowledge Based Test II'])
})

test('subjects come in their usual order, whatever order the marks are read in', () => {
  const allMarks = [...SUBJECTS].reverse().map(s => ({ test_id: 'b', student_id: 's', student_name: 'A', gcc_no: '1', batch: 'Udaan', subject: s.label, marks: 10 }))
  const rows = marksAsResults({ tests, allMarks, allPapersByTest: {} })
  assert.deepEqual(studentSheet(rows, { gcc: '1', name: 'A', batch: 'Udaan' }).tests[0].subjects.map(x => x.label), SUBJECTS.map(s => s.label))
})
