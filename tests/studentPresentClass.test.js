// A student who moved class was split in two: the position came from one half and a missed test of the new class was not shown.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reportCards } from '../src/lib/reportCard.js'

const row = (no, gcc, name, batch, total) => ({ series: 'P', test_no: no, test_name: 'PMT ' + no, gcc_no: gcc, student_name: name, batch, total, max_total: 300, marks: {}, max_marks: {} })
const rows = [row(1, '1', 'Asha', 'Champion', 120), row(2, '1', 'Asha', 'Achiever', 270), row(3, '1', 'Asha', 'Achiever', 270),
  row(2, '2', 'Bina', 'Achiever', 290), row(3, '2', 'Bina', 'Achiever', 290), row(4, '2', 'Bina', 'Achiever', 290)]
const asha = { gcc: '1', name: 'Asha', batch: 'Achiever' }, bina = { gcc: '2', name: 'Bina', batch: 'Achiever' }

test('position counts all tests of a moved student, in the present class', () => {
  const [card] = reportCards(rows, [asha], 'P', [asha, bina])
  assert.deepEqual(card.position, { rank: 2, of: 2 })
})

test('a test of the present class that was missed shows as absent', () => {
  const [card] = reportCards(rows, [asha], 'P', [asha, bina])
  assert.deepEqual(card.tests.filter(t => t.absent).map(t => t.name), ['PMT 4'])
})

test('a peer who has since left the class is not counted in it', () => {
  const [card] = reportCards(rows, [asha], 'P', [asha, { ...bina, batch: 'Champion' }])
  assert.deepEqual(card.position, { rank: 1, of: 1 })
})
