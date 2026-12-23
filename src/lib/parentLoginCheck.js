// parentLoginCheck.js — which active students can NOT sign in to the Parents Portal (GCC No. + guardian contact number)?
// Same rules as the server (api/_parent/contactRules.js): the number must be a real-looking 10-digit mobile, not a placeholder and
// not one of the institute's own numbers. buildLoginCheck({ students, office }) → { ok, problems:[{ gcc, name, course, batch, reason, detail }] }
import { phoneKey, usableContact } from './parentGuardian.js'

export const GUARDIAN_COLS = ['guardian_phone', 'father_phone', 'mother_phone', 'parent_phone', 'guardian_mobile', 'mobile', 'phone', 'contact_no', 'contact_number']
const live = s => !s.deleted_at && !['Inactive', 'Dropout', 'Withdrawn', 'Passed Out'].includes(s.status)
export const REASONS = {
  no_gcc: 'No GCC No.',
  duplicate_gcc: 'Another active student has the same GCC No.',
  no_contact: 'No guardian contact number on record',
  bad_contact: 'Contact number is not a valid 10-digit mobile',
  office_contact: 'Contact number is the institute’s own number',
}

export function buildLoginCheck({ students = [], office = [] } = {}) {
  const officeKeys = new Set(office.map(phoneKey).filter(Boolean))
  const active = students.filter(live)
  const have = GUARDIAN_COLS.filter(c => active.some(s => s[c] !== undefined))
  const gccCount = new Map()
  for (const s of active) { const g = String(parseInt(s.gcc_no) || ''); if (g) gccCount.set(g, (gccCount.get(g) || 0) + 1) }
  const problems = []
  let ok = 0
  for (const s of active) {
    const g = String(parseInt(s.gcc_no) || '')
    const base = { gcc: s.gcc_no ?? '', name: s.name || '—', course: s.course || '', batch: s.batch || '' }
    if (!g) { problems.push({ ...base, reason: 'no_gcc', detail: '' }); continue }
    const vals = have.map(c => s[c]).filter(v => String(v ?? '').trim() !== '')
    const good = vals.filter(v => usableContact(v))
    let reason = '', detail = ''
    if (!vals.length) reason = 'no_contact'
    else if (!good.length) { reason = 'bad_contact'; detail = vals.join(' · ') }
    else if (good.every(v => officeKeys.has(phoneKey(v)))) { reason = 'office_contact'; detail = good.join(' · ') }
    else if (gccCount.get(g) > 1) { reason = 'duplicate_gcc'; detail = `${gccCount.get(g)} students` }
    if (reason) problems.push({ ...base, reason, detail }); else ok++
  }
  const order = Object.keys(REASONS)
  problems.sort((a, b) => order.indexOf(a.reason) - order.indexOf(b.reason) || String(a.name).localeCompare(String(b.name)))
  return { total: active.length, ok, columns: have, problems }
}
