// StudentsLeft.jsx — Admin → Students left: tick the students who have left, mark them Inactive (or Dropout) and free their
// hostel beds. They can be made Active again from the same screen.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { getAllStudents } from './studentQueries'
import { vacateStudent } from './hostelAllocation'
import { announceStudentsUpdated } from './studentsSync'
import { studentsFor, GONE } from './lib/studentsLeft'

const COURSES = ['Navodaya', 'Sainik', 'Foundation', 'Combined Course', 'All']
const COLS = 'id,gcc_no,name,father_name,course,batch,class_name,house,hostel_type,status,deleted_at'

export default function StudentsLeft() {
  const [rows, setRows] = useState(null), [course, setCourse] = useState('Navodaya'), [q, setQ] = useState('')
  const [gone, setGone] = useState(false), [picked, setPicked] = useState(() => new Set())
  const [status, setStatus] = useState(GONE[0]), [freeBed, setFreeBed] = useState(true)
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('')

  const load = useCallback(async () => {
    const all = await getAllStudents(COLS)
    if (all.__failed) setMsg('❌ The student list could not be loaded. Check the network and open this tab again.')
    setRows(all)
  }, [])
  useEffect(() => { load() }, [load]) // eslint-disable-line react-hooks/set-state-in-effect

  const shown = useMemo(() => studentsFor(rows, { gone, course, q }), [rows, gone, course, q])
  // only students on screen are ever changed, so a tick hidden by the search or course box cannot slip through
  const chosen = shown.filter(s => picked.has(s.id))
  const toggle = id => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const view = left => { setGone(left); setPicked(new Set()); setMsg('') }

  const change = async to => {
    if (!chosen.length || busy) return
    const names = chosen.slice(0, 15).map(s => `• ${s.name} (GCC ${s.gcc_no ?? '—'})`).join('\n') + (chosen.length > 15 ? `\n… and ${chosen.length - 15} more` : '')
    const bed = to !== 'Active' && freeBed
    if (!window.confirm(`Mark ${chosen.length} student${chosen.length === 1 ? '' : 's'} as ${to}?${bed ? '\nTheir hostel bed and house are cleared too.' : ''}\n\n${names}`)) return
    setBusy(true); setMsg('')
    let done = 0
    const bedFailed = []
    try {
      for (const s of chosen) {
        // .select() returns the changed row: an update the database refuses silently returns nothing
        const { data, error } = await supabase.from('students').update({ status: to }).eq('id', s.id).select('id')
        if (error || !data?.length) throw new Error(`${s.name}: ${error?.message || 'the change was not saved (no permission?)'}`)
        done++
        if (bed) await vacateStudent(s.id).catch(e => bedFailed.push(`${s.name} (${e.message || e})`))
      }
      setMsg(bedFailed.length ? `⚠ ${done} marked ${to}, but the hostel bed could not be freed for: ${bedFailed.join(', ')}` : `✅ ${done} student${done === 1 ? '' : 's'} marked ${to}.`)
    } catch (e) { setMsg(`❌ Stopped after ${done} of ${chosen.length}. ${e.message || e}`) }
    setPicked(new Set()); await load(); setBusy(false)
    announceStudentsUpdated({ type: 'status_change' })
  }

  const chip = on => ({ padding: '7px 14px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 13, cursor: 'pointer' })
  return (
    <PremiumCard title="Students who left" subtitle="Tick the students who left the institute. Check unpaid fees first: once marked, they drop out of the active fee lists.">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <button type="button" style={chip(!gone)} onClick={() => view(false)}>Studying now</button>
        <button type="button" style={chip(gone)} onClick={() => view(true)}>Already left</button>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <select className="px-input" style={{ width: 'auto' }} aria-label="Course" value={course} onChange={e => setCourse(e.target.value)}>{COURSES.map(c => <option key={c} value={c}>{c === 'All' ? 'All courses' : c}</option>)}</select>
        <input className="px-input" type="search" aria-label="Search students" placeholder="🔍 Name, GCC number, batch, house…" value={q} onChange={e => setQ(e.target.value)} style={{ flex: '1 1 220px' }} />
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <b>{chosen.length} ticked · {shown.length} shown</b>
        {gone
          ? <button type="button" className="px-btn gold" disabled={busy || !chosen.length} onClick={() => change('Active')}>{busy ? 'Saving…' : 'Make Active again'}</button>
          : <>
            <select className="px-input" style={{ width: 'auto' }} aria-label="Mark as" value={status} onChange={e => setStatus(e.target.value)}>{GONE.map(s => <option key={s} value={s}>Mark as {s}</option>)}</select>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 700, fontSize: 13 }}><input type="checkbox" checked={freeBed} onChange={e => setFreeBed(e.target.checked)} /> Free hostel bed</label>
            <button type="button" className="px-btn gold" disabled={busy || !chosen.length} onClick={() => change(status)}>{busy ? 'Saving…' : 'Mark as left'}</button>
          </>}
      </div>
      {msg && <div role="status" style={{ padding: '9px 12px', borderRadius: 10, background: PX.tint, fontWeight: 700, fontSize: 13.5, marginBottom: 10 }}>{msg}</div>}
      {!rows ? <div style={{ color: PX.sub }}>Loading…</div> : !shown.length ? <div style={{ color: PX.sub }}>No student matches.</div> : (
        <div style={{ display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))' }}>
          {shown.map(s => (
            <label key={s.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 10px', border: `1px solid ${picked.has(s.id) ? PX.navy : PX.line}`, borderRadius: 12, cursor: 'pointer' }}>
              <input type="checkbox" checked={picked.has(s.id)} disabled={busy} onChange={() => toggle(s.id)} />
              <span style={{ minWidth: 0 }}><b style={{ display: 'block', fontSize: 13.5 }}>{s.name}</b>
                <small style={{ color: PX.sub }}>{[s.gcc_no && 'GCC ' + s.gcc_no, s.batch, s.house, gone || s.status !== 'Active' ? s.status : ''].filter(Boolean).join(' · ')}</small></span>
            </label>))}
        </div>)}
    </PremiumCard>
  )
}
