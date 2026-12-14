// Pure helpers for the Mission Sainik question builders (kept out of the component so they can be unit-tested).

// Free-text format, one question after another:
//   Q1. question text
//   A) option   B) option   C) option   D) option   (each on its own line)
//   Ans: B
//   Exp: one-line explanation        (optional)
//   Topic: Fractions                 (optional)
//   Level: Easy | Medium | Hard      (optional)
import { STMT_LINE } from './statementQuestions.js'
import { normalizeOptionLabels } from './optionLabels.js'
import { MATCH_CUE, isMatchRow } from './questionPaste.js'
// A letter-led option line that holds several options side by side: "(A) one (B) two (C) three (D) four" → [['A','one'],['B','two'],…], else null.
export function splitInlineOptions(ln) {
  const re = /(?:^|\s)\(?([A-Da-d])\s*[.)]\s+/g, hits = []; let m
  while ((m = re.exec(ln))) {
    const L = m[1].toUpperCase()
    if (!hits.length) { if (m.index !== 0) return null }
    else if (L.charCodeAt(0) !== hits[hits.length - 1].L.charCodeAt(0) + 1) continue
    hits.push({ L, at: m.index, from: re.lastIndex })
  }
  if (hits.length < 2) return null
  return hits.map((h, i) => [h.L, ln.slice(h.from, i + 1 < hits.length ? hits[i + 1].at : ln.length).trim()])
}
// "Ans: B", "Ans. B", "Answer – B", "Ans = (b)", "Correct answer: Option C"; without any separator only a bare "Ans B".
export function answerOf(ln) {
  let m = ln.match(/^(?:ans(?:wer)?|correct(?:\s*answer)?)\s*[:\-–—.=]+\s*(?:option\s*)?\(?([A-Da-d])\b/i)
  if (!m) m = ln.match(/^(?:ans(?:wer)?|correct(?:\s*answer)?)\s+(?:option\s*)?\(?([A-Da-d])\)?\s*[.)]?\s*$/i)
  return m ? m[1].toUpperCase() : null
}
// Two questions are the same when their wording AND their four options are (in any order). Many questions share their wording
// with their neighbours ("Choose the odd one out of the following words", "Choose the odd figure") and differ only in the options,
// so the wording alone never makes a duplicate. For picture questions the picture counts as well.
const nrm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim()
export function dupKey(q) {
  const opts = [q?.option_a, q?.option_b, q?.option_c, q?.option_d].map(nrm)
  const img = String(q?.image_data || '')
  const pic = img ? '\u0001' + img.length + ':' + img.slice(-48) : ''
  if (opts.every(o => !o)) return nrm(q?.question) + pic
  return nrm(q?.question) + '\u0001' + [...opts].sort().join('\u0002') + pic
}

// "Read the passage …" / "Read the following passage carefully …" / Meetei Mayek ꯄꯦꯁꯦꯖ — a passage is coming.
const PASSAGE_CUE = /\bpassage\b|ꯄꯦꯁꯦꯖ|\bpesej\b/i
// A short instruction line that only announces the passage (not part of the passage text itself).
const isPassageCue = l => PASSAGE_CUE.test(l) && l.length < 160 && !/^passage\s*[:-]/i.test(l)

// needAnswer: false for the Practice bank, where the answer key may be added later.
export function parseQuestions(text, { needAnswer = true } = {}) {
  const out = [], errors = []
  let cur = null, field = null, passage = ''
  const push = () => {
    if (cur?.explanation) cur.explanation = cur.explanation.replace(/\s*⏎\s*/g, '\n').trim()   // a several-line explanation travels as one "Exp:" line
    if (!cur) return
    const miss = []
    if (!cur.question) miss.push('question')
    ;['a', 'b', 'c', 'd'].forEach(k => { if (!cur['option_' + k]) miss.push('option ' + k.toUpperCase()) })
    if (!cur.answer && needAnswer) miss.push('Ans')
    if (miss.length) errors.push(`Question ${out.length + errors.length + 1}: missing ${miss.join(', ')}`)
    else out.push(cur)
    cur = null; field = null
  }
  let lastNo = null, count = 0, stmtNo = null, matchRows = false
  const all = String(normalizeOptionLabels(text) || '').split(/\r?\n/).map(r => r.trim()).filter(Boolean)
  const optAhead = i => {   // option A comes before any other numbered line
    for (const l of all.slice(i + 1, i + 4)) { if (/^\(?A\s*[.):]/i.test(l)) return true; if (/^(?:Q(?:uestion)?\s*\d*|\d+)\s*[.):-]/i.test(l)) return false }
    return false
  }
  // The first "Passage:" is easily lost when pasting. If the paste uses passage markers further down and opens with a long
  // run of text before question 1, that text is the first passage; short titles and headings stay ignored.
  const first = all.findIndex(l => /^(?:Q(?:uestion)?\s*\d*|\d+)\s*[.):-]/i.test(l))
  const lead = first > 0 ? all.slice(0, first) : []
  // Without markers, a lead that names a passage ("Read the passage …", ꯄꯦꯁꯦꯖ) is a passage too; long instructions are not.
  const leadIsPassage = all.slice(first).some(l => /^(?:end\s*passage|passage\s*[:-])/i.test(l)) || lead.some(isPassageCue)
  if (lead.join(' ').length >= 150 && !lead.some(l => /^(?:end\s*)?passage\s*[:-]/i.test(l)) && leadIsPassage) {
    passage = lead.filter(l => !isPassageCue(l)).join(' ') || lead.join(' '); field = 'passage'
  }
  for (let li = passage ? first : 0; li < all.length; li++) {
    const ln = all[li]
    let m
    if ((m = ln.match(/^passage\s*[:-]\s*(.*)$/i))) { push(); passage = /^(none|-)$/i.test(m[1].trim()) ? '' : m[1].trim(); field = 'passage'; continue }
    if (/^end\s*passage/i.test(ln)) { push(); passage = ''; field = null; continue }
    // a numbered line inside an explanation / topic ("1) first step") is part of it unless options follow
    const inNotes = cur && (field === 'explanation' || field === 'topic')
    // numbered statements inside a question stem ("1. It was first sung…", "2. It was adopted…") belong to the stem, not new questions
    const mq = ln.match(/^(?:Q(?:uestion)?\s*(\d*)|(\d+))\s*[.):-]\s*(.*)$/i), num = mq ? Number(mq[1] || mq[2]) || null : null
    const inStem = !!cur && field === 'question' && !cur.option_a
    if (mq && inStem && !/^(ans|exp|topic|level|difficulty)/i.test(ln) && !/^q/i.test(ln) && (num !== (lastNo ?? count) + 1 || stmtNo === num - 1 || /:\s*$/.test(cur.question))) {
      cur.question = (cur.question + '\n' + ln).trim(); stmtNo = num; continue
    }
    if (mq && !/^(ans|exp|topic|level|difficulty)/i.test(ln) && (!inNotes || optAhead(li))) {
      m = [mq[0], mq[3]]; lastNo = num; count++; stmtNo = null; matchRows = false
      push(); cur = { question: m[1].trim(), option_a: '', option_b: '', option_c: '', option_d: '', answer: '', explanation: '', topic: '', difficulty: null, ...(passage ? { passage } : {}) }; field = 'question'; continue
    }
    if (!cur) { if (field === 'passage' && !/^end\s*passage/i.test(ln)) passage = (passage + ' ' + ln).trim(); continue }
    // A passage between questions without a "Passage:" marker: once a question has all four options, a "Read the passage"
    // line or a paragraph-long line (not "Directions …") starts a new passage (it used to be glued onto option D, or dropped after "Ans:").
    if ((field === null || field === 'option_d') && cur.option_d && !answerOf(ln) && !/^\(?[A-D]\s*[.):]/i.test(ln) && !/^(?:exp(?:lanation)?|solution|topic|level|difficulty)\s*[:-]/i.test(ln) && (isPassageCue(ln) || (ln.length >= 200 && !/^directions?\b/i.test(ln)))) {
      push(); passage = isPassageCue(ln) ? '' : ln; field = 'passage'; continue
    }
    let ln2 = ln
    const tail = /^(.*\S)\s+((?:ans(?:wer)?|correct\s*answer)\s*[:\-–—.=]+\s*(?:option\s*)?\(?[A-Da-d]\)?)\s*$/i.exec(ln)   // "(D) 4  Ans: B" on one line
    if (tail && /^\(?[A-Da-d]\s*[.):]/.test(ln)) { ln2 = tail[1]; cur.answer = answerOf(tail[2]) || cur.answer }
    // "Match List-I with List-II": the lettered rows (A. … I. …) are part of the stem; the real options come after them
    if (field === 'question' && !cur.option_a && MATCH_CUE.test(cur.question) && isMatchRow(ln)) {
      let n = 0
      for (const l of all.slice(li)) {
        if (/^Q(?:uestion)?\s*\d+\s*[.):-]/i.test(l) || answerOf(l)) break   // count only this question's own lines, not the next questions' options
        const il = splitInlineOptions(l); n += il ? il.length : /^\(?[A-Da-d]\s*[.):]/.test(l) ? 1 : 0
      }
      // the first row needs 3+ rows and 4 options after it (7 lettered lines); once rows have started, later rows only need the 4 options to still follow
      if (n >= (matchRows ? 5 : 7)) { matchRows = true; cur.question = (cur.question + '\n' + ln).trim(); continue }
    }
    const inl = splitInlineOptions(ln2)
    if (inl) { for (const [L, t] of inl) cur['option_' + L.toLowerCase()] = t; field = 'option_' + inl[inl.length - 1][0].toLowerCase(); continue }
    if ((m = ln2.match(/^\(?([A-D])\s*[.):]\s*(.*)$/i))) { field = 'option_' + m[1].toLowerCase(); cur[field] = m[2].trim(); continue }
    // "Answer: (C) 16 | Solution: …" — the answer and its worked solution on one line
    const sol = /^(.*?)\s*[|;]\s*(?:solution|sol|explanation|exp)\s*[:\-–—]\s*(.*)$/i.exec(ln)
    if (sol && answerOf(sol[1])) { cur.answer = answerOf(sol[1]); cur.explanation = sol[2].trim(); field = 'explanation'; continue }
    if ((m = answerOf(ln))) { cur.answer = m; field = null; continue }
    if ((m = ln.match(/^(?:exp(?:lanation)?|solution)\s*[:-]\s*(.*)$/i))) { cur.explanation = m[1].trim(); field = 'explanation'; continue }
    if ((m = ln.match(/^topic\s*[:-]\s*(.*)$/i))) { cur.topic = m[1].trim(); field = 'topic'; continue }
    if ((m = ln.match(/^(?:level|difficulty)\s*[:-]\s*(.*)$/i))) { const w = m[1].trim().toLowerCase(); cur.difficulty = /^(easy|simple|basic)/.test(w) ? 'Easy' : /^(medium|moderate|average|normal)/.test(w) ? 'Medium' : /^(hard|difficult|tough)/.test(w) ? 'Hard' : null; field = null; continue }
    if (field === 'question' && !cur.option_a && STMT_LINE.test(ln)) stmtNo = stmtNo ?? 0   // "Statement I: …" / "Assertion (A): …" / "Reason (R): …" lines
    if (field) cur[field] = (cur[field] + (field === 'question' && (stmtNo != null || (!cur.option_a && MATCH_CUE.test(cur.question))) ? '\n' : ' ') + ln).trim()
  }
  push()
  return { questions: out, errors }
}


// PostgREST returns at most 1000 rows per request. The question bank can hold ~3000 rows (20 tests × 150 questions),
// so load it page by page; otherwise questions silently vanish from papers and duplicate checks.
export async function fetchAll(makeQuery, page = 1000, parallel = 4) {
  // The first page alone (most lists fit in it). If it is full, the rest is requested a few pages at a time; the queries must be ordered so the pages line up.
  const first = await makeQuery().range(0, page - 1)
  if (first.error) return { data: null, error: first.error }
  const all = [...(first.data || [])]
  if (all.length < page) return { data: all, error: null }
  for (let start = page; ; start += page * parallel) {
    const batch = await Promise.all(Array.from({ length: parallel }, (_, i) => makeQuery().range(start + i * page, start + (i + 1) * page - 1)))
    for (const r of batch) if (r.error) return { data: null, error: r.error }
    for (const { data } of batch) {
      all.push(...(data || []))
      if (!data || data.length < page) return { data: all, error: null }
    }
  }
}
