// omrFolders.js — the OMR "test folders": one cloud record per test (answer key, marks rule, checked responses and every
// scanned sheet with a small picture), so the work of a test is kept and opens again on any staff device.
// Table omr_test_folders + private bucket omr-sheets (migration 20270112_omr_test_folders.sql).
import { supabase } from '../supabase'
export { keepSheet, sheetsForTest } from './omrFix.js'

export const FOLDER_TABLE = 'omr_test_folders'
export const SHEET_BUCKET = 'omr-sheets'
const missing = e => /does not exist|schema cache|relation .* not found|42P01/i.test(String(e?.message || e?.code || ''))

// Summary of every folder of a program: [{ kind, test_no, sheet_count, checked_count, updated_at, updated_by, marks_saved_at }]
export async function listFolders(program) {
  const { data, error } = await supabase.from(FOLDER_TABLE).select('kind,test_no,test_label,sheet_count,checked_count,updated_at,updated_by,marks_saved_at').eq('program', program)
  if (error) return { rows: [], missing: missing(error), error: missing(error) ? '' : error.message }
  return { rows: data || [], missing: false, error: '' }
}

export async function loadFolder(program, kind, testNo) {
  const { data, error } = await supabase.from(FOLDER_TABLE).select('*').eq('program', program).eq('kind', kind).eq('test_no', testNo).maybeSingle()
  if (error) return { folder: null, missing: missing(error), error: missing(error) ? '' : error.message }
  return { folder: data || null, missing: false, error: '' }
}

export async function saveFolder(program, kind, testNo, patch, by = '') {
  const row = { program, kind, test_no: testNo, ...patch, updated_by: by, updated_at: new Date().toISOString() }
  const { error } = await supabase.from(FOLDER_TABLE).upsert(row, { onConflict: 'program,kind,test_no' })
  return error ? { ok: false, missing: missing(error), error: error.message } : { ok: true }
}

const picPathOf = (program, kind, testNo, id) => `${program}/${kind}/${testNo}/${String(id).replace(/[^\w.-]+/g, '_')}.jpg`
// Upload a sheet's picture (a data: URL) into the test's folder; returns its storage path or ''.
export async function uploadSheetPic(program, kind, testNo, id, dataUrl) {
  if (!/^data:image\//.test(String(dataUrl || ''))) return ''
  const blob = await (await fetch(dataUrl)).blob()
  const path = picPathOf(program, kind, testNo, id)
  const { error } = await supabase.storage.from(SHEET_BUCKET).upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
  return error ? '' : path
}
// Short-lived links to show the pictures again: { path: url }
export async function sheetPicUrls(paths) {
  const list = [...new Set((paths || []).filter(Boolean))]
  if (!list.length) return {}
  const { data } = await supabase.storage.from(SHEET_BUCKET).createSignedUrls(list, 3600)
  return Object.fromEntries((data || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]))
}
export async function removeSheetPics(paths) {
  const list = (paths || []).filter(Boolean)
  if (list.length) await supabase.storage.from(SHEET_BUCKET).remove(list)
}

// ── answer keys: admins' keys live in the admin-only table omr_test_keys (migration 20270115), never in the folder ──
export async function loadPrivateKey(program, kind, testNo) {
  const { data, error } = await supabase.from('omr_test_keys').select('key_text').eq('program', program).eq('kind', kind).eq('test_no', testNo).maybeSingle()
  return error ? { key: null, missing: missing(error) } : { key: data?.key_text || '', missing: false }
}
export async function savePrivateKey(program, kind, testNo, keyText, by = '') {
  const { error } = await supabase.from('omr_test_keys').upsert({ program, kind, test_no: testNo, key_text: keyText || '', updated_by: by, updated_at: new Date().toISOString() }, { onConflict: 'program,kind,test_no' })
  return error ? { ok: false, missing: missing(error), error: error.message } : { ok: true }
}
