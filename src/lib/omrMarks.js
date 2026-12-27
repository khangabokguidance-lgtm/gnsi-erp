// omrMarks.js — put scanned / checked OMR scores into Mock marks (pure). Mock marks saves a whole (series, test, batch) at once, replacing what was
// there, so the saved marks of the students who are NOT in this scan are carried over untouched; only the scanned students change.
import { buildMarkRows, entriesFromRows, examSections, keyOf, OMR_SOURCE } from './missionSainikExam.js'
import { rollFromGcc } from './omrSheet.js'

const nameKey = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '')

// "0809" → the student whose GCC number gives that roll; otherwise a whole-name match.
export function studentIndex(roster) {
  const byRoll = new Map(), byName = new Map()
  for (const s of roster || []) { const r = rollFromGcc(s.gcc); if (r.ok && !byRoll.has(r.roll)) byRoll.set(r.roll, s); const k = nameKey(s.name); if (k && !byName.has(k)) byName.set(k, s) }
  return who => {
    const w = String(who || '').trim(), tag = /\[(\d{1,4})\]\s*$/.exec(w)                 // "ABHINAV LAISHRAM [1114]": the roll in brackets wins over the name
    if (tag) return byRoll.get(rollFromGcc(tag[1]).roll) || null
    if (/^\d+$/.test(w)) return byRoll.get(rollFromGcc(w).roll) || null
    return byName.get(nameKey(w)) || null
  }
}

// results: [{ who, result }] (result from omrCheck.scoreSheet). existing: saved mock_test_results rows. → what would be saved
export function planMockSave({ kind, series, test, roster, existing, results, who = '' }) {
  const find = studentIndex(roster), subjects = new Set(examSections(kind).map(s => s.subject))
  const matched = [], unmatched = [], seen = new Set()
  for (const r of results || []) {
    const s = find(r.who)
    if (!s) unmatched.push(r.who)
    else if (seen.has(s.id)) unmatched.push(`${r.who} (second sheet for ${s.name})`)
    else { seen.add(s.id); matched.push({ s, result: r.result }) }
  }
  const groups = new Map()
  for (const m of matched) { const k = m.s.batchKey; if (!groups.has(k)) groups.set(k, { key: k, label: m.s.batch, scanned: [] }); groups.get(k).scanned.push(m) }
  const scannedKeys = new Set(matched.flatMap(({ s }) => [keyOf({ gcc_no: s.gcc, student_name: s.name }), nameKey(s.name)]))
  const batches = [...groups.values()].map(g => {
    const students = (roster || []).filter(s => s.batchKey === g.key)
    const mine = (existing || []).filter(r => r.series === series && Number(r.test_no) === Number(test.no) && r.batch === g.label)
    const entries = entriesFromRows(mine, students)                                  // the marks already saved stay
    for (const { s, result } of g.scanned) {
      const marks = {}
      for (const sec of result.sections) if (subjects.has(sec.label)) marks[sec.label] = String(Math.max(0, sec.marks))      // a negative subject total is saved as 0
      entries[s.id] = { absent: false, marks }
    }
    const scannedIds = new Set(g.scanned.map(m => m.s.id)), prior = new Map(mine.map(r => [keyOf(r), r.source_file]))
    // scanned students are tagged as OMR; the marks of everyone else in the batch are carried over with the source they already had
    const rows = buildMarkRows({ series, test, batch: g.label, kind, students, entries, who, sourceOf: s => (scannedIds.has(s.id) ? OMR_SOURCE : prior.get(keyOf({ gcc_no: s.gcc, student_name: s.name }))) })
    // The save replaces the whole (test, class) list, so a saved student who is no longer in this class on the student list is carried over as saved.
    const written = new Set(rows.flatMap(r => [keyOf(r), nameKey(r.student_name)]))
    const own = r => (String(r.gcc_no || '').replace(/\D/g, '') ? keyOf(r) : nameKey(r.student_name))
    const left = mine.filter(r => !written.has(own(r)) && !scannedKeys.has(own(r))).map(r => { const c = { ...r }; delete c.id; return c })
    if (left.length) {
      rows.push(...left)
      rows.sort((a, b) => b.total - a.total || String(a.student_name).localeCompare(String(b.student_name)))
      let rank = 0
      rows.forEach((r, i) => { if (!i || Number(rows[i - 1].total) !== Number(r.total)) rank++; r.rank = rank })
    }
    const replaced = g.scanned.filter(({ s }) => mine.some(r => (r.gcc_no && r.gcc_no === s.gcc) || nameKey(r.student_name) === nameKey(s.name))).length
    return { batch: g.label, rows, scanned: g.scanned.length, replaced, kept: rows.length - g.scanned.length }
  })
  return { batches, unmatched, matchedCount: matched.length }
}

// Is the name written on the sheet the name of the student this roll number belongs to? true / false, or null when the sheet has no name.
// Forgiving: a shortened or one-letter-off name still counts, and so does sharing one whole word (3+ letters) with the record.
export function nameMatchesSheet(sheetName, recordName) {
  const a = String(sheetName || '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!a) return null
  const b = String(recordName || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!b) return null
  if (a === b) return true
  const wa = a.split(' ').filter(w => w.length >= 3), wb = new Set(b.split(' ').filter(w => w.length >= 3))
  if (wa.some(w => wb.has(w))) return true
  const A = a.replace(/ /g, ''), B = b.replace(/ /g, ''), d = []
  for (let i = 0; i <= A.length; i++) { d[i] = [i]; for (let j = 1; j <= B.length; j++) d[i][j] = i ? 0 : j }
  for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1))
  return d[A.length][B.length] <= Math.max(3, Math.round(0.3 * Math.max(A.length, B.length)))
}

// roll numbers that appear on more than one sheet
export function duplicateRolls(rolls) {
  const n = new Map(); for (const r of rolls) if (/^\d{4}$/.test(r)) n.set(r, (n.get(r) || 0) + 1)
  return new Set([...n].filter(([, c]) => c > 1).map(([r]) => r))
}

// Students of the batches that were scanned who have no sheet in this scan.
export function studentsWithoutSheet(roster, matchedIds) {
  const ids = new Set(matchedIds.map(String)), batches = new Set((roster || []).filter(s => ids.has(String(s.id))).map(s => s.batchKey))
  return (roster || []).filter(s => batches.has(s.batchKey) && !ids.has(String(s.id))).sort((a, b) => a.batch.localeCompare(b.batch) || a.name.localeCompare(b.name))
}

// Daily Class Test marks are kept per batch (one row per test and batch: Maths /60, Reasoning, Grammar, GK /20). So the scanned students of a batch are
// saved as the batch average for each subject. existing: saved rows of mission_sainik_marks (a batch row that already has a value is replaced).
export const DAILY_COLS = [['maths', 'Mathematics', 60], ['reasoning', 'Reasoning', 20], ['grammar', 'English Grammar', 20], ['gk', 'General Knowledge', 20]]
export function planDailySave({ test, roster, existing = [], results, who = '' }) {
  const find = studentIndex(roster || []), by = new Map(), unmatched = [], seen = new Set()
  for (const r of results || []) {
    const s = find(r.who)
    if (!s) { unmatched.push(r.who); continue }
    if (seen.has(s.id)) { unmatched.push(`${r.who} (second sheet for ${s.name})`); continue }
    seen.add(s.id)
    const e = by.get(s.batch) || { batch: s.batch, students: [] }; e.students.push(r.result); by.set(s.batch, e)
  }
  const batches = [...by.values()].map(b => {
    const row = { test_no: test.no, batch: b.batch, entered_by: who }
    for (const [k, label, max] of DAILY_COLS) {
      const v = b.students.map(x => (x.sections.find(sec => sec.label === label) || {}).marks).filter(m => Number.isFinite(m)).map(m => Math.min(max, Math.max(0, m)))
      row[k] = v.length ? Math.round((v.reduce((a, c) => a + c, 0) / v.length) * 100) / 100 : null
    }
    const old = (existing || []).find(x => Number(x.test_no) === Number(test.no) && String(x.batch || '').trim().toLowerCase() === String(b.batch || '').trim().toLowerCase())
    if (old) { row.batch = old.batch; for (const [k] of DAILY_COLS) if (row[k] == null && old[k] != null) row[k] = old[k] }
    return { batch: b.batch, scanned: b.students.length, replaced: !!old, row }
  })
  return { batches, rows: batches.map(b => b.row), unmatched, matchedCount: seen.size }
}
