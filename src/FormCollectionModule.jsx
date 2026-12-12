// FormCollectionModule.jsx — the "Form Collection 2027-28" menu module: two tabs on one page.
//   Forms          — AdmissionFormCollection (forms taken / submitted, roll numbers, admit cards, GPay checks)
//   Entrance Exam  — the full Entrance module (moved here from the Learning Hub, owner 11 Dec 2026)
// The Entrance tab keeps its own permission key 'entrance' (admin, or add/edit/delete rights on it).
import React, { Suspense } from 'react'
import AdmissionFormCollection from './AdmissionFormCollection'
import { PX } from './premiumUI'

const Entrance = React.lazy(() => import('./Entrance'))

export default function FormCollectionModule({ currentUser, onNavigate, tab = 'forms', onTab, canEntrance, entrancePerms }) {
  const show = tab === 'entrance' && canEntrance ? 'entrance' : 'forms'
  const nav = (to) => { if (to === 'entrance' && canEntrance) onTab?.('entrance'); else if (to === 'formcollection') onTab?.('forms'); else onNavigate?.(to) }
  const tabs = [['forms', '📝 Forms', 'Taken · submitted · roll no. · admit card'], ...(canEntrance ? [['entrance', '🏆 Entrance Exam', 'Paper · hall tickets · exam day · results'] ] : [])]
  return (
    <div>
      {tabs.length > 1 && (
        <div style={{ background: PX.cream, padding: '16px 24px 0', fontFamily: PX.sans }}>
          <div role="tablist" aria-label="Form Collection sections" style={{ maxWidth: 1152, margin: '0 auto', display: 'flex', gap: 4, padding: 5, background: '#fff', border: `1px solid ${PX.line}`, borderRadius: 16, boxShadow: '0 8px 24px -20px rgba(19,42,79,.5)' }}>
            {tabs.map(([k, l, d]) => {
              const on = show === k
              return (
                <button key={k} type="button" role="tab" aria-selected={on} onClick={() => onTab?.(k)}
                  style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, padding: '10px 12px', border: 0, borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit',
                    background: on ? `linear-gradient(180deg, ${PX.navy2}, ${PX.navy})` : 'transparent', color: on ? '#fff' : PX.sub, boxShadow: on ? '0 8px 18px -8px rgba(19,42,79,.7)' : 'none', transition: 'background .15s' }}>
                  <span style={{ fontWeight: 800, fontSize: 14.5 }}>{l}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: on ? PX.goldLt : PX.faint }}>{d}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}
      {show === 'entrance'
        ? <Suspense fallback={<div style={{ padding: 60, textAlign: 'center', color: '#5d6b82' }}>Opening Entrance Exam…</div>}><Entrance currentUser={currentUser} onNavigate={nav} perms={entrancePerms} /></Suspense>
        : <AdmissionFormCollection currentUser={currentUser} onNavigate={nav} />}
    </div>
  )
}
