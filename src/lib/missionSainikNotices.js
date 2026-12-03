// missionSainikNotices.js — which Notice Board notices Mission Sainik shows, and which ones a person has not seen yet (pure, unit-tested).
// Mission Sainik is for staff, so it shows the notices meant for everyone, for staff and for teachers.
export const SAINIK_AUDIENCES = ['All', 'Staff', 'Teachers']

const stamp = n => String(n.created_at || n.publish_date || '')

// Published, already started, not expired, for this audience. Newest first (pinned notices first in the list).
export function liveNotices(rows, today, audiences = SAINIK_AUDIENCES) {
  return (rows || [])
    .filter(n => n && n.status === 'Published' && audiences.includes(n.audience || 'All') && (!n.publish_date || n.publish_date <= today) && (!n.expiry_date || n.expiry_date >= today))
    .sort((a, b) => (Number(!!b.pinned) - Number(!!a.pinned)) || stamp(b).localeCompare(stamp(a)))
}
export const newestFirst = list => [...(list || [])].sort((a, b) => stamp(b).localeCompare(stamp(a)))
export const unseenOf = (list, seen) => (list || []).filter(n => !seen.has(String(n.id)))

export const seenKey = user => 'ms:notices-seen:' + String(user?.email || user?.name || 'anon').trim().toLowerCase()
export function readSeen(key, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try { const v = JSON.parse(storage?.getItem(key) || '[]'); return new Set(Array.isArray(v) ? v.map(String) : []) } catch { return new Set() }
}
export function writeSeen(key, seen, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  try { storage?.setItem(key, JSON.stringify([...seen].slice(-300))) } catch { /* private mode: it will simply show again */ }
}

// A short readable excerpt (the first lines of the notice text).
export const excerpt = (text, max = 220) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t
}
