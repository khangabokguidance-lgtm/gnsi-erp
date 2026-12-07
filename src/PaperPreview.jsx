// PaperPreview.jsx — quick preview of the paper (scaled to fit). Admins open the full paper editor from here.
// Changes saved in the paper editor (online, table paper_edits) show here and in the print, on every device.
import { useEffect, useRef, useState } from 'react'
import PaperStudio, { PAPER_W, withEdits } from './PaperStudio'
import { loadPaperEdit, deletePaperEdit } from './lib/paperEdits'
export { editorCss, renumber } from './PaperStudio'

export default function PaperPreview({ html, title, isAdmin, restart = false, onClose, onPrint }) {
  const ref = useRef(null), boxRef = useRef(null)
  const [studio, setStudio] = useState(false)
  const [fit, setFit] = useState({ w: PAPER_W, h: 600, k: 1 })
  const [edit, setEdit] = useState(undefined)   // the saved edits: undefined while loading, null when there are none
  const key = title || 'paper'
  useEffect(() => { let on = true; loadPaperEdit(key).then(r => { if (on) setEdit(r.rec || null) }); return () => { on = false } }, [key])
  // A saved edit is a snapshot of the paper body from the day it was saved: after questions or the layout change, it can show an old,
  // broken or short paper over the fresh one. So the fresh paper can be shown instead, and an admin can discard the saved edit.
  const [fresh, setFresh] = useState(false)
  const shown = edit?.h && !fresh ? withEdits(html, edit) : html
  const discard = async () => {
    if (!window.confirm('Use the fresh paper for everyone? The old saved edit is removed and the paper is always the one the builder generates now.')) return
    const r = await deletePaperEdit(key); if (r.error) return window.alert('Could not discard: ' + r.error)
    setEdit(null); setFresh(false)
  }
  useEffect(() => {
    const el = boxRef.current; if (!el) return
    const measure = () => { const w = el.clientWidth, h = el.clientHeight; if (w && h) setFit({ w, h, k: Math.min(1, w / PAPER_W) }) }
    measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect()
  }, [])
  const print = () => {
    const d = ref.current?.contentDocument; if (!d) return
    const out = '<!doctype html>\n' + d.documentElement.outerHTML
    if (onPrint) onPrint(out)
    else { const w = window.open('', '_blank'); if (w) { w.document.write(out.replace('</body>', '<script>window.onload=()=>window.print()</script></body>')); w.document.close() } }
  }
  return (
    <div className="msx-overlay" onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(14,32,63,.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <div className="msx-dialog" role="dialog" aria-modal="true" aria-label="Paper preview" onClick={e => e.stopPropagation()} style={{ width: 'min(900px,100%)', height: '90vh', background: '#fff', borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
          <b style={{ flex: 1, fontSize: 14, minWidth: 160 }}>{title}{edit?.h && <span style={{ display: 'block', fontSize: 11.5, fontWeight: 600, color: '#166534' }} title="Saved in the paper editor — everyone sees and prints this version">✏️ Edited version · {edit.saved_by || 'staff'} · {new Date(edit.saved_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>}</b>
          {edit?.h && <button className="px-btn ghost" onClick={() => setFresh(f => !f)} title="The saved edit is an older copy of the paper. Show the paper as the builder makes it now.">{fresh ? '✏️ Show saved edit' : '🔄 Show fresh paper'}</button>}
          {edit?.h && isAdmin && <button className="px-btn ghost" onClick={discard} title="Replace the old saved edit with the fresh paper, for everyone">{fresh ? '💾 Save fresh paper for everyone' : '🗑 Discard saved edit'}</button>}
          {isAdmin && <button className="px-btn gold" onClick={() => setStudio(true)} title={fresh && edit?.h ? 'Opens the fresh paper; saving it replaces the old saved edit for everyone' : undefined}>{fresh && edit?.h ? '✏️ Edit & save fresh paper' : '✏️ Open paper editor'}</button>}
          <button className="px-btn gold" onClick={print}>🖨 Print</button>
          <button className="px-btn ghost" onClick={onClose}>Close</button>
        </div>
        <div ref={boxRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden', background: '#eef1f6', position: 'relative' }}>
          <iframe ref={ref} title="Paper preview" srcDoc={shown}
            style={{ border: 0, background: '#eef1f6', width: PAPER_W, height: fit.h / fit.k, transform: `scale(${fit.k})`, transformOrigin: 'top left', position: 'absolute', left: Math.max(0, (fit.w - PAPER_W * fit.k) / 2), top: 0 }} sandbox="allow-same-origin allow-modals" />
        </div>
      </div>
      {studio && <PaperStudio html={html} title={title} restart={restart} onPrint={onPrint} shared={edit === undefined ? undefined : fresh ? null : edit} onSaved={rec => { setEdit(rec); setFresh(false) }} onClose={() => setStudio(false)} />}
    </div>
  )
}
