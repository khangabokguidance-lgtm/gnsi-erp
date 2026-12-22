// hostelFeeCheck.js — wrong-hostel-type fee checks.
//
// Flat and course fees depend on hostel type (Boarder > Day Boarder > Day
// Scholar), so charging a student at another type's rate quietly changes
// what they pay. Two ways that happens:
//   1. A fee line is charged at a different hostel type than the student's
//      record (e.g. a Boarder's course fee at the Day Scholar rate).
//   2. The student's record itself disagrees with the hostel: recorded as a
//      Day Scholar / Day Boarder but holding an active hostel bed, or
//      recorded as a Boarder with no bed.
// Either needs an admin: a cheaper rate goes through the low-fee approval
// (reason HOSTEL_MISMATCH_REASON), anything else is admin-only.
import { mirrorStudentsToAdmissions } from './admissionMirror'
import { supabase } from './supabase'
import { clearHistory, loadHostelHistory, typeOnMonth } from './hostelHistory'
import { loadAllCourseHistory } from './courseHistory'
import { courseOnMonth } from './lib/courseHistory'
import { canonicalBatch, normalizeCourse, courseOf } from './courseMap'
import { detectFeeTypes, overrideKey, hasOverride, sessionOfMonthYear } from './lib/feeTypeDetect'
import { checkMonthlyFees } from './lib/monthlyFeeCheck'
import { getAddonResolver } from './feeEngine'

export const HOSTEL_TYPES = ['Boarder', 'Day Boarder', 'Day Scholar']
export const HOSTEL_MISMATCH_REASON = 'Hostel type mismatch'

// Students with an active hostel bed, as a Set of student ids (strings).
// null when the allocations can't be read — callers then skip the bed check.
export async function loadActiveBeds(studentIds = null) {
  let q = supabase.from('hostel_allocations').select('student_id').eq('status', 'Active')
  if (studentIds?.length) q = q.in('student_id', studentIds)
  const { data, error } = await q
  if (error) return null
  return new Set((data || []).map(r => String(r.student_id)))
}

// Record vs hostel bed. hasBed: true / false / null (unknown).
export function bedConflict(recordedType, hasBed) {
  const t = recordedType || 'Day Scholar'
  if (hasBed === true && t !== 'Boarder') {
    return { kind: 'bed_not_boarder', should: 'Boarder', message: `recorded as ${t} but has an active hostel bed — fees are being charged at the ${t} rate instead of Boarder` }
  }
  if (hasBed === false && t === 'Boarder') {
    return { kind: 'boarder_no_bed', should: null, message: 'recorded as Boarder but has no active hostel bed — fees may be charged at the Boarder rate by mistake' }
  }
  return null
}

// Every active student whose hostel type disagrees with the hostel beds.
export async function scanBedConflicts(students) {
  const active = (students || []).filter(s => (s.status || 'Active') === 'Active' && s.id != null)
  const beds = await loadActiveBeds()
  if (!beds) return { rows: [], error: 'Could not read hostel allocations.' }
  const rows = active
    .map(s => ({ student: s, conflict: bedConflict(s.hostel_type, beds.has(String(s.id))) }))
    .filter(r => r.conflict)
  return { rows, error: null }
}

// Admin fix: set the student's hostel type to match the hostel. Audited.
export async function fixHostelType(student, newType, by, reason = 'Corrected to match the hostel bed allocation') {
  // Re-pricing every month is a big change: snapshot what existed first and make
  // the audit record a hard requirement (nothing changes if it cannot be saved).
  let oldHistory = []
  try {
    const { data } = await supabase.from('student_hostel_history').select('*').eq('gcc_no', String(parseInt(student.gcc_no) || student.gcc_no))
    oldHistory = data || []
  } catch { /* history table not there yet */ }
  const { error: aErr } = await supabase.from('audit_log').insert({
    action: 'hostel_type_corrected', changed_by: by || 'Admin', target_id: String(student.id),
    new_values: JSON.stringify({ gcc: student.gcc_no, student_name: student.name, from: student.hostel_type || null, to: newType, reason, previous_history: oldHistory, source: 'fee hostel check' }),
    created_at: new Date().toISOString(),
  })
  if (aErr) throw new Error('Could not save the audit record, so nothing was changed: ' + aErr.message)
  // A correction means the type was wrong all along — it applies to every month.
  // Cleared first, so a refusal (not admin, no reason) changes nothing.
  await clearHistory(student.gcc_no, { reason, by })
  const { error } = await supabase.from('students').update({ hostel_type: newType }).eq('id', student.id)
  if (error) throw new Error(error.message)
  await mirrorStudentsToAdmissions([student.id], { hostel_type: newType })
}

// Audit trail for an admin collecting despite a hostel issue.
export async function logHostelOverride({ student, by, detail }) {
  try {
    await supabase.from('audit_log').insert({
      action: 'fee_hostel_issue_approved', changed_by: by || 'Admin', target_id: String(student?.id ?? ''),
      new_values: JSON.stringify({ gcc: student?.gcc_no, student_name: student?.name, recorded: student?.hostel_type || null, detail }),
      created_at: new Date().toISOString(),
    })
  } catch { /* audit is best-effort */ }
}

// ── Hostel Issues tab ────────────────────────────────────────────────────────
const MONTH_NUM = { January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7, August: 8, September: 9, October: 10, November: 11, December: 12 }
const inSession = (month, year, session) => {
  const m = MONTH_NUM[month], st = Number(String(session || '').slice(0, 4))
  if (!m || !st) return false
  return Number(year) === (m >= 4 ? st : st + 1)
}
const gccKey = v => String(parseInt(v) || 0)
const MONTH_ORDER = { April: 4, May: 5, June: 6, July: 7, August: 8, September: 9, October: 10, November: 11, December: 12, January: 13, February: 14, March: 15 }

// Configured rate for a session/course/batch/hostel type (any batch as a fallback,
// the same way getFeeRates does). field: 'course_fee' | 'flat_fee'.
export function rateFrom(structures, { session, course, batch, type, field }) {
  // Standard names on both sides, so "UDAAN" / "Elite" find the Udaan row.
  const crs = c => normalizeCourse(c) || String(c || '').trim()
  const same = r => r.session_year === session && crs(r.course) === crs(course) && r.hostel_type === type
  const hit = structures.find(r => same(r) && canonicalBatch(r.batch) === canonicalBatch(batch)) || (!batch ? structures.find(same) : null)
  return hit ? Number(hit[field]) || 0 : 0
}

// This session's flat/course payments made at ANOTHER hostel type's rate:
// paid less than the student's own-type rate and exactly the rate of a cheaper
// type. Rows already carrying a concession decision are counted as reviewed.
export function scanWrongRatePayments({ students, structures, courseRows = [], flatRows = [], overrideGccs = new Set(), session, history = new Map(), courseHistory = new Map(), addonOf = () => 0 }) {
  const issues = []
  let reviewed = 0
  // Per student: how many of this session's payments match their own type's
  // rate vs another type's — to spot a wrong hostel type on the record.
  const stats = new Map()
  const stat = st => { const k = gccKey(st.gcc_no); if (!stats.has(k)) stats.set(k, { student: st, own: 0, other: {}, total: 0 }); return stats.get(k) }
  const byGcc = new Map((students || []).filter(s => (s.status || 'Active') === 'Active').map(s => [gccKey(s.gcc_no), s]))
  const check = (st, kind, row, paid, month, year) => {
    const rateSession = session   // each session's own rates (the month's session)
    const field = kind === 'flat' ? 'flat_fee' : 'course_fee'
    // The type in effect for that month (a mid-session change keeps earlier months at the old type).
    const ownType = typeOnMonth(st, history.get(gccKey(st.gcc_no)), month, year)
    // the course / batch in force that month (a mid-session course change keeps earlier months at the old course)
    const cAt = courseOnMonth(st, courseHistory.get(gccKey(st.gcc_no)), month, year)
    const course = (kind === 'course' ? (row.course || cAt.course) : cAt.course) || (courseOf(st) !== 'Unassigned' ? courseOf(st) : '')
    const args = { session: rateSession, course, batch: cAt.batch || '', field }
    // Combined students pay the monthly add-on on top of every type's rate
    const add = addonOf(st, rateSession) || 0
    const rateAt = type => { const b = rateFrom(structures, { ...args, type }); return b > 0 ? b + add : 0 }
    const own = rateAt(ownType)
    if (!(own > 0) || !(paid > 0)) return
    const sx = stat(st); sx.total++
    if (paid === own) { sx.own++; return }
    const match = HOSTEL_TYPES.filter(t => t !== ownType).map(t => ({ type: t, rate: rateAt(t) })).find(x => x.rate > 0 && x.rate === paid)
    if (!match) return
    sx.other[match.type] = (sx.other[match.type] || 0) + 1
    // latest fee month paid at that other type — a mid-session type change most likely took effect right after it
    const mk = Number(year) * 12 + (MONTH_ORDER[month] || 0)
    if (!sx.last || mk > sx.last.key) sx.last = { key: mk, month, year: Number(year) }
    if (paid >= own) return
    if (row.concession_status) { reviewed++; return }
    issues.push({
      student: st, kind, month, year, paid, own, ownType, matchType: match.type, shortBy: own - paid,
      table: kind === 'flat' ? 'adm_flat_fees' : 'adm_course_fees', rowId: row.id, receipt: row.receipt_no, date: row.pay_date, by: row.collected_by,
    })
  }
  for (const r of courseRows) {
    if (r.reverted || !inSession(r.for_month, r.year, session)) continue
    const st = byGcc.get(gccKey(r.adm_app_id)); if (!st) continue
    check(st, 'course', r, Number(r.amount_paid) || 0, r.for_month, r.year)
  }
  for (const r of flatRows) {
    if (!r.paid || r.reverted || !inSession(r.month, r.year, session)) continue
    const st = byGcc.get(gccKey(r.adm_app_id)); if (!st) continue
    if (hasOverride(overrideGccs, st.gcc_no, session)) continue   // a custom flat fee is set for this student in THIS session
    check(st, 'flat', r, Number(r.amount) || 0, r.month, r.year)
  }
  // Likely wrong record: every matched payment points at ONE other type and
  // none was at the recorded type's rate.
  const suspects = [...stats.values()].map(x => {
    const types = Object.keys(x.other)
    return types.length === 1 && x.own === 0 ? { student: x.student, recorded: x.student.hostel_type || 'Day Scholar', likely: types[0], count: x.other[types[0]], total: x.total, lastMonth: x.last ? { month: x.last.month, year: x.last.year } : null, hasHistory: (history.get(gccKey(x.student.gcc_no)) || []).length > 0 } : null
  }).filter(Boolean).sort((a, b) => b.count - a.count)
  return { issues: issues.sort((a, b) => b.shortBy - a.shortBy), reviewed, suspects }
}

// Auto-detect each student's real hostel type from their payments and hostel bed
// (see lib/feeTypeDetect.js). courseRows / flatRows: the payment rows to read.
export async function loadFeeTypeScan({ students, courseRows, flatRows }) {
  const ids = students.length === 1 && students[0].id != null ? [String(students[0].id)] : null
  const [{ data: structures, error }, { data: ov }, beds] = await Promise.all([
    supabase.from('fee_structures').select('session_year, course, batch, hostel_type, flat_fee, course_fee'),
    supabase.from('student_fee_overrides').select('gcc_no, session_year'),
    loadActiveBeds(ids),
  ])
  if (error) throw new Error(error.message)
  const overrideGccs = new Set((ov || []).map(o => overrideKey(o.gcc_no, o.session_year)))
  const resolver = await getAddonResolver()
  const rateOf = ({ session, course, batch, type, field, student }) => { const b = rateFrom(structures || [], { session, course, batch, type, field }); return b > 0 && student ? b + resolver.amount(student, session) : b }
  // A single student's bed set only holds that student, so "no bed" cannot be told from "not loaded" — treat as unknown.
  return detectFeeTypes({ students, courseRows, flatRows, rateOf, beds: ids ? (beds && beds.size ? beds : null) : beds, overrideGccs })
}

// Month-by-month check of every active student's payments against the rate for their course and the
// hostel type in force that month (see lib/monthlyFeeCheck.js). Students with a custom flat fee have
// their flat-fee months left out, since the standard flat rate does not apply to them.
export async function loadMonthlyFeeScan({ students, courseRows, flatRows }) {
  const [{ data: structures, error }, { data: ov }, { map: history }, { map: courseHist }] = await Promise.all([
    supabase.from('fee_structures').select('session_year, course, batch, hostel_type, flat_fee, course_fee'),
    supabase.from('student_fee_overrides').select('gcc_no, session_year'),
    loadHostelHistory(),
    loadAllCourseHistory(),
  ])
  if (error) throw new Error(error.message)
  const overrideGccs = new Set((ov || []).map(o => overrideKey(o.gcc_no, o.session_year)))
  const resolver = await getAddonResolver()
  const rateOf = ({ session, course, batch, type, field, student }) => { const b = rateFrom(structures || [], { session, course, batch, type, field }); return b > 0 && student ? b + resolver.amount(student, session) : b }
  const typeAt = (st, month, year) => typeOnMonth(st, history.get(gccKey(st.gcc_no)), month, year)
  const flat = (flatRows || []).filter(r => !hasOverride(overrideGccs, r.adm_app_id, sessionOfMonthYear(r.month, r.year)))
  const courseAt = (st, month, year) => courseOnMonth(st, courseHist.get(gccKey(st.gcc_no)), month, year)
  return checkMonthlyFees({ students, courseRows, flatRows: flat, rateOf, typeAt, courseAt })
}

export async function loadWrongRateScan({ students, courseRows, flatRows, session }) {
  const [{ data: structures, error }, { data: ov }, { map: history }, { map: courseHistory }] = await Promise.all([
    supabase.from('fee_structures').select('session_year, course, batch, hostel_type, flat_fee, course_fee'),
    supabase.from('student_fee_overrides').select('gcc_no, session_year'),
    loadHostelHistory(),
    loadAllCourseHistory(),
  ])
  if (error) throw new Error(error.message)
  const overrideGccs = new Set((ov || []).map(o => overrideKey(o.gcc_no, o.session_year)))
  const resolver = await getAddonResolver()
  return scanWrongRatePayments({ students, structures: structures || [], courseRows, flatRows, overrideGccs, session, history, courseHistory, addonOf: (st, sess) => resolver.amount(st, sess) })
}

// Pending wrong-hostel-type approvals + record/bed conflicts, for the tab badge.
export async function countHostelIssues(students) {
  const [{ count }, bed] = await Promise.all([
    supabase.from('fee_concessions').select('id', { count: 'exact', head: true }).eq('status', 'pending').eq('reason', HOSTEL_MISMATCH_REASON),
    scanBedConflicts(students).catch(() => ({ rows: [] })),
  ])
  return (count || 0) + (bed.rows?.length || 0)
}

export async function loadHostelAudit() {
  const { data, error } = await supabase.from('audit_log').select('*').in('action', ['fee_hostel_issue_approved', 'hostel_type_corrected', 'hostel_type_changed', 'hostel_type_change_undone']).order('created_at', { ascending: false }).limit(100)
  if (error) return []
  return (data || []).map(a => { let v = {}; try { v = typeof a.new_values === 'string' ? JSON.parse(a.new_values) : (a.new_values || {}) } catch { /* not JSON */ } return { ...a, v } })
}
