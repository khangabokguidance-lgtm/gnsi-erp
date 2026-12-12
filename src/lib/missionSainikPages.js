// missionSainikPages.js — lay a printed paper out in a fixed page format: exactly 8 or 12 pages (booklet sizes), nothing else.
// The browser decides page breaks when it prints, so the count can't be known or fixed in advance. Instead the paper is built
// page by page here: every page is a fixed A4 box holding two real columns (side-by-side boxes, not CSS columns, so a column that
// prints a little longer than measured runs on down the page instead of into an unseen third column); questions are added until the page is full, then the next
// page starts. The result is static HTML (no script), so the preview, the paper editor and Print all show the same pages.
//   • up to 8 pages of content  → padded with ROUGH WORK pages to 8
//   • 9–12 pages                → padded to 12; if it is only just over 8 it is shrunk a little to fit 8 instead
//   • more than 12 pages        → shrunk (down to a readable minimum); if it still does not fit, the result says so
// Browser only (needs layout). `pickTarget` is pure.

export const PAGE_SIZES = [8, 12]
export const pickTarget = (pages, sizes = PAGE_SIZES) => sizes.find(n => pages <= n) ?? null

const PAGE_CSS = `@page{size:A4;margin:0}
.pg{box-sizing:border-box;width:210mm;height:296.5mm;padding:11mm 10mm 0;position:relative;overflow:hidden;display:flex;flex-direction:column;break-after:page;page-break-after:always;background:#fff;text-rendering:geometricPrecision}
.pg:last-child{break-after:auto;page-break-after:auto}
.pgh{flex:none}.pgc{flex:1;min-height:0;position:relative;display:flex;align-items:flex-start}
.pcol{flex:1 1 0;min-width:0;display:flow-root}.pcol>:first-child{margin-top:0}
.pg.rule2 .pgc:before{content:"";position:absolute;top:0;bottom:0;left:50%;border-left:var(--crule)}
.pg.front .pgc{display:block}
.pgc .figgrid{column-span:none!important}.pgc .fgr{overflow:hidden}.pgc .figgrid.fgp{margin-bottom:0}.pgc .figgrid.fgp.fgend{margin-bottom:2mm}
.pgf{flex:none;height:11mm;margin-top:1mm;border-top:.5pt solid #b9c0cf;display:flex;justify-content:space-between;align-items:flex-start;padding-top:1.6mm;font:700 7.6pt Arial,Helvetica,sans-serif;color:#4a5366;letter-spacing:.04em}
.pg.blank .pgc{display:flex;flex-direction:column;align-items:stretch}
.pg.blank .rw{font:800 11pt Arial,Helvetica,sans-serif;letter-spacing:.2em;color:#4a5366;border-bottom:1.2pt solid #4a5366;padding-bottom:1.5mm;margin-bottom:3mm}
.pg.blank .ln{flex:1;background:repeating-linear-gradient(to bottom,transparent 0,transparent 8.4mm,#c9cfdb 8.4mm,#c9cfdb 8.7mm);-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sheet.paged{padding:0!important;min-height:0!important;width:auto!important;box-shadow:none!important;background:none!important;margin:0 auto!important}
.sheet.paged>.run,.sheet.paged>.pgno{display:none!important}
@media screen{.sheet.paged .pg{margin:0 auto 16px;box-shadow:0 4px 22px rgba(15,27,46,.28)}.pgwarn{max-width:210mm;margin:0 auto 10px;padding:8px 12px;border:1.5px solid #b91c1c;border-radius:8px;background:#fff1f0;color:#b91c1c;font:700 13px Arial,sans-serif}}
@media print{html,body{background:#fff!important;margin:0!important;padding:0!important}.pgwarn{display:none!important}}`

const HEAD = '.sec,.ins,.pass,.by'
// Room kept free at the foot of every column while the pages are measured. Pages are measured on screen but printed by the
// print engine, which can wrap a few lines differently (Windows display scaling, font hinting). The spare room absorbs that, so a
// slightly longer column still ends above the footer instead of losing its last question. Unscaled glyph widths
// (text-rendering: geometricPrecision on .pg) keep the screen and print wrapping closer to begin with.
const RESERVE_MM = 8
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
  const nCols = Math.max(1, Math.min(3, parseInt(cs0.columnCount, 10) || 2))
  const gap = cs0.columnGap === 'normal' ? '7mm' : cs0.columnGap
  const rule = cs0.columnRuleStyle === 'none' || nCols !== 2 ? '' : `${cs0.columnRuleWidth} ${cs0.columnRuleStyle} ${cs0.columnRuleColor}`
  // A run of figure questions is ONE block (.figgrid). It is cut into one piece per question row, so a column takes as many rows
  // as fit (no big gap under a column) and a row is never split. A piece that opens a column gets the "Question figures /
  // Answer figures" heading again; a piece in the middle of a column does not.
  const splitFig = g => {
    const kids = [...g.children], at = kids.findIndex(k => k.matches('.fgr'))
    if (at < 0) return [g]
    const lead = at > 0 && kids[at - 1].matches('.fgi') && kids.slice(0, at - 1).some(k => k.matches('.fgh')) ? at - 1 : at
    const hd = kids.find(k => k.matches('.fgh')), rows = []
    let hold = []
    kids.slice(lead).forEach(k => { hold.push(k); if (k.matches('.fgr')) { rows.push(hold); hold = [] } })
    if (hold.length && rows.length) rows[rows.length - 1].push(...hold)
    return rows.map((r, i) => {
      const piece = g.cloneNode(false); piece.classList.add('fgp')
      if (i === 0) piece.append(...kids.slice(0, lead))
      else if (hd) piece.dataset.head = '1'
      if (i === rows.length - 1) piece.classList.add('fgend')
      piece.append(...r)
      piece._head = hd
      return piece
    })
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
    const f = d.createElement('div'); f.className = 'pgf'
    pg.append(h, c, f)
    const colEls = []
    if (!cls) {   // a question page: N real columns side by side (not CSS columns, which push what does not fit into an unseen extra column)
      c.style.gap = gap
      if (rule) { pg.classList.add('rule2'); pg.style.setProperty('--crule', rule) }
      for (let i = 0; i < nCols; i++) { const col = d.createElement('div'); col.className = 'pcol'; c.append(col); colEls.push(col) }
    }
    return { pg, h, c, f, cols: colEls }
  }
  const mm = (() => { const t = d.createElement('div'); t.style.cssText = 'position:absolute;width:100mm;height:0'; d.body.append(t); const w = t.getBoundingClientRect().width / 100; t.remove(); return w || 3.78 })()
  // Does the column still end above the page's spare room? Boxes are compared as drawn, so zoom (shrink) is already counted.
  const fits = (p, col) => {
    const box = p.c.getBoundingClientRect(), z = Number(p.c.style.zoom) || 1
    return col.getBoundingClientRect().bottom <= box.bottom - RESERVE_MM * mm * z + 0.5
  }
  // The repeated figure heading: added when a piece opens a column, taken off again when it is laid out anew.
  const setHead = (g, on) => g.forEach(n => {
    if (!n.dataset?.head) return
    const had = n.querySelector(':scope > .fgh-rep')
    if (on && !had && n._head) { const h = n._head.cloneNode(true); h.classList.add('fgh-rep'); n.prepend(h) }
    if (!on && had) had.remove()
  })
  let pages = []
  const layout = scale => {
    pages = []
    const zoom = scale === 1 ? '' : String(scale)
    const add = cls => { const p = make(cls); if (zoom) { p.h.style.zoom = zoom; p.c.style.zoom = zoom } pages.push(p); return p }
    fronts.forEach(f => { const p = add('front'); p.c.append(f) })
    let cur = add(''), ci = 0
    pre.forEach(n => cur.h.append(n))
    sheet.classList.add('paged')
    // pages go into the sheet so measuring happens in the real layout
    const mount = () => { body.replaceChildren(...pages.map(p => p.pg)) }
    mount()
    for (const g of groups) {
      let col = cur.cols[ci]
      setHead(g, !col.children.length)
      col.append(...g)
      if (!fits(cur, col) && col.children.length > g.length) {
        g.forEach(n => n.remove())
        if (ci + 1 < cur.cols.length) ci++
        else { cur = add(''); ci = 0; mount() }
        col = cur.cols[ci]
        setHead(g, true)
        col.append(...g)
      }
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
