// omrMarks.js — put scanned / checked OMR scores into Mock marks (pure). Mock marks saves a whole (series, test, batch) at once, replacing what was
// there, so the saved marks of the students who are NOT in this scan are carried over untouched; only the scanned students change.
import { buildMarkRows, entriesFromRows, examSections } from './missionSainikExam.js'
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
  const batches = [...groups.values()].map(g => {
    const students = (roster || []).filter(s => s.batchKey === g.key)
    const mine = (existing || []).filter(r => r.series === series && Number(r.test_no) === Number(test.no) && r.batch === g.label)
    const entries = entriesFromRows(mine, students)                                  // the marks already saved stay
    for (const { s, result } of g.scanned) {
      const marks = {}
      for (const sec of result.sections) if (subjects.has(sec.label)) marks[sec.label] = String(Math.max(0, sec.marks))      // a negative subject total is saved as 0
      entries[s.id] = { absent: false, marks }
    }
    const rows = buildMarkRows({ series, test, batch: g.label, kind, students, entries, who })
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
