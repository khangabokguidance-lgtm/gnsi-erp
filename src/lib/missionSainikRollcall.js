// missionSainikRollcall.js — daily roll call by merit group (pure, unit-tested).
// The groups are saved once from Merit groups (setting 'rollcall_groups' = JSON); the roll itself is one row per student per day
// in mission_sainik_rollcall: { roll_date, student_id, group_name, status: 'P' | 'A' | 'L' }.
export const STATUSES = [['P', 'Present'], ['A', 'Absent'], ['L', 'Leave']]
export const SETTING_KEY = 'rollcall_groups'

// The value to store: { basis, at, groups: [{ name, ids: [student ids in merit order] }] }. Empty groups are kept so A–E stay stable.
export function groupsToSetting(split, basis, at) {
  return JSON.stringify({ basis: String(basis || ''), at: String(at || ''), groups: (split?.groups || []).map(g => ({ name: g.name, ids: g.students.map(s => String(s.id)) })) })
}

// The stored value → { basis, at, groups } or null when nothing (or rubbish) is saved.
export function parseGroups(value) {
  try {
    const v = JSON.parse(value)
    if (!v || !Array.isArray(v.groups)) return null
    const groups = v.groups.filter(g => g && g.name && Array.isArray(g.ids)).map(g => ({ name: String(g.name), ids: g.ids.map(String) }))
    return groups.length ? { basis: String(v.basis || ''), at: String(v.at || ''), groups } : null
  } catch { return null }
}

// Saved groups + the live roster → [{ name, students }] (merit order kept). Students who left the roster are dropped;
// roster students in no saved group (new admissions) are returned separately so nobody is silently missed.
export function groupsWithStudents(saved, roster) {
  const by = new Map((roster || []).map(r => [String(r.id), r]))
  const placed = new Set()
  const groups = (saved?.groups || []).map(g => ({ name: g.name, students: g.ids.map(id => { placed.add(id); return by.get(id) }).filter(Boolean) }))
  const unplaced = (roster || []).filter(r => !placed.has(String(r.id))).sort((a, b) => a.name.localeCompare(b.name))
  return { groups, unplaced }
}

// marks: { [studentId]: 'P' | 'A' | 'L' }. Counts include "not marked".
export function countStatuses(students, marks) {
  const c = { P: 0, A: 0, L: 0, none: 0 }
  ;(students || []).forEach(s => { const m = marks?.[String(s.id)]; if (m === 'P' || m === 'A' || m === 'L') c[m]++; else c.none++ })
  return c
}

// Rows to upsert for one group on one day (only students that were marked).
export function rowsToSave(date, groupName, students, marks, by = '') {
  return (students || []).map(s => ({ s, m: marks?.[String(s.id)] })).filter(x => x.m === 'P' || x.m === 'A' || x.m === 'L')
    .map(x => ({ roll_date: date, student_id: String(x.s.id), group_name: groupName, status: x.m, marked_by: by || null, marked_at: new Date().toISOString() }))
}

// Rows of a day (any group) → { [studentId]: status }.
export const marksFromRows = rows => Object.fromEntries((rows || []).map(r => [String(r.student_id), r.status]))

// Attendance of each student over a set of rows: days marked, present, absent, leave and the percentage present (leave days are not counted).
export function attendanceSummary(students, rows) {
  const by = new Map()
  ;(rows || []).forEach(r => { const a = by.get(String(r.student_id)) || { P: 0, A: 0, L: 0 }; a[r.status]++; by.set(String(r.student_id), a) })
  return (students || []).map(s => {
    const a = by.get(String(s.id)) || { P: 0, A: 0, L: 0 }, counted = a.P + a.A
    return { id: s.id, name: s.name, gcc: s.gcc || '', present: a.P, absent: a.A, leave: a.L, days: counted + a.L, pct: counted ? Math.round((a.P / counted) * 1000) / 10 : null }
  })
}

// Matrix for the CSV / print of one group on one day.
export function rollSheetRows(students, marks) {
  const label = Object.fromEntries(STATUSES)
  return (students || []).map((s, i) => [i + 1, s.name, s.gcc || '—', s.batch || '', label[marks?.[String(s.id)]] || ''])
}

// ── Editing the saved groups (add a student, move between groups, take out) ─────────────────────────────────
// All return a new saved object ({ basis, at, groups }) and never change the one given. A student is only ever in one group.
const clone = saved => ({ ...saved, groups: (saved?.groups || []).map(g => ({ ...g, ids: [...g.ids] })) })

// Put a student in the named group (at the end), taking them out of any group they were in. Unknown group → unchanged.
export function moveStudent(saved, id, toName) {
  const out = clone(saved), sid = String(id), to = out.groups.find(g => g.name === toName)
  if (!to) return saved
  out.groups.forEach(g => { g.ids = g.ids.filter(x => x !== sid) })
  to.ids.push(sid)
  return out
}

// Take a student out of every group (they show again under "Not in any group yet").
export function removeStudent(saved, id) {
  const out = clone(saved), sid = String(id)
  out.groups.forEach(g => { g.ids = g.ids.filter(x => x !== sid) })
  return out
}

// The saved object → the text stored in the setting.
export const savedToSetting = saved => JSON.stringify({ basis: saved.basis || '', at: saved.at || '', groups: saved.groups.map(g => ({ name: g.name, ids: g.ids })) })

// ── Follow-up and reports ─────────────────────────────────────────────────────────────────────────────────────
// Days in a row the student has been absent, counting back from the latest day they were marked. Leave or present ends the run.
export function absentStreaks(rows) {
  const by = new Map()
  ;(rows || []).forEach(r => { const a = by.get(String(r.student_id)) || []; a.push(r); by.set(String(r.student_id), a) })
  const out = {}
  by.forEach((a, id) => { a.sort((x, y) => y.roll_date.localeCompare(x.roll_date)); let n = 0; for (const r of a) { if (r.status !== 'A') break; n++ } if (n) out[id] = n })
  return out
}

// Indian mobile → wa.me number (91 + 10 digits), or '' when the phone is not usable (empty, too short, all zeros).
export function waNumber(phone) {
  let d = String(phone || '').replace(/\D/g, '')
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  return d.length === 10 && !/^(\d)\1+$/.test(d) ? '91' + d : ''
}
export const waLink = (phone, text) => { const n = waNumber(phone); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : '' }
export const absentMessage = (name, dateText, institute = '') =>
  `Dear Parent, ${name} was absent from Mission Sainik class on ${dateText}. Please let us know the reason and send ${name.split(' ')[0]} to class regularly.${institute ? ' — ' + institute : ''}`

// Students marked A on a day, with their group and phone: [{ student, group, streak }] sorted by group then name.
export function absentOnDay(groups, marks, streaks = {}) {
  const out = []
  ;(groups || []).forEach(g => g.students.forEach(s => { if (marks?.[String(s.id)] === 'A') out.push({ student: s, group: g.name, streak: streaks[String(s.id)] || 1 }) }))
  return out.sort((a, b) => a.group.localeCompare(b.group) || a.student.name.localeCompare(b.student.name))
}

// Report for a date range: one entry per student with group, counts, percent present and the current absent streak; plus working days per group
// (a "working day" is a date on which at least one student of that group was marked).
export function monthlyReport(groups, rows, from, to, streaks = {}) {
  const inRange = (rows || []).filter(r => r.roll_date >= from && r.roll_date <= to)
  return (groups || []).map(g => {
    const ids = new Set(g.students.map(s => String(s.id)))
    const mine = inRange.filter(r => ids.has(String(r.student_id)))
    const students = attendanceSummary(g.students, mine).map(a => ({ ...a, streak: streaks[String(a.id)] || 0 }))
    return { name: g.name, days: new Set(mine.map(r => r.roll_date)).size, students }
  })
}

// Students below the given attendance percent (only those with at least one counted day), lowest first.
export const lowAttendance = (entries, minPct) => (entries || []).filter(e => e.pct != null && e.pct < minPct).sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name))

// ── Share to a WhatsApp group ────────────────────────────────────────────────────────────────────────────────
// wa.me cannot open a particular group: https://wa.me/?text=… opens WhatsApp with the message ready and the teacher picks the group.
export function rollSummaryText(groupName, dateText, students, marks, institute = '') {
  const by = k => (students || []).filter(s => marks?.[String(s.id)] === k).map(s => s.name)
  const none = (students || []).length - by('P').length - by('A').length - by('L').length
  const a = by('A'), l = by('L')
  const lines = [`*Mission Sainik · Roll call*${institute ? ' · ' + institute : ''}`, `${groupName} · ${dateText}`, '',
    `Present: ${by('P').length} · Absent: ${a.length} · Leave: ${l.length}${none ? ` · Not marked: ${none}` : ''} (of ${(students || []).length})`]
  if (a.length) lines.push('', '*Absent:*', ...a.map((n, i) => `${i + 1}. ${n}`))
  if (l.length) lines.push('', '*On leave:*', ...l.map((n, i) => `${i + 1}. ${n}`))
  return lines.join('\n')
}
export const waShareLink = text => 'https://wa.me/?text=' + encodeURIComponent(text)
