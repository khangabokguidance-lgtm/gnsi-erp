import test from 'node:test'
import assert from 'node:assert/strict'
import { mockMarksTable, gradeOf } from '../src/lib/mockMarksTable.js'

const sections = [{ subject: 'Maths', max: 50 }, { subject: 'English', max: 50 }]
const students = [
  { id: 1, name: 'Ama', gcc: '101', phone: '9', batch: 'Achiever' },
  { id: 2, name: 'Tomba', gcc: '102', batch: 'Achiever' },
  { id: 3, name: 'Chaoba', gcc: '103', batch: 'Leader' },
  { id: 4, name: 'Absent Boy', gcc: '104', batch: 'Leader' },
]
const rows = [
  { gcc_no: '101', student_name: 'Ama', batch: 'Achiever', marks: { Maths: 40, English: 30 }, total: 70, max_total: 100 },
  { gcc_no: '102', student_name: 'Tomba', batch: 'Achiever', marks: { Maths: 20, English: 30 }, total: 50, max_total: 100 },
  { gcc_no: '0103', student_name: 'Chaoba', batch: 'Leader', marks: { Maths: 45, English: 45 }, total: 90, max_total: 100 },
]

test('every student is a line, ranked, with class rank, %, grade and best/weakest subject', () => {
  const { head, lines, summary } = mockMarksTable({ students, rows, sections })
  const col = h => head.indexOf(h)
  assert.equal(lines.length, 4)
  assert.deepEqual(lines.map(l => l.cells[col('Name')]), ['Chaoba', 'Ama', 'Tomba', 'Absent Boy'])
  assert.deepEqual(lines.map(l => l.cells[col('Rank')]), [1, 2, 3, '—'])
  assert.deepEqual(lines.slice(0, 3).map(l => l.cells[col('Class rank')]), [1, 1, 2])
  const ama = lines[1].cells
  assert.equal(ama[col('Maths %')], 80); assert.equal(ama[col('%')], 70); assert.equal(ama[col('Grade')], 'B')
  assert.equal(ama[col('Best subject')], 'Maths'); assert.equal(ama[col('Weakest subject')], 'English')
  assert.equal(lines[3].cells[col('Status')], 'Absent')
  assert.equal(summary.present, 3); assert.equal(summary.absent, 1); assert.equal(summary.topper, 'Chaoba'); assert.equal(summary.average, 70)
})

test('equal totals share a rank; grades follow the bands', () => {
  const { lines } = mockMarksTable({ students: students.slice(0, 2), rows: rows.slice(0, 2).map(r => ({ ...r, total: 60 })), sections })
  assert.deepEqual(lines.map(l => l.cells[0]), [1, 1])
  assert.deepEqual([95, 80, 65, 50, 40, 10].map(gradeOf), ['A+', 'A', 'B', 'C', 'D', 'E'])
})

test('teachers’ export has no phone column', () => {
  const { head, lines } = mockMarksTable({ students, rows, sections, phones: false })
  assert.equal(head.includes('Phone'), false)
  assert.equal(lines[0].cells.length, head.length)
})
