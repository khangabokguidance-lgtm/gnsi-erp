// missionSainikSimilar.js — spot questions that are the same question reworded (exact copies are already refused elsewhere).
// A question is "near" an existing one when
//   • its wording is almost the same (85 % or more), or
//   • it has the same options and the same correct answer, and the wording overlaps enough to be the same idea
//     (30 % when the options are words; 50 % when they are only numbers, because many different sums share the same four numbers).
// This is a warning for a person to judge, never a silent block: two different sums can look alike.

const tokens = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}+\-*/=<>.%]+/gu, ' ').trim().split(/\s+/).filter(Boolean)
const jaccard = (a, b) => { const A = new Set(a), B = new Set(b); if (!A.size && !B.size) return 1; let n = 0; for (const x of A) if (B.has(x)) n++; return n / (A.size + B.size - n) }
const grams = t => [...t, ...t.slice(1).map((w, i) => t[i] + ' ' + w)]   // words and neighbouring pairs, so word ORDER and numbers matter a little
const opt = (q, k) => String(q?.['option_' + k.toLowerCase()] ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
const OPTS = ['a', 'b', 'c', 'd']
const numeric = s => /^[\d\s.,/%+\-×x÷*=]+$/.test(s)

const GR = new WeakMap()   // words of each question, worked out once (a scan compares every pair)
const gramsOf = q => { if (!q || typeof q !== 'object') return grams(tokens(q)); let g = GR.get(q); if (!g) { g = grams(tokens(q.question)); GR.set(q, g) } return g }
export const stemSimilarity = (a, b) => jaccard(gramsOf(a), gramsOf(b))

export function nearDuplicate(a, b) {
  const qs = stemSimilarity(a, b)
  const oa = OPTS.map(k => opt(a, k)), ob = OPTS.map(k => opt(b, k))
  const full = !oa.some(x => !x) && !ob.some(x => !x)
  const os = full ? jaccard(oa, ob) : 0
  // The same instruction ("Find the odd one out of the following words") with different options is a different question.
  if (qs >= 0.85 && (!full || os >= 0.5)) return { near: true, why: 'almost the same wording', score: qs }
  if (!full) return { near: false, score: qs }
  const ansA = opt(a, String(a?.answer || 'A')), ansB = opt(b, String(b?.answer || 'A'))
  if (os >= 0.75 && ansA && ansA === ansB && qs >= (oa.every(numeric) ? 0.5 : 0.3)) return { near: true, why: 'same options and answer, similar wording', score: qs }
  return { near: false, score: qs }
}

// For each new question, the first existing question it is near (skipping exact copies of the same text, which are handled separately).
export function findNear(newList, existing, same = (a, b) => String(a?.question || '').trim() === String(b?.question || '').trim()) {
  const out = []
  for (const q of newList) {
    const hit = (existing || []).find(e => !same(q, e) && nearDuplicate(q, e).near)
    if (hit) out.push({ q, like: hit, ...nearDuplicate(q, hit) })
  }
  return out
}

// The duplicate detector for one subject of one test (Practice Maker): every pair of questions that is the same question —
// an exact copy (same key) or a reworded one (nearDuplicate) — among `list`, and between `list` and `pool` (other tests, the Pre Mock paper).
// key: the exact-copy key (dupKey). Returns pairs, worst first: { kind: 'exact' | 'near', a, b, score, why }.
export function scanDuplicates(list, pool = [], key = q => String(q?.question || '').toLowerCase().replace(/\s+/g, ' ').trim()) {
  const out = []
  const K = new Map(), k = q => { let v = K.get(q); if (v === undefined) { v = key(q); K.set(q, v) } return v }
  const check = (a, b) => {
    if (!String(a?.question || '').trim() || !String(b?.question || '').trim()) return
    if (k(a) === k(b)) return out.push({ kind: 'exact', a, b, score: 1, why: 'exact copy' })
    const r = nearDuplicate(a, b)
    if (r.near) out.push({ kind: 'near', a, b, score: r.score, why: r.why })
  }
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) check(list[i], list[j])
  for (const a of list) for (const b of pool) if (a !== b && (a.id == null || a.id !== b.id)) check(a, b)
  return out.sort((x, y) => (x.kind === y.kind ? y.score - x.score : x.kind === 'exact' ? -1 : 1))
}
