// MissionSainikRollHistory.jsx — who changed the roll of a group on a day (written by the database, so it cannot be edited).
import { useEffect, useState } from 'react'
import { PX } from './premiumUI'
import { supabase } from './supabase'
import { STATUS_LABEL } from './lib/missionSainikRollcall'

export default function MissionSainikRollHistory({ date, group, students }) {
  const [rows, setRows] = useState(null)
  useEffect(() => {
    let live = true
    supabase.from('mission_sainik_roll_log').select('at,actor,action,student_id,old_status,new_status,old_note,new_note').eq('roll_date', date).eq('group_name', group).order('at', { ascending: false }).limit(150)
      .then(({ data, error }) => { if (live) setRows(error ? { error: error.message } : data || []) }, e => { if (live) setRows({ error: String(e.message || e) }) })
    return () => { live = false }
  }, [date, group])
  const name = id => students.find(s => String(s.id) === String(id))?.name || id
  const st = v => STATUS_LABEL[v] || '—'
  const when = t => { try { return new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) } catch { return t } }
  if (rows === null) return <div style={{ padding: 12, color: PX.sub }}>Loading history…</div>
  if (rows.error) return <div style={{ padding: 12, color: PX.bad }}>Could not load the history: {rows.error} (migration 20261229 must be run)</div>
  if (!rows.length) return <div style={{ padding: 12, color: PX.sub }}>No changes recorded for {group} on this day yet.</div>
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none', border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden' }}>
      {rows.map((r, i) => (
        <li key={i} style={{ padding: '7px 14px', borderBottom: `1px dashed ${PX.line}`, fontSize: 13.5 }}>
          <b>{name(r.student_id)}</b> · {r.action === 'mark' ? <>marked <b>{st(r.new_status)}</b></> : r.action === 'remove' ? <>mark <b>{st(r.old_status)}</b> removed</> : <>{st(r.old_status)} → <b>{st(r.new_status)}</b></>}
          {(r.new_note || r.old_note) && r.action !== 'remove' && <span style={{ color: PX.sub }}> · “{r.new_note || r.old_note}”</span>}
          <small style={{ display: 'block', color: PX.sub }}>{when(r.at)} · by {r.actor || 'unknown'}</small>
        </li>))}
    </ul>
  )
}
