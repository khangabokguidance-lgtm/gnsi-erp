import test from 'node:test'
import assert from 'node:assert/strict'
import { parseContacts, resolveContacts } from '../src/lib/reportContacts.js'
import { preSeries, reportCards, reportCardsHtml, gradeOf, planFor, areasFor } from '../src/lib/reportCard.js'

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

const paper = (marks, max = 50) => ({ absent: false, max: max * marks.length, subjects: marks.map((got, i) => ({ label: `S${i}`, got, max })) })

test('target 250: subject targets add up to 250 and never pass full marks', () => {
  const p = planFor([paper([20, 30, 41, 33, 50, 12])])
  assert.equal(p.subjects.reduce((a, x) => a + x.target, 0), 250)
  assert.ok(p.subjects.every(x => x.target <= x.max && x.gain >= 0))
  assert.equal(planFor([paper([45, 45, 45, 45, 45, 45])]).need, 0)
  assert.equal(planFor([paper([10, 10], 50)]), null)   // not a 300-mark paper
})

test('report cards: the student photo is printed, with an empty box when there is none', () => {
  const html = reportCardsHtml(reportCards(rows, [{ ...students[1], photo: 'https://x/a.jpg' }, students[0]], 'Pre Mock'))
  assert.equal(html.split('<img src="https://x/a.jpg"').length - 1, 1)
  assert.ok(html.includes('<div class="photo"><span>Affix'))
})

test('areas of improvement: weakest subjects are marked, and the 250 plan is left off', () => {
  const a = areasFor([paper([15, 48]), paper([17, 47])])
  assert.deepEqual(a.map(x => x.level), ['Urgent', 'Good'])
  const html = reportCardsHtml(reportCards(rows, students, 'Pre Mock'), { guidance: 'areas' })
  assert.ok(html.includes('Areas of improvement') && !html.includes('How to score'))
})

test('report cards: the chosen teachers are printed, and a teacher who has left is not', () => {
  const contacts = resolveContacts(parseContacts('{"main":"2","subjects":{"Maths":"1","Old":"9"}}'), [{ id: 1, name: 'Sir <A>', phone: '9000000001' }, { id: 2, name: 'Ma’am B' }])
  assert.deepEqual(Object.keys(contacts.subjects), ['Maths'])
  const html = reportCardsHtml(reportCards(rows, students, 'Pre Mock'), { contacts })
  assert.ok(html.includes('Sir &lt;A&gt; (9000000001)') && html.includes('For improvement, please contact:</b> Ma’am B'))
  assert.deepEqual(parseContacts('not json'), { main: '', subjects: {}, phones: {} })
  const typed = resolveContacts(parseContacts('{"main":"1","phones":{"1":"9111111111"}}'), [{ id: 1, name: 'A', phone: '9000000001' }])
  assert.equal(typed.main.phone, '9111111111')
})
