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
