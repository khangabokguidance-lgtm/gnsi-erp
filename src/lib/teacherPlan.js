// teacherPlan.js — teacher-wise planning from the Pre Mock chapter analysis (pure, unit-tested).
// The time table says who teaches which subject to which Sainik group; the saved roll-call groups say which students are in
// each group; the chapter analysis says which chapters those students are weak in. Put together: every teacher gets their own
// students, their weak chapters and a day-by-day order to work through them.
import { teacherNeeds } from './chapterAnalysis.js'
import { sameTeacher, periodStartMinutes } from '../timetableTools.js'

const SAINIK_GROUP = /^sainik\s+[a-z]$/i
const gccKey = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '')
const nameKey = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '')

// The subjects named in a text, so "Maths" = "Mathematics" and a combined paper ("Science + GK") belongs to both teachers.
export function subjectKeys(label) {
  const s = String(label || '').toLowerCase()
  const out = []
  if (/math|arithmetic/.test(s)) out.push('maths')
  if (/reason|intelligence|mental/.test(s)) out.push('reasoning')
  if (/science/.test(s)) out.push('science')
  if (/\bgk\b|general knowledge/.test(s)) out.push('gk')
  if (/grammar/.test(s)) out.push('grammar')
  if (/vocab/.test(s)) out.push('vocab')
  if (!out.length && /english/.test(s)) out.push('grammar', 'vocab')
  return out
}

// entries: timetable_master rows (class_name, subject_name, teacher_name, period_name) — only the Sainik groups are used.
// → [{ name, classes: [{ group, subject, periods: ['8:00 AM–8:50 AM'] }] }] by teacher name
export function sainikTeachers(entries) {
  const out = []
  for (const e of entries || []) {
    const group = String(e.class_name || '').trim(), name = String(e.teacher_name || '').trim(), subject = String(e.subject_name || '').trim()
    if (!SAINIK_GROUP.test(group) || !name || !subjectKeys(subject).length) continue
    let t = out.find(x => sameTeacher(x.name, name))
    if (!t) { t = { name, classes: [] }; out.push(t) }
    let c = t.classes.find(x => x.group === group && x.subject === subject)
    if (!c) { c = { group, subject, periods: [] }; t.classes.push(c) }
    if (e.period_name && !c.periods.includes(e.period_name)) c.periods.push(e.period_name)
  }
  for (const t of out) {
    for (const c of t.classes) c.periods.sort((a, b) => periodStartMinutes(a) - periodStartMinutes(b))
    t.classes.sort((a, b) => periodStartMinutes(a.periods[0]) - periodStartMinutes(b.periods[0]) || a.group.localeCompare(b.group))
  }
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

// Result students (name, gcc) → their Sainik group, by GCC number first, then name.
// groups: [{ name, students: [{ name, gcc }] }] (groupsWithStudents) → { of: Map sid → group name, unplaced: [students] }
export function placeInGroups(students, groups) {
  const byGcc = new Map(), byName = new Map()
  for (const g of groups || []) for (const s of g.students) {
    if (gccKey(s.gcc)) byGcc.set(gccKey(s.gcc), g.name)
    const n = nameKey(s.name)
    byName.set(n, byName.has(n) && byName.get(n) !== g.name ? '' : g.name)   // the same name in two groups cannot be placed by name
  }
  const of = new Map(), unplaced = []
  for (const s of students || []) {
    const group = byGcc.get(gccKey(s.gcc)) || byName.get(nameKey(s.name))
    if (group) of.set(s.sid, group); else unplaced.push(s)
  }
  return { of, unplaced }
}

// The next `n` teaching days (Monday–Saturday) after `today` (ISO date).
export function teachingDays(today, n) {
  const out = [], d = new Date(today + 'T00:00:00Z')
  while (out.length < n) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() !== 0) out.push(d.toISOString().slice(0, 10)) }
  return out
}

// One teacher's plan. students: chapterAnalysis().students · placed: placeInGroups().of
// → [{ group, subject, periods, size, tested, pct, items: [teacherNeeds item + { date }] }]
// One chapter for each period, in teacherNeeds order: whole class first, then small groups, then one by one; soonest asked first.
export function teacherPlan(teacher, students, placed, coming = new Map(), today = '') {
  return (teacher?.classes || []).map(c => {
    const want = subjectKeys(c.subject)
    const members = (students || []).filter(s => placed.get(s.sid) === c.group)
    const mine = members.map(s => {
      const chapters = s.chapters.filter(x => subjectKeys(x.subject).some(k => want.includes(k)))
      return { ...s, batch: c.group, chapters, weak: chapters.filter(x => x.weak) }
    }).filter(s => s.chapters.length)
    const got = mine.reduce((a, s) => a + s.chapters.reduce((b, x) => b + x.got, 0), 0)
    const max = mine.reduce((a, s) => a + s.chapters.reduce((b, x) => b + x.max, 0), 0)
    const rank = { class: 0, group: 1, one: 2 }
    const items = teacherNeeds(mine, coming).subjects.flatMap(u => u.items)
      .sort((a, b) => rank[a.need] - rank[b.need] || (a.next?.date || '9').localeCompare(b.next?.date || '9') || b.share - a.share || a.chapter.localeCompare(b.chapter))
    const days = today ? teachingDays(today, items.length) : []
    return { ...c, size: members.length, tested: mine.length, pct: max ? Math.round((got / max) * 1000) / 10 : null, items: items.map((x, i) => ({ ...x, date: days[i] || '' })) }
  })
}
