// missionSainikPrizes.js — who wins what in a Mock Test series, from the saved results (pure, unit-tested):
// toppers, subject toppers, most improved and full attendance. A tie for a prize gives the prize to every tied student.
const gk = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '')
const nk = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '')
const keyOf = r => gk(r.gcc_no) || nk(r.student_name)
const r1 = n => Math.round(n * 10) / 10
const pctOf = r => (Number(r.max_total) > 0 ? (Number(r.total) / Number(r.max_total)) * 100 : 0)

// rows: results of ONE series. testNo 0 = the whole series. → [{ group, award, key, name, gcc, batch, detail, order }]
export function prizeList(rows, { testNo = 0, topN = 3 } = {}) {
  const all = (rows || []).filter(r => Number(r.max_total) > 0)
  const out = []
  const person = r => ({ key: keyOf(r), name: r.student_name, gcc: r.gcc_no || '', batch: r.batch || '' })
  // students with one score each: the chosen test, or the average % over the series
  const by = new Map()
  for (const r of all.filter(x => !testNo || Number(x.test_no) === Number(testNo))) {
    const e = by.get(keyOf(r)) || { ...person(r), pcts: [], total: 0, max: 0, subj: {} }
    e.pcts.push(pctOf(r)); e.total += Number(r.total) || 0; e.max += Number(r.max_total) || 0
    for (const [s, v] of Object.entries(r.marks || {})) { const m = Number(r.max_marks?.[s]) || 0; if (m) { const x = e.subj[s] || { got: 0, max: 0 }; x.got += Number(v) || 0; x.max += m; e.subj[s] = x } }
    by.set(e.key, e)
  }
  const students = [...by.values()].map(e => ({ ...e, pct: e.max ? r1((e.total / e.max) * 100) : 0 }))
  const sorted = [...students].sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name))
  // toppers: rank ties share; everyone with rank ≤ topN wins
  let rank = 0, prev = null
  sorted.forEach((s, i) => { if (s.pct !== prev) { rank = i + 1; prev = s.pct } s.rank = rank })
  for (const s of sorted.filter(x => x.rank <= topN)) out.push({ group: 'Toppers', award: `Rank ${s.rank}`, ...pick(s), detail: `${s.pct}%`, order: s.rank })
  // subject toppers
  const subjects = [...new Set(students.flatMap(s => Object.keys(s.subj)))]
  for (const sub of subjects) {
    const list = students.filter(s => s.subj[sub]).map(s => ({ s, p: r1((s.subj[sub].got / s.subj[sub].max) * 100) }))
    const best = Math.max(...list.map(x => x.p))
    if (best > 0) for (const x of list.filter(y => y.p === best)) out.push({ group: 'Subject toppers', award: `Topper · ${sub}`, ...pick(x.s), detail: `${x.p}%`, order: 100 })
  }
  // most improved: needs at least 4 tests of the series; first half average against last half average (whole series only)
  if (!testNo) {
    const per = new Map()
    for (const r of all) { const e = per.get(keyOf(r)) || { ...person(r), list: [] }; e.list.push({ no: Number(r.test_no), p: pctOf(r) }); per.set(e.key, e) }
    const gains = [...per.values()].filter(e => e.list.length >= 4).map(e => {
      const l = e.list.sort((a, b) => a.no - b.no), h = Math.floor(l.length / 2), avg = a => a.reduce((x, y) => x + y.p, 0) / a.length
      return { ...e, gain: r1(avg(l.slice(-h)) - avg(l.slice(0, h))) }
    }).filter(e => e.gain > 0).sort((a, b) => b.gain - a.gain)
    if (gains.length) for (const g of gains.filter(x => x.gain === gains[0].gain)) out.push({ group: 'Most improved', award: 'Most improved', ...pick(g), detail: `+${g.gain} points`, order: 200 })
    // full attendance: appeared in every test of the series that someone of their batch sat
    const testsOfBatch = new Map(), mine = new Map()
    for (const r of all) { const b = r.savedBatch ?? r.batch ?? ''; (testsOfBatch.get(b) || testsOfBatch.set(b, new Set()).get(b)).add(Number(r.test_no)); const e = mine.get(keyOf(r)) || { ...person(r), tests: new Set() }; e.tests.add(Number(r.test_no)); mine.set(e.key, e) }
    const full = [...mine.values()].filter(e => { const need = testsOfBatch.get(e.batch) || new Set(); return need.size >= 2 && [...need].every(n => e.tests.has(n)) })
    for (const f of full.sort((a, b) => a.name.localeCompare(b.name))) out.push({ group: 'Full attendance', award: 'Full attendance', ...pick(f), detail: `${f.tests.size} of ${f.tests.size} tests`, order: 300 })
  }
  return out
}
const pick = s => ({ key: s.key, name: s.name, gcc: s.gcc, batch: s.batch })

export const prizeCsv = list => [['Award group', 'Award', 'Student', 'GCC', 'Batch', 'Detail'], ...list.map(a => [a.group, a.award, a.name, a.gcc, a.batch, a.detail])]
