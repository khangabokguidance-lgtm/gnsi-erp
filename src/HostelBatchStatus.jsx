// HostelBatchStatus.jsx — mark a whole batch Inactive (optionally freeing the hostel) and bring it back later.
// students.status is the one source every module reads (rosters, roll call, fees, hostel), so changing it here
// is what syncs the other modules; the 'gnsi:students-updated' event refreshes screens that are already open.
import { useMemo, useState } from 'react'
import { supabase } from './supabase'
import { allocateStudent, bulkVacateStudents, setStudentsStatus } from './hostelAllocation'
import { isAdminRole } from './roles'
import { useVerifiedAdmin } from './useVerifiedAdmin'
import { batchGroups, activeOfBatch, inactiveOfBatch, snapshotOf, lastSnapshots } from './lib/hostelBatchStatus'

const announce = detail => { try { window.dispatchEvent(new CustomEvent('gnsi:students-updated', { detail })) } catch { /* screens refresh on next load */ } }

async function saveLog(action, user, metadata) {
  try { await supabase.from('audit_logs').insert({ action, module: 'Hostel', level: 'info', user_id: null, user_name: user || 'Admin', metadata, created_at: new Date().toISOString() }) } catch { /* best effort */ }
}

export default function HostelBatchStatus({ students, currentUser, showToast }) {
  const groups = useMemo(() => batchGroups(students), [students])
  const [key, setKey] = useState('')
  const [reason, setReason] = useState('')
  const [release, setRelease] = useState(true)
  const [busy, setBusy] = useState(false)
  const g = groups.find(x => x.key === key)
  const isAdmin = useVerifiedAdmin(isAdminRole(currentUser?.role))
  if (!isAdmin) return null   // admins only (the database must agree): this changes every module at once
  const user = currentUser?.name || currentUser?.username || 'Admin'
  const btn = (bg, color = '#fff', off = false) => ({ padding: '9px 14px', borderRadius: 10, border: 'none', fontWeight: 700, fontSize: 13, cursor: off ? 'not-allowed' : 'pointer', background: off ? '#94a3b8' : bg, color })

  const markInactive = async () => {
    const list = activeOfBatch(students, key)
    // Students of this batch already Inactive that still hold a house (an earlier run stopped half way) are released too.
    const leftovers = release ? inactiveOfBatch(students, key).filter(s => s.house) : []
    if (!list.length && !leftovers.length) return
    if (!window.confirm(`Mark all ${list.length} active students of ${key} as Inactive?\n\nThey leave every roll call, list and count in all modules${release ? ' and their hostel house and bed are freed' : ''}.${leftovers.length ? `\n${leftovers.length} already Inactive student(s) still in a house are released too.` : ''}\nYou can bring the batch back with Reactivate batch.`)) return
    setBusy(true)
    try {
      const all = [...list, ...leftovers], ids = all.map(s => s.id)
      // Remember where each student lives BEFORE anything changes. If this cannot be saved, nothing is changed.
      const allocs = []
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await supabase.from('hostel_allocations').select('student_id,hostel_name,room_number,bed_number').in('student_id', ids.slice(i, i + 100))
        if (error) throw new Error('Could not read the hostel beds: ' + error.message)
        allocs.push(...(data || []))
      }
      const { error: logErr } = await supabase.from('audit_logs').insert({ action: 'batch_inactive', module: 'Hostel', level: 'info', user_id: null, user_name: user, metadata: { batch: key, reason: reason.trim() || null, released_hostel: release, students: snapshotOf(all, allocs) }, created_at: new Date().toISOString() })
      if (logErr) throw new Error('Could not save the restore record, so nothing was changed: ' + logErr.message)
      if (list.length) await setStudentsStatus(list.map(s => s.id), 'Inactive')
      if (release) await bulkVacateStudents(ids)
      announce({ type: 'status_change', ids: new Set(ids), status: 'Inactive', batch: key })
      showToast?.(`✅ ${list.length} students of ${key} marked Inactive${release ? ' and released from the hostel' : ''}`)
      setReason('')
    } catch (e) { announce({ type: 'status_change', batch: key }); showToast?.('Stopped: ' + (e.message || 'unknown error') + ' — press the button again to finish.', '#dc2626') }
    setBusy(false)
  }

  const reactivate = async () => {
    const list = inactiveOfBatch(students, key)
    if (!list.length) return
    if (!window.confirm(`Reactivate all ${list.length} Inactive students of ${key}?\n\nThey return to every roll call and list. Their previous hostel house and room are restored when they were saved.`)) return
    setBusy(true)
    try {
      const ids = list.map(s => s.id)
      await setStudentsStatus(ids, 'Active')
      const { data: logs } = await supabase.from('audit_logs').select('metadata').eq('module', 'Hostel').eq('action', 'batch_inactive').order('created_at', { ascending: false }).limit(50)
      const snaps = lastSnapshots(logs || [])
      let restored = 0, failed = 0
      for (const s of list) {
        const e = snaps.get(String(s.id))
        if (!e?.hostel_name || !e?.room || s.house) continue   // never overwrite a house they were given since
        try { await allocateStudent({ id: s.id, name: s.name, gcc_no: s.gcc_no, class_name: s.batch || s.class_name }, { hostelName: e.hostel_name, roomNumber: e.room, bedNumber: e.bed ?? null }); restored++ } catch { failed++ }
      }
      await saveLog('batch_reactivate', user, { batch: key, count: ids.length, hostel_restored: restored })
      announce({ type: 'status_change', ids: new Set(ids), status: 'Active', batch: key })
      showToast?.(`✅ ${list.length} students of ${key} reactivated${restored ? ` · ${restored} put back in their house` : ''}${failed ? ` · ${failed} house(s) could not be restored` : ''}`)
    } catch (e) { showToast?.('Could not reactivate the batch: ' + (e.message || 'unknown error'), '#dc2626') }
    setBusy(false)
  }

  return (
    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, marginBottom: 16 }}>
      <div style={{ fontWeight: 800, color: '#1e3a6e', marginBottom: 4 }}>📦 Batch status — Inactive / Reactivate</div>
      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 10 }}>For a whole batch that has left (for example after the entrance exam). Inactive students disappear from every module; Reactivate brings them back.</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select value={key} onChange={e => setKey(e.target.value)} style={{ padding: '9px 10px', borderRadius: 10, border: '1px solid #cbd5e1', minWidth: 230 }}>
          <option value="">— Choose a batch —</option>
          {groups.map(x => <option key={x.key} value={x.key}>{x.key} ({x.active} active · {x.inactive} inactive)</option>)}
        </select>
        <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason (optional)" style={{ padding: '9px 10px', borderRadius: 10, border: '1px solid #cbd5e1', flex: 1, minWidth: 160 }} />
        <label style={{ fontSize: 13, color: '#334155', display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={release} onChange={e => setRelease(e.target.checked)} /> Free hostel house &amp; bed</label>
        <button onClick={markInactive} disabled={busy || !g || !g.active} style={btn('#b45309', '#fff', busy || !g || !g.active)}>⏸ Mark batch Inactive{g ? ` (${g.active})` : ''}</button>
        <button onClick={reactivate} disabled={busy || !g || !g.inactive} style={btn('#16a34a', '#fff', busy || !g || !g.inactive)}>▶ Reactivate batch{g ? ` (${g.inactive})` : ''}</button>
      </div>
    </div>
  )
}
