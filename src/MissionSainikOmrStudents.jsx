// MissionSainikOmrStudents.jsx — OMR sheets pre-printed for each student: roll number from the GCC number, the name written in the boxes
// and the matching bubbles darkened (plus the Sainik section if chosen). One page per student, ready to hand out.
import { useMemo, useState } from 'react'
import { PX } from './premiumUI'
import { useSainikRoster } from './useSainikRoster'
import { filterRoster, rosterCounts } from './lib/missionSainikStudents'
import { rollFromGcc, nameForBoxes } from './lib/omrSheet'

export default function MissionSainikOmrStudents({ onPrint, isMobile }) {
  const [open, setOpen] = useState(false)
  if (!open) return <button type="button" className="px-hbtn" onClick={() => setOpen(true)} title="One OMR sheet per student with the roll number (from the GCC number) and name already filled in">🪪 OMR per student</button>
  return <Loaded onPrint={onPrint} onClose={() => setOpen(false)} isMobile={isMobile} />
}

function Loaded(props) { const roster = useSainikRoster({ photos: false }); return <OmrStudentsPanel {...props} roster={roster} /> }

export function OmrStudentsPanel({ onPrint, onClose, isMobile, placeOf = null, roster, groups = ['A', 'B', 'C', 'D', 'E'], groupWord = 'Sainik section', autoGroup = null, simple = false }) {
  const [view, setView] = useState(simple ? 'all' : 'sainik'), [batchKey, setBatchKey] = useState(''), [q, setQ] = useState('')
  const [skip, setSkip] = useState(() => new Set())              // students taken off the list
  const [section, setSection] = useState(autoGroup ? '__auto' : ''), [noGcc, setNoGcc] = useState(true), [sort, setSort] = useState('name'), [withSeat, setWithSeat] = useState(true)
  const seated = id => (placeOf ? placeOf(id) : null)
  const counts = useMemo(() => rosterCounts(roster || [], view), [roster, view])
  const list = useMemo(() => {
    const base = filterRoster(roster || [], { view, batchKey, q })
    if (sort === 'seat') return [...base].sort((a, b) => { const x = seated(a.id), y = seated(b.id); if (!x !== !y) return x ? -1 : 1; return !x ? a.name.localeCompare(b.name) : x.room.localeCompare(y.room, undefined, { numeric: true }) || String(x.seat).localeCompare(String(y.seat), undefined, { numeric: true }) })
    return [...base].sort((a, b) => (sort === 'gcc' ? String(a.gcc).localeCompare(String(b.gcc), undefined, { numeric: true }) : a.name.localeCompare(b.name)))
  }, [roster, view, batchKey, q, sort, placeOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const picked = list.filter(s => !skip.has(String(s.id)) && (!noGcc || rollFromGcc(s.gcc).ok))
  const noRoll = list.filter(s => !rollFromGcc(s.gcc).ok).length
  const cut = list.filter(s => rollFromGcc(s.gcc).cut).length
  const toggle = id => setSkip(set => { const n = new Set(set); n.has(String(id)) ? n.delete(String(id)) : n.add(String(id)); return n })
  const chip = on => ({ padding: '5px 12px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' })

  return (
    <div style={{ flexBasis: '100%', marginTop: 4, border: `1px solid ${PX.line}`, borderRadius: 14, padding: 14, background: '#fbfcfe' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <b style={{ color: PX.navy, fontSize: 14.5 }}>🪪 OMR sheets with each student’s roll number and name</b>
        {onClose && <button type="button" className="px-hbtn" style={{ marginLeft: 'auto' }} onClick={onClose}>Close</button>}
      </div>
      <div style={{ fontSize: 12.5, color: PX.sub, marginBottom: 10 }}>Roll number = the GCC number (4 digits, e.g. 809 → 0809). The name is written in the boxes and its bubbles are darkened, so students only mark their answers.</div>
      {roster === null ? <div style={{ padding: 12, color: PX.sub }}>Loading students…</div> : (<>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {!simple && [['sainik', 'Sainik'], ['combined', 'Combined'], ['all', 'All']].map(([k, l]) => <button key={k} type="button" style={chip(view === k)} onClick={() => { setView(k); setBatchKey('') }}>{l}</button>)}
          {!simple && <span style={{ width: 8 }} />}
          <button type="button" style={chip(!batchKey)} onClick={() => setBatchKey('')}>Every batch</button>
          {counts.batches.map(b => <button key={b.key} type="button" style={chip(batchKey === b.key)} onClick={() => setBatchKey(b.key)}>{b.label} · {b.n}</button>)}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8, fontSize: 13 }}>
          <input className="px-input" style={{ width: isMobile ? '100%' : 220 }} type="search" placeholder="🔍 Name or GCC…" value={q} onChange={e => setQ(e.target.value)} aria-label="Find a student" />
          <label style={{ fontWeight: 700, color: PX.sub }}>{groupWord} <select className="px-input" style={{ width: autoGroup ? 130 : 90 }} value={section} onChange={e => setSection(e.target.value)}>{autoGroup && <option value="__auto">each student’s own</option>}<option value="">leave blank</option>{groups.map(x => <option key={x}>{x}</option>)}</select></label>
          <label style={{ fontWeight: 700, color: PX.sub }}>Order <select className="px-input" style={{ width: 100 }} value={sort} onChange={e => setSort(e.target.value)}><option value="name">Name</option><option value="gcc">GCC no.</option>{placeOf && <option value="seat">Room &amp; seat</option>}</select></label>
          {placeOf && <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}><input type="checkbox" checked={withSeat} onChange={e => setWithSeat(e.target.checked)} /> Print room &amp; seat</label>}
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }}><input type="checkbox" checked={noGcc} onChange={e => setNoGcc(e.target.checked)} /> Skip students with no GCC number</label>
        </div>
        {(noRoll > 0 || cut > 0) && <div style={{ fontSize: 12.5, color: '#8a5a00', background: '#fff6dc', borderRadius: 8, padding: '6px 10px', marginBottom: 8 }}>
          {noRoll > 0 && <>⚠ {noRoll} student{noRoll > 1 ? 's have' : ' has'} no GCC number{noGcc ? ' and will be skipped' : ' — the roll number is left blank'}. </>}
          {cut > 0 && <>⚠ {cut} GCC number{cut > 1 ? 's are' : ' is'} longer than 4 digits — only the last 4 digits are used.</>}
        </div>}
        <div style={{ maxHeight: 280, overflow: 'auto', border: `1px solid ${PX.line}`, borderRadius: 10, background: '#fff' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ position: 'sticky', top: 0, background: '#f2f5fa', textAlign: 'left' }}><th style={{ padding: '6px 8px', width: 30 }} /><th style={{ padding: '6px 8px' }}>Name (as written in the boxes)</th><th style={{ padding: '6px 8px' }}>GCC</th><th style={{ padding: '6px 8px' }}>Roll</th><th style={{ padding: '6px 8px' }}>Batch</th>{placeOf && <th style={{ padding: '6px 8px' }}>Room · seat</th>}</tr></thead>
            <tbody>{list.map(s => { const r = rollFromGcc(s.gcc), n = nameForBoxes(s.name), off = skip.has(String(s.id)) || (noGcc && !r.ok)
              return <tr key={s.id} style={{ borderTop: `1px solid ${PX.line}`, opacity: off ? .45 : 1 }}>
                <td style={{ padding: '4px 8px' }}><input type="checkbox" aria-label={`Print for ${s.name}`} checked={!skip.has(String(s.id))} onChange={() => toggle(s.id)} /></td>
                <td style={{ padding: '4px 8px', fontWeight: 700, letterSpacing: '.04em' }}>{n.text}{n.short && <span title="Shortened to fit the 26 boxes" style={{ color: '#8a5a00', marginLeft: 6 }}>✂</span>}</td>
                <td style={{ padding: '4px 8px' }}>{s.gcc || <span style={{ color: '#b42318' }}>—</span>}</td>
                <td style={{ padding: '4px 8px', fontWeight: 800, color: r.ok ? PX.navy : '#b42318' }}>{r.ok ? r.roll : '—'}{r.cut ? ' ⚠' : ''}</td>
                <td style={{ padding: '4px 8px', color: PX.sub }}>{s.batch}</td>{placeOf && <td style={{ padding: '4px 8px', color: PX.sub }}>{(() => { const p = seated(s.id); return p ? `${p.room} · ${p.seat}` : '—' })()}</td>}</tr> })}
              {!list.length && <tr><td colSpan={6} style={{ padding: 16, textAlign: 'center', color: PX.sub }}>No students match.</td></tr>}</tbody>
          </table>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          <button type="button" className="px-btn gold" disabled={!picked.length} onClick={() => onPrint(picked.map(s => { const p = withSeat ? seated(s.id) : null; return { name: s.name, gcc: s.gcc, section: section === '__auto' ? (autoGroup ? autoGroup(s) : '') : section, ...(p ? { room: p.room, seat: p.seat } : {}) } }))}>🖨 Print {picked.length} sheet{picked.length === 1 ? '' : 's'}</button>
          <button type="button" className="px-hbtn" onClick={() => setSkip(new Set(list.map(s => String(s.id))))}>Untick all</button>
          <button type="button" className="px-hbtn" onClick={() => setSkip(new Set())}>Tick all</button>
          <span style={{ fontSize: 12, color: PX.sub }}>One A4 page per student. Tip: in the print window choose “Background graphics”.</span>
        </div>
      </>)}
    </div>
  )
}
