// core.js — shared helpers for the Reasoning Builder. All questions are generated here; nothing is copied from a book.
export function rng(seed) {
  let a = seed >>> 0
  const next = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1))
  const pick = list => list[int(0, list.length - 1)]
  const shuffle = list => { const x = [...list]; for (let i = x.length - 1; i > 0; i--) { const j = int(0, i); [x[i], x[j]] = [x[j], x[i]] } return x }
  return { next, int, pick, shuffle, sample: (list, n) => shuffle(list).slice(0, n) }
}

// Shuffle the right answer among three wrong ones. Returns null (try again) unless four different options exist.
export function choose(r, right, wrong, key = String) {
  const seen = new Set([key(right)]), others = []
  for (const w of wrong) { if (w === null || w === undefined || seen.has(key(w))) continue; seen.add(key(w)); others.push(w); if (others.length === 3) break }
  if (others.length < 3) return null
  const options = r.shuffle([right, ...others])
  return { options, answer: options.indexOf(right) }
}
export const q = (r, question, right, wrong, explanation, extra = {}) => {
  const c = choose(r, String(right), wrong.map(String))
  return c && { question, ...c, explanation, ...extra }
}
export const near = (r, n, min = 0) => r.shuffle([n + 1, n - 1, n + 2, n - 2, n + 3, n + 5, n - 3, n + 10, n - 5]).filter(x => x >= min)
