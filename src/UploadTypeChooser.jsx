// UploadTypeChooser.jsx — the teacher picks what to upload and the matching form opens. Used by Mission Sainik and Mission Foundation.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { PX, PremiumStyles } from './premiumUI'
import { UPLOAD_TYPES, UPLOAD_GROUPS } from './lib/uploadTypes'

// Line icons (24px grid, 1.8 stroke) in the style of MissionSainikIcons, one per upload type.
const ICONS = {
  normal: 'M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M9 15h7M9 19h4',
  passage: 'M3 5.5C5.5 4 9 4 12 6c3-2 6.5-2 9-.5V19c-2.5-1.5-6-1.5-9 .5-3-2-6.5-2-9-.5zM12 6v13.5',
  blank: 'M3 8h18v8H3zM8 10.5v3M6.5 10.5h3M6.5 13.5h3',
  truefalse: 'M4 4h16v16H4zM8 12l2.5 2.5L16 9',
  figure: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5a1.5 1.5 0 1 0 0-.01',
  nonverbal: 'M3 9l3-5 3 5zM10 4h5v5h-5zM18.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM3 20h18M3 15h18',
  venn: 'M9 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM15 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12z',
  chart: 'M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6',
  statement: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  match: 'M5 6h.01M5 12h.01M5 18h.01M19 6h.01M19 12h.01M19 18h.01M7 6l10 6M7 12l10 6M7 18l10-12',
  assertion: 'M12 3v18M7 21h10M5 7h14M5 7l-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z',
  oddone: 'M6 8a2 2 0 1 0 0-.01M12 8a2 2 0 1 0 0-.01M6 16a2 2 0 1 0 0-.01M15 13h6v6h-6z',
  synonym: 'M5 9h14M5 15h14',
  antonym: 'M7 7l-4 4 4 4M3 11h12M17 9l4 4-4 4M21 13H9',
  paste: 'M9 4h6v3H9zM7 5.5H5v15h14v-15h-2M9 12h6M9 16h6',
}
const Glyph = ({ name }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>)

const CSS = `
.utc{margin:0 0 14px}
.utc-hd{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:0 0 10px}
.utc-hd b{font-size:15px;font-weight:800;color:${PX.navy};letter-spacing:-.01em}
.utc-hd span{font-size:12px;color:${PX.sub}}
.utc-grp{margin:0 0 10px}
.utc-grp>h4{margin:0 0 6px;font-size:10.5px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:${PX.faint}}
.utc-grid{display:grid;gap:8px}
.utc-grid{grid-template-columns:repeat(auto-fill,minmax(205px,1fr))}
@media (min-width:1000px){.utc-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
.utc-card{all:unset;box-sizing:border-box;position:relative;display:flex;align-items:flex-start;gap:11px;padding:11px 12px;border-radius:12px;border:1px solid #dfe5ef;background:#fff;cursor:pointer;font-family:inherit;transition:border-color .15s,box-shadow .15s,background .15s}
.utc-card:hover{border-color:#9fb4d6;box-shadow:0 6px 16px -12px rgba(19,42,79,.55)}
.utc-card:focus-visible{outline:3px solid #f2c94c;outline-offset:2px}
.utc-ic{flex:none;width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:#eef2f9;color:${PX.navy};transition:background .15s,color .15s}
.utc-tx{min-width:0;display:flex;flex-direction:column;gap:2px;padding-right:14px}
.utc-tx b{font-size:13.5px;font-weight:700;color:${PX.ink};line-height:1.25}
.utc-tx small{font-size:12px;color:${PX.sub};line-height:1.35}
.utc-ok{position:absolute;top:8px;right:8px;width:18px;height:18px;border-radius:50%;background:${PX.navy};color:#fff;display:none;align-items:center;justify-content:center}
.utc-card[aria-pressed=true]{border-color:${PX.navy};background:#f3f6fc;box-shadow:0 0 0 3px rgba(19,42,79,.1)}
.utc-card[aria-pressed=true] .utc-ic{background:${PX.navy};color:#fff}
.utc-card[aria-pressed=true] .utc-ok{display:flex}
@media (max-width:640px){
  .utc-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
  .utc-card{align-items:center;gap:9px;padding:9px 10px;min-height:52px}
  .utc-ic{width:32px;height:32px;border-radius:9px}
  .utc-tx{padding-right:10px}.utc-tx b{font-size:13px}.utc-tx small{display:none}
  .utc-ok{top:50%;right:7px;margin-top:-9px}
  .utc-hd span{display:none}
}`

export default function UploadTypeChooser({ picked, onPick, id }) {
  return (
    <div id={id} className="utc" role="group" aria-label="What do you want to upload?">
      <style>{CSS}</style>
      <div className="utc-hd"><b>What do you want to upload?</b><span>Pick a type and its question card opens below.</span></div>
      {UPLOAD_GROUPS.map(g => (
        <div key={g.key} className="utc-grp">
          <h4>{g.label}</h4>
          <div className="utc-grid">
            {UPLOAD_TYPES.filter(t => t.group === g.key).map(t => (
              <button key={t.key} type="button" className="utc-card" aria-pressed={picked === t.key} onClick={() => onPick(t.key)}>
                <span className="utc-ic"><Glyph name={t.icon} /></span>
                <span className="utc-tx"><b>{t.label}</b><small>{t.hint}</small></span>
                <span className="utc-ok" aria-hidden="true"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
              </button>))}
          </div>
        </div>))}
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
