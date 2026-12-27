// Choose the teachers parents may contact: one per subject and a main contact. Saved for everyone; printed on report cards.
import { useState } from 'react'
import { PX } from './premiumUI'
import { phoneError } from './lib/reportContacts'

// The phone printed for one teacher. Saved when the box is left, not on every key.
function Phone({ person, saved, onSave }) {
  const [text, setText] = useState(saved ?? person.phone ?? ''), bad = phoneError(text)
  return (<>
    <input className="px-input" type="tel" inputMode="tel" value={text} placeholder="Type contact number" aria-label={`Contact number of ${person.name}`} onChange={e => setText(e.target.value)}
      onBlur={() => { const t = text.trim(); if (!bad && t !== String(saved ?? person.phone ?? '').trim()) onSave(t === String(person.phone || '').trim() ? '' : t) }} />
    {bad && <span role="alert" style={{ color: PX.bad, fontWeight: 700 }}>{bad}</span>}
  </>)
}

export default function ReportContacts({ subjects, staff, chosen, onChange, isMobile }) {
  const phones = chosen.phones || {}
  const savePhone = (id, value) => { const next = { ...phones }; if (value) next[id] = value; else delete next[id]; onChange({ ...chosen, phones: next }) }
  const pick = (label, value, set) => {
    const person = staff.find(s => String(s.id) === String(value))
    return (
      <div key={label} style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 800, color: PX.sub, alignContent: 'start' }}>{label}
        <select className="px-input" aria-label={`Teacher for ${label}`} value={value || ''} onChange={e => set(e.target.value)}>
          <option value="">— none —</option>
          {staff.map(s => <option key={s.id} value={s.id}>{s.name}{phones[s.id] || s.phone ? ` · ${phones[s.id] || s.phone}` : ' · no phone saved'}</option>)}
        </select>
        {person && <Phone key={`${person.id}|${phones[person.id] || person.phone || ''}`} person={person} saved={phones[person.id]} onSave={v => savePhone(person.id, v)} />}
      </div>
    )
  }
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
