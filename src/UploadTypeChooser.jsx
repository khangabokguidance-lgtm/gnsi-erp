// UploadTypeChooser.jsx — the teacher picks what to upload and the matching form opens. Used by Mission Sainik and Mission Foundation.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { PX, PremiumStyles } from './premiumUI'
import { UPLOAD_TYPES } from './lib/uploadTypes'

export default function UploadTypeChooser({ picked, onPick, id }) {
  return (
    <div id={id} role="group" aria-label="What do you want to upload?" style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 13.5, fontWeight: 800, color: PX.ink, marginBottom: 6 }}>What do you want to upload?</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8 }}>
        {UPLOAD_TYPES.map(t => (
          <button key={t.key} type="button" aria-pressed={picked === t.key} onClick={() => onPick(t.key)}
            style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 12, border: `1.5px solid ${picked === t.key ? PX.navy : PX.line}`, background: picked === t.key ? '#e4ebf6' : '#fff', cursor: 'pointer', fontFamily: 'inherit' }}>
            <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: PX.ink }}>{t.icon} {t.label}</span>
            <span style={{ display: 'block', fontSize: 11.5, color: PX.sub, marginTop: 2 }}>{t.hint}</span>
          </button>))}
      </div>
    </div>
  )
}

// Opens by itself when a teacher enters the builder: choose the section, then the type, and that form opens.
export function UploadStartDialog({ sections, initial, onPick, onClose }) {
  const [chosen, setChosen] = useState(initial)
  const section = sections.includes(chosen) ? chosen : sections.includes(initial) ? initial : sections[0]
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  const pick = type => {
    onPick(section, type)
    setTimeout(() => document.getElementById('upload-types')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250)
  }
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(14,32,63,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 12 }}>
      <PremiumStyles />
      <div role="dialog" aria-modal="true" aria-label="Add questions" className="px-root" style={{ width: 'min(760px,100%)', minHeight: 0, maxHeight: '92vh', overflow: 'auto', background: '#fff', borderRadius: 18, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <b style={{ flex: 1, fontSize: 18, color: PX.navy }}>Add questions</b>
          <button type="button" className="px-btn ghost" onClick={onClose} autoFocus>Not now</button>
        </div>
        {sections.length > 1 && (
          <div role="group" aria-label="Section" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
            {sections.map(s => <button key={s} type="button" aria-pressed={s === section} className={'px-btn ' + (s === section ? 'gold' : 'ghost')} onClick={() => setChosen(s)}>{s}</button>)}
          </div>)}
        {sections.length === 1 && <div style={{ fontSize: 13, color: PX.sub, marginBottom: 10 }}>Section: <b>{section}</b></div>}
        <UploadTypeChooser onPick={pick} />
      </div>
    </div>, document.body)
}
