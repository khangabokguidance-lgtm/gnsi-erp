// resultClasses.js — the OLD class division used when results are given out (Mission Sainik).
// Students who have since moved to a new class still get their result in the class they were in: the admin uploads the
// old class lists (Excel: GCC No + Name of the Student, one file per class) and, while it is switched on, every result
// screen (OMR, Mock marks, Student results) puts each listed student in that old class. Pure, unit-tested.
// Stored as JSON in mission_sainik_settings under RESULT_CLASSES_KEY: { on, at, by, classes: { achiever: [{ g, n }], … } }
export const RESULT_CLASSES_KEY = 'result_classes'

const digits = v => String(v ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '')
export const normName = n => String(n || '').toUpperCase().replace(/[^A-Z ]+/g, ' ').replace(/\s+/g, ' ').trim()

// "8e9fdd21-ACHIEVER_result.xls" → 'achiever'; "LEDER_RESULT" → 'leader'
export function guessClassKey(fileName, classes = []) {
  const f = String(fileName || '').toLowerCase().replace(/^[0-9a-f]{6,}-/, '')
  for (const c of classes) if (f.includes(String(c.label || c.key).toLowerCase()) || f.includes(c.key)) return c.key
  const near = { achiever: /achi|achv/, champion: /champ|chmp/, leader: /lead|leder|ledr|leadr/ }
  for (const [k, re] of Object.entries(near)) if (re.test(f) && (!classes.length || classes.some(c => c.key === k))) return k
  return ''
}

// rows of a sheet (array of arrays) → [{ g, n }]: finds the header row with "GCC" and "Name"
export function parseClassSheet(aoa) {
  const rows = aoa || []
  const h = rows.findIndex(r => (r || []).some(c => /gcc/i.test(String(c))) && (r || []).some(c => /name/i.test(String(c))))
  if (h < 0) return { error: 'No “GCC No” and “Name” columns found', list: [] }
  const gi = rows[h].findIndex(c => /gcc/i.test(String(c))), ni = rows[h].findIndex(c => /name/i.test(String(c)))
  const list = []
  for (const r of rows.slice(h + 1)) {
    const g = digits(r?.[gi]), n = String(r?.[ni] ?? '').trim()
    if (!g && !n) continue
    list.push({ g, n })
  }
  return { list }
}

// the old class of one roster student, or null: by GCC number (the name must not be completely different), else by a unique exact name
function indexOf(classes) {
  const byG = new Map(), byN = new Map()
  for (const [key, list] of Object.entries(classes || {})) for (const x of list || []) {
    if (x.g) byG.set(x.g, { key, x })
    const n = normName(x.n); if (n) byN.set(n, byN.has(n) ? null : { key, x })
  }
  return { byG, byN }
}
export const sameName = (a, b) => { const A = normName(a).split(' ').filter(w => w.length > 1), B = new Set(normName(b).split(' ').filter(w => w.length > 1)); return A.some(w => B.has(w)) }

export function oldClassFinder(classes) {
  const { byG, byN } = indexOf(classes)
  return s => {
    const g = digits(s.gcc)
    const a = g && byG.get(g)
    if (a && (!a.x.n || sameName(a.x.n, s.name))) return { key: a.key, how: 'gcc' }
    const b = byN.get(normName(s.name))
    if (b && (!b.x.g || !g)) return { key: b.key, how: 'name' }
    return a ? { key: a.key, how: 'gcc-name-differs' } : null
  }
}

// labels: { achiever: 'Achiever', … } — the roster with each listed student in the old class (today's class kept as batchNow)
export function applyResultClasses(roster, setting, labels = {}) {
  if (!roster || !setting?.on || !setting.classes) return roster
  const find = oldClassFinder(setting.classes)
  return roster.map(s => {
    const m = find(s)
    if (!m || m.key === s.batchKey) return m ? { ...s, resultClass: true } : s
    return { ...s, batch: labels[m.key] || m.key, batchKey: m.key, batchNow: s.batch, batchKeyNow: s.batchKey, resultClass: true }
  })
}

// how well the uploaded lists fit the roster
export function matchReport(roster, classes) {
  const find = oldClassFinder(classes)
  const used = new Set(), moved = [], differs = []
  let matched = 0
  for (const s of roster || []) {
    const m = find(s); if (!m) continue
    matched++; used.add(`${m.key}|${digits(s.gcc) || normName(s.name)}`)
    if (m.how === 'gcc-name-differs') differs.push(s)
    if (m.key !== s.batchKey) moved.push({ ...s, to: m.key })
  }
  const notFound = []
  const rosterG = new Set((roster || []).map(s => digits(s.gcc)).filter(Boolean)), rosterN = new Set((roster || []).map(s => normName(s.name)))
  for (const [key, list] of Object.entries(classes || {})) for (const x of list || []) if (!(x.g && rosterG.has(x.g)) && !rosterN.has(normName(x.n))) notFound.push({ ...x, key })
  return { matched, moved, differs, notFound, listed: Object.values(classes || {}).reduce((a, l) => a + (l?.length || 0), 0) }
}

export const parseSetting = v => { try { const d = JSON.parse(v || 'null'); return d && d.classes ? d : null } catch { return null } }

// ── Combined course students → Achiever / Champion / Leader for results ──
// Put (or move) students into classes of the setting: they are taken out of every other class first.
// picks: [{ s: roster student, key: 'achiever' | 'champion' | 'leader' | '' }] ('' = take out)
export function placeStudents(classes, picks) {
  const out = Object.fromEntries(Object.entries(classes || {}).map(([k, l]) => [k, [...(l || [])]]))
  for (const { s, key } of picks) {
    const g = digits(s.gcc), n = normName(s.name)
    for (const k of Object.keys(out)) out[k] = out[k].filter(x => !(g ? x.g === g : normName(x.n) === n))
    if (key) (out[key] = out[key] || []).push({ g, n: String(s.name || '').toUpperCase() })
  }
  return out
}
// split students by their total in one test: top third → first class, middle → second, rest → third (no marks → '')
// totals: Map(student id → total); order: e.g. ['achiever', 'champion', 'leader']
export function splitByMarks(students, totals, order) {
  const have = students.filter(s => totals.has(s.id)).sort((a, b) => totals.get(b.id) - totals.get(a.id))
  const n = have.length, cut1 = Math.ceil(n / 3), cut2 = Math.ceil(2 * n / 3)
  const pick = new Map(have.map((s, i) => [s.id, order[i < cut1 ? 0 : i < cut2 ? 1 : 2]]))
  return students.map(s => ({ s, key: pick.get(s.id) || '' }))
}

// ── Results are given out in Achiever, Champion and Leader only ──
export const RESULT_CLASS_KEYS = ['achiever', 'champion', 'leader']
const keyOfLabel = b => { const t = String(b || '').toLowerCase(); return RESULT_CLASS_KEYS.find(k => t === k || t.startsWith(k)) || '' }
// the student's key for history: GCC digits, else the name
export const studentKey = (gcc, name) => digits(gcc) || normName(name)
// the PREVIOUS class of every student: the latest Achiever / Champion / Leader they were saved in (any test, any series)
export function previousClasses(rows) {
  const best = new Map()
  for (const r of rows || []) {
    const k = keyOfLabel(r.batch); if (!k) continue
    const id = studentKey(r.gcc_no, r.student_name), when = `${r.test_date || ''}|${r.created_at || ''}|${String(r.test_no ?? '').padStart(4, '0')}`
    const b = best.get(id); if (!b || when > b.when) best.set(id, { key: k, when })
  }
  return new Map([...best].map(([id, v]) => [id, v.key]))
}
// saved result rows → each in its result class, in this order:
//  1. the old class division (uploaded lists / placed Combined students),
//  2. the class saved with the marks, when it is Achiever, Champion or Leader,
//  3. the PREVIOUS class: the latest of those three the student was saved in for another test.
// rows still in no class (Combined, Lakshya… never in the three) are left out and counted in `outside`
export function toResultClasses(rows, setting, labels = {}) {
  const find = setting?.on && setting.classes ? oldClassFinder(setting.classes) : null
  const prev = previousClasses(rows)
  const label = k => labels[k] || k[0].toUpperCase() + k.slice(1)
  const keep = [], outside = new Map()
  for (const r of rows || []) {
    const m = find ? find({ gcc: r.gcc_no, name: r.student_name }) : null
    const fromList = m && RESULT_CLASS_KEYS.includes(m.key) ? m.key : ''
    const k = fromList || keyOfLabel(r.batch) || prev.get(studentKey(r.gcc_no, r.student_name)) || ''
    if (k) keep.push(String(r.batch) === label(k) ? r : { ...r, batch: label(k), batchSaved: r.batch, classFrom: fromList ? 'list' : 'previous' })
    else outside.set(`${r.gcc_no || ''}|${r.student_name}`, { name: r.student_name, gcc: r.gcc_no || '', batch: r.batch })
  }
  return { rows: keep, outside: [...outside.values()], previous: prev }
}
export const isResultClass = key => RESULT_CLASS_KEYS.includes(key)

// ── OMR scan: place every student outside Achiever / Champion / Leader (e.g. Combined) automatically ──
// sheets: scanned rows [{ roll, section, ok }]; studentOf(sheet) → roster student (batchKey, classFrom)
// A student whose class was only worked out (previous class) keeps it; one with no class gets the class most of the
// placed sheets with the SAME section belong to, else the class most of this scan belongs to. → [{ s, key, why }]
export function autoPlaceFromScan(sheets, studentOf, done = new Set()) {
  const placed = s => s && RESULT_CLASS_KEYS.includes(s.batchKey) && s.classFrom !== 'previous'
  const known = (sheets || []).filter(r => r.ok).map(r => ({ r, s: studentOf(r) })).filter(x => x.s)
  const top = l => { const c = new Map(); l.forEach(k => c.set(k, (c.get(k) || 0) + 1)); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || '' }
  const out = [], seen = new Set()
  for (const { r, s } of known) {
    if (placed(s) || done.has(s.id) || seen.has(s.id)) continue
    seen.add(s.id)
    if (s.classFrom === 'previous' && RESULT_CLASS_KEYS.includes(s.batchKey)) { out.push({ s, key: s.batchKey, why: 'previous class' }); continue }
    const same = r.section ? top(known.filter(x => placed(x.s) && String(x.r.section || '') === String(r.section)).map(x => x.s.batchKey)) : ''
    const any = same || top(known.filter(x => placed(x.s)).map(x => x.s.batchKey))
    if (any) out.push({ s, key: any, why: same ? `section ${r.section}` : 'most of this scan' })
  }
  return out
}
