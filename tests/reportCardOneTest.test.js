import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reportCards, reportCardsHtml } from '../src/lib/reportCard.js'

const marks = { Mathematics: 30, Reasoning: 30, Science: 30, Vocabulary: 30, 'English Grammar': 30, 'General Knowledge': 30 }
const max = Object.fromEntries(Object.keys(marks).map(k => [k, 50]))
const row = (no, gcc, name, total) => ({ series: 'P', test_no: no, test_name: 'PMT-0' + no, gcc_no: gcc, student_name: name, batch: 'Achiever', total, max_total: 300, marks, max_marks: max })
const only5 = [row(5, '1', 'Asha', 180), row(5, '2', 'Bina', 200)]

test('a card for one test has no wording about many tests', () => {
  const html = reportCardsHtml(reportCards(only5, [{ gcc: '1', name: 'Asha', batch: 'Achiever' }], 'P'), { seriesName: 'PMT-05' })
  assert.ok(html.includes('This test: % and grade') && html.includes('PMT-05'))
  for (const s of ['Last 3 tests', 'last 3 tests', 'All tests:', 'Best test', 'Progress (%']) assert.ok(!html.includes(s), s)
})
