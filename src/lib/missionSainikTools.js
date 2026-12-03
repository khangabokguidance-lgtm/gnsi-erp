// missionSainikTools.js — the Computer desk's power tools (pure, unit-tested): intake register, bulk answer key, find & replace.

// ── Intake register: where each handwritten / emailed paper from a setter stands ──
export const INTAKE_STATES = [
  ['', 'Not received'], ['received', 'Received'], ['typing', 'Typing'], ['typed', 'Typed'], ['query', 'Sent back to setter'], ['cleared', 'Cleared by setter'],
]
export const intakeKey = (test_no, section) => test_no + '|' + section
export function readIntake(raw) { try { const o = typeof raw === 'string' ? JSON.parse(raw) : raw; return o && typeof o === 'object' && !Array.isArray(o) ? o : {} } catch { return {} } }
export function setIntake(map, key, patch) {
  const next = { ...map, [key]: { ...(map[key] || {}), ...patch } }
  const e = next[key]; if (!e.s && !e.on && !e.n) delete next[key]
  return next
}
export const intakeCounts = (map, keys) => { const c = {}; for (const k of keys) { const s = map[k]?.s || ''; c[s] = (c[s] || 0) + 1 } return c }

// ── Bulk answer key ──
// "1-B 2-C 3.A 4(D)" or a plain run "B C D A …" / "BCDA…" (question 1, 2, 3 …). → { key: {1:'B',…}, count, repeated: [n…] }
export function parseKey(text) {
  const t = String(text || ''), key = {}, repeated = []
  let found = 0
  for (const m of t.matchAll(/(\d+)\s*[-–.):=]?\s*\(?\s*([A-Da-d])\s*\)?(?![a-z])/g)) {
    const n = Number(m[1]), a = m[2].toUpperCase(); found++
    if (key[n] && key[n] !== a) repeated.push(n); key[n] = a
  }
  if (!found) {   // a plain run of letters
    const letters = (t.match(/\b[A-Da-d]\b|(?<![A-Za-z])[A-Da-d]{4,}(?![A-Za-z])/g) || []).join('').replace(/[^A-Da-d]/g, '').toUpperCase().split('')
    letters.forEach((a, i) => { key[i + 1] = a })
  }
  return { key, count: Object.keys(key).length, repeated }
}
// questions in paper order → what each would become.
export function planKey(questions, key) {
  const rows = questions.map((q, i) => { const no = i + 1, to = key[no] || '', from = String(q.answer || '').toUpperCase(); return { q, no, from, to, changed: !!to && to !== from, missing: !to } })
  const beyond = Object.keys(key).map(Number).filter(n => n > questions.length)
  return { rows, changed: rows.filter(r => r.changed).length, missing: rows.filter(r => r.missing).length, same: rows.filter(r => r.to && !r.changed).length, beyond }
}

// ── Find & replace ──
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function replaceText(text, find, repl, { caseSensitive = false, wholeWord = false } = {}) {
  if (!find) return { text: String(text ?? ''), n: 0 }
  const re = new RegExp((wholeWord ? '(?<![\\p{L}\\p{N}_])' : '') + esc(find) + (wholeWord ? '(?![\\p{L}\\p{N}_])' : ''), 'gu' + (caseSensitive ? '' : 'i'))
  let n = 0; const out = String(text ?? '').replace(re, () => { n++; return repl })
  return { text: out, n }
}
export const REPLACE_FIELDS = [['question', 'Question'], ['option_a', 'Option A'], ['option_b', 'Option B'], ['option_c', 'Option C'], ['option_d', 'Option D'], ['explanation', 'Explanation'], ['topic', 'Topic']]
const IMG = /\[\[img:[^\]]*\]\]/g
// Picture data inside an option is never touched: only the words around it.
export function planReplace(questions, find, repl, { fields = REPLACE_FIELDS.map(f => f[0]), locked = () => false, ...o } = {}) {
  const hits = []; let skippedLocked = 0, total = 0
  for (const q of questions) {
    const patch = {}; let n = 0
    for (const f of fields) {
      const v = q[f]; if (typeof v !== 'string' || !v) continue
      const pics = v.match(IMG) || [], bare = v.replace(IMG, '\u0000'), r = replaceText(bare, find, repl, o)
      // eslint-disable-next-line no-control-regex -- NUL marks where a picture goes
      if (r.n) { let i = 0; patch[f] = r.text.replace(/\u0000/g, () => pics[i++] || ''); n += r.n }
    }
    if (!n) continue
    if (locked(q)) { skippedLocked++; continue }
    hits.push({ q, patch, n }); total += n
  }
  return { hits, total, skippedLocked }
}
