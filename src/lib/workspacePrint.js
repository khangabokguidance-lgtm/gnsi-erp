// workspacePrint.js — the printable page of a Writer document: A4, margins, letterhead header, footer and page numbers on every
// page, page breaks, contents list, and the fonts embedded (Save as PDF keeps the Mayek letters on any computer).
import { headingsOf } from './workspacePaper.js'

// The page frame, as a picture the size of the page (the same drawing as the editor's border).
const borderUrl = kind => {
  const rect = (i, w) => `<rect x='${i}' y='${i}' width='${210 - 2 * i}' height='${297 - 2 * i}' fill='none' stroke='%231e3a5f' stroke-width='${w}'/>`
  const body = kind === 'double' ? rect(6, 0.5) + rect(8, 0.25) : kind === 'thick' ? rect(7, 1.6) : kind === 'thin' ? rect(7, 0.5) : ''
  return `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 210 297' preserveAspectRatio='none'>${body}</svg>")`
}
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export const tocHtml = json => {
  const hs = headingsOf(json)
  if (!hs.length) return '<p><em>Contents (add headings)</em></p>'
  return `<div class="toc"><div class="toc-t">Contents</div>${hs.map(h => `<div style="margin-left:${(h.level - 1) * 14}px">${esc(h.text)}</div>`).join('')}</div>`
}

/** Full HTML document. fonts: { mayek, bmei } base64 strings. */
export function buildPrintHtml({ title = 'Document', bodyHtml = '', json = null, settings = {}, inst = {}, logoSrc = '', margin = 20, landscape = false, fonts = {}, size = [210, 297], columns = 1 }) {
  const s = settings
  const notes = []
  const body = bodyHtml.replace(/<div data-toc[^>]*>\s*<\/div>/g, tocHtml(json)).replace(/<sup[^>]*data-fn="([^"]*)"[^>]*><\/sup>/g, (_m, t) => { notes.push(t); return `<sup class="fnr">${notes.length}</sup>` })
    + (notes.length ? `<div class="fns"><b>Notes</b><ol>${notes.map(t => `<li>${t}</li>`).join('')}</ol></div>` : '')
  const pw = landscape ? size[1] : size[0], ph = landscape ? size[0] : size[1]
  const head = s.headerOn ? `<div class="hd">${s.logo && logoSrc ? `<img src="${logoSrc}" alt="">` : ''}<div><b>${s.inst ? esc(inst.name) : ''}</b>${s.inst && inst.address ? `<div class="sm">${esc(inst.address)}</div>` : ''}${s.headerText ? `<div class="sm">${esc(s.headerText)}</div>` : ''}</div></div>` : ''
  const content = `<div class="content">${body}</div>`
  const foot = s.footerOn ? `<div class="ft">${esc(s.footerText || [inst.address, inst.phone].filter(Boolean).join(' · '))}</div>` : ''
  // The letterhead and footer sit in a table's head and foot, which the browser repeats on every printed page.
  const wrap = head || foot ? `<table class="l">${head ? `<thead><tr><td>${head}</td></tr></thead>` : ''}${foot ? `<tfoot><tr><td>${foot}</td></tr></tfoot>` : ''}<tbody><tr><td>${content}</td></tr></tbody></table>` : content
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
${fonts.mayek ? `@font-face{font-family:'Noto Sans Meetei Mayek';src:url(data:font/ttf;base64,${fonts.mayek}) format('truetype')}` : ''}
${fonts.bmei ? `@font-face{font-family:'Bmei04';src:url(data:font/ttf;base64,${fonts.bmei}) format('truetype')}` : ''}
@page{size:${landscape ? size[1] : size[0]}mm ${landscape ? size[0] : size[1]}mm;margin:${margin}mm;${s.border ? `background:${borderUrl(s.border)} -${margin}mm -${margin}mm/${pw}mm ${ph}mm no-repeat;` : ''}${s.pageNums ? `@bottom-right{content:"Page " counter(page) " of " counter(pages);font:9pt Calibri,Arial,sans-serif;color:#555}` : ''}}
*{box-sizing:border-box}body{margin:0;font-family:Calibri,Carlito,'Segoe UI','Noto Sans Meetei Mayek',sans-serif;font-size:12pt;line-height:1.5;color:#111}
.hd{display:flex;gap:10px;align-items:center;border-bottom:1.5px solid #1e3a5f;padding-bottom:2mm;margin-bottom:4mm;font-size:13pt}.hd img{height:13mm}.hd .sm{font-size:9pt;color:#444}
.ft{font-size:9pt;color:#555;border-top:1px solid #bbb;padding-top:1.5mm;margin-top:4mm}
table.l{width:100%;margin:0;border-collapse:collapse;height:100%}table.l>thead>tr>td,table.l>tbody>tr>td,table.l>tfoot>tr>td{border:0;padding:0}
table{border-collapse:collapse;width:100%;margin:6px 0}td,th{border:1px solid #666;padding:4px 7px;vertical-align:top}th{background:#eef2f7}
img{max-width:100%}h1,h2,h3{break-after:avoid}p{margin:0 0 6px}blockquote{border-left:3px solid #bbb;margin:6px 0;padding-left:10px;color:#444}
ul[data-type=taskList]{list-style:none;padding-left:4px}ul[data-type=taskList] li{display:flex;gap:6px}
[data-page-break],.pgbrk{break-after:page;height:0;border:0;margin:0}.toc{border:1px solid #ccc;padding:8px 12px;margin:8px 0}.toc-t{font-weight:700;margin-bottom:4px}
tr{break-inside:avoid}
.fns{margin-top:10mm;border-top:1px solid #999;padding-top:3mm;font-size:9.5pt;break-inside:avoid}.fns ol{margin:3px 0 0;padding-left:18px}.fnr{font-size:.7em;color:#1d4ed8}
${columns > 1 ? `.content{column-count:${columns};column-gap:10mm}` : ''}table,[data-page-break]{column-span:all}
.wml{position:fixed;left:50%;top:50%;width:120mm;height:auto;transform:translate(-50%,-50%);opacity:.08;z-index:-2;max-width:none}
.wm{position:fixed;left:0;right:0;top:42%;text-align:center;font-size:96pt;font-weight:800;color:rgba(100,116,139,.15);transform:rotate(-30deg);z-index:-1}
</style></head><body>${s.wmLogo !== false && logoSrc ? `<img class="wml" src="${logoSrc}" alt="">` : ''}${s.watermark ? `<div class="wm">${esc(s.watermark)}</div>` : ''}${wrap}</body></html>`
}

export function printDocument(opts) {
  const f = document.createElement('iframe')
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(f)
  f.srcdoc = buildPrintHtml(opts)
  f.onload = () => {
    const w = f.contentWindow
    setTimeout(() => { w.focus(); w.print(); setTimeout(() => f.remove(), 60000) }, 400)
  }
}
