import test from 'node:test'
import assert from 'node:assert/strict'
import { parseKey, parseResponses, parseBatch, scoreSheet, resultsCsv } from '../src/lib/omrCheck.js'
import { code39Modules, omrSheetsHtml } from '../src/lib/omrSheet.js'

const SECS = [{ label: 'Maths', q: 3 }, { label: 'GK', q: 2 }]

test('answer key: numbered pairs or a plain run of letters', () => {
  assert.deepEqual(parseKey('1B 2c 3-A, 5:D', 5), ['B', 'C', 'A', '', 'D'])
  assert.deepEqual(parseKey('B C A D', 5), ['B', 'C', 'A', 'D', ''])
  assert.deepEqual(parseKey('', 2), ['', ''])
})

test('responses: letters, blanks and double marks', () => {
  assert.deepEqual(parseResponses('BC-A*', 6), ['B', 'C', '', 'A', '*', ''])
  assert.deepEqual(parseResponses('b, c ; a', 3), ['B', 'C', 'A'])
  assert.deepEqual(parseResponses('B.C_A0', 6), ['B', '', 'C', '', 'A', ''])
})

test('a batch: one student per line, several separators', () => {
  const rows = parseBatch('1114 BCADA\n1031,B,C,A,D,A\nABHINAV LAISHRAM: BC-AD\n\n', 5)
  assert.deepEqual(rows.map(r => r.who), ['1114', '1031', 'ABHINAV LAISHRAM'])
  assert.deepEqual(rows[1].resp, ['B', 'C', 'A', 'D', 'A']); assert.deepEqual(rows[2].resp, ['B', 'C', '', 'A', 'D'])
})

test('scoring: right, wrong, blank, double marks, negative marking, per subject', () => {
  const key = ['B', 'C', 'A', 'D', 'A']
  const r = scoreSheet(['B', 'C', 'D', '', '*'], key, SECS, { right: 2, wrong: -0.5 })
  assert.equal(r.right, 2); assert.equal(r.wrong, 2); assert.equal(r.blank, 1); assert.equal(r.attempted, 4)
  assert.equal(r.score, 4 - 0.5 - 0.5 - 0)
  assert.deepEqual(r.sections.map(s => [s.label, s.right, s.wrong, s.blank, s.marks]), [['Maths', 2, 1, 0, 3.5], ['GK', 0, 1, 1, -0.5]])
  assert.deepEqual(r.status, ['right', 'right', 'wrong', 'blank', 'wrong'])
})

test('questions without a key answer are not counted', () => {
  const r = scoreSheet(['B', 'C', 'A', 'D', 'A'], ['B', '', '', '', ''], SECS)
  assert.equal(r.right, 1); assert.equal(r.sections.reduce((n, s) => n + s.q, 0), 1)
})

test('a section that continues in a second column is scored as one subject', () => {
  const r = scoreSheet(Array(30).fill('A'), Array(30).fill('A'), [{ label: 'Maths', q: 30 }])
  assert.equal(r.sections.length, 1); assert.equal(r.sections[0].right, 30)
})

test('results CSV has one row per student with subject columns', () => {
  const key = ['B', 'C', 'A', 'D', 'A'], r = scoreSheet(['B', 'C', 'A', 'D', 'A'], key, SECS)
  const csv = resultsCsv([{ who: '1114', result: r }], SECS).split('\n')
  assert.equal(csv[0], '"Student","Maths right","Maths marks","GK right","GK marks","Right","Wrong","Blank","Total marks"')
  assert.equal(csv[1], '"1114","3","3","2","2","5","0","0","5"')
})

test('Code 39 barcode matches the standard encoding (checked against python-barcode)', () => {
  assert.equal(code39Modules('111401'), '1000101110111010111010001010111011101000101011101110100010101110101000111010111010100011101110101110100010101110100010111011101')
  assert.equal(code39Modules('1114-01'), '10001011101110101110100010101110111010001010111011101000101011101010001110101110100010101110111010100011101110101110100010101110100010111011101')
})

test('answer-key sheet darkens the correct bubbles and carries a MASTER KEY tag', () => {
  const html = omrSheetsHtml({ sections: SECS, keyLabel: 'MASTER KEY', key: ['B', 'C', 'A', 'D', 'A'], autoPrint: false })
  assert.equal((html.match(/class="b f"/g) || []).length, 5); assert.match(html, /MASTER KEY/)
})

test('booklet-set bubbles, barcode and room / seat appear only when asked for', () => {
  const st = [{ name: 'A One', gcc: '809', room: 'Room 2', seat: 'C4' }]
  const on = omrSheetsHtml({ sections: SECS, testNo: 7, bookletSets: true, autoPrint: false }, st)
  assert.match(on, /BOOKLET SET/); assert.match(on, /<svg/); assert.match(on, /0809-07/); assert.match(on, /Room 2 · Seat C4/)
  const off = omrSheetsHtml({ sections: SECS, testNo: 7, barcode: false, autoPrint: false }, st)
  assert.doesNotMatch(off, /BOOKLET SET/); assert.doesNotMatch(off, /<svg/)
  assert.doesNotMatch(omrSheetsHtml({ sections: SECS, autoPrint: false }), /<svg/)        // a blank sheet has no barcode
})

test('key adjustments: either of two answers, and bonus questions', () => {
  assert.deepEqual(parseKey('1B 2AB 3* 4D', 5), ['B', 'AB', '*', 'D', ''])
  assert.deepEqual(parseKey('1ba 2*', 2), ['AB', '*'])
  const r = scoreSheet(['B', 'A', '', 'C', ''], ['B', 'AB', '*', 'D', 'C'], [{ label: 'M', q: 5 }], { right: 1, wrong: 0 })
  assert.deepEqual(r.status, ['right', 'right', 'right', 'wrong', 'blank'])        // Q2 accepts A, Q3 is a bonus even though left blank
  assert.equal(r.score, 3)
  const two = scoreSheet(['*'], ['AB'], [{ label: 'M', q: 1 }], { right: 1, wrong: 0 })
  assert.equal(two.status[0], 'wrong')                                               // two bubbles never earn a normal question
})

test('a key sheet darkens every accepted answer and leaves bonus questions empty', () => {
  const html = omrSheetsHtml({ sections: [{ label: 'M', q: 3 }], key: ['B', 'AB', '*'], keyLabel: 'MASTER KEY', autoPrint: false })
  assert.equal((html.match(/class="b f"/g) || []).length, 3)
})

test('a question with several correct answers: any of them earns the mark, however the key was typed', () => {
  for (const t of ['1AB 2C', '1 A,B 2 C', '1-A&B 2-C', '1.A/B 2.C', '1 A or B 2 C', '1 A and B  2 C', '1(A,B) 2(C)', '1:A, B, 2:C']) assert.deepEqual(parseKey(t, 2), ['AB', 'C'], t)
  const key = parseKey('1 A,B 2 C', 2), sec = [{ label: 'Maths', q: 2 }]
  assert.deepEqual(scoreSheet(['B', 'C'], key, sec).status, ['right', 'right'])
  assert.deepEqual(scoreSheet(['A', 'C'], key, sec).status, ['right', 'right'])
  assert.deepEqual(scoreSheet(['C', 'C'], key, sec).status, ['wrong', 'right'])
})
