// missionSainikPages.js — lay a printed paper out in a fixed page format: exactly 8 or 12 pages (booklet sizes), nothing else.
// The browser decides page breaks when it prints, so the count can't be known or fixed in advance. Instead the paper is built
// page by page here: every page is a fixed A4 box holding two columns; questions are added until the page is full, then the next
// page starts. The result is static HTML (no script), so the preview, the paper editor and Print all show the same pages.
//   • up to 8 pages of content  → padded with ROUGH WORK pages to 8
//   • 9–12 pages                → padded to 12; if it is only just over 8 it is shrunk a little to fit 8 instead
//   • more than 12 pages        → shrunk (down to a readable minimum); if it still does not fit, the result says so
// Browser only (needs layout). `pickTarget` is pure.

export const PAGE_SIZES = [8, 12]
export const pickTarget = (pages, sizes = PAGE_SIZES) => sizes.find(n => pages <= n) ?? null

const PAGE_CSS = `@page{size:A4;margin:0}
/* Same glyph widths on screen and in print: on Windows Chrome the screen rounds each letter's width while print does not, so a page measured as full
   on screen came out taller in print and its last blocks slid into a clipped 3rd column. */
html,body,.pg,.pg *{text-rendering:geometricPrecision!important;-webkit-font-smoothing:auto}
.pg{box-sizing:border-box;width:210mm;height:296.5mm;padding:11mm 10mm 0;position:relative;overflow:hidden;display:flex;flex-direction:column;break-after:page;page-break-after:always;background:#fff}
.pg:last-child{break-after:auto;page-break-after:auto}
.pgh{flex:none}.pgc{flex:1;min-height:0;column-fill:auto}.pg.front .pgc{column-count:1!important;column-rule:none!important}
.pgc .figgrid{column-span:none!important}.pgc .fgr{overflow:hidden}
.pgf{flex:none;height:11mm;margin-top:1mm;border-top:.5pt solid #b9c0cf;display:flex;justify-content:space-between;align-items:flex-start;padding-top:1.6mm;font:700 7.6pt Arial,Helvetica,sans-serif;color:#4a5366;letter-spacing:.04em}
.pg.blank .pgc{column-count:1!important;column-rule:none!important;display:flex;flex-direction:column}
.pg.blank .rw{font:800 11pt Arial,Helvetica,sans-serif;letter-spacing:.2em;color:#4a5366;border-bottom:1.2pt solid #4a5366;padding-bottom:1.5mm;margin-bottom:3mm}
.pg.blank .ln{flex:1;background:repeating-linear-gradient(to bottom,transparent 0,transparent 8.4mm,#c9cfdb 8.4mm,#c9cfdb 8.7mm);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet.paged{padding:0!important;min-height:0!important;width:auto!important;box-shadow:none!important;background:none!important;margin:0 auto!important}
.sheet.paged>.run,.sheet.paged>.pgno{display:none!important}
@media screen{.sheet.paged .pg{margin:0 auto 16px;box-shadow:0 4px 22px rgba(15,27,46,.28)}.pgwarn{max-width:210mm;margin:0 auto 10px;padding:8px 12px;border:1.5px solid #b91c1c;border-radius:8px;background:#fff1f0;color:#b91c1c;font:700 13px Arial,sans-serif}}
@media print{html,body{background:#fff!important;margin:0!important;padding:0!important}.pgwarn{display:none!important}}`

const HEAD = '.sec,.ins,.pass,.by'
const FIG_ROWS = 4   // figure questions per piece
// The browser's print layout can come out a little taller than the on-screen layout measured here (text metrics, scaling), and pages are
// packed right up to the edge — so the last block of a column then slid into a 3rd column and was clipped. Pages are therefore measured
// with this much room kept free at the bottom; the room is given back in the finished pages, so printing has a safety margin.
export const SLACK = '12mm'
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()))

// html: a full paper document (as the builder's `shell` makes it, without the auto-print script).
// → { html, pages, target, scale, ok, sheets: [{ pages, target, scale, ok }] }
export async function paginateHtml(html, { sizes = PAGE_SIZES, minScale = 0.7, shrinkTo = 0.9 } = {}) {
  const fr = document.createElement('iframe')
  fr.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;visibility:hidden'
  document.body.appendChild(fr)
  try {
    const d = fr.contentDocument
    d.open(); d.write(html); d.close()
    if (d.readyState !== 'complete') await new Promise(r => fr.addEventListener('load', r, { once: true }))
    await Promise.all([d.fonts?.ready, ...[...d.images].map(i => i.decode?.().catch(() => {}))].filter(Boolean))
    const style = d.createElement('style'); style.id = 'paged-css'; style.textContent = PAGE_CSS; d.head.appendChild(style)
    const sheets = []
    for (const sheet of [...d.querySelectorAll('.sheet')]) {
      const body = sheet.children[1], cols = body?.querySelector(':scope > .cols')
      if (!cols) continue   // the simple one-column layout has no columns to paginate: left as it is
      sheets.push(await paginateSheet(d, sheet, body, cols, { sizes, minScale, shrinkTo }))
    }
    const out = '<!doctype html>\n' + d.documentElement.outerHTML
    const bad = sheets.find(s => !s.ok)
    return { html: out, sheets, pages: sheets.map(s => s.pages).join('+'), target: sheets.map(s => s.target).join('+'), ok: !bad }
  } finally { fr.remove() }
}

async function paginateSheet(d, sheet, body, cols, { sizes, minScale, shrinkTo }) {
  const kids = [...body.children]
  const fronts = kids.filter(k => k.matches('.cover, .bk'))
  const pre = kids.filter(k => !fronts.includes(k) && kids.indexOf(k) < kids.indexOf(cols))
  const post = kids.filter(k => kids.indexOf(k) > kids.indexOf(cols))
  const running = sheet.querySelector(':scope > .run')?.textContent || ''
  // Read the column settings once, now: `cols` is taken out of the document while pages are built, and a live computed style of a detached node is empty.
  const cs0 = getComputedStyle(cols)
  const cs = { columnCount: cs0.columnCount, columnGap: cs0.columnGap, columnRuleStyle: cs0.columnRuleStyle, columnRuleWidth: cs0.columnRuleWidth, columnRuleColor: cs0.columnRuleColor }
  // A run of figure questions is ONE block (.figgrid). Taller than a page it would be clipped, so cut it into short pieces that
  // each repeat the column heading; the pages then take as many pieces as fit.
  const splitFig = g => {
    const kids = [...g.children], at = kids.findIndex(k => k.matches('.fgr'))
    if (at < 0 || kids.filter(k => k.matches('.fgr')).length <= FIG_ROWS) return [g]
    const hd = kids.find(k => k.matches('.fgh')), rows = []
    let hold = []
    kids.slice(at > 0 && kids[at - 1].matches('.fgi') ? at - 1 : at).forEach(k => { hold.push(k); if (k.matches('.fgr')) { rows.push(hold); hold = [] } })
    const out = []
    for (let i = 0; i < rows.length; i += FIG_ROWS) {
      const piece = g.cloneNode(false)
      if (i === 0) piece.append(...kids.slice(0, at > 0 && kids[at - 1].matches('.fgi') ? at - 1 : at))
      else if (hd) piece.append(hd.cloneNode(true))
      piece.append(...rows.slice(i, i + FIG_ROWS).flat()); out.push(piece)
    }
    return out
  }
  const nodes = [...cols.children].flatMap(n => n.matches('.figgrid') ? splitFig(n) : [n])
  const groups = []; let hold = []
  for (const n of nodes) { if (n.matches(HEAD)) hold.push(n); else { groups.push([...hold, n]); hold = [] } }
  if (hold.length) groups.push(hold)
  if (post.length) groups.push(post)   // the closing notes travel together, after the last question
  const make = (cls = '') => {
    const pg = d.createElement('div'); pg.className = 'pg ' + cls
    const h = d.createElement('div'); h.className = 'pgh'
    const c = d.createElement('div'); c.className = 'pgc'
    c.style.columnCount = cs.columnCount === 'auto' ? '2' : cs.columnCount; c.style.columnGap = cs.columnGap === 'normal' ? '7mm' : cs.columnGap; c.style.columnRule = cs.columnRuleStyle === 'none' ? 'none' : `${cs.columnRuleWidth} ${cs.columnRuleStyle} ${cs.columnRuleColor}`
    const f = d.createElement('div'); f.className = 'pgf'
    pg.append(h, c, f); return { pg, h, c, f }
  }
  // A node pushed into a 3rd column (or below the page) starts at or past the right edge of the page's column area.
  // Bounding boxes, not scrollWidth: they stay right when the page is shrunk with zoom.
  // A block can be split across two columns, so its own box is not enough: look at its parts (each row / line block) too.
  const overflows = (c, g) => { const r = c.getBoundingClientRect(); return g.some(n => [n, ...n.children].some(e => [...e.getClientRects()].some(b => b.width > 0 && (b.left >= r.right - 2 || b.top >= r.bottom - 1)))) }
  // Safety net, checked on the finished pages with every nested element: anything that still sits in a 3rd column (it would be clipped
  // at the page edge when printed) is moved, with everything after it, to the top of the next page. Runs until nothing spills.
  const spills = (c, n) => { const r = c.getBoundingClientRect(); return [n, ...n.querySelectorAll('*')].some(e => [...e.getClientRects()].some(b => b.width > 0 && (b.left >= r.right - 2 || b.top >= r.bottom - 1))) }
  let pages = []
  const layout = scale => {
    pages = []
    const zoom = scale === 1 ? '' : String(scale)
    const add = cls => { const p = make(cls); if (zoom) { p.h.style.zoom = zoom; p.c.style.zoom = zoom } p.c.style.marginBottom = SLACK; pages.push(p); return p }
    fronts.forEach(f => { const p = add('front'); p.c.append(f) })
    let cur = add('')
    pre.forEach(n => cur.h.append(n))
    sheet.classList.add('paged')
    // pages go into the sheet so measuring happens in the real layout
    const mount = () => { body.replaceChildren(...pages.map(p => p.pg)) }
    mount()
    for (const g of groups) {
      cur.c.append(...g)
      if (overflows(cur.c, g) && cur.c.children.length > g.length) {
        cur.c.replaceChildren(...[...cur.c.children].filter(n => !g.includes(n)))
        cur = add(''); mount(); cur.c.append(...g)
      }
    }
    for (let i = 0, guard = 0; i < pages.length && guard < 400; i++, guard++) {
      const p = pages[i]; if (p.pg.classList.contains('front') || p.pg.classList.contains('blank')) continue
      const kids = [...p.c.children], at = kids.findIndex(k => spills(p.c, k))
      if (at < 0 || kids.length < 2) continue   // nothing spills (or a single block taller than a page: nothing more to move)
      const at2 = at === 0 ? 1 : at, moved = kids.slice(at2)
      let nx = pages[i + 1]
      if (!nx || nx.pg.classList.contains('front') || nx.pg.classList.contains('blank')) { nx = make(''); if (zoom) { nx.h.style.zoom = zoom; nx.c.style.zoom = zoom } nx.c.style.marginBottom = SLACK; pages.splice(i + 1, 0, nx); mount() }
      nx.c.prepend(...moved); i--   // look at this page again, then the next one
    }
    return pages.length
  }
  let scale = 1, n = layout(1), target = pickTarget(n, sizes)
  if (target && target !== sizes[0]) {   // just over a smaller size? try a gentle shrink to reach it
    const smaller = [...sizes].reverse().find(s => s < target)
    for (let s = 0.98; smaller && s >= shrinkTo - 1e-6; s -= 0.02) { const m = layout(+s.toFixed(2)); if (m <= smaller) { scale = +s.toFixed(2); n = m; target = smaller; break } }
    if (target !== smaller) { scale = 1; n = layout(1) }
  }
  if (!target) {
    for (let s = 0.96; s >= minScale - 1e-6; s -= 0.02) { const m = layout(+s.toFixed(2)); if (m <= sizes[sizes.length - 1]) { scale = +s.toFixed(2); n = m; target = pickTarget(m, sizes); break } }
    if (!target) { scale = minScale; n = layout(minScale) }
  }
  const final = target || n
  pages.forEach(p => { p.c.style.marginBottom = '' })   // give the kept-free room back: the finished page has it as spare space
  // pad to the exact page count with ROUGH WORK pages, then number every page
  while (pages.length < final) {
    const p = make('blank'); p.c.innerHTML = '<div class="rw">ROUGH WORK</div><div class="ln"></div>'; pages.push(p)
  }
  pages.forEach((p, i) => { p.f.innerHTML = `<span>${(running || '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</span><span>Page ${i + 1} of ${final}</span>` })
  body.replaceChildren(...pages.map(p => p.pg))
  if (!target) { const w = d.createElement('div'); w.className = 'pgwarn'; w.textContent = `This paper needs ${n} pages even at the smallest readable size — more than the 12-page limit. Remove some questions.`; sheet.prepend(w) }
  await nextFrame()
  return { pages: n, target: target || null, scale, ok: !!target }
}
