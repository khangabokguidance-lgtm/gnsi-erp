// EquationEditor.jsx — the advanced equation editor for Maths questions: a palette of ready-made pieces (fractions, roots, powers, sets, geometry,
// Greek, formulas), a "type it like a calculator" box, and a live preview exactly as it prints. Fill the ▢ places (Tab jumps to the next one),
// then Insert puts the result into the question, option or explanation box you were in.
import { useEffect, useMemo, useRef, useState } from 'react'
import { PX } from './premiumUI'
import { mathToHtml, MATH_CSS } from './lib/mathText'
import { TEMPLATES, HOLE, hasHole, nextHole, asciiToMath } from './lib/mathInput'

export default function EquationEditor({ initial = '', onInsert, onClose, isMobile }) {
  const [draft, setDraft] = useState(initial), [tab, setTab] = useState(TEMPLATES[0][0]), [ascii, setAscii] = useState('')
  const ta = useRef(null)
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  useEffect(() => { ta.current?.focus() }, [])
  const html = useMemo(() => mathToHtml(draft.split(HOLE).join('⬚')), [draft])
  const holes = (draft.match(/▢/g) || []).length

  const selectHole = (text, from) => { const i = nextHole(text, from); setTimeout(() => { const el = ta.current; if (!el) return; el.focus(); if (i >= 0) el.setSelectionRange(i, i + 1); else { const e = text.length; el.setSelectionRange(e, e) } }, 0) }
  const put = text => {
    const el = ta.current, s = el?.selectionStart ?? draft.length, e = el?.selectionEnd ?? s
    // when a ▢ is selected, the piece goes into it; otherwise at the cursor
    const lead = s === e && s > 0 && !/[\s({\[▢]$/.test(draft[s - 1]) && !/^[\s,.)\]}^_%]/.test(text) ? ' ' : ''   // a new piece after text gets a space before it
    const next = draft.slice(0, s) + lead + text + draft.slice(e)
    setDraft(next); selectHole(next, s + lead.length)
  }
  const convert = () => { if (!ascii.trim()) return; const m = asciiToMath(ascii); const el = ta.current, s = el?.selectionStart ?? draft.length, e = el?.selectionEnd ?? s; const next = draft.slice(0, s) + m + draft.slice(e); setDraft(next); setAscii(''); selectHole(next, s + m.length) }
  const onKey = e => { if (e.key === 'Tab' && hasHole(draft)) { e.preventDefault(); selectHole(draft, (ta.current?.selectionEnd ?? 0)) } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); done() } }
  const done = () => {
    if (!draft.trim()) return onClose()
    if (holes && !window.confirm(`${holes} empty place${holes === 1 ? '' : 's'} (▢) will be left out. Insert anyway?`)) return
    onInsert(draft.split(HOLE).join('').replace(/[ \t]+\n/g, '\n').trim())
  }
  const list = (TEMPLATES.find(t => t[0] === tab) || TEMPLATES[0])[1]
  const inp = { width: '100%', boxSizing: 'border-box', display: 'block', border: `1.5px solid ${PX.line}`, borderRadius: 12, padding: '9px 12px', fontSize: 14, background: '#fff', color: PX.ink, outline: 'none' }
  const btn = (kind, off) => ({ padding: '9px 16px', borderRadius: 12, fontWeight: 800, fontSize: 13.5, cursor: off ? 'not-allowed' : 'pointer', opacity: off ? .5 : 1, border: kind === 'gold' ? '1.5px solid #b8923a' : `1.5px solid ${PX.line}`, background: kind === 'gold' ? '#e8c35a' : '#fff', color: kind === 'gold' ? '#3b2a05' : PX.navy })
  const chip = on => ({ padding: '6px 12px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer', flexShrink: 0 })

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(14,32,63,.55)', display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 20 }}>
      <style>{MATH_CSS}</style>
      <div role="dialog" aria-modal="true" aria-label="Equation editor" onClick={e => e.stopPropagation()}
        style={{ background: '#fff', width: 'min(860px,100%)', maxHeight: '94vh', overflow: 'auto', borderRadius: isMobile ? '20px 20px 0 0' : 20, boxShadow: '0 20px 60px rgba(0,0,0,.35)' }}>
        <div style={{ background: 'linear-gradient(135deg,#132a4f,#2f5aa3)', color: '#fff', padding: '12px 18px', display: 'flex', alignItems: 'center', gap: 10, borderRadius: isMobile ? '20px 20px 0 0' : '20px 20px 0 0' }}>
          <b style={{ flex: 1, fontSize: 16 }}>∑ Equation editor</b>
          <button type="button" onClick={onClose} aria-label="Close" style={{ border: 'none', background: 'rgba(255,255,255,.2)', color: '#fff', borderRadius: 10, padding: '6px 12px', cursor: 'pointer', fontWeight: 800 }}>✕</button>
        </div>
        <div style={{ padding: 16 }}>
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6 }} role="tablist" aria-label="Pieces">
            {TEMPLATES.map(([name]) => <button key={name} type="button" data-ti-skip role="tab" aria-selected={tab === name} style={chip(tab === name)} onClick={() => setTab(name)}>{name}</button>)}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0 12px' }}>
            {list.map(([label, text, tip]) => (
              <button key={tip + text} type="button" title={tip} aria-label={tip} onMouseDown={e => e.preventDefault()} onClick={() => put(text)}
                style={{ minWidth: 44, height: 38, padding: '0 10px', borderRadius: 10, border: `1px solid ${PX.line}`, background: '#fffaf0', fontSize: label.length > 7 ? 12 : 16, fontWeight: 700, cursor: 'pointer', fontFamily: "Georgia,'Times New Roman',serif", color: PX.ink }}>{label}</button>))}
          </div>

          <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub, display: 'block' }}>Or type it like on a calculator <span style={{ fontWeight: 500 }}>— e.g. <code>(a+b)/(c-d)</code>, <code>sqrt(x+1)</code>, <code>x^(n+1)</code>, <code>2 1/3</code>, <code>a&gt;=b</code>, <code>90deg</code></span>
            <span style={{ display: 'flex', gap: 6, marginTop: 4 }}>
              <input value={ascii} onChange={e => setAscii(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); convert() } }} placeholder="3/4 + sqrt(16)" style={{ ...inp, flex: 1 }} />
              <button type="button" style={btn('gold', !ascii.trim())} disabled={!ascii.trim()} onClick={convert}>Convert ↓</button>
            </span>
          </label>

          <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub, display: 'block', marginTop: 12 }}>Equation <span style={{ fontWeight: 500 }}>— fill the ▢ places{holes ? ` (${holes} left)` : ''}; Tab jumps to the next one</span>
            <textarea ref={ta} rows={3} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={onKey} spellCheck={false} aria-label="Equation" style={{ ...inp, marginTop: 4, fontFamily: 'ui-monospace,Menlo,Consolas,monospace', fontSize: 14, resize: 'vertical' }} />
          </label>

          <div style={{ fontSize: 12, fontWeight: 700, color: PX.sub, margin: '12px 0 4px' }}>As it prints</div>
          <div aria-live="polite" style={{ minHeight: 64, padding: '14px 16px', borderRadius: 14, background: '#faf8f3', border: `1px solid ${PX.line}`, fontSize: 22, fontFamily: "'Times New Roman',Georgia,serif", color: '#111', overflowX: 'auto' }} dangerouslySetInnerHTML={{ __html: html || '<span style="color:#9aa4b5;font-size:14px">Nothing yet — pick a piece above.</span>' }} />

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14, flexWrap: 'wrap' }}>
            <button type="button" style={btn('ghost', !draft)} onClick={() => setDraft('')} disabled={!draft}>Clear</button>
            <button type="button" style={btn('ghost')} onClick={onClose}>Cancel</button>
            <button type="button" style={btn('gold', !draft.trim())} onClick={done} disabled={!draft.trim()}>Insert in the question</button>
          </div>
        </div>
      </div>
    </div>
  )
}
