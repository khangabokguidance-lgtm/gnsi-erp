// omrScanJobs.js — the OMR scan runs in the background.
// The sheets read, the progress line and the "stop" switch live here, outside the screen, so closing the scan card,
// opening another tab or another module does NOT stop or lose a scan: it carries on, and the results are waiting when
// the OMR tab is opened again. What is read is kept as a draft in this browser (and, through the OMR desk, in the test's
// cloud folder) until it is changed. Files not yet read are kept in IndexedDB, so a closed browser tab can continue later.
import { useCallback, useSyncExternalStore } from 'react'

const jobs = new Map()
export function scanJob(key) {
  let j = jobs.get(key)
  if (!j) {
    j = { rows: [], busy: '', err: '', stop: false, running: false, fromFolder: '', note: '', draftKey: '', listeners: new Set(), timer: null, v: 0 }
    jobs.set(key, j)
  }
  return j
}
const emit = j => { j.v++; j.listeners.forEach(f => f()) }
// keep the sheets read OK as a draft (without their pictures) — a reload or a closed tab does not lose them
export const draftRow = r => ({ id: r.id, label: r.label, roll: r.roll, name: r.name, test: r.test, section: r.section, answers: r.answers, faint: r.faint, flipped: r.flipped, manual: r.manual, confirmed: r.confirmed, pic: r.pic })
function saveDraft(j) {
  clearTimeout(j.timer)
  j.timer = setTimeout(() => {
    if (!j.draftKey) return
    try { const keep = j.rows.filter(r => r.ok).map(draftRow); if (keep.length) localStorage.setItem(j.draftKey, JSON.stringify({ at: Date.now(), rows: keep })) } catch { /* storage full or blocked */ }
  }, 600)
}
export function setJob(key, patch) {
  const j = scanJob(key)
  const p = typeof patch === 'function' ? patch(j) : patch
  if ('rows' in p) { const next = typeof p.rows === 'function' ? p.rows(j.rows) : p.rows; if (next !== j.rows) { j.rows = next; saveDraft(j) } }
  for (const k of Object.keys(p)) if (k !== 'rows') j[k] = p[k]
  emit(j)
}
// React: the live job of this OMR desk
export function useScanJob(key) {
  const sub = useCallback(f => { const j = scanJob(key); j.listeners.add(f); return () => j.listeners.delete(f) }, [key])
  useSyncExternalStore(sub, () => scanJob(key).v)
  return scanJob(key)
}

// a pause that is not slowed down in a background tab (setTimeout is held back to once a second there)
export const yieldNow = () => new Promise(res => { try { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); res() }; ch.port2.postMessage(0) } catch { setTimeout(res, 0) } })

// keep the phone screen awake while sheets are being read (a sleeping screen stops the page)
let lock = null
export async function keepAwake(on) {
  try {
    if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener?.('release', () => { lock = null }) }
    if (!on && lock) { await lock.release(); lock = null }
  } catch { lock = null }
}

// ── files waiting to be read, kept in IndexedDB so a closed tab can carry on ──
const DB = 'gnsi_omr_queue', STORE = 'files'
const db = () => new Promise((res, rej) => {
  if (typeof indexedDB === 'undefined') return rej(new Error('no IndexedDB'))
  const r = indexedDB.open(DB, 1)
  r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'id' }) }
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error)
})
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(STORE, mode), s = t.objectStore(STORE); const out = fn(s); t.oncomplete = () => { d.close(); res(out?.result ?? out) }; t.onerror = () => { d.close(); rej(t.error) } }) }
export async function queueFiles(key, files) {
  const at = Date.now()
  try { await tx('readwrite', s => files.forEach((f, i) => s.put({ id: `${key}|${at}|${i}|${f.name}`, key, name: f.name, type: f.type, at, i, blob: f }))) } catch { /* no IndexedDB: the scan still runs, it just cannot continue after a closed tab */ }
  return files.map((f, i) => `${key}|${at}|${i}|${f.name}`)
}
export async function doneFile(id) { try { await tx('readwrite', s => s.delete(id)) } catch { /* ignore */ } }
export async function waitingFiles(key) {
  try {
    const all = await tx('readonly', s => s.getAll())
    return (all || []).filter(x => x.key === key).sort((a, b) => a.at - b.at || a.i - b.i)
      .map(x => ({ qid: x.id, file: new File([x.blob], x.name, { type: x.type || x.blob?.type || '' }) }))
  } catch { return [] }
}
export async function dropWaiting(key) { const w = await waitingFiles(key); for (const x of w) await doneFile(x.qid) }
