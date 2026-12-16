// PaperStudio.jsx — full-screen paper editor ("portal"). Everything needed to finish a paper and export it:
// text formatting, layout, add / duplicate / move / delete questions and sections, undo / redo, zoom,
// then Print / PDF, Word (.doc) or HTML. Edits change only this printout, never the question bank.
// The paper is shown in a same-origin, script-free iframe laid out at true A4 width and scaled to fit.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { trimmedSrc, croppedSrc } from './lib/figureCrop'
import * as drafts from './lib/draftStore'
import { loadPaperEdit, savePaperEdit, deletePaperEdit } from './lib/paperEdits'
import { typeBmeiKey } from './meetei_mayek'
import { BmeiKeyPad } from './BmeiKeyboard'
import { bmeiToUnicode } from './mayekSegments'
import { BMEI04_BASE64 } from './bmei04_font_base64'

const PAPERS = { a4: [794, 1123, 'A4'], a5: [559, 794, 'A5'], letter: [816, 1056, 'Letter'], legal: [816, 1344, 'Legal'] }
export const PAPER_W = 820   // A4 (210mm = 794px) plus a little margin
const DEFAULTS = { size: 10.5, line: 0, cols: 0, opts: 'auto', gap: 0, banner: true, note: true, wm: true, rule: true, font: '"Arial",sans-serif', margin: 0, head: '', foot: '', pgno: true, wmText: '', qnum: 0, oind: 0, smart: true, keep: true, bal: false, paper: 'a4', orient: 'p', numFmt: '{n}.', numStart: 1, pgBorder: '', fitOn: true, fitPages: 8 }

// CSS that applies the editor's choices over the paper's own stylesheet. Works on both papers:
// Mission Sainik (.o options, .banner, .note, .ins) and Mission Foundation (.op options, .hd header, .in instructions).
export function editorCss(o) {
  const r = [`body{--qnum:${o.qnum || 2.6}em;--oind:${o.oind || 0}em}`]
  if (o.paper !== 'a4' || o.orient === 'l') r.push(`@page{size:${PAPERS[o.paper]?.[2] || 'A4'} ${o.orient === 'l' ? 'landscape' : 'portrait'}}`)
  if (o.pgBorder) r.push(`body{border:${{ single: '1.2pt solid', double: '3.2pt double', thick: '3pt solid' }[o.pgBorder]} var(--ac,#132a4f);padding:4mm}`)
  if (o.keep) r.push('.q,.ps,.sh{break-inside:avoid}.sh,.sec:not(:has(.q)){break-after:avoid}')   // only a question (not a whole section) is kept on one page: whole sections jumping to a new page left big blank gaps
  if (o.bal) r.push('.cols{column-fill:balance}')
  if (o.font) r.push(`body,.q,.o,.op,.pass,.ps,.ins,.in,.sec{font-family:${String(o.font).replace(/,\s*(sans-serif|serif)\s*$/, '')},"Noto Sans Meetei Mayek",sans-serif!important}`)   // Meetei Mayek letters always have a font
  if (o.size) r.push(`body,.q,.o,.op,.pass,.ps,.ins,.in{font-size:${o.size}pt!important}`)
  if (o.line) r.push(`body,.q,.o,.op{line-height:${o.line}!important}`)
  if (o.cols) r.push(`.cols{column-count:${o.cols}!important}`)
  if (!o.rule) r.push('.cols{column-rule:none!important}')
  if (o.margin) r.push(`@page{margin:${o.margin}mm!important}`)
  const cs = v => String(v).replace(/[\\"]/g, m => '\\' + m).replace(/[\r\n]+/g, ' ')
  if (o.head) r.push(`@page{@top-center{content:"${cs(o.head)}"!important;font:700 8pt sans-serif;letter-spacing:.12em;color:#4a5366}}`)
  if (o.foot) r.push(`@page{@bottom-left{content:"${cs(o.foot)}"!important;font:600 8pt sans-serif;color:#4a5366}}`)
  if (!o.pgno) r.push('@page{@bottom-right{content:none!important}}')
  if (o.wmText) r.push(`body::before{content:"${cs(o.wmText)}";position:fixed;left:0;right:0;top:40%;text-align:center;font:800 88pt sans-serif;color:rgba(170,0,0,.09);transform:rotate(-28deg);pointer-events:none;z-index:0}`)
  if (o.opts !== 'auto') {
    const n = { four: 4, two: 2, one: 1 }[o.opts] || 2
    r.push(`.o,.op{display:grid!important;grid-template-columns:repeat(${n},minmax(0,1fr))!important;gap:.4mm 3mm!important}.o>span,.op>span{white-space:normal!important}`)
  }
  if (o.gap) r.push(`.q{margin-bottom:${o.gap}mm!important}`)
  if (!o.banner) r.push('.banner,.hd{display:none!important}')
  if (!o.note) r.push('.note,.in{display:none!important}')
  if (!o.wm) r.push('.wm{display:none!important}')
  r.push('.pe-sel{outline:1.5pt dashed #c58b00;outline-offset:1.5pt}.pe-break{break-before:column}.pe-pbreak{break-before:page}@media print{.pe-sel{outline:none}}')
  r.push('img.pe-pic{outline:2px solid #2b579a;outline-offset:2px;cursor:pointer}@media print{img.pe-pic{outline:none}}')
  return r.join('\n')
}

// Renumber the questions on the page: from 1 in every section when `restart`, otherwise straight through.
export function renumber(doc, restart) {
  let n = 0
  doc.querySelectorAll('.sec, .q').forEach(el => {
    if (el.classList.contains('sec')) { if (restart) n = 0; return }
    const b = el.querySelector(':scope > b, :scope > .qt > b'); if (b) b.textContent = `${++n}.`
  })
}

// The editor's own extra styles (tables, headings, comments, fractions …), also applied to a saved edited paper.
const EXTRA_CSS = '\nbody{min-height:1000px;outline:none}table.pe-t{border-collapse:collapse;margin:2mm 0}table.pe-t td{border:.7pt solid #555;padding:2px 6px;min-width:18mm}h1,h2,h3{break-after:avoid;margin:3mm 0 1.5mm;color:var(--ac,#132a4f)}h1{font-size:15pt}h2{font-size:12.5pt}h3{font-size:11pt}.pe-cmt{background:#fff3a3;border-bottom:2px solid #f5b400;cursor:help}.pe-fr{display:inline-block;vertical-align:middle;text-align:center;margin:0 2px}.pe-fr>span{display:block;padding:0 3px;line-height:1.25}.pe-fr>span:first-child{border-bottom:.8pt solid currentColor}.pe-rt{border-top:.8pt solid currentColor;padding:0 2px}.q:has(>b:first-child){display:grid!important;grid-template-columns:var(--qnum,2.6em) minmax(0,1fr);column-gap:0;padding-left:0!important;text-indent:0!important}.q:has(>b:first-child)>b{grid-column:1;width:auto!important;display:block!important;text-indent:0}.q:has(>b:first-child)>*:not(b){grid-column:2;min-width:0}.q:has(>b:first-child) .o,.q:has(>b:first-child) .op{padding-left:var(--oind,0em)!important;margin-left:0!important}.o>span,.op>span{display:flex!important;align-items:baseline;gap:.4em;padding-left:0!important;text-indent:0!important;min-width:0;overflow-wrap:break-word}.o,.op{column-gap:4mm}.o>span>i,.op>span>i{flex:none;min-width:1.9em}.sol:has(>b:first-child){display:grid!important;grid-template-columns:var(--qnum,2.6em) minmax(0,1fr);padding-left:0!important;text-indent:0!important}.sol:has(>b:first-child)>b{width:auto!important;display:block!important}.o.pic{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:1.5mm 2.5mm!important}.o.pic>span{flex-direction:column-reverse;align-items:center;text-align:center}.o.pic>span>i{text-transform:uppercase;font-size:.85em}.o.pic img.oi{width:100%;height:auto;max-height:30mm;object-fit:contain;border:.6pt solid #333;background:#fff}.pe-lock{outline:1px dotted #888}@media print{.pe-lock{outline:none!important}}.pe-tb{border:1pt solid #444;padding:3mm;margin:2mm 0;resize:both;overflow:auto;min-height:14mm}.pe-lines{margin:1.5mm 0}.pe-lines i{display:block;border-bottom:.7pt dotted #666;height:6.5mm}'

// A paper with the editor's saved changes (from paper_edits) put on top of the freshly built paper: the same body and layout
// the editor shows, for the preview, the print and anyone else who opens it. Comments are left out, as in an export.
export function withEdits(html, rec) {
  if (!rec?.h || typeof DOMParser === 'undefined') return html
  try {
    const d = new DOMParser().parseFromString(html, 'text/html')
    d.body.innerHTML = rec.h
    d.querySelectorAll('.pe-cmt').forEach(x => x.replaceWith(...x.childNodes))
    d.querySelectorAll('.pe-sel,img.pe-pic').forEach(x => x.classList.remove('pe-sel', 'pe-pic'))
    d.querySelectorAll('[contenteditable],[spellcheck]').forEach(x => { x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck') })
    const ff = d.createElement('style'); ff.id = 'pe-fonts'; ff.textContent = MAYEK_FONTS_CSS(); d.head.appendChild(ff)
    const st = d.createElement('style'); st.id = 'pe-style'; st.textContent = editorCss({ ...DEFAULTS, ...(rec.o || {}) }) + EXTRA_CSS.replace('body{min-height:1000px;outline:none}', ''); d.head.appendChild(st)
    return '<!doctype html>\n' + d.documentElement.outerHTML
  } catch { return html }
}

const download = (name, text, type) => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

const FONTS = ['Calibri', 'Arial', 'Noto Sans Meetei Mayek', 'Bmei04', 'Times New Roman', 'Georgia', 'Cambria', 'Verdana', 'Segoe UI', 'Tahoma', 'Courier New', 'Mangal', 'Noto Sans Devanagari']
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36]
const SYMBOLS = ['°', '±', '×', '÷', '√', '∛', 'π', '∞', '≈', '≠', '≤', '≥', '∠', '△', '⊥', '∥', '²', '³', '½', '¼', '¾', '→', '←', '↑', '↓', '∴', '∵', 'α', 'β', 'γ', 'θ', 'λ', 'μ', 'Δ', 'Σ', 'Ω', '₹', '✓', '✗']
// Meetei Mayek fonts inside the editor: Noto Sans Meetei Mayek for Unicode text, and the legacy Bmei04 font (Bmei keys typed as
// plain letters show as Meetei Mayek, as in Word). Both travel with the paper when it is printed, saved or downloaded.
const fontBase = () => { try { return new URL(`${import.meta.env.BASE_URL || '/'}design-studio/fonts/`, window.location.href).href } catch { return '/design-studio/fonts/' } }
const MAYEK_FONTS_CSS = () => [400, 700].map(w => `@font-face{font-family:'Noto Sans Meetei Mayek';font-weight:${w};src:url(${fontBase()}noto-sans-meetei-mayek-meetei-mayek-${w}-normal.woff2) format('woff2')}`).join('')
  + `@font-face{font-family:'Bmei04';src:url(data:font/ttf;base64,${BMEI04_BASE64}) format('truetype')}`

const STYLES = [['p', 'Normal'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3']]

// shared: the paper's saved online edits (undefined = look them up); onSaved(rec | null) tells the caller when they change.
export default function PaperStudio({ html, title, restart = false, onClose, onPrint, shared, onSaved }) {
  const ref = useRef(null), boxRef = useRef(null), savedRange = useRef(null), fileRef = useRef(null)
  const [o, setO] = useState(DEFAULTS)
  const [tab, setTab] = useState('home')
  const [sel, setSel] = useState(null)
  const [zoom, setZoom] = useState(0)                 // 0 = fit width
  const [fit, setFit] = useState({ w: PAPER_W, h: 600 })
  const [docH, setDocH] = useState(1123)
  const [ribbon, setRibbon] = useState(true)   // the ribbon always starts open (folding it on short laptop screens hid every tool); ⌃ or a double-click on a tab folds it
  const [mini, setMini] = useState(null)
  const [tell, setTell] = useState('')
  const [para, setPara] = useState({})
  const [issues, setIssues] = useState([])
  const [versions, setVersions] = useState([])
  const [reading, setReading] = useState(false)
  const [gen, setGen] = useState(0)
  const [, setHist] = useState(0)
  const undo = useRef([]), redo = useRef([])
  const [fileMenu, setFileMenu] = useState(false)
  const [note, setNote] = useState('')
  const [find, setFind] = useState(null)              // { q, r } when the Find & Replace box is open
  const [stats, setStats] = useState({ words: 0 })
  const [ruler, setRuler] = useState(true)
  const [spell, setSpell] = useState(true)
  const [nav, setNav] = useState(false)
  const [navItems, setNavItems] = useState({ heads: [], cmts: [] })
  const [pic, setPic] = useState(false)               // a figure is selected: the Picture tools tab shows
  const [mayek, setMayek] = useState(false), [mayekPad, setMayekPad] = useState(false)   // Bmei keyboard: Bmei keys type Unicode Meetei Mayek
  const mayekRef = useRef(false)
  const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches   // phones and tablets: bigger drag handles
  useEffect(() => { document.querySelector('.wd-tab.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }) }, [tab, pic])   // keeps the open tab (e.g. Picture tools) in view on a narrow screen
  const [picBox, setPicBox] = useState(null)         // the selected figure's box in page pixels, for the drag-to-resize handles
  const picDrag = useRef(null), cropDrag = useRef(null), cropImg = useRef(null)
  const [crop, setCrop] = useState(null)              // the Crop window: { src, t, r, b, l } in % of each side
  const [dlg, setDlg] = useState(null)               // 'stats'
  const [inTable, setInTable] = useState(false)
  const [painting, setPainting] = useState(false)
  const [dictating, setDictating] = useState(false)
  const [lang, setLang] = useState('en-IN')
  const [draft, setDraft] = useState(null)           // a saved draft found for this paper
  const oRef = useRef(DEFAULTS), phRef = useRef(1123), kRef = useRef(1)
  const painter = useRef(null), recog = useRef(null), loadedHtml = useRef('')
  const draftKey = 'gnsi_paperstudio_' + (title || 'paper'), verKey = draftKey + '_v'
  const [fmtState, setFmtState] = useState({})
  oRef.current = o
  const doc = () => ref.current?.contentDocument
  const win = () => ref.current?.contentWindow
  phRef.current = (PAPERS[o.paper] || PAPERS.a4)[o.orient === 'l' ? 0 : 1]
  const pdim = PAPERS[o.paper] || PAPERS.a4
  const pw = (o.orient === 'l' ? pdim[1] : pdim[0]) + 26, ph = o.orient === 'l' ? pdim[0] : pdim[1]
  const k = zoom || Math.min(1, (fit.w - 48) / pw)

  useEffect(() => {
    const el = boxRef.current; if (!el) return
    const m = () => setFit({ w: el.clientWidth, h: el.clientHeight })
    m(); const ro = new ResizeObserver(m); ro.observe(el); return () => ro.disconnect()
  }, [])
  // Every change is kept as a draft (every 3 s, and when the editor closes or the tab is hidden), so it can be restored later.
  const lastSaved = useRef('')
  const saveDraft = () => {
    const d = doc(); if (!d?.body || !loadedHtml.current) return
    const h = d.body.innerHTML; if (h === loadedHtml.current || h === lastSaved.current) return
    lastSaved.current = h; drafts.setItem(draftKey, { h, o: oRef.current, at: Date.now() }).then(ok => { if (!ok) setNote('Could not keep a draft — browser storage is full') })
  }
  const saveRef = useRef(saveDraft); saveRef.current = saveDraft
  // Changes are also saved online (every 15 s, on Ctrl+S and when the editor closes), so the edited paper shows on every device,
  // in the preview and the print, for every staff member. "Undo all changes" brings back the original paper for everyone.
  const shareKey = title || 'paper'
  const server = useRef({ h: null, o: null }), noTable = useRef(false), skipShared = useRef(false)
  const [online, setOnline] = useState('')
  const tm = t => new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  const pushServer = async (force = false) => {
    const d = doc(); if (!d?.body || !loadedHtml.current || (noTable.current && !force)) return
    const h = d.body.innerHTML, oj = JSON.stringify(oRef.current)
    if (h === server.current.h && oj === server.current.o) { if (force) setNote('Already saved for everyone'); return }
    const orig = h === loadedHtml.current && server.current.h === null
    if (orig) { server.current = { h, o: oj }; return }   // nothing edited yet
    const back = h === loadedHtml.current && oj === JSON.stringify(DEFAULTS)
    const was = server.current; server.current = { h, o: oj }; setOnline('Saving…')
    const r = back ? await deletePaperEdit(shareKey) : await savePaperEdit(shareKey, { h, o: oRef.current })
    if (r.missing) { noTable.current = true; server.current = was; setOnline('Saved on this device only'); if (force) setNote('Online saving needs the one-time setup (SQL) — kept on this device'); return }
    if (r.error) { server.current = was; setOnline('Not saved online yet — will retry'); if (force) setNote('Could not save online: ' + r.error); return }
    setOnline(back ? 'Original paper restored for everyone' : '✓ Saved for everyone · ' + tm(r.rec.saved_at)); if (force) setNote('Saved — everyone now sees this paper')
    onSaved?.(back ? null : r.rec)
  }
  const pushRef = useRef(pushServer); pushRef.current = pushServer
  useEffect(() => { const t = setInterval(() => pushRef.current(), 15000); return () => clearInterval(t) }, [])
  // The online edits are put on the freshly built paper when it opens (Undo, Ctrl+Z, goes back to the plain paper).
  const applyShared = rec => {
    const d = doc(); if (!d?.body || skipShared.current) return
    if (!rec?.h) { server.current = { h: null, o: null }; return }
    if (d.body.innerHTML !== loadedHtml.current) return   // already editing: keep what is on screen
    d.body.innerHTML = rec.h; d.querySelectorAll('.pe-sel,img.pe-pic').forEach(x => x.classList.remove('pe-sel', 'pe-pic'))
    const no = { ...DEFAULTS, ...(rec.o || {}) }; oRef.current = no; setO(no)
    server.current = { h: d.body.innerHTML, o: JSON.stringify(no) }; lastSaved.current = d.body.innerHTML
    setOnline(`Edited by ${rec.saved_by || 'staff'} · ${tm(rec.saved_at)}`); measure()
  }
  const close = () => { saveDraft(); pushServer(); onClose() }   // the changes are kept (here and online) before the editor goes away
  useEffect(() => {
    const t = setInterval(() => saveRef.current(), 3000)
    const hide = () => { if (document.visibilityState === 'hidden') saveRef.current() }
    const leave = () => { saveRef.current(); pushRef.current() }
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', leave)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', leave); saveRef.current() }
  }, [])
  const keyRef = useRef(() => {})
  useEffect(() => {
    const h = e => keyRef.current(e)
    document.addEventListener('keydown', h)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev }
  }, [])
  // Ctrl + mouse wheel zooms (over the page or the desk), like Word
  const wheelRef = useRef(() => {})
  useEffect(() => {
    const el = boxRef.current; if (!el) return
    const h = e => wheelRef.current(e)
    el.addEventListener('wheel', h, { passive: false }); return () => el.removeEventListener('wheel', h)
  }, [])
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 2600); return () => clearTimeout(t) } }, [note])

  const apply = () => {
    const d = doc(); if (!d?.head) return
    if (!d.getElementById('pe-fonts')) { const ff = d.createElement('style'); ff.id = 'pe-fonts'; ff.textContent = MAYEK_FONTS_CSS(); d.head.appendChild(ff) }
    let st = d.getElementById('pe-style'); if (!st) { st = d.createElement('style'); st.id = 'pe-style'; d.head.appendChild(st) }
    const css = editorCss(o) + EXTRA_CSS
    if (st.textContent !== css) st.textContent = css
    if (d.designMode !== 'on') d.designMode = 'on'
    if (d.body && d.body.spellcheck !== spell) d.body.spellcheck = spell
  }
  useEffect(apply)   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => { doc()?.querySelectorAll('.q .o,.q .op').forEach(e => { delete e.dataset.n }); measure() }, 60); return () => clearTimeout(t) }, [o])   // eslint-disable-line react-hooks/exhaustive-deps

  // Smart option layout: measures the real text width of every option at the current font size and picks 4-in-a-row, 2 x 2 or 1-per-line to fit the column.
  // Real-width measuring (works whatever font size the text carries): read widths -> put options in max-content mode -> read item widths -> write the final layout.
  const smartFit = () => {
    const d = doc(), w = win(); if (!d?.body || !oRef.current.smart) return
    const els = [...d.querySelectorAll('.q .o, .q .op')].filter(el => !el.dataset.manual && !el.classList.contains('pic') && el.children.length > 1)
    if (!els.length) return
    const info = els.map(el => { const cs = w.getComputedStyle(el); return { el, W: el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0), em: parseFloat(cs.fontSize) || 14 } })
    info.forEach(({ el }) => { el.style.display = 'grid'; el.style.gridTemplateColumns = 'none'; el.style.gridAutoFlow = 'column'; el.style.gridAutoColumns = 'max-content'; el.style.width = 'max-content'; el.style.maxWidth = 'none' })
    info.forEach(x => { x.need = Math.max(...[...x.el.children].map(c => c.offsetWidth)) * 1.05 + 3 })
    info.forEach(({ el, W, em, need }) => {
      const gap = em * .9, n = 4 * need + 3 * gap <= W ? 4 : 2 * need + gap <= W ? 2 : 1
      el.style.gridAutoFlow = ''; el.style.gridAutoColumns = ''; el.style.width = ''; el.style.maxWidth = ''
      el.dataset.n = n; el.style.gridTemplateColumns = `repeat(${n},minmax(0,1fr))`; el.style.columnGap = gap + 'px'
    })
  }
  // Fit the paper into N pages: tries gentler -> tighter settings (14 px Arial first) and keeps the first that fits.
  const fitPages = target => {
    const d = doc(); if (!d?.body) return
    setNote(`Fitting to ${target} pages…`)
    setTimeout(() => {
      let st = d.getElementById('pe-fit'); if (!st) { st = d.createElement('style'); st.id = 'pe-fit'; d.head.appendChild(st) }
      const LEVELS = [[10.5, 0, 0], [10.5, 1.2, 2.2], [10.5, 1.15, 1.6], [10.5, 1.1, 1.2], [10.2, 1.1, 1.1], [9.9, 1.1, 1], [9.6, 1.08, .8], [9.3, 1.05, .7], [9, 1.05, .6]]
      const room = phRef.current - 132; let pick = LEVELS.length - 1, pg = 0
      for (let i = 0; i < LEVELS.length; i++) {
        const [z, ln, gp] = LEVELS[i]
        st.textContent = `body,.q,.o,.op,.pass,.ps,.ins,.in{font-size:${z}pt!important}${ln ? `body,.q,.o,.op{line-height:${ln}!important}` : ''}${gp ? `.q{margin-bottom:${gp}mm!important}` : ''}`
        smartFit(); pg = Math.ceil((d.documentElement.offsetHeight - 40) / room)
        if (pg <= target) { pick = i; break }
      }
      st.remove()
      const [z, ln, gp] = LEVELS[pick]
      setO(x => ({ ...x, size: z, line: ln, gap: gp })); measure()
      setNote(pg <= target ? `Fits in ${pg} page${pg > 1 ? 's' : ''} (${Math.round(z * 4 / 3)} px text)` : `Needs about ${pg} pages even at the smallest size (12 px)`)
    }, 40)
  }
  const mt = useRef(0), navOpen = useRef(false)
  navOpen.current = nav
  const measure = () => { clearTimeout(mt.current); mt.current = setTimeout(measureNow, 150) }
  const measureNow = () => { const d = doc(); if (!d?.documentElement) return; smartFit(); syncPic(); setDocH(Math.max(phRef.current, d.documentElement.offsetHeight + 40)); setStats({ words: (d.body.textContent.match(/\S+/g) || []).length })
    const label = el => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 52)
    if (navOpen.current) setNavItems({ heads: [...d.querySelectorAll('.sec,h1,h2,h3,.q')].slice(0, 500).map(el => ({ el, t: el.classList.contains('q') ? 'q' : 'h', text: label(el) })), cmts: [...d.querySelectorAll('.pe-cmt')].map(el => ({ el, text: el.title, ref: label(el) })) })
    try { const st = d.getSelection(); const n = st?.anchorNode; setInTable(!!(n?.nodeType === 1 ? n : n?.parentElement)?.closest('td,th')) } catch { /* ignore */ } }
  useEffect(() => { if (nav) measure() }, [nav])   // eslint-disable-line react-hooks/exhaustive-deps
  const sync = () => setHist(n => n + 1)
  const snap = () => { const d = doc(); if (!d?.body) return; undo.current.push(d.body.innerHTML); if (undo.current.length > 60) undo.current.shift(); redo.current = []; sync() }
  const restore = h => { const d = doc(); d.body.innerHTML = h; setSel(null); measure() }
  const doUndo = () => { const d = doc(); if (!d) return; if (undo.current.length) { redo.current.push(d.body.innerHTML); restore(undo.current.pop()); sync() } else d.execCommand('undo') }
  const doRedo = () => { const d = doc(); if (!d) return; if (redo.current.length) { undo.current.push(d.body.innerHTML); restore(redo.current.pop()); sync() } else d.execCommand('redo') }

  const rfT = useRef(0)
  const readFmt = () => { clearTimeout(rfT.current); rfT.current = setTimeout(readFmtNow, 90) }
  const isLargeSel = d => { const sn = d.getSelection(); return !!sn && !sn.isCollapsed && sn.toString().length > 1500 }
  const readFmtNow = () => {
    const d = doc(); if (!d) return
    if (isLargeSel(d)) return   // querying the format of a whole-paper selection is very slow
    const q = c => { try { return d.queryCommandState(c) } catch { return false } }
    try { const n = d.getSelection()?.anchorNode; setInTable(!!(n?.nodeType === 1 ? n : n?.parentElement)?.closest('td,th')) } catch { /* ignore */ }
    const nf = { bold: q('bold'), italic: q('italic'), underline: q('underline'), strikeThrough: q('strikeThrough'), superscript: q('superscript'), subscript: q('subscript'), ul: q('insertUnorderedList'), ol: q('insertOrderedList'), l: q('justifyLeft'), c: q('justifyCenter'), r: q('justifyRight'), j: q('justifyFull') }
    setFmtState(prev => (JSON.stringify(prev) === JSON.stringify(nf) ? prev : nf))
  }
  const onLoad = () => {
    const d = doc(); if (!d) return
    apply(); measure(); loadedHtml.current = d.body.innerHTML
    if (oRef.current.fitOn) setTimeout(() => fitPages(oRef.current.fitPages || 8), 250)
    const withDraft = rec => { applyShared(rec); drafts.getItem(draftKey).then(sv => { if (sv?.h && sv.h !== doc()?.body.innerHTML && (!rec?.saved_at || (sv.at || 0) > Date.parse(rec.saved_at))) setDraft(sv) }) }
    if (shared !== undefined) withDraft(shared); else loadPaperEdit(shareKey).then(r => withDraft(r.rec))
    d.addEventListener('mouseup', () => {
      const pt = painter.current; if (!pt) return
      const sn = d.getSelection(); if (!sn || sn.isCollapsed || !sn.rangeCount) return
      snap(); const r = sn.getRangeAt(0); const sp = d.createElement('span'); Object.assign(sp.style, pt); sp.appendChild(r.extractContents()); r.insertNode(sp)
      painter.current = null; setPainting(false); measure()
    })
    d.addEventListener('selectionchange', () => { const s = d.getSelection(); if (s?.rangeCount) { savedRange.current = s.getRangeAt(0).cloneRange(); caretIntoView(s.getRangeAt(0)) }
      try {
        const r = s.rangeCount ? s.getRangeAt(0) : null
        if (r && !r.collapsed && s.toString().trim()) { const b = r.getBoundingClientRect(), fb = ref.current.getBoundingClientRect(), kk = kRef.current; const nx = Math.round(fb.left + (b.left + b.width / 2) * kk), ny = Math.round(fb.top + b.top * kk - 46); setMini(pm => (pm && pm.x === nx && pm.y === ny ? pm : { x: nx, y: ny })) } else setMini(null)
      } catch { /* ignore */ }
      readFmt() })
    d.addEventListener('click', e => {
      // a click on a figure (not the letterhead crest or watermark) selects it and opens Picture tools
      const im = e.target.tagName === 'IMG' && !e.target.closest('.lh,.wmk') ? e.target : null
      d.querySelectorAll('img.pe-pic').forEach(x => x.classList.remove('pe-pic'))
      if (im) { im.classList.add('pe-pic'); syncPic(); setPic(true); setTab('picture'); setRibbon(true) } else { setPic(false); setPicBox(null); setTab(t => (t === 'picture' ? 'home' : t)) }
      const q = e.target.closest?.('.q, .sec, .pass, .ps, .ins, .in, .note'); d.querySelectorAll('.pe-sel').forEach(x => x.classList.remove('pe-sel'))
      if (q) { q.classList.add('pe-sel'); setSel(q.classList.contains('q') ? 'q' : q.classList.contains('sec') ? 'sec' : 'block') } else setSel(null)
    })
    d.addEventListener('keydown', e => keyRef.current(e))
    d.addEventListener('beforeinput', e => { if (mayekRef.current && e.inputType === 'insertText' && e.data?.length === 1 && !e.isComposing && mayekType(e.data)) e.preventDefault() })
    d.addEventListener('wheel', e => wheelRef.current(e), { passive: false })
    d.addEventListener('input', measure)
    new ResizeObserver(measure).observe(d.body)
  }
  const cur = () => doc()?.querySelector('.pe-sel')
  const set = patch => setO(x => ({ ...x, ...patch }))
  const roman = n => { const m = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let r = ''; m.forEach(([v, t]) => { while (n >= v) { r += t; n -= v } }); return r }
  const fmtNo = n => (oRef.current.numFmt || '{n}.').replace('{n}', n).replace('{r}', roman(n)).replace('{a}', String.fromCharCode(97 + ((n - 1) % 26)))
  const renum = () => {
    const d = doc(); const st = (Number(oRef.current.numStart) || 1) - 1; let n = st
    d.querySelectorAll('.sec, .q').forEach(el => {
      if (el.classList.contains('sec')) { if (restart) n = st; return }
      const b = el.querySelector(':scope > b, :scope > .qt > b'); if (b) b.textContent = fmtNo(++n)
    })
    measure()
  }

  // ── Commands that act on the text selection (the ribbon never steals it: buttons keep focus in the page, selects restore it) ──
  const withSel = fn => { const d = doc(), w = win(); if (!d) return; w.focus(); const r = savedRange.current; if (r) { const s = d.getSelection(); s.removeAllRanges(); s.addRange(r) } fn(d); readFmt(); measure() }
  const fmt = (cmd, val) => withSel(d => d.execCommand(cmd, false, val))
  const keep = e => e.preventDefault()
  const fontSizePt = pt => withSel(d => {
    if (isLargeSel(d)) { set({ size: Number(pt) }); setNote(`Text size ${pt} pt applied to the whole paper`); return }
    d.execCommand('fontSize', false, '7')
    d.querySelectorAll('font[size="7"]').forEach(f => { const sp = d.createElement('span'); sp.style.fontSize = pt + 'pt'; sp.innerHTML = f.innerHTML; f.replaceWith(sp) })
  })
  const fontFamilyPick = f => withSel(d => { if (isLargeSel(d)) { set({ font: `"${f}",sans-serif` }); setNote(`${f} applied to the whole paper`) } else d.execCommand('fontName', false, f) })
  const lineSpace = v => withSel(d => { const n = d.getSelection()?.anchorNode; const b = (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.q,.sec,.ins,.in,.note,p,div,li'); if (b && b !== d.body) b.style.lineHeight = v })
  const block = tag => withSel(d => d.execCommand('formatBlock', false, tag))

  // ── Paper structure ──
  const move = dir => {
    const el = cur(); if (!el) return
    const sib = dir < 0 ? el.previousElementSibling : el.nextElementSibling
    if (!sib || (el.classList.contains('q') && (sib.classList.contains('sec') || sib.classList.contains('sh')))) return
    snap(); if (dir < 0) sib.before(el); else sib.after(el); renum()
  }
  const remove = () => { const el = cur(); if (!el) return; snap(); el.remove(); setSel(null); renum() }
  const brk = kind => { const el = cur(); if (!el) return; snap(); el.classList.toggle(kind === 'page' ? 'pe-pbreak' : 'pe-break') }
  const duplicate = () => { const el = cur(); if (!el) return; snap(); const c = el.cloneNode(true); c.classList.remove('pe-sel'); el.after(c); renum() }
  const place = node => { const d = doc(); const el = cur(); if (el) { el.after(node); return } const last = [...d.querySelectorAll('.q')].pop(); if (last) last.after(node); else (d.querySelector('.cols') || d.body).appendChild(node) }
  const addQuestion = () => {
    snap(); const d = doc(); const el = cur(); let c
    if (el?.classList.contains('q')) { c = el.cloneNode(true); c.classList.remove('pe-sel'); const t = c.querySelector('.t'); if (t) t.textContent = 'Type the new question here' }
    else { c = d.createElement('div'); c.className = 'q'; const ok = d.querySelector('.op') ? 'op' : 'o'; c.innerHTML = `<b>1.</b><span class="t">Type the new question here</span><div class="${ok}">${['a', 'b', 'c', 'd'].map(x => `<span><i>(${x})</i> Option ${x.toUpperCase()}</span>`).join('')}</div>` }
    place(c); renum(); setNote('Question added — click its text to edit')
  }
  const addSection = () => { snap(); const s = doc().createElement('div'); s.className = 'sec'; s.textContent = 'New section'; place(s); measure() }
  const addText = () => { snap(); const d = doc(); const s = d.createElement('div'); s.className = d.querySelector('.in') && !d.querySelector('.ins') ? 'in' : 'ins'; s.textContent = 'Type instructions or any text here'; place(s); measure() }
  const optsEl = () => cur()?.querySelector('.o,.op')
  const optLayoutSel = n => { const el = optsEl(); if (!el) return setNote('Select a question first'); snap(); el.dataset.manual = '1'; el.classList.remove('two', 'one', 'four'); el.classList.add({ 4: 'four', 2: 'two', 1: 'one' }[n]); el.style.display = 'grid'; el.style.gridTemplateColumns = `repeat(${n},minmax(0,1fr))`; measure() }
  const autoFitAll = () => { snap(); doc().querySelectorAll('.q .o,.q .op').forEach(e => { delete e.dataset.manual; delete e.dataset.n; e.style.display = ''; e.style.gridTemplateColumns = '' }); setO(x => ({ ...x, smart: true })); setTimeout(measure, 30); setNote('Options re-fitted to the column width') }
  const addOption = () => { const el = optsEl(); const last = el?.lastElementChild; if (!last) return setNote('Select a question first'); snap(); const c = last.cloneNode(true); const i = c.querySelector('i'); const ch = String.fromCharCode(97 + el.children.length); if (i) i.textContent = `(${ch})`; const t = [...c.childNodes].find(x => x !== i); if (t) t.textContent = ' New option'; last.after(c); measure() }
  const delOption = () => { const el = optsEl(); if (!el || el.children.length < 2) return; snap(); el.lastElementChild.remove(); measure() }
  const addPage = () => { snap(); const s = doc().createElement('div'); s.className = 'pe-pbreak'; s.style.height = '1px'; place(s); setNote('Page break added') }
  const addTable = () => {
    const rc = window.prompt('Table size — rows x columns', '3x3'); if (!rc) return
    const [r, c] = rc.toLowerCase().split(/[x×,\s]+/).map(n => Math.max(1, Math.min(30, parseInt(n) || 1)))
    snap(); withSel(d => d.execCommand('insertHTML', false, `<table class="pe-t">${'<tr>' + '<td>&nbsp;</td>'.repeat(c || r) + '</tr>'}`.replace(/(<tr>.*<\/tr>)/, m => m.repeat(r)) + '</table><p></p>'))
  }
  const addImage = file => { if (!file) return; const fr = new FileReader(); fr.onload = () => { snap(); withSel(d => d.execCommand('insertHTML', false, `<img src="${fr.result}" style="max-width:100%;max-height:70mm">`)) }; fr.readAsDataURL(file) }
  const addSymbol = ch => { if (ch) withSel(d => d.execCommand('insertText', false, ch)) }

  // ── Find & replace ──
  const findNext = () => { if (!find?.q) return; withSel(() => { if (!win().find(find.q, !!find.cs, false, true, !!find.ww)) setNote('No more matches') }) }
  const replaceOne = () => { if (!find?.q) return; withSel(d => { const s = d.getSelection(); if (find.cs ? s.toString() === find.q : s.toString().toLowerCase() === find.q.toLowerCase()) { snap(); d.execCommand('insertText', false, find.r) } }); findNext() }
  const replaceAll = () => {
    if (!find?.q) return; const d = doc(); snap(); let n = 0
    const esc = find.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); const re = new RegExp(find.ww ? `\\b${esc}\\b` : esc, find.cs ? 'g' : 'gi')
    const w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT); const nodes = []; while (w.nextNode()) nodes.push(w.currentNode)
    nodes.forEach(t => { if (re.test(t.nodeValue)) { re.lastIndex = 0; t.nodeValue = t.nodeValue.replace(re, () => { n++; return find.r }) } })
    measure(); setNote(n ? `Replaced ${n} match${n > 1 ? 'es' : ''}` : 'No matches')
  }

  // ── Picture tools: size, trim the blank margin, crop by edges ──
  const picEl = () => doc()?.querySelector('img.pe-pic')
  // ── Meitei Mayek: Bmei keys → Unicode at the caret; Bmei04 font; convert old Bmei04 text to Unicode ──
  const mayekType = key => {
    const d = doc(), sel = d?.getSelection(); if (!sel?.rangeCount) return false
    if (key !== 'Backspace' && !typeBmeiKey('', key)) return false
    const r = sel.getRangeAt(0); if (!r.collapsed) r.deleteContents()
    let n = r.startContainer, off = r.startOffset
    if (n.nodeType !== 3) { const t = d.createTextNode(''); r.insertNode(t); n = t; off = 0 }
    const before = n.data.slice(0, off), after = n.data.slice(off)
    const next = key === 'Backspace' ? [...before].slice(0, -1).join('') : typeBmeiKey(before, key)
    if (next == null) return false
    n.data = next + after; const nr = d.createRange(); nr.setStart(n, next.length); nr.collapse(true); sel.removeAllRanges(); sel.addRange(nr); savedRange.current = nr.cloneRange()
    measure(); return true
  }
  const toggleMayek = () => { const v = !mayekRef.current; mayekRef.current = v; setMayek(v); if (!v) setMayekPad(false); setNote(v ? 'Bmei keyboard on: type Bmei04 keys' : 'Bmei keyboard off'); win()?.focus() }
  const mayekPress = key => { const w = win(), d = doc(); if (!d) return; w.focus(); const r = savedRange.current; if (r) { const s2 = d.getSelection(); s2.removeAllRanges(); s2.addRange(r) } snap(); if (!mayekType(key)) withSel(dd => dd.execCommand('insertText', false, key === 'Backspace' ? '' : key)) }
  const bmeiToUni = () => withSel(d => { const sn = d.getSelection(); const t = sn?.toString(); if (!t) return setNote('Select the old Bmei04 text first'); snap(); d.execCommand('insertText', false, bmeiToUnicode(t)); setNote('Converted to Unicode Meetei Mayek') })
  function syncPic() { const im = doc()?.querySelector('img.pe-pic'); if (!im) return setPicBox(null); const r = im.getBoundingClientRect(); setPicBox({ x: r.left, y: r.top, w: r.width, h: r.height }) }
  // Drag the corner (or the right / bottom edge) to resize: the figure keeps its shape; width is saved as a % of its column.
  const dragStart = e => {
    const im = picEl(); if (!im) return
    e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId)
    const r = im.getBoundingClientRect()
    snap(); picDrag.current = { x: e.clientX, y: e.clientY, w: r.width, ratio: r.width / Math.max(1, r.height), col: im.parentElement?.getBoundingClientRect().width || r.width, edge: e.currentTarget.dataset.edge }
  }
  const dragMove = e => {
    const st = picDrag.current, im = picEl(); if (!st || !im) return
    const dx = (e.clientX - st.x) / kRef.current, dy = (e.clientY - st.y) / kRef.current
    const want = st.edge === 'b' ? st.w + dy * st.ratio : st.edge === 'r' ? st.w + dx : st.w + Math.max(dx, dy * st.ratio)
    const w = Math.min(st.col, Math.max(24, want))
    Object.assign(im.style, { width: (w / st.col * 100).toFixed(1) + '%', maxWidth: '100%', height: 'auto', maxHeight: 'none' }); syncPic()
  }
  const dragEnd = () => { if (picDrag.current) { picDrag.current = null; measure() } }
  // Crop window: drag a box over the preview to keep just that part (the sliders fine-tune it).
  const cropDown = e => { const r = cropImg.current?.getBoundingClientRect(); if (!r) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); cropDrag.current = { r, x: e.clientX, y: e.clientY } }
  const cropMove = e => {
    const st = cropDrag.current; if (!st) return
    const px = v => Math.min(1, Math.max(0, (v - st.r.left) / st.r.width)), py = v => Math.min(1, Math.max(0, (v - st.r.top) / st.r.height))
    const x0 = Math.min(px(st.x), px(e.clientX)), x1 = Math.max(px(st.x), px(e.clientX)), y0 = Math.min(py(st.y), py(e.clientY)), y1 = Math.max(py(st.y), py(e.clientY))
    if (x1 - x0 < 0.03 || y1 - y0 < 0.03) return
    const c = v => Math.min(95, Math.round(v * 100))
    setCrop(cp => ({ ...cp, l: c(x0), t: c(y0), r: c(1 - x1), b: c(1 - y1) }))
  }
  const cropUp = () => { cropDrag.current = null }
  const figures = () => [...(doc()?.querySelectorAll('img') || [])].filter(x => !x.closest('.lh,.wmk'))
  // width as a % of the column the figure sits in (100% = the full column); the paper's own max-height no longer limits it
  const picWidth = f => {
    const im = picEl(); if (!im) return
    const box = im.parentElement?.getBoundingClientRect().width || 1, now = im.getBoundingClientRect().width / box * 100
    const pct = Math.round(Math.min(100, Math.max(10, typeof f === 'function' ? f(now) : f)))
    snap(); Object.assign(im.style, { width: pct + '%', maxWidth: '100%', height: 'auto', maxHeight: 'none' }); measure()
  }
  const picReset = () => { const im = picEl(); if (!im) return; snap(); ['width', 'maxWidth', 'height', 'maxHeight', 'marginLeft', 'marginRight'].forEach(k => { im.style[k] = '' }); measure() }
  const picAlign = where => { const im = picEl(); if (!im) return; snap(); im.style.display = 'block'; im.style.marginLeft = where === 'left' ? '' : 'auto'; im.style.marginRight = where === 'right' ? '0' : where === 'center' ? 'auto' : ''; measure() }
  const trimOne = async im => { try { const s = await trimmedSrc(im); if (s) { im.src = s; return true } } catch { /* a picture from another site can't be read */ } return false }
  const picTrim = async () => { const im = picEl(); if (!im) return; snap(); setNote(await trimOne(im) ? 'Blank space trimmed' : 'No blank space to trim'); measure() }
  // 🩹 Fix blank space: one tap removes what leaves gaps in the printed paper: page and column breaks, empty lines and boxes,
  // stray spacing and forced breaks on any part, and sections being kept whole on one page; figures' blank edges are trimmed too.
  const fixGaps = async () => {
    const d = doc(); if (!d?.body) return; snap(); let n = 0
    d.querySelectorAll('.pe-pbreak,.pe-break').forEach(el => { n++; if (!el.textContent.trim() && !el.querySelector('img,table')) el.remove(); else el.classList.remove('pe-pbreak', 'pe-break') })
    d.body.querySelectorAll('*').forEach(el => {
      const st = el.style; if (!st) return
      for (const k of ['breakBefore', 'breakAfter', 'pageBreakBefore', 'pageBreakAfter', 'breakInside', 'pageBreakInside']) if (st[k]) { st[k] = ''; n++ }
      for (const k of ['marginTop', 'marginBottom', 'paddingTop', 'paddingBottom', 'height', 'minHeight']) { const v = parseFloat(st[k]); if (v > 12 && !el.matches('img,.pe-tb,.pe-lines,.pe-lines i')) { st[k] = ''; n++ } }
    })
    const empty = el => !el.textContent.replace(/[\s\u00a0\u200b]/g, '') && !el.querySelector('img,table,svg,hr,input,.pe-lines,.pe-tb')
    d.body.querySelectorAll('p,div,h1,h2,h3,span').forEach(el => { if (el.isConnected && empty(el) && (el.matches('p,h1,h2,h3') || !el.className) && !el.closest('.wmk,.wm,.lh,.mt,.cb,.op,.o,.pe-tb,.pe-lines,table')) { el.remove(); n++ } })   // only blank lines the editor or a paste made; the paper's own boxes stay
    d.body.querySelectorAll('br+br').forEach(el => { el.remove(); n++ })
    d.body.querySelectorAll('.q > br:last-child, .sec > br:last-child, .q > br:first-child').forEach(el => { el.remove(); n++ })
    if (oRef.current.bal) set({ bal: false })
    let t = 0; for (const im of figures()) if (await trimOne(im)) t++
    measure(); setNote(n || t ? `Fixed ${n} gap${n === 1 ? '' : 's'}${t ? ` · trimmed ${t} figure${t === 1 ? '' : 's'}` : ''}` : 'No blank space found to fix')
  }
  const trimAll = async () => { const list = figures(); if (!list.length) return setNote('No figures in this paper'); snap(); let n = 0; for (const im of list) if (await trimOne(im)) n++; setNote(n ? `Blank space trimmed in ${n} figure${n > 1 ? 's' : ''}` : 'No blank space to trim'); measure() }
  const openCrop = () => { const im = picEl(); if (im) setCrop({ src: im.src, t: 0, r: 0, b: 0, l: 0 }) }
  const applyCrop = async () => {
    const im = picEl(); if (!im || !crop) return setCrop(null)
    snap(); try { im.src = await croppedSrc(im, crop); setNote('Figure cropped') } catch { setNote('This picture cannot be cropped') }
    setCrop(null); measure()
  }
  const picDelete = () => { const im = picEl(); if (!im) return; snap(); im.remove(); setPic(false); setTab('home'); measure() }

  // ── Export ──
  const cleanHtml = () => {
    const d = doc(); d.querySelectorAll('.pe-sel').forEach(x => x.classList.remove('pe-sel')); d.querySelectorAll('img.pe-pic').forEach(x => x.classList.remove('pe-pic'))
    const c = d.documentElement.cloneNode(true)
    c.querySelectorAll('.pe-cmt').forEach(x => x.replaceWith(...x.childNodes))
    c.querySelectorAll('[contenteditable],[spellcheck]').forEach(x => { x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck') })
    return '<!doctype html>\n' + c.outerHTML
  }
  const slug = (title || 'paper').replace(/[^\w\-]+/g, '_').slice(0, 60)
  const doPrint = () => {
    if (!doc()) return
    const out = cleanHtml()
    if (onPrint) onPrint(out)
    else { const w = window.open('', '_blank'); if (w) { w.document.write(out.replace('</body>', '<script>window.onload=()=>window.print()</script></body>')); w.document.close() } else setNote('Allow pop-ups to print') }
    setFileMenu(false)
  }
  const doWord = () => { const out = cleanHtml().replace('<html', '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"'); download(slug + '.doc', '﻿' + out, 'application/msword'); setFileMenu(false); setNote('Word file downloaded') }
  const doHtml = () => { download(slug + '.html', cleanHtml(), 'text/html'); setFileMenu(false); setNote('HTML file downloaded') }
  const doCopy = async () => { try { await navigator.clipboard.writeText(doc().body.innerText); setNote('Paper text copied') } catch { setNote('Copy blocked by the browser') } setFileMenu(false) }
  const reset = () => { if (!window.confirm('Undo every change and bring back the original paper — for everyone?')) return; skipShared.current = true; setTimeout(() => pushRef.current(true), 1500); setO(DEFAULTS); setSel(null); undo.current = []; redo.current = []; sync(); setGen(g => g + 1); setFileMenu(false); lastSaved.current = ''; dropDraft('Before “Undo all changes”') }

  // ── Advanced features ──
  const blockOf = () => { const n = savedRange.current?.startContainer; return (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.q,.sec,.ins,.in,.note,.pass,.ps,p,div,li,td,h1,h2,h3') }
  const formatPainter = () => {
    const d = doc(); const n = savedRange.current?.startContainer; const el = n?.nodeType === 1 ? n : n?.parentElement; if (!el) return setNote('Click in some formatted text first')
    const cs = win().getComputedStyle(el)
    painter.current = { fontFamily: cs.fontFamily, fontSize: cs.fontSize, color: cs.color, fontWeight: cs.fontWeight, fontStyle: cs.fontStyle, textDecorationLine: cs.textDecorationLine }
    setPainting(true); setNote('Now select the text to format'); d.body.focus()
  }
  const changeCase = mode => withSel(d => {
    const t = d.getSelection().toString(); if (!t) return
    const out = mode === 'upper' ? t.toUpperCase() : mode === 'lower' ? t.toLowerCase() : mode === 'title' ? t.toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()) : t.toLowerCase().replace(/(^\s*|[.!?]\s+)(\S)/g, (m, a, b) => a + b.toUpperCase())
    snap(); d.execCommand('insertText', false, out)
  })
  const shade = c => { const b = blockOf(); if (b) { snap(); b.style.background = c } }
  const border = () => { const b = blockOf(); if (b) { snap(); b.style.border = b.style.border ? '' : '.8pt solid #444'; b.style.padding = b.style.border ? '2mm' : '' } }
  const cell = () => { const n = savedRange.current?.startContainer; return (n?.nodeType === 1 ? n : n?.parentElement)?.closest('td,th') }
  const tbl = fn => { const td = cell(); if (!td) return setNote('Click inside a table first'); snap(); fn(td, td.parentElement, td.closest('table')); measure() }
  const addRow = after => tbl((td, tr) => { const c = tr.cloneNode(true); c.querySelectorAll('td,th').forEach(x => { x.innerHTML = '&nbsp;'; x.style.background = '' }); after ? tr.after(c) : tr.before(c) })
  const addCol = after => tbl((td, tr, t) => { const i = [...tr.children].indexOf(td); t.querySelectorAll('tr').forEach(r => { const c = r.children[i]; if (!c) return; const n = c.cloneNode(false); n.innerHTML = '&nbsp;'; after ? c.after(n) : c.before(n) }) })
  const delRow = () => tbl((td, tr, t) => { tr.remove(); if (!t.querySelector('tr')) t.remove() })
  const delCol = () => tbl((td, tr, t) => { const i = [...tr.children].indexOf(td); t.querySelectorAll('tr').forEach(r => r.children[i]?.remove()); if (!t.querySelector('td,th')) t.remove() })
  const delTable = () => tbl((td, tr, t) => t.remove())
  const shadeCell = c => tbl(td => { td.style.background = c })
  const tableBorders = mode => tbl((td, tr, t) => { t.querySelectorAll('td,th').forEach(x => { x.style.border = mode === 'none' ? 'none' : '.7pt solid #555' }) })
  const EQ = { frac: '<span class="pe-fr"><span>a</span><span>b</span></span>', sqrt: '√<span class="pe-rt">x</span>', pow: 'x<sup>2</sup>', sub: 'x<sub>n</sub>', mixed: '2<span class="pe-fr"><span>1</span><span>3</span></span>', ratio: 'a : b', abs: '|x|', deg: '90°' }
  const addEq = k => { if (EQ[k]) { snap(); fmt('insertHTML', EQ[k] + '&nbsp;') } }
  const AIDS = {
    blank: '________________',
    lines: '<div class="pe-lines"><i></i><i></i><i></i></div>',
    marks: '<span style="float:right;border:.7pt solid #444;padding:0 5px;font-size:.85em">[ 1 mark ]</span>',
    rough: '<div style="border:.8pt dashed #777;min-height:30mm;padding:2mm;margin:2mm 0;font-size:.85em;color:#777">Rough work</div>',
    cand: '<div class="cand"><span class="w">Name <i></i></span><span>Roll No. <i></i></span><span>Date <i></i></span></div>',
    omr: '<div style="margin:2mm 0">Answer: ○ (a) &nbsp; ○ (b) &nbsp; ○ (c) &nbsp; ○ (d)</div>',
  }
  const addAid = k => { if (AIDS[k]) { snap(); fmt('insertHTML', AIDS[k]) } }
  const addComment = () => {
    const d = doc(); const r = savedRange.current; if (!r || r.collapsed) return setNote('Select some text first, then add a comment')
    const c = window.prompt('Comment'); if (!c) return
    snap(); const sp = d.createElement('span'); sp.className = 'pe-cmt'; sp.title = c
    try { r.surroundContents(sp) } catch { sp.appendChild(r.extractContents()); r.insertNode(sp) }
    measure(); setNav(true); setNote('Comment added (not printed)')
  }
  const clearComments = () => { const d = doc(); const n = d.querySelectorAll('.pe-cmt'); if (!n.length) return; snap(); n.forEach(x => x.replaceWith(...x.childNodes)); measure() }
  const jump = el => {
    const c = boxRef.current, f = ref.current; if (!c || !el) return
    const top = f.getBoundingClientRect().top - c.getBoundingClientRect().top + c.scrollTop + el.getBoundingClientRect().top * k
    c.scrollTo({ top: Math.max(0, top - 60), behavior: 'smooth' })
    el.animate?.([{ outline: '3px solid #f5b400' }, { outline: '3px solid transparent' }], { duration: 1400 })
  }
  const dictate = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) return setNote('Dictation is not supported in this browser (use Chrome or Edge)')
    if (dictating) { recog.current?.stop(); setDictating(false); return }
    const r = new SR(); r.lang = lang; r.continuous = true; r.interimResults = false
    r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) withSel(d => d.execCommand('insertText', false, e.results[i][0].transcript + ' ')) }
    r.onend = () => setDictating(false); r.onerror = () => setDictating(false)
    recog.current = r; r.start(); setDictating(true); setNote('Listening… speak now')
  }
  useEffect(() => () => recog.current?.stop(), [])
  const docStats = () => {
    const d = doc(); const t = d?.body.innerText || ''; const w = (t.match(/\S+/g) || []).length
    return [['Pages (approx.)', pages], ['Words', w], ['Characters (no spaces)', t.replace(/\s/g, '').length], ['Characters (with spaces)', t.length], ['Sections', d?.querySelectorAll('.sec').length || 0], ['Questions', d?.querySelectorAll('.q').length || 0], ['Tables', d?.querySelectorAll('table').length || 0], ['Pictures', d?.querySelectorAll('img').length || 0], ['Comments', d?.querySelectorAll('.pe-cmt').length || 0], ['Reading time', Math.max(1, Math.round(w / 200)) + ' min']]
  }
  const restoreDraft = () => { const d = doc(); snap(); d.body.innerHTML = draft.h; lastSaved.current = draft.h; if (draft.o) setO({ ...DEFAULTS, ...draft.o }); setDraft(null); measure(); setNote('Draft restored') }
  // Nothing is lost: a draft that is set aside (Discard, or Undo all changes) is kept in Version history first.
  const dropDraft = async (why = 'Changes not restored') => {
    const sv = draft || await drafts.getItem(draftKey); setDraft(null)
    if (sv?.h) { const v0 = await drafts.getItem(verKey); const v = Array.isArray(v0) ? v0 : []; v.unshift({ name: `${why} · ${new Date(sv.at || Date.now()).toLocaleString('en-GB')}`, at: sv.at || Date.now(), h: sv.h, o: sv.o }); await drafts.setItem(verKey, v.slice(0, 20)) }
    await drafts.removeItem(draftKey)
  }
  // File → Restore my last changes: brings back the last kept draft even after the banner was closed
  const recoverDraft = async () => { setFileMenu(false); const sv = await drafts.getItem(draftKey); if (!sv?.h) return setNote('No saved changes for this paper'); if (sv.h === doc()?.body.innerHTML) return setNote('Your last changes are already showing'); setDraft(sv) }

  // ── More advanced features ──
  const wrapSel = style => withSel(d => { const sn = d.getSelection(); if (!sn || sn.isCollapsed) return; snap(); const r = sn.getRangeAt(0); const sp = d.createElement('span'); Object.assign(sp.style, style); sp.appendChild(r.extractContents()); r.insertNode(sp) })
  const PRESETS = {
    title: { fontSize: '20pt', fontWeight: '800', textAlign: 'center', color: '#132a4f', margin: '2mm 0 3mm', letterSpacing: '.02em' },
    subtitle: { fontSize: '12pt', fontWeight: '600', textAlign: 'center', color: '#4a5366', margin: '0 0 3mm', letterSpacing: '.12em', textTransform: 'uppercase' },
    quote: { fontStyle: 'italic', color: '#374151', borderLeft: '3pt solid #c58b00', padding: '1mm 4mm', margin: '2mm 0' },
    callout: { background: '#eef3fb', border: '.8pt solid #9bb0d4', borderLeft: '3pt solid #2b579a', padding: '2.5mm 3.5mm', margin: '2mm 0', borderRadius: '2pt' },
    emphasis: { fontWeight: '700', color: '#a00000' },
  }
  const applyStyle = name => { const b = blockOf(); if (!b || b === doc().body) return setNote('Click in a paragraph first'); snap(); b.removeAttribute('style'); if (name !== 'normal') Object.assign(b.style, PRESETS[name]); measure() }
  const openPara = () => {
    const b = blockOf(); if (!b) return setNote('Click in a paragraph first')
    const cs = win().getComputedStyle(b), mm = v => Math.round((parseFloat(v) || 0) * 0.2646 * 10) / 10
    setPara({ left: mm(cs.marginLeft), right: mm(cs.marginRight), first: mm(cs.textIndent), before: Math.round((parseFloat(cs.marginTop) || 0) * .75), after: Math.round((parseFloat(cs.marginBottom) || 0) * .75), line: b.style.lineHeight || '', align: cs.textAlign === 'start' ? 'left' : cs.textAlign })
    setDlg('para')
  }
  const applyPara = () => {
    const b = blockOf(); if (!b) return; snap(); const g = k2 => para[k2] === '' || para[k2] == null ? '' : para[k2]
    b.style.marginLeft = g('left') !== '' ? g('left') + 'mm' : ''; b.style.marginRight = g('right') !== '' ? g('right') + 'mm' : ''; b.style.textIndent = g('first') !== '' ? g('first') + 'mm' : ''
    b.style.marginTop = g('before') !== '' ? g('before') + 'pt' : ''; b.style.marginBottom = g('after') !== '' ? g('after') + 'pt' : ''
    b.style.lineHeight = para.line || ''; if (para.align) b.style.textAlign = para.align
    setDlg(null); measure()
  }
  const toggleLock = () => { const el = cur(); if (!el) return setNote('Select a question or block first'); snap(); const on = el.getAttribute('contenteditable') === 'false'; if (on) { el.removeAttribute('contenteditable'); el.classList.remove('pe-lock') } else { el.setAttribute('contenteditable', 'false'); el.classList.add('pe-lock') } setNote(on ? 'Block unlocked' : 'Block locked — text can no longer be edited') }
  const addBox = () => { snap(); fmt('insertHTML', '<div class="pe-tb">Type here</div><p><br></p>') }
  const SHAPES = { rect: '<span style="display:inline-block;width:24mm;height:14mm;border:1pt solid #333;vertical-align:middle"></span>', circle: '<span style="display:inline-block;width:18mm;height:18mm;border:1pt solid #333;border-radius:50%;vertical-align:middle"></span>', tri: '<span style="display:inline-block;width:0;height:0;border-left:10mm solid transparent;border-right:10mm solid transparent;border-bottom:17mm solid #333;vertical-align:middle"></span>', arrow: '<span style="font-size:1.6em;line-height:1">&#10132;</span>', grid: '<span style="display:inline-block;width:25mm;height:25mm;vertical-align:middle;border:1pt solid #333;background:linear-gradient(#999 1px,transparent 1px) 0 0/5mm 5mm,linear-gradient(90deg,#999 1px,transparent 1px) 0 0/5mm 5mm"></span>', nline: '<span style="display:inline-block;width:70mm;border-top:1.2pt solid #333;vertical-align:middle;margin:0 2mm"></span>' }
  const addShape = k2 => { if (SHAPES[k2]) { snap(); fmt('insertHTML', SHAPES[k2] + '&nbsp;') } }
  const addMap = () => {
    const d = doc(); const rows = []; let cur2 = null
    d.querySelectorAll('.sec, .q').forEach(el => { if (el.classList.contains('sec')) { cur2 = { t: el.innerText.trim(), a: null, b: null, n: 0 }; rows.push(cur2) } else if (cur2) { const no = (el.querySelector(':scope > b, :scope > .qt > b')?.textContent || '').replace(/[^\dA-Za-z]/g, ''); cur2.a = cur2.a || no; cur2.b = no; cur2.n++ } })
    if (!rows.length) return setNote('No sections found')
    snap(); const el = d.createElement('div'); el.className = 'ins'; el.innerHTML = '<b>Paper map</b><br>' + rows.map(r => `${r.t} — ${r.n} questions${r.a ? ` (${r.a}–${r.b})` : ''}`).join('<br>'); place(el); measure(); setNote('Paper map inserted')
  }
  const checkPaper = () => {
    const d = doc(); const out = []; const seen = new Map(); let expect = 0
    const lbl = q => (q.querySelector(':scope > b, :scope > .qt > b')?.textContent || '?')
    d.querySelectorAll('.sec, .q').forEach(el => {
      if (el.classList.contains('sec')) { if (!el.nextElementSibling || el.nextElementSibling.classList.contains('sec')) out.push({ el, msg: `Section "${el.innerText.trim().slice(0, 30)}" has no questions` }); return }
      const t = (el.querySelector('.t')?.innerText || '').trim(), no = lbl(el), opts = [...el.querySelectorAll('.o > span, .op > span')]
      if (!t || /Type the new question here/i.test(t)) out.push({ el, msg: `Question ${no} is empty or still a placeholder` })
      if (opts.length && opts.length < 4) out.push({ el, msg: `Question ${no} has only ${opts.length} options` })
      if (opts.some(x => /\bOption [A-D]\b$/.test(x.innerText.trim()))) out.push({ el, msg: `Question ${no} still has placeholder options` })
      const key = t.toLowerCase().replace(/\s+/g, ' ').slice(0, 120); if (key && seen.has(key)) out.push({ el, msg: `Question ${no} repeats the text of question ${seen.get(key)}` }); else if (key) seen.set(key, no)
      const nn = parseInt(no.replace(/\D/g, '')); if (nn) { if (expect && nn !== expect + 1 && !restart) out.push({ el, msg: `Numbering jumps from ${expect} to ${nn} at question ${no}` }); expect = nn }
    })
    d.querySelectorAll('img:not([alt])').forEach(el => out.push({ el, msg: 'A picture has no description (alt text)' }))
    setIssues(out); setDlg('check')
  }
  const loadVers = async () => { const v = await drafts.getItem(verKey); setVersions(Array.isArray(v) ? v : []) }
  const saveVersion = () => {
    const name = window.prompt('Name this version', new Date().toLocaleString('en-GB')); if (!name) return
    const h = doc().body.innerHTML
    drafts.getItem(verKey).then(v0 => { const v = Array.isArray(v0) ? v0 : []; v.unshift({ name, at: Date.now(), h, o }); return drafts.setItem(verKey, v.slice(0, 20)) }).then(ok => setNote(ok ? 'Version saved' : 'Could not save — browser storage is full'))
    setFileMenu(false)
  }
  const openVersions = () => { loadVers(); setDlg('vers'); setFileMenu(false) }
  const restoreVersion = v => { if (!window.confirm(`Restore “${v.name}”? Your current text will be replaced (Ctrl+Z brings it back).`)) return; snap(); doc().body.innerHTML = v.h; if (v.o) setO({ ...DEFAULTS, ...v.o }); setDlg(null); measure() }
  const deleteVersion = async i => { const v0 = await drafts.getItem(verKey); const v = Array.isArray(v0) ? v0 : []; v.splice(i, 1); await drafts.setItem(verKey, v); setVersions(v) }
  const readAloud = () => {
    const ss = window.speechSynthesis; if (!ss) return setNote('Read aloud is not supported in this browser')
    if (reading || ss.speaking) { ss.cancel(); setReading(false); return }
    const d = doc(); const t = d.getSelection().toString() || d.body.innerText; const u = new SpeechSynthesisUtterance(t); u.lang = lang; u.onend = () => setReading(false); u.onerror = () => setReading(false)
    ss.speak(u); setReading(true); setNote('Reading… click again to stop')
  }
  useEffect(() => () => window.speechSynthesis?.cancel(), [])
  const COMMANDS = [
    ['Bold', () => fmt('bold')], ['Italic', () => fmt('italic')], ['Underline', () => fmt('underline')], ['Bullet list', () => fmt('insertUnorderedList')], ['Numbered list', () => fmt('insertOrderedList')],
    ['Align left', () => fmt('justifyLeft')], ['Align centre', () => fmt('justifyCenter')], ['Align right', () => fmt('justifyRight')], ['Justify', () => fmt('justifyFull')],
    ['Insert table', addTable], ['Insert picture', () => fileRef.current?.click()], ['Insert text box', addBox], ['Insert page break', addPage], ['Add question', addQuestion], ['Add section heading', addSection], ['Insert paper map', addMap],
    ['Find and replace', () => setFind(f => f || { q: '', r: '' })], ['Print / save as PDF', doPrint], ['Download Word', doWord], ['Download HTML', doHtml], ['Word count', () => setDlg('stats')],
    ['Check paper for problems', checkPaper], ['Toggle spelling check', () => setSpell(v => !v)], ['Read aloud', readAloud], ['Dictate', dictate], ['Paragraph settings', openPara], ['Add comment', addComment],
    ['Zoom fit width', () => setZoom(0)], ['Zoom 100%', () => setZoom(1)], ['Navigation pane', () => setNav(v => !v)], ['Auto-fit options', autoFitAll], ['Fix blank space', fixGaps], ['Renumber questions', () => { snap(); renum() }],
    ['Save version', saveVersion], ['Version history', openVersions], ['Keyboard shortcuts', () => setHelp(true)], ['Format painter', formatPainter], ['Lock selected block', toggleLock], ['Page setup', () => setTab('layout')],
  ]
  const tellHits = tell.trim() ? COMMANDS.filter(([n]) => n.toLowerCase().includes(tell.trim().toLowerCase())).slice(0, 8) : []

  // ── Word keyboard shortcuts & mouse ──
  const [help, setHelp] = useState(false)
  const caretIntoView = r => {
    const c = boxRef.current, f = ref.current; if (!c || !f || !r.collapsed) return
    const rr = r.getBoundingClientRect(); if (!rr || (!rr.height && !rr.top)) return
    const fb = f.getBoundingClientRect(), cb = c.getBoundingClientRect()
    const top = fb.top + rr.top * k, bot = fb.top + rr.bottom * k
    if (top < cb.top + 8) c.scrollTop -= cb.top + 8 - top
    else if (bot > cb.bottom - 8) c.scrollTop += bot - (cb.bottom - 8)
  }
  const stepSize = dir => {
    const d = doc(); const n = d?.getSelection()?.anchorNode; const el = n?.nodeType === 1 ? n : n?.parentElement; if (!el) return
    const pt = parseFloat(win().getComputedStyle(el).fontSize) * 0.75
    const next = dir > 0 ? SIZES.find(z => z > pt + .4) : [...SIZES].reverse().find(z => z < pt - .4)
    if (next) fontSizePt(next)
  }
  const nextCell = (d, back) => {
    const n = d.getSelection()?.anchorNode; const td = (n?.nodeType === 1 ? n : n?.parentElement)?.closest('td,th'); if (!td) return false
    const cells = [...td.closest('table').querySelectorAll('td,th')]; let i = cells.indexOf(td) + (back ? -1 : 1)
    if (i >= cells.length) { snap(); const tr = td.parentElement.cloneNode(true); tr.querySelectorAll('td,th').forEach(c => { c.innerHTML = '&nbsp;' }); td.parentElement.after(tr); i = cells.length }
    const t = td.closest('table').querySelectorAll('td,th')[Math.max(0, i)]; const r = d.createRange(); r.selectNodeContents(t); r.collapse(true); const s = d.getSelection(); s.removeAllRanges(); s.addRange(r); return true
  }
  const moveCaretBlock = dir => {
    const d = doc(); const n = d.getSelection()?.anchorNode; const b = (n?.nodeType === 1 ? n : n?.parentElement)?.closest('.q,.sec,.ins,.in,.note,.pass,.ps'); if (!b) return
    d.querySelectorAll('.pe-sel').forEach(x => x.classList.remove('pe-sel')); b.classList.add('pe-sel'); setSel(b.classList.contains('q') ? 'q' : b.classList.contains('sec') ? 'sec' : 'block'); move(dir)
  }
  keyRef.current = e => {
    const mod = e.ctrlKey || e.metaKey, sh = e.shiftKey, alt = e.altKey, key = e.key.toLowerCase(), code = e.code
    const stop = () => { e.preventDefault(); e.stopPropagation() }
    const inPage = e.target?.ownerDocument === doc()
    const typing = !inPage && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')
    if (key === 'escape') { if (help) setHelp(false); else if (find) setFind(null); else if (fileMenu) setFileMenu(false); else close(); return }
    if (key === 'f1' && mod) { stop(); setRibbon(v => !v); return }
    if (key === 's' && mod && !sh && !alt) { stop(); saveDraft(); pushServer(true); return }
    if (key === 'f1') { stop(); setHelp(h => !h); return }
    if (key === 'f3') { stop(); findNext(); return }
    if (typing) return
    if (key === 'enter' && inPage && !mod && !alt) {
      const n = doc().getSelection()?.anchorNode; const el = n?.nodeType === 1 ? n : n?.parentElement
      if (el?.closest('.q') && !el.closest('td,th,li')) { stop(); fmt('insertLineBreak'); return }
    }
    if (key === 'pagedown' || key === 'pageup') { stop(); const c = boxRef.current; c.scrollBy({ top: (key === 'pagedown' ? 1 : -1) * c.clientHeight * .9 }); return }
    if (alt && sh && (key === 'arrowup' || key === 'arrowdown')) { stop(); moveCaretBlock(key === 'arrowup' ? -1 : 1); return }
    if (key === 'tab' && inPage && !mod && !alt) {
      stop(); const d = doc()
      if (nextCell(d, sh)) return
      if (fmtState.ul || fmtState.ol) { fmt(sh ? 'outdent' : 'indent'); return }
      if (sh) fmt('outdent'); else fmt('insertText', '    '); return
    }
    if (!mod) return
    if (key === 'enter') { stop(); snap(); fmt('insertHTML', '<div class="pe-pbreak" style="height:1px"></div><p><br></p>'); return }
    if (key === ' ' && sh) { stop(); fmt('insertText', ' '); return }
    if (key === ' ') { stop(); fmt('removeFormat'); return }
    if (alt && ['1', '2', '3'].includes(key)) { stop(); block('h' + key); return }
    if (alt) return
    const hit = { l: () => fmt('justifyLeft'), e: () => fmt('justifyCenter'), r: () => fmt('justifyRight'), j: () => fmt('justifyFull'),
      m: () => fmt(sh ? 'outdent' : 'indent'), k: () => { const u = window.prompt('Link address (https://…)'); if (u) fmt('createLink', u) },
      s: doWord, p: doPrint, f: () => setFind(f => f || { q: '', r: '' }), h: () => setFind(f => f || { q: '', r: '' }),
      a: null, b: null, i: null, u: null, x: null, c: null, v: null, z: null, y: null }
    if (!sh && key === 'y') { stop(); doRedo(); return }
    if (sh && key === 'z') { stop(); doRedo(); return }
    if (!sh && key === 'z' && inPage && undo.current.length) { stop(); doUndo(); return }
    if (sh && key === 'n') { stop(); block('p'); return }
    if (sh && key === 'l') { stop(); fmt('insertUnorderedList'); return }
    if (sh && code === 'Digit8') { stop(); fmt('insertUnorderedList'); return }
    if (!sh && code === 'Equal') { stop(); fmt('subscript'); return }
    if (sh && code === 'Equal') { stop(); fmt('superscript'); return }
    if (sh && code === 'Period') { stop(); stepSize(1); return }
    if (sh && code === 'Comma') { stop(); stepSize(-1); return }
    if (!sh && code === 'BracketRight') { stop(); stepSize(1); return }
    if (!sh && code === 'BracketLeft') { stop(); stepSize(-1); return }
    if (!sh && code === 'Digit0') { stop(); setZoom(0); return }
    if (!sh && key === '1') { stop(); lineSpace('1'); return }
    if (!sh && key === '2') { stop(); lineSpace('2'); return }
    if (!sh && key === '5') { stop(); lineSpace('1.5'); return }
    if (hit[key] && !sh) { stop(); hit[key](); return }
    if (sh && key === 'p') return
  }
  wheelRef.current = e => {
    if (!(e.ctrlKey || e.metaKey)) return
    e.preventDefault(); setZoom(z => { const cur = z || k; return Math.min(2, Math.max(.4, +(cur + (e.deltaY < 0 ? .1 : -.1)).toFixed(2))) })
  }

  // ── Ribbon building blocks ──
  const Btn = ({ onClick, tip, on, children, wide, disabled }) => <button type="button" className={'wd-b' + (on ? ' on' : '') + (wide ? ' wide' : '')} title={tip} disabled={disabled} onMouseDown={keep} onClick={onClick}>{children}</button>
  const Cmd = ({ cmd, val, tip, on, children }) => <Btn tip={tip} on={on} onClick={() => fmt(cmd, val)}>{children}</Btn>
  const Group = ({ name, children }) => <div className="wd-g"><div className="wd-gi">{children}</div><div className="wd-gn">{name}</div></div>
  const Big = ({ onClick, icon, label, disabled, tip }) => <button type="button" className="wd-big" disabled={disabled} title={tip || label} onMouseDown={keep} onClick={onClick}><span>{icon}</span>{label}</button>
  const lab = { display: 'grid', gap: 3, fontSize: 11.5, fontWeight: 700, color: '#334155' }
  const Tab = ({ id, children }) => <button type="button" className={'wd-tab' + (tab === id && ribbon ? ' on' : '')} onClick={() => { setTab(id); setFileMenu(false); setRibbon(true) }} onDoubleClick={() => setRibbon(v => !v)}>{children}</button>
  kRef.current = k
  const avail = Math.max(300, ph - 132)   // printable height of a page (A4 margins ≈ 35 mm)
  const pages = Math.max(1, Math.ceil((docH - 40) / avail))
  const ticks = Array.from({ length: 22 }, (_, i) => i)

  return createPortal(
    <div className="wd" role="dialog" aria-modal="true" aria-label="Paper editor" onClick={e => e.stopPropagation()}>
      <style>{`
.wd{position:fixed;inset:0;z-index:2000;display:flex;flex-direction:column;background:#e6e6e6;font-family:"Segoe UI",system-ui,Arial,sans-serif;color:#1f2937;font-size:12.5px}
.wd *{box-sizing:border-box}
.wd{--wd-h:34px}
.wd-title{display:flex;align-items:center;gap:6px;background:#2b579a;color:#fff;padding:0 6px 0 8px;height:var(--wd-h)}
.wd-title b{flex:none;max-width:26vw;text-align:center;font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wd-qa{height:26px;min-width:28px;border:0;border-radius:4px;background:transparent;color:#fff;font-size:15px;cursor:pointer}.wd-qa:hover{background:rgba(255,255,255,.18)}
.wd-tabs{display:flex;flex:1;min-width:0;align-self:stretch;align-items:flex-end;padding:0;gap:2px;overflow-x:auto;scrollbar-width:none}.wd-tabs::-webkit-scrollbar{display:none}
.wd-tab{flex:none;border:0;background:transparent;color:#fff;padding:5px 12px 5px;font-size:13px;cursor:pointer;border-radius:5px 5px 0 0}.wd-tab:hover{background:rgba(255,255,255,.14)}.wd-tab.on{background:#f3f3f3;color:#2b579a;font-weight:600}.wd-tab.file{background:#1e3f73;font-weight:600}
.wd-rib{background:#f3f3f3;border-bottom:1px solid #d0d0d0;display:flex;align-items:stretch;min-height:72px;padding:2px 6px 0;overflow-x:auto;gap:0}
.wd-g{display:flex;flex-direction:column;justify-content:space-between;padding:0 8px;border-right:1px solid #d9d9d9;flex:none}.wd-gi{display:flex;flex-wrap:wrap;align-content:flex-start;align-items:center;gap:3px;padding-top:2px;max-width:340px}.wd-gn{text-align:center;font-size:10.5px;color:#555;padding:1px 0 2px}
.wd-b{min-width:28px;height:28px;padding:0 6px;border:1px solid transparent;border-radius:4px;background:transparent;font-size:13px;cursor:pointer;color:#1f2937}.wd-b:hover:not(:disabled){background:#e1e5ec;border-color:#c5cbd6}.wd-b.on{background:#cfd9ec;border-color:#9bb0d4}.wd-b:disabled{opacity:.4}.wd-b.wide{padding:0 10px}
.wd-big{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:52px;padding:2px 5px;border:1px solid transparent;border-radius:4px;background:transparent;cursor:pointer;font-size:11px;color:#1f2937}.wd-big span{font-size:18px;line-height:22px}.wd-big:hover:not(:disabled){background:#e1e5ec;border-color:#c5cbd6}.wd-big:disabled{opacity:.4}
.wd-sel{height:26px;border:1px solid #c5cbd6;border-radius:3px;background:#fff;font-size:12.5px;padding:0 4px}
.wd-col{display:inline-flex;align-items:center;justify-content:center;width:30px;height:28px;border-radius:4px;cursor:pointer;position:relative;font-weight:700}.wd-col:hover{background:#e1e5ec}.wd-col input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%}
.wd-work{flex:1;min-height:0;display:flex;flex-direction:column}
.wd-ruler{height:22px;background:#f3f3f3;border-bottom:1px solid #d0d0d0;position:relative;overflow:hidden;flex:none}
.wd-canvas{flex:1;min-height:0;overflow:auto;background:#e6e6e6;padding:18px 0 40px}
.wd-page{margin:0 auto;position:relative;box-shadow:0 1px 4px rgba(0,0,0,.35),0 6px 24px rgba(0,0,0,.18);background:#fff}
.wd-status{display:flex;align-items:center;gap:16px;height:26px;background:#2b579a;color:#fff;padding:0 12px;font-size:12px}.wd-status input[type=range]{width:130px}
.wd-note{background:#dcfce7;color:#166534;border-radius:999px;padding:1px 10px;font-weight:600}
.wd-file{position:absolute;left:0;top:var(--wd-h);bottom:26px;width:270px;background:#1e3f73;z-index:5;padding:14px 0;box-shadow:6px 0 24px rgba(0,0,0,.3)}.wd-file button{display:block;width:100%;text-align:left;background:transparent;border:0;color:#fff;padding:12px 22px;font-size:13.5px;cursor:pointer}.wd-file button:hover{background:rgba(255,255,255,.14)}.wd-file h5{margin:6px 22px 4px;color:#a9c2ea;font-size:11px;letter-spacing:.1em;text-transform:uppercase}
.wd-find{position:absolute;right:22px;top:calc(var(--wd-h) + 44px);z-index:6;width:300px;background:#fff;border:1px solid #c5cbd6;border-radius:8px;box-shadow:0 12px 34px rgba(0,0,0,.28);padding:12px;display:grid;gap:8px}.wd-find input{height:30px;border:1px solid #c5cbd6;border-radius:5px;padding:0 8px;font-size:13px;width:100%}
@media (max-width:1100px){.wd-title b{display:none}}@media (max-width:800px){.wd-tell{display:none}}
@media (max-width:760px){
.wd{--wd-h:74px}
.wd-title{flex-wrap:wrap;height:auto;min-height:var(--wd-h);padding:0 4px;row-gap:0;align-content:flex-start}
.wd-title>.wd-qa{height:34px;min-width:40px;font-size:17px}.wd-title>.wd-qa[title^="Find"]{margin-left:auto}
.wd-tabs{order:5;flex-basis:100%;height:38px;padding:0 2px;scroll-snap-type:x proximity}.wd-tab{padding:8px 13px;font-size:14px;scroll-snap-align:start}
.wd-rib{min-height:0;padding:3px 4px 2px;scroll-snap-type:x proximity}.wd-g{padding:0 5px;scroll-snap-align:start}.wd-gn{display:none}.wd-gi{flex-wrap:nowrap;max-width:none}
.wd-big{min-width:50px;padding:3px 4px;font-size:10.5px}.wd-big span{font-size:19px}.wd-b{min-width:36px;height:36px}.wd-sel{height:34px}
.wd-ruler{display:none}.wd-canvas{padding:8px 0 24px}
.wd-status{gap:8px;height:34px;padding:0 8px;white-space:nowrap;overflow:hidden}.wd-status .wd-words{display:none}.wd-online{max-width:38vw;overflow:hidden;text-overflow:ellipsis}.wd-note{overflow:hidden;text-overflow:ellipsis;max-width:42vw}.wd-status input[type=range]{width:90px}
.wd-file{width:min(270px,82vw)}.wd-find{max-width:94vw}
}
.wd-pn{display:grid;grid-template-columns:1fr 1fr;gap:6px}.wd-pn button{height:30px;border:1px solid #c5cbd6;border-radius:5px;background:#f6f8fb;cursor:pointer;font-weight:600;font-size:12px}.wd-pn button:hover{background:#e5ebf4}
`}</style>

      <div className="wd-title">
        <button className="wd-qa" onClick={doPrint} title="Print (Ctrl+P)">🖨</button>
        <button className="wd-qa" onClick={() => { saveDraft(); pushServer(true) }} title={'Save for everyone (Ctrl+S)' + (online ? ' — ' + online : '')}>💾</button>
        <button className="wd-qa" onClick={doUndo} title="Undo (Ctrl+Z)">↶</button>
        <button className="wd-qa" onClick={doRedo} title="Redo (Ctrl+Y)">↷</button>
        <div className="wd-tabs" role="tablist">
        <button className="wd-tab file" onClick={() => setFileMenu(v => !v)}>File</button>
        <button type="button" className="wd-tab" style={{ marginLeft: 'auto', order: 9 }} title="Collapse / expand the ribbon (Ctrl+F1)" onClick={() => setRibbon(v => !v)}>{ribbon ? '⌃' : '⌄'}</button>
        <Tab id="home">Home</Tab><Tab id="insert">Insert</Tab><Tab id="layout">Layout</Tab><Tab id="review">Review</Tab><Tab id="paper">Paper</Tab><Tab id="view">View</Tab><Tab id="mayek">ꯃ Meitei Mayek</Tab>{pic && <button type="button" className={'wd-tab' + (tab === 'picture' ? ' on' : '')} style={tab === 'picture' ? undefined : { background: '#7c3aed' }} onClick={() => { setTab('picture'); setRibbon(true) }}>Picture tools</button>}{inTable && <button type="button" className={'wd-tab' + (tab === 'table' ? ' on' : '')} style={tab === 'table' ? undefined : { background: '#217346' }} onClick={() => setTab('table')}>Table tools</button>}
      </div>
        <b>{title} — Paper editor</b>
        <div className="wd-tell" style={{ position: 'relative' }}>
          <input value={tell} onChange={e => setTell(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && tellHits[0]) { tellHits[0][1](); setTell('') } if (e.key === 'Escape') { e.stopPropagation(); setTell('') } }} placeholder="💡 Tell me what you want to do…" aria-label="Tell me what you want to do" style={{ height: 26, width: 230, borderRadius: 4, border: 0, padding: '0 10px', fontSize: 12.5 }} />
          {tellHits.length > 0 && <div style={{ position: 'absolute', right: 0, top: 30, width: 260, background: '#fff', color: '#111', borderRadius: 6, boxShadow: '0 10px 30px rgba(0,0,0,.35)', zIndex: 20, overflow: 'hidden' }}>
            {tellHits.map(([n, f]) => <button key={n} onMouseDown={e => e.preventDefault()} onClick={() => { f(); setTell('') }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 12px', border: 0, background: 'none', cursor: 'pointer', fontSize: 13 }}>{n}</button>)}
          </div>}
        </div>
        <button className="wd-qa" onClick={() => setFind(f => f || { q: '', r: '' })} title="Find & replace (Ctrl+F)">🔍</button>
        <button className="wd-qa" style={{ fontSize: 18, padding: '0 12px' }} onClick={() => close()} title="Close (Esc)">✕</button>
      </div>
      {ribbon && <div className="wd-rib" onMouseDown={e => { if (!/^(SELECT|INPUT|OPTION)$/.test(e.target.tagName)) e.preventDefault() }}>
        {tab === 'home' && <>
          <Group name="Clipboard">
            <Big icon="✂️" label="Cut" onClick={() => fmt('cut')} /><Big icon="📄" label="Copy" onClick={() => fmt('copy')} /><Big icon={painting ? '🖌️' : '🖌'} label={painting ? 'Painting…' : 'Format painter'} onClick={formatPainter} tip="Copy the look of some text, then select other text to apply it" />
          </Group>
          <Group name="Font">
            <div style={{ display: 'flex', gap: 3, width: '100%' }}>
              <select className="wd-sel" style={{ width: 130 }} defaultValue="" aria-label="Font" onChange={e => { if (e.target.value) fontFamilyPick(e.target.value); e.target.value = '' }}><option value="">Font…</option>{FONTS.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}</select>
              <select className="wd-sel" style={{ width: 62 }} defaultValue="" aria-label="Font size" onChange={e => { if (e.target.value) fontSizePt(e.target.value); e.target.value = '' }}><option value="">Size</option>{SIZES.map(z => <option key={z} value={z}>{z}</option>)}</select>
            </div>
            <Cmd cmd="bold" tip="Bold (Ctrl+B)" on={fmtState.bold}><b>B</b></Cmd><Cmd cmd="italic" tip="Italic (Ctrl+I)" on={fmtState.italic}><i>I</i></Cmd><Cmd cmd="underline" tip="Underline (Ctrl+U)" on={fmtState.underline}><u>U</u></Cmd><Cmd cmd="strikeThrough" tip="Strikethrough" on={fmtState.strikeThrough}><s>ab</s></Cmd>
            <Cmd cmd="subscript" tip="Subscript" on={fmtState.subscript}>x₂</Cmd><Cmd cmd="superscript" tip="Superscript" on={fmtState.superscript}>x²</Cmd>
            <label className="wd-col" title="Font colour" style={{ color: '#c00000' }}>A̲<input type="color" defaultValue="#c00000" onChange={e => fmt('foreColor', e.target.value)} /></label>
            <label className="wd-col" title="Highlight colour">🖍<input type="color" defaultValue="#fff176" onChange={e => fmt('hiliteColor', e.target.value)} /></label>
            <Cmd cmd="removeFormat" tip="Clear all formatting">⌫</Cmd>
            <select className="wd-sel" style={{ width: 70 }} defaultValue="" aria-label="Character spacing" onChange={e => { if (e.target.value !== '') wrapSel({ letterSpacing: e.target.value + 'pt' }); e.target.value = '' }}><option value="">Ab↔ Gap</option><option value="-0.5">Tight</option><option value="0">Normal</option><option value="1">Wide</option><option value="2">Wider</option></select>
            <Btn tip="Small capitals" onClick={() => wrapSel({ fontVariant: 'small-caps' })}>Sc</Btn>
            <select className="wd-sel" style={{ width: 76 }} defaultValue="" aria-label="Change case" onChange={e => { if (e.target.value) changeCase(e.target.value); e.target.value = '' }}><option value="">Aa Case</option><option value="sentence">Sentence case</option><option value="lower">lowercase</option><option value="upper">UPPERCASE</option><option value="title">Title Case</option></select>
          </Group>
          <Group name="Paragraph">
            <Cmd cmd="insertUnorderedList" tip="Bullets" on={fmtState.ul}>•≡</Cmd><Cmd cmd="insertOrderedList" tip="Numbering" on={fmtState.ol}>1≡</Cmd>
            <Cmd cmd="outdent" tip="Decrease indent">⇤</Cmd><Cmd cmd="indent" tip="Increase indent">⇥</Cmd>
            <Cmd cmd="justifyLeft" tip="Align left" on={fmtState.l}>⯇≡</Cmd><Cmd cmd="justifyCenter" tip="Centre" on={fmtState.c}>≡</Cmd><Cmd cmd="justifyRight" tip="Align right" on={fmtState.r}>≡⯈</Cmd><Cmd cmd="justifyFull" tip="Justify" on={fmtState.j}>☰</Cmd>
            <Btn wide tip="Paragraph settings — indents, spacing before / after, line spacing" onClick={openPara}>¶ Paragraph…</Btn>
            <select className="wd-sel" style={{ width: 84 }} defaultValue="" aria-label="Line spacing" onChange={e => { if (e.target.value) lineSpace(e.target.value); e.target.value = '' }}><option value="">Spacing</option>{['1', '1.15', '1.5', '2', '2.5'].map(v => <option key={v} value={v}>{v}</option>)}</select>
            <label className="wd-col" title="Paragraph shading">▨<input type="color" defaultValue="#e8f0fe" onChange={e => shade(e.target.value)} /></label>
            <Btn tip="Paragraph border on / off" onClick={border}>▢</Btn>
          </Group>
          <Group name="Styles">
            {[['title', 'Title'], ['subtitle', 'Subtitle'], ['quote', 'Quote'], ['callout', 'Callout'], ['emphasis', 'Emphasis'], ['normal', 'Clear style']].map(([k2, l]) => <button key={k2} type="button" className="wd-b wide" style={{ border: '1px solid #c5cbd6', background: '#fff', ...(PRESETS[k2] ? { fontWeight: PRESETS[k2].fontWeight, fontStyle: PRESETS[k2].fontStyle, color: PRESETS[k2].color } : {}), fontSize: 12 }} onMouseDown={keep} onClick={() => applyStyle(k2)}>{l}</button>)}
            {STYLES.map(([t, l]) => <button key={t} type="button" className="wd-b wide" style={{ border: '1px solid #c5cbd6', background: '#fff', fontWeight: t === 'p' ? 400 : 700, fontSize: t === 'h1' ? 15 : t === 'h2' ? 13.5 : 12.5 }} onMouseDown={keep} onClick={() => block(t)}>{l}</button>)}
          </Group>
          <Group name="Editing">
            <Big icon="🔍" label="Find / Replace" onClick={() => setFind(f => f || { q: '', r: '' })} />
            <Big icon={dictating ? '⏹' : '🎤'} label={dictating ? 'Stop' : 'Dictate'} onClick={dictate} tip="Speak to type" />
            <select className="wd-sel" style={{ width: 70 }} value={lang} onChange={e => setLang(e.target.value)} aria-label="Dictation language"><option value="en-IN">English</option><option value="hi-IN">हिन्दी</option><option value="en-US">US Eng</option></select>
          </Group>
        </>}

        {tab === 'insert' && <>
          <Group name="Paper"><Big icon="❓" label="Question" onClick={addQuestion} tip="Add a question with 4 options" /><Big icon="▬" label="Section" onClick={addSection} /><Big icon="ℹ️" label="Directions" onClick={addText} /></Group>
          <Group name="Shapes & boxes">
            <Big icon="▭" label="Text box" onClick={addBox} tip="A bordered box you can resize by dragging its corner" />
            <select className="wd-sel" style={{ width: 120, height: 34 }} defaultValue="" aria-label="Insert shape" onChange={e => { addShape(e.target.value); e.target.value = '' }}><option value="">◇ Shape…</option><option value="rect">Rectangle</option><option value="circle">Circle</option><option value="tri">Triangle</option><option value="arrow">Arrow</option><option value="grid">Graph grid</option><option value="nline">Number line</option></select>
          </Group>
          <Group name="Paper"><Big icon="🗺" label="Paper map" onClick={addMap} tip="Insert a summary of sections and question ranges" /></Group>
          <Group name="Pages"><Big icon="⤓" label="Page break" onClick={addPage} /></Group>
          <Group name="Tables"><Big icon="▦" label="Table" onClick={addTable} /></Group>
          <Group name="Illustrations"><Big icon="🖼" label="Picture" onClick={() => fileRef.current?.click()} /><input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { addImage(e.target.files[0]); e.target.value = '' }} /></Group>
          <Group name="Equation">
            <select className="wd-sel" style={{ width: 120, height: 34 }} defaultValue="" aria-label="Insert equation" onChange={e => { addEq(e.target.value); e.target.value = '' }}><option value="">π Equation…</option><option value="frac">Fraction a/b</option><option value="mixed">Mixed fraction</option><option value="sqrt">Square root</option><option value="pow">Power x²</option><option value="sub">Subscript xₙ</option><option value="ratio">Ratio a : b</option><option value="abs">Modulus |x|</option><option value="deg">Degrees 90°</option></select>
          </Group>
          <Group name="Exam aids">
            <select className="wd-sel" style={{ width: 150, height: 34 }} defaultValue="" aria-label="Insert exam aid" onChange={e => { addAid(e.target.value); e.target.value = '' }}><option value="">✎ Exam aid…</option><option value="blank">Fill-in blank ____</option><option value="lines">Answer lines</option><option value="marks">Marks box [ 1 mark ]</option><option value="rough">Rough-work box</option><option value="cand">Name / Roll / Date line</option><option value="omr">Tick-box answer</option></select>
          </Group>
          <Group name="Symbols">
            <select className="wd-sel" style={{ width: 120, height: 34 }} defaultValue="" aria-label="Insert symbol" onChange={e => { addSymbol(e.target.value); e.target.value = '' }}><option value="">Ω Symbol…</option>{SYMBOLS.map(c => <option key={c} value={c}>{c}</option>)}</select>
            <Btn wide tip="Horizontal line" onClick={() => fmt('insertHorizontalRule')}>― Line</Btn>
            <Btn wide tip="Today's date" onClick={() => addSymbol(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }))}>📅 Date</Btn>
          </Group>
        </>}

        {tab === 'layout' && <>
          <Group name="Fit to pages">
            <label style={lab}>Target pages<input type="number" min="1" max="60" className="wd-sel" style={{ width: 70 }} value={o.fitPages} onChange={e => set({ fitPages: Math.max(1, Number(e.target.value) || 8) })} /></label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}><input type="checkbox" checked={o.fitOn} onChange={e => set({ fitOn: e.target.checked })} />Auto-fit when opened</label>
            <Btn wide tip="Shrinks line spacing, gaps and, if needed, text (14 px down to 12 px) until the paper fits" onClick={() => fitPages(o.fitPages || 8)}>⤢ Fit now</Btn>
          </Group>
          <Group name="Page setup">
            <label style={lab}>Margins ({o.margin || 'default'}{o.margin ? ' mm' : ''})<input type="range" min="0" max="25" value={o.margin} onChange={e => set({ margin: Number(e.target.value) })} style={{ width: 130 }} /></label>
            <label style={lab}>Columns<select className="wd-sel" value={o.cols} onChange={e => set({ cols: Number(e.target.value) })}><option value={0}>Paper default</option><option value={1}>One</option><option value={2}>Two</option><option value={3}>Three</option></select></label>
          </Group>
          <Group name="Text">
            <label style={lab}>Font<select className="wd-sel" style={{ width: 130 }} value={o.font} onChange={e => set({ font: e.target.value })}><option value="">Paper default</option>{FONTS.map(f => <option key={f} value={`"${f}",sans-serif`}>{f}</option>)}</select></label>
            <label style={lab}>Size ({o.size || 'default'}{o.size ? ' pt' : ''})<input type="range" min="0" max="13" step="0.2" value={o.size || 0} onChange={e => set({ size: Number(e.target.value) < 8 ? 0 : Number(e.target.value) })} style={{ width: 120 }} /></label>
          </Group>
          <Group name="Spacing">
            <label style={lab}>Line spacing<select className="wd-sel" value={o.line} onChange={e => set({ line: Number(e.target.value) })}><option value={0}>Default</option><option value={1.1}>Tight</option><option value={1.25}>Normal</option><option value={1.4}>Relaxed</option><option value={1.6}>Wide</option></select></label>
            <label style={lab}>Between questions ({o.gap || 'default'}{o.gap ? ' mm' : ''})<input type="range" min="0" max="12" step="0.5" value={o.gap} onChange={e => set({ gap: Number(e.target.value) })} style={{ width: 130 }} /></label>
          </Group>
          <Group name="Page setup">
            <label style={lab}>Paper size<select className="wd-sel" value={o.paper} onChange={e => set({ paper: e.target.value })}>{Object.entries(PAPERS).map(([k2, v]) => <option key={k2} value={k2}>{v[2]}</option>)}</select></label>
            <label style={lab}>Orientation<select className="wd-sel" value={o.orient} onChange={e => set({ orient: e.target.value })}><option value="p">Portrait</option><option value="l">Landscape</option></select></label>
            <label style={lab}>Page border<select className="wd-sel" value={o.pgBorder} onChange={e => set({ pgBorder: e.target.value })}><option value="">None</option><option value="single">Single line</option><option value="double">Double line</option><option value="thick">Thick</option></select></label>
          </Group>
          <Group name="Question numbers">
            <label style={lab}>Format<select className="wd-sel" value={o.numFmt} onChange={e => { set({ numFmt: e.target.value }); setTimeout(renum, 80) }}>{[['{n}.', '1.  2.  3.'], ['Q{n}.', 'Q1.  Q2.'], ['Q.{n}', 'Q.1  Q.2'], ['({n})', '(1)  (2)'], ['{n})', '1)  2)'], ['{r}.', 'I.  II.  III.'], ['{a}.', 'a.  b.  c.']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label style={lab}>Start at<input type="number" min="1" className="wd-sel" style={{ width: 70 }} value={o.numStart} onChange={e => { set({ numStart: Math.max(1, Number(e.target.value) || 1) }); setTimeout(renum, 80) }} /></label>
          </Group>
          <Group name="Indent & fit">
            <label style={lab}>Number column ({o.qnum || 2.6} em)<input type="range" min="1.4" max="5" step="0.1" value={o.qnum || 2.6} onChange={e => set({ qnum: Number(e.target.value) })} style={{ width: 130 }} /></label>
            <label style={lab}>Option indent ({o.oind || 0} em)<input type="range" min="0" max="5" step="0.1" value={o.oind} onChange={e => set({ oind: Number(e.target.value) })} style={{ width: 130 }} /></label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}><input type="checkbox" checked={o.smart} onChange={e => set({ smart: e.target.checked })} />Smart option layout</label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}><input type="checkbox" checked={o.keep} onChange={e => set({ keep: e.target.checked })} />Keep question together</label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}><input type="checkbox" checked={o.bal} onChange={e => set({ bal: e.target.checked })} />Balance columns</label>
            <Btn wide tip="Re-fit every question's options to the current font size and column width" onClick={autoFitAll}>⚡ Auto-fit all</Btn>
            <Btn wide tip="Remove blank space: page/column breaks, empty lines, big gaps and figures' blank edges" onClick={fixGaps}>🩹 Fix blank space</Btn>
          </Group>
          <Group name="Options">
            <label style={lab}>Option layout<select className="wd-sel" value={o.opts} onChange={e => set({ opts: e.target.value })}><option value="auto">As printed</option><option value="two">2 × 2</option><option value="four">4 in a row</option><option value="one">One per line</option></select></label>
          </Group>
          <Group name="Header & footer">
            <input className="wd-sel" style={{ width: 170 }} placeholder="Header text (every page)" value={o.head} onChange={e => set({ head: e.target.value })} />
            <input className="wd-sel" style={{ width: 170 }} placeholder="Footer text (every page)" value={o.foot} onChange={e => set({ foot: e.target.value })} />
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600 }}><input type="checkbox" checked={o.pgno} onChange={e => set({ pgno: e.target.checked })} />Page numbers</label>
            <input className="wd-sel" style={{ width: 170 }} placeholder="Watermark (e.g. DRAFT)" value={o.wmText} onChange={e => set({ wmText: e.target.value })} />
          </Group>
          <Group name="Show">
            {[['banner', 'Title banner'], ['note', 'Directions'], ['wm', 'Watermark'], ['rule', 'Column line']].map(([key, l]) => <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600, width: 118 }}><input type="checkbox" checked={o[key]} onChange={e => set({ [key]: e.target.checked })} />{l}</label>)}
          </Group>
        </>}

        {tab === 'review' && <>
          <Group name="Proofing">
            <Big icon="ABC✓" label={spell ? 'Spelling: on' : 'Spelling: off'} onClick={() => setSpell(v => !v)} tip="Red wavy underlines for misspelt words" />
            <Big icon="123" label="Word count" onClick={() => setDlg('stats')} />
          </Group>
          <Group name="Comments">
            <Big icon="💬" label="New comment" onClick={addComment} tip="Select text first. Comments are never printed or exported." />
            <Big icon="🧹" label="Delete all" onClick={clearComments} />
            <Big icon="📑" label="Show pane" onClick={() => setNav(true)} />
          </Group>
          <Group name="Check"><Big icon="✔️" label="Check paper" onClick={checkPaper} tip="Finds empty questions, missing options, duplicates, numbering jumps and pictures without a description" /></Group>
          <Group name="Speech"><Big icon={dictating ? '⏹' : '🎤'} label={dictating ? 'Stop' : 'Dictate'} onClick={dictate} /><Big icon={reading ? '⏹' : '🔊'} label={reading ? 'Stop' : 'Read aloud'} onClick={readAloud} tip="Reads the selection, or the whole paper" /></Group>
        </>}

        {tab === 'picture' && <>
          <Group name="Size">
            <Big icon="➖" label="Smaller" onClick={() => picWidth(w => w - 10)} tip="10% narrower" /><Big icon="➕" label="Bigger" onClick={() => picWidth(w => w + 10)} tip="10% wider" />
            <Btn wide onClick={() => picWidth(25)}>25%</Btn><Btn wide onClick={() => picWidth(50)}>50%</Btn><Btn wide onClick={() => picWidth(75)}>75%</Btn><Btn wide onClick={() => picWidth(100)} tip="Full column width">100%</Btn>
            <Big icon="↺" label="Original size" onClick={picReset} />
          </Group>
          <Group name="Crop">
            <Big icon="✂️" label="Trim blank space" onClick={picTrim} tip="Cut away the white margin round this figure" />
            <Big icon="⬚" label="Crop…" onClick={openCrop} tip="Cut each side by hand" />
            <Big icon="🧹" label="Trim all figures" onClick={trimAll} tip="Cut away the white margin round every figure in the paper" />
          </Group>
          <Group name="Position">
            <Big icon="⇤" label="Left" onClick={() => picAlign('left')} /><Big icon="↔" label="Centre" onClick={() => picAlign('center')} /><Big icon="⇥" label="Right" onClick={() => picAlign('right')} />
          </Group>
          <Group name="Figure"><Big icon="🗑" label="Delete" onClick={picDelete} /></Group>
        </>}

        {tab === 'table' && <>
          <Group name="Rows & columns">
            <Big icon="⤒" label="Row above" onClick={() => addRow(false)} /><Big icon="⤓" label="Row below" onClick={() => addRow(true)} /><Big icon="⇤" label="Column left" onClick={() => addCol(false)} /><Big icon="⇥" label="Column right" onClick={() => addCol(true)} />
          </Group>
          <Group name="Delete"><Big icon="➖" label="Delete row" onClick={delRow} /><Big icon="⏸" label="Delete column" onClick={delCol} /><Big icon="🗑" label="Delete table" onClick={delTable} /></Group>
          <Group name="Style">
            <label className="wd-big" style={{ position: 'relative' }}><span>🎨</span>Cell shading<input type="color" defaultValue="#e8f0fe" onChange={e => shadeCell(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} /></label>
            <Big icon="▦" label="All borders" onClick={() => tableBorders('all')} /><Big icon="▢" label="No borders" onClick={() => tableBorders('none')} />
          </Group>
        </>}

        {tab === 'paper' && <>
          <Group name="Selected block">
            <Big icon="⬆" label="Move up" disabled={!sel} onClick={() => move(-1)} /><Big icon="⬇" label="Move down" disabled={!sel} onClick={() => move(1)} />
            <Big icon="⧉" label="Duplicate" disabled={!sel} onClick={duplicate} /><Big icon="🗑" label="Delete" disabled={!sel} onClick={remove} />
          </Group>
          <Group name="Options of selected question">
            <Big icon="▦" label="2 × 2" disabled={sel !== 'q'} onClick={() => optLayoutSel(2)} tip="Options in 2 columns" />
            <Big icon="▤" label="4 in a row" disabled={sel !== 'q'} onClick={() => optLayoutSel(4)} />
            <Big icon="☰" label="One per line" disabled={sel !== 'q'} onClick={() => optLayoutSel(1)} />
            <Big icon="＋" label="Add option" disabled={sel !== 'q'} onClick={addOption} /><Big icon="－" label="Remove last" disabled={sel !== 'q'} onClick={delOption} />
          </Group>
          <Group name="Breaks"><Big icon="┆" label="Column break" disabled={!sel} onClick={() => brk('col')} /><Big icon="⤓" label="Page break" disabled={!sel} onClick={() => brk('page')} /></Group>
          <Group name="Protect"><Big icon="🔒" label="Lock / unlock" disabled={!sel} onClick={toggleLock} tip="Stop a finished question from being edited by accident" /></Group>
          <Group name="Numbering"><Big icon="1." label="Renumber" onClick={() => { snap(); renum(); setNote('Questions renumbered') }} /></Group>
          <Group name="Help"><div style={{ fontSize: 12, color: '#555', maxWidth: 260, padding: '4px 2px' }}>{sel ? `A ${sel === 'q' ? 'question' : sel === 'sec' ? 'section heading' : 'text block'} is selected (dashed outline). Click another to switch.` : 'Click a question, heading or text block on the page to select it.'}</div></Group>
        </>}

        {tab === 'mayek' && <>
          <Group name="Keyboard">
            <Big icon="⌨" label={mayek ? 'Bmei keyboard: on' : 'Bmei keyboard: off'} onClick={toggleMayek} tip="Type with Bmei04 keys (as in Word with the Bmei04 font); letters come out as Unicode Meetei Mayek" />
            <Big icon="🔤" label={mayekPad ? 'Hide keys' : 'Show keys'} onClick={() => { if (!mayekRef.current) toggleMayek(); setMayekPad(v => !v) }} tip="On-screen Meitei Mayek keys" />
          </Group>
          <Group name="Font">
            <Big icon="ꯃ" label="Noto Meitei Mayek" onClick={() => fontFamilyPick('Noto Sans Meetei Mayek')} tip="Unicode Meetei Mayek font for the selected text" />
            <Big icon="Ꮖ" label="Bmei04 font" onClick={() => fontFamilyPick('Bmei04')} tip="Old Bmei04 font: plain letters show as Meetei Mayek (as in Word)" />
          </Group>
          <Group name="Convert"><Big icon="🔁" label="Bmei04 → Unicode" onClick={bmeiToUni} tip="Turn selected text typed in the old Bmei04 font into Unicode Meetei Mayek" /></Group>
        </>}

        {tab === 'view' && <>
          <Group name="Zoom">
            <Big icon="🔎" label="Fit width" onClick={() => setZoom(0)} /><Big icon="100%" label="100%" onClick={() => setZoom(1)} />
            <Btn wide onClick={() => setZoom(Math.max(.4, +(k - .1).toFixed(2)))}>− Zoom out</Btn><Btn wide onClick={() => setZoom(Math.min(2, +(k + .1).toFixed(2)))}>+ Zoom in</Btn>
          </Group>
          <Group name="Show"><label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}><input type="checkbox" checked={ruler} onChange={e => setRuler(e.target.checked)} /> Ruler</label></Group>
          <Group name="Panes"><label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}><input type="checkbox" checked={nav} onChange={e => setNav(e.target.checked)} /> Navigation pane</label></Group>
          <Group name="Help"><Big icon="⌨" label="Shortcuts (F1)" onClick={() => setHelp(true)} /></Group>
        </>}
      </div>}

      <div className="wd-work" style={{ position: 'relative' }}>
        {ruler && (
          <div className="wd-ruler" aria-hidden="true">
            <div style={{ width: pw * k, margin: '0 auto', position: 'relative', height: '100%', transform: `translateX(${-(boxRef.current?.scrollLeft || 0)}px)` }}>
              {ticks.map(i => <span key={i} style={{ position: 'absolute', left: (i * 37.8 * k), top: 0, height: '100%', borderLeft: '1px solid #9aa3b2', paddingLeft: 3, fontSize: 10, color: '#555', lineHeight: '22px' }}>{i}</span>)}
              {ticks.map(i => <span key={'h' + i} style={{ position: 'absolute', left: (i * 37.8 + 18.9) * k, top: 11, height: 6, borderLeft: '1px solid #b8c0cc' }} />)}
            </div>
          </div>)}
        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
        {nav && (
          <aside style={{ width: 250, flex: 'none', background: '#fff', borderRight: '1px solid #d0d0d0', overflowY: 'auto', fontSize: 12.5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 12px', fontWeight: 700, borderBottom: '1px solid #e5e7eb', position: 'sticky', top: 0, background: '#fff' }}>Navigation<button style={{ border: 0, background: 'none', cursor: 'pointer' }} onClick={() => setNav(false)}>✕</button></div>
            {navItems.cmts.length > 0 && <div style={{ padding: '6px 12px', color: '#a16207', fontWeight: 700 }}>Comments ({navItems.cmts.length})</div>}
            {navItems.cmts.map((c, i) => <button key={'c' + i} onClick={() => jump(c.el)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 12px', border: 0, background: '#fffbe0', borderBottom: '1px solid #f3e9a8', cursor: 'pointer' }}><b>{c.text}</b><div style={{ color: '#777', fontSize: 11 }}>“{c.ref}”</div></button>)}
            <div style={{ padding: '6px 12px', color: '#2b579a', fontWeight: 700 }}>Sections & questions</div>
            {navItems.heads.map((h, i) => <button key={i} onClick={() => jump(h.el)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: h.t === 'h' ? '6px 12px' : '3px 12px 3px 26px', border: 0, background: 'none', cursor: 'pointer', fontWeight: h.t === 'h' ? 700 : 400, color: h.t === 'h' ? '#0b1e3d' : '#444', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.text || '(empty)'}</button>)}
          </aside>)}
        <div className="wd-canvas" ref={boxRef} onScroll={() => setMini(null)} style={{ flex: 1, minWidth: 0 }}>
          <div className="wd-page" style={{ width: pw * k, height: docH * k }}>
            <iframe key={gen} ref={ref} title="Paper" srcDoc={html} onLoad={onLoad} scrolling="no" sandbox="allow-same-origin allow-modals"
              style={{ border: 0, background: '#fff', width: pw, height: docH, transform: `scale(${k})`, transformOrigin: 'top left', position: 'absolute', left: 0, top: 0 }} />
            {pic && picBox && [['c', 1, 1, 'nwse-resize', 14], ['r', 1, 0.5, 'ew-resize', 10], ['b', 0.5, 1, 'ns-resize', 10]].map(([edge, fx, fy, cur, sz0]) => { const sz = touch ? sz0 + 14 : sz0; return (
              <div key={edge} data-edge={edge} title="Drag to make the figure bigger or smaller" onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd}
                style={{ position: 'absolute', left: (picBox.x + picBox.w * fx) * k - sz / 2, top: (picBox.y + picBox.h * fy) * k - sz / 2, width: sz, height: sz, background: '#fff', border: '2px solid #2b579a', borderRadius: edge === 'c' ? 3 : 99, cursor: cur, zIndex: 4, touchAction: 'none', boxShadow: '0 1px 4px rgba(0,0,0,.35)' }} />) })}
            {pic && picBox && picDrag.current && <div style={{ position: 'absolute', left: (picBox.x + picBox.w) * k + 10, top: (picBox.y + picBox.h) * k - 10, zIndex: 4, background: '#2b579a', color: '#fff', fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 4 }}>{picEl()?.style.width || ''}</div>}
          </div>
        </div>
        </div>
        {fileMenu && (
          <div className="wd-file">
            <h5>Export & share</h5>
            <button onClick={doPrint}>🖨 Print / Save as PDF</button><button onClick={doWord}>📝 Download Word (.doc)</button><button onClick={doHtml}>🌐 Download HTML</button><button onClick={doCopy}>📋 Copy all text</button>
            <h5 style={{ marginTop: 14 }}>Versions</h5>
            <button onClick={() => { saveDraft(); pushServer(true); setFileMenu(false) }}>💾 Save for everyone (Ctrl+S)</button><button onClick={recoverDraft}>♻ Restore my last changes</button><button onClick={saveVersion}>💾 Save a version…</button><button onClick={openVersions}>🕘 Version history…</button>
            <h5 style={{ marginTop: 14 }}>Document</h5>
            <button onClick={() => { setFileMenu(false); fixGaps() }}>🩹 Fix blank space</button><button onClick={reset}>↺ Undo all changes</button><button onClick={() => close()}>✕ Close editor</button>
          </div>)}
        {help && (
          <div className="wd-find" style={{ right: 'auto', left: '50%', top: 20, transform: 'translateX(-50%)', width: 'min(680px,94vw)', maxHeight: '80%', overflow: 'auto' }} onMouseDown={e => e.stopPropagation()}>
            <b style={{ display: 'flex', justifyContent: 'space-between' }}>Keyboard & mouse shortcuts<button style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setHelp(false)}>✕</button></b>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: '2px 22px', fontSize: 12.5 }}>
              {[['Ctrl+B / I / U', 'Bold / italic / underline'], ['Ctrl+= / Ctrl+Shift+=', 'Subscript / superscript'], ['Ctrl+Shift+> / <', 'Bigger / smaller text'], ['Ctrl+] / [', 'Bigger / smaller text'], ['Ctrl+Space', 'Clear formatting'], ['Ctrl+L / E / R / J', 'Align left / centre / right / justify'], ['Ctrl+M / Ctrl+Shift+M', 'Indent / outdent'], ['Ctrl+Shift+L', 'Bullet list'], ['Ctrl+1 / 5 / 2', 'Line spacing 1 / 1.5 / 2'], ['Ctrl+Alt+1 / 2 / 3', 'Heading 1 / 2 / 3'], ['Ctrl+Shift+N', 'Normal style'], ['Ctrl+K', 'Insert link'], ['Ctrl+Enter', 'Page break'], ['Tab / Shift+Tab', 'Indent / outdent, next / previous table cell'],
                ['Ctrl+Z / Ctrl+Y', 'Undo / redo (Ctrl+Shift+Z also redoes)'], ['Ctrl+X / C / V', 'Cut / copy / paste'], ['Ctrl+A', 'Select all'], ['Ctrl+F / H / F3', 'Find / replace / find next'], ['Ctrl+S', 'Save as Word file'], ['Ctrl+P', 'Print / save as PDF'], ['Alt+Shift+↑ / ↓', 'Move the question or block up / down'], ['Ctrl+← → / Home / End', 'Move by word / line (Ctrl+Home / End: start / end)'], ['Shift + arrows', 'Select text'], ['PageUp / PageDown', 'Scroll one screen'], ['Ctrl+0', 'Fit page to width'], ['Esc', 'Close dialog, then the editor'],
                ['Double-click', 'Select a word'], ['Triple-click', 'Select a paragraph'], ['Ctrl + mouse wheel', 'Zoom in / out'], ['Drag selected text', 'Move it'], ['Right-click', 'Spelling, cut, copy, paste']].map(([a, b]) => <div key={a + b} style={{ display: 'flex', gap: 10, padding: '3px 0', borderBottom: '1px solid #eef1f5' }}><kbd style={{ flex: 'none', minWidth: 140, fontFamily: 'inherit', fontWeight: 700, color: '#2b579a' }}>{a}</kbd><span>{b}</span></div>)}
            </div>
          </div>)}
        {mayek && mayekPad && (
          <div className="wd-find" style={{ right: 16, left: 'auto', top: 50, width: 'min(520px,94vw)', maxHeight: '70%', overflow: 'auto' }} onMouseDown={e => { e.preventDefault(); e.stopPropagation() }}>
            <b style={{ display: 'flex', justifyContent: 'space-between' }}>Meitei Mayek keys<button style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setMayekPad(false)}>✕</button></b>
            <BmeiKeyPad kb={{ on: true, pad: true, press: mayekPress }} style={{ marginTop: 0 }} />
          </div>)}
        {crop && (
          <div className="wd-find" style={{ right: 'auto', left: '50%', top: 40, transform: 'translateX(-50%)', width: 'min(440px,94vw)' }} onMouseDown={e => e.stopPropagation()}>
            <b style={{ display: 'flex', justifyContent: 'space-between' }}>Crop figure<button style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setCrop(null)}>✕</button></b>
            <div style={{ background: 'repeating-conic-gradient(#eef1f5 0 25%,#fff 0 50%) 0 0/16px 16px', border: '1px solid #c5cbd6', borderRadius: 6, padding: 8, textAlign: 'center' }}>
              <div style={{ position: 'relative', display: 'inline-block', cursor: 'crosshair', touchAction: 'none', userSelect: 'none' }} onPointerDown={cropDown} onPointerMove={cropMove} onPointerUp={cropUp} onPointerCancel={cropUp}>
                <img ref={cropImg} src={crop.src} alt="Crop preview" draggable={false} style={{ display: 'block', width: 'auto', height: 'auto', minHeight: 140, maxWidth: '100%', maxHeight: 260, opacity: .35 }} />
                <img src={crop.src} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', clipPath: `inset(${crop.t}% ${crop.r}% ${crop.b}% ${crop.l}%)` }} />
                <div style={{ position: 'absolute', left: crop.l + '%', top: crop.t + '%', right: crop.r + '%', bottom: crop.b + '%', border: '2px dashed #2b579a', pointerEvents: 'none' }} />
              </div>
              <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>Drag a box over the part to keep, or use the sliders.</div>
            </div>
            {[['t', 'Top'], ['b', 'Bottom'], ['l', 'Left'], ['r', 'Right']].map(([k, l]) => <label key={k} style={{ display: 'grid', gridTemplateColumns: '60px 1fr 40px', alignItems: 'center', gap: 8, fontSize: 12, fontWeight: 600 }}>{l}<input type="range" min="0" max="95" value={crop[k]} onChange={e => setCrop({ ...crop, [k]: Number(e.target.value) })} /><span>{crop[k]}%</span></label>)}
            <div className="wd-pn"><button onClick={applyCrop}>Crop</button><button onClick={() => setCrop(null)}>Cancel</button></div>
          </div>)}
        {dlg === 'stats' && (
          <div className="wd-find" style={{ right: 'auto', left: '50%', top: 40, transform: 'translateX(-50%)', width: 320 }} onMouseDown={e => e.stopPropagation()}>
            <b style={{ display: 'flex', justifyContent: 'space-between' }}>Document statistics<button style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setDlg(null)}>✕</button></b>
            {docStats().map(([a, b]) => <div key={a} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #eef1f5', padding: '3px 0' }}><span>{a}</span><b>{b}</b></div>)}
          </div>)}
        {draft && (
          <div style={{ position: 'absolute', left: '50%', top: 10, transform: 'translateX(-50%)', zIndex: 7, background: '#fff8d6', border: '1px solid #e6c84a', borderRadius: 8, padding: '8px 14px', boxShadow: '0 8px 24px rgba(0,0,0,.2)', display: 'flex', gap: 10, alignItems: 'center', fontSize: 13 }}>
            A saved draft of this paper was found{draft.at ? ' (' + new Date(draft.at).toLocaleString('en-GB') + ')' : ''}.
            <button className="wd-b wide" style={{ border: '1px solid #c5a600', background: '#ffe680' }} onClick={restoreDraft}>Restore</button><button className="wd-b wide" style={{ border: '1px solid #c5cbd6', background: '#fff' }} onClick={() => dropDraft()}>Discard</button>
          </div>)}
        {dlg === 'para' && (
          <div className="wd-find" style={{ right: 'auto', left: '50%', top: 40, transform: 'translateX(-50%)', width: 360 }} onMouseDown={e => e.stopPropagation()}>
            <b style={{ display: 'flex', justifyContent: 'space-between' }}>Paragraph<button style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setDlg(null)}>✕</button></b>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 12, fontWeight: 600 }}>
              {[['left', 'Left indent (mm)'], ['right', 'Right indent (mm)'], ['first', 'First line (mm, − = hanging)'], ['before', 'Space before (pt)'], ['after', 'Space after (pt)']].map(([f, l]) => <label key={f}>{l}<input type="number" step="0.5" value={para[f] ?? ''} onChange={e => setPara({ ...para, [f]: e.target.value === '' ? '' : Number(e.target.value) })} /></label>)}
              <label>Line spacing<select className="wd-sel" style={{ width: '100%' }} value={para.line} onChange={e => setPara({ ...para, line: e.target.value })}><option value="">Default</option>{['1', '1.15', '1.5', '2'].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
              <label>Alignment<select className="wd-sel" style={{ width: '100%' }} value={para.align} onChange={e => setPara({ ...para, align: e.target.value })}>{['left', 'center', 'right', 'justify'].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
            </div>
            <div className="wd-pn"><button onClick={applyPara}>OK</button><button onClick={() => setDlg(null)}>Cancel</button></div>
          </div>)}
        {dlg === 'check' && (
          <div className="wd-find" style={{ right: 'auto', left: '50%', top: 40, transform: 'translateX(-50%)', width: 'min(520px,94vw)', maxHeight: '70%', overflow: 'auto' }} onMouseDown={e => e.stopPropagation()}>
            <b style={{ display: 'flex', justifyContent: 'space-between' }}>Paper check<button style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setDlg(null)}>✕</button></b>
            {issues.length === 0 ? <div style={{ color: '#166534', fontWeight: 700 }}>✓ No problems found.</div> : <div style={{ fontSize: 12.5, color: '#64748b' }}>{issues.length} thing{issues.length > 1 ? 's' : ''} to look at — click one to jump to it.</div>}
            {issues.map((it, i) => <button key={i} onClick={() => jump(it.el)} style={{ textAlign: 'left', padding: '7px 10px', border: '1px solid #f1d98a', background: '#fffbe0', borderRadius: 6, cursor: 'pointer', fontSize: 12.5 }}>⚠ {it.msg}</button>)}
          </div>)}
        {dlg === 'vers' && (
          <div className="wd-find" style={{ right: 'auto', left: '50%', top: 40, transform: 'translateX(-50%)', width: 'min(460px,94vw)', maxHeight: '70%', overflow: 'auto' }} onMouseDown={e => e.stopPropagation()}>
            <b style={{ display: 'flex', justifyContent: 'space-between' }}>Version history<button style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setDlg(null)}>✕</button></b>
            {versions.length === 0 && <div style={{ color: '#64748b', fontSize: 12.5 }}>No saved versions yet. Use File → Save a version.</div>}
            {versions.map((v, i) => <div key={v.at} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid #eef1f5' }}><div style={{ flex: 1 }}><b>{v.name}</b><div style={{ fontSize: 11, color: '#64748b' }}>{new Date(v.at).toLocaleString('en-GB')}</div></div><button className="wd-b wide" style={{ border: '1px solid #c5cbd6' }} onClick={() => restoreVersion(v)}>Restore</button><button className="wd-b" onClick={() => deleteVersion(i)} aria-label="Delete version">🗑</button></div>)}
          </div>)}
        {mini && !dlg && !fileMenu && (
          <div onMouseDown={e => e.preventDefault()} style={{ position: 'fixed', left: Math.max(8, Math.min(mini.x - 120, window.innerWidth - 250)), top: Math.max(8, mini.y), zIndex: 30, display: 'flex', gap: 2, background: '#fff', border: '1px solid #c5cbd6', borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.28)', padding: 3 }}>
            <button className="wd-b" onClick={() => fmt('bold')}><b>B</b></button><button className="wd-b" onClick={() => fmt('italic')}><i>I</i></button><button className="wd-b" onClick={() => fmt('underline')}><u>U</u></button>
            <button className="wd-b" onClick={() => stepSize(1)} title="Bigger">A▲</button><button className="wd-b" onClick={() => stepSize(-1)} title="Smaller">A▼</button>
            <label className="wd-col" title="Highlight">🖍<input type="color" defaultValue="#fff176" onChange={e => fmt('hiliteColor', e.target.value)} /></label>
            <label className="wd-col" style={{ color: '#c00000' }} title="Colour">A̲<input type="color" defaultValue="#c00000" onChange={e => fmt('foreColor', e.target.value)} /></label>
            <button className="wd-b" onClick={addComment} title="Comment">💬</button>
          </div>)}
        {find && (
          <div className="wd-find" onMouseDown={e => e.stopPropagation()}>
            <b style={{ display: 'flex', justifyContent: 'space-between' }}>Find and replace<button style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setFind(null)}>✕</button></b>
            <input autoFocus placeholder="Find" value={find.q} onChange={e => setFind({ ...find, q: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') findNext(); if (e.key === 'Escape') setFind(null) }} />
            <input placeholder="Replace with" value={find.r} onChange={e => setFind({ ...find, r: e.target.value })} />
            <div style={{ display: 'flex', gap: 14, fontSize: 12 }}><label><input type="checkbox" checked={!!find.cs} onChange={e => setFind({ ...find, cs: e.target.checked })} /> Match case</label><label><input type="checkbox" checked={!!find.ww} onChange={e => setFind({ ...find, ww: e.target.checked })} /> Whole word</label></div>
            <div className="wd-pn"><button onClick={findNext}>Find next</button><button onClick={replaceOne}>Replace</button><button onClick={replaceAll} style={{ gridColumn: '1 / 3' }}>Replace all</button></div>
          </div>)}
      </div>

      <div className="wd-status">
        <span style={pages > (o.fitPages || 8) && o.fitOn ? { color: '#ffd166', fontWeight: 700 } : undefined} title={`Target: ${o.fitPages || 8} pages`}>Page 1 of ≈{pages}{pages > (o.fitPages || 8) && o.fitOn ? ' ⚠' : ''}</span>{online && <span className="wd-online" title="Saved changes show on every device, in the preview and the print">☁ {online}</span>}<span style={{ cursor: 'pointer' }} className="wd-words" title="Word count" onClick={() => setDlg('stats')}>{stats.words} words</span>{note && <span className="wd-note">{note}</span>}
        <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="wd-qa" style={{ height: 20, minWidth: 20, fontSize: 14 }} onClick={() => setZoom(Math.max(.4, +(k - .1).toFixed(2)))}>−</button>
          <input type="range" min="40" max="200" value={Math.round(k * 100)} onChange={e => setZoom(Number(e.target.value) / 100)} aria-label="Zoom" />
          <button className="wd-qa" style={{ height: 20, minWidth: 20, fontSize: 14 }} onClick={() => setZoom(Math.min(2, +(k + .1).toFixed(2)))}>+</button>
          <span style={{ width: 38, textAlign: 'right' }}>{Math.round(k * 100)}%</span>
        </span>
      </div>
    </div>, document.body)
}
