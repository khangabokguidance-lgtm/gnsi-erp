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
  assert.deepEqual(countStatuses(ps(5), marks), { P: 1, A: 1, L: 1, D: 0, H: 0, none: 2 })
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
  assert.deepEqual(rollSheetRows(ps(2), { 1: 'P' }), [[1, 'S1', 'G0', 'Achiever', 'Present', ''], [2, 'S2', 'G1', 'Achiever', '', '']])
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

import { STATUSES, isOffDay, offDayTitle, workingDays, teachersMap, canMarkGroup, isLockedDay, groupsNotMarked, groupMovements, parentMessage, attendanceByStudent, heatmapData, weeklyTrend, academicYear, findByGcc, checkinStatus, schoolStatusToRoll, pendingReminderText, notesFromRows } from '../src/lib/missionSainikRollcall.js'
import { mergeQueue, dropSent, loadQueue, saveQueue, isNetworkError } from '../src/lib/missionSainikRollQueue.js'

test('late counts as present, half day counts half, leave is left out; notes are saved', () => {
  assert.deepEqual(STATUSES.map(x => x[0]), ['P', 'A', 'D', 'H', 'L'])
  const rows = ['P', 'D', 'H', 'A', 'L'].map((st, i) => ({ student_id: '1', roll_date: '2026-12-0' + (i + 1), status: st }))
  const [a] = attendanceSummary(ps(1), rows)
  assert.deepEqual([a.present, a.late, a.half, a.absent, a.leave, a.pct], [2, 1, 1, 1, 1, 62.5])   // (1+1+0.5)/4
  const saved = rowsToSave('2026-12-01', 'Sainik A', ps(2), { 1: 'A', 2: 'D' }, 'T', { 1: '  fever ' })
  assert.deepEqual(saved.map(r => [r.status, r.note]), [['A', 'fever'], ['D', null]])
  assert.deepEqual(notesFromRows(saved), { 1: 'fever' })
  assert.deepEqual(countStatuses(ps(3), { 1: 'D', 2: 'H' }), { P: 0, A: 0, L: 0, D: 1, H: 1, none: 1 })
})
test('Sundays and holidays are off days; a working row turns a Sunday on', () => {
  const days = [{ roll_date: '2026-12-02', kind: 'holiday', title: 'Local holiday' }, { roll_date: '2026-12-06', kind: 'working', title: '' }]
  assert.equal(isOffDay('2026-12-06', []), true); assert.equal(isOffDay('2026-12-06', days), false)     // 6 Dec 2026 is a Sunday
  assert.equal(isOffDay('2026-12-02', days), true); assert.equal(isOffDay('2026-12-03', days), false)
  assert.equal(offDayTitle('2026-12-02', days), 'Local holiday'); assert.equal(offDayTitle('2026-12-13', []), 'Sunday'); assert.equal(offDayTitle('2026-12-03', []), '')
  assert.deepEqual(workingDays('2026-12-01', '2026-12-07', days), ['2026-12-01', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'])
})
test('report ignores off days and lists working days with no roll', () => {
  const gs = [{ name: 'Sainik A', students: [{ id: 1, name: 'A', gcc: '1' }] }]
  const rows = [['2026-12-01', 'P'], ['2026-12-02', 'A'], ['2026-12-03', 'P']].map(([d, st]) => ({ student_id: '1', roll_date: d, status: st }))
  const rep = monthlyReport(gs, rows, '2026-12-01', '2026-12-05', {}, [{ roll_date: '2026-12-02', kind: 'holiday', title: 'x' }])
  assert.equal(rep[0].students[0].absent, 0)                    // the absence on the holiday does not count
  assert.deepEqual([rep[0].days, rep[0].expected, rep[0].missing], [2, 4, ['2026-12-04']])   // 1, 3, 4, 5 are working days; 4 has no roll; 5 is `to` so it is not yet "missing"
})
test('teachers and the same-day lock', () => {
  const m = teachersMap([{ group_name: 'Sainik A', staff_name: 'Anil Singh' }, { group_name: 'Sainik A', staff_name: 'Bina Devi' }])
  assert.equal(canMarkGroup('Sainik A', ['anil  singh'], m, false), true); assert.equal(canMarkGroup('Sainik A', ['Chandra'], m, false), false)
  assert.equal(canMarkGroup('Sainik A', ['Chandra'], m, true), true); assert.equal(canMarkGroup('Sainik B', ['Chandra'], m, false), true)   // no teacher listed = anyone
  assert.equal(isLockedDay('2026-11-30', '2026-12-01', false), true); assert.equal(isLockedDay('2026-12-01', '2026-12-01', false), false); assert.equal(isLockedDay('2026-11-30', '2026-12-01', true), false)
})
test('groups with no roll today are listed', () => {
  const gs = [{ name: 'Sainik A', students: [{ id: 1 }] }, { name: 'Sainik B', students: [{ id: 2 }] }, { name: 'Sainik C', students: [] }]
  assert.deepEqual(groupsNotMarked(gs, [{ student_id: '1' }]), ['Sainik B'])
  assert.match(pendingReminderText(['Sainik B'], 'Mon 1 Dec'), /not taken yet for: Sainik B/)
})
test('group movement preview shows up, down, new and dropped students', () => {
  const saved = parseGroups(groupsToSetting({ groups: [{ name: 'Sainik A', students: [{ id: 1 }, { id: 2 }] }, { name: 'Sainik B', students: [{ id: 3 }, { id: 4 }] }] }, '', ''))
  const split = { groups: [{ name: 'Sainik A', students: [{ id: 1, name: 'One' }, { id: 3, name: 'Three' }] }, { name: 'Sainik B', students: [{ id: 2, name: 'Two' }, { id: 9, name: 'Nine' }] }] }
  const r = groupMovements(saved, split, id => 'N' + id)
  assert.deepEqual(r.moves.map(m => [m.name, m.from, m.to, m.kind]), [['Three', 'Sainik B', 'Sainik A', 'up'], ['Two', 'Sainik A', 'Sainik B', 'down'], ['Nine', '', 'Sainik B', 'new']])
  assert.deepEqual(r.out, [{ id: '4', name: 'N4', from: 'Sainik B' }]); assert.deepEqual(r.counts, { up: 1, down: 1, new: 1, out: 1, same: 1 })
})
test('parent message in English, Hindi and the teacher\'s own words', () => {
  assert.match(parentMessage('en', 'ASHA DEVI', 'Mon', 'GNSI'), /ASHA DEVI was absent/)
  assert.match(parentMessage('hi', 'ASHA DEVI', 'Mon'), /अनुपस्थित/)
  assert.equal(parentMessage('custom', 'ASHA DEVI', 'Mon', 'GNSI', '{name} on {date} - {school}'), 'ASHA DEVI on Mon - GNSI')
  assert.match(parentMessage('custom', 'ASHA DEVI', 'Mon', '', '  '), /was absent/)   // empty custom text falls back to English
})
test('stats per student, heat-map, weekly trend and academic year', () => {
  const r = (id, d, st) => ({ student_id: id, roll_date: d, status: st })
  const rows = [r('1', '2026-12-01', 'P'), r('1', '2026-12-02', 'A'), r('1', '2026-12-08', 'A'), r('2', '2026-12-01', 'P'), r('2', '2026-12-02', 'P'), r('1', '2026-12-06', 'A')]   // 6 Dec is a Sunday
  const by = attendanceByStudent(rows, '2026-12-01', '2026-12-31')
  assert.deepEqual([by['1'].absent, by['1'].pct, by['1'].streak, by['2'].pct], [2, 33.3, 3, 100])   // the Sunday row is ignored for % but still extends the streak
  const h = heatmapData(ps(2), rows, '2026-12-01', '2026-12-31')
  assert.deepEqual(h.dates, ['2026-12-01', '2026-12-02', '2026-12-08']); assert.deepEqual(h.rows[0].cells, ['P', 'A', 'A']); assert.deepEqual(h.rows[1].cells, ['P', 'P', ''])
  const t = weeklyTrend([{ name: 'G', students: ps(2) }], rows, '2026-12-01', '2026-12-31')
  assert.deepEqual(t.weeks, ['2026-11-30', '2026-12-07']); assert.deepEqual(t.series[0].values, [75, 0])
  assert.deepEqual(academicYear('2026-12-01'), { from: '2026-04-01', to: '2027-03-31' }); assert.deepEqual(academicYear('2027-02-10'), { from: '2026-04-01', to: '2027-03-31' })
})
test('check-in by GCC, late cut-off and school attendance words', () => {
  const st = [{ id: 1, name: 'A', gcc: '0786' }, { id: 2, name: 'B', gcc: '' }]
  assert.equal(findByGcc(st, '786').id, 1); assert.equal(findByGcc(st, ' 0786 ').id, 1); assert.equal(findByGcc(st, ''), null); assert.equal(findByGcc(st, '999'), null)
  assert.equal(checkinStatus(new Date(2026, 11, 1, 9, 30), '09:30'), 'P'); assert.equal(checkinStatus(new Date(2026, 11, 1, 9, 31), '09:30'), 'D'); assert.equal(checkinStatus(new Date(2026, 11, 1, 12, 0), ''), 'P')
  assert.deepEqual(['Present', 'Absent', 'Late', 'Half Day', 'On Leave', 'xyz'].map(schoolStatusToRoll), ['P', 'A', 'D', 'H', 'L', ''])
})
test('offline queue keeps the newest row per student and day, and survives bad storage', () => {
  const r = (d, id, st) => ({ roll_date: d, student_id: id, status: st })
  const q = mergeQueue(mergeQueue([], [r('d1', '1', 'A'), r('d1', '2', 'P')]), [r('d1', '1', 'P')])
  assert.deepEqual(q.map(x => x.status).sort(), ['P', 'P'])
  assert.deepEqual(dropSent(q, [r('d1', '1', 'P')]).map(x => x.student_id), ['2'])
  const mem = { d: {}, getItem(k) { return this.d[k] ?? null }, setItem(k, v) { this.d[k] = v }, removeItem(k) { delete this.d[k] } }
  assert.equal(saveQueue(q, mem), true); assert.equal(loadQueue(mem).length, 2); saveQueue([], mem); assert.deepEqual(loadQueue(mem), [])
  mem.d.ms_roll_queue_v1 = '{oops'; assert.deepEqual(loadQueue(mem), [])
  assert.equal(isNetworkError(new Error('Failed to fetch')), true); assert.equal(isNetworkError(new Error('permission denied')), false)
})

import { combineSchoolStatuses } from '../src/lib/missionSainikRollcall.js'
test('several school-attendance periods become one roll status', () => {
  assert.equal(combineSchoolStatuses(['Absent', 'Present']), 'P'); assert.equal(combineSchoolStatuses(['Absent', 'Absent']), 'A')
  assert.equal(combineSchoolStatuses(['Absent', 'Late']), 'D'); assert.equal(combineSchoolStatuses(['Absent', 'On Leave']), 'L'); assert.equal(combineSchoolStatuses([]), ''); assert.equal(combineSchoolStatuses(['??']), '')
})

import { combinedGroups } from '../src/lib/missionSainikRollcall.js'
test('combined-course students form groups by medium, fixed and sorted; Sainik students are left out', () => {
  const r = (id, name, group, batchKey) => ({ id, name, group, batchKey })
  const g = combinedGroups([r(1, 'Zed', 'combined', 'combined-eng'), r(2, 'Amy', 'combined', 'combined-eng'), r(3, 'Bob', 'combined', 'combined-mm'), r(4, 'Cat', 'combined', 'combined'), r(5, 'Sam', 'sainik', 'achiever')])
  assert.deepEqual(g.map(x => [x.name, x.fixed, x.students.map(s => s.name)]), [['Combined · English', true, ['Amy', 'Zed']], ['Combined · Manipuri', true, ['Bob']], ['Combined · medium not set', true, ['Cat']]])
  assert.deepEqual(combinedGroups([]), [])
})

import { combinedRollGroups, NOT_GROUPED, COMBINED_NAMES } from '../src/lib/missionSainikRollcall.js'
test('combined roll groups: by medium until merit groups are saved, then by merit with new students apart', () => {
  const r = (id, name, batchKey) => ({ id, name, group: 'combined', batchKey })
  const roster = [r(1, 'A', 'combined-mm'), r(2, 'B', 'combined-eng'), r(3, 'C', 'combined-mm'), { id: 9, name: 'S', group: 'sainik', batchKey: 'achiever' }]
  assert.deepEqual(combinedRollGroups(null, roster).map(g => g.name), ['Combined · English', 'Combined · Manipuri'])
  const saved = parseGroups(groupsToSetting({ groups: [{ name: 'Combined A', students: [{ id: 2 }, { id: 1 }] }, { name: 'Combined B', students: [] }] }, 'July', 'd'))
  const g = combinedRollGroups(saved, roster)
  assert.deepEqual(g.map(x => [x.name, !!x.fixed, x.students.map(s => s.name)]), [['Combined A', false, ['B', 'A']], ['Combined B', false, []], [NOT_GROUPED, true, ['C']]])
  assert.equal(COMBINED_NAMES[0], 'Combined A'); assert.equal(COMBINED_NAMES.length, 10)
})
