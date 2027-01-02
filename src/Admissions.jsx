// Admissions.jsx — GNSI Portal v2.0
// ─────────────────────────────────────────────────────────────────────────────
// 100-FEATURE COMPLETE REWRITE
// ─────────────────────────────────────────────────────────────────────────────
// FEATURES 1-12   · Data & Form Enhancements
// FEATURES 13-22  · Fee & Financial
// FEATURES 23-34  · Analytics & Dashboard
// FEATURES 35-44  · Export & Print
// FEATURES 45-52  · Communication
// FEATURES 53-62  · Bulk Operations
// FEATURES 63-70  · Search & Filter Upgrades
// FEATURES 71-78  · Card & Detail View
// FEATURES 79-86  · Hostel & House Management
// FEATURES 87-92  · Access Control & Audit
// FEATURES 93-100 · System & Quality of Life
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { sameSession } from './lib/sessionMove'
import { NavIcon } from './navIcons'
import { PremiumStyles, PremiumHero } from './premiumUI'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import { compressImage, sizeNote } from './lib/imageCompress'
import { admissionLinks, LINK_LABEL, patchFromStudent } from './lib/admStudentMatch'
import FeeCollectionModal from './FeeCollectionModal'
import ReportGenerator from './ReportGenerator'
import { announceStudentsUpdated } from './studentsSync'
import { promoteToStudent, getFlatFeeAmtSync, getFeeRates, getSessionYear, checkHouseCapacity, getHouseOccupancy } from './feeEngine'
import { useActiveSession } from './shared/useActiveSession'
import { staffDB } from './staffDB'
import { PersonalAccountantButton } from './personalAccountant'
import { isAdminRole } from './roles'
import { printApplicationReceipt as printApplicationReceiptDoc } from './applicationReceipt'
import { receiptHeader, infoGrid, receiptSheet, receiptDocument, openReceiptWindow, esc } from './premiumReceipt'
import { canonicalBatch, courseStructure, handoffToStudents, handoffToFees, handoffToAttendance, takeAdmissionsHandoff } from './courseMap'
import { openStudentLedger } from './ledgerLink'
import { allocateStudent } from './hostelAllocation'
import { concessionRowsFor, newConcessionRows } from './lib/admissionConcessions'
import StudentLocker from './StudentLocker'
import AdmissionPortalAdmin from './AdmissionPortalAdmin'
import AdmissionPipeline from './AdmissionPipeline'
import ExamRegistrationAdmin from './ExamRegistrationAdmin'
import AdmissionFormCollection from './AdmissionFormCollection'
import { printAdmissionConfirmation } from './admissionConfirmation'
import { useLiveCourseBatches } from './useLiveCourseBatches'
import { rebrandReport } from './reportKit'
// A batch in its standard name; unknown names ("Class 6") stay as typed.
const stdBatch = v => canonicalBatch(v)

// Pagination-safe fetch — Supabase/PostgREST caps a single .select() at
// 1000 rows. Both `admissions` and `adm_fee_collections` can cross that
// with 400+ students' worth of applications/payments, silently dropping
// the newest rows (new applications, latest fee collections) from this
// module — same bug already fixed in Fees.jsx/Students.jsx.
async function fetchAllRows(table, { select = '*', orderCol = null, ascending = true } = {}) {
  const PAGE = 1000
  let from = 0, all = []
  while (true) {
    let q = supabase.from(table).select(select)
    if (orderCol) q = q.order(orderCol, { ascending })
    if (orderCol !== 'id') q = q.order('id', { ascending })   // id breaks ties so pages never skip or repeat rows
    q = q.range(from, from + PAGE - 1)
    const { data, error } = await q
    if (error) { console.error(`fetchAllRows(${table}) error:`, error.message); break }
    all = all.concat(data || [])
    if (!data || data.length < PAGE) break
    from += PAGE
  }
  return all
}

// ═════════════════════════════════════════════════════════════════════════════
// SECURITY LAYER — Validation · Authorization · Rate Limiting · Sanitization
// ═════════════════════════════════════════════════════════════════════════════

// ─── Role-Based Permissions ─────────────────────────────────────────────────
const ROLE_PERMISSIONS = {
  admin:             ['create','read','update','delete','bulk','export','wa','viewContacts'],
  admission_officer: ['create','read','update','export','wa','viewContacts'],
  reception:         ['create','read'],
  staff:             ['read','update'],
}

// ✦ Bug fix: the login/session system sends role as "Admin" (capitalized) —
// ROLE_PERMISSIONS only had lowercase keys, so a genuine admin's role
// silently failed to match, fell through to the 'staff' default, and lost
// create/delete/bulk/export permission with no visible error explaining why.
// Normalizing to lowercase here means this can't happen regardless of how
// any future caller capitalizes the role string.
function checkPermission(role, action) {
  const key = (role || '').toLowerCase()
  return (ROLE_PERMISSIONS[key] || ROLE_PERMISSIONS.staff).includes(action)
}

// Staff listed here are elevated to the role on the right — verified against
// a real, ACTIVE staffDB record (by id first, falling back to name), not
// just trusted from whatever's in localStorage — regardless of their stored
// session role. Keys are lowercase full names as they appear in
// staff_profiles.name. 'admission_officer' grants create/read/update/export/
// wa/viewContacts but NOT delete/bulk (still admin-only). Add more entries
// here as needed.
const NAMED_ROLE_OVERRIDES = {
  'ningthoujam johnson singh': 'admission_officer',
}

// Reads identity from the existing gnsi_session localStorage entry (set by
// login) so this integrates with the portal's existing custom-auth system
// without requiring a separate auth context.
function getSessionInfo() {
  try {
    const raw = localStorage.getItem('gnsi_session')
    if (raw) {
      const parsed = JSON.parse(raw)
      const role = parsed?.role || parsed?.user?.role || 'staff'
      const userId = parsed?.id || parsed?.user_id || parsed?.user?.id || null
      const userName = parsed?.name || parsed?.username || parsed?.user?.name || role
      return { role, userId, userName }
    }
  } catch { /* default to least-privilege */ }
  return { role: 'staff', userId: null, userName: 'staff' }
}

function useUserRole() {
  const [role, setRole] = useState('staff')
  useEffect(() => {
    let cancelled = false
    const { role: sessionRole, userId, userName } = getSessionInfo()
    setRole(sessionRole) // set immediately — don't stay stuck on 'staff' while the staffDB check below resolves

    const nameKey = (userName || '').trim().toLowerCase()
    // TEMP DIAGNOSTIC — remove once the override is confirmed working.
    console.log('[useUserRole] session:', { sessionRole, userId, userName, nameKey })

    // Nothing to check unless there's an id to look up, or the session name
    // is even on the override list — skip the staffDB round-trip otherwise.
    if (!userId && !NAMED_ROLE_OVERRIDES[nameKey]) {
      console.log('[useUserRole] skipped staffDB lookup — no userId and nameKey not on override list:', nameKey)
      return
    }

    ;(async () => {
      try {
        // Prefer resolving by id (in case the session's userId lines up with
        // the staff_profiles id) — more trustworthy than trusting whatever
        // display name happens to be sitting in localStorage.
        let staff = userId ? await staffDB.getById(userId) : null
        console.log('[useUserRole] getById(', userId, ') ->', staff)
        if (!staff && nameKey) {
          staff = await staffDB.getByName(nameKey)
          console.log('[useUserRole] getByName(', nameKey, ') ->', staff)
        }
        if (cancelled || !staff) { console.log('[useUserRole] no staff record found — override not applied'); return }

        const staffNameKey  = (staff.name || '').trim().toLowerCase()
        const overrideRole  = NAMED_ROLE_OVERRIDES[staffNameKey]
        const isActive      = !staff.status || staff.status === 'Active'
        console.log('[useUserRole] staffNameKey:', staffNameKey, 'overrideRole:', overrideRole, 'status:', staff.status, 'isActive:', isActive)
        if (overrideRole && isActive) { setRole(overrideRole); console.log('[useUserRole] role overridden to:', overrideRole) }
        else console.log('[useUserRole] override NOT applied — check name match above and staff.status')
      } catch (err) {
        console.error('[useUserRole] staffDB override lookup failed:', err.message, err)
      }
    })()

    return () => { cancelled = true }
  }, [])
  return role
}

// ─── Input Validation ────────────────────────────────────────────────────────
// ✦ JNVST (Navodaya Vidyalaya) Class 6 date-of-birth eligibility window is
// derived from the admission session itself, not hardcoded — NVS's real
// rule is "born between 1 May and 31 July, exactly 10 to 12 years before
// the admission year" (verified against both the 2026-2027 session: born
// 1 May 2014 – 31 July 2016, and the 2027-2028 session: born 1 May 2015 –
// 31 July 2017 — both match startYear-12 to startYear-10). Applied
// uniformly to every course at GNSI, not just Navodaya, per instruction.
// Parses the leading 4-digit year from a "YYYY-YYYY" session name; returns
// null if no valid session name is available, in which case the DOB check
// is skipped entirely rather than guessing a window.
function getDobWindowForSession(sessionName) {
  const match = /^(\d{4})-\d{4}$/.exec((sessionName || '').trim())
  if (!match) return null
  const startYear = parseInt(match[1])
  return {
    min: new Date(`${startYear - 12}-05-01`),
    max: new Date(`${startYear - 10}-07-31`),
    minLabel: `1 May ${startYear - 12}`,
    maxLabel: `31 July ${startYear - 10}`,
  }
}

const ValidationRules = {
  phone: { test: v => !v || /^[0-9]{10}$/.test(String(v).replace(/\D/g,'')), msg: 'Phone must be 10 digits' },
  gcc:   { test: v => !v || /^[0-9]{1,10}$/.test(String(v).trim()),          msg: 'GCC No. must be numeric' },
  name:  { test: v => v && v.trim().length >= 2 && v.trim().length <= 100,   msg: 'Name must be 2–100 characters' },
  blood: { test: v => !v || /^(A|B|AB|O)[+-]$/i.test(String(v).trim()),      msg: 'Blood group must be A+, A-, B+, B-, AB+, AB-, O+, or O-' },
  // Session-aware — call ValidationRules.dob.test(value, sessionName).
  // sessionName is optional; if omitted or unparseable, the DOB check
  // passes (no window to enforce) rather than falling back to a stale
  // hardcoded guess.
  dob:   { test: (v, sessionName) => {
    if (!v) return true
    const d = new Date(v)
    if (isNaN(d.getTime())) return false
    const win = getDobWindowForSession(sessionName)
    if (!win) return true
    return d >= win.min && d <= win.max
  }, msg: (sessionName) => {
    const win = getDobWindowForSession(sessionName)
    return win
      ? `Date of Birth must be between ${win.minLabel} and ${win.maxLabel} (JNVST ${sessionName} eligibility window)`
      : 'Date of Birth must be a valid date'
  } },
}

function validateApplicationData(obj) {
  const errors = {}
  if (!ValidationRules.name.test(obj.name))               errors.name = ValidationRules.name.msg
  if (!ValidationRules.gcc.test(obj.gcc))                 errors.gcc = ValidationRules.gcc.msg
  if (obj.phone     && !ValidationRules.phone.test(obj.phone))     errors.phone = ValidationRules.phone.msg
  if (obj.whatsapp  && !ValidationRules.phone.test(obj.whatsapp))  errors.whatsapp = ValidationRules.phone.msg
  if (obj.emergencyPhone && !ValidationRules.phone.test(obj.emergencyPhone)) errors.emergencyPhone = ValidationRules.phone.msg

  // ── GNSI-mandated fields — required for every application, regardless of
  // which UI submits it (form, CSV import, API). Kept separate from the
  // format checks above so a clearer "required" message shows rather than
  // a format error when the field is simply empty.
  if (!obj.dob)                                     errors.dob = 'Date of Birth is required'
  else {
    // Official windows for the exam(s) this course prepares for, and the
    // class applied for (VI / IX). Sainik uses AISSEE's 1 Apr–31 Mar window,
    // Navodaya JNVST's 1 May–31 Jul one; Combined may satisfy either. Courses
    // with no exam (Foundation) keep the original JNVST-based GNSI rule.
    const exams = (typeof EXAM_BY_COURSE !== 'undefined' && EXAM_BY_COURSE[obj.course]) || []
    const cls = obj.reg?.targetClass === 'IX' ? 'IX' : 'VI'
    const wins = (exams.length ? exams : ['JNVST']).map(x => ({ x, w: officialDobWindow(x, cls, obj.session) })).filter(o => o.w)
    if (wins.length && !wins.some(o => obj.dob >= o.w.from && obj.dob <= o.w.to)) {
      errors.dob = `Date of Birth outside the ${wins.map(o => `${o.x} Class ${cls} window (${o.w.label})`).join(' / ')}`
    } else if (!wins.length && !ValidationRules.dob.test(obj.dob, obj.session)) {
      errors.dob = ValidationRules.dob.msg(obj.session)
    }
  }
  if (!obj.gender)                                   errors.gender = 'Gender is required'
  if (!obj.course)                                   errors.course = 'Course is required'
  if (!obj.cls && obj.course !== 'Combined Course')  errors.cls = 'Class/Batch is required'   // Combined Course has no batch — stored as '—'
  if (!obj.house)                                    errors.house = 'House is required'
  if (!obj.father?.trim())                           errors.father = "Father's Name is required"
  if (!obj.mother?.trim())                           errors.mother = "Mother's Name is required"
  if (!obj.phone?.trim())                            errors.phone = errors.phone || 'Phone is required'
  else if (!ValidationRules.phone.test(obj.phone))    errors.phone = ValidationRules.phone.msg
  if (!obj.address?.trim())                          errors.address = 'Address is required'
  if (!obj.prevSchool?.trim())                        errors.prevSchool = 'Previous School is required'
  if (!obj.category || obj.category === '--')         errors.category = 'Category is required'
  if (!obj.blood?.trim())                              errors.blood = 'Blood Group is required'
  else if (!ValidationRules.blood.test(obj.blood))     errors.blood = ValidationRules.blood.msg
  if (!obj.emergencyName?.trim())                     errors.emergencyName = 'Emergency Contact Name is required'
  if (!obj.emergencyPhone?.trim())                    errors.emergencyPhone = errors.emergencyPhone || 'Emergency Contact Phone is required'
  else if (!ValidationRules.phone.test(obj.emergencyPhone)) errors.emergencyPhone = ValidationRules.phone.msg
  if (!obj.docs || obj.docs.length === 0)              errors.docs = 'At least one enclosure/document must be selected'

  // ── Second round of mandatory fields ──
  if (!obj.religion || obj.religion === '--')          errors.religion = 'Religion is required'
  if (!obj.motherTongue || obj.motherTongue === '--')  errors.motherTongue = 'Mother Tongue is required'
  if (!obj.quota || obj.quota === '--')                errors.quota = 'Quota Type is required'
  if (!obj.hostel_type)                                errors.hostel_type = 'Hostel Type is required'
  if (!obj.entranceScore && obj.entranceScore !== 0)    errors.entranceScore = 'Entrance Score is required'
  if (!obj.concessionAmt && obj.concessionAmt !== 0)    errors.concessionAmt = 'Concession Amount is required'
  if (!obj.whatsapp?.trim())                           errors.whatsapp = errors.whatsapp || 'WhatsApp is required'
  else if (!ValidationRules.phone.test(obj.whatsapp))   errors.whatsapp = ValidationRules.phone.msg
  // Subtype/Batch only required for courses that actually have subtypes
  // (e.g. "Combined Course" has none, so it can't be required for that case)
  const subtypesForCourse = COURSE_STRUCTURE[obj.course]?.subtypes || []
  if (subtypesForCourse.length > 0 && !obj.subtype)     errors.subtype = 'Subtype / Batch is required'
  // Session only required when there is no active session to auto-fill it —
  // when an active session exists, the form field is auto-populated/read-only.
  if (!obj.hasActiveSession && !obj.session?.trim())    errors.session = 'Session is required'

  return Object.keys(errors).length ? errors : null
}

// ─── Sanitization (defense-in-depth against stored XSS) ─────────────────────
function sanitizeStr(v) {
  if (typeof v !== 'string') return v
  return v.trim().replace(/[<>]/g, '').slice(0, 500)
}

function sanitizeApplicationData(obj) {
  const safe = { ...obj }
  ;['name','father','mother','address','remarks','prevSchool','emergencyName','emergencyRel','disabilityNotes'].forEach(k => {
    if (safe[k] != null) safe[k] = sanitizeStr(safe[k])
  })
  // Official registration particulars (reg_details jsonb) — every nested string.
  const deep = v => typeof v === 'string' ? sanitizeStr(v) : Array.isArray(v) ? v.map(deep)
    : (v && typeof v === 'object') ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : v
  if (safe.reg) safe.reg = deep(safe.reg)
  return safe
}

// ─── Rate Limiter (client-side guard against bulk-action abuse) ────────────
class RateLimiter {
  static _hits = {}
  static check(key, limit = 5, windowMs = 60000) {
    const now = Date.now()
    const hits = (this._hits[key] || []).filter(t => now - t < windowMs)
    if (hits.length >= limit) {
      const waitSec = Math.ceil((hits[0] + windowMs - now) / 1000)
      throw new Error(`Too many bulk actions — wait ${waitSec}s and try again`)
    }
    hits.push(now)
    this._hits[key] = hits
    return true
  }
}

const MAX_BULK_OPERATION_SIZE = 100

// ─── Audit Logging (best-effort; never blocks the primary action) ──────────
// Writes into the portal's EXISTING shared audit_logs table
// (columns: id uuid, user_id uuid, user_name text, action text, module text,
//  level text, metadata jsonb, created_at timestamptz) — no schema changes
// needed, and no risk of colliding with other modules that already use it.
async function logAudit(action, recordId, details, role) {
  try {
    const { userId, userName } = getSessionInfo()
    await supabase.from('audit_logs').insert([{
      user_id: userId,                 // null if portal_users id isn't a uuid — safe, column is nullable
      user_name: userName || role,
      action: `admissions.${action}`,  // e.g. 'admissions.CREATE', 'admissions.BULK_DELETE'
      module: 'admissions',
      level: action.includes('DELETE') ? 'warning' : 'info',
      metadata: { recordId, role, ...details },
    }])
  } catch {
    // Never block the user's action if logging fails for any reason.
  }
}

function useWindowWidth() {
  const [width, setWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1200
  )
  useEffect(() => {
    const handler = () => setWidth(window.innerWidth)
    window.addEventListener('resize', handler)
    return () => window.removeEventListener('resize', handler)
  }, [])
  return width
}

function useMobile() { return useWindowWidth() < 768 }

// 🔗 Live housemaster lookup — reads the same `housemasters` table that
// Hostel.jsx's HousemasterTab manages (columns: name, house, phone, email,
// designation, status). Filters to status:'Active' and keys by house name,
// mirroring exactly how Hostel.jsx's notifyHousemasterByHouse() already
// resolves "who is the current housemaster of house X" — so both modules
// agree on the same answer instead of Admissions showing stale fake data.
function useActiveHousemasters() {
  const [byHouse, setByHouse] = useState({})
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const { data, error } = await supabase
        .from('housemasters')
        .select('name, house, phone, email, designation')
        .eq('status', 'Active')
      if (cancelled) return
      if (error) { console.error('useActiveHousemasters fetch error:', error); setLoading(false); return }
      const map = {}
      ;(data || []).forEach(hm => {
        // ✦ Bug fix: house names in `housemasters` aren't guaranteed to match
        // the exact casing used elsewhere (e.g. "KOMBIREI" vs "Kombirei").
        // Object keys are case-sensitive, so a housemaster genuinely
        // assigned and Active could silently fail to match and show "No
        // active housemaster on file" anyway. Keying by a normalized
        // (trimmed, lowercased) form fixes this — see normalizeHouseKey(),
        // which every lookup site below must also use for the match to work.
        const key = normalizeHouseKey(hm.house)
        if (key) map[key] = hm   // one active housemaster per house, matching Hostel.jsx's .maybeSingle() assumption
      })
      setByHouse(map)
      setLoading(false)
    })()
    return () => { cancelled = true }
  }, [])
  return { housemastersByHouse: byHouse, housemastersLoading: loading }
}
// Case/whitespace-insensitive key for matching house names across tables
// that don't consistently agree on casing (e.g. "KOMBIREI" vs "Kombirei").
function normalizeHouseKey(house) { return (house || '').trim().toLowerCase() }
function getHousemaster(housemastersByHouse, house) {
  return housemastersByHouse[normalizeHouseKey(house)]
}
function useTablet() { return useWindowWidth() < 1024 }

// ─── Design Tokens ────────────────────────────────────────────────────────────
const T = {
  navy:    { 50:'#EEF2FF',100:'#C7D2FE',300:'#818CF8',500:'#3730A3',700:'#1E1B4B',900:'#0F0D26' },
  indigo:  { 50:'#EEF2FF',100:'#C7D2FE',400:'#6366F1',500:'#4F46E5',600:'#4338CA',700:'#3730A3' },
  emerald: { 50:'#ECFDF5',100:'#D1FAE5',300:'#6EE7B7',500:'#10B981',600:'#059669',700:'#047857' },
  amber:   { 50:'#FFFBEB',100:'#FEF3C7',300:'#FCD34D',500:'#F59E0B',600:'#D97706',700:'#B45309' },
  violet:  { 50:'#F5F3FF',100:'#EDE9FE',400:'#A78BFA',500:'#8B5CF6',600:'#7C3AED',700:'#6D28D9' },
  rose:    { 50:'#FFF1F2',100:'#FFE4E6',200:'#FECDD3',500:'#F43F5E',600:'#E11D48',700:'#BE123C' },
  slate:   { 50:'#F8FAFC',100:'#F1F5F9',200:'#E2E8F0',300:'#CBD5E1',400:'#94A3B8',500:'#64748B',600:'#475569',700:'#334155',800:'#1E293B',900:'#0F172A' },
  sky:     { 50:'#F0F9FF',100:'#E0F2FE',400:'#38BDF8',500:'#0EA5E9',600:'#0284C7',700:'#0369A1' },
  teal:    { 50:'#F0FDFA',100:'#CCFBF1',400:'#2DD4BF',500:'#14B8A6',600:'#0D9488',700:'#0F766E' },
  orange:  { 50:'#FFF7ED',100:'#FFEDD5',400:'#FB923C',500:'#F97316',600:'#EA580C',700:'#C2410C' },
}

// ─── Page background (kept separate from N.bg so cards read as white
// surfaces sitting on a light page, instead of blending into it) ───────────
const PAGE_BG = '#FBFBFD'

// ─── Design System — flat, Accounts-style banking UI ───────────────────────
// (Same visual language as AccountsDashboardBanking: white cards, hairline
// borders simulated via box-shadow, navy/gold accents, soft elevation
// instead of dual-direction neumorphic shadows.)
const N = {
  bg:       '#FFFFFF',   // card surface (was page-matching neumorphic bg)
  bg2:      '#F5F5F7',   // secondary surface / hover tint
  bg3:      '#E5E5EA',   // tertiary surface / divider tint
  surface:  '#FFFFFF',
  shLight:  'rgba(255,255,255,1)',
  shDark:   'rgba(0,0,0,0.08)',
  text:     '#1D1D1F',
  text2:    '#3A3A3C',
  muted:    '#86868B',
  muted2:   '#6E6E73',
  navy:     '#1D1D1F',
  navyLight:'#3A3A3C',
  gold:     '#D4AF6A',
  goldDark: '#B8915A',
  indigo:   '#4f46e5',
  violet:   '#7c3aed',
  emerald:  '#0A8042',
  amber:    '#d97706',
  rose:     '#D70015',
  sky:      '#0284c7',
  border:   'rgba(0,0,0,0.07)',
  // Soft flat elevation + hairline border baked into one box-shadow string,
  // so every component that already does `boxShadow:N.shadow('md')`
  // automatically gets a clean bordered card with zero code changes.
  shadow:   (size='md') => {
    const m = {
      sm: '0 0 0 1px rgba(0,0,0,.06), 0 1px 2px rgba(0,0,0,.04)',
      md: '0 0 0 1px rgba(0,0,0,.06), 0 1px 2px rgba(0,0,0,.04), 0 8px 20px rgba(0,0,0,.06)',
      lg: '0 0 0 1px rgba(0,0,0,.06), 0 1px 2px rgba(0,0,0,.05), 0 16px 36px rgba(0,0,0,.10)',
    }
    return m[size] || m.md
  },
  // "Active / selected / pressed" state — a colored ring instead of an
  // inverted neumorphic dent. Reads clearly as "selected" on a flat card.
  inset:    (size='md') => {
    const m = {
      sm: '0 0 0 1.5px rgba(29,29,31,.18), inset 0 0 0 1px rgba(0,0,0,.03)',
      md: '0 0 0 2px rgba(29,29,31,.18), inset 0 0 0 1px rgba(0,0,0,.03)',
      lg: '0 0 0 2.5px rgba(29,29,31,.20), inset 0 0 0 1px rgba(0,0,0,.03)',
    }
    return m[size] || m.md
  },
}

// ─── Constants ────────────────────────────────────────────────────────────────
const ADM_STATUSES = ['Applied','Under Review','Admitted','Enrolled','Rejected','Waitlisted']
// ─── Premium clinical theme for the Applications screen (calm white surfaces, teal + navy, hairline borders) ───
const P = { page:'var(--p-page)', card:'var(--p-card)', line:'var(--p-line)', soft:'var(--p-soft)', ink:'var(--p-ink)', sub:'var(--p-sub)', mute:'var(--p-mute)',
  teal:'var(--p-accent)', tealDark:'var(--p-accent-dark)', tealSoft:'var(--p-accent-soft)', navy:'var(--p-navy)', total:'var(--p-total)', serif:"'Source Serif 4','Playfair Display',Georgia,serif" }
// Two looks for the same screen, switched with the Design button. Clinical = white + teal; Executive = ivory + navy + gold.
const THEMES = {
  clinical:  { label:'Clinical',  vars:{ '--p-page':'#F4F7FA', '--p-card':'#FFFFFF', '--p-line':'#E3E9F0', '--p-soft':'#F8FAFC', '--p-ink':'#0E1B2C', '--p-sub':'#5A6B7F', '--p-mute':'#8A97A8',
                '--p-accent':'#0E7C86', '--p-accent-dark':'#0A5F68', '--p-accent-soft':'#E6F4F5', '--p-navy':'#0B2545', '--p-total':'#0B2545' } },
  executive: { label:'Executive', vars:{ '--p-page':'#FAF7F2', '--p-card':'#FFFFFF', '--p-line':'#E8DFCC', '--p-soft':'#FBF8F1', '--p-ink':'#14213D', '--p-sub':'#5E6477', '--p-mute':'#9A9382',
                '--p-accent':'#B8915A', '--p-accent-dark':'#8F6D38', '--p-accent-soft':'#F6EEDC', '--p-navy':'#0B1B3A', '--p-total':'#E2C57E' } },
  // Government-portal look (in the spirit of national exam-agency sites): tricolour rule, deep-blue band, orange call-to-action,
  // square-cornered bordered tables, an announcements strip.
  portal:    { label:'Portal',    vars:{ '--p-page':'#F2F5F9', '--p-card':'#FFFFFF', '--p-line':'#CBD5E3', '--p-soft':'#F3F6FA', '--p-ink':'#1B2A41', '--p-sub':'#4A5B73', '--p-mute':'#7B8AA0',
                '--p-accent':'#1D4F91', '--p-accent-dark':'#143A6B', '--p-accent-soft':'#E6EEF8', '--p-navy':'#17375E', '--p-total':'#17375E' } },
}
const THEME_ORDER = ['clinical', 'executive', 'portal']
const PRO_CSS = `
.pro-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;padding:6px 2px 18px}
.pro-eyebrow{font-size:11px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${P.teal}}
.pro-title{font-family:${P.serif};font-size:32px;line-height:1.1;font-weight:600;color:${P.navy};margin:4px 0 4px;letter-spacing:-.01em}
.pro-sub{font-size:13px;color:${P.sub}}
.pro-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.pro-btn{display:inline-flex;align-items:center;gap:6px;padding:9px 14px;border-radius:10px;border:1px solid ${P.line};background:#fff;color:${P.ink};font:600 12.5px/1 inherit;font-family:inherit;cursor:pointer;transition:border-color .15s,box-shadow .15s,background .15s}
.pro-btn:hover{border-color:${P.teal};box-shadow:0 2px 10px color-mix(in srgb,${P.teal} 15%,transparent)}
.pro-btn.on{background:${P.tealSoft};border-color:${P.teal};color:${P.tealDark}}
.pro-btn.primary{background:${P.teal};border-color:${P.teal};color:#fff;padding:10px 18px;box-shadow:0 4px 14px color-mix(in srgb,${P.teal} 30%,transparent)}
.pro-btn.primary:hover{background:${P.tealDark};border-color:${P.tealDark}}
.pro-seg{display:inline-flex;border:1px solid ${P.line};border-radius:10px;background:#fff;padding:3px;gap:2px}
.pro-seg button{border:0;background:transparent;padding:6px 10px;border-radius:7px;cursor:pointer;font-size:14px}
.pro-seg button.on{background:${P.tealSoft};box-shadow:inset 0 0 0 1px color-mix(in srgb,${P.teal} 33%,transparent)}
.pro-session{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;background:${P.card};border:1px solid ${P.line};border-radius:14px;padding:10px 16px;margin-bottom:14px;font-size:12.5px;color:${P.sub}}
.pro-session select{font:600 12.5px inherit;font-family:inherit;padding:5px 10px;border-radius:8px;border:1px solid ${P.line};background:#fff;color:${P.ink}}
.pro-dot{width:8px;height:8px;border-radius:50%;display:inline-block}
.pro-kpis{display:grid;gap:12px;margin-bottom:12px}
.pro-kpi{position:relative;text-align:left;background:${P.card};border:1px solid ${P.line};border-radius:16px;padding:14px 16px 12px;cursor:pointer;font-family:inherit;transition:transform .15s,box-shadow .15s,border-color .15s;overflow:hidden}
.pro-kpi:hover{transform:translateY(-2px);box-shadow:0 10px 26px -14px rgba(11,37,69,.35)}
.pro-kpi.on{border-color:var(--c);box-shadow:0 0 0 2px color-mix(in srgb,var(--c) 22%,transparent)}
.pro-kpi .k-label{font-size:10.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${P.mute}}
.pro-kpi .k-num{font-family:${P.serif};font-size:30px;font-weight:600;color:${P.ink};line-height:1.1;margin-top:6px;font-variant-numeric:tabular-nums}
.pro-kpi .k-sub{font-size:11.5px;color:${P.sub};margin-top:2px}
.pro-kpi .k-bar{height:4px;border-radius:99px;background:${P.line};margin-top:10px;overflow:hidden}
.pro-kpi .k-bar>i{display:block;height:100%;border-radius:99px;background:var(--c)}
.pro-dist{display:flex;height:8px;border-radius:99px;overflow:hidden;background:${P.line};margin-bottom:18px;gap:2px}
.pro-dist>span{min-width:0;transition:flex .4s}
.pro-panel{background:${P.card};border:1px solid ${P.line};border-radius:18px;padding:16px 18px;margin-bottom:14px;display:flex;flex-direction:column;gap:12px}
.pro-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:99px;border:1px solid ${P.line};background:#fff;color:${P.sub};font:600 11.5px/1 inherit;font-family:inherit;cursor:pointer;transition:all .12s;white-space:nowrap}
.pro-chip:hover{border-color:${P.teal};color:${P.tealDark}}
.pro-chip.on{background:${P.tealSoft};border-color:${P.teal};color:${P.tealDark}}
.pro-chip em{font-style:normal;font-size:10px;font-weight:700;background:${P.soft};border-radius:99px;padding:1px 6px;color:${P.mute}}
.pro-chip.on em{background:#fff;color:${P.tealDark}}
.pro-label{font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:${P.mute};min-width:54px}
.pro-table{width:100%;border-collapse:collapse;font-size:13px}
.pro-table th{padding:12px 14px!important;background:${P.soft}!important;color:${P.sub}!important;font-size:10.5px!important;font-weight:700!important;letter-spacing:.1em!important;text-transform:uppercase;border-bottom:1px solid ${P.line};position:sticky;top:0;white-space:nowrap}
.pro-table td{padding:12px 14px!important;border-bottom:1px solid ${P.soft}}
.pro-table tbody tr{transition:background .12s}
.pro-table tbody tr:hover{background:color-mix(in srgb,${P.tealSoft} 35%,transparent)!important}
.pro-card{background:${P.card};border:1px solid ${P.line};border-radius:18px;overflow:hidden;display:flex;flex-direction:column;position:relative;min-width:0;width:100%;transition:transform .15s,box-shadow .15s,border-color .15s}
.pro-card:hover{transform:translateY(-3px);box-shadow:0 14px 30px -16px rgba(11,37,69,.4);border-color:color-mix(in srgb,${P.teal} 40%,transparent)}
.pro-card.sel{border-color:${P.teal};box-shadow:0 0 0 2px color-mix(in srgb,${P.teal} 20%,transparent)}
.pro-mini{padding:7px 4px;border-radius:9px;border:1px solid ${P.line};background:#fff;font:700 11px/1 inherit;font-family:inherit;cursor:pointer;text-align:center;width:100%;transition:all .12s}
.pro-mini:hover{border-color:currentColor;background:${P.soft}}
.pro-hero{display:contents}
.pro-theme.executive .pro-hero{display:block;background:radial-gradient(120% 140% at 100% 0%,#1C3A6B 0%,#10264A 45%,#0B1B3A 85%);border-radius:24px;padding:26px 28px 22px;margin-bottom:18px;position:relative;overflow:hidden;box-shadow:0 18px 40px -22px rgba(11,27,58,.7)}
.pro-theme.executive .pro-hero::before{content:'';position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,#B8915A,#E2C57E,#B8915A)}
.pro-theme.executive .pro-eyebrow{color:#E2C57E;letter-spacing:.22em}
.pro-theme.executive .pro-title{color:#fff;font-size:36px}
.pro-theme.executive .pro-sub,.pro-theme.executive .pro-hero kbd{color:rgba(255,255,255,.72)!important}
.pro-theme.executive .pro-sub strong{color:#fff!important}
.pro-theme.executive .pro-hero kbd{background:rgba(255,255,255,.08)!important;border-color:rgba(255,255,255,.18)!important}
.pro-theme.executive .pro-hero .pro-head>div:first-child>div:last-child{color:rgba(255,255,255,.5)!important}
.pro-theme.executive .pro-btn{background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.16);color:#fff}
.pro-theme.executive .pro-btn:hover{border-color:#E2C57E;background:rgba(255,255,255,.12);box-shadow:none}
.pro-theme.executive .pro-btn.on{background:rgba(226,197,126,.18);border-color:#E2C57E;color:#F3DDA6}
.pro-theme.executive .pro-btn.primary{background:linear-gradient(135deg,#E2C57E,#B8915A);border-color:#B8915A;color:#1A1406;box-shadow:0 6px 18px rgba(184,145,90,.4)}
.pro-theme.executive .pro-seg{background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.16)}
.pro-theme.executive .pro-seg button.on{background:rgba(226,197,126,.22);box-shadow:inset 0 0 0 1px #E2C57E88}
.pro-theme.executive .pro-session{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.14);color:rgba(255,255,255,.7)}
.pro-theme.executive .pro-session strong{color:#8FE0B0!important}
.pro-theme.executive .pro-session select{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.2);color:#fff}
.pro-theme.executive .pro-session select option{color:#14213D}
.pro-theme.executive .pro-kpi{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.14)}
.pro-theme.executive .pro-kpi:hover{background:rgba(255,255,255,.1);box-shadow:0 12px 28px -16px rgba(0,0,0,.6)}
.pro-theme.executive .pro-kpi.on{border-color:#E2C57E;box-shadow:0 0 0 2px rgba(226,197,126,.3)}
.pro-theme.executive .pro-kpi .k-label{color:rgba(255,255,255,.55)}
.pro-theme.executive .pro-kpi .k-num{color:#fff}
.pro-theme.executive .pro-kpi .k-sub{color:rgba(255,255,255,.62)}
.pro-theme.executive .pro-kpi .k-bar{background:rgba(255,255,255,.14)}
.pro-theme.executive .pro-dist{background:rgba(255,255,255,.14);margin-bottom:0}
.pro-theme.executive .pro-kpis{margin-bottom:14px}
.pro-theme.executive .pro-table th{background:#14213D!important;color:#E2C57E!important}
.pro-theme.executive .pro-panel,.pro-theme.executive .pro-card{box-shadow:0 10px 26px -20px rgba(20,33,61,.5)}
.pro-notice{display:none}
.pro-theme.portal{font-family:'Noto Sans','Open Sans',Inter,'Segoe UI',system-ui,sans-serif}
.pro-theme.portal .pro-hero{display:block;background:#17375E;border-radius:6px;padding:0;margin-bottom:16px;position:relative;overflow:hidden;box-shadow:0 2px 8px rgba(23,55,94,.25)}
.pro-theme.portal .pro-hero::before{content:'';display:block;height:6px;background:linear-gradient(90deg,#FF9933 0 33.3%,#FFFFFF 33.3% 66.6%,#138808 66.6% 100%)}
.pro-theme.portal .pro-hero>*:not(.pro-notice):not(:first-child){margin-left:22px;margin-right:22px}
.pro-theme.portal .pro-head{padding:18px 22px 14px}
.pro-theme.portal .pro-eyebrow{color:#FFB366;letter-spacing:.18em}
.pro-theme.portal .pro-title{font-family:inherit;color:#fff;font-size:26px;font-weight:700;text-transform:uppercase;letter-spacing:.03em}
.pro-theme.portal .pro-sub,.pro-theme.portal .pro-hero kbd{color:rgba(255,255,255,.8)!important}
.pro-theme.portal .pro-sub strong{color:#fff!important}
.pro-theme.portal .pro-hero kbd{background:rgba(255,255,255,.1)!important;border-color:rgba(255,255,255,.25)!important;border-radius:3px!important}
.pro-theme.portal .pro-hero .pro-head>div:first-child>div:last-child{color:rgba(255,255,255,.6)!important}
.pro-theme.portal .pro-btn{border-radius:4px;background:#fff;border-color:#fff;color:#17375E}
.pro-theme.portal .pro-btn:hover{background:#E6EEF8;border-color:#E6EEF8;box-shadow:none}
.pro-theme.portal .pro-btn.on{background:#FFB366;border-color:#FFB366;color:#3A1D00}
.pro-theme.portal .pro-btn.primary{background:#E8731A;border-color:#E8731A;color:#fff;box-shadow:none;text-transform:uppercase;letter-spacing:.04em;font-weight:700}
.pro-theme.portal .pro-btn.primary:hover{background:#C75F10;border-color:#C75F10}
.pro-theme.portal .pro-seg{border-radius:4px;background:#fff;border-color:#fff}
.pro-theme.portal .pro-seg button{border-radius:3px}
.pro-theme.portal .pro-seg button.on{background:#E6EEF8;box-shadow:inset 0 0 0 1px #1D4F91}
.pro-theme.portal .pro-session{border-radius:4px;background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.2);color:rgba(255,255,255,.8)}
.pro-theme.portal .pro-session strong{color:#9FE6B0!important}
.pro-theme.portal .pro-session select{border-radius:4px;background:#fff;color:#17375E}
.pro-theme.portal .pro-notice{display:flex;align-items:center;gap:12px;background:#FFF4E5;border-bottom:1px solid #FFD8A8;border-top:1px solid #FFD8A8;color:#7A3E00;font-size:12.5px;padding:9px 22px;margin:14px 0 0!important;overflow:hidden}
.pro-theme.portal .pro-notice b{background:#E8731A;color:#fff;border-radius:3px;padding:2px 8px;font-size:10.5px;letter-spacing:.1em;text-transform:uppercase;flex-shrink:0}
.pro-theme.portal .pro-notice span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pro-theme.portal .pro-kpis{margin-bottom:14px}
.pro-theme.portal div:has(>.pro-table){border-radius:4px!important}
.pro-theme.portal .pro-kpi{background:#fff;border:1px solid #fff;border-top:4px solid var(--c);border-radius:4px;padding:12px 14px 10px}
.pro-theme.portal .pro-kpi:hover{transform:none;box-shadow:0 4px 14px rgba(0,0,0,.25)}
.pro-theme.portal .pro-kpi.on{box-shadow:0 0 0 3px #FFB366}
.pro-theme.portal .pro-kpi .k-num{font-family:inherit;font-size:28px;font-weight:700;color:#17375E}
.pro-theme.portal .pro-kpi .k-label{color:#4A5B73}
.pro-theme.portal .pro-dist{height:6px;border-radius:0;gap:0;margin-bottom:0;background:rgba(255,255,255,.2)}
.pro-theme.portal .pro-panel{border-radius:4px;border-top:3px solid #17375E}
.pro-theme.portal .pro-chip{border-radius:4px;font-weight:600}
.pro-theme.portal .pro-chip.on{background:#1D4F91;border-color:#1D4F91;color:#fff}
.pro-theme.portal .pro-chip.on em{background:#fff;color:#1D4F91}
.pro-theme.portal .pro-table th{background:#17375E!important;color:#fff!important;border:1px solid #2C4F80!important;border-radius:0}
.pro-theme.portal .pro-table td{border:1px solid #DCE4EF}
.pro-theme.portal .pro-table tbody tr:nth-child(even){background:#F6F9FC!important}
.pro-theme.portal .pro-card{border-radius:4px;border-left:4px solid #17375E}
.pro-theme.portal .pro-mini{border-radius:3px}
.pro-field{font-size:10px;font-weight:700;color:${P.mute};text-transform:uppercase;letter-spacing:.08em;margin-bottom:2px}
@media (max-width:640px){.pro-title{font-size:26px}.pro-actions{width:100%}.pro-btn.primary{order:-1;width:100%;justify-content:center}.pro-btn{padding:8px 11px}}
`
const STAT_META = {
  'Applied':      { color:T.indigo[600], bg:T.indigo[50],  icon:'◎' },
  'Under Review': { color:T.amber[600],  bg:T.amber[50],   icon:'◐' },
  'Admitted':     { color:T.violet[600], bg:T.violet[50],  icon:'◈' },
  'Enrolled':     { color:T.emerald[600],bg:T.emerald[50], icon:'◉' },
  'Rejected':     { color:T.rose[600],   bg:T.rose[50],    icon:'◌' },
  'Waitlisted':   { color:T.slate[500],  bg:T.slate[100],  icon:'◷' },
}
const ADM_DOCS = ['Birth Certificate','Aadhaar Card','Passport Photo','Mark Sheet','Transfer Certificate','Medical Certificate','Caste Certificate','Address Proof']
const CATEGORIES = ['--','General','OBC','SC','ST','EWS','Other']
const RELIGIONS = ['--','Hindu','Muslim','Christian','Meitei Sanamahism','Buddhist','Other']
const MOTHER_TONGUES = ['--','Meitei','Bengali','Nepali','Hindi','Tangkul','Thadou','Other']
const QUOTA_TYPES = ['--','Open','Sports','Defence Ward','Staff Ward','NRI','Other']
const REFERRAL_SOURCES = ['--','Social Media','Newspaper Ad','Alumni','Walk-in','Teacher Referral','Parent Referral','Other']
const COURSE_STRUCTURE = courseStructure({
  Navodaya:          { color:T.indigo[600], bg:T.indigo[50]  },
  Sainik:            { color:T.emerald[600],bg:T.emerald[50] },
  Foundation:        { color:T.violet[600], bg:T.violet[50]  },
  'Combined Course': { color:T.amber[600],  bg:T.amber[50]   },
}, { order: ['Navodaya', 'Sainik', 'Foundation', 'Combined Course'] })   // batches come from courseMap's one standard list
const CLASSES_LIST = ['Achiever','Leader','Champion','Lakshya A','Lakshya B','Lakshya','Umeed','Udaan','Pragati','Class 6','Class 7','Class 8','Class 9','Class 10']
const HOSTEL_TYPES = ['Day Scholar','Boarder','Day Boarder']
const HOSTEL_STYLES = {
  'Boarder':     { bg:T.emerald[50], color:T.emerald[700], border:T.emerald[300], icon:'🏠' },
  'Day Boarder': { bg:T.amber[50],   color:T.amber[700],   border:T.amber[300],   icon:'🌅' },
  'Day Scholar': { bg:T.slate[100],  color:T.slate[500],   border:T.slate[200],   icon:'🏫' },
}
const HOUSES_LIST        = ['Kombirei','Shiroi','Loktak','Singgarei','Koubru','Kangla','Sangai','Takhelei','Block-B','Day Scholar']
const DAY_SCHOLAR_HOUSES = ['Day Scholar']
// 🔗 WARDEN_CONTACTS hardcoded object removed — warden/housemaster info now
// comes from the real `housemasters` table (the same one Hostel.jsx's
// HousemasterTab manages) via the useActiveHousemasters() hook below.
// This closes the same kind of drift gap as the house-capacity fix: before,
// this list was fake placeholder data that could never reflect a real
// staffing change made in Hostel.jsx.

// ─── Utilities ────────────────────────────────────────────────────────────────
const fmt = n => Number(n||0).toLocaleString('en-IN')
const avatarColor = name => {
  const hues = [T.indigo[600],T.violet[600],T.emerald[600],T.amber[600],T.sky[500],T.rose[500],T.teal[500]]
  return hues[(name||'').charCodeAt(0) % hues.length]
}
const now = () => new Date().toISOString()
const dateFmt = iso => iso ? new Date(iso).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : '—'
const timeFmt = iso => iso ? new Date(iso).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}) : '—'

function deriveHostelType(house, hostelType) {
  if (house && DAY_SCHOLAR_HOUSES.includes(house)) return 'Day Scholar'
  if (HOSTEL_TYPES.includes(hostelType)) return hostelType
  return 'Day Scholar'
}

const DRAFT_KEY = 'gnsi_adm_draft'

// ═════════════════════════════════════════════════════════════════════════
// APPLICATION ↔ STUDENT TWO-WAY FIELD SYNC — keeps the genuinely shared
// personal/academic fields consistent between `admissions` and `students`
// for the same GCC No., in both directions. Deliberately excludes:
//   • status — the two tables use entirely different, non-overlapping
//     vocabularies (Applied/Admitted/Enrolled/Rejected/Waitlisted vs.
//     Active/Inactive/Dropout/Passed Out). Forcing one into the other
//     would silently corrupt real meaning (e.g. a student marked Dropout
//     does not mean their original application should read "Rejected").
//     Status connection instead uses a read-only live cross-reference —
//     see getLinkedStudentStatus / getLinkedApplicationStatus below.
//   • every field that only exists on one side (entrance_score,
//     scholarship_pct, medical_conditions, admission_date, etc.) — these
//     are lifecycle-specific and have no counterpart to sync with.
// Column-name pairs below were confirmed directly against both tables'
// real schemas, not assumed from either file's field-mapping helper.
// ═════════════════════════════════════════════════════════════════════════
const ADM_STUDENT_SYNC_FIELDS = [
  // [admissions column, students column]
  ['applicant_name', 'name'],
  ['dob', 'dob'],
  ['gender', 'gender'],
  ['blood_group', 'blood_group'],
  ['course', 'course'],
  ['batch', 'batch'],
  ['class_name', 'class_name'],
  ['house', 'house'],
  ['hostel_type', 'hostel_type'],
  ['session', 'session'],
  ['father_name', 'father_name'],
  ['mother_name', 'mother_name'],
  ['phone', 'phone'],
  ['parent_phone', 'parent_phone'],
  ['address', 'address'],
  ['prev_school', 'prev_school'],
  ['referral_source', 'referral_source'],
  ['remarks', 'remarks'],
  ['photo_url', 'photo_url'],
]

// ── Drift guard: Admissions.jsx and Students.jsx each keep their OWN copy
// of this same field-pair list (they share no imports/build step, so a
// single shared constant isn't possible without a larger refactor). If
// someone updates one list and forgets the other, syncAdmissionToStudent
// and syncStudentToAdmission would silently start pushing data
// one-directionally with no error — exactly the shape of bug that caused
// the GCC 1135 admissions-row gap earlier this project. Since both
// modules run in the same browser/session, cross-check via localStorage:
// whichever module loads second compares its own normalized field list
// against whatever the other module last wrote, and surfaces a loud
// warning (console + one-time toast) if they've diverged. This never
// blocks anything — it's a tripwire, not a gate.
function checkSyncFieldDrift(moduleName, fieldPairs, normalizeToStudentAdm) {
  try {
    const STORAGE_KEY = 'gnsi_sync_fields_check_v1'
    // Normalize to a stable [studentsCol, admissionsCol] shape regardless
    // of which order this module's own array uses, so the two modules'
    // entries compare on equal footing.
    const normalized = fieldPairs.map(pair => normalizeToStudentAdm(pair)).sort((a, b) => a[0].localeCompare(b[0]))
    const signature = JSON.stringify(normalized)
    const raw = localStorage.getItem(STORAGE_KEY)
    const prev = raw ? JSON.parse(raw) : null
    if (prev && prev.module !== moduleName && prev.signature !== signature) {
      const prevFields = new Set(JSON.parse(prev.signature).map(p => p[0]))
      const thisFields = new Set(normalized.map(p => p[0]))
      const onlyHere = [...thisFields].filter(f => !prevFields.has(f))
      const onlyThere = [...prevFields].filter(f => !thisFields.has(f))
      console.error(
        `⚠ SYNC FIELD DRIFT DETECTED between Admissions.jsx and Students.jsx — their admissions↔students sync field lists no longer match.\n` +
        (onlyHere.length ? `Only in ${moduleName}: ${onlyHere.join(', ')}\n` : '') +
        (onlyThere.length ? `Only in ${prev.module}: ${onlyThere.join(', ')}\n` : '') +
        `A field present in only one list will sync one-directionally with no error. Update both ADM_STUDENT_SYNC_FIELDS (Admissions.jsx) and STUDENT_ADM_SYNC_FIELDS (Students.jsx) to match.`
      )
      return { drift: true, onlyHere, onlyThere, otherModule: prev.module }
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ module: moduleName, signature, checkedAt: new Date().toISOString() }))
    return { drift: false }
  } catch (e) {
    console.warn('checkSyncFieldDrift failed (non-blocking):', e)
    return { drift: false }
  }
}

/**
 * Pushes the shared fields from a just-saved `admissions` row into the
 * matching `students` row (same gcc_no), if one exists. Silently does
 * nothing if the applicant hasn't been enrolled yet — this is a sync
 * between two EXISTING records, never a way to create one (that's still
 * only promoteToStudent's job, unchanged). Never throws — a sync failure
 * should not block the admissions save that triggered it; errors are
 * logged to console for visibility instead.
 */
/**
 * Broadcast helpers — new event 'gnsi:admissions-updated' joins the
 * existing 'gnsi:students-updated' contract Students.jsx/Hostel.jsx
 * already use. Admissions.jsx previously dispatched nothing at all, so a
 * sync in either direction here was invisible to every other module
 * (including Student360.jsx, whose "no admission record" mismatch check
 * reads the `admissions` table directly) until someone else's own
 * refresh/poll cycle happened to catch it. Never throws — same
 * never-block-the-save guarantee as the sync functions themselves.
 */
function broadcastStudentsUpdate(detail) {
  try { window.dispatchEvent(new CustomEvent('gnsi:students-updated', { detail })) } catch (e) {
    console.error('broadcastStudentsUpdate failed:', e)
  }
}
function broadcastAdmissionsUpdate(detail) {
  try { window.dispatchEvent(new CustomEvent('gnsi:admissions-updated', { detail })) } catch (e) {
    console.error('broadcastAdmissionsUpdate failed:', e)
  }
}

async function syncAdmissionToStudent(gccNo, admissionsDbRow) {
  try {
    const { data: existing } = await supabase.from('students').select('id').eq('gcc_no', gccNo).maybeSingle()
    if (!existing) return // not enrolled yet — nothing to sync to
    const studentUpdate = {}
    for (const [admCol, stuCol] of ADM_STUDENT_SYNC_FIELDS) {
      if (admissionsDbRow[admCol] !== undefined) studentUpdate[stuCol] = admissionsDbRow[admCol]
    }
    if (Object.keys(studentUpdate).length === 0) return
    const { error } = await supabase.from('students').update(studentUpdate).eq('id', existing.id)
    if (error) console.error('syncAdmissionToStudent failed:', error.message)
    else broadcastStudentsUpdate({ type: 'admission_sync', gcc_no: gccNo, student_id: existing.id })
  } catch (err) {
    console.error('syncAdmissionToStudent failed:', err)
  }
}

// ═════════════════════════════════════════════════════════════════════════
// GUARDED WRITE WRAPPER — mirror of updateStudentsRows in Students.jsx (see
// its full comment there for the reasoning). Routes every write to
// `admissions` through one function that updates the row AND syncs it, so
// a future write can't silently skip the sync the way several existing
// call sites did before this pass. Existing call sites are being migrated
// onto this incrementally; new code should always use this instead of a
// bare `supabase.from('admissions').update(...)`.
//   await updateAdmissionsRows({ match: {gcc_no: id}, patch: dbRow })
//   await updateAdmissionsRows({ match: {gcc_no: {in: ids}}, patch: {house} })
async function updateAdmissionsRows({ match, patch }) {
  let query = supabase.from('admissions').update(patch)
  for (const [col, val] of Object.entries(match)) {
    query = (val && typeof val === 'object' && 'in' in val) ? query.in(col, val.in) : query.eq(col, val)
  }
  const { data, error } = await query.select('gcc_no')
  if (error) return { error }
  broadcastAdmissionsUpdate({ type: 'update', gcc_nos: (data || []).map(r => r.gcc_no) })
  const patchHasSyncedField = ADM_STUDENT_SYNC_FIELDS.some(([admCol]) => patch[admCol] !== undefined)
  if (patchHasSyncedField) {
    for (const row of (data || [])) {
      if (row.gcc_no != null) syncAdmissionToStudent(row.gcc_no, patch)
    }
  }
  return { data, error: null }
}

/**
 * Pushes the shared fields from a just-saved `students` row into the
 * matching `admissions` row (same gcc_no), if one exists. Mirror of
 * syncAdmissionToStudent above, opposite direction. Same never-throws
 * guarantee — a sync failure must never block the student save that
 * triggered it.
 */
async function syncStudentToAdmission(gccNo, studentsDbRow) {
  try {
    const { data: existing } = await supabase.from('admissions').select('gcc_no').eq('gcc_no', gccNo).maybeSingle()
    if (!existing) return // no original application on file — nothing to sync to
    const admUpdate = {}
    for (const [admCol, stuCol] of ADM_STUDENT_SYNC_FIELDS) {
      if (studentsDbRow[stuCol] !== undefined) admUpdate[admCol] = studentsDbRow[stuCol]
    }
    if (Object.keys(admUpdate).length === 0) return
    const { error } = await supabase.from('admissions').update(admUpdate).eq('gcc_no', gccNo)
    if (error) console.error('syncStudentToAdmission failed:', error.message)
    else broadcastAdmissionsUpdate({ type: 'student_sync', gcc_no: gccNo })
  } catch (err) {
    console.error('syncStudentToAdmission failed:', err)
  }
}

/**
 * Read-only live lookup — for a given GCC No., returns the CURRENT
 * students.status if that person has been enrolled, or null if not.
 * Never written to; purely for display (e.g. "Current student status:
 * Active" shown on an already-enrolled application).
 */
async function getLinkedStudentStatus(gccNo) {
  try {
    const { data } = await supabase.from('students').select('status, admission_date').eq('gcc_no', gccNo).maybeSingle()
    return data || null
  } catch (err) {
    console.error('getLinkedStudentStatus failed:', err)
    return null
  }
}

// ═════════════════════════════════════════════════════════════════════════
// GOOGLE DRIVE PHOTO STORAGE — one shared GNSI Drive account, every
// student's photo uploaded into a single "GNSI Admissions Photos" folder,
// named by GCC No. Uses Google Identity Services (GIS) for OAuth — no
// backend server needed, works entirely from the browser.
//
// ✦ SETUP REQUIRED BEFORE THIS WORKS (cannot be done from code):
//   1. Create a Google Cloud project at console.cloud.google.com
//   2. Enable the "Google Drive API" for that project
//   3. Create an OAuth 2.0 Client ID (Application type: Web application)
//      — Authorized JavaScript origin: https://www.guidancekhangabok.in
//        (and http://localhost:PORT for local dev, if needed)
//   4. Paste the Client ID below, replacing the placeholder.
//   5. On first use, whichever staff member is logged in will see a
//      "Connect Google Drive" prompt — they sign in with the ONE shared
//      GNSI Google account (not their own), granting Drive access. That
//      authorization is then reused for all future uploads until the
//      token expires (Google tokens typically last ~1 hour; this module
//      re-prompts automatically when that happens).
// ═════════════════════════════════════════════════════════════════════════
const GOOGLE_DRIVE_CLIENT_ID = '683423605919-vt02fh84rnv4ai9o12qbbuitffvsh9ah.apps.googleusercontent.com'
const GNSI_DRIVE_FOLDER_NAME = 'GNSI Admissions Photos'

let _gisLoaded = false
let _driveAccessToken = null
let _driveFolderId = null

function loadGoogleIdentityScript() {
  return new Promise((resolve, reject) => {
    if (_gisLoaded && window.google?.accounts?.oauth2) { resolve(); return }
    const existing = document.getElementById('gis-script')
    if (existing) { existing.addEventListener('load', () => { _gisLoaded = true; resolve() }); return }
    const script = document.createElement('script')
    script.id = 'gis-script'
    script.src = 'https://accounts.google.com/gsi/client'
    script.onload = () => { _gisLoaded = true; resolve() }
    script.onerror = () => reject(new Error('Failed to load Google Identity Services script'))
    document.head.appendChild(script)
  })
}

// Requests a fresh Drive access token via Google's OAuth popup — this is
// the "Connect Google Drive" step. Scope is deliberately narrow
// (drive.file — only files this app creates, not the whole Drive) so the
// shared account isn't granting broad access to everything in its Drive.
//
// ✦ Bug fix: if the OAuth popup is blocked by the browser, or the person
// closes it without finishing sign-in, or denies the request in a way
// Google's client doesn't surface as an error, initTokenClient's callback
// is never invoked at all — the Promise then hangs forever with no error
// and no success, which is exactly what showed as "Uploading to Drive…"
// getting permanently stuck. A hard timeout guarantees this always
// resolves one way or another.
function requestDriveAccessToken() {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) { reject(new Error('Google Identity Services not loaded')); return }
    if (GOOGLE_DRIVE_CLIENT_ID.startsWith('REPLACE_WITH')) {
      reject(new Error('Google Drive Client ID not configured yet — see GOOGLE_DRIVE_CLIENT_ID at the top of Admissions.jsx'))
      return
    }
    let settled = false
    const timeoutId = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('Google sign-in timed out — the popup may have been blocked or closed. Please allow popups for this site and try again.'))
    }, 45000) // 45s — generous enough for a real sign-in, short enough to not feel "stuck"

    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_DRIVE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (resp) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutId)
        if (resp.error) { reject(new Error(resp.error)); return }
        _driveAccessToken = resp.access_token
        resolve(resp.access_token)
      },
      error_callback: (err) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutId)
        // Covers the case Google's client CAN detect and report — e.g.
        // popup_closed, popup_failed_to_open (blocked by browser).
        reject(new Error(err?.type === 'popup_failed_to_open'
          ? 'Google sign-in popup was blocked by your browser. Please allow popups for this site and try again.'
          : 'Google sign-in was cancelled.'))
      },
    })
    try {
      tokenClient.requestAccessToken()
    } catch (err) {
      if (!settled) { settled = true; clearTimeout(timeoutId); reject(err) }
    }
  })
}

async function ensureDriveAccessToken() {
  if (_driveAccessToken) return _driveAccessToken
  await loadGoogleIdentityScript()
  return requestDriveAccessToken()
}

// Finds (or creates, on first ever use) the shared "GNSI Admissions
// Photos" folder in the connected account's Drive, so every upload lands
// in one predictable place rather than scattered across "My Drive".
async function ensureGnsiPhotosFolder(token) {
  if (_driveFolderId) return _driveFolderId
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`name='${GNSI_DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  const searchData = await searchRes.json()
  if (searchData.files?.length) { _driveFolderId = searchData.files[0].id; return _driveFolderId }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: GNSI_DRIVE_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  })
  const createData = await createRes.json()
  if (!createData.id) throw new Error('Failed to create GNSI Admissions Photos folder in Drive')
  _driveFolderId = createData.id
  return _driveFolderId
}

/**
 * Uploads a photo File object to the shared GNSI Drive account, inside the
 * "GNSI Admissions Photos" folder, named by GCC No. Makes the uploaded
 * file link-viewable (anyone with the link can view, not edit) so the
 * resulting URL works directly as an <img src> elsewhere in the app —
 * same as any other photoUrl value today.
 *
 * Returns { url, fileId } on success. Throws on failure — callers should
 * catch and show a clear error rather than silently leaving photoUrl blank.
 */
async function uploadPhotoToGoogleDrive(file, gccNo) {
  const token = await ensureDriveAccessToken()
  const folderId = await ensureGnsiPhotosFolder(token)

  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
  const metadata = { name: `GCC-${gccNo}.${ext}`, parents: [folderId] }

  const form = new FormData()
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }))
  form.append('file', file)

  const uploadRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  })
  const uploadData = await uploadRes.json()
  if (!uploadData.id) throw new Error('Upload to Google Drive failed')

  // Make the file link-viewable so it works as a direct image URL.
  const permRes = await fetch(`https://www.googleapis.com/drive/v3/files/${uploadData.id}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  })
  // A file that is not shared stays private: the saved link then shows a broken image to everyone but the uploader.
  if (!permRes.ok) throw new Error('The photo uploaded but Google Drive would not make it viewable, so it would show as blank. Please try again.')

  // Drive's direct-image-embed URL format (works in <img src>, unlike the
  // normal "view" link which opens Drive's viewer page instead of the raw image).
  // ✦ Bug fix: drive.google.com/uc?export=view is meant for browser
  // navigation, not hotlinking — it often fails to render in a plain
  // <img src> (shows broken-image icon) due to Drive's redirect/permission
  // handling, especially right after upload. The thumbnail endpoint is
  // specifically designed for embedding and renders reliably.
  const url = `https://drive.google.com/thumbnail?id=${uploadData.id}&sz=w1000`
  return { url, fileId: uploadData.id }
}


// ─── CSV / Export Helpers ──────────────────────────────────────────────────────
function toCSV(rows) {
  const headers = ['GCC No','Adm No','Name','DOB','Gender','Blood','Category','Religion','Mother Tongue','Course','Subtype','Class','House','Hostel Type','Session','Status','Father','Mother','Phone','WhatsApp','Prev School','Address','Quota','Referral','Scholarship %','Entrance Score','Interview Score','Remarks']
  const escape = v => `"${String(v||'').replace(/"/g,'""')}"`
  const lines = [headers.map(escape).join(',')]
  rows.forEach(a => lines.push([
    a.gcc,a.admNo,a.name,a.dob,a.gender,a.blood,a.category,a.religion,a.motherTongue,
    a.course,a.subtype,a.cls,a.house,a.hostel_type,a.session,a.status,
    a.father,a.mother,a.phone,a.whatsapp,a.prevSchool,a.address,
    a.quota,a.referral,a.scholarshipPct,a.entranceScore,a.interviewScore,a.remarks,
  ].map(escape).join(',')))
  return lines.join('\n')
}

function downloadCSV(content, filename) {
  const blob = new Blob([content], { type:'text/csv;charset=utf-8;' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href     = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

// ═════════════════════════════════════════════════════════════════════════
// ✦ NEW FEATURE (placeholder — needs real edge function wiring):
// Auto-fire WhatsApp + SMS status update to parents on every admission
// status change (Applied → Admitted → Fee collected → Enrolled), via the
// existing MSG91-backed Supabase Edge Function already set up elsewhere in
// the project. This file does NOT know that function's real name or
// parameter shape yet — sendStatusNotification() below is the ONE place
// to fill that in once it's found. Everything that CALLS this function
// (the trigger points, in handleAdmit/handleEnroll/handleSave/fee-collect)
// is already wired correctly and does not need to change.
// ═════════════════════════════════════════════════════════════════════════

// Message text per status — reuses the same tone/format as buildWAMsg's
// existing templates above, just triggered automatically instead of via
// manual WhatsApp blast.
function buildStatusNotification(a, status) {
  const texts = {
    Applied:   `Dear Parent of ${a.name}, your application (GCC: ${a.gcc}) has been received by GNSI. We will contact you with further updates. – GNSI, Khangabok`,
    Admitted:  `Dear Parent of ${a.name}, your ward has been Admitted to GNSI (GCC: ${a.gcc}). Please report to the office to complete fee formalities. – GNSI, Khangabok`,
    'Fee Collected': `Dear Parent of ${a.name}, admission fee for GCC ${a.gcc} has been received. Thank you. – GNSI, Khangabok`,
    Enrolled:  `Dear Parent of ${a.name}, your ward is now Enrolled at GNSI (Adm No: ${a.admNo||'—'}). Welcome to the GNSI family! – GNSI, Khangabok`,
  }
  return texts[status] || null
}

/**
 * Auto-opens a wa.me chat pre-filled with the status-update message, to the
 * parent's WhatsApp (falls back to phone if no separate WhatsApp number is
 * on file). This is the same wa.me mechanism WABlastModal already uses for
 * manual blasts — wa.me can't send silently, so this still requires staff
 * to click "Send" in the opened tab; what's new is that the tab now opens
 * automatically the moment a status actually changes, instead of only via
 * a manual blast action.
 *
 * SMS (MSG91) is NOT wired yet — that still needs the real edge function
 * name/parameters before it can be added here. Never throws — a
 * notification failure should never block the actual status change or
 * admission workflow it's attached to.
 */
async function sendStatusNotification(a, status) {
  const text = buildStatusNotification(a, status)
  const phone = (a.whatsapp || a.phone || '').replace(/\D/g, '')
  if (!text || !phone) return
  try {
    window.open(`https://wa.me/91${phone}?text=${encodeURIComponent(text)}`, '_blank')
  } catch (err) {
    console.error('[sendStatusNotification] failed (non-blocking):', err)
  }
}

function buildWAMsg(a, template='admission') {
  const templates = {
    admission: `Dear Parent of *${a.name}*,\n\nWe are pleased to inform you that your ward has been *Admitted* to GNSI for session *${a.session||''}*.\n\nGCC No: *${a.gcc}*\nAdm No: *${a.admNo||'Pending'}*\nCourse: *${a.course||''}${a.subtype?' – '+a.subtype:''}*\nHouse: *${a.house||'TBD'}*\nHostel Type: *${a.hostel_type}*\n\nPlease report to the office at the earliest to complete formalities.\n\n– GNSI, Khangabok`,
    interview: `Dear Parent of *${a.name}* (GCC: ${a.gcc}),\n\nKindly note that the *Interview / Entrance Test* for your ward has been scheduled.\n\nPlease bring all original documents and report to GNSI campus by 8:00 AM on the scheduled date.\n\n– GNSI, Khangabok`,
    fee_due: `Dear Parent of *${a.name}* (GCC: ${a.gcc}),\n\nThis is a gentle reminder that the *admission fee* for your ward is still pending.\n\nPlease visit the accounts office at the earliest to avoid cancellation of the seat.\n\n– GNSI, Khangabok`,
  }
  return templates[template] || templates.admission
}

// ─── Field Mappers ─────────────────────────────────────────────────────────────
function mapToDB(app) {
  const hostelType = deriveHostelType(app.house, app.hostel_type)
  return {
    gcc_no:          app.gcc ? parseInt(app.gcc) : undefined,
    applicant_name:  app.name        || '',
    dob:             app.dob         || null,
    gender:          app.gender      || null,
    blood_group:     app.blood       || null,
    category:        (!app.category||app.category==='--') ? null : app.category,
    religion:        (!app.religion||app.religion==='--') ? null : app.religion,
    mother_tongue:   (!app.motherTongue||app.motherTongue==='--') ? null : app.motherTongue,
    quota_type:      (!app.quota||app.quota==='--') ? null : app.quota,
    referral_source: (!app.referral||app.referral==='--') ? null : app.referral,
    disability_flag: app.disabilityFlag || false,
    disability_notes:app.disabilityNotes|| null,
    scholarship_pct: app.scholarshipPct ? parseFloat(app.scholarshipPct) : null,
    concession_amt:  app.concessionAmt  ? parseFloat(app.concessionAmt)  : null,
    security_deposit:app.securityDeposit? parseFloat(app.securityDeposit): null,
    transport_fee:   app.transportFee   ? parseFloat(app.transportFee)   : null,
    entrance_score:  app.entranceScore  ? parseFloat(app.entranceScore)  : null,
    interview_score: app.interviewScore ? parseFloat(app.interviewScore) : null,
    interview_date:  app.interviewDate  || null,
    followup_date:   app.followupDate   || null,
    bed_number:      app.bedNumber      || null,
    emergency_contact_name: app.emergencyName  || null,
    emergency_contact_phone:app.emergencyPhone || null,
    emergency_contact_rel:  app.emergencyRel   || null,
    sibling_gcc:     app.siblingGcc    ? parseInt(app.siblingGcc) : null,
    course:          app.course        || null,
    // Standard batch names ("ELITE" / "Udaan — ENG" → Udaan); anything else as typed.
    subtype:         stdBatch(app.subtype) || null,
    batch:           stdBatch(app.cls)     || null,
    house:           app.house         || null,
    session:         app.session       || null,
    hostel_type:     hostelType,
    status:          app.status        || 'Applied',
    father_name:     app.father        || null,
    mother_name:     app.mother        || null,
    phone:           app.phone         || null,
    whatsapp:        app.whatsapp      || null,
    prev_school:     app.prevSchool    || null,
    address:         app.address       || null,
    remarks:         app.remarks       || null,
    photo_url:       app.photoUrl      || null,
    instalment_plan: app.instalmentPlan|| 'monthly',
    // Official AISSEE / JNVST registration particulars + enclosures. Left
    // undefined (so the column is untouched) when the caller has no `reg`,
    // e.g. CSV import or quick edits.
    reg_details:     app.reg ? { ...app.reg, docs: app.docs || [] } : undefined,
    target_exam:     app.reg ? ((EXAM_BY_COURSE[app.course] || []).join('+') || null) : undefined,
  }
}

function mapFromDB(row) {
  return {
    id:               row.gcc_no,
    gcc:              String(row.gcc_no),
    admNo:            row.adm_no,
    name:             row.applicant_name,
    dob:              row.dob,
    gender:           row.gender,
    blood:            row.blood_group,
    category:         row.category       || '--',
    religion:         row.religion       || '--',
    motherTongue:     row.mother_tongue  || '--',
    quota:            row.quota_type     || '--',
    referral:         row.referral_source|| '--',
    disabilityFlag:   row.disability_flag|| false,
    disabilityNotes:  row.disability_notes||'',
    scholarshipPct:   row.scholarship_pct||'',
    concessionAmt:    row.concession_amt  ||'',
    securityDeposit:  row.security_deposit||'',
    transportFee:     row.transport_fee   ||'',
    entranceScore:    row.entrance_score  ||'',
    interviewScore:   row.interview_score ||'',
    interviewDate:    row.interview_date  ||'',
    followupDate:     row.followup_date   ||'',
    bedNumber:        row.bed_number      ||'',
    emergencyName:    row.emergency_contact_name ||'',
    emergencyPhone:   row.emergency_contact_phone||'',
    emergencyRel:     row.emergency_contact_rel  ||'',
    siblingGcc:       row.sibling_gcc ? String(row.sibling_gcc) : '',
    course:           row.course,
    subtype:          row.subtype,
    cls:              row.batch,
    house:            row.house,
    session:          row.session,
    hostel_type:      row.hostel_type      || 'Day Scholar',
    status:           row.status,
    father:           row.father_name,
    mother:           row.mother_name,
    phone:            row.phone,
    whatsapp:         row.whatsapp,
    prevSchool:       row.prev_school,
    address:          row.address,
    remarks:          row.remarks,
    photoUrl:         row.photo_url        || '',
    instalmentPlan:   row.instalment_plan  || 'monthly',
    reg:              (row.reg_details && Object.keys(row.reg_details).length) ? row.reg_details : null,
    targetExam:       row.target_exam      || '',
    // Enclosures were never persisted before (always reset to []); they now
    // live in reg_details.docs.
    docs:             Array.isArray(row.reg_details?.docs) ? row.reg_details.docs : [],
    created_at:       row.created_at,
    updated_at:       row.updated_at,
    notes:            [],
    auditLog:         [],
    houseLog:         [],
  }
}

// ─── Supabase helpers ──────────────────────────────────────────────────────────
// ─── Styles ────────────────────────────────────────────────────────────────────
const styles = {
  inp: {
    width:'100%', padding:'10px 14px', borderRadius:10,
    border:`1px solid ${P.line}`, fontSize:13,
    outline:'none', boxSizing:'border-box',
    backgroundColor:'#FFFFFF',
    color:N.text, fontFamily: "'Inter','Segoe UI',system-ui,sans-serif",
    boxShadow:'none',
    transition:'box-shadow .15s, border-color .15s',
  },
  label: {
    display:'block', fontSize:10, fontWeight:700, color:N.muted,
    marginBottom:5, textTransform:'uppercase', letterSpacing:'.09em',
  },
}

// ─── Keyboard Shortcuts Hook ───────────────────────────────────────────────────
function useKeyboardShortcuts({ onNew, onSearch, onEscape, onToggleView, onToggleDark }) {
  useEffect(() => {
    const handler = e => {
      const tag = document.activeElement?.tagName?.toLowerCase()
      const inInput = ['input','textarea','select'].includes(tag)
      if (e.key === 'Escape') { onEscape?.(); return }
      if (inInput) return
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); onNew?.() }
      if (e.key === '/')                  { e.preventDefault(); onSearch?.() }
      if (e.key === 'v' || e.key === 'V') { e.preventDefault(); onToggleView?.() }
      if (e.key === 'd' || e.key === 'D') { e.preventDefault(); onToggleDark?.() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onNew, onSearch, onEscape, onToggleView, onToggleDark])
}

// ─── Shared UI ─────────────────────────────────────────────────────────────────
// Tries the application's own photo, then the linked student's photo, then the placeholder — a link that fails to
// load (private Drive file, expired link) no longer leaves a broken-image icon.
function Avatar({ name, size=36, photoUrl, altUrl }) {
  const [broken, setBroken] = useState([])
  const url = [photoUrl, altUrl].find(u => u && !broken.includes(u))
  if (url) return (
    <img src={url} alt={name} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(b => [...b, url])}
      style={{ width:size, height:size, borderRadius:'50%', objectFit:'cover', flexShrink:0, border:`2px solid ${T.slate[200]}` }} />
  )
  // Generic photo-placeholder icon (rounded square, mountain/sun graphic) —
  // used as the default whenever no photo has been uploaded, instead of a
  // colored circle with the person's initial.
  return (
    <div style={{ width:size, height:size, borderRadius:size*0.28, background:'#F1F0EC', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, overflow:'hidden' }}>
      <svg viewBox="0 0 24 24" width={size*0.62} height={size*0.62} fill="none">
        <rect x="2" y="3" width="20" height="18" rx="3" stroke="#C9C6BC" strokeWidth="1.6"/>
        <circle cx="8" cy="9" r="2" fill="#F2B84B"/>
        <path d="M2 16.5L7.5 11L13 16.5" stroke="#8FBF6B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M9 18.5L15.5 12L22 18.5" stroke="#8FBF6B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </div>
  )
}

// Jump from an application to the same person in every student-side module. Only shown once a student record exists.
function StudentModuleLinks({ a, link, onNavigate, onOpenLocker, onPrintConfirmation }) {
  if (!onNavigate || !link || link.state === 'noStudent') return null
  const gcc = parseInt(a.gcc)
  const go = (fn, module) => () => { fn?.(); onNavigate(module) }
  const items = [
    ...(onPrintConfirmation && a.status === 'Enrolled' ? [['🖨 Admission form', onPrintConfirmation]] : []),
    ...(onOpenLocker ? [['🔐 Document locker', onOpenLocker]] : []),
    ['🎓 Student profile', go(() => handoffToStudents({ gcc }), 'students')],
    ['📒 Fee ledger', () => { openStudentLedger(gcc) }],
    ['💳 Collect fee', go(() => handoffToFees({ gcc }), 'fees')],
    ['🗓 Attendance', go(() => handoffToAttendance({ page: 'student360', gcc }), 'attendance')],
    ...(a.hostel_type && a.hostel_type !== 'Day Scholar' ? [['🏠 Hostel', () => onNavigate('hostel')]] : []),
  ]
  return (
    <div style={{ display:'flex', gap:6, flexWrap:'wrap', alignItems:'center', marginBottom:12 }}>
      <span style={{ fontSize:10, fontWeight:800, color:T.slate[400], textTransform:'uppercase', letterSpacing:'.08em' }}>Open in</span>
      {items.map(([label, fn]) => (
        <button key={label} type="button" onClick={fn}
          style={{ padding:'5px 11px', borderRadius:99, border:`1px solid ${T.indigo[200]}`, background:T.indigo[50], color:T.indigo[700], fontSize:11.5, fontWeight:700, cursor:'pointer' }}>{label}</button>
      ))}
    </div>
  )
}

const LINK_TONE = { ok: ['#047857', '#ecfdf5'], noStudent: ['#b42318', '#fef3f2'], notEnrolled: ['#9a5b00', '#fffaeb'], status: ['#9a5b00', '#fffaeb'], diff: ['#9a5b00', '#fffaeb'], dup: ['#b42318', '#fef3f2'] }
// Small "is this application in step with its Students record?" pill. Open applications with no student show nothing.
function StudentLinkBadge({ link }) {
  if (!link) return null
  const [fg, bg] = LINK_TONE[link.state] || LINK_TONE.ok
  const tip = link.state === 'diff' ? link.diffs.map(d => `${d.field}: Admissions "${d.adm || '—'}" vs Students "${d.stu || '—'}"`).join('\n') : (link.note || 'Admission and student record agree')
  return <span title={tip} style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:99, color:fg, background:bg, border:`1px solid ${fg}33`, whiteSpace:'nowrap' }}>
    {link.state === 'ok' ? '🎓 ' : '⚠ '}{LINK_LABEL[link.state]}{link.state === 'diff' ? ` (${link.diffs.length})` : ''}
  </span>
}

function StatusBadge({ status }) {
  const m = STAT_META[status] || { color:T.slate[500], bg:T.slate[100], icon:'◌' }
  return (
    <span style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'3px 9px', borderRadius:99, fontSize:11, fontWeight:700, background:m.bg, color:m.color, border:`1px solid ${m.color}30`, whiteSpace:'nowrap' }}>
      <span style={{ fontSize:9 }}>{m.icon}</span>{status}
    </span>
  )
}

function HostelTypeBadge({ type }) {
  const s = HOSTEL_STYLES[type] || HOSTEL_STYLES['Day Scholar']
  return (
    <span style={{ fontSize:10, fontWeight:700, padding:'1px 7px', borderRadius:4, background:s.bg, color:s.color, border:`1px solid ${s.border}`, whiteSpace:'nowrap' }}>
      {s.icon} {type}
    </span>
  )
}

function KpiCard({ label, value, accent, onClick, active, subtitle }) {
  return (
    <div onClick={onClick} style={{ flex:1, minWidth:80, padding:'13px 14px', borderRadius:16, background:N.bg, boxShadow:active?N.inset('md'):N.shadow('md'), cursor:'pointer', transition:'all .2s' }}>
      <div style={{ fontSize:22, fontWeight:900, color:active?(accent||N.indigo):N.text, lineHeight:1 }}>{value}</div>
      <div style={{ fontSize:9, fontWeight:700, color:active?(accent||N.indigo):N.muted, marginTop:4, textTransform:'uppercase', letterSpacing:'.1em' }}>{label}</div>
      {subtitle && <div style={{ fontSize:10, color:N.muted2, marginTop:2 }}>{subtitle}</div>}
    </div>
  )
}

function Toast({ msg, color='#4F46E5', onUndo }) {
  return (
    <div style={{ position:'fixed', top:20, right:20, zIndex:999999, background:'#fff', border:`1px solid ${T.slate[200]}`, borderLeft:`3px solid ${color}`, borderRadius:10, padding:'11px 16px', fontSize:13, fontWeight:600, boxShadow:'0 8px 32px rgba(0,0,0,.12)', maxWidth:360, color:T.slate[800], display:'flex', alignItems:'center', gap:10 }}>
      <span style={{ flex:1 }}>{msg}</span>
      {onUndo && (
        <button onClick={onUndo} style={{ padding:'3px 10px', borderRadius:6, background:color+'18', color, border:`1px solid ${color}40`, fontSize:12, fontWeight:800, cursor:'pointer' }}>Undo</button>
      )}
    </div>
  )
}

function FieldRow({ label, children, col='1' }) {
  return (
    <div style={{ gridColumn: col !== '1' ? col : undefined }}>
      <label style={styles.label}>{label}</label>
      {children}
    </div>
  )
}

function SectionDivider({ label }) {
  return (
    <div style={{ display:'flex', alignItems:'center', gap:10, margin:'16px 0 10px', color:T.slate[400] }}>
      <div style={{ flex:1, height:1, background:T.slate[200] }} />
      <span style={{ fontSize:10, fontWeight:700, textTransform:'uppercase', letterSpacing:'.08em' }}>{label}</span>
      <div style={{ flex:1, height:1, background:T.slate[200] }} />
    </div>
  )
}

function PillStrip({ label, options, value, onChange, colorFn, countFn }) {
  const isMobile = useMobile()
  return (
    <div style={{ display:'flex', alignItems:'center', gap:isMobile?6:8, flexWrap:'wrap' }}>
      <span className="pro-label">{label}</span>
      {['All', ...options].map(opt => {
        const active = value === opt
        const count  = countFn ? countFn(opt) : null
        return (
          <button key={opt} type="button" onClick={() => onChange(active ? 'All' : opt)} className={'pro-chip' + (active ? ' on' : '')}>
            {opt}
            {count !== null && opt !== 'All' && <em>{count}</em>}
          </button>
        )
      })}
    </div>
  )
}

// ─── Analytics Dashboard ───────────────────────────────────────────────────────
function MiniChart({ data, max, color, height=32 }) {
  if (!data.length) return null
  return (
    <svg width="100%" height={height} viewBox={`0 0 ${data.length*20} ${height}`} preserveAspectRatio="none">
      {data.map((v,i) => {
        const barH = max > 0 ? (v/max)*height : 0
        return <rect key={i} x={i*20} y={height-barH} width={18} height={barH} rx={2} fill={color+'99'} />
      })}
    </svg>
  )
}

function FunnelBar({ label, value, total, color }) {
  const pct = total > 0 ? Math.round((value/total)*100) : 0
  return (
    <div style={{ marginBottom:8 }}>
      <div style={{ display:'flex', justifyContent:'space-between', fontSize:11, fontWeight:600, color:T.slate[600], marginBottom:3 }}>
        <span>{label}</span><span>{value} <span style={{ color:T.slate[400] }}>({pct}%)</span></span>
      </div>
      <div style={{ height:8, borderRadius:99, background:T.slate[100], overflow:'hidden' }}>
        <div style={{ height:'100%', width:`${pct}%`, borderRadius:99, background:color, transition:'width .4s' }} />
      </div>
    </div>
  )
}

// Live seats per house — capacity from the real `houses` table (Hostel → Houses), seats = current students
// + Admitted applicants not yet enrolled. Returns null while loading / if it could not be read.
function useHouseFill() {
  const [fill, setFill] = useState(null)
  useEffect(() => {
    let live = true
    getHouseOccupancy().then(r => { if (live) setFill(r.filter(h => !DAY_SCHOLAR_HOUSES.includes(h.name))) }).catch(e => console.warn('House fill unavailable:', e?.message || e))
    return () => { live = false }
  }, [])
  return fill
}

function AnalyticsDashboard({ apps, cols, darkMode }) {
  const houseFillLive = useHouseFill()
  const bg = darkMode ? T.slate[800] : '#fff'
  const bd = darkMode ? T.slate[700] : T.slate[200]
  const tx = darkMode ? T.slate[100] : T.slate[800]

  const total   = apps.length
  const byStatus = {}
  ADM_STATUSES.forEach(s => byStatus[s] = apps.filter(a=>a.status===s).length)

  const byCourse = {}
  Object.keys(COURSE_STRUCTURE).forEach(c => byCourse[c] = apps.filter(a=>a.course===c).length)

  const byHostel = {}
  HOSTEL_TYPES.forEach(h => byHostel[h] = apps.filter(a=>a.hostel_type===h).length)

  const byGender = { Male:0, Female:0, Other:0 }
  apps.forEach(a => { if (a.gender && byGender[a.gender] !== undefined) byGender[a.gender]++ })

  const byCat = {}
  CATEGORIES.filter(c=>c!=='--').forEach(c => byCat[c] = apps.filter(a=>a.category===c).length)

  const admittedRate = byStatus['Applied'] > 0
    ? Math.round((byStatus['Admitted']+byStatus['Enrolled']) / total * 100) : 0
  const enrollRate = (byStatus['Admitted']+byStatus['Enrolled']) > 0
    ? Math.round(byStatus['Enrolled'] / (byStatus['Admitted']+byStatus['Enrolled']) * 100) : 0

  const monthsLeft = 8
  const revenueMonthly = apps.filter(a=>a.status==='Enrolled').reduce((s,a) => s + getFlatFeeAmtSync(a.hostel_type, a.course), 0)
  const revForecast = revenueMonthly * monthsLeft

  const dailyCounts = Array.from({length:7},(_,i) => {
    const d = new Date(); d.setDate(d.getDate()-6+i)
    const ds = d.toISOString().slice(0,10)
    return apps.filter(a=>a.created_at?.slice(0,10)===ds).length
  })

  const card = (title, children) => (
    <div style={{ background:bg, border:`1px solid ${bd}`, borderRadius:12, padding:'14px 16px' }}>
      <div style={{ fontSize:11, fontWeight:700, color:T.slate[400], textTransform:'uppercase', letterSpacing:'.08em', marginBottom:10 }}>{title}</div>
      {children}
    </div>
  )

  return (
    <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(min(300px,100%),1fr))', gap:14, marginBottom:16 }}>
      {card('Admission Funnel', <>
        <FunnelBar label="Applied"      value={byStatus['Applied']}      total={total} color={T.indigo[500]} />
        <FunnelBar label="Under Review" value={byStatus['Under Review']} total={total} color={T.amber[500]} />
        <FunnelBar label="Admitted"     value={byStatus['Admitted']}     total={total} color={T.violet[500]} />
        <FunnelBar label="Enrolled"     value={byStatus['Enrolled']}     total={total} color={T.emerald[500]} />
        <FunnelBar label="Rejected"     value={byStatus['Rejected']}     total={total} color={T.rose[500]} />
        <div style={{ marginTop:10, fontSize:12, color:T.slate[500] }}>
          Admit rate: <strong style={{ color:T.violet[600] }}>{admittedRate}%</strong> &nbsp;·&nbsp;
          Enroll rate: <strong style={{ color:T.emerald[600] }}>{enrollRate}%</strong>
        </div>
      </>)}

      {card('Course Breakdown', <>
        {Object.entries(byCourse).map(([c,v]) => (
          <FunnelBar key={c} label={c} value={v} total={total} color={COURSE_STRUCTURE[c]?.color||T.slate[400]} />
        ))}
      </>)}

      {card('Hostel Distribution', <>
        {Object.entries(byHostel).map(([h,v]) => (
          <FunnelBar key={h} label={h} value={v} total={total} color={HOSTEL_STYLES[h]?.color||T.slate[400]} />
        ))}
        <div style={{ marginTop:10, fontSize:12, color:T.slate[500] }}>
          Revenue/mo (Enrolled): <strong style={{ color:T.emerald[600] }}>₹{fmt(revenueMonthly)}</strong>
          <br />Forecast ({monthsLeft}mo): <strong style={{ color:T.emerald[700] }}>₹{fmt(revForecast)}</strong>
        </div>
      </>)}

      {card('Gender & Category', <>
        <div style={{ display:'flex', gap:12, marginBottom:10 }}>
          {Object.entries(byGender).map(([g,v]) => (
            <div key={g} style={{ textAlign:'center' }}>
              <div style={{ fontSize:18, fontWeight:800, color:tx }}>{v}</div>
              <div style={{ fontSize:10, color:T.slate[400] }}>{g}</div>
            </div>
          ))}
        </div>
        {Object.entries(byCat).filter(([,v])=>v>0).map(([c,v]) => (
          <FunnelBar key={c} label={c} value={v} total={total} color={T.sky[500]} />
        ))}
      </>)}

      {card('Daily Applications (7d)', <>
        <MiniChart data={dailyCounts} max={Math.max(...dailyCounts,1)} color={T.indigo[600]} height={48} />
        <div style={{ display:'flex', justifyContent:'space-between', marginTop:4 }}>
          {['6d','5d','4d','3d','2d','1d','Today'].map((d,i) => (
            <div key={d} style={{ textAlign:'center', width:20 }}>
              <div style={{ fontSize:9, color:T.slate[400] }}>{dailyCounts[i]}</div>
              <div style={{ fontSize:8, color:T.slate[300] }}>{d}</div>
            </div>
          ))}
        </div>
      </>)}

      {card('House Fill Rate', <>
        {!houseFillLive && <div style={{ fontSize:11, color:T.slate[400] }}>Loading live house capacity…</div>}
        {(houseFillLive || []).map(({ name: h, occupied: count, capacity: cap }) => {
          const pct   = Math.round((count/cap)*100)
          return (
            <div key={h} style={{ marginBottom:6 }}>
              <div style={{ display:'flex', justifyContent:'space-between', fontSize:11, fontWeight:600, color:T.slate[600], marginBottom:2 }}>
                <span>{h}</span><span style={{ color:pct>=90?T.rose[600]:pct>=70?T.amber[600]:T.emerald[600] }}>{count}/{cap}</span>
              </div>
              <div style={{ height:6, borderRadius:99, background:T.slate[100], overflow:'hidden' }}>
                <div style={{ height:'100%', width:`${Math.min(pct,100)}%`, borderRadius:99, background:pct>=90?T.rose[500]:pct>=70?T.amber[500]:T.emerald[500], transition:'width .4s' }} />
              </div>
            </div>
          )
        })}
      </>)}
    </div>
  )
}

// ─── Detail Panel ──────────────────────────────────────────────────────────────
function DetailPanel({ a, link, onNavigate, onSyncFromStudent, onOpenLocker, onPrintConfirmation, onClose, onAddNote, darkMode, role, housemastersByHouse={} }) {
  const [noteText, setNoteText] = useState('')
  const bg = darkMode ? T.slate[800] : '#fff'
  const bd = darkMode ? T.slate[600] : T.slate[200]

  // ✦ Read-only cross-reference — shows the CURRENT student record's status
  // if this applicant has since been enrolled. Purely informational, never
  // written to; see getLinkedStudentStatus's comment for why status itself
  // is never synced between the two tables.
  const [linkedStudent, setLinkedStudent] = useState(null)
  useEffect(() => {
    let cancelled = false
    if (!a.gcc) return
    getLinkedStudentStatus(parseInt(a.gcc)).then(res => { if (!cancelled) setLinkedStudent(res) })
    return () => { cancelled = true }
  }, [a.gcc])

  const timelineItems = [
    { label:'Application Received', date:a.created_at, color:T.indigo[500] },
    a.status !== 'Applied' && { label:'Status: '+a.status, date:a.updated_at, color:STAT_META[a.status]?.color||T.slate[400] },
    a.interviewDate && { label:'Interview Scheduled', date:a.interviewDate, color:T.amber[500] },
    a.followupDate  && { label:'Follow-up Due',       date:a.followupDate,  color:T.rose[500]  },
  ].filter(Boolean)

  return createPortal(
    <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.45)', zIndex:99998, display:'flex', alignItems:'flex-start', justifyContent:'center', padding:'40px 16px', overflowY:'auto' }}>
      <div onClick={e=>e.stopPropagation()} style={{ background:bg, border:`1.5px solid ${bd}`, borderRadius:12, padding:'18px 20px', marginBottom:12, maxWidth:900, width:'100%' }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
        <div style={{ fontSize:14, fontWeight:800, color:T.slate[800] }}>📋 {a.name} — Full Detail</div>
        <div style={{ display:'flex', gap:8 }}>
          <button onClick={() => printApplicationReceipt(a)} style={{ padding:'6px 12px', borderRadius:7, border:`1px solid ${T.indigo[200]}`, background:T.indigo[50], color:T.indigo[700], cursor:'pointer', fontSize:11, fontWeight:700 }}>🧾 Print Receipt</button>
          <button onClick={onClose} style={{ width:28, height:28, borderRadius:7, border:`1px solid ${T.slate[200]}`, background:'#fff', cursor:'pointer', fontSize:14 }}>✕</button>
        </div>
      </div>
      {linkedStudent && (
        <div style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:11.5, fontWeight:700, color:T.emerald[700], background:T.emerald[50], border:`1px solid ${T.emerald[200]}`, borderRadius:8, padding:'5px 12px', marginBottom:14 }}>
          🎓 Enrolled — current student status: {linkedStudent.status}
          {linkedStudent.admission_date && ` · since ${linkedStudent.admission_date}`}
        </div>
      )}
      <StudentModuleLinks a={a} link={link} onNavigate={onNavigate} onOpenLocker={onOpenLocker} onPrintConfirmation={onPrintConfirmation} />
      {link && link.state !== 'ok' && (
        <div style={{ border:`1px solid ${T.amber[200]}`, background:T.amber[50], borderRadius:10, padding:'10px 14px', marginBottom:12 }}>
          <div style={{ fontSize:12, fontWeight:800, color:T.amber[700], marginBottom:4 }}>⚠ Not in step with the Students module — {LINK_LABEL[link.state]}</div>
          {link.note && <div style={{ fontSize:12, color:T.slate[600] }}>{link.note}</div>}
          {onSyncFromStudent && patchFromStudent(link.diffs) && (
            <button type="button" onClick={() => onSyncFromStudent(a.gcc)}
              style={{ margin:'6px 0 2px', padding:'6px 12px', borderRadius:8, border:`1px solid ${T.amber[300] || T.amber[200]}`, background:'#fff', color:T.amber[700], fontSize:11.5, fontWeight:800, cursor:'pointer' }}>
              ⬆ Update this application from Students
            </button>
          )}
          {link.diffs?.length > 0 && (
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12, marginTop:4 }}>
              <thead><tr>{['Field','Admissions','Students'].map(h => <th key={h} style={{ textAlign:'left', padding:'3px 6px', fontSize:10, textTransform:'uppercase', color:T.slate[500] }}>{h}</th>)}</tr></thead>
              <tbody>{link.diffs.map(d => <tr key={d.field}><td style={{ padding:'3px 6px', fontWeight:700 }}>{d.field}</td><td style={{ padding:'3px 6px' }}>{String(d.adm || '—')}</td><td style={{ padding:'3px 6px' }}>{String(d.stu || '—')}</td></tr>)}</tbody>
            </table>
          )}
        </div>
      )}
      {(() => {
        // Official AISSEE / JNVST registration at a glance.
        const exams = EXAM_BY_COURSE[a.course] || []
        if (!exams.length) return null
        const rg = mergeReg(a.reg)
        const chip = (x, st, no) => (
          <div key={x} style={{ flex:'1 1 240px', borderRadius:12, padding:'10px 14px', background:EXAM_META[x].bg, border:`1px solid ${EXAM_META[x].color}22`, marginBottom:12 }}>
            <div style={{ fontSize:12, fontWeight:800, color:EXAM_META[x].color }}>{x} · Class {rg.targetClass}{rg.medium ? ` · ${rg.medium}` : ''}</div>
            <div style={{ fontSize:11.5, color:T.slate[600], marginTop:3 }}>{st}{no ? ` · No. ${no}` : ''}</div>
          </div>
        )
        return (
          <div style={{ display:'flex', gap:10, flexWrap:'wrap', marginTop:10 }}>
            {exams.includes('AISSEE') && chip('AISSEE', rg.aissee.status, rg.aissee.appNo)}
            {exams.includes('JNVST') && chip('JNVST', rg.jnvst.status, rg.jnvst.regNo)}
            {!a.reg && <div style={{ fontSize:11.5, color:T.amber[700], alignSelf:'center' }}>Official registration details not filled yet — Edit to add them.</div>}
          </div>
        )
      })()}

      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(min(200px,100%),1fr))', gap:16 }}>
        <div>
          <div style={{ fontSize:10, fontWeight:700, color:T.slate[400], textTransform:'uppercase', marginBottom:8 }}>Personal</div>
          {[['Religion', a.religion],['Mother Tongue',a.motherTongue],['DOB',dateFmt(a.dob)],['Blood',a.blood],['Gender',a.gender],['Category',a.category],['Quota',a.quota],['Disability',a.disabilityFlag?'Yes':'No']].map(([k,v])=>v&&v!=='--'&&(
            <div key={k} style={{ fontSize:12, color:T.slate[600], marginBottom:4 }}><span style={{ fontWeight:700, color:T.slate[500] }}>{k}:</span> {v}</div>
          ))}
        </div>

        <div>
          <div style={{ fontSize:10, fontWeight:700, color:T.slate[400], textTransform:'uppercase', marginBottom:8 }}>Academic & Hostel</div>
          {[['Entrance Score',a.entranceScore],['Interview Score',a.interviewScore],['Interview Date',dateFmt(a.interviewDate)],['House',a.house],['Bed No.',a.bedNumber],['Hostel Type',a.hostel_type],['Instalment',a.instalmentPlan],['Sibling GCC',a.siblingGcc]].map(([k,v])=>v&&(
            <div key={k} style={{ fontSize:12, color:T.slate[600], marginBottom:4 }}><span style={{ fontWeight:700, color:T.slate[500] }}>{k}:</span> {v}</div>
          ))}
        </div>

        <div>
          <div style={{ fontSize:10, fontWeight:700, color:T.slate[400], textTransform:'uppercase', marginBottom:8 }}>Financial</div>
          {[['Scholarship',a.scholarshipPct?`${a.scholarshipPct}%`:'—'],['Concession',a.concessionAmt?`₹${fmt(a.concessionAmt)}`:'—'],['Security Dep.',a.securityDeposit?`₹${fmt(a.securityDeposit)}`:'—'],['Transport Fee',a.transportFee?`₹${fmt(a.transportFee)}/mo`:'—'],['Base Fee',`₹${fmt(getFlatFeeAmtSync(a.hostel_type, a.course))}/mo`]].map(([k,v])=>(
            <div key={k} style={{ fontSize:12, color:T.slate[600], marginBottom:4 }}><span style={{ fontWeight:700, color:T.slate[500] }}>{k}:</span> {v}</div>
          ))}
          {a.scholarshipPct > 0 && (
            <div style={{ marginTop:6, padding:'6px 10px', borderRadius:7, background:T.emerald[50], border:`1px solid ${T.emerald[200]}`, fontSize:11, fontWeight:700, color:T.emerald[700] }}>
              Effective fee: ₹{fmt(Math.round(getFlatFeeAmtSync(a.hostel_type, a.course) * (1 - a.scholarshipPct/100)))}/mo
            </div>
          )}
        </div>
      </div>

      <SectionDivider label="Activity Timeline" />
      <div style={{ display:'flex', gap:0, overflowX:'auto', paddingBottom:4 }}>
        {timelineItems.map((item, i) => (
          <div key={i} style={{ display:'flex', alignItems:'flex-start', minWidth:160 }}>
            <div style={{ display:'flex', flexDirection:'column', alignItems:'center', marginRight:10 }}>
              <div style={{ width:12, height:12, borderRadius:'50%', background:item.color, flexShrink:0, marginTop:2 }} />
              {i < timelineItems.length-1 && <div style={{ width:2, flex:1, background:T.slate[200], minHeight:24 }} />}
            </div>
            <div style={{ paddingBottom:12 }}>
              <div style={{ fontSize:12, fontWeight:700, color:T.slate[700] }}>{item.label}</div>
              <div style={{ fontSize:10, color:T.slate[400] }}>{timeFmt(item.date)}</div>
            </div>
          </div>
        ))}
      </div>

      <SectionDivider label="Document Checklist" />
      <div style={{ display:'flex', flexWrap:'wrap', gap:6, marginBottom:12 }}>
        {ADM_DOCS.map(d => {
          const have = a.docs?.includes(d)
          return (
            <span key={d} style={{ fontSize:11, padding:'3px 10px', borderRadius:6, background:have?T.emerald[50]:T.rose[50], color:have?T.emerald[700]:T.rose[600], border:`1px solid ${have?T.emerald[200]:T.rose[200]}`, fontWeight:600, display:'flex', alignItems:'center', gap:4 }}>
              <span>{have ? '✓' : '○'}</span>{d}
            </span>
          )
        })}
      </div>

      <SectionDivider label={`Staff Notes (${a.notes?.length||0})`} />
      <div style={{ marginBottom:8 }}>
        {(a.notes||[]).map((n,i) => (
          <div key={i} style={{ fontSize:12, color:T.slate[600], padding:'6px 10px', background:T.slate[50], borderRadius:6, marginBottom:4 }}>
            <span style={{ fontWeight:700, color:T.slate[400], fontSize:10 }}>{timeFmt(n.ts)} · {n.by || 'Staff'}</span><br/>{n.text}
          </div>
        ))}
      </div>
      <div style={{ display:'flex', gap:8 }}>
        <input value={noteText} onChange={e=>setNoteText(e.target.value)} placeholder="Add internal note…" style={{ ...styles.inp, flex:1 }} />
        <button onClick={() => { if (noteText.trim()) { onAddNote(a.id, noteText); setNoteText('') } }}
          style={{ padding:'9px 16px', borderRadius:8, background:T.slate[800], color:'#fff', border:'none', fontSize:12, fontWeight:700, cursor:'pointer' }}>Add</button>
      </div>

      {(() => {
        const warden = a.house ? getHousemaster(housemastersByHouse, a.house) : null
        if (a.house && warden && checkPermission(role, 'viewContacts')) return (
          <>
            <SectionDivider label="Warden Contact" />
            <div style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 12px', background:T.sky[50], border:`1px solid ${T.sky[100]}`, borderRadius:8 }}>
              <span style={{ fontSize:20 }}>👤</span>
              <div>
                <div style={{ fontSize:13, fontWeight:700, color:T.sky[700] }}>{warden.name}</div>
                <div style={{ fontSize:11, color:T.sky[600] }}>
                  {a.house} {warden.designation || 'House Warden'} · {warden.phone || 'No phone on file'}
                </div>
              </div>
              {warden.phone && (
                <a href={`tel:${warden.phone}`} style={{ marginLeft:'auto', padding:'5px 12px', borderRadius:7, background:T.sky[500], color:'#fff', fontSize:11, fontWeight:700, textDecoration:'none' }}>Call</a>
              )}
            </div>
          </>
        )
        if (a.house && !warden && checkPermission(role, 'viewContacts')) return (
          <>
            <SectionDivider label="Warden Contact" />
            <div style={{ fontSize:12, color:T.amber[600], padding:'8px 12px', background:T.amber[50], borderRadius:8, fontWeight:600 }}>
              ⚠ No active housemaster assigned to {a.house} — add one in Hostel → Housemasters
            </div>
          </>
        )
        if (a.house && warden && !checkPermission(role, 'viewContacts')) return (
          <>
            <SectionDivider label="Warden Contact" />
            <div style={{ fontSize:12, color:T.slate[500], padding:'8px 12px', background:T.slate[50], borderRadius:8 }}>
              🔒 {a.house} House Warden — contact restricted to admission staff
            </div>
          </>
        )
        return null
      })()}

      {a.emergencyName && (
        <>
          <SectionDivider label="Emergency Contact" />
          <div style={{ fontSize:12, color:T.slate[600], padding:'6px 12px', background:T.rose[50], border:`1px solid ${T.rose[100]}`, borderRadius:8 }}>
            <strong>{a.emergencyName}</strong> ({a.emergencyRel}) — {a.emergencyPhone}
          </div>
        </>
      )}
      </div>
    </div>,
    document.body
  )
}

// ─── Quick-Edit Row ────────────────────────────────────────────────────────────
function QuickEditRow({ a, onSave, onCancel }) {
  const [status,    setStatus]    = useState(a.status)
  const [house,     setHouse]     = useState(a.house||'')
  const [followup,  setFollowup]  = useState(a.followupDate||'')
  const [bedNum,    setBedNum]    = useState(a.bedNumber||'')
  // hostel_type is no longer an independent field here. It was previously a
  // second dropdown that staff could set to any value regardless of `house`
  // — e.g. house="Kombirei" (a real boarding house) with hostel_type
  // manually left at "Day Scholar", or vice versa. That exact combination
  // is what produced the duplicate/conflicting course_enrollments rows
  // found in production (multiple students on 2026-06-23 ended up with two
  // enrollment rows, one Boarder and one Day Scholar, from what was meant
  // to be a single house reassignment). hostel_type is now always derived
  // from house via the same deriveHostelType() rule used elsewhere in this
  // file, so the two fields can never disagree.
  const hostel = deriveHostelType(house, a.hostel_type)

  return createPortal(
    <div onClick={onCancel} style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.45)', zIndex:99998, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
      <div onClick={e=>e.stopPropagation()} style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center', padding:'14px 18px', background:T.amber[50], border:`1px solid ${T.amber[200]}`, borderRadius:12, maxWidth:640, boxShadow:'0 12px 40px rgba(0,0,0,.2)' }}>
      <span style={{ fontSize:11, fontWeight:700, color:T.amber[700], marginRight:4, width:'100%' }}>Quick Edit: {a.name}</span>
      <select value={status}   onChange={e=>setStatus(e.target.value)}   style={{ ...styles.inp, width:'auto', fontSize:11, padding:'5px 8px' }}>{ADM_STATUSES.map(s=><option key={s}>{s}</option>)}</select>
      <select value={house}    onChange={e=>setHouse(e.target.value)}    style={{ ...styles.inp, width:'auto', fontSize:11, padding:'5px 8px' }}><option value="">— House —</option>{HOUSES_LIST.map(h=><option key={h}>{h}</option>)}</select>
      <span style={{ fontSize:11, fontWeight:600, color:T.slate[500], padding:'5px 8px', border:`1px dashed ${T.slate[300]}`, borderRadius:6 }} title="Derived from House — Day Scholar house always maps to Day Scholar, any other house maps to Boarder">
        {hostel} (auto)
      </span>
      <input  value={followup} onChange={e=>setFollowup(e.target.value)} type="date" style={{ ...styles.inp, width:'auto', fontSize:11, padding:'5px 8px' }} placeholder="Follow-up date" />
      <input  value={bedNum}   onChange={e=>setBedNum(e.target.value)}   style={{ ...styles.inp, width:90, fontSize:11, padding:'5px 8px' }} placeholder="Bed No." />
      <button onClick={() => onSave(a.id,{status,house,hostel_type:hostel,followupDate:followup,bedNumber:bedNum})}
        style={{ padding:'5px 14px', borderRadius:7, background:T.emerald[600], color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>Save</button>
      <button onClick={onCancel}
        style={{ padding:'5px 10px', borderRadius:7, background:'#fff', color:T.slate[600], border:`1px solid ${T.slate[200]}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>✕</button>
      </div>
    </div>,
    document.body
  )
}

// ─── Advanced Search ───────────────────────────────────────────────────────────
function AdvancedSearch({ filters, onChange, onClose, apps }) {
  const [f, setF] = useState(filters)
  const set = (k,v) => setF(p=>({...p,[k]:v}))
  return (
    <div style={{ background:'#fff', boxShadow:N.shadow('md'), borderRadius:16, padding:'18px 20px', marginBottom:12 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
        <div style={{ fontSize:14, fontWeight:700, color:N.text, display:'flex', alignItems:'center', gap:8 }}>
          <span style={{ width:6, height:6, borderRadius:'50%', background:`linear-gradient(135deg,${N.gold},${N.goldDark})` }} />
          Advanced Search
        </div>
        <button onClick={onClose} style={{ width:28, height:28, borderRadius:7, border:`1px solid ${N.border}`, background:'#fff', cursor:'pointer', fontSize:14, color:N.text2 }}>✕</button>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))', gap:10 }}>
        <FieldRow label="Gender">
          <select style={styles.inp} value={f.gender||''} onChange={e=>set('gender',e.target.value)}>
            <option value="">Any</option><option>Male</option><option>Female</option><option>Other</option>
          </select>
        </FieldRow>
        <FieldRow label="Category">
          <select style={styles.inp} value={f.category||''} onChange={e=>set('category',e.target.value)}>
            <option value="">Any</option>{CATEGORIES.filter(c=>c!=='--').map(c=><option key={c}>{c}</option>)}
          </select>
        </FieldRow>
        <FieldRow label="Religion">
          <select style={styles.inp} value={f.religion||''} onChange={e=>set('religion',e.target.value)}>
            <option value="">Any</option>{RELIGIONS.filter(r=>r!=='--').map(r=><option key={r}>{r}</option>)}
          </select>
        </FieldRow>
        <FieldRow label="Quota">
          <select style={styles.inp} value={f.quota||''} onChange={e=>set('quota',e.target.value)}>
            <option value="">Any</option>{QUOTA_TYPES.filter(q=>q!=='--').map(q=><option key={q}>{q}</option>)}
          </select>
        </FieldRow>
        <FieldRow label="DOB From">
          <input type="date" style={styles.inp} value={f.dobFrom||''} onChange={e=>set('dobFrom',e.target.value)} />
        </FieldRow>
        <FieldRow label="DOB To">
          <input type="date" style={styles.inp} value={f.dobTo||''} onChange={e=>set('dobTo',e.target.value)} />
        </FieldRow>
        <FieldRow label="House">
          <select style={styles.inp} value={f.house||''} onChange={e=>set('house',e.target.value)}>
            <option value="">Any</option>{HOUSES_LIST.map(h=><option key={h}>{h}</option>)}
          </select>
        </FieldRow>
        <FieldRow label="Doc Status">
          <select style={styles.inp} value={f.docStatus||''} onChange={e=>set('docStatus',e.target.value)}>
            <option value="">Any</option>
            <option value="complete">All Docs Received</option>
            <option value="missing_tc">Missing TC</option>
            <option value="incomplete">Incomplete</option>
          </select>
        </FieldRow>
        <FieldRow label="Fee Status">
          <select style={styles.inp} value={f.feeStatus||''} onChange={e=>set('feeStatus',e.target.value)}>
            <option value="">Any</option>
            <option value="paid">Fee Paid</option>
            <option value="unpaid">Fee Unpaid</option>
          </select>
        </FieldRow>
        <FieldRow label="Follow-up">
          <select style={styles.inp} value={f.followupStatus||''} onChange={e=>set('followupStatus',e.target.value)}>
            <option value="">Any</option>
            <option value="overdue">Overdue</option>
            <option value="today">Due Today</option>
            <option value="upcoming">Upcoming</option>
          </select>
        </FieldRow>
        <FieldRow label="Disability">
          <select style={styles.inp} value={f.disability||''} onChange={e=>set('disability',e.target.value)}>
            <option value="">Any</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </FieldRow>
        <FieldRow label="Scholarship">
          <select style={styles.inp} value={f.scholarship||''} onChange={e=>set('scholarship',e.target.value)}>
            <option value="">Any</option>
            <option value="yes">Has Scholarship</option>
            <option value="no">No Scholarship</option>
          </select>
        </FieldRow>
      </div>
      <div style={{ display:'flex', gap:10, marginTop:14, flexWrap:'wrap' }}>
        <button onClick={() => onChange(f)}
          style={{ padding:'9px 20px', borderRadius:9, background:`linear-gradient(135deg,${N.navy},${N.navyLight})`, color:'#fff', border:'none', fontSize:13, fontWeight:700, cursor:'pointer' }}>Apply Filters</button>
        <button onClick={() => { const empty={}; setF(empty); onChange(empty) }}
          style={{ padding:'9px 16px', borderRadius:9, border:`1px solid ${T.slate[200]}`, background:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', color:T.slate[600] }}>Reset</button>
      </div>
    </div>
  )
}

// ─── WhatsApp Blast Modal ──────────────────────────────────────────────────────
function WABlastModal({ apps, onClose }) {
  const [template, setTemplate] = useState('admission')
  const previewApp = apps[0]
  const previewMsg = previewApp ? buildWAMsg(previewApp, template) : ''

  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.5)', zIndex:9999, display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
      <div style={{ background:'#fff', borderRadius:16, padding:24, width:'100%', maxWidth:520, maxHeight:'90vh', overflowY:'auto' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16 }}>
          <div style={{ fontSize:16, fontWeight:800, color:T.slate[800] }}>📲 WhatsApp Blast</div>
          <button onClick={onClose} style={{ width:32, height:32, borderRadius:9, border:`1px solid ${T.slate[200]}`, background:'#fff', cursor:'pointer', fontSize:16 }}>✕</button>
        </div>
        <div style={{ marginBottom:12 }}>
          <label style={styles.label}>Message Template</label>
          <select style={styles.inp} value={template} onChange={e=>setTemplate(e.target.value)}>
            <option value="admission">Admission Confirmation</option>
            <option value="interview">Interview Call Letter</option>
            <option value="fee_due">Fee Due Reminder</option>
          </select>
        </div>
        <div style={{ padding:'12px 14px', background:'#DCF8C6', borderRadius:10, fontSize:12, color:'#128C7E', fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", whiteSpace:'pre-wrap', marginBottom:14, maxHeight:180, overflowY:'auto' }}>
          {previewMsg}
        </div>
        <div style={{ fontSize:12, color:T.slate[500], marginBottom:12 }}>
          Will open {Math.min(apps.length,5)} WhatsApp chat(s).
          {apps.length>5 && <span style={{ color:T.rose[600], fontWeight:700 }}> ⚠ Only first 5 of {apps.length} will open — browsers block bulk popups.</span>}
        </div>
        <div style={{ display:'flex', gap:10 }}>
          <button onClick={() => {
            apps.slice(0,5).forEach((a,i) => {
              setTimeout(() => {
                const msg = encodeURIComponent(buildWAMsg(a, template))
                const phone = (a.whatsapp||a.phone||'').replace(/\D/g,'')
                if (phone) window.open(`https://wa.me/91${phone}?text=${msg}`, '_blank')
              }, i*400)
            })
          }} style={{ padding:'10px 20px', borderRadius:9, background:'#25D366', color:'#fff', border:'none', fontSize:13, fontWeight:800, cursor:'pointer' }}>
            Open WhatsApp ({Math.min(apps.length,5)})
          </button>
          <button onClick={onClose} style={{ padding:'10px 16px', borderRadius:9, border:`1px solid ${T.slate[200]}`, background:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', color:T.slate[600] }}>Cancel</button>
        </div>
      </div>
    </div>
  )
}

// ─── Print helpers ─────────────────────────────────────────────────────────────
function printAdmitCard(a) {
  const fee = getFlatFeeAmtSync(a.hostel_type, a.course)
  const e = esc
  const body = `
    <div class="wrap">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:12px">
        <div><div class="l">GCC No.</div><div class="mono" style="font-size:20px;font-weight:700;color:#0B1E3D;margin-top:2px">${e(a.gcc)}</div></div>
        <div style="text-align:right"><div class="l">Adm. No.</div><div class="mono" style="font-size:15px;font-weight:700;margin-top:2px">${e(a.admNo||'—')}</div></div>
      </div>
      ${infoGrid([
        [['Name', e(a.name), 2], ['DOB', e(dateFmt(a.dob))], ['Gender', e(a.gender||'—')]],
        [['Course', e((a.course||'—')+(a.subtype?' – '+a.subtype:'')), 2], ['Class / Batch', e(a.cls||'—')], ['Session', e(a.session||'—')]],
        [['House', e(a.house||'TBD')], ['Hostel Type', e(a.hostel_type)], ['Monthly Fee', `₹${e(fmt(fee))}/month`], ['Status', e(a.status)]],
        [['Father', e(a.father||'—'), 2], ['Phone', e(a.phone||'—'), 2]],
      ])}
      <div class="foot" style="padding-top:60px">
        <div class="note" style="font-style:italic">This is a computer-generated admission card.</div>
        <div class="sig"><div class="line"></div><div class="l">Admission Officer</div></div>
      </div>
    </div>`
  const title = `Admit Card – ${a.name}`
  const gen = new Date().toLocaleDateString('en-IN',{day:'2-digit',month:'long',year:'numeric'})
  openReceiptWindow(title, receiptDocument(title, receiptSheet(receiptHeader('ADMISSION CARD','ORIGINAL')+body, `Generated on ${e(gen)}`, 'GNSI Portal v2.0'), { printLabel:'🖨 Print admit card' }))
}

// ✦ New feature: professional application submission receipt — a formal,
// printable/downloadable acknowledgment shown right after a successful
// submission, distinct from the Admit Card (which is generated later once
// admitted). Follows the same window.open + print pattern as
// printAdmitCard/printBulkList above.
// Application receipt — shared A4 design (applicationReceipt.js).
function printApplicationReceipt(a) {
  const exams = EXAM_BY_COURSE[a.course] || []
  printApplicationReceiptDoc(a, { exams, reg: exams.length && a.reg ? mergeReg(a.reg) : null })
}

function printBulkList(apps) {
  const win = window.open('','_blank','width=900,height=700')
  const rows = apps.map(a =>
    `<tr><td>${a.gcc}</td><td>${a.admNo||'—'}</td><td>${a.name}</td><td>${a.course||'—'}</td><td>${a.cls||'—'}</td><td>${a.house||'—'}</td><td>${a.hostel_type}</td><td>${a.status}</td><td>${a.phone||'—'}</td></tr>`
  ).join('')
  win.document.write(rebrandReport(`<!DOCTYPE html><html><head><title>GNSI Admissions List</title>
  <style>body{font-family:system-ui;padding:24px;font-size:12px}h2{color:#1E1B4B;margin-bottom:16px}
  table{width:100%;border-collapse:collapse}th{background:#EEF2FF;color:#3730A3;font-size:11px;padding:7px 8px;text-align:left;border-bottom:2px solid #C7D2FE}
  td{padding:6px 8px;border-bottom:1px solid #E2E8F0}tr:nth-child(even){background:#F8FAFC}
  @media print{body{padding:8px}}</style></head><body>
  <h2>GNSI – Admissions List (${apps.length} records) · ${new Date().toLocaleDateString('en-IN')}</h2>
  <table><thead><tr><th>GCC</th><th>Adm No</th><th>Name</th><th>Course</th><th>Class</th><th>House</th><th>Hostel</th><th>Status</th><th>Phone</th></tr></thead>
  <tbody>${rows}</tbody></table>
  <script>window.onload=()=>window.print()</script></body></html>`, { title: 'Admissions List', drop: ["h2"] }))
  win.document.close()
}

// ═══════════════════════════════════════════════════════════════════════════
//  PREMIUM APPLICATION FORM — fields mirror the official registration forms
//  of AISSEE (Sainik Schools, NTA) and JNVST (Navodaya Vidyalaya, NVS),
//  plus GNSI's own internal particulars.
//
//  Storage: every official-form field lives in admissions.reg_details (jsonb)
//  so no existing column changes meaning. Existing columns keep being filled
//  exactly as before (address is composed from the structured parts,
//  prev_school = present school name, etc.), so Students sync, Fees, CSV
//  import and every report keep working unchanged.
//  Run the SQL in admissions_reg_details.sql once in Supabase.
// ═══════════════════════════════════════════════════════════════════════════

const AF = {
  navy:'#0B1E3D', navy2:'#132B52', navy3:'#1C3A6B',
  gold:'#C9A24B', goldLt:'#E2C57E', goldBg:'#FBF6E8', goldLine:'#EADBB2',
  cream:'#F7F4EC', paper:'#FFFFFF', ink:'#14213D', sub:'#5B6477', faint:'#8A93A6',
  line:'#E6E1D3', line2:'#D8D1BE',
  danger:'#B42318', dangerBg:'#FDECEA', ok:'#0F7A4C', okBg:'#E8F5EE', warn:'#9A5B00', warnBg:'#FFF5E0',
  serif:"'Playfair Display','Source Serif 4',Georgia,serif",
  sans:"'Inter',system-ui,-apple-system,sans-serif",
}

// Which official exam(s) each GNSI course prepares for.
const EXAM_BY_COURSE = {
  Sainik:            ['AISSEE'],
  Navodaya:          ['JNVST'],
  'Combined Course': ['AISSEE','JNVST'],
  Foundation:        [],
}
const EXAM_META = {
  AISSEE: { short:'AISSEE', full:'All India Sainik Schools Entrance Exam', body:'NTA · Sainik Schools Society', color:'#1F6F4A', bg:'#E8F5EE' },
  JNVST:  { short:'JNVST',  full:'Jawahar Navodaya Vidyalaya Selection Test', body:'Navodaya Vidyalaya Samiti', color:'#1C3A6B', bg:'#E9EEF8' },
}

const INDIAN_STATES = [
  'Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chhattisgarh','Goa','Gujarat','Haryana','Himachal Pradesh',
  'Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha',
  'Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal',
  'Andaman and Nicobar Islands','Chandigarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Jammu and Kashmir',
  'Ladakh','Lakshadweep','Puducherry',
]
const MANIPUR_DISTRICTS = ['Bishnupur','Chandel','Churachandpur','Imphal East','Imphal West','Jiribam','Kakching','Kamjong','Kangpokpi','Noney','Pherzawl','Senapati','Tamenglong','Tengnoupal','Thoubal','Ukhrul']
const AISSEE_MEDIUMS = ['English','Hindi','Assamese','Bengali','Gujarati','Kannada','Malayalam','Marathi','Odia','Punjabi','Tamil','Telugu','Urdu']
const JNVST_MEDIUMS  = ['English','Hindi','Assamese','Bengali','Bodo','Garo','Gujarati','Kannada','Khasi','Malayalam','Manipuri (Bengali script)','Manipuri (Meitei Mayek)','Marathi','Mizo','Nepali','Odia','Punjabi','Tamil','Telugu','Urdu']
const OFFICIAL_CATEGORIES = ['General','OBC-NCL','SC','ST','EWS']
const DEFENCE_OPTS   = ['None','Serving','Ex-Servicemen']
const DEFENCE_SERVICES = ['Army','Navy','Air Force']
const DIVYANG_TYPES  = ['None','Locomotor','Visual','Hearing','Speech & Language','Intellectual','Multiple','Other']
const ID_TYPES       = ['Aadhaar','School ID Card','Passport','Other Govt Photo ID']
const SCHOOL_TYPES   = ['Government','Government-aided','Recognised Private','NIOS']
const OFFICIAL_REG_STATUS = ['Not registered yet','Registered','Admit card issued','Appeared','Qualified','Not qualified']
const SAINIK_SCHOOL_SUGGESTIONS = ['Sainik School Imphal','Sainik School Goalpara','Sainik School Tezu','Sainik School Punglwa','Sainik School Chhingchhip']
const AISSEE_CITY_SUGGESTIONS   = ['Imphal','Guwahati','Silchar','Shillong','Dimapur','Kohima','Aizawl','Agartala','Itanagar','Kolkata','Delhi']

// Documents — tagged with which registration asks for them, so the list
// shows only what is relevant to this applicant.
const OFFICIAL_DOCS = [
  { label:'Passport Photo',                          for:['AISSEE','JNVST','GNSI'] },
  { label:"Candidate's Signature",                   for:['AISSEE','JNVST'] },
  { label:"Parent's Signature",                      for:['JNVST'] },
  { label:'Left-hand Thumb Impression',              for:['AISSEE'] },
  { label:'Birth Certificate',                       for:['AISSEE','JNVST','GNSI'] },
  { label:'Domicile Certificate',                    for:['AISSEE'] },
  { label:'Aadhaar Card',                            for:['JNVST','GNSI'] },
  { label:'Residence Certificate',                   for:['JNVST'] },
  { label:'NVS Certificate (verified by Head of School)', for:['JNVST'] },
  { label:'Caste Certificate',                       for:['AISSEE','JNVST'], when: r => r.category && !['General','--'].includes(r.category) },
  { label:'Defence Service Certificate / PPO',       for:['AISSEE'], when: r => r.defence && r.defence !== 'None' },
  { label:'Disability Certificate',                  for:['AISSEE','JNVST','GNSI'], when: r => r.divyang && r.divyang !== 'None' },
  { label:'Mark Sheet',                              for:['GNSI'] },
  { label:'Transfer Certificate',                    for:['GNSI'] },
  { label:'Medical Certificate',                     for:['GNSI'] },
]

// Official DOB windows (admission year = first year of the session).
//   AISSEE  VI: 1 Apr (Y-12) – 31 Mar (Y-10)   IX: 1 Apr (Y-15) – 31 Mar (Y-13)
//   JNVST   VI: 1 May (Y-12) – 31 Jul (Y-10)   IX: 1 May (Y-15) – 31 Jul (Y-13)
function officialDobWindow(exam, cls, sessionName) {
  const m = /^(\d{4})-\d{4}$/.exec((sessionName || '').trim())
  if (!m) return null
  const Y = parseInt(m[1]), k = cls === 'IX' ? 3 : 0
  const fmtD = s => new Date(s).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' })
  const from = exam === 'AISSEE' ? `${Y-12-k}-04-01` : `${Y-12-k}-05-01`
  const to   = exam === 'AISSEE' ? `${Y-10-k}-03-31` : `${Y-10-k}-07-31`
  return { from, to, label:`${fmtD(from)} – ${fmtD(to)}` }
}

const blankReg = () => ({
  targetClass:'VI', medium:'',
  nationality:'Indian', domicileState:'Manipur', area:'',
  idType:'Aadhaar', idLast4:'',
  defence:'None', defenceService:'',
  divyang:'None', divyangPct:'',
  fatherOcc:'', motherOcc:'', guardianName:'', guardianRel:'', email:'', income:'',
  corr:{ line:'', village:'', po:'', block:'', district:'', state:'Manipur', pin:'' },
  permSame:true,
  perm:{ line:'', village:'', po:'', block:'', district:'', state:'Manipur', pin:'' },
  school:{ currentClass:'V', udise:'', type:'', block:'', district:'', state:'Manipur', area:'', yearV:'' },
  hist:{ III:{ year:'', school:'', area:'' }, IV:{ year:'', school:'', area:'' } },
  aissee:{ status:'Not registered yet', appNo:'', rollNo:'', cities:['','','',''], schools:['','',''] },
  jnvst:{ status:'Not registered yet', regNo:'', rollNo:'', jnv:'' },
})

// Deep-merge a saved reg_details onto the blank shape (older records, or
// ones saved before a field existed, still get every key).
function mergeReg(saved) {
  const b = blankReg()
  if (!saved || typeof saved !== 'object') return b
  const out = { ...b, ...saved }
  for (const k of ['corr','perm','school','aissee','jnvst']) out[k] = { ...b[k], ...(saved[k] || {}) }
  out.hist = { III:{ ...b.hist.III, ...(saved.hist?.III || {}) }, IV:{ ...b.hist.IV, ...(saved.hist?.IV || {}) } }
  out.aissee.cities  = [0,1,2,3].map(i => saved.aissee?.cities?.[i] || '')
  out.aissee.schools = [0,1,2].map(i => saved.aissee?.schools?.[i] || '')
  return out
}

function composeAddress(c) {
  if (!c) return ''
  const parts = [c.line, c.village, c.po && `PO ${c.po}`, c.block, c.district, c.state].map(v => (v || '').trim()).filter(Boolean)
  const s = parts.join(', ')
  return c.pin ? `${s}${s ? ' – ' : ''}${c.pin}` : s
}

// Official-form checks — form only (CSV import keeps using
// validateApplicationData alone, so older import files still work).
function validateOfficialFields(form, exams) {
  const e = {}, r = form.reg || {}
  const needExam = exams.length > 0
  if (needExam && !r.targetClass) e['reg.targetClass'] = 'Choose the class applying for'
  if (needExam && !r.medium)      e['reg.medium'] = 'Medium of examination is required'
  if (!r.nationality?.trim())     e['reg.nationality'] = 'Nationality is required'
  if (!r.domicileState)           e['reg.domicileState'] = 'State of domicile is required'
  if (exams.includes('JNVST') && !r.area) e['reg.area'] = 'Rural / Urban is required for JNVST'
  if (r.idLast4 && !/^\d{4}$/.test(r.idLast4)) e['reg.idLast4'] = 'Enter exactly 4 digits'
  if (r.defence && r.defence !== 'None' && !r.defenceService) e['reg.defenceService'] = 'Choose the service'
  if (r.divyang && r.divyang !== 'None' && !(Number(r.divyangPct) > 0)) e['reg.divyangPct'] = 'Disability % is required'
  if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(r.email)) e['reg.email'] = 'Enter a valid email'
  const c = r.corr || {}
  if (!(c.line?.trim() || c.village?.trim())) e['reg.corr.line'] = 'House / village is required'
  if (!c.district?.trim()) e['reg.corr.district'] = 'District is required'
  if (!c.state)            e['reg.corr.state'] = 'State is required'
  if (!/^\d{6}$/.test(c.pin || '')) e['reg.corr.pin'] = 'PIN code must be 6 digits'
  if (!r.permSame) {
    const p = r.perm || {}
    if (!p.district?.trim()) e['reg.perm.district'] = 'Permanent district is required'
    if (p.pin && !/^\d{6}$/.test(p.pin)) e['reg.perm.pin'] = 'PIN code must be 6 digits'
  }
  const s = r.school || {}
  if (exams.includes('JNVST') && !s.district?.trim()) e['reg.school.district'] = "School's district is required for JNVST"
  if (s.udise && !/^\d{11}$/.test(s.udise)) e['reg.school.udise'] = 'UDISE code is 11 digits'
  return e
}

const STEPS = [
  { id:'programme', title:'Programme',          sub:'Course, exam & house',      icon:'🎯',
    keys:['course','subtype','cls','session','house','hostel_type','reg.targetClass','reg.medium'] },
  { id:'candidate', title:'Candidate',          sub:'Personal particulars',      icon:'🪪',
    keys:['name','gcc','dob','gender','blood','category','religion','motherTongue','quota','reg.nationality','reg.domicileState','reg.area','reg.idLast4','reg.defenceService','reg.divyangPct'] },
  { id:'family',    title:'Parents & Contact',  sub:'Parents, phone, email',     icon:'👪',
    keys:['father','mother','phone','whatsapp','emergencyName','emergencyPhone','reg.email'] },
  { id:'address',   title:'Address',            sub:'Correspondence & permanent', icon:'🏠',
    keys:['address','reg.corr.line','reg.corr.district','reg.corr.state','reg.corr.pin','reg.perm.district','reg.perm.pin'] },
  { id:'schooling', title:'Schooling',          sub:'Present school & history',  icon:'🏫',
    keys:['prevSchool','reg.school.district','reg.school.udise'] },
  { id:'official',  title:'Exam Registration',  sub:'AISSEE / JNVST portal',     icon:'📜', keys:[] },
  { id:'gnsi',      title:'GNSI Assessment',    sub:'Scores & fee terms',        icon:'⭐', keys:['entranceScore','concessionAmt'] },
  { id:'documents', title:'Documents',          sub:'Enclosures & declaration',  icon:'📎', keys:['docs','declared'] },
]

const afInp = (err) => ({
  width:'100%', boxSizing:'border-box', padding:'11px 13px', borderRadius:10,
  border:`1.5px solid ${err ? AF.danger : AF.line}`, background: err ? '#FFFBFA' : AF.paper,
  fontSize:13.5, color:AF.ink, fontFamily:AF.sans, outline:'none',
  transition:'border-color .15s, box-shadow .15s',
})
const afRO = { background:'#F3F0E7', color:AF.faint, cursor:'not-allowed' }

function AfField({ label, required, error, hint, span, children }) {
  return (
    <div style={{ gridColumn: span === 'full' ? '1 / -1' : span ? `span ${span}` : undefined, minWidth:0 }}>
      <label style={{ display:'block', fontSize:10.5, fontWeight:700, color:AF.sub, marginBottom:6, textTransform:'uppercase', letterSpacing:'.08em' }}>
        {label}{required && <span style={{ color:AF.gold }}> ✦</span>}
      </label>
      {children}
      {error
        ? <div style={{ fontSize:11.5, color:AF.danger, marginTop:5, fontWeight:600 }}>{error}</div>
        : hint ? <div style={{ fontSize:11.5, color:AF.faint, marginTop:5 }}>{hint}</div> : null}
    </div>
  )
}

function AfCard({ title, subtitle, right, children }) {
  return (
    <div style={{ background:AF.paper, border:`1px solid ${AF.line}`, borderRadius:18, marginBottom:18, boxShadow:'0 1px 2px rgba(11,30,61,.04), 0 10px 30px -18px rgba(11,30,61,.25)', overflow:'hidden' }}>
      <div style={{ padding:'16px 22px', borderBottom:`1px solid ${AF.line}`, display:'flex', alignItems:'center', gap:12, background:'linear-gradient(180deg,#FFFFFF,#FCFBF7)' }}>
        <div style={{ width:4, alignSelf:'stretch', borderRadius:4, background:`linear-gradient(180deg,${AF.gold},${AF.goldLt})` }} />
        <div style={{ flex:1, minWidth:0 }}>
          <div style={{ fontFamily:AF.serif, fontSize:17, fontWeight:700, color:AF.ink }}>{title}</div>
          {subtitle && <div style={{ fontSize:12, color:AF.sub, marginTop:2 }}>{subtitle}</div>}
        </div>
        {right}
      </div>
      <div style={{ padding:'20px 22px 22px' }}>{children}</div>
    </div>
  )
}

function AfSeg({ options, value, onChange }) {
  return (
    <div style={{ display:'flex', flexWrap:'wrap', gap:6 }}>
      {options.map(o => {
        const v = typeof o === 'string' ? o : o.value
        const l = typeof o === 'string' ? o : o.label
        const on = value === v
        return (
          <button type="button" key={v} onClick={() => onChange(v)}
            style={{ padding:'9px 14px', borderRadius:10, cursor:'pointer', fontSize:12.5, fontWeight:700, fontFamily:AF.sans,
              border:`1.5px solid ${on ? AF.navy : AF.line}`, background: on ? AF.navy : AF.paper, color: on ? '#fff' : AF.sub,
              boxShadow: on ? '0 6px 14px -8px rgba(11,30,61,.7)' : 'none', transition:'all .15s' }}>
            {on && <span style={{ color:AF.goldLt, marginRight:5 }}>●</span>}{l}
          </button>
        )
      })}
    </div>
  )
}

const afGrid = (min = 210) => ({ display:'grid', gridTemplateColumns:`repeat(auto-fill,minmax(min(${min}px,100%),1fr))`, gap:16 })

// ─── Preview — laid out like a printed registration form ──────────────────
function ApplicationPreview({ form, exams, editing, onEdit, onConfirm, submitting }) {
  const r = form.reg || blankReg()
  const V = v => (v === undefined || v === null || v === '' || v === '--') ? <span style={{ color:'#B8B2A2' }}>—</span> : String(v)
  const Row = ({ l, v }) => (
    <div style={{ display:'grid', gridTemplateColumns:'minmax(120px,42%) 1fr', gap:10, padding:'8px 0', borderBottom:`1px dashed ${AF.line}` }}>
      <span style={{ fontSize:11.5, color:AF.sub, fontWeight:600 }}>{l}</span>
      <span style={{ fontSize:13, color:AF.ink, fontWeight:600, wordBreak:'break-word' }}>{V(v)}</span>
    </div>
  )
  const Block = ({ n, t, children }) => (
    <div style={{ marginBottom:18 }}>
      <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:6 }}>
        <span style={{ width:24, height:24, borderRadius:7, background:AF.navy, color:AF.goldLt, fontSize:11, fontWeight:800, display:'inline-flex', alignItems:'center', justifyContent:'center' }}>{n}</span>
        <span style={{ fontFamily:AF.serif, fontSize:15.5, fontWeight:700, color:AF.ink }}>{t}</span>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(min(300px,100%),1fr))', columnGap:28 }}>{children}</div>
    </div>
  )
  const perm = r.permSame ? r.corr : r.perm
  return (
    <div style={{ padding:'22px clamp(14px,3vw,30px) 28px' }}>
      <div style={{ background:AF.paper, border:`1.5px solid ${AF.navy}`, borderRadius:16, padding:'22px clamp(14px,3vw,28px)', boxShadow:'0 20px 50px -30px rgba(11,30,61,.5)', position:'relative', overflow:'hidden' }}>
        <div style={{ position:'absolute', inset:0, pointerEvents:'none', backgroundImage:`repeating-linear-gradient(135deg, rgba(201,162,75,.035) 0 2px, transparent 2px 14px)` }} />
        <div style={{ position:'relative', display:'flex', gap:18, alignItems:'flex-start', borderBottom:`3px double ${AF.navy}`, paddingBottom:14, marginBottom:18, flexWrap:'wrap' }}>
          <div style={{ flex:1, minWidth:220 }}>
            <div style={{ fontSize:10.5, letterSpacing:'.18em', color:AF.gold, fontWeight:800, textTransform:'uppercase' }}>Guidance Navodaya &amp; Sainik Institute</div>
            <div style={{ fontFamily:AF.serif, fontSize:22, fontWeight:700, color:AF.navy, marginTop:4 }}>{editing ? 'Amended Application' : 'Application for Admission'}</div>
            <div style={{ display:'flex', gap:6, marginTop:8, flexWrap:'wrap' }}>
              {exams.map(x => <span key={x} style={{ fontSize:10.5, fontWeight:800, padding:'3px 10px', borderRadius:99, background:EXAM_META[x].bg, color:EXAM_META[x].color }}>{x} · Class {r.targetClass}</span>)}
              <span style={{ fontSize:10.5, fontWeight:800, padding:'3px 10px', borderRadius:99, background:AF.goldBg, color:'#7A5B12' }}>Session {form.session || '—'}</span>
              <span style={{ fontSize:10.5, fontWeight:800, padding:'3px 10px', borderRadius:99, background:'#EEF1F6', color:AF.navy }}>GCC {form.gcc || '—'}</span>
            </div>
          </div>
          <div style={{ width:92, height:112, borderRadius:8, border:`1.5px solid ${AF.line2}`, overflow:'hidden', background:'#F6F3EA', display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, color:AF.faint, textAlign:'center' }}>
            {form.photoUrl ? <img src={form.photoUrl} alt="" style={{ width:'100%', height:'100%', objectFit:'cover' }} /> : 'Photo'}
          </div>
        </div>

        <div style={{ position:'relative' }}>
          <Block n="1" t="Programme & examination">
            <Row l="Course" v={form.course ? `${form.course}${form.subtype ? ' – ' + form.subtype : ''}` : ''} />
            <Row l="Class / Batch" v={form.cls} />
            <Row l="Applying for" v={exams.length ? `${exams.join(' + ')} · Class ${r.targetClass}` : 'GNSI programme only'} />
            <Row l="Medium of exam" v={r.medium} />
            <Row l="House / Hostel" v={form.house ? `${form.house} · ${form.hostel_type}` : ''} />
            <Row l="Bed / Room" v={form.bedNumber} />
          </Block>
          <Block n="2" t="Candidate particulars">
            <Row l="Name" v={form.name} />
            <Row l="Date of birth" v={form.dob ? new Date(form.dob).toLocaleDateString('en-IN',{ day:'2-digit', month:'long', year:'numeric' }) : ''} />
            <Row l="Gender" v={form.gender} />
            <Row l="Category" v={form.category} />
            <Row l="Defence category" v={r.defence === 'None' ? 'None' : `${r.defence} · ${r.defenceService}`} />
            <Row l="Divyang (PwD)" v={r.divyang === 'None' ? 'No' : `${r.divyang} · ${r.divyangPct}%`} />
            <Row l="Nationality" v={r.nationality} />
            <Row l="State of domicile" v={r.domicileState} />
            <Row l="Area" v={r.area} />
            <Row l="Photo ID" v={r.idLast4 ? `${r.idType} ····${r.idLast4}` : r.idType} />
            <Row l="Blood group" v={form.blood} />
            <Row l="Religion" v={form.religion} />
            <Row l="Mother tongue" v={form.motherTongue} />
            <Row l="Quota" v={form.quota} />
          </Block>
          <Block n="3" t="Parents & contact">
            <Row l="Father" v={[form.father, r.fatherOcc].filter(Boolean).join(' · ')} />
            <Row l="Mother" v={[form.mother, r.motherOcc].filter(Boolean).join(' · ')} />
            <Row l="Guardian" v={r.guardianName ? `${r.guardianName}${r.guardianRel ? ' (' + r.guardianRel + ')' : ''}` : ''} />
            <Row l="Mobile / WhatsApp" v={[form.phone, form.whatsapp].filter(Boolean).join(' / ')} />
            <Row l="Email" v={r.email} />
            <Row l="Emergency contact" v={form.emergencyName ? `${form.emergencyName} · ${form.emergencyPhone}${form.emergencyRel ? ' (' + form.emergencyRel + ')' : ''}` : ''} />
          </Block>
          <Block n="4" t="Address">
            <Row l="Correspondence" v={composeAddress(r.corr)} />
            <Row l="Permanent" v={r.permSame ? 'Same as correspondence' : composeAddress(perm)} />
          </Block>
          <Block n="5" t="Schooling">
            <Row l="Present school" v={form.prevSchool} />
            <Row l="Class / type" v={[r.school.currentClass && `Class ${r.school.currentClass}`, r.school.type, r.school.area].filter(Boolean).join(' · ')} />
            <Row l="UDISE code" v={r.school.udise} />
            <Row l="School location" v={[r.school.block, r.school.district, r.school.state].filter(Boolean).join(', ')} />
            {exams.includes('JNVST') && <>
              <Row l="Class III" v={[r.hist.III.year, r.hist.III.school, r.hist.III.area].filter(Boolean).join(' · ')} />
              <Row l="Class IV" v={[r.hist.IV.year, r.hist.IV.school, r.hist.IV.area].filter(Boolean).join(' · ')} />
            </>}
          </Block>
          {exams.length > 0 && (
            <Block n="6" t="Official registration">
              {exams.includes('AISSEE') && <>
                <Row l="AISSEE status" v={r.aissee.status} />
                <Row l="AISSEE application no." v={r.aissee.appNo} />
                <Row l="Exam city choices" v={r.aissee.cities.filter(Boolean).join(' › ')} />
                <Row l="Sainik School choices" v={r.aissee.schools.filter(Boolean).join(' › ')} />
              </>}
              {exams.includes('JNVST') && <>
                <Row l="JNVST status" v={r.jnvst.status} />
                <Row l="JNVST registration no." v={r.jnvst.regNo} />
                <Row l="JNV applied to" v={r.jnvst.jnv} />
              </>}
            </Block>
          )}
          <Block n={exams.length ? '7' : '6'} t="GNSI assessment & fee terms">
            <Row l="Entrance / interview" v={[form.entranceScore && `Entrance ${form.entranceScore}`, form.interviewScore && `Interview ${form.interviewScore}`].filter(Boolean).join(' · ')} />
            <Row l="Scholarship" v={form.scholarshipPct ? `${form.scholarshipPct}%` : ''} />
            <Row l="Concession (₹/mo)" v={form.concessionAmt} />
            <Row l="Instalment plan" v={form.instalmentPlan} />
          </Block>
          <div style={{ fontSize:12, color:AF.sub }}>
            <strong style={{ color:AF.ink }}>Enclosures:</strong> {form.docs.length ? form.docs.join(' · ') : '—'}
          </div>
        </div>
      </div>

      <div style={{ display:'flex', gap:10, flexWrap:'wrap', marginTop:20 }}>
        <button type="button" onClick={onConfirm} disabled={submitting}
          style={{ padding:'13px 26px', borderRadius:12, border:'none', cursor: submitting ? 'not-allowed' : 'pointer', fontSize:14, fontWeight:800, fontFamily:AF.sans,
            background: submitting ? '#C9C3B2' : `linear-gradient(135deg,${AF.gold},${AF.goldLt})`, color:AF.navy, boxShadow: submitting ? 'none' : '0 10px 24px -12px rgba(201,162,75,.9)' }}>
          {submitting ? 'Submitting…' : (editing ? '✓ Save amendment' : '✓ Confirm & submit application')}
        </button>
        <button type="button" onClick={onEdit} disabled={submitting}
          style={{ padding:'13px 20px', borderRadius:12, border:`1.5px solid ${AF.line2}`, background:AF.paper, cursor:'pointer', fontSize:13.5, fontWeight:700, color:AF.sub, fontFamily:AF.sans }}>
          ← Back to edit
        </button>
      </div>
    </div>
  )
}

// ─── Application Form ──────────────────────────────────────────────────────
function AdmForm({ onSave, onCancel, editing, activeSession, role, housemastersByHouse={}, sessionOptions=[] }) {
  const def = (k, fb='') => editing ? (editing[k] ?? fb) : fb
  const defaultSession = editing ? def('session') : (activeSession?.session_name || '')
  const isMob = useMobile()

  // Suggested next GCC No. (highest on record + 1), new applications only.
  // Guarded by refs so a slow response never overwrites what staff typed.
  const [suggestedGcc, setSuggestedGcc] = useState('')
  const gccAutofilledRef = useRef(false)
  const gccTouchedRef = useRef(false)
  useEffect(() => {
    if (editing) return
    let cancelled = false
    fetchAllRows('admissions', { select: 'gcc_no' })
      .then(data => {
        if (cancelled || !data?.length) return
        const maxGcc = data.reduce((max, r) => { const n = parseInt(r.gcc_no); return Number.isFinite(n) && n > max ? n : max }, 0)
        if (maxGcc <= 0) return
        const next = String(maxGcc + 1)
        setSuggestedGcc(next)
        if (!gccAutofilledRef.current && !gccTouchedRef.current) {
          gccAutofilledRef.current = true
          setForm(f => ({ ...f, gcc: next }))
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [editing])

  const initialReg = () => {
    const reg = mergeReg(editing?.reg)
    // Older records only have a free-text address — carry it into the
    // structured form so nothing is lost when they are amended.
    if (editing && !editing.reg && editing.address) reg.corr.line = editing.address
    return reg
  }

  const [form, setForm] = useState({
    name:def('name'), gcc:def('gcc'), dob:def('dob'), gender:def('gender'), blood:def('blood'),
    category:def('category','--'), religion:def('religion','--'), motherTongue:def('motherTongue','--'),
    quota:def('quota','--'), referral:def('referral','--'),
    disabilityFlag:def('disabilityFlag',false), disabilityNotes:def('disabilityNotes'),
    scholarshipPct:def('scholarshipPct'), concessionAmt:def('concessionAmt'), securityDeposit:def('securityDeposit'),
    transportFee:def('transportFee'), instalmentPlan:def('instalmentPlan','monthly'),
    entranceScore:def('entranceScore'), interviewScore:def('interviewScore'), interviewDate:def('interviewDate'),
    followupDate:def('followupDate'), bedNumber:def('bedNumber'),
    emergencyName:def('emergencyName'), emergencyPhone:def('emergencyPhone'), emergencyRel:def('emergencyRel'),
    siblingGcc:def('siblingGcc'), course:def('course'), subtype:def('course')==='Combined Course'?'':stdBatch(def('subtype')), cls:def('course')==='Combined Course'?'—':stdBatch(def('cls')), house:def('house'),
    session:defaultSession, hostel_type:def('hostel_type','Day Scholar'), status:def('status','Applied'),
    father:def('father'), mother:def('mother'), phone:def('phone'), whatsapp:def('whatsapp'),
    prevSchool:def('prevSchool'), address:def('address'), remarks:def('remarks'), photoUrl:def('photoUrl'),
    docs: editing?.docs || [],
    reg: initialReg(),
  })

  // Draft autosave (new applications only) + an offer to resume one.
  const [draftOffer, setDraftOffer] = useState(() => {
    if (editing) return null
    try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); return d && d.name ? d : null } catch { return null }
  })
  const persist = nf => { if (!editing) { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(nf)) } catch { /* ignore */ } } }
  const set = (k, v) => setForm(f => { const nf = { ...f, [k]: v }; persist(nf); return nf })
  // Nested reg setter: setReg('corr.pin', '795138') / setReg('aissee.cities.2', 'Imphal')
  const setReg = (path, v) => setForm(f => {
    const reg = JSON.parse(JSON.stringify(f.reg || blankReg()))
    const ks = path.split('.'); let o = reg
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]]
    o[ks[ks.length - 1]] = v
    const nf = { ...f, reg }; persist(nf); return nf
  })
  const r = form.reg
  const toggleDoc = d => set('docs', form.docs.includes(d) ? form.docs.filter(x => x !== d) : [...form.docs, d])
  const subtypes = COURSE_STRUCTURE[form.course]?.subtypes ?? []
  const exams = EXAM_BY_COURSE[form.course] || []

  useEffect(() => {
    if (!form.house) return
    if (DAY_SCHOLAR_HOUSES.includes(form.house)) set('hostel_type','Day Scholar')
    else if (form.hostel_type === 'Day Scholar') set('hostel_type','Boarder')
  }, [form.house])

  // Keep the legacy disability columns in step with the official PwD field.
  useEffect(() => {
    const on = r.divyang && r.divyang !== 'None'
    if (!!form.disabilityFlag !== !!on) set('disabilityFlag', !!on)
    const note = on ? `${r.divyang}${r.divyangPct ? ` (${r.divyangPct}%)` : ''}` : ''
    if (on && form.disabilityNotes !== note) set('disabilityNotes', note)
  }, [r.divyang, r.divyangPct])

  // Medium must be valid for the chosen exam(s); clear it if the course changes.
  const mediums = exams.includes('JNVST') && !exams.includes('AISSEE') ? JNVST_MEDIUMS
    : exams.includes('AISSEE') && !exams.includes('JNVST') ? AISSEE_MEDIUMS
    : AISSEE_MEDIUMS.filter(m => JNVST_MEDIUMS.includes(m))
  // Class IX papers: AISSEE is English only; JNVST IX is English / Hindi.
  const allowedMediums = r.targetClass === 'IX' ? (exams.includes('AISSEE') ? ['English'] : ['English','Hindi']) : mediums
  useEffect(() => { if (r.medium && !allowedMediums.includes(r.medium)) setReg('medium', '') }, [form.course, r.targetClass])

  const [gccDup, setGccDup] = useState(false)
  useEffect(() => {
    if (!form.gcc || editing) { setGccDup(false); return }
    const t = setTimeout(async () => {
      const { data } = await supabase.from('admissions').select('gcc_no').eq('gcc_no', parseInt(form.gcc))
      setGccDup(!!(data && data.length > 0))
    }, 500)
    return () => clearTimeout(t)
  }, [form.gcc, editing])

  // Possible duplicate person (same name+DOB or same phone, different GCC) — warning only.
  const [possibleDup, setPossibleDup] = useState(null)
  useEffect(() => {
    const nameVal = form.name?.trim(), dobVal = form.dob, phoneVal = form.phone?.trim()
    if ((!nameVal || !dobVal) && !phoneVal) { setPossibleDup(null); return }
    const t = setTimeout(async () => {
      // Two narrow queries instead of downloading the whole admissions table
      // on every pause in typing (the old check did — and it also asked for a
      // `name` column that doesn't exist, so it never matched anything).
      const qs = []
      if (phoneVal) qs.push(supabase.from('admissions').select('gcc_no, applicant_name, dob, phone').eq('phone', phoneVal).limit(5))
      if (nameVal && dobVal) qs.push(supabase.from('admissions').select('gcc_no, applicant_name, dob, phone').eq('dob', dobVal).limit(50))
      const res = await Promise.all(qs)
      const data = res.flatMap(x => x.data || []).filter(a => !form.gcc || String(a.gcc_no) !== String(parseInt(form.gcc)))
      if (!data.length) { setPossibleDup(null); return }
      const m = data.find(a =>
        (nameVal && dobVal && a.applicant_name?.trim().toLowerCase() === nameVal.toLowerCase() && a.dob === dobVal) ||
        (phoneVal && a.phone?.trim() === phoneVal))
      setPossibleDup(m ? { ...m, name: m.applicant_name } : null)
    }, 600)
    return () => clearTimeout(t)
  }, [form.name, form.dob, form.phone, form.gcc])

  const [siblingRecord, setSiblingRecord] = useState(null)
  useEffect(() => {
    if (!form.siblingGcc) { setSiblingRecord(null); return }
    const t = setTimeout(async () => {
      const { data } = await supabase.from('admissions').select('gcc_no, applicant_name, course, subtype, status').eq('gcc_no', parseInt(form.siblingGcc)).maybeSingle()
      setSiblingRecord(data ? { ...data, name: data.applicant_name } : 'not_found')
    }, 500)
    return () => clearTimeout(t)
  }, [form.siblingGcc])

  // Live house capacity (warning; real enforcement is at Enroll).
  const [houseCapacityWarning, setHouseCapacityWarning] = useState('')
  useEffect(() => {
    if (!form.house) { setHouseCapacityWarning(''); return }
    const t = setTimeout(async () => {
      const check = await checkHouseCapacity(form.house, editing ? parseInt(form.gcc) : null, form.session)
      setHouseCapacityWarning(check.ok ? (check.warning || '') : check.reason)
    }, 400)
    return () => clearTimeout(t)
  }, [form.house, form.gcc, form.session, editing])

  const derivedHostelType = deriveHostelType(form.house, form.hostel_type)
  const [baseRate, setBaseRate] = useState(() => getFlatFeeAmtSync(derivedHostelType, form.course))
  useEffect(() => {
    let cancelled = false
    getFeeRates(form.session || getSessionYear(), form.course, form.subtype, derivedHostelType, form.gcc || null)
      .then(x => { if (!cancelled) setBaseRate(x.flatFee) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [form.session, form.course, form.subtype, derivedHostelType, form.gcc])
  const discRate = form.scholarshipPct > 0 ? Math.round(baseRate * (1 - form.scholarshipPct / 100)) : baseRate
  const warden = getHousemaster(housemastersByHouse, form.house)

  const [dirty, setDirty] = useState(false)
  const firstRender = useRef(true)
  useEffect(() => { if (firstRender.current) { firstRender.current = false; return } setDirty(true) }, [form])
  const handleCancel = () => {
    if (dirty && !confirm('Discard unsaved changes?')) return
    try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
    onCancel()
  }

  const [declared, setDeclared] = useState(!!editing)
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoUploadError, setPhotoUploadError] = useState('')
  const [photoNote, setPhotoNote] = useState('')
  const handlePhotoFileSelect = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!form.gcc) { setPhotoUploadError('Enter GCC No. first — the photo is filed by GCC No.'); return }
    setPhotoUploading(true); setPhotoUploadError(''); setPhotoNote('')
    try {
      // shrink the photo first (phone photos are several MB; ~300 KB is plenty for a passport photo)
      const info = await compressImage(file, { maxDim: 1200, quality: 0.9, targetKB: 300 })
      const { url } = await Promise.race([
        uploadPhotoToGoogleDrive(info.file, form.gcc),
        new Promise((_, rej) => setTimeout(() => rej(new Error('Upload timed out. Please check your connection and try again.')), 60000)),
      ])
      set('photoUrl', url)
      setPhotoNote(sizeNote(info))
      if (!form.docs.includes('Passport Photo')) set('docs', [...form.docs, 'Passport Photo'])
    } catch (err) { setPhotoUploadError(err.message || 'Upload failed — please try again.') }
    finally { setPhotoUploading(false) }
  }

  // ── Validation: GNSI rules (shared with CSV import) + official-form rules ──
  const composedAddress = composeAddress(r.corr)
  const formForSave = { ...form, address: composedAddress || form.address, hostel_type: derivedHostelType }
  const baseErr = validateApplicationData({ ...formForSave, hasActiveSession: !!activeSession }) || {}
  const offErr = validateOfficialFields(form, exams)
  const errors = { ...baseErr, ...offErr }
  if (!declared) errors.declared = 'Confirm the declaration'
  if (gccDup) errors.gcc = `GCC ${form.gcc} already exists`
  const [touched, setTouched] = useState({})   // steps the user has visited/tried to leave
  const err = (k, stepId) => (touched[stepId] ? errors[k] : undefined)
  const stepErrors = s => s.keys.filter(k => errors[k])
  const stepDone = s => stepErrors(s).length === 0

  const [stepIdx, setStepIdx] = useState(0)
  const [mode, setMode] = useState('form') // 'form' | 'preview'
  const [submitting, setSubmitting] = useState(false)
  const topRef = useRef(null)
  const goTo = i => {
    setTouched(t => ({ ...t, [STEPS[stepIdx].id]: true }))
    setStepIdx(i)
    try { topRef.current?.scrollIntoView({ behavior:'smooth', block:'start' }) } catch { /* ignore */ }
  }
  const doneCount = STEPS.filter(stepDone).length
  const pct = Math.round(doneCount / STEPS.length * 100)
  const allErrors = Object.values(errors)
  const openReview = () => {
    const all = {}; STEPS.forEach(s => { all[s.id] = true }); setTouched(all)
    const firstBad = STEPS.findIndex(s => !stepDone(s))
    if (firstBad >= 0) { setStepIdx(firstBad); try { topRef.current?.scrollIntoView({ behavior:'smooth' }) } catch { /* ignore */ }; return }
    setMode('preview')
    try { topRef.current?.scrollIntoView({ behavior:'smooth' }) } catch { /* ignore */ }
  }

  const step = STEPS[stepIdx]
  const I = (k, extra = {}) => ({ style:{ ...afInp(err(k, step.id)), ...(extra.style || {}) } })
  const allSessions = [...new Set([...(activeSession ? [activeSession.session_name] : []), ...sessionOptions])].filter(Boolean)
  const catOptions = [...new Set([...OFFICIAL_CATEGORIES, ...(form.category && form.category !== '--' ? [form.category] : [])])]
  const genderOptions = [...new Set(['Male','Female','Transgender', ...(form.gender ? [form.gender] : [])])]
  const docList = OFFICIAL_DOCS.filter(d => (d.for.includes('GNSI') || d.for.some(x => exams.includes(x))) && (!d.when || d.when({ ...r, category: form.category })))
  const legacyDocs = form.docs.filter(d => !docList.some(x => x.label === d))
  const dobWindows = exams.map(x => ({ exam:x, w: officialDobWindow(x, r.targetClass, form.session) }))
  const districtList = st => st === 'Manipur' ? MANIPUR_DISTRICTS : []

  const Address = ({ which }) => {
    const a = r[which] || {}, p = `reg.${which}`
    return (
      <div style={afGrid(200)}>
        <AfField label="House no. / street" required={which === 'corr'} error={err(`${p}.line`, 'address')} span={2}>
          <input {...I(`${p}.line`)} value={a.line} onChange={e => setReg(`${which}.line`, e.target.value)} placeholder="House no., street / leikai" />
        </AfField>
        <AfField label="Village / locality">
          <input {...I(`${p}.village`)} value={a.village} onChange={e => setReg(`${which}.village`, e.target.value)} />
        </AfField>
        <AfField label="Post office">
          <input {...I(`${p}.po`)} value={a.po} onChange={e => setReg(`${which}.po`, e.target.value)} />
        </AfField>
        <AfField label="Block / sub-division" hint={which === 'corr' && exams.includes('JNVST') ? 'JNVST checks the block of residence' : undefined}>
          <input {...I(`${p}.block`)} value={a.block} onChange={e => setReg(`${which}.block`, e.target.value)} />
        </AfField>
        <AfField label="State" required={which === 'corr'} error={err(`${p}.state`, 'address')}>
          <select {...I(`${p}.state`)} value={a.state} onChange={e => setReg(`${which}.state`, e.target.value)}>
            <option value="">— State / UT —</option>{INDIAN_STATES.map(s => <option key={s}>{s}</option>)}
          </select>
        </AfField>
        <AfField label="District" required error={err(`${p}.district`, 'address')}>
          <input {...I(`${p}.district`)} list={`dl-${which}-dist`} value={a.district} onChange={e => setReg(`${which}.district`, e.target.value)} />
          <datalist id={`dl-${which}-dist`}>{districtList(a.state).map(d => <option key={d} value={d} />)}</datalist>
        </AfField>
        <AfField label="PIN code" required={which === 'corr'} error={err(`${p}.pin`, 'address')}>
          <input {...I(`${p}.pin`)} inputMode="numeric" maxLength={6} value={a.pin} onChange={e => setReg(`${which}.pin`, e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="795138" />
        </AfField>
      </div>
    )
  }

  return (
    <div ref={topRef} className="afx" style={{ fontFamily:AF.sans, background:AF.cream, borderRadius:24, overflow:'hidden', marginBottom:16, border:`1px solid ${AF.line}`, boxShadow:'0 30px 80px -40px rgba(11,30,61,.45)' }}>
      <style>{`
        .afx input:focus, .afx select:focus, .afx textarea:focus { border-color:${AF.gold} !important; box-shadow:0 0 0 4px rgba(201,162,75,.18) !important; }
        .afx input:hover:not(:focus), .afx select:hover:not(:focus), .afx textarea:hover:not(:focus) { border-color:${AF.line2}; }
        .afx ::placeholder { color:#B3AD9E; }
        .afx .afstep:hover { background:rgba(255,255,255,.06); }
        @keyframes afIn { from { opacity:0; transform:translateY(6px) } to { opacity:1; transform:none } }
        .afx .afpane { animation:afIn .22s ease both; }
        @media (prefers-reduced-motion: reduce) { .afx .afpane { animation:none } }
      `}</style>

      {/* ── Hero ── */}
      <div style={{ position:'relative', overflow:'hidden', padding: isMob ? '20px 18px 18px' : '26px 30px 22px', color:'#fff',
        background:`radial-gradient(120% 140% at 100% 0%, ${AF.navy3} 0%, ${AF.navy2} 42%, ${AF.navy} 80%)` }}>
        <div style={{ position:'absolute', left:0, right:0, top:0, height:3, background:`linear-gradient(90deg,#B8913F,${AF.goldLt},#B8913F)` }} />
        <div style={{ position:'absolute', right:-70, top:-90, width:280, height:280, borderRadius:'50%', background:'radial-gradient(circle, rgba(226,197,126,.20), transparent 68%)' }} />
        <button type="button" onClick={handleCancel} aria-label="Close" style={{ position:'absolute', top:16, right:16, width:34, height:34, borderRadius:10, border:'1px solid rgba(255,255,255,.22)', background:'rgba(255,255,255,.08)', color:'#fff', cursor:'pointer', fontSize:15, zIndex:2 }}>✕</button>
        <div style={{ position:'relative', display:'flex', alignItems:'center', gap:18, flexWrap:'wrap', paddingRight:40 }}>
          <div style={{ width:58, height:58, borderRadius:16, flexShrink:0, background:'rgba(255,255,255,.08)', border:`1px solid ${AF.goldLt}66`, display:'flex', alignItems:'center', justifyContent:'center' }}>
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke={AF.goldLt} strokeWidth="1.8" strokeLinejoin="round"><path d="M12 2 3 6v6c0 5 3.8 9.3 9 10 5.2-.7 9-5 9-10V6l-9-4Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></svg>
          </div>
          <div style={{ flex:1, minWidth:200 }}>
            <div style={{ fontSize:10.5, letterSpacing:'.2em', textTransform:'uppercase', color:AF.goldLt, fontWeight:800 }}>Guidance Navodaya &amp; Sainik Institute</div>
            <div style={{ fontFamily:AF.serif, fontSize: isMob ? 22 : 27, fontWeight:700, marginTop:4, lineHeight:1.15 }}>{editing ? 'Amend Application' : 'Application for Admission'}</div>
            <div style={{ display:'flex', gap:6, marginTop:10, flexWrap:'wrap' }}>
              {exams.length === 0
                ? <span style={{ fontSize:10.5, fontWeight:800, padding:'4px 10px', borderRadius:99, background:'rgba(255,255,255,.1)', color:'rgba(255,255,255,.8)' }}>{form.course ? `${form.course} programme` : 'Choose a course to begin'}</span>
                : exams.map(x => <span key={x} title={EXAM_META[x].full} style={{ fontSize:10.5, fontWeight:800, padding:'4px 10px', borderRadius:99, background:'rgba(226,197,126,.16)', color:AF.goldLt, border:`1px solid ${AF.goldLt}55` }}>{x} · Class {r.targetClass}</span>)}
              {form.session && <span style={{ fontSize:10.5, fontWeight:800, padding:'4px 10px', borderRadius:99, background:'rgba(255,255,255,.1)', color:'rgba(255,255,255,.85)' }}>Session {form.session}{activeSession?.is_locked ? ' · Locked' : ''}</span>}
              {form.gcc && <span style={{ fontSize:10.5, fontWeight:800, padding:'4px 10px', borderRadius:99, background:'rgba(255,255,255,.1)', color:'rgba(255,255,255,.85)' }}>GCC {form.gcc}</span>}
            </div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:12 }}>
            <div style={{ position:'relative', width:62, height:62 }}>
              <svg width="62" height="62" style={{ transform:'rotate(-90deg)' }}>
                <circle cx="31" cy="31" r="26" fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="5" />
                <circle cx="31" cy="31" r="26" fill="none" stroke={AF.goldLt} strokeWidth="5" strokeLinecap="round"
                  strokeDasharray={2*Math.PI*26} strokeDashoffset={2*Math.PI*26*(1-pct/100)} style={{ transition:'stroke-dashoffset .4s ease' }} />
              </svg>
              <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:14, fontWeight:800 }}>{pct}%</div>
            </div>
            {!isMob && <div style={{ fontSize:11.5, color:'rgba(255,255,255,.72)', lineHeight:1.4 }}>{doneCount} of {STEPS.length}<br/>sections ready</div>}
          </div>
        </div>
      </div>

      {draftOffer && mode === 'form' && (
        <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap', padding:'10px 18px', background:AF.goldBg, borderBottom:`1px solid ${AF.goldLine}`, fontSize:12.5, color:'#6B4E0F' }}>
          <span style={{ fontWeight:700 }}>Unsaved draft found{draftOffer.name ? ` for ${draftOffer.name}` : ''}.</span>
          <button type="button" onClick={() => { setForm({ ...draftOffer, reg: mergeReg(draftOffer.reg), docs: draftOffer.docs || [] }); setDraftOffer(null) }}
            style={{ padding:'5px 12px', borderRadius:8, border:'none', background:AF.navy, color:'#fff', fontWeight:700, fontSize:12, cursor:'pointer' }}>Resume draft</button>
          <button type="button" onClick={() => { try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }; setDraftOffer(null) }}
            style={{ padding:'5px 12px', borderRadius:8, border:`1px solid ${AF.goldLine}`, background:'transparent', color:'#6B4E0F', fontWeight:700, fontSize:12, cursor:'pointer' }}>Discard</button>
        </div>
      )}

      {mode === 'preview' ? (
        <div className="afpane">
          <ApplicationPreview form={formForSave} exams={exams} editing={editing} submitting={submitting}
            onEdit={() => setMode('form')}
            onConfirm={async () => {
              setSubmitting(true)
              try {
                const ok = await onSave(editing?.id || null, { ...formForSave, reg: { ...r, exams } })
                if (ok !== false) { try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ } }
              } finally { setSubmitting(false) }
            }} />
        </div>
      ) : (
      <div style={{ display:'flex', flexDirection: isMob ? 'column' : 'row', alignItems:'stretch' }}>
        {/* ── Step rail ── */}
        <nav style={{ width: isMob ? 'auto' : 250, flexShrink:0, background: isMob ? AF.navy : `linear-gradient(180deg,${AF.navy},#0A1830)`, padding: isMob ? '10px 10px' : '18px 12px',
          display:'flex', flexDirection: isMob ? 'row' : 'column', gap: isMob ? 6 : 2, overflowX: isMob ? 'auto' : 'visible' }}>
          {STEPS.map((s, i) => {
            const on = i === stepIdx, done = stepDone(s), bad = touched[s.id] && !done
            return (
              <button type="button" key={s.id} className="afstep" onClick={() => goTo(i)}
                style={{ display:'flex', alignItems:'center', gap:11, textAlign:'left', cursor:'pointer', border:'none', fontFamily:AF.sans,
                  padding: isMob ? '8px 12px' : '10px 12px', borderRadius:12, flexShrink:0,
                  background: on ? 'rgba(226,197,126,.14)' : 'transparent', boxShadow: on ? `inset 0 0 0 1px ${AF.goldLt}55` : 'none' }}>
                <span style={{ width:28, height:28, borderRadius:9, flexShrink:0, display:'inline-flex', alignItems:'center', justifyContent:'center', fontSize:12, fontWeight:800,
                  background: done ? AF.gold : bad ? 'rgba(180,35,24,.25)' : 'rgba(255,255,255,.08)', color: done ? AF.navy : bad ? '#FFB4AB' : 'rgba(255,255,255,.7)' }}>
                  {done ? '✓' : i + 1}
                </span>
                <span style={{ minWidth:0, display: isMob && !on ? 'none' : 'block' }}>
                  <span style={{ display:'block', fontSize:13, fontWeight:700, color: on ? '#fff' : 'rgba(255,255,255,.82)', whiteSpace:'nowrap' }}>{s.title}</span>
                  {!isMob && <span style={{ display:'block', fontSize:11, color: bad ? '#FFB4AB' : 'rgba(255,255,255,.45)', marginTop:1 }}>{bad ? `${stepErrors(s).length} to fix` : s.sub}</span>}
                </span>
              </button>
            )
          })}
          {!isMob && (
            <div style={{ marginTop:'auto', paddingTop:16 }}>
              <div style={{ borderRadius:14, padding:'14px 14px', background:'rgba(255,255,255,.05)', border:'1px solid rgba(255,255,255,.08)' }}>
                <div style={{ fontSize:10, letterSpacing:'.14em', textTransform:'uppercase', color:AF.goldLt, fontWeight:800 }}>Monthly fee</div>
                <div style={{ fontFamily:AF.serif, fontSize:22, fontWeight:700, color:'#fff', marginTop:4 }}>₹{fmt(discRate)}</div>
                <div style={{ fontSize:11, color:'rgba(255,255,255,.55)', marginTop:2 }}>
                  {derivedHostelType}{form.scholarshipPct > 0 ? ` · ${form.scholarshipPct}% scholarship (base ₹${fmt(baseRate)})` : ''}
                </div>
              </div>
            </div>
          )}
        </nav>

        {/* ── Step content ── */}
        <div style={{ flex:1, minWidth:0, padding: isMob ? '16px 12px 18px' : '24px 26px 22px' }}>
          <div key={step.id} className="afpane">
            <div style={{ display:'flex', alignItems:'baseline', gap:10, marginBottom:14, flexWrap:'wrap' }}>
              <span style={{ fontSize:11, fontWeight:800, letterSpacing:'.16em', color:AF.gold, textTransform:'uppercase' }}>Step {stepIdx + 1} of {STEPS.length}</span>
              <span style={{ fontFamily:AF.serif, fontSize:22, fontWeight:700, color:AF.ink }}>{step.icon} {step.title}</span>
            </div>

            {/* ════ 1. PROGRAMME ════ */}
            {step.id === 'programme' && <>
              <AfCard title="Course at GNSI" subtitle="The course decides which official exam this applicant is registered for.">
                <div style={afGrid(200)}>
                  <AfField label="Course" required error={err('course','programme')} span="full">
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(min(140px,100%),1fr))', gap:10 }}>
                      {Object.keys(COURSE_STRUCTURE).map(c => {
                        const on = form.course === c, ex = EXAM_BY_COURSE[c] || []
                        return (
                          <button type="button" key={c} onClick={() => { set('course', c); if (!COURSE_STRUCTURE[c].subtypes.includes(form.subtype)) set('subtype',''); if (c === 'Combined Course') set('cls', '—'); else if (form.cls === '—') set('cls', '') }}
                            style={{ textAlign:'left', padding:'14px 14px', borderRadius:14, cursor:'pointer', fontFamily:AF.sans,
                              border:`1.5px solid ${on ? AF.gold : AF.line}`, background: on ? AF.goldBg : AF.paper,
                              boxShadow: on ? '0 10px 24px -16px rgba(201,162,75,.9)' : 'none', transition:'all .15s' }}>
                            <div style={{ fontSize:14, fontWeight:800, color:AF.ink }}>{c}</div>
                            <div style={{ fontSize:11, color:AF.sub, marginTop:3 }}>{ex.length ? ex.join(' + ') : 'No entrance exam'}</div>
                          </button>
                        )
                      })}
                    </div>
                  </AfField>
                  <AfField label="Subtype / batch" required={subtypes.length > 0} error={err('subtype','programme')}>
                    {form.course === 'Combined Course'
                      ? <select {...I('subtype')} value="" disabled style={{ opacity:.65 }} title="Combined Course has no batch"><option value="">— (none for Combined)</option></select>
                      : subtypes.length > 0
                      ? <select {...I('subtype')} value={form.subtype} onChange={e => set('subtype', e.target.value)}><option value="">— Select —</option>{subtypes.map(s => <option key={s}>{s}</option>)}{form.subtype && !subtypes.includes(form.subtype) && <option>{form.subtype}</option>}</select>
                      : <input {...I('subtype')} value={form.subtype} onChange={e => set('subtype', e.target.value)} placeholder="Optional" />}
                  </AfField>
                  <AfField label="Class / batch" required error={err('cls','programme')}>
                    {form.course === 'Combined Course'
                    ? <select {...I('cls')} value="—" disabled style={{ opacity:.65 }} title="Combined Course has no batch"><option value="—">— (none for Combined)</option></select>
                    : <select {...I('cls')} value={form.cls} onChange={e => set('cls', e.target.value)}>
                      <option value="">— Class —</option>{CLASSES_LIST.map(c => <option key={c}>{c}</option>)}
                    </select>}
                  </AfField>
                  <AfField label="Session" required error={err('session','programme')}>
                    <select {...I('session')} value={allSessions.includes(form.session) ? form.session : '__other__'}
                      onChange={e => set('session', e.target.value === '__other__' ? '' : e.target.value)}>
                      {allSessions.map(s => <option key={s} value={s}>{s}</option>)}
                      <option value="__other__">Other / type manually…</option>
                    </select>
                    {!allSessions.includes(form.session) && (
                      <input style={{ ...afInp(false), marginTop:8 }} value={form.session} onChange={e => set('session', e.target.value)} placeholder="e.g. 2027-2028" />
                    )}
                  </AfField>
                </div>
              </AfCard>

              {exams.length > 0 && (
                <AfCard title="Entrance examination" subtitle="As asked on the official registration form."
                  right={<div style={{ display:'flex', gap:6 }}>{exams.map(x => <span key={x} style={{ fontSize:10.5, fontWeight:800, padding:'4px 10px', borderRadius:99, background:EXAM_META[x].bg, color:EXAM_META[x].color }}>{x}</span>)}</div>}>
                  <div style={afGrid(220)}>
                    <AfField label="Admission sought in class" required error={err('reg.targetClass','programme')}>
                      <AfSeg options={[{ value:'VI', label:'Class VI' }, { value:'IX', label:'Class IX' }]} value={r.targetClass} onChange={v => setReg('targetClass', v)} />
                    </AfField>
                    <AfField label="Medium of examination" required error={err('reg.medium','programme')}
                      hint={r.targetClass === 'IX' ? (exams.includes('AISSEE') ? 'Class IX paper is in English only' : 'JNVST Class IX: English or Hindi') : undefined}>
                      <select {...I('reg.medium')} value={r.medium} onChange={e => setReg('medium', e.target.value)}>
                        <option value="">— Medium —</option>
                        {allowedMediums.map(m => <option key={m}>{m}</option>)}
                      </select>
                    </AfField>
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(min(260px,100%),1fr))', gap:10, marginTop:16 }}>
                    {exams.map(x => (
                      <div key={x} style={{ borderRadius:12, padding:'12px 14px', background:EXAM_META[x].bg, border:`1px solid ${EXAM_META[x].color}22` }}>
                        <div style={{ fontSize:12.5, fontWeight:800, color:EXAM_META[x].color }}>{EXAM_META[x].full}</div>
                        <div style={{ fontSize:11.5, color:AF.sub, marginTop:2 }}>{EXAM_META[x].body}</div>
                      </div>
                    ))}
                  </div>
                </AfCard>
              )}

              <AfCard title="House & residence">
                <div style={afGrid(200)}>
                  <AfField label="House / block" required error={err('house','programme')}>
                    <select {...I('house')} value={form.house} onChange={e => set('house', e.target.value)}>
                      <option value="">— House —</option>{HOUSES_LIST.map(h => <option key={h}>{h}</option>)}
                    </select>
                    {houseCapacityWarning && <div style={{ fontSize:11.5, color:AF.warn, marginTop:5, fontWeight:700 }}>⚠ {houseCapacityWarning}</div>}
                  </AfField>
                  <AfField label="Hostel type" hint="Set automatically from the house">
                    <input style={{ ...afInp(false), ...afRO }} value={derivedHostelType} readOnly />
                  </AfField>
                  <AfField label="Bed / room no.">
                    <input {...I('bedNumber')} value={form.bedNumber} onChange={e => set('bedNumber', e.target.value)} placeholder="e.g. K-12" />
                  </AfField>
                  <AfField label="Application status" hint={editing?.status === 'Enrolled' ? 'Enrolled — change status in Students' : 'Enrolled is set only by the Enroll button'}>
                    <select {...I('status')} value={form.status} disabled={editing?.status === 'Enrolled'}
                      onChange={e => set('status', e.target.value)} style={{ ...afInp(false), ...(editing?.status === 'Enrolled' ? afRO : {}) }}>
                      {ADM_STATUSES.filter(s => s !== 'Enrolled' || form.status === 'Enrolled').map(s => <option key={s}>{s}</option>)}
                    </select>
                  </AfField>
                  <AfField label="Follow-up date">
                    <input type="date" {...I('followupDate')} value={form.followupDate} onChange={e => set('followupDate', e.target.value)} />
                  </AfField>
                </div>
                {(warden || form.house) && (
                  <div style={{ marginTop:14, fontSize:12.5, color:AF.sub, display:'flex', gap:14, flexWrap:'wrap' }}>
                    {warden
                      ? <span>👤 {warden.designation || 'Housemaster'}: <strong style={{ color:AF.ink }}>{warden.name}</strong>{warden.phone ? ` · ${warden.phone}` : ''}</span>
                      : <span style={{ color:AF.warn, fontWeight:700 }}>⚠ No active housemaster on file for {form.house}</span>}
                    <span>Fee: <strong style={{ color:AF.ink }}>₹{fmt(baseRate)}/month</strong>{form.scholarshipPct > 0 && <> → <strong style={{ color:AF.ok }}>₹{fmt(discRate)}</strong></>}</span>
                  </div>
                )}
              </AfCard>
            </>}

            {/* ════ 2. CANDIDATE ════ */}
            {step.id === 'candidate' && <>
              <AfCard title="Candidate" subtitle="Write the name exactly as on the birth certificate / school records.">
                <div style={{ display:'flex', gap:18, alignItems:'flex-start', flexWrap:'wrap', marginBottom:18 }}>
                  <div style={{ width:104, flexShrink:0 }}>
                    <div style={{ width:104, height:126, borderRadius:12, border:`1.5px dashed ${form.photoUrl ? AF.gold : AF.line2}`, background:'#F6F3EA', overflow:'hidden', display:'flex', alignItems:'center', justifyContent:'center', color:AF.faint, fontSize:11, textAlign:'center' }}>
                      {form.photoUrl ? <img src={form.photoUrl} alt="" style={{ width:'100%', height:'100%', objectFit:'cover' }} /> : <span>Passport<br/>photo</span>}
                    </div>
                    <label style={{ display:'block', marginTop:8, textAlign:'center', padding:'7px 0', borderRadius:9, background: photoUploading ? '#E8E3D6' : AF.navy, color:'#fff', fontSize:11.5, fontWeight:700, cursor: photoUploading ? 'not-allowed' : 'pointer' }}>
                      {photoUploading ? 'Uploading…' : form.photoUrl ? 'Replace' : 'Upload'}
                      <input type="file" accept="image/*" onChange={handlePhotoFileSelect} disabled={photoUploading} style={{ display:'none' }} />
                    </label>
                    {photoUploading && <div style={{ marginTop:6, fontSize:10.5, color:AF.faint, textAlign:'center' }}>Shrinking and uploading…</div>}
                    {!photoUploading && photoNote && <div style={{ marginTop:6, fontSize:10.5, color:AF.ok, fontWeight:600, textAlign:'center', lineHeight:1.3 }}>✓ {photoNote}</div>}
                  </div>
                  <div style={{ flex:1, minWidth:220, display:'grid', gap:14 }}>
                    <AfField label="Full name of candidate" required error={err('name','candidate')}>
                      <input {...I('name')} value={form.name} onChange={e => set('name', e.target.value)} placeholder="As per birth certificate" style={{ ...afInp(err('name','candidate')), fontSize:16, fontWeight:600 }} />
                    </AfField>
                    <div style={afGrid(160)}>
                      <AfField label="GCC No." required error={err('gcc','candidate') || (gccDup ? `GCC ${form.gcc} already exists` : undefined)}
                        hint={!editing && form.gcc && form.gcc === suggestedGcc ? 'Next free number — edit if needed' : undefined}>
                        <input {...I('gcc')} value={form.gcc} readOnly={!!editing} inputMode="numeric" autoComplete="off"
                          style={{ ...afInp(gccDup || err('gcc','candidate')), ...(editing ? afRO : {}) }}
                          onChange={e => { gccTouchedRef.current = true; set('gcc', e.target.value.replace(/[^0-9]/g,'')) }} placeholder="e.g. 729" />
                      </AfField>
                      <AfField label="Admission no.">
                        <input style={{ ...afInp(false), ...afRO }} value={editing?.admNo || 'Auto on save'} readOnly />
                      </AfField>
                    </div>
                    {photoUploadError && <div style={{ fontSize:11.5, color:AF.danger, fontWeight:600 }}>⚠ {photoUploadError}</div>}
                    <details>
                      <summary style={{ fontSize:11.5, color:AF.sub, cursor:'pointer' }}>Or paste an existing photo URL</summary>
                      <input style={{ ...afInp(false), marginTop:6 }} value={form.photoUrl} onChange={e => set('photoUrl', e.target.value)} placeholder="https://…" />
                    </details>
                  </div>
                </div>
                {possibleDup && (
                  <div style={{ fontSize:12.5, color:AF.warn, background:AF.warnBg, padding:'10px 14px', borderRadius:10, marginBottom:14, fontWeight:600 }}>
                    ⚠ Possible repeat application — GCC-{possibleDup.gcc_no} ({possibleDup.name}) has the same {possibleDup.dob === form.dob ? 'name and date of birth' : 'phone number'}.
                  </div>
                )}
                <div style={afGrid(200)}>
                  <AfField label="Date of birth" required error={err('dob','candidate')}>
                    <input type="date" {...I('dob')} value={form.dob} onChange={e => set('dob', e.target.value)} />
                  </AfField>
                  <AfField label="Gender" required error={err('gender','candidate')} span={2}>
                    <AfSeg options={genderOptions.map(g => ({ value:g, label: g === 'Male' ? 'Boy' : g === 'Female' ? 'Girl' : g }))} value={form.gender} onChange={v => set('gender', v)} />
                  </AfField>
                </div>
                {dobWindows.length > 0 && (
                  <div style={{ display:'flex', gap:10, flexWrap:'wrap', marginTop:14 }}>
                    {dobWindows.map(({ exam, w }) => {
                      if (!w) return <span key={exam} style={{ fontSize:12, color:AF.faint }}>{exam}: set a YYYY-YYYY session to check eligibility</span>
                      const ok = form.dob && form.dob >= w.from && form.dob <= w.to
                      return (
                        <div key={exam} style={{ flex:'1 1 240px', borderRadius:12, padding:'10px 14px', border:`1px solid ${!form.dob ? AF.line : ok ? '#BFE3CF' : '#F3C4BE'}`, background: !form.dob ? AF.paper : ok ? AF.okBg : AF.dangerBg }}>
                          <div style={{ fontSize:12, fontWeight:800, color: !form.dob ? AF.ink : ok ? AF.ok : AF.danger }}>
                            {!form.dob ? '○' : ok ? '✓' : '✗'} {exam} Class {r.targetClass} {form.dob ? (ok ? 'eligible' : 'not eligible') : 'eligibility'}
                          </div>
                          <div style={{ fontSize:11.5, color:AF.sub, marginTop:2 }}>Born {w.label}</div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </AfCard>

              <AfCard title="Category & eligibility" subtitle="Reservation particulars as declared on the AISSEE / JNVST form.">
                <div style={afGrid(200)}>
                  <AfField label="Category" required error={err('category','candidate')} span={2}>
                    <AfSeg options={catOptions} value={form.category} onChange={v => set('category', v)} />
                  </AfField>
                  {exams.includes('JNVST') && (
                    <AfField label="Area of residence" required error={err('reg.area','candidate')} hint="Rural quota needs Classes III–V in rural schools">
                      <AfSeg options={['Rural','Urban']} value={r.area} onChange={v => setReg('area', v)} />
                    </AfField>
                  )}
                  {exams.includes('AISSEE') && (
                    <AfField label="Defence category" hint="Ward of serving / ex-servicemen">
                      <AfSeg options={DEFENCE_OPTS} value={r.defence} onChange={v => { setReg('defence', v); if (v === 'None') setReg('defenceService','') }} />
                    </AfField>
                  )}
                  {exams.includes('AISSEE') && r.defence !== 'None' && (
                    <AfField label="Service" required error={err('reg.defenceService','candidate')}>
                      <AfSeg options={DEFENCE_SERVICES} value={r.defenceService} onChange={v => setReg('defenceService', v)} />
                    </AfField>
                  )}
                  <AfField label="Divyang (PwD)">
                    <select {...I('reg.divyang')} value={r.divyang} onChange={e => setReg('divyang', e.target.value)}>
                      {DIVYANG_TYPES.map(d => <option key={d}>{d}</option>)}
                    </select>
                  </AfField>
                  {r.divyang !== 'None' && (
                    <AfField label="Disability %" required error={err('reg.divyangPct','candidate')}>
                      <input {...I('reg.divyangPct')} inputMode="numeric" value={r.divyangPct} onChange={e => setReg('divyangPct', e.target.value.replace(/\D/g,'').slice(0,3))} placeholder="e.g. 40" />
                    </AfField>
                  )}
                  <AfField label="Quota at GNSI" required error={err('quota','candidate')}>
                    <select {...I('quota')} value={form.quota} onChange={e => set('quota', e.target.value)}>{QUOTA_TYPES.map(q => <option key={q}>{q}</option>)}</select>
                  </AfField>
                </div>
              </AfCard>

              <AfCard title="Identity & domicile">
                <div style={afGrid(200)}>
                  <AfField label="Nationality" required error={err('reg.nationality','candidate')}>
                    <input {...I('reg.nationality')} value={r.nationality} onChange={e => setReg('nationality', e.target.value)} />
                  </AfField>
                  <AfField label="State of domicile" required error={err('reg.domicileState','candidate')}>
                    <select {...I('reg.domicileState')} value={r.domicileState} onChange={e => setReg('domicileState', e.target.value)}>
                      <option value="">— State / UT —</option>{INDIAN_STATES.map(s => <option key={s}>{s}</option>)}
                    </select>
                  </AfField>
                  <AfField label="Photo ID type">
                    <select {...I('reg.idType')} value={r.idType} onChange={e => setReg('idType', e.target.value)}>{ID_TYPES.map(t => <option key={t}>{t}</option>)}</select>
                  </AfField>
                  <AfField label="ID — last 4 digits" error={err('reg.idLast4','candidate')} hint="Only the last 4 digits are stored">
                    <input {...I('reg.idLast4')} inputMode="numeric" maxLength={4} value={r.idLast4} onChange={e => setReg('idLast4', e.target.value.replace(/\D/g,'').slice(0,4))} placeholder="••••" />
                  </AfField>
                  <AfField label="Blood group" required error={err('blood','candidate')}>
                    <select {...I('blood')} value={form.blood} onChange={e => set('blood', e.target.value)}>
                      <option value="">—</option>{['A+','A-','B+','B-','AB+','AB-','O+','O-'].map(b => <option key={b}>{b}</option>)}
                    </select>
                  </AfField>
                  <AfField label="Religion" required error={err('religion','candidate')}>
                    <select {...I('religion')} value={form.religion} onChange={e => set('religion', e.target.value)}>{RELIGIONS.map(x => <option key={x}>{x}</option>)}</select>
                  </AfField>
                  <AfField label="Mother tongue" required error={err('motherTongue','candidate')}>
                    <select {...I('motherTongue')} value={form.motherTongue} onChange={e => set('motherTongue', e.target.value)}>{MOTHER_TONGUES.map(x => <option key={x}>{x}</option>)}</select>
                  </AfField>
                  <AfField label="Sibling at GNSI (GCC)" error={siblingRecord === 'not_found' ? `No record for GCC-${form.siblingGcc}` : undefined}
                    hint={siblingRecord && siblingRecord !== 'not_found' ? `${siblingRecord.name} — ${siblingRecord.course || ''}${siblingRecord.subtype ? ' · ' + siblingRecord.subtype : ''} (${siblingRecord.status})` : undefined}>
                    <input {...I('siblingGcc')} inputMode="numeric" value={form.siblingGcc} onChange={e => set('siblingGcc', e.target.value.replace(/[^0-9]/g,''))} placeholder="Optional" />
                  </AfField>
                  <AfField label="How did you hear about GNSI?">
                    <select {...I('referral')} value={form.referral} onChange={e => set('referral', e.target.value)}>{REFERRAL_SOURCES.map(x => <option key={x}>{x}</option>)}</select>
                  </AfField>
                </div>
              </AfCard>
            </>}

            {/* ════ 3. FAMILY ════ */}
            {step.id === 'family' && <>
              <AfCard title="Parents" subtitle="Names as on the candidate's birth certificate.">
                <div style={afGrid(220)}>
                  <AfField label="Father's name" required error={err('father','family')}><input {...I('father')} value={form.father} onChange={e => set('father', e.target.value)} /></AfField>
                  <AfField label="Father's occupation"><input {...I('reg.fatherOcc')} value={r.fatherOcc} onChange={e => setReg('fatherOcc', e.target.value)} /></AfField>
                  <AfField label="Mother's name" required error={err('mother','family')}><input {...I('mother')} value={form.mother} onChange={e => set('mother', e.target.value)} /></AfField>
                  <AfField label="Mother's occupation"><input {...I('reg.motherOcc')} value={r.motherOcc} onChange={e => setReg('motherOcc', e.target.value)} /></AfField>
                  <AfField label="Guardian (if not parent)"><input {...I('reg.guardianName')} value={r.guardianName} onChange={e => setReg('guardianName', e.target.value)} placeholder="Optional" /></AfField>
                  <AfField label="Guardian's relation"><input {...I('reg.guardianRel')} value={r.guardianRel} onChange={e => setReg('guardianRel', e.target.value)} placeholder="e.g. Uncle" /></AfField>
                  <AfField label="Annual family income (₹)" hint="Optional — used for scholarship review"><input {...I('reg.income')} inputMode="numeric" value={r.income} onChange={e => setReg('income', e.target.value.replace(/\D/g,''))} /></AfField>
                </div>
              </AfCard>
              <AfCard title="Contact" subtitle="The official portals send OTPs and admit-card alerts to the mobile number and email.">
                <div style={afGrid(220)}>
                  <AfField label="Mobile no." required error={err('phone','family')}><input {...I('phone')} inputMode="numeric" value={form.phone} onChange={e => set('phone', e.target.value.replace(/\D/g,'').slice(0,10))} placeholder="10 digits" /></AfField>
                  <AfField label="WhatsApp no." required error={err('whatsapp','family')}>
                    <input {...I('whatsapp')} inputMode="numeric" value={form.whatsapp} onChange={e => set('whatsapp', e.target.value.replace(/\D/g,'').slice(0,10))} />
                    {form.phone && form.whatsapp !== form.phone && <button type="button" onClick={() => set('whatsapp', form.phone)} style={{ marginTop:6, fontSize:11.5, border:'none', background:'none', color:AF.navy3, fontWeight:700, cursor:'pointer', padding:0 }}>Same as mobile</button>}
                  </AfField>
                  <AfField label="Email" error={err('reg.email','family')}><input {...I('reg.email')} type="email" value={r.email} onChange={e => setReg('email', e.target.value.trim())} placeholder="parent@email.com" /></AfField>
                </div>
              </AfCard>
              <AfCard title="Emergency contact">
                <div style={afGrid(200)}>
                  <AfField label="Name" required error={err('emergencyName','family')}><input {...I('emergencyName')} value={form.emergencyName} onChange={e => set('emergencyName', e.target.value)} /></AfField>
                  <AfField label="Phone" required error={err('emergencyPhone','family')}><input {...I('emergencyPhone')} inputMode="numeric" value={form.emergencyPhone} onChange={e => set('emergencyPhone', e.target.value.replace(/\D/g,'').slice(0,10))} /></AfField>
                  <AfField label="Relationship"><input {...I('emergencyRel')} value={form.emergencyRel} onChange={e => set('emergencyRel', e.target.value)} placeholder="e.g. Uncle" /></AfField>
                </div>
              </AfCard>
            </>}

            {/* ════ 4. ADDRESS ════ */}
            {step.id === 'address' && <>
              <AfCard title="Address for correspondence" subtitle="Admit cards and letters are posted here.">
                {Address({ which:'corr' })}
                {errors.address && touched.address && <div style={{ fontSize:11.5, color:AF.danger, marginTop:8, fontWeight:600 }}>{errors.address}</div>}
              </AfCard>
              <AfCard title="Permanent address"
                right={<label style={{ display:'flex', alignItems:'center', gap:8, fontSize:12.5, fontWeight:700, color:AF.sub, cursor:'pointer' }}>
                  <input type="checkbox" checked={r.permSame} onChange={e => setReg('permSame', e.target.checked)} style={{ width:16, height:16, accentColor:AF.navy }} /> Same as above
                </label>}>
                {r.permSame
                  ? <div style={{ fontSize:13, color:AF.sub }}>{composedAddress || 'Fill in the correspondence address above.'}</div>
                  : Address({ which:'perm' })}
              </AfCard>
            </>}

            {/* ════ 5. SCHOOLING ════ */}
            {step.id === 'schooling' && <>
              <AfCard title="Present school" subtitle={exams.includes('JNVST') ? 'JNVST: the school where the candidate is studying Class V (or VIII for Class IX).' : 'The school the candidate currently attends.'}>
                <div style={afGrid(200)}>
                  <AfField label="Name of school" required error={err('prevSchool','schooling')} span={2}><input {...I('prevSchool')} value={form.prevSchool} onChange={e => set('prevSchool', e.target.value)} /></AfField>
                  <AfField label="Class studying">
                    <AfSeg options={['IV','V','VII','VIII']} value={r.school.currentClass} onChange={v => setReg('school.currentClass', v)} />
                  </AfField>
                  <AfField label="UDISE code" error={err('reg.school.udise','schooling')} hint="11 digits — on the school's records">
                    <input {...I('reg.school.udise')} inputMode="numeric" value={r.school.udise} onChange={e => setReg('school.udise', e.target.value.replace(/\D/g,'').slice(0,11))} />
                  </AfField>
                  <AfField label="Type of school">
                    <select {...I('reg.school.type')} value={r.school.type} onChange={e => setReg('school.type', e.target.value)}><option value="">—</option>{SCHOOL_TYPES.map(t => <option key={t}>{t}</option>)}</select>
                  </AfField>
                  <AfField label="School area"><AfSeg options={['Rural','Urban']} value={r.school.area} onChange={v => setReg('school.area', v)} /></AfField>
                  <AfField label="Block"><input {...I('reg.school.block')} value={r.school.block} onChange={e => setReg('school.block', e.target.value)} /></AfField>
                  <AfField label="District" required={exams.includes('JNVST')} error={err('reg.school.district','schooling')}>
                    <input {...I('reg.school.district')} list="dl-school-dist" value={r.school.district} onChange={e => setReg('school.district', e.target.value)} />
                    <datalist id="dl-school-dist">{districtList(r.school.state).map(d => <option key={d} value={d} />)}</datalist>
                  </AfField>
                  <AfField label="State">
                    <select {...I('reg.school.state')} value={r.school.state} onChange={e => setReg('school.state', e.target.value)}><option value="">—</option>{INDIAN_STATES.map(s => <option key={s}>{s}</option>)}</select>
                  </AfField>
                </div>
              </AfCard>
              {exams.includes('JNVST') && (
                <AfCard title="Classes III & IV" subtitle="Asked by JNVST to decide rural-quota eligibility — each class must be passed from a rural school for the rural quota.">
                  {['III','IV'].map(c => (
                    <div key={c} style={{ ...afGrid(170), marginBottom: c === 'III' ? 16 : 0 }}>
                      <AfField label={`Class ${c} — year passed`}><input {...I(`reg.hist.${c}.year`)} inputMode="numeric" value={r.hist[c].year} onChange={e => setReg(`hist.${c}.year`, e.target.value.replace(/\D/g,'').slice(0,4))} placeholder="YYYY" /></AfField>
                      <AfField label={`Class ${c} — school`} span={2}><input {...I(`reg.hist.${c}.school`)} value={r.hist[c].school} onChange={e => setReg(`hist.${c}.school`, e.target.value)} /></AfField>
                      <AfField label="Area"><AfSeg options={['Rural','Urban']} value={r.hist[c].area} onChange={v => setReg(`hist.${c}.area`, v)} /></AfField>
                    </div>
                  ))}
                </AfCard>
              )}
            </>}

            {/* ════ 6. OFFICIAL REGISTRATION ════ */}
            {step.id === 'official' && (exams.length === 0 ? (
              <AfCard title="No entrance exam for this course">
                <div style={{ fontSize:13, color:AF.sub }}>{form.course ? `${form.course} does not register for AISSEE or JNVST.` : 'Choose a course in Step 1 first.'} Nothing to fill here.</div>
              </AfCard>
            ) : <>
              {exams.includes('AISSEE') && (
                <AfCard title="AISSEE — Sainik Schools" subtitle="Track the NTA online application for this candidate."
                  right={<span style={{ fontSize:10.5, fontWeight:800, padding:'4px 10px', borderRadius:99, background:EXAM_META.AISSEE.bg, color:EXAM_META.AISSEE.color }}>NTA</span>}>
                  <div style={afGrid(200)}>
                    <AfField label="Registration status" span="full"><AfSeg options={OFFICIAL_REG_STATUS} value={r.aissee.status} onChange={v => setReg('aissee.status', v)} /></AfField>
                    <AfField label="NTA application no."><input {...I('reg.aissee.appNo')} value={r.aissee.appNo} onChange={e => setReg('aissee.appNo', e.target.value.trim())} /></AfField>
                    <AfField label="Roll no. (admit card)"><input {...I('reg.aissee.rollNo')} value={r.aissee.rollNo} onChange={e => setReg('aissee.rollNo', e.target.value.trim())} /></AfField>
                  </div>
                  <div style={{ fontSize:10.5, fontWeight:700, color:AF.sub, textTransform:'uppercase', letterSpacing:'.08em', margin:'18px 0 8px' }}>Exam city choices (priority order)</div>
                  <div style={afGrid(160)}>
                    {[0,1,2,3].map(i => (
                      <div key={i} style={{ position:'relative' }}>
                        <span style={{ position:'absolute', left:10, top:11, fontSize:11, fontWeight:800, color:AF.gold }}>{i + 1}</span>
                        <input style={{ ...afInp(false), paddingLeft:26 }} list="dl-aissee-city" value={r.aissee.cities[i]} onChange={e => setReg(`aissee.cities.${i}`, e.target.value)} placeholder={i === 0 ? 'e.g. Imphal' : 'City'} />
                      </div>
                    ))}
                    <datalist id="dl-aissee-city">{AISSEE_CITY_SUGGESTIONS.map(c => <option key={c} value={c} />)}</datalist>
                  </div>
                  <div style={{ fontSize:10.5, fontWeight:700, color:AF.sub, textTransform:'uppercase', letterSpacing:'.08em', margin:'18px 0 8px' }}>Sainik School choices</div>
                  <div style={afGrid(200)}>
                    {[0,1,2].map(i => (
                      <div key={i} style={{ position:'relative' }}>
                        <span style={{ position:'absolute', left:10, top:11, fontSize:11, fontWeight:800, color:AF.gold }}>{i + 1}</span>
                        <input style={{ ...afInp(false), paddingLeft:26 }} list="dl-sainik" value={r.aissee.schools[i]} onChange={e => setReg(`aissee.schools.${i}`, e.target.value)} placeholder={i === 0 ? 'e.g. Sainik School Imphal' : 'School'} />
                      </div>
                    ))}
                    <datalist id="dl-sainik">{SAINIK_SCHOOL_SUGGESTIONS.map(c => <option key={c} value={c} />)}</datalist>
                  </div>
                </AfCard>
              )}
              {exams.includes('JNVST') && (
                <AfCard title="JNVST — Navodaya Vidyalaya" subtitle="Track the NVS online registration for this candidate."
                  right={<span style={{ fontSize:10.5, fontWeight:800, padding:'4px 10px', borderRadius:99, background:EXAM_META.JNVST.bg, color:EXAM_META.JNVST.color }}>NVS</span>}>
                  <div style={afGrid(200)}>
                    <AfField label="Registration status" span="full"><AfSeg options={OFFICIAL_REG_STATUS} value={r.jnvst.status} onChange={v => setReg('jnvst.status', v)} /></AfField>
                    <AfField label="NVS registration no."><input {...I('reg.jnvst.regNo')} value={r.jnvst.regNo} onChange={e => setReg('jnvst.regNo', e.target.value.trim())} /></AfField>
                    <AfField label="Roll no. (admit card)"><input {...I('reg.jnvst.rollNo')} value={r.jnvst.rollNo} onChange={e => setReg('jnvst.rollNo', e.target.value.trim())} /></AfField>
                    <AfField label="JNV applied to" hint="The JNV of the district where Class V is studied">
                      <input {...I('reg.jnvst.jnv')} list="dl-jnv" value={r.jnvst.jnv} onChange={e => setReg('jnvst.jnv', e.target.value)} placeholder={r.school.district ? `JNV ${r.school.district}` : 'JNV …'} />
                      <datalist id="dl-jnv">{MANIPUR_DISTRICTS.map(d => <option key={d} value={`JNV ${d}`} />)}</datalist>
                    </AfField>
                  </div>
                </AfCard>
              )}
            </>)}

            {/* ════ 7. GNSI ASSESSMENT ════ */}
            {step.id === 'gnsi' && <>
              <AfCard title="GNSI entrance & interview">
                <div style={afGrid(180)}>
                  <AfField label="Entrance score" required error={err('entranceScore','gnsi')}><input {...I('entranceScore')} type="number" value={form.entranceScore} onChange={e => set('entranceScore', e.target.value)} placeholder="Out of 100" /></AfField>
                  <AfField label="Interview score"><input {...I('interviewScore')} type="number" value={form.interviewScore} onChange={e => set('interviewScore', e.target.value)} placeholder="Out of 50" /></AfField>
                  <AfField label="Interview date"><input type="date" {...I('interviewDate')} value={form.interviewDate} onChange={e => set('interviewDate', e.target.value)} /></AfField>
                </div>
              </AfCard>
              <AfCard title="Fee terms" subtitle="Fee rates themselves come from Fee Setup.">
                <div style={afGrid(180)}>
                  <AfField label="Scholarship %"><input {...I('scholarshipPct')} type="number" min="0" max="100" value={form.scholarshipPct} onChange={e => set('scholarshipPct', e.target.value)} placeholder="e.g. 25" /></AfField>
                  <AfField label="Concession ₹ / month" required error={err('concessionAmt','gnsi')} hint="Enter 0 if none"><input {...I('concessionAmt')} type="number" value={form.concessionAmt} onChange={e => set('concessionAmt', e.target.value)} /></AfField>
                  <AfField label="Security deposit ₹"><input {...I('securityDeposit')} type="number" value={form.securityDeposit} onChange={e => set('securityDeposit', e.target.value)} placeholder="Refundable" /></AfField>
                  <AfField label="Transport fee ₹ / month"><input {...I('transportFee')} type="number" value={form.transportFee} onChange={e => set('transportFee', e.target.value)} placeholder="Day scholars" /></AfField>
                  <AfField label="Instalment plan"><AfSeg options={[{ value:'monthly', label:'Monthly' }, { value:'quarterly', label:'Quarterly' }, { value:'annual', label:'Annual' }]} value={form.instalmentPlan} onChange={v => set('instalmentPlan', v)} /></AfField>
                </div>
                <div style={{ marginTop:16, display:'flex', gap:12, flexWrap:'wrap' }}>
                  <div style={{ flex:'1 1 180px', borderRadius:12, padding:'12px 14px', background:AF.cream, border:`1px solid ${AF.line}` }}>
                    <div style={{ fontSize:10.5, fontWeight:800, color:AF.sub, letterSpacing:'.08em', textTransform:'uppercase' }}>Base fee</div>
                    <div style={{ fontFamily:AF.serif, fontSize:20, fontWeight:700, color:AF.ink }}>₹{fmt(baseRate)}<span style={{ fontSize:12, color:AF.sub, fontFamily:AF.sans }}> /month</span></div>
                  </div>
                  <div style={{ flex:'1 1 180px', borderRadius:12, padding:'12px 14px', background:AF.okBg, border:'1px solid #BFE3CF' }}>
                    <div style={{ fontSize:10.5, fontWeight:800, color:AF.ok, letterSpacing:'.08em', textTransform:'uppercase' }}>After scholarship</div>
                    <div style={{ fontFamily:AF.serif, fontSize:20, fontWeight:700, color:AF.ok }}>₹{fmt(discRate)}<span style={{ fontSize:12, fontFamily:AF.sans }}> /month</span></div>
                  </div>
                </div>
              </AfCard>
              <AfCard title="Office remarks">
                <textarea {...I('remarks')} rows={3} value={form.remarks} onChange={e => set('remarks', e.target.value)} style={{ ...afInp(false), resize:'vertical' }} placeholder="Internal notes" />
              </AfCard>
            </>}

            {/* ════ 8. DOCUMENTS ════ */}
            {step.id === 'documents' && <>
              <AfCard title="Documents received" subtitle={exams.length ? `Tick what the parent has handed over — list tailored to ${exams.join(' + ')}.` : 'Tick what the parent has handed over.'}
                right={<span style={{ fontSize:12, fontWeight:800, color: form.docs.length ? AF.ok : AF.danger }}>{form.docs.length} received</span>}>
                {err('docs','documents') && <div style={{ fontSize:12, color:AF.danger, fontWeight:700, marginBottom:10 }}>{errors.docs}</div>}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(min(240px,100%),1fr))', gap:8 }}>
                  {[...docList.map(d => ({ label:d.label, tags:d.for })), ...legacyDocs.map(l => ({ label:l, tags:[] }))].map(d => {
                    const on = form.docs.includes(d.label)
                    return (
                      <button type="button" key={d.label} onClick={() => toggleDoc(d.label)}
                        style={{ display:'flex', alignItems:'center', gap:10, textAlign:'left', padding:'11px 12px', borderRadius:12, cursor:'pointer', fontFamily:AF.sans,
                          border:`1.5px solid ${on ? '#9FD3B6' : AF.line}`, background: on ? AF.okBg : AF.paper, transition:'all .15s' }}>
                        <span style={{ width:20, height:20, borderRadius:6, flexShrink:0, display:'inline-flex', alignItems:'center', justifyContent:'center', fontSize:12, fontWeight:900,
                          background: on ? AF.ok : '#fff', color:'#fff', border:`1.5px solid ${on ? AF.ok : AF.line2}` }}>{on ? '✓' : ''}</span>
                        <span style={{ flex:1, minWidth:0 }}>
                          <span style={{ display:'block', fontSize:12.5, fontWeight:700, color:AF.ink }}>{d.label}</span>
                          <span style={{ display:'block', fontSize:10.5, color:AF.faint, marginTop:1 }}>{d.tags.filter(t => t === 'GNSI' || exams.includes(t)).join(' · ') || 'Previously recorded'}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </AfCard>
              <div style={{ borderRadius:18, padding:'20px 22px', marginBottom:18, background:`linear-gradient(135deg,${AF.navy},${AF.navy2})`, color:'#fff', boxShadow:'0 20px 40px -26px rgba(11,30,61,.8)' }}>
                <div style={{ fontFamily:AF.serif, fontSize:17, fontWeight:700, color:AF.goldLt }}>Declaration by parent / guardian</div>
                <p style={{ fontSize:13, lineHeight:1.7, color:'rgba(255,255,255,.82)', margin:'10px 0 14px' }}>
                  I declare that the particulars given above are true and complete to the best of my knowledge and match the candidate's
                  birth certificate and school records.{exams.length ? ` I understand that eligibility for ${exams.join(' and ')} is decided by the conducting body and that any wrong information may lead to cancellation of the candidature.` : ''}
                  {' '}I agree to abide by the rules of Guidance Navodaya &amp; Sainik Institute.
                </p>
                <label style={{ display:'flex', alignItems:'center', gap:10, cursor:'pointer', fontSize:13.5, fontWeight:700 }}>
                  <input type="checkbox" checked={declared} onChange={e => setDeclared(e.target.checked)} style={{ width:18, height:18, accentColor:AF.gold }} />
                  I confirm this declaration
                </label>
              </div>
            </>}
          </div>

          {/* ── Footer nav ── */}
          {touched[step.id] && stepErrors(step).length > 0 && (
            <div style={{ fontSize:12.5, color:AF.danger, background:AF.dangerBg, padding:'10px 14px', borderRadius:12, marginBottom:12 }}>
              <strong>To finish this step:</strong> {stepErrors(step).map(k => errors[k]).join(' · ')}
            </div>
          )}
          <div style={{ display:'flex', gap:10, alignItems:'center', flexWrap:'wrap', borderTop:`1px solid ${AF.line}`, paddingTop:16 }}>
            {stepIdx > 0 && (
              <button type="button" onClick={() => goTo(stepIdx - 1)} style={{ padding:'12px 18px', borderRadius:12, border:`1.5px solid ${AF.line2}`, background:AF.paper, color:AF.sub, fontSize:13.5, fontWeight:700, cursor:'pointer', fontFamily:AF.sans }}>← Back</button>
            )}
            <button type="button" onClick={handleCancel} style={{ padding:'12px 16px', borderRadius:12, border:'none', background:'transparent', color:AF.faint, fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:AF.sans }}>Cancel</button>
            <div style={{ flex:1 }} />
            {editing && (
              <button type="button" onClick={() => printAdmitCard(editing)} style={{ padding:'12px 16px', borderRadius:12, border:`1.5px solid ${AF.line2}`, background:AF.paper, color:AF.navy, fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:AF.sans }}>Admit card</button>
            )}
            {stepIdx < STEPS.length - 1 ? (
              <button type="button" onClick={() => goTo(stepIdx + 1)}
                style={{ padding:'12px 24px', borderRadius:12, border:'none', background:`linear-gradient(135deg,${AF.navy2},${AF.navy})`, color:'#fff', fontSize:13.5, fontWeight:800, cursor:'pointer', fontFamily:AF.sans, boxShadow:'0 10px 22px -12px rgba(11,30,61,.8)' }}>
                Next: {STEPS[stepIdx + 1].title} →
              </button>
            ) : (
              <button type="button" onClick={openReview}
                style={{ padding:'12px 24px', borderRadius:12, border:'none', background:`linear-gradient(135deg,${AF.gold},${AF.goldLt})`, color:AF.navy, fontSize:13.5, fontWeight:800, cursor:'pointer', fontFamily:AF.sans, boxShadow:'0 10px 22px -12px rgba(201,162,75,.9)' }}>
                Review application →
              </button>
            )}
          </div>
          {stepIdx === STEPS.length - 1 && allErrors.length > 0 && (
            <div style={{ fontSize:11.5, color:AF.faint, marginTop:10 }}>{allErrors.length} item{allErrors.length > 1 ? 's' : ''} still to complete — Review takes you to the first one.</div>
          )}
        </div>
      </div>
      )}
    </div>
  )
}

// ─── Application Card ──────────────────────────────────────────────────────────
function AppCard({ a, link, onLocker, onConfirm, cols, selected, onSelect, onEdit, onDelete, onAdmit, onEnroll, onOpenFee, onQuickEdit, onDetail, onWAMsg, tableMode, darkMode, canDelete=true }) {
  const gcc     = String(a.gcc || a.id)
  const admPaid = cols.some(col => String(parseInt(col.adm_app_id)) === String(parseInt(a.gcc)) && col.fee_type === 'admission' && !col.reverted)
  const cs      = COURSE_STRUCTURE[a.course]
  const today   = new Date().toISOString().slice(0,10)
  const followupOverdue = a.followupDate && a.followupDate < today
  const followupToday   = a.followupDate && a.followupDate === today

  const bg = darkMode ? T.slate[800] : '#fff'
  const bd = darkMode ? T.slate[700] : T.slate[200]

  let actionBtn = null
  if (a.status === 'Applied' || a.status === 'Under Review') {
    actionBtn = <button onClick={e=>{e.stopPropagation();onAdmit(a.id)}} style={{ padding:'6px 14px', borderRadius:7, background:T.violet[600], color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>Admit</button>
  } else if (a.status === 'Admitted' && !admPaid) {
    actionBtn = <button onClick={e=>{e.stopPropagation();onOpenFee(a)}} style={{ padding:'6px 14px', borderRadius:7, background:T.amber[500], color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>Collect Fee</button>
  } else if (a.status === 'Admitted' && admPaid) {
    actionBtn = (
      <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
        <button onClick={e=>{e.stopPropagation();onOpenFee(a)}} style={{ padding:'5px 12px', borderRadius:7, background:T.amber[500], color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>Fee Account</button>
        <button onClick={e=>{e.stopPropagation();onEnroll(a.id)}} style={{ padding:'5px 8px', borderRadius:7, background:T.emerald[600], color:'#fff', border:'none', fontSize:10, fontWeight:700, cursor:'pointer', width:'100%' }}>Enroll →</button>
      </div>
    )
  } else if (a.status === 'Enrolled') {
    actionBtn = (
      <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
        <span style={{ fontSize:11, color:T.emerald[600], fontWeight:700 }}>✓ Enrolled</span>
        <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
          <button onClick={e=>{e.stopPropagation();onOpenFee(a)}} style={{ padding:'4px 10px', borderRadius:6, background:T.emerald[50], color:T.emerald[700], border:`1px solid ${T.emerald[300]}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>+ Fee</button>
          {onConfirm && <button onClick={e=>{e.stopPropagation();onConfirm(a)}} title="Print the admission confirmation & registration form" style={{ padding:'4px 10px', borderRadius:6, background:'#fff', color:T.slate[700], border:`1px solid ${T.slate[300]}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>🖨 Admission form</button>}
        </div>
      </div>
    )
  }

  // ── Table row mode ──────────────────────────────────────────────────────────
  if (tableMode) {
    return (
      <tr style={{ background:selected?P.tealSoft:'#fff', fontSize:13 }}>
        <td style={{ padding:'8px 10px' }}><input type="checkbox" checked={!!selected} onChange={()=>onSelect(a.id)} style={{ cursor:'pointer' }} /></td>
        <td style={{ padding:'8px 10px', fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", color:P.teal, fontWeight:600 }}>{a.gcc}</td>
        <td style={{ padding:'8px 10px', fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", color:T.slate[400] }}>{a.admNo||'—'}</td>
        <td style={{ padding:'8px 10px', fontWeight:700, color:P.ink, cursor:'pointer' }} onClick={()=>onDetail(a)}>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}><Avatar name={a.name} size={30} photoUrl={a.photoUrl} altUrl={a.studentPhotoUrl} /><span>{a.name}</span></div>
        </td>
        <td style={{ padding:'8px 10px' }}>{a.course||'—'}{a.subtype?` · ${a.subtype}`:''}</td>
        <td style={{ padding:'8px 10px' }}>{a.cls||'—'}</td>
        <td style={{ padding:'8px 10px' }}>{a.house||'—'}</td>
        <td style={{ padding:'8px 10px' }}><HostelTypeBadge type={a.hostel_type} /></td>
        <td style={{ padding:'8px 10px' }}>{a.session||'—'}</td>
        <td style={{ padding:'8px 10px' }}><div style={{ display:'flex', flexDirection:'column', gap:3, alignItems:'flex-start' }}><StatusBadge status={a.status} /><StudentLinkBadge link={link} /></div></td>
        <td style={{ padding:'8px 10px' }}>{a.phone||'—'}</td>
        <td style={{ padding:'8px 6px' }}>
          <div style={{ display:'flex', gap:'4px' }}>
            <button onClick={()=>onDetail(a)} style={{ padding:'5px 12px', borderRadius:8, background:P.tealSoft, color:P.tealDark, border:`1px solid ${P.teal}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>View</button>
            <button onClick={()=>onEdit(a)}   style={{ padding:'5px 12px', borderRadius:8, background:'#fff', color:P.sub, border:`1px solid ${P.line}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>Edit</button>
            {onConfirm && a.status === 'Enrolled' && <button onClick={()=>onConfirm(a)} title="Print the admission confirmation & registration form" style={{ padding:'5px 12px', borderRadius:8, background:'#fff', color:P.sub, border:`1px solid ${P.line}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>🖨 Form</button>}
            {onLocker && <button onClick={()=>onLocker(a)} title="Open this student's document locker" style={{ padding:'5px 12px', borderRadius:8, background:'#fff', color:P.teal, border:`1px solid ${P.teal}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>🔐 Locker</button>}
          </div>
        </td>
      </tr>
    )
  }

  // ── Grid card mode ──────────────────────────────────────────────────────────
  return (
    <div className={'pro-card' + (selected ? ' sel' : '')}>
      <div style={{ height:3, background: STAT_META[a.status]?.color || P.mute }} />

      {/* Card body */}
      <div style={{ padding:'14px 14px', display:'flex', flexDirection:'column', gap:10, flex:1, minWidth:0 }}>

        {/* Row 1: checkbox + avatar + name + status */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth:0 }}>
          <input type="checkbox" checked={!!selected} onChange={() => onSelect(a.id)}
            style={{ cursor: 'pointer', flexShrink: 0, marginTop: 4 }} onClick={e => e.stopPropagation()} />
          <Avatar name={a.name} size={42} photoUrl={a.photoUrl} altUrl={a.studentPhotoUrl} />
          <div style={{ flex: 1, minWidth: 0, cursor: 'pointer', overflow:'hidden' }} onClick={() => onDetail(a)}>
  <div style={{ fontWeight: 700, fontSize: 14.5, color: P.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontFamily:P.serif }}>
              {a.name}
            </div>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 3 }}>
              {a.gcc   && <span style={{ fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", fontSize: 11, color: P.teal, fontWeight: 700 }}>#{a.gcc}</span>}
              {a.admNo && <span style={{ fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", fontSize: 11, color: T.slate[400] }}>{a.admNo}</span>}
              {a.scholarshipPct > 0 && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: T.emerald[50], color: T.emerald[700], fontWeight: 700 }}>🎓 {a.scholarshipPct}%</span>}
              {a.disabilityFlag   && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: T.amber[50],   color: T.amber[700],   fontWeight: 700 }}>♿</span>}
              {a.siblingGcc       && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: T.violet[50],  color: T.violet[700],  fontWeight: 700 }}>👫</span>}
            </div>
          </div>
          <div style={{ display:'flex', flexDirection:'column', gap:4, alignItems:'flex-end' }}><StatusBadge status={a.status} /><StudentLinkBadge link={link} /></div>
        </div>

        {/* Row 2: info grid 2×2 */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px', fontSize: 12, color: T.slate[600] }}>
          <div>
            <div className="pro-field">Course</div>
            <div style={{ fontWeight: 600, color: COURSE_STRUCTURE[a.course]?.color || T.slate[700], overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {a.course || '—'}{a.subtype ? ` · ${a.subtype}` : ''}
            </div>
          </div>
          <div>
            <div className="pro-field">Class</div>
            <div style={{ fontWeight: 600 }}>{a.cls || '—'}</div>
          </div>
          <div>
            <div className="pro-field">House</div>
            <div style={{ fontWeight: 600 }}>{a.house || '—'}{a.bedNumber ? ` · ${a.bedNumber}` : ''}</div>
          </div>
          <div>
            <div className="pro-field">Session</div>
            <div style={{ fontWeight: 600 }}>{a.session || '—'}</div>
          </div>
        </div>

        {/* Row 3: hostel + fee badges */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <HostelTypeBadge type={a.hostel_type} />
          {(a.status === 'Admitted' || a.status === 'Enrolled') && (
            admPaid
              ? <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 99, background: T.emerald[50], color: T.emerald[700], border: `1px solid ${T.emerald[300]}`, fontWeight: 700 }}>✓ Fee Paid</span>
              : <span style={{ fontSize: 10, padding: '2px 8px', borderRadius: 99, background: T.amber[50],   color: T.amber[700],   border: `1px solid ${T.amber[300]}`,   fontWeight: 700 }}>⚠ Fee Due</span>
          )}
          {a.docs?.length > 0 && <span style={{ fontSize: 10, color: T.slate[400] }}>{a.docs.length}/{ADM_DOCS.length} docs</span>}
          {followupOverdue && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: T.rose[50], color: T.rose[600], fontWeight: 700, border: `1px solid ${T.rose[200]}` }}>⚠ Follow-up overdue</span>}
          {followupToday   && <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 4, background: T.amber[50], color: T.amber[600], fontWeight: 700, border: `1px solid ${T.amber[200]}` }}>📅 Today</span>}
          {a.phone && <span style={{ fontSize: 11, color: T.slate[400], marginLeft: 'auto' }}>{a.phone}</span>}
        </div>

        {/* Row 4: action row */}
    
<div style={{ borderTop:`1px solid ${P.line}`, paddingTop:10 }}>
  {actionBtn && (
    <div style={{ marginBottom:8 }}>{actionBtn}</div>
  )}
  <div style={{ display:'grid', gridTemplateColumns:canDelete?'repeat(5,1fr)':'repeat(4,1fr)', gap:6 }}>
    {[
      { label:'View',  color:P.teal,    fn:e=>{e.stopPropagation();onDetail(a)} },
      { label:'Quick', color:'#B45309', fn:e=>{e.stopPropagation();onQuickEdit(a)} },
      { label:'Edit',  color:P.sub,     fn:e=>{e.stopPropagation();onEdit(a)} },
      { label:'WhatsApp', color:'#15803D', fn:e=>{e.stopPropagation();onWAMsg(a)} },
      ...(canDelete ? [{ label:'Delete', color:'#B42318', fn:e=>{e.stopPropagation();onDelete(a.id)} }] : []),
    ].map(b=>(
      <button key={b.label} onClick={b.fn} className="pro-mini" style={{ color:b.color }}>{b.label}</button>
    ))}
  </div>
</div>
      </div>
    </div>
  )
}

// ─── Bulk Action Bar ───────────────────────────────────────────────────────────
function BulkBar({ selected, total, onClear, onBulkStatus, onBulkHouse, onBulkDelete, onBulkEnroll, onBulkExport, onBulkPrint, onBulkWA }) {
  const isMobile = useMobile()
  const [statusVal, setStatusVal] = useState('Under Review')
  const [houseVal,  setHouseVal]  = useState('')

  if (selected.length === 0) return null
  return (
    <div style={{ position:'sticky', bottom:isMobile?6:16, zIndex:100, background:N.text, color:'#fff', borderRadius:isMobile?12:16, padding:isMobile?'10px 12px':'12px 18px', display:'flex', flexDirection:isMobile?'column':'row', alignItems:isMobile?'stretch':'center', gap:isMobile?8:10, flexWrap:'wrap', boxShadow:'0 12px 40px rgba(29,29,31,.35)', margin:isMobile?'8px 0':'14px 0' }}>
      <span style={{ fontSize:12, fontWeight:700 }}>{selected.length} selected</span>
      <button onClick={onClear} style={{ padding:'4px 10px', borderRadius:6, background:'transparent', color:T.slate[300], border:`1px solid ${T.slate[600]}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>✕ Clear</button>
      <div style={{ width:1, height:24, background:T.slate[600] }} />
      <select value={statusVal} onChange={e=>setStatusVal(e.target.value)} style={{ ...styles.inp, width:'auto', fontSize:11, padding:'4px 8px', background:T.slate[800], color:'#fff', border:`1px solid ${T.slate[600]}` }}>
        {ADM_STATUSES.map(s=><option key={s}>{s}</option>)}
      </select>
      <button onClick={()=>onBulkStatus(statusVal)} style={{ padding:'5px 12px', borderRadius:7, background:T.violet[600], color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>Set Status</button>
      <select value={houseVal} onChange={e=>setHouseVal(e.target.value)} style={{ ...styles.inp, width:'auto', fontSize:11, padding:'4px 8px', background:T.slate[800], color:'#fff', border:`1px solid ${T.slate[600]}` }}>
        <option value="">— House —</option>{HOUSES_LIST.map(h=><option key={h}>{h}</option>)}
      </select>
      <button onClick={()=>houseVal&&onBulkHouse(houseVal)} style={{ padding:'5px 12px', borderRadius:7, background:T.emerald[600], color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>Set House</button>
      <div style={{ width:1, height:24, background:T.slate[600] }} />
      <button onClick={onBulkExport} style={{ padding:'5px 12px', borderRadius:7, background:T.sky[600],    color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>📥 CSV</button>
      <button onClick={onBulkPrint}  style={{ padding:'5px 12px', borderRadius:7, background:T.indigo[600], color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>🖨 Print</button>
      <button onClick={onBulkWA}     style={{ padding:'5px 12px', borderRadius:7, background:'#25D366',     color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>📲 WA Blast</button>
      <button onClick={onBulkDelete} style={{ padding:'5px 12px', borderRadius:7, background:T.rose[600],   color:'#fff', border:'none', fontSize:11, fontWeight:700, cursor:'pointer' }}>🗑 Delete</button>
    </div>
  )
}

// ─── CSV Import Modal ──────────────────────────────────────────────────────────
function CSVImportModal({ onClose, onImport }) {
  const [raw,     setRaw]     = useState('')
  const [parsed,  setParsed]  = useState([])
  const [error,   setError]   = useState('')

  const parseCSV = text => {
    try {
      const lines = text.trim().split('\n').filter(Boolean)
      if (lines.length < 2) { setError('Need header + at least 1 row'); return }
      const headers = lines[0].split(',').map(h => h.trim().replace(/"/g,'').toLowerCase().replace(/\s+/g,'_'))
      const rows = lines.slice(1).map(line => {
        const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g,''))
        const obj = {}
        headers.forEach((h,i) => obj[h] = vals[i] || '')
        return {
          name:       obj.name || obj.applicant_name || '',
          gcc:        obj.gcc_no || obj.gcc || '',
          gender:     obj.gender || '',
          dob:        obj.dob || '',
          course:     obj.course || '',
          cls:        obj.batch || obj.class || '',
          house:      obj.house || '',
          hostel_type:obj.hostel_type || 'Day Scholar',
          session:    obj.session || '',
          phone:      obj.phone || '',
          father:     obj.father_name || obj.father || '',
          status:     obj.status || 'Applied',
        }
      }).filter(r => r.name && r.gcc)
      setParsed(rows)
      setError('')
    } catch(e) { setError('Parse error: ' + e.message) }
  }

  return (
    <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,.5)', zIndex:9999, display:'flex', alignItems:'center', justifyContent:'center', padding:20 }}>
      <div style={{ background:'#fff', borderRadius:16, padding:24, width:'100%', maxWidth:640, maxHeight:'90vh', overflowY:'auto' }}>
        <div style={{ display:'flex', justifyContent:'space-between', marginBottom:16 }}>
          <div style={{ fontSize:16, fontWeight:800 }}>📥 CSV Import</div>
          <button onClick={onClose} style={{ width:32, height:32, borderRadius:9, border:`1px solid ${T.slate[200]}`, background:'#fff', cursor:'pointer', fontSize:16 }}>✕</button>
        </div>
        <div style={{ fontSize:12, color:T.slate[500], marginBottom:8 }}>
          Paste CSV with headers: name, gcc_no, gender, dob, course, batch, house, hostel_type, session, phone, father_name, status
        </div>
        <textarea value={raw} onChange={e=>setRaw(e.target.value)} rows={8} style={{ ...styles.inp, fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", fontSize:11 }} placeholder="Paste CSV here…" />
        {error && <div style={{ color:T.rose[600], fontSize:12, marginTop:4 }}>{error}</div>}
        <div style={{ display:'flex', gap:10, marginTop:10 }}>
          <button onClick={()=>parseCSV(raw)} style={{ padding:'9px 18px', borderRadius:9, background:T.indigo[600], color:'#fff', border:'none', fontSize:13, fontWeight:700, cursor:'pointer' }}>Parse</button>
          {parsed.length > 0 && (
            <button onClick={()=>onImport(parsed)} style={{ padding:'9px 18px', borderRadius:9, background:T.emerald[600], color:'#fff', border:'none', fontSize:13, fontWeight:700, cursor:'pointer' }}>Import {parsed.length} rows</button>
          )}
          <button onClick={onClose} style={{ padding:'9px 16px', borderRadius:9, border:`1px solid ${T.slate[200]}`, background:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', color:T.slate[600] }}>Cancel</button>
        </div>
        {parsed.length > 0 && (
          <div style={{ marginTop:12, maxHeight:160, overflowY:'auto', border:`1px solid ${T.slate[200]}`, borderRadius:8, fontSize:11 }}>
            <table style={{ width:'100%', borderCollapse:'collapse' }}>
              <thead><tr style={{ background:T.slate[50] }}>{['GCC','Name','Course','House','Status'].map(h=><th key={h} style={{ padding:'6px 8px', textAlign:'left', color:T.slate[500] }}>{h}</th>)}</tr></thead>
              <tbody>{parsed.map((r,i)=><tr key={i} style={{ borderTop:`1px solid ${T.slate[100]}` }}><td style={{ padding:'5px 8px' }}>{r.gcc}</td><td style={{ padding:'5px 8px' }}>{r.name}</td><td style={{ padding:'5px 8px' }}>{r.course}</td><td style={{ padding:'5px 8px' }}>{r.house}</td><td style={{ padding:'5px 8px' }}>{r.status}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Saved Filter Presets ──────────────────────────────────────────────────────
const PRESET_KEY = 'gnsi_adm_presets'
function useFilterPresets() {
  const [presets, setPresets] = useState(() => {
    try { return JSON.parse(localStorage.getItem(PRESET_KEY)||'{}') } catch { return {} }
  })
  const save = (name, filters) => {
    const next = { ...presets, [name]: filters }
    setPresets(next)
    try { localStorage.setItem(PRESET_KEY, JSON.stringify(next)) } catch { /* ignore */ }
  }
  const remove = name => {
    const next = { ...presets }; delete next[name]
    setPresets(next)
    try { localStorage.setItem(PRESET_KEY, JSON.stringify(next)) } catch { /* ignore */ }
  }
  return { presets, save, remove }
}

// ─── Sort Control ──────────────────────────────────────────────────────────────
function SortControl({ sortBy, sortDir, onChange }) {
  const options = [
    { label:'GCC No.',  key:'gcc'        },
    { label:'Name',     key:'name'       },
    { label:'Date',     key:'created_at' },
    { label:'Status',   key:'status'     },
    { label:'Session',  key:'session'    },
  ]
  return (
    <div style={{ display:'flex', alignItems:'center', gap:6 }}>
      <span style={{ fontSize:11, fontWeight:700, color:T.slate[400], textTransform:'uppercase' }}>Sort</span>
      {options.map(o => (
        <button key={o.key} onClick={() => onChange(o.key, sortBy===o.key&&sortDir==='asc'?'desc':'asc')}
          style={{ padding:'4px 10px', borderRadius:99, fontSize:11, fontWeight:600, cursor:'pointer', border:`1.5px solid ${sortBy===o.key?T.indigo[400]:T.slate[200]}`, background:sortBy===o.key?T.indigo[50]:'#fff', color:sortBy===o.key?T.indigo[600]:T.slate[500] }}>
          {o.label}{sortBy===o.key?(sortDir==='asc'?' ↑':' ↓'):''}
        </button>
      ))}
    </div>
  )
}
// ─── Dashboard ─────────────────────────────────────────────────────────────────
// YYYY-MM-DD in this computer's time zone (toISOString() is UTC, a day
// behind in India until 5:30 am).
const localDay = d => d.toLocaleDateString('en-CA')

function Dashboard({ apps, cols, darkMode }) {
  const houseFillLive = useHouseFill()
  const [activeTab, setActiveTab] = useState('overview')
  const bg   = darkMode ? T.slate[800] : '#fff'
  const bd   = darkMode ? T.slate[700] : T.slate[200]
  const tx   = darkMode ? T.slate[100] : T.slate[800]
  const today = localDay(new Date())

  const byStatus = s => apps.filter(a => a.status === s).length
  const total    = apps.length
  const enrolled = byStatus('Enrolled')
  const admitted = byStatus('Admitted')
  const revenue  = apps.filter(a => a.status === 'Enrolled')
                       .reduce((s, a) => s + getFlatFeeAmtSync(a.hostel_type, a.course), 0)

  const admitRate  = total > 0 ? Math.round((admitted + enrolled) / total * 100) : 0
  const enrollRate = (admitted + enrolled) > 0
    ? Math.round(enrolled / (admitted + enrolled) * 100) : 0

  const days      = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - 6 + i); return d
  })
  const dayCounts = days.map(d =>
    apps.filter(a => a.created_at && localDay(new Date(a.created_at)) === localDay(d)).length
  )

  const houseFill = (houseFillLive || []).map(h => ({ name: h.name, count: h.occupied, cap: h.capacity }))

  const weekAheadDate = new Date(); weekAheadDate.setDate(weekAheadDate.getDate() + 7)
  const weekAhead = localDay(weekAheadDate)
  const byFollowup = (x, y) => x.followupDate.localeCompare(y.followupDate)
  const overdue  = apps.filter(a => a.followupDate && a.followupDate < today).sort(byFollowup)
  const dueToday = apps.filter(a => a.followupDate === today)
  const upcoming = apps.filter(a => a.followupDate && a.followupDate > today && a.followupDate <= weekAhead).sort(byFollowup)

  const metric = (label, value, accent, sub) => (
    <div style={{ background: darkMode ? T.slate[700] : T.slate[50], borderRadius: 8, padding: '14px 16px' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: T.slate[400], textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color: accent || tx, lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: T.slate[400], marginTop: 4 }}>{sub}</div>}
    </div>
  )

  const funnelBar = (label, count, color) => {
    const pct = total > 0 ? Math.round(count / total * 100) : 0
    return (
      <div key={label} style={{ marginBottom: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 600, color: T.slate[500], marginBottom: 3 }}>
          <span>{label}</span><span>{count} ({pct}%)</span>
        </div>
        <div style={{ height: 7, borderRadius: 99, background: T.slate[100], overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${pct}%`, borderRadius: 99, background: color, transition: 'width .4s' }} />
        </div>
      </div>
    )
  }

  const tabs = ['Overview', 'Funnel', 'Hostel & House', 'Follow-ups']

  return (
    <div style={{ background: bg, border: `1px solid ${bd}`, borderRadius: 14, padding: '18px 20px', marginBottom: 16 }}>
      {/* Tab strip */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 18, background: T.slate[100], borderRadius: 9, padding: 3, width: 'fit-content', maxWidth:'100%', overflowX:'auto' }}>
        {tabs.map(t => (
          <button key={t} onClick={() => setActiveTab(t.toLowerCase().replace(/[^a-z]/g, ''))}
            style={{ padding: '5px 14px', borderRadius: 7, fontSize: 12, fontWeight: 700, border: 'none', cursor: 'pointer',
              background: activeTab === t.toLowerCase().replace(/[^a-z]/g,'') ? '#fff' : 'transparent',
              color: activeTab === t.toLowerCase().replace(/[^a-z]/g,'') ? T.slate[800] : T.slate[400],
              boxShadow: activeTab === t.toLowerCase().replace(/[^a-z]/g,'') ? '0 1px 4px rgba(0,0,0,.08)' : 'none' }}>
            {t}
          </button>
        ))}
      </div>

      {/* ── Overview ── */}
      {activeTab === 'overview' && <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))', gap: 10, marginBottom: 16 }}>
          {metric('Total', total, undefined, `₹${fmt(revenue)}/mo`)}
          {metric('Enrolled', enrolled, T.emerald[600])}
          {metric('Admitted', admitted, T.violet[600])}
          {metric('Under Review', byStatus('Under Review'), T.amber[600])}
          {metric('Rejected', byStatus('Rejected'), T.rose[600])}
          {metric('Waitlisted', byStatus('Waitlisted'), T.slate[400])}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(260px,100%),1fr))', gap: 12 }}>
          <div style={{ padding: 14, border: `1px solid ${bd}`, borderRadius: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: T.slate[400], textTransform: 'uppercase', marginBottom: 10 }}>By Course</div>
            {Object.keys(COURSE_STRUCTURE).map(c =>
              funnelBar(c, apps.filter(a => a.course === c).length, COURSE_STRUCTURE[c].color)
            )}
          </div>
          <div style={{ padding: 14, border: `1px solid ${bd}`, borderRadius: 10 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: T.slate[400], textTransform: 'uppercase', marginBottom: 10 }}>Daily (7 days)</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 80 }}>
              {dayCounts.map((v, i) => {
                const max = Math.max(...dayCounts, 1)
                return (
                  <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                    <div style={{ width: '100%', background: T.indigo[400], borderRadius: 3, height: `${(v / max) * 64}px`, minHeight: v > 0 ? 4 : 0, transition: 'height .4s' }} />
                    <span style={{ fontSize: 9, color: T.slate[300] }}>{days[i]?.toLocaleDateString('en-IN',{weekday:'short'})}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </>}

      {/* ── Funnel ── */}
      {activeTab === 'funnel' && <div style={{ padding: 4 }}>
        {[['Applied',byStatus('Applied'),T.indigo[500]],['Under Review',byStatus('Under Review'),T.amber[500]],['Admitted',admitted,T.violet[500]],['Enrolled',enrolled,T.emerald[500]],['Rejected',byStatus('Rejected'),T.rose[500]]].map(([l,v,c]) => funnelBar(l,v,c))}
        <div style={{ marginTop: 14, fontSize: 12, color: T.slate[500] }}>
          Admit rate: <strong style={{ color: T.violet[600] }}>{admitRate}%</strong> &nbsp;·&nbsp;
          Enroll rate: <strong style={{ color: T.emerald[600] }}>{enrollRate}%</strong>
        </div>
      </div>}

      {/* ── Hostel & House ── */}
      {activeTab === 'hostelhouse' && <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(200px,100%),1fr))', gap: 12, marginBottom: 14 }}>
          {HOSTEL_TYPES.map(h => {
            const count = apps.filter(a => a.hostel_type === h).length
            const rev   = apps.filter(a => a.status === 'Enrolled' && a.hostel_type === h).reduce((s, a) => s + getFlatFeeAmtSync(h, a.course), 0)
            const s = HOSTEL_STYLES[h]
            return (
              <div key={h} style={{ padding: 14, background: s.bg, border: `1px solid ${s.border}`, borderRadius: 10 }}>
                <div style={{ fontSize: 16, marginBottom: 4 }}>{s.icon} {h}</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: s.color }}>{count}</div>
                <div style={{ fontSize: 11, color: s.color, marginTop: 2 }}>₹{fmt(rev)}/mo revenue</div>
              </div>
            )
          })}
        </div>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.slate[400], textTransform: 'uppercase', marginBottom: 8 }}>House Fill Rate</div>
        {!houseFillLive && <div style={{ fontSize: 11, color: T.slate[400] }}>Loading live house capacity…</div>}
        {houseFill.map(({ name, count, cap }) => {
          const pct = Math.round(count / cap * 100)
          const col = pct >= 90 ? T.rose[500] : pct >= 70 ? T.amber[500] : T.emerald[500]
          return (
            <div key={name} style={{ marginBottom: 7 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 600, color: T.slate[500], marginBottom: 2 }}>
                <span>{name}</span><span style={{ color: col }}>{count}/{cap}</span>
              </div>
              <div style={{ height: 6, borderRadius: 99, background: T.slate[100], overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.min(pct, 100)}%`, background: col, borderRadius: 99 }} />
              </div>
            </div>
          )
        })}
      </>}

      {/* ── Follow-ups ── */}
      {activeTab === 'followups' && <>
        <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          {[[`${overdue.length} Overdue`, T.rose[600], T.rose[50]], [`${dueToday.length} Today`, T.amber[600], T.amber[50]], [`${upcoming.length} in 7 days`, T.sky[600], T.sky[50]]].map(([l, c, bg]) => (
            <span key={l} style={{ fontSize: 11, fontWeight: 700, padding: '4px 12px', borderRadius: 99, color: c, background: bg }}>{l}</span>
          ))}
        </div>
        {[['Overdue', overdue, T.rose[600]], ['Due Today', dueToday, T.amber[600]], ['Upcoming (7 days)', upcoming, T.sky[600]]].map(([heading, list, accent]) => (
          <div key={heading} style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: T.slate[400], textTransform: 'uppercase', letterSpacing: '.07em', marginBottom: 6 }}>{heading}</div>
            {list.length === 0
              ? <div style={{ fontSize: 12, color: T.slate[300] }}>None</div>
              : list.map(a => (
                <div key={a.id ?? a.gcc} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', background: T.slate[50], borderRadius: 7, marginBottom: 4, fontSize: 12 }}>
                  <span style={{ fontWeight: 700, flex: 1, color: tx }}>{a.name}</span>
                  <StatusBadge status={a.status} />
                  <span style={{ color: accent, fontWeight: 700 }}>{dateFmt(a.followupDate)}</span>
                </div>
              ))
            }
          </div>
        ))}
      </>}
    </div>
  )
}
// ─── Main Page ─────────────────────────────────────────────────────────────────
// ═════════════════════════════════════════════════════════════════════════════
// STUDENT LEDGER — connects Application (admissions) ↔ Student (students) ↔
// Fee History (adm_fee_collections / adm_flat_fees / adm_course_fees) in one
// searchable view, so staff can see one person's whole journey — applied,
// admitted, enrolled, every fee collected — without switching modules.
//
// Read-only: this view never writes anything. It reuses the exact fee source
// tables the Fees module's own "Student Ledger" screen reads from, so the
// numbers always agree between the two — no separate aggregate to drift out
// of sync. Revert/adjust actions still live in Fees.jsx; this is for staff
// working from the Admissions side who need the same picture without
// switching modules.
// ═════════════════════════════════════════════════════════════════════════════

// ═════════════════════════════════════════════════════════════════════════════
// KANBAN BOARD — applicants grouped into columns by status, so staff can see
// the whole pipeline at a glance and drag-free-click a status change instead
// of hunting through a flat list. Read/write via the same onAdmit/onEnroll/
// onDetail handlers the grid already uses — no separate data path.
// ═════════════════════════════════════════════════════════════════════════════

function KanbanBoard({ apps, cols, onAdmit, onEnroll, onOpenFee, onDetail, isMobile }) {
  const STATUSES = ['Applied','Under Review','Admitted','Enrolled','Waitlisted','Rejected']
  const byStatus = useMemo(() => {
    const g = {}
    STATUSES.forEach(s => g[s] = [])
    apps.forEach(a => { (g[a.status] ??= []).push(a) })
    return g
  }, [apps])

  return (
    <div style={{ display:'flex', gap:14, overflowX:'auto', paddingBottom:8, WebkitOverflowScrolling:'touch' }}>
      {STATUSES.map(status => {
        const meta = STAT_META[status] || { color:T.slate[500], bg:T.slate[100], icon:'◌' }
        const list = byStatus[status] || []
        return (
          <div key={status} style={{ minWidth: isMobile?260:300, width: isMobile?260:300, flexShrink:0, display:'flex', flexDirection:'column' }}>
            <div style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 12px', background:meta.bg, borderRadius:'12px 12px 0 0', borderBottom:`2px solid ${meta.color}` }}>
              <span style={{ fontSize:13 }}>{meta.icon}</span>
              <span style={{ fontSize:12, fontWeight:800, color:meta.color, flex:1 }}>{status}</span>
              <span style={{ fontSize:11, fontWeight:700, color:meta.color, background:'#fff', padding:'1px 8px', borderRadius:999 }}>{list.length}</span>
            </div>
            <div style={{ background:N.bg2, borderRadius:'0 0 12px 12px', padding:8, display:'flex', flexDirection:'column', gap:8, minHeight:120, maxHeight:'calc(100vh - 340px)', overflowY:'auto' }}>
              {list.length === 0 && (
                <div style={{ textAlign:'center', padding:'20px 8px', fontSize:11, color:N.muted }}>Nothing here</div>
              )}
              {list.map(a => {
                const admPaid = cols.some(c => String(parseInt(c.adm_app_id))===String(parseInt(a.gcc)) && c.fee_type==='admission' && !c.reverted)
                return (
                  <div key={a.id} onClick={()=>onDetail(a)}
                    style={{ background:N.bg, borderRadius:10, padding:'10px 12px', boxShadow:N.shadow('sm'), cursor:'pointer', transition:'box-shadow .15s' }}
                    onMouseEnter={e=>e.currentTarget.style.boxShadow=N.shadow('md')}
                    onMouseLeave={e=>e.currentTarget.style.boxShadow=N.shadow('sm')}>
                    <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
                      <Avatar name={a.name} size={28} photoUrl={a.photoUrl} altUrl={a.studentPhotoUrl} />
                      <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontSize:12, fontWeight:700, color:T.slate[900], whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{a.name}</div>
                        <div style={{ fontSize:10, color:T.slate[400] }}>GCC-{a.gcc} · {a.course}{a.subtype?` · ${a.subtype}`:''}</div>
                      </div>
                    </div>
                    {(status==='Applied' || status==='Under Review') && (
                      <button onClick={e=>{e.stopPropagation();onAdmit(a.id)}}
                        style={{ width:'100%', padding:'5px', borderRadius:6, background:T.violet[600], color:'#fff', border:'none', fontSize:10, fontWeight:700, cursor:'pointer' }}>
                        Admit
                      </button>
                    )}
                    {status==='Admitted' && !admPaid && (
                      <button onClick={e=>{e.stopPropagation();onOpenFee(a)}}
                        style={{ width:'100%', padding:'5px', borderRadius:6, background:T.amber[500], color:'#fff', border:'none', fontSize:10, fontWeight:700, cursor:'pointer' }}>
                        Collect Fee
                      </button>
                    )}
                    {status==='Admitted' && admPaid && (
                      <button onClick={e=>{e.stopPropagation();onEnroll(a.id)}}
                        style={{ width:'100%', padding:'5px', borderRadius:6, background:T.emerald[600], color:'#fff', border:'none', fontSize:10, fontWeight:700, cursor:'pointer' }}>
                        Enroll →
                      </button>
                    )}
                    {status==='Enrolled' && (
                      <div style={{ textAlign:'center', fontSize:10, color:T.emerald[600], fontWeight:700 }}>✓ Enrolled</div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ═════════════════════════════════════════════════════════════════════════════
// GALLERY GRID — photo-forward profile cards. Bigger avatar/photo, minimal
// text, meant for quickly scanning faces (e.g. verifying a batch at a glance)
// rather than reading data-dense fields. Same underlying handlers as AppCard.
// ═════════════════════════════════════════════════════════════════════════════

function GalleryCard({ a, onDetail, onSelect, selected }) {
  const meta = STAT_META[a.status] || { color:T.slate[500], bg:T.slate[100], icon:'◌' }
  return (
    <div onClick={()=>onDetail(a)}
      style={{ background:N.bg, borderRadius:18, overflow:'hidden', boxShadow: selected?N.inset('md'):N.shadow('lg'), cursor:'pointer', transition:'box-shadow .2s, transform .2s', textAlign:'center' }}
      onMouseEnter={e=>{ e.currentTarget.style.boxShadow=N.shadow('lg'); e.currentTarget.style.transform='translateY(-3px)' }}
      onMouseLeave={e=>{ e.currentTarget.style.boxShadow=selected?N.inset('md'):N.shadow('lg'); e.currentTarget.style.transform='translateY(0)' }}>
      <div style={{ position:'relative', paddingTop:'100%', background:`linear-gradient(135deg,${meta.color}15,${meta.color}05)` }}>
        <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center' }}>
          <Avatar name={a.name} size={72} photoUrl={a.photoUrl} altUrl={a.studentPhotoUrl} />
        </div>
        <input type="checkbox" checked={!!selected} onChange={e=>{e.stopPropagation();onSelect(a.id)}} onClick={e=>e.stopPropagation()}
          style={{ position:'absolute', top:8, left:8, cursor:'pointer' }} />
        <span style={{ position:'absolute', top:8, right:8, fontSize:14 }}>{meta.icon}</span>
      </div>
      <div style={{ padding:'10px 10px 12px' }}>
        <div style={{ fontSize:13, fontWeight:800, color:T.slate[900], whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{a.name}</div>
        <div style={{ fontSize:10, color:T.slate[400], marginTop:2 }}>GCC-{a.gcc}</div>
        <div style={{ fontSize:10, color:T.slate[500], marginTop:2 }}>{a.course}{a.subtype?` · ${a.subtype}`:''}</div>
        <div style={{ marginTop:6 }}><StatusBadge status={a.status} /></div>
      </div>
    </div>
  )
}

function GalleryGrid({ apps, onDetail, onSelect, selectedIds, isMobile, isTablet }) {
  return (
    <div style={{ display:'grid', gridTemplateColumns:isMobile?'repeat(2,1fr)':isTablet?'repeat(4,1fr)':'repeat(auto-fill,minmax(160px,1fr))', gap:isMobile?10:14 }}>
      {apps.map(a => (
        <GalleryCard key={a.id} a={a} onDetail={onDetail} onSelect={onSelect} selected={selectedIds.has(a.id)} />
      ))}
    </div>
  )
}


// ═════════════════════════════════════════════════════════════════════════════
// SESSION MANAGER — list, create, lock/unlock, and set the active
// admission_sessions row. Only ONE session may be is_active=true at a time
// (confirmed invariant on the live data), so "Set Active" always deactivates
// whichever other session currently holds it, in the same transaction-like
// sequence (deactivate old, then activate new) so there's never a moment
// with zero or two active sessions from a normal click.
// ═════════════════════════════════════════════════════════════════════════════

function SessionManager({ onChanged, darkMode, apps = [] }) {
  // Seats used per session, from the applications themselves (the seat total alone never showed how full a session was).
  const usage = useMemo(() => {
    const m = {}
    for (const a of apps) { const k = a.session || '—'; const u = m[k] || (m[k] = { total: 0, filled: 0 }); u.total++; if (a.status === 'Admitted' || a.status === 'Enrolled') u.filled++ }
    return m
  }, [apps])
  const [sessions, setSessions] = useState([])
  const [loading, setLoading]   = useState(true)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName]   = useState('')
  const [newLabel, setNewLabel] = useState('')
  const [newStart, setNewStart] = useState('')
  const [newEnd, setNewEnd]     = useState('')
  const [newSeats, setNewSeats] = useState('')
  const [busyId, setBusyId]     = useState(null)
  const [err, setErr]           = useState('')

  const tx = darkMode ? '#F5F5F7' : N.text

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.from('admission_sessions').select('*').order('session_name', { ascending:false })
    if (!error) setSessions(data || [])
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const validateSessionName = (name) => /^\d{4}-\d{4}$/.test(name.trim())

  const handleCreate = async () => {
    setErr('')
    const name = newName.trim()
    if (!validateSessionName(name)) { setErr('Session name must be in the form YYYY-YYYY, e.g. 2027-2028'); return }
    if (sessions.some(s => sameSession(s.session_name, name))) { setErr(`Session "${name}" already exists`); return }
    setBusyId('new')
    const { error } = await supabase.from('admission_sessions').insert({
      session_name: name,
      label: newLabel.trim() || null,
      start_date: newStart || null,
      end_date: newEnd || null,
      total_seats: newSeats ? parseInt(newSeats) : null,
      is_active: false,
      is_locked: false,
    })
    setBusyId(null)
    if (error) { setErr('Create failed: ' + error.message); return }
    setNewName(''); setNewLabel(''); setNewStart(''); setNewEnd(''); setNewSeats('')
    setCreating(false)
    await load()
    onChanged?.()
  }

  const handleSetActive = async (session) => {
    if (session.is_active) return
    if (!confirm(`Make "${session.session_name}" the active session? This affects the whole app, not just Admissions.`)) return
    setBusyId(session.id)
    // Switch the current session off, then the chosen one on (in that
    // order, in case the database allows only one active session). If the
    // second step fails, the old session is switched back on, so the app is
    // never left with no active session.
    const currentActive = sessions.find(s => s.is_active)
    if (currentActive && currentActive.id !== session.id) {
      const { error: deactErr } = await supabase.from('admission_sessions').update({ is_active: false }).eq('id', currentActive.id)
      if (deactErr) { setBusyId(null); setErr('Failed to deactivate current session: ' + deactErr.message); return }
    }
    const { error: actErr } = await supabase.from('admission_sessions').update({ is_active: true }).eq('id', session.id)
    if (actErr) {
      if (currentActive && currentActive.id !== session.id)
        await supabase.from('admission_sessions').update({ is_active: true }).eq('id', currentActive.id)
      setBusyId(null); setErr('Failed to activate session: ' + actErr.message); await load(); return
    }
    setBusyId(null)
    await load()
    onChanged?.()
  }

  const handleToggleLock = async (session) => {
    setBusyId(session.id)
    const { error } = await supabase.from('admission_sessions').update({ is_locked: !session.is_locked }).eq('id', session.id)
    setBusyId(null)
    if (error) { setErr('Failed to update lock: ' + error.message); return }
    await load()
    onChanged?.()
  }

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      <div style={{ background:N.bg, borderRadius:16, boxShadow:N.shadow('md'), padding:16 }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:creating?14:0 }}>
          <div style={{ fontSize:12, fontWeight:700, color:N.muted2, textTransform:'uppercase', letterSpacing:'.05em' }}>
            📅 Session Management
          </div>
          <button onClick={()=>{ setCreating(v=>!v); setErr('') }}
            style={{ padding:'7px 14px', borderRadius:8, border:'none', background: creating?T.slate[100]:N.indigo, color: creating?T.slate[600]:'#fff', fontSize:12, fontWeight:700, cursor:'pointer' }}>
            {creating ? 'Cancel' : '+ New Session'}
          </button>
        </div>

        {creating && (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))', gap:10, marginTop:4 }}>
            <div>
              <label style={{ fontSize:11, fontWeight:600, color:N.muted, display:'block', marginBottom:4 }}>Session Name *</label>
              <input value={newName} onChange={e=>setNewName(e.target.value)} placeholder="e.g. 2027-2028"
                style={{ width:'100%', padding:'8px 10px', borderRadius:8, border:`1px solid ${N.border}`, fontSize:13 }} />
            </div>
            <div>
              <label style={{ fontSize:11, fontWeight:600, color:N.muted, display:'block', marginBottom:4 }}>Label</label>
              <input value={newLabel} onChange={e=>setNewLabel(e.target.value)} placeholder="Academic Year 2027-28"
                style={{ width:'100%', padding:'8px 10px', borderRadius:8, border:`1px solid ${N.border}`, fontSize:13 }} />
            </div>
            <div>
              <label style={{ fontSize:11, fontWeight:600, color:N.muted, display:'block', marginBottom:4 }}>Start Date</label>
              <input type="date" value={newStart} onChange={e=>setNewStart(e.target.value)}
                style={{ width:'100%', padding:'8px 10px', borderRadius:8, border:`1px solid ${N.border}`, fontSize:13 }} />
            </div>
            <div>
              <label style={{ fontSize:11, fontWeight:600, color:N.muted, display:'block', marginBottom:4 }}>End Date</label>
              <input type="date" value={newEnd} onChange={e=>setNewEnd(e.target.value)}
                style={{ width:'100%', padding:'8px 10px', borderRadius:8, border:`1px solid ${N.border}`, fontSize:13 }} />
            </div>
            <div>
              <label style={{ fontSize:11, fontWeight:600, color:N.muted, display:'block', marginBottom:4 }}>Total Seats</label>
              <input type="number" value={newSeats} onChange={e=>setNewSeats(e.target.value)} placeholder="Optional"
                style={{ width:'100%', padding:'8px 10px', borderRadius:8, border:`1px solid ${N.border}`, fontSize:13 }} />
            </div>
            <div style={{ display:'flex', alignItems:'flex-end' }}>
              <button onClick={handleCreate} disabled={busyId==='new'}
                style={{ width:'100%', padding:'9px', borderRadius:8, border:'none', background:T.emerald[600], color:'#fff', fontSize:12, fontWeight:700, cursor:busyId==='new'?'not-allowed':'pointer', opacity:busyId==='new'?.7:1 }}>
                {busyId==='new' ? 'Creating…' : 'Create Session'}
              </button>
            </div>
          </div>
        )}
        {err && <div style={{ marginTop:10, fontSize:12, color:T.rose[600], fontWeight:600 }}>⚠ {err}</div>}
      </div>

      <div style={{ background:N.bg, borderRadius:16, boxShadow:N.shadow('md'), overflow:'hidden' }}>
        {loading ? (
          <div style={{ padding:40, textAlign:'center', color:N.muted, fontSize:13 }}>Loading sessions…</div>
        ) : sessions.length === 0 ? (
          <div style={{ padding:40, textAlign:'center', color:N.muted, fontSize:13 }}>No sessions yet — create one above.</div>
        ) : (
          <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
            <thead>
              <tr style={{ background:N.bg2 }}>
                {['Session','Label','Dates','Applications','Seats filled','Status','Actions'].map(h => (
                  <th key={h} style={{ padding:'10px 14px', textAlign:'left', fontWeight:700, color:N.muted2, fontSize:11, textTransform:'uppercase', letterSpacing:'.04em' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sessions.map(s => (
                <tr key={s.id} style={{ borderBottom:`1px solid ${N.border}` }}>
                  <td style={{ padding:'12px 14px', fontWeight:700, color:tx }}>{s.session_name}</td>
                  <td style={{ padding:'12px 14px', color:N.muted }}>{s.label || '—'}</td>
                  <td style={{ padding:'12px 14px', color:N.muted, fontSize:12 }}>
                    {s.start_date || s.end_date ? `${s.start_date||'?'} → ${s.end_date||'?'}` : '—'}
                  </td>
                  <td style={{ padding:'12px 14px', color:N.muted }}>{usage[s.session_name]?.total ?? 0}</td>
                  <td style={{ padding:'12px 14px', color:N.muted }}>
                    {(() => {
                      const f = usage[s.session_name]?.filled ?? 0
                      const over = s.total_seats != null && f > s.total_seats
                      return <span style={{ fontWeight:700, color: over ? T.rose[600] : N.muted }}>{f}{s.total_seats != null ? ` / ${s.total_seats}` : ''}{over ? ' — over' : ''}</span>
                    })()}
                  </td>
                  <td style={{ padding:'12px 14px' }}>
                    <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                      {s.is_active && (
                        <span style={{ fontSize:10.5, fontWeight:700, color:T.emerald[700], background:T.emerald[50], padding:'3px 10px', borderRadius:99 }}>● ACTIVE</span>
                      )}
                      {s.is_locked && (
                        <span style={{ fontSize:10.5, fontWeight:700, color:T.rose[700], background:T.rose[50], padding:'3px 10px', borderRadius:99 }}>🔒 LOCKED</span>
                      )}
                      {!s.is_active && !s.is_locked && (
                        <span style={{ fontSize:10.5, color:N.muted }}>—</span>
                      )}
                    </div>
                  </td>
                  <td style={{ padding:'12px 14px' }}>
                    <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                      <button onClick={()=>handleSetActive(s)} disabled={s.is_active || busyId===s.id}
                        style={{ padding:'5px 11px', borderRadius:7, border:'none', fontSize:11, fontWeight:700, cursor:(s.is_active||busyId===s.id)?'not-allowed':'pointer',
                          background: s.is_active ? T.slate[100] : T.indigo[50], color: s.is_active ? T.slate[400] : T.indigo[700], opacity: busyId===s.id?.6:1 }}>
                        {s.is_active ? 'Active' : 'Set Active'}
                      </button>
                      <button onClick={()=>handleToggleLock(s)} disabled={busyId===s.id}
                        style={{ padding:'5px 11px', borderRadius:7, border:'none', fontSize:11, fontWeight:700, cursor:'pointer',
                          background: s.is_locked ? T.emerald[50] : T.rose[50], color: s.is_locked ? T.emerald[700] : T.rose[700], opacity: busyId===s.id?.6:1 }}>
                        {s.is_locked ? '🔓 Unlock' : '🔒 Lock'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}


function StudentLedgerView({ apps, darkMode }) {
  const [query,      setQuery]      = useState('')
  const [selectedGcc,setSelectedGcc]= useState(null)
  const [student,    setStudent]    = useState(null)
  const [feeRows,    setFeeRows]    = useState(null) // null = not loaded yet
  const [loadingFee, setLoadingFee] = useState(false)

  const tx = darkMode ? '#F5F5F7' : N.text

  // Application list filtered by search — this is the same `apps` data the
  // main list view already has loaded, so no extra admissions fetch needed.
  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return apps
      .filter(a => (a.name||'').toLowerCase().includes(q) || String(a.gcc||'').includes(q))
      .slice(0, 20)
  }, [apps, query])

  const selectedApp = useMemo(
    () => apps.find(a => String(a.gcc) === String(selectedGcc)) || null,
    [apps, selectedGcc]
  )

  // Load the connected student row + full fee history whenever selection changes.
  useEffect(() => {
    if (!selectedGcc) { setStudent(null); setFeeRows(null); return }
    let cancelled = false
    setLoadingFee(true)
    ;(async () => {
      const gccInt = parseInt(selectedGcc)

      const [{ data: stu }, admRes, flatRes, crsfRes] = await Promise.all([
        supabase.from('students').select('*').eq('gcc_no', String(gccInt)).maybeSingle(),
        supabase.from('adm_fee_collections').select('*').eq('adm_app_id', String(gccInt)).eq('reverted', false),
        supabase.from('adm_flat_fees').select('*').eq('adm_app_id', String(gccInt)).eq('paid', true).eq('reverted', false),
        supabase.from('adm_course_fees').select('*').eq('adm_app_id', String(gccInt)).eq('reverted', false),
      ])
      if (cancelled) return

      const rows = [
        ...(admRes.data||[]).map(r => ({
          type: r.fee_type === 'admission' ? 'Admission Fee' : r.fee_type === 'advance' ? 'Advance' : 'Admission Fee',
          label: r.description || r.fee_type, amount: Number(r.amount_paid)||0,
          date: r.pay_date, mode: r.pay_mode, ref: r.receipt_no, by: r.collected_by || '—',
        })),
        ...(flatRes.data||[]).map(r => ({
          type: 'Flat Fee', label: `${r.month} ${r.year}`, amount: Number(r.amount)||0,
          date: r.pay_date, mode: r.pay_mode, ref: r.receipt_no, by: '—',
        })),
        ...(crsfRes.data||[]).map(r => ({
          type: 'Course Fee', label: `${r.course||''}${r.subtype?' '+r.subtype:''} — ${r.for_month}`, amount: Number(r.amount_paid)||0,
          date: r.pay_date, mode: r.pay_mode, ref: r.receipt_no, by: '—',
        })),
      ].sort((a,b) => (b.date||'').localeCompare(a.date||''))

      setStudent(stu || null)
      setFeeRows(rows)
      setLoadingFee(false)
    })()
    return () => { cancelled = true }
  }, [selectedGcc])

  const totalPaid = useMemo(() => (feeRows||[]).reduce((s,r) => s + r.amount, 0), [feeRows])

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {/* ── Search ── */}
      <div style={{ background:N.bg, borderRadius:16, boxShadow:N.shadow('md'), padding:16 }}>
        <div style={{ fontSize:12, fontWeight:700, color:N.muted2, marginBottom:8, textTransform:'uppercase', letterSpacing:'.05em' }}>
          🔗 Student Ledger — search by name or GCC No.
        </div>
        <input
          value={query}
          onChange={e => { setQuery(e.target.value); setSelectedGcc(null) }}
          placeholder="Type a student name or GCC number…"
          style={{ width:'100%', padding:'10px 14px', borderRadius:10, border:`1px solid ${N.border}`, fontSize:14, outline:'none' }}
        />
        {results.length > 0 && !selectedGcc && (
          <div style={{ marginTop:10, display:'flex', flexDirection:'column', gap:4, maxHeight:280, overflowY:'auto' }}>
            {results.map(a => (
              <div key={a.id} onClick={() => setSelectedGcc(a.gcc)}
                style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'10px 12px', borderRadius:8, cursor:'pointer', background:N.bg2 }}
                onMouseEnter={e=>e.currentTarget.style.background=T.slate[100]}
                onMouseLeave={e=>e.currentTarget.style.background=N.bg2}>
                <div>
                  <div style={{ fontSize:13, fontWeight:700, color:tx }}>{a.name}</div>
                  <div style={{ fontSize:11, color:N.muted }}>GCC-{a.gcc} · {a.course}{a.subtype?` · ${a.subtype}`:''} · {a.hostel_type}</div>
                </div>
                <span style={{ fontSize:11, fontWeight:700, padding:'2px 9px', borderRadius:999,
                  color: a.status==='Enrolled'?T.emerald[700]:a.status==='Admitted'?T.violet[700]:T.slate[500],
                  background: a.status==='Enrolled'?T.emerald[50]:a.status==='Admitted'?T.violet[50]:T.slate[50] }}>
                  {a.status}
                </span>
              </div>
            ))}
          </div>
        )}
        {query.trim() && results.length === 0 && !selectedGcc && (
          <div style={{ marginTop:10, fontSize:13, color:N.muted, textAlign:'center', padding:12 }}>No matching applications found.</div>
        )}
      </div>

      {/* ── Selected student's connected ledger ── */}
      {selectedApp && (
        <div style={{ background:N.bg, borderRadius:16, boxShadow:N.shadow('md'), overflow:'hidden' }}>
          <div style={{ padding:20, background:'linear-gradient(135deg,#1D1D1F 0%,#2C2C2E 50%,#1D1D1F 100%)', color:'#fff' }}>
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12, flexWrap:'wrap' }}>
              <div>
                <div style={{ fontSize:18, fontWeight:800 }}>{selectedApp.name}</div>
                <div style={{ fontSize:12, color:'rgba(255,255,255,.7)', marginTop:2 }}>
                  GCC-{selectedApp.gcc} · {(student?.course || selectedApp.course) || '—'}{(student ? student.batch : selectedApp.subtype) ? ` · ${student ? student.batch : selectedApp.subtype}` : ''} · {student?.hostel_type || selectedApp.hostel_type}{student?.house ? ` · ${student.house}` : ''}
                </div>
                {student && <div style={{ fontSize:11, color:'rgba(255,255,255,.55)', marginTop:2 }}>Showing the live student record{student.status && student.status !== 'Active' ? ` · status: ${student.status}` : ''}</div>}
              </div>
              <div style={{ textAlign:'right' }}>
                <div style={{ fontSize:22, fontWeight:800, fontFamily:"'Courier New',monospace" }}>₹{totalPaid.toLocaleString('en-IN')}</div>
                <div style={{ fontSize:10, color:'rgba(255,255,255,.6)', textTransform:'uppercase', letterSpacing:'.05em' }}>Total paid</div>
              </div>
            </div>
            <button onClick={() => { setSelectedGcc(null); setQuery('') }}
              style={{ marginTop:12, fontSize:11, fontWeight:700, color:'rgba(255,255,255,.8)', background:'rgba(255,255,255,.12)', border:'none', borderRadius:6, padding:'4px 10px', cursor:'pointer' }}>
              ← Back to search
            </button>
          </div>

          {/* Application → Student status trail */}
          <div style={{ display:'flex', gap:0, borderBottom:`1px solid ${N.border}` }}>
            {[
              { label:'Application', done:true, sub: selectedApp.status },
              { label:'Admitted',    done: ['Admitted','Enrolled'].includes(selectedApp.status) },
              { label:'Enrolled',    done: selectedApp.status==='Enrolled' },
              { label:'Student Record', done: !!student, sub: student ? `since ${student.admission_date || 'date not set'}` : 'not yet created' },
            ].map((step,i) => (
              <div key={i} style={{ flex:1, padding:'12px 14px', textAlign:'center', borderRight: i<3?`1px solid ${N.border}`:'none' }}>
                <div style={{ fontSize:16, marginBottom:2 }}>{step.done ? '✅' : '⬜'}</div>
                <div style={{ fontSize:11, fontWeight:700, color: step.done?T.emerald[700]:N.muted }}>{step.label}</div>
                {step.sub && <div style={{ fontSize:10, color:N.muted, marginTop:2 }}>{step.sub}</div>}
              </div>
            ))}
          </div>

          {/* Fee history */}
          <div style={{ padding:16 }}>
            <div style={{ fontSize:12, fontWeight:700, color:N.muted2, marginBottom:10, textTransform:'uppercase', letterSpacing:'.05em' }}>
              Fee History
            </div>
            {loadingFee ? (
              <div style={{ textAlign:'center', padding:24, color:N.muted, fontSize:13 }}>Loading…</div>
            ) : !feeRows || feeRows.length === 0 ? (
              <div style={{ textAlign:'center', padding:24, color:N.muted, fontSize:13 }}>No fees recorded yet for this student.</div>
            ) : (
              <div style={{ overflowX:'auto' }}>
                <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                  <thead>
                    <tr style={{ background:N.bg2 }}>
                      {['Type','Description','Amount','Date','Mode','Ref','By'].map(h => (
                        <th key={h} style={{ padding:'8px 10px', textAlign:'left', fontWeight:700, color:N.muted2, fontSize:10, textTransform:'uppercase', letterSpacing:'.04em' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {feeRows.map((r,i) => (
                      <tr key={i} style={{ borderBottom:`1px solid ${N.border}` }}>
                        <td style={{ padding:'8px 10px' }}>
                          <span style={{ fontSize:10, fontWeight:700, padding:'2px 8px', borderRadius:999,
                            color: r.type==='Flat Fee'?T.teal[700]:r.type==='Course Fee'?T.violet[700]:T.indigo[600],
                            background: r.type==='Flat Fee'?T.teal[50]:r.type==='Course Fee'?T.violet[50]:T.indigo[50] }}>
                            {r.type}
                          </span>
                        </td>
                        <td style={{ padding:'8px 10px', color:tx }}>{r.label}</td>
                        <td style={{ padding:'8px 10px', fontWeight:700, color:T.emerald[700] }}>₹{r.amount.toLocaleString('en-IN')}</td>
                        <td style={{ padding:'8px 10px', color:N.muted }}>{r.date || '—'}</td>
                        <td style={{ padding:'8px 10px', color:N.muted }}>{r.mode || '—'}</td>
                        <td style={{ padding:'8px 10px', color:N.muted, fontSize:11 }}>{r.ref || '—'}</td>
                        <td style={{ padding:'8px 10px', color:N.muted }}>{r.by}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}


export default function Admissions({ onNavigate } = {}) {
  useLiveCourseBatches(COURSE_STRUCTURE)   // batches created in Courses
  const isMobile = useMobile()
  const isTablet = useTablet()
  const [moduleView,     setModuleView]    = useState('newApplication') // 'newApplication' | 'applications' | 'ledger'
  const [apps,           setApps]          = useState([])
  const [cols,           setCols]          = useState([])
  const [loading,        setLoading]       = useState(true)
  const [search,         setSearch]        = useState('')
  const [filterStatus,   setFilter]        = useState('All')
  const [filterSession,  setSession]       = useState('All')
  const [filterCourse,   setCourse]        = useState('All')
  const [filterSubtype,  setSubtype]       = useState('All')
  const [filterHostel,   setHostel]        = useState('All')
  const [filterHouse,    setFilterHouse]   = useState('All')
  const [filterLink,     setFilterLink]    = useState('All')
  const [showMoreFilters, setShowMoreFilters] = useState(false)
  const [filterPhoto, setFilterPhoto] = useState('All')
  const [lockerFor, setLockerFor] = useState(null)   // { student, app }
  const [justEnrolled, setJustEnrolled] = useState(null)   // application just enrolled → offer the admission form (+ the new parent PIN, shown once)
  const [concRows, setConcRows] = useState([])               // active rows of the Fee Concession Register
  const [proTheme, setProThemeState] = useState(() => { try { const t = localStorage.getItem('gnsi_adm_theme'); return THEMES[t] ? t : 'clinical' } catch { return 'clinical' } })
  const toggleProTheme = () => setProThemeState(t => { const n = THEME_ORDER[(THEME_ORDER.indexOf(t) + 1) % THEME_ORDER.length]; try { localStorage.setItem('gnsi_adm_theme', n) } catch { /* storage blocked */ } return n })
  const [showInsights,   setShowInsights]  = useState(false)   // the status/course/follow-up overview, collapsed so the registry comes first
  const [rawAdm, setRawAdm] = useState([])
  const [stuRows, setStuRows] = useState([])
  const [advFilters,     setAdvFilters]    = useState({})
  const [sortBy,         setSortBy]        = useState('gcc')
  const [sortDir,        setSortDir]       = useState('desc')
  const [formOpen,       setFormOpen]      = useState(false)
  const [editing,        setEditing]       = useState(null)
  const [feePanel,       setFeePanel]      = useState(null)
  const [toast,          setToast]         = useState(null)
  const [selectedIds,    setSelectedIds]   = useState(new Set())
  // Deletes wait 5 s so they can be undone. Closing the tab inside that window would silently cancel them
  // (the rows come back), so warn instead while any are pending.
  const pendingDeletes = useRef(0)
  useEffect(() => {
    const warn = e => { if (pendingDeletes.current > 0) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  const [showAnalytics,  setShowAnalytics] = useState(false)
  const [showReports,    setShowReports]   = useState(false)
  const [showAdvSearch,  setShowAdvSearch] = useState(false)
  const [detailApp,      setDetailApp]     = useState(null)
  const [quickEditApp,   setQuickEditApp]  = useState(null)
  const [waBlastApps,    setWABlastApps]   = useState(null)
  const [showCSVImport,  setShowCSVImport] = useState(false)
  const [tableMode,      setTableMode]     = useState(false)
  const [layoutMode,     setLayoutMode]    = useState('gallery') // 'card' | 'table' | 'kanban' | 'gallery'
  // ✦ View toggle is now mandatory before opening any detail view — the
  // person must actively click a layout button at least once (even if it's
  // the same mode the page happened to load in) before "View" on any card/
  // row/kanban item is allowed to open. viewChosen starts false regardless
  // of layoutMode's default, and flips true only on an explicit click of
  // one of the four view buttons below — never set true implicitly.
  const [viewChosen,     setViewChosen]    = useState(false)
  const chooseLayout = (mode) => { setLayoutMode(mode); setViewChosen(true) }
  const openDetail = (a) => {
    if (!viewChosen) { alert('Pick a view (Card / Table / Kanban / Gallery) above before opening a record.'); return }
    setDetailApp(a)
  }
  useEffect(() => { setTableMode(layoutMode === 'table') }, [layoutMode])
  const [darkMode,       setDarkMode]      = useState(false)
  const [showPresets,    setShowPresets]   = useState(false)
  const searchRef = useRef(null)

  const { session: activeSession } = useActiveSession()
  const { housemastersByHouse } = useActiveHousemasters()
  const { presets, save: savePreset, remove: removePreset } = useFilterPresets()
  const userRole = useUserRole()

  const showToast = (msg, color, undoFn) => {
    setToast({ msg, color, undoFn })
    setTimeout(() => setToast(null), 4000)
  }

  useEffect(() => {
    document.body.style.background = darkMode ? T.slate[900] : PAGE_BG
    return () => { document.body.style.background = '' }
  }, [darkMode])

  // One-time cross-module drift check — see checkSyncFieldDrift's own
  // comment above for what this catches and why it's non-blocking.
  useEffect(() => {
    checkSyncFieldDrift('Admissions', ADM_STUDENT_SYNC_FIELDS, ([admCol, stuCol]) => [stuCol, admCol])
  }, [])

  useKeyboardShortcuts({
    onNew:        () => { setEditing(null); setFormOpen(true) },
    onSearch:     () => searchRef.current?.focus(),
    onEscape:     () => { setFormOpen(false); setEditing(null); setDetailApp(null); setQuickEditApp(null); setShowAdvSearch(false) },
    onToggleView: () => setLayoutMode(m => {
      const order = ['card','table','kanban','gallery']
      const next = order[(order.indexOf(m) + 1) % order.length]
      setViewChosen(true)
      return next
    }),
    onToggleDark: () => setDarkMode(v => !v),
  })

  const loadAll = useCallback(async () => {
    setLoading(true)
    const [admRows, colsRows, stuData] = await Promise.all([
      fetchAllRows('admissions', { orderCol: 'gcc_no', ascending: false }),
      fetchAllRows('adm_fee_collections', { orderCol: 'created_at', ascending: false }),
      fetchAllRows('students', { select: 'id, gcc_no, name, dob, gender, blood_group, course, batch, class_name, house, hostel_type, session, father_name, mother_name, phone, parent_phone, address, prev_school, status, deleted_at, photo_url, photo_path, admission_date' }),
    ])
    // The Students module keeps photos in private storage (photo_path) or as a link (photo_url); show whichever the
    // linked student has when the application has none. Viewing links are temporary and are never saved.
    const photoByGcc = new Map(), permanent = new Set()
    const stored = []
    for (const s of stuData) {
      const g = String(parseInt(s.gcc_no) || '')
      if (!g || s.deleted_at) continue
      if (s.photo_url) { photoByGcc.set(g, s.photo_url); permanent.add(g) }
      else if (s.photo_path) stored.push([g, s.photo_path])
    }
    for (let i = 0; i < stored.length; i += 200) {
      try {
        const part = stored.slice(i, i + 200)
        const { data } = await supabase.storage.from('gnsi').createSignedUrls(part.map(x => x[1]), 86400)
        const byPath = new Map((data || []).filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]))
        for (const [g, path] of part) if (byPath.get(path)) photoByGcc.set(g, byPath.get(path))
      } catch { /* photos are a nicety; the list still loads */ }
    }
    try {
      const { data: reg, error: regErr } = await supabase.from('fee_concession_register').select('gcc, kind, basis, value, status').eq('status', 'active').limit(5000)
      setConcRows(regErr ? [] : (reg || []))
    } catch { setConcRows([]) }   // register table not created yet → treated as empty
    setRawAdm(admRows)
    setApps(admRows.map(mapFromDB).map(a => ({ ...a, studentPhotoUrl: photoByGcc.get(String(parseInt(a.gcc) || '')) || '', studentPhotoSaved: permanent.has(String(parseInt(a.gcc) || '')) })))
    setStuRows(stuData)
    setCols(colsRows)
    setLoading(false)
  }, [])

  useEffect(() => { loadAll() }, [loadAll])

  // Hand-off from another module ("View admission" in a student's profile) → open that application's detail.
  const admHandoff = useRef(takeAdmissionsHandoff())
  useEffect(() => {
    const h = admHandoff.current
    if (!h || !apps.length) return
    admHandoff.current = null
    const hit = apps.find(x => String(parseInt(x.gcc)) === String(parseInt(h.gcc)))
    if (hit) { setViewChosen?.(true); setDetailApp(hit) } else showToast(`No admission record for GCC ${h.gcc}`, T.amber[600])
  }, [apps]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Live cross-module sync — subscribe to Postgres changes on students
  // and admissions so this view refreshes automatically when the OTHER
  // module (or another admin's tab) writes to either table, instead of
  // requiring a manual refresh to see, e.g., a student's status changed in
  // Students.jsx. Requires Realtime enabled for these two tables in the
  // Supabase dashboard (Database → Replication) — this subscribes but
  // can't turn Realtime on itself. Debounced so a burst of rapid writes
  // (e.g. a bulk operation touching 50 rows) triggers one reload, not 50.
  useEffect(() => {
    let debounceTimer = null
    const debouncedReload = () => {
      clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => loadAll(), 600)
    }
    const channel = supabase
      .channel('gnsi_admissions_live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'admissions' }, debouncedReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'students' }, debouncedReload)
      .subscribe()
    return () => { clearTimeout(debounceTimer); supabase.removeChannel(channel) }
  }, [loadAll])

  useEffect(() => {
    try {
      const draft = localStorage.getItem(DRAFT_KEY)
      if (draft && !editing) {
        const parsed = JSON.parse(draft)
        if (parsed.name) showToast(`Draft restored: ${parsed.name}`, T.amber[600])
      }
    } catch { /* ignore */ }
  }, [])

  // Every admission session (Admissions → Sessions) plus any other session written on an application, newest first,
  // so the Session filter shows even before a session has its first application.
  const [sessionNames, setSessionNames] = useState([])
  useEffect(() => { supabase.from('admission_sessions').select('session_name').then(({ data }) => setSessionNames((data || []).map(x => x.session_name).filter(Boolean))) }, [])
  const sessionOptions = useMemo(() => [...new Set([...sessionNames, ...apps.map(a=>a.session).filter(Boolean)])].sort().reverse(), [apps, sessionNames])
  const courseOptions  = useMemo(() => [...new Set(apps.map(a=>a.course).filter(Boolean))].sort(), [apps])
  const subtypeOptions = useMemo(() => {
    const src = filterCourse !== 'All' ? apps.filter(a=>a.course===filterCourse) : apps
    return [...new Set(src.map(a=>canonicalBatch(a.subtype)).filter(Boolean))].sort()
  }, [apps, filterCourse])

  useEffect(() => { setSubtype('All') }, [filterCourse])

  const duplicateGCCs = useMemo(() => {
    const seen = {}; const dups = new Set()
    apps.forEach(a => {
      const key = [a.name?.toLowerCase(), a.dob, a.phone].filter(Boolean).join('|')
      if (key.length > 2) {
        if (seen[key]) dups.add(a.gcc).add(seen[key])
        else seen[key] = a.gcc
      }
    })
    return dups
  }, [apps])

  const waitlistPositions = useMemo(() => {
    const wl = apps.filter(a=>a.status==='Waitlisted')
    const pos = {}; wl.forEach((a,i) => pos[a.gcc] = i+1)
    return pos
  }, [apps])

  const houseCounts = useMemo(() => {
    const c = {}; HOUSES_LIST.forEach(h => c[h] = 0)
    apps.forEach(a => { if (a.house) c[a.house] = (c[a.house]||0)+1 })
    return c
  }, [apps])

  // Admissions ↔ Students: one state per GCC (see lib/admStudentMatch.js) for the badges and the filter below.
  const studentLinks = useMemo(() => admissionLinks({ admissions: rawAdm, students: stuRows }), [rawAdm, stuRows])
  const linkCounts = useMemo(() => {
    const c = { issues: 0, ok: 0 }
    for (const l of studentLinks.values()) { if (l.state === 'ok') c.ok++; else c.issues++; c[l.state] = (c[l.state] || 0) + 1 }
    return c
  }, [studentLinks])
  const matchLink = useCallback(a => {
    if (filterLink === 'All') return true
    const l = studentLinks.get(String(parseInt(a.gcc)))
    if (filterLink === 'Any issue') return !!l && l.state !== 'ok'
    return !!l && LINK_LABEL[l.state] === filterLink
  }, [filterLink, studentLinks])

  const today = new Date().toISOString().slice(0,10)

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    let list = apps.filter(a => {
      const matchStatus  = filterStatus  === 'All' || a.status      === filterStatus
      const matchSession = filterSession === 'All' || sameSession(a.session, filterSession)
      const matchCourse  = filterCourse  === 'All' || a.course      === filterCourse
      const matchSubtype = filterSubtype === 'All' || canonicalBatch(a.subtype) === filterSubtype
      const matchHostel  = filterHostel  === 'All' || a.hostel_type === filterHostel
      const matchHouse   = filterHouse   === 'All' || a.house       === filterHouse
      const matchLinkSt  = matchLink(a)
      const hasPhoto     = !!(a.photoUrl || a.studentPhotoUrl)
      const matchPhotoSt = filterPhoto === 'All' || (filterPhoto === 'Missing' ? !hasPhoto : hasPhoto)
      const matchSearch  = !q || [a.name,a.phone,a.admNo,a.gcc,a.cls,a.house,a.father,a.course,a.subtype,a.session,a.hostel_type,a.whatsapp,a.mother,a.prevSchool]
        .some(f => f?.toString().toLowerCase().includes(q))

      const af = advFilters
      const matchGender   = !af.gender  || a.gender   === af.gender
      const matchCategory = !af.category|| a.category === af.category
      const matchReligion = !af.religion|| a.religion === af.religion
      const matchQuota    = !af.quota   || a.quota    === af.quota
      const matchHouseAdv = !af.house   || a.house    === af.house
      const matchDobFrom  = !af.dobFrom || (a.dob && a.dob >= af.dobFrom)
      const matchDobTo    = !af.dobTo   || (a.dob && a.dob <= af.dobTo)
      const matchDis      = !af.disability || (af.disability==='yes'?a.disabilityFlag:!a.disabilityFlag)
      const matchSchol    = !af.scholarship|| (af.scholarship==='yes'?a.scholarshipPct>0:!a.scholarshipPct)
      const matchFollowup = !af.followupStatus || (() => {
        if (!a.followupDate) return false
        if (af.followupStatus === 'overdue')  return a.followupDate < today
        if (af.followupStatus === 'today')    return a.followupDate === today
        if (af.followupStatus === 'upcoming') return a.followupDate > today
        return true
      })()
      const matchDocStatus= !af.docStatus || (() => {
        if (af.docStatus==='complete')   return a.docs?.length === ADM_DOCS.length
        if (af.docStatus==='missing_tc') return !a.docs?.includes('Transfer Certificate')
        if (af.docStatus==='incomplete') return a.docs?.length < ADM_DOCS.length
        return true
      })()
      const matchFeeStatus= !af.feeStatus || (() => {
        const paid = cols.some(c=>String(parseInt(c.adm_app_id))===String(parseInt(a.gcc))&&c.fee_type==='admission'&&!c.reverted)
        return af.feeStatus==='paid' ? paid : !paid
      })()

      return matchPhotoSt&&matchLinkSt&&matchStatus&&matchSession&&matchCourse&&matchSubtype&&matchHostel&&matchHouse&&matchSearch&&matchGender&&matchCategory&&matchReligion&&matchQuota&&matchHouseAdv&&matchDobFrom&&matchDobTo&&matchDis&&matchSchol&&matchFollowup&&matchDocStatus&&matchFeeStatus
    })

    list = [...list].sort((a,b) => {
      let va = a[sortBy], vb = b[sortBy]
      if (sortBy==='gcc') { va=parseInt(va)||0; vb=parseInt(vb)||0 }
      if (va < vb) return sortDir==='asc'?-1:1
      if (va > vb) return sortDir==='asc'?1:-1
      return 0
    })
    return list
  }, [apps, search, filterStatus, filterSession, filterCourse, filterSubtype, filterHostel, filterHouse, advFilters, sortBy, sortDir, cols, today, matchLink, filterPhoto])

  const activeFilters = [filterStatus,filterSession,filterCourse,filterSubtype,filterHostel,filterHouse,filterLink,filterPhoto].filter(f=>f!=='All').length + Object.keys(advFilters).filter(k=>advFilters[k]).length
  const clearAll = () => { setFilter('All');setSession('All');setCourse('All');setSubtype('All');setHostel('All');setFilterHouse('All');setFilterLink('All');setFilterPhoto('All');setAdvFilters({});setSearch('') }

  const toggleSelect = id => setSelectedIds(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) setSelectedIds(new Set())
    else setSelectedIds(new Set(filtered.map(a=>a.id)))
  }
  const clearSelection = () => setSelectedIds(new Set())
  const selectedApps = filtered.filter(a=>selectedIds.has(a.id))

  // ── FLOW FIX: Enrolled is reached ONLY through the Enroll button ─────────
  // (admission fee check → promoteToStudent → student row). Setting it by
  // quick edit, bulk status or the edit form produced "Enrolled" admissions
  // with no student record; moving an enrolled record back to another status
  // left a live student whose application no longer said Enrolled.
  const hasLiveFees = app => cols.some(c => String(parseInt(c.adm_app_id)) === String(parseInt(app?.gcc ?? app?.id)) && !c.reverted)
  const statusChangeError = (app, next) => {
    if (!app || !next || next === app.status) return null
    if (next === 'Enrolled') return 'Use the Enroll button — it checks the admission fee and creates the student record.'
    if (app.status === 'Enrolled') return `${app.name || 'This applicant'} is already enrolled — change their status in Students (Dropout / Withdrawn), not here.`
    return null
  }

  const handleSave = async (eid, obj) => {
    // 🔒 Authorization
    if (!checkPermission(userRole, eid ? 'update' : 'create')) {
      showToast('🚫 You do not have permission to '+(eid?'edit':'create')+' applications', T.rose[600]); return false
    }
    // 🔒 Validation
    if (!obj.name?.trim())           { showToast('Name is required', T.rose[600]); return false }
    if (!obj.gcc?.toString().trim()) { showToast('GCC No. is required', T.rose[600]); return false }
    const valErrors = validateApplicationData({ ...obj, hasActiveSession: !!activeSession })
    if (valErrors) { showToast(Object.values(valErrors)[0], T.rose[600]); return false }
    if (activeSession?.is_locked) { showToast('🔒 Session locked. No changes allowed.', T.rose[600]); return false }

    // 🔒 Sanitization (defense-in-depth — strips HTML brackets, caps length)
    const cleanObj = sanitizeApplicationData(obj)

    const sessionName = (!eid && activeSession) ? activeSession.session_name : cleanObj.session
    const dbRow = mapToDB({ ...cleanObj, session: sessionName })

    // reg_details / target_exam are new columns (admissions_reg_details.sql).
    // If they aren't there yet, save everything else and say so, instead of
    // failing the whole application.
    const regColMissing = e => !!e && /reg_details|target_exam/i.test(e.message || '')
    const withoutReg = row => { const { reg_details, target_exam, ...rest } = row; return rest }
    const regWarn = () => showToast('Saved — but exam registration details need the new database columns. Run admissions_reg_details.sql in Supabase.', T.amber[600])

    if (eid) {
      const before = apps.find(a => String(a.id) === String(eid))
      const stErr = statusChangeError(before, cleanObj.status)
      if (stErr) { showToast('🚫 ' + stErr, T.rose[600]); return false }
      // GCC No. is the key Students, every fee table and Accounts use.
      if (before && String(parseInt(cleanObj.gcc)) !== String(parseInt(eid)) && (before.status === 'Enrolled' || hasLiveFees(before))) {
        showToast('🚫 GCC No. can\'t be changed after enrollment or fee collection — it links the student, fees and accounts.', T.rose[600]); return false
      }
      let { error } = await updateAdmissionsRows({ match: { gcc_no: parseInt(eid) }, patch: dbRow })
      let regSkipped = false
      if (regColMissing(error)) { ({ error } = await updateAdmissionsRows({ match: { gcc_no: parseInt(eid) }, patch: withoutReg(dbRow) })); regSkipped = !error }
      if (error) { showToast('Update failed: '+error.message, T.rose[600]); return false }
      if (regSkipped) setTimeout(regWarn, 1600)
      logAudit('UPDATE', eid, dbRow, userRole)
      try {
        const log = JSON.parse(localStorage.getItem('gnsi_audit_'+eid)||'[]')
        log.unshift({ ts:now(), action:'edit', by:userRole, changes: JSON.stringify(dbRow).slice(0,200) })
        localStorage.setItem('gnsi_audit_'+eid, JSON.stringify(log.slice(0,50)))
      } catch { /* ignore */ }
      setApps(prev => prev.map(a => String(a.id)===String(eid) ? { ...a, ...cleanObj, id:parseInt(eid), hostel_type:dbRow.hostel_type } : a))
      showToast('Application updated', T.amber[600])
    } else {
      let { data, error } = await supabase.from('admissions').insert(dbRow).select().single()
      if (regColMissing(error)) {
        ({ data, error } = await supabase.from('admissions').insert(withoutReg(dbRow)).select().single())
        if (!error) setTimeout(regWarn, 1600)
      }
      if (error) {
        if (error.code==='23505') showToast(`GCC No. ${cleanObj.gcc} already exists`, T.rose[600])
        else showToast('Save failed: '+error.message, T.rose[600])
        return false
      }
      const newApp = mapFromDB(data)
      logAudit('CREATE', newApp.id, dbRow, userRole)
      setApps(prev => [newApp, ...prev])
      showToast(`Saved! Adm. No: ${newApp.admNo} · ${newApp.hostel_type} · ₹${fmt(getFlatFeeAmtSync(newApp.hostel_type, newApp.course))}/mo`, T.violet[600])
      sendStatusNotification(newApp, 'Applied')
      // Jump straight into fee collection after submission — status stays
      // "Applied" (Admit is still a separate manual step later); this only
      // opens the real payment screen immediately so admission fee can be
      // collected on the spot, without a second click to "Admit" first.
      setFeePanel(newApp)
    }
    try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
    setFormOpen(false); setEditing(null)
    return true
  }

  const handleAdmit = async id => {
    if (activeSession?.is_locked) { showToast('🔒 Session locked. No changes allowed.', T.rose[600]); return }
    if (!confirm('Mark as Admitted?')) return
    const { error } = await supabase.from('admissions').update({ status:'Admitted' }).eq('gcc_no', parseInt(id))
    if (error) { showToast('Update failed: '+error.message, T.rose[600]); return }
    const admittedApp = apps.find(a => String(a.id)===String(id))
    setApps(prev => prev.map(a => String(a.id)===String(id) ? { ...a, status:'Admitted' } : a))
    showToast('Marked as Admitted', T.violet[600])
    if (admittedApp) sendStatusNotification({ ...admittedApp, status:'Admitted' }, 'Admitted')
  }

  const handleEnroll = async id => {
    const a = apps.find(x => String(x.id)===String(id))
    if (!a) return
    if (activeSession?.is_locked) { showToast('🔒 Session locked. No changes allowed.', T.rose[600]); return }
    // FLOW FIX: `cols` holds every adm_fee_collections row, reverted ones
    // included — a reverted (refunded/undone) admission fee still counted as
    // "paid" and let the student be enrolled without an admission fee on the books.
    const admFeeRow = cols.find(c=>String(parseInt(c.adm_app_id))===String(parseInt(a.gcc))&&c.fee_type==='admission'&&!c.reverted)
    const admPaid = !!admFeeRow
    if (!admPaid) { showToast('⚠ Collect admission fee first', T.rose[600]); setFeePanel(a); return }
    if (!confirm(`Enroll ${a.name} as a student?`)) return
    try {
      // 🔗 House capacity is checked INSIDE promoteToStudent (feeEngine.js),
      // sourced live from the real `houses` table + Hostel.jsx's student
      // data — not from a hardcoded constant. We deliberately call this
      // BEFORE flipping admissions.status to 'Enrolled' below: if the house
      // is full, promoteToStudent throws and we bail out here with the
      // admission still sitting at its previous status, untouched. Doing
      // the status flip first (the old order) would have left a record
      // marked "Enrolled" with no student row and no seat — a worse,
      // harder-to-spot inconsistency than just stopping early.
      const { created, reactivated, houseWarning, id: studentId } = await promoteToStudent(a)
      announceStudentsUpdated({ type: 'enroll', reactivated: !!reactivated })   // Fees, Hostel, Exams… refresh at once

      // The student row now exists, so the admission must end up Enrolled too. Retry once; if it still fails,
      // remove the student row we just created (never one that already existed) so the two stay in step.
      const markEnrolled = () => supabase.from('admissions').update({ status:'Enrolled' }).eq('gcc_no', parseInt(id))
      let { error: admErr } = await markEnrolled()
      if (admErr) ({ error: admErr } = await markEnrolled())
      if (admErr) {
        if (created) {
          const { error: undoErr } = await supabase.from('students').delete().eq('gcc_no', parseInt(a.gcc))
          if (undoErr) throw new Error(`Student record was created but the admission could not be marked Enrolled (${admErr.message}), and the student could not be removed (${undoErr.message}). Check GCC ${a.gcc} in Admissions ↔ Students.`)
          throw new Error(`Could not mark the admission Enrolled (${admErr.message}). The new student record was removed — nothing changed, please try again.`)
        }
        throw admErr
      }

      // FLOW FIX: Students → Fees. Fees refuses to collect anything until the
      // student has an Admission Date, and a freshly enrolled student often
      // had none — so the very first monthly fee was blocked. Fill it from the
      // admission-fee payment date (falls back to today). Only fills a blank;
      // never overwrites a date someone already set.
      try {
        const admDate = (admFeeRow?.pay_date && String(admFeeRow.pay_date).slice(0, 10)) || new Date().toLocaleDateString('en-CA')
        await supabase.from('students').update({ admission_date: admDate })
          .eq('gcc_no', parseInt(a.gcc)).is('admission_date', null)
      } catch (e) { console.warn('Enroll: could not set admission_date —', e?.message || e) }

      // Hostel: a boarder needs a real allocation record (promoteToStudent only copies the house name onto the student),
      // exactly as the Students module does when it saves a house. Best effort — the room is filled in from the Hostel module.
      let hostelNote = ''
      if (created && studentId && a.house && !DAY_SCHOLAR_HOUSES.includes(a.house)) {
        try { await allocateStudent({ id: studentId, name: a.name, gcc_no: a.gcc, class_name: a.cls }, { hostelName: a.house, roomNumber: 'TBD', bedNumber: a.bedNumber || null }) }
        catch (e) { hostelNote = `Enrolled, but the hostel allocation could not be created (${e.message || 'unknown error'}) — allocate ${a.house} in the Hostel module.`; console.warn('Enroll: hostel allocation failed —', e?.message || e) }
      }
      // Fees: scholarship % / concession ₹ promised on the application go into the Fee Concession Register, which is what
      // dues and receipts read. The register is admin-only by design, so for anyone else this is left as a note.
      const notes = []
      const promisedRows = concessionRowsFor(a, { validFrom: (admFeeRow?.pay_date && String(admFeeRow.pay_date).slice(0, 10)) || new Date().toLocaleDateString('en-CA'), approvedBy: getSessionInfo().userName })
      if (promisedRows.length) {
        if (isAdminRole(userRole)) {
          const fresh = newConcessionRows(promisedRows, concRows)
          if (fresh.length) {
            const { error: cErr } = await supabase.from('fee_concession_register').insert(fresh)
            if (cErr) notes.push(`Concession could not be added to Fees (${cErr.message}) — add it in Fees → Concession Register.`)
            else { notes.push(`Added to Fees → Concession Register: ${fresh.map(r => r.basis === 'percent' ? `${r.value}% scholarship` : `₹${r.value}/month`).join(' + ')} (course fee).`); setConcRows(prev => [...prev, ...fresh]) }
          }
        } else notes.push('A scholarship / concession is recorded on this application. An admin must apply it in Fees → Concession Register (or here, from the Applications tab).')
      }
      if (a.siblingGcc) notes.push(`Sibling at GNSI (GCC-${a.siblingGcc}): the sibling discount is not applied automatically — add it in Fees → Concession Register if one applies.`)
      if (a.instalmentPlan && a.instalmentPlan !== 'monthly') notes.push(`Instalment plan "${a.instalmentPlan}" is recorded on the application only — create the schedule in Fees → Instalment Plans.`)
      // Parent portal: issue the login PIN now (shown once, here and on the admission form).
      let pin = ''
      if (created && studentId) {
        const a32 = new Uint32Array(1); crypto.getRandomValues(a32)
        const candidate = String(a32[0] % 1000000).padStart(6, '0')
        try {
          const { error: pErr } = await supabase.rpc('set_parent_pin', { p_student_id: String(studentId), p_pin: candidate })
          if (pErr) notes.push(`The parent portal PIN could not be issued (${pErr.message}) — issue it from the dashboard's PIN tool.`); else pin = candidate
        } catch (e) { notes.push(`The parent portal PIN could not be issued (${e.message || 'error'}).`) }
      }
      setApps(prev => prev.map(x => String(x.id)===String(id) ? { ...x, status:'Enrolled' } : x))
      if (hostelNote) showToast(`⚠ ${hostelNote}`, T.amber[600])
      setJustEnrolled({ ...a, status:'Enrolled', pin, notes })
      showToast(created ? `✅ ${a.name} enrolled & student record created!` : reactivated ? `✅ ${a.name} enrolled — the earlier student record was made Active again with the new details` : `✅ ${a.name} enrolled (student already existed)`, T.emerald[600])
      if (houseWarning) showToast(`⚠ ${houseWarning}`, T.amber[600])
      sendStatusNotification({ ...a, status:'Enrolled' }, 'Enrolled')
    } catch(err) { showToast('Enroll failed: '+err.message, T.rose[600]) }
  }


  const handleDelete = async id => {
    // 🔒 Authorization
    if (!checkPermission(userRole, 'delete')) {
      showToast('🚫 You do not have permission to delete applications', T.rose[600]); return
    }
    const a = apps.find(x => String(x.id)===String(id))
    // FLOW FIX: this is a hard delete. Removing the admission of an enrolled
    // student, or one with fees already on the books, orphans the student
    // (Fees then says "No admission record") and leaves fee + Accounts rows
    // pointing at nothing. Those must be Rejected / marked Dropout instead.
    const hasFees = cols.some(c => String(parseInt(c.adm_app_id)) === String(parseInt(a?.gcc ?? id)) && !c.reverted)
    if (a?.status === 'Enrolled' || hasFees) {
      showToast(a?.status === 'Enrolled'
        ? '🚫 Enrolled — can\'t delete. Mark the student Dropout/Withdrawn in Students instead.'
        : '🚫 Fees already collected — revert them in Fees first, or set status to Rejected.', T.rose[600])
      return
    }
    // A student record can exist for this GCC without the admission being Enrolled (direct add, or an
    // enrolment that half-finished) — deleting the admission would orphan it.
    const { data: stuRows, error: stuErr } = await supabase.from('students').select('id').eq('gcc_no', parseInt(a?.gcc ?? id)).limit(1)
    if (stuErr) { showToast('Could not check for a student record: '+stuErr.message, T.rose[600]); return }
    if (stuRows?.length) { showToast('🚫 A student record exists for this GCC — remove or fix it in Students first.', T.rose[600]); return }
    if (!confirm(`Delete admission for ${a?.name}?`)) return
    const snapshot = { ...a }
    setApps(prev => prev.filter(x => String(x.id)!==String(id)))

    let deleted = false
    pendingDeletes.current += 1
    showToast(`Deleted ${a?.name}`, T.rose[600], () => {
      deleted = true
      setApps(prev => [snapshot, ...prev])
    })
    setTimeout(async () => {
      pendingDeletes.current -= 1
      if (!deleted) {
        const { error } = await supabase.from('admissions').delete().eq('gcc_no', parseInt(id))
        if (error) { setApps(prev => [snapshot, ...prev]); showToast('Delete failed: '+error.message, T.rose[600]) }
        else logAudit('DELETE', id, { name: snapshot.name, gcc: snapshot.gcc }, userRole)
      }
    }, 5000)
  }

  const handleQuickEdit = async (id, changes) => {
    const stErr = statusChangeError(apps.find(a => String(a.id) === String(id)), changes.status)
    if (stErr) { showToast('🚫 ' + stErr, T.rose[600]); return }
    const hostelType = deriveHostelType(changes.house, changes.hostel_type)
    const { error } = await updateAdmissionsRows({ match: { gcc_no: parseInt(id) }, patch: {
      status: changes.status,
      house:  changes.house,
      hostel_type: hostelType,
      followup_date: changes.followupDate || null,
      bed_number:    changes.bedNumber || null,
    }})
    if (error) { showToast('Quick edit failed', T.rose[600]); return }
    setApps(prev => prev.map(a => String(a.id)===String(id) ? { ...a, ...changes, hostel_type:hostelType } : a))
    setQuickEditApp(null)
    showToast('Updated', T.emerald[600])
  }

  const handleAddNote = (id, text) => {
    const key = 'gnsi_notes_'+id
    try {
      const notes = JSON.parse(localStorage.getItem(key)||'[]')
      notes.unshift({ ts:now(), by:'Staff', text })
      localStorage.setItem(key, JSON.stringify(notes.slice(0,100)))
      setApps(prev => prev.map(a => String(a.id)===String(id) ? { ...a, notes } : a))
      showToast('Note added', T.emerald[600])
    } catch { /* ignore */ }
  }

  const handleBulkStatus = async status => {
    if (!checkPermission(userRole, 'bulk')) { showToast('🚫 You do not have permission for bulk actions', T.rose[600]); return }
    try { RateLimiter.check('bulk_status', 8, 60000) } catch(e) { showToast(e.message, T.rose[600]); return }
    if (selectedIds.size > MAX_BULK_OPERATION_SIZE) { showToast(`Max ${MAX_BULK_OPERATION_SIZE} records per bulk action`, T.rose[600]); return }
    if (status === 'Enrolled') { showToast('🚫 Enroll students one at a time with the Enroll button — it checks the admission fee and creates the student record.', T.rose[600]); return }
    const skipped = apps.filter(a => selectedIds.has(a.id) && statusChangeError(a, status))
    if (skipped.length) {
      showToast(`🚫 ${skipped.length} selected ${skipped.length > 1 ? 'are' : 'is'} already enrolled — untick them and change their status in Students.`, T.rose[600]); return
    }
    if (!confirm(`Set ${selectedIds.size} applicants to "${status}"?`)) return
    const ids = [...selectedIds]
    const { error } = await supabase.from('admissions').update({ status }).in('gcc_no', ids.map(Number))
    if (error) { showToast('Bulk update failed', T.rose[600]); return }
    logAudit('BULK_STATUS', null, { ids, status }, userRole)
    setApps(prev => prev.map(a => selectedIds.has(a.id) ? { ...a, status } : a))
    showToast(`${ids.length} applicants set to ${status}`, T.violet[600])
    clearSelection()
  }

  const handleBulkHouse = async house => {
    if (!checkPermission(userRole, 'bulk')) { showToast('🚫 You do not have permission for bulk actions', T.rose[600]); return }
    try { RateLimiter.check('bulk_house', 8, 60000) } catch(e) { showToast(e.message, T.rose[600]); return }
    if (selectedIds.size > MAX_BULK_OPERATION_SIZE) { showToast(`Max ${MAX_BULK_OPERATION_SIZE} records per bulk action`, T.rose[600]); return }
    if (!confirm(`Set house "${house}" for ${selectedIds.size} applicants?`)) return
    const ids = [...selectedIds]; const ht = DAY_SCHOLAR_HOUSES.includes(house)?'Day Scholar':'Boarder'
    const { error } = await updateAdmissionsRows({ match: { gcc_no: { in: ids.map(Number) } }, patch: { house, hostel_type:ht } })
    if (error) { showToast('Bulk house update failed', T.rose[600]); return }
    logAudit('BULK_HOUSE', null, { ids, house }, userRole)
    setApps(prev => prev.map(a => selectedIds.has(a.id) ? { ...a, house, hostel_type:ht } : a))
    showToast(`${ids.length} applicants assigned to ${house}`, T.emerald[600])
    clearSelection()
  }

  const handleBulkDelete = async () => {
    if (!checkPermission(userRole, 'bulk') && !checkPermission(userRole, 'delete')) {
      showToast('🚫 You do not have permission for bulk delete', T.rose[600]); return
    }
    try { RateLimiter.check('bulk_delete', 5, 60000) } catch(e) { showToast(e.message, T.rose[600]); return }
    if (selectedIds.size > MAX_BULK_OPERATION_SIZE) { showToast(`Max ${MAX_BULK_OPERATION_SIZE} records per bulk delete`, T.rose[600]); return }
    // FLOW FIX: same rule as single delete — never hard-delete an enrolled
    // applicant or one with fees on the books.
    const blocked = apps.filter(a => selectedIds.has(a.id) && (a.status === 'Enrolled' || cols.some(c => String(parseInt(c.adm_app_id)) === String(parseInt(a.gcc ?? a.id)) && !c.reverted)))
    if (blocked.length) {
      showToast(`🚫 ${blocked.length} selected ${blocked.length > 1 ? 'are' : 'is'} enrolled or already paid fees (${blocked.slice(0, 3).map(b => b.name).join(', ')}${blocked.length > 3 ? '…' : ''}) — untick them first.`, T.rose[600])
      return
    }
    const { data: stuRows, error: stuErr } = await supabase.from('students').select('gcc_no').in('gcc_no', [...selectedIds].map(Number))
    if (stuErr) { showToast('Could not check for student records: '+stuErr.message, T.rose[600]); return }
    if (stuRows?.length) { showToast(`🚫 ${stuRows.length} selected already ${stuRows.length > 1 ? 'have' : 'has'} a student record (GCC ${stuRows.slice(0, 3).map(r => r.gcc_no).join(', ')}${stuRows.length > 3 ? '…' : ''}) — untick them first.`, T.rose[600]); return }
    if (!confirm(`Delete ${selectedIds.size} selected applicants? You will have 5 seconds to undo.`)) return
    const ids = [...selectedIds]
    const snapshots = apps.filter(a => selectedIds.has(a.id))
    setApps(prev => prev.filter(a => !selectedIds.has(a.id)))
    clearSelection()
    let cancelled = false
    pendingDeletes.current += 1
    showToast(`${ids.length} records deleted`, T.rose[600], () => {
      cancelled = true
      setApps(prev => [...snapshots, ...prev])
    })
    setTimeout(async () => {
      pendingDeletes.current -= 1
      if (cancelled) return
      const { error } = await supabase.from('admissions').delete().in('gcc_no', ids.map(Number))
      if (error) { setApps(prev => [...snapshots, ...prev]); showToast('Bulk delete failed: '+error.message, T.rose[600]) }
      else logAudit('BULK_DELETE', null, { ids, names: snapshots.map(s=>s.name) }, userRole)
    }, 5000)
  }

  // Once someone is enrolled, other modules (Attendance, Hostel, Exams, …) edit the STUDENT record directly, so the
  // application drifts out of date. This brings the shared fields of the chosen applications back in line with their
  // student (only fields the student has filled; status is never touched).
  const handleSyncFromStudents = async gccs => {
    if (!checkPermission(userRole, 'update')) { showToast('🚫 You do not have permission to edit applications', T.rose[600]); return }
    if (activeSession?.is_locked) { showToast('🔒 Session locked. No changes allowed.', T.rose[600]); return }
    const jobs = gccs.map(g => ({ g, patch: patchFromStudent(studentLinks.get(String(parseInt(g)))?.diffs) })).filter(j => j.patch)
    if (!jobs.length) { showToast('Nothing to update — the students have no newer values.', T.amber[600]); return }
    const fields = new Set(jobs.flatMap(j => Object.keys(j.patch))).size
    if (!confirm(`Update ${jobs.length} application${jobs.length > 1 ? 's' : ''} from their Students record (${fields} field type${fields > 1 ? 's' : ''})?\n\nThe student's values replace the application's. Status is not changed.`)) return
    let ok = 0, fail = 0
    for (const { g, patch } of jobs) {
      const { error } = await supabase.from('admissions').update(patch).eq('gcc_no', parseInt(g))
      if (error) fail++; else ok++
    }
    logAudit('SYNC_FROM_STUDENTS', null, { count: ok, gccs: jobs.map(j => j.g) }, userRole)
    await loadAll()
    showToast(`Updated ${ok} application${ok === 1 ? '' : 's'} from Students${fail ? `, ${fail} failed` : ''}`, fail ? T.amber[600] : T.emerald[600])
  }

  // Enrolled students whose application promised a scholarship / concession that the Fee Concession Register does not hold yet.
  const pendingConcessions = () => {
    if (!isAdminRole(userRole)) return []
    return scopedApps.filter(x => x.status === 'Enrolled').flatMap(x => {
      const stu = stuRows.find(s => String(parseInt(s.gcc_no) || '') === String(parseInt(x.gcc) || '') && !s.deleted_at)
      return newConcessionRows(concessionRowsFor(x, { validFrom: stu?.admission_date, approvedBy: getSessionInfo().userName }), concRows)
    })
  }
  const handleApplyConcessions = async () => {
    const rows = pendingConcessions()
    if (!rows.length) { showToast('Nothing to apply.', T.amber[600]); return }
    const people = new Set(rows.map(r => r.gcc)).size
    if (!confirm(`Add ${rows.length} concession${rows.length > 1 ? 's' : ''} for ${people} student${people > 1 ? 's' : ''} to Fees → Concession Register?\n\nEach starts on the student's admission date and applies to the course fee, so it also reduces dues already worked out. Revoke any of them in the register if it is wrong.`)) return
    const { error } = await supabase.from('fee_concession_register').insert(rows)
    if (error) { showToast('Could not add them: ' + error.message, T.rose[600]); return }
    logAudit('APPLY_CONCESSIONS', null, { count: rows.length, gccs: [...new Set(rows.map(r => r.gcc))] }, userRole)
    setConcRows(prev => [...prev, ...rows])
    showToast(`Added ${rows.length} concession${rows.length > 1 ? 's' : ''} to the Fee Concession Register`, T.emerald[600])
  }

  // The Students module can clear students.photo_url when it moves a photo to private storage, and (before this fix) that
  // blank was copied onto the application. Where the student still has a saved photo link, put it back on the application.
  const handleRestorePhotos = async () => {
    if (!checkPermission(userRole, 'update')) { showToast('🚫 You do not have permission to edit applications', T.rose[600]); return }
    const list = scopedApps.filter(x => !x.photoUrl && x.studentPhotoUrl && x.studentPhotoSaved)
    if (!list.length) { showToast('No photos to restore.', T.amber[600]); return }
    if (!confirm(`Restore ${list.length} photo${list.length > 1 ? 's' : ''} onto the applications from their student record?`)) return
    let ok = 0, fail = 0
    for (const x of list) {
      const { error } = await supabase.from('admissions').update({ photo_url: x.studentPhotoUrl }).eq('gcc_no', parseInt(x.gcc))
      if (error) fail++; else ok++
    }
    logAudit('RESTORE_PHOTOS', null, { count: ok }, userRole)
    await loadAll()
    showToast(`Restored ${ok} photo${ok === 1 ? '' : 's'}${fail ? `, ${fail} failed` : ''}`, fail ? T.amber[600] : T.emerald[600])
  }

  // The admission confirmation & registration form. Call from a click so the print window is allowed to open.
  const printConfirmation = (app, { parentPin = '' } = {}) => {
    const gccN = String(parseInt(app.gcc) || '')
    const student = stuRows.find(x => String(parseInt(x.gcc_no) || '') === gccN && !x.deleted_at)
    const fees = cols.filter(c => String(parseInt(c.adm_app_id) || '') === gccN && !c.reverted)
    const rates = getFeeRates(app.session || getSessionYear(), app.course, app.cls, app.hostel_type, app.gcc).then(r => ({ flatFee: r.flatFee, courseFee: r.courseFee }))
    printAdmissionConfirmation({ app, student, fees, photo: app.photoUrl || app.studentPhotoUrl || '', parentPin }, rates)
  }

  // The locker belongs to the student record (documents are saved against students.id), so it opens once one exists.
  const openLocker = app => {
    const stu = stuRows.find(x => String(parseInt(x.gcc_no) || '') === String(parseInt(app.gcc) || '') && !x.deleted_at)
    if (!stu) { showToast('The locker opens once the student record exists — enrol this application first.', T.amber[600]); return }
    setLockerFor({ student: stu, app })
  }

  const handleCSVImport = async rows => {
    setShowCSVImport(false)
    let ok=0, fail=0, skipped=0
    const existingGCCs = new Set(apps.map(a=>String(a.gcc)))
    for (const r of rows) {
      if (existingGCCs.has(String(r.gcc))) { skipped++; continue }
      const dbRow = mapToDB(r)
      const { error } = await supabase.from('admissions').insert(dbRow)
      if (error) fail++; else ok++
    }
    await loadAll()
    showToast(`Imported ${ok}${skipped>0?`, ${skipped} skipped (duplicate GCC)`:''}${fail>0?`, ${fail} failed`:''}`, ok>0?T.emerald[600]:T.rose[600])
  }

  const handleAutoAssignHouse = async () => {
    if (!checkPermission(userRole, 'bulk')) { showToast('🚫 You do not have permission for this action', T.rose[600]); return }
    const unassigned = filtered.filter(a=>!a.house||a.house==='Day Scholar')
    if (!unassigned.length) { showToast('No unassigned boarder records', T.amber[600]); return }
    if (unassigned.length > MAX_BULK_OPERATION_SIZE) { showToast(`Max ${MAX_BULK_OPERATION_SIZE} records per bulk action`, T.rose[600]); return }
    try { RateLimiter.check('auto_assign_house', 5, 60000) } catch(e) { showToast(e.message, T.rose[600]); return }
    const boarderHouses = HOUSES_LIST.filter(h=>!DAY_SCHOLAR_HOUSES.includes(h))
    let ok=0, fail=0
    for (let i=0; i<unassigned.length; i++) {
      const house = boarderHouses[i % boarderHouses.length]
      const { error } = await updateAdmissionsRows({ match: { gcc_no: parseInt(unassigned[i].id) }, patch: { house, hostel_type:'Boarder' } })
      if (error) fail++; else ok++
    }
    await loadAll()
    showToast(fail>0 ? `Auto-assigned ${ok}, failed ${fail}` : `Auto-assigned houses for ${ok} students`, fail>0?T.rose[600]:T.emerald[600])
  }

  // 🔒 Secure export wrapper — requires permission + explicit consent before
  // any CSV containing phone numbers leaves the browser.
  const secureExport = (rows, filename) => {
    if (!checkPermission(userRole, 'export')) { showToast('🚫 You do not have permission to export data', T.rose[600]); return }
    const ok = window.confirm(
      `Export ${rows.length} record(s) to CSV?\n\nThis file will contain phone numbers and addresses unencrypted on your device. Keep it secure.`
    )
    if (!ok) return
    logAudit('EXPORT', null, { count: rows.length, filename }, userRole)
    downloadCSV(toCSV(rows), filename)
  }

  // 🔒 Secure WhatsApp blast wrapper — requires permission + consent.
  const secureWABlast = (appsToSend) => {
    if (!checkPermission(userRole, 'wa')) { showToast('🚫 You do not have permission to send WhatsApp messages', T.rose[600]); return }
    const ok = window.confirm(
      `Send WhatsApp message to ${appsToSend.length} recipient(s)?\n\nMake sure you have consent to contact them.`
    )
    if (!ok) return
    logAudit('WA_BLAST', null, { count: appsToSend.length, gccs: appsToSend.map(a=>a.gcc) }, userRole)
    setWABlastApps(appsToSend)
  }

  // 🔒 Secure print wrapper — printing exposes the same data as export, so it
  // shares the export permission gate (no extra consent needed — it's a
  // physical document under staff control, but still logged for audit).
  const securePrint = (appsToPrint) => {
    if (!checkPermission(userRole, 'export')) { showToast('🚫 You do not have permission to print lists', T.rose[600]); return }
    logAudit('PRINT', null, { count: appsToPrint.length }, userRole)
    printBulkList(appsToPrint)
  }

  // Header card + KPI strip count the session being viewed, so their numbers match the list under them
  // (they used to count every session while the list was already filtered to one).
  const scopedApps = filterSession === 'All' ? apps : apps.filter(a => sameSession(a.session, filterSession))
  const byStatus = {}
  ADM_STATUSES.forEach(s => byStatus[s]=0)
  scopedApps.forEach(a => byStatus[a.status] = (byStatus[a.status]||0)+1)

  // 🔗 Live revenue — sourced from fee_structures via getFeeRates, not the
  // hardcoded legacy getFlatFeeAmtSync fallback (same class of bug fixed
  // earlier for the Admissions/Students fee badges: Sainik/Boarder's real
  // rate is ₹5,500 in fee_structures while the hardcoded fallback still
  // says ₹5,000, understating this headline revenue figure by ₹500/mo for
  // every enrolled Sainik Boarder). Seeded with the sync estimate so the
  // number isn't blank while the batch of DB calls resolves, then corrected.
  // Rates are fetched once per unique (session, course, batch, hostelType)
  // combination rather than once per student — getFeeRates already caches
  // internally, but batching the distinct combos here avoids firing 400
  // near-identical requests when the roster loads.
  const enrolledApps = scopedApps.filter(a => a.status === 'Enrolled')
  const [monthlyRevenue, setMonthlyRevenue] = useState(() =>
    enrolledApps.reduce((s, a) => s + getFlatFeeAmtSync(a.hostel_type, a.course), 0)
  )
  useEffect(() => {
    let cancelled = false
    const rateCache = new Map()
    ;(async () => {
      let total = 0
      for (const a of enrolledApps) {
        const sessionYear = a.session || getSessionYear()
        const key = `${sessionYear}|${a.course}|${a.cls}|${a.hostel_type}|${a.gcc}`
        if (!rateCache.has(key)) {
          try {
            const rates = await getFeeRates(sessionYear, a.course, a.cls, a.hostel_type, a.gcc || null)
            rateCache.set(key, rates.flatFee)
          } catch {
            rateCache.set(key, getFlatFeeAmtSync(a.hostel_type, a.course))
          }
        }
        total += rateCache.get(key) || 0
      }
      if (!cancelled) setMonthlyRevenue(total)
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apps, filterSession])

  const bg   = darkMode ? T.slate[900] : T.slate[50]
  const card = darkMode ? T.slate[800] : '#fff'
  const tx   = darkMode ? T.slate[100] : T.slate[900]

  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'60vh', gap:14, color:T.slate[500], fontFamily: "'Inter','Segoe UI',system-ui,sans-serif" }}>
      <div style={{ width:22, height:22, border:`2.5px solid ${T.slate[200]}`, borderTopColor:T.indigo[600], borderRadius:'50%', animation:'spin .7s linear infinite' }} />
      <span style={{ fontWeight:600 }}>Loading admissions…</span>
    </div>
  )

  return (
    <>
      {feePanel && (
        <FeeCollectionModal app={feePanel} isAdmin={checkPermission(userRole,'delete')} currentUser={getSessionInfo()} onClose={()=>setFeePanel(null)} onSaved={()=>{ if (feePanel) sendStatusNotification(feePanel, 'Fee Collected'); setFeePanel(null); loadAll(); showToast('Payment recorded!','#059669') }} />
      )}
      {waBlastApps && <WABlastModal apps={waBlastApps} onClose={()=>setWABlastApps(null)} />}
      {showCSVImport && <CSVImportModal onClose={()=>setShowCSVImport(false)} onImport={handleCSVImport} />}

      <PersonalAccountantButton supabase={supabase} moduleKey="admissions" isAdmin={isAdminRole(userRole) || ['admin','Admin'].includes(userRole)} currentUser={getSessionInfo()} isMobile={isMobile} />

      <div style={{ padding:isMobile?'0 12px 96px':'0 12px 40px', fontFamily:"'Inter',system-ui,sans-serif", background: darkMode ? T.slate[900] : PAGE_BG, minHeight:'100vh', color:N.text, transition:'background .2s', overflowX:'hidden', maxWidth:'100vw' }}>
        <style>{`
  @keyframes spin { to { transform:rotate(360deg) } }
  @keyframes pulse { 0%,100%{box-shadow:0 0 0 3px rgba(10,128,66,.18)} 50%{box-shadow:0 0 0 7px rgba(10,128,66,.06)} }
  * { box-sizing:border-box; }
  select:focus, input:focus, textarea:focus {
    box-shadow: 0 0 0 3px rgba(29,29,31,.12) !important;
    border-color: rgba(29,29,31,.3) !important;
    outline:none;
  }
  ::-webkit-scrollbar { width:4px; height:4px; }
  ::-webkit-scrollbar-track { background:${N.bg2}; }
  ::-webkit-scrollbar-thumb { background:rgba(29,29,31,.25); border-radius:99px; }
`}</style>

        {toast && <Toast msg={toast.msg} color={toast.color} onUndo={toast.undoFn} />}

        {/* ── Header: the portal's premium hero, with the application pipeline at a glance ── */}
        <div style={{ paddingTop: isMobile ? 12 : 16 }}>
          <PremiumStyles />
          <PremiumHero isMobile={isMobile} eyebrow="GNSI · Admissions · AISSEE · JNVST · Foundation" title="Admissions"
            subtitle={moduleView==='pipeline' ? 'Inquiry → form → entrance test → result → admission, session by session'
              : moduleView==='ledger' ? 'Application ↔ Student ↔ Fee ledger'
              : moduleView==='newApplication' ? 'Admission portal — online applications, counter form, public link'
              : moduleView==='exam' ? 'Entrance exam registration and admit cards'
              : moduleView==='forms' ? 'Form taken → submitted → roll no. → admit card → test → result → admission'
              : moduleView==='sessions' ? 'Admission sessions — create, activate, lock'
              : 'Application management & enrollment'}
            icon={<NavIcon id="admissions" size={24} />}
            stats={[
              { label: 'Applications', value: apps.length, sub: filterSession !== 'All' ? filterSession : 'All sessions', onClick: () => setModuleView('applications') },
              { label: 'To review', value: apps.filter(a => a.status === 'Applied' || a.status === 'Under Review').length, sub: 'Applied · under review', onClick: () => setModuleView('applications') },
              { label: 'Admitted', value: apps.filter(a => a.status === 'Admitted').length, sub: 'Awaiting enrolment', onClick: () => setModuleView('applications') },
              { label: 'Enrolled', value: apps.filter(a => a.status === 'Enrolled').length, sub: 'Now students', tone: '#86efac', onClick: () => setModuleView('ledger') },
            ]} />
          {isMobile ? createPortal(
            <nav className="adm-bottom" role="tablist" aria-label="Admissions sections">
              <style>{`.adm-bottom{position:fixed;left:0;right:0;bottom:0;z-index:120;display:grid;grid-template-columns:repeat(7,1fr);background:#132a4f;box-shadow:0 -8px 24px rgba(11,30,61,.4);padding:6px 4px calc(6px + env(safe-area-inset-bottom))}
.adm-nb{background:none;border:0;display:flex;flex-direction:column;align-items:center;gap:3px;padding:3px 0;font:600 10.5px 'Plus Jakarta Sans',system-ui,sans-serif;color:#b9c3d6;cursor:pointer}
.adm-nb .adm-bi{display:flex;align-items:center;justify-content:center;width:42px;height:27px;border-radius:10px}
.adm-nb.on{color:#fff;font-weight:800}
.adm-nb.on .adm-bi{background:linear-gradient(180deg,#d4ae58,#b8923a);color:#1a1406;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 4px 10px -4px rgba(184,146,58,.8)}
.adm-nb:focus-visible{outline:2px solid #e9d9b0;outline-offset:-2px;border-radius:10px}`}</style>
              {[['pipeline','Pipeline','dashboard'],['newApplication','Portal','admissions'],['forms','Forms','formcollection'],['applications','Applications','students'],['ledger','Ledger','studentfeeledger'],['exam','Exam reg.','exams'],['sessions','Sessions','timetable']].map(([key,label,icon]) => (
                <button key={key} type="button" role="tab" aria-selected={moduleView===key} className={'adm-nb'+(moduleView===key?' on':'')} onClick={()=>{setModuleView(key);window.scrollTo({top:0})}}>
                  <span className="adm-bi"><NavIcon id={icon} size={20} /></span><span>{label}</span>
                </button>
              ))}
            </nav>,
            document.body
          ) : null}
          {!isMobile && (
            <nav className="px-tabs" role="tablist" aria-label="Admissions sections">
              {[['pipeline','Pipeline','dashboard'],['newApplication','Admission Portal','admissions'],['forms','Form Collection','formcollection'],['applications','Applications','students'],['ledger','Student Ledger','studentfeeledger'],['exam','Exam Registration','exams'],['sessions','Sessions','timetable']].map(([key,label,icon]) => (
                <button key={key} type="button" role="tab" aria-selected={moduleView===key} className={'px-tab' + (moduleView===key ? ' on' : '')} onClick={()=>setModuleView(key)}>
                  <NavIcon id={icon} size={15} />{label}
                </button>
              ))}
            </nav>
          )}
        </div>

        {moduleView === 'pipeline' ? (
          <AdmissionPipeline
            canWrite={checkPermission(userRole, 'create')}
            defaultSession={filterSession !== 'All' ? filterSession : (activeSession?.session_name || '')}
            onAdmitted={() => loadAll()}
            onNavigate={onNavigate}
            onOpenGcc={gcc => { const hit = apps.find(x => String(parseInt(x.gcc)) === String(parseInt(gcc))); if (hit) { setModuleView('applications'); setViewChosen?.(true); setDetailApp(hit) } else showToast(`No admission record for GCC ${gcc}`, T.amber[600]) }}
          />
        ) : moduleView === 'newApplication' ? (
          <AdmissionPortalAdmin
            canWrite={checkPermission(userRole, 'create')}
            isAdmin={isAdminRole(userRole)}
            onChanged={loadAll}
            counterForm={
              <AdmForm
                onSave={async (eid, data) => { const ok = await handleSave(eid, data); if (ok) setModuleView('applications') }}
                onCancel={()=>setModuleView('applications')}
                editing={null}
                activeSession={filterSession !== 'All' ? { ...activeSession, session_name: filterSession } : activeSession}
                housemastersByHouse={housemastersByHouse}
                sessionOptions={sessionOptions}
              />
            }
          />
        ) : moduleView === 'ledger' ? (
          <StudentLedgerView apps={apps} darkMode={darkMode} />
        ) : moduleView === 'exam' ? (
          <ExamRegistrationAdmin canWrite={checkPermission(userRole, 'create')} />
        ) : moduleView === 'forms' ? (
          <AdmissionFormCollection currentUser={getSessionInfo()} onNavigate={onNavigate} />
        ) : moduleView === 'sessions' ? (
          <SessionManager darkMode={darkMode} onChanged={loadAll} apps={apps} />
        ) : (
        <div className={'pro-theme ' + proTheme} style={THEMES[proTheme].vars}>
        <style>{PRO_CSS}</style>
        <div className="pro-hero">
        {/* ── Registry header ── */}
        <div className="pro-head">
          <div>
            <div className="pro-eyebrow">Admissions registry</div>
            <h1 className="pro-title">Applications</h1>
            <div className="pro-sub">
              {filterSession === 'All' ? 'All sessions' : `Session ${filterSession}`} · {scopedApps.length} application{scopedApps.length === 1 ? '' : 's'}
              {' · '}<span title="Monthly flat-fee revenue of enrolled students">₹{fmt(monthlyRevenue)}/mo enrolled</span>
              {' · '}Role: <strong style={{ color:P.ink }}>{userRole}</strong>
            </div>
            {!isMobile && <div style={{ marginTop:6, fontSize:11, color:P.mute }}>
              Shortcuts: <kbd style={{ background:P.soft, border:`1px solid ${P.line}`, padding:'0 5px', borderRadius:4, fontSize:10 }}>N</kbd> new ·{' '}
              <kbd style={{ background:P.soft, border:`1px solid ${P.line}`, padding:'0 5px', borderRadius:4, fontSize:10 }}>/</kbd> search ·{' '}
              <kbd style={{ background:P.soft, border:`1px solid ${P.line}`, padding:'0 5px', borderRadius:4, fontSize:10 }}>V</kbd> view ·{' '}
              <kbd style={{ background:P.soft, border:`1px solid ${P.line}`, padding:'0 5px', borderRadius:4, fontSize:10 }}>Esc</kbd> close
            </div>}
          </div>
          <div className="pro-actions">
            <div className="pro-seg" title={viewChosen ? 'Change layout' : 'Pick a layout to open records'} style={viewChosen ? undefined : { boxShadow:`0 0 0 2px ${P.teal}` }}>
              {[['card','🃏','Cards'],['table','📋','Table'],['kanban','🗂️','Board'],['gallery','🖼️','Gallery']].map(([key, icon, t]) => (
                <button key={key} type="button" title={t} className={layoutMode === key ? 'on' : ''} onClick={() => chooseLayout(key)}>{icon}</button>
              ))}
            </div>
            <button type="button" className={'pro-btn' + (showInsights ? ' on' : '')} onClick={() => setShowInsights(v => !v)}>📈 Insights</button>
            <button type="button" className={'pro-btn' + (showAnalytics ? ' on' : '')} onClick={() => setShowAnalytics(v => !v)}>📊 Analytics</button>
            <button type="button" className={'pro-btn' + (showReports ? ' on' : '')} onClick={() => setShowReports(v => !v)}>📑 Reports</button>
            {checkPermission(userRole,'create') && <button type="button" className="pro-btn" onClick={() => setShowCSVImport(true)}>📥 Import</button>}
            {checkPermission(userRole,'export') && <button type="button" className="pro-btn" onClick={() => secureExport(filtered, `GNSI_Admissions_${new Date().toISOString().slice(0,10)}.csv`)}>📤 Export</button>}
            {checkPermission(userRole,'bulk') && <button type="button" className="pro-btn" onClick={handleAutoAssignHouse}>🏠 Auto-assign</button>}
            <button type="button" className="pro-btn" title="Switch the screen design" onClick={toggleProTheme}>🎨 {THEMES[THEME_ORDER[(THEME_ORDER.indexOf(proTheme) + 1) % THEME_ORDER.length]].label}</button>
            <button type="button" className="pro-btn" title="Toggle dark mode (D)" onClick={() => setDarkMode(v => !v)}>{darkMode ? '☀️' : '🌙'}</button>
            {checkPermission(userRole,'create') && <button type="button" className="pro-btn primary" onClick={() => { setEditing(null); setFormOpen(true) }}>＋ New application</button>}
          </div>
        </div>

        {/* Session bar */}
        {activeSession && (
          <div className="pro-session">
            <div style={{ display:'flex', alignItems:'center', gap:10, flexWrap:'wrap' }}>
              <span className="pro-dot" style={{ background: activeSession.is_locked ? '#B42318' : '#15803D', boxShadow:`0 0 0 4px ${activeSession.is_locked ? '#B4231822' : '#15803D22'}` }} />
              <strong style={{ color: activeSession.is_locked ? '#B42318' : '#15803D' }}>{activeSession.is_locked ? 'Session locked' : 'Active session'}: {activeSession.session_name}</strong>
              <span style={{ color:P.mute }}>Viewing</span>
              <select value={filterSession} onChange={e => setSession(e.target.value)}
                title="Change which session this view is filtered to (Admissions only — does not affect other modules)">
                <option value="All">All sessions</option>
                {sessionOptions.includes(activeSession.session_name) ? null : <option value={activeSession.session_name}>{activeSession.session_name} (active)</option>}
                {sessionOptions.map(x => <option key={x} value={x}>{x}{x === activeSession.session_name ? ' (active)' : ''}</option>)}
              </select>
            </div>
            {activeSession.is_locked && <span style={{ color:'#B42318', fontWeight:600 }}>New applications are blocked. Go to Sessions to unlock.</span>}
          </div>
        )}

        {/* Live numbers — only what the data actually has (a status nobody is in is not shown) */}
        {(() => {
          const n = scopedApps.length
          const share = v => (n ? Math.round((v / n) * 100) : 0)
          const gccOf = x => String(parseInt(x.gcc) || '')
          const scopedSet = new Set(scopedApps.map(gccOf))
          const paidRows = cols.filter(c => c.fee_type === 'admission' && !c.reverted && scopedSet.has(String(parseInt(c.adm_app_id) || '')))
          const paidSet = new Set(paidRows.map(c => String(parseInt(c.adm_app_id) || '')))
          const paidCount = scopedApps.filter(x => paidSet.has(gccOf(x))).length
          const paidAmt = paidRows.reduce((t, c) => t + (Number(c.amount_paid) || 0), 0)
          const withPhoto = scopedApps.filter(x => x.photoUrl || x.studentPhotoUrl).length
          const toggle = (cur, val, set) => () => set(cur === val ? 'All' : val)
          const courseCounts = Object.entries(scopedApps.reduce((m, x) => { if (x.course) m[x.course] = (m[x.course] || 0) + 1; return m }, {})).sort((x, y) => y[1] - x[1])
          const cards = [
            { key:'total', label:'Total applications', value:n, sub:`₹${fmt(monthlyRevenue)}/mo from enrolled`, color:P.total, on:filterStatus === 'All', go:() => setFilter('All'), bar:100 },
            ...ADM_STATUSES.filter(st => byStatus[st]).map(st => ({ key:st, label:st, value:byStatus[st], sub:`${share(byStatus[st])}% of total`, color:STAT_META[st]?.color || P.mute, on:filterStatus === st, go:toggle(filterStatus, st, setFilter), bar:share(byStatus[st]) })),
            ...HOSTEL_TYPES.map(h => ({ key:h, v:scopedApps.filter(x => x.hostel_type === h).length })).filter(h => h.v).map(h => ({ key:h.key, label:h.key, value:h.v, sub:`${share(h.v)}% of total`, color:HOSTEL_STYLES[h.key]?.color || P.mute, on:filterHostel === h.key, go:toggle(filterHostel, h.key, setHostel), bar:share(h.v) })),
            ...courseCounts.slice(0, 4).map(([c, v]) => ({ key:'c-' + c, label:c, value:v, sub:`${share(v)}% of total`, color:COURSE_STRUCTURE[c]?.color || P.mute, on:filterCourse === c, go:toggle(filterCourse, c, setCourse), bar:share(v) })),
            { key:'fee', label:'Admission fee paid', value:paidCount, sub:`₹${fmt(paidAmt)} collected · ${n - paidCount} unpaid`, color:'#15803D', on:advFilters.feeStatus === 'paid', go:() => setAdvFilters(f => ({ ...f, feeStatus: f.feeStatus === 'paid' ? '' : 'paid' })), bar:share(paidCount) },
            { key:'photo', label:'Photo on file', value:withPhoto, sub:`${n - withPhoto} missing`, color:P.teal, on:filterPhoto === 'Missing', go:() => setFilterPhoto(filterPhoto === 'Missing' ? 'All' : 'Missing'), bar:share(withPhoto) },
            ...(linkCounts.issues ? [{ key:'check', label:'To check vs Students', value:linkCounts.issues, sub:'differs from the student record', color:'#B42318', on:filterLink === 'Any issue', go:toggle(filterLink, 'Any issue', setFilterLink), bar:share(linkCounts.issues) }] : []),
          ]
          return (
            <>
              <div className="pro-kpis" style={{ gridTemplateColumns:isMobile ? 'repeat(2,1fr)' : 'repeat(auto-fit,minmax(176px,1fr))' }}>
                {cards.map(k => (
                  <button key={k.key} type="button" className={'pro-kpi' + (k.on ? ' on' : '')} style={{ '--c':k.color }} onClick={k.go}>
                    <div className="k-label">{k.label}</div>
                    <div className="k-num">{k.value}</div>
                    <div className="k-sub">{k.sub}</div>
                    <div className="k-bar"><i style={{ width:`${k.bar}%` }} /></div>
                  </button>
                ))}
              </div>
              {courseCounts.length > 0 && (
                <div className="pro-dist" title="Share of applications by course">
                  {courseCounts.map(([c, v]) => <span key={c} style={{ flex:v, background:COURSE_STRUCTURE[c]?.color || P.mute }} title={`${c}: ${v}`} />)}
                </div>
              )}
            </>
          )
        })()}
        {proTheme === 'portal' && (() => {
          const pending = (byStatus['Applied']||0) + (byStatus['Under Review']||0)
          const overdue = scopedApps.filter(x => x.followupDate && x.followupDate < today).length
          return (
            <div className="pro-notice" role="status">
              <b>Notice</b>
              <span>{pending} application{pending === 1 ? '' : 's'} awaiting review · {overdue} follow-up{overdue === 1 ? '' : 's'} overdue · {linkCounts.issues} record{linkCounts.issues === 1 ? '' : 's'} need a check against Students · {byStatus['Admitted']||0} admitted, fee/enrolment pending</span>
            </div>
          )
        })()}


        </div>

        {/* Analytics Dashboard */}
        {showAnalytics && <AnalyticsDashboard apps={apps} cols={cols} darkMode={darkMode} />}

        {/* Report Generator — Phase A */}
        {showReports && <ReportGenerator apps={apps} cols={cols} sessionOptions={sessionOptions} courseOptions={courseOptions} />}

        {/* Dashboard — default view */}
        {showInsights && <Dashboard apps={apps} cols={cols} darkMode={darkMode} />}

        {/* Form */}
        {formOpen && (
          <AdmForm onSave={handleSave} onCancel={()=>{ setFormOpen(false); setEditing(null) }} editing={editing} activeSession={activeSession} housemastersByHouse={housemastersByHouse} sessionOptions={sessionOptions} />
        )}

        {justEnrolled && createPortal(
          <div onClick={() => setJustEnrolled(null)} style={{ position:'fixed', inset:0, background:'rgba(11,30,61,.55)', zIndex:99998, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
            <div onClick={e => e.stopPropagation()} style={{ background:'#fff', borderRadius:18, padding:'26px 28px', width:'min(440px,100%)', textAlign:'center', boxShadow:'0 30px 80px -20px rgba(0,0,0,.5)', fontFamily:"'Inter','Segoe UI',system-ui,sans-serif" }}>
              <div style={{ width:56, height:56, borderRadius:'50%', background:'#E8F7EE', color:'#15803D', display:'flex', alignItems:'center', justifyContent:'center', fontSize:28, margin:'0 auto 12px' }}>✓</div>
              <div style={{ fontSize:19, fontWeight:700, color:'#0B1E3D' }}>Admission confirmed</div>
              <div style={{ fontSize:13, color:'#475569', margin:'6px 0 18px', lineHeight:1.5 }}><b>{justEnrolled.name}</b> (GCC-{justEnrolled.gcc}) is now a student. Print the admission confirmation & registration form for the family to sign and keep.</div>
              {justEnrolled.pin && (
                <div style={{ background:'#F3F6FA', border:'1px solid #CBD5E3', borderRadius:10, padding:'10px 14px', margin:'0 0 14px', textAlign:'left' }}>
                  <div style={{ fontSize:10.5, fontWeight:800, letterSpacing:'.1em', color:'#64748B' }}>PARENT PORTAL LOGIN</div>
                  <div style={{ fontSize:13, color:'#0B1E3D', marginTop:2 }}>GCC-{justEnrolled.gcc} · PIN <b className="mono" style={{ fontSize:18, letterSpacing:'.14em' }}>{justEnrolled.pin}</b></div>
                  <div style={{ fontSize:11, color:'#7B8AA0', marginTop:2 }}>Shown only now and on the printed form — it is stored hashed and cannot be looked up later.</div>
                </div>)}
              {justEnrolled.notes?.length > 0 && (
                <ul style={{ textAlign:'left', fontSize:12, color:'#8A4B08', background:'#FFF8EC', border:'1px solid #F2D9A8', borderRadius:10, padding:'8px 12px 8px 28px', margin:'0 0 14px' }}>
                  {justEnrolled.notes.map((n, i) => <li key={i} style={{ marginBottom:3 }}>{n}</li>)}
                </ul>)}
              <div style={{ display:'flex', gap:10, justifyContent:'center', flexWrap:'wrap' }}>
                <button type="button" onClick={() => { printConfirmation(justEnrolled, { parentPin: justEnrolled.pin }); setJustEnrolled(null) }} style={{ padding:'11px 22px', borderRadius:10, border:0, background:'#0B1E3D', color:'#fff', fontWeight:700, fontSize:13.5, cursor:'pointer' }}>🖨 Print admission form</button>
                <button type="button" onClick={() => setJustEnrolled(null)} style={{ padding:'11px 20px', borderRadius:10, border:'1px solid #CBD5E3', background:'#fff', color:'#475569', fontWeight:700, fontSize:13.5, cursor:'pointer' }}>Later</button>
              </div>
              <div style={{ fontSize:11, color:'#7B8AA0', marginTop:12 }}>You can reprint it any time from the application's Detail panel.</div>
            </div>
          </div>, document.body)}

        {lockerFor && (
          <StudentLocker student={lockerFor.student} app={lockerFor.app} userName={getSessionInfo().userName}
            canWrite={checkPermission(userRole, 'update')} canVerify={checkPermission(userRole, 'update')} canDelete={checkPermission(userRole, 'delete')}
            onClose={() => setLockerFor(null)} onPrintApplication={a => printApplicationReceipt(a)} onOpenLedger={g => { setLockerFor(null); openStudentLedger(g) }} />
        )}

        {/* Detail panel */}
        {detailApp && (
          <DetailPanel a={detailApp} link={studentLinks.get(String(parseInt(detailApp.gcc)))} onNavigate={onNavigate} onSyncFromStudent={g => handleSyncFromStudents([g]).then(() => setDetailApp(null))} onOpenLocker={() => openLocker(detailApp)} onPrintConfirmation={() => printConfirmation(detailApp)} onClose={()=>setDetailApp(null)} onAddNote={handleAddNote} darkMode={darkMode} role={userRole} housemastersByHouse={housemastersByHouse} />
        )}

        {/* Quick-edit row */}
        {quickEditApp && (
          <QuickEditRow a={quickEditApp} onSave={handleQuickEdit} onCancel={()=>setQuickEditApp(null)} />
        )}

        {/* Advanced Search */}
        {showAdvSearch && (
          <AdvancedSearch filters={advFilters} onChange={f=>{setAdvFilters(f);setShowAdvSearch(false)}} onClose={()=>setShowAdvSearch(false)} apps={apps} />
        )}

        {/* Filter Panel */}
        <div className="pro-panel" style={isMobile ? { padding:'12px 14px' } : undefined}>
          {sessionOptions.length > 0 && (
            <PillStrip label="Session" options={sessionOptions} value={filterSession} onChange={setSession} colorFn={()=>T.indigo[600]} />
          )}
          {courseOptions.length > 0 && (
            <PillStrip label="Course" options={courseOptions} value={filterCourse} onChange={setCourse} colorFn={c=>COURSE_STRUCTURE[c]?.color||T.slate[500]} />
          )}
          <PillStrip label="Students" options={['Any issue', ...['No student record','Student not Enrolled','Status differs','Fields differ','Duplicate GCC'].filter(l => Object.entries(LINK_LABEL).some(([k, v]) => v === l && linkCounts[k]))]} value={filterLink} onChange={setFilterLink}
            colorFn={o => o === 'Any issue' ? T.rose[600] : T.amber[600]}
            countFn={o => o === 'Any issue' ? linkCounts.issues : (linkCounts[Object.keys(LINK_LABEL).find(k => LINK_LABEL[k] === o)] || 0)} />
          {linkCounts.diff > 0 && checkPermission(userRole, 'update') && (
            <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', fontSize:11.5, color:T.slate[600] }}>
              <span>{linkCounts.diff} application{linkCounts.diff > 1 ? 's' : ''} are out of date with their student record.</span>
              <button type="button" onClick={() => handleSyncFromStudents(filtered.filter(x => studentLinks.get(String(parseInt(x.gcc)))?.state === 'diff').map(x => x.gcc))}
                style={{ padding:'4px 12px', borderRadius:99, border:`1px solid ${T.amber[200]}`, background:T.amber[50], color:T.amber[700], fontSize:11, fontWeight:800, cursor:'pointer' }}>
                ⬆ Update the {filtered.filter(x => studentLinks.get(String(parseInt(x.gcc)))?.state === 'diff').length} shown from Students
              </button>
            </div>
          )}
          {(() => {
            const pc = pendingConcessions()
            return pc.length > 0 && (
              <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', fontSize:11.5, color:T.slate[600] }}>
                <span>{new Set(pc.map(r => r.gcc)).size} enrolled student{new Set(pc.map(r => r.gcc)).size > 1 ? 's have' : ' has'} a scholarship / concession on the application that Fees does not apply yet.</span>
                <button type="button" onClick={handleApplyConcessions}
                  style={{ padding:'4px 12px', borderRadius:99, border:`1px solid ${T.amber[200]}`, background:T.amber[50], color:T.amber[700], fontSize:11, fontWeight:800, cursor:'pointer' }}>
                  ⬆ Apply {pc.length} to Fees (admin)
                </button>
              </div>)
          })()}
          {(() => {
            const missing = scopedApps.filter(x => !x.photoUrl && !x.studentPhotoUrl).length
            const restorable = scopedApps.filter(x => !x.photoUrl && x.studentPhotoUrl && x.studentPhotoSaved).length
            return (
              <>
                <PillStrip label="Photo" options={['Missing', 'Has photo']} value={filterPhoto} onChange={setFilterPhoto}
                  countFn={o => o === 'Missing' ? missing : scopedApps.length - missing} />
                {restorable > 0 && checkPermission(userRole, 'update') && (
                  <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', fontSize:11.5, color:T.slate[600] }}>
                    <span>{restorable} application{restorable > 1 ? 's have' : ' has'} no photo, but the linked student does.</span>
                    <button type="button" onClick={handleRestorePhotos}
                      style={{ padding:'4px 12px', borderRadius:99, border:`1px solid ${T.amber[200]}`, background:T.amber[50], color:T.amber[700], fontSize:11, fontWeight:800, cursor:'pointer' }}>
                      ⬆ Restore {restorable} photo{restorable > 1 ? 's' : ''} from Students
                    </button>
                  </div>
                )}
              </>
            )
          })()}
          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
            <button type="button" className={'pro-chip' + (showMoreFilters ? ' on' : '')} onClick={() => setShowMoreFilters(v => !v)}>
              {showMoreFilters ? '▾' : '▸'} More filters{[filterSubtype, filterHostel, filterHouse].filter(f => f !== 'All').length > 0 && <em>{[filterSubtype, filterHostel, filterHouse].filter(f => f !== 'All').length}</em>}
            </button>
            <span style={{ fontSize:11, color:P.mute }}>Batch · Hostel · House</span>
          </div>
          {showMoreFilters && (<>
          {subtypeOptions.length > 0 && (
            <PillStrip label="Batch" options={subtypeOptions} value={filterSubtype} onChange={setSubtype} colorFn={()=>T.violet[600]} />
          )}
          <PillStrip label="Hostel" options={HOSTEL_TYPES} value={filterHostel} onChange={setHostel} colorFn={h=>HOSTEL_STYLES[h]?.color||T.slate[500]} />
          <PillStrip label="House" options={HOUSES_LIST} value={filterHouse} onChange={setFilterHouse} colorFn={()=>T.sky[600]}
            countFn={h => houseCounts[h]||0} />
          </>)}

          <div style={{ display:'flex', flexDirection:isMobile?'column':'row', gap:isMobile?8:10, alignItems:isMobile?'stretch':'center', flexWrap:isMobile?'nowrap':'wrap' }}>
            <div style={{ flex:1, minWidth:200, position:'relative' }}>
  <span style={{ position:'absolute', left:13, top:'50%', transform:'translateY(-50%)', color:N.muted, fontSize:13, pointerEvents:'none' }}>🔍</span>
  <input ref={searchRef} value={search} onChange={e=>setSearch(e.target.value)}
    placeholder="Search name, GCC, phone, house…"
    style={{ ...styles.inp, paddingLeft:38 }} />
</div>
<button onClick={()=>setShowAdvSearch(v=>!v)}
  style={{ padding:'9px 14px', borderRadius:12, border:'none', background:N.bg, boxShadow:Object.keys(advFilters).filter(k=>advFilters[k]).length>0?N.inset('sm'):N.shadow('sm'), color:Object.keys(advFilters).filter(k=>advFilters[k]).length>0?N.violet:N.muted2, fontSize:12, fontWeight:700, cursor:'pointer', whiteSpace:'nowrap', transition:'all .15s' }}>
  🔎 Advanced{Object.keys(advFilters).filter(k=>advFilters[k]).length>0?` (${Object.keys(advFilters).filter(k=>advFilters[k]).length})`:''}</button>

            {isMobile ? (
  <select value={sortBy} onChange={e=>setSortBy(e.target.value)} style={{ ...styles.inp, fontSize:12 }}>
    <option value="gcc">Sort: GCC No.</option>
    <option value="name">Sort: Name</option>
    <option value="created_at">Sort: Date</option>
    <option value="status">Sort: Status</option>
  </select>
) : (
  <SortControl sortBy={sortBy} sortDir={sortDir} onChange={(k,d)=>{setSortBy(k);setSortDir(d)}} />
)}

            <div style={{ position:'relative' }}>
              <button onClick={()=>setShowPresets(v=>!v)}
                style={{ padding:'8px 14px', borderRadius:8, border:`1px solid ${T.slate[200]}`, background:card, color:T.slate[600], fontSize:12, fontWeight:700, cursor:'pointer' }}>
                💾 Presets
              </button>
              {showPresets && (
                <div style={{ position:'absolute', top:'100%', right:0, zIndex:200, background:'#fff', border:`1px solid ${T.slate[200]}`, borderRadius:10, padding:12, width:220, boxShadow:'0 8px 24px rgba(0,0,0,.12)', marginTop:4 }}>
                  {Object.keys(presets).length === 0 && <div style={{ fontSize:12, color:T.slate[400], marginBottom:8 }}>No saved presets</div>}
                  {Object.entries(presets).map(([name,f]) => (
                    <div key={name} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6 }}>
                      <button onClick={()=>{setAdvFilters(f);setSession(f._session||'All');setCourse(f._course||'All');setFilter(f._status||'All');setShowPresets(false)}}
                        style={{ fontSize:12, color:T.indigo[600], fontWeight:700, background:'none', border:'none', cursor:'pointer', textAlign:'left' }}>{name}</button>
                      <button onClick={()=>removePreset(name)} style={{ fontSize:11, color:T.rose[500], background:'none', border:'none', cursor:'pointer' }}>✕</button>
                    </div>
                  ))}
                  <div style={{ borderTop:`1px solid ${T.slate[100]}`, marginTop:8, paddingTop:8 }}>
                    <div style={{ fontSize:11, color:T.slate[400], marginBottom:4 }}>Save current filters as:</div>
                    <input placeholder="Preset name…" style={{ ...styles.inp, fontSize:11, marginBottom:6 }} id="preset-name-inp" />
                    <button onClick={()=>{
                      const name = document.getElementById('preset-name-inp').value.trim()
                      if (name) { savePreset(name, { ...advFilters, _status:filterStatus, _session:filterSession, _course:filterCourse }); setShowPresets(false) }
                    }} style={{ width:'100%', padding:'6px', borderRadius:7, background:T.indigo[600], color:'#fff', border:'none', fontSize:12, fontWeight:700, cursor:'pointer' }}>Save Preset</button>
                  </div>
                </div>
              )}
            </div>

            {activeFilters > 0 && (
              <button onClick={clearAll} style={{ padding:'8px 16px', borderRadius:8, border:`1px solid ${T.rose[200]}`, background:T.rose[50], color:T.rose[600], fontSize:12, fontWeight:700, cursor:'pointer', whiteSpace:'nowrap' }}>
                ✕ Clear {activeFilters} filter{activeFilters>1?'s':''}
              </button>
            )}
            <span style={{ fontSize:12, color:T.slate[400], fontWeight:500, whiteSpace:'nowrap' }}>{filtered.length} of {apps.length} applicants</span>
          </div>
        </div>

        {/* Select-all bar */}
        {filtered.length > 0 && (
  <div style={{ display:'flex', flexWrap:'wrap', alignItems:'center', gap:isMobile?6:10, marginBottom:10, fontSize:12, color:N.muted2 }}>
            <input type="checkbox" checked={selectedIds.size===filtered.length&&filtered.length>0} onChange={toggleSelectAll} style={{ cursor:'pointer' }} />
            <span onClick={toggleSelectAll} style={{ cursor:'pointer' }}>Select all {filtered.length}</span>
            {selectedIds.size>0 && <span style={{ color:T.indigo[600], fontWeight:700 }}>{selectedIds.size} selected</span>}
            {selectedIds.size>0 && (
              <>
                <button onClick={()=>{ secureExport(selectedApps, `GNSI_Selected_${new Date().toISOString().slice(0,10)}.csv`) }}
                  style={{ padding:'4px 10px', borderRadius:6, background:T.sky[50], color:T.sky[600], border:`1px solid ${T.sky[200]}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>Export Selected</button>
                <button onClick={()=>securePrint(selectedApps)}
                  style={{ padding:'4px 10px', borderRadius:6, background:T.indigo[50], color:T.indigo[600], border:`1px solid ${T.indigo[200]}`, fontSize:11, fontWeight:700, cursor:'pointer' }}>Print Selected</button>
                <button onClick={()=>secureWABlast(selectedApps)}
                  style={{ padding:'4px 10px', borderRadius:6, background:'#E7FBE9', color:'#128C7E', border:'1px solid #A7F0BA', fontSize:11, fontWeight:700, cursor:'pointer' }}>WA Blast</button>
              </>
            )}
          </div>
        )}

        {/* Bulk Action Bar */}
        <BulkBar
          selected={[...selectedIds]} total={filtered.length}
          onClear={clearSelection}
          onBulkStatus={handleBulkStatus}
          onBulkHouse={handleBulkHouse}
          onBulkDelete={handleBulkDelete}
          onBulkEnroll={()=>showToast('Select enrolled-ready applicants first',T.amber[600])}
          onBulkExport={()=>secureExport(selectedApps, `GNSI_Bulk_${Date.now()}.csv`)}
          onBulkPrint={()=>securePrint(selectedApps)}
          onBulkWA={()=>secureWABlast(selectedApps)}
        />

        {/* List / Table */}
        {filtered.length > 0 ? (
          layoutMode === 'table' ? (
            <div style={{ background:P.card, border:`1px solid ${P.line}`, borderRadius:18, overflow:'auto', maxHeight:'72vh', WebkitOverflowScrolling:'touch' }}>
              <table className="pro-table">
                <thead>
                  <tr>
                    <th style={{ padding:'10px 10px', textAlign:'left', color:T.slate[400], fontSize:11 }}>
                      <input type="checkbox" checked={selectedIds.size===filtered.length} onChange={toggleSelectAll} style={{ cursor:'pointer' }} />
                    </th>
                    {['GCC','Adm No','Name','Course','Class','House','Hostel','Session','Status','Phone','Actions'].map(h=>(
                      <th key={h} style={{ padding:'10px 10px', textAlign:'left', fontWeight:700, color:T.slate[500], fontSize:11, textTransform:'uppercase', letterSpacing:'.05em' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(a => (
                    <AppCard key={a.id} a={a} link={studentLinks.get(String(parseInt(a.gcc)))} onLocker={openLocker} onConfirm={printConfirmation} cols={cols} selected={selectedIds.has(a.id)} onSelect={toggleSelect}
                      onEdit={app=>{setEditing(app);setFormOpen(true)}} onDelete={handleDelete} onAdmit={handleAdmit}
                      onEnroll={handleEnroll} onOpenFee={setFeePanel} onQuickEdit={setQuickEditApp}
                      onDetail={openDetail} onWAMsg={a=>secureWABlast([a])} tableMode darkMode={darkMode} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : layoutMode === 'kanban' ? (
            <KanbanBoard apps={filtered} cols={cols} onAdmit={handleAdmit} onEnroll={handleEnroll}
              onOpenFee={setFeePanel} onDetail={openDetail} isMobile={isMobile} />
          ) : layoutMode === 'gallery' ? (
            <GalleryGrid apps={filtered} onDetail={openDetail} onSelect={toggleSelect}
              selectedIds={selectedIds} isMobile={isMobile} isTablet={isTablet} />
          ) : (
            <div style={{ display:'grid', gridTemplateColumns:isMobile?'1fr':isTablet?'repeat(2,1fr)':'repeat(auto-fill,minmax(min(340px,100%),1fr))', gap:isMobile?12:14, alignItems:'start', minWidth:0, width:'100%' }}>
              {filtered.map(a => (
                <div key={a.id}>
                  {duplicateGCCs.has(a.gcc) && (
                    <div style={{ fontSize:11, color:T.rose[600], fontWeight:700, padding:'3px 10px', background:T.rose[50], borderRadius:6, marginBottom:3, display:'inline-block' }}>
                      ⚠ Possible duplicate detected
                    </div>
                  )}
                  {a.status==='Waitlisted' && waitlistPositions[a.gcc] && (
                    <div style={{ fontSize:11, color:T.slate[500], fontWeight:700, marginBottom:2 }}>Waitlist #{waitlistPositions[a.gcc]}</div>
                  )}
                  <AppCard a={a} link={studentLinks.get(String(parseInt(a.gcc)))} onLocker={openLocker} onConfirm={printConfirmation} cols={cols} selected={selectedIds.has(a.id)} onSelect={toggleSelect}
                    onEdit={app=>{setEditing(app);setFormOpen(true)}} onDelete={handleDelete} onAdmit={handleAdmit}
                    onEnroll={handleEnroll} onOpenFee={setFeePanel} onQuickEdit={setQuickEditApp}
                    onDetail={openDetail} onWAMsg={a=>secureWABlast([a])} tableMode={false} darkMode={darkMode} canDelete={checkPermission(userRole,'delete')} />
                </div>
              ))}
            </div>
          )
        ) : (
          <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:'80px 20px', textAlign:'center' }}>
  <div style={{ width:72, height:72, borderRadius:20, background:N.bg, boxShadow:N.shadow('lg'), display:'flex', alignItems:'center', justifyContent:'center', fontSize:32, marginBottom:18 }}>📭</div>
  <div style={{ fontSize:16, fontWeight:800, color:N.text, marginBottom:6 }}>{apps.length===0?'No applications yet':'No results found'}</div>
  <p style={{ fontSize:13, color:N.muted2, maxWidth:'36ch', lineHeight:1.6, margin:'0 0 20px' }}>
              {apps.length===0?'Click "+ New Application" to add your first applicant.':'Try adjusting your search or clearing the filters.'}
            </p>
            {activeFilters>0 && <button onClick={clearAll} style={{ padding:'11px 24px', borderRadius:13, background:N.bg, boxShadow:N.shadow('md'), color:N.rose, border:'none', fontSize:13, fontWeight:800, cursor:'pointer', transition:'box-shadow .15s' }} onMouseEnter={e=>e.currentTarget.style.boxShadow=N.inset('md')} onMouseLeave={e=>e.currentTarget.style.boxShadow=N.shadow('md')}>✕ Clear all filters</button>}
{apps.length===0 && <button onClick={()=>setFormOpen(true)} style={{ padding:'11px 24px', borderRadius:13, background:`linear-gradient(135deg,${N.navy},${N.navyLight})`, color:'#fff', border:'none', fontSize:13, fontWeight:700, cursor:'pointer', boxShadow:'0 4px 14px rgba(29,29,31,.25)' }}>+ New Application</button>}
          </div>
        )}

        {filtered.length > 200 && (
          <div style={{ marginTop:12, textAlign:'center', fontSize:12, color:T.slate[400] }}>
            Showing all {filtered.length} records · Switch to Table View for better performance with large lists
          </div>
        )}
        </div>
        )}
      </div>
    </>
  )
}
