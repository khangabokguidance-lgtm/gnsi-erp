// omrSync.js — the OMR tab and Mock marks share "which series and test am I on", so jumping between them lands on the same test. Kept in this browser only.
const KEY = 'gnsi_sainik_exam_sel'
export function readSel() { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && d.kind && Number(d.testNo) ? { kind: String(d.kind), testNo: Number(d.testNo) } : null } catch { return null } }
export function writeSel(kind, testNo) { try { localStorage.setItem(KEY, JSON.stringify({ kind, testNo: Number(testNo) })) } catch { /* storage blocked */ } }

// A jump from the OMR screen to a Results screen (and back) carries the test with it: the screen it lands on opens on that test instead of its default.
// Kept for 15 seconds in this browser tab only, so a later normal visit to the screen is not changed.
const HAND = 'gnsi_omr_handoff'
export function handOff(to, kind, testNo) {
  writeSel(kind, testNo)
  try { sessionStorage.setItem(HAND, JSON.stringify({ to, kind, testNo: Number(testNo) || 0, at: Date.now() })) } catch { /* storage blocked */ }
}
export function takeHandoff(to) {
  try { const d = JSON.parse(sessionStorage.getItem(HAND) || 'null'); if (d && d.to === to && Date.now() - d.at < 15000) return { kind: String(d.kind), testNo: Number(d.testNo) || 0 } } catch { /* ignore */ }
  return null
}
