// workspaceDocx.js — TipTap document JSON → a .docx file (headings, text styles, lists, tables, pictures, links).
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Table, TableRow, TableCell, WidthType, ExternalHyperlink, ImageRun, BorderStyle } from 'docx'

const HEAD = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6]
const ALIGN = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }

const halfPoints = s => { const m = /([\d.]+)\s*(pt|px)?/.exec(String(s || '')); return m ? Math.round(parseFloat(m[1]) * (m[2] === 'px' ? 0.75 : 1) * 2) : undefined }
const hex = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); return m ? m[1].toUpperCase() : undefined }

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

function inline(nodes = []) {
  const out = []
  for (const n of nodes) {
    if (n.type === 'hardBreak') { out.push(new TextRun({ break: 1 })); continue }
    if (n.type !== 'text') continue
    const run = new TextRun({ text: n.text, ...runStyle(n.marks) })
    const link = (n.marks || []).find(m => m.type === 'link')
    out.push(link ? new ExternalHyperlink({ link: link.attrs.href, children: [new TextRun({ text: n.text, ...runStyle(n.marks), style: 'Hyperlink', color: '1D4ED8', underline: {} })] }) : run)
  }
  return out
}

function para(n, extra = {}) {
  return new Paragraph({ children: inline(n.content), alignment: ALIGN[n.attrs?.textAlign], ...extra })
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
    default: return (n.content || []).flatMap(c => block(c, ctx))
  }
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
      shading: c.type === 'tableHeader' ? { fill: 'F1F4F9', type: 'clear', color: 'auto' } : undefined,
      children: cellBlocks(c),
    })),
  }))
  return new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } })
}

export function toDocxDocument(json) {
  const children = (json?.content || []).flatMap(n => block(n))
  return new Document({ sections: [{ properties: { page: { size: { width: 11906, height: 16838 } } }, children: children.length ? children : [new Paragraph('')] }] })
}

export async function exportDocx(json, title) {
  const blob = await Packer.toBlob(toDocxDocument(json))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = `${title || 'document'}.docx`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
