// draftStore.js — keeps the paper editor's drafts and versions in the browser's IndexedDB, which holds far more than
// localStorage (a paper with figures easily passes localStorage's ~5 MB, and then nothing was saved). Falls back to
// localStorage where IndexedDB is not available. All calls are async and never throw.
const DB = 'gnsi-paperstudio', STORE = 'kv'
let opening = null
const open = () => opening || (opening = new Promise((ok, no) => {
  try {
    const rq = indexedDB.open(DB, 1)
    rq.onupgradeneeded = () => rq.result.createObjectStore(STORE)
    rq.onsuccess = () => ok(rq.result)
    rq.onerror = () => no(rq.error)
  } catch (e) { no(e) }
}))
const tx = async (mode, fn) => {
  const db = await open()
  return new Promise((ok, no) => { const t = db.transaction(STORE, mode); const r = fn(t.objectStore(STORE)); t.oncomplete = () => ok(r?.result); t.onerror = () => no(t.error) })
}
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null') } catch { return null } }

export async function getItem(key) {
  try { const v = await tx('readonly', s => s.get(key)); if (v !== undefined) return v } catch { /* fall back */ }
  return lsGet(key)   // also picks up drafts saved by the older editor
}
export async function setItem(key, value) {
  try { await tx('readwrite', s => s.put(value, key)); try { localStorage.removeItem(key) } catch { /* ignore */ } return true } catch { /* fall back */ }
  try { localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false }
}
export async function removeItem(key) {
  try { await tx('readwrite', s => s.delete(key)) } catch { /* ignore */ }
  try { localStorage.removeItem(key) } catch { /* ignore */ }
}
