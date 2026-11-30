// missionSainikGroups.js — rank the Sainik students by merit from the mock-test results and split them into groups (pure, unit-tested).
// results: rows of mock_test_results { series, test_no, gcc_no, student_name, total, max_total }.
// Students are matched to results by GCC number first, then by name (spaces, case and punctuation ignored).

export const GROUP_NAMES = ['Sainik A', 'Sainik B', 'Sainik C', 'Sainik D', 'Sainik E']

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

// Each student's merit score: the percentage over the chosen tests (testNos = [] means every test of the series together).
// Best first; ties share a rank (1, 2, 2, 4); students with no result come last with rank null.
export function rankStudents(students, results, { series, testNos = [] } = {}) {
  const use = (results || []).filter(r => r.series === series && (!testNos.length || testNos.includes(r.test_no)))
  const byGcc = new Map(), byName = new Map()
  const add = (map, k, r) => { if (!k) return; const e = map.get(k) || []; e.push(r); map.set(k, e) }
  use.forEach(r => { add(byGcc, gccKey(r.gcc_no), r); add(byName, nameKey(r.student_name), r) })
  const rows = (students || []).map(s => {
    const mine = (gccKey(s.gcc) && byGcc.get(gccKey(s.gcc))) || byName.get(nameKey(s.name)) || []
    const tests = new Map(); mine.forEach(r => tests.set(r.test_no, r))          // one row per test
    const total = [...tests.values()].reduce((a, r) => a + (Number(r.total) || 0), 0)
    const max = [...tests.values()].reduce((a, r) => a + (Number(r.max_total) || 0), 0)
    return { id: s.id, name: s.name, gcc: s.gcc || '', batch: s.batch || '', total: round1(total), max, tests: tests.size, pct: max > 0 ? round1((total / max) * 100) : null }
  })
  const ranked = rows.filter(r => r.pct != null).sort((a, b) => b.pct - a.pct || b.total - a.total || a.name.localeCompare(b.name))
  ranked.forEach((r, i) => { r.rank = i && ranked[i - 1].pct === r.pct && ranked[i - 1].total === r.total ? ranked[i - 1].rank : i + 1 })
  const none = rows.filter(r => r.pct == null).sort((a, b) => a.name.localeCompare(b.name)).map(r => ({ ...r, rank: null }))
  return [...ranked, ...none]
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
    if (g < groups - 1 && keepTies) while (end > 0 && end < list.length && list[end].pct === list[end - 1].pct && list[end].total === list[end - 1].total) end++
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
