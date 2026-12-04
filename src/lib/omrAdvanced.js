// omrAdvanced.js — ten advanced checks on checked OMR sheets, each a list of things for a person to look at (never a verdict).
// rows: [{ who, resp: ['A','',…,'*'], result: scoreSheet(…) }] · key: ['B','D',…] · sections: [{ label, from, count }]-like
// (the result's own sections are used) · info(who) → { name, gcc } of the matched student, or null.
//
//  1 key       Possible wrong key: most chose one other option, few chose the key
//  2 nobody    Questions nobody got right
//  3 reverse   Reverse questions: the weaker third did better than the stronger third
//  4 double    Double marks: more than one bubble filled
//  5 blank     Many blanks: a fifth or more of the paper left empty
//  6 section   A whole section blank: a page folded, missed or misread
//  7 pattern   Pattern filling: long runs of one letter or an A-B-C-D cycle
//  8 twins     Near-identical sheets: two sheets that are almost the same
//  9 outlier   Unusual scores: far above or below the class
// 10 identity  Not matched or checked twice: no student found, or the same student twice

export const ADVANCED_CHECKS = [
  ['key', '🔑', 'Possible wrong key', 'Most students chose one other option and few chose the key. Check the key before saving.'],
  ['nobody', '🚫', 'Nobody got it right', 'No student got these questions right. The key, the question or the printing may be wrong.'],
  ['reverse', '🔀', 'Reverse questions', 'The weakest third did better than the strongest third: a confusing question or a wrong key.'],
  ['double', '✳️', 'Double marks', 'More than one bubble filled. Look at the sheet: a rubbed-out mark may have been read as a second answer.'],
  ['blank', '⬜', 'Many blanks', 'A fifth or more of the paper is empty. Check that the scan read every page and column.'],
  ['section', '📄', 'Whole section blank', 'Every question of a section is empty while others are answered: a folded or missed page, or a misread column.'],
  ['pattern', '〰️', 'Pattern filling', 'Long runs of the same letter or an A-B-C-D cycle: guessing, or a sheet read out of line.'],
  ['twins', '👯', 'Near-identical sheets', 'Two sheets that match on almost every answered question: the same sheet scanned twice, or copying.'],
  ['outlier', '📈', 'Unusual scores', 'Far above or below the rest of the class. Worth a second look at the sheet and the match.'],
  ['identity', '🪪', 'Not matched or checked twice', 'No student found for the sheet, or the same student checked more than once.'],
]

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)
const LET = ['A', 'B', 'C', 'D']

export function advancedChecks({ rows = [], key = [], info = () => null } = {}) {
  const out = Object.fromEntries(ADVANCED_CHECKS.map(([id]) => [id, []]))
  const n = rows.length
  if (!n) return out
  const total = Math.max(key.length, ...rows.map(r => r.resp.length))
  const label = r => { const s = info(r.who); return { who: s?.name || String(r.who), gcc: s?.gcc || '' } }
  const keyed = i => key[i] && key[i] !== '*'

  // ── question checks ──
  const ranked = [...rows].sort((a, b) => b.result.score - a.result.score)
  const third = Math.max(1, Math.floor(n / 3)), top = ranked.slice(0, third), low = ranked.slice(-third)
  for (let i = 0; i < total; i++) {
    if (!keyed(i)) continue
    const counts = Object.fromEntries(LET.map(l => [l, 0])); let answered = 0, right = 0
    for (const r of rows) { const a = r.resp[i]; if (LET.includes(a)) { counts[a]++; answered++ } if (r.result.status?.[i] === 'right') right++ }
    if (n >= 8 && answered) {
      const [best, cnt] = Object.entries(counts).filter(([l]) => !String(key[i]).includes(l)).sort((a, b) => b[1] - a[1])[0] || []
      if (best && cnt / answered >= 0.4 && right / n < 0.25) out.key.push({ q: i + 1, detail: `Key ${key[i]} · ${pct(cnt, answered)}% chose ${best}, only ${pct(right, n)}% right` })
    }
    if (n >= 5 && right === 0) out.nobody.push({ q: i + 1, detail: `Key ${key[i]} · ${answered} of ${n} answered, none right` })
    if (n >= 9) {
      const pTop = top.filter(r => r.result.status?.[i] === 'right').length / top.length, pLow = low.filter(r => r.result.status?.[i] === 'right').length / low.length
      if (pLow - pTop >= 0.15) out.reverse.push({ q: i + 1, detail: `Strongest third ${Math.round(pTop * 100)}% right, weakest third ${Math.round(pLow * 100)}%` })
    }
  }

  // ── sheet checks ──
  const scores = rows.map(r => r.result.score), mean = scores.reduce((a, b) => a + b, 0) / n
  const sd = Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / n)
  const seen = new Map()
  rows.forEach(r => {
    const L = label(r), resp = r.resp
    const doubles = resp.map((a, i) => (a === '*' ? i + 1 : 0)).filter(Boolean)
    if (doubles.length) out.double.push({ ...L, detail: `${doubles.length}: Q${doubles.slice(0, 12).join(', Q')}${doubles.length > 12 ? '…' : ''}` })
    const blanks = resp.slice(0, total).filter(a => !a).length
    if (total && blanks / total >= 0.2) out.blank.push({ ...L, detail: `${blanks} of ${total} blank (${pct(blanks, total)}%)` })
    const secs = r.result.sections || []
    const empty = secs.filter(s => s.q && s.blank === s.q), answeredSecs = secs.filter(s => s.q && s.blank < s.q)
    if (empty.length && answeredSecs.length) out.section.push({ ...L, detail: empty.map(s => s.label).join(', ') + ' left completely blank' })
    // runs of one letter, and an A-B-C-D cycle
    let run = 1, best = 1, bestAt = 0, cyc = 1, bestCyc = 1
    for (let i = 1; i < resp.length; i++) {
      run = resp[i] && resp[i] === resp[i - 1] && LET.includes(resp[i]) ? run + 1 : 1
      if (run > best) { best = run; bestAt = i - run + 2 }
      const p = LET.indexOf(resp[i - 1]), c = LET.indexOf(resp[i])
      cyc = p >= 0 && c === (p + 1) % 4 ? cyc + 1 : 1; bestCyc = Math.max(bestCyc, cyc)
    }
    const runKeyed = best >= 8 && !key.slice(bestAt - 1, bestAt - 1 + best).every((k, j) => k === resp[bestAt - 1 + j])
    if (runKeyed || bestCyc >= 12) out.pattern.push({ ...L, detail: [runKeyed ? `${best} × ${resp[bestAt - 1]} in a row from Q${bestAt}` : '', bestCyc >= 12 ? `A-B-C-D cycle of ${bestCyc}` : ''].filter(Boolean).join(' · ') })
    if (n >= 8 && sd > 0) { const z = (r.result.score - mean) / sd; if (Math.abs(z) >= 2.2) out.outlier.push({ ...L, detail: `${r.result.score} marks — ${z > 0 ? 'far above' : 'far below'} the class average of ${Math.round(mean)}` }) }
    const s = info(r.who), id = s ? `s:${s.gcc || s.name}` : null
    if (!s) out.identity.push({ ...L, detail: 'No student matched — check the roll number on the sheet' })
    else if (seen.has(id)) out.identity.push({ ...L, detail: `Checked ${seen.get(id) + 1} times` })
    if (id) seen.set(id, (seen.get(id) || 0) + 1)
  })
  // near-identical pairs: both answered at least half the paper and agree on 95%+ of the questions both answered
  const filled = rows.map(r => r.resp.filter(a => LET.includes(a)).length)
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    if (filled[a] < total / 2 || filled[b] < total / 2) continue
    let both = 0, same = 0
    for (let i = 0; i < total; i++) { const x = rows[a].resp[i], y = rows[b].resp[i]; if (LET.includes(x) && LET.includes(y)) { both++; if (x === y) same++ } }
    if (both >= total / 2 && same / both >= 0.95) { const A = label(rows[a]), B = label(rows[b]); out.twins.push({ who: `${A.who} & ${B.who}`, gcc: [A.gcc, B.gcc].filter(Boolean).join(' & '), detail: `${same} of ${both} answers the same (${pct(same, both)}%)` }) }
  }
  return out
}

// One CSV-ready table of every finding: [Check, Question / Student, GCC, Detail]
export function advancedMatrix(found) {
  const head = [['Check', 'Question / Student', 'GCC', 'Detail']]
  return head.concat(ADVANCED_CHECKS.flatMap(([id, , title]) => (found[id] || []).map(x => [title, x.q ? `Q${x.q}` : x.who, x.gcc || '', x.detail])))
}
