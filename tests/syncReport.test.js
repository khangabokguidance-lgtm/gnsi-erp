import test from 'node:test'
import assert from 'node:assert/strict'
import { buildSyncReport } from '../src/lib/syncReport.js'

const stu = (id, gcc, extra = {}) => ({ id, gcc_no: gcc, name: 'S' + gcc, status: 'Active', course: 'Navodaya', batch: 'Lakshya A', house: null, hostel_type: 'Day Scholar', session: '2026-27', ...extra })
const adm = (gcc, extra = {}) => ({ gcc_no: gcc, status: 'Enrolled', course: 'Navodaya', batch: 'Lakshya A', house: null, hostel_type: 'Day Scholar', session: '2026-2027', ...extra })
const find = (r, key) => r.checks.find(c => c.key === key).items

test('a clean student raises nothing except no payments', () => {
  const r = buildSyncReport({ students: [stu(1, 1)], admissions: [adm(1)], feeGccs: new Set(['1']) })
  assert.equal(r.totals.red + r.totals.amber, 0)
})
test('short and long session names are not a mismatch', () => {
  const r = buildSyncReport({ students: [stu(1, 1)], admissions: [adm(1)], feeGccs: new Set(['1']) })
  assert.equal(find(r, 'field_mismatch').length, 0)
})
test('missing admission, orphan enrolled admission and field drift are found', () => {
  const r = buildSyncReport({ students: [stu(1, 1), stu(2, 2, { house: 'Alpha' })], admissions: [adm(2, { house: 'Beta' }), adm(9)], feeGccs: new Set(['1', '2']) })
  assert.equal(find(r, 'student_no_admission').length, 1)
  assert.equal(find(r, 'enrolled_no_student').length, 1)
  assert.equal(find(r, 'field_mismatch').length, 1)
})
test('hostel: house without bed, Inactive student keeping a bed', () => {
  const r = buildSyncReport({
    students: [stu(1, 1, { house: 'Alpha', hostel_type: 'Boarder' }), stu(2, 2, { status: 'Inactive', house: 'Alpha' })],
    admissions: [adm(1, { house: 'Alpha', hostel_type: 'Boarder' }), adm(2, { house: 'Alpha' })],
    allocations: [{ student_id: 2, status: 'Active', hostel_name: 'Alpha', room_number: '3' }], feeGccs: new Set(['1', '2']) })
  assert.equal(find(r, 'house_no_bed').length, 1)
  assert.equal(find(r, 'left_keeps_bed').length, 1)
})
test('fees and exams: orphans and students who left', () => {
  const r = buildSyncReport({ students: [stu(1, 1, { status: 'Inactive' }), stu(2, 2, { course: '' })], admissions: [adm(1), adm(2)], feeGccs: new Set(['1', '77']), markStudentIds: new Set(['1', 'zzz']) })
  assert.equal(find(r, 'fees_no_student').length, 1)
  assert.equal(find(r, 'left_with_fees').length, 1)
  assert.equal(find(r, 'no_course_batch').length, 1)
  assert.equal(find(r, 'marks_no_student').length, 1)
  assert.equal(find(r, 'left_with_marks').length, 1)
})
