import test from 'node:test'
import assert from 'node:assert/strict'
import { studentSheet, studentSheetCsv, studentMessage } from '../src/lib/missionSainikStudentResults.js'

const row = (series, no, batch, gcc, name, marks, max) => ({ series, test_no: no, test_name: `T${no}`, batch, gcc_no: gcc, student_name: name, marks, max_marks: max, total: Object.values(marks).reduce((a, b) => a + b, 0), max_total: Object.values(max).reduce((a, b) => a + b, 0) })
const MAX = { Maths: 50, GK: 50 }
const rows = [
  row('Pre Mock Test 2027', 1, 'Achiever', '809', 'Asha', { Maths: 40, GK: 20 }, MAX), row('Pre Mock Test 2027', 1, 'Achiever', '810', 'Bimal', { Maths: 30, GK: 30 }, MAX),
  row('Pre Mock Test 2027', 2, 'Achiever', '810', 'Bimal', { Maths: 35, GK: 35 }, MAX),                                   // Asha absent in test 2
  row('Pre Mock Test 2027', 3, 'Achiever', '0809', 'Asha', { Maths: 45, GK: 45 }, MAX), row('Pre Mock Test 2027', 3, 'Achiever', '810', 'Bimal', { Maths: 10, GK: 10 }, MAX),
  row('Mega Mock Test 2027', 1, 'Achiever', '809', 'Asha', { Maths: 50, GK: 25 }, MAX),
]
const st = { name: 'Asha', gcc: '809', batch: 'Achiever' }

test('collects the student’s tests, ranks them, and finds the test missed', () => {
  const s = studentSheet(rows, st)
  assert.equal(s.tests.length, 4)
  const t1 = s.tests.find(t => t.kind === 'pre' && t.no === 1); assert.equal(t1.total, 60); assert.equal(t1.rank, 1); assert.equal(t1.of, 2); assert.equal(t1.pct, 60)
  assert.equal(s.tests.find(t => t.kind === 'pre' && t.no === 2).absent, true)
  assert.equal(s.tests.find(t => t.no === 3 && t.kind === 'pre').total, 90)    // GCC 0809 matches 809
  assert.equal(s.summary.sat, 3); assert.equal(s.summary.absent, 1)
})
test('summary: subject averages, weakest subject and trend', () => {
  const s = studentSheet(rows, st).summary
  assert.equal(s.weakest.label, 'GK'); assert.equal(s.strongest.label, 'Maths')
  assert.ok(s.trend > 0)
  assert.equal(s.best.pct, 90)
})
test('a student with no marks gets an empty sheet and a polite message', () => {
  const s = studentSheet(rows, { name: 'Zed', gcc: '999', batch: 'Other' })
  assert.equal(s.tests.length, 0); assert.match(studentMessage({ name: 'Zed' }, s), /no Mock Test result/)
})
test('csv and message carry the numbers', () => {
  const s = studentSheet(rows, st), csv = studentSheetCsv(st, s)
  assert.equal(csv[2][0], 'Series'); assert.ok(csv.some(r => r.includes('Absent')))
  assert.match(studentMessage(st, s, 'GNSI'), /rank 1 of 2|rank 1 of/)
})
