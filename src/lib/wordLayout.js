// wordLayout.js — what the Word-style preview needs (pure, unit-tested): A4 geometry, paper style, and cutting the questions into pages.
export const MM = 96 / 25.4                      // CSS pixels per millimetre
export const PAGE_MM = { w: 210, h: 297 }
export const PAPERS = { A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6] }
export const pageMm = style => { const [w, h] = PAPERS[style?.paper] || PAPERS.A4; return style?.orient === 'landscape' ? { w: h, h: w } : { w, h } }
export const MARGIN_MM = { narrow: 12, normal: 18, wide: 25 }
export const FONTS = [
  ['Times New Roman', "'Times New Roman',Times,serif"], ['Arial', 'Arial,Helvetica,sans-serif'], ['Calibri', "Calibri,Carlito,Arial,sans-serif"],
  ['Georgia', 'Georgia,serif'], ['Cambria', "Cambria,Georgia,serif"], ['Verdana', 'Verdana,Geneva,sans-serif'],
]
export const WP_DEFAULTS = { font: 'Times New Roman', size: 12, boldQ: false, italicOpts: false, align: 'left', line: 1.3, margin: 'normal', cols: 1, opts: 'auto', zoom: 100,
  paper: 'A4', orient: 'portrait', header: '', footer: '', pageNum: 'full', border: false, watermark: '', ruler: true, spread: 1, night: false, spell: false, fig: 'm' }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export function readStyle(raw) {
  let o = {}; try { o = typeof raw === 'string' ? JSON.parse(raw) : raw || {} } catch { o = {} }
  const s = { ...WP_DEFAULTS, ...o }
  return { font: FONTS.some(f => f[0] === s.font) ? s.font : WP_DEFAULTS.font, size: clamp(Number(s.size) || 12, 8, 20), boldQ: !!s.boldQ, italicOpts: !!s.italicOpts, align: ['justify', 'center', 'right'].includes(s.align) ? s.align : 'left',
    line: clamp(Number(s.line) || 1.3, 1, 2.2), paper: PAPERS[s.paper] ? s.paper : 'A4', orient: s.orient === 'landscape' ? 'landscape' : 'portrait', header: String(s.header || '').slice(0, 120), footer: String(s.footer || '').slice(0, 120),
    pageNum: ['full', 'num', 'none'].includes(s.pageNum) ? s.pageNum : 'full', border: !!s.border, watermark: String(s.watermark || '').slice(0, 40), ruler: s.ruler !== false, spread: s.spread === 2 ? 2 : 1, night: !!s.night, spell: !!s.spell, fig: ['s', 'm', 'l'].includes(s.fig) ? s.fig : 'm', margin: MARGIN_MM[s.margin] ? s.margin : 'normal', cols: s.cols === 2 ? 2 : 1, opts: ['auto', 'four', 'two', 'one'].includes(s.opts) ? s.opts : 'auto', zoom: clamp(Number(s.zoom) || 100, 40, 200) }
}
export const stackOf = name => (FONTS.find(f => f[0] === name) || FONTS[0])[1]

// the printable box of a page and of one column, in CSS pixels
export function geometry(style) {
  const pm = pageMm(style), m = MARGIN_MM[style.margin] * MM, w = pm.w * MM, h = pm.h * MM, gap = 9 * MM
  const header = 10 * MM, footer = 9 * MM          // running header and the page number line live inside the margins' band
  const colW = (w - 2 * m - (style.cols - 1) * gap) / style.cols
  return { pageW: w, pageH: h, margin: m, colW, colGap: gap, bodyH: h - 2 * m - header - footer, header, footer }
}

// heights = pixel height of every block (question) in order; avail = height of one column. Blocks never split; a block taller than a column
// gets a column of its own. Returns pages: [{ cols: [[blockIndex…], …] }] — `cols` columns per page, filled column by column like Word.
export function paginate(heights, avail, cols = 1, firstCut = 0, breaks = new Set()) {
  const slots = []                                  // one entry per column slot
  const capOf = n => Math.max(40, avail - (n < cols ? firstCut : 0))   // the first page's columns are shorter when a title banner sits above them
  let cur = [], used = 0, cap = capOf(0)
  const closeSlot = () => { slots.push(cur); cur = []; used = 0; cap = capOf(slots.length) }
  heights.forEach((h, i) => {
    if (breaks.has(i) && (cur.length || slots.length % cols)) {            // a manual page break: finish this page, whatever is left of it
      if (cur.length) closeSlot()
      while (slots.length % cols) { slots.push([]); cap = capOf(slots.length) }
    }
    if (cur.length && used + h > cap) closeSlot()
    cur.push(i); used += h
  })
  if (cur.length || !slots.length) slots.push(cur)
  const pages = []
  for (let i = 0; i < slots.length; i += cols) { const c = slots.slice(i, i + cols); while (c.length < cols) c.push([]); pages.push({ cols: c }) }
  return pages
}

// which layout the options use: four in a row when they are short, two rows of two, or one per line
export const optionLayout = (lengths, mode = 'auto', hasPic = false) => {
  if (mode !== 'auto') return mode
  if (hasPic) return 'pic'   // figure options (non-verbal reasoning): four equal picture cells with the letter under each
  const len = Math.max(0, ...lengths)
  return len <= 11 ? 'four' : len <= 27 ? 'two' : 'one'
}

// the CSS of the page sheet for a style; every size follows the style so the on-screen page and the printout agree
// figure question sizes (question figure / answer figures), in mm: small, medium (default), large
export const FIG_MM = { s: [22, 15], m: [30, 20], l: [55, 30] }
export function sheetCss(style) {
  const g = geometry(style), pt = style.size, [fq, fo] = FIG_MM[style.fig] || FIG_MM.m
  return `.wp-sheet{width:${g.pageW}px;height:${g.pageH}px;background:#fff;box-shadow:0 2px 12px rgba(15,27,46,.25);position:relative;box-sizing:border-box;font-family:${stackOf(style.font)};font-size:${pt}pt;line-height:${style.line};color:#111}
.wp-body{position:absolute;left:${g.margin}px;right:${g.margin}px;top:${g.margin + g.header}px;height:${g.bodyH}px;display:flex;gap:${g.colGap}px}
.wp-col{width:${g.colW}px;flex:none}.wp-run{position:absolute;left:${g.margin}px;right:${g.margin}px;top:${g.margin * 0.6}px;text-align:center;font-size:${Math.max(8, pt - 3)}pt;letter-spacing:.04em;border-bottom:.7pt solid #bbb;padding-bottom:3px;color:#222}
.wp-no{position:absolute;left:0;right:0;bottom:${g.margin * 0.55}px;text-align:center;font-size:${Math.max(8, pt - 3)}pt;color:#222}
.wp-q{margin:0 0 ${Math.round(pt * 0.9)}px;text-align:${style.align};${style.boldQ ? '' : ''}}.wp-q .qt{display:flex;gap:6px;font-weight:${style.boldQ ? 700 : 400}}.wp-q .qn{min-width:${Math.round(pt * 2)}px;font-weight:700}
.wp-o{margin:2px 0 0 ${Math.round(pt * 2) + 6}px;${style.italicOpts ? 'font-style:italic;' : ''}}.wp-o.four{display:flex;gap:14px;flex-wrap:wrap}.wp-o.two{display:grid;grid-template-columns:1fr 1fr;gap:1px 14px}.wp-o.one{display:block}.wp-fr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:0 14px;align-items:center;margin:4px 0 0 ${Math.round(pt * 2) + 6}px}.wp-fr .wp-fq img{width:100%;max-height:${fq}mm;object-fit:contain;display:block}.wp-fr .wp-o.pic{margin-left:0;border-left:1px solid #999;padding-left:10px}.wp-o.pic{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:2mm 3mm;margin-left:${Math.round(pt * 2) + 6}px}.wp-o.pic>span{display:flex;flex-direction:column-reverse;align-items:center;gap:1mm;text-align:center;min-width:0}.wp-o.pic>span>span:first-child{text-transform:uppercase;font-size:.85em}.wp-o.pic img.oi{width:100%;height:auto;max-height:${fo}mm;object-fit:contain;border:.6pt solid #333;background:#fff}
.wp-ban{border:1px solid #111;background:#e4e5e9;text-align:center;font-variant:small-caps;font-weight:800;letter-spacing:.03em;padding:3px 6px;margin-bottom:8px}.wp-ok{font-weight:800;color:#15803d;background:#dcfce7;border-radius:3px;padding:0 3px}
.wp-wm{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:96px;font-weight:800;letter-spacing:.05em;color:rgba(0,0,0,.07);transform:rotate(-35deg);pointer-events:none;white-space:nowrap;overflow:hidden}
.wp-q img{max-width:100%;max-height:${Math.max(fq, 40)}mm}.wp-warn{font:11px system-ui,sans-serif;color:#b45309;margin:2px 0 0 ${Math.round(pt * 2) + 6}px}`
}

// ── Review: counts ──
const bare = t => String(t || '').replace(/\[\[img:[^\]]*\]\]/g, ' ').replace(/\\[A-Za-z]+/g, ' ').replace(/[{}^_]/g, ' ')
export function countWords(cards) {
  let words = 0, chars = 0, questions = 0
  for (const c of cards) {
    if (!(String(c.question || '').trim() || ['a', 'b', 'c', 'd'].some(k => String(c[k] || '').trim()))) continue
    questions++
    for (const k of ['question', 'a', 'b', 'c', 'd', 'passage']) { const t = bare(c[k]).replace(/\s+/g, ' ').trim(); if (t) { words += t.split(' ').length; chars += t.length } }
  }
  return { words, chars, questions }
}

// ── Find & Replace over the questions of the preview ──
export const FIND_FIELDS = ['question', 'a', 'b', 'c', 'd', 'exp']
const rx = (find, { cs = false, ww = false } = {}) => new RegExp((ww ? '(?<![\\p{L}\\p{N}_])' : '') + String(find).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (ww ? '(?![\\p{L}\\p{N}_])' : ''), 'gu' + (cs ? '' : 'i'))
// → [{ id, field, n }] in paper order, one entry per field that holds the text
export function findHits(cards, find, o = {}) {
  if (!String(find || '').trim()) return []
  const out = []
  for (const c of cards) for (const f of FIND_FIELDS) { const t = String(c[f] || '').replace(/\[\[img:[^\]]*\]\]/g, '\u0000'), m = t.match(rx(find, o)); if (m) out.push({ id: c.id, field: f, n: m.length }) }
  return out
}
export function replaceInCard(card, field, find, repl, o = {}) {
  const t = String(card[field] || ''), pics = t.match(/\[\[img:[^\]]*\]\]/g) || []; let k = 0
  return t.replace(/\[\[img:[^\]]*\]\]/g, '\u0000').replace(rx(find, o), () => repl).replace(/\u0000/g, () => pics[k++] || '')
}

// ── Save as text / copy: the questions in the format the paste box reads back ──
export function cardsToPlain(cards, startNo = 1, showAns = true) {
  const pic = t => String(t || '').replace(/\[\[img:[^\]]*\]\]/g, '').trim()
  return cards.filter(c => String(c.question || '').trim() || ['a', 'b', 'c', 'd'].some(k => String(c[k] || '').trim())).map((c, i) =>
    `Q${startNo + i}. ${pic(c.question)}\n${['a', 'b', 'c', 'd'].map(k => `${k.toUpperCase()}) ${pic(c[k])}`).join('\n')}${showAns && c.ans ? `\nAns: ${String(c.ans).toUpperCase()}` : ''}${showAns && c.exp ? `\nExp: ${c.exp}` : ''}`).join('\n\n')
}
