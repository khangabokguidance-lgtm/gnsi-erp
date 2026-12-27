import test from 'node:test'
import assert from 'node:assert/strict'
import { splitRepeats } from '../src/lib/mockResultRows.js'
import { studentSheet } from '../src/lib/missionSainikStudentResults.js'
import { OMR_SOURCE } from '../src/lib/missionSainikExam.js'

const S = 'Pre Mock Test 2027'
const row = (id, no, gcc, name, total, over = {}) => ({ id, series: S, test_no: no, test_name: `PMT-0${no}`, batch: 'Achiever', gcc_no: gcc, student_name: name,
  marks: { Maths: total }, max_marks: { Maths: 100 }, total, max_total: 100, source_file: OMR_SOURCE, created_at: '2026-12-08T10:00:00Z', ...over })

test('a test saved three times is one test on the student record, with the right rank', () => {
  const rows = [1, 2, 3].flatMap(n => [row(`a${n}`, 5, '809', 'Asha', 60), row(`b${n}`, 5, '810', 'Bimal', 80)])
  assert.equal(studentSheet(rows, { gcc: '809', name: 'Asha', batch: 'Achiever' }).tests.length, 3)   // what the report card showed
  const { rows: one, repeats } = splitRepeats(rows)
  assert.equal(repeats.length, 4)
  const { tests } = studentSheet(one, { gcc: '809', name: 'Asha', batch: 'Achiever' })
  assert.deepEqual(tests.map(t => [t.no, t.rank, t.of]), [[5, 2, 2]])
})

test('the newest save is kept, also after the student moved to another class', () => {
  const old = row('z', 5, '0809', 'Asha', 60), now = row('a', 5, '809', 'Asha', 70, { batch: 'Leader', created_at: '2026-12-09T10:00:00Z' })
  assert.deepEqual(splitRepeats([now, old]).rows, [now])
  assert.deepEqual(splitRepeats([old, now]).repeats, [old])
})

test('different results are never taken for repeats', () => {
  const up = { source_file: 'sheet.xlsx' }
  const rows = [row(1, 4, '809', 'Asha', 60), row(2, 5, '809', 'Asha', 60), row(3, 5, '809', 'Asha', 50, up),   // another test; typed or uploaded marks
    row(4, 5, '', 'Bina', 40, up), row(5, 5, '', 'Bina', 40, { ...up, batch: 'Leader' }),                         // same name, no GCC, another class
    row(6, 5, '811', 'Chan', 40, up), row(7, 5, '811', 'Dina', 40, up),                                          // a wrong GCC number on a sheet
    row(8, 5, '809', 'Asha', 60, { series: 'Mega Mock Test 2027' })]
  assert.deepEqual(splitRepeats(rows), { rows, repeats: [] })
  assert.deepEqual(splitRepeats(null), { rows: [], repeats: [] })
})
