// feeEngine.js
// ─────────────────────────────────────────────────────────────────────────────
//  SINGLE SOURCE OF TRUTH for all fee logic across GNSI Portal
// ─────────────────────────────────────────────────────────────────────────────

import { validateFeeCollection, revertReasonError } from './lib/feeControls'
import { countHouseOccupancy } from './lib/houseOccupancy'
import { MAX_FEE_AMOUNT, assertSaneAmount, assertSanePayDate } from './lib/feeValidation'
import { balanceSuffix, balanceRowId, excludeRepeaterFees } from './lib/feeMath'
import { applyPaymentToPlan, removePaymentFromPlan, planDone } from './lib/planPayments'
import { getInstitute, sysOr } from './systemSettings'
import { shapeOverride, hasAnyOverride, applyFeeOverride } from './lib/studentFeeSetup'
import { supabase } from './supabase'
import { canonicalBatch, normalizeCourse, courseOf, courseBatchLists, BATCH_ALIASES } from './courseMap'
import { batchKeysFor, pickFeeRow } from './feeRateLookup'
import { ADDON_SETTING_KEY, parseAddonMap, addonFor, withAddon, applyAddon, isCombinedByRecord, isCombinedTag } from './feeAddon'
import { printFeeReceipt, sectionsToItems } from './premiumReceipt'
import { recordConcession, clearConcession } from './feeConcessions'
import { findRecentOtherCollection, RECENT_CLASH_MINUTES } from './feePresence'
import { fileFeeRequest, openRequestsFor, requestKeys, isMissingRequestsTable, REQUESTS_SETUP_MSG, lowFeeWaUrl, notifyAdminAuto } from './feeRequests'

// ═══════════════════════════════════════════════════════════════════════════
// 1. LEGACY HARDCODED RATES  (kept as fallback only — DB is now source of truth)
// ═══════════════════════════════════════════════════════════════════════════

export const FLAT_RATES = {
  'Boarder':     5500,
  'Day Boarder': 4000,
  'Day Scholar': 2000,
}

export const COURSE_RATES = {
  Navodaya: { 'Boarder': 4500, 'Day Boarder': 3500, 'Day Scholar': 2500 },
  Sainik:   { 'Boarder': 5000, 'Day Boarder': 4000, 'Day Scholar': 3000 },
  Foundation: { 'Boarder': 4000, 'Day Boarder': 3000, 'Day Scholar': 2000 },
  'Combined Course': { 'Boarder': 5500, 'Day Boarder': 4500, 'Day Scholar': 3000 },
}

export const ADM_FEE_BASE   = 6000
export const PROSPECTUS_FEE = 200

// ═══════════════════════════════════════════════════════════════════════════
// 2. CONSTANTS
// ═══════════════════════════════════════════════════════════════════════════

export const TABLES = {
  students:           'students',
  admissions:         'admissions',
  fees:               'fee_invoices',
  feeInvoices:        'fee_invoices',
  feePayments:        'fee_payments',
  admFeeCollections:  'adm_fee_collections',
  admFlatFees:        'adm_flat_fees',
  admCourseFees:      'adm_course_fees',
  accounts:           'accounts',
  feeStructures:      'fee_structures',
  studentFeeOverrides:'student_fee_overrides',   // ← NEW
  feeActionRequests:  'fee_action_requests',      // ← NEW — dual-control revert/delete queue
}

export const INVOICE_STATUS = {
  PENDING: 'Pending', PARTIAL: 'Partial', PAID: 'Paid',
  OVERDUE: 'Overdue', WAIVED: 'Waived',  CANCELLED: 'Cancelled',
}

export const PAYMENT_METHODS = ['Cash', 'UPI', 'Cheque', 'Bank Transfer', 'DD', 'Other']
export const PAY_MODES        = PAYMENT_METHODS

export const MONTHS_LIST = [
  'April','May','June','July','August','September',
  'October','November','December','January','February','March',
]

// Follows System Settings → Basic Info (these are the defaults until set).
export const INSTITUTE = {
  get name()    { return getInstitute().name },
  short:   'GNSI',
  get address() { return sysOr('school_address', 'Khangabok, Thoubal District, Manipur') },
  get phone()   { return sysOr('school_phone', '') },
}

export const CURRENT_YEAR = (() => {
  const m = new Date().getMonth() + 1
  const y = new Date().getFullYear()
  return m >= 4 ? y : y - 1
})()

export const COURSE_STRUCTURE = courseBatchLists()   // one standard list, in courseMap.js

// ✦ Session-year format normalizer — canonicalizes to "YYYY-YYYY".
//   Some older student/admission records store session as "2026-27"
//   (2-digit end year) instead of "2026-2027" (4-digit), which caused
//   getFeeRates' exact-string match against fee_structures.session_year
//   to silently miss configured rows and fall back to legacy rates.
//   All session_year lookups/writes should pass through this first.
export const normalizeSessionYear = (sessionYear) => {
  if (!sessionYear || typeof sessionYear !== 'string') return sessionYear
  const m = sessionYear.match(/^(\d{4})-(\d{2}|\d{4})$/)
  if (!m) return sessionYear
  const startYear = parseInt(m[1], 10)
  const endPart = m[2]
  const endYear = endPart.length === 4 ? parseInt(endPart, 10) : startYear + 1
  return `${startYear}-${endYear}`
}

// ═══════════════════════════════════════════════════════════════════════════
// 3. FORMATTERS
// ═══════════════════════════════════════════════════════════════════════════

export const fmt = n =>
  '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')

export const fmtMoney = fmt

export const fmtDate = d =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'

export const fmtMonth = m => {
  if (!m) return ''
  const [y, mo] = m.split('-')
  return new Date(y, parseInt(mo) - 1).toLocaleString('default', { month: 'long', year: 'numeric' })
}

// LOCAL-DATE FIX: toISOString() returns the UTC date, which lags a day behind
// IST between 12:00 AM and 5:30 AM. This caused payDate (used when SAVING a
// payment) to disagree with todayStr in Fees.jsx's dashboard (used when
// FILTERING "today's collection"), so a payment saved as "today" could be
// invisible on the dashboard until the next day. en-CA locale formats as
// YYYY-MM-DD in the browser's local timezone — same method used everywhere
// else in the app (Fees.jsx dashboard, Accounts.jsx) — so this must match.
export const today = () => new Date().toLocaleDateString('en-CA')

export const gccStr = v => String(parseInt(v) || 0)

// ── Accounting controls (migration 20261032) ────────────────────────────────
// null = the migration has not been run yet: nothing below changes behaviour. Cached for a minute.
let _feeControls = { at: 0, value: undefined }
export const getFeeControls = async (force = false) => {
  if (!force && _feeControls.value !== undefined && Date.now() - _feeControls.at < 60_000) return _feeControls.value
  let value = null
  try {
    const { data, error } = await supabase.from('fee_controls').select('*').eq('id', 1).maybeSingle()
    if (!error && data) value = data
  } catch { /* table not there yet */ }
  _feeControls = { at: Date.now(), value }
  return value
}

export const rcptNo = (prefix = 'INV') => {
  const d = new Date()
  const stamp = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
    String(d.getHours()).padStart(2, '0'),
    String(d.getMinutes()).padStart(2, '0'),
    String(d.getSeconds()).padStart(2, '0'),
  ].join('')
  // Random suffix: two counters saving in the same second still get different
  // numbers. The database also refuses one receipt number for two students
  // (20261128_fee_loophole_fixes_2.sql).
  const suffix = Math.floor(Math.random() * 46656).toString(36).toUpperCase().padStart(3, '0')
  return `${prefix}-${stamp}-${suffix}`
}

// Money sanity (assertSaneAmount / assertSanePayDate) lives in lib/feeValidation.js so it can be unit-tested.
export { MAX_FEE_AMOUNT, assertSaneAmount, assertSanePayDate }

// Corrections must be traceable: the audit record is written FIRST and the
// change is refused if it cannot be saved (previously a failed audit write was
// only a console warning, so a correction could leave no trace).
const MIN_REASON = 5
const requireReason = (reason) => {
  const r = String(reason || '').trim()
  if (r.length < MIN_REASON) throw new Error('Give a proper reason for the correction (at least 5 characters).')
  return r
}
const writeAuditOrThrow = async (entry) => {
  const { error } = await supabase.from('audit_log').insert({ ...entry, created_at: new Date().toISOString() })
  if (error) throw new Error('Could not save the audit record, so nothing was changed: ' + error.message)
}

// ═══════════════════════════════════════════════════════════════════════════
// 4. FEE RATE HELPERS  — DB-fetched (fee_structures + student_fee_overrides)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * In-memory caches — both cleared on save via clearFeeRateCache().
 *
 * ✦ Fix: clearFeeRateCache() only runs in the SAME browser tab/session that
 * made the edit (FeeSetup.jsx and FeeCollectionModal's override editor both
 * call it after their own writes). If a second admin has Fees.jsx or
 * FeeCollectionModal already open in another tab/device when the first
 * admin edits fee_structures or a student override, the second admin's
 * client keeps serving whatever it already cached — potentially for the
 * rest of their session — with no way to know it's stale. There's no
 * cross-client invalidation channel here (would need realtime/pub-sub), so
 * as a bounded mitigation each cache entry now carries a fetch timestamp
 * and is treated as expired after RATE_CACHE_TTL_MS, forcing a fresh fetch
 * periodically even without an explicit clear. This doesn't make stale
 * reads impossible, only bounds how long they can persist.
 */
const RATE_CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutes
const _rateCache     = {}   // key = session__course__batch__hostel -> { ...rates, _cachedAt }
const _overrideCache = {}   // key = gcc__session -> { value, _cachedAt }
const _overrideSessions = {} // session -> { at, promise } — every override of that session, loaded in one go

const _isFresh = (cachedAt) => typeof cachedAt === 'number' && (Date.now() - cachedAt) < RATE_CACHE_TTL_MS

// ─── Combined Course monthly add-on (see feeAddon.js) ─────────────────────────
let _addonCache = { at: 0, map: null }
const _loadAddonMap = async () => {
  if (_addonCache.map && _isFresh(_addonCache.at)) return _addonCache.map
  let map = {}
  try {
    const { data } = await supabase.from('system_settings').select('value').eq('key', ADDON_SETTING_KEY).maybeSingle()
    map = parseAddonMap(data?.value)
  } catch { /* no setting / no access → no add-on */ }
  _addonCache = { at: Date.now(), map }
  return map
}
// Students the Exams module files under a Combined tag (student_secondary_batches) — e.g. a Sainik or Navodaya
// student who also sits the other course's papers. Keyed by GCC number; loaded once and cached.
let _taggedCache = { at: 0, set: null, list: [] }
const _gccKey = g => { const n = parseInt(String(g ?? '').replace(/\D/g, ''), 10); return Number.isFinite(n) ? String(n) : '' }
const _loadCombinedTagged = async () => {
  if (_taggedCache.set && _isFresh(_taggedCache.at)) return _taggedCache
  let list = []
  try {
    const { data: tags } = await supabase.from('student_secondary_batches').select('student_id, batch')
    const ids = [...new Set((tags || []).filter(t => isCombinedTag(t.batch)).map(t => t.student_id))]
    for (let i = 0; i < ids.length; i += 100) {
      const { data: studs } = await supabase.from('students').select('id, name, gcc_no, course, batch, status').in('id', ids.slice(i, i + 100))
      list.push(...(studs || []))
    }
  } catch { /* no access / table missing → nobody tagged */ }
  _taggedCache = { at: Date.now(), set: new Set(list.map(s => _gccKey(s.gcc_no)).filter(Boolean)), list }
  return _taggedCache
}

/**
 * Is this student charged the Combined add-on, and why? Automatic — nobody is ticked by hand:
 *   'course' → their record says Combined (course field, or a batch naming the Combined course)
 *   'exam'   → the Exams module tags them as appearing in the Combined papers
 */
export const getAddonStatus = async ({ sessionYear, course, batch, gccNo }) => {
  const byRecord = isCombinedByRecord(course, batch)
  const byExam = !byRecord && !!gccNo && (await _loadCombinedTagged()).set.has(_gccKey(gccNo))
  const eligible = byRecord || byExam
  return { eligible, byRecord, byExam, reason: byRecord ? 'course' : 'exam', amount: eligible ? await getCombinedAddonFee(sessionYear) : 0 }
}

/**
 * Synchronous add-on lookup for screens that handle many students (checks, fixers, lists).
 * Loads the amounts and the Exam tags once; then eligible(student) → 'course' | 'exam' | '' and
 * amount(student, session) → ₹ per month. Same rules as getAddonStatus / getFeeRates.
 */
export const getAddonResolver = async () => {
  const [map, tagged] = await Promise.all([_loadAddonMap(), _loadCombinedTagged()])
  const eligible = s => isCombinedByRecord(s?.course, s?.batch) ? 'course' : (tagged.set.has(_gccKey(s?.gcc_no)) ? 'exam' : '')
  return { eligible, amount: (s, session) => eligible(s) ? addonFor(map, normalizeSessionYear(session)) : 0 }
}

/** Everyone currently charged the add-on (for the Fee Setup card): by record and by Exams tag. */
export const listAddonStudents = async (students) => {
  const tagged = (await _loadCombinedTagged()).list
  const byRecord = (students || []).filter(s => isCombinedByRecord(s.course, s.batch))
  const have = new Set(byRecord.map(s => _gccKey(s.gcc_no)))
  const byExam = tagged.filter(s => !have.has(_gccKey(s.gcc_no)) && !/dropout/i.test(s.status || ''))
  return { byRecord, byExam }
}

/** Monthly add-on (₹) charged to Combined Course students in this session; 0 if none is set. */
export const getCombinedAddonFee = async (sessionYear) => addonFor(await _loadAddonMap(), normalizeSessionYear(sessionYear))
/** Admin: set (or clear with 0) the add-on for a session. Reads the stored map fresh and refuses to overwrite it if that read fails. */
export const saveCombinedAddonFee = async (sessionYear, amount) => {
  const session = normalizeSessionYear(sessionYear)
  const { data, error: readErr } = await supabase.from('system_settings').select('value').eq('key', ADDON_SETTING_KEY).maybeSingle()
  if (readErr) return { error: readErr }
  const next = withAddon(parseAddonMap(data?.value), session, amount)
  const { error } = await supabase.from('system_settings').upsert({ key: ADDON_SETTING_KEY, value: JSON.stringify(next) }, { onConflict: 'key' })
  if (!error) clearFeeRateCache()
  return { error: error || null, map: next }
}

/** Clear both caches (call after saving fee_structures or student_fee_overrides) */
export const clearFeeRateCache = () => {
  _addonCache = { at: 0, map: null }
  _taggedCache = { at: 0, set: null, list: [] }
  Object.keys(_rateCache).forEach(k => delete _rateCache[k])
  Object.keys(_overrideCache).forEach(k => delete _overrideCache[k])
  Object.keys(_overrideSessions).forEach(k => delete _overrideSessions[k])
}

// ─── 4a. Per-student flat fee override ───────────────────────────────────────

// A student's custom fee setup: see lib/studentFeeSetup.js
export { shapeOverride, hasAnyOverride, applyFeeOverride }
const numOrNull = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? null : Number(v)

/**
 * Fetch a student's custom fee setup (flat / course / admission) for a session.
 * Returns null if the student has none (= everything at the standard rate).
 */
export const getStudentFlatFeeOverride = async (gccNo, sessionYear = `${CURRENT_YEAR}-${CURRENT_YEAR + 1}`) => {
  sessionYear = normalizeSessionYear(sessionYear)
  const key = `${gccNo}__${sessionYear}`
  const cached = _overrideCache[key]
  if (cached !== undefined && _isFresh(cached._cachedAt)) return cached.value

  // Overrides are few (only students with a special flat fee), but screens ask
  // for every student one by one. Load all of the session's overrides in one
  // request and answer each student from that, instead of one request each.
  const loaded = _overrideSessions[sessionYear]
  if (!loaded || !_isFresh(loaded.at)) {
    const promise = (async () => {
      const rows = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from(TABLES.studentFeeOverrides)
          .select('*')   // all columns: course/admission overrides only exist once 20261110_student_fee_setup.sql has run
          .eq('session_year', sessionYear)
          .order('gcc_no')
          .range(from, from + 999)
        if (error) return null
        rows.push(...(data || []))
        if (!data || data.length < 1000) break
      }
      return new Map(rows.map(r => [String(r.gcc_no), shapeOverride(r)]))
    })()
    _overrideSessions[sessionYear] = { at: Date.now(), promise }
  }
  const map = await _overrideSessions[sessionYear].promise
  if (!map) {
    // The bulk load failed — drop it and ask for this one student directly.
    delete _overrideSessions[sessionYear]
    const { data } = await supabase
      .from(TABLES.studentFeeOverrides)
      .select('*')
      .eq('gcc_no', gccNo)
      .eq('session_year', sessionYear)
      .maybeSingle()
    return data ? shapeOverride(data) : null
  }
  const result = map.get(String(gccNo)) ?? null
  _overrideCache[key] = { value: result, _cachedAt: Date.now() }
  return result
}

/**
 * Set a student's custom fee setup for a session.
 * fees = { flat, course, admission } — a number sets a custom amount, null / '' /
 * undefined leaves that fee at the standard rate. If all three are empty the
 * student's row is removed (back to the default).
 */
export const saveStudentFeeOverride = async (gccNo, sessionYear, fees = {}, reason = '', updatedBy = '') => {
  sessionYear = normalizeSessionYear(sessionYear)
  const flat = numOrNull(fees.flat), course = numOrNull(fees.course), admission = numOrNull(fees.admission)
  for (const v of [flat, course, admission]) if (v !== null && v < 0) throw new Error('A fee cannot be negative.')
  if (flat === null && course === null && admission === null) {
    const { error } = await supabase.from(TABLES.studentFeeOverrides).delete().eq('gcc_no', gccNo).eq('session_year', sessionYear)
    if (error) throw error
  } else {
    const { error } = await supabase
      .from(TABLES.studentFeeOverrides)
      .upsert(
        { gcc_no: gccNo, session_year: sessionYear, flat_fee_override: flat, course_fee_override: course, admission_fee_override: admission, reason, updated_by: updatedBy },
        { onConflict: 'gcc_no,session_year', ignoreDuplicates: false }
      )
    if (error) {
      const missing = /course_fee_override|admission_fee_override|null value|flat_fee_override/i.test(error.message || '')
      throw new Error(missing ? 'Custom course/admission fees need the database update 20261110_student_fee_setup.sql — run it in Supabase (SQL editor) first.' : error.message)
    }
  }
  // Bust the override caches for this student and this session's bulk copy
  delete _overrideCache[`${gccNo}__${sessionYear}`]
  delete _overrideSessions[sessionYear]
}

/**
 * Save (upsert) a per-student flat fee override — keeps any course/admission
 * override the student already has. Pass null / undefined to REMOVE only the
 * flat override (the row goes away when nothing custom is left).
 */
export const saveStudentFlatFeeOverride = async (gccNo, sessionYear, flatFeeOverride, reason = '', updatedBy = '') => {
  sessionYear = normalizeSessionYear(sessionYear)
  const { data } = await supabase.from(TABLES.studentFeeOverrides).select('*').eq('gcc_no', gccNo).eq('session_year', sessionYear).maybeSingle()
  const cur = data ? shapeOverride(data) : { course_fee_override: null, admission_fee_override: null, reason: '' }
  const removing = flatFeeOverride === null || flatFeeOverride === undefined
  await saveStudentFeeOverride(gccNo, sessionYear,
    { flat: removing ? null : flatFeeOverride, course: cur.course_fee_override, admission: cur.admission_fee_override },
    removing ? (cur.reason || '') : reason, updatedBy)
}

// ─── 4b. Structural rates ─────────────────────────────────────────────────────

/**
 * Fetch flat_fee, course_fee, admission_fee from fee_structures.
 * Falls back to legacy FLAT_RATES / COURSE_RATES if not configured in DB.
 *
 * ✦ NEW: if gccNo is supplied, checks student_fee_overrides first and
 *        substitutes flatFee with the override value when present.
 *
 * ✦ Bug fix #4: previously this fell back to hardcoded legacy rates with
 *   zero indication anything unusual happened — a newly-added course/batch/
 *   hostel combo not yet configured in Fee Setup would silently bill the
 *   old hardcoded amount. Now returns `usingFallbackRates: true` and logs a
 *   console.warn whenever fee_structures has no row for this combo, so
 *   callers (and anyone watching the console) can tell the amount shown
 *   isn't actually configured yet. Existing callers that only destructure
 *   { flatFee, courseFee, admissionFee } are unaffected — this is an
 *   additive field, not a shape change.
 */
export const getFeeRates = async (
  sessionYear = `${CURRENT_YEAR}-${CURRENT_YEAR + 1}`,
  course      = '',
  batch       = '',
  hostelType  = 'Day Scholar',
  gccNo       = null,   // ← NEW optional param
) => {
  sessionYear = normalizeSessionYear(sessionYear)
  // Standard names, so "UDAAN", "Udaan — ENG" or the old "Elite" / "Prime"
  // (and a blank course on a Foundation batch) find the Udaan / Pragati rows
  // in Fee Setup instead of falling back to the old hardcoded rates.
  const rawCourse = course, rawBatch = batch
  batch = canonicalBatch(batch)
  const batchCourse = courseOf({ batch })
  course = normalizeCourse(course) || (batchCourse !== 'Unassigned' ? batchCourse : String(course || '').trim())
  const structKey = `${sessionYear}__${course}__${batch}__${hostelType}`

  // Fetch structural rates (cached, subject to RATE_CACHE_TTL_MS — see cache
  // declaration above for why this isn't a permanent cache)
  if (!_rateCache[structKey] || !_isFresh(_rateCache[structKey]._cachedAt)) {
    const courseKeys = [...new Set([course, rawCourse].filter(v => v != null))]
    const batchKeys = batchKeysFor({ course, batch, rawBatch, aliases: BATCH_ALIASES[batch] || [] })
    const { data: matches } = await supabase
      .from(TABLES.feeStructures)
      .select('flat_fee, course_fee, admission_fee, course, batch')
      .eq('session_year', sessionYear)
      .in('course',       courseKeys.length ? courseKeys : [''])
      .in('batch',        batchKeys.length ? batchKeys : [''])
      .eq('hostel_type',  hostelType)
    // Prefer the row saved under the standard names.
    let data = pickFeeRow(matches, { course, batch })

    // ✦ Batch-less fallback: if batch wasn't supplied (student record has no
    //   batch assigned yet), the exact match above can never succeed because
    //   Fee Setup always writes real batch names. Rather than drop straight
    //   to hardcoded legacy rates, try any configured row for this
    //   session/course/hostel regardless of batch — closer to the real
    //   configured rate than the static fallback constants. This does NOT
    //   fix the underlying missing-batch data; it's a stopgap so billing
    //   isn't silently stale while that gets cleaned up.
    let usedBatchlessFallback = false
    if (!data && !batch) {
      const { data: anyBatchRow } = await supabase
        .from(TABLES.feeStructures)
        .select('flat_fee, course_fee, admission_fee')
        .eq('session_year', sessionYear)
        .eq('course',       course)
        .eq('hostel_type',  hostelType)
        .limit(1)
        .maybeSingle()
      if (anyBatchRow) {
        data = anyBatchRow
        usedBatchlessFallback = true
      }
    }

    const usingFallbackRates = !data
    if (usingFallbackRates) {
      console.warn(
        `getFeeRates: no fee_structures row for session=${sessionYear} course=${course} ` +
        `batch=${batch} hostelType=${hostelType} — falling back to legacy hardcoded rates. ` +
        `Configure this combination in Fee Setup to avoid billing stale amounts.`
      )
    } else if (usedBatchlessFallback) {
      console.warn(
        `getFeeRates: student has no batch set (session=${sessionYear} course=${course} ` +
        `hostelType=${hostelType}) — used a configured rate from another batch in this ` +
        `course/hostel as a stopgap. Assign this student a batch to bill the correct amount.`
      )
    }

    _rateCache[structKey] = {
      flatFee:      data?.flat_fee      ?? FLAT_RATES[hostelType]             ?? 0,
      courseFee:    data?.course_fee    ?? COURSE_RATES[course]?.[hostelType] ?? 0,
      admissionFee: data?.admission_fee ?? ADM_FEE_BASE,
      usingFallbackRates,
      usedBatchlessFallback,
      _cachedAt: Date.now(),
    }
  }

  // Strip the internal cache-bookkeeping field before returning — callers
  // that spread/serialize this object (e.g. into React state, JSON, or a
  // fee_structures upsert) shouldn't see or persist it.
  const { _cachedAt, ...rates } = _rateCache[structKey]

  // ✦ Combined Course add-on: added to the monthly amounts (before any per-student override)
  {
    const a = await getAddonStatus({ sessionYear, course, batch: rawBatch, gccNo })
    if (a.eligible) Object.assign(rates, applyAddon(rates, true, a.amount, a.reason))
  }

  // ✦ Apply the student's custom fee setup if gcc supplied. Only the fees the admin
  //   actually set are replaced; anything left empty stays at the standard rate.
  if (gccNo) {
    const override = await getStudentFlatFeeOverride(gccNo, sessionYear)
    if (hasAnyOverride(override)) {
      Object.assign(rates, applyFeeOverride(rates, override))
      if (override.flat_fee_override !== null) rates.flatFeeOverride = override   // attach metadata so callers can show badge
      rates.feeOverride = override         // any custom fee set for this student
    }
  }

  return rates
}

/** Async — returns flat fee amount for this student (respects override) */
export const getFlatFeeAmt = async (hostelType, course, batch, sessionYear = `${CURRENT_YEAR}-${CURRENT_YEAR + 1}`, gccNo = null) => {
  const r = await getFeeRates(sessionYear, course, batch, hostelType, gccNo)
  return r.flatFee
}

/**
 * Sync — quick flat fee estimate using the legacy hardcoded rate tables only
 * (no DB lookup, no per-student override). For inline/render-time aggregates
 * (dashboard totals, running sums in reduce/useMemo) where awaiting a DB
 * round-trip per row isn't practical. NOT for actual billing/invoicing —
 * those must use the async getFlatFeeAmt so overrides are respected.
 */
export const getFlatFeeAmtSync = (hostelType, course) => {
  if (course && COURSE_RATES[course]?.[hostelType] != null) return COURSE_RATES[course][hostelType]
  return FLAT_RATES[hostelType] ?? 0
}

/** Async — returns course fee amount for this student */
export const getCourseFeeAmt = async (hostelType, course, batch, sessionYear = `${CURRENT_YEAR}-${CURRENT_YEAR + 1}`) => {
  const r = await getFeeRates(sessionYear, course, batch, hostelType)
  return r.courseFee
}

// ─── Flat-fee month helpers ───────────────────────────────────────────────────

export const FLAT_FEE_MONTHS = ['February', 'March']
export const isFlatFeeMonth   = (month) => FLAT_FEE_MONTHS.includes(month)
export const isCourseFeeMonth = (month) => !FLAT_FEE_MONTHS.includes(month)

// ✦ Single source of truth for "which calendar year does this named fee
// month belong to." A session runs April→March, so April–December fall in
// the session's start year and January–March in the year after.
//
// Previously this was worked out from TODAY's date ("if the month is later
// in the calendar than now, it was last year"), which is a rolling
// 12-month window, not a session. In September 2026 that dated this
// session's February/March flat fee as Feb/Mar 2026 (last session) and put
// Oct–Dec 2025 and Jan 2026 (also last session) into this session's
// course-fee dues. Both helpers below now follow the session.
export const sessionStartYear = (sessionYear) => {
  const m = String(normalizeSessionYear(sessionYear) || '').match(/^(\d{4})-/)
  return m ? parseInt(m[1], 10) : CURRENT_YEAR
}

export const feeMonthYearForSession = (monthName, sessionYear = getSessionYear()) => {
  const start = sessionStartYear(sessionYear)
  const calMonth = new Date(`${monthName} 1, ${start}`).getMonth() + 1
  return calMonth >= 4 ? start : start + 1
}

// Same rule, for the session that contains referenceDate.
export const resolveFeeMonthYear = (monthName, referenceDate = new Date()) => {
  const y = referenceDate.getFullYear()
  const start = referenceDate.getMonth() + 1 >= 4 ? y : y - 1
  return feeMonthYearForSession(monthName, `${start}-${start + 1}`)
}

/**
 * Async — returns ONLY flat fee months (Feb & Mar) for the session.
 * Respects per-student override when gccNo is supplied.
 *
 * ✦ NEW: admissionDate (YYYY-MM-DD or Date) — when supplied, any flat-fee
 *        month that ENDED before the student's admission date is excluded.
 *        This stops repeaters/late admissions from being billed for months
 *        that predate when they actually joined. When admissionDate is not
 *        supplied (student record still missing it), behavior is unchanged
 *        from before — every caller should be moving toward always passing
 *        it now that admission_date is a required field going forward.
 */
export const getFlatFees = async (hostelType, course, batch, sessionYear = `${CURRENT_YEAR}-${CURRENT_YEAR + 1}`, gccNo = null, admissionDate = null) => {
  const amount = await getFlatFeeAmt(hostelType, course, batch, sessionYear, gccNo)
  const admDate = admissionDate ? new Date(admissionDate) : null

  return FLAT_FEE_MONTHS.map(month => {
    const year = feeMonthYearForSession(month, sessionYear)
    return {
      id: `flat_${month.slice(0, 3).toLowerCase()}_${year}`,
      month, year, amount, hostelType,
    }
  }).filter(f => {
    if (!admDate || isNaN(admDate.getTime())) return true
    // Last calendar day of the fee month — student owes this month's fee
    // only if they'd already joined by the time that month ended.
    const feeMonthIdx = new Date(`${f.month} 1, ${f.year}`).getMonth()
    const feeMonthEnd = new Date(f.year, feeMonthIdx + 1, 0)
    return feeMonthEnd >= admDate
  })
}

/**
 * True if the given fee month (name + calendar year) ENDED before the
 * student's admission date — i.e. the student hadn't joined yet during
 * that month, so it shouldn't be billed.
 *
 * Shares the exact rule getFlatFees() already uses internally (line ~314
 * above) so flat fee and course fee agree on what counts as "before
 * admission." Course fee has no auto-generated month list the way flat
 * fee does (staff pick the month manually via a dropdown), so this is
 * exposed standalone for FeeCollectionModal to call per-selection rather
 * than baked into a list-filter like getFlatFees.
 *
 * Returns false (never blocks) if admissionDate is missing/invalid —
 * same fail-open behavior as getFlatFees when admission_date isn't set yet.
 */
export const isPreAdmissionMonth = (monthName, year, admissionDate) => {
  if (!admissionDate) return false
  const admDate = new Date(admissionDate)
  if (isNaN(admDate.getTime())) return false
  const monthIdx = MONTHS_LIST.indexOf(monthName)
  if (monthIdx === -1) return false
  const feeMonthIdx = new Date(`${monthName} 1, ${year}`).getMonth()
  const feeMonthEnd = new Date(year, feeMonthIdx + 1, 0)
  return feeMonthEnd < admDate
}

export const getSessionYear = () => `${CURRENT_YEAR}-${CURRENT_YEAR + 1}`

// ═══════════════════════════════════════════════════════════════════════════
// 5. SOURCE REF HELPERS
// ═══════════════════════════════════════════════════════════════════════════

export const sourceRef = {
  admission:  (gcc)                    => `adm_${gcc}`,
  admItem:    (gcc, itemName)          => `adm_item_${gcc}_${itemName.toLowerCase().replace(/\s+/g, '_')}`,
  flatFee:    (gcc, month, year, rowId) => `flat_${gcc}_${month.slice(0, 3).toLowerCase()}_${year}${balanceSuffix(rowId)}`,
  courseFee:  (gcc, month, year, rowId) => `course_${gcc}_${month.slice(0, 3).toLowerCase()}_${year}${balanceSuffix(rowId)}`,
  advance:    (gcc, ts)                => `adv_${gcc}_${ts}`,
  invoice:    (gcc, feeType, invMonth) => `${gcc}_${feeType.toLowerCase().replace(/\s+/g, '_')}_${invMonth}`,
}

// ═══════════════════════════════════════════════════════════════════════════
// 6. DUPLICATE-CHECK GUARDS
// ═══════════════════════════════════════════════════════════════════════════

// All three guards read with limit(1) rather than maybeSingle(): maybeSingle()
// returns data=null when MORE than one row matches (an existing duplicate) or
// when the request fails, which read as "not paid yet" and let yet another
// duplicate through. A failed check now throws so the payment stops instead
// of guessing.
const _anyRow = async (query, what) => {
  const { data, error } = await query.limit(1)
  if (error) throw new Error(`Could not check whether ${what} is already paid: ${error.message}`)
  return (data || []).length > 0
}

// Non-reverted rows already holding a month's fee (primary + any balance rows),
// with the amount paid and approved concession — used to take a balance payment.
export const monthFeeRows = async (table, gcc, monthCol, month, year, amtCol) => {
  let q = supabase.from(table).select(`id, ${amtCol}, concession_status, concession_amount`)
    .eq('adm_app_id', gcc).eq(monthCol, month).eq('year', year).eq('reverted', false)
  if (table === TABLES.admFlatFees) q = q.eq('paid', true)
  const { data, error } = await q
  if (error) throw new Error(`Could not read the existing ${month} ${year} payment: ${error.message}`)
  return data || []
}
// Amount still owed on a month (standard − paid − approved concession), never below 0.
const monthBalance = (rows, amtCol, standard) => Math.max(0, Number(standard) - rows.reduce((t, r) =>
  t + (Number(r[amtCol]) || 0) + (r.concession_status === 'approved' ? Number(r.concession_amount) || 0 : 0), 0))

export const checkFlatFeeExists = async (gcc, month, year) =>
  _anyRow(supabase
    .from(TABLES.admFlatFees)
    .select('id')
    .eq('adm_app_id', gcc)
    .eq('month', month)
    .eq('year', year)
    .eq('paid', true)
    .eq('reverted', false), `${month} ${year} flat fee`)

export const checkCourseFeeExists = async (gcc, forMonth, year) =>
  _anyRow(supabase
    .from(TABLES.admCourseFees)
    .select('id')
    .eq('adm_app_id', gcc)
    .eq('for_month', forMonth)
    .eq('year', year)
    .eq('reverted', false), `${forMonth} ${year} course fee`)

/**
 * Fix #2 — Admission Fee and item (dress/prospectus) lines had no
 * server-side duplicate guard; only the modal's client-side "already paid"
 * filter stopped a double-charge, which fails under concurrent staff use or
 * a stale client cache. This mirrors checkFlatFeeExists/checkCourseFeeExists
 * for the admission-side items, keyed the same way collectFee derives rowId
 * so it catches the exact same row a second attempt would try to (re)write.
 */
export const checkAdmItemExists = async (gcc, label) =>
  _anyRow(supabase
    .from(TABLES.admFeeCollections)
    .select('id')
    .eq('adm_app_id', gcc)
    .eq('description', label)
    .eq('reverted', false), label)

// ═══════════════════════════════════════════════════════════════════════════
// 7. ACCOUNTS UPSERT
// ═══════════════════════════════════════════════════════════════════════════

export const upsertAccount = async ({
  entry_date, payment_date, type, category, amount,
  payment_mode, note, source_ref: sRef, source_type,
  is_recurring = false, receipt_url = null,
}) => {
  const resolvedEntryDate = entry_date || today() // local date, matches `today` fixed above
  const { error } = await supabase
    .from(TABLES.accounts)
    .upsert(
      {
        entry_date: resolvedEntryDate,
        // ACTUAL PAYMENT DATE FIX: every fee-driven income row must carry the
        // real payment date too, not just entry_date — falls back to entry_date
        // only if a caller forgets to pass it (should never happen going forward).
        payment_date: payment_date || resolvedEntryDate,
        type, category, amount, payment_mode, note,
        source_ref: sRef, source_type,
        is_recurring, receipt_url,
        // A revert soft-deletes this ledger row (same source_ref/source_type).
        // Collecting the same fee again upserts onto that row, so it must be
        // revived here — otherwise the new payment is saved in the fee table
        // but stays hidden from Accounts income.
        is_soft_deleted: false, deleted_by: null, deleted_at: null,
      },
      { onConflict: 'source_ref,source_type', ignoreDuplicates: false }
    )
  if (error) {
    console.error('upsertAccount error:', error.message)
    throw new Error('Account update failed: ' + error.message)
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 8. FEE INVOICE MIRROR
// ═══════════════════════════════════════════════════════════════════════════

export const mirrorToFeeInvoice = async ({
  gcc, studentId, studentName, course, hostelType, className,
  feeType, amount, payDate, invoiceMonth,
}) => {
  const invRef    = sourceRef.invoice(gcc, feeType, invoiceMonth)
  const sessionYr = getSessionYear()

  try {
    const { data: existing } = await supabase
      .from(TABLES.feeInvoices)
      .select('id, amount_paid, total_amount')
      .eq('source_ref', invRef)
      .maybeSingle()

    if (existing) {
      const newPaid = parseFloat(existing.amount_paid || 0) + amount
      await supabase
        .from(TABLES.feeInvoices)
        .update({ amount_paid: newPaid, amount_due: 0, status: INVOICE_STATUS.PAID, last_payment_at: new Date().toISOString() })
        .eq('id', existing.id)
    } else {
      await supabase.from(TABLES.feeInvoices).insert({
        source_ref: invRef, student_id: studentId, student_name: studentName,
        gcc_no: gcc, course: course || '', hostel_type: hostelType,
        class_name: className || '', session_year: sessionYr,
        invoice_month: invoiceMonth, fee_type: feeType,
        base_amount: amount, discount_amount: 0, penalty_amount: 0,
        total_amount: amount, amount_paid: amount, amount_due: 0,
        due_date: payDate, status: INVOICE_STATUS.PAID,
        generated_at: new Date().toISOString(), generated_by: 'collection',
        last_payment_at: new Date().toISOString(),
      })
    }
  } catch (err) {
    console.error('mirrorToFeeInvoice error:', err.message)
  }
}


// ═══════════════════════════════════════════════════════════════════════════
// 8a. INSTALMENT PLAN SYNC — a fee payment ticks off the student's plan
// ═══════════════════════════════════════════════════════════════════════════
// Best-effort and never blocks a payment: if the plan table is missing or the
// update fails the payment stands and the plan can still be edited by hand.
// `add` = [{ ref, amount, date, receipt }] (ref = fee row id); `removeRef` takes a
// reverted row's money back off the plan.
export const syncInstallmentPlan = async (gcc, { add = [], removeRef = null } = {}) => {
  try {
    const keys = [...new Set([String(gcc), gccStr(gcc)])]
    const { data, error } = await supabase.from('fee_installment_plans').select('*').in('gcc', keys).in('status', ['active', 'completed']).order('created_at', { ascending: false })
    if (error || !data?.length) return
    const plan = (add.length ? data.find(p => p.status === 'active') : data.find(p => (p.installments || []).some(i => (i.payments || []).some(x => x.ref === removeRef)))) || null
    if (!plan) return
    let inst = plan.installments || [], changed = false
    for (const a of add) { const r = applyPaymentToPlan(inst, a); if (r.applied > 0) { inst = r.installments; changed = true } }
    if (removeRef) { const r = removePaymentFromPlan(inst, removeRef); if (r.removed > 0) { inst = r.installments; changed = true } }
    if (!changed) return
    await supabase.from('fee_installment_plans').update({ installments: inst, status: planDone(inst) ? 'completed' : 'active' }).eq('id', plan.id)
  } catch (e) { console.warn('syncInstallmentPlan failed (payment is unaffected):', e?.message || e) }
}

// ═══════════════════════════════════════════════════════════════════════════
// 8b. REVERT FEE COLLECTION — admin-only undo of a single collected item
// ═══════════════════════════════════════════════════════════════════════════
//
// Design: SOFT revert, not delete. The source row stays (reverted=true,
// reverted_at/by/reason recorded) so there's a permanent audit trail of who
// collected it and who undid it and why. It's filtered out of every "paid"
// view and out of every total. The matching `accounts` income entry (the
// double-entry bookkeeping row) IS hard-deleted, since a reverted fee should
// not appear as income in the books.
//
// Requires these columns on adm_fee_collections / adm_flat_fees / adm_course_fees:
//   reverted boolean DEFAULT false NOT NULL, reverted_at timestamptz,
//   reverted_by text, revert_reason text
// (see migration SQL provided alongside this change)
//
// NOTE: this does NOT roll back the `fee_invoices` mirror table. That table
// aggregates by calendar month at save-time and doesn't store enough back-
// reference to safely un-aggregate a single item without risking touching
// the wrong month. It's a reporting mirror, not the source of truth — the
// real ledger (`accounts`) and the source collection tables are both
// corrected here.
export const revertFeeCollection = async ({
  table, id, accountSourceRef = null, accountSourceType = null,
  revertedBy = 'Admin', staffId = null, reason = '',
}) => {
  if (!table || !id) throw new Error('revertFeeCollection: table and id are required')
  const reasonProblem = revertReasonError(reason, await getFeeControls())
  if (reasonProblem) throw new Error(reasonProblem)

  // ✦ staff_id + explicit timestamp on this action, same as collectFee.
  // revertedBy is a display name (kept for backward compatibility with the
  // reverted_by column and existing UI); resolvedStaffId is the stable
  // identifier to attribute the action to, falling back to revertedBy when
  // no separate id is supplied.
  const resolvedStaffId = staffId || revertedBy || 'Unknown'
  const revertedAt = new Date().toISOString()

  // Fetch the row BEFORE updating it, so the audit log can carry the real
  // amount/mode/gcc/student_name of what's being reverted — without this,
  // fee_revert audit entries only ever had source_ref/source_type/reason,
  // leaving Amount and Mode permanently blank in the Activity Log no matter
  // how the display layer parses source_ref (GCC and a description can be
  // recovered from source_ref, but amount and pay_mode never appear in it).
  // Column names differ per table (adm_fee_collections uses amount_paid,
  // adm_flat_fees uses amount; adm_app_id is the GCC column on all three).
  let originalRow = null
  try {
    const { data } = await supabase.from(table).select('*').eq('id', id).maybeSingle()
    originalRow = data || null
  } catch (e) { console.warn('revertFeeCollection: could not fetch original row for audit log', e) }

  // A reversed payment takes its low-fee concession with it (the row id is
  // reused if the month is collected again). Best-effort; never blocks.
  if (table === TABLES.admFlatFees || table === TABLES.admCourseFees) {
    try {
      await supabase.from(table).update({ concession_status: null, concession_amount: 0 }).eq('id', id)
      await supabase.from('fee_concessions').delete().eq('fee_table', table).eq('fee_row_id', String(id))
    } catch { /* table/columns not there yet */ }
  }

  const updates = {
    reverted: true,
    reverted_at: revertedAt,
    reverted_by: revertedBy,
    revert_reason: reason || null,
  }
  // Flat fees are also gated on `paid` everywhere else in the app —
  // flip it so every existing filter keeps working with zero other changes.
  if (table === TABLES.admFlatFees) updates.paid = false

  const { error } = await supabase.from(table).update(updates).eq('id', id)
  if (error) throw error
  if ((table === TABLES.admFlatFees || table === TABLES.admCourseFees) && originalRow?.adm_app_id) await syncInstallmentPlan(originalRow.adm_app_id, { removeRef: id })

  // ✦ Fix: previously this audit_log write only ran INSIDE the
  // `if (accountSourceRef && accountSourceType)` block below — a revert
  // call made without those two params (they're optional) logged NOTHING
  // to audit_log at all, so the revert itself (not just its accounts-side
  // cleanup) could go completely unrecorded in the Activity Log. Logging
  // the revert action now always happens, independent of whether there's
  // a matching accounts row to also soft-delete.
  try {
    await supabase.from('audit_log').insert({
      action: 'fee_revert', changed_by: resolvedStaffId, target_id: id,
      old_values: JSON.stringify({
        table, source_ref: accountSourceRef, source_type: accountSourceType, revert_reason: reason,
        gcc: originalRow?.adm_app_id ?? null,
        student_name: originalRow?.student_name ?? null,
        amount: originalRow?.amount ?? originalRow?.amount_paid ?? null,
        pay_mode: originalRow?.pay_mode ?? null,
        receipt_no: originalRow?.receipt_no ?? null,
        staff_id: resolvedStaffId, reverted_at: revertedAt,
      }),
      created_at: revertedAt,
    })
  } catch (e) { console.warn('Audit log failed during revert', e) }

  if (accountSourceRef && accountSourceType) {
    // Soft-delete the accounts ledger row so it is recoverable and auditable
    const { data: acctRows } = await supabase.from(TABLES.accounts)
      .select('id')
      .eq('source_ref', accountSourceRef)
      .eq('source_type', accountSourceType)
    for (const row of (acctRows || [])) {
      await supabase.from(TABLES.accounts).update({
        is_soft_deleted: true,
        deleted_by: revertedBy,
        deleted_at: revertedAt,
      }).eq('id', row.id)
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 8b-2. DUAL-CONTROL REVERT/DELETE — requires a SECOND, DIFFERENT admin
// ═══════════════════════════════════════════════════════════════════════════
//
// revertFeeCollection/deleteLegacyFeeRecord above still exist and still do
// the actual soft-revert/delete work — they are now called ONLY from
// approveFeeActionRequest below, never directly from the UI for a live
// collection row. This is what makes it dual-control rather than a second
// coat of paint on the same single-admin action: the admin who requests a
// revert cannot also be the admin whose approval executes it.
//
// Flow: requestFeeActionRequest (any admin) → row sits as status='pending'
// in fee_action_requests, fully visible to every admin → a DIFFERENT admin
// calls approveFeeActionRequest, which re-checks requested_by !== approved_by
// server-side (never trust a client-side check alone for this) and only
// then performs the real revert/delete. rejectFeeActionRequest closes a
// request without executing anything, and is NOT restricted to a different
// admin, since rejecting is a safe no-op, not a destructive action.
//
// Single-admin fallback: if the whole system currently has exactly one
// admin account, requiring a second admin would mean NO revert or delete
// could ever happen — a worse failure mode than the control it's meant to
// provide (a stuck, un-correctable mistake in the books). In that specific
// case, and ONLY that case, the requesting admin may self-approve — but the
// approval is stamped self_approved=true and carries a stronger explicit
// confirmation requirement enforced by the caller (see FeeCollectionModal/
// Fees.jsx), so a self-approval is never silently indistinguishable from a
// real dual-control approval in the audit trail.

// Any staff/admin can call this to file a request — filing is not itself
// the destructive act, so it doesn't need dual control. What DOES need it
// is the approval step below.
export const requestFeeActionRequest = async ({
  actionType, table, id, reason, requestedBy, requestedById = null,
}) => {
  if (!['revert', 'delete'].includes(actionType)) throw new Error('requestFeeActionRequest: actionType must be "revert" or "delete"')
  if (!table || !id) throw new Error('requestFeeActionRequest: table and id are required')
  if (!reason || !reason.trim()) throw new Error('requestFeeActionRequest: a reason is required')
  if (actionType === 'revert') { const rp = revertReasonError(reason, await getFeeControls()); if (rp) throw new Error(rp) }   // fail here, not later at approval

  // One open request per record: a second revert/delete for the same row
  // while one is still pending only creates a duplicate for the approver.
  {
    const { data: open } = await supabase.from(TABLES.feeActionRequests).select('id, action_type, requested_by')
      .eq('table_name', table).eq('record_id', id).eq('status', 'pending').limit(1)
    if (open && open.length) throw new Error(`A ${open[0].action_type} request for this entry is already pending (filed by ${open[0].requested_by}). Wait for it to be approved, or have it withdrawn first.`)
  }

  // Snapshot the row now, at request time — so the approving admin sees
  // exactly what they're being asked to revert/delete without needing to
  // separately look it up, and so the record survives even if the
  // underlying row is edited between request and approval.
  let originalRow = null
  try {
    const { data } = await supabase.from(table).select('*').eq('id', id).maybeSingle()
    originalRow = data || null
  } catch (e) { console.warn('requestFeeActionRequest: could not snapshot row', e) }

  const requestedAt = new Date().toISOString()
  const { data: inserted, error } = await supabase.from(TABLES.feeActionRequests).insert({
    action_type: actionType, table_name: table, record_id: id,
    reason: reason.trim(), requested_by: requestedBy || 'Admin',
    requested_by_id: requestedById || requestedBy || null,
    status: 'pending', requested_at: requestedAt,
    snapshot: originalRow ? JSON.stringify(originalRow) : null,
  }).select().maybeSingle()
  if (error) throw new Error('Could not file the request: ' + error.message)

  try {
    await supabase.from('audit_log').insert({
      action: 'fee_action_requested', changed_by: requestedById || requestedBy || 'Admin', target_id: id,
      old_values: JSON.stringify({
        action_type: actionType, table, reason: reason.trim(),
        gcc: originalRow?.adm_app_id ?? null, student_name: originalRow?.student_name ?? null,
        amount: originalRow?.amount ?? originalRow?.amount_paid ?? null,
        request_id: inserted?.id ?? null, staff_id: requestedById || requestedBy,
      }),
      created_at: requestedAt,
    })
  } catch (e) { console.warn('Audit log failed for fee_action_requested', e) }

  return inserted
}

// How many DISTINCT admin identities exist, for the single-admin fallback
// check. Callers pass the full list of admin identifiers they already have
// (e.g. from a users/staff table or a fixed config) rather than this
// function querying one itself, since this codebase has no dedicated admin
// roster table visible to feeEngine.js — the caller (Fees.jsx) already
// knows the current user's role from its own auth/session state.
export const isSingleAdminSystem = (allAdminIds = []) => {
  const distinct = new Set((allAdminIds || []).filter(Boolean))
  return distinct.size <= 1
}

// Approves a pending request and PERFORMS the actual revert/delete.
// approverId MUST differ from the request's requested_by_id unless
// isSelfApproveAllowed is explicitly true (the single-admin fallback,
// decided by the caller via isSingleAdminSystem — never decided here,
// since this function has no visibility into how many admins exist).
// Derives the accounts-ledger source_ref/source_type for a collection row,
// the same way every direct-revert call site used to compute it inline
// before dual control existed. Centralized here so approveFeeActionRequest
// can resolve it itself from the request's own snapshot — callers filing a
// request no longer need to know or duplicate this mapping (previously
// every UI call site re-derived it by hand, which is exactly the kind of
// duplicated logic that drifts and breaks silently).
const deriveAccountSource = (tableName, row) => {
  if (!row) return { accountSourceRef: null, accountSourceType: null }
  if (tableName === TABLES.admFeeCollections) {
    if (row.fee_type === 'admission') return { accountSourceRef: sourceRef.admission(row.adm_app_id), accountSourceType: 'adm_fee' }
    if (row.fee_type === 'advance') return { accountSourceRef: row.id, accountSourceType: 'advance_fee' }
    if (row.fee_type === 'item') {
      const label = row.description === 'Prospectus' ? 'prospectus' : (row.description || '').replace(/^Dress Kit — /, '')
      return { accountSourceRef: sourceRef.admItem(row.adm_app_id, label), accountSourceType: 'adm_fee' }
    }
    return { accountSourceRef: null, accountSourceType: null }
  }
  if (tableName === TABLES.admFlatFees) {
    return { accountSourceRef: sourceRef.flatFee(row.adm_app_id, row.month, row.year, row.id), accountSourceType: 'flat_fee' }
  }
  if (tableName === TABLES.admCourseFees) {
    return { accountSourceRef: sourceRef.courseFee(row.adm_app_id, row.for_month, row.year, row.id), accountSourceType: 'course_fee' }
  }
  return { accountSourceRef: null, accountSourceType: null }
}

export const approveFeeActionRequest = async ({
  requestId, approvedBy, approvedById = null,
  isSelfApproveAllowed = false,
}) => {
  if (!requestId) throw new Error('approveFeeActionRequest: requestId is required')

  const { data: reqRow, error: fetchErr } = await supabase
    .from(TABLES.feeActionRequests).select('*').eq('id', requestId).maybeSingle()
  if (fetchErr) throw new Error('Could not load the request: ' + fetchErr.message)
  if (!reqRow) throw new Error('Request not found.')
  if (reqRow.status !== 'pending') throw new Error(`This request is already ${reqRow.status}.`)

  // ✦ THE dual-control check. Server-side (well, here, at the function
  // that actually performs the destructive action) rather than only in
  // the UI — a UI-only check is trivially bypassed by anyone calling this
  // function directly, which defeats the entire point of dual control.
  const requesterId = reqRow.requested_by_id || reqRow.requested_by
  const approverIdResolved = approvedById || approvedBy
  const isSelfApproval = requesterId && approverIdResolved && String(requesterId) === String(approverIdResolved)
  if (isSelfApproval && !isSelfApproveAllowed) {
    throw new Error('This request must be approved by a DIFFERENT admin than the one who requested it.')
  }

  const approvedAt = new Date().toISOString()

  // ✦ Re-fetch the CURRENT row rather than trusting the request-time
  // snapshot for the accounts-ledger derivation — the snapshot is for
  // display/audit purposes (what the approving admin sees), but deriving
  // source_ref/source_type from stale data could point at the wrong
  // ledger entry if the row changed between request and approval. Falls
  // back to the snapshot only if the live row is somehow gone by now.
  let liveRow = null
  try {
    const { data } = await supabase.from(reqRow.table_name).select('*').eq('id', reqRow.record_id).maybeSingle()
    liveRow = data
  } catch (e) { console.warn('approveFeeActionRequest: could not re-fetch live row, falling back to snapshot', e) }
  if (!liveRow && reqRow.snapshot) {
    try { liveRow = JSON.parse(reqRow.snapshot) } catch (e) {}
  }
  const { accountSourceRef, accountSourceType } = deriveAccountSource(reqRow.table_name, liveRow)

  // Perform the actual action using the existing, already-audited
  // functions — dual control is a gate IN FRONT of them, not a
  // reimplementation of what they do.
  if (reqRow.action_type === 'revert') {
    await revertFeeCollection({
      table: reqRow.table_name, id: reqRow.record_id,
      accountSourceRef, accountSourceType,
      revertedBy: approvedBy, staffId: approverIdResolved,
      reason: reqRow.reason,
    })
  } else if (reqRow.action_type === 'delete') {
    await deleteLegacyFeeRecord(reqRow.record_id, approvedBy, approverIdResolved)
  }

  const { error: updateErr } = await supabase.from(TABLES.feeActionRequests).update({
    status: 'approved', approved_by: approvedBy, approved_by_id: approverIdResolved,
    approved_at: approvedAt, self_approved: !!isSelfApproval,
  }).eq('id', requestId)
  if (updateErr) console.warn('approveFeeActionRequest: request row update failed after action succeeded', updateErr)

  try {
    await supabase.from('audit_log').insert({
      action: 'fee_action_approved', changed_by: approverIdResolved, target_id: reqRow.record_id,
      old_values: JSON.stringify({
        request_id: requestId, action_type: reqRow.action_type, table: reqRow.table_name,
        requested_by: reqRow.requested_by, approved_by: approvedBy,
        self_approved: !!isSelfApproval, staff_id: approverIdResolved,
      }),
      created_at: approvedAt,
    })
  } catch (e) { console.warn('Audit log failed for fee_action_approved', e) }

  return { ...reqRow, status: 'approved', self_approved: !!isSelfApproval }
}

// Rejecting is a safe no-op (nothing is reverted/deleted), so it does NOT
// require a different admin — the requester's own manager, or the
// requester themselves reconsidering, can close it out either way.
export const rejectFeeActionRequest = async ({ requestId, rejectedBy, rejectedById = null, rejectionReason = '' }) => {
  if (!requestId) throw new Error('rejectFeeActionRequest: requestId is required')
  const rejectedAt = new Date().toISOString()
  const { data: reqRow, error: fetchErr } = await supabase
    .from(TABLES.feeActionRequests).select('*').eq('id', requestId).maybeSingle()
  if (fetchErr) throw new Error('Could not load the request: ' + fetchErr.message)
  if (!reqRow) throw new Error('Request not found.')
  if (reqRow.status !== 'pending') throw new Error(`This request is already ${reqRow.status}.`)

  const { error } = await supabase.from(TABLES.feeActionRequests).update({
    status: 'rejected', rejected_by: rejectedBy, rejected_by_id: rejectedById || rejectedBy,
    rejected_at: rejectedAt, rejection_reason: rejectionReason || null,
  }).eq('id', requestId)
  if (error) throw new Error('Could not reject the request: ' + error.message)

  try {
    await supabase.from('audit_log').insert({
      action: 'fee_action_rejected', changed_by: rejectedById || rejectedBy, target_id: reqRow.record_id,
      old_values: JSON.stringify({
        request_id: requestId, action_type: reqRow.action_type, table: reqRow.table_name,
        requested_by: reqRow.requested_by, rejected_by: rejectedBy, rejection_reason: rejectionReason,
      }),
      created_at: rejectedAt,
    })
  } catch (e) { console.warn('Audit log failed for fee_action_rejected', e) }
}

// ─── Correct a mistakenly-entered payment date (admin) ───────────────────────
// Fixes the date on the source row AND on the matching `accounts` entry, so
// the books and the collection record never disagree. Does not touch

// =============================================================================
// 8c. collectFee — SINGLE SOURCE OF TRUTH FOR ALL FEE WRITES
// =============================================================================
// Every fee write in the portal goes through this one function.
// Fees.jsx (FeePaymentTab) and FeeCollectionModal.jsx both call this.
// Fixes: INSERT vs UPSERT, missing revert fields, wrong source_type,
//        missing subtype column, no audit trail from FeeCollectionModal.
//
// items[] shapes:
//   { kind: 'admission', amount }
//   { kind: 'item',      label, amount }          <- dress/prospectus
//   { kind: 'flat',      month, year, amount, isAdvance?, advanceAuthorizedBy?, standardAmount?, underpaymentAmount?, underpaymentReason?, note? }
//   { kind: 'course',    course, subtype, month, year, amount, isAdvance?, advanceAuthorizedBy? }
//   { kind: 'advance',   label, amount }
//
// isAdvance / advanceAuthorizedBy (flat + course only): set when the caller
// is collecting for a month that hasn't started yet — a genuine authorized
// advance, not the "staff picked the wrong month by accident" bug this was
// built to distinguish from (see the future_month_tag anomaly check in
// Fees.jsx). advanceAuthorizedBy should be the admin's name/id who entered
// their PIN to approve it; the caller (FeeCollectionModal) is responsible
// for actually verifying the PIN before setting these fields — collectFee
// just persists whatever it's given, so the same claim shows up consistently
// on the row, the receipt, and every report/anomaly check downstream.
//
// Requires these ADDITIONAL columns (nullable) on adm_flat_fees and
// adm_course_fees, alongside the existing revert columns:
//   is_advance boolean DEFAULT false NOT NULL,
//   advance_authorized_by text
//
// Returns { sections, total, skipped } ready for printReceipt(). `skipped`
// lists any items that were not charged because they were already paid
// (server-side check, not just the client's cache) — callers can surface
// this to staff instead of silently under-charging or double-charging.
//
// ── Bug fix #1 (data-integrity): the collection-table write (adm_fee_
//    collections / adm_flat_fees / adm_course_fees) and the accounts-ledger
//    write (upsertAccount) are two separate Supabase calls — Supabase's JS
//    client has no cross-table transaction. Previously, if the accounts
//    write failed after the collection write succeeded, the fee was
//    recorded as paid in the collection table but silently missing from
//    the books — exactly the ₹86,300 gap found in an earlier session.
//    Fix: every write below is now wrapped so that if upsertAccount throws,
//    the just-written collection row is deleted again (rolled back) before
//    the error propagates — so a failure always leaves BOTH tables in their
//    pre-call state, never one-written-one-missing. Nothing is left
//    half-saved either way.
//
// ── Bug fix #2 (duplicate charge): admission/item kinds previously had no
//    server-side "already paid" check — only the modal's client-side cache
//    stopped a double-charge. Now uses checkAdmItemExists the same way
//    flat/course already used checkFlatFeeExists/checkCourseFeeExists.
// =============================================================================
// Upsert that survives a missing optional "note" column (older database without
// migration 20261014_fee_row_notes.sql): retry once without that field instead of
// failing the whole payment. The explanation is still kept in the Accounts entry,
// the audit log and the low-fee request.
// Undo a fee row this login has just saved (its Accounts entry failed).
// The database refuses plain deletes of fee rows (20261127_fee_loophole_fixes.sql),
// so this goes through fee_rollback_unsaved(), which only removes a row the same
// login saved in the last 15 minutes and logs it. Before that migration has run
// the function does not exist yet, so fall back to the old direct delete.
async function rollbackUnsavedFeeRow(table, id) {
  const { error } = await supabase.rpc('fee_rollback_unsaved', { p_table: table, p_id: String(id) })
  if (!error) return
  const missing = error.code === 'PGRST202' || (/fee_rollback_unsaved/i.test(error.message || '') && /not find|does not exist/i.test(error.message || ''))
  if (!missing) throw new Error(error.message)
  const { error: delErr } = await supabase.from(table).delete().eq('id', id)
  if (delErr) throw new Error(delErr.message)
}

async function upsertDroppingMissingNote(table, row, noteKey) {
  let res = await supabase.from(table).upsert(row, { onConflict: 'id' })
  if (res.error && noteKey in row && new RegExp(noteKey).test(res.error.message || '')) {
    console.warn(`${table}.${noteKey} column missing — saving without it. Run supabase/migrations/20261014_fee_row_notes.sql.`)
    const { [noteKey]: _dropped, ...rest } = row
    res = await supabase.from(table).upsert(rest, { onConflict: 'id' })
  }
  return res
}

export const collectFee = async ({
  gcc, studentName, admNo = '--', className = '', course = '',
  hostelType = 'Day Scholar', payDate, payMode = 'Cash',
  txnRef = null, collectedBy = '', staffId = null,
  studentId = null, receiptNo, items = [], skipClashCheck = false,
  isRepeater = false, // repeaters pay no admission fee or admission items — those lines are left out
  skipHold = false,   // true for money already received (online) or an admin-approved request being collected
}) => {
  if (!gcc)       throw new Error('collectFee: gcc is required')
  if (!payDate)   throw new Error('collectFee: payDate is required')
  if (!receiptNo) throw new Error('collectFee: receiptNo is required')
  // Every collection names who collected it (the signed-in user) — there is no default name.
  if (!String(collectedBy || '').trim()) throw new Error('collectFee: Collected By is required — sign in again so your name is on the receipt')
  if (!items.length) throw new Error('collectFee: at least one item is required')
  const repeater = excludeRepeaterFees(isRepeater, items)
  items = repeater.items
  if (!items.length) {
    if (repeater.excluded.length) return { sections: [], total: 0, skipped: repeater.excluded.map(i => i.label || (i.kind === 'admission' ? 'Admission Fee' : 'Item') + ' (repeater — waived)') }
    throw new Error('collectFee: at least one item is required')
  }
  assertSanePayDate(payDate)
  for (const it of items) {
    it.amount = assertSaneAmount(it.amount, `${it.label || it.kind || 'Fee'} amount`)
    if ((it.kind === 'flat' || it.kind === 'course') && (!MONTHS_LIST.includes(it.month) || !(Number(it.year) >= 2015 && Number(it.year) <= 2100))) {
      throw new Error(`${it.label || it.kind} fee has no valid month/year.`)
    }
  }

  // Accounting controls: payment reference for digital modes, and no collections on a closed day (non-admins).
  // The database enforces the same (FEE-001 / FEE-002); this just gives the cashier a clear message first.
  const feeControls = await getFeeControls()
  if (feeControls) {
    let closedStatus = null, isAdminUser = false
    if (feeControls.lock_closed_days) {
      try {
        const { data: dc } = await supabase.from('fee_day_close').select('status').eq('close_date', payDate).maybeSingle()
        closedStatus = dc?.status || null
        if (closedStatus === 'closed') { const { data: a } = await supabase.rpc('qbank_is_admin'); isAdminUser = a === true }
      } catch { /* day close not set up */ }
    }
    const problem = validateFeeCollection({ payMode, txnRef, closedStatus, isAdmin: isAdminUser, controls: feeControls, payDate })
    if (problem) throw new Error(problem)
  }

  // ✦ staff_id + collected_at on every write: previously the only staff
  // attribution on a collection row was `collected_by`, a free-text name
  // string with no stable identifier and no explicit write timestamp
  // separate from the fee-period pay_date (which staff can backdate). Every
  // collection-table row below now also carries staff_id (falls back to
  // collectedBy when no separate id is supplied — callers should pass the
  // logged-in user's stable id/username here once available) and
  // collected_at (the real wall-clock moment the write happened, always
  // "now", independent of payDate). Every audit_log entry this function
  // and revertFeeCollection/correctFeeCollectionDate write carries the same
  // two fields for the same reason — attribution and correctness should
  // not depend on parsing a display name out of a note field.
  const resolvedStaffId = staffId || collectedBy || 'Unknown'
  const collectedAt = new Date().toISOString()
  // collected_by is compulsory on every fee row (DB trigger fee_collected_by_required),
  // so it travels with staffFields into the flat and course-fee inserts too.
  const staffFields = { staff_id: resolvedStaffId, collected_at: collectedAt, collected_by: collectedBy }

  // ✦ Low fee = wait for an admin BEFORE anything is recorded. A flat/course line
  // below its standard rate that no admin has authorised at the counter is not
  // saved: the whole payment is filed as a request (fee_payment_requests). The
  // collector collects it after approval (Fee Payment → My low-fee requests).
  if (!skipHold) {
    const lowItems = items.filter(i => (i.kind === 'flat' || i.kind === 'course') && Number(i.underpaymentAmount) > 0 && !i.concessionApprovedBy && !i.isBalance)
    if (lowItems.length) {
      const myKeys = items.filter(i => i.kind === 'flat' || i.kind === 'course').map(i => `${i.kind}:${i.month} ${i.year}`)
      const open = await openRequestsFor(gcc)
      const dup = open.find(r => requestKeys(r).some(k => myKeys.includes(k)))
      if (dup) {
        throw Object.assign(new Error(dup.status === 'approved'
          ? 'A request for these months is already approved — the admin is recording it; print the receipt from "My low-fee requests" on the Fee Payment screen.'
          : 'A request for these months is already waiting for admin approval.'), { held: true })
      }
      const summary = {
        months: lowItems.map(i => `${i.month} ${i.year}`),
        standard: lowItems.reduce((t, i) => t + (Number(i.standardAmount) || 0), 0),
        collected: lowItems.reduce((t, i) => t + (Number(i.amount) || 0), 0),
        shortfall: lowItems.reduce((t, i) => t + (Number(i.underpaymentAmount) || 0), 0),
        reasons: [...new Set(lowItems.map(i => i.underpaymentReason).filter(Boolean))],
        total: items.reduce((t, i) => t + (Number(i.amount) || 0), 0),
      }
      const payload = { gcc, studentName, admNo, className, course, hostelType, payDate, payMode, txnRef, collectedBy, staffId, studentId, items }
      const { data, error } = await fileFeeRequest({ gcc, studentName, requestedBy: staffId || collectedBy, payload, summary })
      if (!error) {
        // Try to message the approver automatically; if the server can't (not configured / failed)
        // hand back the wa.me link so the collector can send it with one tap.
        const auto = await notifyAdminAuto(data?.id, 'pending')
        const waUrl = auto.sent ? null : lowFeeWaUrl(payload, summary, staffId || collectedBy)
        throw Object.assign(new Error(`⏳ Sent to admin for approval${auto.sent ? ' (WhatsApp sent automatically)' : ''} — ₹${summary.shortfall.toLocaleString('en-IN')} below standard. Nothing is recorded or printed yet. After approval the admin records it, and you print the receipt from "My low-fee requests" on the Fee Payment screen.`), { held: true, requestId: data?.id, waUrl })
      }
      // Table not created yet → keep working the old way (saved; receipt held until approved).
      if (!isMissingRequestsTable(error)) throw new Error(`Could not send the low fee for approval: ${error.message}`)
      console.warn(REQUESTS_SETUP_MSG)
    }
  }

  // ✦ Multi-user detection: another staff member saved a fee for this same
  // student in the last few minutes (two counters collecting at once / a
  // double entry). Ask before saving a second one.
  if (typeof window !== 'undefined' && !skipClashCheck) {
    const clashes = await findRecentOtherCollection(gcc, resolvedStaffId).catch(() => [])
    if (clashes.length) {
      const lines = clashes.slice(0, 4).map(c => `• ${c.by}${c.label ? ' — ' + c.label : ''} (${c.at ? new Date(c.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'just now'})`).join('\n')
      if (!window.confirm(`⚠️ Another user already saved a fee for this student in the last ${RECENT_CLASH_MINUTES} minutes:\n\n${lines}\n\nSaving again may double-charge. Continue?`)) {
        throw new Error('Cancelled — a fee for this student was just saved by another user. Check the ledger first.')
      }
    }
  }

  const noRevert = { reverted: false, reverted_at: null, reverted_by: null, revert_reason: null }
  const planPayments = [], admItems = [], flatItems = [], crsfItems = [], sections = [], skipped = repeater.excluded.map(i => `${i.label || (i.kind === 'admission' ? 'Admission Fee' : 'Item')} (repeater — waived)`)

  // ✦ Admin-visible audit trail for every successful collection — not just
  // reverts/corrections/deletes/underpayments. Previously collectFee wrote
  // NO audit_log entry at all for a normal payment; the Activity Log tab's
  // UI already had a 'fee_collection' action type wired up (meta/label/
  // column extraction all exist for it), but nothing ever produced that
  // action, so it silently never appeared. Logged per-item (not once per
  // collectFee call) so each row/receipt line has its own auditable entry
  // with its own target_id matching the actual collection-table row.
  // Best-effort: a logging failure must never block the payment itself.
  const logCollectionAudit = async (targetId, values) => {
    try {
      await supabase.from('audit_log').insert({
        action: 'fee_collection', changed_by: resolvedStaffId, target_id: targetId,
        new_values: JSON.stringify({ ...values, staff_id: resolvedStaffId, collected_at: collectedAt }),
        created_at: collectedAt,
      })
    } catch (e) { console.warn('Audit log failed for fee_collection', e) }
  }

  // Runs an upsertAccount call; if it throws, deletes the collection-table
  // row just written (by table+id) so nothing is left half-saved, then
  // re-throws so the caller sees the original failure.
  const upsertAccountOrRollback = async (accountPayload, rollbackTable, rollbackId) => {
    try {
      await upsertAccount(accountPayload)
    } catch (err) {
      try {
        await rollbackUnsavedFeeRow(rollbackTable, rollbackId)
      } catch (rollbackErr) {
        console.error(`collectFee: rollback of ${rollbackTable} id=${rollbackId} also failed after accounts write failed`, rollbackErr)
        throw new Error(
          `Payment save failed AND rollback failed — ${rollbackTable} row "${rollbackId}" may be ` +
          `recorded as paid without a matching accounts entry. Please check manually. Original error: ${err.message}`,
          { cause: rollbackErr },
        )
      }
      throw err
    }
  }

  for (const item of items) {

    // 1. ADMISSION FEE
    if (item.kind === 'admission') {
      const already = await checkAdmItemExists(gcc, 'Admission Fee')
      if (already) { skipped.push('Admission Fee'); continue }
      const rowId = `${receiptNo}-${gccStr(gcc)}-adm`
      const { error } = await supabase.from(TABLES.admFeeCollections).upsert({
        id: rowId, adm_app_id: gcc, fee_type: 'admission',
        amount_paid: item.amount, pay_date: payDate, pay_mode: payMode,
        txn_ref: txnRef || null, description: 'Admission Fee',
        receipt_no: receiptNo, student_name: studentName,
        adm_no: admNo, class_name: className || null, collected_by: collectedBy,
        ...staffFields, ...noRevert,
      }, { onConflict: 'id' })
      if (error) throw new Error('Admission fee save failed: ' + error.message)
      await upsertAccountOrRollback({
        entry_date: payDate, payment_date: payDate, type: 'Income', category: 'Admission',
        amount: item.amount, payment_mode: payMode,
        note: `${studentName} · Admission Fee · ${receiptNo}`,
        source_ref: sourceRef.admission(gcc), source_type: 'adm_fee',
      }, TABLES.admFeeCollections, rowId)
      await logCollectionAudit(rowId, { gcc, student_name: studentName, receipt_no: receiptNo, pay_mode: payMode, table: TABLES.admFeeCollections, items: [{ label: 'Admission Fee', amount: item.amount }], total: item.amount })
      admItems.push({ label: 'Admission Fee', amount: item.amount })
    }

    // 2. DRESS / ITEM
    else if (item.kind === 'item') {
      const lbl = item.label || 'Item'
      const already = await checkAdmItemExists(gcc, lbl)
      if (already) { skipped.push(lbl); continue }
      const itemKey = lbl.replace(/^Dress Kit — /, '').toLowerCase().replace(/\s+/g, '_')
      const rowId   = `${receiptNo}-${gccStr(gcc)}-item-${itemKey}`
      const sRef    = lbl.toLowerCase().includes('prospectus')
        ? sourceRef.admItem(gcc, 'prospectus')
        : sourceRef.admItem(gcc, lbl.replace(/^Dress Kit — /, ''))
      const { error } = await supabase.from(TABLES.admFeeCollections).upsert({
        id: rowId, adm_app_id: gcc, fee_type: 'item',
        amount_paid: item.amount, pay_date: payDate, pay_mode: payMode,
        txn_ref: txnRef || null, description: lbl,
        receipt_no: receiptNo, student_name: studentName,
        adm_no: admNo, class_name: className || null, collected_by: collectedBy,
        ...staffFields, ...noRevert,
      }, { onConflict: 'id' })
      if (error) throw new Error(`Item (${lbl}) save failed: ` + error.message)
      await upsertAccountOrRollback({
        entry_date: payDate, payment_date: payDate, type: 'Income', category: 'Admission',
        amount: item.amount, payment_mode: payMode,
        note: `${studentName} · ${lbl} · ${receiptNo}`,
        source_ref: sRef, source_type: 'adm_fee',
      }, TABLES.admFeeCollections, rowId)
      await logCollectionAudit(rowId, { gcc, student_name: studentName, receipt_no: receiptNo, pay_mode: payMode, table: TABLES.admFeeCollections, items: [{ label: lbl, amount: item.amount }], total: item.amount })
      admItems.push({ label: lbl, amount: item.amount })
    }

    // 3. FLAT FEE
    else if (item.kind === 'flat') {
      let flatId = `${gcc}_flat_${item.month.slice(0, 3).toLowerCase()}_${item.year}`
      if (item.isBalance) {
        // Balance of a part-paid month: a separate row, never more than what is still owed.
        const rows = await monthFeeRows(TABLES.admFlatFees, gcc, 'month', item.month, item.year, 'amount')
        const owed = monthBalance(rows, 'amount', item.standardAmount)
        if (!rows.length || !(owed > 0)) { skipped.push(`${item.month} ${item.year} Flat Fee balance`); continue }
        if (item.amount > owed + 0.5) throw new Error(`${item.month} ${item.year} flat fee balance is ₹${owed.toLocaleString('en-IN')} — ₹${item.amount.toLocaleString('en-IN')} is more than is owed.`)
        flatId = balanceRowId(flatId, rows.length)
      } else {
        const alreadyPaid = await checkFlatFeeExists(gcc, item.month, item.year)
        if (alreadyPaid) { skipped.push(`${item.month} ${item.year} Flat Fee`); console.warn(`collectFee: flat ${item.month} ${item.year} already paid for GCC-${gcc}`); continue }
      }
      const sRef   = sourceRef.flatFee(gcc, item.month, item.year, flatId)
      // Fee-period month (e.g. "2026-02"), not the entry/pay date's month —
      // so mirrorToFeeInvoice files a backdated Feb payment under Feb, not
      // under whatever month it was actually keyed in.
      const invoiceMonth = `${item.year}-${String(new Date(`${item.month} 1, ${item.year}`).getMonth() + 1).padStart(2, '0')}`
      const { error } = await upsertDroppingMissingNote(TABLES.admFlatFees, {
        id: flatId, adm_app_id: gcc, month: item.month, year: item.year,
        amount: item.amount, hostel_type: hostelType, paid: true,
        pay_date: payDate, pay_mode: payMode, txn_ref: txnRef || null,
        receipt_no: receiptNo, student_name: studentName, adm_no: admNo,
        is_advance: !!item.isAdvance, advance_authorized_by: item.isAdvance ? (item.advanceAuthorizedBy || null) : null,
        // Underpayment note (set by FeeCollectionModal when the collected
        // amount was edited below the configured flat-fee rate by more than
        // its discrepancy threshold, with a reason selected from the
        // required dropdown). Mirrors the course-fee override_note pattern
        // so a below-standard flat fee payment is explained on the row
        // itself, not just discoverable later by cross-referencing
        // fee_structures/student_fee_overrides.
        ...(item.note ? { underpayment_note: item.note } : {}),
        ...staffFields, ...noRevert,
      }, 'underpayment_note')
      if (error) throw new Error(`Flat fee ${item.month} save failed: ` + error.message)
      await upsertAccountOrRollback({
        entry_date: payDate, payment_date: payDate, type: 'Income', category: 'Hostel',
        amount: item.amount, payment_mode: payMode,
        note: item.note
          ? `${studentName} · ${item.month} ${item.year} Flat Fee [${hostelType}] · ${receiptNo} · ${item.note}`
          : `${studentName} · ${item.month} ${item.year} Flat Fee [${hostelType}] · ${receiptNo}`,
        source_ref: sRef, source_type: 'flat_fee',
      }, TABLES.admFlatFees, flatId)
      await mirrorToFeeInvoice({
        gcc, studentId, studentName, course, hostelType, className,
        feeType: 'Monthly Flat Fee', amount: item.amount, payDate, invoiceMonth,
      })
      await logCollectionAudit(flatId, { gcc, student_name: studentName, receipt_no: receiptNo, pay_mode: payMode, table: TABLES.admFlatFees, month: item.month, year: item.year, hostel_type: hostelType, items: [{ label: `${item.month} ${item.year}`, amount: item.amount }], total: item.amount })
      // ✦ Admin-visible underpayment warning — logged to audit_log so it
      // shows up wherever the Activity Log tab reads from (same table
      // revertFeeCollection and deleteLegacyFeeRecord already write to),
      // in addition to the inline warning banner FeeCollectionModal shows
      // at collection time. Best-effort: a logging failure must never
      // block the payment itself from being recorded.
      if (item.underpaymentAmount > 0 && !item.isBalance) {
        try {
          await supabase.from('audit_log').insert({
            action: 'flat_fee_underpayment', changed_by: resolvedStaffId, target_id: flatId,
            old_values: JSON.stringify({
              gcc, student_name: studentName, month: item.month, year: item.year,
              hostel_type: hostelType, standard_amount: item.standardAmount ?? null,
              collected_amount: item.amount, shortfall: item.underpaymentAmount,
              reason: item.underpaymentReason || null, receipt_no: receiptNo,
              staff_id: resolvedStaffId, collected_at: collectedAt,
            }),
            created_at: collectedAt,
          })
        } catch (e) { console.warn('Audit log failed for flat fee underpayment', e) }
        // Low-fee approval: pending until an admin decides, unless an admin
        // authorised it at collection (concessionApprovedBy).
        await recordConcession({
          replace: true,
          table: TABLES.admFlatFees, rowId: flatId, kind: 'flat', gcc, studentName, month: item.month, year: item.year,
          standard: item.standardAmount, collected: item.amount, reason: item.underpaymentReason, note: item.underpaymentNote,
          receiptNo, payDate, collectedBy, approvedBy: item.concessionApprovedBy || null,
        })
      }
      else if (!item.isBalance) await clearConcession(TABLES.admFlatFees, flatId)
      planPayments.push({ ref: flatId, amount: item.amount, date: payDate, receipt: receiptNo })
      flatItems.push({ label: `${item.month} ${item.year} [${hostelType}]${item.isAdvance ? ' · ADVANCE (authorized)' : ''}${item.underpaymentAmount > 0 ? ' · UNDERPAID' : ''}`, amount: item.amount })
    }

    // 4. COURSE FEE
    else if (item.kind === 'course') {
      const yr  = item.year || CURRENT_YEAR
      const crs = item.course || course
      const sub = item.subtype || ''
      let recId = `${gcc}_course_${item.month.slice(0, 3).toLowerCase()}_${yr}`
      if (item.isBalance) {
        const rows = await monthFeeRows(TABLES.admCourseFees, gcc, 'for_month', item.month, yr, 'amount_paid')
        const owed = monthBalance(rows, 'amount_paid', item.standardAmount)
        if (!rows.length || !(owed > 0)) { skipped.push(`${item.month} ${yr} Course Fee balance`); continue }
        if (item.amount > owed + 0.5) throw new Error(`${item.month} ${yr} course fee balance is ₹${owed.toLocaleString('en-IN')} — ₹${item.amount.toLocaleString('en-IN')} is more than is owed.`)
        recId = balanceRowId(recId, rows.length)
      } else {
        const alreadyPaid = await checkCourseFeeExists(gcc, item.month, yr)
        if (alreadyPaid) { skipped.push(`${item.month} ${yr} Course Fee`); console.warn(`collectFee: course ${item.month} ${yr} already paid for GCC-${gcc}`); continue }
      }
      const sRef  = sourceRef.courseFee(gcc, item.month, yr, recId)
      // Fee-period month, same reasoning as the flat-fee branch above.
      const invoiceMonth = `${yr}-${String(new Date(`${item.month} 1, ${yr}`).getMonth() + 1).padStart(2, '0')}`
      const { error } = await upsertDroppingMissingNote(TABLES.admCourseFees, {
        id: recId, adm_app_id: gcc, course: crs, subtype: sub,
        hostel_type: hostelType, for_month: item.month, year: yr,
        amount_paid: item.amount, pay_date: payDate, pay_mode: payMode,
        txn_ref: txnRef || null, receipt_no: receiptNo,
        student_name: studentName, adm_no: admNo,
        is_advance: !!item.isAdvance, advance_authorized_by: item.isAdvance ? (item.advanceAuthorizedBy || null) : null,
        // Rate-override note (set by FeeCollectionModal when the collected
        // amount was edited away from the configured course fee by more
        // than its discrepancy threshold). Explains WHY a below/above-rate
        // amount was collected, instead of the shortfall only being
        // discoverable later by cross-referencing fee_structures.
        ...(item.note ? { override_note: item.note } : {}),
        ...staffFields, ...noRevert,
      }, 'override_note')
      if (error) throw new Error(`Course fee ${item.month} save failed: ` + error.message)
      await upsertAccountOrRollback({
        entry_date: payDate, payment_date: payDate, type: 'Income', category: 'Fees',
        amount: item.amount, payment_mode: payMode,
        note: item.note
          ? `${studentName} · ${crs}${sub ? ' ' + sub : ''} ${item.month} · ${receiptNo} · ${item.note}`
          : `${studentName} · ${crs}${sub ? ' ' + sub : ''} ${item.month} · ${receiptNo}`,
        source_ref: sRef, source_type: 'course_fee',
      }, TABLES.admCourseFees, recId)
      await mirrorToFeeInvoice({
        gcc, studentId, studentName, course: crs, hostelType, className,
        feeType: 'Course Fee', amount: item.amount, payDate, invoiceMonth,
      })
      await logCollectionAudit(recId, { gcc, student_name: studentName, receipt_no: receiptNo, pay_mode: payMode, table: TABLES.admCourseFees, month: item.month, year: yr, course: crs, subtype: sub, items: [{ label: `${crs}${sub ? ' ' + sub : ''} — ${item.month}`, amount: item.amount }], total: item.amount })
      // Same admin-visible warning pattern as flat fee, for a course-fee
      // amount edited below the standard rate past the discrepancy
      // threshold (courseAmtNeedsReason in FeeCollectionModal). Previously
      // this discrepancy only lived in the row's own override_note — no
      // separate flagged audit_log entry existed for it the way flat fee
      // now has, so it never surfaced in a dedicated warnings view either.
      if (item.underpaymentAmount > 0 && !item.isBalance) {
        try {
          await supabase.from('audit_log').insert({
            action: 'course_fee_underpayment', changed_by: resolvedStaffId, target_id: recId,
            old_values: JSON.stringify({
              gcc, student_name: studentName, month: item.month, year: yr,
              course: crs, subtype: sub, standard_amount: item.standardAmount ?? null,
              collected_amount: item.amount, shortfall: item.underpaymentAmount,
              reason: item.underpaymentReason || null, receipt_no: receiptNo,
              staff_id: resolvedStaffId, collected_at: collectedAt,
            }),
            created_at: collectedAt,
          })
        } catch (e) { console.warn('Audit log failed for course fee underpayment', e) }
        await recordConcession({
          replace: true,
          table: TABLES.admCourseFees, rowId: recId, kind: 'course', gcc, studentName, month: item.month, year: yr, course: crs,
          standard: item.standardAmount, collected: item.amount, reason: item.underpaymentReason, note: item.underpaymentNote,
          receiptNo, payDate, collectedBy, approvedBy: item.concessionApprovedBy || null,
        })
      }
      else if (!item.isBalance) await clearConcession(TABLES.admCourseFees, recId)
      planPayments.push({ ref: recId, amount: item.amount, date: payDate, receipt: receiptNo })
      crsfItems.push({ label: `${crs}${sub ? ' · ' + sub : ''} — ${item.month}${item.isAdvance ? ' · ADVANCE (authorized)' : ''}${item.underpaymentAmount > 0 ? ' · UNDERPAID' : ''}`, amount: item.amount })
    }

    // 5. ADVANCE
    else if (item.kind === 'advance') {
      const advId = sourceRef.advance(gcc, Date.now())
      const { error } = await supabase.from(TABLES.admFeeCollections).upsert({
        id: advId, adm_app_id: gcc, fee_type: 'advance',
        amount_paid: item.amount, advance_for: item.label || '',
        pay_date: payDate, pay_mode: payMode, txn_ref: txnRef || null,
        description: 'Advance — ' + (item.label || ''),
        receipt_no: receiptNo, student_name: studentName,
        adm_no: admNo, class_name: className || null, collected_by: collectedBy,
        ...staffFields, ...noRevert,
      }, { onConflict: 'id' })
      if (error) throw new Error('Advance fee save failed: ' + error.message)
      await upsertAccountOrRollback({
        entry_date: payDate, payment_date: payDate, type: 'Income', category: 'Advance',
        amount: item.amount, payment_mode: payMode,
        note: `${studentName} · Advance (${item.label || ''}) · ${receiptNo}`,
        source_ref: advId, source_type: 'advance_fee',
      }, TABLES.admFeeCollections, advId)
      await logCollectionAudit(advId, { gcc, student_name: studentName, receipt_no: receiptNo, pay_mode: payMode, table: TABLES.admFeeCollections, items: [{ label: item.label || 'Advance', amount: item.amount }], total: item.amount })
      sections.push({ title: 'Advance', color: '#b45309',
        items: [{ label: item.label || 'Advance', amount: item.amount }],
        subtotal: item.amount })
    }
  }

  if (planPayments.length) await syncInstallmentPlan(gcc, { add: planPayments })

  // Build receipt sections
  if (admItems.length)  sections.unshift({ title: 'Admission Package',           color: '#4f46e5', items: admItems,  subtotal: admItems.reduce((s, i) => s + i.amount, 0) })
  if (flatItems.length) sections.push(   { title: `Monthly Flat Fees — ${hostelType}`, color: '#059669', items: flatItems, subtotal: flatItems.reduce((s, i) => s + i.amount, 0) })
  if (crsfItems.length) sections.push(   { title: 'Course Fees',                 color: '#7c3aed', items: crsfItems, subtotal: crsfItems.reduce((s, i) => s + i.amount, 0) })

  const total = sections.reduce((s, sec) => s + sec.subtotal, 0)
  // The database numbers every receipt (R/2026-27/000123); hand it back so it can be printed.
  let receiptSerial = null
  if (feeControls) {
    try { const { data } = await supabase.from('fee_receipt_serials').select('serial').eq('receipt_no', receiptNo).maybeSingle(); receiptSerial = data?.serial || null } catch { /* not available */ }
  }
  return { sections, total, skipped, receiptSerial }
}

// deleteLegacyFeeRecord — admin hard-delete for the legacy `fees` table only.
// Live tables (adm_fee_collections / adm_flat_fees / adm_course_fees) are
// always soft-reverted via revertFeeCollection so there is always an audit trail.
export const deleteLegacyFeeRecord = async (id, role = 'admin', staffId = null) => {
  if (!id) throw new Error('deleteLegacyFeeRecord: id is required')
  const { data: original } = await supabase.from('fees').select('*').eq('id', id).maybeSingle()
  const { error } = await supabase.from('fees').delete().eq('id', id)
  if (error) throw new Error('Delete failed: ' + error.message)
  const resolvedStaffId = staffId || role || 'Unknown'
  const deletedAt = new Date().toISOString()
  try {
    await supabase.from('audit_log').insert({
      action: 'legacy_fee_delete', changed_by: resolvedStaffId, target_id: id,
      old_values: original ? JSON.stringify({ ...original, staff_id: resolvedStaffId, deleted_at: deletedAt }) : JSON.stringify({ staff_id: resolvedStaffId, deleted_at: deletedAt }),
      created_at: deletedAt,
    })
  } catch (e) { console.warn('Audit log failed', e) }
}

// amount/mode/anything else — date-only correction.
export const correctFeeCollectionDate = async ({
  table, id, newDate, accountSourceRef = null, accountSourceType = null,
  correctedBy = 'Admin', staffId = null,
}) => {
  if (!table || !id || !newDate) throw new Error('correctFeeCollectionDate: table, id and newDate are required')
  assertSanePayDate(newDate, 'New payment date')

  const resolvedStaffId = staffId || correctedBy || 'Unknown'
  const correctedAt = new Date().toISOString()

  // Fetch the old date BEFORE updating, so the audit entry shows the actual
  // before → after change rather than just the new value.
  let oldDate = null
  try {
    const { data } = await supabase.from(table).select('pay_date, adm_app_id, student_name, receipt_no').eq('id', id).maybeSingle()
    oldDate = data?.pay_date ?? null
    var oldRow = data || null
  } catch (e) { console.warn('correctFeeCollectionDate: could not fetch original row for audit log', e) }

  // Audit first; if it cannot be saved the date is left alone.
  await writeAuditOrThrow({
    action: 'fee_date_correction', changed_by: resolvedStaffId, target_id: id,
    old_values: JSON.stringify({ table, pay_date: oldDate, gcc: oldRow?.adm_app_id ?? null, student_name: oldRow?.student_name ?? null, receipt_no: oldRow?.receipt_no ?? null }),
    new_values: JSON.stringify({ table, pay_date: newDate, staff_id: resolvedStaffId, corrected_at: correctedAt }),
  })

  const { error } = await supabase.from(table).update({ pay_date: newDate }).eq('id', id)
  if (error) throw error

  if (accountSourceRef && accountSourceType) {
    await supabase.from(TABLES.accounts)
      .update({ entry_date: newDate, payment_date: newDate })
      .eq('source_ref', accountSourceRef)
      .eq('source_type', accountSourceType)
  }
}

// ── Admin corrections from the "Why short?" panel ────────────────────────────
// A flat/course fee row's amount was entered wrongly (e.g. ₹2,000 typed for a
// ₹5,500 payment). Updates the fee row and its Accounts income entry together,
// drops any low-fee concession filed against the old amount (the shortfall
// changed — decide it again if still short), and audits before → after.
const FEE_ROW = {
  adm_flat_fees:   { amountCol: 'amount',      monthCol: 'month',     kind: 'flat_fee',   ref: (g, m, y, id) => sourceRef.flatFee(g, m, y, id) },
  adm_course_fees: { amountCol: 'amount_paid', monthCol: 'for_month', kind: 'course_fee', ref: (g, m, y, id) => sourceRef.courseFee(g, m, y, id) },
}

export const correctFeeCollectionAmount = async ({ table, id, newAmount, reason, correctedBy = 'Admin' }) => {
  const cfg = FEE_ROW[table]
  if (!cfg || !id) throw new Error('Only a flat or course fee payment can be corrected here.')
  const amt = Math.round(assertSaneAmount(newAmount, 'The correct amount') * 100) / 100
  const why = requireReason(reason)
  const { data: row, error: rErr } = await supabase.from(table).select('*').eq('id', id).maybeSingle()
  if (rErr || !row) throw new Error(rErr?.message || 'Payment not found.')
  const oldAmt = Number(row[cfg.amountCol]) || 0
  if (oldAmt === amt) return
  const gcc = gccStr(row.adm_app_id)
  await writeAuditOrThrow({
    action: 'fee_amount_correction', changed_by: correctedBy, target_id: String(id),
    old_values: JSON.stringify({ table, amount: oldAmt, gcc, month: row[cfg.monthCol], year: row.year, receipt_no: row.receipt_no, concession: row.concession_status || null }),
    new_values: JSON.stringify({ table, amount: amt, reason: why, corrected_at: new Date().toISOString() }),
  })
  const { error } = await supabase.from(table).update({ [cfg.amountCol]: amt }).eq('id', id)
  if (error) throw new Error(error.message)
  const { error: aErr } = await supabase.from(TABLES.accounts).update({ amount: amt })
    .eq('source_ref', cfg.ref(gcc, row[cfg.monthCol], row.year, row.id)).eq('source_type', cfg.kind)
  if (aErr) console.warn('correctFeeCollectionAmount: Accounts entry not updated —', aErr.message)
  if (row.concession_status) {
    await clearConcession(table, id)
    try { await supabase.from('fee_concessions').delete().eq('fee_table', table).eq('fee_row_id', String(id)) } catch { /* table not there yet */ }
  }
}

// A payment was filed under the wrong month (e.g. September's fee saved as
// August). Moves the fee row and re-keys its Accounts entry; refuses when the
// target month already has a payment.
export const moveFeeCollectionMonth = async ({ table, id, month, year, reason, correctedBy = 'Admin' }) => {
  const cfg = FEE_ROW[table]
  if (!cfg || !id) throw new Error('Only a flat or course fee payment can be moved.')
  if (!MONTHS_LIST.includes(month) || !Number(year)) throw new Error('Choose the month the payment was for.')
  const why = requireReason(reason)
  const { data: row, error: rErr } = await supabase.from(table).select('*').eq('id', id).maybeSingle()
  if (rErr || !row) throw new Error(rErr?.message || 'Payment not found.')
  const gcc = gccStr(row.adm_app_id)
  if (row[cfg.monthCol] === month && Number(row.year) === Number(year)) return
  let clash = supabase.from(table).select('id').eq('adm_app_id', gcc).eq(cfg.monthCol, month).eq('year', Number(year)).eq('reverted', false)
  if (table === 'adm_flat_fees') clash = clash.eq('paid', true)
  const { data: taken } = await clash
  if ((taken || []).some(t => String(t.id) !== String(id))) throw new Error(`${month} ${year} already has a payment — revert or correct that one first.`)
  await writeAuditOrThrow({
    action: 'fee_month_correction', changed_by: correctedBy, target_id: String(id),
    old_values: JSON.stringify({ table, month: row[cfg.monthCol], year: row.year, gcc, receipt_no: row.receipt_no }),
    new_values: JSON.stringify({ table, month, year: Number(year), reason: why, corrected_at: new Date().toISOString() }),
  })
  const { error } = await supabase.from(table).update({ [cfg.monthCol]: month, year: Number(year) }).eq('id', id)
  if (error) throw new Error(error.message)
  const oldRef = cfg.ref(gcc, row[cfg.monthCol], row.year, row.id), newRef = cfg.ref(gcc, month, year, row.id)
  const { error: aErr } = await supabase.from(TABLES.accounts).update({ source_ref: newRef }).eq('source_ref', oldRef).eq('source_type', cfg.kind)
  if (aErr) console.warn('moveFeeCollectionMonth: Accounts entry not re-keyed —', aErr.message)
  try { await supabase.from('fee_concessions').update({ month, year: Number(year) }).eq('fee_table', table).eq('fee_row_id', String(id)) } catch { /* table not there yet */ }
}

// ═══════════════════════════════════════════════════════════════════════════
// 11. HOUSE OCCUPANCY — SHARED SOURCE OF TRUTH
// ═══════════════════════════════════════════════════════════════════════════
// Both Admissions.jsx (assigning a house to an applicant) and Hostel.jsx's
// HouseTab (assigning/reassigning a house to an existing student) need the
// same answer to "how full is this house, right now?" — this is that one
// answer, computed live from real data instead of two separate hardcoded
// guesses living in two separate files.
//
// "Occupancy" counts BOTH:
//   - students already in the `students` table with this house (Hostel side)
//   - admissions in flight (status Admitted/Enrolled) with this house, that
//     haven't been promoted to a student row yet (Admissions side) — an
//     applicant who has been assigned a bed but hasn't formally enrolled
//     yet still occupies that bed in practice.
// Counting only one side would let the two modules independently overbook
// the same house without either one ever seeing the other's bookings.

const _houseCapacityCache = {}  // key = house name, cleared on demand

export const clearHouseCapacityCache = () => {
  Object.keys(_houseCapacityCache).forEach(k => delete _houseCapacityCache[k])
}

/**
 * Returns { capacity, occupied, available, isFull } for one house, OR for
 * every house if `houseName` is omitted (returns an array instead).
 *
 * @param houseName - exact house name as stored in houses.name, or omit for all houses
 * @param excludeGcc - GCC number to exclude from the admissions-side count
 *                     (use this when re-checking a house an applicant is
 *                     ALREADY assigned to, so they don't count against
 *                     their own seat)
 */
/**
 * ✦ Bug fix: house names are reused every session (e.g. "Kombirei" exists
 *   as a separate cohort in 2024-2025, 2025-2026, 2026-2027...). This
 *   previously summed EVERY student and admission ever assigned to that
 *   house name across ALL sessions combined — so occupancy could read
 *   wildly over capacity (e.g. 91/43) once a house name had been reused
 *   for a few years. Now scoped to a single session — pass the session
 *   whose occupancy you actually want to check.
 */
export const getHouseOccupancy = async (houseName = null, excludeGcc = null, sessionName = null) => {
  const { data: houses, error: housesErr } = await supabase
    .from('houses')
    .select('name, capacity')
    .order('name')
  if (housesErr) throw housesErr

  const targetHouses = houseName
    ? houses.filter(h => h.name.toLowerCase() === houseName.toLowerCase())
    : houses
  if (houseName && targetHouses.length === 0) {
    throw new Error(`getHouseOccupancy: no house named "${houseName}" found in houses table`)
  }

  let studentsQuery = supabase.from(TABLES.students).select('gcc_no, house, session, status, deleted_at').not('house', 'is', null)
  let admissionsQuery = supabase.from(TABLES.admissions).select('gcc_no, house, session, status').not('house', 'is', null).eq('status', 'Admitted')
  if (sessionName) {
    studentsQuery = studentsQuery.eq('session', sessionName)
    admissionsQuery = admissionsQuery.eq('session', sessionName)
  }

  const [{ data: students, error: studentsErr }, { data: admissions, error: admissionsErr }] = await Promise.all([
    studentsQuery, admissionsQuery,
  ])
  if (studentsErr) throw studentsErr
  if (admissionsErr) throw admissionsErr

  // Seats = current students + Admitted applicants not yet enrolled (see lib/houseOccupancy.js for why).
  const result = countHouseOccupancy({ houses: targetHouses, students, admissions, excludeGcc })

  return houseName ? result[0] : result
}

/**
 * Convenience check used right before assigning a house to an applicant or
 * student. Returns { ok: true } or { ok: false, reason } — never throws for
 * the "house is full" case, only for actual lookup errors, so callers can
 * show a clean toast instead of catching exceptions for normal business logic.
 */
export const checkHouseCapacity = async (houseName, excludeGcc = null, sessionName = null) => {
  if (!houseName) return { ok: true }  // unassigning / no house selected is always fine
  try {
    const occ = await getHouseOccupancy(houseName, excludeGcc, sessionName)
    if (!occ) return { ok: false, reason: `House "${houseName}" not found` }
    if (occ.isFull) {
      return { ok: false, reason: `${houseName} is full (${occ.occupied}/${occ.capacity}) — choose another house or increase capacity in Hostel → Houses` }
    }
    return { ok: true, occupied: occ.occupied, capacity: occ.capacity }
  } catch (err) {
    // Lookup failure (network, etc.) — fail OPEN with a warning rather than
    // blocking staff from completing an admission over a transient error.
    console.error('checkHouseCapacity lookup failed:', err)
    return { ok: true, warning: 'Could not verify house capacity — proceeding anyway' }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// 12. PROMOTE ADMISSION → STUDENT
// ═══════════════════════════════════════════════════════════════════════════

export const promoteToStudent = async (admission) => {
  const gccNo = parseInt(admission.gcc || admission.gcc_no)
  const { data: existing } = await supabase.from(TABLES.students).select('id,status').eq('gcc_no', gccNo).maybeSingle()
  // Already on the roster and active: nothing to do. A student who LEFT (Inactive / Dropout / Withdrawn / Passed Out) and is now
  // enrolled again falls through below and is brought back to life with the new admission's details — before, the old row was
  // kept as it was, so a re-enrolled student stayed Inactive and missing from Fees, Hostel and the exam rolls.
  if (existing && (existing.status || 'Active') === 'Active') return { created: false, id: existing.id }

  // Re-verify house capacity at the actual moment of enrollment, not just
  // at the moment the house was first picked in the Admissions form. Time
  // may have passed; other students may have filled the house since.
  // `excludeGcc: gccNo` because this exact applicant already "occupies" a
  // notional seat in getHouseOccupancy's admissions-side count — we don't
  // want them double-counted against their own seat.
  let houseWarning = null
  if (admission.house) {
    const check = await checkHouseCapacity(admission.house, gccNo, admission.session)
    if (!check.ok) {
      // Don't silently drop the house — don't silently keep it either.
      // Surface this back to the caller (Admissions.jsx's handleEnroll) so
      // staff sees it, rather than the student landing in an invisible
      // overflow the way the old code allowed.
      throw new Error(`Cannot enroll: ${check.reason}`)
    }
    if (check.warning) houseWarning = check.warning
  }

  const payload = {
    gcc_no: gccNo, name: admission.name || admission.applicant_name || '',
    dob: admission.dob || null, gender: admission.gender || null,
    course: admission.course || null,
    // Combined Course has no batch; '—' is what Fee Setup, Exams and Students all expect
    batch: normalizeCourse(admission.course) === 'Combined Course' ? '—' : (admission.cls || admission.batch || null),
    house: admission.house || null, session: admission.session || null,
    hostel_type: admission.hostel_type || 'Day Scholar', status: 'Active',
    father_name: admission.father || admission.father_name || null,
    mother_name: admission.mother || admission.mother_name || null,
    phone: admission.phone || null, address: admission.address || null,
    photo_url: admission.photoUrl || admission.photo_url || null,
  }
  if (existing) {
    const { gcc_no: _g, ...fields } = payload   // keep the existing row's id and GCC; refresh everything the admission says
    const { error: upErr } = await supabase.from(TABLES.students).update(fields).eq('id', existing.id)
    if (upErr) throw upErr
    clearHouseCapacityCache()
    return { created: false, reactivated: true, id: existing.id, houseWarning }
  }
  const { data, error } = await supabase.from(TABLES.students).insert(payload).select().single()
  if (error) throw error
  clearHouseCapacityCache()
  return { created: true, id: data.id, houseWarning }
}

// ═══════════════════════════════════════════════════════════════════════════
// 12. PRINT RECEIPT
// ═══════════════════════════════════════════════════════════════════════════

// Shared letterhead block used by the receipt and the two scholarship
// documents below, so every printed document from the portal reads as one
// consistent, professionally-branded series rather than three separate looks.
// docType: the badge label (e.g. "OFFICIAL FEE RECEIPT"); accentColor tints
// the badge/watermark per document type while the crest and layout stay fixed.
function _letterhead({ docType, docNo, accentColor = '#1e3a5f', docDate }) {
  return `
    <div style="position:relative;border-bottom:3px solid ${accentColor};padding-bottom:16px;margin-bottom:18px;">
      <div style="display:flex;align-items:flex-start;gap:16px;">
        <div style="width:60px;height:60px;border-radius:50%;background:linear-gradient(135deg,#1e3a5f,#3730a3);color:white;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:900;flex-shrink:0;box-shadow:0 2px 8px rgba(30,58,95,.35);letter-spacing:.3px;">${INSTITUTE.short}</div>
        <div style="flex:1;padding-top:1px;min-width:0;">
          <div style="font-size:16.5px;font-weight:900;color:#1e3a5f;line-height:1.25;">${INSTITUTE.name}</div>
          <div style="font-size:9.5px;color:#b45309;font-weight:700;text-transform:uppercase;letter-spacing:.7px;margin-top:3px;">Premier Coaching for NVS &middot; Sainik School &middot; RMS</div>
          <div style="font-size:10.5px;color:#64748b;margin-top:3px;">${INSTITUTE.address}${INSTITUTE.phone ? ' &middot; ' + INSTITUTE.phone : ''}</div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;margin-top:14px;background:${accentColor}0d;border:1px solid ${accentColor}33;border-radius:7px;padding:9px 12px;">
        <div style="font-size:10.5px;font-weight:900;color:${accentColor};text-transform:uppercase;letter-spacing:.6px;line-height:1.35;">${docType}</div>
        <div style="text-align:right;flex-shrink:0;">
          <div style="font-size:10.5px;font-weight:800;color:${accentColor};font-family:monospace;white-space:nowrap;">${docNo}</div>
          ${docDate ? `<div style="font-size:9.5px;color:#64748b;margin-top:1px;white-space:nowrap;">${docDate}</div>` : ''}
        </div>
      </div>
    </div>`
}

// Shared footer: verification note + institute strap-line, consistent
// across every printed document.
function _letterfoot(note) {
  return `
    <div style="margin-top:22px;padding-top:10px;border-top:1px dashed #cbd5e1;text-align:center;">
      <div style="font-size:9.5px;color:#94a3b8;line-height:1.5;">${note}</div>
      <div style="font-size:9px;color:#b45309;font-weight:700;margin-top:4px;letter-spacing:.3px;">${INSTITUTE.name} &middot; Estd. 2016 &middot; ${INSTITUTE.address}</div>
    </div>`
}

// Fee receipts use the one shared design (premiumReceipt.js) — A4, fee
// position, receiving staff, instructions. `sections` come from collectFee().
export const printReceipt = ({
  receipt_no, pay_date, pay_mode, txn_ref, collected_by,
  student_name, adm_no, gcc_no, class_name, course, hostel_type,
  sections = [], items = [], total = 0,
}) => {
  printFeeReceipt({
    receipt_no, pay_date, pay_mode, txn_ref, collected_by,
    student_name, adm_no, gcc_no, class_name, course, hostel_type,
    items: [...sectionsToItems(sections, hostel_type), ...items], total,
  })
}

// ═══════════════════════════════════════════════════════════════════════════
// SCHOLARSHIP / FEE WAIVER — printable request form & approval certificate
// ═══════════════════════════════════════════════════════════════════════════
// Two documents for the stepwise scholarship/waiver process: a signed
// request form (printed at submission, before admin review) and a signed
// approval certificate (printed after admin approves). Both reuse the same
// letterhead style as printReceipt above for visual consistency across the
// portal's printed documents.

const _fmtDate = iso => iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' }) : '—'

function buildScholarshipRequestFormHTML({ ref_no, type, amount, reason, student_name, gcc_no, course, batch, hostel_type, requested_by, requested_at }) {
  const typeLabel = type === 'scholarship' ? 'Scholarship' : 'Fee Waiver'
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Segoe UI',system-ui,Arial,sans-serif;color:#0f172a;background:white}
    @page{size:A5;margin:10mm}
    @media screen{body{background:#e2e8f0;padding:24px}.page{background:white;padding:22px 24px;box-shadow:0 4px 24px rgba(0,0,0,.14);max-width:460px;margin:0 auto;border-radius:10px;position:relative;overflow:hidden}
      .pbtn{position:fixed;top:16px;right:16px;background:#1e3a5f;color:white;border:none;padding:10px 20px;border-radius:7px;font-weight:700;cursor:pointer;font-size:13px}
      .cbtn{position:fixed;top:16px;right:170px;background:#64748b;color:white;border:none;padding:10px 16px;border-radius:7px;font-weight:700;cursor:pointer;font-size:13px}}
    @media print{.np{display:none!important}}
    .wm{position:absolute;top:38%;left:50%;transform:translate(-50%,-50%) rotate(-28deg);font-size:56px;font-weight:900;color:#059669;opacity:.045;letter-spacing:4px;white-space:nowrap;pointer-events:none;z-index:0}
    .content{position:relative;z-index:1}
  </style></head><body>
    <button class="pbtn np" onclick="window.print()">Print / Save PDF</button>
    <button class="cbtn np" onclick="window.close()">Close</button>
    <div class="page">
      <div class="wm">DRAFT</div>
      <div class="content">
        ${_letterhead({ docType: `${typeLabel} Request Form`, docNo: ref_no, accentColor: '#059669', docDate: _fmtDate(requested_at) })}

        <table style="width:100%;margin-bottom:14px;">
          <tr><td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;width:26%;">Student</td><td style="padding:4px 0;font-size:13px;font-weight:800;color:#0f172a;" colspan="3">${student_name}</td></tr>
          <tr>
            <td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;">GCC No.</td><td style="padding:4px 0;font-size:12px;font-weight:700;color:#334155;">${gcc_no || '—'}</td>
            <td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;">Course</td><td style="padding:4px 0;font-size:12px;font-weight:700;color:#334155;">${course || '—'}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;">Batch</td><td style="padding:4px 0;font-size:12px;font-weight:700;color:#334155;">${batch || '—'}</td>
            <td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;">Hostel</td><td style="padding:4px 0;font-size:12px;font-weight:700;color:#334155;">${hostel_type || '—'}</td>
          </tr>
        </table>

        <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:8px;padding:13px 15px;margin-bottom:16px;">
          <div style="font-size:10px;color:#065f46;text-transform:uppercase;font-weight:800;letter-spacing:.5px;">${typeLabel} Requested</div>
          <div style="font-size:22px;font-weight:900;color:#059669;margin-top:4px;">₹${Number(amount || 0).toLocaleString('en-IN')} <span style="font-size:12px;font-weight:700;">/ month</span></div>
        </div>

        <div style="margin-bottom:20px;">
          <div style="font-size:10px;color:#94a3b8;text-transform:uppercase;font-weight:800;letter-spacing:.5px;margin-bottom:5px;">Reason for Request</div>
          <div style="font-size:12.5px;line-height:1.6;border:1px solid #e2e8f0;border-radius:8px;padding:11px 13px;min-height:48px;color:#334155;">${reason || '—'}</div>
        </div>
        <div style="font-size:10.5px;color:#94a3b8;margin-bottom:8px;">Requested by: <strong style="color:#334155;">${requested_by || 'Staff'}</strong></div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:38px;">
          <div style="text-align:center;">
            <div style="border-top:1.3px solid #334155;width:88%;margin:0 auto 4px;"></div>
            <div style="font-size:9.5px;color:#64748b;">Requesting Staff Signature</div>
          </div>
          <div style="text-align:center;">
            <div style="border-top:1.3px solid #334155;width:88%;margin:0 auto 4px;"></div>
            <div style="font-size:9.5px;color:#64748b;">Parent / Guardian Signature</div>
          </div>
        </div>

        ${_letterfoot('This request is pending administrative approval and does not take effect on the fee account until approved.')}
      </div>
    </div>
    </body></html>`
}

export const printScholarshipRequestForm = (record, student) => {
  const html = buildScholarshipRequestFormHTML({
    ref_no: `GNSI/SW-REQ/${record.id || 'DRAFT'}`,
    type: record.type, amount: record.amount, reason: record.reason,
    student_name: student?.name, gcc_no: student?.gcc_no,
    course: student?.course, batch: student?.batch, hostel_type: student?.hostel_type,
    requested_by: record.requested_by, requested_at: record.requested_at || new Date().toISOString(),
  })
  const win = window.open('', '_blank', 'width=560,height=750')
  if (!win) { alert('Allow pop-ups to print the request form'); return }
  win.document.write(html)
  win.document.close()
  win.focus()
  setTimeout(() => { win.print() }, 400)
}

function buildScholarshipCertificateHTML({ ref_no, type, amount, reason, student_name, gcc_no, course, batch, hostel_type, requested_by, requested_at, approved_by, approved_at }) {
  const typeLabel = type === 'scholarship' ? 'Scholarship' : 'Fee Waiver'
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Segoe UI',system-ui,Arial,sans-serif;color:#0f172a;background:white}
    @page{size:A5;margin:10mm}
    @media screen{body{background:#e2e8f0;padding:24px}.page{background:white;padding:22px 24px;box-shadow:0 4px 24px rgba(0,0,0,.14);max-width:460px;margin:0 auto;border-radius:10px;position:relative;overflow:hidden}
      .pbtn{position:fixed;top:16px;right:16px;background:#1e3a5f;color:white;border:none;padding:10px 20px;border-radius:7px;font-weight:700;cursor:pointer;font-size:13px}
      .cbtn{position:fixed;top:16px;right:170px;background:#64748b;color:white;border:none;padding:10px 16px;border-radius:7px;font-weight:700;cursor:pointer;font-size:13px}}
    @media print{.np{display:none!important}}
    .wm{position:absolute;top:38%;left:50%;transform:translate(-50%,-50%) rotate(-28deg);font-size:56px;font-weight:900;color:#1e3a5f;opacity:.045;letter-spacing:4px;white-space:nowrap;pointer-events:none;z-index:0}
    .content{position:relative;z-index:1}
  </style></head><body>
    <button class="pbtn np" onclick="window.print()">Print / Save PDF</button>
    <button class="cbtn np" onclick="window.close()">Close</button>
    <div class="page">
      <div class="wm">APPROVED</div>
      <div class="content">
        ${_letterhead({ docType: `${typeLabel} Approval Certificate`, docNo: ref_no, accentColor: '#1e3a5f', docDate: _fmtDate(approved_at) })}

        <table style="width:100%;margin-bottom:14px;">
          <tr><td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;width:26%;">Student</td><td style="padding:4px 0;font-size:13px;font-weight:800;color:#0f172a;" colspan="3">${student_name}</td></tr>
          <tr>
            <td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;">GCC No.</td><td style="padding:4px 0;font-size:12px;font-weight:700;color:#334155;">${gcc_no || '—'}</td>
            <td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;">Course</td><td style="padding:4px 0;font-size:12px;font-weight:700;color:#334155;">${course || '—'}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;">Batch</td><td style="padding:4px 0;font-size:12px;font-weight:700;color:#334155;">${batch || '—'}</td>
            <td style="padding:4px 0;font-size:9.5px;color:#94a3b8;text-transform:uppercase;font-weight:700;">Hostel</td><td style="padding:4px 0;font-size:12px;font-weight:700;color:#334155;">${hostel_type || '—'}</td>
          </tr>
        </table>

        <div style="background:linear-gradient(135deg,#1e3a5f,#3730a3);color:white;border-radius:8px;padding:15px 17px;margin-bottom:16px;">
          <div style="font-size:10px;opacity:.85;text-transform:uppercase;font-weight:800;letter-spacing:.5px;">${typeLabel} Approved</div>
          <div style="font-size:24px;font-weight:900;margin-top:4px;">₹${Number(amount || 0).toLocaleString('en-IN')} <span style="font-size:13px;font-weight:700;">/ month</span></div>
        </div>

        <div style="margin-bottom:18px;">
          <div style="font-size:10px;color:#94a3b8;text-transform:uppercase;font-weight:800;letter-spacing:.5px;margin-bottom:5px;">Reason</div>
          <div style="font-size:12.5px;line-height:1.6;border:1px solid #e2e8f0;border-radius:8px;padding:11px 13px;color:#334155;">${reason || '—'}</div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:10.5px;color:#94a3b8;margin-bottom:8px;">
          <span>Requested by: <strong style="color:#334155;">${requested_by || 'Staff'}</strong></span>
          <span>Requested: <strong style="color:#334155;">${_fmtDate(requested_at)}</strong></span>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:44px;">
          <div style="text-align:center;">
            <div style="border-top:1.3px solid #334155;width:88%;margin:0 auto 4px;"></div>
            <div style="font-size:10.5px;font-weight:700;color:#1e3a5f;">${approved_by || 'Administrator'}</div>
            <div style="font-size:9px;color:#64748b;">Approving Administrator</div>
          </div>
          <div style="text-align:center;">
            <div style="border-top:1.3px solid #334155;width:88%;margin:0 auto 4px;"></div>
            <div style="font-size:9.5px;color:#64748b;">Institutional Seal</div>
          </div>
        </div>

        ${_letterfoot(`This certificate confirms the ${typeLabel.toLowerCase()} is now in effect on the student's fee account.`)}
      </div>
    </div>
    </body></html>`
}

export const printScholarshipApprovalCertificate = (record, student) => {
  const html = buildScholarshipCertificateHTML({
    ref_no: `GNSI/SW-APP/${record.id}`,
    type: record.type, amount: record.amount, reason: record.reason,
    student_name: student?.name, gcc_no: student?.gcc_no,
    course: student?.course, batch: student?.batch, hostel_type: student?.hostel_type,
    requested_by: record.requested_by, requested_at: record.requested_at,
    approved_by: record.approved_by, approved_at: record.approved_at,
  })
  const win = window.open('', '_blank', 'width=560,height=750')
  if (!win) { alert('Allow pop-ups to print the certificate'); return }
  win.document.write(html)
  win.document.close()
  win.focus()
  setTimeout(() => { win.print() }, 400)
}