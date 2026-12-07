// vennText.js — reads a Venn option written as text and says which preset picture (see vennSvg.js) it stands for.
// Two spellings are understood, e.g. what the question bank holds today:
//   words:     "(Three concentric circles)", "(Two separate circles inside one large circle)"
//   text-art:  "( ( ( O ) ) )"   — each ( … ) pair is one circle; "O" is only filler; pairs inside pairs are circles inside circles.
// Words win when both are present (they can say "overlapping", which the art cannot). Returns a preset id or null.

const RULES = [   // most specific first
  [/two\b.*\boverlapping\b.*\binside\b/, 'ov_in'],
  [/\boverlapping\b.*\b(one|1)\s+(separate|apart|outside)|\b(one|1)\s+(separate|apart|outside)\b.*\boverlapping\b/, 'ov2_sep'],
  [/\binside\b.*\boverlapping\b|\boverlapping\b.*\binside\b/, 'in_ov'],
  [/\btwo\b.*\b(separate|disjoint|distinct)\b.*\b(inside|within|in)\b.*\b(a|one|the)\b.*\b(large|big|third)?\s*circle/, 'two_in_one'],
  [/\b(one|1)\b.*\b(inside|within)\b.*\b(another|other)\b.*\b(one|1)\s+(separate|apart|outside)|\b(inside|within)\b.*\b(one|1)\s+(separate|apart|outside)/, 'in_sep'],
  [/\b(three|3)\b.*\b(concentric|nested)\b|\bone\b.*\bin\b.*\bone\b.*\bin\b.*\bone\b/, 'nest3'],
  [/\b(in a row|in a line|chain|linked)\b/, 'chain3'],
  [/\b(three|3)\b.*\b(overlapping|intersecting)\b/, 'ov3'],
  [/\b(three|3)\b.*\b(separate|disjoint|distinct)\b/, 'sep3'],
  [/\b(two|2)\b.*\b(overlapping|intersecting)\b/, 'ov2'],
  [/\b(two|2)\b.*\b(separate|disjoint|distinct)\b/, 'sep2'],
  [/\b(two|2)\b.*\bconcentric\b|\bone\b.*\b(inside|within)\b.*\b(another|other)\b/, 'in2'],
]

export function fromWords(text) {
  const t = String(text || '').toLowerCase().replace(/[^a-z0-9, ]+/g, ' ').replace(/\s+/g, ' ')
  for (const [re, id] of RULES) if (re.test(t)) return id
  return null
}

// "( O ) ( ( O ) )" → forest of circles; null when the text is not text-art (letters other than the filler O, unbalanced brackets).
function artForest(text) {
  const art = String(text || '').replace(/\([^()]*[A-Za-z]{3,}[^()]*\)/g, ' ')   // a trailing "(Three concentric circles)" is words, not art
  if (!/[()]/.test(art) || /[^()Oo0\s]/.test(art)) return null
  const roots = [], stack = []
  for (const ch of art) {
    if (ch === '(') { const n = { kids: [] }; (stack.length ? stack[stack.length - 1].kids : roots).push(n); stack.push(n) }
    else if (ch === ')') { if (!stack.length) return null; stack.pop() }
  }
  return stack.length ? null : roots
}
const count = n => 1 + n.kids.reduce((s, k) => s + count(k), 0)
const depth = n => 1 + Math.max(0, ...n.kids.map(depth))

export function fromArt(text) {
  const roots = artForest(text)
  if (!roots || !roots.length) return null
  const total = roots.reduce((s, r) => s + count(r), 0)
  if (total === 2) return roots.length === 2 ? 'sep2' : 'in2'
  if (total !== 3) return null
  if (roots.length === 3) return 'sep3'
  if (roots.length === 2) return 'in_sep'                       // a pair holding one circle + a lone circle
  return roots[0].kids.length === 2 ? 'two_in_one' : depth(roots[0]) === 3 ? 'nest3' : null
}

export function vennPresetFromText(text) {
  return fromWords(text) || fromArt(text)
}
