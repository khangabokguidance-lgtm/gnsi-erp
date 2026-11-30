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

const FONTS = [['', 'Paper default'], ['Georgia,"Times New Roman",serif', 'Serif (Georgia)'], ['"Times New Roman",Times,serif', 'Times New Roman'], ['Arial,Helvetica,sans-serif', 'Arial'], ['"Segoe UI",Tahoma,sans-serif', 'Segoe UI'], ['"Noto Sans Devanagari","Mangal",sans-serif', 'Hindi (Devanagari)']]

export default function PaperStudio({ html, title, restart = false, onClose, onPrint }) {
  const ref = useRef(null), boxRef = useRef(null)
  const [o, setO] = useState(DEFAULTS)
  const [tab, setTab] = useState('layout')
  const [sel, setSel] = useState(null)
  const [edit, setEdit] = useState(true)
  const [zoom, setZoom] = useState(0)                 // 0 = fit width
  const [fit, setFit] = useState({ w: PAPER_W, h: 600 })
  const [gen, setGen] = useState(0)
  const [hist, setHist] = useState({ u: 0, r: 0 })    // only to refresh the Undo / Redo buttons
  const undo = useRef([]), redo = useRef([])
  const [menu, setMenu] = useState(false)
  const [note, setNote] = useState('')
  const doc = () => ref.current?.contentDocument
  const k = zoom || Math.min(1, fit.w / PAPER_W)

  useEffect(() => {
    const el = boxRef.current; if (!el) return
    const m = () => setFit({ w: el.clientWidth, h: el.clientHeight })
    m(); const ro = new ResizeObserver(m); ro.observe(el); return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const h = e => { if (e.key === 'Escape' && !menu) onClose() }
    document.addEventListener('keydown', h)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', h); document.body.style.overflow = prev }
  }, [onClose, menu])
  useEffect(() => { if (note) { const t = setTimeout(() => setNote(''), 2600); return () => clearTimeout(t) } }, [note])

  const apply = () => {
    const d = doc(); if (!d?.head) return
    let st = d.getElementById('pe-style'); if (!st) { st = d.createElement('style'); st.id = 'pe-style'; d.head.appendChild(st) }
    st.textContent = editorCss(o)
    d.designMode = edit ? 'on' : 'off'
  }
  useEffect(apply)   // eslint-disable-line react-hooks/exhaustive-deps

  const sync = () => setHist({ u: undo.current.length, r: redo.current.length })
  const snap = () => { const d = doc(); if (!d?.body) return; undo.current.push(d.body.innerHTML); if (undo.current.length > 60) undo.current.shift(); redo.current = []; sync() }
  const restore = html2 => { const d = doc(); d.body.innerHTML = html2; setSel(null) }
  const doUndo = () => { const d = doc(); if (!d) return; if (undo.current.length) { redo.current.push(d.body.innerHTML); restore(undo.current.pop()); sync() } else d.execCommand('undo') }
  const doRedo = () => { const d = doc(); if (!d) return; if (redo.current.length) { undo.current.push(d.body.innerHTML); restore(redo.current.pop()); sync() } else d.execCommand('redo') }

  const onLoad = () => {
    const d = doc(); if (!d) return
    apply()
    d.addEventListener('click', e => {
      const q = e.target.closest?.('.q, .sec, .pass, .ps, .ins, .in, .note'); d.querySelectorAll('.pe-sel').forEach(x => x.classList.remove('pe-sel'))
      if (q) { q.classList.add('pe-sel'); setSel(q.classList.contains('q') ? 'q' : q.classList.contains('sec') ? 'sec' : 'block') } else setSel(null)
    })
    d.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && undo.current.length) { e.preventDefault(); doUndo() }
    })
    // keep a text-edit "typing" baseline so structural undo has something to return to
    d.addEventListener('beforeinput', () => { if (!undo.current.length || undo.current.at(-1) !== d.body.innerHTML) { /* typing is undone by the browser's own history */ } })
  }
  const cur = () => doc()?.querySelector('.pe-sel')
  const set = patch => setO(x => ({ ...x, ...patch }))
  const renum = () => renumber(doc(), restart)

  // ── Selected block ──
  const move = dir => {
    const el = cur(); if (!el) return
    const sib = dir < 0 ? el.previousElementSibling : el.nextElementSibling
    if (!sib || (el.classList.contains('q') && (sib.classList.contains('sec') || sib.classList.contains('sh')))) return
    snap(); if (dir < 0) sib.before(el); else sib.after(el); renum()
  }
  const remove = () => { const el = cur(); if (!el) return; snap(); el.remove(); setSel(null); renum() }
  const brk = kind => { const el = cur(); if (!el) return; snap(); el.classList.toggle(kind === 'page' ? 'pe-pbreak' : 'pe-break') }
  const duplicate = () => { const el = cur(); if (!el) return; snap(); const c = el.cloneNode(true); c.classList.remove('pe-sel'); el.after(c); renum() }

  // ── Insert ──
  const isFound = () => !!doc()?.querySelector('.op')
  const newQuestion = () => {
    const d = doc(); const no = d.querySelectorAll('.q').length + 1
    const ok = isFound() ? 'op' : 'o'
    const q = d.createElement('div'); q.className = 'q'
    q.innerHTML = `<b>${no}.</b><span class="t">Type the new question here</span><div class="${ok}">${['a', 'b', 'c', 'd'].map(x => `<span><i>(${x})</i> Option ${x.toUpperCase()}</span>`).join('')}</div>`
    return q
  }
  const place = node => {
    const d = doc(); const el = cur()
    if (el) { el.after(node); return }
    const last = [...d.querySelectorAll('.q')].pop()
    if (last) last.after(node); else (d.querySelector('.cols') || d.body).appendChild(node)
  }
  const addQuestion = () => { snap(); const el = cur(); const q = newQuestion(); if (el?.classList.contains('q')) { const c = el.cloneNode(true); c.classList.remove('pe-sel'); const t = c.querySelector('.t'); if (t) t.textContent = 'Type the new question here'; place(c) } else place(q); renum(); setNote('Question added — click its text to edit') }
  const addSection = () => { snap(); const d = doc(); const s = d.createElement('div'); s.className = 'sec'; s.textContent = 'New section'; place(s); setNote('Section heading added') }
  const addText = () => { snap(); const d = doc(); const s = d.createElement('div'); s.className = d.querySelector('.in') && !d.querySelector('.ins') ? 'in' : 'ins'; s.textContent = 'Type instructions or any text here'; place(s) }
  const addPage = () => { snap(); const d = doc(); const s = d.createElement('div'); s.className = 'pe-pbreak'; s.style.height = '1px'; place(s); setNote('Page break added') }

  // ── Text formatting (works on the selected text in the page) ──
  const fmt = (cmd, val) => { const d = doc(); if (!d) return; ref.current.contentWindow.focus(); d.execCommand(cmd, false, val) }
  const keep = e => e.preventDefault()   // toolbar clicks must not steal the text selection from the page
  const Tb = ({ cmd, val, children, tip, style }) => <button type="button" className="ps-tb" title={tip} onMouseDown={keep} onClick={() => fmt(cmd, val)} disabled={!edit} style={style}>{children}</button>

  // ── Export ──
  const cleanHtml = () => {
    const d = doc(); d.querySelectorAll('.pe-sel').forEach(x => x.classList.remove('pe-sel'))
    const was = d.designMode; d.designMode = 'off'
    const out = '<!doctype html>\n' + d.documentElement.outerHTML
    d.designMode = was
    return out
  }
  const slug = (title || 'paper').replace(/[^\w\-]+/g, '_').slice(0, 60)
  const doPrint = () => {
    const out = cleanHtml()
    if (onPrint) onPrint(out)
    else { const w = window.open('', '_blank'); if (w) { w.document.write(out.replace('</body>', '<script>window.onload=()=>window.print()</script></body>')); w.document.close() } else setNote('Allow pop-ups to print') }
    setMenu(false)
  }
  const doWord = () => {
    const out = cleanHtml().replace('<html', '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"')
    download(slug + '.doc', '﻿' + out, 'application/msword'); setMenu(false); setNote('Word file downloaded')
  }
  const doHtml = () => { download(slug + '.html', cleanHtml(), 'text/html'); setMenu(false); setNote('HTML file downloaded') }
  const doCopy = async () => { try { await navigator.clipboard.writeText(doc().body.innerText); setNote('Paper text copied') } catch { setNote('Copy blocked by the browser') } setMenu(false) }
  const reset = () => { if (!window.confirm('Undo every change and reload the original paper?')) return; setO(DEFAULTS); setSel(null); undo.current = []; redo.current = []; sync(); setGen(g => g + 1) }

  const lab = { display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: '#334155' }
  const TabBtn = ({ id, children }) => <button type="button" onClick={() => setTab(id)} aria-pressed={tab === id} style={{ flex: 1, padding: '9px 4px', border: 0, borderBottom: tab === id ? '3px solid #c58b00' : '3px solid transparent', background: 'none', fontWeight: 800, fontSize: 12.5, color: tab === id ? '#0b1e3d' : '#64748b', cursor: 'pointer' }}>{children}</button>
  const cap = s => <div style={{ fontWeight: 800, fontSize: 12, color: '#0b1e3d', letterSpacing: '.05em', textTransform: 'uppercase' }}>{s}</div>

  return createPortal(
    <div className="ps-root" role="dialog" aria-modal="true" aria-label="Paper editor" onClick={e => e.stopPropagation()} style={{ position: 'fixed', inset: 0, zIndex: 2000, background: '#e5e9f0', display: 'flex', flexDirection: 'column', fontFamily: 'system-ui,Segoe UI,Arial,sans-serif', color: '#0f172a' }}>
      <style>{`.ps-tb{min-width:34px;height:34px;padding:0 9px;border:1px solid #d3dae6;border-radius:8px;background:#fff;font-weight:800;font-size:14px;cursor:pointer;color:#0b1e3d}.ps-tb:hover:not(:disabled){background:#eef2f8}.ps-tb:disabled{opacity:.4;cursor:default}.ps-btn{height:36px;padding:0 14px;border-radius:9px;border:1px solid #d3dae6;background:#fff;font-weight:800;font-size:13px;cursor:pointer;color:#0b1e3d;white-space:nowrap}.ps-btn:hover:not(:disabled){background:#eef2f8}.ps-btn:disabled{opacity:.4;cursor:default}.ps-gold{background:linear-gradient(180deg,#e7c55c,#c58b00);border-color:#b07d00}.ps-gold:hover:not(:disabled){background:#d9b441}.ps-in{height:36px;border:1px solid #d3dae6;border-radius:8px;padding:0 8px;background:#fff;font-size:13px;width:100%}@media (max-width:820px){.ps-side{width:100%!important;max-height:42vh;border-right:0!important;border-bottom:1px solid #d3dae6}.ps-main{flex-direction:column!important}}`}</style>

      {/* Top bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', background: '#0b1e3d', color: '#fff', flexWrap: 'wrap' }}>
        <b style={{ flex: 1, minWidth: 140, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>✏️ Paper editor · {title}</b>
        <button className="ps-btn" onClick={doUndo} disabled={!edit && !hist.u} title="Undo (Ctrl+Z)">↶ Undo</button>
        <button className="ps-btn" onClick={doRedo} title="Redo (Ctrl+Y)">↷ Redo</button>
        <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
          <button className="ps-btn" onClick={() => setZoom(Math.max(.4, +(k - .1).toFixed(2)))} title="Zoom out">−</button>
          <button className="ps-btn" onClick={() => setZoom(0)} title="Fit to width" style={{ minWidth: 62 }}>{Math.round(k * 100)}%</button>
          <button className="ps-btn" onClick={() => setZoom(Math.min(2, +(k + .1).toFixed(2)))} title="Zoom in">+</button>
        </span>
        <div style={{ position: 'relative' }}>
          <button className="ps-btn ps-gold" onClick={() => setMenu(v => !v)} aria-expanded={menu}>⬇ Export ▾</button>
          {menu && (
            <div style={{ position: 'absolute', right: 0, top: 42, width: 240, background: '#fff', color: '#0f172a', borderRadius: 12, boxShadow: '0 18px 40px rgba(0,0,0,.35)', padding: 6, zIndex: 5 }}>
              {[['🖨 Print / Save as PDF', doPrint], ['📝 Word document (.doc)', doWord], ['🌐 HTML file', doHtml], ['📋 Copy all text', doCopy]].map(([l, f]) => <button key={l} className="ps-btn" style={{ width: '100%', textAlign: 'left', border: 0, height: 40 }} onClick={f}>{l}</button>)}
              <div style={{ fontSize: 11, color: '#64748b', padding: '4px 10px 6px' }}>For PDF choose “Save as PDF” in the print window.</div>
            </div>)}
        </div>
        <button className="ps-btn" onClick={onClose}>✕ Close</button>
      </div>

      {/* Text formatting bar */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 12px', background: '#fff', borderBottom: '1px solid #d3dae6', flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 800 }}><input type="checkbox" checked={edit} onChange={e => setEdit(e.target.checked)} /> Edit text</label>
        <span style={{ width: 1, height: 22, background: '#d3dae6' }} />
        <Tb cmd="bold" tip="Bold (Ctrl+B)"><b>B</b></Tb>
        <Tb cmd="italic" tip="Italic (Ctrl+I)"><i>I</i></Tb>
        <Tb cmd="underline" tip="Underline (Ctrl+U)"><u>U</u></Tb>
        <Tb cmd="strikeThrough" tip="Strike through"><s>S</s></Tb>
        <Tb cmd="superscript" tip="Superscript (x²)">x²</Tb>
        <Tb cmd="subscript" tip="Subscript (H₂O)">x₂</Tb>
        <span style={{ width: 1, height: 22, background: '#d3dae6' }} />
        <select className="ps-in" style={{ width: 92 }} disabled={!edit} defaultValue="" onMouseDown={e => e.stopPropagation()} onChange={e => { if (e.target.value) fmt('fontSize', e.target.value); e.target.value = '' }} aria-label="Selected text size">
          <option value="">Size…</option><option value="1">Tiny</option><option value="2">Small</option><option value="3">Normal</option><option value="4">Large</option><option value="5">X-large</option><option value="6">Huge</option>
        </select>
        <Tb cmd="justifyLeft" tip="Align left">⯇</Tb><Tb cmd="justifyCenter" tip="Centre">≡</Tb><Tb cmd="justifyRight" tip="Align right">⯈</Tb><Tb cmd="justifyFull" tip="Justify">☰</Tb>
        <Tb cmd="insertUnorderedList" tip="Bullets">• List</Tb>
        <label className="ps-tb" title="Text colour" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, opacity: edit ? 1 : .4 }}>A<input type="color" disabled={!edit} defaultValue="#c00000" onChange={e => fmt('foreColor', e.target.value)} style={{ width: 22, height: 22, border: 0, padding: 0, background: 'none' }} /></label>
        <label className="ps-tb" title="Highlight" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, opacity: edit ? 1 : .4 }}>🖍<input type="color" disabled={!edit} defaultValue="#fff176" onChange={e => fmt('hiliteColor', e.target.value)} style={{ width: 22, height: 22, border: 0, padding: 0, background: 'none' }} /></label>
        <Tb cmd="removeFormat" tip="Clear formatting">⌫</Tb>
        {note && <span style={{ marginLeft: 'auto', fontSize: 12.5, fontWeight: 700, color: '#166534', background: '#dcfce7', borderRadius: 999, padding: '5px 12px' }}>{note}</span>}
      </div>

      <div className="ps-main" style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        {/* Side panel */}
        <div className="ps-side" style={{ width: 300, flex: 'none', background: '#f8fafc', borderRight: '1px solid #d3dae6', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ display: 'flex', borderBottom: '1px solid #e2e8f0' }}><TabBtn id="layout">Layout</TabBtn><TabBtn id="insert">Insert</TabBtn><TabBtn id="block">Selected</TabBtn></div>
          <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'grid', gap: 12, alignContent: 'start' }}>
            {tab === 'layout' && <>
              <div style={{ fontSize: 12, color: '#64748b' }}>Changes apply to this printout only. To fix a question for good, edit it in the question list.</div>
              <label style={lab}>Font<select className="ps-in" value={o.font} onChange={e => set({ font: e.target.value })}>{FONTS.map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select></label>
              <label style={lab}>Text size ({o.size || 'paper default'}{o.size ? ' pt' : ''})<input type="range" min="0" max="13" step="0.2" value={o.size || 0} onChange={e => set({ size: Number(e.target.value) < 8 ? 0 : Number(e.target.value) })} /></label>
              <label style={lab}>Line spacing<select className="ps-in" value={o.line} onChange={e => set({ line: Number(e.target.value) })}><option value={0}>Paper default</option><option value={1.1}>Tight (1.1)</option><option value={1.25}>Normal (1.25)</option><option value={1.4}>Relaxed (1.4)</option><option value={1.6}>Wide (1.6)</option></select></label>
              <label style={lab}>Columns<select className="ps-in" value={o.cols} onChange={e => set({ cols: Number(e.target.value) })}><option value={0}>Paper default</option><option value={1}>1 column</option><option value={2}>2 columns</option><option value={3}>3 columns</option></select></label>
              <label style={lab}>Options<select className="ps-in" value={o.opts} onChange={e => set({ opts: e.target.value })}><option value="auto">As printed</option><option value="two">2 rows (2 × 2)</option><option value="four">All 4 in one row</option><option value="one">One per line</option></select></label>
              <label style={lab}>Page margin ({o.margin || 'paper default'}{o.margin ? ' mm' : ''})<input type="range" min="0" max="25" step="1" value={o.margin} onChange={e => set({ margin: Number(e.target.value) })} /></label>
              <label style={lab}>Space between questions ({o.gap || 'default'}{o.gap ? ' mm' : ''})<input type="range" min="0" max="12" step="0.5" value={o.gap} onChange={e => set({ gap: Number(e.target.value) })} /></label>
              <div style={{ display: 'grid', gap: 7 }}>
                {[['banner', 'Title banner'], ['note', 'Instruction line'], ['wm', 'Watermark'], ['rule', 'Line between columns']].map(([key, l]) => <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}><input type="checkbox" checked={o[key]} onChange={e => set({ [key]: e.target.checked })} />{l}</label>)}
              </div>
              <button className="ps-btn" onClick={reset}>Undo all changes</button>
            </>}
            {tab === 'insert' && <>
              {cap('Add to the paper')}
              <div style={{ fontSize: 12, color: '#64748b' }}>New items go after the selected block, or at the end if nothing is selected.</div>
              <button className="ps-btn" onClick={addQuestion}>＋ Question (with 4 options)</button>
              <button className="ps-btn" onClick={addSection}>＋ Section heading</button>
              <button className="ps-btn" onClick={addText}>＋ Instruction / text block</button>
              <button className="ps-btn" onClick={addPage}>＋ Page break</button>
              <button className="ps-btn" onClick={() => { snap(); renum(); setNote('Questions renumbered') }}>Renumber all questions</button>
            </>}
            {tab === 'block' && <>
              {cap('Selected block')}
              <div style={{ fontSize: 12, color: sel ? '#166534' : '#64748b' }}>{sel ? `A ${sel === 'q' ? 'question' : sel === 'sec' ? 'section heading' : 'text block'} is selected. Click another to switch.` : 'Click a question, section heading or text block on the paper to select it.'}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button className="ps-btn" disabled={!sel} onClick={() => move(-1)}>↑ Move up</button>
                <button className="ps-btn" disabled={!sel} onClick={() => move(1)}>↓ Move down</button>
                <button className="ps-btn" disabled={!sel} onClick={duplicate}>⧉ Duplicate</button>
                <button className="ps-btn" disabled={!sel} onClick={remove} style={{ color: '#b91c1c' }}>🗑 Delete</button>
                <button className="ps-btn" disabled={!sel} onClick={() => brk('col')}>Column break</button>
                <button className="ps-btn" disabled={!sel} onClick={() => brk('page')}>Page break</button>
              </div>
            </>}
          </div>
        </div>

        {/* Paper */}
        <div ref={boxRef} style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: 'auto', background: '#cfd6e2' }}>
          <div style={{ width: Math.max(PAPER_W * k, fit.w), height: fit.h > 0 ? undefined : '100%', position: 'relative' }}>
            <div style={{ width: PAPER_W * k, margin: '0 auto', height: Math.max(fit.h, 200), position: 'relative' }}>
              <iframe key={gen} ref={ref} title="Paper" srcDoc={html} onLoad={onLoad} sandbox="allow-same-origin allow-modals"
                style={{ border: 0, background: '#fff', width: PAPER_W, height: Math.max(fit.h, 200) / k, transform: `scale(${k})`, transformOrigin: 'top left', position: 'absolute', left: 0, top: 0, boxShadow: '0 8px 30px rgba(15,23,42,.25)' }} />
            </div>
          </div>
        </div>
      </div>
    </div>, document.body)
}
