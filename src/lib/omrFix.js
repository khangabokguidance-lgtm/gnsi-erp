// omrFix.js — help for correcting scanned OMR sheets (pure): who is this sheet, and what still needs a person's eye?
import { rollFromGcc } from './omrSheet.js'
import { nameMatchesSheet } from './omrMarks.js'

const words = s => String(s ?? '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(w => w.length >= 3)
const key = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '')

// "73?2" fits roll "7312" (a ? is a bubble that could not be read)
export const rollFits = (pattern, roll) => /^\d{4}$/.test(roll) && /^[\d?]{4}$/.test(pattern) && [...pattern].every((c, i) => c === '?' || c === roll[i])

// Students this sheet could belong to, best first. A roll with unread digits is matched as a pattern; the name written on the sheet is matched
// to the register's names. A student who fits both comes first. → [{ s, roll, why }]
export function suggestStudents(roster, { roll = '', name = '' } = {}, limit = 5) {
  const out = [], pat = /^[\d?]{4}$/.test(roll) && (roll.match(/\d/g) || []).length >= 2 ? roll : ''
  for (const s of roster || []) {
    const r = rollFromGcc(s.gcc); if (!r.ok) continue
    const byRoll = pat ? rollFits(pat, r.roll) : false
    const byName = name ? nameMatchesSheet(name, s.name) === true : false
    const share = byName ? words(name).filter(w => new Set(words(s.name)).has(w)).length : 0   // whole words in common: the better name match
    if (byRoll && byName) out.push({ s, roll: r.roll, why: 'roll and name', rank: 0, share })
    else if (byName) out.push({ s, roll: r.roll, why: 'name', rank: 2, share })
    else if (byRoll) out.push({ s, roll: r.roll, why: 'roll', rank: 1, share })
  }
  // a roll pattern that fits a crowd tells little; a name that fits a crowd likewise: keep the best few
  return out.sort((a, b) => a.rank - b.rank || b.share - a.share || String(a.s.name).localeCompare(b.s.name)).slice(0, limit)
}

// Type-ahead: the register by part of a name, a GCC number or a roll.
export function searchRoster(roster, q, limit = 8) {
  const k = key(q), d = String(q || '').replace(/\D/g, '')
  if (!k) return []
  const out = []
  for (const s of roster || []) {
    const r = rollFromGcc(s.gcc)
    if (key(s.name).includes(k) || (d.length >= 2 && (String(s.gcc || '').replace(/\D/g, '').includes(d) || (r.ok && r.roll === d.padStart(4, '0'))))) out.push(s)
    if (out.length >= limit) break
  }
  return out
}

// Why a sheet still needs a person's eye (empty = nothing to check). ctx: { student, dup, nameDiff, wrongTest }
export function attentionOf(r, ctx = {}) {
  if (!r) return []
  if (!r.ok) return ['could not be read']
  if (r.confirmed) return []                 // the person looked at it and pressed OK
  const why = []
  if (r.manual) why.push('typed by hand')
  if (/[?]/.test(r.roll || '') || !/^\d{4}$/.test(r.roll || '')) why.push('roll not fully read')
  else if (!ctx.student) why.push('no student with this roll')
  if (ctx.dup) why.push('duplicate roll')
  if (ctx.nameDiff) why.push('name differs')
  if (ctx.wrongTest) why.push('other test')
  if ((r.faint || []).length) why.push(`${r.faint.length} faint mark${r.faint.length === 1 ? '' : 's'}`)
  if (r.fitError > 0.25) why.push('page not flat')
  return why
}

// Sheets sent to the checker are lines like  "NAME [0732]: ABCD…"  or  "0732: ABCD…". Sending the same student again replaces the earlier line instead of adding a second one
// (a second sheet for one student would be refused when the marks are saved).
const keyOfLine = l => { const m = /\[(\d{4})\]\s*:/.exec(l) || /^\s*(\d{4})\s*:/.exec(l); return m ? m[1] : String(l).split(':')[0].trim().toLowerCase() }
export function mergeSheetLines(oldText, newText) {
  const fresh = String(newText || '').split('\n').map(l => l.trim()).filter(Boolean)
  const keys = new Set(fresh.map(keyOfLine))
  const kept = String(oldText || '').split('\n').map(l => l.trim()).filter(l => l && !keys.has(keyOfLine(l)))
  return [...kept, ...fresh].join('\n')
}

// Unmatched sheets that can safely be matched by name: the best suggestion fits roll AND name, or the name alone with two or more whole words in common and no rival;
// one student is never given to two sheets. rows: scanned rows · studentOf(row) → the student already matched, or null.
export function autoMatches(rows, roster, { studentOf, minShare = 2 } = {}) {
  const taken = new Set((rows || []).map(r => (r.ok ? studentOf(r) : null)).filter(Boolean).map(s => String(s.id))), out = []
  for (const r of rows || []) {
    if (!r.ok || studentOf(r)) continue
    const sg = suggestStudents(roster, { roll: r.roll, name: r.name }, 3), top = sg[0]
    if (!top) continue
    const rival = sg[1] && sg[1].rank === top.rank && sg[1].share >= top.share
    const good = !rival && (top.why === 'roll and name' || (top.why === 'name' && top.share >= minShare))
    if (!good || taken.has(String(top.s.id))) continue
    taken.add(String(top.s.id)); out.push({ id: r.id, roll: top.roll, student: top.s })
  }
  return out
}

// A sheet scanned again (a corrected or re-filled OMR) replaces the earlier one instead of being added twice:
// fresh rows go in place of an older row with the same 4-digit roll number, or of the row asked for (replaceId).
// Rows that could not be read, or whose roll is unclear, are simply added. Returns { rows, replaced }.
export function mergeScanRows(old = [], fresh = [], { replaceId = null } = {}) {
  const rows = [...old]; let replaced = 0
  fresh.forEach((r, i) => {
    let at = -1
    if (replaceId && i === 0) at = rows.findIndex(x => x.id === replaceId)
    if (at < 0 && r.ok && /^\d{4}$/.test(String(r.roll || ''))) at = rows.findIndex(x => x.ok && x.roll === r.roll)
    if (at >= 0) { rows[at] = r; replaced++ } else rows.push(r)
  })
  return { rows, replaced }
}

// ── OMR test folders ──
// A scanned sheet as kept in a test's folder: no canvas data, the picture as a storage path.
export function keepSheet(r, picPath = '') {
  return {
    id: r.id, label: r.label || '', roll: r.roll || '', name: r.name || '', test: r.test || '', section: r.section || '',
    answers: r.answers || [], faint: r.faint || [], flipped: !!r.flipped, manual: !!r.manual, confirmed: !!r.confirmed, pic: picPath || r.pic || '',
  }
}
// The read sheets that go in the folder of the open test: every sheet read OK. A sheet whose test bubble was misread
// (or left blank) still belongs to the test it was scanned for — leaving it out kept the folder's count from updating after a rescan.
export const sheetsForTest = rows => (rows || []).filter(r => r && r.ok)
