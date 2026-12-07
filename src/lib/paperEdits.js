// paperEdits.js — the Paper editor's changes saved online (table paper_edits), so the edited paper shows on every device.
// Without the table (SQL not run yet) everything still works on this device only; calls answer { missing: true }.
import { supabase } from '../supabase'

const missing = err => !!err && (err.code === '42P01' || err.code === 'PGRST205' || /paper_edits/.test(err.message || ''))
const cache = new Map()   // key → record, so reopening a paper is instant

export async function loadPaperEdit(key) {
  try {
    const { data, error } = await supabase.from('paper_edits').select('key,h,o,saved_by,saved_at').eq('key', key).maybeSingle()
    if (error) return missing(error) ? { missing: true } : { error: error.message, rec: cache.get(key) || null }
    if (data) cache.set(key, data); else cache.delete(key)
    return { rec: data || null }
  } catch (e) { return { error: String(e?.message || e), rec: cache.get(key) || null } }
}

const whoAmI = async () => {
  try { const { data } = await supabase.auth.getUser(); const u = data?.user; return u?.user_metadata?.full_name || u?.user_metadata?.name || u?.email || '' } catch { return '' }
}

export async function savePaperEdit(key, { h, o }) {
  const rec = { key, h, o: o || {}, saved_by: await whoAmI(), saved_at: new Date().toISOString() }
  try {
    const { error } = await supabase.from('paper_edits').upsert(rec, { onConflict: 'key' })
    if (error) return missing(error) ? { missing: true } : { error: error.message }
    cache.set(key, rec); return { rec }
  } catch (e) { return { error: String(e?.message || e) } }
}

export async function deletePaperEdit(key) {
  try {
    const { error } = await supabase.from('paper_edits').delete().eq('key', key)
    if (error) return missing(error) ? { missing: true } : { error: error.message }
    cache.delete(key); return { ok: true }
  } catch (e) { return { error: String(e?.message || e) } }
}
