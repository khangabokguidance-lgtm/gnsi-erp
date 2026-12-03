import test from 'node:test'
import assert from 'node:assert/strict'
import { answerKeyFromBank, keyToText } from '../src/lib/omrKey.js'
import { OMR_SOURCE, onlyOmr } from '../src/lib/missionSainikExam.js'
import { planMockSave, studentIndex, studentsWithoutSheet } from '../src/lib/omrMarks.js'
import { scoreSheet } from '../src/lib/omrCheck.js'
import { SUBJECTS } from '../src/missionSainikData.js'

const q = (section, answer, extra = {}) => ({ id: Math.random(), section, answer, question: 'q', option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd', ...extra })
const SECS = [{ label: 'Mathematics', q: 3 }, { label: 'Reasoning', q: 2 }]

test('key follows the paper: first q uploaded per section, in order; missing questions stay blank', () => {
  const bank = [q('Mathematics', 'B'), q('Mathematics', 'C'), q('Mathematics', 'A'), q('Mathematics', 'D'), q('Reasoning', 'D')]
  const { key, short } = answerKeyFromBank(SECS, bank)
  assert.deepEqual(key, ['B', 'C', 'A', 'D', ''])                     // the 4th Maths question is not used; Reasoning has 1 of 2
  assert.deepEqual(short, [{ label: 'Reasoning', have: 1, need: 2 }])
  assert.equal(keyToText(key), '1B 2C 3A 4D')
})

test('an admin-chosen question (in_paper) is used, topped up with the earliest others, in upload order', () => {
  const bank = [q('Mathematics', 'A'), q('Mathematics', 'B'), q('Mathematics', 'C', { in_paper: true }), q('Mathematics', 'D')]
  assert.deepEqual(answerKeyFromBank([{ label: 'Mathematics', q: 2 }], bank).key.slice(0, 2), ['A', 'C'])
})

test('deleted questions are ignored', () => {
  const bank = [q('Mathematics', 'A', { deleted_at: '2026-01-01' }), q('Mathematics', 'B')]
  assert.deepEqual(answerKeyFromBank([{ label: 'Mathematics', q: 1 }], bank).key, ['B'])
})

test('a shuffled booklet set has its own letters, the same as the paper builder (same seed)', () => {
  const bank = Array.from({ length: 10 }, (_, i) => q('Mathematics', 'ABCD'[i % 4], { id: i }))
  const sec = [{ label: 'Mathematics', q: 10 }]
  const a = answerKeyFromBank(sec, bank, { series: 'pre', testNo: 1, set: 'A', shuffleOpts: true }).key
  const a2 = answerKeyFromBank(sec, bank, { series: 'pre', testNo: 1, set: 'A', shuffleOpts: true }).key
  const b = answerKeyFromBank(sec, bank, { series: 'pre', testNo: 1, set: 'B', shuffleOpts: true }).key
  assert.deepEqual(a, a2); assert.notDeepEqual(a, b)
  assert.notDeepEqual(a, answerKeyFromBank(sec, bank, {}).key)         // unshuffled differs
})

test('per-section marks: a Mega Mock section can carry its own marks per question', () => {
  const r = scoreSheet(['A', 'A', 'A'], ['A', 'A', 'B'], [{ label: 'Maths', q: 2 }, { label: 'GK', q: 1 }], { right: 1, wrong: 0, by: { Maths: { right: 3, wrong: -1 } } })
  assert.deepEqual(r.sections.map(s => [s.label, s.marks]), [['Maths', 6], ['GK', 0]])
})

const roster = [
  { id: 1, name: 'Abhinav Laishram', gcc: '1114', batch: 'Achiever', batchKey: 'achiever' },
  { id: 2, name: 'Brandon Thokchom', gcc: '809', batch: 'Achiever', batchKey: 'achiever' },
  { id: 3, name: 'Calyx Singh', gcc: '761', batch: 'Achiever', batchKey: 'achiever' },
  { id: 4, name: 'Albert Yengkokpam', gcc: '1055', batch: 'Leader', batchKey: 'leader' },
]
const res = (m) => ({ sections: SUBJECTS.map((s, i) => ({ label: s.label, marks: m[i] ?? 0 })) })
const TEST = { no: 1, id: 'PMT-01', date: '2026-12-07' }

test('students are found by roll number (GCC padded) or by name', () => {
  const find = studentIndex(roster)
  assert.equal(find('0809').name, 'Brandon Thokchom'); assert.equal(find('1114').id, 1); assert.equal(find('albert yengkokpam').id, 4)
  assert.equal(find('9999'), null)
  assert.equal(find('Somebody Else [0809]').name, 'Brandon Thokchom')      // the roll in brackets wins over the name (two students can share a name)
})

test('saving keeps the marks already saved for the rest of the batch and updates only the scanned students', () => {
  const existing = [{ series: 'Pre Mock Test 2027', test_no: 1, batch: 'Achiever', gcc_no: '761', student_name: 'Calyx Singh', marks: { Mathematics: 40 }, total: 40 }]
  const plan = planMockSave({ kind: 'pre', series: 'Pre Mock Test 2027', test: TEST, roster, existing, results: [{ who: '1114', result: res([30, 20]) }, { who: '0809', result: res([10]) }, { who: '5555', result: res([1]) }] })
  assert.deepEqual(plan.unmatched, ['5555']); assert.equal(plan.matchedCount, 2); assert.equal(plan.batches.length, 1)
  const b = plan.batches[0]
  assert.equal(b.batch, 'Achiever'); assert.equal(b.rows.length, 3); assert.equal(b.scanned, 2); assert.equal(b.kept, 1)
  const calyx = b.rows.find(r => r.student_name === 'Calyx Singh'); assert.equal(calyx.marks.Mathematics, 40)          // untouched
  const abhi = b.rows.find(r => r.student_name === 'Abhinav Laishram'); assert.equal(abhi.total, 50); assert.equal(abhi.max_total, 300)
  assert.deepEqual(b.rows.map(r => r.rank), [1, 2, 3].map((x, i) => b.rows[i].rank)); assert.equal(abhi.rank, 1)
})

test('rescanning a student replaces their saved marks and is reported as replaced; negative totals are saved as 0', () => {
  const existing = [{ series: 'S', test_no: 1, batch: 'Leader', gcc_no: '1055', student_name: 'Albert Yengkokpam', marks: { Mathematics: 5 }, total: 5 }]
  const plan = planMockSave({ kind: 'pre', series: 'S', test: TEST, roster, existing, results: [{ who: '1055', result: res([-4, 12]) }] })
  const b = plan.batches[0]; assert.equal(b.replaced, 1); assert.equal(b.rows[0].marks.Mathematics, 0); assert.equal(b.rows[0].marks.Reasoning, 12)
})

test('the same student scanned twice is reported, not saved twice', () => {
  const plan = planMockSave({ kind: 'pre', series: 'S', test: TEST, roster, existing: [], results: [{ who: '1114', result: res([1]) }, { who: 'Abhinav Laishram', result: res([2]) }] })
  assert.equal(plan.matchedCount, 1); assert.equal(plan.unmatched.length, 1)
})

test('students of the scanned batches with no sheet are listed (other batches are not)', () => {
  const miss = studentsWithoutSheet(roster, [1])
  assert.deepEqual(miss.map(s => s.name), ['Brandon Thokchom', 'Calyx Singh'])
  assert.deepEqual(studentsWithoutSheet(roster, []), [])
})

test('scanned students are tagged as OMR; marks carried over keep their own source, and Results see only the OMR rows', () => {
  const existing = [{ series: 'Pre Mock Test 2027', test_no: 1, batch: 'Achiever', gcc_no: '761', student_name: 'Calyx Singh', marks: { Mathematics: 40 }, total: 40, source_file: 'Mission Sainik marks entry' }]
  const b = planMockSave({ kind: 'pre', series: 'Pre Mock Test 2027', test: TEST, roster, existing, results: [{ who: '1114', result: res([30]) }] }).batches[0]
  assert.equal(b.rows.find(r => r.student_name === 'Abhinav Laishram').source_file, OMR_SOURCE)
  assert.equal(b.rows.find(r => r.student_name === 'Calyx Singh').source_file, 'Mission Sainik marks entry')
  assert.deepEqual(onlyOmr(b.rows).map(r => r.student_name), ['Abhinav Laishram'])
})
