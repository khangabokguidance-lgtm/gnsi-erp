import test from 'node:test'
import assert from 'node:assert/strict'
import { preSeries, reportCards, reportCardsHtml, gradeOf } from '../src/lib/reportCard.js'

const row = (series, no, gcc, name, total, batch = 'A') => ({ series, test_no: no, test_name: `PMT-0${no}`, test_date: `2026-12-0${no}`, batch, gcc_no: gcc, student_name: name, marks: { Maths: total }, max_marks: { Maths: 100 }, total, max_total: 100 })
const rows = [row('Pre Mock', 1, '1', 'Asha', 80), row('Pre Mock', 1, '2', 'Bina <x>', 60), row('Pre Mock', 2, '1', 'Asha', 90), row('Mega Mock', 1, '1', 'Asha', 10)]
const students = [{ id: 1, gcc: '2', name: 'Bina <x>', batch: 'A' }, { id: 2, gcc: '1', name: 'Asha', batch: 'A' }, { id: 3, gcc: '9', name: 'No Test', batch: 'Z' }]

test('report cards: Pre Mock only, one per student with tests, missed tests shown as absent', () => {
  assert.deepEqual(preSeries(rows), ['Pre Mock'])
  const cards = reportCards(rows, students, 'Pre Mock')
  assert.deepEqual(cards.map(c => c.student.name), ['Asha', 'Bina <x>'])
  assert.equal(cards[0].tests.length, 2)
  assert.equal(cards[1].summary.absent, 1)
  assert.equal(cards[1].tests[0].rank, 2)
  assert.deepEqual(cards[1].position, { rank: 2, of: 2 })
  assert.deepEqual([gradeOf(90), gradeOf(89.9), gradeOf(39), gradeOf(null)], ['A+', 'A', 'E', '—'])
})

test('report cards: one page block each, names escaped, parent signature present', () => {
  const html = reportCardsHtml(reportCards(rows, students, 'Pre Mock'), { programme: 'Mission Sainik 2027' })
  assert.equal(html.split('<section class="card').length - 1, 2)
  assert.ok(html.includes('Bina &lt;x&gt;') && !html.includes('Bina <x>'))
  assert.ok(html.includes('Signature of Parent / Guardian') && html.includes('ABSENT'))
})
