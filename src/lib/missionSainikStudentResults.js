// missionSainikStudentResults.js — everything one student has scored in the Pre Mock and Mega Mock tests, in one place (pure, unit-tested).
// rows: saved mock results (mock_test_results). A student who has no row for a test that their batch sat is shown as absent.
const gk = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '')
const nk = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '')
const r1 = n => Math.round(n * 10) / 10
export const kindOfSeries = series => (/mega/i.test(series || '') ? 'mega' : 'pre')
const sameStudent = (row, st) => (gk(st.gcc) && gk(row.gcc_no) ? gk(row.gcc_no) === gk(st.gcc) : nk(row.student_name) === nk(st.name))

// The student's present class: the one on the student list, else (no saved marks carry that class) the class of their latest test.
export function presentBatch(rows, st) {
  if (st?.batch && (rows || []).some(r => r.batch === st.batch)) return st.batch
  const when = r => `${r.test_date || ''}|${String(Number(r.order ?? r.test_no) || 0).padStart(4, '0')}`
  const last = (rows || []).filter(r => sameStudent(r, st || {})).reduce((a, r) => (!a || when(r) > when(a) ? r : a), null)
  return last?.batch || st?.batch || ''
}

// The saved rows with each student's present class as their batch (the class it was saved under is kept as savedBatch).
export function withPresentBatch(rows, roster) {
  const id = (gcc, name) => gk(gcc) || nk(name)
  const listed = new Map((roster || []).map(s => [id(s.gcc, s.name), s]))
  const found = new Map()
  return (rows || []).map(r => {
    const k = id(r.gcc_no, r.student_name)
    if (!found.has(k)) found.set(k, presentBatch(rows, listed.get(k) || { gcc: r.gcc_no, name: r.student_name }))
    return { ...r, batch: found.get(k), savedBatch: r.batch }
  })
}

// → { tests: [{ kind, series, no, name, date, total, max, pct, rank, of, subjects: [{ label, got, max, pct }], absent }], summary }
export function studentSheet(rows, st) {
  const all = rows || [], mine = all.filter(r => sameStudent(r, st))
  const tests = []
  for (const r of mine) {
    const peers = all.filter(x => x.series === r.series && Number(x.test_no) === Number(r.test_no))
    const better = peers.filter(x => Number(x.total) > Number(r.total)).length
    const subjects = Object.entries(r.marks || {}).map(([label, got]) => { const max = Number(r.max_marks?.[label]) || 0; return { label, got: Number(got), max, pct: max ? r1((Number(got) / max) * 100) : null } })
    tests.push({ kind: kindOfSeries(r.series), series: r.series, no: Number(r.test_no), order: Number(r.order ?? r.test_no), name: r.test_name || `Test ${r.test_no}`, date: r.test_date || '', total: Number(r.total) || 0, max: Number(r.max_total) || 0,
      pct: Number(r.max_total) ? r1((Number(r.total) / Number(r.max_total)) * 100) : 0, rank: better + 1, of: peers.length, subjects, absent: false })
  }
  // tests that this student's present class sat (someone of the same batch has marks) but the student has none
  const have = new Set(tests.map(t => `${t.series}|${t.no}`)), batch = presentBatch(all, st)
  if (batch) {
    const seen = new Map()
    for (const r of all) { const k = `${r.series}|${Number(r.test_no)}`; if (!have.has(k) && r.batch === batch && !seen.has(k)) seen.set(k, r) }
    for (const r of seen.values()) tests.push({ kind: kindOfSeries(r.series), series: r.series, no: Number(r.test_no), order: Number(r.order ?? r.test_no), name: r.test_name || `Test ${r.test_no}`, date: r.test_date || '', total: 0, max: Number(r.max_total) || 0, pct: 0, rank: null, of: 0, subjects: [], absent: true })
  }
  tests.sort((a, b) => a.kind.localeCompare(b.kind) || a.order - b.order || a.no - b.no)   // order: set when the numbers do not follow the dates
  const sat = tests.filter(t => !t.absent), sub = new Map()
  for (const t of sat) for (const s of t.subjects) { if (s.max) { const e = sub.get(s.label) || { label: s.label, got: 0, max: 0 }; e.got += s.got; e.max += s.max; sub.set(s.label, e) } }
  const subjects = [...sub.values()].map(e => ({ ...e, pct: r1((e.got / e.max) * 100) })).sort((a, b) => a.pct - b.pct)
  // the trend is read inside one series (the one with most tests): earlier half against later half
  const byKind = ['pre', 'mega'].map(k => sat.filter(t => t.kind === k)).sort((a, b) => b.length - a.length)[0] || []
  const half = Math.floor(byKind.length / 2), avg = l => (l.length ? l.reduce((a, t) => a + t.pct, 0) / l.length : null)
  const early = avg(byKind.slice(0, half || 1)), late = avg(byKind.slice(half || 0))
  return {
    tests,
    summary: {
      sat: sat.length, absent: tests.length - sat.length, avg: sat.length ? r1(avg(sat)) : null, best: sat.length ? sat.reduce((a, t) => (t.pct > a.pct ? t : a)) : null,
      weakest: subjects[0] || null, strongest: subjects.length ? subjects[subjects.length - 1] : null,
      trend: byKind.length >= 2 && early != null && late != null ? r1(late - early) : null, subjects,
    },
  }
}

export function studentSheetCsv(st, sheet) {
  const labels = [...new Set(sheet.tests.flatMap(t => t.subjects.map(s => s.label)))]
  return [['Student', st.name, 'GCC', st.gcc], [], ['Series', 'Test', 'Total', 'Out of', '%', 'Rank', 'Of', ...labels, 'Status'],
    ...sheet.tests.map(t => [t.series, t.name, t.absent ? '' : t.total, t.max, t.absent ? '' : t.pct, t.rank ?? '', t.of || '', ...labels.map(l => t.subjects.find(s => s.label === l)?.got ?? ''), t.absent ? 'Absent' : 'Appeared'])]
}

export function studentMessage(st, sheet, institute = '', noun = 'Mock Test') {
  const s = sheet.summary, last = [...sheet.tests].reverse().find(t => !t.absent)
  if (!last) return `Dear Parent, ${st.name} has no ${noun} result yet.${institute ? ` — ${institute}` : ''}`
  return [`Dear Parent, ${st.name}'s ${noun} progress:`, `Latest: ${last.name} — ${last.total}/${last.max} (${last.pct}%), rank ${last.rank} of ${last.of}.`,
    `Average of ${s.sat} test${s.sat === 1 ? '' : 's'}: ${s.avg}%${s.absent ? ` · absent in ${s.absent}` : ''}.`,
    s.weakest && s.subjects.length > 1 ? `Needs most practice: ${s.weakest.label} (${s.weakest.pct}%). Strongest: ${s.strongest.label} (${s.strongest.pct}%).` : '', institute ? `— ${institute}` : ''].filter(Boolean).join('\n')
}
