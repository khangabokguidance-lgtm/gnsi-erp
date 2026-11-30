// omrSync.js — the OMR tab and Mock marks share "which series and test am I on", so jumping between them lands on the same test. Kept in this browser only.
const KEY = 'gnsi_sainik_exam_sel'
export function readSel() { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && d.kind && Number(d.testNo) ? { kind: String(d.kind), testNo: Number(d.testNo) } : null } catch { return null } }
export function writeSel(kind, testNo) { try { localStorage.setItem(KEY, JSON.stringify({ kind, testNo: Number(testNo) })) } catch { /* storage blocked */ } }
