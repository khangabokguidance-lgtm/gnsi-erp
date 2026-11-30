import test from 'node:test'
import assert from 'node:assert/strict'
import { analyseItems, analysisMatrix, resultMessage, messagesOf, analysisHtml } from '../src/lib/omrAnalysis.js'
import { nameMatchesSheet, duplicateRolls } from '../src/lib/omrMarks.js'
import { buildReports } from '../src/lib/omrReport.js'
import { scoreSheet } from '../src/lib/omrCheck.js'

const SECS = [{ label: 'Maths', q: 3 }, { label: 'GK', q: 2 }]
const KEY = ['A', 'B', 'C', 'D', '*']
// 10 students: everyone gets Q1 right; Q2 hard (key B, most choose C); Q3 split; Q4 skipped by most; Q5 bonus
const rows = Array.from({ length: 10 }, (_, i) => ({ resp: ['A', i < 1 ? 'B' : 'C', i < 5 ? 'C' : 'A', i < 3 ? 'D' : '', ''] }))

test('question analysis: right / wrong / blank, option counts and the top wrong option', () => {
  const an = analyseItems(rows, KEY, SECS)
  assert.equal(an.n, 10); assert.equal(an.items.length, 5)
  const [q1, q2, q3, q4, q5] = an.items
  assert.deepEqual([q1.pctRight, q1.counts.A], [100, 10]); assert.deepEqual([q2.pctRight, q2.topWrong], [10, { opt: 'C', pct: 90 }])
  assert.equal(q3.pctRight, 50); assert.equal(q4.pctBlank, 70); assert.equal(q4.counts.D, 3)
  assert.deepEqual(an.sections.map(s => [s.label, s.avgRight]), [['Maths', 53.3], ['GK', 30]])      // Q5 is a bonus: not in the average
})

test('flags: hard, easy, skipped, check key, bonus', () => {
  const [q1, q2, q3, q4, q5] = analyseItems(rows, KEY, SECS).items
  assert.deepEqual(q1.flags, ['easy']); assert.deepEqual(q2.flags, ['hard', 'check key']); assert.deepEqual(q3.flags, []); assert.deepEqual(q4.flags, ['skipped']); assert.deepEqual(q5.flags, ['bonus'])
})

test('a question the stronger students got wrong is flagged as weak', () => {
  const key = ['A', 'A', 'A', 'B']
  const many = Array.from({ length: 16 }, (_, i) => ({ resp: i < 8 ? ['A', 'A', 'A', 'A'] : ['B', 'B', 'B', 'B'] }))      // the eight strong students all pick A on Q4 (key B)
  const an = analyseItems(many, key, [{ label: 'M', q: 4 }])
  assert.ok(an.items[3].disc < 0); assert.ok(an.items[3].flags.includes('weak'))
})

test('analysis CSV and printout', () => {
  const an = analyseItems(rows, KEY, SECS)
  const m = analysisMatrix(an); assert.equal(m.length, 6); assert.equal(m[0][0], 'Q'); assert.match(m[2][13], /hard/i)
  const html = analysisHtml(an, { title: 'PMT-01 analysis' }, { autoPrint: false })
  assert.match(html, /PMT-01 analysis/); assert.match(html, /Look at these questions/); assert.match(html, /Q2/)
})

const roster = [{ id: 1, name: 'Abhinav Laishram', gcc: '1114', batch: 'Achiever', batchKey: 'a', phone: '9000000001' }]
test('parent message and the messages list', () => {
  const rep = buildReports({ rows: [{ who: '1114', result: scoreSheet(['A', 'B', 'C', 'D', 'A'], KEY, SECS, { right: 2, wrong: 0 }) }], roster, sections: SECS, marks: { right: 2, wrong: 0 } })
  const t = resultMessage(rep.cards[0], { title: 'PMT-01', institute: 'GNSI' })
  assert.match(t, /PMT-01/); assert.match(t, /Abhinav Laishram \(GCC 1114\)/); assert.match(t, /Total: 10 \/ 10 \(100%\) · Rank 1 of 1/); assert.match(t, /• Maths: 6 \/ 6 \(100%\)/)
  const [m] = messagesOf(rep.cards, { title: 'PMT-01' }); assert.equal(m.phone, '9000000001'); assert.equal(m.name, 'Abhinav Laishram')
})

test('name on the sheet vs the student record', () => {
  assert.equal(nameMatchesSheet('ABHINAV LAISHRAM', 'Abhinav Laishram'), true)
  assert.equal(nameMatchesSheet('KHANGEMBAM K MEITEI', 'Khangembam Koroungamba Meitei'), true)      // shortened
  assert.equal(nameMatchesSheet('ABHINAV LAISHRAN', 'Abhinav Laishram'), true)                       // a letter off
  assert.equal(nameMatchesSheet('BRANDON THOKCHOM', 'Abhinav Laishram'), false)
  assert.equal(nameMatchesSheet('', 'Abhinav Laishram'), null)
})

test('duplicate roll numbers', () => {
  assert.deepEqual([...duplicateRolls(['1114', '0809', '1114', '????', '12'])], ['1114'])
})
