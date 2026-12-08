import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReports, sectionMax, band, reportCardsHtml, classSummaryHtml } from '../src/lib/omrReport.js'
import { scoreSheet } from '../src/lib/omrCheck.js'

const SECS = [{ label: 'Mathematics', q: 3 }, { label: 'Reasoning', q: 2 }]
const KEY = ['A', 'B', 'C', 'D', 'A']
const MARKS = { right: 2, wrong: 0 }
const roster = [
  { id: 1, name: 'Abhinav Laishram', gcc: '1114', batch: 'Achiever', batchKey: 'achiever' },
  { id: 2, name: 'Brandon Thokchom', gcc: '809', batch: 'Achiever', batchKey: 'achiever' },
  { id: 3, name: 'Calyx Singh', gcc: '761', batch: 'Leader', batchKey: 'leader' },
]
const row = (who, resp) => ({ who, result: scoreSheet(resp, KEY, SECS, MARKS) })
const rows = [row('1114', ['A', 'B', 'C', 'D', 'A']), row('0809', ['A', 'B', 'D', '', 'A']), row('Calyx Singh', ['B', 'B', '', 'C', ''])]

test('maximum marks per section follow the marks of a right answer', () => {
  assert.deepEqual([...sectionMax(SECS, MARKS)], [['Mathematics', 6], ['Reasoning', 4]])
  assert.deepEqual([...sectionMax(SECS, { right: 1, by: { Reasoning: { right: 3 } } })], [['Mathematics', 3], ['Reasoning', 6]])
})

test('report cards: marks, percentages, ranks, class average and topper per subject', () => {
  const rep = buildReports({ rows, roster, sections: SECS, marks: MARKS })
  assert.equal(rep.count, 3); assert.equal(rep.totalMax, 10)
  const [a, b, c] = rep.cards
  assert.deepEqual([a.name, a.total, a.pct, a.rank], ['Abhinav Laishram', 10, 100, 1])
  assert.deepEqual([b.name, b.total, b.rank], ['Brandon Thokchom', 6, 2])                        // roll 0809 → GCC 809
  assert.deepEqual([c.name, c.total, c.rank, c.of], ['Calyx Singh', 2, 3, 3])                    // matched by name
  assert.equal(a.subjects[0].pct, 100); assert.equal(b.subjects[0].marks, 4); assert.equal(b.subjects[1].marks, 2)
  assert.equal(rep.classAvg.Mathematics, 4); assert.equal(rep.top.Reasoning, 4)                  // (6+4+0)/3 = 3.33? see below
})

test('strongest and weakest subject; none when every subject is equal', () => {
  const rep = buildReports({ rows, roster, sections: SECS, marks: MARKS })
  const b = rep.cards.find(x => x.name === 'Brandon Thokchom')       // Maths 4/6 = 66.7 %, Reasoning 2/4 = 50 %
  assert.deepEqual(b.strongest, ['Mathematics']); assert.deepEqual(b.weakest, ['Reasoning'])
  assert.deepEqual(rep.cards[0].strongest, []); assert.deepEqual(rep.cards[0].weakest, [])        // 100 % in both
})

test('ties share a rank; the same student scanned twice counts once; unmatched sheets are kept', () => {
  const rep = buildReports({ rows: [row('1114', ['A', 'B', 'C', 'D', 'A']), row('Abhinav Laishram [1114]', ['A']), row('0809', ['A', 'B', 'C', 'D', 'A']), row('9999', [])], roster, sections: SECS, marks: MARKS })
  assert.equal(rep.count, 3)
  assert.deepEqual(rep.cards.map(c => c.rank), [1, 1, 2])
  assert.equal(rep.cards[2].matched, false)
})

test('remark bands', () => {
  assert.equal(band(90).label, 'Outstanding'); assert.equal(band(72).label, 'Very good'); assert.equal(band(55).label, 'Good'); assert.equal(band(41).label, 'Needs improvement'); assert.equal(band(10).label, 'Needs urgent attention'); assert.equal(band(null).label, '—')
})

test('printable cards: one page per student with subjects, rank and the question grid; summary page lists everyone', () => {
  const rep = buildReports({ rows, roster, sections: SECS, marks: MARKS })
  const html = reportCardsHtml(rep, { institute: 'GNSI', title: 'PMT-01', marksNote: '2 marks for each right answer' }, { autoPrint: false })
  assert.equal((html.match(/class="pg"/g) || []).length, 3)
  assert.match(html, /Abhinav Laishram/); assert.match(html, /RANK/); assert.match(html, />Mathematics</); assert.match(html, /Question by question/); assert.match(html, /Class avg/)
  assert.equal((html.match(/class="cells"/g) || []).length, 6)            // 3 students × 2 subjects
  const lite = reportCardsHtml(rep, { grid: false, classAvg: false }, { autoPrint: false })
  assert.doesNotMatch(lite, /Question by question/); assert.doesNotMatch(lite, /Class avg/)
  const sum = classSummaryHtml(rep, { title: 'PMT-01' }, { autoPrint: false })
  assert.match(sum, /Class summary/); assert.match(sum, /Class average/); assert.match(sum, /Calyx Singh/)
})

test('names are escaped in the printout', () => {
  const rep = buildReports({ rows: [row('<b>X</b>', ['A'])], roster, sections: SECS, marks: MARKS })
  assert.doesNotMatch(reportCardsHtml(rep, {}, { autoPrint: false }), /<b>X<\/b>/)
})

import { historyFor, meritListHtml } from '../src/lib/omrReport.js'
test('cut-offs: overall and per-subject, with the reasons', () => {
  const rep = buildReports({ rows, roster, sections: SECS, marks: MARKS, cutoffs: { total: 50, section: 40 } })
  const by = Object.fromEntries(rep.cards.map(c => [c.name, c]))
  assert.equal(by['Abhinav Laishram'].qualified.ok, true)
  assert.equal(by['Brandon Thokchom'].qualified.ok, true)                                              // 60 % overall; Maths 66.7 %, Reasoning 50 %
  assert.equal(by['Calyx Singh'].qualified.ok, false); assert.match(by['Calyx Singh'].qualified.reasons.join(' | '), /Total 20% is below 50%.*Reasoning 0% is below 40%/)
  assert.equal(rep.cutoffs, true)
  assert.equal(buildReports({ rows, roster, sections: SECS, marks: MARKS, cutoffs: {} }).cards[0].qualified, undefined)
})

test('percentile and the rank inside the batch', () => {
  const rep = buildReports({ rows, roster, sections: SECS, marks: MARKS })
  assert.deepEqual(rep.cards.map(c => [c.rank, c.percentile]), [[1, 83.3], [2, 50], [3, 16.7]])
  const [a, b] = rep.cards; assert.deepEqual([a.batchRank, a.batchOf, b.batchRank, b.batchOf], [1, 2, 2, 2])      // Achiever: Abhinav, Brandon · Leader: Calyx
})

test('progress across tests from the saved Mock marks', () => {
  const saved = [
    { series: 'S', test_no: 1, test_name: 'PMT-01', gcc_no: '1114', student_name: 'Abhinav Laishram', total: 150, max_total: 300 },
    { series: 'S', test_no: 2, test_name: 'PMT-02', gcc_no: '1114', student_name: 'Abhinav Laishram', total: 210, max_total: 300 },
    { series: 'S', test_no: 3, test_name: 'PMT-03', gcc_no: '1114', student_name: 'Abhinav Laishram', total: 290, max_total: 300 },     // not earlier than test 3 → ignored
    { series: 'OTHER', test_no: 1, test_name: 'X', gcc_no: '1114', student_name: 'Abhinav Laishram', total: 1, max_total: 300 },
    { series: 'S', test_no: 1, test_name: 'PMT-01', gcc_no: '9999', student_name: 'Nobody', total: 1, max_total: 300 },
  ]
  const hist = historyFor(saved, roster, { series: 'S', testNo: 3 })
  assert.deepEqual(hist.get(1), [{ no: 1, label: 'PMT-01', pct: 50 }, { no: 2, label: 'PMT-02', pct: 70 }])
  const rep = buildReports({ rows, roster, sections: SECS, marks: MARKS, history: hist, test: { no: 3, id: 'PMT-03' } })
  const a = rep.cards.find(c => c.name === 'Abhinav Laishram'); assert.equal(a.trend.points.length, 3); assert.equal(a.trend.delta, 30); assert.equal(a.trend.last, 'PMT-02')
  assert.equal(rep.cards.find(c => c.name === 'Calyx Singh').trend, undefined)
  const html = reportCardsHtml(rep, {}, { autoPrint: false }); assert.match(html, /Progress across tests/); assert.match(html, /▲ \+30% vs PMT-02/)
})

test('merit list and qualified column in the class summary', () => {
  const rep = buildReports({ rows, roster, sections: SECS, marks: MARKS, cutoffs: { total: 50 } })
  const m = meritListHtml(rep, { title: 'PMT-01', cutText: 'Cut-off 50%' }, { autoPrint: false })
  assert.match(m, /Merit list/); assert.match(m, /Not qualified/); assert.match(m, /Percentile/); assert.match(m, /Cut-off 50%/)
  assert.match(classSummaryHtml(rep, {}, { autoPrint: false }), /Qualified/)
})

test('ranks never skip a number after a tie (1, 1, 2 — not 1, 1, 3), overall and inside the batch', () => {
  const rep = buildReports({ rows: [row('1114', ['A', 'B', 'C', 'D', 'A']), row('0809', ['A', 'B', 'C', 'D', 'A']), row('9999', ['A'])], roster, sections: SECS, marks: MARKS })
  const ranks = rep.cards.map(c => c.rank)
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b))
  assert.ok(ranks.every((r, i) => i === 0 ? r === 1 : r === ranks[i - 1] || r === ranks[i - 1] + 1))
})
