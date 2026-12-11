// FormCollectionModule.jsx — the "Form Collection 2027-28" menu module: two tabs on one page.
//   Forms          — AdmissionFormCollection (forms taken / submitted, roll numbers, admit cards, GPay checks)
//   Entrance Exam  — the full Entrance module (moved here from the Learning Hub, owner 11 Dec 2026)
// The Entrance tab keeps its own permission key 'entrance' (admin, or add/edit/delete rights on it).
import React, { Suspense } from 'react'
import AdmissionFormCollection from './AdmissionFormCollection'

const Entrance = React.lazy(() => import('./Entrance'))
const NAVY = '#0E3266', GOLD = '#F2C14E'

export default function FormCollectionModule({ currentUser, onNavigate, tab = 'forms', onTab, canEntrance, entrancePerms }) {
  const show = tab === 'entrance' && canEntrance ? 'entrance' : 'forms'
  const nav = (to) => { if (to === 'entrance' && canEntrance) onTab?.('entrance'); else if (to === 'formcollection') onTab?.('forms'); else onNavigate?.(to) }
  const tabs = [['forms', '📝 Forms'], ...(canEntrance ? [['entrance', '🏆 Entrance Exam']] : [])]
  return (
    <div>
      {tabs.length > 1 && (
        <div role="tablist" aria-label="Form Collection sections" style={{ display: 'flex', gap: 8, padding: '12px 16px 0', fontFamily: 'Montserrat, system-ui, sans-serif', flexWrap: 'wrap' }}>
          {tabs.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={show === k} onClick={() => onTab?.(k)}
              style={{ padding: '9px 18px', borderRadius: 999, border: `2px solid ${NAVY}`, cursor: 'pointer', fontWeight: 700, fontSize: 14, fontFamily: 'inherit',
                background: show === k ? NAVY : '#fff', color: show === k ? GOLD : NAVY }}>{l}</button>
          ))}
        </div>
      )}
      {show === 'entrance'
        ? <Suspense fallback={<div style={{ padding: 60, textAlign: 'center', color: '#5d6b82' }}>Opening Entrance Exam…</div>}><Entrance currentUser={currentUser} onNavigate={nav} perms={entrancePerms} /></Suspense>
        : <AdmissionFormCollection currentUser={currentUser} onNavigate={nav} />}
    </div>
  )
}
