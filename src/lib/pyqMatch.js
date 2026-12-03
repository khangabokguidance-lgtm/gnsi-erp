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
// the words plus every pair of neighbouring words ("greatest 8", "8 digit"): the same wording in the same order is a closer match than the same words scattered
export const phraseTokens = text => {
  const words = []
  for (const m of String(text || '').toLowerCase().matchAll(/[\p{L}\p{N}]+(?:\.\d+)?/gu)) { const t = m[0]; if (STOP.has(t) || (t.length === 1 && !/\d/.test(t))) continue; words.push(t) }
  return new Set([...words, ...words.slice(1).map((w, i) => `${words[i]} ${w}`)])
}
export const questionText = q => [q.question, q.passage, q.option_a, q.option_b, q.option_c, q.option_d].filter(Boolean).join(' ')

// docs: [{ id, text, ...anything }] → the index
export function buildPyqIndex(docs) {
  const sets = docs.map(d => phraseTokens(d.text)), df = new Map(), inv = new Map()
  sets.forEach((s, i) => s.forEach(t => { df.set(t, (df.get(t) || 0) + 1); if (!inv.has(t)) inv.set(t, []); inv.get(t).push(i) }))
  const N = Math.max(1, docs.length), idf = t => Math.log(1 + N / (df.get(t) || 1))
  const norm = sets.map(s => Math.sqrt([...s].reduce((a, t) => a + idf(t) ** 2, 0)) || 1)
  return { docs, sets, inv, idf, norm }
}

// → { score 0–100, doc } for the best PYQ, or { score: 0, doc: null }
export function bestMatch(text, index, { sid = '' } = {}) {
  const q = phraseTokens(text); if (!q.size || !index) return { score: 0, doc: null }
  const dot = new Map()
  let qn = 0
  for (const t of q) {
    const w = index.idf(t) ** 2; qn += w
    for (const i of index.inv.get(t) || []) { if (sid && index.docs[i].sid && index.docs[i].sid !== sid) continue; dot.set(i, (dot.get(i) || 0) + w) }   // only PYQs of the same subject can match
  }
  qn = Math.sqrt(qn) || 1
  let best = -1, bi = -1
  for (const [i, v] of dot) { const c = v / (qn * index.norm[i]); if (c > best) { best = c; bi = i } }
  return bi < 0 ? { score: 0, doc: null } : { score: Math.round(best * 100), doc: index.docs[bi] }
}

export const band = score => (score >= 60 ? 'strong' : score >= 35 ? 'close' : 'none')

// How trustworthy a question is as it stands (0–20): a valid answer, an explanation, all four options, a topic, and the planned chapter.
export function qualityOf(q, { chapters = [] } = {}) {
  let n = 0; const why = []
  if (/^[ABCD]$/.test(q.answer || '')) n += 8; else why.push('no answer')
  if (String(q.explanation || '').trim().length >= 8) n += 4; else why.push('no explanation')
  if (['a', 'b', 'c', 'd'].every(k => String(q['option_' + k] || '').trim())) n += 4; else why.push('options missing')
  if (String(q.topic || '').trim()) n += 2
  if (chapters.length && String(q.topic || '').trim() && chapters.some(c => String(c).trim().toLowerCase() === String(q.topic).trim().toLowerCase())) n += 2
  return { points: n, why }
}

// questions → [{ q, i (upload order), score (PYQ match), quality, accuracy (0–100), ref, band, why }]; accuracy = 80 % PYQ match + the quality points
export function rankByPyq(list, index, { sid = '', chapters = [] } = {}) {
  return list.map((q, i) => {
    const m = bestMatch(questionText(q), index, { sid }), ql = qualityOf(q, { chapters })
    return { q, i, score: m.score, quality: ql.points, why: ql.why, accuracy: Math.round(m.score * 0.8 + ql.points), ref: m.doc?.ref || '', band: band(m.score) }
  })
}
// the upload numbers of the `n` most accurate questions; ties keep the upload order
export const pickBest = (items, n) => new Set([...items].sort((a, b) => b.accuracy - a.accuracy || b.score - a.score || a.i - b.i).slice(0, Math.max(0, n)).map(x => x.i))
