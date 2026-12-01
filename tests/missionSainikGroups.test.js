import test from 'node:test'
import assert from 'node:assert/strict'
import { rankStudents, splitGroups, groupsToCsv, testsWithResults, groupRange } from '../src/lib/missionSainikGroups.js'

const people = n => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'Student ' + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26)), gcc: 'G' + (100 + i), batch: 'Achiever' }))
const results = (ps, f, test = 1, series = 'Pre Mock Test 2026') => ps.map((p, i) => ({ series, test_no: test, gcc_no: p.gcc, student_name: p.name, total: f(i), max_total: 100 }))

test('ranks by percentage, ties share a rank, students without a result come last', () => {
  const ps = people(5)
  const res = results(ps.slice(0, 4), i => [80, 90, 90, 70][i])
  const r = rankStudents(ps, res, { series: 'Pre Mock Test 2026' })
  assert.deepEqual(r.map(x => x.rank), [1, 1, 3, 4, null])
  assert.equal(r[4].pct, null)
  assert.equal(r[0].pct, 90)
})

test('matches by GCC number, then by name', () => {
  const ps = [{ id: 1, name: 'Anil  Singh', gcc: '', batch: 'Leader' }, { id: 2, name: 'Bina Devi', gcc: 'g7', batch: 'Leader' }]
  const res = [{ series: 'S', test_no: 1, gcc_no: 'G7', student_name: 'someone else', total: 50, max_total: 100 }, { series: 'S', test_no: 1, gcc_no: '', student_name: 'anil singh', total: 60, max_total: 100 }]
  const r = rankStudents(ps, res, { series: 'S' })
  assert.deepEqual(r.map(x => [x.name, x.pct]), [['Anil  Singh', 60], ['Bina Devi', 50]])
})

test('several tests are added together; a chosen test counts alone', () => {
  const ps = people(2)
  const res = [...results(ps, i => [60, 90][i], 1), ...results(ps, i => [100, 20][i], 2)]
  const all = rankStudents(ps, res, { series: 'Pre Mock Test 2026' })
  assert.deepEqual(all.map(x => [x.name, x.pct]), [[ps[0].name, 80], [ps[1].name, 55]])
  const t2 = rankStudents(ps, res, { series: 'Pre Mock Test 2026', testNos: [2] })
  assert.equal(t2[0].pct, 100)
})

test('splits into five groups of 30 in merit order; the last group takes the rest', () => {
  const ps = people(152)
  const r = rankStudents(ps, results(ps, i => 100 - i * 0.3), { series: 'Pre Mock Test 2026' })
  const { groups, noResult } = splitGroups(r, { size: 30, keepTies: false })
  assert.deepEqual(groups.map(g => g.students.length), [30, 30, 30, 30, 32])
  assert.deepEqual(groups.map(g => g.name), ['Sainik A', 'Sainik B', 'Sainik C', 'Sainik D', 'Sainik E'])
  assert.equal(groups[0].students[0].rank, 1); assert.equal(groups[1].students[0].rank, 31)
  assert.equal(noResult.length, 0)
})

test('keepTies keeps equal scores in the same group', () => {
  const ps = people(70)
  const r = rankStudents(ps, results(ps, i => (i < 29 ? 100 - i : i < 33 ? 50 : 40 - (i - 33) * 0.1)), { series: 'Pre Mock Test 2026' })
  const kept = splitGroups(r, { size: 30, keepTies: true }).groups
  assert.equal(kept[0].students.length, 33)                       // the four on 50 stay together: 29 + 4
  assert.equal(splitGroups(r, { size: 30, keepTies: false }).groups[0].students.length, 30)
})

test('fewer students than seats: later groups are smaller or empty; groupRange and CSV', () => {
  const ps = people(40)
  const r = rankStudents(ps, results(ps.slice(0, 38), i => 90 - i), { series: 'Pre Mock Test 2026' })
  const s = splitGroups(r, { size: 30 })
  assert.deepEqual(s.groups.map(g => g.students.length), [30, 8, 0, 0, 0])
  assert.equal(s.noResult.length, 2)
  assert.equal(groupRange(s.groups[0]), '90% – 61%'); assert.equal(groupRange(s.groups[4]), '')
  const csv = groupsToCsv(s).split('\r\n')
  assert.equal(csv.length, 1 + 38 + 2)
  assert.ok(csv[1].startsWith('"Sainik A","1"'))
})

test('testsWithResults lists only tests that include these students', () => {
  const ps = people(2)
  const res = [...results(ps, () => 50, 3), ...results([{ gcc: 'X', name: 'Other' }], () => 50, 4), ...results(ps, () => 50, 1, 'Mega Mock Test 2026')]
  assert.deepEqual(testsWithResults(res, 'Pre Mock Test 2026', ps), [{ no: 3, name: '' }])
})

import { rankFromExams, scheduledCourses } from '../src/lib/missionSainikGroups.js'

test('Exams module: score = marks over the student\'s own class subjects / that class\'s total marks', () => {
  const schedules = [
    { id: 'a1', subject: 'Maths', total_marks: 75, course: 'ACHIEVER' }, { id: 'a2', subject: 'Reasoning', total_marks: 25, course: 'ACHIEVER' },
    { id: 'c1', subject: 'Maths', total_marks: 50, course: 'CHAMPION' },
  ]
  const students = [
    { id: 1, name: 'Anil', gcc: 'G1', batch: 'Achiever', batchKey: 'achiever' },
    { id: 2, name: 'Bina', gcc: 'G2', batch: 'Champion', batchKey: 'champion' },
    { id: 3, name: 'Chandra', gcc: 'G3', batch: 'Achiever', batchKey: 'achiever' },        // absent: no marks
    { id: 4, name: 'Dev', gcc: 'G4', batch: 'Leader', batchKey: 'leader' },                // class has no schedule
  ]
  const marks = [
    { student_id: 1, exam_id: 'a1', marks_obtained: 60 }, { student_id: 1, exam_id: 'a2', marks_obtained: 20 },
    { student_id: 2, exam_id: 'c1', marks_obtained: 45 },
    { student_id: 3, exam_id: 'a1', marks_obtained: null },
    { student_id: 1, exam_id: 'c1', marks_obtained: 50 },                                   // another class's subject: ignored
  ]
  const r = rankFromExams(students, schedules, marks)
  assert.deepEqual(r.map(x => [x.name, x.pct, x.rank]), [['Bina', 90, 1], ['Anil', 80, 2], ['Chandra', null, null], ['Dev', null, null]])
  assert.equal(r[1].total, 80); assert.equal(r[1].max, 100)
  assert.deepEqual(scheduledCourses(schedules).sort(), ['achiever', 'champion'])
})

test('exam ranking uses the class name when the batch is empty or "Not classified"', () => {
  const schedules = [{ id: 1, course: 'ACHIEVER', total_marks: 100 }, { id: 2, course: 'LEADER', total_marks: 100 }]
  const marks = [{ student_id: 1, exam_id: 1, marks_obtained: 90 }, { student_id: 2, exam_id: 1, marks_obtained: 80 }, { student_id: 3, exam_id: 2, marks_obtained: 70 }, { student_id: 4, exam_id: 9, marks_obtained: 60 }]
  const students = [
    { id: 1, name: 'A', batchKey: 'achiever', batch: 'Achiever', className: 'ACHIEVER' },
    { id: 2, name: 'B', batchKey: 'unclassified', batch: 'Not classified', className: 'ACHIEVER' },   // batch column was "—"
    { id: 3, name: 'C', batchKey: 'unclassified', batch: 'Not classified', className: 'LEADER' },
    { id: 4, name: 'D', batchKey: 'unclassified', batch: 'Not classified', className: '' }]          // no class at all: still no result
  const r = rankFromExams(students, schedules, marks)
  assert.deepEqual(r.map(x => [x.name, x.pct, x.rank]), [['A', 90, 1], ['B', 80, 2], ['C', 70, 3], ['D', null, null]])
})

import { courseKey } from '../src/lib/missionSainikGroups.js'
test('every way of writing a Combined course gives the same key; other classes are unchanged', () => {
  assert.equal(courseKey('Combined Navodaya Course (MM)'), 'combinedmm'); assert.equal(courseKey('COMBINED NAVODAYA MAN'), 'combinedmm'); assert.equal(courseKey('combined-mm'), 'combinedmm')
  assert.equal(courseKey('Combined Navodaya Course(ENG)'), 'combinedeng'); assert.equal(courseKey('COMBINED NAVODAY ENG'), 'combinedeng'); assert.equal(courseKey('combined-eng'), 'combinedeng')
  assert.equal(courseKey('combined'), 'combined'); assert.equal(courseKey('ACHIEVER'), 'achiever'); assert.equal(courseKey('LAKSHYA - A'), 'lakshyaa'); assert.equal(courseKey('—'), '')
})
test('combined students are ranked from the combined papers of a test', () => {
  const schedules = [{ id: 1, course: 'Combined Navodaya Course (MM)', total_marks: 100 }, { id: 2, course: 'COMBINED NAVODAY ENG', total_marks: 50 }]
  const marks = [{ student_id: 1, exam_id: 1, marks_obtained: 80 }, { student_id: 2, exam_id: 2, marks_obtained: 45 }]
  const students = [{ id: 1, name: 'M', batchKey: 'combined-mm' }, { id: 2, name: 'E', batchKey: 'combined-eng' }, { id: 3, name: 'N', batchKey: 'combined' }]
  assert.deepEqual(rankFromExams(students, schedules, marks).map(x => [x.name, x.pct]), [['E', 90], ['M', 80], ['N', null]])
})

test('Sainik and Combined students can be ranked together by percentage on one test; ties share a rank', () => {
  const schedules = [{ id: 1, course: 'ACHIEVER', total_marks: 300 }, { id: 2, course: 'Combined Navodaya Course (MM)', total_marks: 100 }]
  const marks = [{ student_id: 1, exam_id: 1, marks_obtained: 270 }, { student_id: 2, exam_id: 2, marks_obtained: 95 }, { student_id: 3, exam_id: 2, marks_obtained: 90 }, { student_id: 4, exam_id: 1, marks_obtained: 200 }]
  const everyone = [{ id: 1, name: 'S1', batchKey: 'achiever' }, { id: 2, name: 'C1', batchKey: 'combined-mm' }, { id: 3, name: 'C2', batchKey: 'combined-mm' }, { id: 4, name: 'S2', batchKey: 'achiever' }]
  const r = rankFromExams(everyone, schedules, marks)
  assert.deepEqual(r.map(x => [x.name, x.pct, x.rank]), [['C1', 95, 1], ['S1', 90, 2], ['C2', 90, 2], ['S2', 66.7, 4]])
})

import { groupNames } from '../src/lib/missionSainikGroups.js'
test('one merit list is cut into as many groups as it needs, named Sainik A, B, C …', () => {
  assert.deepEqual(groupNames(3), ['Sainik A', 'Sainik B', 'Sainik C']); assert.equal(groupNames(0).length, 1)
  const ranked = Array.from({ length: 70 }, (_, i) => ({ id: i, name: 'S' + i, pct: 100 - i, total: 100 - i, rank: i + 1 }))
  const sp = splitGroups(ranked, { size: 30, groups: 3, names: groupNames(26) })
  assert.deepEqual(sp.groups.map(g => [g.name, g.students.length]), [['Sainik A', 30], ['Sainik B', 30], ['Sainik C', 10]])
})
