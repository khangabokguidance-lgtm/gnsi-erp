// MissionSainikSmartPick.jsx — “Smart filter”: a teacher uploaded more questions than the practice set may hold.
// Only the MOST ACCURATE questions go into the practice set, up to the admin's limit: accuracy = how closely the question matches previous-year questions (PYQs)
// of its subject, plus how complete it is (valid answer, explanation, four options, topic, planned chapter). Nothing is chosen by upload order or by hand.
// The rest go to the Institute Question bank (admin only). The teacher can read the choice and its reasons, then accept or cancel.
import { useMemo, useState } from 'react'
import { PX } from './premiumUI'
import { pickBest } from './lib/pyqMatch'

const BAND = { strong: ['#e6f5ec', '#0f7a4c', 'Strong match'], close: ['#fff6dc', '#8a5a00', 'Close'], none: ['#f1f3f7', '#64748b', 'No PYQ match'] }

export default function MissionSainikSmartPick({ items, max, hasPyq, label, isMobile, onConfirm, onCancel }) {
  const chosen = useMemo(() => pickBest(items, max), [items, max])
  const [view, setView] = useState('set')
  const inSet = useMemo(() => items.filter(x => chosen.has(x.i)).sort((a, b) => b.accuracy - a.accuracy || a.i - b.i), [items, chosen])
  const toBank = useMemo(() => items.filter(x => !chosen.has(x.i)).sort((a, b) => b.accuracy - a.accuracy || a.i - b.i), [items, chosen])
  const list = view === 'set' ? inSet : toBank
  const chip = on => ({ padding: '6px 14px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' })
  const worst = inSet.length ? inSet[inSet.length - 1].accuracy : null, bestOut = toBank.length ? toBank[0].accuracy : null
  return (
    <div role="dialog" aria-modal="true" aria-label="Smart filter" style={{ position: 'fixed', inset: 0, zIndex: 1300, background: 'rgba(14,32,63,.62)', display: 'flex', alignItems: 'stretch', justifyContent: 'center', padding: isMobile ? 0 : 14 }}>
      <div style={{ width: '100%', maxWidth: 980, background: '#fff', borderRadius: isMobile ? 0 : 14, display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '100dvh', height: '100%' }}>
        <div style={{ padding: '12px 16px', borderBottom: `1px solid ${PX.line}`, background: '#f2f5fa' }}>
          <b style={{ color: PX.navy, fontSize: 15 }}>✨ Smart filter · {label}</b>
          <div style={{ fontSize: 13, color: '#26354f', marginTop: 4, lineHeight: 1.5 }}>You added <b>{items.length}</b> questions; this practice set takes at most <b>{max}</b> more (the admin's limit). Only the <b>most accurate</b> {max} go into the set{hasPyq ? ' — the ones that match previous-year questions of their subject best and are the most complete' : ' — the PYQ list could not be loaded, so completeness decides'}. The rest are saved to the <b>Institute Question bank</b>, which only admins can see.</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8, fontSize: 13.5 }}>
            <span style={{ padding: '4px 12px', borderRadius: 99, background: '#e6f5ec', color: '#0f7a4c', fontWeight: 800 }}>To the practice set: {inSet.length}{worst != null ? ` · accuracy ${worst}%–${inSet[0].accuracy}%` : ''}</span>
            <span style={{ padding: '4px 12px', borderRadius: 99, background: '#eef1f6', color: PX.navy, fontWeight: 800 }}>To the Institute bank: {toBank.length}{bestOut != null ? ` · best ${bestOut}%` : ''}</span>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', padding: '8px 16px', borderBottom: `1px solid ${PX.line}` }}>
          <button type="button" style={chip(view === 'set')} onClick={() => setView('set')}>Practice set {inSet.length}</button>
          <button type="button" style={chip(view === 'bank')} onClick={() => setView('bank')}>Institute bank {toBank.length}</button>
          <span style={{ marginLeft: 'auto', fontSize: 11.5, color: PX.sub }}>Accuracy = 80 % PYQ match + up to 20 points for a complete question</span>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 16px', overscrollBehavior: 'contain' }}>
          {!list.length && <div style={{ padding: 16, color: PX.sub }}>Nothing here.</div>}
          {list.map(x => {
            const b = BAND[x.band]
            return (
              <div key={x.i} style={{ padding: '8px 0', borderBottom: `1px solid ${PX.line}` }}>
                <div style={{ fontSize: 13.5, color: '#14284a', lineHeight: 1.45 }}><b>{x.i + 1}.</b> {String(x.q.question).slice(0, 220)}{String(x.q.question).length > 220 ? '…' : ''}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, fontWeight: 900, padding: '1px 9px', borderRadius: 99, background: view === 'set' ? '#e6f5ec' : '#eef1f6', color: view === 'set' ? '#0f7a4c' : PX.navy }}>Accuracy {x.accuracy}%</span>
                  {hasPyq && <span style={{ fontSize: 11.5, fontWeight: 800, padding: '1px 9px', borderRadius: 99, background: b[0], color: b[1] }}>{b[2]} · {x.score}%</span>}
                  <span style={{ fontSize: 11.5, color: x.why.length ? '#b45309' : PX.sub }}>complete {x.quality}/20{x.why.length ? ` — ${x.why.join(', ')}` : ''}</span>
                  {hasPyq && x.ref && <span style={{ fontSize: 11.5, color: PX.sub }}>like PYQ {x.ref}</span>}
                </div>
              </div>)
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap', padding: '10px 16px', borderTop: `1px solid ${PX.line}`, background: '#f7f9fc' }}>
          <button type="button" className="px-hbtn" onClick={onCancel}>Cancel — upload nothing</button>
          <button type="button" className="px-btn gold" onClick={() => onConfirm(chosen)}>Upload the best {inSet.length} to the practice set{toBank.length ? ` · ${toBank.length} to the Institute bank` : ''}</button>
        </div>
      </div>
    </div>
  )
}
