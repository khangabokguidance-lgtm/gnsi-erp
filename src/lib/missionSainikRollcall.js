// missionSainikRollcall.js — daily roll call by merit group (pure, unit-tested).
// The groups are saved once from Merit groups (setting 'rollcall_groups' = JSON); the roll itself is one row per student per day
// in mission_sainik_rollcall: { roll_date, student_id, group_name, status, note }.
// Status: P present · A absent · D late (counts present) · H half day (counts half) · L leave (not counted either way).
export const STATUSES = [['P', 'Present'], ['A', 'Absent'], ['D', 'Late'], ['H', 'Half day'], ['L', 'Leave']]
export const STATUS_LABEL = Object.fromEntries(STATUSES)
export const SETTING_KEY = 'rollcall_groups'
export const LOW_ATTENDANCE = 75
const isStatus = v => v === 'P' || v === 'A' || v === 'L' || v === 'D' || v === 'H'
const round1 = n => Math.round(n * 10) / 10

// ── Saved groups ──────────────────────────────────────────────────────────────────────────────────────────────
// The value to store: { basis, basisId, at, groups: [{ name, ids: [student ids in merit order] }] }. Empty groups are kept so A–E stay stable.
export function groupsToSetting(split, basis, at, basisId = '') {
  return JSON.stringify({ basis: String(basis || ''), basisId: String(basisId || ''), at: String(at || ''), groups: (split?.groups || []).map(g => ({ name: g.name, ids: g.students.map(s => String(s.id)) })) })
}
// The stored value → { basis, basisId, at, groups } or null when nothing (or rubbish) is saved.
export function parseGroups(value) {
  try {
    const v = JSON.parse(value)
    if (!v || !Array.isArray(v.groups)) return null
    const groups = v.groups.filter(g => g && g.name && Array.isArray(g.ids)).map(g => ({ name: String(g.name), ids: g.ids.map(String) }))
    return groups.length ? { basis: String(v.basis || ''), basisId: String(v.basisId || ''), at: String(v.at || ''), groups } : null
  } catch { return null }
}
// Saved groups + the live roster → { groups: [{ name, students }], unplaced }. Students who left the roster are dropped; new ones are listed apart.
export function groupsWithStudents(saved, roster) {
  const by = new Map((roster || []).map(r => [String(r.id), r]))
  const placed = new Set()
  const groups = (saved?.groups || []).map(g => ({ name: g.name, students: g.ids.map(id => { placed.add(id); return by.get(id) }).filter(Boolean) }))
  const unplaced = (roster || []).filter(r => !placed.has(String(r.id))).sort((a, b) => a.name.localeCompare(b.name))
  return { groups, unplaced }
}
const clone = saved => ({ ...saved, groups: (saved?.groups || []).map(g => ({ ...g, ids: [...g.ids] })) })
// Put a student in the named group (at the end), taking them out of any group they were in. Unknown group → unchanged.
export function moveStudent(saved, id, toName) {
  const out = clone(saved), sid = String(id), to = out.groups.find(g => g.name === toName)
  if (!to) return saved
  out.groups.forEach(g => { g.ids = g.ids.filter(x => x !== sid) })
  to.ids.push(sid)
  return out
}
export function removeStudent(saved, id) {
  const out = clone(saved), sid = String(id)
  out.groups.forEach(g => { g.ids = g.ids.filter(x => x !== sid) })
  return out
}
export const savedToSetting = saved => JSON.stringify({ basis: saved.basis || '', basisId: saved.basisId || '', at: saved.at || '', groups: saved.groups.map(g => ({ name: g.name, ids: g.ids })) })

// What changes if the saved groups are replaced by a new split: who moves up (to a better group), down, who is new and who drops out.
// → { moves: [{ id, name, from, to, kind: 'up'|'down'|'new' }], out: [{ id, name, from }], counts: { up, down, new, out, same } }
export function groupMovements(saved, split, nameOf = () => '') {
  const old = new Map()
  ;(saved?.groups || []).forEach((g, gi) => g.ids.forEach(id => old.set(id, { name: g.name, gi })))
  const moves = []; const seen = new Set(); let same = 0
  ;(split?.groups || []).forEach((g, gi) => g.students.forEach(s => {
    const id = String(s.id); seen.add(id); const o = old.get(id)
    if (!o) moves.push({ id, name: s.name, from: '', to: g.name, kind: 'new' })
    else if (o.name !== g.name) moves.push({ id, name: s.name, from: o.name, to: g.name, kind: gi < o.gi ? 'up' : 'down' })
    else same++
  }))
  const out = [...old.entries()].filter(([id]) => !seen.has(id)).map(([id, o]) => ({ id, name: nameOf(id), from: o.name }))
  const n = k => moves.filter(m => m.kind === k).length
  return { moves, out, counts: { up: n('up'), down: n('down'), new: n('new'), out: out.length, same } }
}

// ── Marking ───────────────────────────────────────────────────────────────────────────────────────────────────
// marks: { [studentId]: status }. Counts include "not marked".
export function countStatuses(students, marks) {
  const c = { P: 0, A: 0, L: 0, D: 0, H: 0, none: 0 }
  ;(students || []).forEach(s => { const m = marks?.[String(s.id)]; if (isStatus(m)) c[m]++; else c.none++ })
  return c
}
// Rows to upsert for one group on one day (only marked students). notes: { [studentId]: reason }.
export function rowsToSave(date, groupName, students, marks, by = '', notes = {}) {
  return (students || []).map(s => ({ s, m: marks?.[String(s.id)] })).filter(x => isStatus(x.m))
    .map(x => ({ roll_date: date, student_id: String(x.s.id), group_name: groupName, status: x.m, note: String(notes?.[String(x.s.id)] || '').trim() || null, marked_by: by || null, marked_at: new Date().toISOString() }))
}
export const marksFromRows = rows => Object.fromEntries((rows || []).map(r => [String(r.student_id), r.status]))
export const notesFromRows = rows => Object.fromEntries((rows || []).filter(r => r.note).map(r => [String(r.student_id), r.note]))

// Attendance of each student over rows: present counts P and Late; Half day counts half; Leave is left out of the percentage.
export function attendanceSummary(students, rows) {
  const by = new Map()
  ;(rows || []).forEach(r => { const a = by.get(String(r.student_id)) || { P: 0, A: 0, L: 0, D: 0, H: 0 }; if (isStatus(r.status)) a[r.status]++; by.set(String(r.student_id), a) })
  return (students || []).map(s => {
    const a = by.get(String(s.id)) || { P: 0, A: 0, L: 0, D: 0, H: 0 }, counted = a.P + a.D + a.H + a.A
    return { id: s.id, name: s.name, gcc: s.gcc || '', present: a.P + a.D, late: a.D, half: a.H, absent: a.A, leave: a.L, days: counted + a.L,
      pct: counted ? round1(((a.P + a.D + 0.5 * a.H) / counted) * 100) : null }
  })
}
export function rollSheetRows(students, marks, notes = {}) {
  return (students || []).map((s, i) => [i + 1, s.name, s.gcc || '—', s.batch || '', STATUS_LABEL[marks?.[String(s.id)]] || '', notes?.[String(s.id)] || ''])
}

// ── Holidays and working days ─────────────────────────────────────────────────────────────────────────────────
// days: rows of mission_sainik_roll_days { roll_date, kind: 'holiday' | 'working', title }. Sundays are off unless a 'working' row says otherwise.
export const isSunday = iso => new Date(iso + 'T00:00:00Z').getUTCDay() === 0
export function isOffDay(iso, days = []) { const d = (days || []).find(x => x.roll_date === iso); return d ? d.kind !== 'working' : isSunday(iso) }
export function offDayTitle(iso, days = []) { const d = (days || []).find(x => x.roll_date === iso); return d ? (d.kind === 'working' ? '' : d.title || 'Holiday') : isSunday(iso) ? 'Sunday' : '' }
const addDays = (iso, n) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10)
export function workingDays(from, to, days = []) { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) if (!isOffDay(d, days)) out.push(d); return out }
export { addDays }

// ── Who may mark, and which days are locked ──────────────────────────────────────────────────────────────────
// teacherRows: mission_sainik_roll_teachers [{ group_name, staff_name }] → { [group]: [names] }
export function teachersMap(teacherRows) { const m = {}; (teacherRows || []).forEach(r => { (m[r.group_name] = m[r.group_name] || []).push(r.staff_name) }); return m }
const low = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim()
// A group with no teachers listed can be marked by any staff member. userNames: every name the signed-in user is known by.
export function canMarkGroup(group, userNames, map, isAdmin) {
  if (isAdmin) return true
  const t = map?.[group]
  if (!t || !t.length) return true
  const mine = new Set((userNames || []).map(low).filter(Boolean))
  return t.some(n => mine.has(low(n)))
}
// Non-admin staff can only change today's roll; an admin can correct any day.
export const isLockedDay = (date, today, isAdmin) => !isAdmin && date !== today
// Groups that have students but nobody marked on the date (rows: that day's roll rows).
export function groupsNotMarked(groups, rows) {
  const marked = new Set((rows || []).map(r => String(r.student_id)))
  return (groups || []).filter(g => g.students.length && !g.students.some(s => marked.has(String(s.id)))).map(g => g.name)
}

// ── Follow-up and reports ─────────────────────────────────────────────────────────────────────────────────────
// Days in a row the student has been absent, counting back from the latest day they were marked. Present, late, half day or leave ends the run.
export function absentStreaks(rows) {
  const by = new Map()
  ;(rows || []).forEach(r => { const a = by.get(String(r.student_id)) || []; a.push(r); by.set(String(r.student_id), a) })
  const out = {}
  by.forEach((a, id) => { a.sort((x, y) => y.roll_date.localeCompare(x.roll_date)); let n = 0; for (const r of a) { if (r.status !== 'A') break; n++ } if (n) out[id] = n })
  return out
}
export function waNumber(phone) {
  let d = String(phone || '').replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return d.length === 10 && !/^(\d)\1+$/.test(d) ? '91' + d : ''
}
export const waLink = (phone, text) => { const n = waNumber(phone); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : '' }
export const absentMessage = (name, dateText, institute = '') =>
  `Dear Parent, ${name} was absent from Mission Sainik class on ${dateText}. Please let us know the reason and send ${name.split(' ')[0]} to class regularly.${institute ? ' — ' + institute : ''}`
// Parent message in a chosen language. 'custom' uses the teacher's own text; {name}, {date} and {school} are filled in.
// Manipuri is not built in: type it once as "My own text" and it is remembered on this device.
export const MESSAGE_LANGS = [['en', 'English'], ['hi', 'हिन्दी'], ['custom', 'My own text']]
export function parentMessage(lang, name, dateText, institute = '', custom = '') {
  const first = String(name || '').split(' ')[0]
  if (lang === 'hi') return `प्रिय अभिभावक, ${name} मिशन सैनिक कक्षा में ${dateText} को अनुपस्थित रहे/रही। कृपया कारण बताएं और ${first} को नियमित रूप से कक्षा में भेजें।${institute ? ' — ' + institute : ''}`
  if (lang === 'custom' && String(custom).trim()) return String(custom).replace(/\{name\}/g, name).replace(/\{date\}/g, dateText).replace(/\{school\}/g, institute)
  return absentMessage(name, dateText, institute)
}
export function absentOnDay(groups, marks, streaks = {}) {
  const out = []
  ;(groups || []).forEach(g => g.students.forEach(s => { if (marks?.[String(s.id)] === 'A') out.push({ student: s, group: g.name, streak: streaks[String(s.id)] || 1 }) }))
  return out.sort((a, b) => a.group.localeCompare(b.group) || a.student.name.localeCompare(b.student.name))
}
// Report for a date range. Days that are holidays/Sundays are ignored. Per group: roll days taken, working days expected, and the working days
// (before `to`) on which nobody in the group was marked.
export function monthlyReport(groups, rows, from, to, streaks = {}, offDays = []) {
  const work = workingDays(from, to, offDays), workSet = new Set(work)
  const inRange = (rows || []).filter(r => r.roll_date >= from && r.roll_date <= to && workSet.has(r.roll_date))
  return (groups || []).map(g => {
    const ids = new Set(g.students.map(s => String(s.id)))
    const mine = inRange.filter(r => ids.has(String(r.student_id)))
    const taken = new Set(mine.map(r => r.roll_date))
    return { name: g.name, days: taken.size, expected: work.length, missing: work.filter(d => d < to && !taken.has(d)),
      students: attendanceSummary(g.students, mine).map(a => ({ ...a, streak: streaks[String(a.id)] || 0 })) }
  })
}
export const lowAttendance = (entries, minPct) => (entries || []).filter(e => e.pct != null && e.pct < minPct).sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name))
// { [studentId]: { pct, present, absent, late, half, leave, days, streak } } over a date range — for Admit cards and Student results.
export function attendanceByStudent(rows, from, to, offDays = []) {
  const workSet = new Set(workingDays(from, to, offDays))
  const use = (rows || []).filter(r => r.roll_date >= from && r.roll_date <= to && workSet.has(r.roll_date))
  const ids = [...new Set(use.map(r => String(r.student_id)))].map(id => ({ id }))
  const streaks = absentStreaks((rows || []).filter(r => r.roll_date <= to))
  return Object.fromEntries(attendanceSummary(ids, use).map(a => [String(a.id), { ...a, streak: streaks[String(a.id)] || 0 }]))
}

// ── Charts: year heat-map and weekly trend ──────────────────────────────────────────────────────────────────────
// → { dates: [working days on which at least one student was marked], rows: [{ student, cells: [status | ''] }] }
export function heatmapData(students, rows, from, to, offDays = []) {
  const work = new Set(workingDays(from, to, offDays))
  const use = (rows || []).filter(r => r.roll_date >= from && r.roll_date <= to && work.has(r.roll_date))
  const dates = [...new Set(use.map(r => r.roll_date))].sort()
  const by = new Map(use.map(r => [r.roll_date + '|' + r.student_id, r.status]))
  return { dates, rows: (students || []).map(s => ({ student: s, cells: dates.map(d => by.get(d + '|' + s.id) || '') })) }
}
const mondayOf = iso => { const d = new Date(iso + 'T00:00:00Z'); const k = (d.getUTCDay() + 6) % 7; return addDays(iso, -k) }
// Percent present per group per week (Monday start): { weeks: [iso], series: [{ name, values: [pct | null] }] }
export function weeklyTrend(groups, rows, from, to, offDays = []) {
  const work = new Set(workingDays(from, to, offDays))
  const use = (rows || []).filter(r => r.roll_date >= from && r.roll_date <= to && work.has(r.roll_date))
  const weeks = [...new Set(use.map(r => mondayOf(r.roll_date)))].sort()
  const series = (groups || []).map(g => {
    const ids = new Set(g.students.map(s => String(s.id)))
    return { name: g.name, values: weeks.map(w => {
      let p = 0, n = 0
      use.forEach(r => { if (!ids.has(String(r.student_id)) || mondayOf(r.roll_date) !== w) return; if (r.status === 'P' || r.status === 'D') { p++; n++ } else if (r.status === 'H') { p += 0.5; n++ } else if (r.status === 'A') n++ })
      return n ? round1((p / n) * 100) : null
    }) }
  })
  return { weeks, series }
}
// The academic year (1 April – 31 March) a date falls in → { from, to }.
export function academicYear(iso) { const y = Number(iso.slice(0, 4)), m = Number(iso.slice(5, 7)); const s = m >= 4 ? y : y - 1; return { from: `${s}-04-01`, to: `${s + 1}-03-31` } }

// ── Quick check-in, school attendance, WhatsApp ───────────────────────────────────────────────────────────────
const gk = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '')
export const findByGcc = (students, code) => { const k = gk(code); return k ? (students || []).find(s => gk(s.gcc) === k) || null : null }
// 'HH:MM' cut-off; arriving after it is Late. No cut-off set = always Present.
export function checkinStatus(now, lateAfter) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(lateAfter || '').trim()); if (!m) return 'P'
  return now.getHours() * 60 + now.getMinutes() > Number(m[1]) * 60 + Number(m[2]) ? 'D' : 'P'
}
// The main Attendance module's status word → a roll status ('' when not usable).
export function schoolStatusToRoll(s) {
  const t = String(s || '').toLowerCase()
  if (/half/.test(t)) return 'H'; if (/late/.test(t)) return 'D'; if (/leave|excused/.test(t)) return 'L'; if (/absent/.test(t)) return 'A'; if (/present/.test(t)) return 'P'; return ''
}
export function rollSummaryText(groupName, dateText, students, marks, institute = '') {
  const by = k => (students || []).filter(s => marks?.[String(s.id)] === k).map(s => s.name)
  const none = (students || []).length - ['P', 'A', 'L', 'D', 'H'].reduce((n, k) => n + by(k).length, 0)
  const a = by('A'), l = by('L'), d = by('D'), h = by('H')
  const lines = [`*Mission Sainik · Roll call*${institute ? ' · ' + institute : ''}`, `${groupName} · ${dateText}`, '',
    `Present: ${by('P').length + d.length} · Absent: ${a.length} · Leave: ${l.length}${d.length ? ` · Late: ${d.length}` : ''}${h.length ? ` · Half day: ${h.length}` : ''}${none ? ` · Not marked: ${none}` : ''} (of ${(students || []).length})`]
  if (a.length) lines.push('', '*Absent:*', ...a.map((n, i) => `${i + 1}. ${n}`))
  if (l.length) lines.push('', '*On leave:*', ...l.map((n, i) => `${i + 1}. ${n}`))
  return lines.join('\n')
}
export const waShareLink = text => 'https://wa.me/?text=' + encodeURIComponent(text)
// Reminder text for a group whose roll is still not taken.
export const pendingReminderText = (groups, dateText) => `*Mission Sainik · Roll call reminder*\n${dateText}\nThe roll is not taken yet for: ${groups.join(', ')}. Please mark it in the app.`

// Several records of one student on one day in the main Attendance module (one per period) → one roll status.
export function combineSchoolStatuses(list) {
  const s = (list || []).map(schoolStatusToRoll).filter(Boolean)
  if (!s.length) return ''
  for (const k of ['P', 'D', 'H', 'L']) if (s.includes(k)) return k
  return 'A'
}

// ── Combined course ───────────────────────────────────────────────────────────────────────────────────────────
// Combined-course students are not ranked into Sainik A–E. They are rolled in groups of their own, built live from the roster by medium
// (so new admissions appear at once). roster: rows from sainikRoster() ({ group: 'sainik' | 'combined', batchKey, name, … }).
export const COMBINED_GROUP_NAMES = { 'combined-mm': 'Combined · Manipuri', 'combined-eng': 'Combined · English', combined: 'Combined · medium not set' }
export function combinedGroups(roster) {
  const by = new Map()
  ;(roster || []).filter(r => r.group === 'combined').forEach(r => { const name = COMBINED_GROUP_NAMES[r.batchKey] || COMBINED_GROUP_NAMES.combined; if (!by.has(name)) by.set(name, []); by.get(name).push(r) })
  return [...by.entries()].map(([name, students]) => ({ name, fixed: true, students: students.sort((a, b) => a.name.localeCompare(b.name)) })).sort((a, b) => a.name.localeCompare(b.name))
}

// Combined-course groups: made by merit like Sainik A–E when the admin saves them from Merit groups (setting COMBINED_KEY), otherwise by medium.
// Students who joined after the groups were saved are put in a fixed group of their own so nobody is missed.
export const COMBINED_KEY = 'rollcall_groups_combined'
export const NOT_GROUPED = 'Combined · not yet grouped'
export const COMBINED_NAMES = Array.from({ length: 10 }, (_, i) => 'Combined ' + String.fromCharCode(65 + i))
export function combinedRollGroups(savedCombined, roster) {
  if (!savedCombined) return combinedGroups(roster)
  const { groups, unplaced } = groupsWithStudents(savedCombined, (roster || []).filter(r => r.group === 'combined'))
  return [...groups, ...(unplaced.length ? [{ name: NOT_GROUPED, fixed: true, students: unplaced }] : [])]
}
