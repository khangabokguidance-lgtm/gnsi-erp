// missionSainikRollQueue.js — keep roll rows on the phone when the network is down and send them later (pure, unit-tested).
// A row is { roll_date, student_id, group_name, status, note, … }. A newer row for the same student and day replaces the older one.
export const QUEUE_KEY = 'ms_roll_queue_v1'
const keyOf = r => r.roll_date + '|' + r.student_id

export const mergeQueue = (queue, rows) => { const m = new Map((queue || []).map(r => [keyOf(r), r])); (rows || []).forEach(r => m.set(keyOf(r), r)); return [...m.values()] }
export const dropSent = (queue, sent) => { const s = new Set((sent || []).map(keyOf)); return (queue || []).filter(r => !s.has(keyOf(r))) }

export function loadQueue(store = globalThis.localStorage) {
  try { const v = JSON.parse(store.getItem(QUEUE_KEY) || '[]'); return Array.isArray(v) ? v.filter(r => r && r.roll_date && r.student_id && r.status) : [] } catch { return [] }
}
export function saveQueue(queue, store = globalThis.localStorage) {
  try { if (queue.length) store.setItem(QUEUE_KEY, JSON.stringify(queue)); else store.removeItem(QUEUE_KEY); return true } catch { return false }
}
// A save that failed because the network is down (not because the database refused it) is worth keeping for later.
export const isNetworkError = e => !!e && (typeof navigator !== 'undefined' && navigator.onLine === false || /failed to fetch|networkerror|network request failed|load failed|timeout|timed out/i.test(String(e.message || e)))
