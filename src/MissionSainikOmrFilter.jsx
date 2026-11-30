// MissionSainikOmrFilter.jsx — the advanced filter of the OMR tab: filter the scanned sheets and the checked results by the details on the sheet
// (name, roll number, test number, section), the batch, how the sheet was read and how it scored. What is shown is what gets printed / saved.
import { useState } from 'react'
import { PX } from './premiumUI'
import { emptyFilter, activeParts } from './lib/omrFilter'

export default function MissionSainikOmrFilter({ groups = ['A', 'B', 'C', 'D', 'E'], groupWord = 'Sainik', value, onChange, batches = [], sections = [], testNo, shown, total, isMobile }) {
  const [open, setOpen] = useState(false)
  const parts = activeParts(value, { testNo }), on = parts.length > 0
  const set = patch => onChange({ ...value, ...patch })
  const lab = { fontSize: 11.5, fontWeight: 700, color: PX.sub, display: 'block' }
  const inp = { width: '100%', marginTop: 3 }
  const chip = (k, text) => <button key={k} type="button" title="Remove this filter" onClick={() => onChange({ ...value, ...(k === 'roll' ? { rollFrom: '', rollTo: '' } : k === 'score' ? { scoreMin: '', scoreMax: '' } : k === 'pct' ? { pctMin: '', pctMax: '' } : k === 'subject' ? { subject: '', subjectMax: '' } : k === 'double' ? { doubleMin: '' } : k === 'blank' ? { blankMin: '' } : { [k]: k === 'review' || k === 'flipped' ? false : '' }) })}
    style={{ border: `1px solid ${PX.gold || '#c8962a'}`, background: '#fff8e6', color: '#7a5a00', borderRadius: 99, padding: '3px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{text} ✕</button>
  return (
    <div style={{ border: `1px solid ${on ? PX.gold || '#c8962a' : PX.line}`, borderRadius: 12, background: on ? '#fffdf5' : '#fbfcfe', padding: '10px 12px' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="px-input" style={{ flex: '1 1 220px', maxWidth: 340 }} type="search" placeholder="🔍 Name, roll number or batch…" value={value.q} onChange={e => set({ q: e.target.value })} aria-label="Search the sheets" />
        <button type="button" className="px-hbtn" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? '▾' : '▸'} Advanced filter</button>
        <span style={{ fontSize: 13, fontWeight: 800, color: on ? '#7a5a00' : PX.sub }}>{on ? `Showing ${shown} of ${total}` : `${total} sheet${total === 1 ? '' : 's'}`}</span>
        {on && <button type="button" className="px-hbtn" onClick={() => onChange(emptyFilter())}>Clear all</button>}
      </div>
      {on && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>{parts.map(p => chip(p.k, p.text))}</div>}
      {open && <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, minmax(0, 1fr))', gap: 10, marginTop: 10 }}>
        <div style={{ gridColumn: isMobile ? 'span 2' : 'span 1' }}><span style={lab}>Roll number</span><div style={{ display: 'flex', gap: 4, marginTop: 3 }}><input className="px-input" inputMode="numeric" placeholder="from" value={value.rollFrom} onChange={e => set({ rollFrom: e.target.value.replace(/\D/g, '') })} aria-label="Roll number from" /><input className="px-input" inputMode="numeric" placeholder="to" value={value.rollTo} onChange={e => set({ rollTo: e.target.value.replace(/\D/g, '') })} aria-label="Roll number to" /></div></div>
        <label style={lab}>Section on the sheet<select className="px-input" style={inp} value={value.section} onChange={e => set({ section: e.target.value })}><option value="">Any</option>{groups.map(x => <option key={x} value={x}>{groupWord.replace(/ section$/i, '')} {x}</option>)}<option value="none">Not marked</option></select></label>
        <label style={lab}>Test number on the sheet<select className="px-input" style={inp} value={value.test} onChange={e => set({ test: e.target.value })}><option value="">Any</option><option value="this">This test only</option><option value="other">A different test</option><option value="none">Not marked</option></select></label>
        <label style={lab}>Batch<select className="px-input" style={inp} value={value.batch} onChange={e => set({ batch: e.target.value })}><option value="">Any</option>{batches.map(b => <option key={b} value={b}>{b}</option>)}</select></label>
        <label style={lab}>Student record<select className="px-input" style={inp} value={value.match} onChange={e => set({ match: e.target.value })}><option value="">Any</option><option value="matched">Matched to a student</option><option value="unmatched">Not matched</option></select></label>
        <div><span style={lab}>Marks</span><div style={{ display: 'flex', gap: 4, marginTop: 3 }}><input className="px-input" inputMode="decimal" placeholder="min" value={value.scoreMin} onChange={e => set({ scoreMin: e.target.value })} aria-label="Minimum marks" /><input className="px-input" inputMode="decimal" placeholder="max" value={value.scoreMax} onChange={e => set({ scoreMax: e.target.value })} aria-label="Maximum marks" /></div></div>
        <div><span style={lab}>Percentage</span><div style={{ display: 'flex', gap: 4, marginTop: 3 }}><input className="px-input" inputMode="decimal" placeholder="from %" value={value.pctMin} onChange={e => set({ pctMin: e.target.value })} aria-label="Percentage from" /><input className="px-input" inputMode="decimal" placeholder="to %" value={value.pctMax} onChange={e => set({ pctMax: e.target.value })} aria-label="Percentage to" /></div></div>
        <div><span style={lab}>Weak in a subject</span><div style={{ display: 'flex', gap: 4, marginTop: 3 }}><select className="px-input" value={value.subject} onChange={e => set({ subject: e.target.value })} aria-label="Subject"><option value="">Subject…</option>{sections.map(s => <option key={s}>{s}</option>)}</select><input className="px-input" style={{ width: 80 }} inputMode="decimal" placeholder="≤ %" value={value.subjectMax} onChange={e => set({ subjectMax: e.target.value })} aria-label="At most this percentage" /></div></div>
        <label style={lab}>Double marks (at least)<input className="px-input" style={inp} inputMode="numeric" placeholder="e.g. 1" value={value.doubleMin} onChange={e => set({ doubleMin: e.target.value.replace(/\D/g, '') })} /></label>
        <label style={lab}>Blank answers (at least)<input className="px-input" style={inp} inputMode="numeric" placeholder="e.g. 10" value={value.blankMin} onChange={e => set({ blankMin: e.target.value.replace(/\D/g, '') })} /></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'flex-end', fontSize: 13, fontWeight: 700, gridColumn: isMobile ? 'span 2' : 'span 2' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={value.review} onChange={e => set({ review: e.target.checked })} /> Needs a look (not matched, double or faint marks)</label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={value.flipped} onChange={e => set({ flipped: e.target.checked })} /> Scanned upside down</label>
        </div>
      </div>}
    </div>
  )
}
