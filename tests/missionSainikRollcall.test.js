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
