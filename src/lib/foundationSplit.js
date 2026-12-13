// foundationSplit.js — one pasted / loaded file that holds several sections or batches of the Mission Foundation paper.
// Teachers often keep a whole paper in one Word file:
//   PRAGATI
//   SECTION A : MATHEMATICS - I      1. …  (A) … (D) …
//   SECTION B : MATHEMATICS - II     1. …
//   UDAAN
//   MATHEMATICS I                    1. …
//   Answer key   Maths I: 1-B 2-C …   Maths II: 1-D …
// Read as one block, the heading lines were glued onto the option (D) before them, every question went into the section the
// teacher had open, and an answer key that restarts at 1 for each section overwrote itself. splitPaper() finds those heading
// lines, drops them, and gives each (batch, subject) block its own questions text with its own answer key applied.
// Pure (unit-tested): no React, no Supabase.
import { applyAnswerKey } from './questionPaste.js'

const STEM = /^\s*(?:Q(?:uestion)?\.?\s*)?\d{1,3}\s*[.):-]\s*\S/i
const OPT = /^\s*\(?[A-Da-d]\s*[.):]/
const NOTE = /^\s*(?:ans(?:wer)?|correct|exp(?:lanation)?|solution|topic|level|difficulty|passage|end\s*passage)\b/i
const KEY_START = l => /^\s*(?:answers?|answer\s*key|key)\b\s*[:\-·]?/i.test(l) && !/^\s*answer\s*[:\-–—.=]?\s*(?:option\s*)?\(?[A-D]\)?(?![A-Za-z0-9])/i.test(l)
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Mathematics I / II: "Maths-I", "MATHEMATICS – II", "Maths (2)", "Math Paper 1", "Mathematics-1". A question range
// ("Mathematics 1-25", "Maths 1 to 25") is not a paper number.
const MATH_NO = /\bmath(?:s|ematics)?\b\s*(?:paper\s*)?[-–—:(.\s]*\s*(iii|ii|i|1|2|3|one|two|three)\b(?!\s*(?:[-–—]|to)\s*\d)(?!\.\d)/i
const ROMAN = { i: 1, one: 1, 1: 1, ii: 2, two: 2, 2: 2, iii: 3, three: 3, 3: 3 }
const mathNo = s => { const m = MATH_NO.exec(s); return m ? ROMAN[m[1].toLowerCase()] : 0 }
const isMath = s => /\bmath(?:s|ematics)?\b|\barithmetic\b/i.test(s)
const labelNo = label => (isMath(label) ? mathNo(label) || ((/\b(ii|2)\s*$/i.exec(label) && 2) || (/\b(i|1)\s*$/i.exec(label) && 1) || 0) : 0)

// Words that may name each subject in a heading. Unknown labels are matched by their own words.
const SUBJECT_WORDS = [
  [/grammar/i, /\bgrammar\b/i],
  [/^evs$|environment/i, /\bevs\b|\benvironment(?:al)?\s+(?:studies|science)\b/i],
  [/reasoning/i, /\breasoning\b|\bmental\s+ability\b|\bintelligence\b/i],
  [/passage|comprehension/i, /\bpassage\b|\bcomprehension\b|\bunseen\b/i],
]
function subjectMatcher(label) {
  if (isMath(label)) {
    const no = labelNo(label)
    return { label, test: s => isMath(s) && (no ? mathNo(s) === no : true), math: true, no }
  }
  const known = SUBJECT_WORDS.find(([l]) => l.test(label))
  const re = known ? known[1] : new RegExp('\\b' + String(label).trim().split(/\s+/).map(esc).join('\\s+') + '\\b', 'i')
  return { label, test: s => re.test(s), math: false }
}

// Which subject does a heading name? → label, '' (none), or null (Mathematics with no I / II while the paper has both).
function subjectIn(line, matchers) {
  const hits = matchers.filter(m => m.test(line))
  if (hits.length === 1) return hits[0].label
  if (!hits.length) return isMath(line) && matchers.some(m => m.math) ? null : ''
  if (hits.every(h => h.math)) return null          // "Mathematics" alone: cannot tell I from II
  return hits[0].label
}
const batchesIn = (line, batches) => batches.filter(b => new RegExp('\\b' + esc(b) + '\\b', 'i').test(line))

// A heading line: short, not a question / option / answer line, and almost every word names a batch, a subject or is a filler.
const FILLER = /\b(?:section|part|paper|batch|group|class|test|foundation|mission|set|for|and|the|of|questions?|ques|marks?|each|only|subject|booklet|combined|monthly|weekly|q|no|nos|to|key|answers?|series|students?|level|practice|common)\b/gi
function isHeading(line, hasName) {
  const l = line.trim()
  if (!l || l.length > 80 || STEM.test(l) || OPT.test(l) || NOTE.test(l)) return false
  if (!hasName) return false
  const rest = l.replace(FILLER, ' ').replace(/\b(?:udaan|pragati)\b/gi, ' ')
    .replace(/\bmath(?:s|ematics)?\b|\barithmetic\b|\bgrammar\b|\benglish\b|\bevs\b|\benvironment(?:al)?\b|\bstudies\b|\bscience\b|\breasoning\b|\bmental\b|\bability\b|\bintelligence\b|\bpassage\b|\bcomprehension\b|\bunseen\b/gi, ' ')
    .replace(/\b(?:iii|ii|i|iv|[a-f])\b/gi, ' ').replace(/[\d\W_]+/g, ' ').trim()
  return rest.split(/\s+/).filter(Boolean).length <= 2
}

// text → { blocks: [{ batch, subject, text, heading }], headings: n, warnings: [] }
//   batch:   a name from `batches` ('' = none named → the set the builder is on)
//   subject: a label from `subjects` ('' = none named → the section the teacher opened; '?Name' = a heading for a subject not in this paper)
//   text:    that block's questions with its answer key applied (Ans: lines), ready for parseQuestions()
// Blocks with the same (batch, subject) are merged. A file with no headings gives one block with the text unchanged (key applied).
export function splitPaper(text, { subjects = [], batches = [] } = {}) {
  const lines = String(text || '').split(/\r?\n/)
  const matchers = subjects.map(subjectMatcher)
  const keyAt = lines.findIndex(KEY_START)
  const body = keyAt < 0 ? lines : lines.slice(0, keyAt)
  const keyLines = keyAt < 0 ? [] : lines.slice(keyAt)
  const warnings = []
  let batch = '', subject = '', headings = 0, ambiguous = false
  const blocks = new Map()
  const blockOf = (b, s) => { const k = b + '\u0001' + s; if (!blocks.has(k)) blocks.set(k, { batch: b, subject: s, lines: [], keys: [], heading: '' }); return blocks.get(k) }
  let cur = blockOf('', '')

  const readHeading = l => {
    const bs = batchesIn(l, batches)
    const sub = subjectIn(l, matchers)
    const otherSection = !sub && sub !== null && /^\s*(?:section|part)\s*[-–:]?\s*(?:[a-f]|\d|i{1,3}|iv|vi?)?\b/i.test(l) && /[a-z]{3}/i.test(l.replace(/^\s*(?:section|part)\b/i, ''))
    if (!(bs.length || sub || sub === null || otherSection)) return null
    if (!isHeading(l, true)) return null
    return { bs, sub, otherSection }
  }

  for (const raw of body) {
    const h = readHeading(raw)
    if (!h) { cur.lines.push(raw); continue }
    headings++
    if (h.bs.length === 1) { if (h.bs[0] !== batch) subject = ''; batch = h.bs[0] }
    else if (h.bs.length > 1) { batch = ''; subject = '' }       // "Udaan & Pragati": the common paper
    if (h.sub === null) { ambiguous = true; subject = '' }
    else if (h.sub) subject = h.sub
    else if (h.otherSection) subject = '?' + raw.replace(/^\s*(?:section|part)\s*[-–:]?\s*(?:[a-f]|\d|i{1,3}|iv|vi?)?\s*[-–:.]?\s*/i, '').trim()
    cur = blockOf(batch, subject)
    if (!cur.heading) cur.heading = raw.trim()
  }

  // The answer key: section / batch names inside it say which block each part belongs to ("Maths I: 1-B 2-C", "ANSWER KEY · UDAAN").
  let kb = null, ks = null, keyHeads = 0
  const keyParts = []
  keyLines.forEach((raw, i) => {
    let l = raw
    if (i === 0) l = l.replace(/^\s*(?:answers?|answer\s*key|key)\b\s*[:\-·]?/i, ' ')
    const firstPair = l.search(/\b\d{1,3}\s*[.):\-–]?\s*\(?[A-Da-d]\)?(?![a-z])/)
    const head = firstPair < 0 ? l : l.slice(0, firstPair)
    const bs = batchesIn(head, batches), sub = subjectIn(head, matchers)
    if (bs.length === 1) { if (bs[0] !== kb) ks = null; kb = bs[0]; keyHeads++ } else if (bs.length > 1) { kb = null; ks = null; keyHeads++ }
    if (sub) { ks = sub; keyHeads++ }
    const pairs = firstPair < 0 ? '' : l.slice(firstPair)
    if (pairs.trim()) keyParts.push({ batch: kb, subject: ks, text: pairs })
  })

  const list = [...blocks.values()].filter(b => b.lines.some(l => l.trim()))
  const multi = list.length > 1
  for (const b of list) {
    // key parts for this block: those naming it (or naming nothing when the key has no headings)
    const loose = keyParts.filter(p => (p.batch == null || p.batch === b.batch) && (p.subject == null || p.subject === b.subject))
    const exact = loose.filter(p => (p.batch || '') === b.batch && p.subject === b.subject && p.subject != null)
    const use = exact.length ? exact : loose
    b.keys = use.map(p => p.text)
  }
  if (multi && keyParts.length && !keyHeads) {
    const nums = list.map(b => b.lines.map(l => (/^\s*(?:Q(?:uestion)?\.?\s*)?(\d{1,3})\s*[.):-]\s*\S/i.exec(l) || [])[1]).filter(Boolean).map(Number))
    const seen = new Set(); let clash = false
    nums.flat().forEach(n => { if (seen.has(n)) clash = true; seen.add(n) })
    if (clash) warnings.push('The answer key has no section names and the question numbers start again in each section, so answers may be matched to the wrong section. Put the section name before each part of the key (for example "Maths I: 1-B 2-C", "Maths II: 1-D …"), or give the answers as "Ans: B" under each question.')
  }
  if (ambiguous) warnings.push('A heading says only "Mathematics", so it is not clear whether those questions are Mathematics I or Mathematics II. They go to the section you opened. Write "Mathematics I" or "Mathematics II" in the heading to send them to the right one.')

  const out = (list.length ? list : [blockOf('', '')]).map(b => {
    const bodyText = b.lines.join('\n').trim()
    const keyText = b.keys.join(' ').trim()
    return { batch: b.batch, subject: b.subject, heading: b.heading, text: applyAnswerKey(keyText ? bodyText + '\n\nAnswer key: ' + keyText : bodyText) }
  })
  return { blocks: out, headings, warnings }
}

// Where each block goes: '' batch → the set the builder is on, '' subject → the section the teacher opened.
export function placeBlocks(split, { batch = '', subject = '' } = {}) {
  const merged = new Map()
  for (const b of split.blocks) {
    const to = { batch: b.batch || batch, subject: b.subject || subject }
    const k = to.batch + '\u0001' + to.subject
    const m = merged.get(k)
    if (m) m.text += '\n\n' + b.text; else merged.set(k, { ...to, heading: b.heading, text: b.text })
  }
  return [...merged.values()]
}
