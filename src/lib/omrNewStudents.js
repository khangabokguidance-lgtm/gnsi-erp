// omrNewStudents.js — sheets in an OMR scan whose student is not in the list: which class they most likely belong to,
// and the student row to add (pure, unit-tested).

// The classes of the roster: [{ key, label, n, raw }] — raw is how a student of that class is written in Students
// (course, batch, class_name), taken from the most common form among its students, so a new student lands in the same class.
export function classesOf(roster) {
  const m = new Map()
  for (const s of roster || []) {
    const key = s.batchKey || String(s.batch || '').toLowerCase()
    if (!key) continue
    const e = m.get(key) || { key, label: s.batch || key, n: 0, raws: new Map() }
    e.n++
    if (s.raw) { const k = JSON.stringify(s.raw); e.raws.set(k, (e.raws.get(k) || 0) + 1) }
    m.set(key, e)
  }
  return [...m.values()].map(e => ({ key: e.key, label: e.label, n: e.n, raw: e.raws.size ? JSON.parse([...e.raws].sort((a, b) => b[1] - a[1])[0][0]) : null }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

const top = list => { const c = new Map(); list.forEach(k => k && c.set(k, (c.get(k) || 0) + 1)); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] || '' }

// The class a new sheet most likely belongs to:
//  1. the class most of the matched sheets with the SAME section/group bubble belong to,
//  2. else the class most of the matched sheets in this scan belong to,
//  3. else the class chosen in the filter, 4. else the biggest class.
// sheets: [{ id, section, ... }]; studentOf(sheet) → roster student or null
export function suggestClass(sheet, sheets, studentOf, classes, { preferKey = '' } = {}) {
  const keyOf = s => s.batchKey || String(s.batch || '').toLowerCase()
  const known = (sheets || []).map(r => ({ r, s: studentOf(r) })).filter(x => x.s)
  const sameSection = sheet.section ? known.filter(x => String(x.r.section || '') === String(sheet.section)) : []
  const ok = k => k && classes.some(c => c.key === k)
  const a = top(sameSection.map(x => keyOf(x.s)).filter(ok))      // only classes that can be chosen count
  if (ok(a)) return { key: a, why: `most sheets with section ${sheet.section} are this class` }
  const b = top(known.map(x => keyOf(x.s)).filter(ok))
  if (ok(b)) return { key: b, why: 'most sheets in this scan are this class' }
  if (ok(preferKey)) return { key: preferKey, why: 'the class chosen in the filter' }
  const big = [...classes].sort((x, y) => y.n - x.n)[0]
  return { key: big?.key || '', why: big ? 'the biggest class' : '' }
}

// Tidy a name read from a sheet: "RAJKUMAR  SANA" → "Rajkumar Sana"
export const tidyName = n => String(n || '').replace(/[^A-Za-z .'-]+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase())

// The row for the students table, or { error }
export function newStudentRow({ name, gcc, cls }) {
  const n = tidyName(name)
  if (n.length < 2) return { error: 'Type the student’s name' }
  const g = String(gcc || '').replace(/\D/g, '')
  if (!cls?.raw) return { error: 'Choose the class' }
  return { row: { name: n, gcc_no: g ? parseInt(g, 10) : null, course: cls.raw.course || null, batch: cls.raw.batch || null, class_name: cls.raw.class_name || null, status: 'Active' } }
}
