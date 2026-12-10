// optionLabels.js — options numbered (1) (2) (3) (4) or (i) (ii) (iii) (iv), as in the NTA AISSEE papers, are rewritten as (A) (B) (C) (D)
// before the question parsers run, and that question's "Ans: 2" / "Ans: (ii)" becomes "Ans: B". Pure and idempotent.
//
// A run of option labels is converted only when it is a complete 1→4 (or i→iv) sequence, so numbered questions and numbered
// statements are left alone:
//   • the run must follow a question line (not an answer / explanation line, not lettered options);
//   • bare labels ("1." "2)") also need no lettered options straight after the run — "1. … 4. …" followed by (A)…(D) are statements.
const LBL = '(?:iv|i{1,3}|[1-4])'
const VAL = { 1: 1, 2: 2, 3: 3, 4: 4, i: 1, ii: 2, iii: 3, iv: 4 }
const LETTER = 'ABCD'
const PAREN = new RegExp(`^\\(\\s*(${LBL})\\s*\\)\\s*(.*)$`, 'i')
const BARE = new RegExp(`^(${LBL})\\s*[.)]\\s+(\\S.*)$`, 'i')
const INLINE = new RegExp(`(?:^|\\s)\\(\\s*(${LBL})\\s*\\)\\s*`, 'gi')
const LETTER_OPT = /^\(?[A-Da-d]\s*[.):]/
const LETTER_INLINE = /(?:^|\s)\(?[A-Da-d]\s*[.)]\s+\S.*\s\(?[B-Db-d]\s*[.)]\s+\S/
const NOTE = /^(?:ans(?:wer)?|correct|exp(?:lanation)?|solution|topic|level|difficulty|passage|end\s*passage)\b/i
const ANS = new RegExp(`^((?:ans(?:wer)?|correct(?:\\s*answer)?)\\s*[:\\-–—.=]*\\s*(?:option\\s*)?)\\(?\\s*(${LBL})\\s*\\)?(?![\\d.]*\\d)(?=[\\s.)]|$)\\.?(.*)$`, 'i')

const kindOf = l => (/^\d$/.test(l) ? 'n' : 'r')

// The option labels a line starts with: [{ v, kind, text, bare }] or null.
function segments(ln) {
  const hits = []; let m
  INLINE.lastIndex = 0
  while ((m = INLINE.exec(ln))) hits.push({ l: m[1].toLowerCase(), at: m.index, from: INLINE.lastIndex })
  if (hits.length >= 2 && hits[0].at === 0) {
    const segs = hits.map((h, i) => ({ v: VAL[h.l], kind: kindOf(h.l), text: ln.slice(h.from, i + 1 < hits.length ? hits[i + 1].at : ln.length).trim(), bare: false }))
    if (segs.every((s, i) => !i || (s.v === segs[i - 1].v + 1 && s.kind === segs[0].kind))) return segs
  }
  if ((m = PAREN.exec(ln))) return [{ v: VAL[m[1].toLowerCase()], kind: kindOf(m[1].toLowerCase()), text: m[2].trim(), bare: false }]
  if ((m = BARE.exec(ln)) && !LETTER_INLINE.test(ln)) return [{ v: VAL[m[1].toLowerCase()], kind: kindOf(m[1].toLowerCase()), text: m[2].trim(), bare: true }]
  return null
}

export function normalizeOptionLabels(text) {
  const src = String(text ?? '')
  if (!/\(\s*(?:iv|i{1,3}|[1-4])\s*\)|^\s*(?:iv|i{1,3}|[1-4])\s*[.)]\s/im.test(src)) return text
  const lines = src.split(/\r?\n/)
  const idx = lines.map((l, i) => (l.trim() ? i : -1)).filter(i => i >= 0)   // non-empty lines
  const out = [...lines]
  for (let k = 0; k < idx.length; k++) {
    const first = segments(lines[idx[k]].trim())
    if (!first || first[0].v !== 1) continue
    const prev = k > 0 ? lines[idx[k - 1]].trim() : ''
    if (!prev || NOTE.test(prev) || LETTER_OPT.test(prev)) continue
    // collect the run 1 → 4 over at most four lines
    const kind = first[0].kind, run = []
    let j = k, want = 1, ok = true
    while (j < idx.length && want <= 4 && j - k < 4) {
      const segs = segments(lines[idx[j]].trim())
      if (!segs || segs[0].v !== want || segs.some(s => s.kind !== kind)) { ok = false; break }
      run.push({ line: idx[j], segs }); want += segs.length; j++
    }
    if (!ok && want <= 4) continue
    if (want !== 5) continue
    const bare = run.some(r => r.segs.some(s => s.bare))
    const next = j < idx.length ? lines[idx[j]].trim() : ''
    const next2 = j + 1 < idx.length ? lines[idx[j + 1]].trim() : ''
    if (bare && (LETTER_OPT.test(next) || LETTER_INLINE.test(next))) continue
    // "Choose the correct answer:" may sit between the rows and the real options; rows that carry a Column-B item ("1. Goa  B. Largest…") are match rows
    if (bare && (LETTER_OPT.test(next2) || run.some(r => /\s[A-D]\s*[.)]\s+\S/.test(lines[r.line])))) continue
    for (const r of run) out[r.line] = r.segs.map(s => `(${LETTER[s.v - 1]}) ${s.text}`.trimEnd()).join('   ')
    // that question's answer line, if it names the option by number
    for (let a = j; a < Math.min(j + 3, idx.length); a++) {
      const l = lines[idx[a]].trim(), m = ANS.exec(l)
      if (m) { const v = VAL[m[2].toLowerCase()]; if (kindOf(m[2].toLowerCase()) === kind) out[idx[a]] = `${m[1]}${LETTER[v - 1]}${m[3]}`; break }
      if (!NOTE.test(l)) break
    }
    k = j - 1
  }
  return out.join('\n')
}
