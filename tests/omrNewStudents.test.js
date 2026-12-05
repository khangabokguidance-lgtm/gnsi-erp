import test from 'node:test'
import assert from 'node:assert/strict'
import { classesOf, suggestClass, newStudentRow, tidyName } from '../src/lib/omrNewStudents.js'

const roster = [
  { id: 1, name: 'A', gcc: '1001', batch: 'Achiever', batchKey: 'achiever', raw: { course: 'Sainik', batch: 'Achiever' } },
  { id: 2, name: 'B', gcc: '1002', batch: 'Achiever', batchKey: 'achiever', raw: { course: 'Sainik', batch: 'Achiever' } },
  { id: 3, name: 'C', gcc: '2001', batch: 'Leader', batchKey: 'leader', raw: { course: 'Sainik', batch: 'Leader' } },
]
const classes = classesOf(roster)
const byRoll = { 1001: roster[0], 1002: roster[1], 2001: roster[2] }
const studentOf = r => byRoll[r.roll] || null

test('classes carry how their students are written in Students', () => {
  assert.deepEqual(classes.map(c => [c.key, c.n]), [['achiever', 2], ['leader', 1]])
  assert.deepEqual(classes[1].raw, { course: 'Sainik', batch: 'Leader' })
})

test('the class is taken from the sheets with the same section first, then the whole scan', () => {
  const sheets = [{ roll: '1001', section: 'A' }, { roll: '1002', section: 'A' }, { roll: '2001', section: 'B' }, { roll: '9999', section: 'B' }]
  assert.equal(suggestClass(sheets[3], sheets, studentOf, classes).key, 'leader')
  assert.equal(suggestClass({ roll: '9998', section: '' }, sheets, studentOf, classes).key, 'achiever')
  assert.equal(suggestClass({ roll: '9998' }, [], studentOf, classes, { preferKey: 'leader' }).key, 'leader')
})

test('the new row is in the chosen class and needs a name', () => {
  const { row } = newStudentRow({ name: ' RAJKUMAR  sana3 ', gcc: '0457', cls: classes[1] })
  assert.deepEqual(row, { name: 'Rajkumar Sana', gcc_no: 457, course: 'Sainik', batch: 'Leader', class_name: null, status: 'Active' })
  assert.ok(newStudentRow({ name: '', cls: classes[0] }).error)
  assert.ok(newStudentRow({ name: 'Ok Name', cls: null }).error)
  assert.equal(tidyName("o'neil  DEV"), "O'Neil Dev")
})

test('only the classes that can be chosen are suggested', () => {
  const r2 = [...roster, { id: 9, name: 'K', gcc: '3001', batch: 'Combined', batchKey: 'combined', raw: { course: 'Combined Course' } }, { id: 10, name: 'L', gcc: '3002', batch: 'Combined', batchKey: 'combined', raw: { course: 'Combined Course' } }]
  const only = classesOf(r2).filter(c => c.key !== 'combined')
  const by = { 3001: r2[3], 3002: r2[4], 2001: r2[2] }
  const sheets = [{ roll: '3001', section: 'E' }, { roll: '3002', section: 'E' }, { roll: '2001', section: 'E' }]
  assert.equal(suggestClass({ roll: '0848', section: 'E' }, sheets, r => by[r.roll] || null, only).key, 'leader')
})
