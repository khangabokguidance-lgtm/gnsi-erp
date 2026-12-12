// insertBatches.js — save many rows in several smaller requests (pure apart from the supabase calls it is given; unit-tested).
// Figure / picture questions carry their pictures inside the row, so 25–50 of them in ONE request can be several MB and the server
// refuses or times out ("Cannot upload"). Rows are grouped by size, sent one group at a time, and if a later group fails the earlier
// groups of this call are removed again so a retry does not save the same questions twice.
export const MAX_BATCH_BYTES = 1_500_000, MAX_BATCH_ROWS = 25

export function toBatches(rows, { maxBytes = MAX_BATCH_BYTES, maxRows = MAX_BATCH_ROWS } = {}) {
  const out = []; let cur = [], size = 0
  for (const r of rows || []) {
    const n = JSON.stringify(r).length
    if (cur.length && (size + n > maxBytes || cur.length >= maxRows)) { out.push(cur); cur = []; size = 0 }
    cur.push(r); size += n
  }
  if (cur.length) out.push(cur)
  return out
}

// insertOne(batch) → { data, error }   (data: the saved rows, when the caller wants them back)
// removeSaved(rows) → undoes saved rows (optional; best effort)
export async function insertBatches(rows, insertOne, { removeSaved, ...opt } = {}) {
  const saved = []
  for (const batch of toBatches(rows, opt)) {
    const { data, error } = await insertOne(batch)
    if (error) {
      if (saved.length && removeSaved) { try { await removeSaved(saved) } catch { /* best effort */ } }
      return { data: null, error, rolledBack: !!(saved.length && removeSaved) }
    }
    if (Array.isArray(data)) saved.push(...data)
  }
  return { data: saved, error: null }
}
