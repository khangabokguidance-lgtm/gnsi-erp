// sainikPyqStore.js — Supabase reads/writes for Sainik PYQs: teacher notes + difficulty tags, and error reports.
// Tables come from supabase/migrations/20261230_mission_sainik_pyq_notes.sql; until it is run, every call
// answers { missing: true } so the screen can say so instead of failing.
import { supabase } from '../supabase'

const NOTES = 'mission_sainik_pyq_notes', REPORTS = 'mission_sainik_pyq_reports'
export const isMissing = e => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache|Could not find the table/i.test(e.message || ''))
export const REPORT_KINDS = [['answer', 'Wrong answer'], ['option', 'Wrong / missing option'], ['typo', 'Spelling or typing error'], ['figure', 'Figure missing or unclear'], ['chapter', 'Wrong chapter'], ['other', 'Other']]

// → { meta: { [qid]: { note, difficulty, updated_by, updated_at } }, missing, error }
export async function loadMeta() {
  const { data, error } = await supabase.from(NOTES).select('*').limit(5000)
  if (error) return { meta: {}, missing: isMissing(error), error: isMissing(error) ? null : error.message }
  return { meta: Object.fromEntries((data || []).map(r => [r.qid, r])) }
}

export async function saveMeta(qid, { note, difficulty }, who) {
  const row = { qid, note: String(note || '').trim(), difficulty: difficulty || null, updated_by: who || '', updated_at: new Date().toISOString() }
  const { error } = !row.note && !row.difficulty
    ? await supabase.from(NOTES).delete().eq('qid', qid)
    : await supabase.from(NOTES).upsert(row, { onConflict: 'qid' })
  if (error) throw new Error(isMissing(error) ? 'Run the migration 20261230_mission_sainik_pyq_notes.sql first.' : error.message)
  return row
}

export async function loadReports() {
  const { data, error } = await supabase.from(REPORTS).select('*').order('created_at', { ascending: false }).limit(1000)
  if (error) return { rows: [], missing: isMissing(error), error: isMissing(error) ? null : error.message }
  return { rows: data || [] }
}

export async function addReport(qid, kind, message, who) {
  const { data, error } = await supabase.from(REPORTS).insert({ qid, kind, message: String(message || '').trim(), reported_by: who || '' }).select().single()
  if (error) throw new Error(isMissing(error) ? 'Run the migration 20261230_mission_sainik_pyq_notes.sql first.' : error.message)
  return data
}

export async function resolveReport(id, status, reply, who) {
  const { data, error } = await supabase.from(REPORTS).update({ status, reply: String(reply || '').trim() || null, resolved_by: who || '', resolved_at: status === 'open' ? null : new Date().toISOString() }).eq('id', id).select().single()
  if (error) throw new Error(error.message)
  return data
}
