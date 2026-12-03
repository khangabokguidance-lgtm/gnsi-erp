// previewTools.js — helpers for the upload preview (the file's questions as they will print): summary, filters, search, answer key, in-file
// duplicates, plain text. Pure and unit-tested. An item is { n, c, why, dup }: n = the number it will get, c = the card, why = what is missing, dup = another item with the same question.
const nrm = t => String(t || '').toLowerCase().replace(/<[^>]*>/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const hasFig = c => !!(c.image || /\[\[img:|⟦IMG/.test([c.question, c.a, c.b, c.c, c.d].join(' ')))

// items from cards: number them from startNo, mark what is missing (missing(c) → array) and the questions typed twice in the same file
export function buildItems(cards, startNo = 1, missing = () => []) {
  const first = new Map()
  return (cards || []).map((c, i) => {
    const k = nrm(c.question) + '|' + ['a', 'b', 'c', 'd'].map(x => nrm(c[x])).join('|')
    const dup = first.has(k) ? first.get(k) : 0
    if (!first.has(k)) first.set(k, startNo + i)
    return { n: startNo + i, c, why: missing(c) || [], dup }   // dup = the number of the first copy (0 when it is not a copy)
  })
}

export function previewStats(items) {
  const s = { total: items.length, answered: 0, noAnswer: 0, figures: 0, passages: 0, problems: 0, dups: 0, levels: { Easy: 0, Medium: 0, Hard: 0 }, withExp: 0 }
  items.forEach(({ c, why, dup }) => {
    if (c.ans) s.answered++; else s.noAnswer++
    if (hasFig(c)) s.figures++
    if (String(c.passage || '').trim()) s.passages++
    if (why.length) s.problems++
    if (dup) s.dups++
    if (s.levels[c.level] != null) s.levels[c.level]++
    if (String(c.exp || '').trim()) s.withExp++
  })
  return s
}

export const MODES = [['all', 'All'], ['problems', 'Problems'], ['noans', 'No answer'], ['fig', 'Figures'], ['dup', 'Duplicates']]
export function filterItems(items, { mode = 'all', q = '' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter(({ c, why, dup }) => (mode === 'all' || (mode === 'problems' && why.length) || (mode === 'noans' && !c.ans) || (mode === 'fig' && hasFig(c)) || (mode === 'dup' && dup))
    && (!words.length || words.every(w => [c.question, c.a, c.b, c.c, c.d, c.topic, c.exp, c.passage].join(' ').toLowerCase().includes(w))))
}

// "1-B  2-C  3-?" in numbered order, for checking against the teacher's own key
export const answerKeyLine = items => items.map(({ n, c }) => `${n}-${c.ans || '?'}`).join('  ')

// the next item after `from` (a number) that has a problem, wrapping round; null when there is none
export function nextProblem(items, from = 0) {
  const bad = items.filter(x => x.why.length || x.dup)
  return bad.find(x => x.n > from) || bad[0] || null
}

export function plainText(items, { showAns = true } = {}) {
  return items.map(({ n, c }) => [`${n}. ${String(c.question || '').trim()}`, ...['a', 'b', 'c', 'd'].map(k => `(${k.toUpperCase()}) ${String(c[k] || '').trim()}`),
    showAns && c.ans ? `Answer: ${c.ans}` : '', showAns && String(c.exp || '').trim() ? `Explanation: ${String(c.exp).trim()}` : ''].filter(Boolean).join('\n')).join('\n\n')
}
