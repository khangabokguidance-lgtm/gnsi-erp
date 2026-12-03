// pyqMatch.js — how closely does a question match a previous-year question (PYQ)? (pure, unit-tested)
// Each question is reduced to its meaningful words and numbers; words that are rare among the PYQs weigh more, and the score is the cosine similarity
// (0–100) with the best PYQ. “Most matching” = the questions most like what the exam really asks.
const STOP = new Set('the a an of is are was were be been in to and or what which if by for on as at with from that this it its has have had who whom how many much following given find value correct option options none these those than then there their they them can will would should could do does did not no yes into out up'.split(' '))

export const tokens = text => {
  const out = new Set()
  for (const m of String(text || '').toLowerCase().matchAll(/[\p{L}\p{N}]+(?:\.\d+)?/gu)) {
    const t = m[0]
    if (STOP.has(t)) continue
    if (t.length === 1 && !/\d/.test(t)) continue
    out.add(t)
  }
  return out
}
export const questionText = q => [q.question, q.passage, q.option_a, q.option_b, q.option_c, q.option_d].filter(Boolean).join(' ')

// docs: [{ id, text, ...anything }] → the index
export function buildPyqIndex(docs) {
  const sets = docs.map(d => tokens(d.text)), df = new Map(), inv = new Map()
  sets.forEach((s, i) => s.forEach(t => { df.set(t, (df.get(t) || 0) + 1); if (!inv.has(t)) inv.set(t, []); inv.get(t).push(i) }))
  const N = Math.max(1, docs.length), idf = t => Math.log(1 + N / (df.get(t) || 1))
  const norm = sets.map(s => Math.sqrt([...s].reduce((a, t) => a + idf(t) ** 2, 0)) || 1)
  return { docs, sets, inv, idf, norm }
}

// → { score 0–100, doc } for the best PYQ, or { score: 0, doc: null }
export function bestMatch(text, index) {
  const q = tokens(text); if (!q.size || !index) return { score: 0, doc: null }
  const dot = new Map()
  let qn = 0
  for (const t of q) {
    const w = index.idf(t) ** 2; qn += w
    for (const i of index.inv.get(t) || []) dot.set(i, (dot.get(i) || 0) + w)
  }
  qn = Math.sqrt(qn) || 1
  let best = -1, bi = -1
  for (const [i, v] of dot) { const c = v / (qn * index.norm[i]); if (c > best) { best = c; bi = i } }
  return bi < 0 ? { score: 0, doc: null } : { score: Math.round(best * 100), doc: index.docs[bi] }
}

export const band = score => (score >= 60 ? 'strong' : score >= 35 ? 'close' : 'none')

// questions → [{ q, i (upload order), score, ref, band }] — the input order is kept; use pickBest to choose
export function rankByPyq(list, index) {
  return list.map((q, i) => { const m = bestMatch(questionText(q), index); return { q, i, score: m.score, ref: m.doc?.ref || '', band: band(m.score) } })
}
// the ids (upload order numbers) of the `n` best matches; ties keep the upload order
export const pickBest = (items, n) => new Set([...items].sort((a, b) => b.score - a.score || a.i - b.i).slice(0, Math.max(0, n)).map(x => x.i))
export const pickFirst = (items, n) => new Set(items.slice(0, Math.max(0, n)).map(x => x.i))
