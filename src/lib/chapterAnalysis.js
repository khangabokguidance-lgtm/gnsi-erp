// chapterAnalysis.js — chapter-wise weak areas of every student from the Pre Mock Tests (pure, unit-tested).
// In the Mission Sainik Pre Mock series every subject of a test is set on ONE planned chapter (Mission Sainik → Syllabus), so the
// marks of a subject in a test ARE the marks of that chapter. The same chapter in several tests is added together.
// A cell that lists several chapters cannot be split from the marks, so they are kept together as "A + B".
import { passFor, strengthLabel, r1 } from './mockTestEngine.js'
import { EXAM_KINDS } from './missionSainikExam.js'

export const PLAN_SERIES = EXAM_KINDS.pre.series   // the only series the syllabus plan belongs to
const norm = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()

// rows of mission_sainik_syllabus → Map 'test_no|subject' → chapter name
export function planMap(syllabusRows) {
  const m = new Map()
  for (const r of syllabusRows || []) {
    const ch = String(r.chapter || '').split(';').map(x => x.trim()).filter(Boolean).join(' + ')
    if (ch) m.set(`${Number(r.test_no)}|${norm(r.subject)}`, ch)
  }
  return m
}

const finish = (e, pass) => {
  const pct = e.max ? (e.got / e.max) * 100 : null
  return { ...e, got: Math.round(e.got * 100) / 100, pct: r1(pct), weak: pct !== null && pct < pass, level: strengthLabel(pct, pass) }
}
// one result per test, in test order; change = last test − first test in % points (null when the chapter came only once)
const changeOf = per => {
  const byTest = [...per].sort((a, b) => a[0] - b[0]).map(([t, p]) => ({ t, pct: r1((p.got / p.max) * 100) }))
  return { byTest, change: byTest.length > 1 ? r1(byTest[byTest.length - 1].pct - byTest[0].pct) : null }
}
const weakestFirst = (a, b) => a.pct - b.pct || a.subject.localeCompare(b.subject) || a.chapter.localeCompare(b.chapter)

// rows: identity-resolved result rows (sid, student_name, batch, test_no, marks, max_marks) · plan: planMap(...)
// opts: { passPct, passByBatch }
// → { students: [{ sid, name, gcc, batch, tests, chapters: [weakest first], weak: [...] }], chapters: [class view, weakest first], unplanned: ['PMT 3 · Science'] }
export function chapterAnalysis(rows, plan, opts = {}) {
  const by = new Map(), unplanned = new Set()
  for (const r of rows || []) {
    if (r.series !== PLAN_SERIES) continue
    let s = by.get(r.sid)
    if (!s) { s = { sid: r.sid, name: '', gcc: '', batch: '', last: -1, testNos: new Set(), ch: new Map() }; by.set(r.sid, s) }
    if (Number(r.test_no) >= s.last) { s.last = Number(r.test_no); s.name = r.student_name; s.batch = r.batch || ''; s.gcc = r.gcc_no || s.gcc }   // the class of the latest test
    s.testNos.add(Number(r.test_no))
    for (const [subject, v] of Object.entries(r.marks || {})) {
      const max = Number(r.max_marks?.[subject])
      if (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) || !(max > 0)) continue   // not marked is not zero
      const chapter = plan.get(`${Number(r.test_no)}|${norm(subject)}`)
      if (!chapter) { unplanned.add(`PMT ${r.test_no} · ${subject}`); continue }
      const k = norm(subject) + '|' + norm(chapter), e = s.ch.get(k) || { key: k, subject, chapter, got: 0, max: 0, tests: [], per: new Map() }
      e.got += Number(v); e.max += max; e.tests.push(Number(r.test_no))
      const p = e.per.get(Number(r.test_no)) || { got: 0, max: 0 }; p.got += Number(v); p.max += max; e.per.set(Number(r.test_no), p)
      s.ch.set(k, e)
    }
  }
  const students = [...by.values()].map(s => {
    const pass = passFor(opts, s.batch)
    const chapters = [...s.ch.values()].map(({ per, ...e }) => finish({ ...e, tests: [...new Set(e.tests)].sort((a, b) => a - b), ...changeOf(per) }, pass)).sort(weakestFirst)
    return { sid: s.sid, name: s.name, gcc: s.gcc, batch: s.batch, pass, tests: s.testNos.size, chapters, weak: chapters.filter(c => c.weak) }
  }).sort((a, b) => b.weak.length - a.weak.length || a.name.localeCompare(b.name))

  const cls = new Map()
  for (const s of students) for (const c of s.chapters) {
    const e = cls.get(c.key) || { key: c.key, subject: c.subject, chapter: c.chapter, got: 0, max: 0, students: 0, weakNames: [], tests: new Set() }
    e.got += c.got; e.max += c.max; e.students++; if (c.weak) e.weakNames.push(s.name)
    c.tests.forEach(t => e.tests.add(t)); cls.set(c.key, e)
  }
  const chapters = [...cls.values()].map(e => ({ ...finish(e, opts.passPct ?? 40), tests: [...e.tests].sort((a, b) => a - b), weakNames: e.weakNames.sort((a, b) => a.localeCompare(b)) })).sort(weakestFirst)
  return { students, chapters, unplanned: [...unplanned].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) }
}

// ── advanced views ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Which coming tests ask a chapter again: 'subject|chapter' → [{ no, date }], soonest first. tests: [{ no, date }]; a test counts as coming
// when its date is today or later and no result is saved for it (done: Set of test numbers).
export function comingTests(plan, tests, done, today) {
  const out = new Map()
  for (const t of [...tests].sort((a, b) => a.date.localeCompare(b.date))) {
    if (t.date < today || done.has(t.no)) continue
    for (const [k, ch] of plan) {
      const at = k.indexOf('|'); if (Number(k.slice(0, at)) !== t.no) continue
      const key = k.slice(at + 1) + '|' + norm(ch), a = out.get(key) || []
      a.push({ no: t.no, date: t.date }); out.set(key, a)
    }
  }
  return out
}

export const GAP = 10, DROP = 15   // % points: behind the class average / fallen since the first test of the chapter
const ORDER = { high: 0, medium: 1, watch: 2 }
// What one student should revise, in order, each with its reasons. classAvg: Map key → % of the student's own class.
//   high   = below the pass mark AND (asked again in a coming test, or well behind the class, or fallen)
//   medium = below the pass mark        watch = passed, but well behind the class or fallen
export function revisionList(student, classAvg, coming = new Map()) {
  return student.chapters.map(c => {
    const avg = classAvg.get(c.key), gap = avg == null ? null : r1(c.pct - avg), next = (coming.get(c.key) || [])[0] || null
    const behind = gap !== null && gap <= -GAP, fell = c.change !== null && c.change <= -DROP
    const priority = c.weak ? (next || behind || fell ? 'high' : 'medium') : behind || fell ? 'watch' : ''
    const why = [c.weak && `below ${student.pass}%`, behind && `${Math.abs(gap)} points behind the class`, fell && `fell ${Math.abs(c.change)} points`, priority && next && `asked again in PMT-${String(next.no).padStart(2, '0')}`].filter(Boolean)
    return { ...c, gap, next, priority, why }
  }).sort((a, b) => (ORDER[a.priority] ?? 3) - (ORDER[b.priority] ?? 3) || (a.next?.date || '9').localeCompare(b.next?.date || '9') || weakestFirst(a, b))
}

// Chapter × class: average %, students and weak students of every class (the class of each student's latest test), widest gap between classes.
export function classComparison(students) {
  const batches = [...new Set(students.map(s => s.batch).filter(Boolean))].sort(), by = new Map()
  for (const s of students) for (const c of s.chapters) {
    const e = by.get(c.key) || { key: c.key, subject: c.subject, chapter: c.chapter, cells: {} }, x = e.cells[s.batch] ||= { got: 0, max: 0, n: 0, weak: 0 }
    x.got += c.got; x.max += c.max; x.n++; if (c.weak) x.weak++
    by.set(c.key, e)
  }
  const rows = [...by.values()].map(e => {
    for (const x of Object.values(e.cells)) x.pct = r1((x.got / x.max) * 100)
    const p = Object.entries(e.cells).filter(([b]) => b).map(([b, x]) => [b, x.pct]).sort((a, b) => a[1] - b[1])
    return { ...e, gap: p.length > 1 ? r1(p[p.length - 1][1] - p[0][1]) : null, lowest: p.length > 1 && p[0][1] < p[p.length - 1][1] ? p[0][0] : '' }
  }).sort((a, b) => a.subject.localeCompare(b.subject) || a.chapter.localeCompare(b.chapter))
  return { batches, rows }
}
// Map key → class average %, for one class
export const averagesOf = (cmp, batch) => new Map(cmp.rows.filter(r => r.cells[batch]).map(r => [r.key, r.cells[batch].pct]))

// Revision groups: one per chapter, every student below the pass mark in it (weakest first), biggest group first.
export function revisionGroups(students, coming = new Map()) {
  const by = new Map()
  for (const s of students) for (const c of s.weak) {
    const g = by.get(c.key) || { key: c.key, subject: c.subject, chapter: c.chapter, next: (coming.get(c.key) || [])[0] || null, list: [] }
    g.list.push({ sid: s.sid, name: s.name, gcc: s.gcc, batch: s.batch, pct: c.pct }); by.set(c.key, g)
  }
  return [...by.values()].map(g => ({ ...g, list: g.list.sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name)) }))
    .sort((a, b) => b.list.length - a.list.length || a.subject.localeCompare(b.subject) || a.chapter.localeCompare(b.chapter))
}

// ── what the teachers need to do ────────────────────────────────────────────────────────────────────────────────────────────
// For every chapter in every class, from how many students are below the pass mark:
//   class = 3 or more students and at least half the class → teach it to the whole class again
//   group = 3 or more students, under half the class       → a small revision group
//   one   = 1 or 2 students                                 → help them one by one
export const NEED = { class: 'Teach the whole class again', group: 'Small revision group', one: 'Help one by one' }
const NEED_ORDER = { class: 0, group: 1, one: 2 }
export function teacherNeeds(students, coming = new Map()) {
  const cells = new Map(), subs = new Map()
  for (const s of students) for (const c of s.chapters) {
    const k = c.key + '|' + s.batch, e = cells.get(k) || { key: k, subject: c.subject, chapter: c.chapter, batch: s.batch, got: 0, max: 0, n: 0, weak: [], next: (coming.get(c.key) || [])[0] || null }
    e.got += c.got; e.max += c.max; e.n++; if (c.weak) e.weak.push({ sid: s.sid, name: s.name, pct: c.pct }); cells.set(k, e)
    const u = subs.get(c.subject) || { subject: c.subject, got: 0, max: 0, all: new Set(), weak: new Set() }
    u.got += c.got; u.max += c.max; u.all.add(s.sid); if (c.weak) u.weak.add(s.sid); subs.set(c.subject, u)
  }
  const items = [...cells.values()].filter(e => e.weak.length).map(e => {
    const share = r1((e.weak.length / e.n) * 100)
    return { ...e, pct: r1((e.got / e.max) * 100), share, need: e.weak.length < 3 ? 'one' : e.weak.length * 2 >= e.n ? 'class' : 'group', weak: e.weak.sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name)) }
  }).sort((a, b) => NEED_ORDER[a.need] - NEED_ORDER[b.need] || (a.next?.date || '9').localeCompare(b.next?.date || '9') || b.share - a.share || a.chapter.localeCompare(b.chapter) || a.batch.localeCompare(b.batch))
  const subjects = [...subs.values()].map(u => ({ subject: u.subject, pct: r1((u.got / u.max) * 100), students: u.all.size, weakStudents: u.weak.size, items: items.filter(x => x.subject === u.subject) }))
    .sort((a, b) => b.weakStudents / b.students - a.weakStudents / a.students || a.pct - b.pct || a.subject.localeCompare(b.subject))
  // students weak in many chapters: is it one subject or everywhere?
  const help = students.filter(s => s.weak.length).map(s => {
    const in_ = [...new Set(s.weak.map(c => c.subject))].sort(), of = new Set(s.chapters.map(c => c.subject)).size
    return { sid: s.sid, name: s.name, batch: s.batch, weak: s.weak.length, chapters: s.chapters.length, share: r1((s.weak.length / s.chapters.length) * 100), subjects: in_, spread: of > 1 && in_.length === of ? 'all' : in_.length === 1 ? 'one' : 'some' }
  }).sort((a, b) => b.share - a.share || b.weak - a.weak || a.name.localeCompare(b.name))
  return { total: students.length, withWeak: help.length, reteach: items.filter(x => x.need === 'class').length, subjects, help }
}

// listOf(student) → that student's chapters with priority (revisionList)
export function chapterMatrix(students, listOf) {
  return [['Student', 'GCC', 'Class', 'Subject', 'Chapter', 'Tests', 'Marks', 'Out of', '%', 'Level', 'Below pass mark', 'Change since first test', 'Points vs class', 'Priority', 'Why'],
    ...students.flatMap(s => listOf(s).map(c => [s.name, s.gcc, s.batch, c.subject, c.chapter, c.tests.map(t => 'PMT-' + String(t).padStart(2, '0')).join(' '), c.got, c.max, c.pct, c.level.label, c.weak ? 'Yes' : '', c.change ?? '', c.gap ?? '', c.priority, c.why.join('; ')]))]
}
