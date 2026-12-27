// Choose the teachers parents may contact: one per subject and a main contact. Saved for everyone; printed on report cards.
import { PX } from './premiumUI'

export default function ReportContacts({ subjects, staff, chosen, onChange, isMobile }) {
  const pick = (label, value, set) => (
    <label key={label} style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 800, color: PX.sub }}>{label}
      <select className="px-input" value={value || ''} onChange={e => set(e.target.value)}>
        <option value="">— none —</option>
        {staff.map(s => <option key={s.id} value={s.id}>{s.name}{s.phone ? ` · ${s.phone}` : ' · no phone saved'}</option>)}
      </select>
    </label>
  )
  return (
    <details style={{ marginTop: 12 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 800, color: PX.navy, fontSize: 13.5 }}>👩‍🏫 Teachers to contact (printed on report cards)</summary>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: 10, marginTop: 10 }}>
        {pick('Main contact', chosen.main, v => onChange({ ...chosen, main: v }))}
        {subjects.map(l => pick(l, chosen.subjects[l], v => onChange({ ...chosen, subjects: { ...chosen.subjects, [l]: v } })))}
      </div>
      <p style={{ color: PX.sub, fontSize: 12, margin: '8px 0 0' }}>The chosen teacher’s name and phone number are printed for parents. Choose only numbers that may be shared.</p>
    </details>
  )
}
