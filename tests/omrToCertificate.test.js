// The whole path from a checked OMR sheet to a certificate: key + responses → score → saved rows (tagged OMR) → ranking → winner list.
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseKey, parseBatch, scoreSheet } from '../src/lib/omrCheck.js'
import { planMockSave } from '../src/lib/omrMarks.js'
import { EXAM_KINDS, examSections, onlyOmr, rankResults, OMR_SOURCE } from '../src/lib/missionSainikExam.js'

const kind = 'pre', series = EXAM_KINDS.pre.series, t = EXAM_KINDS.pre.tests()[0]
const secs = examSections(kind)                                            // six sections
const sheetSecs = secs.map(s => ({ label: s.subject, q: 2 }))             // 2 questions each keeps the test small: 12 questions
const N = 12
const roster = [
  { id: 1, name: 'Abhinav Laishram', gcc: '1114', batch: 'Achiever', batchKey: 'achiever' },
  { id: 2, name: 'Brandon Thokchom', gcc: '809', batch: 'Achiever', batchKey: 'achiever' },
  { id: 3, name: 'Calyx Singh', gcc: '761', batch: 'Achiever', batchKey: 'achiever' },
]
const KEY = 'ABCDABCDABCD'

function runScan(text, existing = []) {
  const key = parseKey(KEY, N)
  const results = parseBatch(text, N).map(r => ({ who: r.who, result: scoreSheet(r.resp, key, sheetSecs, { right: 25, wrong: 0 }) }))
  return { results, plan: planMockSave({ kind, series, test: t, roster, existing, results }) }
}

test('sheets are scored per section, saved as OMR rows and ranked best first', () => {
  const { results, plan } = runScan('1114 ABCDABCDABCD\n0809 ABCDABCD----\n0761 DDDDDDDDDDDD')
  assert.deepEqual(results.map(r => r.result.score), [300, 200, 25 * 3])                // all right · 8 of 12 · only the D answers (3 of 12)
  assert.equal(plan.matchedCount, 3); assert.equal(plan.unmatched.length, 0)
  const rows = plan.batches[0].rows
  assert.ok(rows.every(r => r.source_file === OMR_SOURCE))
  assert.deepEqual(rows.map(r => [r.student_name, r.total, r.rank]), [['Abhinav Laishram', 300, 1], ['Brandon Thokchom', 200, 2], ['Calyx Singh', 75, 3]])
  const ranked = rankResults(onlyOmr(rows))                                           // what Certificates ranks
  assert.deepEqual(ranked.map(r => [r.rank, r.name, r.pct]), [[1, 'Abhinav Laishram', 100], [2, 'Brandon Thokchom', 66.7], [3, 'Calyx Singh', 25]])
})

test('a student with no sheet is absent: no row, so no rank and no certificate', () => {
  const { plan } = runScan('1114 ABCDABCDABCD')
  assert.equal(plan.batches[0].rows.length, 1)
  assert.deepEqual(rankResults(onlyOmr(plan.batches[0].rows)).map(r => r.name), ['Abhinav Laishram'])
})

test('hand-typed marks of the same batch never reach the OMR results or certificates', () => {
  const hand = [{ series, test_no: t.no, batch: 'Achiever', gcc_no: '761', student_name: 'Calyx Singh', marks: { [secs[0].subject]: 50 }, max_marks: {}, total: 50, max_total: 300, source_file: 'Mission Sainik marks entry' }]
  const { plan } = runScan('1114 ABCDABCDABCD', hand)
  const rows = plan.batches[0].rows
  assert.equal(rows.length, 2)                                                        // kept in the table …
  assert.deepEqual(onlyOmr(rows).map(r => r.student_name), ['Abhinav Laishram'])       // … but invisible to Results
})

test('re-scanning replaces the earlier OMR marks of that student', () => {
  const first = runScan('1114 DDDDDDDDDDDD').plan.batches[0].rows
  const again = runScan('1114 ABCDABCDABCD', first).plan.batches[0]
  assert.equal(again.replaced, 1); assert.equal(again.rows.length, 1); assert.equal(again.rows[0].total, 300)
})
