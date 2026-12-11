// omrCheck.js — check OMR answers against the answer key (pure). Works on the text most OMR software exports:
//   key:        "1B 2C 3A 4D …"   or   "BCAD…"            (question number optional, letters A–E)
//   responses:  one student per line:  "1114 BCAD-B…"  /  "1114,B,C,A,D,-,B"  /  "ABHINAV LAISHRAM: BCAD…"
//               a letter = the marked bubble, "-" "." "_" or "0" = left blank, "*" = more than one bubble marked (counts as wrong).
import { omrColumns } from './omrSheet.js'

const LETTER = /[A-E]/
const norm = c => { const u = String(c).toUpperCase(); return LETTER.test(u) && u.length === 1 ? u : (u === '*' ? '*' : '') }

// Answer key → array of n entries: 'B' (one right answer) · 'AB' (either A or B is right) · '*' (bonus: a cancelled question, everyone gets the marks)
// · '' (no answer given for that question). Written as "1B 2C 12* 15AB", or just a run of letters "BCAD…".
export function parseKey(text, n) {
  // several correct answers may be written "AB", "A,B", "A/B", "A&B", "A+B", "A or B", "A and B" or "(A,B)": "1 A,B  2 C" → ['AB', 'C']
  const up = String(text || '').toUpperCase().replace(/\s*\b(?:AND|OR)\b\s*/g, ','), pairs = [...up.matchAll(/(\d+)\s*[-:.)=]?\s*\(?\s*(\*|[A-E]+(?:\s*[,/&+]\s*[A-E]+)*)\s*\)?(?![A-Z0-9])/g)].map(p => [p[0], p[1], p[2].replace(/[^A-E*]/g, '')])
  if (pairs.length) { const m = new Map(pairs.map(p => [Number(p[1]), p[2] === '*' ? '*' : [...new Set(p[2].split(''))].sort().join('')])); return Array.from({ length: n }, (_, i) => m.get(i + 1) || '') }
  const letters = up.replace(/[^A-E]/g, '').split('')
  return Array.from({ length: n }, (_, i) => letters[i] || '')
}
// does this marked bubble earn the question? (the bonus '*' earns it even when left blank)
export const keyAccepts = (k, r) => k === '*' || (!!k && !!r && r !== '*' && k.includes(r))

// One student's marked bubbles → array of n entries ('A'…'E', '' blank, '*' multiple).
export function parseResponses(text, n) {
  const chars = String(text || '').replace(/[\s,;|]+/g, '').split('')
  return Array.from({ length: n }, (_, i) => norm(chars[i] ?? ''))
}

// Many students at once. A line is "<who> <answers>": the first cell (before a comma / tab / colon / first space) says who; the rest are the answers.
export function parseBatch(text, n) {
  return String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
    const m = /^([^,;\t:]+?)\s*[,;\t:]\s*(.*)$/.exec(line) || /^(\S+)\s+(.*)$/.exec(line)
    if (!m) return null
    return { who: m[1].trim(), resp: parseResponses(m[2], n) }
  }).filter(Boolean)
}

// sections: [{ label, q }] (the sheet's own columns). marks: { right, wrong } per question (wrong is usually 0 or negative);
// marks.by = { 'Maths': { right, wrong } } overrides it for a section (Mega Mock sections carry different marks per question).
export function scoreSheet(resp, key, sections, marks = { right: 1, wrong: 0 }) {
  const cols = omrColumns(sections), by = new Map()
  const per = []; let right = 0, wrong = 0, blank = 0, score = 0
  const status = resp.map((r, i) => {
    if (!key[i]) return 'nokey'
    if (key[i] === '*') return 'right'                                   // bonus
    if (!r) return 'blank'
    return keyAccepts(key[i], r) ? 'right' : 'wrong'
  })
  for (const c of cols) {
    const base = c.label.replace(/ \(contd\.\)$/, '')
    const e = by.get(base) || { label: base, right: 0, wrong: 0, blank: 0, marks: 0, q: 0 }
    for (let n = c.from; n < c.from + c.count; n++) {
      const st = status[n - 1]; if (st === 'nokey') continue
      e.q++
      const m = marks.by?.[base] || marks
      if (st === 'right') { e.right++; e.marks += m.right } else if (st === 'wrong') { e.wrong++; e.marks += m.wrong } else e.blank++
    }
    by.set(base, e)
  }
  for (const e of by.values()) { e.marks = Math.round(e.marks * 100) / 100; per.push(e); right += e.right; wrong += e.wrong; blank += e.blank; score += e.marks }
  return { sections: per, right, wrong, blank, multi: resp.filter(x => x === '*').length, attempted: right + wrong, score: Math.round(score * 100) / 100, status }
}

// A results table: header row + one row per student (an array of arrays, ready for the app's CSV download).
export function resultsMatrix(rows, sections) {
  const labels = [...new Set(omrColumns(sections).map(c => c.label.replace(/ \(contd\.\)$/, '')))]
  const head = ['Student', ...labels.flatMap(l => [`${l} right`, `${l} marks`]), 'Right', 'Wrong', 'Blank', 'Total marks']
  const body = rows.map(r => [r.who, ...labels.flatMap(l => { const s = r.result.sections.find(x => x.label === l); return [s?.right ?? 0, s?.marks ?? 0] }), r.result.right, r.result.wrong, r.result.blank, r.result.score])
  return [head, ...body]
}
export function resultsCsv(rows, sections) {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  return resultsMatrix(rows, sections).map(l => l.map(q).join(',')).join('\n')
}
