// MissionSainikSmartPick.jsx — “Smart filter”: a teacher uploaded more questions than the practice set may hold.
// The questions are ranked by how closely they match previous-year questions (PYQs); the best ones, up to the admin's limit, go to the practice set,
// the rest go to the Institute Question bank (admin only). The teacher can look at the list and change the choice.
import { useMemo, useState } from 'react'
import { PX } from './premiumUI'
import { pickBest, pickFirst } from './lib/pyqMatch'

const BAND = { strong: ['#e6f5ec', '#0f7a4c', 'Strong'], close: ['#fff6dc', '#8a5a00', 'Close'], none: ['#f1f3f7', '#64748b', 'No match'] }

export default function MissionSainikSmartPick({ items, max, hasPyq, label, isMobile, onConfirm, onCancel }) {
  const [sel, setSel] = useState(() => pickBest(items, max))
  const [show, setShow] = useState('all')
  const counts = useMemo(() => ({ all: items.length, strong: items.filter(x => x.band === 'strong').length, close: items.filter(x => x.band === 'close').length, none: items.filter(x => x.band === 'none').length }), [items])
  const shown = useMemo(() => (show === 'all' ? items : items.filter(x => x.band === show)), [items, show])
  const toggle = i => setSel(s => { const n = new Set(s); if (n.has(i)) n.delete(i); else if (n.size < max) n.add(i); return n })
  const chip = on => ({ padding: '5px 12px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' })
  return (
    <div role="dialog" aria-modal="true" aria-label="Smart filter" style={{ position: 'fixed', inset: 0, zIndex: 1300, background: 'rgba(14,32,63,.62)', display: 'flex', alignItems: 'stretch', justifyContent: 'center', padding: isMobile ? 0 : 14 }}>
      <div style={{ width: '100%', maxWidth: 980, background: '#fff', borderRadius: isMobile ? 0 : 14, display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '100dvh', height: '100%' }}>
        <div style={{ padding: '12px 16px', borderBottom: `1px solid ${PX.line}`, background: '#f2f5fa' }}>
          <b style={{ color: PX.navy, fontSize: 15 }}>✨ Smart filter · {label}</b>
          <div style={{ fontSize: 13, color: '#26354f', marginTop: 4, lineHeight: 1.5 }}>You added <b>{items.length}</b> questions. This practice set takes at most <b>{max}</b> more (the limit the admin set). {hasPyq ? 'The ones that match previous-year questions best are chosen for the set;' : 'The PYQ list could not be loaded, so the first ones in your order are chosen;'} the rest are saved to the <b>Institute Question bank</b>, which only admins can see.</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8, fontSize: 13.5 }}>
            <span style={{ padding: '4px 12px', borderRadius: 99, background: '#e6f5ec', color: '#0f7a4c', fontWeight: 800 }}>To the practice set: {sel.size} of {max}</span>
            <span style={{ padding: '4px 12px', borderRadius: 99, background: '#eef1f6', color: PX.navy, fontWeight: 800 }}>To the Institute bank: {items.length - sel.size}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', padding: '8px 16px', borderBottom: `1px solid ${PX.line}` }}>
          {hasPyq && [['all', 'All'], ['strong', 'Strong match'], ['close', 'Close'], ['none', 'No PYQ match']].map(([k, l]) => <button key={k} type="button" style={chip(show === k)} onClick={() => setShow(k)}>{l} {counts[k]}</button>)}
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {hasPyq && <button type="button" className="px-hbtn" onClick={() => setSel(pickBest(items, max))}>Best matches</button>}
            <button type="button" className="px-hbtn" onClick={() => setSel(pickFirst(items, max))}>First {max} in my order</button>
            <button type="button" className="px-hbtn" onClick={() => setSel(new Set())}>None</button>
          </span>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 16px', overscrollBehavior: 'contain' }}>
          {shown.map(x => {
            const on = sel.has(x.i), b = BAND[x.band], full = !on && sel.size >= max
            return (
              <label key={x.i} style={{ display: 'grid', gridTemplateColumns: '24px 1fr', gap: 8, padding: '8px 0', borderBottom: `1px solid ${PX.line}`, alignItems: 'start', opacity: full ? .6 : 1, cursor: full ? 'not-allowed' : 'pointer' }}>
                <input type="checkbox" checked={on} disabled={full} onChange={() => toggle(x.i)} aria-label={`Question ${x.i + 1}`} style={{ marginTop: 3 }} />
                <span>
                  <span style={{ fontSize: 13.5, color: '#14284a', lineHeight: 1.45 }}><b>{x.i + 1}.</b> {String(x.q.question).slice(0, 220)}{String(x.q.question).length > 220 ? '…' : ''}</span>
                  {hasPyq && <span style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 11.5, fontWeight: 800, padding: '1px 9px', borderRadius: 99, background: b[0], color: b[1] }}>{b[2]} · {x.score}%</span>
                    <span style={{ width: 90, height: 6, borderRadius: 99, background: '#e9edf4', overflow: 'hidden' }}><span style={{ display: 'block', width: `${x.score}%`, height: '100%', background: b[1] }} /></span>
                    {x.ref && <span style={{ fontSize: 11.5, color: PX.sub }}>like PYQ {x.ref}</span>}
                  </span>}
                </span>
              </label>)
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', padding: '10px 16px', borderTop: `1px solid ${PX.line}`, background: '#f7f9fc' }}>
          <button type="button" className="px-hbtn" onClick={onCancel}>Cancel — upload nothing</button>
          <button type="button" className="px-btn gold" onClick={() => onConfirm(sel)}>Upload {sel.size} to the practice set{items.length - sel.size ? ` · ${items.length - sel.size} to the Institute bank` : ''}</button>
        </div>
      </div>
    </div>
  )
}
