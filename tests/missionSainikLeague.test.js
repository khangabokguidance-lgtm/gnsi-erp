// Teacher League: only accepted work scores; quality/style bonuses; waiting list; periods; streak; ties.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { league, periodStart, PTS } from '../src/lib/missionSainikLeague.js'

const match = (raw, name) => String(raw || '').toLowerCase().includes(name.toLowerCase())
const settersOf = t => [t.setter]
const today = '2026-12-02'   // a Wednesday
const dateOf = (series, no) => (series === 'practice' && no === 1 ? '2026-12-10' : series === 'practice' && no === 2 ? '2026-12-03' : '')

test('periods: week starts Monday, month on the 1st', () => {
  assert.equal(periodStart('week', today), '2026-11-30')
  assert.equal(periodStart('month', today), '2026-12-01')
  assert.equal(periodStart('all', today), '')
})

test('only accepted work scores; the rest waits', () => {
  const tasks = [
    { kind: 'test', test_no: 1, subject: 'Mathematics', setter: 'Asha', verifier: 'Bina', status: 'Approved', submitted_on: '2026-11-30', due: '2026-12-01', verified_on: '2026-12-01', approved_on: '2026-12-01' },
    { kind: 'test', test_no: 2, subject: 'Mathematics', setter: 'Asha', verifier: 'Bina', status: 'Submitted', submitted_on: '2026-12-01', due: '2026-12-05' },
    { kind: 'test', test_no: 3, subject: 'Mathematics', setter: 'Asha', status: 'Pending', due: '2026-11-25' },
    { kind: 'test', test_no: 4, subject: 'Reasoning', setter: 'Chetan', verifier: 'Bina', status: 'Verified', submitted_on: '2026-12-01', due: '2026-11-28', verified_on: '2026-12-02' },
  ]
  const r = league({ people: ['Asha', 'Bina', 'Chetan'], tasks, today, period: 'week', match, settersOf })
  const A = r.find(x => x.name === 'Asha'), B = r.find(x => x.name === 'Bina'), C = r.find(x => x.name === 'Chetan')
  // Asha: accepted 20 + early 10 + approved 10 − overdue 10; the submitted-only section waits
  assert.equal(A.points, PTS.submit + PTS.early + PTS.approved + PTS.overdue)
  assert.ok(A.waiting.some(w => /PMT-02/.test(w.what)))
  assert.ok(A.entries.some(e => e.kind === 'submit' && e.by === 'verified by Bina'))
  // Bina: her verification of PMT-01 was approved (+15); her verification of PMT-04 waits for the admin
  assert.equal(B.points, PTS.verify)
  assert.ok(B.waiting.some(w => /PMT-04/.test(w.what)))
  // Chetan: verified but late → accepted, no early bonus
  assert.equal(C.points, PTS.submit)
})

test('questions score only in signed-off sections, with quality and style bonuses', () => {
  const lv = ['Easy', 'Medium', 'Hard']
  const qs = [
    // PB-01 Maths: 25 questions, all in on 1 Dec (test 10 Dec → early), every level, 10 explained, 5 Hard (index 2,7,…)
    ...Array.from({ length: 25 }, (_, i) => ({ series: 'practice', test_no: 1, section: 'Mathematics', uploaded_by: 'Asha', created_at: '2026-12-01T05:00:00Z', difficulty: i % 5 === 2 ? 'Hard' : lv[i % 2], explanation: i < 10 ? 'Because 3 × 4 = 12.' : '' })),
    // PB-02 Maths: 25 questions, signed off but with a review note, uploaded the day before its test (not early)
    ...Array.from({ length: 25 }, () => ({ series: 'practice', test_no: 2, section: 'Mathematics', uploaded_by: 'Asha', created_at: '2026-12-02T05:00:00Z', difficulty: 'Easy' })),
    // PB-03: not signed off → waits
    ...Array.from({ length: 4 }, () => ({ series: 'practice', test_no: 3, section: 'Mathematics', uploaded_by: 'Asha', created_at: '2026-12-02T05:00:00Z' })),
  ]
  const signoffs = [
    { series: 'practice', test_no: 1, section: 'Mathematics', verified_by: 'Admin', verified_at: '2026-12-02T08:00:00Z' },
    { series: 'practice', test_no: 2, section: 'Mathematics', verified_by: 'Admin', verified_at: '2026-12-02T09:00:00Z' },
  ]
  const reviews = [{ series: 'practice', test_no: 2, section: 'Mathematics' }]
  const [A] = league({ people: ['Asha'], questions: qs, signoffs, reviews, practiceQ: { Mathematics: 25 }, dateOf, today, period: 'week', match, settersOf })
  assert.equal(A.parts.question, 50)
  assert.equal(A.parts.set, 2)
  assert.equal(A.parts.explain, 10)
  assert.equal(A.parts.hard, 5)
  assert.equal(A.parts.balanced, 1)   // only PB-01 mixes all three levels
  assert.equal(A.parts.clean, 1)      // PB-02 had a review note
  assert.equal(A.parts.earlyup, 1)    // PB-02 came in one day before its test
  assert.equal(A.points, 50 + 2 * PTS.set + 10 * PTS.explain + 5 * PTS.hard + PTS.balanced + PTS.clean + PTS.earlyup)
  assert.ok(A.waiting.some(w => /PB-03/.test(w.what) && /not verified/.test(w.why)))
  assert.ok(A.entries.every(e => e.by.startsWith('verified by')))
  assert.equal(A.streak, 1)
})

test('ties share a rank', () => {
  const r = league({ people: ['X', 'Y', 'Z'], today, period: 'all', match, settersOf })
  assert.deepEqual(r.map(x => x.rank), [1, 1, 1])
})
