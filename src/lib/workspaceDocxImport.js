// workspaceDocxImport.js — read a Word file (.docx) and notice the Bmei04 font in it. mammoth drops fonts, so the file is read directly:
// every run knows its font (run, style or document default). Text in the Bmei04 font becomes Unicode Meetei Mayek ('convert') or stays
// as letters tagged with the Bmei04 font ('tag'). Runs with no font that look like Bmei04 keystrokes are treated the same way.
import JSZip from 'jszip'
import { convertBmeiLine, isBmeiText } from './bmeiDetect.js'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const kids = (el, n) => (el ? [...el.children].filter(c => c.localName === n) : [])
const first = (el, n) => kids(el, n)[0]
const wv = (el, n) => first(el, n)?.getAttributeNS(W, 'val')
const on = (el, n) => { const x = first(el, n); if (!x) return false; const v = x.getAttributeNS(W, 'val'); return v !== '0' && v !== 'false' && v !== 'none' }
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
export const isBmeiFontName = n => /bmei/i.test(n || '')
const parse = async (zip, name) => { const f = zip.file(name); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null }

function fontOf(rPr) {
  const f = first(rPr, 'rFonts'); if (!f) return ''
  return f.getAttributeNS(W, 'ascii') || f.getAttributeNS(W, 'hAnsi') || f.getAttributeNS(W, 'cs') || f.getAttributeNS(W, 'eastAsia') || ''
}

function readStyles(doc) {
  const map = new Map(); let def = ''
  if (!doc) return { map, def }
  def = fontOf(first(first(doc.documentElement, 'docDefaults') && first(first(doc.documentElement, 'docDefaults'), 'rPrDefault'), 'rPr'))
  for (const s of kids(doc.documentElement, 'style')) {
    map.set(s.getAttributeNS(W, 'styleId'), { font: fontOf(first(s, 'rPr')), based: wv(s, 'basedOn'), name: (wv(s, 'name') || '').toLowerCase(), size: wv(first(s, 'rPr'), 'sz') })
  }
  return { map, def }
}
const styleFont = (styles, id) => { for (let i = 0; id && i < 6; i++) { const s = styles.map.get(id); if (!s) return ''; if (s.font) return s.font; id = s.based } return '' }
const headingLevel = (styles, id) => { const s = styles.map.get(id); const m = /^heading\s*([1-6])$/.exec(s?.name || id?.toLowerCase().replace(/\s/g, '') || '') || /^heading([1-6])$/i.exec(id || ''); return m ? +m[1] : 0 }

function readNumbering(doc) {
  const bullets = new Map()      // numId -> true when bullets
  if (!doc) return bullets
  const abs = new Map()
  for (const a of kids(doc.documentElement, 'abstractNum')) abs.set(a.getAttributeNS(W, 'abstractNumId'), wv(first(a, 'lvl'), 'numFmt') === 'bullet')
  for (const n of kids(doc.documentElement, 'num')) bullets.set(n.getAttributeNS(W, 'numId'), !!abs.get(wv(n, 'abstractNumId')))
  return bullets
}

function runInfo(r, ctx, pFont) {
  const rPr = first(r, 'rPr')
  const font = fontOf(rPr) || styleFont(ctx.styles, wv(rPr, 'rStyle')) || pFont || ctx.styles.def
  const props = {
    b: on(rPr, 'b'), i: on(rPr, 'i'), u: on(rPr, 'u'), s: on(rPr, 'strike'),
    sz: wv(rPr, 'sz') ? +wv(rPr, 'sz') / 2 : 0,
    color: /^[0-9a-f]{6}$/i.test(wv(rPr, 'color') || '') ? wv(rPr, 'color') : '',
    va: wv(rPr, 'vertAlign') || '', hl: !!wv(rPr, 'highlight') && wv(rPr, 'highlight') !== 'none',
  }
  return { font, props }
}

const propKey = p => [p.b, p.i, p.u, p.s, p.sz, p.color, p.va, p.hl].join('|')

function segHtml(seg, mode, st) {
  let text = seg.text, font = seg.font
  const fontBmei = isBmeiFontName(font)
  const guess = !fontBmei && isBmeiText(text)
  if (fontBmei) st.bmeiRuns++
  else if (guess) st.guessedRuns++
  const bmei = fontBmei || guess
  if (bmei && mode === 'convert') { text = convertBmeiLine(text); font = '' }
  else if (bmei) font = 'Bmei04'
  else if (!/^(calibri|arial|times new roman|georgia|verdana|courier new)$/i.test(font || '')) font = ''
  const p = seg.props
  const style = [font && `font-family:${font}`, p.sz && `font-size:${p.sz}pt`, p.color && `color:#${p.color}`].filter(Boolean).join(';')
  let h = esc(text)
  if (style) h = `<span style="${style}">${h}</span>`
  if (p.va === 'superscript') h = `<sup>${h}</sup>`; else if (p.va === 'subscript') h = `<sub>${h}</sub>`
  if (p.hl) h = `<mark>${h}</mark>`
  if (p.s) h = `<s>${h}</s>`
  if (p.u) h = `<u>${h}</u>`
  if (p.i) h = `<em>${h}</em>`
  if (p.b) h = `<strong>${h}</strong>`
  if (seg.href) h = `<a href="${esc(seg.href)}">${h}</a>`
  return h
}

function paragraph(p, ctx) {
  const pPr = first(p, 'pPr')
  const pStyle = wv(pPr, 'pStyle')
  const pFont = fontOf(first(pPr, 'rPr')) || styleFont(ctx.styles, pStyle)
  const segs = []
  const push = (text, info, href) => {
    if (!text) return
    const last = segs[segs.length - 1]
    if (last && last.font === info.font && propKey(last.props) === propKey(info.props) && last.href === href) last.text += text
    else segs.push({ text, font: info.font, props: info.props, href })
  }
  let breakBefore = false, extra = ''
  const walk = (node, href) => {
    for (const c of node.children) {
      if (c.localName === 'hyperlink') {
        const rid = c.getAttributeNS(R, 'id')
        walk(c, rid ? ctx.rels.get(rid) : href)
      } else if (c.localName === 'r') {
        const info = runInfo(c, ctx, pFont)
        for (const t of c.children) {
          if (t.localName === 't') push(t.textContent, info, href)
          else if (t.localName === 'tab') push('    ', info, href)
          else if (t.localName === 'br') { if (t.getAttributeNS(W, 'type') === 'page') breakBefore = true; else push('\n', info, href) }
          else if (t.localName === 'drawing' || t.localName === 'pict') extra += image(t, ctx)
        }
      } else if (c.localName === 'smartTag' || c.localName === 'sdt' || c.localName === 'sdtContent' || c.localName === 'ins') walk(c, href)
    }
  }
  walk(p, '')
  const inner = segs.map(s => segHtml(s, ctx.mode, ctx.st)).join('').replace(/\n/g, '<br>') + extra
  ctx.st.paragraphs++
  const lvl = headingLevel(ctx.styles, pStyle)
  const jc = wv(pPr, 'jc'); const align = { center: 'center', right: 'right', both: 'justify', left: '' }[jc] || ''
  const style = align ? ` style="text-align:${align}"` : ''
  const num = first(pPr, 'numPr')
  const numId = num && wv(num, 'numId')
  const html = lvl ? `<h${lvl}${style}>${inner}</h${lvl}>` : `<p${style}>${inner || ''}</p>`
  return { html, breakBefore, numId: numId && numId !== '0' ? numId : '', inner: `<p${style}>${inner}</p>` }
}

function image(el, ctx) {
  const blip = el.getElementsByTagNameNS('*', 'blip')[0]
  const rid = blip?.getAttributeNS(R, 'embed')
  const src = rid && ctx.images.get(ctx.rels.get(rid))
  if (src === undefined) return ''
  if (!src) { ctx.st.skippedImages++; return '' }
  ctx.st.images++
  return `<img src="${src}">`
}

function blocks(parent, ctx) {
  const out = []
  let list = null
  const flush = () => { if (list) { out.push(`<${list.tag}>${list.items.join('')}</${list.tag}>`); list = null } }
  for (const c of parent.children) {
    if (c.localName === 'p') {
      const r = paragraph(c, ctx)
      if (r.breakBefore) { flush(); out.push('<div data-page-break></div>') }
      if (r.numId) {
        const tag = ctx.bullets.get(r.numId) ? 'ul' : 'ol'
        if (!list || list.id !== r.numId) { flush(); list = { id: r.numId, tag, items: [] } }
        list.items.push(`<li>${r.inner}</li>`)
      } else { flush(); out.push(r.html) }
    } else if (c.localName === 'tbl') {
      flush()
      const rows = kids(c, 'tr').map(tr => `<tr>${kids(tr, 'tc').map(tc => {
        const span = +(wv(first(tc, 'tcPr'), 'gridSpan') || 1)
        const body = blocks(tc, ctx).join('') || '<p></p>'
        return `<td${span > 1 ? ` colspan="${span}"` : ''}>${body}</td>`
      }).join('')}</tr>`).join('')
      out.push(`<table><tbody>${rows}</tbody></table>`)
    } else if (c.localName === 'sdt') { flush(); const content = first(c, 'sdtContent'); if (content) out.push(...blocks(content, ctx)) }
  }
  flush()
  return out
}

/** { html, stats } — mode: 'convert' (Bmei04 → Unicode) or 'tag' (keep letters, Bmei04 font). */
export async function docxToHtml(arrayBuffer, { mode = 'convert' } = {}) {
  const zip = await JSZip.loadAsync(arrayBuffer)
  const docXml = await parse(zip, 'word/document.xml')
  if (!docXml) throw new Error('This is not a Word (.docx) file.')
  const styles = readStyles(await parse(zip, 'word/styles.xml'))
  const bullets = readNumbering(await parse(zip, 'word/numbering.xml'))
  const rels = new Map()
  const relDoc = await parse(zip, 'word/_rels/document.xml.rels')
  if (relDoc) for (const r of relDoc.documentElement.children) rels.set(r.getAttribute('Id'), r.getAttribute('Target')?.replace(/^\//, '').replace(/^word\//, ''))
  const images = new Map()
  let budget = 6 * 1024 * 1024
  for (const target of new Set(rels.values())) {
    if (!/^media\/.+\.(png|jpe?g|gif|bmp)$/i.test(target || '')) continue
    const f = zip.file('word/' + target); if (!f) continue
    const b64 = await f.async('base64')
    const type = /png$/i.test(target) ? 'png' : /gif$/i.test(target) ? 'gif' : /bmp$/i.test(target) ? 'bmp' : 'jpeg'
    if (b64.length > budget || b64.length > 2.5 * 1024 * 1024) { images.set(target, ''); continue }
    budget -= b64.length; images.set(target, `data:image/${type};base64,${b64}`)
  }
  const st = { paragraphs: 0, bmeiRuns: 0, guessedRuns: 0, images: 0, skippedImages: 0 }
  const body = first(docXml.documentElement, 'body')
  const html = blocks(body, { styles, bullets, rels, images, mode, st }).join('')
  return { html, stats: st }
}

export const importSummary = (name, st, mode) => {
  const found = st.bmeiRuns + st.guessedRuns
  const bits = [`“${name}” opened — ${st.paragraphs} paragraphs`]
  if (found) bits.push(`Bmei04 text found in ${found} place${found > 1 ? 's' : ''}${st.guessedRuns ? ` (${st.guessedRuns} spotted by its letters, not its font)` : ''} → ${mode === 'convert' ? 'converted to Unicode Meetei Mayek' : 'kept in the Bmei04 font'}`)
  else bits.push('no Bmei04 text found')
  if (st.skippedImages) bits.push(`${st.skippedImages} large picture(s) left out`)
  return bits.join('. ') + '.'
}
