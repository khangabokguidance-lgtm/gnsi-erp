// workspaceDocx.js — TipTap document JSON → a .docx file (headings, text styles, lists, tables, pictures, links).
import JSZip from 'jszip'
import { Document, Packer, Header, Footer, PageNumber, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, ExternalHyperlink, ImageRun, FootnoteReferenceRun, BorderStyle, HorizontalPositionRelativeFrom, HorizontalPositionAlign, VerticalPositionRelativeFrom, VerticalPositionAlign } from 'docx'

const HEAD = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6]
const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }

const halfPoints = s => { const m = /([\d.]+)\s*(pt|px)?/.exec(String(s || '')); return m ? Math.round(parseFloat(m[1]) * (m[2] === 'px' ? 0.75 : 1) * 2) : undefined }
const hex = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (m) return m[1].toUpperCase(); const r = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(c || ''); return r ? [r[1], r[2], r[3]].map(x => (+x).toString(16).padStart(2, '0')).join('').toUpperCase() : undefined }

export function runStyle(marks = []) {
  const o = {}
  for (const m of marks) {
    if (m.type === 'bold') o.bold = true
    else if (m.type === 'italic') o.italics = true
    else if (m.type === 'underline') o.underline = {}
    else if (m.type === 'strike') o.strike = true
    else if (m.type === 'subscript') o.subScript = true
    else if (m.type === 'superscript') o.superScript = true
    else if (m.type === 'highlight') o.shading = { fill: hex(m.attrs?.color) || 'FFF2A8', type: 'clear', color: 'auto' }
    else if (m.type === 'textStyle') {
      if (m.attrs?.color) o.color = hex(m.attrs.color)
      if (m.attrs?.fontFamily) o.font = String(m.attrs.fontFamily).split(',')[0].replace(/["']/g, '').trim()
      if (m.attrs?.fontSize) o.size = halfPoints(m.attrs.fontSize)
    }
  }
  return o
}

function dataImage(src) {
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(src || '')
  if (!m) return null
  const bin = atob(m[2]); const data = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i)
  return { data, type: m[1].toLowerCase().replace('jpeg', 'jpg') }
}

let FOOT = []   // footnote texts of the document being built
function inline(nodes = []) {
  const out = []
  for (const n of nodes) {
    if (n.type === 'footnote') { FOOT.push(String(n.attrs?.text || '')); out.push(new FootnoteReferenceRun(FOOT.length)); continue }
    if (n.type === 'hardBreak') { out.push(new TextRun({ break: 1 })); continue }
    if (n.type !== 'text') continue
    const run = new TextRun({ text: n.text, ...runStyle(n.marks) })
    const link = (n.marks || []).find(m => m.type === 'link')
    out.push(link ? new ExternalHyperlink({ link: link.attrs.href, children: [new TextRun({ text: n.text, ...runStyle(n.marks), style: 'Hyperlink', color: '1D4ED8', underline: {} })] }) : run)
  }
  return out
}

function para(n, extra = {}) {
  const lh = parseFloat(n.attrs?.lineHeight), ind = n.attrs?.indent || 0
  return new Paragraph({ children: inline(n.content), alignment: ALIGN[n.attrs?.textAlign], spacing: (lh || n.attrs?.spaceBefore != null || n.attrs?.spaceAfter != null) ? { ...(lh ? { line: Math.round(lh * 240) } : {}), ...(n.attrs?.spaceBefore != null ? { before: Math.round(n.attrs.spaceBefore * 20) } : {}), ...(n.attrs?.spaceAfter != null ? { after: Math.round(n.attrs.spaceAfter * 20) } : {}) } : undefined, ...(ind ? { indent: { left: ind * 720 } } : {}), ...extra })
}

function block(n, ctx = {}) {
  switch (n.type) {
    case 'paragraph': return [para(n, ctx.para)]
    case 'heading': return [para(n, { ...ctx.para, heading: HEAD[(n.attrs?.level || 1) - 1] })]
    case 'blockquote': return (n.content || []).flatMap(c => block(c, { para: { indent: { left: 540 }, border: { left: { style: BorderStyle.SINGLE, size: 12, color: 'CBD5E1', space: 8 } } } }))
    case 'codeBlock': return [new Paragraph({ children: [new TextRun({ text: (n.content || []).map(c => c.text || '').join(''), font: 'Consolas' })] })]
    case 'horizontalRule': return [new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '888888', space: 1 } } })]
    case 'bulletList': case 'orderedList': case 'taskList': return list(n, ctx.level || 0)
    case 'image': {
      const img = dataImage(n.attrs?.src)
      if (!img) return [new Paragraph({ children: [new TextRun({ text: '[picture]' })] })]
      return [new Paragraph({ children: [new ImageRun({ data: img.data, type: img.type, transformation: { width: 480, height: 270 } })] })]
    }
    case 'table': return [table(n)]
    case 'pageBreak': return [new Paragraph({ pageBreakBefore: true, children: [] })]
    case 'toc': return tocParas(ctx.json)
    default: return (n.content || []).flatMap(c => block(c, ctx))
  }
}

function tocParas(json) {
  const hs = []
  const walk = x => { if (x.type === 'heading') hs.push({ level: x.attrs?.level || 1, text: (x.content || []).map(c => c.text || '').join('') }); else (x.content || []).forEach(walk) }
  walk(json || {})
  return [new Paragraph({ children: [new TextRun({ text: 'Contents', bold: true })] }), ...hs.filter(h => h.text.trim()).map(h => new Paragraph({ indent: { left: (h.level - 1) * 360 }, children: [new TextRun({ text: h.text })] }))]
}

function list(n, level) {
  const out = []
  let i = 0
  for (const item of n.content || []) {
    i++
    for (const [k, c] of (item.content || []).entries()) {
      if (c.type === 'bulletList' || c.type === 'orderedList' || c.type === 'taskList') { out.push(...list(c, level + 1)); continue }
      const lead = n.type === 'orderedList' ? `${i}. ` : n.type === 'taskList' ? (item.attrs?.checked ? '☑ ' : '☐ ') : '• '
      const kids = inline(c.content)
      out.push(new Paragraph({ children: k === 0 ? [new TextRun({ text: lead }), ...kids] : kids, indent: { left: 360 + level * 360, hanging: k === 0 ? 260 : 0 }, alignment: ALIGN[c.attrs?.textAlign] }))
    }
  }
  return out
}

const cellBlocks = c => { const b = (c.content || []).flatMap(x => block(x)); return b.length ? b : [new Paragraph('')] }

function table(n) {
  const rows = (n.content || []).map(r => new TableRow({
    children: (r.content || []).map(c => new TableCell({
      columnSpan: c.attrs?.colspan > 1 ? c.attrs.colspan : undefined,
      rowSpan: c.attrs?.rowspan > 1 ? c.attrs.rowspan : undefined,
      shading: c.attrs?.backgroundColor ? { fill: hex(c.attrs.backgroundColor) || 'FFFFFF', type: 'clear', color: 'auto' } : c.type === 'tableHeader' ? { fill: 'F1F4F9', type: 'clear', color: 'auto' } : undefined,
      children: cellBlocks(c),
    })),
  }))
  return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } })
}

const MARGIN_MM = { Normal: 20, Narrow: 12, Wide: 30 }
const mm = v => Math.round(v * 56.7)
const SIZES_MM = { A4: [210, 297], A3: [297, 420], A5: [148, 210], Letter: [216, 279], Legal: [216, 356] }

const pageBorder = kind => {
  const k = { thin: { style: BorderStyle.SINGLE, size: 6 }, thick: { style: BorderStyle.SINGLE, size: 24 }, double: { style: BorderStyle.DOUBLE, size: 6 } }[kind]
  if (!k) return {}
  const edge = { ...k, color: '1E3A5F', space: 24 }
  return { borders: { pageBorders: { display: 'allPages', offsetFrom: 'page' }, pageBorderTop: edge, pageBorderBottom: edge, pageBorderLeft: edge, pageBorderRight: edge } }
}

export function toDocxDocument(json, extra = {}) {
  const { settings = {}, inst = {}, logo = '' } = extra
  FOOT = []
  const children = (json?.content || []).flatMap(n => block(n, { json }))
  const m = mm(MARGIN_MM[settings.margin] || 20)
  const landscape = !!settings.landscape
  const headKids = []
  if (settings.headerOn) {
    if (settings.logo && logo) { try { const b = atob(logo); const d = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) d[i] = b.charCodeAt(i); headKids.push(new Paragraph({ children: [new ImageRun({ data: d, type: 'jpg', transformation: { width: 50, height: 50 } })] })) } catch { /* no logo */ } }
    if (settings.inst && inst.name) headKids.push(new Paragraph({ children: [new TextRun({ text: inst.name, bold: true, size: 26 })] }), new Paragraph({ children: [new TextRun({ text: inst.address || '', size: 18 })] }))
    if (settings.headerText) headKids.push(new Paragraph({ children: [new TextRun({ text: settings.headerText, size: 18 })] }))
  }
  const footKids = []
  if (settings.footerOn) footKids.push(new Paragraph({ children: [new TextRun({ text: settings.footerText || [inst.address, inst.phone].filter(Boolean).join(' · '), size: 18 })] }))
  if (settings.pageNums) footKids.push(new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES], size: 18 })] }))
  if (extra.wmLogoPng) {
    try {
      const b = atob(extra.wmLogoPng), d = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) d[i] = b.charCodeAt(i)
      headKids.push(new Paragraph({ children: [new ImageRun({ type: 'png', data: d, transformation: { width: 380, height: 380 },
        floating: { horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, align: HorizontalPositionAlign.CENTER }, verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, align: VerticalPositionAlign.CENTER }, behindDocument: true, allowOverlap: true } })] }))
    } catch { /* picture could not be read: skip the watermark */ }
  }
  const footnotes = Object.fromEntries(FOOT.map((t, i) => [i + 1, { children: [new Paragraph({ children: [new TextRun({ text: t, size: 18 })] })] }]))
  // Embed the Meetei Mayek fonts the text uses, so it still looks right on a computer that does not have them (Word and LibreOffice).
  const used = JSON.stringify(json || {})
  const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0))
  const fonts = []
  if (extra.fonts?.bmei && /bmei04/i.test(used)) fonts.push({ name: 'Bmei04', data: bytes(extra.fonts.bmei) })
  if (extra.fonts?.mayek && /noto sans meetei mayek/i.test(used)) fonts.push({ name: 'Noto Sans Meetei Mayek', data: bytes(extra.fonts.mayek) })
  return new Document({ ...(fonts.length ? { fonts } : {}), ...(FOOT.length ? { footnotes } : {}), sections: [{
    properties: { page: { size: { width: mm((SIZES_MM[settings.size] || SIZES_MM.A4)[0]), height: mm((SIZES_MM[settings.size] || SIZES_MM.A4)[1]), orientation: landscape ? 'landscape' : 'portrait' }, margin: { top: m, bottom: m, left: m, right: m }, ...pageBorder(settings.border) }, column: settings.columns > 1 ? { count: settings.columns, space: 567 } : undefined },
    headers: headKids.length ? { default: new Header({ children: headKids }) } : undefined,
    footers: footKids.length ? { default: new Footer({ children: footKids }) } : undefined,
    children: children.length ? children : [new Paragraph('')],
  }] })
}

// The docx library writes the embedded font's key in lowercase; Word writes it in uppercase and LibreOffice only reads it that way.
// "Embed fonts" is switched on so the fonts stay in the file when it is saved again.
export async function fixFontEmbedding(blob) {
  const zip = await JSZip.loadAsync(blob.arrayBuffer ? await blob.arrayBuffer() : blob)
  const ft = zip.file('word/fontTable.xml'), st = zip.file('word/settings.xml')
  if (!ft) return blob
  zip.file('word/fontTable.xml', (await ft.async('string')).replace(/w:fontKey="(\{[^"]+\})"/g, (_, k) => `w:fontKey="${k.toUpperCase()}"`))
  if (st) {
    const xml = await st.async('string')
    if (!xml.includes('embedTrueTypeFonts')) zip.file('word/settings.xml', xml.replace(/(<w:settings\b[^>]*>)/, '$1<w:embedTrueTypeFonts/>'))
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' })
}

export async function exportDocx(json, title, extra) {
  const blob = await fixFontEmbedding(await Packer.toBlob(toDocxDocument(json, extra)))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = `${title || 'document'}.docx`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
