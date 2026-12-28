// MissionFoundationAdmit.jsx — admit cards for the Mission Foundation tests: pick the test, set the time and room, tick the students and print the cards
// in the institute's standard admit card design. The schedule on each card lists the test's subjects with their full marks (the student's own class paper).
import { useEffect, useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { Avatar } from './MissionSainikUI'
import { generateAdmitCardHTML, openAdmitCardPrintWindow } from './admitCardTemplate'
import { papersForClass, maxMarks } from './missionFoundationData'
import { withPhotoLinks } from './useSainikRoster'

const fmtDay = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '—')

// students: [{ id, name, gcc, batch }] · tests: mission_foundation_tests rows · allPapersByTest: every paper row of a test
export default function MissionFoundationAdmit({ institute, setMsg, isMobile, today = '', students = [], tests = [], allPapersByTest = {}, initialTest = '' }) {
  const list = useMemo(() => [...tests].sort((a, b) => a.test_no - b.test_no), [tests])
  const [testId, setTestId] = useState(() => initialTest || (list.find(t => (t.test_date || '') >= today) || list[list.length - 1] || {}).id || '')
  const test = list.find(t => t.id === testId) || list[0]
  const [time, setTime] = useState(test?.start_time || '10:00 AM'), [room, setRoom] = useState(''), [batch, setBatch] = useState(''), [q, setQ] = useState('')
  const [off, setOff] = useState(() => new Set())
  const batches = useMemo(() => [...new Set(students.map(s => s.batch).filter(Boolean))].sort(), [students])
  const shown = useMemo(() => students.filter(s => (!batch || s.batch === batch) && (!q.trim() || `${s.name} ${s.gcc} ${s.batch}`.toLowerCase().includes(q.trim().toLowerCase()))), [students, batch, q])
  const chosen = shown.filter(r => !off.has(r.id)), allOn = shown.length > 0 && shown.every(r => !off.has(r.id))
  // photos are in private storage: fetch their viewing links before printing (the print window must open straight from the tap)
  const [linked, setLinked] = useState(null)
  useEffect(() => {
    let live = true
    withPhotoLinks(students).then(rows => { if (live) setLinked({ from: students, rows }) })
    return () => { live = false }
  }, [students])
  const ready = linked?.from === students
  const photoOf = useMemo(() => new Map((linked?.rows || []).map(s => [s.id, s.photo])), [linked])
  const noPhoto = ready ? chosen.filter(r => !photoOf.get(r.id)) : []
  const toggle = id => setOff(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n })
  const toggleAll = () => setOff(o => { const n = new Set(o); shown.forEach(r => (allOn ? n.add(r.id) : n.delete(r.id))); return n })
  const chip = on => ({ padding: '6px 13px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' })
  const lab = { fontSize: 12, fontWeight: 700, color: PX.sub, display: 'block' }
  if (!test) return <PremiumCard title="Admit cards"><div style={{ color: PX.sub, fontSize: 13 }}>Create a test in the Schedule tab first.</div></PremiumCard>

  const print = people => {
    if (!people.length) return setMsg?.('Tick at least one student.', true)
    const title = `Mission Foundation · ${test.title || 'Test ' + test.test_no}`
    const html = people.map(r => {
      const papers = papersForClass(allPapersByTest[test.id] || [], r.batch)
      const schedule = papers.map(p => ({ exam_date: test.test_date || '', subject: p.subject, shift: 'Morning', time, room, total_marks: maxMarks(p) }))
      return generateAdmitCardHTML({ name: r.name, gcc_no: r.gcc, admission_no: '', course: 'Foundation', class_name: r.batch, photo: photoOf.get(r.id) || '' }, { examTypeName: title, examSchedule: schedule, institute, course: 'Foundation' })
    })
    openAdmitCardPrintWindow(html, `Admit cards · ${title}`)
  }
  return (
    <>
      <PremiumCard title="Admit cards" subtitle="Print admit cards for a Foundation test in the institute's standard admit card design.">
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '1.6fr 1fr 1fr', gap: 10 }}>
          <label style={lab}>Test<select className="px-input" value={test.id} onChange={e => { setTestId(e.target.value); setTime(list.find(t => t.id === e.target.value)?.start_time || time) }}>{list.map(t => <option key={t.id} value={t.id}>{t.title || 'Test ' + t.test_no} · {fmtDay(t.test_date)}</option>)}</select></label>
          <label style={lab}>Time<input className="px-input" value={time} onChange={e => setTime(e.target.value)} placeholder="e.g. 10:00 AM" /></label>
          <label style={lab}>Room<input className="px-input" value={room} onChange={e => setRoom(e.target.value)} placeholder="e.g. Hall A" /></label>
        </div>
      </PremiumCard>
      <PremiumCard title="Students" subtitle={`${chosen.length} of ${shown.length} ticked`}
        right={<span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="px-hbtn" disabled={!chosen.length || !ready} onClick={() => print(chosen.slice(0, 1))}>👁 Preview one</button>
          <button type="button" className="px-btn gold" disabled={!chosen.length || !ready} onClick={() => print(chosen)}>{ready ? `🪪 Print ${chosen.length} admit card${chosen.length === 1 ? '' : 's'}` : 'Loading photos…'}</button>
        </span>}>
        {noPhoto.length > 0 && <div role="status" style={{ padding: '9px 12px', borderRadius: 10, background: PX.warnBg, color: PX.warn, fontSize: 13.5, fontWeight: 700, marginBottom: 10 }}>⚠ {noPhoto.length} ticked student{noPhoto.length === 1 ? ' has' : 's have'} no photo: {noPhoto.slice(0, 8).map(r => r.name).join(', ')}{noPhoto.length > 8 ? '…' : ''}. Add the photo in Students, or stick one on the card.</div>}
        {batches.length > 1 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          <button type="button" style={chip(!batch)} onClick={() => setBatch('')}>Every batch · {students.length}</button>
          {batches.map(b => <button key={b} type="button" style={chip(batch === b)} onClick={() => setBatch(batch === b ? '' : b)}>{b} · {students.filter(s => s.batch === b).length}</button>)}
        </div>}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          <input className="px-input" type="search" aria-label="Search students" placeholder="🔍 Search name, GCC number…" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 220px' }} />
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}><input type="checkbox" checked={allOn} onChange={toggleAll} /> Tick all shown</label>
        </div>
        {!shown.length ? <div style={{ padding: 16, color: PX.sub }}>No student matches.</div> : (
          <div style={{ display: 'grid', gap: 6, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill,minmax(300px,1fr))' }}>
            {shown.map(r => (
              <label key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', border: `1px solid ${off.has(r.id) ? PX.line : '#bfe3cc'}`, borderRadius: 14, background: off.has(r.id) ? '#fff' : '#f3fbf6', cursor: 'pointer' }}>
                <input type="checkbox" checked={!off.has(r.id)} onChange={() => toggle(r.id)} />
                {photoOf.get(r.id) ? <img src={photoOf.get(r.id)} alt="" style={{ width: 36, height: 36, borderRadius: '50%', objectFit: 'cover', flex: '0 0 36px' }} /> : <Avatar name={r.name} size={36} staff={false} />}
                <span style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 13.5 }}>{r.name}</b><small style={{ color: PX.sub }}>{[r.gcc && 'GCC ' + r.gcc, r.batch].filter(Boolean).join(' · ')}</small></span>
              </label>))}
          </div>)}
      </PremiumCard>
    </>
  )
}
