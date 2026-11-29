// statementQuestions.js — smart detector for "statement" questions (pure, unit-tested):
//   numbered   "Consider the following statements: 1. … 2. … 3. …"  → options like "1 and 3"
//   labelled   "Statement I: … Statement II: …"                        → options like "Both are true"
//   assertion  "Assertion (A): … Reason (R): …"                        → options like "Both A and R are true"
// It tells which questions are of this kind, counts their statements, and flags the ones that look broken.
export const STMT_LINE = /^\s*(?:statement\s*(?:[1-9]|[ivx]{1,4})\s*[:.)\-–]|assertion\s*(?:\(\s*a\s*\))?\s*[:.)\-–]|reason\s*(?:\(\s*r\s*\))?\s*[:.)\-–])/i
const NUM_LINE = /^\s*\(?([1-9]|[ivx]{1,4})\s*[.)]\s*\S/i
const CUE = /(following\s+statements?|statements?\s+(?:given|below|above)|(?:above|given)\s+statements?|which\s+of\s+the\s+(?:statements?|above)|assertion\s*\(?a\)?|\bstatement\s*(?:[1-9]|[ivx]+)\b|pair\s+of\s+statements)/i
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4 }
const asNumber = t => { const s = String(t).toLowerCase(); return /^\d$/.test(s) ? Number(s) : ROMAN[s] || null }

export function classifyStatements(q) {
  const text = String(q?.question || ''), lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const labelled = lines.filter(l => STMT_LINE.test(l)), numbered = lines.slice(1).filter(l => NUM_LINE.test(l) && !STMT_LINE.test(l))
  const assertion = /assertion/i.test(text) && /reason/i.test(text)
  const cue = CUE.test(text)
  const kind = assertion ? 'assertion' : labelled.length >= 2 ? 'labelled' : numbered.length >= 2 ? 'numbered' : null
  if (!kind && !cue) return { isStatement: false, kind: null, count: 0, problems: [] }
  const count = kind === 'assertion' ? 2 : kind === 'labelled' ? labelled.length : numbered.length
  const problems = []
  if (!kind) problems.push('says "statements" but they are not numbered on separate lines')
  if (kind === 'numbered') {
    const nums = numbered.map(l => asNumber(NUM_LINE.exec(l)[1])).filter(Boolean)
    if (nums.some((n, i) => n !== i + 1)) problems.push('statements are not numbered 1, 2, 3 in order')
    const refs = ['option_a', 'option_b', 'option_c', 'option_d'].flatMap(k => (String(q?.[k] || '').match(/\b[1-9]\b/g) || []).map(Number))
    if (refs.length && Math.max(...refs) > count) problems.push(`an option mentions statement ${Math.max(...refs)} but there are only ${count}`)
    if (!refs.length) problems.push('options do not refer to the statement numbers (e.g. “1 and 3”)')
  }
  if (kind === 'assertion' && !/\bboth\b|\bneither\b|\bassertion\b/i.test(['a', 'b', 'c', 'd'].map(k => q?.['option_' + k] || '').join(' '))) problems.push('options do not look like Assertion / Reason choices')
  return { isStatement: true, kind, count, problems }
}

// → { total, byKind: {numbered, labelled, assertion}, problems: [{ no, why }] }   (no = 1-based position in the list)
export function statementReport(questions) {
  const out = { total: 0, byKind: { numbered: 0, labelled: 0, assertion: 0 }, problems: [] }
  ;(questions || []).forEach((q, i) => {
    const c = classifyStatements(q); if (!c.isStatement) return
    out.total++; if (c.kind) out.byKind[c.kind]++
    c.problems.forEach(why => out.problems.push({ no: i + 1, why }))
  })
  return out
}

// Older questions were saved with the statements run together ("… • Statement I: … • Statement II: …"). For printing and preview, put each on its own line.
export function splitStatementLines(text) {
  const src = String(text ?? ''); if (src.includes('\n') || !CUE.test(src)) return src
  const t = src.replace(/\s*[•●▪]\s*/g, '\n').replace(/\s+(?=(?:Statement\s*(?:[1-9]|[IVX]{1,4})|Assertion\s*(?:\(A\))?|Reason\s*(?:\(R\))?)\s*[:.)\-–])/g, '\n')
  const lines = t.split('\n').map(l => l.trim()).filter(Boolean)
  return lines.length >= 2 ? lines.join('\n') : src
}
