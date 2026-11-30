// omrFilter.js — advanced filter over the details of an OMR sheet (pure): who it is (name, roll number, batch), what the sheet says
// (test number, Sainik section), how it was read (double marks, blanks, faint marks, upside down) and how it scored.
// Every row is first reduced to "facts" (see factsOf); the filter only looks at facts, so it works for scanned sheets and checked results alike.

import { rollFromGcc } from './omrSheet.js'

export const emptyFilter = () => ({ q: '', rollFrom: '', rollTo: '', section: '', test: '', batch: '', match: '', scoreMin: '', scoreMax: '', pctMin: '', pctMax: '', doubleMin: '', blankMin: '', subject: '', subjectMax: '', review: false, flipped: false })

const num = v => { const n = Number(String(v).trim()); return String(v).trim() === '' || Number.isNaN(n) ? null : n }

// the filter fields that are switched on (for the chips and the "is anything filtered" test)
export function activeParts(f, { testNo = null } = {}) {
  const out = []
  const add = (k, text) => out.push({ k, text })
  if (String(f.q).trim()) add('q', `“${String(f.q).trim()}”`)
  if (num(f.rollFrom) != null || num(f.rollTo) != null) add('roll', `Roll ${f.rollFrom !== '' ? f.rollFrom : '…'}–${f.rollTo !== '' ? f.rollTo : '…'}`)
  if (f.section) add('section', f.section === 'none' ? 'No section marked' : `Section ${f.section}`)
  if (f.test) add('test', f.test === 'this' ? `Test ${testNo ?? 'selected'}` : f.test === 'other' ? 'Other test number' : 'No test number marked')
  if (f.batch) add('batch', f.batch)
  if (f.match) add('match', f.match === 'matched' ? 'Matched to a student' : 'Not matched')
  if (num(f.scoreMin) != null || num(f.scoreMax) != null) add('score', `Marks ${f.scoreMin !== '' ? f.scoreMin : '…'}–${f.scoreMax !== '' ? f.scoreMax : '…'}`)
  if (num(f.pctMin) != null || num(f.pctMax) != null) add('pct', `${f.pctMin !== '' ? f.pctMin : '0'}–${f.pctMax !== '' ? f.pctMax : '100'} %`)
  if (num(f.doubleMin) != null) add('double', `${f.doubleMin}+ double marks`)
  if (num(f.blankMin) != null) add('blank', `${f.blankMin}+ blank`)
  if (f.subject && num(f.subjectMax) != null) add('subject', `${f.subject} ≤ ${f.subjectMax} %`)
  if (f.review) add('review', 'Needs a look')
  if (f.flipped) add('flipped', 'Scanned upside down')
  return out
}
export const isActive = (f, o) => activeParts(f, o).length > 0

// facts: { text, roll (number|null), section, test (number|null), batch, matched (bool|null), score, pct, multi, blank, review, flipped, testMismatch, subjectPct }
export function passes(x, f, { testNo = null } = {}) {
  const q = String(f.q || '').toLowerCase().split(/\s+/).filter(Boolean)
  if (q.length && !q.every(w => x.text.includes(w))) return false
  const rf = num(f.rollFrom), rt = num(f.rollTo)
  if ((rf != null || rt != null) && (x.roll == null || (rf != null && x.roll < rf) || (rt != null && x.roll > rt))) return false
  if (f.section === 'none' ? !!x.section : f.section && x.section !== f.section) return false
  if (f.test === 'this' && !(x.test != null && testNo != null && Number(x.test) === Number(testNo))) return false
  if (f.test === 'other' && !(x.test != null && testNo != null && Number(x.test) !== Number(testNo))) return false
  if (f.test === 'none' && x.test != null) return false
  if (f.batch && x.batch !== f.batch) return false
  if (f.match === 'matched' && x.matched !== true) return false
  if (f.match === 'unmatched' && x.matched === true) return false
  const smin = num(f.scoreMin), smax = num(f.scoreMax)
  if ((smin != null || smax != null) && (x.score == null || (smin != null && x.score < smin) || (smax != null && x.score > smax))) return false
  const pmin = num(f.pctMin), pmax = num(f.pctMax)
  if ((pmin != null || pmax != null) && (x.pct == null || (pmin != null && x.pct < pmin) || (pmax != null && x.pct > pmax))) return false
  const dm = num(f.doubleMin); if (dm != null && x.multi < dm) return false
  const bm = num(f.blankMin); if (bm != null && x.blank < bm) return false
  const sm = num(f.subjectMax); if (f.subject && sm != null) { const p = x.subjectPct?.[f.subject]; if (p == null || p > sm) return false }
  if (f.review && !x.review) return false
  if (f.flipped && !x.flipped) return false
  return true
}

// items: any rows · getFacts(item) → facts. Returns the items that pass.
export const filterItems = (items, getFacts, f, o) => (isActive(f, o) ? items.filter(it => passes(getFacts(it), f, o)) : items)

// ── facts ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const rollNum = r => (/^\d+$/.test(String(r || '')) ? Number(r) : null)

// a scanned sheet row (MissionSainikOmrScan) → facts. student: the matched student or null. sc: scoreSheet result or null.
export function scanFacts(r, student, sc, { total = 0, maxBy = {}, flags = {} } = {}) {
  const multi = r.answers.filter(a => a === '*').length, blank = r.answers.filter(a => !a).length
  const subjectPct = {}; if (sc) for (const s of sc.sections) if (maxBy[s.label]) subjectPct[s.label] = Math.round((Math.max(0, s.marks) / maxBy[s.label]) * 1000) / 10
  const max = Object.values(maxBy).reduce((a, b) => a + b, 0)
  return {
    text: [r.name, r.roll, r.label, student?.name, student?.gcc, student?.batch].filter(Boolean).join(' ').toLowerCase(),
    roll: rollNum(r.roll), section: r.section || '', test: r.test ? Number(r.test) : null, batch: student?.batch || '', matched: !!student,
    score: sc ? sc.score : null, pct: sc && max ? Math.round((Math.max(0, sc.score) / max) * 1000) / 10 : null, multi, blank, flipped: !!r.flipped,
    review: !student || multi > 0 || (r.faint || []).length > 0 || !!flags.nameDiff || !!flags.dup, subjectPct,
  }
}

// a checker row { who, result } → facts. meta: what the scan said about this roll ({ section, test, name }) if it was scanned.
export function checkedFacts(row, student, meta, { maxBy = {} } = {}) {
  const res = row.result
  const subjectPct = {}; for (const s of res.sections) if (maxBy[s.label]) subjectPct[s.label] = Math.round((Math.max(0, s.marks) / maxBy[s.label]) * 1000) / 10
  const max = Object.values(maxBy).reduce((a, b) => a + b, 0)
  return {
    text: [row.who, student?.name, student?.gcc, student?.batch, meta?.name].filter(Boolean).join(' ').toLowerCase(),
    roll: student ? rollNum(rollFromGcc(student.gcc).roll) : rollNum(row.who), section: meta?.section || '', test: meta?.test ? Number(meta.test) : null,
    batch: student?.batch || '', matched: !!student, score: res.score, pct: max ? Math.round((Math.max(0, res.score) / max) * 1000) / 10 : null,
    multi: res.multi || 0, blank: res.blank, flipped: !!meta?.flipped, review: !student || (res.multi || 0) > 0 || (meta?.faint || 0) > 0, subjectPct,
  }
}
