import { normalizeOptionLabels } from './optionLabels.js'
import { STMT_LINE } from './statementQuestions.js'
// Helpers that make pasting questions forgiving: split one pasted question into card fields, and apply a trailing answer key.

// "Match List-I with List-II" — its rows are lettered A. B. C. D. just like options. They belong to the stem when a second A–D set (the real options) follows.
export const MATCH_CUE = /\bmatch\b|list[\s-]*(?:i|1)\b/i
export const isMatchRow = l => /^\(?[A-Da-d]\s*[.):]\s*\S/.test(l)   // "A. …", "(a) …" — a Word table's cells come out as "(a) 12.5%" then "(i) 3/4"

// One pasted question (question text, then options A–D, optional "Ans: B") → card fields, or null if it has no options.
export function splitPastedQuestion(text) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  if (lines.length < 3) return null
  const optRe = /^\(?([A-Da-d])\s*[.):]\s*(.*)$/
  const out = { question: '', a: '', b: '', c: '', d: '', ans: '', exp: '' }
  let cur = 'question', seen = 0, stm = false, rows = false
  for (const ln of lines) {
    let m
    if ((m = ln.match(/^(?:ans(?:wer)?|correct(?: answer)?)\s*[:\-.]?\s*\(?([A-Da-d])\b/i))) { out.ans = m[1].toUpperCase(); cur = null; continue }
    if ((m = ln.match(/^exp(?:lanation)?\s*[:\-]\s*(.*)$/i))) { out.exp = m[1].trim(); cur = 'exp'; continue }
    if (cur === 'question' && seen === 0 && out.question && MATCH_CUE.test(out.question) && isMatchRow(ln) && lines.slice(lines.indexOf(ln)).filter(l => optRe.test(l)).length >= (rows ? 5 : 7)) { out.question += '\n' + ln; stm = true; rows = true; continue }   // a Match-the-following row, not an option
    if ((m = ln.match(optRe)) && (seen > 0 || m[1].toLowerCase() === 'a')) { cur = m[1].toLowerCase(); out[cur] = m[2].trim(); seen++; continue }
    if (cur === 'question' && out.question && MATCH_CUE.test(out.question)) stm = true   // every line of a Match stem on its own line
    if (cur === 'question' && out.question && (STMT_LINE.test(ln) || /^\(?(?:[1-9]|[ivx]{1,4})\s*[.)]\s*\S/i.test(ln))) stm = true   // statements stay one per line
    if (cur) out[cur] = (out[cur] + (cur === 'question' && stm ? '\n' : ' ') + ln).trim()
  }
  out.question = out.question.replace(/^(?:Q(?:uestion)?\s*\d*|\d+)\s*[.):-]\s*/i, '').trim()
  return seen >= 2 && out.question ? out : null
}

// How many separate questions does this text hold? (lines that start like "Q3." / "3)")
export function countQuestionStarts(text) {
  // a numbered line inside a stem that has no options yet ("1. It was first sung…") is a statement of that question, not a new question
  let n = 0, last = 0, stem = '', opts = 0, stmtNo = null
  for (const l of String(text || '').split(/\r?\n/)) {
    if (/^\s*\(?[A-Da-d]\s*[.):]/.test(l)) { opts++; continue }
    const m = /^\s*(?:(Q)(?:uestion)?\s*(\d*)|(\d+))\s*[.):-]\s*\S/i.exec(l)
    if (!m || /^\s*(ans|exp|topic|level)/i.test(l)) { if (n && !opts) stem += ' ' + l; continue }
    const num = Number(m[2] || m[3]) || null
    if (n && !opts && !m[1] && (num !== last + 1 || stmtNo === num - 1 || /:\s*$/.test(stem))) { stmtNo = num; stem += ' ' + l; continue }
    n++; last = num ?? n; stem = l; opts = 0; stmtNo = null
  }
  return n
}

// "Answer key: 1-B 2-C 3.A …" at the end of a paste → "Ans: X" added to questions that have none. Returns the cleaned text.
export function applyAnswerKey(text) {
  text = normalizeOptionLabels(text)
  const lines = String(text || '').split(/\r?\n/)
  // the start of an answer key is a heading line ("Answer key", "Answers: 1-B 2-C …"); a question's own "Answer: (C) 16 | Solution: …" line is not
  const at = lines.findIndex(l => /^\s*(?:answers?|answer\s*key|key)\b\s*[:\-]?/i.test(l) && !/^\s*answer\s*[:\-–—.=]?\s*(?:option\s*)?\(?[A-D]\)?(?![A-Za-z0-9])/i.test(l))
  if (at < 0) return text
  const keyText = lines.slice(at).join(' ')
  const key = {}
  for (const m of keyText.matchAll(/(\d+)\s*[.):\-–]?\s*\(?([A-Da-d])\)?(?![a-z])/g)) key[Number(m[1])] = m[2].toUpperCase()
  // a key written with option numbers ("1-3 2-1 3-(4)", as for (1)…(4) options) when it has no letters at all
  if (!Object.keys(key).length) for (const m of keyText.matchAll(/(\d+)\s*[.):\-–]\s*\(?([1-4])\)?(?![\d.]*\d)/g)) key[Number(m[1])] = 'ABCD'[Number(m[2]) - 1]
  if (!Object.keys(key).length) return text
  const body = lines.slice(0, at)
  const out = []; let n = 0, block = []
  const flush = () => {
    if (!block.length) return
    if (!block.some(l => /^\s*(?:ans(?:wer)?|correct)/i.test(l)) && key[block.num]) block.push('Ans: ' + key[block.num])
    out.push(...block); block = []
  }
  for (const l of body) {
    const m = l.match(/^\s*(?:Q(?:uestion)?\s*)?(\d+)\s*[.):-]\s*\S/i)
    if (m && !/^\s*(ans|exp|topic|level)/i.test(l)) { flush(); n++; block = []; block.num = Number(m[1]) || n }
    if (block.num != null || out.length === 0 && !block.length) block.push(l); else out.push(l)
  }
  flush()
  return out.join('\n')
}
