import test from 'node:test'
import assert from 'node:assert/strict'
import { groupsToSetting, parseGroups, groupsWithStudents, countStatuses, rowsToSave, marksFromRows, attendanceSummary, rollSheetRows } from '../src/lib/missionSainikRollcall.js'

const ps = n => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'S' + (i + 1), gcc: 'G' + i, batch: 'Achiever' }))
const split = { groups: [{ name: 'Sainik A', students: ps(3) }, { name: 'Sainik B', students: [{ id: 4 }] }, { name: 'Sainik C', students: [] }] }

test('saved groups survive a round trip and keep empty groups', () => {
  const v = groupsToSetting(split, 'Oct test', '2026-12-01')
  const g = parseGroups(v)
  assert.deepEqual(g.groups.map(x => [x.name, x.ids]), [['Sainik A', ['1', '2', '3']], ['Sainik B', ['4']], ['Sainik C', []]])
  assert.equal(g.basis, 'Oct test')
})

test('rubbish or empty settings give null', () => {
  assert.equal(parseGroups(''), null); assert.equal(parseGroups('{'), null); assert.equal(parseGroups('{"groups":[]}'), null); assert.equal(parseGroups(undefined), null)
})

test('roster is joined by id; students who left are dropped and new ones are listed apart', () => {
  const saved = parseGroups(groupsToSetting(split, '', ''))
  const roster = [...ps(3).filter(p => p.id !== 2), { id: 9, name: 'New', gcc: '', batch: 'Leader' }]
  const r = groupsWithStudents(saved, roster)
  assert.deepEqual(r.groups[0].students.map(s => s.id), [1, 3])
  assert.deepEqual(r.groups[1].students, [])
  assert.deepEqual(r.unplaced.map(s => s.id), [9])
})

test('counts and rows to save only include marked students', () => {
  const marks = { 1: 'P', 2: 'A', 3: 'L' }
  assert.deepEqual(countStatuses(ps(5), marks), { P: 1, A: 1, L: 1, none: 2 })
  const rows = rowsToSave('2026-12-01', 'Sainik A', ps(5), { ...marks, 4: 'X' }, 'Teacher')
  assert.deepEqual(rows.map(r => [r.student_id, r.status, r.group_name, r.roll_date]), [['1', 'P', 'Sainik A', '2026-12-01'], ['2', 'A', 'Sainik A', '2026-12-01'], ['3', 'L', 'Sainik A', '2026-12-01']])
  assert.deepEqual(marksFromRows(rows), { 1: 'P', 2: 'A', 3: 'L' })
})

test('attendance percent ignores leave days; no days = null', () => {
  const rows = [{ student_id: '1', status: 'P' }, { student_id: '1', status: 'P' }, { student_id: '1', status: 'A' }, { student_id: '1', status: 'L' }, { student_id: '2', status: 'L' }]
  const s = attendanceSummary(ps(3), rows)
  assert.deepEqual([s[0].present, s[0].absent, s[0].leave, s[0].days, s[0].pct], [2, 1, 1, 4, 66.7])
  assert.equal(s[1].pct, null); assert.equal(s[2].days, 0)
})

test('roll sheet rows are numbered with a status word', () => {
  assert.deepEqual(rollSheetRows(ps(2), { 1: 'P' }), [[1, 'S1', 'G0', 'Achiever', 'Present'], [2, 'S2', 'G1', 'Achiever', '']])
})

import { moveStudent, removeStudent, savedToSetting } from '../src/lib/missionSainikRollcall.js'
test('add / move / remove keep each student in at most one group and do not change the original', () => {
  const saved = parseGroups(groupsToSetting(split, 'T', 'd'))
  const added = moveStudent(saved, 9, 'Sainik C')
  assert.deepEqual(added.groups.map(g => g.ids), [['1', '2', '3'], ['4'], ['9']])
  const moved = moveStudent(added, 2, 'Sainik B')
  assert.deepEqual(moved.groups.map(g => g.ids), [['1', '3'], ['4', '2'], ['9']])
  assert.deepEqual(removeStudent(moved, 4).groups.map(g => g.ids), [['1', '3'], ['2'], ['9']])
  assert.deepEqual(saved.groups.map(g => g.ids), [['1', '2', '3'], ['4'], []])           // original untouched
  assert.equal(moveStudent(saved, 1, 'Nope'), saved)                                       // unknown group: unchanged
  assert.deepEqual(parseGroups(savedToSetting(moved)).groups.map(g => g.ids), moved.groups.map(g => g.ids))
})

import { absentStreaks, waNumber, waLink, absentMessage, absentOnDay, monthlyReport, lowAttendance } from '../src/lib/missionSainikRollcall.js'
test('absent streak counts the latest unbroken run of A', () => {
  const r = (id, d, st) => ({ student_id: id, roll_date: d, status: st })
  const s = absentStreaks([r(1, '2026-12-01', 'A'), r(1, '2026-12-02', 'A'), r(1, '2026-12-03', 'A'), r(2, '2026-12-01', 'A'), r(2, '2026-12-02', 'P'), r(3, '2026-12-01', 'A'), r(3, '2026-12-02', 'L'), r(4, '2026-11-30', 'P')])
  assert.deepEqual(s, { 1: 3 })   // 2 ended by Present, 3 by Leave, 4 never absent
  assert.deepEqual(absentStreaks([r(1, '2026-12-01', 'P'), r(1, '2026-12-02', 'A')]), { 1: 1 })
})
test('phone numbers become wa.me links; unusable numbers give none', () => {
  assert.equal(waNumber('9876543210'), '919876543210'); assert.equal(waNumber('+91 98765 43210'), '919876543210'); assert.equal(waNumber('09876543210'), '919876543210')
  assert.equal(waNumber('00000000'), ''); assert.equal(waNumber(''), ''); assert.equal(waNumber(null), ''); assert.equal(waNumber('1111111111'), '')
  assert.ok(waLink('9876543210', 'Hi & bye').endsWith('?text=Hi%20%26%20bye')); assert.equal(waLink('0000', 'x'), '')
  assert.match(absentMessage('ASHA DEVI', 'Mon 1 Dec', 'GNSI'), /ASHA DEVI was absent.*Mon 1 Dec.*send ASHA to class/)
})
test('absent list, month report and low attendance', () => {
  const gs = [{ name: 'Sainik A', students: [{ id: 1, name: 'B', gcc: '1' }, { id: 2, name: 'A', gcc: '2' }] }, { name: 'Sainik B', students: [{ id: 3, name: 'C', gcc: '3' }] }]
  const ab = absentOnDay(gs, { 1: 'A', 2: 'P', 3: 'A' }, { 1: 2 })
  assert.deepEqual(ab.map(x => [x.group, x.student.name, x.streak]), [['Sainik A', 'B', 2], ['Sainik B', 'C', 1]])
  const rows = [['1', '2026-12-01', 'P'], ['1', '2026-12-02', 'A'], ['2', '2026-12-01', 'P'], ['2', '2026-12-02', 'P'], ['3', '2026-12-02', 'A'], ['1', '2026-11-30', 'A']].map(([s, d, st]) => ({ student_id: s, roll_date: d, status: st }))
  const rep = monthlyReport(gs, rows, '2026-12-01', '2026-12-31', { 1: 1 })
  assert.deepEqual(rep.map(g => [g.name, g.days]), [['Sainik A', 2], ['Sainik B', 1]])
  assert.deepEqual(rep[0].students.map(s => [s.name, s.present, s.absent, s.pct, s.streak]), [['B', 1, 1, 50, 1], ['A', 2, 0, 100, 0]])   // 30 Nov is outside the range
  assert.deepEqual(lowAttendance(rep.flatMap(g => g.students), 75).map(s => s.name), ['C', 'B'])
})

import { rollSummaryText, waShareLink } from '../src/lib/missionSainikRollcall.js'
test('WhatsApp summary lists absent and leave names with the counts', () => {
  const t = rollSummaryText('Sainik A', 'Mon 1 Dec', ps(4), { 1: 'P', 2: 'A', 3: 'L' }, 'GNSI')
  assert.match(t, /Sainik A · Mon 1 Dec/); assert.match(t, /Present: 1 · Absent: 1 · Leave: 1 · Not marked: 1 \(of 4\)/)
  assert.match(t, /\*Absent:\*\n1\. S2/); assert.match(t, /\*On leave:\*\n1\. S3/)
  assert.doesNotMatch(rollSummaryText('G', 'd', ps(1), { 1: 'P' }), /Absent:\*/)
  assert.ok(waShareLink('a b\nc').startsWith('https://wa.me/?text=a%20b%0Ac'))
})
