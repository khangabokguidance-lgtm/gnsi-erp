import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planMockSave } from '../src/lib/omrMarks.js'
import { withPresentBatch } from '../src/lib/missionSainikStudentResults.js'
import { prizeList } from '../src/lib/missionSainikPrizes.js'
import { rankResults } from '../src/lib/missionSainikExam.js'
import { rankStudents } from '../src/lib/missionSainikGroups.js'

const S = 'Pre Mock Test 2027'
const row = (no, gcc, name, batch, total) => ({ id: `${no}-${gcc}`, series: S, test_no: no, gcc_no: gcc, student_name: name, batch, total, max_total: 300, marks: { Mathematics: 30 }, max_marks: { Mathematics: 50 }, source_file: 'x.xlsx', created_at: '2026-12-01T00:00:00Z' })
const roster = [{ id: 1, gcc: '0101', name: 'Asha', batch: 'Achiever', batchKey: 'achiever' }, { id: 2, gcc: '0202', name: 'Bina', batch: 'Champion', batchKey: 'champion' }]
const save = (existing, who) => planMockSave({ kind: 'pre', series: S, test: { no: 4, id: 'PMT-04' }, roster, existing, results: who.map(w => ({ who: w, result: { sections: [{ label: 'Mathematics', marks: 40 }] } })) }).batches

test('saving again keeps a saved student who has left the class, as saved', () => {
  const [a] = save([row(4, '0101', 'Asha', 'Achiever', 200), row(4, '0202', 'Bina', 'Achiever', 210)], ['Asha'])
  const bina = a.rows.find(r => r.student_name === 'Bina')
  assert.deepEqual([a.rows.length, bina.total, bina.rank, bina.source_file, bina.created_at, bina.id, a.kept], [2, 210, 1, 'x.xlsx', '2026-12-01T00:00:00Z', undefined, 1])
})

test('a student scanned in their new class is not also carried over in the old one', () => {
  const batches = save([row(4, '0101', 'Asha', 'Achiever', 200), row(4, '0202', 'Bina', 'Achiever', 210)], ['Asha', 'Bina'])
  assert.deepEqual(batches.map(b => [b.batch, b.rows.map(r => r.student_name)]), [['Achiever', ['Asha']], ['Champion', ['Bina']]])
})

const moved = [row(1, '7', 'Cy', 'Champion', 100), row(2, '7', 'Cy', 'Achiever', 200), row(2, '9', 'Ed', 'Champion', 90), row(3, '8', 'Di', 'Achiever', 150)]
const present = withPresentBatch(moved, [{ gcc: '7', name: 'Cy', batch: 'Achiever' }])

test('full attendance needs every test of the present class', () => {
  assert.deepEqual(prizeList(present).filter(a => a.group === 'Full attendance'), [])
})

test('a class list on certificates counts all tests of a moved student', () => {
  const cy = rankResults(present.filter(r => r.batch === 'Achiever')).find(r => r.name === 'Cy')
  assert.deepEqual([cy.tests, cy.pct], [2, 50])
})

test('merit groups do not give one namesake the other’s marks', () => {
  const two = [{ id: 1, gcc: '11', name: 'Ravi Singh' }, { id: 2, gcc: '22', name: 'Ravi Singh' }]
  assert.deepEqual(rankStudents(two, [row(1, '11', 'Ravi Singh', 'Achiever', 250)], { series: S }).map(r => [r.gcc, r.pct]), [['11', 83.3], ['22', null]])
})
