// hostelBatchStatus.js — pure helpers for "mark a whole batch Inactive / reactivate it".
// A batch is "<course> · <batch>" (e.g. "Navodaya · Lakshya A"), derived the same way every other module does.
import { courseOf, canonicalBatch } from '../courseMap.js'

export const batchKeyOf = s => {
  const b = canonicalBatch(s?.batch) || canonicalBatch(s?.class_name) || ''
  const c = courseOf(s)
  return `${c && c !== 'Unassigned' ? c : '—'} · ${b || '—'}`
}

// [{ key, active, inactive, total }] for the batch picker. Dropout / Passed Out / Withdrawn students are not counted:
// this tool only moves students between Active and Inactive.
export function batchGroups(students = []) {
  const m = new Map()
  for (const s of students) {
    const st = s?.status || 'Active'
    if (st !== 'Active' && st !== 'Inactive') continue
    const key = batchKeyOf(s)
    const g = m.get(key) || { key, active: 0, inactive: 0, total: 0 }
    if (st === 'Active') g.active++; else g.inactive++
    g.total++
    m.set(key, g)
  }
  return [...m.values()].sort((a, b) => a.key.localeCompare(b.key))
}

export const activeOfBatch = (students, key) => students.filter(s => (s.status || 'Active') === 'Active' && batchKeyOf(s) === key)
export const inactiveOfBatch = (students, key) => students.filter(s => s.status === 'Inactive' && batchKeyOf(s) === key)

// What to remember about each student before the hostel is released, so Reactivate can put them back.
export const snapshotOf = (students, allocations = []) => {
  const byStu = new Map((allocations || []).map(a => [String(a.student_id), a]))
  return students.map(s => {
    const a = byStu.get(String(s.id))
    return { id: s.id, house: s.house || null, hostel_type: s.hostel_type || null, room: a?.room_number || null, bed: a?.bed_number ?? null, hostel_name: a?.hostel_name || s.house || null }
  })
}

// Newest snapshot entry per student from the saved batch logs (logs: newest first).
export function lastSnapshots(logs = []) {
  const out = new Map()
  for (const l of logs) for (const e of (l?.metadata?.students || [])) if (!out.has(String(e.id))) out.set(String(e.id), e)
  return out
}
