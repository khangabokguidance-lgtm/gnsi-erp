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
      const k = norm(subject) + '|' + norm(chapter), e = s.ch.get(k) || { key: k, subject, chapter, got: 0, max: 0, tests: [] }
      e.got += Number(v); e.max += max; e.tests.push(Number(r.test_no))
      s.ch.set(k, e)
    }
  }
  const students = [...by.values()].map(s => {
    const pass = passFor(opts, s.batch)
    const chapters = [...s.ch.values()].map(e => finish({ ...e, tests: [...new Set(e.tests)].sort((a, b) => a - b) }, pass)).sort(weakestFirst)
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

export function chapterMatrix(students) {
  return [['Student', 'GCC', 'Class', 'Subject', 'Chapter', 'Tests', 'Marks', 'Out of', '%', 'Level', 'Below pass mark'],
    ...students.flatMap(s => s.chapters.map(c => [s.name, s.gcc, s.batch, c.subject, c.chapter, c.tests.map(t => 'PMT-' + String(t).padStart(2, '0')).join(' '), c.got, c.max, c.pct, c.level.label, c.weak ? 'Yes' : '']))]
}
