// omrFoundation.js — the Mission Foundation side of the OMR desk, without any database calls (pure, so it can be tested):
// the tests and their subjects, the answer key from the saved questions, the history of earlier tests and the marks rows to save.
import { paperModel } from './missionFoundationPaper.js'
import { studentIndex } from './omrMarks.js'
import { historyFor } from './omrReport.js'
import { SUBJECTS as F_SUBJECTS, maxMarks, papersForClass } from '../missionFoundationData.js'

// allPapersByTest: every paper row of a test including the separate class papers (a class may sit its own marks per question)
export function foundationKit({ tests = [], papersByTest = {}, allMarks = [], allPapersByTest = null } = {}) {
  allMarks = allMarks || []; tests = tests || []; papersByTest = papersByTest || {}   // null = marks still loading
  const sorted = [...tests].sort((a, b) => a.test_no - b.test_no)
  const papersOf = test => ((papersByTest[test?.tid] || []).length ? papersByTest[test.tid] : F_SUBJECTS.map(s => ({ subject: s.label, questions: s.questions, marks_each: s.marks_each })))
  return {
    papersOf,
    tests: () => sorted.map(t => ({ no: t.test_no, id: t.title || `Test ${String(t.test_no).padStart(2, '0')}`, date: t.test_date || '', tid: t.id, locked: !!t.locked })),
    sections: test => papersOf(test).map(p => ({ label: p.subject, q: Number(p.questions) || 25 })),
    // cls: a class that sits its own paper (Pragati may give different marks per question than Udaan) is marked with its own marks
    marks(right, wrong, test, cls) {
      const own = cls && allPapersByTest?.[test?.tid]?.some(p => p.class_name === cls) ? papersForClass(allPapersByTest[test.tid], cls) : null
      const by = {}; for (const p of own || papersOf(test)) by[p.subject] = { right: Number(p.marks_each) || right, wrong }
      return { right, wrong, by }
    },
    // Set A is the paper as typed; B and C shuffle the questions inside each subject and their options (the same seed as the paper builder)
    key(test, sections, set, questions) {
      const model = paperModel(papersOf(test), questions || [], { set: set || 'A', seed: test.tid }), key = [], short = []
      model.sections.forEach((s, i) => {
        const need = sections[i]?.q ?? s.wanted
        for (let k = 0; k < need; k++) key.push(String(s.items[k]?.answer || '').toUpperCase().slice(0, 1))
        if (s.items.length < need) short.push({ label: s.subject, have: s.items.length, need })
      })
      return { key, short }
    },
    history(test, roster) {
      const byTest = new Map(sorted.map(t => [t.id, t])), rows = new Map()
      for (const m of allMarks) {
        const t = byTest.get(m.test_id); if (!t || m.absent || m.marks == null) continue
        const paper = (papersByTest[m.test_id] || []).find(p => p.subject === m.subject), max = paper ? maxMarks(paper) : 50
        const k = `${m.test_id}|${m.student_id}`, e = rows.get(k) || { series: 'foundation', test_no: t.test_no, test_name: t.title || `Test ${t.test_no}`, gcc_no: m.gcc_no, student_name: m.student_name, total: 0, max_total: 0 }
        e.total += Number(m.marks) || 0; e.max_total += max; rows.set(k, e)
      }
      return historyFor([...rows.values()], roster || [], { series: 'foundation', testNo: test.no })
    },
    plan({ test, roster, checked, who }) {
      const find = studentIndex(roster || []), papers = papersOf(test), maxOf = Object.fromEntries(papers.map(p => [p.subject, maxMarks(p)]))
      // the maximum of a subject is the one of the student's own class paper when the class has one
      const maxFor = (s, subject) => { const own = allPapersByTest?.[test.tid] ? papersForClass(allPapersByTest[test.tid], s.batch).find(p => p.subject === subject) : null; return own ? maxMarks(own) : maxOf[subject] }
      const have = new Set(allMarks.filter(m => m.test_id === test.tid).map(m => `${m.student_id}|${m.subject}`))
      const rows = [], unmatched = [], seen = new Set(); let replaced = 0
      for (const r of checked) {
        const s = find(r.who)
        if (!s) { unmatched.push(r.who); continue }
        if (seen.has(s.id)) { unmatched.push(`${r.who} (second sheet for ${s.name})`); continue }
        seen.add(s.id)
        for (const sec of r.result.sections) {
          if (!(sec.label in maxOf)) continue
          if (have.has(`${s.id}|${sec.label}`)) replaced++
          rows.push({ test_id: test.tid, student_id: String(s.id), gcc_no: s.gcc ? String(s.gcc) : null, student_name: s.name, batch: s.batch, subject: sec.label, marks: Math.min(maxFor(s, sec.label), Math.max(0, sec.marks)), absent: false, entered_by: who, updated_at: new Date().toISOString() })
        }
      }
      const summary = `• ${seen.size} student${seen.size === 1 ? '' : 's'} × ${papers.length} subjects\n${replaced ? `• ${replaced} subject mark${replaced === 1 ? '' : 's'} already saved — replaced\n` : ''}• everyone else’s marks stay`
      return { rows, unmatched, matchedCount: rows.length ? seen.size : 0, replaced, summary, sectionsSkipped: !rows.length && seen.size > 0 }   // no rows = nothing would be saved, so do not report students as matched
    },
  }
}

// Foundation marks (one row per student and subject) → one result per student and test, in the shape the Student results page reads.
export function marksAsResults({ tests = [], allPapersByTest = {}, allMarks = [] } = {}) {
  allMarks = allMarks || []; tests = tests || []; allPapersByTest = allPapersByTest || {}   // null = marks still loading (a null here blanked the whole screen)
  const byTest = new Map(tests.map(t => [t.id, t])), rows = new Map()
  // the place of each test by date: an earlier test added later has a higher number but still comes first
  const place = new Map([...tests].sort((a, b) => String(a.test_date || '').localeCompare(String(b.test_date || '')) || a.test_no - b.test_no).map((t, i) => [t.id, i + 1]))
  for (const m of allMarks) {
    const t = byTest.get(m.test_id); if (!t || m.absent || m.marks == null) continue
    const papers = papersForClass(allPapersByTest[m.test_id] || [], m.batch), paper = papers.find(p => p.subject === m.subject)
    const k = `${m.test_id}|${m.student_id}`
    const e = rows.get(k) || { series: 'Mission Foundation', test_no: t.test_no, order: place.get(t.id), test_name: t.title || `Test ${t.test_no}`, test_date: t.test_date || '', batch: m.batch || '', gcc_no: m.gcc_no, student_name: m.student_name, marks: {}, max_marks: {}, total: 0, max_total: 0 }
    e.marks[m.subject] = Number(m.marks) || 0; e.max_marks[m.subject] = paper ? maxMarks(paper) : 0
    e.total += Number(m.marks) || 0; e.max_total += paper ? maxMarks(paper) : 0
    rows.set(k, e)
  }
  // subjects in the usual order (Mathematics I first), whatever order the marks were read in; the report card's columns follow it
  const at = l => { const i = F_SUBJECTS.findIndex(x => x.label === l); return i < 0 ? F_SUBJECTS.length : i }
  const inOrder = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => at(a) - at(b)))
  return [...rows.values()].map(e => ({ ...e, marks: inOrder(e.marks), max_marks: inOrder(e.max_marks) }))
}

// Tests whose day has come but which have no marks saved for a batch that sits them: they cannot appear in that batch's Student results or
// report cards. The batch is named when only some batches have marks: "Knowledge Based Test I (Pragati)".
// Empty while the marks are still loading (null).
export function testsWithoutMarks({ tests = [], allMarks = null, today = '' } = {}) {
  if (!allMarks) return []
  const have = new Map()
  for (const m of allMarks) if (m.absent || m.marks != null) have.set(m.test_id, (have.get(m.test_id) || new Set()).add(m.batch))
  return (tests || []).filter(t => t.test_date && t.test_date <= today).flatMap(t => {
    const name = t.title || `Test ${t.test_no}`, got = have.get(t.id)
    if (!got) return [name]
    const none = (t.batches || []).filter(b => !got.has(b))
    return none.length ? [`${name} (${none.join(', ')})`] : []
  })
}
