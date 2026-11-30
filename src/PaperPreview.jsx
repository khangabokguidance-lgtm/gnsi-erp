// PaperPreview.jsx — quick preview of the paper (scaled to fit). Admins open the full paper editor from here.
import { useEffect, useRef, useState } from 'react'
import PaperStudio, { PAPER_W } from './PaperStudio'
export { editorCss, renumber } from './PaperStudio'

export default function PaperPreview({ html, title, isAdmin, restart = false, onClose, onPrint }) {
  const ref = useRef(null), boxRef = useRef(null)
  const [studio, setStudio] = useState(false)
  const [fit, setFit] = useState({ w: PAPER_W, h: 600, k: 1 })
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
          <b style={{ flex: 1, fontSize: 14, minWidth: 160 }}>{title}</b>
          {isAdmin && <button className="px-btn gold" onClick={() => setStudio(true)}>✏️ Open paper editor</button>}
          <button className="px-btn gold" onClick={print}>🖨 Print</button>
          <button className="px-btn ghost" onClick={onClose}>Close</button>
        </div>
        <div ref={boxRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden', background: '#eef1f6', position: 'relative' }}>
          <iframe ref={ref} title="Paper preview" srcDoc={html}
            style={{ border: 0, background: '#eef1f6', width: PAPER_W, height: fit.h / fit.k, transform: `scale(${fit.k})`, transformOrigin: 'top left', position: 'absolute', left: Math.max(0, (fit.w - PAPER_W * fit.k) / 2), top: 0 }} sandbox="allow-same-origin allow-modals" />
        </div>
      </div>
      {studio && <PaperStudio html={html} title={title} restart={restart} onPrint={onPrint} onClose={() => setStudio(false)} />}
    </div>
  )
}
