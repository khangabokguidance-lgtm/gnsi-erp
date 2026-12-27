// missionSainikGroups.js — rank the Sainik students by merit from the mock-test results and split them into groups (pure, unit-tested).
// results: rows of mock_test_results { series, test_no, gcc_no, student_name, total, max_total }.
// Students are matched to results by GCC number first, then by name (spaces, case and punctuation ignored).

export const GROUP_NAMES = ['Sainik A', 'Sainik B', 'Sainik C', 'Sainik D', 'Sainik E']
// Names for as many groups as the list needs: Sainik A, Sainik B, … (the first five are GROUP_NAMES).
export const groupNames = n => Array.from({ length: Math.min(26, Math.max(1, n)) }, (_, i) => 'Sainik ' + String.fromCharCode(65 + i))

const gccKey = s => String(s || '').replace(/\s+/g, '').toUpperCase()
const nameKey = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '')
const round1 = n => Math.round(n * 10) / 10

// The tests of a series that have results for at least one of the given students, oldest first.
export function testsWithResults(results, series, students) {
  const gccs = new Set((students || []).map(s => gccKey(s.gcc)).filter(Boolean)), names = new Set((students || []).map(s => nameKey(s.name)).filter(Boolean))
  const found = new Map()
  ;(results || []).forEach(r => {
    if (r.series !== series) return
    if ((gccKey(r.gcc_no) && gccs.has(gccKey(r.gcc_no))) || names.has(nameKey(r.student_name))) found.set(r.test_no, r.test_name || '')
  })
  return [...found.entries()].map(([no, name]) => ({ no, name })).sort((a, b) => a.no - b.no)
}

// Best first by percentage then marks, students on the same percentage share a rank (1, 2, 2, 3) — also when they sat papers of different totals; rows with no result (pct null) come last with rank null.
export function rankRows(rows) {
  const ranked = rows.filter(r => r.pct != null).sort((a, b) => b.pct - a.pct || b.total - a.total || a.name.localeCompare(b.name))
  ranked.forEach((r, i) => { r.rank = !i ? 1 : ranked[i - 1].pct === r.pct ? ranked[i - 1].rank : ranked[i - 1].rank + 1 })
  const none = rows.filter(r => r.pct == null).sort((a, b) => a.name.localeCompare(b.name)).map(r => ({ ...r, rank: null }))
  return [...ranked, ...none]
}

// Each student's merit score: the percentage over the chosen tests (testNos = [] means every test of the series together).
// Best first; ties share a rank (1, 2, 2, 3); students with no result come last with rank null.
export function rankStudents(students, results, { series, testNos = [] } = {}) {
  const use = (results || []).filter(r => r.series === series && (!testNos.length || testNos.includes(r.test_no)))
  const byGcc = new Map(), byName = new Map()
  const add = (map, k, r) => { if (!k) return; const e = map.get(k) || []; e.push(r); map.set(k, e) }
  // By name only for a name one student has, and never marks that belong to another student's GCC number.
  const gccs = new Set((students || []).map(s => gccKey(s.gcc)).filter(Boolean)), sameName = new Map()
  ;(students || []).forEach(s => sameName.set(nameKey(s.name), (sameName.get(nameKey(s.name)) || 0) + 1))
  use.forEach(r => { add(byGcc, gccKey(r.gcc_no), r); if (!gccs.has(gccKey(r.gcc_no))) add(byName, nameKey(r.student_name), r) })
  const rows = (students || []).map(s => {
    const mine = (gccKey(s.gcc) && byGcc.get(gccKey(s.gcc))) || (sameName.get(nameKey(s.name)) === 1 && byName.get(nameKey(s.name))) || []
    const tests = new Map(); mine.forEach(r => tests.set(r.test_no, r))          // one row per test
    const total = [...tests.values()].reduce((a, r) => a + (Number(r.total) || 0), 0)
    const max = [...tests.values()].reduce((a, r) => a + (Number(r.max_total) || 0), 0)
    return { id: s.id, name: s.name, gcc: s.gcc || '', batch: s.batch || '', total: round1(total), max, tests: tests.size, pct: max > 0 ? round1((total / max) * 100) : null }
  })
  return rankRows(rows)
}

// Cut the ranked list into groups of `size` in merit order: the first `size` students go to the first group, and so on.
// keepTies: students on exactly the same score stay in the same group (the earlier group grows by the tied students).
// The last group takes everyone left over. Students with no result are returned separately.
export function splitGroups(ranked, { groups = GROUP_NAMES.length, size = 30, keepTies = true, names = GROUP_NAMES } = {}) {
  const list = (ranked || []).filter(r => r.pct != null)
  const noResult = (ranked || []).filter(r => r.pct == null)
  const out = []; let start = 0
  for (let g = 0; g < groups; g++) {
    let end = g === groups - 1 ? list.length : Math.min(start + size, list.length)
    if (g < groups - 1 && keepTies) while (end > 0 && end < list.length && list[end].pct === list[end - 1].pct) end++
    out.push({ name: names[g] || 'Group ' + (g + 1), students: list.slice(start, end) })
    start = end
  }
  return { groups: out, noResult }
}

// A group's score range, e.g. "72.5% – 61.0%" (best to lowest), '' for an empty group.
export const groupRange = g => (g.students.length ? `${g.students[0].pct}% – ${g.students[g.students.length - 1].pct}%` : '')

export function groupsToCsv(split) {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const rows = [['Group', 'Merit rank', 'Name', 'GCC', 'Batch', 'Marks', 'Out of', 'Percent']]
  split.groups.forEach(g => g.students.forEach(s => rows.push([g.name, s.rank, s.name, s.gcc, s.batch, s.total, s.max, s.pct])))
  split.noResult.forEach(s => rows.push(['No result', '', s.name, s.gcc, s.batch, '', '', '']))
  return rows.map(r => r.map(q).join(',')).join('\r\n')
}

// ── Exams module (monthly tests) ──────────────────────────────────────────────────────────────────────────
// The Exams module keeps one schedule row per subject and class (exam_schedule: id, subject, total_marks, course = ACHIEVER / LEADER / CHAMPION …)
// and one marks row per student and subject (exam_marks: student_id, exam_id = schedule id, marks_obtained). A student's score is the sum of
// their marks over their own class's subjects, out of the sum of those subjects' total marks — the same as the Exams merit list — so classes
// with different papers can be ranked together by percentage.
// A class / course name → a key. The Combined course is written many ways in the Exams module ("Combined Navodaya Course (MM)", "COMBINED NAVODAYA MAN",
// "COMBINED NAVODAY ENG") and as combined-mm / combined-eng on a student, so all of them are folded to combinedmm / combinedeng / combined.
export const courseKey = v => {
  const k = String(v || '').toLowerCase().replace(/[^a-z]/g, '')
  if (!k.includes('combined')) return k
  return /eng/.test(k) ? 'combinedeng' : /(mm|man)/.test(k) ? 'combinedmm' : 'combined'
}

// The Sainik classes that have a schedule in the given list of exam_schedule rows.
export const scheduledCourses = schedules => [...new Set((schedules || []).map(r => courseKey(r.course)).filter(Boolean))]

export function rankFromExams(students, schedules, marks) {
  const byCourse = new Map()
  ;(schedules || []).forEach(r => { const k = courseKey(r.course); if (!k) return; const e = byCourse.get(k) || { ids: new Set(), max: 0 }; e.ids.add(String(r.id)); e.max += Number(r.total_marks) || 0; byCourse.set(k, e) })
  const byStudent = new Map()
  ;(marks || []).forEach(m => { if (m.marks_obtained == null || m.marks_obtained === '') return; const k = String(m.student_id); const a = byStudent.get(k) || []; a.push(m); byStudent.set(k, a) })
  const rows = (students || []).map(s => {
    // The student's class: the batch key, then the batch, then the class name. A student whose batch column is empty or "—" is "Not classified"
    // but still has a class name (ACHIEVER / LEADER / CHAMPION), which is the paper they sat.
    const c = [s.batchKey, s.batch, s.className].map(v => byCourse.get(courseKey(v))).find(Boolean)
    const mine = c ? (byStudent.get(String(s.id)) || []).filter(m => c.ids.has(String(m.exam_id))) : []
    const total = mine.reduce((a, m) => a + (Number(m.marks_obtained) || 0), 0)
    return { id: s.id, name: s.name, gcc: s.gcc || '', batch: s.batch || '', total: round1(total), max: c ? c.max : 0, tests: mine.length ? 1 : 0, pct: mine.length && c && c.max > 0 ? round1((total / c.max) * 100) : null }
  })
  return rankRows(rows)
}
