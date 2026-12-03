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
  const head = (String(filename || '') + '\n' + String(text || '').slice(0, 600)).replace(/_/g, ' '), out = { test: null, section: null, series: null }
  // "Mock Test 3", "PMT-03", … or the ordinal before the name: "3RD MEGA MOCK TEST", "13th Pre Mock" (also the typo "3TH")
  let m = /\b(?:PMT|PB|MT|T|Test|Mock(?:\s*Test)?|Set)\s*[-#.:]?\s*0*(\d{1,2})\b/i.exec(head) || /\b0*(\d{1,2})\s*(?:st|nd|rd|th)\s+(?:(?:mega|pre)\s+)?mock\b/i.exec(head)
  if (m && tests.some(t => String(t.no) === String(Number(m[1])))) out.test = Number(m[1])
  // which series the file says it is for (the builder it is uploaded into may be the other one)
  const isMega = /\bmega\s*mock\b/i.test(head), isPre = /\bpre\s*mock\b|\bPMT\b/i.test(head)
  if (isMega !== isPre) out.series = isMega ? 'mega' : 'pre'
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
// Book PDFs need two more things:
//  · stacked fractions — the numerator and denominator are separate pieces above and below the line
//    ("2" over "3" used to come out as "2 … 3" on two lines); they are joined back into \frac{2}{3}
//  · columns — a 2- or 3-column page is read column by column, not straight across
const MATHY = /^(?=.*\d)[\s\d.,+\-−×÷*()²³√π%]{1,12}$|^\s*[a-zA-Z]\s*$/   // a number or a tiny expression (or one letter, like x)
// Some fonts (e.g. Cambria Math in WPS PDFs) have no text mapping for some maths glyphs, and pdf.js gives stray characters instead:
// two (U+1D400 U+27000) for the multiplication sign, and a lone U+1D400 for the variable x
const fixGlyphs = s => String(s || '').replace(/\u{1D400}\u{27000}/gu, '×').replace(/\u{1D400}/gu, 'x')
const P = it => ({ s: fixGlyphs(it.str), x: it.transform?.[4] ?? 0, y: it.transform?.[5] ?? 0, w: it.width || 0, h: Math.abs(it.height || it.transform?.[3] || 0) || 10 })

function joinFractions(ps) {
  // pieces that belong to a line: anything that is not a candidate numerator / denominator
  const used = new Set(), out = []
  // a numerator / denominator sits on a line of its own: no word, label or "=" shares its baseline
  // (that keeps whole numbers of mixed numbers and question numbers like "10." out)
  const word = ps.filter(p => p.s.trim() && !MATHY.test(p.s.trim()))
  const hs = word.map(w => w.h).sort((a, b) => a - b), bodyH = hs.length ? hs[hs.length >> 1] : 0
  const small = p => bodyH && p.h <= bodyH * 0.8                    // fraction digits are usually set smaller than the text
  const free = p => !/^\d+\.$/.test(p.s.trim()) && !word.some(w => Math.abs(w.y - p.y) <= 1.5)
  const order = ps.map((p, i) => i).sort((a, b) => ps[b].y - ps[a].y)
  for (const ni of order) {
    const n = ps[ni]; if (used.has(ni) || !MATHY.test(n.s.trim()) || !free(n)) continue
    let best = -1, bd = Infinity
    ps.forEach((d, di) => {
      if (di === ni || used.has(di) || !MATHY.test(d.s.trim()) || !free(d)) return
      const gap = n.y - d.y, hh = Math.max(n.h, d.h)
      if (gap < 0.6 * hh || gap > 2.2 * hh) return
      const cn = n.x + n.w / 2, cd = d.x + d.w / 2
      if (Math.abs(cn - cd) > Math.max(n.w, d.w) * 0.6 + 2 && Math.abs(n.x - d.x) > 2) return
      // a fraction sits on a line: some other piece has its baseline between the two (e.g. "(a)", "+", "=")
      const mid = ps.some((m, mi) => mi !== ni && mi !== di && m.s.trim() && m.y > d.y + gap * 0.15 && m.y < n.y - gap * 0.15 && Math.abs(m.x - n.x) < 260)
      if (!mid && !(small(n) && small(d))) return
      const dist = Math.abs(cn - cd) + gap * 0.1; if (dist < bd) { bd = dist; best = di }
    })
    if (best < 0) continue
    const d = ps[best]; used.add(ni); used.add(best)
    // the line it sits on: the nearest baseline between the two
    const between = ps.filter((m, mi) => !used.has(mi) && m.s.trim() && m.y > d.y && m.y < n.y).sort((a, b) => Math.abs(a.x - n.x) - Math.abs(b.x - n.x))[0]
    out.push({ s: ` \\frac{${n.s.trim()}}{${d.s.trim()}} `, x: Math.min(n.x, d.x), y: between ? between.y : (n.y + d.y) / 2, w: Math.max(n.w, d.w), h: Math.max(n.h, d.h) })
  }
  return [...ps.filter((p, i) => !used.has(i)), ...out]
}

function columnsOf(ps) {
  // blank vertical gutters across the page (ignoring wide headings) split it into columns
  const text = ps.filter(p => p.s.trim() && p.w > 0); if (text.length < 8) return [ps]
  const x0 = Math.min(...text.map(p => p.x)), x1 = Math.max(...text.map(p => p.x + p.w)), W = x1 - x0; if (W < 200) return [ps]
  const cov = new Uint8Array(Math.ceil(W) + 2)
  for (const p of text) { if (p.w > W * 0.45) continue; for (let x = Math.floor(p.x - x0); x < Math.ceil(p.x + p.w - x0); x++) cov[x] = 1 }
  const cuts = []; let st = -1
  for (let x = Math.floor(W * 0.12); x <= Math.ceil(W * 0.88); x++) { if (!cov[x] && st < 0) st = x; else if (cov[x] && st >= 0) { if (x - st >= 6) cuts.push(x0 + (st + x) / 2); st = -1 } }
  if (!cuts.length) return [ps]
  // a cut must really separate text: enough pieces on both sides along the page
  const good = cuts.filter(c => text.filter(p => p.x + p.w < c).length >= 5 && text.filter(p => p.x > c).length >= 5)
  if (!good.length) return [ps]
  const edges = [-Infinity, ...good, Infinity], cols = edges.slice(1).map(() => []), wide = []
  for (const p of ps) {
    const crosses = good.some(c => p.x < c - 1 && p.x + p.w > c + 1)
    if (crosses && p.s.trim()) { wide.push(p); continue }
    const cx = p.x + Math.min(p.w, 20) / 2; cols[edges.findIndex((e, i) => cx >= e && cx < edges[i + 1])].push(p)
  }
  return [wide, ...cols].filter(c => c.length)
}

function rowsOf(ps) {
  const rows = []
  for (const p of ps.filter(p => p.s.trim()).sort((a, b) => b.y - a.y)) {
    const r = rows.find(r => Math.abs(r.y - p.y) <= Math.max(2.5, p.h * 0.3)); if (r) r.parts.push(p); else rows.push({ y: p.y, parts: [p] })
  }
  return rows.sort((a, b) => b.y - a.y).map(r => r.parts.sort((a, b) => a.x - b.x).map(p => p.s).join(' ').replace(/\s+/g, ' ').replace(/(\d) \\frac/g, '$1\\frac').trim()).filter(Boolean)
}

// Running heads / page footers ("FRACTIONS [ 2 ]", "Page 3") repeat on most pages: drop them so they don't join a question.
export function dropRunningHeads(pages) {
  if (pages.length < 2) return pages.flat()
  const key = l => l.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim().toLowerCase(), seen = new Map()
  pages.forEach(ls => new Set(ls.filter(l => l.length <= 40).map(key)).forEach(k => seen.set(k, (seen.get(k) || 0) + 1)))
  const head = k => (seen.get(k) || 0) >= Math.max(2, Math.ceil(pages.length / 2)) && !/^(q?#[.)]|\(?[a-d]\)|(answer|ans|key|solution|sol)\b)/i.test(k) && /[a-z]{3,}/.test(k.replace(/\\[a-z]+/g, ''))
  return pages.flatMap(ls => ls.filter(l => !(l.length <= 40 && head(key(l)))))
}

// Book layouts put the options side by side and break lines anywhere: "(a ) 6⅙ (b) 6⅕ (c)" + "6⅖ (d) 6⅚".
// Give every option its own line so the question reader finds A–D.
const OPT = /\(\s*\(?\s*([a-dA-D])\s*\)/g
export function tidyPdfOptions(lines) {
  const fixed = lines.map(l => l.replace(OPT, (m, k) => `(${k.toLowerCase()})`)), out = []
  let last = ''                                                     // the option letter the last line belonged to
  for (let i = 0; i < fixed.length; i++) {
    let l = fixed[i]
    while (/\([a-d]\)\s*$/.test(l) && i + 1 < fixed.length && !/^\s*(q?\d+[.)]|\([a-d]\))/i.test(fixed[i + 1])) l += ' ' + fixed[++i]   // "(c)" at the end: its value is on the next line
    if (/^\s*q?\d+[.)]/i.test(l)) last = ''
    const labs = [...l.matchAll(/\(([a-d])\)/g)], letters = labs.map(m => m[1])
    const distinct = new Set(letters).size === letters.length
    const continues = labs.length >= 1 && last && labs[0].index > 0 && letters[0].charCodeAt(0) > last.charCodeAt(0)
    if (!distinct || !(labs.length >= 2 || continues)) { if (/^\s*\([a-d]\)/.test(l)) last = letters[0]; out.push(l); continue }
    const head = l.slice(0, labs[0].index).trim()
    if (head) { if (continues && out.length) out[out.length - 1] += ' ' + head; else out.push(head) }
    labs.forEach((m, j) => out.push(l.slice(m.index, j + 1 < labs.length ? labs[j + 1].index : undefined).trim()))
    last = letters[letters.length - 1]
  }
  return out
}

export function pdfLines(items) {
  const ps = (items || []).map(P).filter(p => p.s.length)
  return columnsOf(ps).flatMap(col => rowsOf(joinFractions(col)))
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
