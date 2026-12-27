// mockResultRows.js — one saved result per student per test (pure, unit-tested).
// The same marks can end up in the table more than once: two saves running at the same time, or a student saved again after moving to
// another class (a save replaces the rows of one class only). The newest row of each student and test is the result; the others are repeats.
import { isOmrRow, keyOf } from './missionSainikExam.js'

const gcc = r => String(r.gcc_no || '').replace(/\D/g, '').replace(/^0+/, '')

// OMR rows come from the student list, so the GCC number alone names the student, whatever class the row was saved in. Uploaded sheets can carry a
// wrong GCC number, and rows without one can be two students of the same name, so there the class and the name must match as well.
const resultKey = r => {
  const omr = isOmrRow(r)
  return JSON.stringify([r.series, Number(r.test_no), omr, omr && gcc(r) ? gcc(r) : [r.batch, keyOf(r), String(r.student_name || '').toLowerCase().replace(/[^a-z]/g, '')]])
}

const newer = (a, b) => {
  const d = (Date.parse(a.created_at) || 0) - (Date.parse(b.created_at) || 0)
  return d ? d > 0 : String(a.id || '') > String(b.id || '')
}

// → { rows: the newest row of each student and test, in the order given; repeats: the rows left out }
export function splitRepeats(all) {
  const best = new Map()
  for (const r of all || []) { const k = resultKey(r), b = best.get(k); if (!b || newer(r, b)) best.set(k, r) }
  const keep = new Set(best.values()), rows = [], repeats = []
  for (const r of all || []) (keep.has(r) ? rows : repeats).push(r)
  return { rows, repeats }
}
