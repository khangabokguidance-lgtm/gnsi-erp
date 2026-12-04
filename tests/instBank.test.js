import test from 'node:test'
import assert from 'node:assert/strict'
import { bankRows, bankToJson, bankCsv, filterBank, subjectCounts } from '../src/lib/instBank.js'

const items = [{ q: { question: 'Q1?', option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd', answer: 'B', topic: 'T' }, score: 71.4, ref: '2022 Q14 · Natural Numbers' }, { q: { question: 'Q2?', option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd', answer: '' }, score: 12 }]

test('left-over questions become admin-bank rows with their subject, source and PYQ match', () => {
  const rows = bankRows(items, { section: 'Mathematics', sectionKey: 'maths', testNo: 3, uploadedBy: 'Sir X' })
  assert.deepEqual([rows[0].subject, rows[0].subject_key, rows[0].answer, rows[0].pyq_score, rows[0].pyq_ref, rows[0].test_no, rows[0].uploaded_by], ['Mathematics', 'maths', 'B', 71, '2022 Q14 · Natural Numbers', 3, 'Sir X'])
  assert.equal(rows[1].answer, null); assert.equal(rows[1].pyq_ref, null); assert.equal(rows[1].series, 'practice')
})
test('export formats: the builders’ bank JSON and a CSV', () => {
  const rows = bankRows(items, { section: 'Mathematics', testNo: 3 })
  const j = bankToJson(rows); assert.equal(j.format, 'gnsi-qbank'); assert.equal(j.count, 2); assert.equal(j.questions[0].section, 'Mathematics'); assert.equal(j.questions[1].answer, '')
  assert.equal(bankCsv(rows).length, 3); assert.equal(bankCsv(rows)[0][0], 'Subject')
})
test('filter by subject, words and the PYQ match; counts per subject', () => {
  const rows = [...bankRows(items, { section: 'Mathematics' }), ...bankRows([{ q: { question: 'Capital of Manipur?', option_a: 'Imphal' }, score: 5 }], { section: 'General Knowledge' })]
  assert.deepEqual(filterBank(rows, { subject: 'Mathematics' }).length, 2)
  assert.deepEqual(filterBank(rows, { q: 'imphal' }).map(r => r.subject), ['General Knowledge'])
  assert.equal(filterBank(rows, { minPyq: 50 }).length, 1)
  assert.deepEqual(subjectCounts(rows), [['Mathematics', 2], ['General Knowledge', 1]])
})

import { liveToBank, withKey, teacherCounts, filterBank as fb } from '../src/lib/instBank.js'
test('live questions join the bank: keyed, read-only, deleted ones left out, filter by teacher and source', () => {
  const live = liveToBank([{ id: 1, series: 'pre', section: 'Maths', uploaded_by: 'Asha', question: 'q1' }, { id: 2, series: 'practice', section: 'GK', uploaded_by: 'Bina', question: 'q2' }, { id: 3, series: 'pre', section: 'GK', uploaded_by: 'Asha', question: 'q3', deleted_at: '2026-01-01' }])
  assert.equal(live.length, 2); assert.ok(live.every(r => r.live)); assert.equal(live[0].source, 'Pre Mock'); assert.equal(live[0].subject, 'Maths')
  const all = [...live, ...withKey([{ id: 1, subject: 'Maths', uploaded_by: 'Asha', question: 'x' }])]
  assert.deepEqual(new Set(all.map(r => r.key)).size, 3)            // an id shared by the two tables never collides
  assert.deepEqual(teacherCounts(all), [['Asha', 2], ['Bina', 1]])
  assert.equal(fb(all, { teacher: 'Asha' }).length, 2); assert.equal(fb(all, { source: 'Practice' }).length, 1)
})

import { markDuplicates, sortBank, teacherSubjectMatrix, teacherReportCsv, questionText } from '../src/lib/instBank.js'
test('admin tools: duplicates, sort, teacher report, copy text, new filters', () => {
  const rows = markDuplicates([
    { key: 'a', question: 'What is 2+2?', subject: 'Maths', uploaded_by: 'Asha', created_at: '2026-01-02', difficulty: 'Easy', answer: 'A' },
    { key: 'b', question: ' what is 2+2 ', subject: 'Maths', uploaded_by: 'Bina', created_at: '2026-01-05', answer: '' },
    { key: 'c', question: 'Capital of India?', subject: 'GK', uploaded_by: 'Asha', created_at: '2026-02-01', pyq_score: 70, answer: 'B' }])
  assert.deepEqual(rows.map(r => r.dup), [2, 2, 0])
  assert.deepEqual(fb(rows, { dupOnly: true }).map(r => r.key), ['a', 'b'])
  assert.deepEqual(fb(rows, { noAnswer: true }).map(r => r.key), ['b'])
  assert.deepEqual(fb(rows, { difficulty: 'Easy' }).map(r => r.key), ['a']); assert.deepEqual(fb(rows, { difficulty: 'none' }).map(r => r.key), ['b', 'c'])
  assert.deepEqual(fb(rows, { from: '2026-01-03', to: '2026-01-31' }).map(r => r.key), ['b'])
  assert.deepEqual(sortBank(rows, 'new').map(r => r.key), ['c', 'b', 'a']); assert.deepEqual(sortBank(rows, 'old').map(r => r.key), ['a', 'b', 'c'])
  assert.deepEqual(sortBank(rows, 'teacher').map(r => r.key), ['c', 'a', 'b']); assert.equal(sortBank(rows, 'pyq')[0].key, 'c')
  assert.deepEqual(teacherSubjectMatrix(rows).teachers.map(t => [t.teacher, t.total]), [['Asha', 2], ['Bina', 1]])
  assert.deepEqual(teacherReportCsv(rows)[0], ['Teacher', 'GK', 'Maths', 'Total'])
  assert.equal(questionText({ question: 'Q?', option_a: 'x', option_b: 'y', answer: 'B' }), 'Q?\n(A) x\n(B) y\nAnswer: B')
})

test('bankRows never sends an empty subject (the table needs one)', () => {
  const [r] = bankRows([{ q: { question: 'Q?' }, score: 1 }], { sectionKey: 'gk' })
  assert.equal(r.subject, 'gk')
  const [u] = bankRows([{ q: { question: 'Q?' }, score: 1 }], {})
  assert.equal(u.subject, 'Unsorted')
  assert.equal(u.section, 'Unsorted')
})
