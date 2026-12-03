// MissionSainikOmrStudio.jsx — the correction studio for one scanned OMR sheet: the page itself (turn it, zoom it, see every ring),
// who the sheet belongs to (GCC number and candidate, with suggestions), the details written on it, and every answer.
// A page that could not be read at all can still be filled in by hand here (the bypass), so one bad scan never blocks the batch.
import { useEffect, useMemo, useRef, useState } from 'react'
import { PX } from './premiumUI'
import { scaleOf, apply } from './lib/omrScan'
import { suggestStudents, searchRoster } from './lib/omrFix'
import { rollFromGcc } from './lib/omrSheet'

const SHOW_W = 1500                                    // pixels across for the picture in the studio
const LETTERS = ['A', 'B', 'C', 'D']
const lab = { display: 'block', fontSize: 12, fontWeight: 700, color: PX.sub, marginBottom: 3 }
const chip = { display: 'inline-block', padding: '2px 9px', borderRadius: 99, fontSize: 12, fontWeight: 700, background: '#fff3d6', color: '#8a5a00', border: '1px solid #f1d98a' }

export default function MissionSainikOmrStudio({ row: r, index, count, cols, total, roster, student, score, attention, busy, isMobile,
  onClose, onPrev, onNext, onNextCheck, onOk, patch, setOne, setAnswers, rotate, retry, manual }) {
  const cv = useRef(null)
  const [zoom, setZoom] = useState(1)
  const [q, setQ] = useState('')
  const st = student(r)
  const hits = useMemo(() => searchRoster(roster, q, 8), [roster, q])
  const sugg = useMemo(() => (r.ok ? suggestStudents(roster, { roll: r.roll, name: r.name }, 5).filter(x => !st || x.s.id !== st.id) : []), [roster, r.ok, r.roll, r.name, st])
  const why = attention(r)

  useEffect(() => { setQ('') }, [r.id])
  // keyboard: Esc closes · Ctrl+Enter = OK, next · Alt+←/→ = previous / next sheet · Alt+N = next to check · Alt+[ / ] = turn left / right
  const keys = useRef({}); keys.current = { onClose, onOk, onPrev, onNext, onNextCheck, rotate, r }
  useEffect(() => {
    const k = e => {
      const h = keys.current, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')
      if (e.key === 'Escape') h.onClose()
      else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && h.r.ok) { e.preventDefault(); h.onOk() }
      else if (e.altKey && !typing && e.key === 'ArrowRight') { e.preventDefault(); h.onNext() }
      else if (e.altKey && !typing && e.key === 'ArrowLeft') { e.preventDefault(); h.onPrev() }
      else if (e.altKey && !typing && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); h.onNextCheck() }
      else if (e.altKey && !typing && h.r.src && e.key === '[') { e.preventDefault(); h.rotate(h.r.id, -1) }
      else if (e.altKey && !typing && h.r.src && e.key === ']') { e.preventDefault(); h.rotate(h.r.id, 1) }
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [])
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o } }, [])

  // the page: drawn from the saved picture (turned as chosen), with a ring round every bubble that was read as marked
  useEffect(() => {
    const c = cv.current; if (!c) return
    let live = true
    const url = r.src ? URL.createObjectURL(r.src) : r.thumb
    if (!url) { c.width = 600; c.height = 160; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 600, 160); g.fillStyle = '#64748b'; g.font = '16px sans-serif'; g.fillText('The picture of this sheet is not kept after a reload.', 20, 80); return undefined }
    const img = new Image()
    img.onload = () => {
      if (!live) return
      const t = r.src ? (((r.turns || 0) % 4) + 4) % 4 : 0, nw = img.naturalWidth, nh = img.naturalHeight, tw = t % 2 ? nh : nw, th = t % 2 ? nw : nh   // the saved picture is the original; it is shown turned
      const w = Math.min(SHOW_W, tw), k = w / tw
      c.width = w; c.height = Math.round(th * k)
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
      g.translate(c.width / 2, c.height / 2); g.rotate(t * Math.PI / 2); g.drawImage(img, -nw * k / 2, -nh * k / 2, nw * k, nh * k); g.setTransform(1, 0, 0, 1, 0, 0)
      if (r.ok && r.T && r.layout) {
        const kk = k, s = scaleOf(r.T) * kk
        for (const b of r.layout.bubbles) {
          let on = false, kind = 'ok'
          if (b.k === 'a') { const a = r.answers[b.q - 1]; on = a === b.v || a === '*'; if (a === '*') kind = 'multi'; else if (r.faint.includes(b.q)) kind = 'faint' }
          else if (b.k === 'r') on = (r.roll || '')[b.c] === b.v
          if (!on) continue
          const [u, v] = apply(r.T, b.x, b.y); g.beginPath(); g.arc(u * kk, v * kk, 2.4 * s, 0, Math.PI * 2); g.lineWidth = 2.5; g.strokeStyle = kind === 'multi' ? '#dc2626' : kind === 'faint' ? '#f59e0b' : '#16a34a'; g.stroke()
        }
      }
      if (r.src) URL.revokeObjectURL(url)
    }
    img.src = url
    return () => { live = false }
  }, [r.id, r.src, r.turns, r.ok, r.T, r.fw, r.answers, r.roll, r.layout, r.faint, r.thumb]) // eslint-disable-line react-hooks/exhaustive-deps

  const pickStudent = s => { const ro = rollFromGcc(s.gcc); patch(r.id, { roll: ro.ok ? ro.roll : r.roll, ...(r.name ? {} : { name: String(s.name || '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) }) }); setQ('') }
  const btn = { type: 'button', className: 'px-hbtn', disabled: !!busy }
  const sc = score(r)

  return (
    <div className="msx-overlay" role="dialog" aria-modal="true" aria-label="OMR correction studio" style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(14,32,63,.6)', display: 'flex', alignItems: 'stretch', justifyContent: 'center', padding: isMobile ? 0 : 14 }}>
      <div style={{ width: '100%', maxWidth: 1400, height: '100%', maxHeight: '100dvh', background: '#fff', borderRadius: isMobile ? 0 : 14, display: 'flex', flexDirection: 'column', overflow: 'hidden', overscrollBehavior: 'contain' }}>
        {/* top bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 12px', borderBottom: `1px solid ${PX.line}`, background: '#f2f5fa' }}>
          <b style={{ color: PX.navy, fontSize: 14 }}>🛠 Correction studio</b>
          <span style={{ fontSize: 12.5, color: PX.sub, fontWeight: 700, maxWidth: isMobile ? 150 : 320, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
          <span style={{ fontSize: 12, color: PX.sub }}>{index + 1} of {count}</span><span title="Ctrl+Enter: OK and next · Alt+← / →: previous / next sheet · Alt+N: next to check · Alt+[ / ]: turn the page" style={{ fontSize: 11, color: PX.sub, border: `1px dashed ${PX.line}`, borderRadius: 6, padding: '1px 6px' }}>⌨ Ctrl+Enter = OK</span>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button {...btn} disabled={index <= 0} onClick={onPrev} aria-label="Previous sheet">‹ Prev</button>
            <button {...btn} disabled={index >= count - 1} onClick={onNext} aria-label="Next sheet">Next ›</button>
            {r.ok && <button type="button" className="px-btn gold" onClick={onOk} title="This sheet is right: mark it checked and go to the next one that needs a look">{r.confirmed ? '✔ Checked' : '✔ OK — next'}</button>}
            <button {...btn} onClick={onNextCheck} title="Jump to the next sheet that needs a look">⏭ Next to check</button>
            <button type="button" className="px-btn gold" onClick={onClose}>Done ✕</button>
          </span>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0,1.1fr) minmax(340px,1fr)', gridTemplateRows: isMobile ? 'auto' : '1fr', overflow: isMobile ? 'auto' : 'hidden' }}>
          {/* the page */}
          <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: isMobile ? '52dvh' : undefined, flex: 'none', borderRight: isMobile ? 'none' : `1px solid ${PX.line}` }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', padding: '6px 10px', borderBottom: `1px solid ${PX.line}` }}>
              <button {...btn} disabled={!!busy || !r.src} onClick={() => rotate(r.id, -1)} title="Turn the page a quarter turn to the left and read it again">⟲ 90°</button>
              <button {...btn} disabled={!!busy || !r.src} onClick={() => rotate(r.id, 1)} title="Turn the page a quarter turn to the right and read it again">⟳ 90°</button>
              <button {...btn} disabled={!!busy || !r.src} onClick={() => rotate(r.id, 2)} title="Turn the page upside down and read it again">↻ 180°</button>
              <span style={{ width: 8 }} />
              <button {...btn} disabled={zoom <= 1} onClick={() => setZoom(z => Math.max(1, z - 0.5))} aria-label="Zoom out">－</button>
              <span style={{ fontSize: 12, fontWeight: 700, minWidth: 38, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
              <button {...btn} disabled={zoom >= 4} onClick={() => setZoom(z => Math.min(4, z + 0.5))} aria-label="Zoom in">＋</button>
              {r.turns ? <span style={{ fontSize: 11.5, color: PX.sub }}>turned {((r.turns % 4) + 4) % 4 * 90}°</span> : null}
              {busy && <span style={{ fontSize: 12, color: PX.sub, fontWeight: 700 }}>⏳ {busy}</span>}
            </div>
            <div style={{ flex: 1, minHeight: 0, overflow: 'auto', background: '#e9edf4', padding: 6, overscrollBehavior: 'contain' }}>
              <canvas ref={cv} style={{ width: `${zoom * 100}%`, display: 'block', background: '#fff', border: `1px solid ${PX.line}` }} />
            </div>
            <div style={{ fontSize: 11.5, color: PX.sub, padding: '4px 10px' }}>Rings: <b style={{ color: '#16a34a' }}>green</b> read, <b style={{ color: '#dc2626' }}>red</b> two bubbles, <b style={{ color: '#d97706' }}>amber</b> faint — look at it.</div>
          </div>
          {/* the details */}
          <div style={{ overflow: 'auto', padding: 12, display: 'grid', gap: 12, alignContent: 'start', overscrollBehavior: 'contain' }}>
            {!r.ok ? (
              <div style={{ border: '1px solid #f5c2bd', background: '#fff5f5', borderRadius: 10, padding: 12 }}>
                <div style={{ fontWeight: 800, color: '#b42318', marginBottom: 4 }}>⚠ This page could not be read automatically</div>
                <div style={{ fontSize: 13, color: '#5c1a14', lineHeight: 1.5, marginBottom: 10 }}>{r.error}</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="px-btn ghost" disabled={!!busy || !r.src} onClick={() => retry(r.id)} title="Read it again with other contrast settings">🔁 Try again (other contrast)</button>
                  <button type="button" className="px-btn gold" disabled={!!busy} onClick={() => manual(r.id)} title="Skip the automatic reading: type the details and answers yourself, with the page beside you">✍ Fill in by hand (bypass)</button>
                </div>
                <div style={{ fontSize: 12, color: PX.sub, marginTop: 8, lineHeight: 1.5 }}>Turning the page with the buttons above reads it again. If it is only a little crooked, try again first; a folded or badly cropped sheet is quickest by hand.</div>
              </div>
            ) : (<>
              {why.length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{why.map(w => <span key={w} style={chip}>⚠ {w}</span>)}</div>}
              {/* who */}
              <div style={{ border: `1px solid ${PX.line}`, borderRadius: 10, padding: 10 }}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <label style={{ ...lab, marginBottom: 0 }}>Roll (last 4 of GCC)
                    <input className="px-input" style={{ width: 90, fontWeight: 800, fontSize: 18, display: 'block', marginTop: 3 }} value={r.roll} inputMode="numeric" onChange={e => patch(r.id, { roll: e.target.value.replace(/[^0-9?]/g, '').slice(0, 4) })} aria-label="Roll number" />
                  </label>
                  <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                    {st
                      ? <div style={{ color: '#0f7a4c', fontWeight: 800, fontSize: 15 }}>✓ {st.name}<div style={{ fontWeight: 600, fontSize: 12.5, color: PX.sub }}>GCC {st.gcc || '—'} · {st.batch || '—'}</div></div>
                      : <div style={{ color: '#8a5a00', fontWeight: 700 }}>No student with this roll<div style={{ fontWeight: 600, fontSize: 12.5 }}>Name on the sheet: {r.name || '—'}</div></div>}
                  </div>
                </div>
                {sugg.length > 0 && <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: PX.sub, marginBottom: 4 }}>{st ? 'Other possible students' : 'Did you mean'}</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{sugg.map(x => <button key={x.s.id} type="button" className="px-hbtn" onClick={() => pickStudent(x.s)} title={`Fits the ${x.why}`}>{x.s.name} · {x.roll}<small style={{ color: PX.sub }}> ({x.why})</small></button>)}</div>
                </div>}
                <div style={{ marginTop: 8, position: 'relative' }}>
                  <label style={lab}>Find the candidate by name or GCC
                    <input className="px-input" style={{ display: 'block', marginTop: 3, width: '100%', boxSizing: 'border-box' }} value={q} onChange={e => setQ(e.target.value)} placeholder="Type a name or GCC number…" aria-label="Find the candidate" />
                  </label>
                  {hits.length > 0 && <div style={{ border: `1px solid ${PX.line}`, borderRadius: 8, marginTop: 4, maxHeight: 200, overflow: 'auto', background: '#fff' }}>
                    {hits.map(s => <button key={s.id} type="button" onClick={() => pickStudent(s)} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', border: 0, borderBottom: `1px solid ${PX.line}`, background: 'none', cursor: 'pointer', fontSize: 13 }}><b>{s.name}</b> <span style={{ color: PX.sub }}>· GCC {s.gcc || '—'} · {s.batch || '—'}</span></button>)}
                  </div>}
                </div>
              </div>
              {/* the sheet's own details */}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <label style={{ ...lab, flex: '1 1 200px' }}>Name written on the sheet
                  <input className="px-input" style={{ display: 'block', marginTop: 3, width: '100%', boxSizing: 'border-box' }} value={r.name || ''} onChange={e => patch(r.id, { name: e.target.value.toUpperCase().replace(/[^A-Z ]/g, '').slice(0, 40) })} />
                </label>
                <label style={{ ...lab, width: 80 }}>Test no.
                  <input className="px-input" style={{ display: 'block', marginTop: 3, width: '100%', boxSizing: 'border-box' }} value={r.test || ''} inputMode="numeric" onChange={e => patch(r.id, { test: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
                </label>
                <label style={{ ...lab, width: 80 }}>Section
                  <input className="px-input" style={{ display: 'block', marginTop: 3, width: '100%', boxSizing: 'border-box' }} value={r.section || ''} onChange={e => patch(r.id, { section: e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2) })} />
                </label>
                {sc && <div style={{ alignSelf: 'flex-end', fontWeight: 900, color: PX.navy, fontSize: 16 }}>{sc.score}<small style={{ fontWeight: 500, color: PX.sub }}> ({sc.right}✓ {sc.wrong}✗)</small></div>}
              </div>
              {/* answers */}
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: PX.sub, marginBottom: 4 }}>Click a bubble to set an answer (the same letter again clears it; ▪ = two bubbles marked)</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: 4, border: `1px solid ${PX.line}`, borderRadius: 8, background: '#fff' }}>
                  {cols.map(c => <div key={c.from} style={{ minWidth: 150 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: PX.navy, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 2 }}>{c.label}</div>
                    {Array.from({ length: c.count }, (_, i) => { const n = c.from + i, a = r.answers[n - 1] || '', weak = (r.faint || []).includes(n)
                      return <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 2, marginBottom: 1, background: weak ? '#fff8e1' : undefined, borderRadius: 4 }}>
                        <span style={{ width: 24, textAlign: 'right', fontSize: 11, color: PX.sub, marginRight: 2 }}>{n}</span>
                        {LETTERS.map(l => <button key={l} type="button" onClick={() => setOne(r.id, n, l)} aria-label={`Question ${n} ${l}`} aria-pressed={a === l} style={{ width: isMobile ? 26 : 20, height: isMobile ? 26 : 20, borderRadius: '50%', border: `1.3px solid ${a === l ? '#111' : '#d89bb8'}`, background: a === l ? '#111' : '#fff', color: a === l ? '#fff' : '#8a5a78', fontSize: 10, fontWeight: 800, cursor: 'pointer', padding: 0 }}>{l}</button>)}
                        <button type="button" onClick={() => setOne(r.id, n, '*')} title="Two bubbles marked" aria-label={`Question ${n} two bubbles`} aria-pressed={a === '*'} style={{ width: isMobile ? 24 : 18, height: isMobile ? 24 : 18, borderRadius: 4, border: `1.3px solid ${a === '*' ? '#dc2626' : '#ddd'}`, background: a === '*' ? '#dc2626' : '#fff', cursor: 'pointer', padding: 0 }} />
                      </div> })}
                  </div>)}
                </div>
                <label style={{ ...lab, marginTop: 8 }}>Or type all {total} answers ( - blank, * two bubbles)
                  <textarea className="px-input" rows={4} style={{ width: '100%', marginTop: 3, fontFamily: 'ui-monospace,Consolas,monospace', letterSpacing: '.06em' }} value={r.answers.map(x => x || '-').join('')} onChange={e => setAnswers(r.id, e.target.value)} />
                </label>
                {(r.faint || []).length > 0 && <div style={{ fontSize: 12.5, color: '#8a5a00', marginTop: 6 }}>Look at question{r.faint.length > 1 ? 's' : ''}: {r.faint.join(', ')}</div>}
              </div>
              {r.manual && <div style={{ fontSize: 12, color: PX.sub }}>This sheet was filled in by hand. <button type="button" className="px-hbtn" disabled={!!busy || !r.src} onClick={() => retry(r.id)}>Read it automatically again</button> (this replaces what you typed).</div>}
            </>)}
          </div>
        </div>
      </div>
    </div>
  )
}
