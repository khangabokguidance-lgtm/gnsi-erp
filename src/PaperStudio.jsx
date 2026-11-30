// PaperStudio.jsx — full-screen paper editor ("portal"). Everything needed to finish a paper and export it:
// text formatting, layout, add / duplicate / move / delete questions and sections, undo / redo, zoom,
// then Print / PDF, Word (.doc) or HTML. Edits change only this printout, never the question bank.
// The paper is shown in a same-origin, script-free iframe laid out at true A4 width and scaled to fit.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export const PAPER_W = 820   // A4 (210mm = 794px) plus a little margin
const DEFAULTS = { size: 0, line: 0, cols: 0, opts: 'auto', gap: 0, banner: true, note: true, wm: true, rule: true, font: '', margin: 0 }

// CSS that applies the editor's choices over the paper's own stylesheet. Works on both papers:
// Mission Sainik (.o options, .banner, .note, .ins) and Mission Foundation (.op options, .hd header, .in instructions).
export function editorCss(o) {
  const r = []
  if (o.font) r.push(`body,.q,.o,.op,.pass,.ps,.ins,.in,.sec{font-family:${o.font}!important}`)
  if (o.size) r.push(`body,.q,.o,.op,.pass,.ps,.ins,.in{font-size:${o.size}pt!important}`)
  if (o.line) r.push(`body,.q,.o,.op{line-height:${o.line}!important}`)
  if (o.cols) r.push(`.cols{column-count:${o.cols}!important}`)
  if (!o.rule) r.push('.cols{column-rule:none!important}')
  if (o.margin) r.push(`@page{margin:${o.margin}mm!important}`)
  if (o.opts !== 'auto') {
    const n = { four: 4, two: 2, one: 1 }[o.opts] || 2
    r.push(`.o,.op{display:grid!important;grid-template-columns:repeat(${n},minmax(0,1fr))!important;gap:.4mm 3mm!important}.o span,.op span{white-space:normal!important}`)
  }
  if (o.gap) r.push(`.q{margin-bottom:${o.gap}mm!important}`)
  if (!o.banner) r.push('.banner,.hd{display:none!important}')
  if (!o.note) r.push('.note,.in{display:none!important}')
  if (!o.wm) r.push('.wm{display:none!important}')
  r.push('.pe-sel{outline:1.5pt dashed #c58b00;outline-offset:1.5pt}.pe-break{break-before:column}.pe-pbreak{break-before:page}@media print{.pe-sel{outline:none}}')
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

const download = (name, text, type) => {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

const FONTS = ['Calibri', 'Arial', 'Times New Roman', 'Georgia', 'Cambria', 'Verdana', 'Segoe UI', 'Tahoma', 'Courier New', 'Mangal', 'Noto Sans Devanagari']
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36]
const SYMBOLS = ['°', '±', '×', '÷', '√', '∛', 'π', '∞', '≈', '≠', '≤', '≥', '∠', '△', '⊥', '∥', '²', '³', '½', '¼', '¾', '→', '←', '↑', '↓', '∴', '∵', 'α', 'β', 'γ', 'θ', 'λ', 'μ', 'Δ', 'Σ', 'Ω', '₹', '✓', '✗']
const STYLES = [['p', 'Normal'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3']]

export default function PaperStudio({ html, title, restart = false, onClose, onPrint }) {
  const ref = useRef(null), boxRef = useRef(null), savedRange = useRef(null), fileRef = useRef(null)
  const [o, setO] = useState(DEFAULTS)
  const [tab, setTab] = useState('home')
  const [sel, setSel] = useState(null)
  const [zoom, setZoom] = useState(0)                 // 0 = fit width
  const [fit, setFit] = useState({ w: PAPER_W, h: 600 })
  const [docH, setDocH] = useState(1123)
  const [gen, setGen] = useState(0)
  const [, setHist] = useState(0)
  const undo = useRef([]), redo = useRef([])
  const [fileMenu, setFileMenu] = useState(false)
  const [note, setNote] = useState('')
  const [find, setFind] = useState(null)              // { q, r } when the Find & Replace box is open
  const [stats, setStats] = useState({ words: 0 })
  const [ruler, setRuler] = useState(true)
  const [fmtState, setFmtState] = useState({})
  const doc = () => ref.current?.contentDocument
  const win = () => ref.current?.contentWindow
  const k = zoom || Math.min(1, (fit.w - 48) / PAPER_W)

  useEffect(() => {
    const el = boxRef.current; if (!el) return
    const m = () => setFit({ w: el.clientWidth, h: el.clientHeight })
    m(); const ro = new ResizeObserver(m); ro.observe(el); return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const h = e => {
      if (e.key === 'Escape' && !fileMenu && !find) onClose()
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); setFind(f => f || { q: '', r: '' }) }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); doPrint() }
    }
    document.addEventListener('keydown', h)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev }
  })
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 2600); return () => clearTimeout(t) } }, [note])

  const apply = () => {
    const d = doc(); if (!d?.head) return
    let st = d.getElementById('pe-style'); if (!st) { st = d.createElement('style'); st.id = 'pe-style'; d.head.appendChild(st) }
    st.textContent = editorCss(o) + '\nbody{min-height:1000px;outline:none}table.pe-t{border-collapse:collapse;margin:2mm 0}table.pe-t td{border:.7pt solid #555;padding:2px 6px;min-width:18mm}h1,h2,h3{break-after:avoid;margin:3mm 0 1.5mm;color:var(--ac,#132a4f)}h1{font-size:15pt}h2{font-size:12.5pt}h3{font-size:11pt}'
    d.designMode = 'on'
  }
  useEffect(apply)   // eslint-disable-line react-hooks/exhaustive-deps

  const measure = () => { const d = doc(); if (!d?.documentElement) return; setDocH(Math.max(1123, d.documentElement.offsetHeight + 40)); setStats({ words: (d.body.innerText.match(/\S+/g) || []).length }) }
  const sync = () => setHist(n => n + 1)
  const snap = () => { const d = doc(); if (!d?.body) return; undo.current.push(d.body.innerHTML); if (undo.current.length > 60) undo.current.shift(); redo.current = []; sync() }
  const restore = h => { const d = doc(); d.body.innerHTML = h; setSel(null); measure() }
  const doUndo = () => { const d = doc(); if (!d) return; if (undo.current.length) { redo.current.push(d.body.innerHTML); restore(undo.current.pop()); sync() } else d.execCommand('undo') }
  const doRedo = () => { const d = doc(); if (!d) return; if (redo.current.length) { undo.current.push(d.body.innerHTML); restore(redo.current.pop()); sync() } else d.execCommand('redo') }

  const readFmt = () => {
    const d = doc(); if (!d) return
    const q = c => { try { return d.queryCommandState(c) } catch { return false } }
    setFmtState({ bold: q('bold'), italic: q('italic'), underline: q('underline'), strikeThrough: q('strikeThrough'), superscript: q('superscript'), subscript: q('subscript'), ul: q('insertUnorderedList'), ol: q('insertOrderedList'), l: q('justifyLeft'), c: q('justifyCenter'), r: q('justifyRight'), j: q('justifyFull') })
  }
  const onLoad = () => {
    const d = doc(); if (!d) return
    apply(); measure()
    d.addEventListener('selectionchange', () => { const s = d.getSelection(); if (s?.rangeCount) savedRange.current = s.getRangeAt(0).cloneRange(); readFmt() })
    d.addEventListener('click', e => {
      const q = e.target.closest?.('.q, .sec, .pass, .ps, .ins, .in, .note'); d.querySelectorAll('.pe-sel').forEach(x => x.classList.remove('pe-sel'))
      if (q) { q.classList.add('pe-sel'); setSel(q.classList.contains('q') ? 'q' : q.classList.contains('sec') ? 'sec' : 'block') } else setSel(null)
    })
    d.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && undo.current.length) { e.preventDefault(); doUndo() } })
    d.addEventListener('input', measure)
    new ResizeObserver(measure).observe(d.body)
  }
  const cur = () => doc()?.querySelector('.pe-sel')
  const set = patch => setO(x => ({ ...x, ...patch }))
  const renum = () => { renumber(doc(), restart); measure() }

  // ── Commands that act on the text selection (the ribbon never steals it: buttons keep focus in the page, selects restore it) ──
  const withSel = fn => { const d = doc(), w = win(); if (!d) return; w.focus(); const r = savedRange.current; if (r) { const s = d.getSelection(); s.removeAllRanges(); s.addRange(r) } fn(d); readFmt(); measure() }
  const fmt = (cmd, val) => withSel(d => d.execCommand(cmd, false, val))
  const keep = e => e.preventDefault()
  const fontSizePt = pt => withSel(d => {
    d.execCommand('fontSize', false, '7')
    d.querySelectorAll('font[size="7"]').forEach(f => { const sp = d.createElement('span'); sp.style.fontSize = pt + 'pt'; sp.innerHTML = f.innerHTML; f.replaceWith(sp) })
  })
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
  const addPage = () => { snap(); const s = doc().createElement('div'); s.className = 'pe-pbreak'; s.style.height = '1px'; place(s); setNote('Page break added') }
  const addTable = () => {
    const rc = window.prompt('Table size — rows x columns', '3x3'); if (!rc) return
    const [r, c] = rc.toLowerCase().split(/[x×,\s]+/).map(n => Math.max(1, Math.min(30, parseInt(n) || 1)))
    snap(); withSel(d => d.execCommand('insertHTML', false, `<table class="pe-t">${'<tr>' + '<td>&nbsp;</td>'.repeat(c || r) + '</tr>'}`.replace(/(<tr>.*<\/tr>)/, m => m.repeat(r)) + '</table><p></p>'))
  }
  const addImage = file => { if (!file) return; const fr = new FileReader(); fr.onload = () => { snap(); withSel(d => d.execCommand('insertHTML', false, `<img src="${fr.result}" style="max-width:100%;max-height:70mm">`)) }; fr.readAsDataURL(file) }
  const addSymbol = ch => { if (ch) withSel(d => d.execCommand('insertText', false, ch)) }

  // ── Find & replace ──
  const findNext = () => { if (!find?.q) return; withSel(() => { if (!win().find(find.q, false, false, true)) setNote('No more matches') }) }
  const replaceOne = () => { if (!find?.q) return; withSel(d => { const s = d.getSelection(); if (s.toString().toLowerCase() === find.q.toLowerCase()) { snap(); d.execCommand('insertText', false, find.r) } }); findNext() }
  const replaceAll = () => {
    if (!find?.q) return; const d = doc(); snap(); let n = 0
    const re = new RegExp(find.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
    const w = d.createTreeWalker(d.body, NodeFilter.SHOW_TEXT); const nodes = []; while (w.nextNode()) nodes.push(w.currentNode)
    nodes.forEach(t => { if (re.test(t.nodeValue)) { re.lastIndex = 0; t.nodeValue = t.nodeValue.replace(re, () => { n++; return find.r }) } })
    measure(); setNote(n ? `Replaced ${n} match${n > 1 ? 'es' : ''}` : 'No matches')
  }

  // ── Export ──
  const cleanHtml = () => {
    const d = doc(); d.querySelectorAll('.pe-sel').forEach(x => x.classList.remove('pe-sel'))
    d.designMode = 'off'; const out = '<!doctype html>\n' + d.documentElement.outerHTML; d.designMode = 'on'; return out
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
  const reset = () => { if (!window.confirm('Undo every change and reload the original paper?')) return; setO(DEFAULTS); setSel(null); undo.current = []; redo.current = []; sync(); setGen(g => g + 1); setFileMenu(false) }

  // ── Ribbon building blocks ──
  const Btn = ({ onClick, tip, on, children, wide, disabled }) => <button type="button" className={'wd-b' + (on ? ' on' : '') + (wide ? ' wide' : '')} title={tip} disabled={disabled} onMouseDown={keep} onClick={onClick}>{children}</button>
  const Cmd = ({ cmd, val, tip, on, children }) => <Btn tip={tip} on={on} onClick={() => fmt(cmd, val)}>{children}</Btn>
  const Group = ({ name, children }) => <div className="wd-g"><div className="wd-gi">{children}</div><div className="wd-gn">{name}</div></div>
  const Big = ({ onClick, icon, label, disabled, tip }) => <button type="button" className="wd-big" disabled={disabled} title={tip || label} onMouseDown={keep} onClick={onClick}><span>{icon}</span>{label}</button>
  const lab = { display: 'grid', gap: 3, fontSize: 11.5, fontWeight: 700, color: '#334155' }
  const Tab = ({ id, children }) => <button type="button" className={'wd-tab' + (tab === id ? ' on' : '')} onClick={() => { setTab(id); setFileMenu(false) }}>{children}</button>
  const pages = Math.max(1, Math.ceil(docH / 1123))
  const ticks = Array.from({ length: 22 }, (_, i) => i)

  return createPortal(
    <div className="wd" role="dialog" aria-modal="true" aria-label="Paper editor" onClick={e => e.stopPropagation()}>
      <style>{`
.wd{position:fixed;inset:0;z-index:2000;display:flex;flex-direction:column;background:#e6e6e6;font-family:"Segoe UI",system-ui,Arial,sans-serif;color:#1f2937;font-size:12.5px}
.wd *{box-sizing:border-box}
.wd-title{display:flex;align-items:center;gap:6px;background:#2b579a;color:#fff;padding:0 6px 0 10px;height:38px}
.wd-title b{flex:1;text-align:center;font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wd-qa{height:28px;min-width:30px;border:0;border-radius:4px;background:transparent;color:#fff;font-size:15px;cursor:pointer}.wd-qa:hover{background:rgba(255,255,255,.18)}
.wd-tabs{display:flex;background:#2b579a;padding:0 8px;gap:2px;overflow-x:auto}
.wd-tab{border:0;background:transparent;color:#fff;padding:7px 15px 6px;font-size:13px;cursor:pointer;border-radius:5px 5px 0 0}.wd-tab:hover{background:rgba(255,255,255,.14)}.wd-tab.on{background:#f3f3f3;color:#2b579a;font-weight:600}.wd-tab.file{background:#1e3f73;font-weight:600}
.wd-rib{background:#f3f3f3;border-bottom:1px solid #d0d0d0;display:flex;align-items:stretch;min-height:92px;padding:4px 6px 0;overflow-x:auto;gap:0}
.wd-g{display:flex;flex-direction:column;justify-content:space-between;padding:0 8px;border-right:1px solid #d9d9d9;flex:none}.wd-gi{display:flex;flex-wrap:wrap;align-content:flex-start;align-items:center;gap:3px;padding-top:2px;max-width:340px}.wd-gn{text-align:center;font-size:11px;color:#555;padding:2px 0 3px}
.wd-b{min-width:28px;height:28px;padding:0 6px;border:1px solid transparent;border-radius:4px;background:transparent;font-size:13px;cursor:pointer;color:#1f2937}.wd-b:hover:not(:disabled){background:#e1e5ec;border-color:#c5cbd6}.wd-b.on{background:#cfd9ec;border-color:#9bb0d4}.wd-b:disabled{opacity:.4}.wd-b.wide{padding:0 10px}
.wd-big{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:56px;padding:4px 6px;border:1px solid transparent;border-radius:4px;background:transparent;cursor:pointer;font-size:11.5px;color:#1f2937}.wd-big span{font-size:22px;line-height:26px}.wd-big:hover:not(:disabled){background:#e1e5ec;border-color:#c5cbd6}.wd-big:disabled{opacity:.4}
.wd-sel{height:26px;border:1px solid #c5cbd6;border-radius:3px;background:#fff;font-size:12.5px;padding:0 4px}
.wd-col{display:inline-flex;align-items:center;justify-content:center;width:30px;height:28px;border-radius:4px;cursor:pointer;position:relative;font-weight:700}.wd-col:hover{background:#e1e5ec}.wd-col input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%}
.wd-work{flex:1;min-height:0;display:flex;flex-direction:column}
.wd-ruler{height:22px;background:#f3f3f3;border-bottom:1px solid #d0d0d0;position:relative;overflow:hidden;flex:none}
.wd-canvas{flex:1;min-height:0;overflow:auto;background:#e6e6e6;padding:18px 0 40px}
.wd-page{margin:0 auto;position:relative;box-shadow:0 1px 4px rgba(0,0,0,.35),0 6px 24px rgba(0,0,0,.18);background:#fff}
.wd-status{display:flex;align-items:center;gap:16px;height:26px;background:#2b579a;color:#fff;padding:0 12px;font-size:12px}.wd-status input[type=range]{width:130px}
.wd-note{background:#dcfce7;color:#166534;border-radius:999px;padding:1px 10px;font-weight:600}
.wd-file{position:absolute;left:0;top:76px;bottom:26px;width:270px;background:#1e3f73;z-index:5;padding:14px 0;box-shadow:6px 0 24px rgba(0,0,0,.3)}.wd-file button{display:block;width:100%;text-align:left;background:transparent;border:0;color:#fff;padding:12px 22px;font-size:13.5px;cursor:pointer}.wd-file button:hover{background:rgba(255,255,255,.14)}.wd-file h5{margin:6px 22px 4px;color:#a9c2ea;font-size:11px;letter-spacing:.1em;text-transform:uppercase}
.wd-find{position:absolute;right:22px;top:112px;z-index:6;width:300px;background:#fff;border:1px solid #c5cbd6;border-radius:8px;box-shadow:0 12px 34px rgba(0,0,0,.28);padding:12px;display:grid;gap:8px}.wd-find input{height:30px;border:1px solid #c5cbd6;border-radius:5px;padding:0 8px;font-size:13px;width:100%}
.wd-pn{display:grid;grid-template-columns:1fr 1fr;gap:6px}.wd-pn button{height:30px;border:1px solid #c5cbd6;border-radius:5px;background:#f6f8fb;cursor:pointer;font-weight:600;font-size:12px}.wd-pn button:hover{background:#e5ebf4}
`}</style>

      <div className="wd-title">
        <button className="wd-qa" onClick={doPrint} title="Print (Ctrl+P)">🖨</button>
        <button className="wd-qa" onClick={doUndo} title="Undo (Ctrl+Z)">↶</button>
        <button className="wd-qa" onClick={doRedo} title="Redo (Ctrl+Y)">↷</button>
        <b>{title} — Paper editor</b>
        <button className="wd-qa" onClick={() => setFind(f => f || { q: '', r: '' })} title="Find & replace (Ctrl+F)">🔍</button>
        <button className="wd-qa" style={{ fontSize: 18, padding: '0 12px' }} onClick={onClose} title="Close (Esc)">✕</button>
      </div>
      <div className="wd-tabs" role="tablist">
        <button className="wd-tab file" onClick={() => setFileMenu(v => !v)}>File</button>
        <Tab id="home">Home</Tab><Tab id="insert">Insert</Tab><Tab id="layout">Layout</Tab><Tab id="paper">Paper</Tab><Tab id="view">View</Tab>
      </div>

      <div className="wd-rib" onMouseDown={e => { if (!/^(SELECT|INPUT|OPTION)$/.test(e.target.tagName)) e.preventDefault() }}>
        {tab === 'home' && <>
          <Group name="Clipboard">
            <Big icon="✂️" label="Cut" onClick={() => fmt('cut')} /><Big icon="📄" label="Copy" onClick={() => fmt('copy')} />
          </Group>
          <Group name="Font">
            <div style={{ display: 'flex', gap: 3, width: '100%' }}>
              <select className="wd-sel" style={{ width: 130 }} defaultValue="" aria-label="Font" onChange={e => { if (e.target.value) fmt('fontName', e.target.value); e.target.value = '' }}><option value="">Font…</option>{FONTS.map(f => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}</select>
              <select className="wd-sel" style={{ width: 62 }} defaultValue="" aria-label="Font size" onChange={e => { if (e.target.value) fontSizePt(e.target.value); e.target.value = '' }}><option value="">Size</option>{SIZES.map(z => <option key={z} value={z}>{z}</option>)}</select>
            </div>
            <Cmd cmd="bold" tip="Bold (Ctrl+B)" on={fmtState.bold}><b>B</b></Cmd><Cmd cmd="italic" tip="Italic (Ctrl+I)" on={fmtState.italic}><i>I</i></Cmd><Cmd cmd="underline" tip="Underline (Ctrl+U)" on={fmtState.underline}><u>U</u></Cmd><Cmd cmd="strikeThrough" tip="Strikethrough" on={fmtState.strikeThrough}><s>ab</s></Cmd>
            <Cmd cmd="subscript" tip="Subscript" on={fmtState.subscript}>x₂</Cmd><Cmd cmd="superscript" tip="Superscript" on={fmtState.superscript}>x²</Cmd>
            <label className="wd-col" title="Font colour" style={{ color: '#c00000' }}>A̲<input type="color" defaultValue="#c00000" onChange={e => fmt('foreColor', e.target.value)} /></label>
            <label className="wd-col" title="Highlight colour">🖍<input type="color" defaultValue="#fff176" onChange={e => fmt('hiliteColor', e.target.value)} /></label>
            <Cmd cmd="removeFormat" tip="Clear all formatting">⌫</Cmd>
          </Group>
          <Group name="Paragraph">
            <Cmd cmd="insertUnorderedList" tip="Bullets" on={fmtState.ul}>•≡</Cmd><Cmd cmd="insertOrderedList" tip="Numbering" on={fmtState.ol}>1≡</Cmd>
            <Cmd cmd="outdent" tip="Decrease indent">⇤</Cmd><Cmd cmd="indent" tip="Increase indent">⇥</Cmd>
            <Cmd cmd="justifyLeft" tip="Align left" on={fmtState.l}>⯇≡</Cmd><Cmd cmd="justifyCenter" tip="Centre" on={fmtState.c}>≡</Cmd><Cmd cmd="justifyRight" tip="Align right" on={fmtState.r}>≡⯈</Cmd><Cmd cmd="justifyFull" tip="Justify" on={fmtState.j}>☰</Cmd>
            <select className="wd-sel" style={{ width: 84 }} defaultValue="" aria-label="Line spacing" onChange={e => { if (e.target.value) lineSpace(e.target.value); e.target.value = '' }}><option value="">Spacing</option>{['1', '1.15', '1.5', '2', '2.5'].map(v => <option key={v} value={v}>{v}</option>)}</select>
          </Group>
          <Group name="Styles">
            {STYLES.map(([t, l]) => <button key={t} type="button" className="wd-b wide" style={{ border: '1px solid #c5cbd6', background: '#fff', fontWeight: t === 'p' ? 400 : 700, fontSize: t === 'h1' ? 15 : t === 'h2' ? 13.5 : 12.5 }} onMouseDown={keep} onClick={() => block(t)}>{l}</button>)}
          </Group>
          <Group name="Editing">
            <Big icon="🔍" label="Find / Replace" onClick={() => setFind(f => f || { q: '', r: '' })} />
          </Group>
        </>}

        {tab === 'insert' && <>
          <Group name="Paper"><Big icon="❓" label="Question" onClick={addQuestion} tip="Add a question with 4 options" /><Big icon="▬" label="Section" onClick={addSection} /><Big icon="ℹ️" label="Directions" onClick={addText} /></Group>
          <Group name="Pages"><Big icon="⤓" label="Page break" onClick={addPage} /></Group>
          <Group name="Tables"><Big icon="▦" label="Table" onClick={addTable} /></Group>
          <Group name="Illustrations"><Big icon="🖼" label="Picture" onClick={() => fileRef.current?.click()} /><input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { addImage(e.target.files[0]); e.target.value = '' }} /></Group>
          <Group name="Symbols">
            <select className="wd-sel" style={{ width: 120, height: 34 }} defaultValue="" aria-label="Insert symbol" onChange={e => { addSymbol(e.target.value); e.target.value = '' }}><option value="">Ω Symbol…</option>{SYMBOLS.map(c => <option key={c} value={c}>{c}</option>)}</select>
            <Btn wide tip="Horizontal line" onClick={() => fmt('insertHorizontalRule')}>― Line</Btn>
            <Btn wide tip="Today's date" onClick={() => addSymbol(new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }))}>📅 Date</Btn>
          </Group>
        </>}

        {tab === 'layout' && <>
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
          <Group name="Options">
            <label style={lab}>Option layout<select className="wd-sel" value={o.opts} onChange={e => set({ opts: e.target.value })}><option value="auto">As printed</option><option value="two">2 × 2</option><option value="four">4 in a row</option><option value="one">One per line</option></select></label>
          </Group>
          <Group name="Show">
            {[['banner', 'Title banner'], ['note', 'Directions'], ['wm', 'Watermark'], ['rule', 'Column line']].map(([key, l]) => <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 600, width: 118 }}><input type="checkbox" checked={o[key]} onChange={e => set({ [key]: e.target.checked })} />{l}</label>)}
          </Group>
        </>}

        {tab === 'paper' && <>
          <Group name="Selected block">
            <Big icon="⬆" label="Move up" disabled={!sel} onClick={() => move(-1)} /><Big icon="⬇" label="Move down" disabled={!sel} onClick={() => move(1)} />
            <Big icon="⧉" label="Duplicate" disabled={!sel} onClick={duplicate} /><Big icon="🗑" label="Delete" disabled={!sel} onClick={remove} />
          </Group>
          <Group name="Breaks"><Big icon="┆" label="Column break" disabled={!sel} onClick={() => brk('col')} /><Big icon="⤓" label="Page break" disabled={!sel} onClick={() => brk('page')} /></Group>
          <Group name="Numbering"><Big icon="1." label="Renumber" onClick={() => { snap(); renum(); setNote('Questions renumbered') }} /></Group>
          <Group name="Help"><div style={{ fontSize: 12, color: '#555', maxWidth: 260, padding: '4px 2px' }}>{sel ? `A ${sel === 'q' ? 'question' : sel === 'sec' ? 'section heading' : 'text block'} is selected (dashed outline). Click another to switch.` : 'Click a question, heading or text block on the page to select it.'}</div></Group>
        </>}

        {tab === 'view' && <>
          <Group name="Zoom">
            <Big icon="🔎" label="Fit width" onClick={() => setZoom(0)} /><Big icon="100%" label="100%" onClick={() => setZoom(1)} />
            <Btn wide onClick={() => setZoom(Math.max(.4, +(k - .1).toFixed(2)))}>− Zoom out</Btn><Btn wide onClick={() => setZoom(Math.min(2, +(k + .1).toFixed(2)))}>+ Zoom in</Btn>
          </Group>
          <Group name="Show"><label style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}><input type="checkbox" checked={ruler} onChange={e => setRuler(e.target.checked)} /> Ruler</label></Group>
        </>}
      </div>

      <div className="wd-work" style={{ position: 'relative' }}>
        {ruler && (
          <div className="wd-ruler" aria-hidden="true">
            <div style={{ width: PAPER_W * k, margin: '0 auto', position: 'relative', height: '100%', transform: `translateX(${-(boxRef.current?.scrollLeft || 0)}px)` }}>
              {ticks.map(i => <span key={i} style={{ position: 'absolute', left: (i * 37.8 * k), top: 0, height: '100%', borderLeft: '1px solid #9aa3b2', paddingLeft: 3, fontSize: 10, color: '#555', lineHeight: '22px' }}>{i}</span>)}
              {ticks.map(i => <span key={'h' + i} style={{ position: 'absolute', left: (i * 37.8 + 18.9) * k, top: 11, height: 6, borderLeft: '1px solid #b8c0cc' }} />)}
            </div>
          </div>)}
        <div className="wd-canvas" ref={boxRef}>
          <div className="wd-page" style={{ width: PAPER_W * k, height: docH * k }}>
            <iframe key={gen} ref={ref} title="Paper" srcDoc={html} onLoad={onLoad} scrolling="no" sandbox="allow-same-origin allow-modals"
              style={{ border: 0, background: '#fff', width: PAPER_W, height: docH, transform: `scale(${k})`, transformOrigin: 'top left', position: 'absolute', left: 0, top: 0 }} />
          </div>
        </div>
        {fileMenu && (
          <div className="wd-file">
            <h5>Export & share</h5>
            <button onClick={doPrint}>🖨 Print / Save as PDF</button><button onClick={doWord}>📝 Download Word (.doc)</button><button onClick={doHtml}>🌐 Download HTML</button><button onClick={doCopy}>📋 Copy all text</button>
            <h5 style={{ marginTop: 14 }}>Document</h5>
            <button onClick={reset}>↺ Undo all changes</button><button onClick={onClose}>✕ Close editor</button>
          </div>)}
        {find && (
          <div className="wd-find" onMouseDown={e => e.stopPropagation()}>
            <b style={{ display: 'flex', justifyContent: 'space-between' }}>Find and replace<button style={{ border: 0, background: 'none', cursor: 'pointer', fontSize: 16 }} onClick={() => setFind(null)}>✕</button></b>
            <input autoFocus placeholder="Find" value={find.q} onChange={e => setFind({ ...find, q: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') findNext(); if (e.key === 'Escape') setFind(null) }} />
            <input placeholder="Replace with" value={find.r} onChange={e => setFind({ ...find, r: e.target.value })} />
            <div className="wd-pn"><button onClick={findNext}>Find next</button><button onClick={replaceOne}>Replace</button><button onClick={replaceAll} style={{ gridColumn: '1 / 3' }}>Replace all</button></div>
          </div>)}
      </div>

      <div className="wd-status">
        <span>Page 1 of ≈{pages}</span><span>{stats.words} words</span>{note && <span className="wd-note">{note}</span>}
        <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          <button className="wd-qa" style={{ height: 20, minWidth: 20, fontSize: 14 }} onClick={() => setZoom(Math.max(.4, +(k - .1).toFixed(2)))}>−</button>
          <input type="range" min="40" max="200" value={Math.round(k * 100)} onChange={e => setZoom(Number(e.target.value) / 100)} aria-label="Zoom" />
          <button className="wd-qa" style={{ height: 20, minWidth: 20, fontSize: 14 }} onClick={() => setZoom(Math.min(2, +(k + .1).toFixed(2)))}>+</button>
          <span style={{ width: 38, textAlign: 'right' }}>{Math.round(k * 100)}%</span>
        </span>
      </div>
    </div>, document.body)
}
