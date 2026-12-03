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
  if (/\.(txt|text|md)$/.test(n) || t === 'text/plain' || t === 'text/markdown') return 'text'
  if (/\.(png|jpe?g|gif|webp|bmp)$/.test(n) || /^image\/(png|jpe?g|gif|webp|bmp)$/.test(t)) return 'image'
  if (/\.(wmf|emf)$/.test(n)) return 'wmf'
  if (/\.doc$/.test(n)) return 'olddoc'
  if (/\.(xlsx|xls|xlsm|ods)$/.test(n)) return 'sheet'
  if (/\.(pptx|ppt|odp)$/.test(n)) return 'slides'
  if (/\.(rtf|odt|pages)$/.test(n)) return 'otherdoc'
  if (/\.(heic|heif|tiff?|svg|avif)$/.test(n) || /^image\//.test(t)) return 'otherimage'
  if (/\.(zip|rar|7z|tar|gz)$/.test(n)) return 'archive'
  if (/\.(html?|xml)$/.test(n) || t === 'text/html') return 'html'
  if (/^(video|audio)\//.test(t) || /\.(mp4|mov|avi|mkv|mp3|wav|m4a)$/.test(n)) return 'media'
  return 'unknown'
}
export const KIND_HELP = {
  wmf: 'Word WMF/EMF pictures cannot be opened — save as PNG.',
  olddoc: 'Old .doc files cannot be read — open in Word and Save As .docx.',
  sheet: 'Excel files cannot be read here — in Excel use Save As → CSV, or copy the questions into Word.',
  slides: 'PowerPoint files cannot be read — copy the questions into Word and save as .docx, or export the slides as PDF.',
  otherdoc: 'This document type cannot be read — open it in Word and Save As .docx, or save it as PDF.',
  otherimage: 'This picture type cannot be used — save it as PNG or JPG.',
  archive: 'A zip / archive cannot be opened here — unzip it and choose the files inside.',
  html: 'Web pages cannot be read — open it, copy the questions into Word and save as .docx.',
  media: 'Video and audio files cannot hold questions.',
  unknown: 'This kind of file is not supported. Use .docx, .pdf, .txt, .csv, .json or a picture.',
}
export const MAX_UPLOAD_BYTES = 30 * 1024 * 1024
// A reader's error → a sentence a teacher can act on (pdf.js, JSZip and the browser each word these differently).
export function readErrorText(e) {
  const m = String(e?.message || e || ''), n = String(e?.name || '')
  if (/password/i.test(n + m)) return 'it is password-protected — remove the password and try again'
  if (/invalid pdf|missing pdf|pdf header|unexpected server response/i.test(m + n)) return 'this PDF is damaged or not a real PDF'
  if (/zip|central directory|end of data|corrupt|not a valid|can't find end/i.test(m)) return 'this file is damaged or not a real Word file — open it in Word and save it again as .docx'
  if (/out of memory|allocation/i.test(m)) return 'the file is too big for this browser'
  return m.slice(0, 80) || 'could not be read'
}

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

// ── Lines the PDF draws instead of writing as text: fraction bars and the square-root sign ──
// A PDF text layer has no "√" and no fraction bar (the root sign is a small filled shape, the bar a thin line), so the numbers around them used to
// come out as loose digits. shapesFromOps() finds those shapes in the page's drawing commands; joinShapes() then wraps the text they enclose:
//   bar     → \frac{above}{below}          root → \sqrt{inside}  (a small number on its tick makes it \sqrt[3]{…})
// Inner shapes are done first, so nested fractions and roots (1 / (1 + 1/2), √(30 + √36)) come out nested too.
// fnArray / argsArray: page.getOperatorList(); OPS: pdfjs.OPS.
export function shapesFromOps(fnArray, argsArray, OPS) {
  const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]
  const stack = [[1, 0, 0, 1, 0, 0]], bars = [], roots = []
  const put = (pts, closed) => {
    if (pts.length === 2 && Math.abs(pts[0][1] - pts[1][1]) < 0.35) {                           // a horizontal line: a fraction bar
      const x0 = Math.min(pts[0][0], pts[1][0]), x1 = Math.max(pts[0][0], pts[1][0])
      if (x1 - x0 >= 2.5 && x1 - x0 <= 260) bars.push({ x0, x1, y: (pts[0][1] + pts[1][1]) / 2 })
      return
    }
    const ends = pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1.2
    if (pts.length < 8 || !(closed || ends)) return                                             // the root sign is a closed outline (filled) with a tick and a long top edge
    const ys = pts.map(q => q[1]), xs = pts.map(q => q[0]), yt = Math.max(...ys), yb = Math.min(...ys), minX = Math.min(...xs), maxX = Math.max(...xs)
    if (yt - yb < 5 || yt - yb > 60 || maxX - minX < 6) return
    const top = pts.filter(q => yt - q[1] < 0.35); if (top.length < 2) return
    const bl = Math.min(...top.map(q => q[0])), br = Math.max(...top.map(q => q[0]))
    if (br - bl < 3 || bl - minX < 1.5 || bl - minX > (yt - yb) * 0.9) return                    // a tick to the left of the bar
    roots.push({ x0: minX, bl, x1: br, yb, yt })
  }
  fnArray.forEach((f, i) => {
    const a = argsArray[i], m = stack[stack.length - 1]
    if (f === OPS.save) stack.push(m)
    else if (f === OPS.restore) { if (stack.length > 1) stack.pop() }
    else if (f === OPS.transform) stack[stack.length - 1] = mul(a, m)
    else if (f === OPS.constructPath && Array.isArray(a?.[0]) && Array.isArray(a?.[1])) {
      const ops = a[0], co = a[1]; let k = 0, cur = []
      const pt = (x, y) => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]]
      const flush = closed => { if (cur.length) put(cur, closed); cur = [] }
      for (const op of ops) {
        if (op === OPS.moveTo) { flush(false); cur.push(pt(co[k], co[k + 1])); k += 2 }
        else if (op === OPS.lineTo) { cur.push(pt(co[k], co[k + 1])); k += 2 }
        else if (op === OPS.curveTo) k += 6
        else if (op === OPS.curveTo2 || op === OPS.curveTo3) k += 4
        else if (op === OPS.rectangle) {
          flush(false); const x = co[k], y = co[k + 1], w = co[k + 2], h = co[k + 3]; k += 4
          if (Math.abs(h * m[3]) < 1.3 && Math.abs(w * m[0]) >= 2.5 && Math.abs(w * m[0]) <= 260) { const q = pt(x, y); bars.push({ x0: Math.min(q[0], q[0] + w * m[0]), x1: Math.max(q[0], q[0] + w * m[0]), y: q[1] + h * m[3] / 2 }) }
        } else if (op === OPS.closePath) flush(true)
      }
      flush(false)
    }
  })
  return { bars, roots }
}

// the part of a text piece that lies between x lo and hi (characters are placed in proportion to the piece's width)
function clipPiece(p, lo, hi) {
  if (p.x >= lo - 0.5 && p.x + p.w <= hi + 0.5) return { inside: p, outside: [] }
  const n = p.s.length, at = x => Math.max(0, Math.min(n, Math.round(n * (x - p.x) / (p.w || 1)))), a = at(lo), b = at(hi), part = (i, j) => p.s.slice(i, j)
  const mk = (i, j) => ({ ...p, s: part(i, j), x: p.x + p.w * i / n, w: p.w * (j - i) / n })
  const outside = [a > 0 ? mk(0, a) : null, b < n ? mk(b, n) : null].filter(q => q && q.s.trim())
  return { inside: mk(a, b), outside }
}

function joinShapes(ps, shapes) {
  if (!shapes || (!shapes.bars?.length && !shapes.roots?.length)) return ps
  let pieces = ps.map(p => ({ ...p })).filter(p => p.s.trim())
  const todo = [...(shapes.roots || []).map(r => ({ kind: 'root', r, w: r.x1 - r.bl })), ...(shapes.bars || []).map(b => ({ kind: 'bar', r: b, w: b.x1 - b.x0 }))].sort((a, b) => a.w - b.w)
  const text = s => s.map(p => p.s.trim()).join(' ').replace(/\s+/g, ' ').trim()
  const bodyH = (() => { const hs = pieces.map(p => p.h).sort((a, b) => a - b); return hs.length ? hs[hs.length >> 1] : 10 })()
  for (const t of todo) {
    if (t.kind === 'root') {
      const r = t.r, inside = [], keep = []
      for (const p of pieces) {
        const cx = p.x + p.w / 2, ok = p.y >= r.yb - 2 && p.y <= r.yt - 1
        if (!ok || cx < r.bl - 0.5 || cx > r.x1 + 0.5) { keep.push(p); continue }
        const c = clipPiece(p, r.bl - 0.5, r.x1 + 0.5); if (c.inside.s.trim()) inside.push(c.inside); keep.push(...c.outside)
      }
      if (!inside.length) continue
      const rest = [], idx = []
      for (const p of keep) { const cx = p.x + p.w / 2; if (cx >= r.x0 - 10 && cx <= r.bl - 1 && p.y > r.yb + (r.yt - r.yb) * 0.45 && /^\d{1,2}$/.test(p.s.trim()) && p.h <= bodyH * 0.85) idx.push(p); else rest.push(p) }
      inside.sort((a, b) => a.x - b.x)
      const base = inside.map(p => p.y).sort((a, b) => a - b)[inside.length >> 1]
      pieces = [...rest, { s: ` \\sqrt${idx.length ? `[${text(idx)}]` : ''}{${text(inside)}} `, x: r.x0, y: base, w: r.x1 - r.x0, h: Math.max(...inside.map(p => p.h)) }]
    } else {
      const b = t.r, reach = Math.max(13, Math.min(34, (b.x1 - b.x0) * 0.45)), num = [], den = [], keep = []
      for (const p of pieces) {
        const cx = p.x + p.w / 2
        if (cx < b.x0 - 1.5 || cx > b.x1 + 1.5 || /^[,.;:]+$/.test(p.s.trim())) { keep.push(p); continue }   // a comma or full stop after the fraction is not part of it
        const d = p.y - b.y
        if (d > 0.5 && d <= reach) num.push(p); else if (d < -0.5 && d >= -reach) den.push(p); else keep.push(p)
      }
      if (!num.length || !den.length) continue
      // only the row nearest the bar: pieces of the next option or the next line (which can also lie within reach) must not join the fraction
      const near = (list, dir) => { const s = [...list].sort((a, c) => dir * (a.y - c.y)), y0 = s[0].y, out = []; for (const p of s) (Math.abs(p.y - y0) <= 3.2 ? out : keep).push(p); return out }
      const N = near(num, 1), D = near(den, -1)
      const flat = list => list.sort((a, c) => (Math.abs(a.y - c.y) > 2.5 ? c.y - a.y : a.x - c.x))
      pieces = [...keep, { s: ` \\frac{${text(flat(N))}}{${text(flat(D))}} `, x: Math.min(b.x0, ...N.map(p => p.x), ...D.map(p => p.x)), y: b.y - 3.3, w: b.x1 - b.x0, h: Math.max(...N.map(p => p.h), ...D.map(p => p.h)) }]
    }
  }
  return pieces
}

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

export function pdfLines(items, shapes = null) {
  const ps = joinShapes((items || []).map(P).filter(p => p.s.length), shapes)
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
