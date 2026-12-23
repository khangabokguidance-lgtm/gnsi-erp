// api/_parent/lib.js — database helpers for the Parents Portal sign-in (GCC No. + contact number). Service role only; never reachable from the browser.
import { db } from '../_entrance/_lib.js'

const GUARDIAN_CANDIDATES = ['guardian_phone', 'father_phone', 'mother_phone', 'parent_phone', 'guardian_mobile', 'mobile', 'phone', 'contact_no', 'contact_number']

// All students with their guardian phone columns, kept for 5 minutes (a serverless instance is reused between requests).
let cache = null
async function roster() {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return cache
  const probe = await db().from('students').select('*').limit(1)
  if (probe.error) throw new Error(probe.error.message)
  const have = Object.keys((probe.data || [])[0] || {})
  const cols = GUARDIAN_CANDIDATES.filter(c => have.includes(c))
  const select = ['id', 'gcc_no', 'name', 'status', 'deleted_at', ...cols].filter(c => have.includes(c)).join(',')
  const rows = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('students').select(select).order('id', { ascending: true }).range(from, from + 999)
    if (error) throw new Error(error.message)
    rows.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  cache = { at: Date.now(), cols, rows }
  return cache
}
export const loadRoster = roster

// the institute's own numbers, which must never act as a parent's number
export async function officeNumbers() {
  const { data } = await db().from('system_settings').select('key,value').in('key', ['school_phone'])
  const out = (data || []).map(r => r.value).filter(Boolean)
  if (process.env.OFFICE_PHONES) out.push(...process.env.OFFICE_PHONES.split(','))
  return out
}
