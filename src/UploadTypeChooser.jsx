// UploadTypeChooser.jsx — the teacher picks what to upload and the matching form opens. Used by Mission Sainik and Mission Foundation.
import { PX } from './premiumUI'
import { UPLOAD_TYPES } from './lib/uploadTypes'

export default function UploadTypeChooser({ picked, onPick }) {
  return (
    <div role="group" aria-label="What do you want to upload?" style={{ marginBottom: 12 }}>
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
