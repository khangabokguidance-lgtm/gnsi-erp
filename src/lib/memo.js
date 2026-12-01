// memo.js — remember the answer of a pure text helper (same input → same output) so screens that re-check thousands of
// names and chapter titles on every render do it once. The cache is dropped when it grows past `max` entries.
export function memo1(fn, max = 20000) {
  let cache = new Map()
  return x => {
    const k = typeof x === 'string' ? x : String(x ?? '')
    let v = cache.get(k)
    if (v === undefined && !cache.has(k)) {
      v = fn(x)
      if (cache.size >= max) cache = new Map()
      cache.set(k, v)
    }
    return v
  }
}
export function memo2(fn, max = 50000) {
  let cache = new Map()
  return (a, b) => {
    const k = String(a ?? '') + '\u0001' + String(b ?? '')
    let v = cache.get(k)
    if (v === undefined && !cache.has(k)) {
      v = fn(a, b)
      if (cache.size >= max) cache = new Map()
      cache.set(k, v)
    }
    return v
  }
}
