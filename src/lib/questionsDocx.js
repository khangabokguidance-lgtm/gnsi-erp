/* global Buffer -- only used when atob is missing (Node tests) */
// questionsDocx.js — the questions of the preview as a real Word (.docx) file: numbered questions, figures, options laid out like the page,
// answers if asked, margins / font / size / columns from the preview's style. `docx` is loaded on demand.
import { mathToWord, pictureOf, withoutPictureRaw } from './mathText.js'
import { readStyle, MARGIN_MM, optionLayout, PAPERS, pageMm } from './wordLayout.js'

const decode = s => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
// "x<sup>2</sup> + H<sub>2</sub>O" → [{ text:'x' }, { text:'2', sup:true }, …]
export function htmlRuns(html) {
  const out = []; const on = { sup: false, sub: false, b: false, i: false, u: false }
  for (const part of String(html || '').split(/(<\/?(?:sup|sub|b|i|u)>)/)) {
    const tag = /^<(\/?)(sup|sub|b|i|u)>$/.exec(part)
    if (tag) on[tag[2]] = !tag[1]
    else if (part) { const t = decode(part.replace(/<[^>]*>/g, '')); if (t) out.push({ text: t, ...(on.sup ? { sup: true } : {}), ...(on.sub ? { sub: true } : {}), ...(on.b ? { b: true } : {}), ...(on.i ? { i: true } : {}), ...(on.u ? { u: true } : {}) }) }
  }
  return out
}

// width × height of a PNG or JPEG data URL (no decoding), or null
export function imageInfo(dataUrl) {
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(String(dataUrl || '')); if (!m) return null
  const bin = typeof atob === 'function' ? atob(m[2].slice(0, 200000)) : Buffer.from(m[2], 'base64').toString('binary')
  const b = Uint8Array.from(bin, c => c.charCodeAt(0)), png = m[1].toLowerCase() === 'png'
  if (png) return b.length > 24 ? { type: 'png', w: (b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19], h: (b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23], data: m[2] } : null
  for (let i = 2; i < b.length - 9;) {   // JPEG: find the start-of-frame marker
    if (b[i] !== 0xFF) { i++; continue }
    const mk = b[i + 1]
    if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) return { type: 'jpg', h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8], data: m[2] }
    i += 2 + ((b[i + 2] << 8) | b[i + 3])
  }
  return null
}
// A faint picture behind the text, centred on every page (how a Word watermark is made without the VML shape): put in the page header.
function watermarkRun(d, dataUrl) {
  const im = imageInfo(dataUrl); if (!im) return null
  const { ImageRun, HorizontalPositionRelativeFrom: HR, HorizontalPositionAlign: HA, VerticalPositionRelativeFrom: VR, VerticalPositionAlign: VA } = d
  return new ImageRun({ type: im.type, data: bytesOf(im.data), transformation: { width: 520, height: Math.round(520 * im.h / im.w) },
    floating: { horizontalPosition: { relative: HR.PAGE, align: HA.CENTER }, verticalPosition: { relative: VR.PAGE, align: VA.CENTER }, behindDocument: true, allowOverlap: true } })
}
const BORDERS = { thin: { style: 'single', size: 8, color: '333333', space: 18 }, double: { style: 'double', size: 6, color: '333333', space: 18 } }
const pageBorders = (d, kind) => { const e = BORDERS[kind === true ? 'thin' : kind]; if (!e) return {}; const edge = { ...e, style: e.style === 'double' ? d.BorderStyle.DOUBLE : d.BorderStyle.SINGLE }; return { borders: { pageBorders: { display: 'allPages', offsetFrom: 'page' }, pageBorderTop: edge, pageBorderBottom: edge, pageBorderLeft: edge, pageBorderRight: edge } } }
const bytesOf = b64 => (typeof Buffer !== 'undefined' ? Uint8Array.from(Buffer.from(b64, 'base64')) : Uint8Array.from(atob(b64), c => c.charCodeAt(0)))

export async function buildQuestionsDocx({ title = 'Questions', cards = [], startNo = 1, showAns = false, style: rawStyle, institute = '', watermarkPng = '' } = {}) {
  const d = await import('docx'), style = readStyle(rawStyle)
  const { Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, Footer, Header, PageNumber, PageOrientation } = d
  const size = Math.round(style.size * 2), font = style.font, NB = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, noBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB }
  const runs = (html, o = {}) => htmlRuns(html).flatMap(r => String(r.text).split('\n').map((t, i) => new TextRun({ break: i ? 1 : undefined, text: t, font, size, superScript: r.sup, subScript: r.sub, bold: o.bold || r.b, italics: o.italics || r.i, underline: r.u ? { type: 'single' } : undefined, color: o.color })))
  const pm = pageMm(style), colTwips = Math.round((pm.w - 2 * MARGIN_MM[style.margin] - (style.cols - 1) * 9) / style.cols * 56.7)
  const pic = (url, maxPx) => {
    const im = imageInfo(url); if (!im || !im.w || !im.h) return null
    const k = Math.min(1, maxPx / im.w, 230 / im.h)
    return new ImageRun({ type: im.type, data: bytesOf(im.data), transformation: { width: Math.max(8, Math.round(im.w * k)), height: Math.max(8, Math.round(im.h * k)) } })
  }
  const align = { justify: AlignmentType.JUSTIFIED, center: AlignmentType.CENTER, right: AlignmentType.RIGHT }[style.align] || AlignmentType.LEFT
  const body = []
  body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, border: { top: { style: BorderStyle.SINGLE, size: 8, color: '111111', space: 2 }, bottom: { style: BorderStyle.SINGLE, size: 8, color: '111111', space: 2 } }, shading: { fill: 'E4E5E9', type: 'clear', color: 'auto' },
    children: [new TextRun({ text: String(title).toUpperCase(), bold: true, font, size: Math.round(size * 0.9), characterSpacing: 20 })] }))
  const list = cards.filter(c => String(c.question || '').trim() || ['a', 'b', 'c', 'd'].some(k => String(c[k] || '').trim()))
  let lastPassage = ''
  list.forEach((c, i) => {
    const p = String(c.passage || '').trim()
    if (p && p !== lastPassage) { body.push(new Paragraph({ spacing: { before: 120, after: 60 }, alignment: align, children: [new TextRun({ text: 'Read the passage and answer the questions:', italics: true, bold: true, font, size })] }), new Paragraph({ spacing: { after: 100 }, alignment: align, children: runs(mathToWord(p)) })) }
    lastPassage = p
    body.push(new Paragraph({ spacing: { before: 100, after: 40, line: Math.round(240 * style.line) }, keepNext: true, alignment: align, indent: { left: 450, hanging: 450 },
      children: [new TextRun({ text: `${startNo + i}.\t`, bold: true, font, size }), ...runs(mathToWord(withoutPictureRaw(c.question)), { bold: style.boldQ })] }))
    const fig = c.image ? pic(c.image, Math.min(380, colTwips / 15)) : null
    if (fig) body.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, keepNext: true, children: [fig] }))
    const opts = ['a', 'b', 'c', 'd'].map(k => ({ k, raw: String(c[k] || '') }))
    const layout = optionLayout(opts.map(o => withoutPictureRaw(o.raw).length), style.opts)
    const cellKids = o => { const im = pictureOf(o.raw) ? pic(pictureOf(o.raw), 120) : null, right = showAns && String(c.ans || '').toUpperCase() === o.k.toUpperCase()
      return new Paragraph({ spacing: { after: 20 }, indent: layout === 'one' ? { left: 450 } : undefined, children: [new TextRun({ text: `(${o.k}) `, font, size, bold: right, color: right ? '15803D' : undefined }), ...(im ? [im, new TextRun({ text: ' ', font, size })] : []), ...runs(mathToWord(withoutPictureRaw(o.raw)), { bold: right, color: right ? '15803D' : undefined, italics: style.italicOpts })] }) }
    if (layout === 'one') opts.forEach(o => body.push(cellKids(o)))
    else {
      const n = layout === 'four' ? 4 : 2, rows = []
      for (let r = 0; r < opts.length; r += n) rows.push(new TableRow({ cantSplit: true, children: opts.slice(r, r + n).map(o => new TableCell({ width: { size: Math.floor(10000 / n), type: WidthType.PERCENTAGE }, borders: noBorders, children: [cellKids(o)] })) }))
      body.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, indent: { size: 450, type: WidthType.DXA }, borders: noBorders, rows }))
    }
    if (showAns) {
      const extra = [c.ans && `Ans: ${String(c.ans).toUpperCase()}`, c.topic && `Topic: ${c.topic}`, c.exp && `Exp: ${c.exp}`].filter(Boolean).join('   ')
      if (extra) body.push(new Paragraph({ spacing: { after: 40 }, indent: { left: 450 }, children: [new TextRun({ text: extra, font, size: Math.round(size * 0.85), color: '5D6B82' })] }))
    }
  })
  if (!list.length) body.push(new Paragraph({ children: [new TextRun({ text: 'No questions yet.', italics: true, font, size })] }))
  const m = Math.round(MARGIN_MM[style.margin] * 56.7), [bw, bh] = PAPERS[style.paper] || PAPERS.A4
  const edge = { style: BorderStyle.SINGLE, size: 8, color: '333333', space: 18 }
  const pageNo = style.pageNum === 'none' ? [] : style.pageNum === 'num' ? [new TextRun({ children: [PageNumber.CURRENT], font, size: 16, color: '555555' })]
    : [new TextRun({ text: 'Page ', font, size: 16, color: '555555' }), new TextRun({ children: [PageNumber.CURRENT], font, size: 16, color: '555555' }), new TextRun({ text: ' of ', font, size: 16, color: '555555' }), new TextRun({ children: [PageNumber.TOTAL_PAGES], font, size: 16, color: '555555' })]
  const footText = [style.footer || (institute || ''), ...(style.footer || institute ? [' · '] : [])].join('')
  const doc = new Document({
    creator: 'GNSI ERP', title,
    sections: [{ properties: { page: { size: { width: Math.round(bw * 56.7), height: Math.round(bh * 56.7), orientation: style.orient === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT }, margin: { top: m, bottom: m, left: m, right: m, header: 400, footer: 400 },
        ...(style.border ? pageBorders(d, true) : {}) }, ...(style.cols === 2 ? { column: { count: 2, space: 510 } } : {}) },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB', space: 3 } }, children: [...(watermarkPng ? [watermarkRun(d, watermarkPng)].filter(Boolean) : []), new TextRun({ text: style.header || title, font, size: 16, color: '222222' })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [...(footText.trim() ? [new TextRun({ text: footText, font, size: 16, color: '555555' })] : []), ...pageNo] })] }) },
      children: body }],
  })
  return Packer.toBlob(doc)
}

// ── A whole printed paper (or answer key) as .docx: letterhead, meta line, sections with their questions, sets one after another ──
// groups: [{ heading?: 'SET A', sections: [{ title, items: [{ no, question, a, b, c, d, ans, topic, level, exp, image, passage, head? }] }] }]
export async function buildPaperDocx({ title = 'Question paper', letterhead = [], meta = '', note = '', groups = [], key = false, showAns = false, notes = [], style: rawStyle, footer = '', pageBorder = 'none', watermarkPng = '' } = {}) {
  const d = await import('docx'), style = readStyle(rawStyle)
  const { Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, Footer, Header, PageNumber, PageOrientation, PageBreak, ShadingType } = d
  const size = Math.round(style.size * 2), font = style.font, NB = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, noBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB }
  const LB = { style: BorderStyle.SINGLE, size: 4, color: '999999' }, lined = { top: LB, bottom: LB, left: LB, right: LB }
  const runs = (html, o = {}) => htmlRuns(html).flatMap(r => String(r.text).split('\n').map((t, i) => new TextRun({ break: i ? 1 : undefined, text: t, font, size: o.size || size, superScript: r.sup, subScript: r.sub, bold: o.bold || r.b, italics: o.italics || r.i, underline: r.u ? { type: 'single' } : undefined, color: o.color })))
  const pm = pageMm(style), colTwips = Math.round((pm.w - 2 * MARGIN_MM[style.margin] - (style.cols - 1) * 9) / style.cols * 56.7)
  const pic = (url, maxPx) => { const im = imageInfo(url); if (!im || !im.w || !im.h) return null; const k = Math.min(1, maxPx / im.w, 230 / im.h); return new ImageRun({ type: im.type, data: bytesOf(im.data), transformation: { width: Math.max(8, Math.round(im.w * k)), height: Math.max(8, Math.round(im.h * k)) } }) }
  const align = { justify: AlignmentType.JUSTIFIED, center: AlignmentType.CENTER, right: AlignmentType.RIGHT }[style.align] || AlignmentType.LEFT
  const centred = (text, o = {}) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: o.after ?? 20 }, children: [new TextRun({ text, font, size: o.size || size, bold: o.bold, color: o.color, italics: o.italics })] })
  const bar = text => new Paragraph({ alignment: AlignmentType.CENTER, keepNext: true, spacing: { before: 140, after: 80 }, border: { top: { style: BorderStyle.SINGLE, size: 8, color: '111111', space: 2 }, bottom: { style: BorderStyle.SINGLE, size: 8, color: '111111', space: 2 } }, shading: { fill: 'E4E5E9', type: ShadingType.CLEAR, color: 'auto' }, children: [new TextRun({ text, bold: true, font, size: Math.round(size * 0.95) })] })

  const head = [], body = []
  letterhead.forEach((t, i) => head.push(centred(String(t), { bold: i === 0, size: i === 0 ? Math.round(size * 1.5) : Math.round(size * 0.95), after: i === 0 ? 20 : 10 })))
  if (meta) head.push(new Paragraph({ spacing: { before: 60, after: 100 }, border: { top: { style: BorderStyle.SINGLE, size: 6, color: '111111', space: 3 }, bottom: { style: BorderStyle.SINGLE, size: 6, color: '111111', space: 3 } }, children: [new TextRun({ text: meta, bold: true, font, size: Math.round(size * 0.9) })] }))
  if (note && !key) head.push(new Paragraph({ spacing: { after: 100 }, children: [new TextRun({ text: note, italics: true, font, size: Math.round(size * 0.9) })] }))

  let lastPassage = ''
  const questionBlocks = c => {
    const out = [], p = String(c.passage || '').trim()
    if (p && p !== lastPassage) out.push(new Paragraph({ spacing: { before: 120, after: 60 }, alignment: align, children: [new TextRun({ text: 'Read the passage and answer the questions:', italics: true, bold: true, font, size })] }), new Paragraph({ spacing: { after: 100 }, alignment: align, children: runs(mathToWord(p)) }))
    lastPassage = p
    if (c.head) out.push(new Paragraph({ spacing: { before: 100 }, keepNext: true, children: [new TextRun({ text: `Set by ${c.head}`, bold: true, font, size: Math.round(size * 0.85), color: '132A4F' })] }))
    out.push(new Paragraph({ spacing: { before: 100, after: 40, line: Math.round(240 * style.line) }, keepNext: true, alignment: align, indent: { left: 450, hanging: 450 },
      children: [new TextRun({ text: `${c.no}.\t`, bold: true, font, size }), ...runs(mathToWord(withoutPictureRaw(c.question)), { bold: style.boldQ })] }))
    const fig = c.image ? pic(c.image, Math.min(380, colTwips / 15)) : null
    if (fig) out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, keepNext: true, children: [fig] }))
    const opts = ['a', 'b', 'c', 'd'].map(k => ({ k, raw: String(c[k] || '') }))
    const layout = optionLayout(opts.map(o => withoutPictureRaw(o.raw).length), style.opts)
    const cell = o => { const im = pictureOf(o.raw) ? pic(pictureOf(o.raw), 120) : null, right = showAns && String(c.ans || '').toUpperCase() === o.k.toUpperCase(); return new Paragraph({ spacing: { after: 20 }, indent: layout === 'one' ? { left: 450 } : undefined, children: [new TextRun({ text: `(${o.k}) `, font, size, bold: right, color: right ? '15803D' : undefined }), ...(im ? [im, new TextRun({ text: ' ', font, size })] : []), ...runs(mathToWord(withoutPictureRaw(o.raw)), { italics: style.italicOpts, bold: right, color: right ? '15803D' : undefined })] }) }
    if (layout === 'one') opts.forEach(o => out.push(cell(o)))
    else { const n = layout === 'four' ? 4 : 2, rows = []; for (let r = 0; r < opts.length; r += n) rows.push(new TableRow({ cantSplit: true, children: opts.slice(r, r + n).map(o => new TableCell({ width: { size: Math.floor(10000 / n), type: WidthType.PERCENTAGE }, borders: noBorders, children: [cell(o)] })) })); out.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, indent: { size: 450, type: WidthType.DXA }, borders: noBorders, rows })) }
    if (showAns) { const extra = [c.ans && `Ans: ${String(c.ans).toUpperCase()}`, c.topic && `Topic: ${c.topic}`, c.exp && `Exp: ${withoutPictureRaw(c.exp)}`].filter(Boolean).join('   '); if (extra) out.push(new Paragraph({ spacing: { after: 40 }, indent: { left: 450 }, children: [new TextRun({ text: extra, font, size: Math.round(size * 0.85), color: '5D6B82' })] })) }
    return out
  }
  const KW = [7, 8, 25, 10, 50]   // widths of Q, Ans, Topic, Level, Explanation (percent)
  const th = (t, i) => new TableCell({ width: { size: KW[i], type: WidthType.PERCENTAGE }, shading: { fill: 'EEF1F6', type: ShadingType.CLEAR, color: 'auto' }, borders: lined, children: [new Paragraph({ children: [new TextRun({ text: t, bold: true, font, size: Math.round(size * 0.9) })] })] })
  const td = (html, bold, i = 4) => new TableCell({ width: { size: KW[i], type: WidthType.PERCENTAGE }, borders: lined, children: [new Paragraph({ children: runs(mathToWord(String(html ?? '')), { bold, size: Math.round(size * 0.9) }) })] })
  const keyTable = items => new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [new TableRow({ tableHeader: true, children: ['Q', 'Ans', 'Topic', 'Level', 'Explanation'].map(th) }), ...items.map(c => new TableRow({ cantSplit: true, children: [td(c.no, false, 0), td(String(c.ans || '').toUpperCase(), true, 1), td(c.topic || '', false, 2), td(c.level || '', false, 3), td(withoutPictureRaw(c.exp || ''), false, 4)] }))] })

  groups.forEach((g, gi) => {
    if (gi > 0) body.push(new Paragraph({ children: [new PageBreak()] }))
    if (g.heading) body.push(centred(g.heading, { bold: true, size: Math.round(size * 1.15), after: 60 }))
    for (const sec of g.sections || []) {
      body.push(bar(sec.title))
      if (!sec.items.length) body.push(new Paragraph({ children: [new TextRun({ text: 'No questions uploaded yet.', italics: true, font, size, color: '8A93A6' })] }))
      else if (key) body.push(keyTable(sec.items), new Paragraph({ spacing: { after: 60 }, children: [] }))
      else sec.items.forEach(c => body.push(...questionBlocks(c)))
    }
  })
  notes.forEach(t => body.push(new Paragraph({ spacing: { before: 100 }, alignment: AlignmentType.CENTER, children: [new TextRun({ text: t, bold: true, font, size: Math.round(size * 0.85), color: 'B42318' })] })))

  const m = Math.round(MARGIN_MM[style.margin] * 56.7), [bw, bh] = PAPERS[style.paper] || PAPERS.A4
  const pageProps = { size: { width: Math.round(bw * 56.7), height: Math.round(bh * 56.7), orientation: style.orient === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT }, margin: { top: m, bottom: m, left: m, right: m, header: 400, footer: 400 }, ...pageBorders(d, pageBorder) }
  const headers = { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'BBBBBB', space: 3 } }, children: [...(watermarkPng ? [watermarkRun(d, watermarkPng)].filter(Boolean) : []), new TextRun({ text: style.header || title, font, size: 16, color: '222222' })] })] }) }
  const footers = { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [...(footer ? [new TextRun({ text: footer + '   ·   ', font, size: 16, color: '555555' })] : []), new TextRun({ text: 'Page ', font, size: 16, color: '555555' }), new TextRun({ children: [PageNumber.CURRENT], font, size: 16, color: '555555' }), new TextRun({ text: ' of ', font, size: 16, color: '555555' }), new TextRun({ children: [PageNumber.TOTAL_PAGES], font, size: 16, color: '555555' })] })] }) }
  // the letterhead runs across the full page; the questions below it flow into columns (a continuous section break)
  const doc = new Document({
    creator: 'GNSI ERP', title,
    sections: [
      { properties: { page: pageProps }, headers, footers, children: head.length ? head : [new Paragraph({ children: [] })] },
      { properties: { type: d.SectionType.CONTINUOUS, page: pageProps, ...(style.cols === 2 && !key ? { column: { count: 2, space: 510 } } : {}) }, headers, footers, children: body },
    ],
  })
  return Packer.toBlob(doc)
}
