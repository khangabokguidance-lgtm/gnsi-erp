// omrKeyFix.js — correct one answer of the key after the papers are checked ("answer-key challenge") and see what it does to the marks (pure).
// A fix: { q: 12, to: 'C' | 'AB' (either) | '*' (bonus — everyone gets it) }.
import { parseKey, scoreSheet } from './omrCheck.js'

export const FIX_RE = /^(?:\*|[ABCD]{1,4})$/

// → { ok, error, key (new array), text (new key text) }
export function applyKeyFix(key, fix, total) {
  const q = Number(fix?.q), to = String(fix?.to || '').toUpperCase().replace(/[^ABCD*]/g, '')
  if (!Number.isInteger(q) || q < 1 || q > total) return { ok: false, error: `Question must be from 1 to ${total}.` }
  if (!FIX_RE.test(to)) return { ok: false, error: 'Answer must be A, B, C or D (AB = either one is right, * = bonus for everyone).' }
  const next = Array.from({ length: total }, (_, i) => (key || [])[i] || '')
  const from = next[q - 1]
  next[q - 1] = [...new Set(to)].sort().join('') === '*' ? '*' : [...new Set(to)].sort().join('')
  return { ok: true, key: next, from, to: next[q - 1], q }
}

// What the new key does to the checked sheets: who gains, who loses, who is unchanged.
export function fixImpact(rows, oldKey, newKey, sections, marks) {
  let up = 0, down = 0, same = 0, gain = 0, loss = 0
  for (const r of rows || []) {
    const a = scoreSheet(r.resp, oldKey, sections, marks).score, b = scoreSheet(r.resp, newKey, sections, marks).score
    if (b > a) { up++; gain += b - a } else if (b < a) { down++; loss += a - b } else same++
  }
  const r2 = n => Math.round(n * 100) / 100
  return { up, down, same, gain: r2(gain), loss: r2(loss), total: (rows || []).length }
}

export const fixText = f => `Q${f.q}: ${f.from || '—'} → ${f.to === '*' ? 'bonus (everyone)' : f.to.length > 1 ? `${f.to} (either)` : f.to}`
export { parseKey }
