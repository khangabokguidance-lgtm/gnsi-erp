// duesStore.js — the school-wide fee dues, worked out once and kept for a few hours.
// ─────────────────────────────────────────────────────────────────
// computeDuesSnapshot() (duesSnapshot.js) downloads every student and every payment row of the three fee tables and runs the
// fee engine over them. Doing that on each dashboard visit and J.A.R.V.I.S. use was the heaviest download in the portal.
// getDuesSnapshot() asks the database for the result an admin computer stored last time (table fee_dues_snapshot, admin roles
// only — see supabase/migrations/20270107_fee_dues_snapshot.sql) and only recalculates when it is older than DUES_MAX_AGE_MS,
// or when asked to (force). The fee rules stay in the fee engine; nothing is copied.
//
// If the table is not there yet (migration not run) or cannot be written, it simply recalculates every time, as before.
import { supabase } from './supabase'
import { computeDuesSnapshot } from './duesSnapshot'

export const DUES_MAX_AGE_MS = 6 * 60 * 60 * 1000   // how old the stored figures may get before they are recalculated
const CLAIM_MS = 10 * 60 * 1000                      // another computer that started recalculating this recently is trusted to finish

let storeUnavailable = false   // the table is missing: stop asking
let inFlight = null

const ms = v => { const t = Number(new Date(v || 0)); return Number.isFinite(t) ? t : 0 }

async function readStored() {
  if (storeUnavailable) return null
  try {
    const { data, error } = await supabase.from('fee_dues_snapshot').select('computed_at, claimed_at, snapshot').eq('id', 1).maybeSingle()
    if (error) { if (/fee_dues_snapshot|relation|does not exist|schema cache/i.test(error.message || '') || error.code === '42P01' || error.code === 'PGRST205') storeUnavailable = true; return null }
    return data || null
  } catch { return null }
}

async function writeStored(row) {
  if (storeUnavailable) return
  try {
    const { error } = await supabase.from('fee_dues_snapshot').upsert({ id: 1, ...row }, { onConflict: 'id' })
    if (error && (error.code === '42P01' || error.code === 'PGRST205')) storeUnavailable = true
  } catch { /* best effort: the figures are still shown, just not kept */ }
}

// → the dues snapshot { total, count, of, partial, aging, top } plus asOf (ISO time it was worked out) and fromStore.
// opts.force: recalculate now whatever is stored (the Recalculate button). opts.onProgress: passed to the calculation.
export function getDuesSnapshot({ force = false, onProgress } = {}) {
  if (inFlight && !force) return inFlight
  const run = (async () => {
    const stored = await readStored()
    const has = !!(stored && stored.snapshot && stored.computed_at)
    if (!force && has) {
      if (Date.now() - ms(stored.computed_at) < DUES_MAX_AGE_MS) return { ...stored.snapshot, asOf: stored.computed_at, fromStore: true }
      // Old, but another admin computer started recalculating a moment ago: show what is stored rather than start a second run.
      if (Date.now() - ms(stored.claimed_at) < CLAIM_MS) return { ...stored.snapshot, asOf: stored.computed_at, fromStore: true, stale: true }
    }
    if (has) await writeStored({ claimed_at: new Date().toISOString() })
    try {
      const snap = await computeDuesSnapshot(onProgress)
      const at = new Date().toISOString()
      await writeStored({ computed_at: at, claimed_at: null, snapshot: snap })
      return { ...snap, asOf: at }
    } catch (e) {
      // The calculation failed (connection dropped): an older stored figure is better than none.
      if (has) return { ...stored.snapshot, asOf: stored.computed_at, fromStore: true, stale: true }
      throw e
    }
  })()
  inFlight = run
  const clear = () => { if (inFlight === run) inFlight = null }
  run.then(clear, clear)
  return run
}
