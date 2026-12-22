// Students.jsx — GNSI Portal · Redesigned UI
// Premium institute management software design
// Preserves all logic, security fixes, and mobile patches from original
// Only the visual layer is replaced.

import { sameSession } from './lib/sessionMove'
import { printFeeReceipt } from './premiumReceipt'
import { DISTRICT_OPTIONS, CASTES } from './lib/studentFields'
import { CertificateDialog } from './certificateKit'
import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import FeeCollectionModal from './FeeCollectionModal'
import { getFlatFeeAmtSync, getFeeRates, getSessionYear, collectFee, rcptNo, gccStr as gccStrFee, printScholarshipRequestForm, printScholarshipApprovalCertificate } from './feeEngine'
import { useAuth } from './AuthContext'
import { PersonalAccountantButton } from './personalAccountant'
import { staffDB } from './staffDB'
import { getActiveStudents, getAllStudents } from './studentQueries'
import { compressImage, sizeNote } from './lib/imageCompress'
import { allocateStudent, vacateStudent, bulkAllocateStudents } from './hostelAllocation'
import { isAdminRole } from './roles'
import { requestChange, decideRequest } from './courseModeRpc'
import { sessionMonths, monthLabel } from './lib/courseModeChange'
import { confirmFeeMonthOpen } from './monthLock'
import { courseOf, batchOf, canonicalBatch, isStandardBatch, courseStructure, handoffToAttendance, takeStudentsHandoff, handoffToAdmissions, handoffToFees } from './courseMap'
import { openStudentLedger } from './ledgerLink'
import { useLiveCourseBatches } from './useLiveCourseBatches'
import { rebrandReport } from './reportKit'
import StudentCourseCheck from './StudentCourseCheck'
import StudentsDesk from './StudentsDesk'
import ExamDialogHost from './ExamDialogs'
import { pushRecentStudent } from './studentsRecent'
import { askConfirm, askInput } from './examShared'
import { auditStudents, KEY_TRACK } from './examCourseAudit'

// ── Live-refresh listener for the Attendance module's save event ──────────
// Attendance.jsx dispatches window CustomEvent 'gnsi:attendance-updated'
// right after a Mark-tab save completes. This file has no import
// relationship to Attendance.jsx (same pattern as the sendPushToStaffId /
// openWhatsApp helpers duplicated across modules elsewhere in the portal),
// so the listener is a small self-contained copy rather than a shared
// import — the event name string is the actual contract between the two.
// Without this, attendance % anywhere in Students.jsx (cards, dashboard,
// detail drawer, reports) only refreshed on a full page reload or when the
// `students` list itself changed — never when someone just marked today's
// roll call.
const ATTENDANCE_UPDATED_EVENT = 'gnsi:attendance-updated'
function useAttendanceUpdatedListener(callback) {
  useEffect(() => {
    const handler = (e) => callback(e.detail)
    window.addEventListener(ATTENDANCE_UPDATED_EVENT, handler)
    return () => window.removeEventListener(ATTENDANCE_UPDATED_EVENT, handler)
     
  }, [callback])
}

// Companion broadcast — tells Attendance.jsx's Mark tab (which now reads
// its roll-call roster live from the `students` table) to refetch the
// instant a student is archived, restored, or has their course/batch
// changed here. Without this, a student removed or moved in Students.jsx
// would still show up in an already-open Mark roster until the teacher
// re-picked the course/batch dropdown.
const STUDENTS_UPDATED_EVENT = 'gnsi:students-updated'
function broadcastStudentsUpdate(detail) {
  try { window.dispatchEvent(new CustomEvent(STUDENTS_UPDATED_EVENT, { detail })) } catch (e) {
    console.error('broadcastStudentsUpdate failed:', e)
  }
}

// ── Pagination-safe, chunked fetch — Supabase/PostgREST caps a single
//    .select() at 1000 rows regardless of .in() filters, and a large .in()
//    list (hundreds of GCC numbers) risks hitting URL-length limits on GET.
//    adm_fee_collections / adm_flat_fees / adm_course_fees can each exceed
//    1000 rows across 400+ students, so every fetch against them MUST page
//    through .range() and chunk the .in() list, or the newest payments
//    silently vanish from the Fee record modal — exactly the bug reported
//    against THANGJAM REDY SINGH's July 2026 course fee.
// Columns read when a student's payment list is needed.
const FEE_SELECT={
  adm:'adm_app_id,amount_paid,pay_date,fee_type,description,pay_mode,receipt_no,collected_by,txn_ref',
  flat:'adm_app_id,amount,pay_date,month,year,pay_mode,hostel_type,receipt_no,collected_by,txn_ref',
  crs:'adm_app_id,amount_paid,pay_date,course,for_month,year,pay_mode,receipt_no,collected_by,txn_ref',
}
let feeRpcMissing=false   // the fee_totals_by_student migration has not been run on this database

async function fetchAllByIn(table, { select = '*', inCol, inValues = [], filters = [] } = {}) {
  const PAGE = 1000
  const CHUNK = 150
  let all = []
  for (let i = 0; i < inValues.length; i += CHUNK) {
    const chunk = inValues.slice(i, i + CHUNK)
    let from = 0
    while (true) {
      let q = supabase.from(table).select(select).in(inCol, chunk)
      for (const [col, op, val] of filters) q = q[op](col, val)
      q = q.order('id').range(from, from + PAGE - 1)   // id breaks ties so pages never skip or repeat rows
      const { data, error } = await q
      if (error) { console.error(`fetchAllByIn(${table}) error:`, error.message); break }
      all = all.concat(data || [])
      if (!data || data.length < PAGE) break
      from += PAGE
    }
  }
  return all
}

// Per-GCC paid total, last payment date and the full itemised payment list, from the three fee tables' rows.
function buildFeeAggregates(admRes,flatRes,crsfRes){
  const totals={},lastPaid={},history={}
  const pushHist=(gcc,row)=>{if(!history[gcc])history[gcc]=[];history[gcc].push(row)}
  ;(admRes||[]).forEach(r=>{totals[r.adm_app_id]=(totals[r.adm_app_id]||0)+Number(r.amount_paid||0);if(!lastPaid[r.adm_app_id]||r.pay_date>lastPaid[r.adm_app_id])lastPaid[r.adm_app_id]=r.pay_date;pushHist(r.adm_app_id,{amount:Number(r.amount_paid||0),payment_date:r.pay_date,type:r.fee_type||'Admission Fee',desc:r.description||'',mode:r.pay_mode||'',rcpt:{receipt_no:r.receipt_no,collected_by:r.collected_by,txn_ref:r.txn_ref,particulars:r.description||'Admission / Kit Fee',period:'One-time',category:'Admission & Kit'}})})
  ;(flatRes||[]).forEach(r=>{totals[r.adm_app_id]=(totals[r.adm_app_id]||0)+Number(r.amount||0);if(!lastPaid[r.adm_app_id]||r.pay_date>lastPaid[r.adm_app_id])lastPaid[r.adm_app_id]=r.pay_date;pushHist(r.adm_app_id,{amount:Number(r.amount||0),payment_date:r.pay_date,type:'Flat Fee',desc:`${r.month||''} ${r.year||''}`.trim(),mode:r.pay_mode||'',rcpt:{receipt_no:r.receipt_no,collected_by:r.collected_by,txn_ref:r.txn_ref,particulars:'Monthly Flat Fee',period:`${r.month||''} ${r.year||''}`.trim()||'—',category:r.hostel_type||'Hostel'}})})
  ;(crsfRes||[]).forEach(r=>{totals[r.adm_app_id]=(totals[r.adm_app_id]||0)+Number(r.amount_paid||0);if(!lastPaid[r.adm_app_id]||r.pay_date>lastPaid[r.adm_app_id])lastPaid[r.adm_app_id]=r.pay_date;pushHist(r.adm_app_id,{amount:Number(r.amount_paid||0),payment_date:r.pay_date,type:'Course Fee',desc:`${r.course||''} ${r.for_month||''} ${r.year||''}`.trim(),mode:r.pay_mode||'',rcpt:{receipt_no:r.receipt_no,collected_by:r.collected_by,txn_ref:r.txn_ref,particulars:`Course Fee${r.course?' — '+r.course:''}`,period:`${r.for_month||''} ${r.year||''}`.trim()||'—',category:r.course||'Course'}})})
  return {totals,lastPaid,history}
}

// ─── Formatters ───────────────────────────────────────────────────────────────
const fmt  = n => Number(n||0).toLocaleString('en-IN')
const fmtD = d => d ? new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'2-digit'}) : '—'
const fmtM = d => d ? new Date(d).toLocaleDateString('en-IN',{month:'short',year:'numeric'}) : '—'

// ─── Design System ─────────────────────────────────────────────────────────────
// Premium light-first design with dark mode support
// Inspired by Veeva, Salesforce Education Cloud, Classter
const T = {
  // Surfaces
  bg:           'var(--bg)',
  surface:      'var(--surface)',
  surface2:     'var(--surface2)',
  surfaceHover: 'var(--surface-hover)',
  // Text
  text1:  'var(--text1)',
  text2:  'var(--text2)',
  text3:  'var(--text3)',
  text4:  'var(--text4)',
  // Borders
  border:  'var(--border)',
  border2: 'var(--border2)',
  // Brand
  brand:      '#1e3a6e',
  brandLight: 'var(--brand-light)',
  brandBorder:'var(--brand-border)',
  brandText:  '#132a4f',
  // Premium accents — navy + antique gold, shared with Store / POS / C&M
  navy:       '#132a4f',
  navy2:      '#1e3a6e',
  gold:       '#b8923a',
  goldLight:  '#f6efdc',
  goldBorder: '#e9d9b0',
  serif:      "'Fraunces',Georgia,serif",
  // Semantic
  green:        '#059669', greenLight:'#ECFDF5', greenBorder:'#A7F3D0', greenText:'#065F46',
  amber:        '#D97706', amberLight:'#FFFBEB', amberBorder:'#FDE68A', amberText:'#92400E',
  red:          '#DC2626', redLight:'#FEF2F2',   redBorder:'#FECACA',   redText:'#991B1B',
  violet:       '#7C3AED', violetLight:'#F5F3FF', violetBorder:'#DDD6FE', violetText:'#5B21B6',
  sky:          '#0284C7', skyLight:'#F0F9FF',   skyBorder:'#BAE6FD',   skyText:'#0C4A6E',
  teal:         '#0D9488', tealLight:'#F0FDFA',  tealBorder:'#99F6E4',  tealText:'#134E4A',
  rose:         '#E11D48', roseLight:'#FFF1F2',  roseBorder:'#FECDD3',  roseText:'#9F1239',
  orange:       '#EA580C', orangeLight:'#FFF7ED',orangeBorder:'#FED7AA',orangeText:'#9A3412',
  // Shadows
  shadow:  'var(--shadow)',
  shadow2: 'var(--shadow2)',
  // Radii
  r4:'5px', r6:'8px', r8:'10px', r10:'12px', r12:'14px', r16:'18px', r20:'22px', r24:'999px',
}

// Minimal inline icon set — used in page chrome (header, tabs, toolbar) to
// replace emoji with a consistent, professional stroke-icon look. Emoji stay
// inside student-facing cards/badges where they read as friendly, not chrome.
const SIcon = {
  layers:   (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 13 9 5 9-5"/></svg>,
  search:   (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>,
  home:     (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v9a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1v-9"/></svg>,
  users:    (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6"/><circle cx="17" cy="9" r="2.6"/><path d="M15 14.3c2.7.4 4.6 2.3 5 5.7"/></svg>,
  check:    (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="5" width="16" height="16" rx="3"/><path d="M8 11.5l2.4 2.5L16 8.5"/></svg>,
  refresh:  (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 4v5h5M20 20v-5h-5"/><path d="M5.5 15A8 8 0 0 0 20 12M18.5 9A8 8 0 0 0 4 12"/></svg>,
  plus:     (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14"/></svg>,
  download: (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 4v11m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2"/></svg>,
  fileText: (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M7 3.5h7L18 8v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z"/><path d="M14 3.5V8h4M9 12h6M9 15.5h6"/></svg>,
  archive:  (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="4" width="17" height="4.2" rx="1"/><path d="M5 8.2V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.2"/><path d="M10 12.5h4"/></svg>,
  merge:    (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 4v6a4 4 0 0 0 4 4h4"/><path d="M8 20v-6"/><path d="m13 6 3-2 3 2M13 16l3 2 3-2"/></svg>,
  rotate:   (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 4v5h5"/><path d="M4.6 15A8 8 0 1 0 6 6.3L4 9"/></svg>,
  x:        (p={}) => <svg viewBox="0 0 24 24" width={p.size||16} height={p.size||16} fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18"/></svg>,
}

// CSS Variables injected once
const CSS_VARS = `
  :root {
    --bg: #f7f5f0;
    --surface: #FFFFFF;
    --surface2: #f3f0e8;
    --surface-hover: #faf8f3;
    --text1: #0f1b2e;
    --text2: #2c3a52;
    --text3: #5d6b82;
    --text4: #98a2b3;
    --border: #e8e3d8;
    --border2: #d9d2c2;
    --brand-light: #eef2f9;
    --brand-border: #c9d4e8;
    --shadow: 0 1px 2px rgba(19,42,79,.05), 0 2px 8px rgba(19,42,79,.04);
    --shadow2: 0 12px 32px -8px rgba(19,42,79,.18), 0 4px 10px rgba(19,42,79,.06);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0a1220;
      --surface: #111c30;
      --surface2: #0d1628;
      --surface-hover: #15223a;
      --text1: #eef1f6;
      --text2: #c8d0de;
      --text3: #93a0b6;
      --text4: #647189;
      --border: #1c2a44;
      --border2: #2a3b5a;
      --brand-light: rgba(122,153,214,.14);
      --brand-border: rgba(122,153,214,.32);
      --shadow: 0 1px 3px rgba(0,0,0,.35), 0 1px 2px rgba(0,0,0,.2);
      --shadow2: 0 16px 36px -8px rgba(0,0,0,.6), 0 4px 10px rgba(0,0,0,.3);
    }
  }
`

// ─── Constants (unchanged) ────────────────────────────────────────────────────
const COURSES      = ['All','Sainik','Navodaya','Foundation','Combined Course']
const HOSTEL_TYPES = ['All','Boarder','Day Scholar','Day Boarder']
const STATUSES     = ['All','Active','Inactive','Passed Out','Withdrawn','Dropout']
const GENDERS      = ['All','Male','Female']
const shortSession = back => { const y = Number(String(getSessionYear()).slice(0, 4)) + back; return `${y}-${String(y + 1).slice(2)}` }
// last two sessions, this one and next — follows the calendar, so a new year needs no code change
const SESSIONS     = [shortSession(-2), shortSession(-1), shortSession(0), shortSession(1)]
const SUBJECTS     = ['Mathematics','Science','English','Social Studies','Hindi','GK','Reasoning']
const BATCH_CAPACITY = 80
const MAX_PRESETS  = 20

const ALLOWED_MIME_TYPES = ['application/pdf','image/jpeg','image/png','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']
const ALLOWED_EXTENSIONS = ['.pdf','.jpg','.jpeg','.png','.doc','.docx']
const ALLOWED_IMAGE_MIMES = ['image/jpeg','image/png','image/webp','image/gif']
const ALLOWED_IMAGE_EXTS  = ['.jpg','.jpeg','.png','.webp','.gif']
const MAX_DOC_SIZE_MB = 10

const validateFile = (file, { mimes=ALLOWED_MIME_TYPES, exts=ALLOWED_EXTENSIONS, maxMB=MAX_DOC_SIZE_MB }={}) => {
  if (!file) return 'No file selected.'
  const ext = '.' + file.name.split('.').pop().toLowerCase()
  if (!exts.includes(ext)) return `File type not allowed. Use: ${exts.join(', ')}`
  if (!mimes.includes(file.type)) return 'Invalid file type detected.'
  if (file.size > maxMB*1024*1024) return `File too large. Max ${maxMB}MB.`
  return null
}

const getSignedUrl = async (path, ttl=3600) => {
  const { data, error } = await supabase.storage.from('gnsi').createSignedUrl(path, ttl)
  if (error) throw error
  return data.signedUrl
}

const randomSuffix = () => Math.random().toString(36).slice(2,10)

// ── Student photos ──────────────────────────────────────────────────────────
// Phone-camera originals are big, so the picker accepts large files and shrinks
// them in the browser (lib/imageCompress.js) before anything is uploaded.
const PHOTO_PICK_MAX_MB = 25
const PHOTO_COMPRESS    = { maxDim: 1200, quality: 0.9, targetKB: 300 }
const DOC_COMPRESS      = { maxDim: 1800, quality: 0.9, targetKB: 300 } // scanned documents: keep text readable
const PHOTO_BUCKET      = 'gnsi'
const PHOTO_URL_TTL     = 86400   // seconds; viewing links for private storage photos

// A photo stored in private Supabase Storage is saved as photo_path only. Nothing
// turned that path into an image the page could show, so such photos never
// appeared. This fills photo_url with a temporary viewing link, IN MEMORY ONLY —
// it is never written back to the database.
async function attachPhotoUrls(rows) {
  const need = (rows || []).filter(r => r.photo_path && !r.photo_url)
  if (!need.length) return rows
  try {
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(need.map(r => r.photo_path), PHOTO_URL_TTL)
    if (error || !data) return rows
    const byPath = new Map(data.filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]))
    return rows.map(r => (r.photo_path && !r.photo_url && byPath.get(r.photo_path)) ? { ...r, photo_url: byPath.get(r.photo_path) } : r)
  } catch { return rows }
}

// ═════════════════════════════════════════════════════════════════════════
// STUDENT → APPLICATION FIELD SYNC — mirror of the sync built in
// Admissions.jsx, opposite direction. Self-contained copy since these two
// files share no imports. Same exclusions apply: status is NEVER synced
// (students.status and admissions.status are different vocabularies —
// see Admissions.jsx's ADM_STUDENT_SYNC_FIELDS comment for the full
// reasoning), and only fields confirmed to exist in BOTH tables' real
// schemas are included.
// ═════════════════════════════════════════════════════════════════════════
const STUDENT_ADM_SYNC_FIELDS = [
  // [students column, admissions column]
  ['name', 'applicant_name'],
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

// ── Drift guard — mirror of the one in Admissions.jsx (see its comment for
// full context). Both modules run this on mount; whichever loads second
// compares its own field list against what the other last wrote to
// localStorage and surfaces a loud warning if they've diverged. Never
// blocks anything — a tripwire, not a gate.
function checkSyncFieldDrift(moduleName, fieldPairs, normalizeToStudentAdm) {
  try {
    const STORAGE_KEY = 'gnsi_sync_fields_check_v1'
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
 * Pushes shared fields from a just-saved `students` row into the matching
 * `admissions` row (same gcc_no), if the original application still
 * exists. Never throws — a sync failure must not block the student save
 * that triggered it; errors go to console only.
 */
async function syncStudentToAdmission(gccNo, studentsDbRow) {
  try {
    const { data: existing } = await supabase.from('admissions').select('gcc_no').eq('gcc_no', gccNo).maybeSingle()
    if (!existing) return // no original application on file — nothing to sync to
    const admUpdate = {}
    for (const [stuCol, admCol] of STUDENT_ADM_SYNC_FIELDS) {
      if (studentsDbRow[stuCol] === undefined) continue
      // A photo moved to private storage clears students.photo_url (the photo lives in photo_path). Copying that
      // blank into the application wiped its photo, so a photo is only ever copied when there is one.
      if (stuCol === 'photo_url' && !studentsDbRow[stuCol]) continue
      admUpdate[admCol] = studentsDbRow[stuCol]
    }
    if (Object.keys(admUpdate).length === 0) return
    const { error } = await supabase.from('admissions').update(admUpdate).eq('gcc_no', gccNo)
    if (error) console.error('syncStudentToAdmission failed:', error.message)
  } catch (err) {
    console.error('syncStudentToAdmission failed:', err)
  }
}

// ═════════════════════════════════════════════════════════════════════════
// GUARDED WRITE WRAPPER — the actual fix for "no loophole, ever."
//
// Every earlier fix in this file patched individual call sites that were
// found to skip the admissions sync. That approach has a ceiling: it only
// catches gaps that already exist and get audited — a NEW write added
// later (by anyone, including a future edit to this file) can just as
// easily forget to call syncStudentToAdmission again, and nothing would
// catch it. That's a structural problem, not a call-site problem, so it
// needs a structural fix: route every write to `students` through ONE
// function that updates the row AND syncs it, in the same call, so
// skipping the sync would require deliberately bypassing this wrapper
// rather than just forgetting an extra line.
//
// This does not (and cannot) retroactively rewrite every existing
// `supabase.from('students').update(...)` call in this file — that would
// require also changing every call site's code, which is exactly the
// kind of large mechanical edit worth doing deliberately rather than
// silently. What it DOES do: gives every future write a correct-by-
// construction path, and existing call sites can be moved onto it
// incrementally without behavior changes (the wrapper does exactly what
// each site already did, plus the sync call it may have been missing).
//
// `updateStudentsRows` mirrors supabase's own update/insert shape so it's
// a near drop-in replacement:
//   await updateStudentsRows({ match: {id: eid}, patch: payload })
//   await updateStudentsRows({ match: {id: {in: ids}}, patch: {status} })
// `match` supports either `{ column: value }` (eq) or `{ column: { in: [...] } }`.
async function updateStudentsRows({ match, patch }) {
  let query = supabase.from('students').update(patch)
  for (const [col, val] of Object.entries(match)) {
    query = (val && typeof val === 'object' && 'in' in val) ? query.in(col, val.in) : query.eq(col, val)
  }
  // select gcc_no back so the sync call always has the right key, even for
  // .in() bulk updates spanning students the caller didn't pass gcc_no for.
  const { data, error } = await query.select('id, gcc_no')
  if (error) return { error }
  // Only fire the sync for fields the sync list actually cares about —
  // avoids a pointless round-trip when a caller patches e.g. only `notes`.
  const patchHasSyncedField = STUDENT_ADM_SYNC_FIELDS.some(([stuCol]) => patch[stuCol] !== undefined)
  if (patchHasSyncedField) {
    for (const row of (data || [])) {
      if (row.gcc_no) syncStudentToAdmission(row.gcc_no, patch)
    }
  }
  return { data, error: null }
}

// Compress (unless already done), store in Supabase Storage and point the student
// at it. Last upload wins: photo_url is cleared so the stored photo is the one shown.
// Returns { path, url, note } — url is a temporary viewing link for the page.
async function saveStudentPhoto(student, rawFile, { alreadyCompressed=false }={}) {
  const info = alreadyCompressed
    ? { file: rawFile, before: rawFile.size, after: rawFile.size, changed: false }
    : await compressImage(rawFile, PHOTO_COMPRESS)
  const isJpeg = info.file.type === 'image/jpeg'
  const path = `student_photos/${student.id}_${randomSuffix()}.${isJpeg ? 'jpg' : (info.file.name.split('.').pop() || 'jpg').toLowerCase()}`
  const { error: upErr } = await supabase.storage.from(PHOTO_BUCKET).upload(path, info.file, { upsert: false, contentType: info.file.type })
  if (upErr) throw new Error('Upload failed: ' + (upErr.message || upErr.error || 'storage refused the file'))
  const { error: dbErr } = await updateStudentsRows({ match: { id: student.id }, patch: { photo_path: path, photo_url: null } })
  if (dbErr) { await supabase.storage.from(PHOTO_BUCKET).remove([path]); throw new Error('Save failed: ' + (dbErr.message || 'could not update the student record')) }
  // tidy up the previous stored photo so replaced photos don't pile up
  if (student.photo_path && student.photo_path !== path) supabase.storage.from(PHOTO_BUCKET).remove([student.photo_path]).catch(() => {})
  const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, PHOTO_URL_TTL)
  return { path, url: data?.signedUrl || null, note: alreadyCompressed ? '' : sizeNote(info) }
}

/**
 * Read-only live lookup — returns the original application's status for
 * this GCC No., or null if no admissions row exists (e.g. legacy student
 * predating the admissions module). Never written to; purely for display.
 */
async function getLinkedApplicationStatus(gccNo) {
  try {
    const { data } = await supabase.from('admissions').select('status, created_at').eq('gcc_no', gccNo).maybeSingle()
    return data || null
  } catch (err) {
    console.error('getLinkedApplicationStatus failed:', err)
    return null
  }
}

// ═════════════════════════════════════════════════════════════════════════
// GOOGLE DRIVE PHOTO STORAGE — second option alongside the existing
// Supabase Storage upload above (handlePhotoUpload). Does NOT replace or
// touch that flow — staff choose either. Uses the SAME shared GNSI Drive
// account, Client ID, and "GNSI Admissions Photos" folder as Admissions.jsx,
// so photos uploaded from either module land in one place — but this is a
// self-contained copy of that logic (Students.jsx has no import
// relationship with Admissions.jsx), not a shared function.
//
// Uploaded photos are saved into students.photo_url directly (leaving
// photo_path untouched/null) — the existing Avatar component already
// renders photo_url when present, same as it does for a Supabase-hosted
// photo, so no changes needed there.
// ═════════════════════════════════════════════════════════════════════════
const GOOGLE_DRIVE_CLIENT_ID = '683423605919-vt02fh84rnv4ai9o12qbbuitffvsh9ah.apps.googleusercontent.com'
const GNSI_DRIVE_FOLDER_NAME = 'GNSI Admissions Photos'

let _gisLoadedStudents = false
let _driveAccessTokenStudents = null
let _driveFolderIdStudents = null

function loadGoogleIdentityScriptStudents() {
  return new Promise((resolve, reject) => {
    if (_gisLoadedStudents && window.google?.accounts?.oauth2) { resolve(); return }
    const existing = document.getElementById('gis-script')
    if (existing) { existing.addEventListener('load', () => { _gisLoadedStudents = true; resolve() }); return }
    const script = document.createElement('script')
    script.id = 'gis-script'
    script.src = 'https://accounts.google.com/gsi/client'
    script.onload = () => { _gisLoadedStudents = true; resolve() }
    script.onerror = () => reject(new Error('Failed to load Google Identity Services script'))
    document.head.appendChild(script)
  })
}

function requestDriveAccessTokenStudents() {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) { reject(new Error('Google Identity Services not loaded')); return }
    let settled = false
    const timeoutId = setTimeout(() => {
      if (settled) return
      settled = true
      reject(new Error('Google sign-in timed out — the popup may have been blocked or closed. Please allow popups for this site and try again.'))
    }, 45000)

    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_DRIVE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (resp) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutId)
        if (resp.error) { reject(new Error(resp.error)); return }
        _driveAccessTokenStudents = resp.access_token
        resolve(resp.access_token)
      },
      error_callback: (err) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutId)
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

async function ensureDriveAccessTokenStudents() {
  if (_driveAccessTokenStudents) return _driveAccessTokenStudents
  await loadGoogleIdentityScriptStudents()
  return requestDriveAccessTokenStudents()
}

async function ensureGnsiPhotosFolderStudents(token) {
  if (_driveFolderIdStudents) return _driveFolderIdStudents
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`name='${GNSI_DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  const searchData = await searchRes.json()
  if (searchData.files?.length) { _driveFolderIdStudents = searchData.files[0].id; return _driveFolderIdStudents }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: GNSI_DRIVE_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }),
  })
  const createData = await createRes.json()
  if (!createData.id) throw new Error('Failed to create GNSI Admissions Photos folder in Drive')
  _driveFolderIdStudents = createData.id
  return _driveFolderIdStudents
}

/**
 * Uploads a photo File to the shared GNSI Drive account, named by GCC No.
 * (falling back to student id if no GCC is on file). Returns the direct
 * embeddable thumbnail URL — same format Admissions.jsx uses, confirmed
 * to render reliably in <img src>, unlike Drive's uc?export=view links.
 */
async function uploadPhotoToGoogleDriveStudents(file, identifier) {
  const token = await ensureDriveAccessTokenStudents()
  const folderId = await ensureGnsiPhotosFolderStudents(token)

  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
  const metadata = { name: `GCC-${identifier}.${ext}`, parents: [folderId] }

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

  await fetch(`https://www.googleapis.com/drive/v3/files/${uploadData.id}/permissions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'reader', type: 'anyone' }),
  })

  const url = `https://drive.google.com/thumbnail?id=${uploadData.id}&sz=w1000`
  return { url, fileId: uploadData.id }
}


const COURSE_STRUCTURE = courseStructure({
  Navodaya:         { color:'#2563EB', bg:'#EFF6FF' },
  Sainik:           { color:'#059669', bg:'#ECFDF5' },
  Foundation:       { color:'#7C3AED', bg:'#F5F3FF' },
  'Combined Course':{ color:'#D97706', bg:'#FFFBEB' },
}, { order: ['Navodaya', 'Sainik', 'Foundation', 'Combined Course'] })   // batches come from courseMap's one standard list

const PROMOTION_MAP = { 'Lakshya':'Umeed','Lakshya A':'Umeed','Lakshya B':'Umeed','Achiever':'Leader','Leader':'Champion','Udaan':'Pragati' }
const CLASSES_LIST = ['Achiever','Leader','Champion','Lakshya A','Lakshya B','Lakshya','Umeed','Udaan','Pragati']
const DAY_SCHOLAR_HOUSES = ['Day Scholar']

// Houses will be loaded dynamically from DB
// Fallback only — used before the live `houses` table fetch completes (see
// houseOptions state + loadAll). Kept in sync with the real houses table as
// of this fix; the actual source of truth is always houseOptions once loaded.
let HOUSES_LIST  = ['Dayscholar','Kangla','Kombirei','Koubru','Loktak','Nongin','Sangai','Shiroi','Singgarei','Takhelei']
let HOUSE_COLORS = {
  Kombirei:'#2563EB', Kangla:'#DC2626',  Sangai:'#059669',   Singgarei:'#D97706',
  Loktak:'#7C3AED',   Koubru:'#0284C7',  Shiroi:'#DB2777',   Takhelei:'#EA580C',
  'Block-B':'#64748B','Day Scholar':'#94A3B8',
}

const STATUS_CFG = {
  Active:      { color:'#059669', bg:'#ECFDF5', border:'#A7F3D0', dot:'#10B981', label:'Active' },
  Inactive:    { color:'#D97706', bg:'#FFFBEB', border:'#FDE68A', dot:'#F59E0B', label:'Inactive' },
  'Passed Out':{ color:'#0284C7', bg:'#F0F9FF', border:'#BAE6FD', dot:'#38BDF8', label:'Passed Out' },
  Withdrawn:   { color:'#DC2626', bg:'#FEF2F2', border:'#FECACA', dot:'#F87171', label:'Withdrawn' },
  Dropout:     { color:'#991B1B', bg:'#FEF2F2', border:'#FCA5A5', dot:'#DC2626', label:'Dropout' },
}

const HOSTEL_CFG = {
  Boarder:      { color:'#059669', bg:'#ECFDF5', border:'#A7F3D0' },
  'Day Boarder':{ color:'#D97706', bg:'#FFFBEB', border:'#FDE68A' },
  'Day Scholar':{ color:'#64748B', bg:'#F8FAFC', border:'#E2E8F0' },
}

const ALL_COLUMNS = [
  {key:'name',        label:'Name',        default:true,  pii:false},
  {key:'gcc_no',      label:'GCC No.',     default:true,  pii:false},
  {key:'batch',       label:'Batch',       default:true,  pii:false},
  {key:'session',     label:'Session',     default:true,  pii:false},
  {key:'course',      label:'Course',      default:true,  pii:false},
  {key:'house',       label:'House',       default:true,  pii:false},
  {key:'hostel_type', label:'Hostel',      default:true,  pii:false},
  {key:'status',      label:'Status',      default:true,  pii:false},
  {key:'fee_dues',    label:'Fee Dues',    default:true,  pii:false},
  {key:'attendance',  label:'Att%',        default:true,  pii:false},
  {key:'gender',      label:'Gender',      default:false, pii:false},
  {key:'phone',       label:'Phone',       default:false, pii:true},   // ← PII
  {key:'father_name', label:'Father',      default:false, pii:true},   // ← PII
  {key:'last_paid',   label:'Last Paid',   default:false, pii:true},   // ← PII
]

// ─── Report Generator: field & report-type registry ──────────────────────────
const REPORT_FIELDS = [
  { key:'gcc_no',         label:'GCC No.',           group:'Identity',    pii:false },
  { key:'name',           label:'Name',              group:'Identity',    pii:false },
  { key:'gender',         label:'Gender',            group:'Identity',    pii:false },
  { key:'dob',            label:'Date of Birth',     group:'Identity',    pii:true  },
  { key:'age',            label:'Age',               group:'Identity',    pii:false },
  { key:'course',         label:'Course',            group:'Academic',    pii:false },
  { key:'batch',          label:'Batch',             group:'Academic',    pii:false },
  { key:'session',        label:'Session',           group:'Academic',    pii:false },
  { key:'status',         label:'Status',            group:'Academic',    pii:false },
  { key:'admission_date', label:'Admission Date',    group:'Academic',    pii:false },
  { key:'house',          label:'House',             group:'Residence',   pii:false },
  { key:'hostel_type',    label:'Hostel Type',       group:'Residence',   pii:false },
  { key:'attendance',     label:'Attendance %',      group:'Performance', pii:false },
  { key:'latest_score',   label:'Latest Exam Score', group:'Performance', pii:false },
  { key:'avg_score',      label:'Average Exam Score',group:'Performance', pii:false },
  { key:'best_score',     label:'Best Exam Score',   group:'Performance', pii:false },
  { key:'exam_count',     label:'Exams Recorded',    group:'Performance', pii:false },
  { key:'fee_dues',       label:'Fee Dues (₹)',      group:'Finance',     pii:false },
  { key:'last_paid',      label:'Last Paid',         group:'Finance',     pii:true  },
  { key:'phone',          label:'Phone',             group:'Contact',     pii:true  },
  { key:'father_name',    label:"Father's Name",     group:'Contact',     pii:true  },
  { key:'mother_name',    label:"Mother's Name",     group:'Contact',     pii:true  },
  { key:'address',        label:'Address',           group:'Contact',     pii:true  },
  { key:'remarks',        label:'Remarks',           group:'Other',       pii:false },
]

const REPORT_TYPES = [
  { key:'directory',  icon:'📋', label:'Student Directory',    desc:'Full roster with academic & residence info',
    cols:['gcc_no','name','course','batch','house','hostel_type','status'], groupBy:'none',   duesOnly:false },
  { key:'fees',       icon:'💰', label:'Fee Dues Report',      desc:'Outstanding dues & last payment — dues-only by default',
    cols:['gcc_no','name','batch','course','fee_dues','last_paid'],          groupBy:'course', duesOnly:true  },
  { key:'attendance', icon:'📊', label:'Attendance Report',    desc:'Attendance percentage by student',
    cols:['gcc_no','name','batch','attendance','status'],                    groupBy:'batch',  duesOnly:false },
  { key:'academic',   icon:'🎯', label:'Academic Performance', desc:'Latest, average & best exam scores by student',
    cols:['gcc_no','name','batch','course','latest_score','avg_score','best_score'],  groupBy:'course', duesOnly:false },
  { key:'house',      icon:'🏠', label:'House / Hostel Census',desc:'Distribution across houses & hostel types',
    cols:['gcc_no','name','house','hostel_type','course'],                   groupBy:'house',  duesOnly:false },
  { key:'custom',     icon:'⚙️', label:'Custom Report',        desc:'Build your own column & filter combination',
    cols:['gcc_no','name','batch','course','status'],                        groupBy:'none',   duesOnly:false },
]

const REPORT_PRESETS_KEY  = 'gnsi_report_presets'
const MAX_REPORT_PRESETS  = 15

const DENSITY = {
  compact:    { py:'6px',  avatarSize:28, fontSize:13 },
  comfortable:{ py:'12px', avatarSize:34, fontSize:14 },
  spacious:   { py:'18px', avatarSize:42, fontSize:14 },
}

const DRAFT_KEY    = 'gnsi_student_form_draft'
const PRESETS_KEY  = 'gnsi_filter_presets'
const SEARCHES_KEY = 'gnsi_recent_searches'
const COLUMNS_KEY  = 'gnsi_visible_columns'
const DENSITY_KEY  = 'gnsi_density'
const DRAFT_PII_FIELDS = ['phone','father_name','mother_name','address','emergency_contact','medical_notes','dob']

const sanitiseDraftForStorage = form => {
  const safe = {...form}
  DRAFT_PII_FIELDS.forEach(k=>delete safe[k])
  return safe
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const AVATAR_PALETTE = ['#2563EB','#7C3AED','#059669','#D97706','#DB2777','#0D9488','#EA580C']
const avatarColor = name => AVATAR_PALETTE[(name||'').charCodeAt(0)%AVATAR_PALETTE.length]
const initials = name => (name||'?').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()

function deriveHostelType(house, hostelType) {
  if (house && DAY_SCHOLAR_HOUSES.includes(house)) return 'Day Scholar'
  if (['Boarder','Day Scholar','Day Boarder'].includes(hostelType)) return hostelType
  return 'Day Scholar'
}
function isBirthdayToday(dob) {
  if (!dob) return false
  const t=new Date(), d=new Date(dob)
  return d.getDate()===t.getDate()&&d.getMonth()===t.getMonth()
}
function isRecentlyAdded(createdAt) {
  if (!createdAt) return false
  return Date.now()-new Date(createdAt).getTime() < 7*24*60*60*1000
}
 // Comprehensive field completeness model — used by the card badge, the Data
 // Quality tab, and the dashboard summary card. Fields are weighted so core
 // identity/contact data counts more than optional notes; the total gives a
 // 0–100% completeness score per student.
 const COMPLETENESS_FIELDS = [
   { key:'gcc_no',            label:'GCC No.',          weight:3, pii:false },
   { key:'dob',                label:'DOB',              weight:3, pii:false },
   { key:'gender',             label:'Gender',           weight:1, pii:false },
   { key:'course',             label:'Course',           weight:3, pii:false },
   { key:'batch',              label:'Batch',            weight:2, pii:false },
   { key:'house',              label:'House',            weight:1, pii:false },
   { key:'admission_date',     label:'Admission Date',   weight:2, pii:false },
   { key:'phone',              label:'Phone',            weight:2, pii:true  },
   { key:'father_name',        label:'Father\'s Name',   weight:2, pii:true  },
   { key:'mother_name',        label:'Mother\'s Name',   weight:1, pii:true  },
   { key:'emergency_contact',  label:'Emergency Contact',weight:2, pii:true  },
   { key:'address',            label:'Address',          weight:1, pii:true  },
   { key:'prev_school',        label:'Previous School',  weight:1, pii:false },
 ]
 function getMissingFields(s, viewPII = false) {
   return COMPLETENESS_FIELDS
     .filter(f => (!f.pii || viewPII) && !s[f.key])
     .map(f => f.label)
 }
 function getCompletenessScore(s, viewPII = true) {
   const applicable = COMPLETENESS_FIELDS.filter(f => !f.pii || viewPII)
   const totalWeight = applicable.reduce((a,f)=>a+f.weight,0)
   const filledWeight = applicable.filter(f=>!!s[f.key]).reduce((a,f)=>a+f.weight,0)
   return totalWeight ? Math.round((filledWeight/totalWeight)*100) : 100
 }
 function getMissingFieldKeys(s, viewPII = true) {
   return COMPLETENESS_FIELDS.filter(f => (!f.pii || viewPII) && !s[f.key])
 }

function getAge(dob) {
  if (!dob) return null
  const today=new Date(), birth=new Date(dob)
  let age=today.getFullYear()-birth.getFullYear()
  if (today.getMonth()-birth.getMonth()<0||(today.getMonth()===birth.getMonth()&&today.getDate()<birth.getDate())) age--
  return age
}
// 🔗 Live rate — sourced from fee_structures via getFeeRates, not the
// hardcoded legacy getFlatFeeAmtSync fallback. getFlatFeeAmtSync is meant
// only for quick sync dashboard aggregates (see its doc comment in
// feeEngine.js); using it for actual arrears/dues calculation meant every
// student's "amount owed" could be silently wrong whenever fee_structures
// diverged from the old hardcoded rates (e.g. Sainik/Boarder stale at
// ₹5,000 while the configured rate had moved to ₹5,500). getFeeRates
// caches per course/batch/hostel/session combo internally, so calling
// this in a per-student loop is cheap after the first fetch per combo.
async function getEffectiveMonthlyDue(student) {
  const sessionYear = student.session || getSessionYear()
  const r = await getFeeRates(sessionYear, student.course, student.batch, student.hostel_type, student.gcc_no || null)
  const waiver=Number(student.fee_waiver||0)
  const scholarship=Number(student.scholarship||0)
  return Math.max(0, r.flatFee-waiver-scholarship)
}
// Sync fallback estimate — for callers that can't await (e.g. seeding
// state before the async result resolves). NOT for real billing/arrears.
function getEffectiveMonthlyDueSync(student) {
  const base=getFlatFeeAmtSync(student.hostel_type, student.course)
  const waiver=Number(student.fee_waiver||0)
  const scholarship=Number(student.scholarship||0)
  return Math.max(0, base-waiver-scholarship)
}
function downloadCSV(rows, filename) {
  if (!rows.length) return
  const h=Object.keys(rows[0])
  // A cell that starts with = + - @ (and is not just a number or phone number) would run as a formula in Excel: keep it as text.
  const cell=v=>{const t=(v??'').toString();return /^[=@\t\r]/.test(t)||(/^[+-]/.test(t)&&!/^[+-]?[\d\s().-]+$/.test(t))?"'"+t:t}
  const csv=[h.join(','),...rows.map(r=>h.map(k=>`"${cell(r[k]).replace(/"/g,'""')}"`).join(','))].join('\n')
  // BOM: Excel then reads Manipuri / Bengali names as UTF-8 instead of garbling them
  Object.assign(document.createElement('a'),{href:URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'})),download:filename}).click()
}
// Photos ZIP — one image per student, named after the student, so the photos can be
// dropped straight into the certificate maker (it matches files to students by name).
// Uses the photo links already loaded on screen (attachPhotoUrls fills private-storage
// ones with temporary links), so nothing new is read from the database. Students with
// no photo, or whose photo cannot be fetched, are skipped and listed in missing.csv.
async function downloadPhotosZip(rows, onProgress) {
  const withPhoto = rows.filter(s => s.photo_url)
  if (!withPhoto.length) throw new Error('None of the listed students have a photo.')
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const extOf = type => ({ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[type] || 'jpg')
  const clean = name => String(name || 'student').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
  const used = new Map()
  const index = [], failed = []
  let done = 0, next = 0
  const worker = async () => {
    while (next < withPhoto.length) {
      const s = withPhoto[next++]
      try {
        const res = await fetch(s.photo_url)
        if (!res.ok) throw new Error('HTTP ' + res.status)
        const blob = await res.blob()
        let base = clean(s.name)
        const n = (used.get(base.toUpperCase()) || 0) + 1
        used.set(base.toUpperCase(), n)
        if (n > 1) base += ' ' + (s.gcc_no ? 'GCC-' + s.gcc_no : n)
        const file = `${base}.${extOf(blob.type)}`
        zip.file(file, blob)
        index.push({ File: file, Name: s.name || '', GCC: s.gcc_no || '', Batch: s.batch || '', Course: s.course || '' })
      } catch { failed.push(s) }
      onProgress?.(++done, withPhoto.length)
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  if (!index.length) throw new Error('Could not download any photo.')
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = 'File,Name,GCC,Batch,Course'
  zip.file('photos_index.csv', [head, ...index.map(r => [r.File, r.Name, r.GCC, r.Batch, r.Course].map(q).join(','))].join('\n'))
  const noPhoto = rows.filter(s => !s.photo_url).concat(failed)
  if (noPhoto.length) zip.file('missing.csv', ['Name,GCC,Batch,Course', ...noPhoto.map(s => [s.name, s.gcc_no, s.batch, s.course].map(q).join(','))].join('\n'))
  const blob = await zip.generateAsync({ type: 'blob' })
  Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `student_photos_${new Date().toISOString().slice(0, 10)}.zip` }).click()
  return { saved: index.length, missing: noPhoto.length }
}
function exportToPDF(title, headers, rows) {
  const w=window.open('','_blank')
  const th=headers.map(h=>`<th>${h.label}</th>`).join('')
  const td=rows.map((r,i)=>`<tr style="background:${i%2?'#f8fafc':'#fff'}">${headers.map(h=>`<td>${r[h.key]??'—'}</td>`).join('')}</tr>`).join('')
  w.document.write(rebrandReport(`<html><head><title>${title}</title><style>
    @page{size:A4 landscape;margin:10mm}body{font-family:'Inter',sans-serif;font-size:11px;padding:16px}
    h2{font-size:16px;margin-bottom:4px;color:#0F172A}.meta{color:#64748B;margin-bottom:12px;font-size:10px}
    table{width:100%;border-collapse:collapse}th{background:#0F172A;color:#fff;padding:6px 10px;text-align:left;font-size:10px;font-weight:600}
    td{padding:5px 10px;border-bottom:1px solid #e2e8f0;font-size:10px;color:#334155}
  </style></head><body>
    <h2>${title}</h2><div class="meta">${rows.length} records · ${new Date().toLocaleDateString('en-IN')}</div>
    <table><thead><tr>${th}</tr></thead><tbody>${td}</tbody></table>
    <script>window.onload=()=>setTimeout(()=>window.print(),300)</script>
  </body></html>`, { title: title, drop: ["h2"] }))
  w.document.close()
}

// ─── Hooks (unchanged logic) ──────────────────────────────────────────────────
// Named write-access overrides: staff who should be able to edit student data
// even though their role isn't Admin/Manager. Store lowercase full names as
// they appear in staff_profiles.name — matched via staffDB (getById first,
// falling back to getByName) so the override only fires against a REAL,
// confirmed staff record, not just whatever name string the auth session
// happens to carry. Add more names here as needed.
const NAMED_WRITE_OVERRIDES = ['ningthoujam johnson singh']

function useNamedWriteOverride(user) {
  const [granted, setGranted] = useState(false)

  useEffect(() => {
    let cancelled = false
    const authName = (user?.name || user?.full_name || user?.username || '').trim().toLowerCase()

    // Nothing to check yet, or the auth name (if any) isn't even on the list —
    // skip the staffDB round-trip entirely.
    if (!user || (!user?.id && !authName)) { setGranted(false); return }

    ;(async () => {
      try {
        // Prefer resolving by id (in case the auth user id lines up with the
        // staff_profiles id) — this is the more trustworthy lookup, since a
        // display name can drift out of sync with the staff record.
        let staff = user?.id ? await staffDB.getById(user.id) : null
        if (!staff && authName) staff = await staffDB.getByName(authName)

        const staffName = (staff?.name || '').trim().toLowerCase()
        const isActive = !staff?.status || staff.status === 'Active'
        const isOverridden = staffName && NAMED_WRITE_OVERRIDES.includes(staffName) && isActive

        if (!cancelled) setGranted(isOverridden)
      } catch (err) {
        console.error('useNamedWriteOverride: staffDB lookup failed:', err.message)
        if (!cancelled) setGranted(false)
      }
    })()

    return () => { cancelled = true }
  }, [user?.id, user?.name, user?.full_name, user?.username])

  return granted
}

function usePermissions() {
  const { user } = useAuth()
  const role = user?.role || user?.app_metadata?.role || user?.user_metadata?.role || 'viewer'
  const namedWriteOverride = useNamedWriteOverride(user)
  // FLOW FIX: the old string lists never matched 'Administrator' or
  // 'Co-Admin' (same stale-role bug fixed in Fees/Hostel/QuestionBank), so
  // real admins fell through to read-only unless named in an override.
  const isAdm = isAdminRole(role) || ['admin','administrator','co-admin'].includes(String(role).toLowerCase())
  const roleWrite = isAdm || ['admin','manager','Admin','Manager'].includes(role)
  return {
    role,
    user,
    can: {
      write:   roleWrite || namedWriteOverride,
      fees:    isAdm || ['admin','manager','accounts','Admin','Manager','Accounts'].includes(role),
      exams:   isAdm || ['admin','manager','teacher','Admin','Manager','Teacher'].includes(role),
      attend:  isAdm || ['admin','manager','teacher','hostel','Admin','Manager','Teacher','Hostel'].includes(role),
      export:  isAdm || ['admin','manager','accounts','Admin','Manager','Accounts'].includes(role),
      viewPII: isAdm || ['admin','manager','Admin','Manager'].includes(role), // ← phone, father, address
      admin:   isAdm,
      view:    true,
    }
  }
}

async function auditLog(action, details={}) {
  try {
    // This portal uses custom auth (gnsi_session in localStorage), not Supabase Auth —
    // supabase.auth.getSession() always returned an empty session here, which is part of
    // why this was broken. user_id is left NULL (uuid column) since the app's user id is
    // very likely not a real UUID (e.g. staff_profiles.id is bigint); the raw id/role are
    // captured in metadata instead, where any type is valid.
    const raw = localStorage.getItem('gnsi_session')
    const session = raw ? JSON.parse(raw) : null
    const user = session?.user || session || null
    const userName = user?.name || user?.username || user?.full_name || user?.role || 'Unknown'
    const { error } = await supabase.from('audit_logs').insert({
      action,
      module: 'Students',
      level: 'info',
      user_id: null,
      user_name: userName,
      metadata: { ...details, raw_user_id: user?.id ?? null, role: user?.role ?? null },
      created_at: new Date().toISOString(),
    })
    if (error) console.error('audit log insert failed:', error.message)
  } catch (err) { console.error('audit log failed:', err) }
}

function usePresets() {
  const load=()=>{try{return JSON.parse(localStorage.getItem(PRESETS_KEY)||'[]')}catch{return[]}}
  const [presets,setPresets]=useState(load)
  const save=(name,filters)=>{const next=[...presets.filter(p=>p.name!==name),{name,filters}].slice(-MAX_PRESETS);setPresets(next);localStorage.setItem(PRESETS_KEY,JSON.stringify(next))}
  const remove=name=>{const next=presets.filter(p=>p.name!==name);setPresets(next);localStorage.setItem(PRESETS_KEY,JSON.stringify(next))}
  return {presets,save,remove}
}

function useRecentSearches() {
  const load=()=>{try{return JSON.parse(localStorage.getItem(SEARCHES_KEY)||'[]')}catch{return[]}}
  const [recent,setRecent]=useState(load)
  const add=q=>{if(!q?.trim()||q.length<2)return;const next=[q,...recent.filter(r=>r!==q)].slice(0,8);setRecent(next);localStorage.setItem(SEARCHES_KEY,JSON.stringify(next))}
  const clear=()=>{setRecent([]);localStorage.removeItem(SEARCHES_KEY)}
  return {recent,add,clear}
}

function useIsMobile() {
  const [isMobile,setIsMobile]=useState(()=>window.innerWidth<768)
  useEffect(()=>{
    const h=()=>setIsMobile(window.innerWidth<768)
    window.addEventListener('resize',h)
    return ()=>window.removeEventListener('resize',h)
  },[])
  return isMobile
}

// ─── Design Primitives ────────────────────────────────────────────────────────

function Avatar({ name, photoUrl, size=36 }) {
  const c=avatarColor(name)
  if (photoUrl) return (
    <img src={photoUrl} alt={name} style={{width:size,height:size,borderRadius:'50%',objectFit:'cover',flexShrink:0,border:`2px solid ${c}20`}}/>
  )
  return (
    <div style={{
      width:size, height:size, borderRadius:'50%', flexShrink:0,
      background:`linear-gradient(135deg,${c}18,${c}30)`,
      border:`1.5px solid ${c}30`,
      display:'flex', alignItems:'center', justifyContent:'center',
      fontSize:Math.round(size*0.36), fontWeight:700, color:c,
      letterSpacing:'-.01em', userSelect:'none',
    }}>{initials(name)}</div>
  )
}

function StatusPill({ status }) {
  const cfg=STATUS_CFG[status]||{color:T.text3,bg:T.surface2,border:T.border,dot:T.text3,label:status}
  return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:5,
      padding:'3px 9px', borderRadius:T.r24, fontSize:11, fontWeight:600,
      background:cfg.bg, color:cfg.color, border:`1px solid ${cfg.border}`,
      letterSpacing:'.02em', whiteSpace:'nowrap', flexShrink:0,
    }}>
      <span style={{width:5,height:5,borderRadius:'50%',background:cfg.dot,flexShrink:0}}/>
      {cfg.label}
    </span>
  )
}

function CoursePill({ course }) {
  if (!course) return null
  const cs=COURSE_STRUCTURE[course]
  return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:4,
      padding:'2px 8px', borderRadius:T.r4, fontSize:11, fontWeight:600,
      background:cs?.bg||T.surface2, color:cs?.color||T.text3,
      border:`1px solid ${cs?.color||T.text3}20`,
      whiteSpace:'nowrap', flexShrink:0,
    }}>{course}</span>
  )
}

function HousePill({ house, colorMap = {} }) {
  if (!house) return null
  const c = colorMap[house] || HOUSE_COLORS[house] || T.text3
  return (
    <span style={{
      display:'inline-flex', alignItems:'center', gap:4,
      padding:'2px 8px', borderRadius:T.r4, fontSize:11, fontWeight:600,
      background:`${c}10`, color:c, border:`1px solid ${c}20`,
      whiteSpace:'nowrap', flexShrink:0,
    }}>
      <span style={{width:5,height:5,borderRadius:'50%',background:c,flexShrink:0}}/>
      {house}
    </span>
  )
}

function AttBar({ pct }) {
  if (pct==null) return <span style={{fontSize:12,color:T.text4}}>—</span>
  const good=pct>=75
  return (
    <div style={{display:'flex',alignItems:'center',gap:8,minWidth:80}}>
      <div style={{flex:1,height:4,background:T.border,borderRadius:2,overflow:'hidden'}}>
        <div style={{height:'100%',width:`${Math.min(pct,100)}%`,background:good?T.green:T.red,borderRadius:2,transition:'width .3s'}}/>
      </div>
      <span style={{fontSize:11,fontWeight:700,color:good?T.green:T.red,minWidth:32,textAlign:'right'}}>{pct.toFixed(0)}%</span>
    </div>
  )
}

function FeeBadge({ dues }) {
  if (dues==null) return null
  if (dues===0) return <span style={{fontSize:11,fontWeight:600,color:T.green,display:'flex',alignItems:'center',gap:3}}><span style={{fontSize:14}}>✓</span>Clear</span>
  return <span style={{fontSize:11,fontWeight:700,color:T.red}}>₹{fmt(dues)}</span>
}

// ─── Card / Layout Primitives ─────────────────────────────────────────────────

const Card = ({ children, style={}, onClick }) => (
  <div onClick={onClick} style={{
    background:T.surface, borderRadius:T.r16, border:`1px solid ${T.border}`,
    boxShadow:T.shadow, overflow:'hidden', ...style,
    cursor:onClick?'pointer':undefined,
    transition:onClick?'box-shadow .15s,transform .15s':undefined,
  }}
  onMouseEnter={onClick?e=>{e.currentTarget.style.boxShadow=T.shadow2;e.currentTarget.style.transform='translateY(-1px)'}:undefined}
  onMouseLeave={onClick?e=>{e.currentTarget.style.boxShadow=T.shadow;e.currentTarget.style.transform=''}:undefined}
  >{children}</div>
)

function Btn({ children, onClick, variant='secondary', size='md', disabled, style={}, title }) {
  const sizes={sm:{padding:'6px 13px',fontSize:12.5,height:32},md:{padding:'9px 18px',fontSize:13.5,height:40},lg:{padding:'11px 22px',fontSize:14.5,height:46}}
  const variants={
    primary:{background:`linear-gradient(180deg,${T.navy2},${T.navy})`,color:'#fff',border:`1px solid ${T.navy}`,boxShadow:'0 1px 0 rgba(255,255,255,.12) inset, 0 4px 12px -4px rgba(19,42,79,.45)'},
    gold:{background:`linear-gradient(180deg,#c9a24a,${T.gold})`,color:'#fff',border:`1px solid #a37f2e`,boxShadow:'0 1px 0 rgba(255,255,255,.25) inset, 0 4px 12px -4px rgba(184,146,58,.5)'},
    secondary:{background:T.surface,color:T.text2,border:`1px solid ${T.border2}`},
    ghost:{background:'transparent',color:T.text3,border:`1px solid transparent`},
    danger:{background:T.redLight,color:T.red,border:`1px solid ${T.redBorder}`},
    success:{background:T.greenLight,color:T.green,border:`1px solid ${T.greenBorder}`},
  }
  const v=variants[variant]||variants.secondary
  const s=sizes[size]||sizes.md
  return (
    <button onClick={onClick} disabled={disabled} title={title} style={{
      ...s, borderRadius:T.r8, fontWeight:650, cursor:disabled?'not-allowed':'pointer',
      opacity:disabled ? .5 : 1, display:'inline-flex', alignItems:'center', gap:7,
      transition:'transform .12s, filter .12s, box-shadow .12s', whiteSpace:'nowrap', flexShrink:0,
      letterSpacing:'-.005em',
      fontFamily:'inherit', ...v, ...style,
    }}
    onMouseEnter={!disabled?e=>{e.currentTarget.style.filter=variant==='primary'||variant==='gold'?'brightness(1.08)':'brightness(.97)';e.currentTarget.style.transform='translateY(-1px)'}:undefined}
    onMouseLeave={!disabled?e=>{e.currentTarget.style.filter='';e.currentTarget.style.transform=''}:undefined}
    >{children}</button>
  )
}

function Input({ value, onChange, placeholder, type='text', style={}, inputRef, onFocus, onBlur, onKeyDown }) {
  return (
    <input
      ref={inputRef} type={type} value={value} onChange={onChange}
      placeholder={placeholder} onFocus={onFocus} onBlur={onBlur} onKeyDown={onKeyDown}
      style={{
        width:'100%', padding:'8px 12px', borderRadius:T.r8, border:`1px solid ${T.border2}`,
        fontSize:14, background:T.surface, color:T.text1, outline:'none',
        fontFamily:'inherit', transition:'border-color .12s, box-shadow .12s', boxSizing:'border-box',
        height:40, ...style,
      }}
      onFocus2={e=>e.target.style.borderColor=T.brand}
    />
  )
}

function Select({ value, onChange, children, style={} }) {
  return (
    <select value={value} onChange={onChange} style={{
      padding:'7px 10px', borderRadius:T.r8, border:`1px solid ${T.border2}`,
      fontSize:13, background:T.surface, color:T.text1, cursor:'pointer',
      outline:'none', fontFamily:'inherit', height:40, ...style,
    }}>{children}</select>
  )
}

function Divider({ label }) {
  return (
    <div style={{display:'flex',alignItems:'center',gap:12,margin:'20px 0 14px'}}>
      <div style={{flex:1,height:1,background:T.border}}/>
      <span style={{fontSize:10,fontWeight:700,letterSpacing:'.16em',textTransform:'uppercase',color:T.gold}}>{label}</span>
      <div style={{flex:1,height:1,background:T.border}}/>
    </div>
  )
}

function Label({ children, error }) {
  return <div style={{fontSize:11,fontWeight:600,color:error?T.red:T.text3,marginBottom:4,letterSpacing:'.04em',textTransform:'uppercase'}}>{children}</div>
}

function FieldErr({ msg }) {
  return msg ? <div style={{fontSize:11,color:T.red,marginTop:3,display:'flex',alignItems:'center',gap:4}}>⚠ {msg}</div> : null
}

function FieldRow({ label, children, error }) {
  return (
    <div>
      <Label error={error}>{label}</Label>
      {children}
      <FieldErr msg={error}/>
    </div>
  )
}

// ─── Toast ────────────────────────────────────────────────────────────────────

function Toast({ msg, color=T.brand }) {
  return (
    <div role="status" style={{
      position:'fixed', top:18, left:'50%', transform:'translateX(-50%)',
      zIndex:999999, background:T.navy, borderRadius:T.r24,
      border:'1px solid rgba(233,217,176,.25)', boxShadow:'0 18px 40px -12px rgba(10,18,32,.55)',
      padding:'11px 20px 11px 14px', fontSize:13, fontWeight:600, color:'#fff',
      display:'flex', alignItems:'center', gap:10, whiteSpace:'nowrap',
      maxWidth:'92vw', overflow:'hidden', textOverflow:'ellipsis',
      animation:'toastDown .28s cubic-bezier(.34,1.4,.64,1)',
    }}>
      <span style={{width:9,height:9,borderRadius:'50%',background:color,flexShrink:0,boxShadow:`0 0 0 3px rgba(255,255,255,.12)`}}/>
      {msg}
    </div>
  )
}

function UndoBanner({ student, onUndo, onDismiss }) {
  const [secs,setSecs]=useState(7)
  useEffect(()=>{
    const t=setInterval(()=>setSecs(s=>{if(s<=1){clearInterval(t);onDismiss();return 0}return s-1}),1000)
    return()=>clearInterval(t)
  },[])
  return (
    <div style={{
      position:'fixed', bottom:24, left:'50%', transform:'translateX(-50%)',
      zIndex:999999, background:T.navy, borderRadius:T.r16,
      border:'1px solid rgba(233,217,176,.25)', boxShadow:'0 18px 40px -12px rgba(10,18,32,.55)',
      padding:'12px 14px 12px 20px', display:'flex', alignItems:'center', gap:14,
      fontSize:13, fontWeight:600, color:'#fff', whiteSpace:'nowrap', maxWidth:'92vw',
      animation:'slideUp .25s ease',
    }}>
      <span>Archived <strong>{student.name}</strong></span>
      <Btn onClick={onUndo} variant='success' size='sm'>↩ Undo ({secs}s)</Btn>
      <button onClick={onDismiss} aria-label="Dismiss" style={{background:'none',border:'none',color:'rgba(255,255,255,.6)',cursor:'pointer',fontSize:18,padding:'0 4px',lineHeight:1}}>×</button>
    </div>
  )
}

// ─── Modal ────────────────────────────────────────────────────────────────────
function Modal({ children, onClose, width=480, title, subtitle }) {
  const isMobile=useIsMobile()
  return (
    <div style={{
      position:'fixed', inset:0, zIndex:99999,
      display:'flex', alignItems:isMobile?'flex-end':'center', justifyContent:'center',
      background:'rgba(10,18,32,.55)', backdropFilter:'blur(6px)', WebkitBackdropFilter:'blur(6px)',
    }} onClick={onClose}>
      <div style={{
        background:T.surface, borderRadius:isMobile?`${T.r20} ${T.r20} 0 0`:T.r16,
        width:isMobile?'100%':Math.min(width,window.innerWidth-32),
        maxHeight:isMobile?'90vh':'85vh', boxShadow:T.shadow2,
        border:`1px solid ${T.border}`, display:'flex', flexDirection:'column',
        animation:isMobile?'slideUp .25s cubic-bezier(.34,1.2,.64,1)':'fadeUp .2s ease',
        overflow:'hidden',
      }} onClick={e=>e.stopPropagation()}>
        {(title||subtitle) && (
          <div style={{padding:'20px 56px 16px 22px', borderBottom:`1px solid ${T.border}`, flexShrink:0, position:'relative', background:`linear-gradient(180deg,${T.surface2},${T.surface})`}}>
            <div style={{position:'absolute',top:0,left:0,right:0,height:3,background:`linear-gradient(90deg,${T.navy},${T.navy2} 60%,${T.gold})`}}/>
            {isMobile && <div style={{width:36,height:4,background:T.border2,borderRadius:2,margin:'0 auto 12px',opacity:.8}}/>}
            {title && <div style={{fontSize:18,fontWeight:600,color:T.text1,letterSpacing:'-.01em',fontFamily:T.serif}}>{title}</div>}
            {subtitle && <div style={{fontSize:12.5,color:T.text3,marginTop:3}}>{subtitle}</div>}
            <button onClick={onClose} aria-label="Close" style={{
              position:'absolute', top:isMobile?26:16, right:16, width:32, height:32,
              borderRadius:'50%', border:`1px solid ${T.border}`,
              background:T.surface, cursor:'pointer', fontSize:16, color:T.text3,
              display:'flex', alignItems:'center', justifyContent:'center',
            }}>×</button>
          </div>
        )}
        <div style={{padding:'20px 22px', flex:1, overflowY:'auto'}}>{children}</div>
      </div>
    </div>
  )
}

function ConfirmModal({ title, message, confirmLabel='Confirm', danger=false, onConfirm, onCancel }) {
  return (
    <Modal onClose={onCancel} width={400} title={title}>
      <p style={{fontSize:14,color:T.text2,lineHeight:1.7,marginBottom:20}}>{message}</p>
      <div style={{display:'flex',gap:10}}>
        <Btn onClick={onConfirm} variant={danger?'danger':'primary'} style={{flex:1,justifyContent:'center'}}>{confirmLabel}</Btn>
        <Btn onClick={onCancel}>Cancel</Btn>
      </div>
    </Modal>
  )
}

function IfCan({ can, fallback=null, children }) {
  return can ? children : fallback
}

// ─── Read-only Report Viewers ────────────────────────────────────────────────
// These replace the old data-entry shortcuts on the student card (which used
// to insert attendance/marks/payments directly). They only READ from the real
// module tables — no writes happen here. Use the Attendance/Exams/Fees modules
// themselves to record new data.

function AttendanceViewerModal({ student, onClose }) {
  const [loading,setLoading]=useState(true)
  const [records,setRecords]=useState([])
  const [refreshKey,setRefreshKey]=useState(0)
  useAttendanceUpdatedListener(useCallback(()=>setRefreshKey(k=>k+1),[]))
  useEffect(()=>{
    let cancelled=false
    const load=async()=>{
      // Attendance.jsx writes student_id when available, but falls back to
      // gcc_no/student_name matching for older records saved before that
      // field existed. Match on all three here too, or students with
      // legacy rows show "no records" even though they have history.
      //
      // Hostel.jsx's roll-call feature writes to this same table with
      // session_id=null (date+session instead) — exclude those or they
      // either pollute this academic-attendance % or show up mislabeled
      // as "Session deleted" orphaned rows below.
      const gcc=student.gcc_no?String(student.gcc_no):null
      const queries=[supabase.from('attendance_records').select('status,session_id').eq('student_id',student.id).not('session_id','is',null).limit(300)]
      if(gcc)queries.push(supabase.from('attendance_records').select('status,session_id').eq('gcc_no',gcc).not('session_id','is',null).limit(300))
      queries.push(supabase.from('attendance_records').select('status,session_id').eq('student_name',student.name).not('session_id','is',null).limit(300))
      const results=await Promise.all(queries)
      if(cancelled)return
      const seen=new Set()
      const recs=[]
      results.forEach(({data})=>{
        (data||[]).forEach(r=>{
          const key=`${r.session_id}|${r.status}`
          if(seen.has(key))return
          seen.add(key);recs.push(r)
        })
      })
      if(!recs.length){setLoading(false);return}
      const sessionIds=[...new Set(recs.map(r=>r.session_id))]
      const{data:sessions}=await supabase.from('attendance_sessions').select('id,session_date,subject_name,course').in('id',sessionIds)
      if(cancelled)return
      const sessMap={}
      ;(sessions||[]).forEach(s=>{sessMap[s.id]=s})
      const rows=recs.map(r=>{
        const sess=sessMap[r.session_id]
        return{status:r.status,date:sess?.session_date||null,subject:sess?.subject_name,course:sess?.course,orphaned:!sess}
      }).sort((a,b)=>{
        if(!a.date&&!b.date)return 0
        if(!a.date)return 1
        if(!b.date)return -1
        return new Date(b.date)-new Date(a.date)
      })
      setRecords(rows);setLoading(false)
    }
    load()
    return()=>{cancelled=true}
  },[student.id,student.gcc_no,student.name,refreshKey])

  const present=records.filter(r=>r.status==='Present').length
  const absent=records.filter(r=>r.status==='Absent').length
  const late=records.filter(r=>r.status==='Late').length
  const leave=records.filter(r=>r.status==='Leave').length
  const pct=records.length?((present+late*.5)/records.length*100).toFixed(1):null
  const orphanedCount=records.filter(r=>r.orphaned).length

  return (
    <Modal onClose={onClose} width={480} title={`Attendance — ${student.name}`} subtitle={pct!=null?`${pct}% overall · ${records.length} sessions on record`:'No records found'}>
      {!loading&&records.length>0&&(
        <div style={{display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:8,marginBottom:14}}>
          {[{l:'Present',v:present,c:T.green},{l:'Absent',v:absent,c:T.red},{l:'Late',v:late,c:T.amber},{l:'Leave',v:leave,c:T.violet}].map(s=>(
            <div key={s.l} style={{background:T.surface2,borderRadius:T.r8,padding:'8px 10px',textAlign:'center',border:`1px solid ${T.border}`}}>
              <div style={{fontSize:16,fontWeight:800,color:s.c}}>{s.v}</div>
              <div style={{fontSize:9,color:T.text4,textTransform:'uppercase',letterSpacing:'.05em',fontWeight:600}}>{s.l}</div>
            </div>
          ))}
        </div>
      )}
      {loading?(
        <div style={{textAlign:'center',padding:'30px 0',color:T.text4,fontSize:13}}>Loading…</div>
      ):records.length===0?(
        <div style={{textAlign:'center',padding:'30px 0',color:T.text4,fontSize:13}}>No attendance records found for this student.</div>
      ):(
        <div style={{display:'flex',flexDirection:'column',gap:6}}>
          {orphanedCount>0&&(
            <div style={{display:'flex',alignItems:'flex-start',gap:8,fontSize:11.5,color:T.amber,background:T.amberLight,border:`1px solid ${T.amberBorder}`,borderRadius:T.r8,padding:'8px 12px',marginBottom:4}}>
              <span style={{flexShrink:0,marginTop:1}}>⚠</span>
              <span>{orphanedCount} record{orphanedCount===1?'':'s'} reference a session that no longer exists (likely deleted from Attendance → Sessions). Status is shown below without a date.</span>
            </div>
          )}
          {records.slice(0,60).map((r,i)=>{
            const cfg=STATUS_CFG_ATT[r.status]||{color:T.text3,bg:T.surface2}
            return (
              <div key={i} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 12px',borderRadius:T.r8,background:T.surface2,border:`1px solid ${T.border}`}}>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:12.5,fontWeight:600,color:r.orphaned?T.text4:T.text1}}>{r.orphaned?'Session deleted':fmtD(r.date)}</div>
                  {r.subject&&<div style={{fontSize:11,color:T.text4}}>{r.subject}{r.course?` · ${r.course}`:''}</div>}
                </div>
                <span style={{fontSize:11,fontWeight:700,padding:'3px 9px',borderRadius:T.r24,background:cfg.bg,color:cfg.color}}>{r.status}</span>
              </div>
            )
          })}
        </div>
      )}
    </Modal>
  )
}
const STATUS_CFG_ATT={Present:{color:T.green,bg:T.greenLight},Absent:{color:T.red,bg:T.redLight},Late:{color:T.amber,bg:T.amberLight},Leave:{color:T.violet,bg:T.violetLight}}

function ExamViewerModal({ student, onClose }) {
  const [loading,setLoading]=useState(true)
  const [sittings,setSittings]=useState([])
  useEffect(()=>{
    let cancelled=false
    supabase.from('exam_marks').select('exam_type_id,exam_date,subject,marks_obtained').eq('student_id',student.id).order('exam_date',{ascending:false})
      .then(({data,error})=>{
        if(cancelled)return
        if(error||!data){setLoading(false);return}
        const bySitting={}
        data.forEach(r=>{
          const key=`${r.exam_type_id}|${r.exam_date}`
          if(!bySitting[key])bySitting[key]={exam_date:r.exam_date,exam_type_id:r.exam_type_id,subjects:[],total:0}
          bySitting[key].subjects.push({subject:r.subject,marks:Number(r.marks_obtained)||0})
          bySitting[key].total+=Number(r.marks_obtained)||0
        })
        setSittings(Object.values(bySitting).sort((a,b)=>new Date(b.exam_date)-new Date(a.exam_date)));setLoading(false)
      })
    return()=>{cancelled=true}
  },[student.id])

  return (
    <Modal onClose={onClose} width={520} title={`Exam record — ${student.name}`} subtitle={sittings.length?`${sittings.length} exam sitting${sittings.length===1?'':'s'} on record`:'No records found'}>
      {loading?(
        <div style={{textAlign:'center',padding:'30px 0',color:T.text4,fontSize:13}}>Loading…</div>
      ):sittings.length===0?(
        <div style={{textAlign:'center',padding:'30px 0',color:T.text4,fontSize:13}}>No exam marks found for this student.</div>
      ):(
        <div style={{display:'flex',flexDirection:'column',gap:14}}>
          {sittings.map((s,i)=>(
            <div key={i} style={{border:`1px solid ${T.border}`,borderRadius:T.r10,overflow:'hidden'}}>
              <div style={{padding:'8px 12px',background:T.surface2,display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                <span style={{fontSize:12.5,fontWeight:700,color:T.text1}}>{fmtD(s.exam_date)}</span>
                <span style={{fontSize:13,fontWeight:800,color:s.total>=200?T.green:T.red}}>{s.total} total</span>
              </div>
              <div style={{padding:'8px 12px',display:'flex',flexDirection:'column',gap:4}}>
                {s.subjects.map((sub,j)=>(
                  <div key={j} style={{display:'flex',justifyContent:'space-between',fontSize:12}}>
                    <span style={{color:T.text3}}>{sub.subject}</span>
                    <span style={{fontWeight:600,color:T.text1}}>{sub.marks}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}

function FeeViewerModal({ student, feeData, feeHistory, onClose }) {
  const dues=feeData[student.id]?.dues||0
  const lastPaid=feeData[student.id]?.lastPaid
  const history=feeHistory[student.id]||[]
  const historyLoading=feeHistory[student.id]===undefined
  const totalPaid=historyLoading?(feeData[student.id]?.paid||0):history.reduce((s,h)=>s+(h.amount||0),0)

  return (
    <Modal onClose={onClose} width={480} title={`Fee record — ${student.name}`} subtitle={`GCC-${student.gcc_no}`}>
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:16}}>
        <div style={{background:T.surface2,borderRadius:T.r8,padding:'10px 12px',border:`1px solid ${T.border}`}}>
          <div style={{fontSize:9,fontWeight:600,color:T.text4,textTransform:'uppercase',letterSpacing:'.06em'}}>Total Paid</div>
          <div style={{fontSize:15,fontWeight:800,color:T.green,marginTop:3}}>₹{fmt(totalPaid)}</div>
        </div>
        <div style={{background:T.surface2,borderRadius:T.r8,padding:'10px 12px',border:`1px solid ${T.border}`}}>
          <div style={{fontSize:9,fontWeight:600,color:T.text4,textTransform:'uppercase',letterSpacing:'.06em'}}>Arrears</div>
          <div style={{fontSize:15,fontWeight:800,color:dues>0?T.red:T.green,marginTop:3}}>{dues>0?`₹${fmt(dues)}`:'Clear'}</div>
        </div>
      </div>
      {lastPaid&&<div style={{fontSize:11.5,color:T.text3,marginBottom:12}}>Last payment: {lastPaid}</div>}
      {history.length===0?(
        <div style={{textAlign:'center',padding:'20px 0',color:T.text4,fontSize:13}}>{historyLoading?'Loading payments…':'No payment history found for this student.'}</div>
      ):(
        <div style={{display:'flex',flexDirection:'column',gap:6}}>
          {history.map((h,i)=>(
            <div key={i} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 12px',borderRadius:T.r8,background:T.surface2,border:`1px solid ${T.border}`}}>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:12.5,fontWeight:600,color:T.text1}}>{h.type}{h.desc?` · ${h.desc}`:''}</div>
                <div style={{fontSize:11,color:T.text4}}>{fmtD(h.payment_date)}{h.mode?` · ${h.mode}`:''}</div>
              </div>
              <span style={{fontSize:13,fontWeight:800,color:T.green}}>₹{fmt(h.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}


// ─── KPI Card ─────────────────────────────────────────────────────────────────
function KpiCard({ label, value, color=T.text2, icon, onClick, active, warn, sub }) {
  const tone=warn&&!active?T.red:color
  const rest=active?`0 0 0 3px ${color}22, ${T.shadow}`:T.shadow
  return (
    <div className="st-kpi" onClick={onClick} role={onClick?'button':undefined} tabIndex={onClick?0:undefined}
      onKeyDown={onClick?e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onClick()}}:undefined}
      style={{
      position:'relative', overflow:'hidden',
      background: active?`linear-gradient(180deg,${color}10,${T.surface})`:T.surface,
      borderRadius:T.r12, border:`1px solid ${active?color+'55':warn?T.redBorder:T.border}`,
      padding:'14px 16px 13px', cursor:onClick?'pointer':undefined,
      transition:'transform .15s, box-shadow .15s', minWidth:0,
      boxShadow:rest,
    }}
    onMouseEnter={onClick?e=>{e.currentTarget.style.transform='translateY(-2px)';e.currentTarget.style.boxShadow=T.shadow2}:undefined}
    onMouseLeave={onClick?e=>{e.currentTarget.style.transform='';e.currentTarget.style.boxShadow=rest}:undefined}
    >
      <div style={{position:'absolute',left:0,top:0,bottom:0,width:3,background:tone,opacity:active||warn?1:.55}}/>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:6,marginBottom:8}}>
        <span style={{fontSize:11.5,fontWeight:700,letterSpacing:'.01em',color:active?color:warn?T.red:T.text3,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{label}</span>
        {icon&&<span style={{width:24,height:24,borderRadius:7,display:'inline-flex',alignItems:'center',justifyContent:'center',fontSize:12,background:`${tone}14`,color:tone,flexShrink:0}}>{icon}</span>}
      </div>
      <div style={{fontSize:26,fontWeight:700,color:active?color:warn?T.red:T.text1,letterSpacing:'-.02em',lineHeight:1,fontFamily:T.serif,fontVariantNumeric:'tabular-nums'}}>{value}</div>
      {sub && <div style={{fontSize:10.5,color:T.text4,marginTop:4}}>{sub}</div>}
    </div>
  )
}

// ─── Attendance Tab ───────────────────────────────────────────────────────────
function AttendanceTab({ student, can, showToast }) {
  const [records,setRecords]=useState([])
  const [loading,setLoading]=useState(true)

  const load=useCallback(async()=>{
    setLoading(true)
    // Wired to the real Attendance module (attendance_records + attendance_sessions).
    // student_id may be missing on legacy rows — fall back to gcc_no/name match,
    // same as the card's AttendanceViewerModal. Hostel.jsx's roll-call rows share
    // this table with session_id=null — excluded here for the same reason.
    const gcc=student.gcc_no?String(student.gcc_no):null
    const queries=[supabase.from('attendance_records').select('status,session_id').eq('student_id',student.id).not('session_id','is',null).limit(400)]
    if(gcc)queries.push(supabase.from('attendance_records').select('status,session_id').eq('gcc_no',gcc).not('session_id','is',null).limit(400))
    queries.push(supabase.from('attendance_records').select('status,session_id').eq('student_name',student.name).not('session_id','is',null).limit(400))
    const results=await Promise.all(queries)
    const seen=new Set(),recs=[]
    results.forEach(({data})=>{(data||[]).forEach(r=>{const key=`${r.session_id}|${r.status}`;if(seen.has(key))return;seen.add(key);recs.push(r)})})
    if(!recs.length){setRecords([]);setLoading(false);return}
    const sessionIds=[...new Set(recs.map(r=>r.session_id))]
    const{data:sessions}=await supabase.from('attendance_sessions').select('id,session_date').in('id',sessionIds)
    const sessMap={};(sessions||[]).forEach(s=>{sessMap[s.id]=s})
    const rows=recs.map(r=>{const sess=sessMap[r.session_id];return{id:`${r.session_id}-${r.status}`,status:r.status,date:sess?.session_date||null}})
      .filter(r=>r.date).sort((a,b)=>new Date(b.date)-new Date(a.date))
    setRecords(rows)
    setLoading(false)
  },[student.id,student.gcc_no,student.name])
  useEffect(()=>{load()},[load])
  useAttendanceUpdatedListener(load)

  const presentDays=records.filter(r=>r.status==='Present').length
  const lateDays=records.filter(r=>r.status==='Late').length
  const absentDays=records.filter(r=>r.status==='Absent').length
  const leaveDays=records.filter(r=>r.status==='Leave').length
  const attPct=records.length?((presentDays+lateDays*.5)/records.length*100).toFixed(1):null
  let streak=0
  for(const r of records){if(r.status==='Absent')streak++;else break}

  const monthlyAtt=useMemo(()=>{
    const months={}
    records.forEach(r=>{
      const d=new Date(r.date),k=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`
      if(!months[k])months[k]={total:0,present:0,absent:0,late:0,leave:0}
      months[k].total++;months[k][r.status.toLowerCase()]=(months[k][r.status.toLowerCase()]||0)+1
    })
    return Object.entries(months).map(([k,v])=>({month:new Date(k+'-01').toLocaleDateString('en-IN',{month:'short',year:'numeric'}),...v,pct:v.total?((v.present+v.late*.5)/v.total*100).toFixed(0):0})).sort((a,b)=>b.month.localeCompare(a.month))
  },[records])

  const SC={Present:T.green,Absent:T.red,Late:T.amber,Leave:T.violet}

  return (
    <div style={{display:'flex',flexDirection:'column',gap:16}}>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(80px,1fr))',gap:10}}>
        {[{l:'Att %',v:attPct?`${attPct}%`:'—',c:attPct>=75?T.green:T.red},{l:'Present',v:presentDays,c:T.green},{l:'Absent',v:absentDays,c:T.red},{l:'Late',v:lateDays,c:T.amber},{l:'Leave',v:leaveDays,c:T.violet}].map(p=>(
          <div key={p.l} style={{background:T.surface2,borderRadius:T.r8,padding:'12px',textAlign:'center',border:`1px solid ${T.border}`}}>
            <div style={{fontSize:20,fontWeight:700,color:p.c}}>{p.v}</div>
            <div style={{fontSize:10,color:T.text4,marginTop:2,textTransform:'uppercase',letterSpacing:'.07em',fontWeight:600}}>{p.l}</div>
          </div>
        ))}
      </div>
      {streak>=3&&<div style={{background:T.redLight,border:`1px solid ${T.redBorder}`,borderRadius:T.r8,padding:'10px 14px',color:T.red,fontSize:12,fontWeight:600}}>⚠ {streak} consecutive absences</div>}
      {monthlyAtt.length>0&&(
        <div style={{overflowX:'auto'}}>
          <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:8,textTransform:'uppercase',letterSpacing:'.06em'}}>Monthly Summary</div>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:12,minWidth:300}}>
            <thead>
              <tr style={{background:T.surface2}}>
                {['Month','Days','Present','Absent','Late','%'].map(h=>(
                  <th key={h} style={{padding:'7px 10px',textAlign:h==='Month'?'left':'center',fontWeight:600,color:T.text3,borderBottom:`1px solid ${T.border}`,fontSize:10,textTransform:'uppercase',letterSpacing:'.06em'}}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {monthlyAtt.map((m,i)=>(
                <tr key={i} style={{borderBottom:`1px solid ${T.border}`}}>
                  <td style={{padding:'7px 10px',fontWeight:600,color:T.text2}}>{m.month}</td>
                  <td style={{padding:'7px 10px',textAlign:'center',color:T.text3}}>{m.total}</td>
                  <td style={{padding:'7px 10px',textAlign:'center',color:T.green,fontWeight:600}}>{m.present}</td>
                  <td style={{padding:'7px 10px',textAlign:'center',color:T.red}}>{m.absent}</td>
                  <td style={{padding:'7px 10px',textAlign:'center',color:T.amber}}>{m.late}</td>
                  <td style={{padding:'7px 10px',textAlign:'center',fontWeight:700,color:m.pct>=75?T.green:T.red}}>{m.pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div>
        <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:8,textTransform:'uppercase',letterSpacing:'.06em'}}>Last 30 Sessions</div>
        {loading?<div style={{color:T.text4,fontSize:12}}>Loading…</div>:records.length===0?<div style={{color:T.text4,fontSize:12}}>No attendance records found.</div>:(
          <div style={{display:'flex',flexWrap:'wrap',gap:3}}>
            {records.slice(0,30).map(r=>{
              const c=SC[r.status]||T.text4
              return <div key={r.id} title={`${r.date}: ${r.status}`} style={{width:18,height:18,borderRadius:3,background:`${c}20`,border:`1px solid ${c}40`}}/>
            })}
          </div>
        )}
      </div>
      <div style={{fontSize:11,color:T.text4,fontStyle:'italic'}}>To mark attendance, use the Attendance module.</div>
    </div>
  )
}

// ─── Documents Tab ────────────────────────────────────────────────────────────
function DocumentsTab({ student, can, showToast }) {
  const [docs,setDocs]=useState([])
  const [loading,setLoading]=useState(true)
  const [uploading,setUploading]=useState(false)
  const [confirmDel,setConfirmDel]=useState(null)

  const load=useCallback(async()=>{
    setLoading(true)
    const {data}=await supabase.from('student_documents').select('*').eq('student_id',student.id).order('created_at',{ascending:false})
    setDocs(data||[]);setLoading(false)
  },[student.id])
  useEffect(()=>{load()},[load])

  const openDoc=async doc=>{
    try{const url=await getSignedUrl(doc.storage_path,3600);window.open(url,'_blank','noreferrer')}
    catch(err){showToast('Could not open: '+err.message,T.red)}
  }

  const handleUpload=async(e,docType)=>{
    if(!can.write){showToast('No permission',T.red);return}
    const picked=e.target.files[0];if(!picked)return
    const err=validateFile(picked);if(err){showToast(err,T.red);return}
    setUploading(true)
    // images are shrunk to ~300 KB first; PDFs and other files pass through untouched
    const file=(await compressImage(picked,DOC_COMPRESS)).file
    const ext=file.name.split('.').pop().toLowerCase()
    const path=`student_docs/${student.id}/${docType}_${randomSuffix()}.${ext}`
    const{error:upErr}=await supabase.storage.from('gnsi').upload(path,file,{contentType:file.type})
    if(upErr){showToast('Upload failed: '+upErr.message,T.red);setUploading(false);return}
    const{error:dbErr}=await supabase.from('student_documents').insert({student_id:student.id,doc_type:docType,file_name:file.name,storage_path:path})
    if(dbErr){await supabase.storage.from('gnsi').remove([path]);showToast('Save failed: '+dbErr.message,T.red);setUploading(false);return}
    await auditLog('document_upload',{student_id:student.id,doc_type:docType,path})
    await load();setUploading(false);showToast(`${docType} uploaded`,T.green)
  }

  const handleDelete=async doc=>{
    const{error:sErr}=await supabase.storage.from('gnsi').remove([doc.storage_path])
    if(sErr){showToast('Storage error: '+sErr.message,T.red);return}
    const{error:dErr}=await supabase.from('student_documents').delete().eq('id',doc.id)
    if(dErr)showToast('Delete failed: '+dErr.message,T.red)
    else{await load();showToast('Deleted',T.green)}
    setConfirmDel(null)
  }

  const DOC_TYPES=['Birth Certificate','Transfer Certificate','Aadhaar','Photo','Other']

  return (
    <div style={{display:'flex',flexDirection:'column',gap:14}}>
      {confirmDel&&<ConfirmModal title="Delete Document" message={`Delete "${confirmDel.file_name}"?`} confirmLabel="Delete" danger onConfirm={()=>handleDelete(confirmDel)} onCancel={()=>setConfirmDel(null)}/>}
      <IfCan can={can.write}>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          {DOC_TYPES.map(dt=>(
            <label key={dt} style={{cursor:'pointer'}}>
              <Btn as="span" variant='secondary' size='sm' style={{pointerEvents:'none'}}>↑ {dt}</Btn>
              <input type="file" style={{display:'none'}} onChange={e=>handleUpload(e,dt)} disabled={uploading} accept={ALLOWED_EXTENSIONS.join(',')}/>
            </label>
          ))}
        </div>
      </IfCan>
      {loading?<div style={{color:T.text4}}>Loading…</div>:docs.length===0?(
        <div style={{textAlign:'center',padding:'32px',color:T.text4,fontSize:13}}>No documents uploaded yet.</div>
      ):(
        <div style={{display:'flex',flexDirection:'column',gap:6}}>
          {docs.map(doc=>(
            <div key={doc.id} style={{display:'flex',alignItems:'center',gap:12,padding:'12px',background:T.surface2,borderRadius:T.r8,border:`1px solid ${T.border}`}}>
              <span style={{fontSize:18,flexShrink:0}}>📄</span>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontWeight:600,fontSize:13,color:T.text1}}>{doc.doc_type}</div>
                <div style={{fontSize:11,color:T.text3,marginTop:1}}>{doc.file_name} · {fmtD(doc.created_at)}</div>
              </div>
              <Btn onClick={()=>openDoc(doc)} size='sm'>Open</Btn>
              <IfCan can={can.write}>
                <Btn onClick={()=>setConfirmDel(doc)} variant='danger' size='sm'>Delete</Btn>
              </IfCan>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Exam Score Modal ─────────────────────────────────────────────────────────
function ExamScoreModal({ student, can, onClose, onSaved, showToast }) {
  const [examTypes,setExamTypes]=useState([])
  const [examType,setExamType]=useState('')
  const [scheduleRows,setScheduleRows]=useState([]) // [{id, subject, total_marks, exam_date}]
  const [examDate,setExamDate]=useState('')
  const [marks,setMarks]=useState({}) // {subject: value}
  const [remark,setRemark]=useState('')
  const [loadingSchedule,setLoadingSchedule]=useState(false)
  const [saving,setSaving]=useState(false)

  useEffect(()=>{
    supabase.from('exam_types').select('id,name').order('name').then(({data})=>setExamTypes(data||[]))
  },[])

  useEffect(()=>{
    if(!examType){setScheduleRows([]);setExamDate('');return}
    setLoadingSchedule(true)
    supabase.from('exam_schedule').select('id,subject,total_marks,exam_date').eq('exam_type_id',examType).eq('course',student.course).order('exam_date')
      .then(({data})=>{
        setScheduleRows(data||[])
        const dates=[...new Set((data||[]).map(r=>r.exam_date))]
        setExamDate(dates[0]||'')
        setMarks({})
        setLoadingSchedule(false)
      })
  },[examType,student.course])

  // Existing marks for this student/exam/date, so re-opening shows what's already saved
  useEffect(()=>{
    if(!examType||!examDate)return
    supabase.from('exam_marks').select('subject,marks_obtained').eq('student_id',student.id).eq('exam_type_id',examType).eq('exam_date',examDate)
      .then(({data})=>{
        const m={}
        ;(data||[]).forEach(r=>{m[r.subject]=String(r.marks_obtained)})
        setMarks(m)
      })
  },[examType,examDate,student.id])

  const subjectsForDate=scheduleRows.filter(r=>r.exam_date===examDate)
  const total=subjectsForDate.reduce((a,r)=>a+(Number(marks[r.subject])||0),0)
  const maxTotal=subjectsForDate.reduce((a,r)=>a+(Number(r.total_marks)||0),0)

  const handleSave=async()=>{
    if(!can.exams){showToast('No permission',T.red);return}
    if(!examType||!examDate){showToast('Select an exam type and date',T.red);return}
    if(!subjectsForDate.length){showToast('No scheduled subjects found for this exam/date/course',T.red);return}
    setSaving(true)
    const rows=subjectsForDate.map(r=>({
      student_id:student.id, exam_id:r.id, exam_type_id:examType, exam_date:examDate,
      subject:r.subject, marks_obtained:Number(marks[r.subject])||0,
    }))
    const{error}=await supabase.from('exam_marks').upsert(rows,{onConflict:'student_id,exam_id'})
    if(remark.trim()){
      await supabase.from('exam_remarks').upsert(
        {student_id:student.id,exam_type_id:examType,exam_date:examDate,remark:remark.trim()},
        {onConflict:'student_id,exam_type_id,exam_date'}
      )
    }
    setSaving(false)
    if(error){showToast('Save failed: '+error.message,T.red);return}
    await auditLog('exam_marks_entry',{student_id:student.id,exam_type_id:examType,exam_date:examDate,total})
    showToast('Marks saved',T.green);onSaved()
  }

  return (
    <Modal onClose={onClose} width={540} title="Enter exam marks" subtitle={`${student.name} · ${student.batch}`}>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))',gap:12,marginBottom:16}}>
        <FieldRow label="Exam type *">
          <select value={examType} onChange={e=>setExamType(e.target.value)} style={{width:'100%',padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,height:36,fontFamily:'inherit',boxSizing:'border-box'}}>
            <option value="">Select…</option>
            {examTypes.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </FieldRow>
        <FieldRow label="Exam date *">
          <select value={examDate} onChange={e=>setExamDate(e.target.value)} disabled={!examType} style={{width:'100%',padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,height:36,fontFamily:'inherit',boxSizing:'border-box'}}>
            <option value="">Select…</option>
            {[...new Set(scheduleRows.map(r=>r.exam_date))].map(d=><option key={d} value={d}>{fmtD(d)}</option>)}
          </select>
        </FieldRow>
      </div>

      {!examType?(
        <div style={{textAlign:'center',padding:'20px 0',color:T.text4,fontSize:13}}>Select an exam type to see scheduled subjects.</div>
      ):loadingSchedule?(
        <div style={{textAlign:'center',padding:'20px 0',color:T.text4,fontSize:13}}>Loading schedule…</div>
      ):subjectsForDate.length===0?(
        <div style={{textAlign:'center',padding:'20px 0',color:T.amber,fontSize:13}}>No subjects scheduled for {student.course} on this date. Set up the schedule in the Exams module first.</div>
      ):(
        <>
          <Divider label="Subject marks"/>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))',gap:10,marginBottom:16}}>
            {subjectsForDate.map(r=>(
              <FieldRow key={r.id} label={`${r.subject} (/${r.total_marks})`}>
                <input type="number" value={marks[r.subject]||''} onChange={e=>setMarks(p=>({...p,[r.subject]:e.target.value}))}
                  placeholder={`0–${r.total_marks}`} style={{width:'100%',padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,height:36,fontFamily:'inherit',boxSizing:'border-box'}}/>
              </FieldRow>
            ))}
          </div>
          <div style={{background:T.surface2,border:`1px solid ${T.border}`,borderRadius:T.r8,padding:'14px 16px',marginBottom:12,display:'flex',justifyContent:'space-between',alignItems:'center'}}>
            <span style={{fontWeight:600,fontSize:13,color:T.text3}}>Total</span>
            <span style={{fontWeight:700,fontSize:24,color:total>=maxTotal*0.4?T.green:T.red}}>{total}<span style={{fontSize:14,fontWeight:400,color:T.text3}}> / {maxTotal}</span></span>
          </div>
        </>
      )}

      <FieldRow label="Remarks">
        <textarea value={remark} onChange={e=>setRemark(e.target.value)} placeholder="Optional remarks" rows={2} style={{width:'100%',padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,fontFamily:'inherit',resize:'vertical',boxSizing:'border-box'}}/>
      </FieldRow>
      <div style={{display:'flex',gap:10,marginTop:18}}>
        <Btn onClick={handleSave} disabled={saving||!can.exams||!subjectsForDate.length} variant='primary' style={{flex:1,justifyContent:'center'}}>{saving?'Saving…':'Save marks'}</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  )
}

// ─── Bulk-action safety net — ported from Admissions.jsx, which already had
// this on every bulk write; Students.jsx had none, meaning a bulk archive/
// status-change/promote/house-reassign/merge here could fire unbounded
// updates with zero throttle while the identical class of action in
// Admissions was capped and rate-limited. Same shape, same defaults, so
// both modules now behave consistently. ─────────────────────────────────────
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

// ─── Bulk Operations Modal ────────────────────────────────────────────────────
function BulkOperationsModal({ students, selectedIds, can, onClose, onRefresh, showToast }) {
  const [action,setAction]=useState('status')
  const [newStatus,setNewStatus]=useState('Active')
  const [targetBatch,setTargetBatch]=useState('')
  const [targetSession,setTargetSession]=useState('')
  const [processing,setProcessing]=useState(false)
  const selected=students.filter(s=>selectedIds.has(s.id))
  const canPromote=selected.every(s=>PROMOTION_MAP[s.batch])

  const handleBulkAction=async()=>{
    if(!can.write){showToast('No permission',T.red);return}
    if(!selected.length){showToast('No students selected',T.red);return}
    if(selected.length>MAX_BULK_OPERATION_SIZE){showToast(`Max ${MAX_BULK_OPERATION_SIZE} students per bulk action`,T.red);return}
    try{RateLimiter.check('students_bulk_'+action,8,60000)}catch(e){showToast(e.message,T.red);return}
    if(action==='delete'&&!(await askConfirm(`Archive ${selected.length} students?`,{confirmLabel:'Archive',danger:true})))return
    setProcessing(true)
    const ids=selected.map(s=>s.id)
    try{
      if(action==='status'){await supabase.from('students').update({status:newStatus}).in('id',ids);await auditLog('bulk_status_change',{ids,newStatus});showToast(`Status → ${newStatus}`,T.green)}
      else if(action==='delete'){await supabase.from('students').update({deleted_at:new Date().toISOString()}).in('id',ids);await auditLog('bulk_archive',{ids});showToast(`${ids.length} archived`,T.amber)}
      else if(action==='promote'){
        if(!canPromote){showToast('Some cannot be promoted',T.red);setProcessing(false);return}
        for(const u of selected)await updateStudentsRows({match:{id:u.id},patch:{batch:PROMOTION_MAP[u.batch],status:'Active'}})
        showToast(`${ids.length} promoted`,T.green)
      }
      else if(action==='session'){
        if(!targetSession){showToast('Select session',T.red);setProcessing(false);return}
        await updateStudentsRows({match:{id:{in:ids}},patch:{session:targetSession}})
        showToast(`Session → ${targetSession}`,T.green)
      }
      else if(action==='batch'){
        if(!targetBatch){showToast('Enter batch',T.red);setProcessing(false);return}
        await updateStudentsRows({match:{id:{in:ids}},patch:{batch:targetBatch}})
        showToast(`Batch → ${targetBatch}`,T.green)
      }
      broadcastStudentsUpdate({type:'bulk_'+action,ids})
      onRefresh();onClose()
    }catch(err){showToast('Failed: '+err.message,T.red)}
    setProcessing(false)
  }

  const actions=[
    {key:'status',label:'Change Status',desc:'Update enrollment status'},
    {key:'promote',label:`Promote ${canPromote?'✓':'⚠'}`,desc:'Auto-promote via promotion map'},
    {key:'session',label:'Change Session',desc:'Move to different academic session'},
    {key:'batch',label:'Change Batch',desc:'Assign a new batch'},
    {key:'delete',label:'Archive',desc:'Soft-archive selected students',danger:true},
  ]

  return (
    <Modal onClose={onClose} width={440} title="Bulk Operations" subtitle={`${selected.length} students selected`}>
      <div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:16}}>
        {actions.map(a=>(
          <label key={a.key} style={{display:'flex',alignItems:'flex-start',gap:12,cursor:'pointer',padding:'11px 14px',borderRadius:T.r8,background:action===a.key?(a.danger?T.redLight:T.brandLight):'transparent',border:`1px solid ${action===a.key?(a.danger?T.redBorder:T.brandBorder):T.border}`,transition:'all .12s'}}>
            <input type="radio" name="ba" checked={action===a.key} onChange={()=>setAction(a.key)} style={{marginTop:2,accentColor:a.danger?T.red:T.brand}}/>
            <div>
              <div style={{fontSize:13,fontWeight:600,color:a.danger?T.red:T.text1}}>{a.label}</div>
              <div style={{fontSize:11,color:T.text3,marginTop:1}}>{a.desc}</div>
            </div>
            {action==='status'&&a.key==='status'&&(
              <Select value={newStatus} onChange={e=>setNewStatus(e.target.value)} style={{marginLeft:'auto',width:'auto'}}>
                {STATUSES.filter(s=>s!=='All').map(s=><option key={s}>{s}</option>)}
              </Select>
            )}
          </label>
        ))}
        {action==='session'&&<Select value={targetSession} onChange={e=>setTargetSession(e.target.value)}><option value="">— Select —</option>{SESSIONS.map(s=><option key={s}>{s}</option>)}</Select>}
        {action==='batch'&&<input value={targetBatch} onChange={e=>setTargetBatch(e.target.value)} placeholder="e.g. Umeed" style={{padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:13,background:T.surface,color:T.text1,fontFamily:'inherit',height:36}}/>}
      </div>
      <div style={{display:'flex',gap:10}}>
        <Btn onClick={handleBulkAction} disabled={processing||!can.write} variant={action==='delete'?'danger':'primary'} style={{flex:1,justifyContent:'center'}}>{processing?'Processing…':action==='delete'?'Archive Selected':'Apply'}</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  )
}

// ─── Session Rollover Wizard ──────────────────────────────────────────────────
function SessionRolloverWizard({ students, can, onClose, onRefresh, showToast }) {
  const [step,setStep]=useState(1)
  const [sourceSession,setSourceSession]=useState(shortSession(-1))   // last session → this session, not a fixed year
  const [targetSession,setTargetSession]=useState(shortSession(0))
  const [processing,setProcessing]=useState(false)
  const eligible=students.filter(s=>sameSession(s.session,sourceSession)&&s.status==='Active'&&!sameSession(s.session,targetSession))
  const preview=eligible.map(s=>({...s,newBatch:PROMOTION_MAP[s.batch]||s.batch,newSession:targetSession}))
  const alreadyRolled=students.filter(s=>sameSession(s.session,targetSession)).length

  const runRollover=async()=>{
    if(!can.write){showToast('No permission',T.red);return}
    if(!preview.length){showToast('No eligible students',T.amber);return}
    try{RateLimiter.check('students_rollover',3,60000)}catch(e){showToast(e.message,T.red);return}
    setProcessing(true)
    try{
      for(const s of preview){
        await updateStudentsRows({match:{id:s.id},patch:{session:s.newSession,batch:s.newBatch,status:'Active'}})
      }
      const passedOut=eligible.filter(s=>!PROMOTION_MAP[s.batch])
      for(const s of passedOut)await supabase.from('students').update({status:'Passed Out'}).eq('id',s.id)
      await auditLog('session_rollover',{from:sourceSession,to:targetSession,count:preview.length})
      showToast(`Rollover complete — ${preview.length} updated`,T.green);onRefresh();onClose()
    }catch(err){showToast('Failed: '+err.message,T.red)}
    setProcessing(false)
  }

  return (
    <Modal onClose={onClose} width={560} title="Session Rollover" subtitle={`Step ${step} of 3`}>
      <div style={{display:'flex',gap:8,marginBottom:24,alignItems:'center'}}>
        {[1,2,3].map(n=>(
          <div key={n} style={{display:'flex',alignItems:'center',gap:8,flex:n<3?1:0}}>
            <div style={{width:28,height:28,borderRadius:'50%',background:step>=n?T.brand:T.surface2,border:`1.5px solid ${step>=n?T.brand:T.border2}`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:12,fontWeight:700,color:step>=n?'#fff':T.text3,flexShrink:0}}>{n}</div>
            <span style={{fontSize:11,fontWeight:600,color:step>=n?T.brand:T.text4,whiteSpace:'nowrap'}}>{['Select','Preview','Confirm'][n-1]}</span>
            {n<3&&<div style={{flex:1,height:1,background:step>n?T.brand:T.border,minWidth:12}}/>}
          </div>
        ))}
      </div>
      {step===1&&(
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
          <FieldRow label="Source Session"><Select value={sourceSession} onChange={e=>setSourceSession(e.target.value)} style={{width:'100%'}}>{SESSIONS.map(s=><option key={s}>{s}</option>)}</Select></FieldRow>
          <FieldRow label="Target Session"><Select value={targetSession} onChange={e=>setTargetSession(e.target.value)} style={{width:'100%'}}>{SESSIONS.map(s=><option key={s}>{s}</option>)}</Select></FieldRow>
          {alreadyRolled>0&&<div style={{gridColumn:'1/-1',background:T.amberLight,border:`1px solid ${T.amberBorder}`,borderRadius:T.r8,padding:'10px 14px',fontSize:12,color:T.amber,fontWeight:600}}>⚠ {alreadyRolled} students already on {targetSession} — will be skipped.</div>}
        </div>
      )}
      {step===2&&(
        <div style={{maxHeight:280,overflowY:'auto',border:`1px solid ${T.border}`,borderRadius:T.r8}}>
          {preview.length===0?<div style={{padding:'24px',textAlign:'center',color:T.text4,fontSize:13}}>No eligible students.</div>:(
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
              <thead><tr style={{background:T.surface2}}>{['Student','Current','→ New','Status'].map(h=><th key={h} style={{padding:'8px 12px',textAlign:'left',fontWeight:600,color:T.text3,borderBottom:`1px solid ${T.border}`,fontSize:10,textTransform:'uppercase'}}>{h}</th>)}</tr></thead>
              <tbody>{preview.map(s=>(
                <tr key={s.id} style={{borderBottom:`1px solid ${T.border}`}}>
                  <td style={{padding:'8px 12px',fontWeight:600,color:T.text1}}>{s.name}</td>
                  <td style={{padding:'8px 12px',color:T.text3,fontSize:11}}>{s.batch} · {s.session}</td>
                  <td style={{padding:'8px 12px',color:T.brand,fontWeight:600,fontSize:11}}>{s.newBatch} · {s.newSession}</td>
                  <td style={{padding:'8px 12px'}}><span style={{fontSize:11,fontWeight:600,color:PROMOTION_MAP[s.batch]?T.green:T.red}}>{PROMOTION_MAP[s.batch]?'Active':'Passed Out'}</span></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
      )}
      {step===3&&(
        <div style={{textAlign:'center',padding:'32px 20px'}}>
          <div style={{fontSize:40,marginBottom:12}}>🔄</div>
          <div style={{fontWeight:700,fontSize:18,color:T.text1,marginBottom:8}}>Ready to Execute</div>
          <div style={{fontSize:13,color:T.text3,marginBottom:24}}><strong style={{color:T.text1}}>{preview.length}</strong> students will be updated</div>
          <Btn onClick={runRollover} disabled={processing||!can.write||!preview.length} variant='primary' size='lg' style={{justifyContent:'center'}}>{processing?'Processing…':'Execute Rollover'}</Btn>
        </div>
      )}
      {step<3&&(
        <div style={{display:'flex',justifyContent:'space-between',marginTop:20}}>
          {step>1?<Btn onClick={()=>setStep(s=>s-1)}>← Back</Btn>:<div/>}
          <Btn onClick={()=>setStep(s=>s+1)} variant='primary'>Next →</Btn>
        </div>
      )}
    </Modal>
  )
}

// ─── Bulk Fee Modal ───────────────────────────────────────────────────────────
function BulkFeeModal({ students, selectedIds, can, currentUser, isAdmin, onClose, onSaved, showToast }) {
  const [amount,setAmount]=useState('')
  const [monthFor,setMonthFor]=useState('')
  const [method,setMethod]=useState('Cash')
  const [saving,setSaving]=useState(false)
  const selected=students.filter(s=>selectedIds.has(s.id))
  const total=Number(amount||0)*selected.length

  const handleSave=async()=>{
    if(!can.fees){showToast('No permission',T.red);return}
    if(!amount||Number(amount)<=0){showToast('Enter valid amount',T.red);return}
    if(!monthFor){showToast('Enter month/description',T.red);return}
    if(selected.length>MAX_BULK_OPERATION_SIZE){showToast(`Max ${MAX_BULK_OPERATION_SIZE} students per bulk fee action`,T.red);return}
    try{RateLimiter.check('students_bulk_fee',5,60000)}catch(e){showToast(e.message,T.red);return}
    if(!(await askConfirm(`Collect ₹${total.toLocaleString('en-IN')} total across ${selected.length} students?`,{confirmLabel:'Collect'})))return
    const payDate=new Date().toISOString().slice(0,10)
    // FLOW FIX: a closed Accounts month must also stop fee collections dated in it.
    if(!(await confirmFeeMonthOpen(payDate,{isAdmin})))return
    // FLOW FIX: was hardcoded 'Admin' — every bulk receipt now records who actually collected it.
    const collectorName=currentUser?.name||currentUser?.userName||currentUser?.username||'Admin'
    setSaving(true)
    try{
      // Parse month for course fee — expects format like "January" or "Jan 2026"
      const monthName=monthFor.trim().split(' ')[0]
      const yr=Number(monthFor.trim().split(' ')[1])||new Date().getFullYear()
      let errors=0
      for(const s of selected){
        const gcc=gccStrFee(s.gcc_no)
        if(!gcc||gcc==='0'){errors++;continue}
        try{
          await collectFee({
            gcc,
            studentName:s.name,
            admNo:s.admission_no||'--',
            className:s.batch||s.class_name||'',
            course:s.course||'',
            hostelType:s.hostel_type||'Day Scholar',
            payDate,
            payMode:method,
            collectedBy:collectorName,
            receiptNo:rcptNo('BULK'),
            isRepeater:!!s.is_repeater,
            items:[{kind:'course',course:s.course||'',subtype:s.batch||'',month:monthName,year:yr,amount:Number(amount)}],
          })
        }catch(e){console.error('collectFee failed for',s.name,e);errors++}
      }
      await auditLog('bulk_fee_collection',{count:selected.length,errors,amount:Number(amount),monthFor,method,collected_by:collectorName})
      const msg=errors>0?`Collected for ${selected.length-errors}/${selected.length} students (${errors} failed)`:
        `Fee collected for ${selected.length} students`
      showToast(msg,errors>0?T.amber:T.green);onSaved();onClose()
    }catch(err){showToast('Failed: '+err.message,T.red)}
    setSaving(false)
  }

  return (
    <Modal onClose={onClose} width={440} title="Bulk Fee Collection" subtitle={`${selected.length} students`}>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:12,marginBottom:16}}>
        <FieldRow label="Amount / Student (₹)"><input type="number" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="e.g. 2500" style={{width:'100%',padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,height:36,fontFamily:'inherit',boxSizing:'border-box'}}/></FieldRow>
        <FieldRow label="Month For"><input value={monthFor} onChange={e=>setMonthFor(e.target.value)} placeholder="e.g. Jan 2026" style={{width:'100%',padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,height:36,fontFamily:'inherit',boxSizing:'border-box'}}/></FieldRow>
        <FieldRow label="Method"><Select value={method} onChange={e=>setMethod(e.target.value)} style={{width:'100%'}}>{['Cash','UPI','Bank Transfer','Cheque'].map(m=><option key={m}>{m}</option>)}</Select></FieldRow>
        <div style={{display:'flex',flexDirection:'column',justifyContent:'flex-end'}}>
          <div style={{fontSize:10,color:T.text4,fontWeight:600,textTransform:'uppercase',letterSpacing:'.06em',marginBottom:4}}>Total</div>
          <div style={{fontSize:22,fontWeight:700,color:T.green}}>₹{fmt(total)}</div>
        </div>
      </div>
      <div style={{display:'flex',gap:10}}>
        <Btn onClick={handleSave} disabled={saving||!can.fees} variant='success' style={{flex:1,justifyContent:'center'}}>{saving?'Saving…':'Collect Fee'}</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  )
}

// ─── Merge Duplicates Modal ───────────────────────────────────────────────────
function MergeDuplicatesModal({ students, can, onClose, onRefresh, showToast }) {
  const [primaryId,setPrimaryId]=useState('')
  const [mergeIds,setMergeIds]=useState([])
  const [processing,setProcessing]=useState(false)
  const duplicates=useMemo(()=>{
    const dups=[],byName={},byPhone={}
    students.forEach(s=>{
      if(s.name){const k=s.name.toLowerCase().trim();if(!byName[k])byName[k]=[];byName[k].push(s)}
      if(s.phone){if(!byPhone[s.phone])byPhone[s.phone]=[];byPhone[s.phone].push(s)}
    })
    Object.values(byName).forEach(g=>{if(g.length>1)dups.push({type:'Name',students:g})})
    Object.values(byPhone).forEach(g=>{if(g.length>1)dups.push({type:'Phone',students:g})})
    return dups
  },[students])

  const handleMerge=async()=>{
    if(!can.write){showToast('No permission',T.red);return}
    if(!primaryId||!mergeIds.length){showToast('Select records',T.red);return}
    try{RateLimiter.check('students_merge',5,60000)}catch(e){showToast(e.message,T.red);return}
    if(!(await askConfirm(`Merge ${mergeIds.length} duplicate record(s) into the selected primary? Attendance, exam marks and documents will move to the primary (fee payments stay on their own GCC number); the duplicates will be archived.`,{confirmLabel:'Merge',danger:true})))return
    setProcessing(true)
    try{
      // The tables that really hold per-student history (the old list named tables that do not exist, so nothing moved and the
      // merge still said "Merged successfully"). Fees are keyed by GCC number, not student id, so they stay on their GCC.
      for(const tbl of['attendance_records','exam_marks','student_documents']){
        const{error:mvErr}=await supabase.from(tbl).update({student_id:primaryId}).in('student_id',mergeIds)
        if(mvErr)throw new Error(`could not move ${tbl} (${mvErr.message}). Nothing was archived.`)
      }
      const{error:arcErr}=await supabase.from('students').update({deleted_at:new Date().toISOString(),remarks:'Merged into '+primaryId}).in('id',mergeIds)
      if(arcErr)throw arcErr
      await auditLog('merge_duplicates',{primaryId,mergeIds})
      broadcastStudentsUpdate({type:'merge',primaryId,mergeIds})
      showToast('Merged successfully',T.green);onRefresh();onClose()
    }catch(err){showToast('Merge failed: '+err.message,T.red)}
    setProcessing(false)
  }

  return (
    <Modal onClose={onClose} width={480} title="Merge Duplicates" subtitle={`${duplicates.length} groups found`}>
      <div style={{maxHeight:320,overflowY:'auto',marginBottom:12}}>
        {duplicates.length===0?<div style={{textAlign:'center',padding:'32px',color:T.text4,fontSize:13}}>No duplicates detected.</div>
        :duplicates.map((group,idx)=>(
          <div key={idx} style={{marginBottom:10,padding:'12px',background:T.surface2,borderRadius:T.r8,border:`1px solid ${T.border}`}}>
            <div style={{fontSize:10,fontWeight:600,color:T.text4,marginBottom:8,textTransform:'uppercase',letterSpacing:'.07em'}}>{group.type} Match</div>
            {group.students.map(s=>(
              <label key={s.id} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 0',borderBottom:`1px solid ${T.border}`,cursor:'pointer'}}>
                <input type="radio" name={`p_${idx}`} checked={primaryId===s.id} onChange={()=>{setPrimaryId(s.id);setMergeIds(group.students.filter(x=>x.id!==s.id).map(x=>x.id))}} style={{accentColor:T.brand}}/>
                <Avatar name={s.name} size={24}/>
                <span style={{fontSize:13,fontWeight:600,color:T.text1,flex:1}}>{s.name}</span>
                <span style={{fontSize:11,color:T.text3}}>GCC-{s.gcc_no}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
      <div style={{fontSize:11,color:T.amber,padding:'8px 0',fontWeight:600}}>ℹ Duplicates will be archived, not deleted.</div>
      <div style={{display:'flex',gap:10,marginTop:10}}>
        <Btn onClick={handleMerge} disabled={processing||!can.write} variant='danger' style={{flex:1,justifyContent:'center'}}>Merge & Archive</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  )
}

// ─── House Reassignment Modal ─────────────────────────────────────────────────
function HouseReassignmentModal({ students, selectedIds, can, onClose, onRefresh, showToast, houseOptions }) {
  const [newHouse,setNewHouse]=useState('')
  const [processing,setProcessing]=useState(false)
  const handleReassign=async()=>{
    if(!can.write){showToast('No permission',T.red);return}
    if(!newHouse){showToast('Select a house',T.red);return}
    if(selectedIds.size>MAX_BULK_OPERATION_SIZE){showToast(`Max ${MAX_BULK_OPERATION_SIZE} students per bulk action`,T.red);return}
    try{RateLimiter.check('students_house_reassign',8,60000)}catch(e){showToast(e.message,T.red);return}
    setProcessing(true)
    try{
      const ids=Array.from(selectedIds)
      const selectedStudents=students.filter(s=>selectedIds.has(s.id))
      await bulkAllocateStudents(
        selectedStudents.map(s=>({id:s.id,name:s.name,gcc_no:s.gcc_no,class_name:s.class_name})),
        newHouse
      )
      await auditLog('bulk_house_reassign',{ids,newHouse})
      showToast(`${selectedIds.size} → ${newHouse}`,T.green);onRefresh();onClose()
    }
    catch(err){showToast('Failed: '+err.message,T.red)}
    setProcessing(false)
  }
  return (
    <Modal onClose={onClose} width={360} title="Bulk House Reassignment" subtitle={`${selectedIds.size} students`}>
      <FieldRow label="New House" style={{marginBottom:16}}>
        <Select value={newHouse} onChange={e=>setNewHouse(e.target.value)} style={{width:'100%'}}><option value="">— Select House —</option>{(houseOptions?.length?houseOptions:HOUSES_LIST).map(h=><option key={h}>{h}</option>)}</Select>
      </FieldRow>
      <div style={{display:'flex',gap:10,marginTop:16}}>
        <Btn onClick={handleReassign} disabled={processing||!can.write} variant='primary' style={{flex:1,justifyContent:'center'}}>Reassign</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  )
}

// ─── Analytics Panel ──────────────────────────────────────────────────────────
function AnalyticsPanel({ students, houseOptions }) {
  const houseList = houseOptions?.length ? houseOptions : HOUSES_LIST
  const byHouse=houseList.reduce((a,h)=>{a[h]=students.filter(s=>s.house===h).length;return a},{})
  const maxHouse=Math.max(...Object.values(byHouse),1)
  const byCourse=Object.keys(COURSE_STRUCTURE).reduce((a,c)=>{a[c]=students.filter(s=>s.course===c).length;return a},{})
  const male=students.filter(s=>s.gender==='Male').length
  const female=students.filter(s=>s.gender==='Female').length
  const total=male+female||1
  const boarders=students.filter(s=>s.hostel_type==='Boarder').length
  const dayBoard=students.filter(s=>s.hostel_type==='Day Boarder').length
  const dayScholar=students.filter(s=>s.hostel_type==='Day Scholar').length

  return (
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(240px,1fr))',gap:12,marginBottom:16}}>
      <Card>
        <div style={{padding:'16px'}}>
          <div style={{fontSize:11,fontWeight:600,color:T.text4,marginBottom:14,textTransform:'uppercase',letterSpacing:'.08em'}}>House Census</div>
          {houseList.map(h=>{
            const c=HOUSE_COLORS[h]||T.text3,n=byHouse[h]||0
            return (
              <div key={h} style={{display:'flex',alignItems:'center',gap:8,marginBottom:6}}>
                <span style={{width:60,fontSize:10,fontWeight:600,color:c,textAlign:'right',flexShrink:0}}>{h}</span>
                <div style={{flex:1,height:4,background:T.surface2,borderRadius:2,overflow:'hidden'}}>
                  <div style={{height:'100%',width:`${(n/maxHouse)*100}%`,background:c,borderRadius:2}}/>
                </div>
                <span style={{width:18,fontSize:11,fontWeight:700,color:T.text1,textAlign:'right'}}>{n}</span>
              </div>
            )
          })}
        </div>
      </Card>
      <Card>
        <div style={{padding:'16px'}}>
          <div style={{fontSize:11,fontWeight:600,color:T.text4,marginBottom:14,textTransform:'uppercase',letterSpacing:'.08em'}}>Course Distribution</div>
          {Object.entries(byCourse).map(([c,n])=>{
            const cs=COURSE_STRUCTURE[c]
            return (
              <div key={c} style={{display:'flex',alignItems:'center',gap:10,marginBottom:10}}>
                <div style={{width:10,height:10,borderRadius:2,background:cs?.color||T.text3,flexShrink:0}}/>
                <span style={{flex:1,fontSize:13,color:T.text2}}>{c}</span>
                <span style={{fontSize:13,fontWeight:700,color:T.text1}}>{n}</span>
                <div style={{width:60,height:4,background:T.surface2,borderRadius:2,overflow:'hidden'}}>
                  <div style={{height:'100%',width:`${(n/students.length||0)*100}%`,background:cs?.color||T.text3,borderRadius:2}}/>
                </div>
              </div>
            )
          })}
        </div>
      </Card>
      <Card>
        <div style={{padding:'16px'}}>
          <div style={{fontSize:11,fontWeight:600,color:T.text4,marginBottom:14,textTransform:'uppercase',letterSpacing:'.08em'}}>Gender & Hostel</div>
          <div style={{display:'flex',height:6,borderRadius:T.r4,overflow:'hidden',marginBottom:10,border:`1px solid ${T.border}`}}>
            <div style={{width:`${(male/total)*100}%`,background:'#3B82F6'}}/>
            <div style={{width:`${(female/total)*100}%`,background:'#EC4899'}}/>
          </div>
          <div style={{display:'flex',gap:16,fontSize:12,marginBottom:16}}>
            <span style={{color:'#3B82F6',fontWeight:700}}>{male} <span style={{color:T.text3,fontWeight:400}}>male</span></span>
            <span style={{color:'#EC4899',fontWeight:700}}>{female} <span style={{color:T.text3,fontWeight:400}}>female</span></span>
          </div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8}}>
            {[['Boarders',boarders,T.green],['Day Board',dayBoard,T.amber],['Day Scholar',dayScholar,T.text3]].map(([l,n,c])=>(
              <div key={l} style={{background:T.surface2,border:`1px solid ${T.border}`,borderRadius:T.r8,padding:'10px 8px',textAlign:'center'}}>
                <div style={{fontSize:20,fontWeight:700,color:c}}>{n}</div>
                <div style={{fontSize:9,color:T.text4,marginTop:2,textTransform:'uppercase',letterSpacing:'.07em',fontWeight:600}}>{l}</div>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  )
}

// ─── Print Helpers ────────────────────────────────────────────────────────────
function printIDCard(student) {
  const w=window.open('','_blank')
  w.document.write(`<html><head><title>ID Card</title><style>
    body{margin:0;display:flex;justify-content:center;padding:20px;background:#f1f5f9;font-family:system-ui,sans-serif}
    @media print{body{padding:0;background:#fff}}
    .card{width:3.375in;height:2.125in;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;box-shadow:0 4px 12px rgba(0,0,0,.12)}
    .hdr{background:#1e3a6e;color:#fff;padding:8px 12px;display:flex;align-items:center;gap:8px}
    .logo{font-size:16px;font-weight:800;letter-spacing:-.02em}.sub{font-size:9px;line-height:1.5;opacity:.85}
    .body{display:flex;padding:10px 12px;gap:10px}.photo{width:56px;height:70px;border:1px solid #e2e8f0;border-radius:6px;background:#f1f5f9;display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0}
    .name{font-size:13px;font-weight:800;color:#0f172a;margin-bottom:4px}
    .f{font-size:9px;color:#64748b;margin-bottom:2px}.f span{font-weight:700;color:#0f172a}
    .gcc{font-size:15px;font-weight:800;color:#1e3a6e;margin-top:6px;letter-spacing:.02em}
  </style></head><body>
  <div class="card">
    <div class="hdr"><div class="logo">GNSI</div><div class="sub">Guidance Navodaya & Sainik Institute<br>Khangabok, Thoubal, Manipur</div></div>
    <div class="body">
      <div class="photo">${student.photo_url?`<img src="${student.photo_url}" style="width:100%;height:100%;object-fit:cover;border-radius:6px"/>`:'👤'}</div>
      <div>
        <div class="name">${student.name}</div>
        <div class="f">Batch: <span>${student.batch||'—'}</span></div>
        <div class="f">Course: <span>${student.course||'—'}</span></div>
        <div class="f">House: <span>${student.house||'—'}</span></div>
        <div class="f">Session: <span>${student.session||'—'}</span></div>
        <div class="gcc">GCC-${student.gcc_no}</div>
      </div>
    </div>
  </div>
  <script>window.print()</script></body></html>`)
  w.document.close()
}

function printBatchList(students, label, canViewPII = false) {
  const rows = students.map((s, i) => `
    <tr style="background:${i%2?'#f8fafc':'#fff'}">
      <td>${i+1}</td><td>${s.gcc_no||''}</td><td>${s.name}</td>
      <td>${s.batch||''}</td><td>${s.house||''}</td><td>${s.hostel_type||''}</td>
      <td>${canViewPII ? (s.phone||'') : '🔒'}</td>
    </tr>`).join('')
  const w = window.open('', '_blank')
  w.document.write(rebrandReport(`<html><head><title>Student List</title><style>
    body{font-family:system-ui,sans-serif;font-size:11px;padding:20px;color:#334155}
    h2{color:#0f172a;margin-bottom:4px}
    table{width:100%;border-collapse:collapse}
    th,td{border:1px solid #e2e8f0;padding:6px 10px;text-align:left}
    th{background:#1e3a6e;color:#fff;font-weight:600}
  </style></head><body>
    <h2>GNSI Student List${label ? ` — ${label}` : ''}</h2>
    <p style="color:#64748b;margin-bottom:12px">Total: ${students.length} · ${new Date().toLocaleDateString('en-IN')}</p>
    <table><thead><tr>
      <th>#</th><th>GCC</th><th>Name</th><th>Batch</th><th>House</th><th>Hostel</th>
      <th>${canViewPII ? 'Phone' : 'Phone'}</th>
    </tr></thead><tbody>${rows}</tbody></table>
  </body></html>`, { title: 'Student List', drop: ["h2"] }))
  w.document.close()
  w.print()
}

// Same receipt as Fees → Collect and the Student Fee Ledger (premiumReceipt.js).
function printStudentFeeReceipt(student, payment) {
  const r=payment.rcpt||{}
  printFeeReceipt({
    receipt_no:r.receipt_no||'—', pay_date:payment.payment_date, pay_mode:payment.mode||payment.payment_method||'—',
    txn_ref:r.txn_ref, collected_by:r.collected_by,
    student_name:student.name, adm_no:student.admission_no, gcc_no:student.gcc_no,
    class_name:[student.class_name,student.batch].filter(Boolean).join(' · '), course:student.course, hostel_type:student.hostel_type,
    items:[{particulars:r.particulars||payment.type||'Fee', period:r.period||payment.desc||'—', category:r.category||payment.type||'—', amount:payment.amount}],
  })
}

// ─── Report Generator: data + print helpers ──────────────────────────────────
function getReportFieldValue(s, key, feeData, attData, examData) {
  switch (key) {
    case 'age':            return getAge(s.dob) ?? '—'
    case 'dob':            return fmtD(s.dob)
    case 'admission_date': return fmtD(s.admission_date)
    case 'fee_dues':       return feeData[s.id]?.dues || 0
    case 'last_paid':      return feeData[s.id]?.lastPaid || '—'
    case 'attendance':     return attData[s.id] != null ? `${attData[s.id].toFixed(1)}%` : '—'
    case 'latest_score':   return examData[s.id]?.[0]?.total ?? '—'
    case 'avg_score': {
      const exams = examData[s.id]
      if (!exams?.length) return '—'
      return Math.round(exams.reduce((a,e)=>a+(e.total||0),0)/exams.length)
    }
    case 'best_score': {
      const exams = examData[s.id]
      if (!exams?.length) return '—'
      return Math.max(...exams.map(e=>e.total||0))
    }
    case 'exam_count':     return examData[s.id]?.length || 0
    default:                return s[key] ?? '—'
  }
}

function printProfessionalReport(cfg) {
  const { title, subtitle, reportTypeLabel, rows, fields, groupBy, includeSummary, includeSignature, filterSummary, generatedBy, watermark, summaryStats } = cfg

  const groups = groupBy && groupBy !== 'none'
    ? rows.reduce((acc, r) => { const k = r.__group || 'Unassigned'; (acc[k] = acc[k] || []).push(r); return acc }, {})
    : { '': rows }

  const sumCols = ['fee_dues']
  const avgCols = ['latest_score','avg_score','best_score']
  const theadHTML = `<tr>${fields.map(f => `<th>${f.label}</th>`).join('')}</tr>`

  const sectionHTML = Object.entries(groups).map(([gName, gRows]) => {
    const body = gRows.map((r, i) => `
      <tr style="background:${i % 2 ? '#F8FAFC' : '#fff'}">
        ${fields.map(f => `<td>${r[f.key] ?? '—'}</td>`).join('')}
      </tr>`).join('')
    const subtotalCells = fields.map((f, i) => {
      if (sumCols.includes(f.key)) {
        const sum = gRows.reduce((a, r) => a + (Number(r[f.key]) || 0), 0)
        return `<td><strong>${fmt(sum)}</strong></td>`
      }
      if (avgCols.includes(f.key)) {
        const vals = gRows.map(r => Number(r[f.key])).filter(v => !isNaN(v))
        const avg = vals.length ? vals.reduce((a,v)=>a+v,0)/vals.length : null
        return `<td><strong>${avg!=null ? `avg ${avg.toFixed(0)}` : '—'}</strong></td>`
      }
      return i === 0 ? `<td><strong>Subtotal (${gRows.length})</strong></td>` : `<td></td>`
    }).join('')
    return `
      ${gName ? `<tr class="grouphead"><td colspan="${fields.length}">${gName} <span>(${gRows.length})</span></td></tr>` : ''}
      ${body}
      ${gName ? `<tr class="subtotal">${subtotalCells}</tr>` : ''}
    `
  }).join('')

  const w = window.open('', '_blank')
  w.document.write(rebrandReport(`<html><head><title>${title}</title><style>
    @page { size: A4 portrait; margin: 14mm 12mm; }
    *{box-sizing:border-box}
    body{font-family:'Segoe UI',system-ui,sans-serif;color:#1E293B;padding:0;margin:0;font-size:11px}
    .letterhead{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1e3a6e;padding-bottom:12px;margin-bottom:14px}
    .brand{font-size:20px;font-weight:800;color:#1e3a6e;letter-spacing:-.02em}
    .brand-sub{font-size:10px;color:#64748B;margin-top:2px;line-height:1.5}
    .meta-box{text-align:right;font-size:10px;color:#64748B}
    .meta-box b{color:#0F172A}
    .report-title{font-size:16px;font-weight:800;color:#0F172A;margin:6px 0 2px}
    .report-sub{font-size:11px;color:#64748B;margin-bottom:4px}
    .filter-line{font-size:9.5px;color:#94A3B8;margin-bottom:14px;font-style:italic}
    .summary{display:flex;gap:10px;margin-bottom:16px;flex-wrap:wrap}
    .stat{flex:1;min-width:100px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px 12px}
    .stat .n{font-size:18px;font-weight:800;color:#0F172A}
    .stat .l{font-size:9px;color:#64748B;text-transform:uppercase;letter-spacing:.06em;margin-top:2px}
    table{width:100%;border-collapse:collapse;margin-bottom:6px}
    thead{display:table-header-group}
    tr{page-break-inside:avoid}
    th{background:#0F172A;color:#fff;padding:7px 9px;text-align:left;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
    td{padding:6px 9px;border-bottom:1px solid #E2E8F0;font-size:10.5px}
    tr.grouphead td{background:#eef2f9;color:#132a4f;font-weight:800;font-size:11px;padding:8px 9px;border-top:2px solid #c9d4e8}
    tr.grouphead span{color:#64748B;font-weight:500;font-size:9.5px}
    tr.subtotal td{background:#F1F5F9;font-weight:700;border-bottom:2px solid #CBD5E1}
    .signatures{display:flex;justify-content:space-between;margin-top:36px;font-size:10px;color:#475569}
    .sig-line{border-top:1px solid #94A3B8;padding-top:4px;width:150px;text-align:center}
    .footnote{margin-top:18px;font-size:8.5px;color:#94A3B8;text-align:center;border-top:1px solid #E2E8F0;padding-top:8px}
    .watermark{position:fixed;top:45%;left:10%;font-size:64px;color:rgba(220,38,38,.07);font-weight:800;transform:rotate(-30deg);z-index:-1}
  </style></head><body>
    ${watermark ? `<div class="watermark">CONFIDENTIAL</div>` : ''}
    <div class="letterhead">
      <div>
        <div class="brand">GNSI</div>
        <div class="brand-sub">Guidance Navodaya & Sainik Institute<br>Khangabok, Thoubal, Manipur · Est. 2016</div>
      </div>
      <div class="meta-box">
        <div>Generated: <b>${new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</b></div>
        <div>By: <b>${generatedBy || '—'}</b></div>
        <div>Records: <b>${rows.length}</b></div>
      </div>
    </div>
    <div class="report-title">${title}</div>
    ${subtitle ? `<div class="report-sub">${subtitle}</div>` : ''}
    ${filterSummary ? `<div class="filter-line">Filters: ${filterSummary}</div>` : ''}
    ${includeSummary && summaryStats?.length ? `
      <div class="summary">
        ${summaryStats.map(s => `<div class="stat"><div class="n">${s.value}</div><div class="l">${s.label}</div></div>`).join('')}
      </div>` : ''}
    <table><thead>${theadHTML}</thead><tbody>${sectionHTML}</tbody></table>
    ${includeSignature ? `
      <div class="signatures">
        <div class="sig-line">Prepared By</div>
        <div class="sig-line">Checked By</div>
        <div class="sig-line">Principal / Director</div>
      </div>` : ''}
    <div class="footnote">GNSI Portal · ${reportTypeLabel} · Generated automatically — verify figures before official use</div>
    <script>window.onload=()=>setTimeout(()=>window.print(),350)</script>
  </body></html>`, { title: title, drop: [".letterhead"] }))
  w.document.close()
}

// ─── Report Generator: UI primitives ─────────────────────────────────────────
function ReportPill({ label, active, onClick, color = T.brand }) {
  return (
    <button onClick={onClick} style={{
      padding:'5px 12px', borderRadius:T.r24, fontSize:12, fontWeight:600,
      border:`1.5px solid ${active?color:T.border}`,
      background:active?`${color}12`:T.surface, color:active?color:T.text2,
      cursor:'pointer', fontFamily:'inherit', whiteSpace:'nowrap',
    }}>{label}</button>
  )
}

function MultiPicker({ label, options, selected, onChange, color = T.brand }) {
  const toggle = v => onChange(selected.includes(v) ? selected.filter(x=>x!==v) : [...selected, v])
  return (
    <div style={{marginBottom:12}}>
      <Label>{label}{selected.length>0 && <span style={{color}}> · {selected.length} selected</span>}</Label>
      <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
        {options.map(o=><ReportPill key={o} label={o} active={selected.includes(o)} onClick={()=>toggle(o)} color={color}/>)}
        {options.length===0 && <span style={{fontSize:12,color:T.text4}}>No options available</span>}
      </div>
    </div>
  )
}

// ─── Report Generator: main modal ────────────────────────────────────────────
function ReportGeneratorModal({ students, feeData, attData, examData, houseOptions, can, role, onClose, showToast }) {
  const isMobile = useIsMobile()
  const [reportType, setReportType] = useState('directory')
  const [rf, setRf] = useState({
    course:[], batch:[], house:[], hostel:[], status:[], gender:[], session:[],
    gccMin:'', gccMax:'', ageMin:'', ageMax:'', admFrom:'', admTo:'',
    duesOnly:false, lowAttendance:false, attBelowPct:'50',
  })
  const [columns, setColumns]   = useState(REPORT_TYPES[0].cols)
  const [groupBy, setGroupBy]   = useState('none')
  const [sortBy, setSortBy]     = useState('name')
  const [reportTitle, setReportTitle] = useState('Student Directory Report')
  const [includeSummary, setIncludeSummary]     = useState(true)
  const [includeSignature, setIncludeSignature] = useState(true)
  const [presets, setPresets]   = useState(() => { try { return JSON.parse(localStorage.getItem(REPORT_PRESETS_KEY)||'[]') } catch { return [] } })
  const [presetName, setPresetName] = useState('')

  const allBatches = Array.from(new Set(students.map(s=>canonicalBatch(s.batch)).filter(Boolean))).sort()
  const availableFields = REPORT_FIELDS.filter(f => can.viewPII || !f.pii)
  const fieldGroups = Array.from(new Set(availableFields.map(f=>f.group)))

  const applyReportType = key => {
    const rt = REPORT_TYPES.find(r=>r.key===key)
    setReportType(key)
    setColumns(rt.cols.filter(c => availableFields.some(f=>f.key===c)))
    setGroupBy(rt.groupBy)
    setReportTitle(rt.label + ' — ' + new Date().toLocaleDateString('en-IN', {month:'long', year:'numeric'}))
    setRf(prev => ({ ...prev, duesOnly: rt.duesOnly }))
  }

  const setField = (k,v) => setRf(prev => ({ ...prev, [k]: v }))

  const matched = useMemo(() => students.filter(s => {
    if (rf.course.length  && !rf.course.includes(courseOf(s)))   return false
    if (rf.batch.length   && !rf.batch.includes(canonicalBatch(s.batch))) return false
    if (rf.house.length   && !rf.house.includes(s.house))        return false
    if (rf.hostel.length  && !rf.hostel.includes(s.hostel_type)) return false
    if (rf.status.length  && !rf.status.includes(s.status))      return false
    if (rf.gender.length  && !rf.gender.includes(s.gender))       return false
    if (rf.session.length && !rf.session.some(x=>sameSession(x,s.session)))     return false
    if (rf.gccMin && Number(s.gcc_no) < Number(rf.gccMin)) return false
    if (rf.gccMax && Number(s.gcc_no) > Number(rf.gccMax)) return false
    if (rf.ageMin) { const a=getAge(s.dob); if (a==null||a<Number(rf.ageMin)) return false }
    if (rf.ageMax) { const a=getAge(s.dob); if (a==null||a>Number(rf.ageMax)) return false }
    if (rf.admFrom && (!s.admission_date || s.admission_date < rf.admFrom)) return false
    if (rf.admTo   && (!s.admission_date || s.admission_date > rf.admTo))   return false
    if (rf.duesOnly && !(feeData[s.id]?.dues > 0)) return false
    if (rf.lowAttendance) { const a=attData[s.id]; if (a==null || a >= Number(rf.attBelowPct||50)) return false }
    return true
  }), [students, rf, feeData, attData])

  const sorted = useMemo(() => {
    const arr = [...matched]
    arr.sort((a,b) => {
      if (sortBy==='gcc_no')     return Number(a.gcc_no||0)-Number(b.gcc_no||0)
      if (sortBy==='fee_dues')   return (feeData[b.id]?.dues||0)-(feeData[a.id]?.dues||0)
      if (sortBy==='attendance') return (attData[a.id]??999)-(attData[b.id]??999)
      if (sortBy==='batch')      return (a.batch||'').localeCompare(b.batch||'')
      return (a.name||'').localeCompare(b.name||'')
    })
    return arr
  }, [matched, sortBy, feeData, attData])

  const hasAdvancedFilters = rf.course.length||rf.batch.length||rf.house.length||rf.hostel.length||rf.status.length||rf.gender.length||rf.session.length||rf.gccMin||rf.gccMax||rf.ageMin||rf.ageMax||rf.admFrom||rf.admTo||rf.duesOnly||rf.lowAttendance

  const clearFilters = () => setRf({course:[],batch:[],house:[],hostel:[],status:[],gender:[],session:[],gccMin:'',gccMax:'',ageMin:'',ageMax:'',admFrom:'',admTo:'',duesOnly:false,lowAttendance:false,attBelowPct:'50'})

  const toggleColumn = key => setColumns(prev => prev.includes(key) ? prev.filter(c=>c!==key) : [...prev, key])

  const buildRows = () => sorted.map(s => {
    const row = { id:s.id }
    columns.forEach(c => { row[c] = getReportFieldValue(s, c, feeData, attData, examData) })
    if (groupBy !== 'none') row.__group = getReportFieldValue(s, groupBy==='hostel'?'hostel_type':groupBy, feeData, attData, examData) || 'Unassigned'
    return row
  })

  const filterSummaryText = () => {
    const parts = []
    if (rf.course.length)  parts.push(`Course: ${rf.course.join(', ')}`)
    if (rf.batch.length)   parts.push(`Batch: ${rf.batch.join(', ')}`)
    if (rf.house.length)   parts.push(`House: ${rf.house.join(', ')}`)
    if (rf.hostel.length)  parts.push(`Hostel: ${rf.hostel.join(', ')}`)
    if (rf.status.length)  parts.push(`Status: ${rf.status.join(', ')}`)
    if (rf.gender.length)  parts.push(`Gender: ${rf.gender.join(', ')}`)
    if (rf.session.length) parts.push(`Session: ${rf.session.join(', ')}`)
    if (rf.gccMin||rf.gccMax) parts.push(`GCC ${rf.gccMin||'…'}–${rf.gccMax||'…'}`)
    if (rf.ageMin||rf.ageMax) parts.push(`Age ${rf.ageMin||'…'}–${rf.ageMax||'…'}`)
    if (rf.admFrom||rf.admTo) parts.push(`Admitted ${rf.admFrom||'…'} to ${rf.admTo||'…'}`)
    if (rf.duesOnly)       parts.push('Fee dues only')
    if (rf.lowAttendance)  parts.push(`Attendance below ${rf.attBelowPct}%`)
    return parts.length ? parts.join(' · ') : 'No filters applied — all students included'
  }

  const buildSummaryStats = () => {
    const stats = [{ label:'Total Records', value: sorted.length }]
    if (reportType==='fees') {
      const totalDues = sorted.reduce((a,s)=>a+(feeData[s.id]?.dues||0),0)
      stats.push({ label:'Total Outstanding', value:`₹${fmt(totalDues)}` })
      stats.push({ label:'With Dues', value: sorted.filter(s=>feeData[s.id]?.dues>0).length })
    } else if (reportType==='attendance') {
      const withAtt = sorted.filter(s=>attData[s.id]!=null)
      const avg = withAtt.length ? withAtt.reduce((a,s)=>a+attData[s.id],0)/withAtt.length : 0
      stats.push({ label:'Average Attendance', value:`${avg.toFixed(1)}%` })
      stats.push({ label:'Below 75%', value: withAtt.filter(s=>attData[s.id]<75).length })
    } else if (reportType==='academic') {
      const withScore = sorted.filter(s=>examData[s.id]?.[0]?.total!=null)
      const avg = withScore.length ? withScore.reduce((a,s)=>a+(examData[s.id][0].total||0),0)/withScore.length : 0
      stats.push({ label:'Average Score', value: avg.toFixed(0) })
      const withExams = sorted.filter(s=>examData[s.id]?.length>0)
      const highest = withExams.length ? Math.max(...withExams.map(s=>Math.max(...examData[s.id].map(e=>e.total||0)))) : 0
      stats.push({ label:'Highest Score', value: highest })
    } else {
      stats.push({ label:'Active', value: sorted.filter(s=>s.status==='Active').length })
      stats.push({ label:'Boarders', value: sorted.filter(s=>s.hostel_type==='Boarder').length })
    }
    return stats
  }

  const handleGeneratePDF = () => {
    if (!sorted.length) { showToast('No students match these filters', T.red); return }
    const rt = REPORT_TYPES.find(r=>r.key===reportType)
    const fields = columns.map(c => REPORT_FIELDS.find(f=>f.key===c)).filter(Boolean)
    if (!fields.length) { showToast('Select at least one column', T.red); return }
    printProfessionalReport({
      title: reportTitle || rt.label,
      subtitle: rt.desc,
      reportTypeLabel: rt.label,
      rows: buildRows(),
      fields,
      groupBy,
      includeSummary, includeSignature,
      filterSummary: filterSummaryText(),
      generatedBy: role ? role.charAt(0).toUpperCase()+role.slice(1) : 'Staff',
      watermark: fields.some(f=>f.pii),
      summaryStats: buildSummaryStats(),
    })
    showToast('Report opened — use Print → Save as PDF', T.brand)
  }

  const handleExportCSV = () => {
    if (!sorted.length) { showToast('No students match these filters', T.red); return }
    const fields = columns.map(c => REPORT_FIELDS.find(f=>f.key===c)).filter(Boolean)
    const rows = buildRows().map(r => {
      const out = {}
      fields.forEach(f => { out[f.label] = r[f.key] })
      return out
    })
    downloadCSV(rows, `${(reportTitle||'report').replace(/\s+/g,'_').toLowerCase()}_${new Date().toISOString().slice(0,10)}.csv`)
    showToast('CSV exported', T.green)
  }

  const savePresetFn = () => {
    if (!presetName.trim()) return
    const next = [...presets.filter(p=>p.name!==presetName.trim()), { name:presetName.trim(), reportType, rf, columns, groupBy, sortBy }].slice(-MAX_REPORT_PRESETS)
    setPresets(next); localStorage.setItem(REPORT_PRESETS_KEY, JSON.stringify(next))
    setPresetName(''); showToast('Report preset saved', T.brand)
  }
  const loadPresetFn = p => {
    setReportType(p.reportType); setRf(p.rf); setColumns(p.columns); setGroupBy(p.groupBy); setSortBy(p.sortBy||'name')
    showToast(`Loaded preset "${p.name}"`, T.brand)
  }
  const removePresetFn = name => {
    const next = presets.filter(p=>p.name!==name); setPresets(next); localStorage.setItem(REPORT_PRESETS_KEY, JSON.stringify(next))
  }

  return (
    <Modal onClose={onClose} width={820} title="Report Generator" subtitle="Build a filtered, professional report — print to PDF or export to CSV">
      <Label>Report Type</Label>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(220px,1fr))',gap:8,marginBottom:18}}>
        {REPORT_TYPES.map(rt => (
          <div key={rt.key} onClick={()=>applyReportType(rt.key)} style={{
            padding:'12px 14px', borderRadius:T.r10, cursor:'pointer',
            border:`1.5px solid ${reportType===rt.key?T.brand:T.border}`,
            background:reportType===rt.key?T.brandLight:T.surface,
          }}>
            <div style={{fontSize:13,fontWeight:700,color:reportType===rt.key?T.brandText:T.text1,marginBottom:2}}>{rt.icon} {rt.label}</div>
            <div style={{fontSize:11,color:T.text3,lineHeight:1.4}}>{rt.desc}</div>
          </div>
        ))}
      </div>

      <Divider label="Advanced Filters"/>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10,flexWrap:'wrap',gap:8}}>
        <span style={{fontSize:12,color:T.text3}}><strong style={{color:T.text1}}>{sorted.length}</strong> of {students.length} students match</span>
        {hasAdvancedFilters && <Btn onClick={clearFilters} size='sm' style={{color:T.red,borderColor:T.redBorder}}><SIcon.x size={12}/> Clear Filters</Btn>}
      </div>

      <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr',gap:16,marginBottom:6}}>
        <MultiPicker label="Course"      options={COURSES.filter(c=>c!=='All')}       selected={rf.course}  onChange={v=>setField('course',v)}/>
        <MultiPicker label="Batch"       options={allBatches}                          selected={rf.batch}   onChange={v=>setField('batch',v)}/>
        <MultiPicker label="House"       options={houseOptions}                        selected={rf.house}   onChange={v=>setField('house',v)}  color={T.violet}/>
        <MultiPicker label="Hostel Type" options={HOSTEL_TYPES.filter(h=>h!=='All')}   selected={rf.hostel}  onChange={v=>setField('hostel',v)} color={T.amber}/>
        <MultiPicker label="Status"      options={STATUSES.filter(s=>s!=='All')}       selected={rf.status}  onChange={v=>setField('status',v)} color={T.green}/>
        <MultiPicker label="Gender"      options={GENDERS.filter(g=>g!=='All')}        selected={rf.gender}  onChange={v=>setField('gender',v)} color={T.sky}/>
        <MultiPicker label="Session"     options={SESSIONS}                            selected={rf.session} onChange={v=>setField('session',v)} color={T.teal}/>
      </div>

      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10,marginBottom:14}}>
        <FieldRow label="GCC No. Min"><Input value={rf.gccMin} onChange={e=>setField('gccMin',e.target.value)} type="number" placeholder="e.g. 100"/></FieldRow>
        <FieldRow label="GCC No. Max"><Input value={rf.gccMax} onChange={e=>setField('gccMax',e.target.value)} type="number" placeholder="e.g. 900"/></FieldRow>
        <FieldRow label="Age Min"><Input value={rf.ageMin} onChange={e=>setField('ageMin',e.target.value)} type="number" placeholder="e.g. 10"/></FieldRow>
        <FieldRow label="Age Max"><Input value={rf.ageMax} onChange={e=>setField('ageMax',e.target.value)} type="number" placeholder="e.g. 16"/></FieldRow>
        <FieldRow label="Admitted From"><Input value={rf.admFrom} onChange={e=>setField('admFrom',e.target.value)} type="date"/></FieldRow>
        <FieldRow label="Admitted To"><Input value={rf.admTo} onChange={e=>setField('admTo',e.target.value)} type="date"/></FieldRow>
      </div>

      <div style={{display:'flex',gap:16,flexWrap:'wrap',marginBottom:18,alignItems:'center'}}>
        <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:600,color:T.text2,cursor:'pointer'}}>
          <input type="checkbox" checked={rf.duesOnly} onChange={e=>setField('duesOnly',e.target.checked)} style={{accentColor:T.red,width:16,height:16}}/>
          Fee dues only
        </label>
        <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:600,color:T.text2,cursor:'pointer'}}>
          <input type="checkbox" checked={rf.lowAttendance} onChange={e=>setField('lowAttendance',e.target.checked)} style={{accentColor:T.amber,width:16,height:16}}/>
          Attendance below
          <input value={rf.attBelowPct} onChange={e=>setField('attBelowPct',e.target.value)} type="number" style={{width:50,padding:'4px 6px',borderRadius:T.r6,border:`1px solid ${T.border2}`,fontSize:12,fontFamily:'inherit'}}/>%
        </label>
      </div>

      <Divider label="Columns & Layout"/>
      {fieldGroups.map(grp => (
        <div key={grp} style={{marginBottom:12}}>
          <div style={{fontSize:10,fontWeight:700,color:T.text4,textTransform:'uppercase',letterSpacing:'.08em',marginBottom:6}}>{grp}</div>
          <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            {availableFields.filter(f=>f.group===grp).map(f => (
              <ReportPill key={f.key} label={f.label} active={columns.includes(f.key)} onClick={()=>toggleColumn(f.key)}/>
            ))}
          </div>
        </div>
      ))}

      <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr',gap:12,marginTop:14,marginBottom:14}}>
        <FieldRow label="Group Rows By">
          <Select value={groupBy} onChange={e=>setGroupBy(e.target.value)} style={{width:'100%'}}>
            <option value="none">No Grouping</option>
            <option value="course">Course</option>
            <option value="batch">Batch</option>
            <option value="house">House</option>
            <option value="status">Status</option>
            <option value="hostel">Hostel Type</option>
          </Select>
        </FieldRow>
        <FieldRow label="Sort By">
          <Select value={sortBy} onChange={e=>setSortBy(e.target.value)} style={{width:'100%'}}>
            <option value="name">Name (A–Z)</option>
            <option value="gcc_no">GCC No.</option>
            <option value="batch">Batch</option>
            <option value="fee_dues">Fee Dues (High–Low)</option>
            <option value="attendance">Attendance (Low–High)</option>
          </Select>
        </FieldRow>
      </div>

      <FieldRow label="Report Title"><Input value={reportTitle} onChange={e=>setReportTitle(e.target.value)} placeholder="Report title shown on the printout"/></FieldRow>

      <div style={{display:'flex',gap:16,flexWrap:'wrap',margin:'14px 0 4px'}}>
        <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:600,color:T.text2,cursor:'pointer'}}>
          <input type="checkbox" checked={includeSummary} onChange={e=>setIncludeSummary(e.target.checked)} style={{accentColor:T.brand,width:16,height:16}}/>
          Include summary statistics
        </label>
        <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:600,color:T.text2,cursor:'pointer'}}>
          <input type="checkbox" checked={includeSignature} onChange={e=>setIncludeSignature(e.target.checked)} style={{accentColor:T.brand,width:16,height:16}}/>
          Include signature block
        </label>
      </div>

      <Divider label="Saved Filter Presets"/>
      <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBottom:10}}>
        {presets.length===0 && <span style={{fontSize:12,color:T.text4}}>No saved presets yet</span>}
        {presets.map(p => (
          <div key={p.name} style={{display:'flex',alignItems:'center',gap:4,background:T.surface2,border:`1px solid ${T.border}`,borderRadius:T.r24,padding:'3px 4px 3px 12px'}}>
            <button onClick={()=>loadPresetFn(p)} style={{background:'none',border:'none',fontSize:12,fontWeight:600,color:T.text2,cursor:'pointer',fontFamily:'inherit'}}>{p.name}</button>
            <button onClick={()=>removePresetFn(p.name)} style={{background:'none',border:'none',cursor:'pointer',color:T.red,fontSize:14,padding:'0 6px',lineHeight:1}}>×</button>
          </div>
        ))}
      </div>
      <div style={{display:'flex',gap:8,marginBottom:20}}>
        <Input value={presetName} onChange={e=>setPresetName(e.target.value)} placeholder="Save current setup as…" style={{flex:1}}/>
        <Btn onClick={savePresetFn} size='sm'>⭐ Save Preset</Btn>
      </div>

      <div style={{display:'flex',gap:10,position:'sticky',bottom:0,background:T.surface,paddingTop:14,borderTop:`1px solid ${T.border}`}}>
        <Btn onClick={handleExportCSV} style={{flex:1,justifyContent:'center'}}>⬇ Export CSV</Btn>
        <Btn onClick={handleGeneratePDF} variant='primary' style={{flex:2,justifyContent:'center'}}>🖨 Generate Professional Report ({sorted.length})</Btn>
      </div>
    </Modal>
  )
}

// ─── Student Detail Drawer ────────────────────────────────────────────────────
function StudentDetailDrawer({ student, allStudents, attData, examData, feeData, feeHistory, can, isAdmin, currentUser, onClose, onEdit, onPhotoChange, showToast, onNavigate }) {
  const [tab,setTab]=useState('profile')
  const [notes,setNotes]=useState(student.notes||'')
  const [saving,setSaving]=useState(false)
  const isMobile=useIsMobile()
  const now=useMemo(()=>new Date(),[])

  const siblings=allStudents.filter(s=>s.id!==student.id&&s.status==='Active'&&((s.father_name&&s.father_name===student.father_name)||(s.mother_name&&s.mother_name===student.mother_name)))
  const att=attData[student.id]??null
  const exams=examData[student.id]||[]
  const dues=feeData[student.id]?.dues||0
  const history=feeHistory[student.id]||[]

  const examTotals=exams.slice(-5).map(e=>e.total||0)
  const sparkMax=Math.max(...examTotals,1)
  const batchStudents=allStudents.filter(s=>s.batch===student.batch&&s.status==='Active')
  const batchRanks=batchStudents.map(s=>({id:s.id,avg:(examData[s.id]||[]).reduce((a,e)=>a+(e.total||0),0)/Math.max((examData[s.id]||[]).length,1)})).sort((a,b)=>b.avg-a.avg)
  const rank=batchRanks.findIndex(x=>x.id===student.id)+1
  // 🔗 Live rate from fee_structures — seeded with the sync estimate so the
  // ledger isn't blank while the DB call resolves, then corrected. See
  // getEffectiveMonthlyDue's comment above for why this can't stay sync.
  const [effectiveDue,setEffectiveDue]=useState(()=>getEffectiveMonthlyDueSync(student))
  useEffect(()=>{
    let cancelled=false
    getEffectiveMonthlyDue(student).then(v=>{if(!cancelled)setEffectiveDue(v)}).catch(()=>{})
    return ()=>{cancelled=true}
  },[student.id, student.hostel_type, student.course, student.batch, student.session, student.fee_waiver, student.scholarship])

  const monthlySummary=useMemo(()=>{
    const months={}
    history.forEach(h=>{const m=fmtM(h.payment_date);if(!months[m])months[m]={paid:0,due:effectiveDue};months[m].paid+=Number(h.amount||0)})
    return Object.entries(months).map(([month,data])=>({month,...data,balance:data.due-data.paid})).sort((a,b)=>new Date(b.month)-new Date(a.month))
  },[history,effectiveDue])
  const totalArrears=monthlySummary.reduce((a,m)=>a+Math.max(0,m.balance),0)

  const saveNotes=async()=>{setSaving(true);await supabase.from('students').update({notes}).eq('id',student.id);await auditLog('student_notes_edit',{student_id:student.id});setSaving(false);showToast('Notes saved',T.green)}

  const [photoBusy,setPhotoBusy]=useState(false)
  const handlePhotoUpload=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return
    const err=validateFile(file,{mimes:ALLOWED_IMAGE_MIMES,exts:ALLOWED_IMAGE_EXTS,maxMB:PHOTO_PICK_MAX_MB})
    if(err){showToast(err,T.red);return}
    setPhotoBusy(true)
    try{
      const{path,url,note}=await saveStudentPhoto(student,file)
      onPhotoChange?.(student.id,{photo_path:path,photo_url:url})
      await auditLog('photo_upload',{student_id:student.id});showToast('Photo updated · '+note,T.green)
    }catch(ex){
      showToast(ex.message||'Upload failed',T.red)
    }finally{
      setPhotoBusy(false)
    }
  }

  // ✦ Second upload option — Google Drive, alongside the Supabase Storage
  // flow above. The photo is shrunk first, then filed in Drive; photo_path is
  // cleared so this newest photo is the one shown.
  const [driveUploading,setDriveUploading]=useState(false)
  const handlePhotoUploadDrive=async e=>{
    const file=e.target.files[0];e.target.value='';if(!file)return
    const err=validateFile(file,{mimes:ALLOWED_IMAGE_MIMES,exts:ALLOWED_IMAGE_EXTS,maxMB:PHOTO_PICK_MAX_MB})
    if(err){showToast(err,T.red);return}
    setDriveUploading(true)
    try{
      const info=await compressImage(file,PHOTO_COMPRESS)
      const identifier=student.gcc_no||student.id
      const uploadPromise=uploadPhotoToGoogleDriveStudents(info.file,identifier)
      const timeoutPromise=new Promise((_,reject)=>setTimeout(()=>reject(new Error('Upload timed out. Please check your connection and try again.')),60000))
      const{url}=await Promise.race([uploadPromise,timeoutPromise])
      const{error:dbErr}=await updateStudentsRows({match:{id:student.id},patch:{photo_url:url,photo_path:null}})
      if(dbErr){showToast('Save failed',T.red);return}
      onPhotoChange?.(student.id,{photo_url:url,photo_path:null})
      await auditLog('photo_upload_drive',{student_id:student.id})
      showToast('Photo updated · '+sizeNote(info),T.green)
    }catch(err){
      showToast(err.message||'Upload failed',T.red)
    }finally{
      setDriveUploading(false)
    }
  }

  // ✦ Read-only cross-reference — shows the ORIGINAL application's status
  // if this student's GCC No. has a matching admissions row. Purely
  // informational, never written to.
  const [linkedApplication,setLinkedApplication]=useState(null)
  useEffect(()=>{
    let cancelled=false
    if(!student.gcc_no)return
    getLinkedApplicationStatus(student.gcc_no).then(res=>{if(!cancelled)setLinkedApplication(res)})
    return()=>{cancelled=true}
  },[student.gcc_no])

  const TABS=[{key:'profile',label:'Profile'},{key:'academic',label:'Academic'},{key:'attend',label:'Attendance'},{key:'fee',label:'Fees'},{key:'scholarship',label:'Scholarship/Waiver'},{key:'docs',label:'Documents'},{key:'notes',label:'Notes'}]

  const STAT_ITEMS=[
    {label:'Status',value:<StatusPill status={student.status}/>},
    {label:'Hostel',value:student.hostel_type||'—'},
    {label:'Att %',value:att!=null?<span style={{color:att>=75?T.green:T.red,fontWeight:700}}>{att.toFixed(0)}%</span>:'—'},
    {label:'Batch Rank',value:rank?`#${rank}`:'—'},
    {label:'Fee',value:dues>0?<span style={{color:T.red,fontWeight:700}}>₹{fmt(dues)}</span>:<span style={{color:T.green,fontWeight:600}}>Clear ✓</span>},
  ]

  return (
    <div style={{position:'fixed',inset:0,zIndex:99998,display:'flex',justifyContent:isMobile?'stretch':'flex-end',background:'rgba(10,18,32,.45)',backdropFilter:'blur(3px)',WebkitBackdropFilter:'blur(3px)'}} onClick={onClose}>
      <div style={{
        width:isMobile?'100%':580, background:T.surface,
        borderLeft:isMobile?'none':`1px solid ${T.border}`,
        boxShadow:'-24px 0 60px -20px rgba(10,18,32,.45)',
        display:'flex',flexDirection:'column',
        animation:isMobile?'slideUp .25s ease':'slideLeft .25s cubic-bezier(.34,1.2,.64,1)',
      }} onClick={e=>e.stopPropagation()}>

        {/* Header */}
        <div style={{background:T.surface,borderBottom:`1px solid ${T.border}`,flexShrink:0}}>
          <div className="st-hero" style={{borderRadius:0,boxShadow:'none',display:'flex',alignItems:'flex-start',gap:14,padding:isMobile?'18px 16px':'22px 20px'}}>
            <div style={{position:'relative',flexShrink:0,zIndex:1}}>
              <div style={{padding:3,borderRadius:'50%',background:'rgba(255,255,255,.95)',boxShadow:`0 0 0 2px ${T.gold}`}}>
                <Avatar name={student.name} photoUrl={student.photo_url} size={58}/>
              </div>
              <IfCan can={can.write}>
                <label style={{position:'absolute',bottom:-2,right:-2,width:20,height:20,borderRadius:'50%',background:photoBusy?'#94A3B8':T.brand,display:'flex',alignItems:'center',justifyContent:'center',cursor:photoBusy?'not-allowed':'pointer',fontSize:10,border:`2px solid ${T.surface}`,color:'#fff'}} title="Add or replace photo (shrunk automatically)">
                  {photoBusy?'⏳':'📷'}<input type="file" accept={ALLOWED_IMAGE_EXTS.join(',')} disabled={photoBusy} style={{display:'none'}} onChange={handlePhotoUpload}/>
                </label>
                <label style={{position:'absolute',top:-2,right:-2,width:20,height:20,borderRadius:'50%',background:driveUploading?'#94A3B8':'#1E2A5E',display:'flex',alignItems:'center',justifyContent:'center',cursor:driveUploading?'not-allowed':'pointer',fontSize:10,border:`2px solid ${T.surface}`,color:'#fff'}} title="Add or replace photo in Google Drive (shrunk automatically)">
                  {driveUploading?'⏳':'📤'}<input type="file" accept={ALLOWED_IMAGE_EXTS.join(',')} disabled={driveUploading} style={{display:'none'}} onChange={handlePhotoUploadDrive}/>
                </label>
              </IfCan>
            </div>
            <div style={{flex:1,minWidth:0,position:'relative'}}>
              <div style={{fontSize:10,fontWeight:700,letterSpacing:'.18em',textTransform:'uppercase',color:T.goldBorder,marginBottom:4}}>Student Profile</div>
              <div style={{fontSize:21,fontWeight:600,color:'#fff',letterSpacing:'-.01em',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontFamily:T.serif}}>{student.name}</div>
              <div style={{fontSize:12,color:'rgba(255,255,255,.7)',marginTop:3}}>GCC-{student.gcc_no} · {student.batch} · {student.session}</div>
              <div style={{display:'flex',gap:6,flexWrap:'wrap',marginTop:6}}>
                {student.course&&<CoursePill course={student.course}/>}
                {student.house&&<HousePill house={student.house}/>}
              </div>
              {linkedApplication&&(
                <div style={{display:'inline-flex',alignItems:'center',gap:6,fontSize:10.5,fontWeight:700,color:'#4338CA',background:'#EEF2FF',border:'1px solid #C7D2FE',borderRadius:7,padding:'3px 10px',marginTop:6}}>
                  📋 Original application: {linkedApplication.status}
                </div>
              )}
            </div>
            <div style={{display:'flex',gap:6,flexShrink:0,position:'relative'}}>
              {onNavigate&&(<>
                <button className="st-hbtn" title="Open this student's admission record" style={{height:32,padding:'0 10px',fontSize:12.5}} onClick={()=>{handoffToAdmissions({gcc:student.gcc_no});onNavigate('admissions')}}>📝 Admission</button>
                <button className="st-hbtn" title="Open this student's fee ledger" style={{height:32,padding:'0 10px',fontSize:12.5}} onClick={()=>openStudentLedger(student.gcc_no)}>📒 Ledger</button>
                {can.fees&&<button className="st-hbtn" title="Collect a fee for this student" style={{height:32,padding:'0 10px',fontSize:12.5}} onClick={()=>{handoffToFees({gcc:student.gcc_no});onNavigate('fees')}}>💳 Fee</button>}
              </>)}
              <IfCan can={can.write}>
                <button className="st-hbtn gold" style={{height:32,padding:'0 12px',fontSize:12.5}} onClick={()=>onEdit(student)}>✏ Edit</button>
              </IfCan>
              <button onClick={onClose} aria-label="Close" style={{width:32,height:32,borderRadius:'50%',border:'1px solid rgba(255,255,255,.25)',background:'rgba(255,255,255,.08)',cursor:'pointer',color:'#fff',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}><SIcon.x size={14}/></button>
            </div>
          </div>

          {/* Stats strip */}
          <div style={{display:'grid',gridTemplateColumns:`repeat(${STAT_ITEMS.length},minmax(84px,1fr))`,gap:8,overflowX:'auto',padding:'14px 16px'}}>
            {STAT_ITEMS.map(p=>(
              <div key={p.label} style={{background:T.surface2,border:`1px solid ${T.border}`,borderRadius:T.r10,padding:'9px 10px',textAlign:'center'}}>
                <div style={{fontSize:10,color:T.text4,marginBottom:3,fontWeight:600,textTransform:'uppercase',letterSpacing:'.06em'}}>{p.label}</div>
                <div style={{fontSize:12,fontWeight:600,color:T.text1}}>{p.value}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Tabs */}
        <div style={{display:'flex',borderBottom:`1px solid ${T.border}`,background:T.surface,flexShrink:0,overflowX:'auto'}}>
          {TABS.map(t=>(
            <button key={t.key} onClick={()=>setTab(t.key)} style={{
              flex:'1 0 auto',minWidth:64,padding:'12px 12px',border:'none',background:'none',
              fontSize:11,fontWeight:700,cursor:'pointer',transition:'all .12s',
              color:tab===t.key?T.navy2:T.text3,
              borderBottom:`2px solid ${tab===t.key?T.gold:'transparent'}`,
              textTransform:'uppercase',letterSpacing:'.05em',whiteSpace:'nowrap',fontFamily:'inherit',
            }}>{t.label}</button>
          ))}
        </div>

        {/* Tab content */}
        <div style={{flex:1,overflowY:'auto',padding:'16px'}}>
          {tab==='profile'&&(
            <div style={{display:'flex',flexDirection:'column',gap:14}}>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(140px,1fr))',gap:8}}>
                {[
  ['Gender',    student.gender],
  ['District',  student.district],
  ['Caste',     student.caste],
  ['DOB',       fmtD(student.dob)],
  ...(can.viewPII ? [
    ['Phone',     student.phone],
    ['Father',    student.father_name],
    ['Mother',    student.mother_name],
    ['Emergency', student.emergency_contact],
    ['Address',   student.address],
  ] : []),
  ['Prev School', student.prev_school],
  ['Referral',    student.referral_source],
  ['Admitted',    fmtD(student.admission_date)],
].filter(([, v]) => v).map(([label, value]) => (
  <div key={label} style={{background:T.surface2,borderRadius:T.r8,padding:'10px 12px',border:`1px solid ${T.border}`}}>
    <div style={{fontSize:9,fontWeight:600,color:T.text4,textTransform:'uppercase',letterSpacing:'.08em'}}>{label}</div>
    <div style={{fontSize:12,fontWeight:600,color:T.text1,marginTop:3}}>{value}</div>
  </div>
))}
              </div>
              {student.medical_notes&&(
                <div style={{background:T.orangeLight,border:`1px solid ${T.orangeBorder}`,borderRadius:T.r10,padding:'12px 14px'}}>
                  <div style={{fontWeight:700,fontSize:10,color:T.orange,marginBottom:4,textTransform:'uppercase',letterSpacing:'.07em'}}>⚕ Medical Notes</div>
                  <div style={{fontSize:13,color:T.text2}}>{student.medical_notes}</div>
                </div>
              )}
              {siblings.length>0&&(
                <div>
                  <div style={{fontWeight:600,fontSize:11,color:T.text3,marginBottom:8,textTransform:'uppercase',letterSpacing:'.07em'}}>Siblings ({siblings.length})</div>
                  {siblings.map(sib=>(
                    <div key={sib.id} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 0',borderBottom:`1px solid ${T.border}`}}>
                      <Avatar name={sib.name} size={28}/>
                      <div><div style={{fontWeight:600,fontSize:13,color:T.text1}}>{sib.name}</div><div style={{fontSize:11,color:T.text3}}>GCC-{sib.gcc_no} · {sib.batch}</div></div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab==='academic'&&(
            <div style={{display:'flex',flexDirection:'column',gap:14}}>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(130px,1fr))',gap:10}}>
                <div style={{background:T.brandLight,border:`1px solid ${T.brandBorder}`,borderRadius:T.r10,padding:'14px',textAlign:'center'}}>
                  <div style={{fontSize:30,fontWeight:700,color:T.brand}}>{rank?`#${rank}`:'—'}</div>
                  <div style={{fontSize:10,color:T.brandText,fontWeight:600,textTransform:'uppercase',letterSpacing:'.07em',marginTop:4}}>Batch Rank</div>
                </div>
                {examTotals.length>0&&(
                  <div style={{background:T.surface2,border:`1px solid ${T.border}`,borderRadius:T.r10,padding:'14px'}}>
                    <div style={{fontSize:10,fontWeight:600,color:T.text4,marginBottom:8,textTransform:'uppercase',letterSpacing:'.07em'}}>Score Trend</div>
                    <div style={{display:'flex',alignItems:'flex-end',gap:3,height:36}}>
                      {examTotals.map((v,i)=><div key={i} style={{flex:1,background:T.brand,borderRadius:3,height:`${(v/sparkMax)*100}%`,minHeight:3,opacity:.5+.5*(i/examTotals.length)}}/>)}
                    </div>
                    <div style={{fontSize:10,color:T.text4,marginTop:5}}>Latest: <span style={{color:T.text1,fontWeight:600}}>{examTotals[examTotals.length-1]}</span></div>
                  </div>
                )}
              </div>
              {exams.length>0?(
                <div style={{overflowX:'auto'}}>
                  <table style={{width:'100%',borderCollapse:'collapse',fontSize:11,minWidth:400}}>
                    <thead>
                      <tr style={{background:T.surface2}}>
                        <th style={{padding:'8px 10px',textAlign:'left',fontWeight:600,color:T.text3,borderBottom:`1px solid ${T.border}`,fontSize:10,textTransform:'uppercase'}}>Exam</th>
                        {SUBJECTS.map(s=><th key={s} style={{padding:'7px 5px',fontWeight:600,color:T.text3,borderBottom:`1px solid ${T.border}`,fontSize:9,textTransform:'uppercase'}}>{s.slice(0,3)}</th>)}
                        <th style={{padding:'8px 10px',fontWeight:600,color:T.text3,borderBottom:`1px solid ${T.border}`,fontSize:10,textTransform:'uppercase'}}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {exams.map((e,i)=>(
                        <tr key={i} style={{borderBottom:`1px solid ${T.border}`}}>
                          <td style={{padding:'7px 10px',fontWeight:600,color:T.text2,fontSize:12}}>{e.exam_name||`Exam ${i+1}`}</td>
                          {SUBJECTS.map(s=>{const score=e[s],weak=score!=null&&score<40;return<td key={s} style={{padding:'6px 5px',textAlign:'center',color:weak?T.red:T.text2,fontWeight:weak?700:400}}>{score??'—'}</td>})}
                          <td style={{padding:'7px 10px',fontWeight:700,color:(e.total||0)>=200?T.green:T.red}}>{e.total??'—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ):<div style={{textAlign:'center',padding:'40px',color:T.text4,fontSize:13}}>No exam records.</div>}
            </div>
          )}

          {tab==='attend'&&<AttendanceTab student={student} can={can} showToast={showToast}/>}

          {tab==='fee'&&(
            <div style={{display:'flex',flexDirection:'column',gap:14}}>
              {(Number(student.fee_waiver)||Number(student.scholarship))?(
                <div style={{background:T.amberLight,border:`1px solid ${T.amberBorder}`,borderRadius:T.r8,padding:'10px 14px',fontSize:12,color:T.amber,fontWeight:600}}>
                  Effective due: ₹{fmt(effectiveDue)}/mo (base ₹{fmt(effectiveDue+Number(student.fee_waiver||0)+Number(student.scholarship||0))} − waiver ₹{fmt(student.fee_waiver||0)} − scholarship ₹{fmt(student.scholarship||0)})
                </div>
              ):null}
              {totalArrears>0&&<div style={{background:T.redLight,border:`1px solid ${T.redBorder}`,borderRadius:T.r8,padding:'10px 14px',fontWeight:700,color:T.red,fontSize:12}}>⚠ Total Arrears: ₹{fmt(totalArrears)}</div>}
              {monthlySummary.length>0?(
                <div style={{overflowX:'auto'}}>
                  <table style={{width:'100%',borderCollapse:'collapse',fontSize:12,minWidth:280}}>
                    <thead><tr style={{background:T.surface2}}>{['Month','Due','Paid','Balance',''].map(h=><th key={h} style={{padding:'8px 10px',textAlign:h==='Month'?'left':'right',fontWeight:600,color:T.text3,borderBottom:`1px solid ${T.border}`,fontSize:10,textTransform:'uppercase'}}>{h}</th>)}</tr></thead>
                    <tbody>
                      {monthlySummary.map((m,i)=>(
                        <tr key={i} style={{borderBottom:`1px solid ${T.border}`}}>
                          <td style={{padding:'7px 10px',fontWeight:600,color:T.text2}}>{m.month}</td>
                          <td style={{padding:'7px 10px',textAlign:'right',color:T.text3}}>₹{fmt(m.due)}</td>
                          <td style={{padding:'7px 10px',textAlign:'right',color:T.green,fontWeight:700}}>₹{fmt(m.paid)}</td>
                          <td style={{padding:'7px 10px',textAlign:'right',color:m.balance>0?T.red:T.text3,fontWeight:m.balance>0?700:400}}>₹{fmt(m.balance)}</td>
                          <td style={{padding:'7px 10px',textAlign:'right'}}>
                            <span style={{fontSize:9,fontWeight:700,padding:'2px 7px',borderRadius:T.r4,background:m.balance<=0?T.greenLight:T.redLight,color:m.balance<=0?T.green:T.red,border:`1px solid ${m.balance<=0?T.greenBorder:T.redBorder}`}}>{m.balance<=0?'CLEAR':'DUE'}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ):<div style={{textAlign:'center',padding:'24px',color:T.text4,fontSize:13}}>{feeHistory[student.id]===undefined?'Loading payments…':'No payment history.'}</div>}
              {history.slice(0,5).map((h,i)=>(
                <div key={i} style={{display:'flex',alignItems:'center',gap:10,padding:'12px',background:T.surface2,borderRadius:T.r8,border:`1px solid ${T.border}`}}>
                  <span style={{fontSize:16}}>💵</span>
                  <div style={{flex:1}}>
                    <div style={{fontWeight:700,fontSize:13,color:T.text1}}>₹{fmt(h.amount)}</div>
                    <div style={{fontSize:11,color:T.text3,marginTop:1}}>{fmtD(h.payment_date)} · {h.mode||h.payment_method||'—'}{(h.desc||h.month_for)&&` · ${h.desc||h.month_for}`}</div>
                  </div>
                  <Btn onClick={()=>printStudentFeeReceipt(student,h)} size='sm'>🖨 Receipt</Btn>
                </div>
              ))}
            </div>
          )}

          {tab==='docs'&&<DocumentsTab student={student} can={can} showToast={showToast}/>}
          {tab==='scholarship'&&<ScholarshipWaiverPanel student={student} isAdmin={isAdmin} currentUser={currentUser} can={can} showToast={showToast}/>}

          {tab==='notes'&&(
            <div>
              <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:8,textTransform:'uppercase',letterSpacing:'.07em'}}>Notes / Activity Log</div>
              <textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Enter notes…" rows={8} style={{width:'100%',padding:'10px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,fontFamily:'inherit',resize:'vertical',boxSizing:'border-box'}}/>
              <Btn onClick={saveNotes} disabled={saving} variant='primary' size='md' style={{marginTop:10}}>{saving?'Saving…':'Save Notes'}</Btn>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Student Form ─────────────────────────────────────────────────────────────
// Photo picker for the student form: take a photo or choose one, it is shrunk right
// away (so the size is visible before saving) and uploaded when the form is saved.
function PhotoField({ currentUrl, value, onChange }) {
  const [busy,setBusy]=useState(false)
  const [msg,setMsg]=useState('')
  const file=value?value.file:null
  const preview=useMemo(()=>file?URL.createObjectURL(file):null,[file])
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview])
  const pick=async e=>{
    const f=e.target.files?.[0];e.target.value='';if(!f)return
    const err=validateFile(f,{mimes:ALLOWED_IMAGE_MIMES,exts:ALLOWED_IMAGE_EXTS,maxMB:PHOTO_PICK_MAX_MB})
    if(err){setMsg(err);return}
    setBusy(true);setMsg('')
    try{
      const info=await compressImage(f,PHOTO_COMPRESS)
      onChange({file:info.file,note:sizeNote(info)})
    }catch{setMsg('Could not read this photo. Please try another one.')}
    finally{setBusy(false)}
  }
  const shown=preview||currentUrl
  const btn={display:'inline-flex',alignItems:'center',gap:6,padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,background:T.surface,color:T.text2,fontSize:12.5,fontWeight:600,cursor:busy?'not-allowed':'pointer',opacity:busy?.6:1}
  return (
    <div style={{display:'flex',gap:16,alignItems:'center',flexWrap:'wrap',marginBottom:18,padding:14,border:`1px dashed ${value?T.gold:T.border2}`,borderRadius:T.r12,background:T.surface2}}>
      <div style={{width:96,height:120,borderRadius:T.r12,overflow:'hidden',background:T.surface,border:`1px solid ${T.border}`,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
        {shown?<img src={shown} alt="" style={{width:'100%',height:'100%',objectFit:'cover'}}/>:<span style={{fontSize:34,color:T.text4}} aria-hidden="true">👤</span>}
      </div>
      <div style={{flex:1,minWidth:200}}>
        <div style={{fontSize:13,fontWeight:700,color:T.text1,marginBottom:2}}>Student photo</div>
        <div style={{fontSize:11.5,color:T.text3,marginBottom:10,lineHeight:1.45}}>Take a photo or choose one. It is shrunk automatically (about 250 KB), so any phone photo is fine.</div>
        <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
          <label style={btn}>📷 Take photo<input type="file" accept="image/*" capture="user" disabled={busy} onChange={pick} style={{display:'none'}}/></label>
          <label style={btn}>📁 {shown?'Replace':'Choose'} photo<input type="file" accept={ALLOWED_IMAGE_EXTS.join(',')} disabled={busy} onChange={pick} style={{display:'none'}}/></label>
          {value&&<button type="button" onClick={()=>{onChange(null);setMsg('')}} style={{...btn,color:T.red}}>✕ Undo</button>}
        </div>
        {busy&&<div style={{fontSize:12,color:T.text3,marginTop:8}}>⏳ Shrinking photo…</div>}
        {!busy&&value&&<div style={{fontSize:12,color:T.green,fontWeight:600,marginTop:8}}>✓ {value.note} — saved when you press Save</div>}
        {msg&&<div style={{fontSize:12,color:T.red,fontWeight:600,marginTop:8}}>⚠ {msg}</div>}
      </div>
    </div>
  )
}

function StudentForm({ onSave, onCancel, editing, allStudents, houseOptions, can = {} }) {
  const blank={name:'',gcc_no:'',dob:'',gender:'Male',district:'',caste:'',course:'',batch:'',house:'',session:'',hostel_type:'Day Scholar',status:'Active',father_name:'',mother_name:'',phone:'',address:'',remarks:'',fee_waiver:0,scholarship:0,fee_waiver_note:'',emergency_contact:'',prev_school:'',referral_source:'',admission_date:new Date().toISOString().slice(0,10),left_date:'',medical_notes:'',academic_remarks:''}
  const loadDraft=()=>{if(editing)return null;try{const r=JSON.parse(localStorage.getItem(DRAFT_KEY)||'null');if(!r)return null;DRAFT_PII_FIELDS.forEach(k=>delete r[k]);return r}catch{return null}}
  const savedDraft=loadDraft()
  // Batch in its standard name ("UDAAN" / old "Elite" → Udaan) and a blank
  // course filled from it, so the Course / Batch boxes show the student's.
  const stdStudent=st=>{const b=canonicalBatch(st.batch),c=courseOf(st);return{...st,batch:isStandardBatch(b)?b:st.batch,course:st.course||(c!=='Unassigned'?c:st.course)}}
  const [form,setForm]=useState(savedDraft||(editing?Object.fromEntries(Object.entries({...blank,...stdStudent(editing)}).map(([k,v])=>[k,v??''])):blank))
  const [errors,setErrors]=useState({})
  const [saving,setSaving]=useState(false)
  const [draftSaved,setDraftSaved]=useState(false)
  const [photo,setPhoto]=useState(null)   // { file, note } — compressed, uploaded on save
  const set=(k,v)=>setForm(f=>({...f,[k]:v}))
  // Changing the course also fixes the batch: a batch from another course would put the
  // student in the wrong exam list, and Combined Course has no batch ("—").
  const setCourse=v=>setForm(f=>({...f,course:v,batch:v==='Combined Course'?'—':((COURSE_STRUCTURE[v]?.subtypes||[]).includes(f.batch)?f.batch:'')}))
  // Unsaved-changes guard
  const [startJson]=useState(()=>JSON.stringify(form))
  const dirty=!!photo||JSON.stringify(form)!==startJson
  const requestClose=async()=>{
    if(dirty&&!(await askConfirm('You have unsaved changes to this student. Close without saving?',{confirmLabel:'Discard changes',danger:true})))return
    onCancel()
  }
  useEffect(()=>{
    if(!dirty)return
    const h=e=>{e.preventDefault();e.returnValue=''}
    window.addEventListener('beforeunload',h)
    return()=>window.removeEventListener('beforeunload',h)
  },[dirty])

  useEffect(()=>{if(editing)return;const t=setTimeout(()=>{localStorage.setItem(DRAFT_KEY,JSON.stringify(sanitiseDraftForStorage(form)));setDraftSaved(true);setTimeout(()=>setDraftSaved(false),1500)},1000);return()=>clearTimeout(t)},[form,editing])
  // BUG FIX: this previously ran on every mount (including when opening an
  // existing student's edit form), and its "else if" branch only handled
  // hostel_type==='Day Scholar' — never 'Day Boarder'. The combined effect:
  // opening ANY student whose house wasn't in DAY_SCHOLAR_HOUSES and whose
  // hostel_type happened to be 'Day Scholar' silently flipped them to
  // 'Boarder' the instant the form loaded, even if the editor never
  // touched Hostel Type and even if 'Day Boarder' was the correct value.
  // Saving the form then wrote that wrong value permanently. This is the
  // root cause of Day Boarder counts collapsing to near-zero over time
  // while Boarders grew artificially inflated.
  //
  // Fix: only auto-correct when `house` actually CHANGES after the form is
  // already mounted (skip the very first run), and only force a value when
  // the house genuinely requires it (a Day Scholar house forces Day
  // Scholar). Otherwise leave whatever hostel_type is already set —
  // editing a student should never silently rewrite a field the person
  // didn't touch.
  const houseMountedRef = useRef(false)
  useEffect(() => {
    if (!houseMountedRef.current) { houseMountedRef.current = true; return }
    if (!form.house) return
    if (DAY_SCHOLAR_HOUSES.includes(form.house)) set('hostel_type', 'Day Scholar')
    // else: leave hostel_type as whatever the person already has selected —
    // moving OUT of a Day Scholar house no longer force-overwrites to
    // 'Boarder'; the person picks Boarder or Day Boarder explicitly via
    // the Hostel Type dropdown.
  }, [form.house])

  const derived=deriveHostelType(form.house,form.hostel_type)
  const subtypes=COURSE_STRUCTURE[form.course]?.subtypes??[]
  const gccDup=form.gcc_no?allStudents.find(s=>s.gcc_no?.toString()===form.gcc_no?.toString()&&s.id!==editing?.id):null
  const phoneDup=form.phone?.trim()?allStudents.find(s=>s.phone?.trim()===form.phone?.trim()&&s.id!==editing?.id):null
  // 🔗 Live rate from fee_structures — same fix as Admissions.jsx's
  // Course & Class badge; seeded with the sync estimate, then corrected.
  // Tracks courseFee alongside flatFee now too, so the badge below can show
  // both (previously flat-fee-only, same gap fixed in Admissions.jsx/Fees.jsx).
  const [baseRate,setBaseRate]=useState(()=>getFlatFeeAmtSync(derived, form.course))
  const [courseFeeRate,setCourseFeeRate]=useState(0)
  useEffect(()=>{
    let cancelled=false
    const sessionYear=form.session||getSessionYear()
    getFeeRates(sessionYear, form.course, form.batch, derived, form.gcc_no||null)
      .then(r=>{if(!cancelled){setBaseRate(r.flatFee);setCourseFeeRate(r.courseFee||0)}}).catch(()=>{})
    return ()=>{cancelled=true}
  },[form.session, form.course, form.batch, derived, form.gcc_no])
  const effectiveDue=Math.max(0,baseRate-Number(form.fee_waiver||0)-Number(form.scholarship||0))
  // A course / batch / hostel type change on an existing student affects fees. Saved
  // straight onto the record it would re-price EVERY month of the session (paid months
  // too), so the form asks: a change from a month (midway → sent for admin approval) or
  // a correction (it was wrong from the start → admin only).
  const orig=editing?stdStudent(editing):null
  const finalBatch=form.course==='Combined Course'?'—':form.batch
  const modeChanged=!!orig&&((form.course||'')!==(orig.course||'')||(finalBatch||'')!==(orig.batch||'')||derived!==(orig.hostel_type||'Day Scholar'))
  const [cm,setCm]=useState({how:'month',from:'',reason:''})
  const cmMonths=useMemo(()=>sessionMonths(getSessionYear()),[])
  const hostelCfg=HOSTEL_CFG[derived]||HOSTEL_CFG['Day Scholar']

  const validate=()=>{const e={};if(!form.name?.trim())e.name='Name is required';if(!form.gcc_no?.toString().trim())e.gcc_no='GCC No. required';if(gccDup)e.gcc_no=`GCC ${form.gcc_no} used by ${gccDup.name}`;if(phoneDup)e.phone=`Phone used by ${phoneDup.name}`;if(form.status==='Active'||!form.status){if(!form.course)e.course='Choose a course';else if(form.course!=='Combined Course'&&!form.batch)e.batch='Choose a batch — a student with no batch is listed as Combined in Exams'};setErrors(e);return!Object.keys(e).length}
  const cmError=!modeChanged?'':cm.how==='month'&&!cm.from?'Choose the month the change starts':String(cm.reason||'').trim().length<3?'Give a reason for the course / hostel type change':''
  const handleSave=async()=>{if(!validate())return;if(cmError){setErrors(v=>({...v,courseMode:cmError}));return};setSaving(true);await onSave(editing?.id||null,{...form,batch:finalBatch,hostel_type:derived,...(modeChanged?{_courseMode:{...cm,reason:cm.reason.trim(),orig:{course:orig.course||'',batch:orig.batch||'',hostel_type:orig.hostel_type||'Day Scholar'}}}:{})},photo?.file||null);setSaving(false);if(!editing)localStorage.removeItem(DRAFT_KEY)}

  const INP={width:'100%',padding:'9px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,height:42,fontFamily:'inherit',boxSizing:'border-box',outline:'none'}
  const INP_ERR={...INP,borderColor:T.red}
  const SEL={...INP,cursor:'pointer',height:42}

  return (
    <Card style={{marginBottom:20,boxShadow:T.shadow2,animation:'fadeUp .25s ease',position:'relative'}}>
      <div style={{position:'absolute',top:0,left:0,right:0,height:3,background:`linear-gradient(90deg,${T.navy},${T.navy2} 60%,${T.gold})`}}/>
      {/* Form header */}
      <div style={{padding:'20px 22px 16px',borderBottom:`1px solid ${T.border}`,display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8,background:`linear-gradient(180deg,${T.surface2},${T.surface})`}}>
        <div>
          <div style={{fontSize:10,fontWeight:700,letterSpacing:'.18em',textTransform:'uppercase',color:T.gold,marginBottom:4}}>{editing?`GCC-${editing.gcc_no||'—'}`:'Admission record'}</div>
          <div style={{fontSize:20,fontWeight:600,color:T.text1,fontFamily:T.serif}}>{editing?'Edit Student':'New Student'}</div>
          <div style={{fontSize:12,color:T.text3,marginTop:2,display:'flex',gap:12,flexWrap:'wrap'}}>
            {!editing&&draftSaved&&<span style={{color:T.green,fontWeight:600}}>✓ Draft saved</span>}
            {!editing&&savedDraft&&!draftSaved&&<span style={{color:T.amber,fontWeight:600}}>Draft restored — PII fields must be re-entered</span>}
          </div>
        </div>
        <div style={{display:'flex',gap:8}}>
          {!editing&&<Btn onClick={()=>{localStorage.removeItem(DRAFT_KEY);setForm(blank)}} size='sm'>Clear</Btn>}
          <button onClick={requestClose} aria-label="Close form" style={{width:34,height:34,borderRadius:'50%',border:`1px solid ${T.border}`,background:T.surface,cursor:'pointer',color:T.text3,display:'flex',alignItems:'center',justifyContent:'center'}}><SIcon.x size={14}/></button>
        </div>
      </div>

      <div style={{padding:'20px'}}>
        <PhotoField currentUrl={editing?.photo_url} value={photo} onChange={setPhoto}/>
        <FieldRow label="Full Name *" error={errors.name}>
          <input style={errors.name?INP_ERR:INP} value={form.name} onChange={e=>{set('name',e.target.value);setErrors(v=>({...v,name:''}))}} placeholder="Full name as per certificate"/>
        </FieldRow>

        <Divider label="Identification"/>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:12,marginBottom:4}}>
          <FieldRow label="GCC No. *" error={errors.gcc_no}>
            <input style={{...(errors.gcc_no?INP_ERR:INP),...(editing?{opacity:.65,cursor:'not-allowed'}:{})}} type="number" value={form.gcc_no} readOnly={!!editing} title={editing?'GCC No. links this student to their admission and fee records — it cannot be changed here.':undefined} onChange={e=>{if(editing)return;set('gcc_no',e.target.value);setErrors(v=>({...v,gcc_no:''}))}}/>
            {gccDup&&!errors.gcc_no&&<div style={{fontSize:11,color:T.amber,marginTop:3,fontWeight:600}}>⚠ Used by {gccDup.name}</div>}
          </FieldRow>
          <FieldRow label="Date of Birth"><input type="date" style={INP} value={form.dob} onChange={e=>set('dob',e.target.value)}/></FieldRow>
          <FieldRow label="Gender"><select style={SEL} value={form.gender} onChange={e=>set('gender',e.target.value)}><option value="">—</option><option>Male</option><option>Female</option><option>Other</option></select></FieldRow>
          <FieldRow label="District (Manipur)"><select style={SEL} value={form.district||''} onChange={e=>set('district',e.target.value)}><option value="">—</option>{DISTRICT_OPTIONS.map(d=><option key={d}>{d}</option>)}{form.district&&!DISTRICT_OPTIONS.includes(form.district)&&<option>{form.district}</option>}</select></FieldRow>
          <FieldRow label="Caste / Category"><select style={SEL} value={form.caste||''} onChange={e=>set('caste',e.target.value)}><option value="">—</option>{CASTES.map(c=><option key={c}>{c}</option>)}{form.caste&&!CASTES.includes(form.caste)&&<option>{form.caste}</option>}</select></FieldRow>
          <FieldRow label="Status"><select style={SEL} value={form.status} onChange={e=>set('status',e.target.value)}>{STATUSES.filter(s=>s!=='All').map(s=><option key={s}>{s}</option>)}</select></FieldRow>
          <FieldRow label="Admission Date"><input type="date" style={INP} value={form.admission_date} onChange={e=>set('admission_date',e.target.value)}/></FieldRow>
          {form.status&&form.status!=='Active'&&<FieldRow label="Left Date"><input type="date" style={INP} value={form.left_date} onChange={e=>set('left_date',e.target.value)}/></FieldRow>}
        </div>

        <Divider label="Course & Class"/>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))',gap:12,marginBottom:4}}>
          <FieldRow label="Course" error={errors.course}><select style={errors.course?{...SEL,borderColor:T.red}:SEL} value={form.course} onChange={e=>{setCourse(e.target.value);setErrors(v=>({...v,course:'',batch:''}))}}><option value="">— Course —</option>{Object.keys(COURSE_STRUCTURE).map(c=><option key={c}>{c}</option>)}</select></FieldRow>
          <FieldRow label="Batch / Class" error={errors.batch}>
            {form.course==='Combined Course'?<select style={{...SEL,opacity:.65}} value="—" disabled title="Combined Course students have no batch"><option value="—">— (none for Combined)</option></select>:subtypes.length>0?<select style={SEL} value={form.batch} onChange={e=>{set('batch',e.target.value);setErrors(v=>({...v,batch:''}))}}><option value="">—</option>{subtypes.map(s=><option key={s}>{s}</option>)}{form.batch&&!subtypes.includes(form.batch)&&<option>{form.batch}</option>}</select>:<select style={SEL} value={form.batch} onChange={e=>set('batch',e.target.value)}><option value="">—</option>{CLASSES_LIST.map(c=><option key={c}>{c}</option>)}</select>}
          </FieldRow>
          <FieldRow label="Session"><select style={SEL} value={form.session} onChange={e=>set('session',e.target.value)}><option value="">—</option>{SESSIONS.map(s=><option key={s}>{s}</option>)}</select></FieldRow>
          <FieldRow label="House / Block"><select style={SEL} value={form.house} onChange={e=>set('house',e.target.value)}><option value="">— House —</option>{(houseOptions?.length?houseOptions:HOUSES_LIST).map(h=><option key={h}>{h}</option>)}</select></FieldRow>
          <FieldRow label="Hostel Type"><select style={{...SEL,opacity:DAY_SCHOLAR_HOUSES.includes(form.house) ? .6 : 1}} value={form.hostel_type} onChange={e=>set('hostel_type',e.target.value)}>{['Boarder','Day Scholar','Day Boarder'].map(h=><option key={h}>{h}</option>)}</select></FieldRow>
        </div>
        <div style={{display:'inline-flex',alignItems:'center',gap:8,marginBottom:14,padding:'8px 14px',borderRadius:T.r8,background:hostelCfg.bg,border:`1px solid ${hostelCfg.border}`,fontSize:12,fontWeight:600,color:hostelCfg.color}}>
          {derived} · Flat fee ₹{fmt(baseRate)}/mo · Course fee ₹{fmt(courseFeeRate)}/mo
        </div>
        {modeChanged&&(
          <div style={{border:`1px solid ${errors.courseMode?T.red:T.amberBorder||'#f0d9a8'}`,background:T.amberLight||'#fff8e6',borderRadius:T.r8,padding:'12px 14px',marginBottom:14,fontSize:13,color:T.text2}}>
            <div style={{fontWeight:700,marginBottom:6}}>Course / hostel type changed: {[(orig.hostel_type||'Day Scholar')!==derived&&`${orig.hostel_type||'Day Scholar'} → ${derived}`,((form.course||'')!==(orig.course||'')||(finalBatch||'')!==(orig.batch||''))&&`${[orig.course,orig.batch].filter(Boolean).join(' · ')||'—'} → ${[form.course,finalBatch].filter(Boolean).join(' · ')}`].filter(Boolean).join(', ')}</div>
            <label style={{display:'flex',gap:8,alignItems:'flex-start',marginBottom:4,cursor:'pointer'}}><input type="radio" checked={cm.how==='month'} onChange={()=>setCm(c=>({...c,how:'month'}))}/><span><b>It changes from a month</b> (midway). Earlier months keep their fees. {can.admin?'Applied now, with an approval form to print.':'Sent to an admin for approval; the course / hostel type stays as it is until approved.'}</span></label>
            <label style={{display:'flex',gap:8,alignItems:'flex-start',cursor:can.admin?'pointer':'not-allowed',opacity:can.admin?1:.55}}><input type="radio" disabled={!can.admin} checked={cm.how==='correction'} onChange={()=>setCm(c=>({...c,how:'correction'}))}/><span><b>Correction</b>: it was wrong from the start, so every month is re-priced (admin only).</span></label>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(180px,1fr))',gap:10,marginTop:8}}>
              {cm.how==='month'&&<FieldRow label="Starts from month"><select style={SEL} value={cm.from} onChange={e=>{setCm(c=>({...c,from:e.target.value}));setErrors(v=>({...v,courseMode:''}))}}><option value="">— Choose —</option>{cmMonths.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</select></FieldRow>}
              <div style={{gridColumn:'span 2'}}><FieldRow label="Reason (required)"><input style={INP} value={cm.reason} onChange={e=>{setCm(c=>({...c,reason:e.target.value}));setErrors(v=>({...v,courseMode:''}))}} placeholder="e.g. Left the hostel"/></FieldRow></div>
            </div>
            {errors.courseMode&&<div style={{color:T.red,fontSize:12,fontWeight:600,marginTop:4}}>{errors.courseMode}</div>}
          </div>
        )}

        <Divider label="Fee Adjustments"/>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:12,marginBottom:14}}>
          <div style={{gridColumn:'1/-1',background:T.surface2,border:`1px solid ${T.border}`,borderRadius:T.r8,padding:'10px 14px',fontSize:12,color:T.text3}}>
            Scholarship and fee waiver are no longer set directly here — submit a request below (Scholarship / Waiver Requests), which an admin must approve before it applies.
          </div>
          <div style={{gridColumn:'1/-1',background:T.greenLight,border:`1px solid ${T.greenBorder}`,borderRadius:T.r8,padding:'10px 14px',fontSize:13,color:T.text2,fontWeight:500}}>
            Effective monthly due: <strong style={{color:T.green}}>₹{fmt(effectiveDue)}</strong>
            {(Number(form.fee_waiver)>0||Number(form.scholarship)>0) && (
              <span style={{color:T.text4,fontWeight:400}}> (waiver ₹{fmt(form.fee_waiver||0)} + scholarship ₹{fmt(form.scholarship||0)} currently approved)</span>
            )}
          </div>

        </div>

        <Divider label="Family & Contact"/>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:12,marginBottom:14}}>
          <FieldRow label="Father's Name"><input style={INP} value={form.father_name} onChange={e=>set('father_name',e.target.value)}/></FieldRow>
          <FieldRow label="Mother's Name"><input style={INP} value={form.mother_name} onChange={e=>set('mother_name',e.target.value)}/></FieldRow>
          <FieldRow label="Phone" error={errors.phone}>
            <input style={errors.phone?INP_ERR:INP} value={form.phone} onChange={e=>{set('phone',e.target.value);setErrors(v=>({...v,phone:''}))}}/>
            {phoneDup&&!errors.phone&&<div style={{fontSize:11,color:T.amber,marginTop:3,fontWeight:600}}>⚠ Used by {phoneDup.name}</div>}
          </FieldRow>
          <FieldRow label="Emergency Contact"><input style={INP} value={form.emergency_contact} onChange={e=>set('emergency_contact',e.target.value)} placeholder="Name · Relation · Phone"/></FieldRow>
          <div style={{gridColumn:'1/-1'}}><FieldRow label="Address"><input style={INP} value={form.address} onChange={e=>set('address',e.target.value)}/></FieldRow></div>
        </div>

        <Divider label="Medical & Notes"/>
        <div style={{display:'grid',gap:12,marginBottom:16}}>
          <FieldRow label="Medical / Allergy Notes"><input style={INP} value={form.medical_notes} onChange={e=>set('medical_notes',e.target.value)} placeholder="Allergies, conditions…"/></FieldRow>
          <FieldRow label="Remarks"><textarea style={{...INP,height:'auto',resize:'vertical'}} rows={2} value={form.remarks} onChange={e=>set('remarks',e.target.value)}/></FieldRow>
        </div>

        <div style={{display:'flex',gap:10,paddingTop:4}}>
          <Btn onClick={handleSave} disabled={saving} variant='primary' size='lg' style={{flex:1,justifyContent:'center'}}>{saving?'Saving…':editing?'Update Student':'Add Student'}</Btn>
          <Btn onClick={requestClose} size='lg'>Cancel</Btn>
        </div>
      </div>
    </Card>
  )
}

// ─── Student Row (list view) ──────────────────────────────────────────────────
// ─── Facebook-style Student Card ────────────────────────────────────────────
// Replaces the dense table row with a profile-card feed item: cover strip,
// centered avatar overlapping it, name/meta below, and an action bar along
// the bottom — mirrors a Facebook profile card's visual rhythm while keeping
// every original action (Profile/Edit/Fee/Exam/Attendance/Clone/Delete).

function courseAccent(course) {
  const cs = COURSE_STRUCTURE[course]
  return cs?.color || T.brand
}

function StudentCard({ s, can, onEdit, onDelete, onOpenFee, onOpenDetail, onQuickAttend, onExamEntry, onCertificate, onClone, feeData, attData, examData, selected, onSelect }) {
  const isMobile=useIsMobile()
  const [overflow,setOverflow]=useState(false)
  const att=attData[s.id]
  const dues=feeData[s.id]?.dues||0
  const missing=getMissingFields(s, can.viewPII)
  const birthday=isBirthdayToday(s.dob)
  const recent=isRecentlyAdded(s.created_at)
  const isSel=selected.has(s.id)
  const accent=courseAccent(s.course)

  const ACTIONS=[
    {l:'Profile',icon:'👤',fn:()=>onOpenDetail(s),show:true,primary:true},
    {l:'Edit',icon:'✏️',fn:()=>onEdit(s),show:can.write},
    {l:'Fee',icon:'💰',fn:()=>onOpenFee(s),show:can.fees},
    {l:'Exams',icon:'📚',fn:()=>onExamEntry(s),show:can.exams},
    {l:'Attendance',icon:'📅',fn:()=>onQuickAttend(s),show:can.attend},
    {l:'Certificate',icon:'📜',fn:()=>onCertificate(s),show:can.print!==false&&!!onCertificate},
    {l:'Delete',icon:'🗑️',fn:()=>onDelete(s),show:can.write,danger:true},
  ].filter(a=>a.show)

  return (
    <div className="st-card" style={{
      borderRadius:T.r16,
      border:'1px solid transparent',
      background:isSel?`linear-gradient(${T.surface},${T.surface}) padding-box,linear-gradient(145deg,${T.gold},${T.goldBorder}) border-box`:`linear-gradient(180deg,#fff 0%,${T.surface2} 100%) padding-box,linear-gradient(150deg,${T.goldBorder} 0%,${T.border} 45%,${T.gold} 100%) border-box`,
      boxShadow:isSel?`0 0 0 3px ${T.goldLight}, 0 18px 34px -18px rgba(19,42,79,.55)`:'0 1px 2px rgba(19,42,79,.06),0 16px 30px -22px rgba(19,42,79,.55)',
      overflow:'hidden', position:'relative',
    }}>
      {/* Cover strip — navy band with the course colour glowing through */}
      <div style={{
        height:72, position:'relative',
        background:`radial-gradient(120% 140% at 100% 0%,${accent}bb 0%,transparent 55%),linear-gradient(135deg,${T.navy} 0%,${T.navy2} 100%)`,
      }}>
        <div style={{position:'absolute',inset:0,backgroundImage:'radial-gradient(rgba(255,255,255,.08) 1px,transparent 1px)',backgroundSize:'10px 10px',opacity:.7}}/>
        <div style={{position:'absolute',left:0,right:0,bottom:0,height:2,background:`linear-gradient(90deg,transparent,${T.gold},transparent)`,opacity:.8}}/>
        <div style={{position:'absolute',inset:0,background:'linear-gradient(115deg,rgba(255,255,255,.14) 0%,rgba(255,255,255,0) 38%)',pointerEvents:'none'}}/>
        <label onClick={e=>e.stopPropagation()} title="Select" style={{position:'absolute',top:9,left:9,width:24,height:24,borderRadius:7,background:isSel?T.gold:'rgba(255,255,255,.14)',border:'1px solid rgba(255,255,255,.3)',display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer'}}>
          <input type="checkbox" checked={isSel} onChange={e=>{e.stopPropagation();onSelect(s.id)}} onClick={e=>e.stopPropagation()}
            style={{width:14,height:14,cursor:'pointer',accentColor:T.gold,margin:0}}/>
        </label>
        <div style={{position:'absolute',top:9,right:9}}>
          <StatusPill status={s.status}/>
        </div>
      </div>

      {/* Avatar overlapping the cover, centered like a profile header */}
      <div style={{display:'flex',flexDirection:'column',alignItems:'center',padding:'0 16px 16px',marginTop:-38}}>
        <div style={{position:'relative'}}>
          <div style={{padding:3,background:`linear-gradient(#fff,#fff) padding-box,linear-gradient(145deg,#e9d9b0,${T.gold},#8a6d2b) border-box`,border:'2.5px solid transparent',borderRadius:'50%',boxShadow:'0 10px 20px -8px rgba(19,42,79,.5)'}}>
            <Avatar name={s.name} photoUrl={s.photo_url} size={68}/>
          </div>
          {birthday&&<span style={{position:'absolute',bottom:-2,right:-2,fontSize:16}}>🎂</span>}
        </div>

        <div style={{textAlign:'center',marginTop:8,cursor:'pointer'}} onClick={()=>onOpenDetail(s)}>
          <div style={{display:'flex',alignItems:'center',gap:5,justifyContent:'center',flexWrap:'wrap'}}>
            <span className="st-name" style={{fontWeight:700,fontSize:15.5,color:T.text1,letterSpacing:'-.01em'}}>{s.name}</span>
            {recent&&<span style={{fontSize:9,fontWeight:700,padding:'1px 6px',borderRadius:T.r4,background:T.tealLight,color:T.teal,border:`1px solid ${T.tealBorder}`}}>NEW</span>}
          </div>
          <div style={{fontSize:11.5,color:T.text3,marginTop:3,fontVariantNumeric:'tabular-nums'}}>
            {s.gcc_no&&<span style={{fontWeight:800,color:'#8a6d2b',letterSpacing:'.05em',background:'linear-gradient(180deg,#fbf3dc,#f3e5bb)',border:'1px solid #e0c986',borderRadius:999,padding:'2px 9px',fontSize:10.5}}>GCC-{s.gcc_no}</span>}{s.gcc_no&&s.batch?'  ':''}{s.batch}
          </div>
          <div style={{display:'flex',gap:5,justifyContent:'center',flexWrap:'wrap',marginTop:6}}>
            {s.course&&<CoursePill course={s.course}/>}
            {s.house&&<HousePill house={s.house}/>}
          </div>
          {missing.length>0&&(
            <div style={{marginTop:6,fontSize:9,fontWeight:700,padding:'2px 8px',borderRadius:T.r4,background:T.amberLight,color:T.amber,border:`1px solid ${T.amberBorder}`,display:'inline-block'}}>
              ⚠ Missing: {missing.join(', ')}
            </div>
          )}
        </div>

        {/* Mini stat row — attendance + fee, like FB's friend-count/mutuals line */}
        <div style={{display:'flex',gap:0,marginTop:12,alignItems:'stretch',width:'100%',background:`linear-gradient(180deg,#fff,${T.surface2})`,border:`1px solid ${T.border}`,borderTop:`2px solid ${T.gold}`,borderRadius:T.r10,padding:'9px 0',justifyContent:'space-evenly',boxShadow:'inset 0 1px 0 #fff'}}>
          <div style={{textAlign:'center'}}>
            <div style={{fontSize:9.5,color:T.text4,fontWeight:600,textTransform:'uppercase',letterSpacing:'.05em'}}>Attendance</div>
            <div style={{marginTop:2}}>{att!=null?<span style={{fontSize:13,fontWeight:700,color:att>=75?T.green:T.red}}>{att.toFixed(0)}%</span>:<span style={{fontSize:12,color:T.text4}}>—</span>}</div>
          </div>
          <div style={{width:1,height:24,background:T.border}}/>
          <div style={{textAlign:'center'}}>
            <div style={{fontSize:9.5,color:T.text4,fontWeight:600,textTransform:'uppercase',letterSpacing:'.05em'}}>Fee</div>
            <div style={{marginTop:2}}><FeeBadge dues={feeData[s.id]?dues:null}/></div>
          </div>
        </div>
      </div>

      {/* Action bar — Facebook-style Like/Comment/Share row */}
      <div style={{borderTop:`1px solid ${T.border}`, display:'flex', background:T.surface}}>
        {isMobile ? (
          <>
            <button onClick={()=>onOpenDetail(s)} style={{flex:1,padding:'10px 6px',border:'none',borderRight:`1px solid ${T.border}`,background:'none',cursor:'pointer',fontSize:12,fontWeight:600,color:T.brand,fontFamily:'inherit'}}>👤 Profile</button>
            <button onClick={e=>{e.stopPropagation();setOverflow(v=>!v)}} style={{flex:1,padding:'10px 6px',border:'none',background:'none',cursor:'pointer',fontSize:16,color:T.text3,fontFamily:'inherit'}}>⋯ More</button>
          </>
        ) : (
          ACTIONS.map((a,i)=>(
            <button key={a.l} onClick={a.fn} title={a.l} aria-label={a.l} style={{
              flex:'1 1 0', minWidth:0, padding:'10px 2px 9px', border:'none',
              borderRight:i<ACTIONS.length-1?`1px solid ${T.border}`:'none',
              background:'none', cursor:'pointer', fontSize:11.5, fontWeight:600,
              color:a.danger?T.red:a.primary?T.brand:T.text2,
              display:'flex', flexDirection:'column', alignItems:'center', gap:2,
              fontFamily:'inherit', transition:'background .12s',
            }}
            onMouseEnter={e=>{e.currentTarget.style.background=a.danger?T.redLight:T.surface2;if(!a.danger&&!a.primary)e.currentTarget.style.color=T.brand}}
            onMouseLeave={e=>{e.currentTarget.style.background='none';e.currentTarget.style.color=a.danger?T.red:a.primary?T.brand:T.text2}}
            >
              <span style={{fontSize:13,width:26,height:26,borderRadius:9,display:'inline-flex',alignItems:'center',justifyContent:'center',background:a.danger?'linear-gradient(160deg,#c0392b,#7f1d1d)':'linear-gradient(160deg,#1f4e8c,#0b1e3d)',boxShadow:'inset 0 1px 0 rgba(255,255,255,.22),0 0 0 1.5px #fff,0 0 0 2.5px #c9a24b'}}>{a.icon}</span>
              <span style={{fontSize:10.5,maxWidth:'100%',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{a.l==='Attendance'?'Attend':a.l}</span>
            </button>
          ))
        )}
      </div>

      {isMobile&&overflow&&(
        <>
          <div style={{position:'fixed',inset:0,zIndex:99997,background:'rgba(15,23,42,.4)'}} onClick={()=>setOverflow(false)}/>
          <div style={{position:'fixed',bottom:0,left:0,right:0,zIndex:99998,background:T.surface,borderTop:`1px solid ${T.border}`,borderRadius:`${T.r20} ${T.r20} 0 0`,padding:'16px 16px 32px',animation:'slideUp .2s ease'}} onClick={e=>e.stopPropagation()}>
            <div style={{width:32,height:3,background:T.border2,borderRadius:2,margin:'0 auto 14px',opacity:.6}}/>
            <div style={{fontWeight:700,fontSize:14,color:T.text1,marginBottom:14}}>{s.name}</div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
              {ACTIONS.filter(a=>!a.primary).map((item,i)=>(
                <button key={i} onClick={()=>{item.fn();setOverflow(false)}} style={{padding:'13px',borderRadius:T.r8,border:`1px solid ${item.danger?T.redBorder:T.border}`,background:item.danger?T.redLight:T.surface2,color:item.danger?T.red:T.text1,fontSize:13,fontWeight:600,cursor:'pointer',minHeight:48,fontFamily:'inherit'}}>
                  {item.icon} {item.l}
                </button>
              ))}
            </div>
            <Btn onClick={()=>setOverflow(false)} style={{width:'100%',justifyContent:'center',marginTop:10}}>Close</Btn>
          </div>
        </>
      )}
    </div>
  )
}

// ─── Student Dashboard Tab ────────────────────────────────────────────────────
function StudentDashboard({ students, attData, examData, feeData, onOpenDetail, onOpenFee, onNavigate }) {
  const isMobile = useIsMobile()
  const col2 = isMobile ? '1fr' : '1fr 1fr'
  const n = v => Number(v || 0).toLocaleString('en-IN')

  // ── Per-box sort + course-filter controls ────────────────────────────────
  // Each box gets its own independent {course, sort} state so filtering one
  // box (e.g. Fee Defaulters by Sainik) doesn't affect the others.
  const COURSE_OPTS = ['All', ...Object.keys(COURSE_STRUCTURE)]
  const [subjPerfCtl, setSubjPerfCtl]   = useState({ course: 'All', sort: 'weakest' })
  const [scoreDistCtl, setScoreDistCtl] = useState({ course: 'All' })
  const [attCtl, setAttCtl]   = useState({ course: 'All', sort: 'lowest' })
  const [feeCtl, setFeeCtl]   = useState({ course: 'All', sort: 'highest' })
  const [profCtl, setProfCtl] = useState({ course: 'All', sort: 'lowest' })
  const [repCtl, setRepCtl]   = useState({ course: 'All', sort: 'name' })

  const SortFilterBar = ({ ctl, setCtl, sortOptions, accent }) => (
    <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
      <select
        value={ctl.course}
        onChange={e => setCtl(c => ({ ...c, course: e.target.value }))}
        style={{ fontSize: 10, fontWeight: 600, padding: '3px 6px', borderRadius: T.r6, border: `1px solid ${T.border}`, background: T.surface, color: T.text2, cursor: 'pointer', fontFamily: 'inherit' }}
      >
        {COURSE_OPTS.map(c => <option key={c} value={c}>{c === 'All' ? 'All courses' : c}</option>)}
      </select>
      {sortOptions && (
        <select
          value={ctl.sort}
          onChange={e => setCtl(c => ({ ...c, sort: e.target.value }))}
          style={{ fontSize: 10, fontWeight: 600, padding: '3px 6px', borderRadius: T.r6, border: `1px solid ${T.border}`, background: T.surface, color: T.text2, cursor: 'pointer', fontFamily: 'inherit' }}
        >
          {sortOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
    </div>
  )
  const byCourse = (list, course) => course === 'All' ? list : list.filter(s => s.course === course)

  // ── Derived counts ──────────────────────────────────────────────────────────
  const active      = students.filter(s => s.status === 'Active')
  const boarders    = students.filter(s => s.hostel_type === 'Boarder')
  const dayBoard    = students.filter(s => s.hostel_type === 'Day Boarder')
  const dayScholar  = students.filter(s => s.hostel_type === 'Day Scholar')
  const male        = students.filter(s => s.gender === 'Male')
  const female      = students.filter(s => s.gender === 'Female')
  const repeaters   = students.filter(s => s.is_repeater)
  const repeatersFiltered = byCourse(repeaters, repCtl.course).sort((a, b) =>
    repCtl.sort === 'name' ? a.name.localeCompare(b.name)
    : repCtl.sort === 'gcc' ? Number(a.gcc_no || 0) - Number(b.gcc_no || 0)
    : (a.batch || '').localeCompare(b.batch || '')
  )
  const missingInfo = students.filter(s => getMissingFields(s).length > 0)
  const missingInfoFiltered = byCourse(missingInfo, profCtl.course).sort((a, b) =>
    profCtl.sort === 'lowest' ? getCompletenessScore(a) - getCompletenessScore(b)
    : profCtl.sort === 'highest' ? getCompletenessScore(b) - getCompletenessScore(a)
    : a.name.localeCompare(b.name)
  )
  const avgCompleteness = students.length ? Math.round(students.reduce((a,s)=>a+getCompletenessScore(s),0)/students.length) : 100

  // ── Attendance buckets ──────────────────────────────────────────────────────
  const withAtt = students.filter(s => attData[s.id] != null)
  const att90p  = withAtt.filter(s => attData[s.id] >= 90)
  const att75   = withAtt.filter(s => attData[s.id] >= 75 && attData[s.id] < 90)
  const att50   = withAtt.filter(s => attData[s.id] >= 50 && attData[s.id] < 75)
  const attLow  = withAtt.filter(s => attData[s.id] < 50)
  const avgAtt  = withAtt.length
    ? (withAtt.reduce((a, s) => a + attData[s.id], 0) / withAtt.length).toFixed(1)
    : null
  const criticalAtt = withAtt.filter(s => attData[s.id] < 60)
  const criticalAttFiltered = byCourse(criticalAtt, attCtl.course).sort((a, b) =>
    attCtl.sort === 'lowest' ? attData[a.id] - attData[b.id]
    : attCtl.sort === 'highest' ? attData[b.id] - attData[a.id]
    : a.name.localeCompare(b.name)
  )

  // ── Fee summary ─────────────────────────────────────────────────────────────
  const withFee   = students.filter(s => feeData[s.id] != null)
  const feeDue    = withFee.filter(s => feeData[s.id].dues > 0)
  const feeDueFiltered = byCourse(feeDue, feeCtl.course).sort((a, b) =>
    feeCtl.sort === 'highest' ? (feeData[b.id]?.dues || 0) - (feeData[a.id]?.dues || 0)
    : feeCtl.sort === 'lowest' ? (feeData[a.id]?.dues || 0) - (feeData[b.id]?.dues || 0)
    : a.name.localeCompare(b.name)
  )
  const feeClear  = withFee.filter(s => feeData[s.id].dues === 0)
  const totalDues = feeDue.reduce((a, s) => a + (feeData[s.id].dues || 0), 0)
  const highDue   = feeDue.filter(s => feeData[s.id].dues > 10000)

  // ── Exam summary ───────────────────────────────────────────────────────────
  const withExams = students.filter(s => (examData[s.id]?.length || 0) > 0)
  const withExamsForSubjPerf = byCourse(withExams, subjPerfCtl.course)
  const withExamsForScoreDist = byCourse(withExams, scoreDistCtl.course)
  const allScores = withExamsForScoreDist.map(s => {
    const exams = examData[s.id]
    return exams.reduce((a, e) => a + (e.total || 0), 0) / exams.length
  })
  const avgScore = allScores.length
    ? (allScores.reduce((a, v) => a + v, 0) / allScores.length).toFixed(0)
    : null

  // Subject-wise average — computed on the course-filtered set for that box
  const subjectAvg = {}
  SUBJECTS.forEach(sub => {
    const vals = withExamsForSubjPerf.flatMap(s =>
      examData[s.id].map(e => e[sub]).filter(v => v != null)
    )
    if (vals.length)
      subjectAvg[sub] = (vals.reduce((a, v) => a + Number(v), 0) / vals.length).toFixed(1)
  })
  const weakSubjects = Object.entries(subjectAvg)
    .filter(([, v]) => Number(v) < 50)
    .sort((a, b) => Number(a[1]) - Number(b[1]))
  const subjectAvgSorted = Object.entries(subjectAvg).sort((a, b) =>
    subjPerfCtl.sort === 'weakest' ? Number(a[1]) - Number(b[1])
    : subjPerfCtl.sort === 'strongest' ? Number(b[1]) - Number(a[1])
    : a[0].localeCompare(b[0])
  )

  // ── Course distribution ────────────────────────────────────────────────────
  const courseData = Object.keys(COURSE_STRUCTURE).map(c => ({
    course: c,
    count:  students.filter(s => s.course === c).length,
    color:  COURSE_STRUCTURE[c].color,
  })).filter(c => c.count > 0)
  const maxCourse = Math.max(...courseData.map(c => c.count), 1)

  // ── House census ───────────────────────────────────────────────────────────
  // House census — built from houses actually present among these students
  // rather than a separate hardcoded list, so it can never drift out of
  // sync with what's really in the data (see HOUSES_LIST bug: it was
  // missing 'Nongin' entirely and had two houses, 'Block-B'/'Day Scholar',
  // that don't exist in the real houses table).
  const presentHouses = [...new Set(students.map(s => s.house).filter(Boolean))]
  const houseData = presentHouses
    .map(h => ({ house: h, count: students.filter(s => s.house === h).length, color: HOUSE_COLORS[h] || T.text3 }))
    .filter(h => h.count > 0)
    .sort((a, b) => b.count - a.count)
  const maxHouse = Math.max(...houseData.map(h => h.count), 1)

  // ── Batch distribution ─────────────────────────────────────────────────────
  const batchMap = {}
  students.forEach(s => { if (s.batch) batchMap[s.batch] = (batchMap[s.batch] || 0) + 1 })
  const batchData = Object.entries(batchMap).sort((a, b) => b[1] - a[1])
  const maxBatch  = Math.max(...batchData.map(b => b[1]), 1)

  // ── Status distribution ────────────────────────────────────────────────────
  const statusData = Object.entries(
    students.reduce((a, s) => { a[s.status || 'Unknown'] = (a[s.status || 'Unknown'] || 0) + 1; return a }, {})
  ).sort((a, b) => b[1] - a[1])

  // ── Sub-components ─────────────────────────────────────────────────────────
  const DashCard = ({ title, sub, children, accent }) => (
    <div style={{
      background: T.surface, borderRadius: T.r12,
      border: `1px solid ${T.border}`, boxShadow: T.shadow, overflow: 'hidden',
    }}>
      <div style={{
        padding: '14px 18px', borderBottom: `1px solid ${T.border}`,
        borderLeft: accent ? `3px solid ${accent}` : 'none',
        background: T.surface2,
      }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: T.text1, letterSpacing:'-.005em' }}>{title}</div>
        {sub && <div style={{ fontSize: 11, color: T.text4, marginTop: 3 }}>{sub}</div>}
      </div>
      <div style={{ padding: '16px 18px' }}>{children}</div>
    </div>
  )

  const StatRow = ({ label, value, pct, color }) => (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: T.text2 }}>{label}</span>
        <span style={{ fontSize: 12, fontWeight: 700, color: color || T.text1 }}>{value}</span>
      </div>
      <div style={{ height: 6, background: T.surface2, borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${Math.min(pct, 100)}%`, background: color || T.brand, borderRadius: 3, transition: 'width .4s' }} />
      </div>
    </div>
  )

  const AlertList = ({ items, color, border, emptyMsg, keyFn, nameFn, subFn, btnLabel, onBtn }) => (
    <div style={{ maxHeight: 220, overflowY: 'auto' }}>
      {items.length === 0
        ? <div style={{ padding: '14px 16px', fontSize: 12, color: T.text4, textAlign: 'center' }}>{emptyMsg}</div>
        : items.map(s => (
            <div key={keyFn(s)} style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '9px 14px', borderBottom: `1px solid ${border}20`,
            }}>
              <Avatar name={nameFn(s)} size={28} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: T.text1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nameFn(s)}</div>
                <div style={{ fontSize: 10, color: T.text3 }}>{subFn(s)}</div>
              </div>
              {onBtn && (
                <button onClick={() => onBtn(s)} style={{
                  fontSize: 10, fontWeight: 700, padding: '3px 9px',
                  borderRadius: T.r6, border: 'none', background: color,
                  color: 'white', cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'inherit',
                }}>{btnLabel}</button>
              )}
            </div>
          ))
      }
    </div>
  )

  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, marginBottom: 24 }}>

      {/* ── KPI Row 1 ── */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4,1fr)', gap: 10 }}>
        {[
          { icon: SIcon.users, label: 'Total Students', value: students.length,  color: T.brand,   sub: `${active.length} active` },
          { icon: SIcon.home,  label: 'Boarders',        value: boarders.length,  color: T.green,   sub: `${dayBoard.length} day boarders · ${dayScholar.length} day scholars` },
          { icon: SIcon.fileText, label: 'Fee Dues',     value: feeDue.length,    color: T.red,     sub: `₹${n(totalDues)} outstanding`, warn: feeDue.length > 0 },
          { icon: SIcon.check, label: 'Low Attendance',  value: attLow.length,    color: T.red,     sub: '< 50% attendance', warn: attLow.length > 0 },
        ].map(c => (
          <div key={c.label} style={{
            background: c.warn ? T.redLight : T.surface,
            borderRadius: T.r12, padding: '16px 18px',
            border: `1px solid ${c.warn ? T.redBorder : T.border}`,
            borderLeft: `3px solid ${c.color}`, boxShadow: T.shadow,
          }}>
            <div style={{ width:28, height:28, borderRadius:T.r8, background:`${c.color}14`, color:c.color, display:'flex', alignItems:'center', justifyContent:'center', marginBottom: 10 }}>
              <c.icon size={15}/>
            </div>
            <div style={{ fontSize: 10, fontWeight: 600, color: c.color, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.06em' }}>{c.label}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: T.text1 }}>{c.value}</div>
            <div style={{ fontSize: 10.5, color: T.text4, marginTop: 3 }}>{c.sub}</div>
          </div>
        ))}
      </div>

      {/* ── KPI Row 2 ── */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4,1fr)', gap: 10 }}>
        {[
          { icon: SIcon.users,    label: 'Gender Split',   value: `${male.length}M / ${female.length}F`,   color: '#3B82F6' },
          { icon: SIcon.fileText, label: 'Avg Exam Score', value: avgScore ? `${avgScore}/700` : '—',        color: T.violet },
          { icon: SIcon.check,    label: 'Avg Attendance', value: avgAtt ? `${avgAtt}%` : '—',               color: Number(avgAtt) >= 75 ? T.green : T.red },
          { icon: SIcon.refresh,  label: 'Repeaters',       value: repeaters.length,                          color: '#92400e' },
        ].map(c => (
          <div key={c.label} style={{
            background: T.surface, borderRadius: T.r12, padding: '14px 16px',
            border: `1px solid ${T.border}`, boxShadow: T.shadow,
            display:'flex', alignItems:'center', gap:12,
          }}>
            <div style={{ width:32, height:32, borderRadius:T.r8, background:`${c.color}14`, color:c.color, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
              <c.icon size={16}/>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 600, color: T.text4, marginBottom: 2, textTransform: 'uppercase', letterSpacing: '.06em' }}>{c.label}</div>
              <div style={{ fontSize: 18, fontWeight: 800, color: c.color }}>{c.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Attendance + Fee ── */}
      <div style={{ display: 'grid', gridTemplateColumns: col2, gap: 16 }}>

        <DashCard title="📅 Attendance Distribution" sub={`${withAtt.length} students tracked · Institute avg ${avgAtt ?? '—'}%`} accent={T.green}>
          <StatRow label="Excellent ≥90%"   value={att90p.length} pct={(att90p.length / Math.max(students.length,1)) * 100} color={T.green} />
          <StatRow label="Good 75–90%"      value={att75.length}  pct={(att75.length  / Math.max(students.length,1)) * 100} color={T.brand} />
          <StatRow label="Average 50–75%"   value={att50.length}  pct={(att50.length  / Math.max(students.length,1)) * 100} color={T.amber} />
          <StatRow label="Critical <50%"    value={attLow.length} pct={(attLow.length / Math.max(students.length,1)) * 100} color={T.red} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
            <div style={{ background: T.greenLight, border: `1px solid ${T.greenBorder}`, borderRadius: T.r8, padding: '10px', textAlign: 'center' }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: T.green }}>{avgAtt ? `${avgAtt}%` : '—'}</div>
              <div style={{ fontSize: 9, color: T.green, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 2 }}>Institute Avg</div>
            </div>
            <div style={{ background: T.redLight, border: `1px solid ${T.redBorder}`, borderRadius: T.r8, padding: '10px', textAlign: 'center' }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: T.red }}>{criticalAtt.length}</div>
              <div style={{ fontSize: 9, color: T.red, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 2 }}>Need Action</div>
            </div>
          </div>
        </DashCard>

        <DashCard title="💰 Fee Status Overview" sub={`${withFee.length} students with records`} accent={T.green}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
            <div style={{ background: T.greenLight, border: `1px solid ${T.greenBorder}`, borderRadius: T.r8, padding: '12px', textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 800, color: T.green }}>{feeClear.length}</div>
              <div style={{ fontSize: 9, color: T.green, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 2 }}>Fee Clear ✓</div>
            </div>
            <div style={{ background: T.redLight, border: `1px solid ${T.redBorder}`, borderRadius: T.r8, padding: '12px', textAlign: 'center' }}>
              <div style={{ fontSize: 22, fontWeight: 800, color: T.red }}>{feeDue.length}</div>
              <div style={{ fontSize: 9, color: T.red, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 2 }}>Dues Pending</div>
            </div>
          </div>
          <div style={{ background: T.surface2, borderRadius: T.r8, padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontSize: 12, color: T.text3, fontWeight: 600 }}>Total Outstanding</span>
            <span style={{ fontSize: 18, fontWeight: 800, color: T.red }}>₹{n(totalDues)}</span>
          </div>
          <StatRow label={`High dues >₹10k (${highDue.length})`}  value={highDue.length}   pct={(highDue.length  / Math.max(feeDue.length,1)) * 100}   color={T.red} />
          <StatRow label={`Fee clear (${feeClear.length})`}        value={feeClear.length}  pct={(feeClear.length / Math.max(withFee.length,1)) * 100}  color={T.green} />
        </DashCard>
      </div>

      {/* ── Course + House + Batch ── */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 1fr', gap: 16 }}>

        <DashCard title="📚 Course Distribution" accent={T.violet}>
          {courseData.map(c => (
            <div key={c.course} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: c.color }}>{c.course}</span>
                <span style={{ fontSize: 11, fontWeight: 800, color: c.color }}>{c.count}</span>
              </div>
              <div style={{ height: 6, background: T.surface2, borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${(c.count / maxCourse) * 100}%`, background: c.color, borderRadius: 3 }} />
              </div>
            </div>
          ))}
        </DashCard>

        <DashCard title="🏠 House Census" accent={T.sky}>
          {houseData.slice(0, 10).map(h => (
            <div key={h.house} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7 }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: h.color, flexShrink: 0 }} />
              <span style={{ fontSize: 11, fontWeight: 600, color: T.text2, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.house}</span>
              <div style={{ width: 60, height: 5, background: T.surface2, borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${(h.count / maxHouse) * 100}%`, background: h.color, borderRadius: 3 }} />
              </div>
              <span style={{ fontSize: 11, fontWeight: 800, color: T.text1, minWidth: 18, textAlign: 'right' }}>{h.count}</span>
            </div>
          ))}
        </DashCard>

        <DashCard title="🎓 Batch & Status" accent={T.brand}>
          <div style={{ fontSize: 10, fontWeight: 600, color: T.text4, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Batch</div>
          {batchData.slice(0, 6).map(([b, cnt]) => (
            <div key={b} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: T.brand, width: 72, flexShrink: 0 }}>{b}</span>
              <div style={{ flex: 1, height: 5, background: T.surface2, borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${(cnt / maxBatch) * 100}%`, background: T.brand, borderRadius: 3 }} />
              </div>
              <span style={{ fontSize: 11, fontWeight: 800, color: T.text1, minWidth: 18, textAlign: 'right' }}>{cnt}</span>
            </div>
          ))}
          <div style={{ height: 1, background: T.border, margin: '10px 0 8px' }} />
          <div style={{ fontSize: 10, fontWeight: 600, color: T.text4, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 8 }}>Status</div>
          {statusData.map(([st, cnt]) => {
            const cfg = STATUS_CFG[st] || { color: T.text3, dot: T.text3 }
            return (
              <div key={st} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: cfg.dot, flexShrink: 0 }} />
                <span style={{ fontSize: 11, fontWeight: 600, color: cfg.color, flex: 1 }}>{st}</span>
                <span style={{ fontSize: 11, fontWeight: 800, color: T.text1 }}>{cnt}</span>
              </div>
            )
          })}
        </DashCard>
      </div>

      {/* ── Exam performance ── */}
      {withExams.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: col2, gap: 16 }}>
          <DashCard title="📝 Subject-wise Performance" sub="Average marks across all exams" accent={T.violet}>
            <SortFilterBar ctl={subjPerfCtl} setCtl={setSubjPerfCtl} sortOptions={[
              { value: 'weakest', label: 'Weakest first' },
              { value: 'strongest', label: 'Strongest first' },
              { value: 'name', label: 'Subject A–Z' },
            ]} />
            {subjectAvgSorted.map(([sub, avg]) => {
              const v = Number(avg)
              const color = v >= 60 ? T.green : v >= 40 ? T.amber : T.red
              return (
                <div key={sub} style={{ marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                    <span style={{ fontSize: 11, fontWeight: 600, color: T.text2 }}>{sub}</span>
                    <span style={{ fontSize: 11, fontWeight: 800, color }}>{avg}/100</span>
                  </div>
                  <div style={{ height: 6, background: T.surface2, borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${v}%`, background: color, borderRadius: 3 }} />
                  </div>
                </div>
              )
            })}
            {weakSubjects.length > 0 && (
              <div style={{ marginTop: 10, background: T.redLight, border: `1px solid ${T.redBorder}`, borderRadius: T.r8, padding: '8px 12px', fontSize: 11, color: T.red, fontWeight: 600 }}>
                ⚠ Weak areas: {weakSubjects.map(([s]) => s).join(', ')}
              </div>
            )}
          </DashCard>

          <DashCard title="🏆 Score Distribution" sub={`${withExamsForScoreDist.length} students · avg ${avgScore ?? '—'}/700`} accent={T.amber}>
            <SortFilterBar ctl={scoreDistCtl} setCtl={setScoreDistCtl} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              <div style={{ background: T.violetLight, border: `1px solid ${T.violetBorder}`, borderRadius: T.r8, padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: T.violet }}>{avgScore ?? '—'}</div>
                <div style={{ fontSize: 9, color: T.violet, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 2 }}>Avg / 700</div>
              </div>
              <div style={{ background: T.amberLight, border: `1px solid ${T.amberBorder}`, borderRadius: T.r8, padding: '12px', textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: T.amber }}>{withExamsForScoreDist.length}</div>
                <div style={{ fontSize: 9, color: T.amber, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em', marginTop: 2 }}>Appeared</div>
              </div>
            </div>
            {[
              { label: 'Excellent ≥500',  count: withExamsForScoreDist.filter(s => (examData[s.id]?.[0]?.total || 0) >= 500).length, color: T.green },
              { label: 'Good 350–499',    count: withExamsForScoreDist.filter(s => { const t = examData[s.id]?.[0]?.total || 0; return t >= 350 && t < 500 }).length, color: T.brand },
              { label: 'Average 200–349', count: withExamsForScoreDist.filter(s => { const t = examData[s.id]?.[0]?.total || 0; return t >= 200 && t < 350 }).length, color: T.amber },
              { label: 'Needs work <200', count: withExamsForScoreDist.filter(s => (examData[s.id]?.[0]?.total || 0) < 200).length, color: T.red },
            ].map(row => (
              <StatRow key={row.label} label={row.label} value={row.count} pct={(row.count / Math.max(withExamsForScoreDist.length, 1)) * 100} color={row.color} />
            ))}
          </DashCard>
        </div>
      )}

      {/* ── Smart Alerts ── */}
      <div style={{ display: 'grid', gridTemplateColumns: col2, gap: 16 }}>

        <div style={{ background: T.surface, borderRadius: T.r12, border: `1px solid ${T.redBorder}`, overflow: 'hidden', boxShadow: T.shadow }}>
          <div style={{ background: T.redLight, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${T.redBorder}` }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: T.red }}>📉 Critical Attendance</div>
            <span style={{ fontSize: 10, fontWeight: 800, background: T.red, color: 'white', padding: '2px 8px', borderRadius: 99 }}>{criticalAttFiltered.length}</span>
          </div>
          <div style={{ padding: '10px 14px 0' }}>
            <SortFilterBar ctl={attCtl} setCtl={setAttCtl} sortOptions={[
              { value: 'lowest', label: 'Lowest % first' },
              { value: 'highest', label: 'Highest % first' },
              { value: 'name', label: 'Name A–Z' },
            ]} />
          </div>
          <AlertList
            items={criticalAttFiltered.slice(0, 8)}
            color={T.red} border={T.redBorder}
            emptyMsg="🎉 All students above 60% attendance"
            keyFn={s => s.id}
            nameFn={s => s.name}
            subFn={s => `GCC-${s.gcc_no} · ${attData[s.id]?.toFixed(0) ?? '—'}% · ${s.course || '—'}`}
            btnLabel="Profile"
            onBtn={onOpenDetail}
          />
        </div>

        <div style={{ background: T.surface, borderRadius: T.r12, border: `1px solid ${T.amberBorder}`, overflow: 'hidden', boxShadow: T.shadow }}>
          <div style={{ background: T.amberLight, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${T.amberBorder}` }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: T.amber }}>💰 Fee Defaulters</div>
            <span style={{ fontSize: 10, fontWeight: 800, background: T.amber, color: 'white', padding: '2px 8px', borderRadius: 99 }}>{feeDueFiltered.length}</span>
          </div>
          <div style={{ padding: '10px 14px 0' }}>
            <SortFilterBar ctl={feeCtl} setCtl={setFeeCtl} sortOptions={[
              { value: 'highest', label: 'Highest due first' },
              { value: 'lowest', label: 'Lowest due first' },
              { value: 'name', label: 'Name A–Z' },
            ]} />
          </div>
          <AlertList
            items={feeDueFiltered.slice(0, 8)}
            color={T.amber} border={T.amberBorder}
            emptyMsg="✅ All students are fee-clear"
            keyFn={s => s.id}
            nameFn={s => s.name}
            subFn={s => `GCC-${s.gcc_no} · ₹${n(feeData[s.id]?.dues)} due · ${s.hostel_type || '—'}`}
            btnLabel="Collect"
            onBtn={onOpenFee}
          />
        </div>

        <div style={{ background: T.surface, borderRadius: T.r12, border: `1px solid ${T.violetBorder}`, overflow: 'hidden', boxShadow: T.shadow }}>
          <div style={{ background: T.violetLight, padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `1px solid ${T.violetBorder}` }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: T.violet }}>⚠ Incomplete Profiles</div>
            <div style={{display:'flex',alignItems:'center',gap:8}}>
              <span style={{ fontSize: 11, fontWeight: 700, color: T.violet }}>Avg {avgCompleteness}%</span>
              <span style={{ fontSize: 10, fontWeight: 800, background: T.violet, color: 'white', padding: '2px 8px', borderRadius: 99 }}>{missingInfoFiltered.length}</span>
            </div>
          </div>
          <div style={{ padding: '10px 14px 0' }}>
            <SortFilterBar ctl={profCtl} setCtl={setProfCtl} sortOptions={[
              { value: 'lowest', label: 'Least complete first' },
              { value: 'highest', label: 'Most complete first' },
              { value: 'name', label: 'Name A–Z' },
            ]} />
          </div>
          <AlertList
            items={missingInfoFiltered.slice(0, 8)}
            color={T.violet} border={T.violetBorder}
            emptyMsg="✅ All profiles complete"
            keyFn={s => s.id}
            nameFn={s => s.name}
            subFn={s => `${getCompletenessScore(s)}% complete · Missing: ${getMissingFields(s).join(', ')}`}
            btnLabel="Edit"
            onBtn={onOpenDetail}
          />
          {onNavigate&&missingInfoFiltered.length>0&&(
            <div style={{padding:'10px 16px',borderTop:`1px solid ${T.violetBorder}`}}>
              <Btn onClick={()=>onNavigate('dataQuality')} size='sm' style={{width:'100%',justifyContent:'center',color:T.violet,borderColor:T.violetBorder}}>
                View all {missingInfoFiltered.length} in Data Quality →
              </Btn>
            </div>
          )}
        </div>

        <div style={{ background: T.surface, borderRadius: T.r12, border: '1px solid #fcd34d', overflow: 'hidden', boxShadow: T.shadow }}>
          <div style={{ background: '#fef3c7', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #fcd34d' }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#92400e' }}>🔁 Repeater Students</div>
            <span style={{ fontSize: 10, fontWeight: 800, background: '#92400e', color: 'white', padding: '2px 8px', borderRadius: 99 }}>{repeatersFiltered.length}</span>
          </div>
          <div style={{ padding: '10px 14px 0' }}>
            <SortFilterBar ctl={repCtl} setCtl={setRepCtl} sortOptions={[
              { value: 'name', label: 'Name A–Z' },
              { value: 'gcc', label: 'GCC No.' },
              { value: 'batch', label: 'Batch' },
            ]} />
          </div>
          <AlertList
            items={repeatersFiltered.slice(0, 8)}
            color="#92400e" border="#fcd34d"
            emptyMsg="No repeater students tagged yet"
            keyFn={s => s.id}
            nameFn={s => s.name}
            subFn={s => `GCC-${s.gcc_no} · ${s.course || '—'} · ${s.batch || '—'}`}
            btnLabel="Profile"
            onBtn={onOpenDetail}
          />
        </div>
      </div>

      {/* ── Data completeness ── */}
      <div style={{ background: T.surface, borderRadius: T.r12, border: `1px solid ${T.border}`, boxShadow: T.shadow, overflow: 'hidden' }}>
        <div style={{ padding: '13px 16px', borderBottom: `1px solid ${T.border}`, borderLeft: `3px solid ${T.brand}` }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: T.text1 }}>📊 Data Completeness</div>
          <div style={{ fontSize: 11, color: T.text4, marginTop: 2 }}>Profile quality across {students.length} students</div>
        </div>
        <div style={{ padding: '14px 16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4,1fr)', gap: 14 }}>
            {[
              { label: 'Have GCC No.',   count: students.filter(s => s.gcc_no).length,       color: T.brand },
              { label: 'Have DOB',       count: students.filter(s => s.dob).length,           color: T.sky },
              { label: 'Have Exam Data', count: withExams.length,                             color: T.violet },
              { label: 'Att. Tracked',   count: withAtt.length,                               color: T.green },
            ].map(p => {
              const pct = students.length ? Math.round((p.count / students.length) * 100) : 0
              return (
                <div key={p.label} style={{ background: `${p.color}08`, borderRadius: T.r10, padding: '12px 14px', border: `1px solid ${p.color}20` }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 700, color: p.color, marginBottom: 6 }}>
                    <span>{p.label}</span><span>{p.count}/{students.length}</span>
                  </div>
                  <div style={{ height: 8, background: 'white', borderRadius: 4, overflow: 'hidden', marginBottom: 5 }}>
                    <div style={{ height: '100%', width: `${pct}%`, background: p.color, borderRadius: 4, transition: 'width .5s' }} />
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 900, color: p.color }}>{pct}%</div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

    </div>
  )
}
// ─── Data Quality Tab ─────────────────────────────────────────────────────────
// Comprehensive, database-wide completeness worklist. Every student gets a
// weighted completeness score (see COMPLETENESS_FIELDS above); this tab lists
// them worst-first so staff can systematically fill in what's missing.

function CompletenessBar({ pct }) {
  const color = pct>=90?T.green:pct>=60?T.amber:T.red
  return (
    <div style={{display:'flex',alignItems:'center',gap:8,minWidth:100}}>
      <div style={{flex:1,height:6,background:T.border,borderRadius:3,overflow:'hidden'}}>
        <div style={{height:'100%',width:`${pct}%`,background:color,borderRadius:3,transition:'width .3s'}}/>
      </div>
      <span style={{fontSize:12,fontWeight:700,color,minWidth:34,textAlign:'right'}}>{pct}%</span>
    </div>
  )
}

function DataQualityRow({ student, can, onQuickSave, viewPII }) {
  const [expanded,setExpanded]=useState(false)
  const [form,setForm]=useState({})
  const [saving,setSaving]=useState(false)
  const missing=getMissingFieldKeys(student,viewPII)
  const pct=getCompletenessScore(student,viewPII)

  const startEdit=()=>{
    const init={}
    missing.forEach(f=>init[f.key]=student[f.key]||(f.key==='gender'?'Male':''))
    setForm(init);setExpanded(true)
  }

  const save=async()=>{
    setSaving(true)
    await onQuickSave(student.id,form)
    setSaving(false);setExpanded(false)
  }

  const INP={width:'100%',padding:'7px 10px',borderRadius:T.r6,border:`1px solid ${T.border2}`,fontSize:13,background:T.surface,color:T.text1,height:32,fontFamily:'inherit',boxSizing:'border-box'}

  return (
    <div style={{border:`1px solid ${T.border}`,borderRadius:T.r10,overflow:'hidden',marginBottom:8}}>
      <div style={{display:'flex',alignItems:'center',gap:10,padding:'10px 14px',flexWrap:'wrap'}}>
        <Avatar name={student.name} photoUrl={student.photo_url} size={30}/>
        <div style={{flex:1,minWidth:140}}>
          <div style={{fontSize:13,fontWeight:600,color:T.text1}}>{student.name}</div>
          <div style={{fontSize:11,color:T.text4}}>{student.gcc_no?`GCC-${student.gcc_no}`:'No GCC'}{student.batch?` · ${student.batch}`:''}</div>
        </div>
        <div style={{width:120}}><CompletenessBar pct={pct}/></div>
        <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>
          {missing.slice(0,3).map(f=>(
            <span key={f.key} style={{fontSize:9.5,fontWeight:700,padding:'2px 7px',borderRadius:T.r4,background:T.amberLight,color:T.amber}}>{f.label}</span>
          ))}
          {missing.length>3&&<span style={{fontSize:9.5,color:T.text4}}>+{missing.length-3} more</span>}
        </div>
        <IfCan can={can.write}>
          <Btn size='sm' variant='primary' onClick={expanded?()=>setExpanded(false):startEdit}>{expanded?'Close':'Complete'}</Btn>
        </IfCan>
      </div>
      {expanded&&(
        <div style={{padding:'12px 14px',borderTop:`1px solid ${T.border}`,background:T.surface2}}>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:10,marginBottom:12}}>
            {missing.map(f=>(
              <FieldRow key={f.key} label={f.label}>
                {f.key==='gender'?(
                  <select value={form[f.key]||''} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))} style={INP}>
                    <option>Male</option><option>Female</option>
                  </select>
                ):f.key==='dob'||f.key==='admission_date'?(
                  <input type="date" value={form[f.key]||''} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))} style={INP}/>
                ):f.key==='course'?(
                  <select value={form[f.key]||''} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))} style={INP}>
                    <option value="">Select…</option>
                    {COURSES.map(c=><option key={c}>{c}</option>)}
                  </select>
                ):(
                  <input value={form[f.key]||''} onChange={e=>setForm(p=>({...p,[f.key]:e.target.value}))} style={INP}/>
                )}
              </FieldRow>
            ))}
          </div>
          <div style={{display:'flex',gap:8}}>
            <Btn variant='primary' size='sm' disabled={saving} onClick={save}>{saving?'Saving…':'Save'}</Btn>
            <Btn size='sm' onClick={()=>setExpanded(false)}>Cancel</Btn>
          </div>
        </div>
      )}
    </div>
  )
}

function DataQualityTab({ students, can, onQuickSave }) {
  const isMobile=useIsMobile()
  const [search,setSearch]=useState('')
  const [filterField,setFilterField]=useState('All')
  const viewPII=can.viewPII

  const scored=students.map(s=>({s,pct:getCompletenessScore(s,viewPII),missing:getMissingFieldKeys(s,viewPII)}))
    .filter(x=>x.missing.length>0)
    .sort((a,b)=>a.pct-b.pct)

  const filtered=scored.filter(({s,missing})=>{
    if(search&&!s.name.toLowerCase().includes(search.toLowerCase())&&!(s.gcc_no||'').includes(search))return false
    if(filterField!=='All'&&!missing.some(f=>f.label===filterField))return false
    return true
  })

  const avgPct=students.length?Math.round(students.reduce((a,s)=>a+getCompletenessScore(s,viewPII),0)/students.length):100
  const fullyComplete=students.length-scored.length
  const fieldCounts={}
  scored.forEach(({missing})=>missing.forEach(f=>{fieldCounts[f.label]=(fieldCounts[f.label]||0)+1}))
  const topGaps=Object.entries(fieldCounts).sort((a,b)=>b[1]-a[1]).slice(0,6)

  return (
    <div style={{display:'flex',flexDirection:'column',gap:16}}>
      <div>
        <div style={{fontSize:isMobile?18:22,fontWeight:800,color:T.text1,letterSpacing:'-.02em'}}>Data Quality</div>
        <div style={{fontSize:12.5,color:T.text3,marginTop:2}}>Complete student records systematically — worst first</div>
      </div>

      <div style={{display:'grid',gridTemplateColumns:isMobile?'repeat(2,1fr)':'repeat(4,1fr)',gap:10}}>
        <div style={{background:T.surface2,borderRadius:T.r10,padding:'14px 16px',border:`1px solid ${T.border}`}}>
          <div style={{fontSize:10,fontWeight:600,color:T.text4,textTransform:'uppercase',letterSpacing:'.06em'}}>Avg Completeness</div>
          <div style={{fontSize:24,fontWeight:800,color:avgPct>=90?T.green:avgPct>=60?T.amber:T.red,marginTop:4}}>{avgPct}%</div>
        </div>
        <div style={{background:T.surface2,borderRadius:T.r10,padding:'14px 16px',border:`1px solid ${T.border}`}}>
          <div style={{fontSize:10,fontWeight:600,color:T.text4,textTransform:'uppercase',letterSpacing:'.06em'}}>Fully Complete</div>
          <div style={{fontSize:24,fontWeight:800,color:T.green,marginTop:4}}>{fullyComplete}</div>
        </div>
        <div style={{background:T.surface2,borderRadius:T.r10,padding:'14px 16px',border:`1px solid ${T.border}`}}>
          <div style={{fontSize:10,fontWeight:600,color:T.text4,textTransform:'uppercase',letterSpacing:'.06em'}}>Needs Attention</div>
          <div style={{fontSize:24,fontWeight:800,color:T.red,marginTop:4}}>{scored.length}</div>
        </div>
        <div style={{background:T.surface2,borderRadius:T.r10,padding:'14px 16px',border:`1px solid ${T.border}`}}>
          <div style={{fontSize:10,fontWeight:600,color:T.text4,textTransform:'uppercase',letterSpacing:'.06em'}}>Total Students</div>
          <div style={{fontSize:24,fontWeight:800,color:T.text1,marginTop:4}}>{students.length}</div>
        </div>
      </div>

      {topGaps.length>0&&(
        <div>
          <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:8,textTransform:'uppercase',letterSpacing:'.06em'}}>Most common gaps</div>
          <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            {topGaps.map(([label,count])=>(
              <button key={label} onClick={()=>setFilterField(f=>f===label?'All':label)} style={{
                padding:'5px 12px',borderRadius:T.r24,border:`1.5px solid ${filterField===label?T.amber:T.border}`,
                background:filterField===label?T.amberLight:T.surface,color:filterField===label?T.amber:T.text2,
                fontSize:11.5,fontWeight:600,cursor:'pointer',fontFamily:'inherit',
              }}>{label} ({count})</button>
            ))}
          </div>
        </div>
      )}

      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name or GCC…" style={{flex:1,minWidth:200,padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:13,background:T.surface,color:T.text1,fontFamily:'inherit'}}/>
        {filterField!=='All'&&<Btn size='sm' onClick={()=>setFilterField('All')}><SIcon.x size={12}/> {filterField}</Btn>}
      </div>

      <div>
        {filtered.length===0?(
          <div style={{textAlign:'center',padding:'40px 0',color:T.text4,fontSize:13}}>
            {scored.length===0?'🎉 Every student record is complete.':'No students match this filter.'}
          </div>
        ):(
          filtered.map(({s})=><DataQualityRow key={s.id} student={s} can={can} onQuickSave={onQuickSave} viewPII={viewPII}/>)
        )}
      </div>
    </div>
  )
}

// ─── Scholarship / Fee Waiver — request & admin-authorized approval ───────────
// Replaces the old free-edit fee_waiver/scholarship number inputs on the
// student form (anyone with edit access could type any amount, no sign-off,
// no history — same shape of gap already fixed for the Repeater waiver in
// FeeCollectionModal.jsx). Now: staff submit a request (status 'pending'),
// an admin reviews and approves/rejects with a PIN, and only on approval do
// students.fee_waiver / students.scholarship actually change. Every request
// is kept permanently in scholarship_waiver_records — the "record book."
const SW_PIN = '2468' // same PIN convention as FeeCollectionModal's advance-payment gate

async function submitScholarshipWaiverRequest({ student, type, amount, reason, requestedBy }) {
  const { error } = await supabase.from('scholarship_waiver_records').insert({
    student_id: student.id, gcc_no: String(student.gcc_no || ''),
    type, amount: Number(amount) || 0, reason: reason || null,
    status: 'pending', requested_by: requestedBy || 'Unknown',
  })
  if (error) throw error
  await auditLog('scholarship_waiver_request', { student_id: student.id, gcc_no: student.gcc_no, type, amount: Number(amount) || 0, reason })
}

async function decideScholarshipWaiverRequest({ record, approve, decidedBy, rejectionReason }) {
  const { error } = await supabase.from('scholarship_waiver_records').update({
    status: approve ? 'approved' : 'rejected',
    approved_by: decidedBy || 'Admin',
    approved_at: new Date().toISOString(),
    rejection_reason: approve ? null : (rejectionReason || null),
    updated_at: new Date().toISOString(),
  }).eq('id', record.id)
  if (error) throw error

  // Only on approval does this actually change what the student owes —
  // written to the same students.fee_waiver / students.scholarship columns
  // the fee-due calculation already reads (getEffectiveMonthlyDue etc.),
  // so approval takes effect immediately with zero other changes needed.
  if (approve) {
    const col = record.type === 'scholarship' ? 'scholarship' : 'fee_waiver'
    const { data: cur } = await supabase.from('students').select(col).eq('id', record.student_id).maybeSingle()
    const newVal = Number(cur?.[col] || 0) + Number(record.amount || 0)
    const updates = { [col]: newVal }
    if (record.type === 'waiver' && record.reason) updates.fee_waiver_note = record.reason
    const { error: stuErr } = await supabase.from('students').update(updates).eq('id', record.student_id)
    if (stuErr) {   // the student was not changed, so the request must not stay "approved"
      await supabase.from('scholarship_waiver_records').update({ status: 'pending', approved_by: null, approved_at: null }).eq('id', record.id)
      throw new Error('Could not apply the ' + (record.type === 'scholarship' ? 'scholarship' : 'waiver') + ' to the student (' + stuErr.message + '). The request is still pending.')
    }
  }
  await auditLog('scholarship_waiver_decision', { record_id: record.id, student_id: record.student_id, gcc_no: record.gcc_no, type: record.type, amount: record.amount, approved: approve })
}

// ── Bulk request: one type/amount/reason applied to many students as a
// single batch, tied together by batch_id so an admin can approve or reject
// the whole set in one PIN entry rather than clicking through each row.
// Individual per-student rows are still created (one per student) so each
// keeps its own audit trail and status — only the decision is batched.
async function submitBulkScholarshipWaiverRequest({ students, type, amount, reason, requestedBy }) {
  if (!students.length) throw new Error('No students selected')
  const batchId = crypto.randomUUID()
  const rows = students.map(s => ({
    student_id: s.id, gcc_no: String(s.gcc_no || ''),
    type, amount: Number(amount) || 0, reason: reason || null,
    status: 'pending', requested_by: requestedBy || 'Unknown',
    batch_id: batchId,
  }))
  const { error } = await supabase.from('scholarship_waiver_records').insert(rows)
  if (error) throw error
  await auditLog('scholarship_waiver_bulk_request', { batch_id: batchId, count: rows.length, type, amount: Number(amount) || 0, reason, gcc_list: rows.map(r => r.gcc_no) })
  return batchId
}

async function decideBulkScholarshipWaiverRequest({ batchId, records, approve, decidedBy, rejectionReason }) {
  const { error } = await supabase.from('scholarship_waiver_records').update({
    status: approve ? 'approved' : 'rejected',
    approved_by: decidedBy || 'Admin',
    approved_at: new Date().toISOString(),
    rejection_reason: approve ? null : (rejectionReason || null),
    updated_at: new Date().toISOString(),
  }).eq('batch_id', batchId)
  if (error) throw error

  if (approve) {
    // Apply each student's own fee_waiver/scholarship update individually —
    // can't do this as one bulk SQL update since each student's *current*
    // value (being added to) can differ, same per-student read-then-add
    // logic as the single-record path above.
    for (const record of records) {
      const col = record.type === 'scholarship' ? 'scholarship' : 'fee_waiver'
      const { data: cur } = await supabase.from('students').select(col).eq('id', record.student_id).maybeSingle()
      const newVal = Number(cur?.[col] || 0) + Number(record.amount || 0)
      const updates = { [col]: newVal }
      if (record.type === 'waiver' && record.reason) updates.fee_waiver_note = record.reason
      const { error: stuErr } = await supabase.from('students').update(updates).eq('id', record.student_id)
      if (stuErr) {
        await supabase.from('scholarship_waiver_records').update({ status: 'pending', approved_by: null, approved_at: null }).eq('id', record.id)
        throw new Error('Could not apply to GCC ' + (record.gcc_no ?? '') + ' (' + stuErr.message + '). That request is still pending.')
      }
    }
  }
  await auditLog('scholarship_waiver_bulk_decision', { batch_id: batchId, count: records.length, approved: approve })
}

// Shared PIN confirm dialog — same visual language as FeeCollectionModal's.
function SWPinDialog({ title, sub, onCancel, onConfirm }) {
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const confirm = () => {
    if (pin !== SW_PIN) { setErr('Incorrect PIN.'); return }
    onConfirm()
  }
  return (
    <div style={{position:'fixed',inset:0,background:'rgba(15,17,26,.55)',zIndex:1000000,display:'flex',alignItems:'center',justifyContent:'center'}} onClick={onCancel}>
      <div style={{width:'min(340px,90vw)',background:'white',borderRadius:16,boxShadow:'0 24px 60px rgba(0,0,0,.3)',padding:'22px 24px'}} onClick={e=>e.stopPropagation()}>
        <div style={{fontSize:15,fontWeight:800,color:T.text1,marginBottom:4}}>{title}</div>
        <div style={{fontSize:12,color:T.text3,marginBottom:16}}>{sub}</div>
        <input type="password" inputMode="numeric" autoFocus value={pin}
          onChange={e=>{setPin(e.target.value);setErr('')}} onKeyDown={e=>e.key==='Enter'&&confirm()}
          placeholder="Admin PIN" style={{width:'100%',padding:'10px 14px',borderRadius:8,border:`1px solid ${T.border2}`,fontSize:14,textAlign:'center',letterSpacing:'.3em',fontWeight:700,marginBottom:8,outline:'none',boxSizing:'border-box'}}/>
        {err && <div style={{fontSize:12,color:T.red,fontWeight:600,marginBottom:8}}>{err}</div>}
        <div style={{display:'flex',gap:8,marginTop:12}}>
          <button onClick={onCancel} style={{flex:1,padding:'9px 0',borderRadius:9,border:`1px solid ${T.border2}`,background:'white',fontSize:13,fontWeight:600,cursor:'pointer',color:T.text3}}>Cancel</button>
          <button onClick={confirm} style={{flex:1,padding:'9px 0',borderRadius:9,border:'none',background:'#991B1B',color:'white',fontSize:13,fontWeight:700,cursor:'pointer'}}>Confirm</button>
        </div>
      </div>
    </div>
  )
}

const SW_STATUS_COLOR = { pending: T.amber, approved: T.green, rejected: T.red }

// Visual stage tracker: Submitted → Under Review → Approved/Rejected →
// Applied. Maps from the record's actual status column — there's no extra
// "under review" state stored (a pending record IS under review by
// definition once submitted), so stage 2 is just a visual waypoint, not a
// separate status value. "Applied" only lights up for approved records,
// since that's the point the amount actually changed on the student's fee
// account (decideScholarshipWaiverRequest / decideBulkScholarshipWaiverRequest
// only touch students.fee_waiver/scholarship on approval).
function SWStatusTracker({ status }) {
  const stages = status === 'rejected'
    ? [{ key: 'submitted', label: 'Submitted' }, { key: 'review', label: 'Under Review' }, { key: 'rejected', label: 'Rejected' }]
    : [{ key: 'submitted', label: 'Submitted' }, { key: 'review', label: 'Under Review' }, { key: 'approved', label: 'Approved' }, { key: 'applied', label: 'Applied to Fees' }]
  const activeIdx = status === 'pending' ? 1 : stages.length - 1
  const lineColor = status === 'rejected' ? T.red : status === 'approved' ? T.green : T.amber
  return (
    <div style={{display:'flex',alignItems:'center',marginTop:8,marginBottom:2}}>
      {stages.map((s, i) => (
        <div key={s.key} style={{display:'flex',alignItems:'center',flex:i<stages.length-1?1:'0 0 auto'}}>
          <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:3}}>
            <div style={{width:9,height:9,borderRadius:99,background:i<=activeIdx?lineColor:T.border2,flexShrink:0}}/>
            <div style={{fontSize:8.5,fontWeight:i===activeIdx?700:500,color:i<=activeIdx?lineColor:T.text4,whiteSpace:'nowrap'}}>{s.label}</div>
          </div>
          {i<stages.length-1 && <div style={{flex:1,height:2,background:i<activeIdx?lineColor:T.border2,margin:'0 4px',marginBottom:14}}/>}
        </div>
      ))}
    </div>
  )
}

// Bulk request modal — mirrors BulkOperationsModal's shape. Any staff can
// submit; the batch then shows up in the record book as N pending rows
// sharing one batch_id, and an admin approves/rejects the whole batch in
// one PIN entry via the "Bulk requests" section in ScholarshipWaiverBook.
function BulkScholarshipWaiverModal({ students, selectedIds, currentUser, onClose, onSubmitted, showToast }) {
  const [type, setType] = useState('scholarship')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const selected = students.filter(s => selectedIds.has(s.id))

  const submit = async () => {
    const amt = Number(amount)
    if (!amt || amt <= 0) { showToast('Enter a valid amount', T.red); return }
    if (!selected.length) { showToast('No students selected', T.red); return }
    if (selected.length > MAX_BULK_OPERATION_SIZE) { showToast(`Max ${MAX_BULK_OPERATION_SIZE} students per bulk request`, T.red); return }
    try { RateLimiter.check('students_bulk_scholarship', 5, 60000) } catch (e) { showToast(e.message, T.red); return }
    setSubmitting(true)
    try {
      await submitBulkScholarshipWaiverRequest({ students: selected, type, amount: amt, reason, requestedBy: currentUser?.name || currentUser?.userName || 'Staff' })
      showToast(`Request submitted for ${selected.length} students — pending admin approval`, T.green)
      onSubmitted?.(); onClose()
    } catch (err) { showToast('Failed: ' + err.message, T.red) }
    setSubmitting(false)
  }

  return (
    <Modal onClose={onClose} width={440} title="Bulk Scholarship / Waiver Request" subtitle={`${selected.length} students selected · same type, amount and reason applied to all`}>
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:10}}>
        <div>
          <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:4}}>Type</div>
          <Select value={type} onChange={e=>setType(e.target.value)}>
            <option value="scholarship">Scholarship</option>
            <option value="waiver">Fee Waiver</option>
          </Select>
        </div>
        <div>
          <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:4}}>Amount (₹/mo)</div>
          <input type="number" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0" style={{width:'100%',padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,height:36,fontFamily:'inherit',boxSizing:'border-box'}}/>
        </div>
      </div>
      <div style={{marginBottom:16}}>
        <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:4}}>Reason</div>
        <input value={reason} onChange={e=>setReason(e.target.value)} placeholder="e.g. Merit batch, flood relief" style={{width:'100%',padding:'8px 12px',borderRadius:T.r8,border:`1px solid ${T.border2}`,fontSize:14,background:T.surface,color:T.text1,height:36,fontFamily:'inherit',boxSizing:'border-box'}}/>
      </div>
      <div style={{maxHeight:140,overflowY:'auto',border:`1px solid ${T.border}`,borderRadius:T.r8,padding:'8px 12px',marginBottom:16,background:T.surface2}}>
        {selected.map(s=>(
          <div key={s.id} style={{fontSize:12,color:T.text2,padding:'3px 0'}}>GCC-{s.gcc_no} · {s.name}</div>
        ))}
      </div>
      <div style={{display:'flex',gap:10}}>
        <Btn onClick={submit} disabled={submitting} variant='primary' style={{flex:1,justifyContent:'center'}}>{submitting?'Submitting…':`Submit for ${selected.length} students`}</Btn>
        <Btn onClick={onClose}>Cancel</Btn>
      </div>
    </Modal>
  )
}

// Per-student panel — shown inside StudentDetailDrawer. Lets any staff
// submit a new request and shows this student's full history; approve/
// reject buttons only render for admins.
function ScholarshipWaiverPanel({ student, isAdmin, currentUser, can, showToast, onChanged }) {
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [wizardOpen, setWizardOpen] = useState(false)
  const [step, setStep] = useState(1) // 1: Details, 2: Review & Print, 3: done
  const [type, setType] = useState('scholarship')
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [pinFor, setPinFor] = useState(null) // { record, approve }
  const [submittedRecord, setSubmittedRecord] = useState(null)

  const load = () => {
    setLoading(true)
    supabase.from('scholarship_waiver_records').select('*').eq('student_id', student.id)
      .order('requested_at', { ascending: false })
      .then(({ data, error }) => { if (!error) setRecords(data || []); setLoading(false) })
  }
  useEffect(() => { load() }, [student.id])

  const resetWizard = () => { setWizardOpen(false); setStep(1); setType('scholarship'); setAmount(''); setReason(''); setSubmittedRecord(null) }

  const submit = async () => {
    if (!can?.fees) { showToast('No permission to submit scholarship/waiver requests', T.red); return }
    const amt = Number(amount)
    if (!amt || amt <= 0) { showToast('Enter a valid amount', T.red); return }
    setSubmitting(true)
    try {
      const requestedBy = currentUser?.name || currentUser?.userName || 'Staff'
      await submitScholarshipWaiverRequest({ student, type, amount: amt, reason, requestedBy })
      showToast('Request submitted — pending admin approval', T.green)
      // Build a record-shaped object for the print form immediately —
      // avoids a round-trip fetch just to get the id/timestamp back before
      // the person can print. The record book / this panel's own list will
      // show the real DB row (with its real id) the next time it loads.
      setSubmittedRecord({ type, amount: amt, reason, requested_by: requestedBy, requested_at: new Date().toISOString() })
      setStep(3)
      load()
    } catch (err) { showToast('Failed: ' + err.message, T.red) }
    setSubmitting(false)
  }

  const decide = async (record, approve, rejectionReason) => {
    try {
      await decideScholarshipWaiverRequest({ record, approve, decidedBy: currentUser?.name || currentUser?.userName || 'Admin', rejectionReason })
      showToast(approve ? 'Approved and applied' : 'Rejected', approve ? T.green : T.amber)
      load(); onChanged?.()
    } catch (err) { showToast('Failed: ' + err.message, T.red) }
  }

  return (
    <div style={{padding:'12px 16px'}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
        <div style={{fontSize:13,fontWeight:700,color:T.text1}}>Scholarship / Waiver Requests</div>
        {!wizardOpen && can?.fees && <Btn size='sm' onClick={()=>setWizardOpen(true)}>+ New Request</Btn>}
      </div>

      {wizardOpen && (
        <div style={{border:`1px solid ${T.border2}`,borderRadius:T.r8,padding:14,marginBottom:14,background:T.surface2}}>
          {/* Step indicator */}
          <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:14}}>
            {[{n:1,label:'Details'},{n:2,label:'Review & Print'},{n:3,label:'Submitted'}].map((s,i)=>(
              <div key={s.n} style={{display:'flex',alignItems:'center',flex:i<2?1:'0 0 auto'}}>
                <div style={{display:'flex',alignItems:'center',gap:5}}>
                  <div style={{width:20,height:20,borderRadius:99,display:'flex',alignItems:'center',justifyContent:'center',fontSize:10,fontWeight:700,background:step>=s.n?T.brand:T.border2,color:step>=s.n?'white':T.text4,flexShrink:0}}>{step>s.n?'✓':s.n}</div>
                  <div style={{fontSize:10.5,fontWeight:step===s.n?700:500,color:step>=s.n?T.text1:T.text4,whiteSpace:'nowrap'}}>{s.label}</div>
                </div>
                {i<2 && <div style={{flex:1,height:2,background:step>s.n?T.brand:T.border2,margin:'0 8px'}}/>}
              </div>
            ))}
          </div>

          {/* Step 1: Details */}
          {step === 1 && (
            <div>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginBottom:8}}>
                <div>
                  <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:4}}>Type</div>
                  <select value={type} onChange={e=>setType(e.target.value)} style={{width:'100%',padding:'8px 10px',borderRadius:7,border:`1px solid ${T.border2}`,fontSize:13}}>
                    <option value="scholarship">Scholarship</option>
                    <option value="waiver">Fee Waiver</option>
                  </select>
                </div>
                <div>
                  <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:4}}>Amount (₹/mo)</div>
                  <input type="number" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0" style={{width:'100%',padding:'8px 10px',borderRadius:7,border:`1px solid ${T.border2}`,fontSize:13,boxSizing:'border-box'}}/>
                </div>
              </div>
              <div style={{marginBottom:12}}>
                <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:4}}>Reason</div>
                <input value={reason} onChange={e=>setReason(e.target.value)} placeholder="e.g. Merit, financial hardship, staff ward" style={{width:'100%',padding:'8px 10px',borderRadius:7,border:`1px solid ${T.border2}`,fontSize:13,boxSizing:'border-box'}}/>
              </div>
              <div style={{display:'flex',gap:8}}>
                <Btn onClick={resetWizard}>Cancel</Btn>
                <Btn variant='primary' onClick={()=>{ if(!Number(amount)||Number(amount)<=0){showToast('Enter a valid amount',T.red);return}; setStep(2) }} style={{flex:1,justifyContent:'center'}}>Next: Review →</Btn>
              </div>
            </div>
          )}

          {/* Step 2: Review & Print */}
          {step === 2 && (
            <div>
              <div style={{background:T.surface,border:`1px solid ${T.border}`,borderRadius:8,padding:'10px 14px',marginBottom:12}}>
                <div style={{fontSize:13,fontWeight:700,color:T.text1}}>{type==='scholarship'?'Scholarship':'Fee Waiver'} · ₹{fmt(Number(amount)||0)}/mo</div>
                <div style={{fontSize:12,color:T.text3,marginTop:3}}>{reason || 'No reason given'}</div>
                <div style={{fontSize:11,color:T.text4,marginTop:6}}>For {student.name} · GCC-{student.gcc_no}</div>
              </div>
              <div style={{fontSize:11,color:T.text3,marginBottom:12,lineHeight:1.5}}>
                Print the request form below to get it signed by the requesting staff and parent/guardian, then submit. The scholarship/waiver does not take effect until an admin approves it.
              </div>
              <Btn onClick={()=>printScholarshipRequestForm({ type, amount: Number(amount)||0, reason, requested_by: currentUser?.name||currentUser?.userName||'Staff', requested_at: new Date().toISOString() }, student)} style={{width:'100%',justifyContent:'center',marginBottom:10}}>🖨️ Print Request Form</Btn>
              <div style={{display:'flex',gap:8}}>
                <Btn onClick={()=>setStep(1)}>← Back</Btn>
                <Btn variant='primary' onClick={submit} disabled={submitting} style={{flex:1,justifyContent:'center'}}>{submitting?'Submitting…':'Submit Request'}</Btn>
              </div>
            </div>
          )}

          {/* Step 3: Submitted */}
          {step === 3 && (
            <div style={{textAlign:'center',padding:'8px 4px'}}>
              <div style={{fontSize:28,marginBottom:6}}>✅</div>
              <div style={{fontSize:13,fontWeight:700,color:T.text1,marginBottom:4}}>Request submitted</div>
              <div style={{fontSize:12,color:T.text3,marginBottom:14}}>Pending admin approval — you can print the request form again anytime below, or from this student's history.</div>
              {submittedRecord && (
                <Btn onClick={()=>printScholarshipRequestForm(submittedRecord, student)} style={{width:'100%',justifyContent:'center',marginBottom:10}}>🖨️ Print Request Form</Btn>
              )}
              <Btn variant='primary' onClick={resetWizard} style={{width:'100%',justifyContent:'center'}}>Done</Btn>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div style={{textAlign:'center',padding:24,color:T.text4,fontSize:12}}>Loading…</div>
      ) : records.length === 0 ? (
        <div style={{textAlign:'center',padding:24,color:T.text4,fontSize:12}}>No requests yet for this student.</div>
      ) : records.map(r => (
        <div key={r.id} style={{border:`1px solid ${T.border}`,borderLeft:`3px solid ${SW_STATUS_COLOR[r.status]}`,borderRadius:8,padding:'10px 12px',marginBottom:8}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:8}}>
            <div>
              <div style={{fontSize:12,fontWeight:700,color:T.text1}}>
                {r.type === 'scholarship' ? 'Scholarship' : 'Fee Waiver'} · ₹{fmt(r.amount)}/mo
              </div>
              <div style={{fontSize:11,color:T.text3,marginTop:2}}>{r.reason || 'No reason given'}</div>
              <div style={{fontSize:10,color:T.text4,marginTop:3}}>
                Requested by {r.requested_by || 'Unknown'} · {new Date(r.requested_at).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})}
                {r.status !== 'pending' && r.approved_by && (
                  <> · {r.status} by {r.approved_by}{r.approved_at ? ' · ' + new Date(r.approved_at).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : ''}</>
                )}
              </div>
              {r.status === 'rejected' && r.rejection_reason && (
                <div style={{fontSize:10,color:T.red,marginTop:3}}>Reason: {r.rejection_reason}</div>
              )}
            </div>
            <span style={{fontSize:10,fontWeight:700,padding:'2px 9px',borderRadius:99,background:`${SW_STATUS_COLOR[r.status]}20`,color:SW_STATUS_COLOR[r.status],textTransform:'uppercase',flexShrink:0}}>{r.status}</span>
          </div>
          <SWStatusTracker status={r.status}/>
          <div style={{display:'flex',gap:6,marginTop:8,flexWrap:'wrap'}}>
            <button onClick={()=>printScholarshipRequestForm(r, student)} style={{fontSize:11,fontWeight:600,padding:'5px 10px',borderRadius:6,border:`1px solid ${T.border2}`,background:T.surface,color:T.text2,cursor:'pointer'}}>🖨️ Request Form</button>
            {r.status === 'approved' && (
              <button onClick={()=>printScholarshipApprovalCertificate(r, student)} style={{fontSize:11,fontWeight:600,padding:'5px 10px',borderRadius:6,border:`1px solid ${T.greenBorder}`,background:T.greenLight,color:T.green,cursor:'pointer'}}>🖨️ Approval Certificate</button>
            )}
            {isAdmin && r.status === 'pending' && (
              <>
                <button onClick={()=>setPinFor({record:r,approve:true})} style={{fontSize:11,fontWeight:700,padding:'5px 10px',borderRadius:6,border:'1px solid #86efac',background:'#f0fdf4',color:'#16a34a',cursor:'pointer'}}>✓ Approve</button>
                <button onClick={async()=>{
                  const reason = await askInput('Reason for rejecting (optional):',{placeholder:'Type a reason, or leave blank',confirmLabel:'Continue'})
                  if (reason === null) return
                  setPinFor({record:r,approve:false,rejectionReason:reason})
                }} style={{fontSize:11,fontWeight:700,padding:'5px 10px',borderRadius:6,border:'1px solid #fca5a5',background:'#fef2f2',color:'#dc2626',cursor:'pointer'}}>✕ Reject</button>
              </>
            )}
          </div>
        </div>
      ))}

      {pinFor && (
        <SWPinDialog
          title={pinFor.approve ? '🔒 Authorize Scholarship / Waiver' : '🔒 Confirm Rejection'}
          sub={pinFor.approve
            ? `Enter the admin PIN to approve ₹${fmt(pinFor.record.amount)}/mo ${pinFor.record.type} for ${student.name}. This will apply immediately.`
            : `Enter the admin PIN to confirm rejecting this request.`}
          onCancel={()=>setPinFor(null)}
          onConfirm={()=>{ decide(pinFor.record, pinFor.approve, pinFor.rejectionReason); setPinFor(null) }}
        />
      )}
    </div>
  )
}

// Module-wide record book — every scholarship/waiver request across every
// student, filterable by status. This is the "book" half of the request.
function ScholarshipWaiverBook({ isAdmin, currentUser, showToast, students }) {
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('pending')
  const [typeFilter, setTypeFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [pinFor, setPinFor] = useState(null)
  const [batchOpenIds, setBatchOpenIds] = useState(new Set())
  const toggleBatchOpen = (batchId) => setBatchOpenIds(prev => { const n = new Set(prev); n.has(batchId) ? n.delete(batchId) : n.add(batchId); return n })

  const load = () => {
    setLoading(true)
    supabase.from('scholarship_waiver_records').select('*').order('requested_at', { ascending: false }).limit(1000)
      .then(({ data, error }) => { if (!error) setRecords(data || []); setLoading(false) })
  }
  useEffect(() => { load() }, [])

  const decide = async (record, approve, rejectionReason) => {
    try {
      await decideScholarshipWaiverRequest({ record, approve, decidedBy: currentUser?.name || currentUser?.userName || 'Admin', rejectionReason })
      showToast(approve ? 'Approved and applied' : 'Rejected', approve ? T.green : T.amber)
      load()
    } catch (err) { showToast('Failed: ' + err.message, T.red) }
  }

  const decideBatch = async (batchId, batchRecords, approve, rejectionReason) => {
    try {
      await decideBulkScholarshipWaiverRequest({ batchId, records: batchRecords, approve, decidedBy: currentUser?.name || currentUser?.userName || 'Admin', rejectionReason })
      showToast(approve ? `Approved and applied to ${batchRecords.length} students` : `Rejected (${batchRecords.length} students)`, approve ? T.green : T.amber)
      load()
    } catch (err) { showToast('Failed: ' + err.message, T.red) }
  }

  const filtered = records.filter(r => {
    if (statusFilter !== 'All' && r.status !== statusFilter) return false
    if (typeFilter !== 'All' && r.type !== typeFilter) return false
    if (search) {
      const q = search.toLowerCase()
      if (!`${r.gcc_no} ${r.requested_by || ''} ${r.reason || ''}`.toLowerCase().includes(q)) return false
    }
    return true
  })

  // Group into standalone (single-request) rows and batches (batch_id set,
  // 2+ students requested together) — batches render as one collapsible
  // card with a single approve/reject that decides every row in it at once.
  const batches = {}
  const standalone = []
  filtered.forEach(r => {
    if (r.batch_id) { (batches[r.batch_id] = batches[r.batch_id] || []).push(r) }
    else standalone.push(r)
  })
  const batchEntries = Object.entries(batches)

  const pendingCount = records.filter(r => r.status === 'pending').length

  return (
    <div style={{padding:'0 4px'}}>
      <div style={{display:'flex',flexWrap:'wrap',gap:10,marginBottom:16,alignItems:'flex-end'}}>
        <div>
          <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:4}}>Status</div>
          <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} style={{padding:'8px 12px',borderRadius:8,border:`1px solid ${T.border2}`,fontSize:13}}>
            <option value="pending">Pending{pendingCount?` (${pendingCount})`:''}</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="All">All</option>
          </select>
        </div>
        <div>
          <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:4}}>Type</div>
          <select value={typeFilter} onChange={e=>setTypeFilter(e.target.value)} style={{padding:'8px 12px',borderRadius:8,border:`1px solid ${T.border2}`,fontSize:13}}>
            <option value="All">All types</option>
            <option value="scholarship">Scholarship</option>
            <option value="waiver">Fee Waiver</option>
          </select>
        </div>
        <div style={{flex:1,minWidth:180}}>
          <div style={{fontSize:11,fontWeight:600,color:T.text3,marginBottom:4}}>Search</div>
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="GCC, staff, reason…" style={{width:'100%',padding:'8px 12px',borderRadius:8,border:`1px solid ${T.border2}`,fontSize:13,boxSizing:'border-box'}}/>
        </div>
      </div>

      <div style={{fontSize:12,color:T.text4,marginBottom:10}}>{filtered.length} of {records.length} requests</div>

      {loading ? (
        <div style={{textAlign:'center',padding:48,color:T.text4}}>Loading…</div>
      ) : filtered.length === 0 ? (
        <div style={{textAlign:'center',padding:48,color:T.text4,fontSize:13}}>No requests match these filters.</div>
      ) : (
        <div style={{display:'flex',flexDirection:'column',gap:8}}>
          {batchEntries.map(([batchId, batchRecords]) => {
            const first = batchRecords[0]
            const status = first.status // all rows in a batch share status — decided together
            const [batchOpen, setBatchOpen] = [batchOpenIds.has(batchId), null]
            return (
              <div key={batchId} style={{background:T.surface,border:`1px solid ${T.border}`,borderLeft:`4px solid ${SW_STATUS_COLOR[status]}`,borderRadius:10,padding:'12px 16px'}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,flexWrap:'wrap'}}>
                  <div style={{cursor:'pointer'}} onClick={()=>toggleBatchOpen(batchId)}>
                    <div style={{fontSize:13,fontWeight:700,color:T.text1}}>
                      📦 Batch of {batchRecords.length} · {first.type === 'scholarship' ? 'Scholarship' : 'Fee Waiver'} · ₹{fmt(first.amount)}/mo each
                    </div>
                    <div style={{fontSize:12,color:T.text3,marginTop:3}}>{first.reason || 'No reason given'}</div>
                    <div style={{fontSize:11,color:T.text4,marginTop:4}}>
                      Requested by {first.requested_by || 'Unknown'} · {new Date(first.requested_at).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})}
                      {status !== 'pending' && first.approved_by && (
                        <> · {status} by {first.approved_by}{first.approved_at ? ' · ' + new Date(first.approved_at).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : ''}</>
                      )}
                      {' · '}<span style={{textDecoration:'underline'}}>{batchOpen?'hide':'show'} students</span>
                    </div>
                  </div>
                  <div style={{display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
                    <span style={{fontSize:10,fontWeight:700,padding:'2px 9px',borderRadius:99,background:`${SW_STATUS_COLOR[status]}20`,color:SW_STATUS_COLOR[status],textTransform:'uppercase'}}>{status}</span>
                    {isAdmin && status === 'pending' && (
                      <>
                        <button onClick={()=>setPinFor({batchId,batchRecords,approve:true})} style={{fontSize:11,fontWeight:700,padding:'5px 10px',borderRadius:6,border:'1px solid #86efac',background:'#f0fdf4',color:'#16a34a',cursor:'pointer'}}>✓ Approve all</button>
                        <button onClick={async()=>{
                          const reason = await askInput('Reason for rejecting the whole batch (optional):',{placeholder:'Type a reason, or leave blank',confirmLabel:'Continue'})
                          if (reason === null) return
                          setPinFor({batchId,batchRecords,approve:false,rejectionReason:reason})
                        }} style={{fontSize:11,fontWeight:700,padding:'5px 10px',borderRadius:6,border:'1px solid #fca5a5',background:'#fef2f2',color:'#dc2626',cursor:'pointer'}}>✕ Reject all</button>
                      </>
                    )}
                  </div>
                </div>
                {batchOpen && (
                  <div style={{marginTop:10,paddingTop:10,borderTop:`1px dashed ${T.border}`,display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:'4px 12px'}}>
                    {batchRecords.map(r=>(
                      <div key={r.id} style={{fontSize:11.5,color:T.text2}}>GCC-{r.gcc_no}</div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
          {standalone.map(r => {
            const stu = students?.find(s => s.id === r.student_id)
            return (
            <div key={r.id} style={{background:T.surface,border:`1px solid ${T.border}`,borderLeft:`4px solid ${SW_STATUS_COLOR[r.status]}`,borderRadius:10,padding:'12px 16px'}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,flexWrap:'wrap'}}>
                <div>
                  <div style={{fontSize:13,fontWeight:700,color:T.text1}}>
                    GCC-{r.gcc_no} · {r.type === 'scholarship' ? 'Scholarship' : 'Fee Waiver'} · ₹{fmt(r.amount)}/mo
                  </div>
                  <div style={{fontSize:12,color:T.text3,marginTop:3}}>{r.reason || 'No reason given'}</div>
                  <div style={{fontSize:11,color:T.text4,marginTop:4}}>
                    Requested by {r.requested_by || 'Unknown'} · {new Date(r.requested_at).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})}
                    {r.status !== 'pending' && r.approved_by && (
                      <> · {r.status} by {r.approved_by}{r.approved_at ? ' · ' + new Date(r.approved_at).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : ''}</>
                    )}
                  </div>
                  {r.status === 'rejected' && r.rejection_reason && (
                    <div style={{fontSize:11,color:T.red,marginTop:3}}>Reason: {r.rejection_reason}</div>
                  )}
                </div>
                <div style={{display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
                  <span style={{fontSize:10,fontWeight:700,padding:'2px 9px',borderRadius:99,background:`${SW_STATUS_COLOR[r.status]}20`,color:SW_STATUS_COLOR[r.status],textTransform:'uppercase'}}>{r.status}</span>
                  {isAdmin && r.status === 'pending' && (
                    <>
                      <button onClick={()=>setPinFor({record:r,approve:true})} style={{fontSize:11,fontWeight:700,padding:'5px 10px',borderRadius:6,border:'1px solid #86efac',background:'#f0fdf4',color:'#16a34a',cursor:'pointer'}}>✓ Approve</button>
                      <button onClick={async()=>{
                        const reason = await askInput('Reason for rejecting (optional):',{placeholder:'Type a reason, or leave blank',confirmLabel:'Continue'})
                        if (reason === null) return
                        setPinFor({record:r,approve:false,rejectionReason:reason})
                      }} style={{fontSize:11,fontWeight:700,padding:'5px 10px',borderRadius:6,border:'1px solid #fca5a5',background:'#fef2f2',color:'#dc2626',cursor:'pointer'}}>✕ Reject</button>
                    </>
                  )}
                </div>
              </div>
              <SWStatusTracker status={r.status}/>
              {stu && (
                <div style={{display:'flex',gap:6,marginTop:8,flexWrap:'wrap'}}>
                  <button onClick={()=>printScholarshipRequestForm(r, stu)} style={{fontSize:11,fontWeight:600,padding:'5px 10px',borderRadius:6,border:`1px solid ${T.border2}`,background:T.surface2,color:T.text2,cursor:'pointer'}}>🖨️ Request Form</button>
                  {r.status === 'approved' && (
                    <button onClick={()=>printScholarshipApprovalCertificate(r, stu)} style={{fontSize:11,fontWeight:600,padding:'5px 10px',borderRadius:6,border:`1px solid ${T.greenBorder}`,background:T.greenLight,color:T.green,cursor:'pointer'}}>🖨️ Approval Certificate</button>
                  )}
                </div>
              )}
            </div>
          )})}
        </div>
      )}

      {pinFor && (
        <SWPinDialog
          title={pinFor.approve ? '🔒 Authorize Scholarship / Waiver' : '🔒 Confirm Rejection'}
          sub={pinFor.batchId
            ? (pinFor.approve
                ? `Enter the admin PIN to approve ₹${fmt(pinFor.batchRecords[0].amount)}/mo ${pinFor.batchRecords[0].type} for all ${pinFor.batchRecords.length} students in this batch. This will apply immediately.`
                : `Enter the admin PIN to confirm rejecting this batch of ${pinFor.batchRecords.length} students.`)
            : (pinFor.approve
                ? `Enter the admin PIN to approve ₹${fmt(pinFor.record.amount)}/mo ${pinFor.record.type} for GCC-${pinFor.record.gcc_no}. This will apply immediately.`
                : `Enter the admin PIN to confirm rejecting this request.`)}
          onCancel={()=>setPinFor(null)}
          onConfirm={()=>{
            if (pinFor.batchId) decideBatch(pinFor.batchId, pinFor.batchRecords, pinFor.approve, pinFor.rejectionReason)
            else decide(pinFor.record, pinFor.approve, pinFor.rejectionReason)
            setPinFor(null)
          }}
        />
      )}
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════
//  COURSE DATABASE — course-wise student register
//  Sainik → Navodaya → Foundation → Combined Course, each broken down by
//  batch, with a course summary, house / hostel / gender mix, attendance,
//  latest score and fee dues per student, and a printable register.
//
//  Course comes from students.course. Many older rows have it blank, so it
//  falls back to the batch name (Achiever/Leader/Champion → Sainik,
//  Lakshya/Umeed → Navodaya, Udaan/Pragati → Foundation). Anything still
//  unknown is listed under "Unassigned" so nobody silently disappears.
// ═══════════════════════════════════════════════════════════════════════════
const CDB_COURSES = [
  { key:'Sainik',          exam:'AISSEE', batches:['Achiever','Leader','Champion'],            accent:'#1F6F4A', tint:'#E8F5EE' },
  { key:'Navodaya',        exam:'JNVST',  batches:['Lakshya','Lakshya A','Lakshya B','Umeed'], accent:'#1E3A6E', tint:'#E9EEF8' },
  { key:'Foundation',      exam:'School foundation', batches:['Udaan','Pragati'],                accent:'#6D28D9', tint:'#F3EEFF' },
  { key:'Combined Course', exam:'AISSEE + JNVST', batches:[],                                  accent:'#A7771F', tint:'#FBF3E0' },
  { key:'Unassigned',      exam:'Course not set',  batches:[],                                 accent:'#64748B', tint:'#F1F5F9' },
]
// Course / batch come from courseMap.js — the same rule Attendance's roll
// call uses, so a student is in the same class in both modules.
const cdbCourseOf = courseOf
const cdbBatchOf = batchOf
// One spelling for gender, whatever was saved ('Male', 'MALE', 'boy', 'F' …).
const cdbGender = s => {
  const g = String(s?.gender || '').trim().toLowerCase()
  if (['male', 'm', 'boy'].includes(g)) return 'Boy'
  if (['female', 'f', 'girl'].includes(g)) return 'Girl'
  return g ? s.gender : ''
}
const cdbEsc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]))
const cdbInr = n => '₹' + Number(n || 0).toLocaleString('en-IN')

function CourseDatabase({ students, attData, examData, feeData, can, isMobile, onOpenDetail, onOpenFee, onEdit, showToast, onNavigate }) {
  // ATTENDANCE LINK: open Attendance on this course/batch (roll call) or on one student's 360.
  const openAttendance = (payload) => { handoffToAttendance(payload); if (typeof onNavigate === 'function') onNavigate('attendance'); else showToast?.('Open Attendance from the sidebar', T.amber) }
  const [course, setCourse] = useState(() => { try { return localStorage.getItem('gnsi_cdb_course') || 'Sainik' } catch { return 'Sainik' } })
  const [batch, setBatch] = useState('All')
  const [q, setQ] = useState('')
  const [hostelF, setHostelF] = useState('All')
  const [genderF, setGenderF] = useState('All')
  const [houseF, setHouseF] = useState('All')
  const [sessionF, setSessionF] = useState('All')
  const [duesOnly, setDuesOnly] = useState(false)
  const [groupBy, setGroupBy] = useState('batch')   // batch | house | none
  const [sortBy, setSortBy] = useState('gcc')       // gcc | name | att | score | dues
  const [includePast, setIncludePast] = useState(false)
  const [pastRows, setPastRows] = useState(null)

  useEffect(() => { try { localStorage.setItem('gnsi_cdb_course', course) } catch { /* ignore */ } ; setBatch('All'); setHouseF('All') }, [course])

  // Past students (Dropout / Withdrawn / Passed Out / Inactive) load only on request.
  useEffect(() => {
    if (!includePast || pastRows) return
    getAllStudents('*').then(all => setPastRows((all || []).filter(s => !s.deleted_at && s.status && s.status !== 'Active')))
      .catch(e => { showToast?.('Could not load past students: ' + e.message, T.red); setIncludePast(false) })
  }, [includePast, pastRows])

  const roster = useMemo(() => {
    const base = (students || []).filter(s => !s.deleted_at)
    return includePast && pastRows ? [...base, ...pastRows.filter(p => !base.some(b => b.id === p.id))] : base
  }, [students, includePast, pastRows])

  const byCourse = useMemo(() => {
    const m = {}
    CDB_COURSES.forEach(c => { m[c.key] = [] })
    roster.forEach(s => { m[cdbCourseOf(s)].push(s) })
    return m
  }, [roster])

  const stats = list => {
    const active = list.filter(s => (s.status || 'Active') === 'Active')
    const att = active.map(s => attData?.[s.id]).filter(v => v != null)
    const scores = active.map(s => examData?.[s.id]?.[0]?.total).filter(v => v != null)
    const dues = active.map(s => Number(feeData?.[s.id]?.dues || 0))
    return {
      total: list.length, active: active.length,
      boys: active.filter(s => s.gender === 'Male').length,
      girls: active.filter(s => s.gender === 'Female').length,
      boarders: active.filter(s => s.hostel_type === 'Boarder').length,
      dayBoarders: active.filter(s => s.hostel_type === 'Day Boarder').length,
      day: active.filter(s => (s.hostel_type || 'Day Scholar') === 'Day Scholar').length,
      att: att.length ? att.reduce((a, b) => a + b, 0) / att.length : null,
      score: scores.length ? scores.reduce((a, b) => a + Number(b || 0), 0) / scores.length : null,
      duesCount: dues.filter(d => d > 0).length,
      duesSum: dues.reduce((a, b) => a + b, 0),
    }
  }

  const meta = CDB_COURSES.find(c => c.key === course) || CDB_COURSES[0]
  const courseList = byCourse[course] || []
  const cs = stats(courseList)

  // Batches present in this course: the known order first, then anything else found.
  const batchCounts = useMemo(() => {
    const m = {}
    courseList.forEach(s => { const b = cdbBatchOf(s); m[b] = (m[b] || 0) + 1 })
    const known = meta.batches.filter(b => m[b])
    const other = Object.keys(m).filter(b => !meta.batches.includes(b)).sort()
    return [...known, ...other].map(b => ({ b, n: m[b] }))
  }, [courseList, meta])

  const houses = useMemo(() => [...new Set(courseList.map(s => s.house).filter(Boolean))].sort(), [courseList])
  const sessions = useMemo(() => [...new Set(roster.map(s => s.session).filter(Boolean))].sort().reverse(), [roster])

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    const list = courseList.filter(s => {
      if (batch !== 'All' && cdbBatchOf(s) !== batch) return false
      if (hostelF !== 'All' && (s.hostel_type || 'Day Scholar') !== hostelF) return false
      if (genderF !== 'All' && s.gender !== genderF) return false
      if (houseF !== 'All' && s.house !== houseF) return false
      if (sessionF !== 'All' && !sameSession(s.session, sessionF)) return false
      if (duesOnly && !(Number(feeData?.[s.id]?.dues || 0) > 0)) return false
      if (t && ![s.name, s.gcc_no, s.father_name, s.mother_name, s.phone, s.house, s.batch].some(v => String(v ?? '').toLowerCase().includes(t))) return false
      return true
    })
    const key = {
      gcc:   s => Number(s.gcc_no) || 0,
      name:  s => String(s.name || '').toLowerCase(),
      att:   s => -(attData?.[s.id] ?? -1),
      score: s => -(examData?.[s.id]?.[0]?.total ?? -1),
      dues:  s => -Number(feeData?.[s.id]?.dues || 0),
    }[sortBy]
    return [...list].sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0 })
  }, [courseList, batch, hostelF, genderF, houseF, sessionF, duesOnly, q, sortBy, attData, examData, feeData])

  const groups = useMemo(() => {
    if (groupBy === 'none') return [{ title: null, list: rows }]
    const keyOf = groupBy === 'house' ? (s => s.house || 'No house') : cdbBatchOf
    const order = groupBy === 'batch' ? batchCounts.map(x => x.b) : [...new Set(rows.map(keyOf))].sort()
    return order.map(k => ({ title: k, list: rows.filter(s => keyOf(s) === k) })).filter(g => g.list.length)
  }, [rows, groupBy, batchCounts])

  const filtersOn = batch !== 'All' || hostelF !== 'All' || genderF !== 'All' || houseF !== 'All' || sessionF !== 'All' || duesOnly || q
  const clearFilters = () => { setBatch('All'); setHostelF('All'); setGenderF('All'); setHouseF('All'); setSessionF('All'); setDuesOnly(false); setQ('') }

  const exportCSV = () => {
    const out = rows.map((s, i) => ({
      'Sl': i + 1, 'GCC No.': s.gcc_no ?? '', 'Name': s.name || '', 'Course': course, 'Batch': cdbBatchOf(s),
      'Session': s.session || '', 'Gender': s.gender || '', 'DOB': s.dob || '', 'House': s.house || '', 'Hostel': s.hostel_type || '',
      ...(can?.viewPII ? { 'Father': s.father_name || '', 'Mother': s.mother_name || '', 'Phone': s.phone || '' } : {}),
      'Admission Date': s.admission_date || '', 'Status': s.status || 'Active',
      'Attendance %': attData?.[s.id] != null ? attData[s.id].toFixed(1) : '',
      'Latest Score': examData?.[s.id]?.[0]?.total ?? '', 'Fee Dues': feeData?.[s.id]?.dues ?? '',
    }))
    if (!out.length) { showToast?.('Nothing to export', T.amber); return }
    downloadCSV(out, `${course.replace(/\s+/g,'_').toLowerCase()}_${batch === 'All' ? 'all' : batch.replace(/\s+/g,'_').toLowerCase()}_${new Date().toISOString().slice(0,10)}.csv`)
    showToast?.(`${out.length} students exported`, T.green)
  }

  const printRegister = () => {
    const w = window.open('', '_blank', 'width=1100,height=800')
    if (!w) { showToast?.('Allow pop-ups to print the register', T.amber); return }
    const pii = !!can?.viewPII
    const today = new Date().toLocaleDateString('en-IN', { day:'2-digit', month:'long', year:'numeric' })
    const head = `<tr><th>#</th><th>GCC</th><th>Name</th><th>Gender</th>${pii ? '<th>Father</th><th>Phone</th>' : ''}<th>House</th><th>Hostel</th><th>Adm. date</th><th>Att.</th><th>Dues</th><th>Status</th></tr>`
    const body = groups.map(g => `
      ${g.title ? `<div class="grp">${cdbEsc(g.title)} <span>${g.list.length} student${g.list.length > 1 ? 's' : ''}</span></div>` : ''}
      <table><thead>${head}</thead><tbody>${g.list.map((s, i) => `<tr>
        <td class="c">${i + 1}</td><td class="c b">${cdbEsc(s.gcc_no)}</td><td class="b">${cdbEsc(s.name)}</td><td class="c">${cdbEsc(s.gender === 'Male' ? 'M' : s.gender === 'Female' ? 'F' : s.gender || '')}</td>
        ${pii ? `<td>${cdbEsc(s.father_name)}</td><td>${cdbEsc(s.phone)}</td>` : ''}
        <td>${cdbEsc(s.house)}</td><td>${cdbEsc(s.hostel_type)}</td><td class="c">${cdbEsc(s.admission_date || '')}</td>
        <td class="r">${attData?.[s.id] != null ? attData[s.id].toFixed(0) + '%' : '—'}</td>
        <td class="r">${Number(feeData?.[s.id]?.dues || 0) > 0 ? cdbInr(feeData[s.id].dues) : '—'}</td>
        <td class="c">${cdbEsc(s.status || 'Active')}</td></tr>`).join('')}</tbody></table>`).join('')
    w.document.write(rebrandReport(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${cdbEsc(course)} register</title><style>
      @page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font-family:'Segoe UI',Arial,sans-serif;color:#0f172a;margin:0;padding:18px;font-size:11px}
      .lh{display:flex;align-items:center;gap:14px;border-bottom:3px double #132a4f;padding-bottom:10px;margin-bottom:12px}
      .crest{width:52px;height:52px;border-radius:50%;background:#132a4f;color:#e9d9b0;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;border:2px solid #b8923a}
      .t1{font-size:19px;font-weight:800;color:#132a4f;font-family:Georgia,serif}.t2{font-size:10px;color:#b8923a;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
      .ttl{margin-left:auto;text-align:right}.ttl b{display:inline-block;background:#132a4f;color:#fff;padding:4px 12px;border-radius:4px;font-size:12px}
      .sum{display:flex;gap:8px;margin:0 0 12px;flex-wrap:wrap}.sum div{border:1px solid #e2e8f0;border-top:3px solid #b8923a;border-radius:6px;padding:6px 10px;min-width:110px}.sum small{display:block;font-size:9px;color:#64748b;text-transform:uppercase;font-weight:700}.sum strong{font-size:15px;color:#132a4f}
      .grp{margin:14px 0 5px;font-weight:800;color:#132a4f;font-size:13px;border-left:4px solid #b8923a;padding-left:8px}.grp span{font-weight:600;color:#64748b;font-size:11px;margin-left:6px}
      table{width:100%;border-collapse:collapse}th{background:#132a4f;color:#fff;padding:6px 6px;font-size:10px;text-align:left}td{padding:5px 6px;border-bottom:1px solid #e2e8f0}tr:nth-child(even) td{background:#f8fafc}
      .c{text-align:center}.r{text-align:right}.b{font-weight:700}.ft{margin-top:26px;display:flex;justify-content:space-between;font-size:10px;color:#64748b}.sig{border-top:1px solid #132a4f;width:180px;text-align:center;padding-top:4px;color:#132a4f;font-weight:700}
      @media print{tr{page-break-inside:avoid}}</style></head><body>
      <div class="lh"><div class="crest">GNSI</div><div><div class="t1">Guidance Navodaya &amp; Sainik Institute</div><div class="t2">Khangabok, Thoubal · Manipur</div></div>
      <div class="ttl"><b>${cdbEsc(course)} — Student Register</b><div style="margin-top:4px;color:#64748b">${cdbEsc(meta.exam)}${batch !== 'All' ? ' · ' + cdbEsc(batch) : ''}${sessionF !== 'All' ? ' · Session ' + cdbEsc(sessionF) : ''} · ${today}</div></div></div>
      <div class="sum"><div><small>Students</small><strong>${rows.length}</strong></div><div><small>Boys / Girls</small><strong>${rows.filter(s => s.gender === 'Male').length} / ${rows.filter(s => s.gender === 'Female').length}</strong></div>
      <div><small>Boarders</small><strong>${rows.filter(s => s.hostel_type === 'Boarder').length}</strong></div><div><small>Day scholars</small><strong>${rows.filter(s => (s.hostel_type || 'Day Scholar') === 'Day Scholar').length}</strong></div>
      <div><small>With fee dues</small><strong>${rows.filter(s => Number(feeData?.[s.id]?.dues || 0) > 0).length}</strong></div></div>
      ${body}
      <div class="ft"><span>Generated from GNSI Portal · ${today}</span><span class="sig">Principal</span></div>
      <script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`, { title: `${course} — Student Register`, drop: [".lh"] }))
    w.document.close()
  }

  const Stat = ({ label, value, sub, tone }) => (
    <div className="cdb-stat">
      <div style={{ fontSize:10, fontWeight:700, letterSpacing:'.12em', textTransform:'uppercase', color:'rgba(255,255,255,.58)', whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{label}</div>
      <div style={{ fontFamily:T.serif, fontSize: isMobile ? 21 : 25, fontWeight:600, color: tone || '#fff', marginTop:5, lineHeight:1, fontVariantNumeric:'tabular-nums' }}>{value}</div>
      {sub && <div style={{ fontSize:11, color:'rgba(255,255,255,.52)', marginTop:4, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{sub}</div>}
    </div>
  )
  const Mix = ({ items }) => {
    const total = items.reduce((a, b) => a + b.n, 0) || 1
    return (
      <div>
        <div style={{ display:'flex', height:8, borderRadius:99, overflow:'hidden', background:T.surface2 }}>
          {items.filter(i => i.n).map(i => <div key={i.l} title={`${i.l}: ${i.n}`} style={{ width:`${i.n / total * 100}%`, background:i.c }} />)}
        </div>
        <div style={{ display:'flex', gap:12, flexWrap:'wrap', marginTop:8 }}>
          {items.map(i => (
            <span key={i.l} style={{ fontSize:12, color:T.text3, display:'inline-flex', alignItems:'center', gap:6 }}>
              <span style={{ width:8, height:8, borderRadius:3, background:i.c }} />{i.l} <strong style={{ color:T.text1 }}>{i.n}</strong>
            </span>
          ))}
        </div>
      </div>
    )
  }
  const sel = { boxSizing:'border-box', padding:'8px 10px', borderRadius:10, border:`1px solid ${T.border2}`, fontSize:12.5, height:36, fontFamily:'inherit', background:T.surface, color:T.text1 }
  const houseMix = houses.map((h, i) => ({ l:h, n: courseList.filter(s => s.house === h && (s.status || 'Active') === 'Active').length, c: ['#132a4f','#b8923a','#1F6F4A','#6D28D9','#0284C7','#E11D48','#0D9488','#EA580C','#64748B','#A7771F'][i % 10] }))

  // Grouped by batch, every row's batch is the group heading: no column for it.
  const showBatchCol = groupBy !== 'batch'
  const AttBar = ({ v }) => v == null ? <span style={{ color:T.text4 }}>—</span> : (
    <div style={{ display:'flex', alignItems:'center', gap:7, minWidth:92 }}>
      <div style={{ flex:1, height:6, borderRadius:99, background:T.surface2, overflow:'hidden' }}>
        <div style={{ width:`${Math.min(100, v)}%`, height:'100%', background: v >= 85 ? T.green : v >= 75 ? T.amber : T.red }} />
      </div>
      <span style={{ fontSize:12, fontWeight:700, color: v >= 75 ? T.text1 : T.red, fontVariantNumeric:'tabular-nums' }}>{v.toFixed(0)}%</span>
    </div>
  )

  return (
    <div className="cdb">
      <style>{`
        .cdb-courses{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;margin-bottom:16px}
        .cdb-course{position:relative;text-align:left;border-radius:18px;padding:16px 16px 14px;cursor:pointer;background:var(--surface);border:1px solid var(--border);box-shadow:var(--shadow);transition:transform .15s,box-shadow .15s,border-color .15s;font-family:inherit;overflow:hidden}
        .cdb-course:hover{transform:translateY(-2px);box-shadow:var(--shadow2)}
        .cdb-course.on{border-color:${T.gold};box-shadow:0 0 0 2px ${T.goldBorder},0 16px 32px -18px rgba(19,42,79,.45)}
        .cdb-hero{position:relative;overflow:hidden;border-radius:20px;color:#fff;padding:20px 22px;margin-bottom:16px;background:radial-gradient(90% 140% at 100% 0%,rgba(184,146,58,.26) 0%,transparent 55%),linear-gradient(135deg,#0e203f 0%,${T.navy} 45%,${T.navy2} 100%);box-shadow:0 24px 48px -26px rgba(19,42,79,.6)}
        .cdb-hero::after{content:'';position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,transparent,${T.gold},transparent)}
        .cdb-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin-top:16px}
        .cdb-stat{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:11px 13px;min-width:0}
        .cdb-pills{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px}
        .cdb-pills::-webkit-scrollbar{display:none}
        .cdb-pill{display:inline-flex;align-items:center;gap:7px;padding:8px 14px;border-radius:99px;border:1px solid var(--border2);background:var(--surface);color:var(--text2);font-weight:600;font-size:13px;line-height:1;cursor:pointer;white-space:nowrap;font-family:inherit}
        .cdb-pill.on{background:linear-gradient(180deg,${T.navy2},${T.navy});color:#fff;border-color:${T.navy}}
        .cdb-pill .n{font-size:11px;padding:2px 7px;border-radius:99px;background:var(--surface2);color:var(--text3)}
        .cdb-pill.on .n{background:rgba(255,255,255,.16);color:${T.goldBorder}}
        .cdb-table{width:100%;border-collapse:separate;border-spacing:0}
        .cdb-table th{position:sticky;top:0;z-index:1;background:var(--surface2);text-align:left;font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--text3);padding:10px 12px;border-bottom:1px solid var(--border);white-space:nowrap}
        .cdb-table td{padding:9px 10px;border-bottom:1px solid var(--border);font-size:13px;color:var(--text2);vertical-align:middle}
        .cdb-table th{padding:10px 10px}
        .cdb-table th:first-child,.cdb-table td:first-child{padding-left:16px}
        .cdb-table th:last-child,.cdb-table td:last-child{padding-right:16px}
        .cdb-name{font-weight:700;color:var(--text1);font-size:13px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .cdb-clip{max-width:190px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .cdb-table tbody tr{cursor:pointer;transition:background .12s}
        .cdb-table tbody tr:hover td{background:var(--surface-hover)}
        .cdb-grp{display:flex;align-items:center;gap:10px;padding:12px 16px;background:${T.goldLight};border-top:1px solid ${T.goldBorder};border-bottom:1px solid ${T.goldBorder};font-family:${T.serif};font-weight:600;color:${T.navy};font-size:15px}
        .cdb-act{border:1px solid var(--border2);background:var(--surface);border-radius:8px;padding:5px 9px;font-size:11.5px;font-weight:700;cursor:pointer;color:var(--text2);font-family:inherit}
        .cdb-act:hover{border-color:${T.gold};color:${T.navy}}
        @media (max-width:640px){.cdb-courses{grid-template-columns:1fr 1fr;gap:10px}.cdb-course{padding:13px 12px 11px}.cdb-stats{grid-template-columns:1fr 1fr}}
      `}</style>

      {/* ── Course cards ── */}
      <div className="cdb-courses">
        {CDB_COURSES.filter(c => c.key !== 'Unassigned' || byCourse.Unassigned.length).map(c => {
          const list = byCourse[c.key] || [], st = stats(list), on = course === c.key
          return (
            <button key={c.key} className={'cdb-course' + (on ? ' on' : '')} onClick={() => setCourse(c.key)}>
              <div style={{ position:'absolute', left:0, top:0, bottom:0, width:4, background:c.accent }} />
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:8 }}>
                <span style={{ fontSize:10, fontWeight:800, letterSpacing:'.14em', textTransform:'uppercase', color:c.accent, background:c.tint, padding:'3px 8px', borderRadius:99 }}>{c.exam}</span>
                {on && <span style={{ fontSize:11, color:T.gold, fontWeight:800 }}>● Viewing</span>}
              </div>
              <div style={{ fontFamily:T.serif, fontSize:19, fontWeight:600, color:T.text1, marginTop:10 }}>{c.key}</div>
              <div style={{ display:'flex', alignItems:'baseline', gap:6, marginTop:4 }}>
                <span style={{ fontFamily:T.serif, fontSize:30, fontWeight:600, color:T.navy, lineHeight:1, fontVariantNumeric:'tabular-nums' }}>{st.active}</span>
                <span style={{ fontSize:12, color:T.text3 }}>active{st.total > st.active ? ` · ${st.total - st.active} past` : ''}</span>
              </div>
              <div style={{ display:'flex', gap:10, marginTop:10, fontSize:11.5, color:T.text3, flexWrap:'wrap' }}>
                <span>🏠 {st.boarders}</span><span>🏫 {st.day + st.dayBoarders}</span>
                <span>♂ {st.boys} · ♀ {st.girls}</span>
                {st.duesCount > 0 && <span style={{ color:T.red, fontWeight:700 }}>{st.duesCount} dues</span>}
              </div>
            </button>
          )
        })}
      </div>

      {/* ── Course summary ── */}
      <section className="cdb-hero">
        <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12, flexWrap:'wrap', position:'relative' }}>
          <div style={{ minWidth:0 }}>
            <div style={{ fontSize:10.5, fontWeight:700, letterSpacing:'.18em', textTransform:'uppercase', color:T.goldBorder }}>{meta.exam} · Course database</div>
            <h2 style={{ margin:'6px 0 0', fontFamily:T.serif, fontSize: isMobile ? 24 : 30, fontWeight:600, lineHeight:1.1, color:'#fff' }}>{course}</h2>
            <div style={{ fontSize:13, color:'rgba(255,255,255,.65)', marginTop:6 }}>
              {batchCounts.length} batch{batchCounts.length === 1 ? '' : 'es'}{houses.length ? ` · ${houses.length} house${houses.length === 1 ? '' : 's'}` : ''}{sessions.length ? ` · sessions ${sessions.slice(0, 3).join(', ')}` : ''}
            </div>
          </div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
            {course !== 'Unassigned' && <button className="st-hbtn ghost" onClick={() => openAttendance({ page:'mark', course, subtype: batch !== 'All' ? batch : '' })}><SIcon.check size={15}/> Mark attendance{batch !== 'All' ? ` · ${batch}` : ''}</button>}
            <button className="st-hbtn ghost" onClick={printRegister}><SIcon.fileText size={15}/> Print register</button>
            {can?.export && <button className="st-hbtn gold" onClick={exportCSV}><SIcon.download size={15}/> Export CSV</button>}
          </div>
        </div>
        <div className="cdb-stats">
          <Stat label="Active students" value={cs.active} sub={cs.total > cs.active ? `${cs.total - cs.active} past shown` : `${cs.boys} boys · ${cs.girls} girls`} />
          <Stat label="Boarders" value={cs.boarders} sub={`${cs.day} day scholar${cs.dayBoarders ? ` · ${cs.dayBoarders} day boarder` : ''}`} />
          <Stat label="Avg. attendance" value={cs.att == null ? '—' : `${cs.att.toFixed(0)}%`} tone={cs.att == null ? null : cs.att >= 75 ? '#86efac' : '#fca5a5'} sub="active students" />
          <Stat label="Avg. latest score" value={cs.score == null ? '—' : cs.score.toFixed(1)} sub="most recent exam" />
          <Stat label="Fee dues" value={cs.duesCount} tone={cs.duesCount ? '#fcd34d' : '#86efac'} sub={cs.duesCount ? `${cdbInr(cs.duesSum)} outstanding` : 'All clear'} />
        </div>
      </section>

      {/* ── Mix ── */}
      {courseList.length > 0 && (
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(min(280px,100%),1fr))', gap:12, marginBottom:16 }}>
          <Card style={{ padding:'14px 16px' }}>
            <div style={{ fontSize:10.5, fontWeight:700, letterSpacing:'.12em', textTransform:'uppercase', color:T.gold, marginBottom:10 }}>Batches</div>
            <Mix items={batchCounts.map((x, i) => ({ l:x.b, n:x.n, c:[T.navy, T.gold, '#1F6F4A', '#6D28D9', '#0284C7', '#E11D48', '#64748B'][i % 7] }))} />
          </Card>
          <Card style={{ padding:'14px 16px' }}>
            <div style={{ fontSize:10.5, fontWeight:700, letterSpacing:'.12em', textTransform:'uppercase', color:T.gold, marginBottom:10 }}>Residence</div>
            <Mix items={[{ l:'Boarder', n:cs.boarders, c:T.navy }, { l:'Day Boarder', n:cs.dayBoarders, c:T.gold }, { l:'Day Scholar', n:cs.day, c:'#94A3B8' }]} />
          </Card>
          {houseMix.length > 0 && (
            <Card style={{ padding:'14px 16px' }}>
              <div style={{ fontSize:10.5, fontWeight:700, letterSpacing:'.12em', textTransform:'uppercase', color:T.gold, marginBottom:10 }}>Houses</div>
              <Mix items={houseMix} />
            </Card>
          )}
        </div>
      )}

      {/* ── Batch tabs + filters ── */}
      <div className="st-filter" style={{ display:'flex', flexDirection:'column', gap:10 }}>
        <div className="cdb-pills">
          <button className={'cdb-pill' + (batch === 'All' ? ' on' : '')} onClick={() => setBatch('All')}>All batches <span className="n">{courseList.length}</span></button>
          {batchCounts.map(x => (
            <button key={x.b} className={'cdb-pill' + (batch === x.b ? ' on' : '')} onClick={() => setBatch(x.b)}>{x.b} <span className="n">{x.n}</span></button>
          ))}
        </div>
        <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
          <div style={{ position:'relative', flex:'1 1 220px', minWidth:0 }}>
            <span style={{ position:'absolute', left:11, top:'50%', transform:'translateY(-50%)', color:T.text4, display:'flex' }}><SIcon.search size={15}/></span>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder={`Search ${course} — name, GCC, parent, phone…`} style={{ ...sel, width:'100%', paddingLeft:34 }} />
          </div>
          <select value={houseF} onChange={e => setHouseF(e.target.value)} style={sel}><option value="All">All houses</option>{houses.map(h => <option key={h}>{h}</option>)}</select>
          <select value={hostelF} onChange={e => setHostelF(e.target.value)} style={sel}>{['All','Boarder','Day Boarder','Day Scholar'].map(h => <option key={h} value={h}>{h === 'All' ? 'All residence' : h}</option>)}</select>
          <select value={genderF} onChange={e => setGenderF(e.target.value)} style={sel}>{['All','Male','Female'].map(g => <option key={g} value={g}>{g === 'All' ? 'All genders' : g}</option>)}</select>
          {sessions.length > 1 && <select value={sessionF} onChange={e => setSessionF(e.target.value)} style={sel}><option value="All">All sessions</option>{sessions.map(s => <option key={s}>{s}</option>)}</select>}
          <select value={groupBy} onChange={e => setGroupBy(e.target.value)} style={sel}><option value="batch">Group: batch</option><option value="house">Group: house</option><option value="none">No grouping</option></select>
          <select value={sortBy} onChange={e => setSortBy(e.target.value)} style={sel}><option value="gcc">Sort: GCC</option><option value="name">Sort: name</option><option value="att">Sort: attendance</option><option value="score">Sort: score</option><option value="dues">Sort: dues</option></select>
          <label style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:12.5, color:T.text2, fontWeight:600, cursor:'pointer' }}>
            <input type="checkbox" checked={duesOnly} onChange={e => setDuesOnly(e.target.checked)} style={{ accentColor:T.navy }} /> Dues only
          </label>
          <label style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:12.5, color:T.text2, fontWeight:600, cursor:'pointer' }}>
            <input type="checkbox" checked={includePast} onChange={e => setIncludePast(e.target.checked)} style={{ accentColor:T.navy }} /> Include past students
          </label>
          {filtersOn && <button className="cdb-act" onClick={clearFilters}>Clear</button>}
          <span style={{ marginLeft:'auto', fontSize:12.5, color:T.text3 }}>{rows.length} of {courseList.length}</span>
        </div>
      </div>

      {/* ── Register ── */}
      {rows.length === 0 ? (
        <Card style={{ padding:'48px 20px', textAlign:'center' }}>
          <div style={{ fontFamily:T.serif, fontSize:20, color:T.text1, fontWeight:600 }}>{courseList.length ? 'No students match these filters' : `No students in ${course} yet`}</div>
          <p style={{ fontSize:13, color:T.text3, margin:'8px 0 16px' }}>{courseList.length ? 'Try clearing a filter.' : 'Students appear here once enrolled from Admissions.'}</p>
          {filtersOn && <Btn onClick={clearFilters}>Clear filters</Btn>}
        </Card>
      ) : isMobile ? (
        <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
          {groups.map(g => (
            <div key={g.title || 'all'}>
              {g.title && <div style={{ fontFamily:T.serif, fontSize:16, fontWeight:600, color:T.navy, margin:'4px 2px 8px', display:'flex', justifyContent:'space-between' }}>{g.title}<span style={{ fontFamily:'inherit', fontSize:12, color:T.text3 }}>{g.list.length}</span></div>}
              <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                {g.list.map(s => {
                  const dues = Number(feeData?.[s.id]?.dues || 0)
                  return (
                    <Card key={s.id} onClick={() => onOpenDetail?.(s)} style={{ padding:'12px 14px', cursor:'pointer' }}>
                      <div style={{ display:'flex', gap:12, alignItems:'center' }}>
                        <Avatar name={s.name} photoUrl={s.photo_url} size={42} />
                        <div style={{ flex:1, minWidth:0 }}>
                          <div style={{ fontWeight:700, color:T.text1, fontSize:14, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{s.name}</div>
                          <div style={{ fontSize:11.5, color:T.text3, marginTop:2 }}>GCC {s.gcc_no} · {cdbBatchOf(s)}{s.house ? ` · ${s.house}` : ''}</div>
                        </div>
                        {(s.status || 'Active') !== 'Active' ? <StatusPill status={s.status} /> : dues > 0 && <span style={{ fontSize:12, fontWeight:800, color:T.red }}>{cdbInr(dues)}</span>}
                      </div>
                      <div style={{ marginTop:10 }}><AttBar v={attData?.[s.id]} /></div>
                    </Card>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <Card style={{ padding:0, overflow:'hidden' }}>
          <div style={{ overflowX:'auto' }}>
            <table className="cdb-table">
              <thead><tr>
                <th style={{ width:40 }}>#</th><th>Student</th>{showBatchCol && <th>Batch</th>}<th>House</th>
                {can?.viewPII && <th>Parent / phone</th>}
                <th style={{ width:150 }}>Attendance</th><th style={{ textAlign:'right' }} title="Total in the latest exam">Last exam</th><th style={{ textAlign:'right' }}>Dues</th><th>Status</th><th style={{ textAlign:'right' }}></th>
              </tr></thead>
              {groups.map(g => (
                <tbody key={g.title || 'all'}>
                  {g.title && (
                    <tr style={{ cursor:'default' }}><td colSpan={(can?.viewPII ? 9 : 8) + (showBatchCol ? 1 : 0)} style={{ padding:0 }}>
                      <div className="cdb-grp">{g.title}
                        <span style={{ fontFamily:'inherit', fontSize:12, color:T.text3, fontWeight:600 }}>{g.list.length} student{g.list.length > 1 ? 's' : ''}</span>
                        {groupBy === 'batch' && course !== 'Unassigned' && g.title !== 'No batch' && (
                          <button className="cdb-act" style={{ fontFamily:'inherit' }} onClick={() => openAttendance({ page:'mark', course, subtype: g.title })}>Mark attendance →</button>
                        )}
                        <span style={{ marginLeft:'auto', fontFamily:'inherit', fontSize:12, color:T.text3, fontWeight:600 }}>
                          ♂ {g.list.filter(s => cdbGender(s) === 'Boy').length} · ♀ {g.list.filter(s => cdbGender(s) === 'Girl').length} · 🏠 {g.list.filter(s => s.hostel_type === 'Boarder').length}
                        </span>
                      </div>
                    </td></tr>
                  )}
                  {g.list.map((s, i) => {
                    const dues = Number(feeData?.[s.id]?.dues || 0), score = examData?.[s.id]?.[0]?.total
                    return (
                      <tr key={s.id} onClick={() => onOpenDetail?.(s)}>
                        <td style={{ color:T.text4, fontVariantNumeric:'tabular-nums' }}>{i + 1}</td>
                        <td>
                          <div style={{ display:'flex', alignItems:'center', gap:10, minWidth:180, maxWidth:300 }}>
                            <Avatar name={s.name} photoUrl={s.photo_url} size={32} />
                            <div style={{ minWidth:0 }}>
                              <div className="cdb-name" title={s.name}>{s.name}</div>
                              <div style={{ fontSize:11.5, color:T.text3, whiteSpace:'nowrap' }}>GCC {s.gcc_no}{cdbGender(s) ? ` · ${cdbGender(s)}` : ''}{s.session ? ` · ${s.session}` : ''}</div>
                            </div>
                          </div>
                        </td>
                        {showBatchCol && <td style={{ whiteSpace:'nowrap' }}>{cdbBatchOf(s)}</td>}
                        <td style={{ whiteSpace:'nowrap' }}>
                          <div style={{ color:T.text1 }}>{s.house || <span style={{ color:T.text4 }}>—</span>}</div>
                          <span style={{ display:'inline-block', marginTop:3, fontSize:10.5, fontWeight:700, padding:'1px 8px', borderRadius:99, background: s.hostel_type === 'Boarder' ? T.brandLight : T.surface2, color: s.hostel_type === 'Boarder' ? T.navy2 : T.text3 }}>{s.hostel_type || 'Day Scholar'}</span>
                        </td>
                        {can?.viewPII && <td><div className="cdb-clip" title={s.father_name || ''} style={{ color:T.text2 }}>{s.father_name || '—'}</div><div style={{ fontSize:11.5, color:T.text3, fontVariantNumeric:'tabular-nums' }}>{s.phone || ''}</div></td>}
                        <td onClick={e => { e.stopPropagation(); openAttendance({ page:'student360', gcc: s.gcc_no }) }} title="Open in Attendance 360" style={{ cursor:'pointer' }}><AttBar v={attData?.[s.id]} /></td>
                        <td style={{ textAlign:'right', fontWeight:700, color:T.text1, fontVariantNumeric:'tabular-nums' }}>{score ?? <span style={{ color:T.text4, fontWeight:400 }}>—</span>}</td>
                        <td style={{ textAlign:'right', fontVariantNumeric:'tabular-nums' }}>{dues > 0 ? <span style={{ fontWeight:800, color:T.red }}>{cdbInr(dues)}</span> : <span style={{ color:T.green, fontWeight:700 }}>✓</span>}</td>
                        <td style={{ whiteSpace:'nowrap' }}><StatusPill status={s.status || 'Active'} /></td>
                        <td style={{ textAlign:'right', whiteSpace:'nowrap' }} onClick={e => e.stopPropagation()}>
                          {can?.fees && (s.status || 'Active') === 'Active' && <button className="cdb-act" onClick={() => onOpenFee?.(s)}>Fee</button>}{' '}
                          {can?.write && <button className="cdb-act" onClick={() => onEdit?.(s)}>Edit</button>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              ))}
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}

export default function Students({ onNavigate: goToModule } = {}) {
  useLiveCourseBatches(COURSE_STRUCTURE)   // batches created in Courses
  const { role, can, user }=usePermissions()
  const isMobile=useIsMobile()

  const [students,setStudents]=useState([])
  const [houseOptions,setHouseOptions]=useState([])
  const [houseColorMap,setHouseColorMap]=useState({})
  const [loading,setLoading]=useState(true)
  const [feeData,setFeeData]=useState({})
  const [feeHistory,setFeeHistory]=useState({})
  const [attData,setAttData]=useState({})
  const [examData,setExamData]=useState({})
  const [deleted,setDeleted]=useState([])
  const [showDeleted,setShowDeleted]=useState(false)
  const [undoItem,setUndoItem]=useState(null)
  const [deletedRow,setDeletedRow]=useState(null)
  const [formOpen,setFormOpen]=useState(false)
  const [editing,setEditing]=useState(null)
  const [feePanel,setFeePanel]=useState(null)
  const [detailPanel,setDetailPanel]=useState(null)
  const [examEntry,setExamEntry]=useState(null)
  const [attViewer,setAttViewer]=useState(null)
  const [examViewer,setExamViewer]=useState(null)
  const [certStudent,setCertStudent]=useState(null)
  const [feeViewer,setFeeViewer]=useState(null)
  const [toast,setToast]=useState(null)
  const [page,setPage]=useState(1)
  const [viewMode,setViewMode]=useState('list')
  const [pageTab,setPageTab]=useState('desk')   // always opens on the Students desk
  const [showBulkOps,setShowBulkOps]=useState(false)
  const [showRollover,setShowRollover]=useState(false)
  const [showBulkFee,setShowBulkFee]=useState(false)
  const [showBulkScholarship,setShowBulkScholarship]=useState(false)
  const [showHouseReassign,setShowHouseReassign]=useState(false)
  const [showMergeDups,setShowMergeDups]=useState(false)
  const [showReportGen,setShowReportGen]=useState(false)
  // quickAttend state removed with the legacy modal above
  const [showColPicker,setShowColPicker]=useState(false)
  const [showHousePills,setShowHousePills]=useState(false)
  const [showPresets,setShowPresets]=useState(false)
  const [showRecents,setShowRecents]=useState(false)
  const [presetName,setPresetName]=useState('')
  const [selected,setSelected]=useState(new Set())
  const [ageMin,setAgeMin]=useState('')
  const [ageMax,setAgeMax]=useState('')
  const [confirmModal,setConfirmModal]=useState(null)
  const [showExportMenu,setShowExportMenu]=useState(false)
  const exportMenuRef=useRef(null)
  const PAGE_SIZE=25

  const [search,setSearch]=useState('')
  const [filterStatus,setFilterStatus]=useState('All')
  const [filterCourse,setFilterCourse]=useState('All')
  const [filterHostel,setFilterHostel]=useState('All')
  const [filterHouse,setFilterHouse]=useState('All')
  const [filterGender,setFilterGender]=useState('All')
  const [filterSession,setFilterSession]=useState('All')
  const [filterBatch,setFilterBatch]=useState('All')
  const [gccMin,setGccMin]=useState('')
  const [gccMax,setGccMax]=useState('')

  const loadCols = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(COLUMNS_KEY) || 'null')
    const defaults = ALL_COLUMNS.filter(c => c.default).map(c => c.key)
    return saved || defaults
  } catch { 
    return ALL_COLUMNS.filter(c => c.default).map(c => c.key) 
  }
}
  const [visibleCols, setVisibleCols] = useState(loadCols)
// Filter out PII columns if user cannot view PII
const effectiveCols = visibleCols.filter(col => {
  const colDef = ALL_COLUMNS.find(c => c.key === col)
  if (colDef?.pii && !can.viewPII) return false
  return true
})
  const saveCol=cols=>{setVisibleCols(cols);localStorage.setItem(COLUMNS_KEY,JSON.stringify(cols))}
  const [density,setDensity]=useState(()=>localStorage.getItem(DENSITY_KEY)||'comfortable')
  const changeDensity=d=>{setDensity(d);localStorage.setItem(DENSITY_KEY,d)}

  const{presets,save:savePreset,remove:removePreset}=usePresets()
  const{recent:recentSearches,add:addSearch,clear:clearSearches}=useRecentSearches()

  const searchRef=useRef(null)
  const undoTimer=useRef(null)
  const showToast=(msg,color)=>{setToast({msg,color});setTimeout(()=>setToast(null),3500)}

  useEffect(()=>{
    if(!showExportMenu)return
    const close=e=>{if(exportMenuRef.current&&!exportMenuRef.current.contains(e.target))setShowExportMenu(false)}
    document.addEventListener('mousedown',close);document.addEventListener('touchend',close)
    return()=>{document.removeEventListener('mousedown',close);document.removeEventListener('touchend',close)}
  },[showExportMenu])

  // ── Data loaders — now routed through studentQueries.js, the single
  // source of truth shared with Hostel/Attendance/Fees/Exams/Reception, so
  // this module's "active student" definition and pagination can't drift
  // from any other module's again.
  const loadAll=useCallback(async()=>{
    setLoading(true)
    try{
      const[rows,{data:houseRows}]=await Promise.all([getActiveStudents('*'),supabase.from('houses').select('name').order('name')])
      setStudents(await attachPhotoUrls(rows||[]))
      if(houseRows?.length)setHouseOptions(houseRows.map(h=>h.name))
    }catch(err){showToast('Failed to load: '+err.message,T.red)}
    finally{setLoading(false)}
  },[])

  // Archive/trash tab — deliberately shows everyone (including dropout/
  // inactive), then filters to just the soft-deleted ones for display.
  const loadDeleted=useCallback(async()=>{
    const all=await getAllStudents('*')
    setDeleted((all||[]).filter(s=>s.deleted_at).sort((a,b)=>new Date(b.deleted_at)-new Date(a.deleted_at)))
  },[])

  const loadAttData=useCallback(async(ids,studentRows=[])=>{
    if(!ids?.length)return
    try{
      // Wired to the real Attendance module's table: attendance_records
      // (not a separate "attendance" table). Present=1, Late=0.5, Absent/Leave=0.
      // Attendance.jsx falls back to gcc_no/student_name matching for records
      // saved before student_id existed on a row — match all three here too,
      // or students with older records show an artificially low/blank %.
      //
      // IMPORTANT: Hostel.jsx's roll-call feature writes to this SAME table
      // (date+session, e.g. "morning"/"evening", no session_id) for a
      // completely different concept — hostel roll call, not class
      // attendance. Every query below must filter .not('session_id','is',null)
      // or a boarder's roll-call marks silently blend into their academic
      // attendance %, inflating or deflating it depending on how the two
      // happen to diverge.
      const gccByStudentId={},nameByStudentId={}
      studentRows.forEach(s=>{if(s.gcc_no)gccByStudentId[s.id]=String(s.gcc_no);nameByStudentId[s.id]=s.name})
      const gccList=Object.values(gccByStudentId)
      const nameList=Object.values(nameByStudentId)
      const[byId,byGcc,byName]=await Promise.all([
        supabase.from('attendance_records').select('student_id,gcc_no,student_name,status').in('student_id',ids).not('session_id','is',null),
        gccList.length?supabase.from('attendance_records').select('student_id,gcc_no,student_name,status').in('gcc_no',gccList).not('session_id','is',null):Promise.resolve({data:[]}),
        supabase.from('attendance_records').select('student_id,gcc_no,student_name,status').in('student_name',nameList).not('session_id','is',null),
      ])
      const allRecs=[...(byId.data||[]),...(byGcc.data||[]),...(byName.data||[])]
      if(!allRecs.length){const map={};ids.forEach(id=>map[id]=null);setAttData(map);return}
      const map={}
      ids.forEach(id=>{
        const gcc=gccByStudentId[id],name=nameByStudentId[id]
        const seen=new Set()
        const recs=allRecs.filter(r=>{
          const matches=r.student_id===id||(gcc&&String(r.gcc_no)===gcc)||(name&&r.student_name===name)
          if(!matches)return false
          const key=`${r.student_id}|${r.gcc_no}|${r.student_name}|${r.status}`
          if(seen.has(key))return false
          seen.add(key);return true
        })
        if(!recs.length){map[id]=null;return}
        map[id]=(recs.filter(r=>r.status==='Present').length+recs.filter(r=>r.status==='Late').length*.5)/recs.length*100
      })
      setAttData(map)
    }catch{ /* ignore */ }
  },[])

  const loadExamData=useCallback(async ids=>{
    if(!ids?.length)return
    try{
      // Wired to the real Exams module's table: exam_marks (per-subject rows,
      // not a pre-computed total) — not "exam_scores", which doesn't exist.
      // Sum marks_obtained per student per (exam_type_id, exam_date) sitting to
      // get a per-exam total, matching how Exams.jsx computes totals itself.
      const{data}=await supabase.from('exam_marks').select('student_id,exam_type_id,exam_date,marks_obtained,created_at').in('student_id',ids).order('exam_date',{ascending:false})
      if(!data)return
      const bySitting={}
      data.forEach(r=>{
        const key=`${r.student_id}|${r.exam_type_id}|${r.exam_date}`
        if(!bySitting[key])bySitting[key]={student_id:r.student_id,exam_type_id:r.exam_type_id,exam_date:r.exam_date,total:0,created_at:r.created_at}
        bySitting[key].total+=Number(r.marks_obtained)||0
      })
      const map={}
      Object.values(bySitting).forEach(s=>{
        if(!map[s.student_id])map[s.student_id]=[]
        map[s.student_id].push({total:s.total,exam_date:s.exam_date,exam_type_id:s.exam_type_id,created_at:s.created_at})
      })
      Object.keys(map).forEach(id=>map[id].sort((a,b)=>new Date(b.exam_date)-new Date(a.exam_date)))
      setExamData(map)
    }catch{ /* ignore */ }
  },[])


  // The three fee tables' payment rows, kept from the last load. A roster reload caused by a live student/admission change (any
  // user, any tab) used to download every payment row again, although no payment changed. Reused only for such a reload, for the
  // same students, within 5 minutes; opening the screen or pressing Refresh always downloads fresh rows.
  const feeRowsRef=useRef(null)
  const reuseFeeRows=useRef(false)
  const loadFeeData=useCallback(async(ids,studentRows,reuse=false)=>{
    if(!ids?.length||!studentRows?.length)return
    try{
      // Build gcc list from student rows (adm_ tables key on gcc, not student UUID)
      const gccList=studentRows.map(s=>gccStrFee(s.gcc_no)).filter(Boolean)
      const sig=gccList.join(',')
      const kept=feeRowsRef.current
      // Totals + last payment date come from the database (fee_totals_by_student: one small row per student). The itemised
      // payment list is loaded only when a student's fee record / detail panel is opened. If that function is not installed
      // yet, or fails, fall back to downloading the payment rows as before.
      let agg=(reuse&&kept&&kept.sig===sig&&Date.now()-kept.at<5*60*1000)?kept.agg:null
      const reused=!!agg
      if(!agg&&!feeRpcMissing){
        try{
          const parts=[];for(let i=0;i<gccList.length;i+=150)parts.push(gccList.slice(i,i+150))
          const res=await Promise.all(parts.map(p=>supabase.rpc('fee_totals_by_student',{p_gccs:p})))
          const bad=res.find(r=>r.error)
          if(bad){if(bad.error.code==='PGRST202'||/fee_totals_by_student/i.test(bad.error.message||''))feeRpcMissing=true}
          else{
            const totals={},lastPaid={}
            res.forEach(r=>(r.data||[]).forEach(row=>{totals[row.adm_app_id]=Number(row.total_paid||0);lastPaid[row.adm_app_id]=row.last_paid}))
            agg={totals,lastPaid,history:null}
          }
        }catch(e){console.error('fee_totals_by_student failed, using payment rows',e)}
      }
      if(!agg){
        const [admRes,flatRes,crsfRes]=await Promise.all([
          fetchAllByIn('adm_fee_collections',{select:FEE_SELECT.adm,inCol:'adm_app_id',inValues:gccList,filters:[['reverted','eq',false]]}),
          fetchAllByIn('adm_flat_fees',{select:FEE_SELECT.flat,inCol:'adm_app_id',inValues:gccList,filters:[['paid','eq',true],['reverted','eq',false]]}),
          fetchAllByIn('adm_course_fees',{select:FEE_SELECT.crs,inCol:'adm_app_id',inValues:gccList,filters:[['reverted','eq',false]]}),
        ])
        agg=buildFeeAggregates(admRes,flatRes,crsfRes)
      }
      if(!reused)feeRowsRef.current={sig,at:Date.now(),agg}
      const {totals,lastPaid,history}=agg
      const result={},histResult={}
      for(const s of studentRows){
        const gcc=gccStrFee(s.gcc_no)
        const totalPaid=totals[gcc]||0
        const effectiveDue=await getEffectiveMonthlyDue(s)
        const admitDate=s.admission_date?new Date(s.admission_date):new Date()
        const now=new Date()
        const monthsEnrolled=Math.max(0,(now.getFullYear()-admitDate.getFullYear())*12+(now.getMonth()-admitDate.getMonth()))
        const arrears=Math.max(0,monthsEnrolled*effectiveDue-totalPaid)
        const lp=lastPaid[gcc]
        result[s.id]={dues:arrears,paid:totalPaid,lastPaid:lp?new Date(lp).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'2-digit'}):null}
        if(history)histResult[s.id]=(history[gcc]||[]).sort((a,b)=>new Date(b.payment_date)-new Date(a.payment_date))
      }
      setFeeData(result);setFeeHistory(histResult)
    }catch(e){console.error('loadFeeData error',e)}
  },[])

  useEffect(()=>{if(students.length){const ids=students.map(s=>s.id);const reuse=reuseFeeRows.current;reuseFeeRows.current=false;loadFeeData(ids,students,reuse);loadAttData(ids,students);loadExamData(ids)}},[students])
  // A student's itemised payments are loaded when their fee record or detail panel opens (the list view only needs totals).
  const histInFlight=useRef(new Set())
  const loadFeeHistoryFor=useCallback(async st=>{
    const gcc=gccStrFee(st.gcc_no)
    if(!gcc||histInFlight.current.has(st.id))return
    histInFlight.current.add(st.id)
    try{
      const [a,f,c]=await Promise.all([
        fetchAllByIn('adm_fee_collections',{select:FEE_SELECT.adm,inCol:'adm_app_id',inValues:[gcc],filters:[['reverted','eq',false]]}),
        fetchAllByIn('adm_flat_fees',{select:FEE_SELECT.flat,inCol:'adm_app_id',inValues:[gcc],filters:[['paid','eq',true],['reverted','eq',false]]}),
        fetchAllByIn('adm_course_fees',{select:FEE_SELECT.crs,inCol:'adm_app_id',inValues:[gcc],filters:[['reverted','eq',false]]}),
      ])
      const rows=(buildFeeAggregates(a,f,c).history[gcc]||[]).sort((x,y)=>new Date(y.payment_date)-new Date(x.payment_date))
      setFeeHistory(h=>({...h,[st.id]:rows}))
    }catch(e){console.error('loadFeeHistoryFor error',e)}
    finally{histInFlight.current.delete(st.id)}
  },[])
  useEffect(()=>{[detailPanel,feeViewer].forEach(st=>{if(st&&feeHistory[st.id]===undefined)loadFeeHistoryFor(st)})},[detailPanel,feeViewer,feeHistory,loadFeeHistoryFor])
  useEffect(()=>{loadAll()},[loadAll])
  useEffect(()=>{if(showDeleted)loadDeleted()},[showDeleted])
  useEffect(()=>{const h=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();searchRef.current?.focus()}};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[])

  // One-time cross-module drift check — see checkSyncFieldDrift's own
  // comment above for what this catches and why it's non-blocking.
  useEffect(()=>{
    checkSyncFieldDrift('Students', STUDENT_ADM_SYNC_FIELDS, pair => pair)
  },[])

  // ── Live cross-module sync — mirror of the subscription in Admissions.jsx.
  // Refreshes the roster automatically when admissions or students changes
  // anywhere (this module, Admissions.jsx, or another admin's open tab),
  // instead of requiring a manual refresh. Requires Realtime enabled for
  // these two tables in the Supabase dashboard. Debounced so a bulk
  // operation touching many rows triggers one reload, not one per row.
  useEffect(()=>{
    let debounceTimer=null
    const debouncedReload=()=>{clearTimeout(debounceTimer);debounceTimer=setTimeout(()=>{reuseFeeRows.current=true;Promise.resolve(loadAll()).finally(()=>setTimeout(()=>{reuseFeeRows.current=false},1500))},600)}
    const channel=supabase
      .channel('gnsi_students_live')
      .on('postgres_changes',{event:'*',schema:'public',table:'students'},debouncedReload)
      .on('postgres_changes',{event:'*',schema:'public',table:'admissions'},debouncedReload)
      .subscribe()
    return()=>{clearTimeout(debounceTimer);supabase.removeChannel(channel)}
  },[loadAll])

  // Live refresh — when Attendance.jsx's Mark tab saves a session, only
  // attendance % is stale here (students/fees/exams are unaffected), so
  // re-run just loadAttData instead of the full loadAll+loadFeeData+
  // loadExamData cascade above. Keeps cards, the dashboard, the detail
  // drawer, and report generator all showing today's mark the moment
  // it's saved, without a manual reload.
  useAttendanceUpdatedListener(useCallback(()=>{
    if(students.length)loadAttData(students.map(s=>s.id),students)
  },[students,loadAttData]))

  // ── Mutations (logic unchanged) ───────────────────────────────────────────────
  const handleSave=async(eid,obj,photoFile)=>{
    if(!can.write){showToast('No permission',T.red);return}
    // house is deliberately NOT included in this payload — it's written
    // exclusively by allocateStudent/vacateStudent below (which also
    // mirrors it onto students.house), so it can't race against or
    // overwrite what those helpers just wrote.
    const payload={gcc_no:parseInt(obj.gcc_no),name:obj.name,dob:obj.dob||null,gender:obj.gender||null,course:obj.course||null,batch:obj.batch||null,session:obj.session||null,hostel_type:obj.hostel_type||'Day Scholar',status:obj.status||'Active',father_name:obj.father_name||null,mother_name:obj.mother_name||null,phone:obj.phone||null,address:obj.address||null,remarks:obj.remarks||null,fee_waiver:Number(obj.fee_waiver)||0,scholarship:Number(obj.scholarship)||0,fee_waiver_note:obj.fee_waiver_note||null,emergency_contact:obj.emergency_contact||null,prev_school:obj.prev_school||null,referral_source:obj.referral_source||null,admission_date:obj.admission_date||null,left_date:obj.left_date||null,medical_notes:obj.medical_notes||null,academic_remarks:obj.academic_remarks||null,...(obj.district?{district:obj.district}:{}),...(obj.caste?{caste:obj.caste}:{})}
    const houseChosen=obj.house||null
    // FLOW FIX: Students is edit-only. A student created here had no
    // admissions row, so Fees refused payment ("No admission record") and
    // the Admissions → Students → Fees → Accounts chain broke at step one.
    // New students now come ONLY from Admissions → Enroll (promoteToStudent).
    if(!eid){
      showToast('New students are added from Admissions → Enroll',T.amber)
      setFormOpen(false);setEditing(null)
      goToAdmissions()
      return
    }
    // GCC No. is the key Admissions and every fee table use — never let an edit change it.
    const original=students.find(x=>x.id===eid)
    if(original?.gcc_no!=null)payload.gcc_no=original.gcc_no
    // Course / hostel type change from a month: keep the record as it is here and send the
    // change through Course / Mode Change (admin approval, dated, audited) after saving.
    const cmode=obj._courseMode||null
    if(cmode?.how==='correction'&&!can.admin){showToast('Only an admin can correct the course or hostel type for every month',T.red);return}
    if(cmode?.how==='month'){payload.course=cmode.orig.course||null;payload.batch=cmode.orig.batch||null;payload.hostel_type=cmode.orig.hostel_type}
    if(eid){
      const{error}=await updateStudentsRows({match:{id:eid},patch:payload})
      if(error){showToast('Update failed: '+error.message,T.red);return}
      try{
        if(houseChosen)await allocateStudent({id:eid,name:payload.name,gcc_no:payload.gcc_no,class_name:payload.class_name},{hostelName:houseChosen,roomNumber:'TBD'})
        else await vacateStudent(eid)
      }catch(e){showToast('House update failed: '+(e.message||'unknown error'),T.red)}
      setStudents(prev=>prev.map(s=>s.id===eid?{...s,...payload,house:houseChosen}:s))
      await auditLog('student_update',{student_id:eid})
      if(cmode?.how==='correction')await auditLog('course_mode_corrected',{student_id:eid,from:cmode.orig,to:{course:obj.course,batch:obj.batch,hostel_type:obj.hostel_type},reason:cmode.reason})
      if(cmode?.how==='month'){
        const o=cmode.orig,toType=obj.hostel_type!==o.hostel_type?obj.hostel_type:null
        const courseCh=(obj.course||'')!==(o.course||'')||(obj.batch||'')!==(o.batch||'')
        const by=user?.name||user?.username||role
        try{
          const r=await requestChange({student:{id:eid},effectiveFrom:cmode.from,reason:cmode.reason,toType,toCourse:courseCh?obj.course:null,toBatch:courseCh?obj.batch:null,by})
          if(can.admin){
            const res=await decideRequest({id:r.id,approve:true,note:'Approved when requested (Students form)',by})
            setStudents(prev=>prev.map(s=>s.id===eid?{...s,course:res.course??s.course,batch:res.batch??s.batch,hostel_type:res.hostel_type??s.hostel_type}:s))
            showToast(`Student updated · ${r.form_no} approved: changes from ${monthLabel(cmode.from)}`,T.green)
          }else showToast(`Student updated · ${r.form_no} sent for admin approval (Fees → Course / Mode Change)`,T.amber)
        }catch(e){showToast('Student updated, but the course / hostel type change was not saved: '+(e.message||'error'),T.red)}
      }else showToast('Student updated',T.amber)
      broadcastStudentsUpdate({type:'update',student_id:eid,course:payload.course,class_name:payload.class_name})
      if(photoFile){
        // the form already shrank this photo; store it and show it straight away
        try{
          const{path,url}=await saveStudentPhoto({id:eid,photo_path:original?.photo_path},photoFile,{alreadyCompressed:true})
          setStudents(prev=>prev.map(x=>x.id===eid?{...x,photo_path:path,photo_url:url}:x))
          await auditLog('photo_upload',{student_id:eid});showToast('Student and photo updated',T.green)
        }catch(ex){showToast('Student saved, but the photo failed: '+(ex.message||'upload error'),T.red)}
      }
    }else{
      const{data,error}=await supabase.from('students').insert(payload).select().single()
      if(error){showToast(error.code==='23505'?`GCC ${obj.gcc_no} already exists`:'Save failed: '+error.message,T.red);return}
      if(houseChosen){
        try{await allocateStudent({id:data.id,name:data.name,gcc_no:data.gcc_no,class_name:data.class_name},{hostelName:houseChosen,roomNumber:'TBD'})}
        catch(e){showToast('House assignment failed: '+(e.message||'unknown error'),T.red)}
      }
      setStudents(prev=>[{...data,house:houseChosen},...prev])
      await auditLog('student_create',{student_id:data.id,gcc_no:data.gcc_no});showToast(`${data.name} added`,T.green)
      broadcastStudentsUpdate({type:'create',student_id:data.id,course:data.course,class_name:data.class_name})
      // insert() has no equivalent in updateStudentsRows (that wrapper is
      // update-only — a new row can't match an existing admissions record
      // by anything other than the gcc_no we already have in hand), so this
      // stays a direct sync call rather than going through the wrapper.
      if(payload.gcc_no)syncStudentToAdmission(payload.gcc_no,payload)
    }
    setFormOpen(false);setEditing(null)
  }

  // Partial update used by the Data Quality tab — patches only the specific
  // fields being completed, unlike handleSave which expects a full form payload.
  const handleQuickSave=async(studentId,fields)=>{
    if(!can.write){showToast('No permission',T.red);return}
    const payload={...fields}
    if(payload.gcc_no!==undefined)payload.gcc_no=parseInt(payload.gcc_no)||null
    const houseIncluded='house' in payload
    const houseChosen=payload.house||null
    if(houseIncluded)delete payload.house   // written via allocateStudent/vacateStudent below instead
    const{error}=await updateStudentsRows({match:{id:studentId},patch:payload})
    if(error){showToast('Update failed: '+error.message,T.red);return}
    if(houseIncluded){
      const current=students.find(s=>s.id===studentId)
      try{
        if(houseChosen)await allocateStudent({id:studentId,name:current?.name,gcc_no:current?.gcc_no,class_name:current?.class_name},{hostelName:houseChosen,roomNumber:'TBD'})
        else await vacateStudent(studentId)
      }catch(e){showToast('House update failed: '+(e.message||'unknown error'),T.red)}
    }
    setStudents(prev=>prev.map(s=>s.id===studentId?{...s,...payload,...(houseIncluded?{house:houseChosen}:{})}:s))
    await auditLog('student_quick_complete',{student_id:studentId,fields:Object.keys(fields)})
    showToast('Details saved',T.green)
    if('course' in payload || 'class_name' in payload || 'status' in payload) broadcastStudentsUpdate({type:'quick_update',student_id:studentId})
  }

  // Moves many students to course + batch in one go (used by Course Check's "Fix all Combined").
  // Chunked writes through the same wrapper as every other update (so the admissions mirror runs),
  // ONE audit entry that records each student's previous course/batch so the change can be reversed.
  const handleBulkCourseFix=async(items,patch)=>{
    if(!can.write){showToast('No permission',T.red);return 0}
    const doneIds=new Set()
    for(let i=0;i<items.length;i+=50){
      const chunk=items.slice(i,i+50)
      const{error}=await updateStudentsRows({match:{id:{in:chunk.map(x=>x.id)}},patch})
      if(error){showToast(`Stopped after ${doneIds.size} — update failed: ${error.message}`,T.red);break}
      chunk.forEach(x=>doneIds.add(x.id))
    }
    if(doneIds.size){
      setStudents(prev=>prev.map(s=>doneIds.has(s.id)?{...s,...patch}:s))
      await auditLog('student_bulk_course_fix',{count:doneIds.size,patch,previous:items.filter(x=>doneIds.has(x.id)).map(x=>({id:x.id,gcc:x.gcc,course:x.before.course,batch:x.before.batch}))})
      broadcastStudentsUpdate({type:'quick_update'})
    }
    return doneIds.size
  }

  // FLOW FIX: cloning created a student with no admission record. Kept as
  // a redirect so any old caller still lands somewhere sensible.
  const goToAdmissions=()=>{
    if(typeof goToModule==='function')goToModule('admissions')
    else showToast('Open Admissions from the sidebar to add a new student',T.brand)
  }
  // ATTENDANCE LINK: Attendance's Student 360 → "Student record" opens that student here.
  const studentsHandoff=useRef(takeStudentsHandoff())
  useEffect(()=>{
    const h=studentsHandoff.current
    if(!h||!students.length)return
    const hit=students.find(x=>String(x.gcc_no)===String(h.gcc))
    studentsHandoff.current=null
    if(hit)setDetailPanel(hit)
    else showToast(`GCC ${h.gcc} is not an active student`,T.amber)
  },[students])

  const handleClone=()=>{
    if(!can.write){showToast('No permission',T.red);return}
    showToast('New students are added from Admissions → Enroll',T.amber);goToAdmissions()
  }

  const handleDelete=s=>{
    if(!can.write){showToast('No permission',T.red);return}
    setConfirmModal({title:'Archive Student',message:`Archive ${s.name} (GCC-${s.gcc_no})? You have 7 seconds to undo.`,confirmLabel:'Archive',danger:true,onConfirm:async()=>{
      setConfirmModal(null);setStudents(prev=>prev.filter(x=>x.id!==s.id));setUndoItem(s);setDeletedRow(s)
      const{error:delErr}=await supabase.from('students').update({deleted_at:new Date().toISOString(),undo_pending:true}).eq('id',s.id)
      if(delErr){showToast('Could not archive: '+delErr.message,T.red);setUndoItem(null);setDeletedRow(null);setStudents(prev=>[s,...prev].sort((a,b)=>(a.name||'').localeCompare(b.name||'')));return}
      await auditLog('student_delete',{student_id:s.id,gcc_no:s.gcc_no,name:s.name})
      broadcastStudentsUpdate({type:'delete',student_id:s.id,course:s.course,class_name:s.class_name})
      if(undoTimer.current)clearTimeout(undoTimer.current)
      undoTimer.current=setTimeout(async()=>{await supabase.from('students').update({undo_pending:false}).eq('id',s.id);setUndoItem(null);setDeletedRow(null);showToast('Record archived',T.amber)},7000)
    }})
  }

  const handleUndo=async()=>{
    if(!deletedRow)return;clearTimeout(undoTimer.current)
    const{error:undoErr}=await supabase.from('students').update({deleted_at:null,undo_pending:false}).eq('id',deletedRow.id)
    if(undoErr){showToast('Could not restore: '+undoErr.message,T.red);return}
    await auditLog('student_restore',{student_id:deletedRow.id,name:deletedRow.name})
    setStudents(prev=>[deletedRow,...prev].sort((a,b)=>(a.name||'').localeCompare(b.name||'')))
    setUndoItem(null);setDeletedRow(null);showToast('Restored: '+deletedRow.name,T.green)
    broadcastStudentsUpdate({type:'restore',student_id:deletedRow.id,course:deletedRow.course,class_name:deletedRow.class_name})
  }

  const handleRestore=async s=>{
    const{error:rsErr}=await supabase.from('students').update({deleted_at:null,undo_pending:false}).eq('id',s.id)
    if(rsErr){showToast('Could not restore: '+rsErr.message,T.red);return}
    await auditLog('student_restore',{student_id:s.id,name:s.name})
    setDeleted(prev=>prev.filter(x=>x.id!==s.id));await loadAll();showToast('Restored: '+s.name,T.green)
  }

  // NOTE: handleQuickAttend (inserted into a non-existent "attendance" table)
  // was removed — the card's Attendance button now opens a read-only viewer
  // (AttendanceViewerModal) against the real attendance_records table.
  // Mark actual attendance from the Attendance module itself.

  const toggleSelect=id=>setSelected(prev=>{const n=new Set(prev);n.has(id)?n.delete(id):n.add(id);return n})
  const selectAll=()=>setSelected(new Set(paginated.map(s=>s.id)))
  const clearSel=()=>setSelected(new Set())
  const applyPreset=f=>{setSearch(f.q||'');setFilterStatus(f.status||'All');setFilterCourse(f.course||'All');setFilterHostel(f.hostel||'All');setFilterHouse(f.house||'All');setFilterGender(f.gender||'All');setFilterSession(f.session||'All');setFilterBatch(f.batch||'All');setGccMin(f.gccMin||'');setGccMax(f.gccMax||'');setPage(1);setShowPresets(false)}
  const currentFilters={q:search,status:filterStatus,course:filterCourse,hostel:filterHostel,house:filterHouse,gender:filterGender,session:filterSession,batch:filterBatch,gccMin,gccMax}
  const allBatches=['All',...Array.from(new Set(students.map(s=>canonicalBatch(s.batch)).filter(Boolean))).sort()]

  const filtered=students.filter(s=>{
    const q=search.toLowerCase()
    if(q&&![s.name,s.gcc_no,s.batch,s.father_name,s.mother_name,s.phone,s.house].some(v=>v?.toString().toLowerCase().includes(q)))return false
    if(filterStatus!=='All'&&s.status!==filterStatus)return false
    if(filterCourse!=='All'&&courseOf(s)!==filterCourse)return false
    if(filterHostel!=='All'&&s.hostel_type!==filterHostel)return false
    if(filterHouse!=='All'&&s.house!==filterHouse)return false
    if(filterGender!=='All'&&s.gender!==filterGender)return false
    if(filterSession!=='All'&&!sameSession(s.session,filterSession))return false
    if(filterBatch!=='All'&&canonicalBatch(s.batch)!==filterBatch)return false
    if(gccMin&&Number(s.gcc_no)<Number(gccMin))return false
    if(gccMax&&Number(s.gcc_no)>Number(gccMax))return false
    if(ageMin){const a=getAge(s.dob);if(a==null||a<Number(ageMin))return false}
    if(ageMax){const a=getAge(s.dob);if(a==null||a>Number(ageMax))return false}
    return true
  }).sort((a,b)=>(a.name||'').localeCompare(b.name||''))

  const totalPages=Math.max(1,Math.ceil(filtered.length/PAGE_SIZE))
  const paginated=filtered.slice((page-1)*PAGE_SIZE,page*PAGE_SIZE)
  const hasFilters=search||filterStatus!=='All'||filterCourse!=='All'||filterHostel!=='All'||filterHouse!=='All'||filterGender!=='All'||filterSession!=='All'||filterBatch!=='All'||gccMin||gccMax
  const clearAllFilters=()=>{setSearch('');setFilterStatus('All');setFilterCourse('All');setFilterHostel('All');setFilterHouse('All');setFilterGender('All');setFilterSession('All');setFilterBatch('All');setGccMin('');setGccMax('');setPage(1)}
  const feeDueCount=Object.values(feeData).filter(v=>v?.dues>0).length
  const longAbsentCount=students.filter(s=>attData[s.id]!=null&&attData[s.id]<50).length
  // Course Check + desk counts
  const courseIssueCount=useMemo(()=>auditStudents(students,Object.fromEntries(Object.keys(KEY_TRACK).map(k=>[k,[]])),{}).summary.problems,[students])
  const deskCounts={
    courseIssues:courseIssueCount,
    incomplete:students.filter(s=>getMissingFieldKeys(s,can.viewPII).length>0).length,
    highDues:students.filter(s=>(feeData[s.id]?.dues||0)>10000).length,
    lowAtt:longAbsentCount,
  }
  // remember the profiles opened, for the desk's "Recently opened"
  useEffect(()=>{if(detailPanel?.id!=null)pushRecentStudent(detailPanel.id)},[detailPanel])

  const KPI_ITEMS=[
    {label:'Total',value:students.length,color:T.text2,icon:'👥'},
    {label:'Active',value:students.filter(s=>s.status==='Active').length,color:T.green,icon:'●',fkey:'status',fval:'Active'},
    {label:'Dropout',value:students.filter(s=>s.status==='Dropout').length,color:T.red,icon:'🚪',fkey:'status',fval:'Dropout',warn:students.filter(s=>s.status==='Dropout').length>0},
    {label:'Boarders',value:students.filter(s=>s.hostel_type==='Boarder').length,color:T.green,icon:'🏠',fkey:'hostel',fval:'Boarder'},
    {label:'Day Boarders',value:students.filter(s=>s.hostel_type==='Day Boarder').length,color:T.amber,icon:'🌅',fkey:'hostel',fval:'Day Boarder'},
    {label:'Day Scholars',value:students.filter(s=>s.hostel_type==='Day Scholar').length,color:T.text3,icon:'🏫',fkey:'hostel',fval:'Day Scholar'},
    {label:'Male',value:students.filter(s=>s.gender==='Male').length,color:'#3B82F6',icon:'♂'},
    {label:'Female',value:students.filter(s=>s.gender==='Female').length,color:'#EC4899',icon:'♀'},
    {label:'Birthdays',value:students.filter(s=>isBirthdayToday(s.dob)).length,color:T.orange,icon:'🎂'},
    {label:'Fee Dues',value:feeDueCount,color:T.red,icon:'💰',warn:feeDueCount>0},
    {label:'Low Att.',value:longAbsentCount,color:T.red,icon:'📉',warn:longAbsentCount>0},
  ]

  const EXPORT_ITEMS = [
  {
    label: 'Student List (CSV)',
    fn: () => downloadCSV(filtered.map(s => ({
      GCC: s.gcc_no || '',
      Name: s.name || '',
      Batch: s.batch || '',
      Course: s.course || '',
      House: s.house || '',
      Hostel: s.hostel_type || '',
      Status: s.status || '',
      // PII — only for admin/manager
      ...(can.viewPII ? { Phone: s.phone || '', Father: s.father_name || '' } : {}),
      Admission: s.admission_date || '',
    })), `students_${new Date().toISOString().slice(0,10)}.csv`)
  },
  {
    label: 'Student List (PDF)',
    fn: () => exportToPDF('Student List', [
      {key:'gcc_no', label:'GCC'},
      {key:'name',   label:'Name'},
      {key:'batch',  label:'Batch'},
      {key:'course', label:'Course'},
      {key:'house',  label:'House'},
      {key:'status', label:'Status'},
      // Only show phone column to admin/manager
      ...(can.viewPII ? [{key:'phone', label:'Phone'}] : []),
    ], filtered.map(s => ({...s, gcc_no: 'GCC-' + s.gcc_no})))
  },
  {label:'Print Batch List', fn:()=>printBatchList(
  filtered,
  filterBatch!=='All'?filterBatch:filterCourse!=='All'?filterCourse:'',
  can.viewPII  // ← pass permission
)},
  {label:'Photos ZIP (for certificates)', fn:async()=>{
    try{
      showToast(`Preparing photos for ${filtered.filter(s=>s.photo_url).length} students…`,T.navy2)
      const r=await downloadPhotosZip(filtered,(d,n)=>{if(d===n)showToast('Building ZIP…',T.navy2)})
      showToast(`Saved ${r.saved} photos${r.missing?` · ${r.missing} without a photo (see missing.csv)`:''}`,T.green)
    }catch(err){showToast(err.message||'Photo export failed',T.red)}
  }},
  {label:'Fee Dues (CSV)',   fn:()=>downloadCSV(filtered.filter(s=>feeData[s.id]?.dues>0).map(s=>({GCC:s.gcc_no||'',Name:s.name||'',Dues:feeData[s.id]?.dues||0,...(can.viewPII?{Phone:s.phone||''}:{})})),`fee_dues_${new Date().toISOString().slice(0,10)}.csv`)},
  {label:'Attendance (CSV)', fn:()=>downloadCSV(filtered.map(s=>({GCC:s.gcc_no||'',Name:s.name||'',Batch:s.batch||'',Att:attData[s.id]!=null?`${attData[s.id].toFixed(1)}%`:'—'})),`attendance_${new Date().toISOString().slice(0,10)}.csv`)},
  // Parent contacts — admin/manager only
  ...(can.viewPII ? [{
    label: 'Parent Contacts',
    fn: () => downloadCSV(filtered.map(s=>({Name:s.name||'',Father:s.father_name||'',Mother:s.mother_name||'',Phone:s.phone||'',Address:s.address||''})),`parents_${new Date().toISOString().slice(0,10)}.csv`)
  }, {
    // Full biodata — every profile field in one file (for the Mock Test Analyzer
    // "Import ERP biodata" step and for offline records). Admin/manager only.
    label: 'Full Biodata (CSV)',
    fn: () => downloadCSV(filtered.map(s=>({
      GCC: s.gcc_no || '', Name: s.name || '', Gender: s.gender || '', DOB: s.dob || '',
      Caste: s.caste || '', Father: s.father_name || '', Mother: s.mother_name || '',
      Phone: s.phone || '', WhatsApp: s.whatsapp_no || '', 'Emergency Contact': s.emergency_contact || '',
      Address: s.address || '', District: s.district || '', 'Class Name': s.class_name || '',
      Course: s.course || '', Batch: s.batch || '', Session: s.session || '', House: s.house || '',
      Hostel: s.hostel_type || '', Status: s.status || '', 'Admission Date': s.admission_date || '',
      'Medical Notes': s.medical_notes || '', Remarks: s.remarks || '',
    })), `student_biodata_${new Date().toISOString().slice(0,10)}.csv`)
  }] : []),
]

  const ROLE_CFG={admin:{color:T.red,bg:T.redLight,border:T.redBorder},manager:{color:T.amber,bg:T.amberLight,border:T.amberBorder},accounts:{color:T.green,bg:T.greenLight,border:T.greenBorder},teacher:{color:T.sky,bg:T.skyLight,border:T.skyBorder},hostel:{color:T.violet,bg:T.violetLight,border:T.violetBorder},viewer:{color:T.text3,bg:T.surface2,border:T.border}}
  const rc=ROLE_CFG[role]||ROLE_CFG.viewer

  const globalCSS=`
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&display=swap');
    ${CSS_VARS}
    @keyframes toastIn{from{transform:translateX(-50%) translateY(12px);opacity:0}to{transform:translateX(-50%) translateY(0);opacity:1}}
    @keyframes toastDown{from{transform:translateX(-50%) translateY(-14px);opacity:0}to{transform:translateX(-50%) translateY(0);opacity:1}}
    @keyframes slideUp{from{transform:translateY(16px);opacity:0}to{transform:translateY(0);opacity:1}}
    @keyframes slideLeft{from{transform:translateX(24px);opacity:0}to{transform:translateX(0);opacity:1}}
    @keyframes fadeUp{from{transform:translateY(10px);opacity:0}to{transform:translateY(0);opacity:1}}
    @keyframes spin{to{transform:rotate(360deg)}}
    @keyframes stShimmer{0%{background-position:-400px 0}100%{background-position:400px 0}}
    *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
    body{background:var(--bg);font-family:'Plus Jakarta Sans',system-ui,sans-serif;color:var(--text1);-webkit-font-smoothing:antialiased}
    select,input,textarea{background:var(--surface)!important;color:var(--text1)!important;border-color:var(--border2)!important;font-family:inherit}
    select:focus,input:focus,textarea:focus{border-color:${T.navy2}!important;outline:none!important;box-shadow:0 0 0 3px rgba(30,58,110,.14)!important}
    button:focus-visible,[role=button]:focus-visible{outline:2px solid ${T.gold};outline-offset:2px}
    select option{background:var(--surface);color:var(--text1)}
    ::selection{background:${T.goldBorder};color:${T.navy}}
    ::-webkit-scrollbar{width:6px;height:6px}
    ::-webkit-scrollbar-track{background:transparent}
    ::-webkit-scrollbar-thumb{background:var(--border2);border-radius:6px}
    ::-webkit-scrollbar-thumb:hover{background:var(--text4)}
    .st-root h1,.st-root h2,.st-root h3{font-family:${T.serif}}
    .st-hero{position:relative;overflow:hidden;border-radius:22px;color:#fff;background:radial-gradient(90% 140% at 100% 0%,rgba(184,146,58,.28) 0%,transparent 55%),linear-gradient(135deg,#0e203f 0%,${T.navy} 45%,${T.navy2} 100%);box-shadow:0 24px 48px -24px rgba(19,42,79,.55)}
    .st-hero::before{content:'';position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.07) 1px,transparent 1px);background-size:14px 14px;mask-image:linear-gradient(90deg,transparent,#000 70%);-webkit-mask-image:linear-gradient(90deg,transparent,#000 70%);pointer-events:none}
    .st-hero::after{content:'';position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,transparent,${T.gold},transparent)}
    .st-hbtn{display:inline-flex;align-items:center;gap:7px;height:40px;padding:0 16px;border-radius:12px;font:650 13.5px/1 'Plus Jakarta Sans',system-ui,sans-serif;cursor:pointer;white-space:nowrap;transition:transform .12s,background .12s,filter .12s}
    .st-hbtn:hover{transform:translateY(-1px)}
    .st-hbtn.ghost{background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.2)}
    .st-hbtn.ghost:hover{background:rgba(255,255,255,.16)}
    .st-hbtn.gold{background:linear-gradient(180deg,#d4ae58,${T.gold});color:#1a1406;border:1px solid #a37f2e;box-shadow:0 1px 0 rgba(255,255,255,.35) inset,0 8px 18px -8px rgba(184,146,58,.8)}
    .st-hbtn.gold:hover{filter:brightness(1.06)}
    .st-hstat{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:11px 14px;min-width:0;backdrop-filter:blur(4px)}
    .st-tabs{display:flex;gap:6px;padding:6px;background:var(--surface);border:1px solid var(--border);border-radius:14px;box-shadow:var(--shadow);overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}
    .st-tabs::-webkit-scrollbar{display:none}
    .st-tab{display:flex;align-items:center;gap:9px;padding:7px 16px 7px 9px;border:none;border-radius:10px;background:none;cursor:pointer;font:600 13.5px/1 'Plus Jakarta Sans',system-ui,sans-serif;color:var(--text3);white-space:nowrap;transition:background .15s,color .15s}
    .st-tab:hover{color:var(--text1);background:var(--surface2)}
    .st-tab.on{background:linear-gradient(180deg,${T.navy2},${T.navy});color:#fff;box-shadow:0 6px 14px -6px rgba(19,42,79,.6)}
    .st-ti{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:10px;color:#fff;background:linear-gradient(160deg,#1f4e8c,#0b1e3d);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 0 0 1.5px #fff,0 0 0 2.5px #c9a24b;margin-right:2px;transition:transform .15s}
    .st-tab:hover .st-ti{transform:translateY(-1px)}
    .st-tab.on .st-ti{background:linear-gradient(160deg,#d4ae58,#b8923a);color:#1a1406;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 0 0 1.5px rgba(255,255,255,.35)}
    .st-tab.on svg{color:#1a1406}
    .st-tool{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
    .st-kpis{display:flex;gap:10px;overflow-x:auto;-webkit-overflow-scrolling:touch;scroll-snap-type:x proximity;padding:2px 2px 6px;margin:0 -2px;scrollbar-width:thin}
    .st-kpis>.st-kpi{flex:1 0 132px;scroll-snap-align:start}
    .st-filter{position:sticky;top:0;z-index:100;background:color-mix(in srgb,var(--bg) 86%,transparent);backdrop-filter:saturate(1.4) blur(10px);-webkit-backdrop-filter:saturate(1.4) blur(10px);padding:10px 0;margin-bottom:14px;border-bottom:1px solid var(--border)}
    .st-card{transition:transform .18s cubic-bezier(.2,.8,.2,1),box-shadow .18s;animation:fadeUp .3s ease both}
    .st-card:hover{transform:translateY(-4px);box-shadow:0 0 0 1px rgba(201,162,75,.45),0 24px 40px -20px rgba(19,42,79,.6)!important}
    .st-card:hover .st-name{color:${T.navy2}}
    .st-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:16px}
    .st-skel{border-radius:16px;height:268px;border:1px solid var(--border);background:linear-gradient(90deg,var(--surface) 0%,var(--surface2) 40%,var(--surface) 80%);background-size:800px 100%;animation:stShimmer 1.3s linear infinite}
    @media (max-width:640px){.st-kpis{gap:8px}.st-kpis>.st-kpi{flex:0 0 132px}.st-grid{grid-template-columns:1fr;gap:12px}.st-hero{border-radius:18px}.st-tab{padding:9px 12px;font-size:13px}}
    @media (prefers-reduced-motion:reduce){.st-card,.st-card:hover,.st-hbtn:hover{animation:none;transform:none;transition:none}}
  `

  // ─── Render ──────────────────────────────────────────────────────────────────
  return (
    <>
      <style>{globalCSS}</style>
      <ExamDialogHost />
      {toast&&<Toast msg={toast.msg} color={toast.color}/>}
      {undoItem&&<UndoBanner student={undoItem} onUndo={handleUndo} onDismiss={()=>setUndoItem(null)}/>}
      {confirmModal&&<ConfirmModal title={confirmModal.title} message={confirmModal.message} confirmLabel={confirmModal.confirmLabel} danger={confirmModal.danger} onConfirm={confirmModal.onConfirm} onCancel={()=>setConfirmModal(null)}/>}

      <PersonalAccountantButton supabase={supabase} moduleKey="students" isAdmin={isAdminRole(role) || ['admin','Admin'].includes(role)} currentUser={user} isMobile={isMobile} />

      {/* Column picker */}
      {showColPicker&&(
        <Modal onClose={()=>setShowColPicker(false)} width={320} title="Visible Columns">
          {ALL_COLUMNS.map(col=>(
            <label key={col.key} style={{display:'flex',alignItems:'center',gap:12,padding:'10px 0',cursor:'pointer',borderBottom:`1px solid ${T.border}`,minHeight:44}}>
              <input type="checkbox" checked={effectiveCols.includes(col.key)} onChange={e=>saveCol(e.target.checked?[...visibleCols,col.key]:visibleCols.filter(k=>k!==col.key))} style={{accentColor:T.brand,width:16,height:16}}/>
              <span style={{fontSize:13,fontWeight:600,color:T.text2}}>{col.label}</span>
            </label>
          ))}
          <Btn onClick={()=>setShowColPicker(false)} variant='primary' style={{width:'100%',justifyContent:'center',marginTop:14}}>Done</Btn>
        </Modal>
      )}

      {/* Modals */}
      {detailPanel&&<StudentDetailDrawer student={detailPanel} allStudents={students} attData={attData} examData={examData} feeData={feeData} feeHistory={feeHistory} can={can} isAdmin={isAdminRole(role) || ['admin','Admin'].includes(role)} currentUser={user} onClose={()=>setDetailPanel(null)} onEdit={s=>{setEditing(s);setFormOpen(true);setDetailPanel(null);setPageTab('students')}} onPhotoChange={(id,patch)=>{setStudents(prev=>prev.map(x=>x.id===id?{...x,...patch}:x));setDetailPanel(d=>d&&d.id===id?{...d,...patch}:d)}} showToast={showToast} onNavigate={goToModule}/>}
      {feePanel&&<FeeCollectionModal app={feePanel} isAdmin={can.write} currentUser={user} onClose={()=>setFeePanel(null)} onSaved={()=>{setFeePanel(null);loadAll();showToast('Payment recorded!',T.green)}}/>}
      {examEntry&&<ExamScoreModal student={examEntry} can={can} onClose={()=>setExamEntry(null)} onSaved={()=>{setExamEntry(null);loadExamData(students.map(s=>s.id))}} showToast={showToast}/>}
      {attViewer&&<AttendanceViewerModal student={attViewer} onClose={()=>setAttViewer(null)}/>}
      {examViewer&&<ExamViewerModal student={examViewer} onClose={()=>setExamViewer(null)}/>}
      {certStudent&&<CertificateDialog student={certStudent} onClose={()=>setCertStudent(null)}/>}
      {feeViewer&&<FeeViewerModal student={feeViewer} feeData={feeData} feeHistory={feeHistory} onClose={()=>setFeeViewer(null)}/>}
      {showBulkOps&&<BulkOperationsModal students={students} selectedIds={selected} can={can} onClose={()=>setShowBulkOps(false)} onRefresh={loadAll} showToast={showToast}/>}
      {showRollover&&<SessionRolloverWizard students={students} can={can} onClose={()=>setShowRollover(false)} onRefresh={loadAll} showToast={showToast}/>}
      {showBulkFee&&<BulkFeeModal students={students} selectedIds={selected} can={can} currentUser={user} isAdmin={isAdminRole(role)||['admin','administrator','co-admin'].includes(String(role).toLowerCase())} onClose={()=>setShowBulkFee(false)} onSaved={loadAll} showToast={showToast}/>}
      {showBulkScholarship&&<BulkScholarshipWaiverModal students={students} selectedIds={selected} currentUser={user} onClose={()=>setShowBulkScholarship(false)} onSubmitted={clearSel} showToast={showToast}/>}
      {showHouseReassign&&<HouseReassignmentModal students={students} selectedIds={selected} can={can} onClose={()=>setShowHouseReassign(false)} onRefresh={loadAll} showToast={showToast} houseOptions={houseOptions}/>}
      {showMergeDups&&<MergeDuplicatesModal students={students} can={can} onClose={()=>setShowMergeDups(false)} onRefresh={loadAll} showToast={showToast}/>}
      {showReportGen&&<ReportGeneratorModal students={students} feeData={feeData} attData={attData} examData={examData} houseOptions={houseOptions} can={can} role={role} onClose={()=>setShowReportGen(false)} showToast={showToast}/>}

      {/* NOTE: legacy "Quick Attendance" modal removed — it wrote to a
          non-existent "attendance" table and was no longer reachable from
          any button. Mark attendance from the Attendance module itself;
          the card's Attendance button now opens a read-only viewer. */}

      {/* Mobile export bottom sheet */}
      {showExportMenu&&isMobile&&(
        <>
          <div style={{position:'fixed',inset:0,zIndex:99996,background:'rgba(15,23,42,.4)'}} onClick={()=>setShowExportMenu(false)}/>
          <div style={{position:'fixed',bottom:0,left:0,right:0,zIndex:99997,background:T.surface,borderTop:`1px solid ${T.border}`,borderRadius:`${T.r20} ${T.r20} 0 0`,padding:'16px 16px 32px',animation:'slideUp .2s ease'}}>
            <div style={{width:32,height:3,background:T.border2,borderRadius:2,margin:'0 auto 14px',opacity:.6}}/>
            <div style={{fontWeight:700,fontSize:14,color:T.text1,marginBottom:12}}>Export</div>
            {EXPORT_ITEMS.map(item=>(
              <button key={item.label} onClick={()=>{item.fn();setShowExportMenu(false)}} style={{width:'100%',padding:'13px 16px',border:'none',borderBottom:`1px solid ${T.border}`,background:'none',textAlign:'left',fontSize:13,fontWeight:500,cursor:'pointer',color:T.text2,fontFamily:'inherit'}}>
                {item.label}
              </button>
            ))}
            <Btn onClick={()=>setShowExportMenu(false)} style={{width:'100%',justifyContent:'center',marginTop:12}}>Close</Btn>
          </div>
        </>
      )}

      {/* ─── Main Page ─── */}
      <div className="st-root" style={{
        padding:isMobile?'12px 12px 88px':'22px 28px 56px',
        background:T.bg, minHeight:'100vh', color:T.text1,
        fontFamily:"'Plus Jakarta Sans',system-ui,sans-serif",
        maxWidth:1600, margin:'0 auto',
      }}>

        {/* Hero header */}
        <section className="st-hero" style={{padding:isMobile?'18px 16px 16px':'26px 28px 22px',marginBottom:16}}>
          <div style={{position:'relative',display:'flex',alignItems:'flex-start',justifyContent:'space-between',flexWrap:'wrap',gap:16}}>
            <div style={{display:'flex',alignItems:'center',gap:isMobile?12:16,minWidth:0}}>
              <div style={{width:isMobile?46:56,height:isMobile?46:56,borderRadius:16,flexShrink:0,display:'flex',alignItems:'center',justifyContent:'center',background:'linear-gradient(145deg,rgba(233,217,176,.28),rgba(233,217,176,.06))',border:'1px solid rgba(233,217,176,.35)',color:T.goldBorder}}>
                <SIcon.users size={isMobile?22:26}/>
              </div>
              <div style={{minWidth:0}}>
                <div style={{fontSize:10.5,fontWeight:700,textTransform:'uppercase',letterSpacing:'.2em',color:T.goldBorder,marginBottom:6}}>GNSI · Student Registry</div>
                <h1 style={{fontSize:isMobile?26:34,fontWeight:600,color:'#fff',letterSpacing:'-.02em',lineHeight:1,margin:0,fontFamily:T.serif}}>Students</h1>
                <div style={{display:'flex',alignItems:'center',gap:10,marginTop:9,flexWrap:'wrap'}}>
                  <span style={{fontSize:13,color:'rgba(255,255,255,.72)'}}>
                    {loading?'Loading roster…':<><strong style={{color:'#fff'}}>{filtered.length}</strong> of {students.length} students shown</>}
                  </span>
                  <span style={{display:'inline-flex',alignItems:'center',gap:6,padding:'3px 10px',borderRadius:999,fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'.1em',color:T.goldBorder,background:'rgba(184,146,58,.16)',border:'1px solid rgba(233,217,176,.35)'}}>
                    <span style={{width:6,height:6,borderRadius:'50%',background:rc.color}}/>{role}
                  </span>
                </div>
              </div>
            </div>
            <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
              <button className="st-hbtn ghost" onClick={loadAll} title="Refresh"><span style={{display:'inline-flex',animation:loading?'spin .8s linear infinite':'none'}}><SIcon.refresh size={15}/></span>{!isMobile&&'Refresh'}</button>
              <IfCan can={can.write}>
                <button className="st-hbtn gold" onClick={goToAdmissions} title="New students are added through Admissions"><SIcon.plus size={15}/> {isMobile?'Admit':'New Admission'}</button>
              </IfCan>
            </div>
          </div>

          {/* Hero quick stats */}
          <div style={{position:'relative',display:'grid',gridTemplateColumns:isMobile?'repeat(2,minmax(0,1fr))':'repeat(4,minmax(0,1fr))',gap:isMobile?8:12,marginTop:isMobile?16:22}}>
            {(()=>{
              const act=students.filter(s=>s.status==='Active').length
              const attVals=students.map(s=>attData[s.id]).filter(v=>v!=null)
              const avgAtt=attVals.length?attVals.reduce((x,y)=>x+y,0)/attVals.length:null
              const boarders=students.filter(s=>s.hostel_type==='Boarder').length
              return [
                {l:'Active students',v:loading?'—':act,sub:students.length?`${Math.round(act/students.length*100)}% of roster`:'—'},
                {l:'Avg. attendance',v:avgAtt==null?'—':`${avgAtt.toFixed(0)}%`,sub:attVals.length?`${attVals.length} with records`:'No records yet',tone:avgAtt==null?null:avgAtt>=75?'#86efac':'#fca5a5'},
                {l:'Boarders',v:loading?'—':boarders,sub:`${students.filter(s=>s.hostel_type==='Day Scholar').length} day scholars`},
                {l:'Fee dues',v:feeDueCount,sub:feeDueCount?'students pending':'All clear',tone:feeDueCount?'#fcd34d':'#86efac'},
              ].map(h=>(
                <div key={h.l} className="st-hstat">
                  <div style={{fontSize:10,fontWeight:700,textTransform:'uppercase',letterSpacing:'.12em',color:'rgba(255,255,255,.6)',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{h.l}</div>
                  <div style={{fontFamily:T.serif,fontSize:isMobile?22:26,fontWeight:600,color:h.tone||'#fff',marginTop:6,lineHeight:1,fontVariantNumeric:'tabular-nums'}}>{h.v}</div>
                  <div style={{fontSize:11,color:'rgba(255,255,255,.55)',marginTop:5,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{h.sub}</div>
                </div>
              ))
            })()}
          </div>
        </section>

        {/* Page-level tabs — Dashboard / Students / Scholarship / Data Quality */}
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',marginBottom:16}}>
          {(()=>{
            const ALL_PAGE_TABS=[{key:'desk',label:'Desk',short:'Desk',icon:SIcon.search},{key:'courses',label:'Courses',short:'Courses',icon:SIcon.layers},{key:'dashboard',label:'Dashboard',short:'Stats',icon:SIcon.home},{key:'students',label:'All Students',short:'Students',icon:SIcon.users},{key:'courseCheck',label:'Course Check',short:'Check',icon:SIcon.merge,badge:courseIssueCount},{key:'scholarship',label:'Scholarship/Waiver',short:'Waiver',icon:SIcon.fileText},{key:'dataQuality',label:'Data Quality',short:'Quality',icon:SIcon.check}]
            // Phone: five slots in the bottom bar; the rest are one tap away from the Desk tiles
            const PAGE_TABS=isMobile?ALL_PAGE_TABS.filter(t=>['desk','courses','students','courseCheck','dataQuality'].includes(t.key)):ALL_PAGE_TABS
            // Phone: payments-app style bottom navigation instead of the scrolling tab strip
            if(isMobile) return createPortal(
              <nav className="st-bottom" role="tablist" aria-label="Students sections">
                <style>{`.st-bottom{position:fixed;left:0;right:0;bottom:0;z-index:120;display:grid;grid-template-columns:repeat(5,1fr);background:#132a4f;box-shadow:0 -8px 24px rgba(11,30,61,.4);padding:6px 4px calc(6px + env(safe-area-inset-bottom))}
.st-nb{background:none;border:0;display:flex;flex-direction:column;align-items:center;gap:3px;padding:3px 0;font:600 10.5px 'Plus Jakarta Sans',system-ui,sans-serif;color:#b9c3d6;cursor:pointer}
.st-nb .st-bi{display:flex;align-items:center;justify-content:center;width:42px;height:27px;border-radius:10px}
.st-nb.on{color:#fff;font-weight:800}
.st-nb.on .st-bi{background:linear-gradient(180deg,#d4ae58,#b8923a);color:#1a1406;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 4px 10px -4px rgba(184,146,58,.8)}
.st-nb:focus-visible{outline:2px solid #e9d9b0;outline-offset:-2px;border-radius:10px}
.st-pad{height:76px}`}</style>
                {PAGE_TABS.map(t=>(
                  <button key={t.key} role="tab" aria-selected={pageTab===t.key} aria-label={t.label} className={'st-nb'+(pageTab===t.key?' on':'')} onClick={()=>{setPageTab(t.key);window.scrollTo({top:0})}}>
                    <span className="st-bi"><t.icon size={20}/></span><span>{t.short}{t.badge>0?` ·${t.badge}`:''}</span>
                  </button>
                ))}
              </nav>,
              document.body
            )
            return (
              <nav className="st-tabs" role="tablist" style={{maxWidth:'100%'}}>
                {PAGE_TABS.map(t=>{
                  const active=pageTab===t.key
                  return (
                    <button key={t.key} role="tab" aria-selected={active} className={'st-tab'+(active?' on':'')} onClick={()=>setPageTab(t.key)}>
                      <span className="st-ti"><t.icon size={15}/></span>
                      {t.label}{t.badge>0&&<span style={{marginLeft:2,minWidth:18,height:18,padding:'0 5px',borderRadius:99,background:T.red,color:'#fff',fontSize:10.5,fontWeight:800,display:'inline-flex',alignItems:'center',justifyContent:'center'}}>{t.badge}</span>}
                    </button>
                  )
                })}
              </nav>
            )
          })()}

        {/* Action Toolbar */}
        {pageTab==='students'&&(
        <div className="st-tool" style={{overflowX:isMobile?'auto':'visible',WebkitOverflowScrolling:'touch',flexWrap:isMobile?'nowrap':'wrap',maxWidth:'100%',paddingBottom:isMobile?2:0}}>
          <IfCan can={can.export}>
            <div style={{position:'relative'}} ref={exportMenuRef}>
              <Btn onClick={()=>setShowExportMenu(v=>!v)} size='sm'><SIcon.download size={14}/> Export</Btn>
              {showExportMenu&&!isMobile&&(
                <div style={{position:'absolute',right:0,top:'calc(100% + 6px)',background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,boxShadow:T.shadow2,zIndex:9999,minWidth:230,overflow:'hidden',padding:6,animation:'fadeUp .15s ease'}}>
                  <div style={{fontSize:10,fontWeight:700,letterSpacing:'.14em',textTransform:'uppercase',color:T.gold,padding:'6px 10px 8px'}}>Export</div>
                  {EXPORT_ITEMS.map(item=>(
                    <button key={item.label} onClick={()=>{item.fn();setShowExportMenu(false)}} style={{width:'100%',padding:'10px 12px',border:'none',background:'none',textAlign:'left',fontSize:13,fontWeight:500,cursor:'pointer',color:T.text2,borderRadius:T.r6,fontFamily:'inherit',display:'flex',alignItems:'center',gap:8}} onMouseEnter={e=>e.currentTarget.style.background=T.surface2} onMouseLeave={e=>e.currentTarget.style.background='none'}><SIcon.download size={13}/>{item.label}</button>
                  ))}
                </div>
              )}
            </div>
          </IfCan>
          <IfCan can={can.export}>
            <Btn onClick={()=>setShowReportGen(true)} size='sm' style={{color:T.navy2,borderColor:T.goldBorder,background:T.goldLight}}><SIcon.fileText size={14}/> Reports</Btn>
          </IfCan>
          <Btn onClick={()=>setShowDeleted(v=>!v)} size='sm' style={{color:showDeleted?T.red:T.text2,background:showDeleted?T.redLight:T.surface,borderColor:showDeleted?T.redBorder:T.border2}}><SIcon.archive size={14}/> Archive{deleted.length>0?` (${deleted.length})`:''}</Btn>
          <IfCan can={can.write}>
            <Btn onClick={()=>setShowMergeDups(true)} size='sm'><SIcon.merge size={14}/> Merge</Btn>
            <Btn onClick={()=>setShowRollover(true)} size='sm'><SIcon.rotate size={14}/> Rollover</Btn>
          </IfCan>
        </div>
        )}
        </div>

        {pageTab==='desk'&&(
          <StudentsDesk
            students={students} feeData={feeData} attData={attData}
            userName={user?.name||user?.userName||user?.username}
            isMobile={isMobile} counts={deskCounts} canEdit={can.write}
            onOpenDetail={setDetailPanel} onOpenFee={setFeePanel}
            onEdit={s=>{setEditing(s);setFormOpen(true);setPageTab('students')}}
            goTab={setPageTab}
          />
        )}

        {pageTab==='courseCheck'&&(
          <StudentCourseCheck students={students} onQuickSave={handleQuickSave} onBulkFix={handleBulkCourseFix} can={can} isMobile={isMobile}/>
        )}

        {pageTab==='courses'&&(
          <CourseDatabase
            students={students}
            attData={attData}
            examData={examData}
            feeData={feeData}
            can={can}
            isMobile={isMobile}
            onOpenDetail={setDetailPanel}
            onOpenFee={setFeePanel}
            onEdit={s=>{setEditing(s);setFormOpen(true);setPageTab('students')}}
            showToast={showToast}
            onNavigate={goToModule}
          />
        )}

        {pageTab==='dashboard'&&(
          <StudentDashboard
            students={students}
            attData={attData}
            examData={examData}
            feeData={feeData}
            onOpenDetail={setDetailPanel}
            onOpenFee={setFeePanel}
            onNavigate={setPageTab}
          />
        )}

        {pageTab==='dataQuality'&&(
          <DataQualityTab students={students} can={can} onQuickSave={handleQuickSave}/>
        )}

        {pageTab==='scholarship'&&(
          <ScholarshipWaiverBook isAdmin={isAdminRole(role) || ['admin','Admin'].includes(role)} currentUser={user} showToast={showToast} students={students}/>
        )}

        {pageTab==='students'&&(<>
        {/* Archive panel */}
        {showDeleted&&(
          <Card style={{marginBottom:16,border:`1px solid ${T.redBorder}`,animation:'fadeUp .2s ease'}}>
            <div style={{padding:'14px 18px',borderBottom:`1px solid ${T.redBorder}`,background:T.redLight,display:'flex',alignItems:'center',gap:10}}>
              <SIcon.archive size={16}/>
              <div style={{fontWeight:700,color:T.red,fontSize:12,textTransform:'uppercase',letterSpacing:'.12em'}}>Archive · {deleted.length}</div>
              <div style={{flex:1}}/>
              <span style={{fontSize:11.5,color:T.redText}}>Restore brings a record back to the active roster</span>
            </div>
            <div style={{padding:'12px 16px'}}>
              {deleted.length===0?<div style={{color:T.text4,fontSize:13}}>No archived records.</div>
              :deleted.map(s=>(
                <div key={s.id} style={{display:'flex',alignItems:'center',gap:12,padding:'10px 0',borderBottom:`1px solid ${T.border}`,flexWrap:'wrap'}}>
                  <Avatar name={s.name} size={30}/>
                  <div style={{flex:1,minWidth:100}}>
                    <div style={{fontWeight:600,fontSize:13,color:T.text2}}>{s.name}</div>
                    <div style={{fontSize:11,color:T.text4}}>GCC-{s.gcc_no} · Archived {fmtD(s.deleted_at)}</div>
                  </div>
                  <Btn onClick={()=>handleRestore(s)} variant='success' size='sm'>↩ Restore</Btn>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* KPI Strip */}
        <div className="st-kpis" style={{marginBottom:18}}>
          {KPI_ITEMS.map(k=>(
            <KpiCard key={k.label} label={k.label} value={k.value} color={k.color} warn={k.warn} icon={k.icon}
              active={k.fkey==='hostel'?filterHostel===k.fval:k.fkey==='status'?filterStatus===k.fval:false}
              onClick={k.fkey?()=>{if(k.fkey==='hostel'){setFilterHostel(f=>f===k.fval?'All':k.fval);setPage(1)}if(k.fkey==='status'){setFilterStatus(f=>f===k.fval?'All':k.fval);setPage(1)}}:undefined}
            />
          ))}
        </div>

        {/* Form */}
        {formOpen&&editing&&can.write&&<StudentForm onSave={handleSave} onCancel={()=>{setFormOpen(false);setEditing(null)}} editing={editing} allStudents={students} houseOptions={houseOptions} can={can}/>}

        {/* Selection bar */}
        {selected.size>0&&(
          <div style={{display:'flex',alignItems:'center',gap:8,padding:'10px 12px 10px 16px',background:`linear-gradient(135deg,${T.navy},${T.navy2})`,border:`1px solid ${T.navy}`,borderRadius:T.r12,marginBottom:12,flexWrap:'wrap',boxShadow:T.shadow2,position:'sticky',top:8,zIndex:101,animation:'fadeUp .2s ease'}}>
            <span style={{display:'inline-flex',alignItems:'center',justifyContent:'center',minWidth:28,height:28,padding:'0 8px',borderRadius:999,background:T.gold,color:'#1a1406',fontSize:13,fontWeight:800}}>{selected.size}</span>
            <span style={{fontSize:13,fontWeight:600,color:'#fff'}}>selected</span>
            <div style={{flex:1}}/>
            <IfCan can={can.write}>
              <Btn onClick={()=>setShowBulkOps(true)} variant='gold' size='sm'>Bulk Actions</Btn>
              <Btn onClick={()=>setShowHouseReassign(true)} size='sm' style={{color:T.violet,borderColor:T.violetBorder}}>Reassign House</Btn>
            </IfCan>
            <IfCan can={can.fees}>
              <Btn onClick={()=>setShowBulkFee(true)} variant='success' size='sm'>Bulk Fee</Btn>
              <Btn onClick={()=>setShowBulkScholarship(true)} size='sm' style={{color:T.green,borderColor:T.greenBorder}}>Scholarship/Waiver</Btn>
            </IfCan>
            <button onClick={clearSel} aria-label="Clear selection" style={{width:32,height:32,borderRadius:'50%',border:'1px solid rgba(255,255,255,.25)',background:'rgba(255,255,255,.08)',cursor:'pointer',fontSize:16,color:'#fff',display:'flex',alignItems:'center',justifyContent:'center'}}>×</button>
          </div>
        )}

        {/* Sticky filter bar */}
        <div className="st-filter">
          {/* Presets row */}
          <div style={{display:'flex',gap:6,marginBottom:8,overflowX:'auto',WebkitOverflowScrolling:'touch',paddingBottom:2,alignItems:'center'}}>
            <Btn onClick={()=>setShowPresets(v=>!v)} size='sm' style={{flexShrink:0,fontSize:11}}>⭐ Presets{presets.length?` (${presets.length})`:''}</Btn>
            {showPresets&&(
              <>
                {presets.map(p=>(
                  <span key={p.name} style={{display:'inline-flex',alignItems:'center',gap:2,flexShrink:0}}>
                    <Btn onClick={()=>applyPreset(p.filters)} size='sm' style={{fontSize:11}}>{p.name}</Btn>
                    <button onClick={()=>removePreset(p.name)} style={{background:'none',border:'none',cursor:'pointer',color:T.red,fontSize:14,padding:'0 3px',lineHeight:1}}>×</button>
                  </span>
                ))}
                {presets.length<MAX_PRESETS&&(
                  <>
                    <input value={presetName} onChange={e=>setPresetName(e.target.value)} placeholder="Name…" style={{width:90,padding:'4px 8px',borderRadius:T.r6,border:`1px solid ${T.border2}`,fontSize:12,background:T.surface,color:T.text1,fontFamily:'inherit',height:28,flexShrink:0}}/>
                    <Btn onClick={()=>{if(presetName.trim()){savePreset(presetName.trim(),currentFilters);setPresetName('');setShowPresets(false);showToast('Preset saved',T.brand)}}} size='sm' variant='primary' style={{fontSize:11,flexShrink:0}}>Save</Btn>
                  </>
                )}
              </>
            )}
            <Btn onClick={selectAll} size='sm' style={{flexShrink:0,fontSize:11}}>☑ Select Page</Btn>
            {selected.size>0&&<Btn onClick={clearSel} size='sm' style={{flexShrink:0,fontSize:11,color:T.red,borderColor:T.redBorder}}>✕ ({selected.size})</Btn>}
          </div>

          {/* Filters */}
          <div style={{overflowX:'auto',WebkitOverflowScrolling:'touch'}}>
            <div style={{display:'flex',gap:6,alignItems:'center',minWidth:isMobile?'max-content':'auto'}}>
              {/* Search */}
              <div style={{position:'relative',minWidth:200,flex:isMobile?'0 0 220px':1}}>
                <span style={{position:'absolute',left:13,top:'50%',transform:'translateY(-50%)',color:T.text4,pointerEvents:'none',display:'flex'}}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span>
                <input ref={searchRef} value={search}
                  onChange={e=>{setSearch(e.target.value);setPage(1)}}
                  onFocus={()=>setShowRecents(true)}
                  onBlur={()=>setTimeout(()=>setShowRecents(false),150)}
                  onKeyDown={e=>{if(e.key==='Enter'&&search.trim()){addSearch(search.trim());setShowRecents(false)}}}
                  placeholder={isMobile?'Search…':'Name, GCC, phone… (⌘K)'}
                  style={{width:'100%',paddingLeft:38,paddingRight:search?34:12,height:42,borderRadius:T.r10,border:`1px solid ${T.border2}`,fontSize:13.5,background:T.surface,color:T.text1,fontFamily:'inherit',outline:'none',boxShadow:T.shadow}}
                />
                {search&&<button onMouseDown={e=>e.preventDefault()} onClick={()=>{setSearch('');setPage(1);searchRef.current?.focus()}} aria-label="Clear search" style={{position:'absolute',right:8,top:'50%',transform:'translateY(-50%)',width:24,height:24,borderRadius:'50%',border:'none',background:T.surface2,color:T.text3,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center'}}><SIcon.x size={12}/></button>}
                {showRecents&&recentSearches.length>0&&(
                  <div style={{position:'absolute',top:'calc(100% + 6px)',left:0,right:0,background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,boxShadow:T.shadow2,zIndex:999,overflow:'hidden',minWidth:220,animation:'fadeUp .15s ease'}}>
                    <div style={{display:'flex',justifyContent:'space-between',padding:'6px 12px',borderBottom:`1px solid ${T.border}`}}>
                      <span style={{fontSize:10,fontWeight:600,color:T.text4,textTransform:'uppercase',letterSpacing:'.08em'}}>Recent</span>
                      <button onMouseDown={clearSearches} style={{background:'none',border:'none',fontSize:11,color:T.red,cursor:'pointer',fontWeight:600}}>Clear</button>
                    </div>
                    {recentSearches.map(q=>(
                      <button key={q} onMouseDown={()=>{setSearch(q);setShowRecents(false)}} style={{width:'100%',padding:'9px 12px',border:'none',background:'none',textAlign:'left',fontSize:13,cursor:'pointer',color:T.text2,fontFamily:'inherit'}} onMouseEnter={e=>e.currentTarget.style.background=T.surface2} onMouseLeave={e=>e.currentTarget.style.background='none'}>🕐 {q}</button>
                    ))}
                  </div>
                )}
              </div>

              {/* Filter dropdowns */}
              {[
                {val:filterStatus,set:v=>{setFilterStatus(v);setPage(1)},opts:STATUSES,label:'Status'},
                {val:filterCourse,set:v=>{setFilterCourse(v);setPage(1)},opts:COURSES,label:'Course'},
                {val:filterHostel,set:v=>{setFilterHostel(v);setPage(1)},opts:HOSTEL_TYPES,label:'Hostel'},
                {val:filterGender,set:v=>{setFilterGender(v);setPage(1)},opts:GENDERS,label:'Gender'},
                {val:filterSession,set:v=>{setFilterSession(v);setPage(1)},opts:['All',...SESSIONS],label:'Session'},
                {val:filterBatch,set:v=>{setFilterBatch(v);setPage(1)},opts:allBatches,label:'Batch'},
              ].map(f=>(
                <select key={f.label} aria-label={f.label} title={f.label} value={f.val} onChange={e=>f.set(e.target.value)} style={{padding:'7px 10px',borderRadius:T.r10,border:`1px solid ${f.val!=='All'?T.navy2:T.border2}`,fontSize:12.5,fontWeight:f.val!=='All'?700:500,background:f.val!=='All'?T.brandLight:T.surface,color:f.val!=='All'?T.navy2:T.text1,cursor:'pointer',height:42,fontFamily:'inherit',flexShrink:0,boxShadow:T.shadow}}>
                  {f.opts.map(o=><option key={o} value={o}>{o==='All'?`${f.label}: All`:o}</option>)}
                </select>
              ))}

              {hasFilters&&<Btn onClick={clearAllFilters} size='sm' style={{color:T.red,borderColor:T.redBorder,flexShrink:0}}>✕ Clear</Btn>}
              <span style={{fontSize:12,fontWeight:700,color:T.text3,whiteSpace:'nowrap',flexShrink:0,padding:'5px 10px',borderRadius:999,background:T.surface2,border:`1px solid ${T.border}`,fontVariantNumeric:'tabular-nums'}}>{filtered.length}/{students.length}</span>
            </div>
          </div>

          {/* House pills */}
          <div style={{marginTop:6}}>
            <button onClick={()=>setShowHousePills(v=>!v)} style={{fontSize:10,fontWeight:600,color:T.text4,background:'none',border:'none',cursor:'pointer',padding:'2px 0',letterSpacing:'.05em',marginBottom:showHousePills?6:0}}>
              {showHousePills?'▲':'▼'} Filter by House
            </button>
            {showHousePills&&(
              <div style={{display:'flex',gap:5,flexWrap:'nowrap',overflowX:'auto',WebkitOverflowScrolling:'touch',paddingBottom:4}}>
                <button onClick={()=>{setFilterHouse('All');setPage(1)}} style={{padding:'4px 12px',borderRadius:T.r24,border:`1.5px solid ${filterHouse==='All'?T.text1:T.border}`,background:filterHouse==='All'?T.surface2:'transparent',color:filterHouse==='All'?T.text1:T.text3,fontSize:11,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap',flexShrink:0,fontFamily:'inherit'}}>All</button>
                {houseOptions.map(h=>{const c=HOUSE_COLORS[h]||T.text3,active=filterHouse===h;return(
                  <button key={h} onClick={()=>{setFilterHouse(f=>f===h?'All':h);setPage(1)}} style={{padding:'4px 12px',borderRadius:T.r24,border:`1.5px solid ${active?c:`${c}40`}`,background:active?`${c}12`:'transparent',color:active?c:`${c}80`,fontSize:11,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap',flexShrink:0,fontFamily:'inherit'}}>
                    {h} <span style={{opacity:.6,fontSize:10}}>({students.filter(s=>s.house===h).length})</span>
                  </button>
                )})}
              </div>
            )}
          </div>
        </div>

        {/* Student List */}
        {loading?(
          <div className="st-grid" aria-busy="true" aria-label="Loading students">
            {Array.from({length:isMobile?3:8}).map((_,i)=><div key={i} className="st-skel"/>)}
          </div>
        ):filtered.length===0?(
          <div style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',padding:'60px 20px',textAlign:'center'}}>
            <div style={{width:76,height:76,borderRadius:22,background:`linear-gradient(145deg,${T.goldLight},${T.surface})`,border:`1px solid ${T.goldBorder}`,display:'flex',alignItems:'center',justifyContent:'center',fontSize:34,marginBottom:16,boxShadow:T.shadow}}>🎓</div>
            <div style={{fontSize:20,fontWeight:600,color:T.text1,marginBottom:6,fontFamily:T.serif}}>{students.length===0?'No students yet':'No results'}</div>
            <p style={{fontSize:13,color:T.text3,maxWidth:'30ch',lineHeight:1.7,margin:'0 0 20px'}}>{students.length===0?'Students appear here once they are enrolled from Admissions.':'Try adjusting your search or filters.'}</p>
            {can.write&&students.length===0&&<Btn onClick={goToAdmissions} variant='primary'>Go to Admissions</Btn>}
            {students.length>0&&hasFilters&&<Btn onClick={clearAllFilters}>Clear all filters</Btn>}
          </div>
        ):(
          <div className="st-grid">
            {paginated.map(s=>(
              <StudentCard key={s.id} s={s} can={can}
                onEdit={st=>{setEditing(st);setFormOpen(true)}}
                onDelete={handleDelete} onOpenFee={setFeeViewer}
                onOpenDetail={setDetailPanel} onQuickAttend={setAttViewer}
                onExamEntry={setExamViewer} onCertificate={setCertStudent} onClone={handleClone}
                feeData={feeData} attData={attData} examData={examData}
                selected={selected} onSelect={toggleSelect}
              />
            ))}
          </div>
        )}

        {/* Pagination */}
        {!loading&&filtered.length>PAGE_SIZE&&(
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:22,flexWrap:'wrap',gap:10,padding:'10px 12px 10px 16px',background:T.surface,border:`1px solid ${T.border}`,borderRadius:T.r12,boxShadow:T.shadow}}>
            <span style={{fontSize:12.5,color:T.text3,fontVariantNumeric:'tabular-nums'}}>Showing {(page-1)*PAGE_SIZE+1}–{Math.min(page*PAGE_SIZE,filtered.length)} of {filtered.length}</span>
            <div style={{display:'flex',gap:4}}>
              <Btn onClick={()=>setPage(p=>Math.max(1,p-1))} disabled={page===1} size='sm'>←</Btn>
              {Array.from({length:Math.min(isMobile?3:5,totalPages)},(_,i)=>{
                const p=totalPages<=5?i+1:Math.max(1,Math.min(page-2,totalPages-4))+i
                return <button key={p} onClick={()=>setPage(p)} aria-current={page===p?'page':undefined} style={{width:32,height:32,borderRadius:T.r8,border:`1px solid ${page===p?T.navy:T.border}`,fontSize:12.5,fontWeight:700,cursor:'pointer',background:page===p?`linear-gradient(180deg,${T.navy2},${T.navy})`:T.surface,color:page===p?'#fff':T.text3,transition:'all .12s',fontFamily:'inherit'}}>{p}</button>
              })}
              <Btn onClick={()=>setPage(p=>Math.min(totalPages,p+1))} disabled={page===totalPages} size='sm'>→</Btn>
            </div>
          </div>
        )}
        </>)}
      </div>
      {isMobile&&<div style={{height:76}} aria-hidden="true"/>}
    </>
  )
}
