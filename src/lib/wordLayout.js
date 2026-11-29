// wordLayout.js — what the Word-style preview needs (pure, unit-tested): A4 geometry, paper style, and cutting the questions into pages.
export const MM = 96 / 25.4                      // CSS pixels per millimetre
export const PAGE_MM = { w: 210, h: 297 }
export const MARGIN_MM = { narrow: 12, normal: 18, wide: 25 }
export const FONTS = [
  ['Times New Roman', "'Times New Roman',Times,serif"], ['Arial', 'Arial,Helvetica,sans-serif'], ['Calibri', "Calibri,Carlito,Arial,sans-serif"],
  ['Georgia', 'Georgia,serif'], ['Cambria', "Cambria,Georgia,serif"], ['Verdana', 'Verdana,Geneva,sans-serif'],
]
export const WP_DEFAULTS = { font: 'Times New Roman', size: 12, boldQ: false, italicOpts: false, align: 'left', line: 1.3, margin: 'normal', cols: 1, opts: 'auto', zoom: 100 }
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
export function readStyle(raw) {
  let o = {}; try { o = typeof raw === 'string' ? JSON.parse(raw) : raw || {} } catch { o = {} }
  const s = { ...WP_DEFAULTS, ...o }
  return { font: FONTS.some(f => f[0] === s.font) ? s.font : WP_DEFAULTS.font, size: clamp(Number(s.size) || 12, 8, 20), boldQ: !!s.boldQ, italicOpts: !!s.italicOpts, align: s.align === 'justify' ? 'justify' : 'left',
    line: clamp(Number(s.line) || 1.3, 1, 2.2), margin: MARGIN_MM[s.margin] ? s.margin : 'normal', cols: s.cols === 2 ? 2 : 1, opts: ['auto', 'four', 'two', 'one'].includes(s.opts) ? s.opts : 'auto', zoom: clamp(Number(s.zoom) || 100, 40, 200) }
}
export const stackOf = name => (FONTS.find(f => f[0] === name) || FONTS[0])[1]

// the printable box of a page and of one column, in CSS pixels
export function geometry(style) {
  const m = MARGIN_MM[style.margin] * MM, w = PAGE_MM.w * MM, h = PAGE_MM.h * MM, gap = 9 * MM
  const header = 10 * MM, footer = 9 * MM          // running header and the page number line live inside the margins' band
  const colW = (w - 2 * m - (style.cols - 1) * gap) / style.cols
  return { pageW: w, pageH: h, margin: m, colW, colGap: gap, bodyH: h - 2 * m - header - footer, header, footer }
}

// heights = pixel height of every block (question) in order; avail = height of one column. Blocks never split; a block taller than a column
// gets a column of its own. Returns pages: [{ cols: [[blockIndex…], …] }] — `cols` columns per page, filled column by column like Word.
export function paginate(heights, avail, cols = 1, firstCut = 0) {
  const slots = []                                  // one entry per column slot
  const capOf = n => Math.max(40, avail - (n < cols ? firstCut : 0))   // the first page's columns are shorter when a title banner sits above them
  let cur = [], used = 0, cap = capOf(0)
  const closeSlot = () => { slots.push(cur); cur = []; used = 0; cap = capOf(slots.length) }
  heights.forEach((h, i) => {
    if (cur.length && used + h > cap) closeSlot()
    cur.push(i); used += h
  })
  if (cur.length || !slots.length) slots.push(cur)
  const pages = []
  for (let i = 0; i < slots.length; i += cols) { const c = slots.slice(i, i + cols); while (c.length < cols) c.push([]); pages.push({ cols: c }) }
  return pages
}

// which layout the options use: four in a row when they are short, two rows of two, or one per line
export const optionLayout = (lengths, mode = 'auto') => {
  if (mode !== 'auto') return mode
  const len = Math.max(0, ...lengths)
  return len <= 11 ? 'four' : len <= 27 ? 'two' : 'one'
}

// the CSS of the page sheet for a style; every size follows the style so the on-screen page and the printout agree
export function sheetCss(style) {
  const g = geometry(style), pt = style.size
  return `.wp-sheet{width:${g.pageW}px;height:${g.pageH}px;background:#fff;box-shadow:0 2px 12px rgba(15,27,46,.25);position:relative;box-sizing:border-box;font-family:${stackOf(style.font)};font-size:${pt}pt;line-height:${style.line};color:#111}
.wp-body{position:absolute;left:${g.margin}px;right:${g.margin}px;top:${g.margin + g.header}px;height:${g.bodyH}px;display:flex;gap:${g.colGap}px}
.wp-col{width:${g.colW}px;flex:none}.wp-run{position:absolute;left:${g.margin}px;right:${g.margin}px;top:${g.margin * 0.6}px;text-align:center;font-size:${Math.max(8, pt - 3)}pt;letter-spacing:.04em;border-bottom:.7pt solid #bbb;padding-bottom:3px;color:#222}
.wp-no{position:absolute;left:0;right:0;bottom:${g.margin * 0.55}px;text-align:center;font-size:${Math.max(8, pt - 3)}pt;color:#222}
.wp-q{margin:0 0 ${Math.round(pt * 0.9)}px;text-align:${style.align};${style.boldQ ? '' : ''}}.wp-q .qt{display:flex;gap:6px;font-weight:${style.boldQ ? 700 : 400}}.wp-q .qn{min-width:${Math.round(pt * 2)}px;font-weight:700}
.wp-o{margin:2px 0 0 ${Math.round(pt * 2) + 6}px;${style.italicOpts ? 'font-style:italic;' : ''}}.wp-o.four{display:flex;gap:14px;flex-wrap:wrap}.wp-o.two{display:grid;grid-template-columns:1fr 1fr;gap:1px 14px}.wp-o.one{display:block}
.wp-ban{border:1px solid #111;background:#e4e5e9;text-align:center;font-variant:small-caps;font-weight:800;letter-spacing:.03em;padding:3px 6px;margin-bottom:8px}.wp-ok{font-weight:800;color:#15803d;background:#dcfce7;border-radius:3px;padding:0 3px}
.wp-q img{max-width:100%;max-height:60mm}.wp-warn{font:11px system-ui,sans-serif;color:#b45309;margin:2px 0 0 ${Math.round(pt * 2) + 6}px}`
}
