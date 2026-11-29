// smartUpload.js — "drop anything" for the question builder (pure, unit-tested): tell what each file is, find the test and section it is
// meant for, pair a separate answer-key file with the questions, and give loose figure pictures to the questions that need one.
import { parseKey } from './missionSainikTools.js'
import { detectQuestions } from './detectQuestions.js'
import { needsFigureCue, IMG_MARK } from './docxQuestions.js'

export function kindOf(file) {
  const n = String(file?.name || '').toLowerCase(), t = String(file?.type || '')
  if (/\.docx$/.test(n)) return 'docx'
  if (/\.pdf$/.test(n) || t === 'application/pdf') return 'pdf'
  if (/\.json$/.test(n) || t === 'application/json') return 'json'
  if (/\.csv$/.test(n)) return 'csv'
  if (/\.(txt|text|md)$/.test(n) || t.startsWith('text/')) return 'text'
  if (/\.(png|jpe?g|gif|webp|bmp)$/.test(n) || /^image\/(png|jpe?g|gif|webp|bmp)$/.test(t)) return 'image'
  if (/\.(wmf|emf)$/.test(n)) return 'wmf'
  if (/\.doc$/.test(n)) return 'olddoc'
  return 'unknown'
}
export const KIND_HELP = { wmf: 'Word WMF/EMF pictures cannot be opened — save as PNG.', olddoc: 'Old .doc files cannot be read — open in Word and Save As .docx.', unknown: 'This kind of file is not supported.' }

// ── which test and section is this for? ──
const SECTION_WORDS = { maths: /\b(?:mathematics|maths?|arithmetic)\b/i, reasoning: /\b(?:reasoning|intelligence|mental ability|logical)\b/i, science: /\bscience\b/i, gk: /\b(?:general knowledge|general studies|gk)\b/i, grammar: /\b(?:grammar)\b/i, vocab: /\b(?:vocabulary|vocab)\b/i }
const keysOfLabel = label => Object.keys(SECTION_WORDS).filter(k => SECTION_WORDS[k].test(label))
export function detectTarget(text, filename, { tests = [], sections = [] } = {}) {
  const head = (String(filename || '') + '\n' + String(text || '').slice(0, 600)).replace(/_/g, ' '), out = { test: null, section: null }
  let m = /\b(?:PMT|PB|MT|T|Test|Mock(?:\s*Test)?|Set)\s*[-#.:]?\s*0*(\d{1,2})\b/i.exec(head)
  if (m && tests.some(t => String(t.no) === String(Number(m[1])))) out.test = Number(m[1])
  const found = Object.keys(SECTION_WORDS).filter(k => SECTION_WORDS[k].test(head))
  if (found.length) {
    const exact = sections.filter(s => { const ks = keysOfLabel(s); return ks.length === found.length && found.every(k => ks.includes(k)) })
    const loose = sections.filter(s => keysOfLabel(s).includes(found[0]))
    out.section = (exact.length === 1 ? exact : loose.length === 1 ? loose : [])[0] || null
  }
  return out
}

// ── a file that is only an answer key ──
export function isKeyOnly(text) { const d = detectQuestions(text); return !d.questions && parseKey(text).count >= 3 }

// Questions + key files → one text; the key is appended in the form applyAnswerKey() understands.
export function assembleText(questionTexts, keyTexts) {
  const q = questionTexts.map(t => String(t || '').trim()).filter(Boolean).join('\n\n'), k = keyTexts.map(t => String(t || '').trim()).filter(Boolean).join('\n')
  return k ? q + '\n\nAnswer key: ' + k : q
}

// ── figure pictures with no place of their own ──
const STEM = /^\s*(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.):-]\s*\S/i
// Which questions (1-based, in order) are numbered stems that talk about a figure but have no picture mark yet.
export function figureNeeds(text) {
  const lines = String(text || '').split(/\r?\n/), need = []; let n = 0
  const blocks = []
  lines.forEach((ln, i) => { if (STEM.test(ln) && !/^\s*(ans|exp|topic|level)/i.test(ln)) { n++; blocks.push({ n, line: i, text: ln }) } else if (blocks.length && !/^\s*\(?[A-Da-d]\s*[.):]/.test(ln) && !/^\s*(ans|exp|topic|level)/i.test(ln) && !blocks[blocks.length - 1].closed) blocks[blocks.length - 1].text += ' ' + ln; else if (blocks.length) blocks[blocks.length - 1].closed = true })
  for (const b of blocks) { const hasMark = new RegExp(IMG_MARK.source).test(blocks.length ? lines.slice(b.line, (blocks[b.n] || { line: lines.length }).line).join(' ') : ''); if (!hasMark && needsFigureCue({ question: b.text })) need.push(b) }
  return need
}
// Put ⟦IMGk⟧ at the end of the stem of the questions that need a figure, in order. first = number of the first free marker. Returns { text, given, left }.
export function giveFigures(text, count, first = 1) {
  const lines = String(text || '').split(/\r?\n/), need = figureNeeds(text), used = Math.min(need.length, count)
  for (let i = 0; i < used; i++) lines[need[i].line] = lines[need[i].line] + ` ⟦IMG${first + i}⟧`
  return { text: lines.join('\n'), given: used, left: count - used, unmatched: need.length - used }
}
export const shiftMarkers = (text, by) => (by ? String(text || '').replace(/⟦IMG(\d+)⟧/g, (_, n) => `⟦IMG${Number(n) + by}⟧`) : String(text || ''))

// ── PDF text: join the pieces of each line (pdf.js gives positioned fragments) ──
export function pdfLines(items) {
  const rows = []
  for (const it of items || []) { const s = String(it.str || ''); if (!s.trim()) continue; const y = Math.round((it.transform?.[5] ?? 0) / 3), x = it.transform?.[4] ?? 0; let r = rows.find(r => r.y === y); if (!r) rows.push(r = { y, parts: [] }); r.parts.push({ x, s }) }
  return rows.sort((a, b) => b.y - a.y).map(r => r.parts.sort((a, b) => a.x - b.x).map(p => p.s).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean)
}

export function smartReport({ files = [], questions = 0, withAnswers = 0, figures = 0, given = 0, left = 0, unmatched = 0, target = null, skipped = [] }) {
  const bits = [`${files.length} file${files.length === 1 ? '' : 's'} read`, `${questions} question${questions === 1 ? '' : 's'} found`]
  if (questions && withAnswers < questions) bits.push(`⚠ ${questions - withAnswers} without an answer`)
  if (figures) bits.push(`${figures} picture${figures === 1 ? '' : 's'}`)
  if (given) bits.push(`${given} picture${given === 1 ? '' : 's'} given to diagram questions`)
  if (left > 0) bits.push(`⚠ ${left} picture${left === 1 ? '' : 's'} not needed by any question`)
  if (unmatched > 0) bits.push(`⚠ ${unmatched} diagram question${unmatched === 1 ? '' : 's'} still without a figure`)
  if (target?.test || target?.section) bits.push(`looks meant for ${[target.testLabel, target.section].filter(Boolean).join(' · ')}`)
  if (skipped.length) bits.push(`skipped: ${skipped.join('; ')}`)
  return bits.join(' · ')
}
