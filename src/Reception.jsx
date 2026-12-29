// Reception.jsx  — GNSI Portal  (Premium v6 · Mobile Card Tables)
// ─────────────────────────────────────────────────────────────────────────────
// NEW IN v5:
//  1. 🔄 Auto-refresh Monitors (60s countdown)
//  2. ⚠️  Critical overdue alert panel (GP + Hostel combined)
//  3. 📤 WhatsApp follow-up button (Enquiry)
//  4. 🔁 Repeat visitor auto-fill (Visitor Book)
//  5. 📊 Daily summary card (printable)
//  6. 🔔 Duplicate detection (gate pass + enquiry)
//  7. 📅 Expected return time on Gate Pass
//  8. 📈 Enquiry source analytics (mini bar chart)
//  9. 🖨️  Export to Excel (all tabs via SheetJS)
// 10. 👥 Campus headcount live counter
// ─────────────────────────────────────────────────────────────────────────────

import { useStudentsSync } from './shared/useStudentsSync'
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { supabase } from './supabase'
import { getActiveStudents } from './studentQueries'
import * as XLSX from 'xlsx'
import { receiptHeader, infoGrid, receiptSheet, receiptDocument, openReceiptWindow, esc } from './premiumReceipt'
import { canonicalBatch, courseOf, COURSE_ORDER } from './courseMap'
import { rebrandReport } from './reportKit'
import ReceptionDonations from './ReceptionDonations'
import { VisitorStudentPanel, CourseInquiryPanel, INQ_DEF, insertResilient, enquiryFromVisit } from './ReceptionVisitorKit'

// ── Design Tokens ─────────────────────────────────────────────────────────────
const C = {
  navy:    '#132a4f',
  navyMid: '#1e3a6e',
  gold:    '#b8923a',
  goldLight:'#e9d9b0',
  goldSoft:'#f6efdc',
  indigo:  '#1e3a6e',
  emerald: '#059669',
  amber:   '#d97706',
  red:     '#dc2626',
  violet:  '#a7771f',
  sky:     '#0284c7',
  teal:    '#0f766e',
  slate: {
    50: '#faf8f3', 100: '#f3f0e8', 200: '#e8e3d8',
    300: '#d9d2c2', 400: '#8a93a6', 500: '#5d6b82',
    600: '#4b5870', 700: '#2e3b52', 800: '#14213d', 900: '#0f1b2e',
  },
}

const font  = "'Plus Jakarta Sans','Inter',system-ui,sans-serif"
const serif = "'Fraunces','Playfair Display',Georgia,serif"

// ── helpers ───────────────────────────────────────────────────────────────────
const fmt     = n => Number(n || 0).toLocaleString('en-IN')
const fmtDate = d => { if (!d) return '—'; return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) }
const today   = () => new Date().toISOString().split('T')[0]
const gccStr  = g => String(parseInt(g) || g || '')
const TABS    = ['Front Desk', 'Student 360°', 'Enquiry', 'Visitor Book', 'Leave Application', 'Gate Pass', 'Parent Items', 'Complaint', 'Donations', 'Monitors']

const RIcon = {
  home:    p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4Z"/></svg>,
  search:  p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>,
  enquiry: p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2Z"/><path d="M9 9h6M9 13h4"/></svg>,
  visitor: p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-6.5 7-6.5s7 2.6 7 6.5"/></svg>,
  leave:   p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M7 3h7l5 5v13H7Z"/><path d="M14 3v5h5M10 13h6M10 17h4"/></svg>,
  gate:    p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M14.5 10h4M14.5 13.5h3"/></svg>,
  items:   p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="m12 3 8 4.5v9L12 21l-8-4.5v-9Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9"/></svg>,
  complaint:p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M4 5h16v11H9l-5 4Z"/><path d="M12 8v4M12 14.5v.01"/></svg>,
  monitor: p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/></svg>,
  s360:    p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="10" r="2.6"/><path d="M7.5 18c1-2 2.6-3 4.5-3s3.5 1 4.5 3"/></svg>,
  print:   p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7Z"/></svg>,
  donation:p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/></svg>,
  more:    p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="currentColor"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg>,
  bell:    p => <svg viewBox="0 0 24 24" width={p?.size||16} height={p?.size||16} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6Z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>,
}
// Tabs grouped the way a front office actually works.
const TAB_META = {
  'Front Desk':        { tabLabel:'Front Desk', short:'Desk', icon:RIcon.home, group:'Desk', desc:'Your command centre — what needs action now, shortcuts and today\'s activity.' },
  'Student 360°':      { short:'360°',     icon:RIcon.s360,      group:'Desk',     desc:'Look up any student — profile, contacts, fees, attendance, movement.' },
  'Monitors':          { short:'Monitors', icon:RIcon.monitor,   group:'Desk',     desc:'Live board of students outside campus, overdue returns and hostel leave.' },
  'Visitor Book':      { tabLabel:'Visitors', short:'Visitors', icon:RIcon.visitor,   group:'Front office', desc:'Sign visitors in and out, print badges, flag follow-ups.' },
  'Enquiry':           { short:'Enquiry',  icon:RIcon.enquiry,   group:'Front office', desc:'Admission enquiries, sources and follow-up dates.' },
  'Complaint':         { tabLabel:'Complaints', short:'Complaint',icon:RIcon.complaint, group:'Front office', desc:'Parent complaints — assign, track and close with a full timeline.' },
  'Donations':         { short:'Donations',icon:RIcon.donation,  group:'Front office', desc:'Donation records with uploaded documents and the amount paid on each.' },
  'Leave Application': { tabLabel:'Leave', short:'Leave',    icon:RIcon.leave,     group:'Student movement', desc:'Parents apply for a student\'s leave; approval issues a gate pass.' },
  'Gate Pass':         { short:'Gate Pass',icon:RIcon.gate,      group:'Student movement', desc:'Issue passes, mark exit and return, catch late returns.' },
  'Parent Items':      { short:'Items',    icon:RIcon.items,     group:'Student movement', desc:'Parcels and items left by parents, house by house.' },
}
const TAB_GROUPS = ['Desk', 'Front office', 'Student movement']
const MOBILE_MAIN = ['Front Desk', 'Visitor Book', 'Gate Pass', 'Parent Items']
const TAB_ICONS = Object.fromEntries(Object.entries(TAB_META).map(([k, v]) => [k, null]))

// ── predefined item catalogue ─────────────────────────────────────────────────
const DEFAULT_ITEMS = [
  'Tiffin Box','Water Bottle','School Bag','Uniform Set','Shoes',
  'Blanket','Pillow','Bedsheet','Towel','Soap / Toiletries',
  'Books','Notebooks','Stationery Kit','Medicine','Money / Cash',
  'Winter Jacket','Sports Kit','Mobile Charger','Umbrella','ID Card',
]

// ── dropdown option sets ─────────────────────────────────────────────────────
const CLASS_OPTIONS    = ['Lakshya A','Lakshya B','Lakshya','Umeed','Udaan','Pragati','Achiever','Leader','Champion']
// A picked student's batch and course in the standard names, so the Class
// box shows them ("UDAAN", "Udaan — ENG", old "Elite" → Udaan) and a blank
// course on a known batch is filled in (Udaan → Foundation).
const classOf = s => canonicalBatch(s?.batch || s?.class_name)
const courseFor = s => s?.course || (courseOf(s) !== 'Unassigned' ? courseOf(s) : '')
const COURSES          = COURSE_ORDER
const HOSTEL_TYPES     = ['Boarder','Day Scholar','Day Boarder']
const SOURCE_OPTIONS   = ['Walk-in','Phone Call','WhatsApp','Referral / Word of Mouth','Facebook / Instagram','Website','Google Search','School Fair / Event','Pamphlet / Poster','Other']
const PURPOSE_OPTIONS  = ['Admission Enquiry','Fee Payment','Meet Student','Meet Principal','Meet Teacher / Staff','Meet Warden','Document Submission','Item Delivery','Parent Teacher Meeting','General Visit','Other']
const MEETING_WITH_OPTIONS = ['Principal','Vice Principal','Admin Office','Reception','Warden','Class Teacher','Subject Teacher','Accountant / Cashier','Counsellor','Other']
const ID_PROOF_OPTIONS = ['Aadhaar Card','Voter ID','Driving License','PAN Card','Passport','Ration Card','Student ID','Other']
const GP_REASON_OPTIONS = ['Medical Emergency','Family Function / Event','Going Home','Weekend Leave','Personal Work','Official / School Duty','Sports / Competition','Other']
const APPROVED_BY_OPTIONS = ['Receptionist','Security']
const HOUSE_OPTIONS    = ['Shiroi','Sangai','Loktak','Kangla','Koubru','Block B','Nongin','Kombirei','Singgarei','Sanarei','Day Scholar','Unassigned']
const RECEIVED_BY_OPTIONS = ['Receptionist','Security']
const HOSTEL_LEAVE_REASONS = ['Weekend Leave','Going Home','Medical','Family Function','Personal Work','Other']
const STAFF_LEAVE_TYPES    = ['Sick Leave','Casual Leave','Earned Leave','Maternity Leave','Paternity Leave','Compensatory Leave','Special Leave','Other']
const STAFF_DEPARTMENTS    = ['Academic','Hostel','Admin','Sports','Accounts','Support Staff','Other']

// ── default form states ───────────────────────────────────────────────────────
const ENQ_DEF  = { student_name:'', parent_name:'', phone:'', class_interest:'', source:'', enquiry_date:today(), follow_up_date:'', status:'New', remarks:'' }
const VIS_DEF  = { visitor_name:'', visitor_relation:'', visitor_count:'1', vehicle_no:'', phone:'', purpose:'', meeting_with:'', in_time:'', out_time:'', visit_date:today(), id_proof:'', remarks:'', visit_category:'', follow_up_required:false, follow_up_date:'', follow_up_status:'None' }
const VISIT_CATEGORY_OPTIONS = ['Admission', 'Fee', 'Complaint', 'Academic', 'Hostel', 'General', 'Other']

const CO_DEF = { parent_name:'', phone:'', student_name:'', gcc_no:'', class_name:'', house:'', category:'', priority:'Normal', subject:'', description:'', assigned_to:'', assigned_role:'' }
const COMPLAINT_CATEGORY_OPTIONS = ['Academic', 'Hostel', 'Food', 'Discipline', 'Fee', 'Staff Conduct', 'Facilities', 'Other']
const COMPLAINT_PRIORITY_OPTIONS = ['Low', 'Normal', 'High', 'Urgent']
const COMPLAINT_ASSIGNED_ROLE_OPTIONS = ['House Master', 'Superintendent', 'Accountant', 'Teacher', 'Administrator', 'Receptionist', 'Other']
const complaintPriorityColor = p => p === 'Urgent' ? C.red : p === 'High' ? '#c2410c' : p === 'Low' ? C.slate[400] : C.amber
const complaintStatusColor = s => s === 'Resolved' ? C.emerald : s === 'Closed' ? C.slate[400] : s === 'Reopened' ? C.red : s === 'In Progress' ? C.amber : C.violet
const GP_DEF   = { student_name:'', class_name:'', course:'', gcc_no:'', house:'', reason:'', exit_date:today(), exit_time:'', expected_return_time:'', return_date:'', responsible_contact:'', approved_by:'', parent_informed:'No', status:'Issued', remarks:'' }
const LA_DEF   = { student_name:'', gcc_no:'', class_name:'', house:'', course:'', reason:'', from_date:today(), to_date:'', responsible_name:'', responsible_phone:'', relation_to_student:'', address:'', applicant_note:'' }
const RELATION_OPTIONS = ['Father','Mother','Guardian','Elder Brother','Elder Sister','Uncle','Aunt','Grandfather','Grandmother','Other']
const PI_DEF   = { parent_name:'', student_name:'', class_name:'', course:'', hostel_type:'', house:'', item_names:[], quantity:'1', received_date:today(), received_by:'', status:'Pending', remarks:'' }
const HOSTEL_LEAVE_DEF = { student_name:'', class_name:'', house:'', course:'', hostel_type:'', departure_date:today(), return_date:'', reason:'', status:'Out', remarks:'' }
const STAFF_LEAVE_DEF  = { staff_name:'', role:'', department:'', leave_type:'', from_date:today(), to_date:'', days:'', approved_by:'', status:'Pending', remarks:'' }

// ── valid status transitions ──────────────────────────────────────────────────
const VALID_TRANSITIONS = {
  Issued:    ['Exited','Returned'],
  Exited:    ['Returned'],
  Out:       ['Returned'],
  Pending:   ['Approved','Delivered'],
  Approved:  ['Returned'],
  Delivered: ['Returned'],
}
const canTransition = (from, to) => (VALID_TRANSITIONS[from] || []).includes(to)

// ── status pill colours ───────────────────────────────────────────────────────
const STATUS_COLORS = {
  New:         { bg:'#e4ebf6', color:'#1e3a6e',  border:'#b7c6e0' },
  'Follow Up': { bg:'#fef9c3', color:'#92400e',  border:'#fde68a' },
  Converted:   { bg:'#dcfce7', color:'#166534',  border:'#86efac' },
  Closed:      { bg:'#f3f0e8', color:'#5d6b82',  border:'#e8e3d8' },
  Issued:      { bg:'#fef3c7', color:'#92400e',  border:'#fde68a' },
  Exited:      { bg:'#fee2e2', color:'#dc2626',  border:'#fca5a5' },
  Returned:    { bg:'#dcfce7', color:'#166534',  border:'#86efac' },
  Pending:     { bg:'#fef9c3', color:'#92400e',  border:'#fde68a' },
  Delivered:   { bg:'#dcfce7', color:'#166534',  border:'#86efac' },
  Active:      { bg:'#dcfce7', color:'#166534',  border:'#86efac' },
  Inactive:    { bg:'#f3f0e8', color:'#5d6b82',  border:'#e8e3d8' },
  Out:         { bg:'#fee2e2', color:'#dc2626',  border:'#fca5a5' },
  Overdue:     { bg:'#fde8d8', color:'#9a3412',  border:'#fdba74' },
  Approved:    { bg:'#dcfce7', color:'#166534',  border:'#86efac' },
}

function Pill({ label }) {
  const c = STATUS_COLORS[label] || { bg:'#f3f0e8', color:'#4b5870', border:'#e8e3d8' }
  return (
    <span style={{
      background: c.bg, color: c.color,
      border: `0.5px solid ${c.border}`,
      padding: '2px 10px', borderRadius: 99,
      fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap',
      fontFamily: font,
    }}>
      {label || '—'}
    </span>
  )
}

// ── shared styles ─────────────────────────────────────────────────────────────
const inp = {
  width: '100%', padding: '11px 13px', borderRadius: 12,
  border: `1px solid ${C.slate[200]}`, fontSize: 13.5, boxShadow: 'inset 0 1px 2px rgba(19,42,79,.04)',
  boxSizing: 'border-box', fontFamily: font, outline: 'none',
  background: '#fff', color: C.slate[800],
  transition: 'border-color .15s, box-shadow .15s',
}
const lbl = {
  display: 'block', marginBottom: 6, fontSize: 10.5,
  fontWeight: 700, color: C.slate[500],
  textTransform: 'uppercase', letterSpacing: '.09em', fontFamily: font,
}
const thS = {
  padding: '11px 14px', textAlign: 'left', fontSize: 10.5,
  fontWeight: 700, color: C.slate[500], borderBottom: `1px solid ${C.slate[200]}`,
  textTransform: 'uppercase', letterSpacing: '.1em', whiteSpace: 'nowrap',
  background: `linear-gradient(180deg,#fcfaf3,${C.slate[100]})`, fontFamily: font,
}
const tdS = {
  padding: '12px 14px', color: C.slate[700], borderBottom: `1px solid ${C.slate[100]}`,
  fontSize: 13, verticalAlign: 'middle', fontFamily: font,
}
const delBtn = {
  background: '#fee2e2', color: C.red,
  border: 'none', padding: '5px 10px',
  borderRadius: 7, cursor: 'pointer', fontSize: 11,
  fontWeight: 700, fontFamily: font,
}

// ── Card primitives ───────────────────────────────────────────────────────────
function Card({ children, style = {}, className }) {
  return (
    <div className={'rx-card rx-rise ' + (className || '').replace('rx-rise', '')} style={{
      background: 'white', borderRadius: 18,
      border: `1px solid ${C.slate[200]}`,
      boxShadow: '0 1px 2px rgba(19,42,79,.05), 0 12px 32px -22px rgba(19,42,79,.35)',
      overflow: 'hidden', ...style,
    }}>
      {children}
    </div>
  )
}

function CardHead({ icon, title, sub, right, accentColor, isMobile }) {
  return (
    <div style={{
      padding: isMobile ? '14px 16px' : '16px 22px',
      borderBottom: `1px solid ${C.slate[200]}`, background: 'linear-gradient(180deg,#fff,#fcfbf7)',
      display: 'flex', alignItems: 'center',
      justifyContent: 'space-between', gap: 8,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
        {icon
          ? <div style={{ width: 36, height: 36, borderRadius: 11, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, background: `linear-gradient(145deg,${C.goldSoft},#fff)`, border: `1px solid ${C.goldLight}`, boxShadow: '0 6px 14px -8px rgba(138,97,24,.7)' }}>{icon}</div>
          : <div style={{ width: 4, alignSelf: 'stretch', minHeight: 26, background: accentColor || `linear-gradient(180deg,${C.gold},${C.goldLight})`, borderRadius: 4, flexShrink: 0, boxShadow: '0 0 10px rgba(184,146,58,.5)' }} />}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: isMobile ? 15 : 16.5, fontWeight: 600, color: C.slate[900], lineHeight: 1.25, fontFamily: serif }}>
            {title}
          </div>
          {sub && <div style={{ fontSize: 11.5, color: C.slate[500], marginTop: 2, fontFamily: font }}>{sub}</div>}
        </div>
      </div>
      {right && (
        <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexShrink: 0, flexWrap: 'wrap' }}>
          {right}
        </div>
      )}
    </div>
  )
}

// ── Btn ───────────────────────────────────────────────────────────────────────
function Btn({ children, onClick, disabled, variant = 'primary', small, style = {} }) {
  const base = {
    borderRadius: small ? 9 : 12, border: 'none', fontFamily: font,
    fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer',
    fontSize: small ? 11 : 13, padding: small ? '6px 12px' : '10px 20px',
    transition: 'all .14s', display: 'inline-flex', alignItems: 'center',
    justifyContent: 'center', gap: 6, flexShrink: 0, minHeight: small ? 32 : 40,
    WebkitTapHighlightColor: 'transparent',
  }
  const vars = {
    primary:  { background: disabled ? C.slate[200] : `linear-gradient(180deg,${C.navyMid},${C.navy})`, color: disabled ? C.slate[400] : 'white', boxShadow: disabled ? 'none' : '0 6px 14px -8px rgba(19,42,79,.7)' },
    success:  { background: disabled ? C.slate[200] : C.emerald, color: 'white' },
    danger:   { background: '#fee2e2', color: C.red, border: `0.5px solid #fca5a5` },
    ghost:    { background: C.slate[50], color: C.slate[600], border: `0.5px solid ${C.slate[200]}` },
    amber:    { background: '#fef3c7', color: '#92400e', border: `0.5px solid #fde68a` },
    navy:     { background: `linear-gradient(180deg,${C.navyMid},${C.navy})`, color: C.goldLight },
    whatsapp: { background: '#25d366', color: 'white' },
  }
  return (
    <button onClick={disabled ? undefined : onClick} disabled={disabled}
      style={{ ...base, ...vars[variant], ...style }}>
      {children}
    </button>
  )
}

function SaveBtn({ label, saving }) {
  return (
    <button type="submit" disabled={saving} className="rx-save"
      style={{
        marginTop: 18, background: saving ? C.slate[200] : `linear-gradient(180deg,${C.navyMid},${C.navy})`,
        color: saving ? C.slate[400] : 'white', padding: '13px 24px', boxShadow: saving ? 'none' : '0 10px 22px -12px rgba(19,42,79,.8)',
        borderRadius: 14, border: '1px solid rgba(233,217,176,.35)', fontWeight: 700, fontSize: 14, letterSpacing: '.02em',
        cursor: saving ? 'not-allowed' : 'pointer', fontFamily: font,
        width: '100%', minHeight: 46, transition: 'all .15s',
      }}>
      {saving ? 'Saving…' : label}
    </button>
  )
}

function MiniBar({ pct }) {
  const color = pct >= 75 ? C.emerald : pct >= 50 ? C.amber : C.red
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, height: 5, background: C.slate[100], borderRadius: 999, overflow: 'hidden', minWidth: 48 }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 999, transition: 'width .4s' }} />
      </div>
      <span style={{ fontSize: 12, fontWeight: 700, color, minWidth: 34 }}>{pct}%</span>
    </div>
  )
}

function useIsMobile() {
  const [mob, setMob] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)')
    const h = e => setMob(e.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [])
  return mob
}

const grid2 = mob => ({ display: 'grid', gridTemplateColumns: mob ? '1fr' : '1fr 1fr', gap: 12 })
const span2 = { gridColumn: '1 / -1' }

function buildIndex(students) {
  return students.map(s => ({
    s,
    key: [s.name, s.gcc_no, s.admission_no, s.batch, s.house, s.phone, s.father_name]
      .filter(Boolean).map(v => String(v).toLowerCase()).join('\x00'),
  }))
}

// ── FEATURE 9: Export to Excel ────────────────────────────────────────────────
function exportToExcel(rows, columns, sheetName) {
  if (!rows.length) { alert('No data to export.'); return }
  const headers = columns.map(c => c.label)
  const data = rows.map(row => columns.map(c => {
    const val = row[c.key]
    if (c.key === 'enquiry_date' || c.key === 'visit_date' || c.key === 'exit_date' || c.key === 'received_date' || c.key === 'departure_date' || c.key === 'from_date' || c.key === 'to_date') return fmtDate(val)
    return val ?? ''
  }))
  const ws = XLSX.utils.aoa_to_sheet([headers, ...data])
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName)
  XLSX.writeFile(wb, `GNSI_${sheetName}_${today()}.xlsx`)
}

// ── FEATURE 5: Daily Summary Print ───────────────────────────────────────────
function printDailySummary({ enquiries, visitors, gatePasses, parentItems, students }) {
  const d = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })
  const t = today()
  const todayEnq  = enquiries.filter(e => e.enquiry_date === t)
  const todayVis  = visitors.filter(v => v.visit_date === t)
  const todayGP   = gatePasses.filter(g => g.exit_date === t)
  const outsideNow = gatePasses.filter(g => g.status === 'Issued' || g.status === 'Exited')
  const pendingItems = parentItems.filter(p => p.status === 'Pending')
  const followUpDue  = enquiries.filter(e => e.follow_up_date === t && e.status !== 'Converted' && e.status !== 'Closed')

  const tableRows = (arr, cols) => arr.length === 0
    ? `<tr><td colspan="${cols}" style="text-align:center;color:#8a93a6;padding:12px">No records</td></tr>`
    : arr.map(r => cols === 4
        ? `<tr><td>${r.student_name || '—'}</td><td>${r.reason || '—'}</td><td>${r.exit_time || '—'}</td><td style="font-weight:700;color:${r.status==='Returned'?'#166534':'#dc2626'}">${r.status}</td></tr>`
        : cols === 3
        ? `<tr><td>${r.visitor_name}</td><td>${r.purpose}</td><td>${r.in_time || '—'} – ${r.out_time || 'inside'}</td></tr>`
        : `<tr><td>${r.student_name || '—'}</td><td>${r.parent_name || '—'}</td><td>${r.phone || '—'}</td><td>${r.status}</td></tr>`
      ).join('')

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Daily Summary — ${d}</title>
<style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Georgia,serif;padding:32px;color:#14213d}
.hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #132a4f;padding-bottom:14px;margin-bottom:20px}
.inst{font-size:17px;font-weight:700;color:#132a4f}.sub{font-size:11px;color:#5d6b82;margin-top:3px}
.title{font-size:20px;font-weight:800;color:#132a4f;margin-bottom:18px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px}
.stat{background:#faf8f3;border:1px solid #e8e3d8;border-radius:10px;padding:12px 14px;text-align:center}
.sl{font-size:10px;color:#8a93a6;text-transform:uppercase;letter-spacing:.07em;margin-bottom:4px}
.sv{font-size:24px;font-weight:800;color:#132a4f}
.section{margin-bottom:22px}
.sh{font-size:13px;font-weight:800;color:#132a4f;text-transform:uppercase;letter-spacing:.06em;margin-bottom:8px;border-left:3px solid #132a4f;padding-left:10px}
table{width:100%;border-collapse:collapse;font-size:12px}
th{background:#132a4f;color:rgba(255,255,255,.8);padding:8px 10px;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.05em}
td{padding:8px 10px;border-bottom:1px solid #f3f0e8}
.sig{display:flex;justify-content:space-between;margin-top:36px;padding-top:20px;border-top:1px solid #e8e3d8}
.sb{text-align:center}.sl2{width:140px;border-top:1.5px solid #132a4f;margin:0 auto 6px}.st{font-size:11px;color:#5d6b82}
.ftr{margin-top:24px;text-align:center;font-size:10px;color:#8a93a6}
@media print{body{padding:16px}}</style></head><body>
<div class="hdr"><div><div class="inst">Guidance Navodaya &amp; Sainik Institute</div><div class="sub">Khangabok, Thoubal, Manipur — 795128</div></div><div style="text-align:right"><div style="font-size:10px;color:#8a93a6">Daily Summary</div><div style="font-weight:700;font-size:14px">${d}</div></div></div>
<div class="title">📋 Reception Daily Summary Report</div>
<div class="stats">
  <div class="stat"><div class="sl">Today's Enquiries</div><div class="sv">${todayEnq.length}</div></div>
  <div class="stat"><div class="sl">Today's Visitors</div><div class="sv">${todayVis.length}</div></div>
  <div class="stat"><div class="sl">Gate Passes Issued</div><div class="sv">${todayGP.length}</div></div>
  <div class="stat"><div class="sl">Students Outside</div><div class="sv" style="color:${outsideNow.length>0?'#dc2626':'#059669'}">${outsideNow.length}</div></div>
</div>
${followUpDue.length > 0 ? `<div class="section"><div class="sh">⚠ Follow-ups Due Today (${followUpDue.length})</div><table><tr><th>Student</th><th>Parent</th><th>Phone</th><th>Status</th></tr>${tableRows(followUpDue, 4)}</table></div>` : ''}
<div class="section"><div class="sh">Today's Gate Passes (${todayGP.length})</div><table><tr><th>Student</th><th>Reason</th><th>Exit Time</th><th>Status</th></tr>${tableRows(todayGP, 4)}</table></div>
<div class="section"><div class="sh">Today's Visitors (${todayVis.length})</div><table><tr><th>Visitor</th><th>Purpose</th><th>In – Out</th></tr>${tableRows(todayVis, 3)}</table></div>
${pendingItems.length > 0 ? `<div class="section"><div class="sh">📦 Pending Parent Items (${pendingItems.length})</div><table><tr><th>Student</th><th>Parent</th><th>Phone</th><th>Status</th></tr>${tableRows(pendingItems, 4)}</table></div>` : ''}
<div class="sig"><div class="sb"><div class="sl2"></div><div class="st">Receptionist</div></div><div class="sb"><div class="sl2"></div><div class="st">Security In-Charge</div></div><div class="sb"><div class="sl2"></div><div class="st">Principal</div></div></div>
<div class="ftr">GNSI Reception · Daily Summary · Computer Generated · ${d}</div></body></html>`

  const pw = window.open('', '_blank', 'width=820,height=900')
  if (!pw) return
  pw.document.write(rebrandReport(html, { title: 'Reception Daily Summary', drop: ['.hdr', '.title', '.ftr'] })); pw.document.close(); setTimeout(() => pw.print(), 450)
}

// ── FEATURE 8: Enquiry Source Analytics ──────────────────────────────────────
function EnquirySourceChart({ enquiries }) {
  const counts = useMemo(() => {
    const c = {}
    enquiries.forEach(e => { if (e.source) c[e.source] = (c[e.source] || 0) + 1 })
    return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 8)
  }, [enquiries])

  if (!counts.length) return null
  const max = counts[0][1]
  const COLORS = [C.navy, C.indigo, C.violet, C.sky, C.teal, C.emerald, C.amber, C.red]

  return (
    <Card style={{ marginBottom: 14 }}>
      <CardHead icon="📈" title="Enquiry Sources" sub="Where are leads coming from?" />
      <div style={{ padding: '14px 20px' }}>
        {counts.map(([source, count], i) => (
          <div key={source} style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: C.slate[700], fontFamily: font }}>{source}</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: COLORS[i % COLORS.length], fontFamily: font }}>{count}</span>
            </div>
            <div style={{ height: 8, background: C.slate[100], borderRadius: 99, overflow: 'hidden' }}>
              <div style={{ width: `${(count / max) * 100}%`, height: '100%', background: COLORS[i % COLORS.length], borderRadius: 99, transition: 'width .5s ease' }} />
            </div>
          </div>
        ))}
        <div style={{ marginTop: 10, fontSize: 11, color: C.slate[400], fontFamily: font }}>Total enquiries: {enquiries.length}</div>
      </div>
    </Card>
  )
}

// ── FEATURE 10: Campus Headcount ──────────────────────────────────────────────
function CampusHeadcount({ students, gatePasses, hlRecords }) {
  const outsideGP  = gatePasses.filter(g => g.status === 'Issued' || g.status === 'Exited').length
  const outsideHL  = (hlRecords || []).filter(r => r.status === 'Out').length
  const totalAway  = outsideGP + outsideHL
  const total      = students.length
  const onCampus   = Math.max(0, total - totalAway)
  const pct        = total > 0 ? Math.round((onCampus / total) * 100) : 100

  return (
    <div className="rx-rise" style={{ position: 'relative', overflow: 'hidden', background: 'radial-gradient(80% 140% at 100% 0%,rgba(184,146,58,.25),transparent 55%),linear-gradient(135deg,#0e203f 0%,#132a4f 55%,#1e3a6e 100%)', borderRadius: 20, padding: '18px 22px', border: '1px solid rgba(233,217,176,.22)', boxShadow: '0 22px 44px -26px rgba(19,42,79,.7)' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 2, background: `linear-gradient(90deg,transparent,${C.gold},transparent)` }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, color: C.gold, textTransform: 'uppercase', letterSpacing: '.1em', fontFamily: font }}>👥 Campus Headcount</div>
          <div style={{ fontSize: 38, fontWeight: 600, color: 'white', fontFamily: serif, marginTop: 4, lineHeight: 1 }}>{onCampus} <span style={{ fontSize: 14, color: 'rgba(255,255,255,.5)', fontWeight: 400 }}>/ {total}</span></div>
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,.6)', marginTop: 2, fontFamily: font }}>students on campus right now</div>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ textAlign: 'center', background: 'rgba(255,255,255,.07)', border: '1px solid rgba(255,255,255,.12)', borderRadius: 14, padding: '10px 16px' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#fca5a5', fontFamily: font }}>{outsideGP}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,.5)', fontFamily: font }}>Gate Pass Out</div>
          </div>
          <div style={{ textAlign: 'center', background: 'rgba(255,255,255,.07)', border: '1px solid rgba(255,255,255,.12)', borderRadius: 14, padding: '10px 16px' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#fde68a', fontFamily: font }}>{outsideHL}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,.5)', fontFamily: font }}>Hostel Leave</div>
          </div>
          <div style={{ textAlign: 'center', background: 'rgba(255,255,255,.07)', border: '1px solid rgba(255,255,255,.12)', borderRadius: 14, padding: '10px 16px' }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: '#86efac', fontFamily: font }}>{pct}%</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,.5)', fontFamily: font }}>Attendance</div>
          </div>
        </div>
      </div>
      <div style={{ marginTop: 12, height: 6, background: 'rgba(255,255,255,.15)', borderRadius: 99, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: pct >= 90 ? C.emerald : pct >= 75 ? C.amber : C.red, borderRadius: 99, transition: 'width .6s ease' }} />
      </div>
    </div>
  )
}

// ── FEATURE 2: Critical Overdue Alert Panel ───────────────────────────────────
function CriticalAlertPanel({ gatePasses, hlRecords, mob }) {
  const overdueGP = gatePasses.filter(g => (g.status === 'Issued' || g.status === 'Exited') && elapsedLabel(g).color === C.red)
  const overdueHL = (hlRecords || []).filter(r => r.status === 'Out' && r.return_date && r.return_date < today())

  if (!overdueGP.length && !overdueHL.length) return null

  return (
    <div style={{ background: '#fee2e2', border: `1.5px solid #fca5a5`, borderRadius: 16, padding: mob ? '12px 14px' : '14px 18px', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 18 }}>🚨</span>
        <span style={{ fontSize: 14, fontWeight: 800, color: C.red, fontFamily: font }}>Critical Alerts — Immediate Action Required</span>
      </div>
      {overdueGP.map(g => (
        <div key={g.id} style={{ background: 'white', borderRadius: 10, padding: '9px 12px', marginBottom: 7, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <div>
            <span style={{ fontWeight: 700, color: C.red, fontSize: 13, fontFamily: font }}>🪪 {g.student_name}</span>
            <span style={{ fontSize: 11, color: C.slate[500], marginLeft: 8, fontFamily: font }}>{g.class_name} · Left: {g.exit_time || fmtDate(g.exit_date)}</span>
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: C.red, background: '#fee2e2', padding: '2px 9px', borderRadius: 99, fontFamily: font }}>⏱ {elapsedLabel(g).label} overdue</span>
        </div>
      ))}
      {overdueHL.map(r => (
        <div key={r.id} style={{ background: 'white', borderRadius: 10, padding: '9px 12px', marginBottom: 7, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <div>
            <span style={{ fontWeight: 700, color: '#92400e', fontSize: 13, fontFamily: font }}>🏠 {r.student_name}</span>
            <span style={{ fontSize: 11, color: C.slate[500], marginLeft: 8, fontFamily: font }}>Hostel leave · Due: {fmtDate(r.return_date)}</span>
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#92400e', background: '#fef3c7', padding: '2px 9px', borderRadius: 99, fontFamily: font }}>OVERDUE</span>
        </div>
      ))}
    </div>
  )
}

// ── Print functions ───────────────────────────────────────────────────────────
function printItemInvoice(item) {
  const invoiceNo = `PI-${String(item.id || Date.now()).slice(-8).toUpperCase()}`
  const body = `
    <div class="wrap">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:12px">
        <div><div class="l">Invoice No.</div><div class="mono" style="font-size:17px;font-weight:700;color:#0B1E3D;margin-top:2px">${esc(invoiceNo)}</div></div>
        <div style="text-align:right"><div class="l">Date Received</div><div style="font-size:13px;font-weight:700;margin-top:2px">${esc(fmtDate(item.received_date))}</div></div>
      </div>
      ${infoGrid([
        [['Student Name', esc(item.student_name), 2], ['Class / Batch', esc(item.class_name || '—')], ['Course', esc(item.course || '—')]],
        [['Hostel Type', esc(item.hostel_type || '—')], ['Parent Name', esc(item.parent_name || '—'), 2], ['House / Block', esc(item.house || '—')]],
        [['Date Received', esc(fmtDate(item.received_date)), 2], ['Received By', esc(item.received_by || '—'), 2]],
      ])}
      <table class="items"><thead><tr><th style="width:40px">Sl.</th><th>Item Description</th><th style="width:100px">Quantity</th><th style="width:130px">Status</th></tr></thead>
        <tbody><tr><td>1</td><td style="font-weight:700">${esc(item.item_name)}</td><td>${esc(item.quantity || '1')}</td><td style="font-weight:700;color:#7A5A14">${esc(item.status)}</td></tr></tbody></table>
      <div class="words"><span class="l" style="margin-right:6px">Current status:</span><b>${esc(item.status)}</b>${item.remarks ? `<div style="font-size:11px;color:#475569;margin-top:4px">${esc(item.remarks)}</div>` : ''}</div>
      <div class="foot" style="padding-top:40px">
        <div class="sig"><div class="line"></div><div class="l">Parent / Guardian</div></div>
        <div class="sig"><div class="line"></div><div class="l">Received By (Staff)</div></div>
        <div class="sig"><div class="line"></div><div class="l">Warden / HOD</div></div>
      </div>
    </div>`
  const title = `Item Invoice — ${item.student_name || ''}`
  openReceiptWindow(title, receiptDocument(title, receiptSheet(receiptHeader('PARENT ITEM RECEIPT', 'PARENT ITEMS') + body, undefined, `GNSI · Parent Item Invoice · ${esc(item.student_name)}`), { extraCss: '.foot .sig{min-width:0;flex:1;padding:0 10px}', printLabel: '🖨 Print invoice' }))
}

// Fixed WhatsApp number for record deliveries — not per-record, a single
// front-desk/records number. Opens wa.me with a pre-filled message; wa.me
// links cannot auto-attach files (WhatsApp gives no browser-side API for
// that), so the message text carries the reference details and the staff
// member manually attaches the printed PDF from their downloads/print dialog.
const RECORDS_WHATSAPP_NUMBER = '916009195708'

function sendToWhatsApp(message) {
  const url = `https://wa.me/${RECORDS_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`
  window.open(url, '_blank')
}

function printLeaveApplication(item, printedByName) {
  const d = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  const t = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  const refNo = `GNSI/LA/${(item.gcc_no || '0000')}/${String(item.id).padStart(4, '0')}`
  const statusInk = item.status === 'Approved' ? '#047857' : item.status === 'Rejected' ? '#B42318' : '#9A5B00'
  const body = `
    <div class="wrap">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:12px">
        <div><div class="l">Ref. No.</div><div class="mono" style="font-size:15px;font-weight:700;color:#0B1E3D;margin-top:2px">${esc(refNo)}</div></div>
        <div style="text-align:center"><span style="display:inline-block;font-size:11px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;padding:4px 16px;border:1.5px solid ${statusInk};color:${statusInk};border-radius:999px">${esc(item.status)}</span></div>
        <div style="text-align:right"><div class="l">Date Issued</div><div style="font-size:13px;font-weight:700;margin-top:2px">${esc(d)}</div></div>
      </div>
      <div class="sect">I. Student particulars</div>
      ${infoGrid([
        [['Student name', esc(item.student_name), 2], ['GCC number', esc(item.gcc_no)]  , ['Class', esc(item.class_name)]],
        [['House', esc(item.house), 4]],
      ])}
      <div class="sect">II. Leave particulars</div>
      ${infoGrid([
        [['Reason for leave', esc(item.reason), 4]],
        [['Leave period', `${esc(fmtDate(item.from_date))} &nbsp;to&nbsp; ${esc(fmtDate(item.to_date))}`, 4]],
        ...(item.applicant_note ? [[['Additional note', esc(item.applicant_note), 4]]] : []),
      ])}
      <div class="sect">III. Responsible person / guardian particulars</div>
      ${infoGrid([
        [['Name of responsible person', esc(item.responsible_name), 2], ['Relation with student', esc(item.relation_to_student)], ['Contact number', esc(item.responsible_phone)]],
        [['Address', esc(item.address), 4]],
        [['Submitted by (staff)', esc(item.submitted_by), 4]],
      ])}
      <div class="words" style="font-style:italic;line-height:1.6;margin-top:12px">I hereby declare that the above information is accurate to the best of my knowledge and that the leave is being taken with full awareness of the rules and responsibilities of the institution. I undertake to abide by the leave policy of Guidance Navodaya &amp; Sainik Institute at all times.</div>
      ${item.status !== 'Pending' ? `<div class="note" style="margin-top:10px;text-align:center;font-style:italic">This application was ${esc(String(item.status).toLowerCase())} by ${esc(item.reviewed_by || '—')}${item.reviewer_role ? ', ' + esc(item.reviewer_role) : ''}, on ${esc(fmtDate(item.reviewed_at))}.${item.rejection_reason ? ' Reason: ' + esc(item.rejection_reason) + '.' : ''}</div>` : ''}
      <div class="foot" style="padding-top:36px">
        <div class="sig"><div class="line"></div><div class="who">${esc(item.responsible_name || 'Signature')}</div><div class="l">Parent / Guardian</div></div>
        <div class="sig"><div class="line"></div><div class="who">&nbsp;</div><div class="l">House Master / Mistress</div></div>
        <div class="sig"><div class="line"></div><div class="who">&nbsp;</div><div class="l">Superintendent / Administrator</div></div>
      </div>
    </div>`
  const title = `Leave Application — ${refNo}`
  openReceiptWindow(title, receiptDocument(title, receiptSheet(receiptHeader('STUDENT LEAVE APPLICATION', 'OFFICIAL RECORD') + body, `Printed by ${esc(printedByName || 'Staff')} · ${esc(d)} ${esc(t)}`, esc(refNo)), { extraCss: '.sect{margin:12px 0 5px;font-size:9.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#7A5A14}.foot .sig{min-width:0;flex:1;padding:0 10px}', printLabel: '🖨 Print application' }))
}

function sendLeaveApplicationToWhatsApp(item) {
  const refNo = `GNSI/LA/${(item.gcc_no || '0000')}/${String(item.id).padStart(4, '0')}`
  const msg = `📝 LEAVE APPLICATION — GNSI\n\n` +
    `Ref. No.: ${refNo}\n` +
    `Status: ${item.status}\n\n` +
    `Student: ${item.student_name}\n` +
    `GCC No.: ${item.gcc_no || '—'}\n` +
    `Class: ${item.class_name || '—'}${item.house ? ' · ' + item.house : ''}\n` +
    `Reason: ${item.reason}\n` +
    `Leave period: ${fmtDate(item.from_date)} to ${fmtDate(item.to_date)}\n\n` +
    `Responsible person: ${item.responsible_name || '—'} (${item.relation_to_student || '—'})\n` +
    `Contact: ${item.responsible_phone || '—'}\n\n` +
    `(Printed copy to follow — attach PDF here)\n\n` +
    `Guidance Navodaya & Sainik Institute\nKhangabok, Thoubal`
  sendToWhatsApp(msg)
}

function printGatePass(item) {
  const body = `
    <div class="wrap">
      ${infoGrid([
        [['Student Name', esc(item.student_name), 2], ['GCC No.', esc(item.gcc_no || '—')], ['Class', esc(item.class_name || '—')]],
        [['House', esc(item.house || '—')], ['Course', esc(item.course || '—')], ['Reason', esc(item.reason), 2]],
        [['Exit Date & Time', `${esc(fmtDate(item.exit_date))}${item.exit_time ? ' · ' + esc(item.exit_time) : ''}`, 2], ['Return Date', `${item.return_date ? esc(fmtDate(item.return_date)) : '—'}${item.expected_return_time ? ' · ' + esc(item.expected_return_time) : ''}`, 2]],
        [['Responsible Person', esc(item.responsible_contact || '—'), 2], ['Approved By', esc(item.approved_by || '—')], ['Parent Informed', esc(item.parent_informed)]],
        [['Remarks', esc(item.remarks || '—'), 4]],
      ])}
      <div class="foot" style="padding-top:60px">
        <div class="sig"><div class="line"></div><div class="l">Student Signature</div></div>
        <div class="sig"><div class="line"></div><div class="l">Class Teacher</div></div>
        <div class="sig"><div class="line"></div><div class="l">Principal / Warden</div></div>
      </div>
    </div>`
  openReceiptWindow('Gate Pass', receiptDocument('Gate Pass', receiptSheet(receiptHeader('STUDENT GATE PASS', 'GATE PASS') + body, undefined, 'GNSI · Gate Pass · Computer generated'), { extraCss: '.foot .sig{min-width:0;flex:1;padding:0 10px}', printLabel: '🖨 Print pass' }))
}

function sendGatePassToWhatsApp(item) {
  const msg = `🪪 GATE PASS — GNSI\n\n` +
    `Student: ${item.student_name}\n` +
    `GCC No.: ${item.gcc_no || '—'}\n` +
    `Class: ${item.class_name || '—'}${item.house ? ' · ' + item.house : ''}\n` +
    `Reason: ${item.reason}\n` +
    `Exit: ${fmtDate(item.exit_date)}${item.exit_time ? ' · ' + item.exit_time : ''}\n` +
    `Return: ${item.return_date ? fmtDate(item.return_date) : '—'}${item.expected_return_time ? ' · ' + item.expected_return_time : ''}\n` +
    `Status: ${item.status}\n\n` +
    `(Printed copy to follow — attach PDF here)\n\n` +
    `Guidance Navodaya & Sainik Institute\nKhangabok, Thoubal`
  sendToWhatsApp(msg)
}

function printVisitorBadge(item) {
  const row = (k, v) => `<div class="row"><span class="rk">${k}</span><span class="rv">${esc(v || '—')}</span></div>`
  const badge = `<div class="sheet" style="width:320px;min-height:0;margin:0 auto">
    <div class="top" style="flex-direction:column;text-align:center;padding:14px 12px 10px;gap:2px"><div class="name" style="font-size:15px">Guidance Navodaya &amp; Sainik Institute</div><div class="tagline">Khangabok · Thoubal · Manipur</div></div>
    <div class="band" style="justify-content:center"><span class="t">VISITOR PASS</span></div><div class="accent"></div>
    <div style="padding:16px 18px"><div class="logo" style="border-radius:50%;margin:0 auto 10px;width:56px;height:56px;font-size:24px">${esc((item.visitor_name || 'V')[0].toUpperCase())}</div>
      <div style="text-align:center;font-size:17px;font-weight:800;color:#0B1E3D">${esc(item.visitor_name)}</div><div style="text-align:center;font-size:12px;color:#475569;margin:3px 0 12px">${esc(item.purpose)}</div>
      ${row('Meeting With', item.meeting_with)}${row('Visit Date', fmtDate(item.visit_date))}${row('In Time', item.in_time)}${row('Phone', item.phone)}${row('ID Proof', item.id_proof)}</div>
    <div class="bottom" style="justify-content:center">Computer generated · ${esc(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }))}</div></div>`
  openReceiptWindow('Visitor Badge', receiptDocument('Visitor Badge', badge, { extraCss: '.row{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid #E2E8F0;font-size:12px}.rk{color:#64748B;font-weight:600}.rv{color:#0F172A;font-weight:700;text-align:right}@media print{.sheet{height:auto!important;zoom:1!important}}', printLabel: '🖨 Print badge' }))
}

function elapsedLabel(record) {
  let base
  if (record?.exit_date && record?.exit_time) {
    base = new Date(`${record.exit_date}T${record.exit_time}`)
  } else if (record?.exit_date) {
    base = new Date(record.exit_date)
  } else if (record?.created_at) {
    base = new Date(record.created_at)
  } else {
    return { label: '—', color: C.emerald, bg: '#dcfce7' }
  }
  const diff = Math.floor((Date.now() - base.getTime()) / 60000)
  if (diff < 60) return { label: `${diff}m`, color: '#166534', bg: '#dcfce7' }
  const hrs = Math.floor(diff / 60), mins = diff % 60
  if (hrs < 8) return { label: `${hrs}h ${mins}m`, color: '#92400e', bg: '#fef3c7' }
  return { label: `${hrs}h ${mins}m`, color: C.red, bg: '#fee2e2' }
}

// ── HOUSE-WISE GRID ───────────────────────────────────────────────────────────
const HOUSE_PALETTE = [C.navy, C.violet, C.emerald, '#ca8a04', C.red, C.teal, '#c2410c', '#1e3a6e', '#8a6118', C.sky]

function HouseWiseGrid({ parentItems, onStatusChange }) {
  const [statusFilter, setStatusFilter] = useState('All')
  const filtered = useMemo(() => statusFilter === 'All' ? parentItems : parentItems.filter(p => p.status === statusFilter), [parentItems, statusFilter])
  const grouped  = useMemo(() => {
    const g = {}
    filtered.forEach(item => { const house = item.house || 'Day Scholar / Unassigned'; if (!g[house]) g[house] = []; g[house].push(item) })
    return g
  }, [filtered])
  const houseNames = Object.keys(grouped).sort()

  return (
    <div>
      <div style={{ display: 'flex', gap: 7, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 10, fontWeight: 700, color: C.slate[400], textTransform: 'uppercase', letterSpacing: '.06em', fontFamily: font }}>Filter:</span>
        {['All', 'Pending', 'Delivered', 'Returned'].map(s => (
          <button key={s} type="button" onClick={() => setStatusFilter(s)}
            style={{ padding: '5px 13px', borderRadius: 99, border: `0.5px solid ${statusFilter === s ? C.navy : C.slate[200]}`, background: statusFilter === s ? C.navy : 'white', color: statusFilter === s ? 'white' : C.slate[600], fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: font, transition: 'all .12s' }}>
            {s}
          </button>
        ))}
        <span style={{ marginLeft: 'auto', fontSize: 11, color: C.slate[400], fontFamily: font }}>{filtered.length} item{filtered.length !== 1 ? 's' : ''}</span>
      </div>
      {houseNames.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: C.slate[400], fontSize: 14, fontFamily: font }}>No records match.</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(280px,100%),1fr))', gap: 14 }}>
        {houseNames.map((house, hi) => {
          const hColor = HOUSE_PALETTE[hi % HOUSE_PALETTE.length]
          const hItems = grouped[house]
          const pending   = hItems.filter(i => i.status === 'Pending').length
          const delivered = hItems.filter(i => i.status === 'Delivered').length
          const returned  = hItems.filter(i => i.status === 'Returned').length
          return (
            <div key={house} style={{ background: 'white', borderRadius: 16, overflow: 'hidden', border: `0.5px solid ${C.slate[200]}`, boxShadow: '0 2px 10px rgba(0,0,0,.06)' }}>
              <div style={{ background: hColor, padding: '13px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: 'white', fontFamily: font }}>🏠 {house}</div>
                  <div style={{ fontSize: 10, color: 'rgba(255,255,255,.6)', marginTop: 2, fontFamily: font }}>{hItems.length} item{hItems.length !== 1 ? 's' : ''}</div>
                </div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {pending > 0   && <span style={{ background: '#fef9c3', color: '#92400e', padding: '2px 8px', borderRadius: 99, fontSize: 10, fontWeight: 800, fontFamily: font }}>⏳ {pending}</span>}
                  {delivered > 0 && <span style={{ background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: 99, fontSize: 10, fontWeight: 800, fontFamily: font }}>✓ {delivered}</span>}
                  {returned > 0  && <span style={{ background: '#f3f0e8',  color: C.slate[600], padding: '2px 8px', borderRadius: 99, fontSize: 10, fontWeight: 800, fontFamily: font }}>↩ {returned}</span>}
                </div>
              </div>
              <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                {hItems.map((item, i) => (
                  <div key={item.id || i} style={{ padding: '10px 14px', borderBottom: `0.5px solid ${C.slate[50]}`, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 12, color: C.slate[800], display: 'flex', alignItems: 'center', gap: 6, fontFamily: font }}>
                        <span style={{ width: 20, height: 20, borderRadius: 5, background: `${hColor}18`, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 800, color: hColor, flexShrink: 0 }}>{i + 1}</span>
                        {item.item_name}{item.quantity && item.quantity !== '1' && <span style={{ fontSize: 10, color: C.slate[400], fontWeight: 400 }}>× {item.quantity}</span>}
                      </div>
                      <div style={{ fontSize: 11, color: C.slate[500], marginTop: 2, display: 'flex', gap: 6, flexWrap: 'wrap', fontFamily: font }}>
                        <span style={{ fontWeight: 700, color: C.slate[700] }}>{item.student_name}</span>
                        {item.class_name && <span>{item.class_name}</span>}
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                      <Pill label={item.status} />
                      <div style={{ display: 'flex', gap: 3 }}>
                        <button onClick={() => printItemInvoice(item)} style={{ background: 'transparent', border: `0.5px solid ${hColor}`, color: hColor, borderRadius: 5, padding: '2px 6px', fontSize: 10, fontWeight: 700, cursor: 'pointer', fontFamily: font }}>🖨️</button>
                        {item.status === 'Pending'   && onStatusChange && canTransition('Pending', 'Delivered')  && <button onClick={() => onStatusChange(item.id, 'Delivered')} style={{ background: '#dcfce7', color: '#166534', border: 'none', borderRadius: 5, padding: '2px 6px', fontSize: 10, fontWeight: 700, cursor: 'pointer', fontFamily: font }}>✓</button>}
                        {item.status === 'Delivered' && onStatusChange && canTransition('Delivered', 'Returned') && <button onClick={() => onStatusChange(item.id, 'Returned')}  style={{ background: '#f3f0e8',  color: C.slate[600], border: 'none', borderRadius: 5, padding: '2px 6px', fontSize: 10, fontWeight: 700, cursor: 'pointer', fontFamily: font }}>↩</button>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ background: C.slate[50], padding: '6px 14px', display: 'flex', gap: 12, borderTop: `0.5px solid ${C.slate[100]}` }}>
                <span style={{ fontSize: 11, color: '#92400e', fontWeight: 700, fontFamily: font }}>⏳ {pending}</span>
                <span style={{ fontSize: 11, color: '#166534', fontWeight: 700, fontFamily: font }}>✓ {delivered}</span>
                <span style={{ fontSize: 11, color: C.slate[500], fontWeight: 700, fontFamily: font }}>↩ {returned}</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── STUDENT 360° ──────────────────────────────────────────────────────────────
function SectionHead({ icon, title, color, badge }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
      <div style={{ width: 3, height: 18, background: color || C.navy, borderRadius: 2, flexShrink: 0 }} />
      <span style={{ fontSize: 14, fontWeight: 500, color: color || C.navy, fontFamily: font }}>{icon} {title}</span>
      {badge !== undefined && <span style={{ fontSize: 10, fontWeight: 700, background: `${color || C.navy}18`, color: color || C.navy, padding: '2px 8px', borderRadius: 99, fontFamily: font }}>{badge}</span>}
    </div>
  )
}

function InfoGrid({ rows }) {
  return (
    <div>
      {rows.filter(([, v]) => v).map(([k, v]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: `0.5px solid ${C.slate[100]}`, fontSize: 13, fontFamily: font }}>
          <span style={{ color: C.slate[400], fontWeight: 600, fontSize: 11 }}>{k}</span>
          <span style={{ color: C.slate[800], fontWeight: 700, textAlign: 'right', maxWidth: '60%' }}>{v}</span>
        </div>
      ))}
    </div>
  )
}

function EmptyState({ msg }) {
  return <div style={{ padding: '20px 0', textAlign: 'center', color: C.slate[400], fontSize: 13, fontFamily: font }}>{msg}</div>
}

// ── STUDENT AUTOCOMPLETE ──────────────────────────────────────────────────────
const StudentAutocomplete = React.memo(function StudentAutocomplete({ students, onSelect, placeholder, resetKey }) {
  const inputRef  = useRef(null)
  const wrapRef   = useRef(null)
  const indexRef  = useRef([])
  const rowRefs   = useRef([])
  const hitsRef   = useRef([])
  const cursorRef = useRef(-1)
  const pickingRef = useRef(false)
  const [hits, setHits]     = useState([])
  const [open, setOpen]     = useState(false)
  const [cursor, setCursor] = useState(-1)

  useEffect(() => { indexRef.current = buildIndex(students) }, [students])
  useEffect(() => {
    if (inputRef.current) inputRef.current.value = ''
    hitsRef.current = []; cursorRef.current = -1
    setHits([]); setOpen(false); setCursor(-1)
  }, [resetKey])
  useEffect(() => { if (cursor >= 0) rowRefs.current[cursor]?.scrollIntoView({ block: 'nearest' }) }, [cursor])

  const runSearch = raw => {
    const q = (raw || '').toLowerCase().trim()
    if (!q) { hitsRef.current = []; cursorRef.current = -1; setHits([]); setOpen(false); setCursor(-1); return }
    const src = indexRef.current.length ? indexRef.current : buildIndex(students)
    const out = []
    for (let i = 0; i < src.length && out.length < 9; i++) { if (src[i].key.includes(q)) out.push(src[i].s) }
    hitsRef.current = out; cursorRef.current = -1; setHits(out); setCursor(-1); setOpen(true)
  }

  const pick = s => {
    pickingRef.current = true
    if (inputRef.current) inputRef.current.value = s.name
    hitsRef.current = []; cursorRef.current = -1; setHits([]); setOpen(false); setCursor(-1)
    clearTimeout(pickingRef._timer)
    pickingRef._timer = setTimeout(() => { pickingRef.current = false; onSelect(s) }, 0)
  }

  const handleKeyDown = e => {
    const h = hitsRef.current; const idx = cursorRef.current
    if (!h.length) return
    switch (e.key) {
      case 'ArrowDown': { e.preventDefault(); const n = Math.min(idx + 1, h.length - 1); cursorRef.current = n; setCursor(n); break }
      case 'ArrowUp':   { e.preventDefault(); const n = Math.max(idx - 1, 0); cursorRef.current = n; setCursor(n); break }
      case 'Enter':     { e.preventDefault(); const t = h[idx] ?? h[0]; if (t) pick(t); break }
      case 'Tab':       { const t = h[idx] ?? (h.length === 1 ? h[0] : null); if (t) { e.preventDefault(); pick(t) } break }
      case 'Escape':    { e.preventDefault(); hitsRef.current = []; cursorRef.current = -1; setOpen(false); setHits([]); setCursor(-1); break }
      default: break
    }
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <div style={{ position: 'relative' }}>
        <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', fontSize: 14, color: C.slate[400], pointerEvents: 'none' }}>🎓</span>
        <input ref={inputRef} type="text" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} defaultValue=""
          placeholder={placeholder || 'Name, GCC No, Adm No, batch, phone…'}
          style={{ ...inp, paddingLeft: 36, paddingRight: 32 }}
          onChange={e => runSearch(e.target.value)} onKeyDown={handleKeyDown}
          onFocus={e => { e.target.style.borderColor = C.navy; e.target.style.boxShadow = `0 0 0 3px rgba(30,58,95,.08)`; if (e.target.value) runSearch(e.target.value) }}
          onBlur={e => { e.target.style.borderColor = C.slate[200]; e.target.style.boxShadow = 'none'; if (!pickingRef.current) { setOpen(false); setCursor(-1); cursorRef.current = -1 } }} />
        <button type="button" tabIndex={-1}
          onMouseDown={e => { e.preventDefault(); if (inputRef.current) { inputRef.current.value = ''; inputRef.current.focus() } setHits([]); hitsRef.current = []; setOpen(false); setCursor(-1); onSelect(null) }}
          style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: C.slate[300], lineHeight: 1, padding: '0 2px' }}>×</button>
      </div>
      {open && hits.length > 0 && (
        <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 9999, background: 'white', border: `0.5px solid ${C.slate[200]}`, borderRadius: 14, boxShadow: '0 12px 40px rgba(0,0,0,.15)', maxHeight: 300, overflowY: 'auto' }}>
          <div style={{ position: 'sticky', top: 0, background: 'white', zIndex: 1, padding: '6px 14px', borderBottom: `0.5px solid ${C.slate[100]}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 10, fontWeight: 700, color: C.slate[400], textTransform: 'uppercase', fontFamily: font }}>{hits.length} match{hits.length !== 1 ? 'es' : ''}</span>
            <span style={{ fontSize: 10, color: C.slate[300], fontFamily: font }}>↑↓ Enter select</span>
          </div>
          {hits.map((s, i) => {
            const active = cursor === i
            return (
              <div key={s.id} ref={el => { rowRefs.current[i] = el }}
                onMouseDown={e => { e.preventDefault(); pickingRef.current = true; pick(s) }}
                onMouseEnter={() => { setCursor(i); cursorRef.current = i }}
                style={{ padding: '10px 14px', display: 'flex', gap: 10, alignItems: 'center', borderBottom: `0.5px solid ${C.slate[50]}`, background: active ? '#eef4ff' : 'white', borderLeft: `3px solid ${active ? C.navy : 'transparent'}`, cursor: 'pointer', transition: 'all .1s' }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', flexShrink: 0, background: active ? C.navy : C.slate[100], display: 'flex', alignItems: 'center', justifyContent: 'center', color: active ? C.gold : C.slate[400], fontWeight: 800, fontSize: 13, fontFamily: font }}>
                  {(s.name || '?')[0].toUpperCase()}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: active ? C.navy : C.slate[900], overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: font }}>{s.name}</div>
                  <div style={{ fontSize: 11, color: C.slate[500], display: 'flex', gap: 8, marginTop: 1, flexWrap: 'wrap', fontFamily: font }}>
                    {s.gcc_no && <span style={{ fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", fontWeight: 700, color: C.navy }}>GCC-{s.gcc_no}</span>}
                    {s.batch  && <span>{s.batch}</span>}
                    {s.course && <span style={{ color: C.sky }}>{s.course}</span>}
                    {s.house  && <span style={{ color: C.emerald }}>🏠 {s.house}</span>}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
      {open && hits.length === 0 && inputRef.current?.value?.trim() && (
        <div style={{ position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 9999, background: 'white', border: `0.5px solid ${C.slate[200]}`, borderRadius: 14, padding: 16, textAlign: 'center', color: C.slate[400], fontSize: 13, boxShadow: '0 8px 24px rgba(0,0,0,.08)', fontFamily: font }}>
          No student matches
        </div>
      )}
    </div>
  )
})

function StudentChip({ student, onClear }) {
  if (!student) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, padding: '9px 13px', background: '#f0fdf4', border: `0.5px solid #86efac`, borderRadius: 10 }}>
      <div style={{ width: 28, height: 28, borderRadius: '50%', background: C.navy, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.gold, fontWeight: 800, fontSize: 12, flexShrink: 0, fontFamily: font }}>
        {student.name[0].toUpperCase()}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 13, color: '#166534', fontFamily: font }}>✓ {student.name}</div>
        <div style={{ fontSize: 11, color: C.slate[500], display: 'flex', gap: 8, marginTop: 1, flexWrap: 'wrap', fontFamily: font }}>
          {student.gcc_no      && <span style={{ fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", fontWeight: 700 }}>GCC-{student.gcc_no}</span>}
          {student.batch       && <span>{student.batch}</span>}
          {student.course      && <span style={{ color: C.sky }}>{student.course}</span>}
          {student.house       && <span>🏠 {student.house}</span>}
          {student.hostel_type && <span style={{ color: C.violet }}>{student.hostel_type}</span>}
        </div>
      </div>
      <button type="button" onClick={onClear} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.slate[300], fontSize: 18, lineHeight: 1, flexShrink: 0 }}>×</button>
    </div>
  )
}

function ItemPicker({ value = [], onChange, customItems, onAddCustom }) {
  const [showCustom, setShowCustom] = useState(false)
  const [customVal, setCustomVal]   = useState('')
  const allItems = [...DEFAULT_ITEMS, ...customItems]

  const toggle = item => {
    if (value.includes(item)) onChange(value.filter(i => i !== item))
    else onChange([...value, item])
  }
  const commit = () => {
    const v = customVal.trim(); if (!v) return
    onAddCustom(v); toggle(v); setCustomVal(''); setShowCustom(false)
  }

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 10 }}>
        {allItems.map(item => {
          const selected = value.includes(item)
          return (
            <button key={item} type="button" onClick={() => toggle(item)}
              style={{ padding: '5px 12px', borderRadius: 99, border: `0.5px solid ${selected ? C.navy : C.slate[200]}`, background: selected ? C.navy : 'white', color: selected ? 'white' : C.slate[600], fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: font, transition: 'all .12s' }}>
              {selected && <span style={{ marginRight: 4 }}>✓</span>}{item}
            </button>
          )
        })}
        <button type="button" onClick={() => setShowCustom(v => !v)}
          style={{ padding: '5px 12px', borderRadius: 99, border: `0.5px dashed ${C.slate[300]}`, background: 'white', color: C.slate[500], fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: font }}>
          + Custom
        </button>
      </div>
      {showCustom && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <input value={customVal} onChange={e => setCustomVal(e.target.value)} placeholder="Type custom item name…" style={{ ...inp, flex: 1 }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit() } }} />
          <button type="button" onClick={commit}
            style={{ padding: '10px 16px', background: C.navy, color: 'white', border: 'none', borderRadius: 10, cursor: 'pointer', fontWeight: 700, fontSize: 13, fontFamily: font }}>Add</button>
        </div>
      )}
      {value.length > 0 && (
        <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {value.map(i => (
            <span key={i} style={{ background: '#e4ebf6', color: C.navy, padding: '3px 10px', borderRadius: 99, fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5, fontFamily: font }}>
              {i}
              <button type="button" onClick={() => toggle(i)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.slate[500], fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
            </span>
          ))}
          <span style={{ fontSize: 11, color: C.slate[400], alignSelf: 'center', fontFamily: font }}>{value.length} item{value.length !== 1 ? 's' : ''} selected</span>
        </div>
      )}
    </div>
  )
}

// ── Student 360° ──────────────────────────────────────────────────────────────
function Student360({ students }) {
  const mob = useIsMobile()
  const [selected, setSel]      = useState(null)
  const [profile, setProf]      = useState(null)
  const [busy, setBusy]         = useState(false)
  const [resetKey360, setRK360] = useState(0)

  const load = useCallback(async student => {
    setSel(student); setBusy(true); setProf(null)
    const gcc = gccStr(student.gcc_no)
    const [hostelAlloc, admFees, flatFees, crsFees, gatePasses, enquiries, parentItems] = await Promise.all([
      supabase.from('hostel_allocations').select('*,hostel_rooms(room_no,floor,capacity,room_type)').eq('student_id', student.id).order('created_at', { ascending: false }).limit(1),
      supabase.from('adm_fee_collections').select('*').eq('adm_app_id', gcc).eq('reverted', false).order('pay_date', { ascending: false }),
      supabase.from('adm_flat_fees').select('*').eq('adm_app_id', gcc).eq('paid', true).eq('reverted', false).order('pay_date', { ascending: false }),
      supabase.from('adm_course_fees').select('*').eq('adm_app_id', gcc).eq('reverted', false).order('pay_date', { ascending: false }),
      supabase.from('reception_gatepasses').select('*').eq('student_name', student.name).is('deleted_at', null).order('created_at', { ascending: false }),
      supabase.from('reception_enquiries').select('*').or(`student_name.eq.${student.name},phone.eq.${student.phone || '__'}`).is('deleted_at', null).order('created_at', { ascending: false }),
      supabase.from('reception_parent_items').select('*').eq('student_name', student.name).is('deleted_at', null).order('created_at', { ascending: false }),
    ])
    const admTotal  = (admFees.data  || []).reduce((s, r) => s + Number(r.amount_paid || 0), 0)
    const flatTotal = (flatFees.data || []).reduce((s, r) => s + Number(r.amount      || 0), 0)
    const crsTotal  = (crsFees.data  || []).reduce((s, r) => s + Number(r.amount_paid || 0), 0)
    setProf({ hostel: hostelAlloc.data?.[0] || null, admFees: admFees.data || [], flatFees: flatFees.data || [], crsFees: crsFees.data || [], admTotal, flatTotal, crsTotal, grandTotal: admTotal + flatTotal + crsTotal, gatePasses: gatePasses.data || [], enquiries: enquiries.data || [], parentItems: parentItems.data || [] })
    setBusy(false)
  }, [])

  const updateGPStatus = async (id, from, to) => { if (!canTransition(from, to)) return; await supabase.from('reception_gatepasses').update({ status: to }).eq('id', id); load(selected) }
  const updatePIStatus = async (id, from, to) => { if (!canTransition(from, to)) return; await supabase.from('reception_parent_items').update({ status: to }).eq('id', id); load(selected) }

  return (
    <div>
      <Card style={{ marginBottom: 16, position: 'relative', zIndex: 10 }}>
        <CardHead icon="🔍" title="Student 360° Search" sub="Name · GCC No · Admission No · Batch" isMobile={mob} />
        <div style={{ padding: mob ? '12px 14px' : '16px 20px' }}>
          <StudentAutocomplete students={students} resetKey={resetKey360} onSelect={s => { if (!s) { setSel(null); setProf(null) } else { load(s) } }} />
          {!selected && <p style={{ marginTop: 10, fontSize: 13, color: C.slate[400], fontFamily: font }}>Select a student to view their complete profile.</p>}
        </div>
      </Card>

      {busy && <div style={{ textAlign: 'center', padding: 60, color: C.slate[400], fontFamily: font }}>⏳ Loading profile…</div>}

      {selected && profile && !busy && (() => {
        const { hostel, admTotal, flatTotal, crsTotal, grandTotal, gatePasses, enquiries, parentItems } = profile
        const activeGP = gatePasses.filter(g => g.status === 'Issued' || g.status === 'Exited')
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: `linear-gradient(135deg, ${C.navy} 0%, #0b1e3d 100%)`, borderRadius: 18, padding: mob ? '14px 16px' : '18px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 48, height: 48, borderRadius: '50%', background: C.gold, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, fontWeight: 900, color: C.navy, flexShrink: 0, fontFamily: font }}>{(selected.name || '?')[0].toUpperCase()}</div>
                <div>
                  <div style={{ fontSize: mob ? 16 : 18, fontWeight: 700, color: 'white', fontFamily: font }}>{selected.name}</div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                    {selected.gcc_no && <span style={{ fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", fontWeight: 700, color: C.gold, fontSize: 12 }}>GCC-{selected.gcc_no}</span>}
                    {selected.batch  && <span style={{ color: 'rgba(255,255,255,.6)', fontSize: 12, fontFamily: font }}>{selected.batch}</span>}
                    {selected.course && <span style={{ color: '#b7c6e0', fontSize: 12, fontFamily: font }}>{selected.course}</span>}
                    {selected.house  && <span style={{ color: '#a5b4fc', fontSize: 12, fontFamily: font }}>🏠 {selected.house}</span>}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {activeGP.length > 0 && <span style={{ background: '#ef4444', color: 'white', padding: '4px 12px', borderRadius: 99, fontSize: 12, fontWeight: 800, fontFamily: font }}>⚠ {activeGP.length} Active GP</span>}
                <button onClick={() => { setSel(null); setProf(null); setRK360(k => k + 1) }} style={{ padding: '6px 12px', borderRadius: 9, border: '0.5px solid rgba(255,255,255,.25)', background: 'transparent', color: 'white', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: font }}>← Change</button>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: mob ? 'repeat(3,1fr)' : 'repeat(5,1fr)', gap: 10 }}>
              {[
                { icon: '💰', label: 'Total Paid',  value: `₹${fmt(grandTotal)}`, color: C.navy,    stripe: C.navy    },
                { icon: '🏠', label: 'Hostel',       value: hostel ? (hostel.hostel_rooms?.room_no || 'Allotted') : 'Day Scholar', color: hostel ? C.emerald : C.slate[500], stripe: hostel ? C.emerald : C.slate[300] },
                { icon: '🪪', label: 'Gate Passes',  value: gatePasses.length,  color: '#ca8a04', stripe: '#ca8a04' },
                { icon: '📦', label: 'Parent Items', value: parentItems.length, color: C.violet,  stripe: C.violet  },
                { icon: '📋', label: 'Enquiries',    value: enquiries.length,   color: C.sky,     stripe: C.sky     },
              ].map(c => (
                <div key={c.label} style={{ background: 'white', borderRadius: 14, overflow: 'hidden', border: `0.5px solid ${C.slate[200]}`, boxShadow: '0 2px 8px rgba(0,0,0,.04)' }}>
                  <div style={{ height: 3, background: c.stripe }} />
                  <div style={{ padding: mob ? '9px 10px' : '11px 14px' }}>
                    <div style={{ fontSize: 14, marginBottom: 3 }}>{c.icon}</div>
                    <div style={{ fontSize: 9, fontWeight: 700, color: c.color, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 2, fontFamily: font }}>{c.label}</div>
                    <div style={{ fontSize: mob ? 15 : 18, fontWeight: 700, color: c.color, fontFamily: font }}>{c.value}</div>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr' : '1fr 1fr', gap: 14 }}>
              <Card>
                <div style={{ padding: '14px 16px' }}>
                  <SectionHead icon="🎓" title="Student Details" color={C.navy} />
                  <InfoGrid rows={[
                    ['Name', selected.name], ['GCC No.', selected.gcc_no ? `GCC-${selected.gcc_no}` : ''],
                    ['Adm. No.', selected.admission_no], ['Batch', selected.batch], ['Course', selected.course],
                    ['House', selected.house], ['Hostel Type', selected.hostel_type],
                    ['Phone', selected.phone], ['Father', selected.father_name], ['Mother', selected.mother_name],
                  ]} />
                </div>
              </Card>
              <Card>
                <div style={{ padding: '14px 16px' }}>
                  <SectionHead icon="🏠" title="Hostel" color={C.emerald} />
                  {hostel
                    ? <InfoGrid rows={[['Room No.', hostel.hostel_rooms?.room_no], ['Floor', hostel.hostel_rooms?.floor], ['Room Type', hostel.hostel_rooms?.room_type], ['Bed No.', hostel.bed_no], ['Status', hostel.status]]} />
                    : <EmptyState msg="Day Scholar — not allotted" />}
                </div>
              </Card>
            </div>
            <Card>
              <CardHead icon="🪪" title="Gate Passes" sub={`${gatePasses.length} total`} accentColor="#ca8a04" isMobile={mob} />
              {gatePasses.length === 0
                ? <div style={{ padding: '12px 16px' }}><EmptyState msg="No gate passes issued" /></div>
                : <RecordsTable rows={gatePasses} loading={false}
                    columns={[
                      { key: 'exit_date', label: 'Date', render: r => fmtDate(r.exit_date) },
                      { key: 'reason', label: 'Reason' },
                      { key: 'expected_return_time', label: 'Return By' },
                      { key: 'parent_informed', label: 'Parent', render: r => <span style={{ color: r.parent_informed === 'Yes' ? C.emerald : C.red, fontWeight: 700, fontFamily: font }}>{r.parent_informed}</span> },
                      { key: 'status', label: 'Status', render: r => <Pill label={r.status} /> },
                      { key: '_a', label: 'Actions', render: r => (
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button onClick={() => printGatePass(r)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e' }}>🖨️</button>
                          <button onClick={() => sendGatePassToWhatsApp(r)} style={{ ...delBtn, background: '#25d366', color: 'white' }}>💬</button>
                          {canTransition(r.status, 'Exited') && <button onClick={() => updateGPStatus(r.id, r.status, 'Exited')} style={{ ...delBtn, background: '#fee2e2', color: C.red }}>→ Out</button>}
                          {canTransition(r.status, 'Returned') && <button onClick={() => updateGPStatus(r.id, r.status, 'Returned')} style={{ ...delBtn, background: '#dcfce7', color: '#166534' }}>↩ In</button>}
                        </div>
                      )},
                    ]}
                    mobileConfig={{
                      accent: r => r.status === 'Exited' ? C.red : r.status === 'Returned' ? C.emerald : '#ca8a04',
                      title:  r => `🪪 ${r.reason}`,
                      subtitle: r => `${fmtDate(r.exit_date)}${r.exit_time ? ' · ' + r.exit_time : ''}${r.expected_return_time ? ' · Return: ' + r.expected_return_time : ''}`,
                      badge:  r => <Pill label={r.status} />,
                      meta:   r => [`Parent: ${r.parent_informed}`, r.approved_by ? `By: ${r.approved_by}` : null],
                      actions: r => (
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button onClick={() => printGatePass(r)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e', fontSize: 11 }}>🖨️</button>
                          <button onClick={() => sendGatePassToWhatsApp(r)} style={{ ...delBtn, background: '#25d366', color: 'white', fontSize: 11 }}>💬</button>
                          {canTransition(r.status, 'Exited') && <button onClick={() => updateGPStatus(r.id, r.status, 'Exited')} style={{ ...delBtn, background: '#fee2e2', color: C.red, fontSize: 11 }}>→ Out</button>}
                          {canTransition(r.status, 'Returned') && <button onClick={() => updateGPStatus(r.id, r.status, 'Returned')} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 11 }}>↩ In</button>}
                        </div>
                      ),
                    }}
                  />
              }
            </Card>
            <Card>
              <CardHead icon="📦" title="Parent Items" sub={`${parentItems.length} total`} accentColor={C.violet} isMobile={mob} />
              {parentItems.length === 0
                ? <div style={{ padding: '12px 16px' }}><EmptyState msg="No parent items recorded" /></div>
                : <RecordsTable rows={parentItems} loading={false}
                    columns={[
                      { key: 'received_date', label: 'Date', render: r => fmtDate(r.received_date) },
                      { key: 'parent_name', label: 'Parent' },
                      { key: 'item_name', label: 'Item', render: r => <b>{r.item_name}</b> },
                      { key: 'quantity', label: 'Qty' },
                      { key: 'status', label: 'Status', render: r => <Pill label={r.status} /> },
                      { key: '_a', label: 'Actions', render: r => (
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button onClick={() => printItemInvoice(r)} style={{ ...delBtn, background: '#fbf3e0', color: C.violet }}>🖨️</button>
                          {canTransition(r.status, 'Delivered') && <button onClick={() => updatePIStatus(r.id, r.status, 'Delivered')} style={{ ...delBtn, background: '#dcfce7', color: '#166534' }}>✓</button>}
                          {canTransition(r.status, 'Returned') && <button onClick={() => updatePIStatus(r.id, r.status, 'Returned')} style={{ ...delBtn, background: '#f3f0e8', color: C.slate[600] }}>↩</button>}
                        </div>
                      )},
                    ]}
                    mobileConfig={{
                      accent: r => r.status === 'Delivered' ? C.emerald : r.status === 'Returned' ? C.slate[400] : C.violet,
                      title:  r => `📦 ${r.item_name}`,
                      subtitle: r => `${r.parent_name} → ${r.student_name || '—'}`,
                      badge:  r => <Pill label={r.status} />,
                      meta:   r => [fmtDate(r.received_date), r.quantity ? `Qty: ${r.quantity}` : null, r.house ? `🏠 ${r.house}` : null],
                      actions: r => (
                        <div style={{ display: 'flex', gap: 5 }}>
                          <button onClick={() => printItemInvoice(r)} style={{ ...delBtn, background: '#fbf3e0', color: C.violet, fontSize: 11 }}>🖨️</button>
                          {canTransition(r.status, 'Delivered') && <button onClick={() => updatePIStatus(r.id, r.status, 'Delivered')} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 11 }}>✓ Deliver</button>}
                          {canTransition(r.status, 'Returned') && <button onClick={() => updatePIStatus(r.id, r.status, 'Returned')} style={{ ...delBtn, background: '#f3f0e8', color: C.slate[600], fontSize: 11 }}>↩ Return</button>}
                        </div>
                      ),
                    }}
                  />
              }
            </Card>
          </div>
        )
      })()}
    </div>
  )
}

// ── GENERIC RECORDS TABLE — mobile card / desktop table ──────────────────────
function RecordsTable({ rows, columns, onDelete, loading, mobileConfig }) {
  const mob = useIsMobile()
  if (loading) return <div style={{ color: C.slate[400], padding: 24, fontFamily: font }}>Loading…</div>
  if (rows.length === 0) return <div style={{ padding: 32, textAlign: 'center', color: C.slate[400], fontSize: 13, fontFamily: font }}>No records found</div>

  // ── Mobile card layout ────────────────────────────────────────────────────
  if (mob && mobileConfig) {
    const { title, subtitle, meta, badge, actions, accent } = mobileConfig
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 12px' }}>
        {rows.map((row, i) => {
          const accentColor = accent ? accent(row) : C.navy
          return (
            <div key={row.id || i} className="rx-mcard" style={{ background: 'white', borderRadius: 16, border: `1px solid ${C.slate[200]}`, overflow: 'hidden', boxShadow: '0 10px 22px -18px rgba(19,42,79,.5)' }}>
              {/* left accent bar + header */}
              <div style={{ display: 'flex', alignItems: 'stretch' }}>
                <div style={{ width: 4, background: accentColor, flexShrink: 0 }} />
                <div style={{ flex: 1, padding: '10px 12px', minWidth: 0 }}>
                  {/* title row */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 4 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: C.slate[900], fontFamily: font, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {title(row)}
                    </div>
                    {badge && <div style={{ flexShrink: 0 }}>{badge(row)}</div>}
                  </div>
                  {/* subtitle */}
                  {subtitle && (
                    <div style={{ fontSize: 12, color: C.slate[500], marginBottom: 5, fontFamily: font }}>
                      {subtitle(row)}
                    </div>
                  )}
                  {/* meta chips */}
                  {meta && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: actions ? 8 : 0 }}>
                      {meta(row).filter(v => v !== null && v !== false && v !== undefined).map((m, mi) => (
                        <span key={mi} style={{ fontSize: 11, color: C.slate[500], background: C.slate[50], borderRadius: 6, padding: '2px 7px', fontFamily: font, border: `0.5px solid ${C.slate[200]}` }}>
                          {m}
                        </span>
                      ))}
                    </div>
                  )}
                  {/* actions row */}
                  {(actions || onDelete) && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
                      {actions && actions(row)}
                      {onDelete && (
                        <button onClick={() => onDelete(row.id)} style={{ ...delBtn, fontSize: 10, padding: '4px 8px' }}>✕ Delete</button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  // ── Desktop table layout ──────────────────────────────────────────────────
  return (
    <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 500, fontFamily: font }}>
        <thead className="rx-thead">
          <tr>
            {columns.map(c => <th key={c.key} style={thS}>{c.label}</th>)}
            {onDelete && <th style={thS}>Del</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={row.id || i} className="rx-tr" style={{ borderBottom: `0.5px solid ${C.slate[100]}` }}>
              {columns.map(c => <td key={c.key} style={tdS}>{c.render ? c.render(row) : (row[c.key] ?? '—')}</td>)}
              {onDelete && <td style={tdS}><button onClick={() => onDelete(row.id)} style={delBtn}>✕</button></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function FormField({ label, children }) {
  return (
    <div>
      <label style={lbl}>{label}</label>
      {children}
    </div>
  )
}

function FormInput({ field, value, onChange, type = 'text', placeholder, required }) {
  return (
    <input type={type} placeholder={placeholder} required={required}
      style={inp} value={value ?? ''}
      onChange={e => onChange(field, e.target.value)}
      onFocus={e => { e.target.style.borderColor = C.navy; e.target.style.boxShadow = `0 0 0 3px rgba(30,58,95,.08)` }}
      onBlur={e => { e.target.style.borderColor = C.slate[200]; e.target.style.boxShadow = 'none' }} />
  )
}

function FormSelect({ field, value, onChange, options, placeholder }) {
  return (
    <select style={{ ...inp, cursor: 'pointer' }} value={value ?? ''} onChange={e => onChange(field, e.target.value)}>
      {placeholder && <option value="" disabled>{placeholder}</option>}
      {options.map(o => <option key={o} value={o}>{o}</option>)}
      {value && !options.includes(value) && <option value={value}>{value}</option>}
    </select>
  )
}

function FormTextarea({ field, value, onChange }) {
  return (
    <textarea rows={2} style={{ ...inp, resize: 'vertical' }} value={value ?? ''}
      onChange={e => onChange(field, e.target.value)}
      onFocus={e => { e.target.style.borderColor = C.navy; e.target.style.boxShadow = `0 0 0 3px rgba(30,58,95,.08)` }}
      onBlur={e => { e.target.style.borderColor = C.slate[200]; e.target.style.boxShadow = 'none' }} />
  )
}

function MonitorRow({ initLetter, avatarColor, name, sub, meta, elapsedRecord, statusLabel, actions }) {
  const mob = useIsMobile()
  const e   = elapsedRecord ? elapsedLabel(elapsedRecord) : null

  // ── Mobile card layout ───────────────────────────────────────────────────
  if (mob) {
    return (
      <div className="rx-mcard" style={{
        background: 'white', borderRadius: 16, marginBottom: 10,
        border: `1px solid ${C.slate[200]}`, overflow: 'hidden',
        boxShadow: '0 10px 22px -18px rgba(19,42,79,.5)',
      }}>
        <div style={{ display: 'flex', alignItems: 'stretch' }}>
          {/* left accent */}
          <div style={{ width: 4, background: avatarColor || C.navy, flexShrink: 0 }} />
          <div style={{ flex: 1, padding: '10px 12px', minWidth: 0 }}>
            {/* row 1: avatar + name + elapsed + status */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <div style={{ width: 30, height: 30, borderRadius: '50%', background: avatarColor || C.navy, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, color: C.gold, flexShrink: 0, fontFamily: font }}>
                {(initLetter || '?').toUpperCase()}
              </div>
              <div style={{ fontWeight: 700, fontSize: 13, color: C.slate[900], fontFamily: font, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {name}
              </div>
              {e && (
                <span style={{ background: e.bg, color: e.color, fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 99, flexShrink: 0, whiteSpace: 'nowrap', fontFamily: font }}>
                  ⏱ {e.label}
                </span>
              )}
              {statusLabel && <div style={{ flexShrink: 0 }}><Pill label={statusLabel} /></div>}
            </div>
            {/* row 2: subtitle */}
            {sub && (
              <div style={{ fontSize: 12, color: C.slate[500], marginBottom: 5, marginLeft: 38, fontFamily: font, lineHeight: 1.4 }}>
                {sub}
              </div>
            )}
            {/* row 3: meta chips */}
            {meta && Array.isArray(meta) && meta.filter(Boolean).length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginLeft: 38, marginBottom: 7 }}>
                {meta.filter(Boolean).map((m, mi) => (
                  <span key={mi} style={{ fontSize: 11, color: C.slate[500], background: C.slate[50], borderRadius: 6, padding: '2px 7px', fontFamily: font, border: `0.5px solid ${C.slate[200]}` }}>
                    {m}
                  </span>
                ))}
              </div>
            )}
            {/* non-array meta (JSX spans) */}
            {meta && !Array.isArray(meta) && (
              <div style={{ fontSize: 11, color: C.slate[400], display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 38, marginBottom: 7, fontFamily: font }}>
                {meta}
              </div>
            )}
            {/* row 4: action buttons */}
            {actions && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginLeft: 38 }}>
                {Array.isArray(actions) ? actions.filter(Boolean) : actions}
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ── Desktop layout (original) ────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 0', borderBottom: `0.5px solid ${C.slate[100]}` }}>
      <div style={{ width: 36, height: 36, borderRadius: '50%', background: avatarColor || C.navy, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, color: C.gold, flexShrink: 0, fontFamily: font }}>
        {(initLetter || '?').toUpperCase()}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 13, color: C.slate[900], fontFamily: font }}>{name}</div>
        {sub  && <div style={{ fontSize: 12, color: C.slate[500], marginTop: 1, fontFamily: font }}>{sub}</div>}
        {meta && <div style={{ fontSize: 11, color: C.slate[400], marginTop: 3, display: 'flex', gap: 8, flexWrap: 'wrap', fontFamily: font }}>{meta}</div>}
      </div>
      {e && <span style={{ background: e.bg, color: e.color, fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 99, flexShrink: 0, whiteSpace: 'nowrap', fontFamily: font }}>⏱ {e.label}</span>}
      {statusLabel && <Pill label={statusLabel} />}
      <div style={{ display: 'flex', gap: 5, flexShrink: 0, alignItems: 'center', flexWrap: 'wrap' }}>{actions}</div>
    </div>
  )
}

// ── FEATURE 1: Auto-refresh countdown hook ────────────────────────────────────
function useAutoRefresh(callback, intervalSec = 60) {
  const [countdown, setCountdown] = useState(intervalSec)
  const cbRef = useRef(callback)
  cbRef.current = callback

  useEffect(() => {
    setCountdown(intervalSec)
    const tick = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) { cbRef.current(); return intervalSec }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(tick)
  }, [intervalSec])

  return countdown
}

// ── MONITORS TAB ──────────────────────────────────────────────────────────────
function MonitorsTab({ students, gatePasses, hlRecordsExternal, onGPStatusChange, fetchAll, currentUser }) {
  const monUserRole = (currentUser?.role || '').toLowerCase()
  const isGatePassIssuer = monUserRole === 'admin' || monUserRole === 'administrator' || monUserRole === 'superintendent' || monUserRole === 'hostel superintendent'
  const mob = useIsMobile()
  const [subTab,        setSubTab]       = useState('gate')
  const [saving,        setSaving]       = useState(false)
  const [hlRecords,     setHLRecords]    = useState(hlRecordsExternal || [])
  const [staffRecords,  setStaffRecords] = useState([])
  const [hlLoading,     setHLLoading]    = useState(false)
  const [staffLoading,  setStaffLoading] = useState(false)
  const [hlForm,        setHLForm]       = useState(HOSTEL_LEAVE_DEF)
  const [staffForm,     setStaffForm]    = useState(STAFF_LEAVE_DEF)
  const [hlStudent,     setHLStudent]    = useState(null)
  const [hlResetKey,    setHLResetKey]   = useState(0)
  const [showHLForm,    setShowHLForm]   = useState(false)
  const [showStaffForm, setShowStaffForm]= useState(false)
  const [visitors,      setVisitors]     = useState([])

  const set_hl    = (f, v) => setHLForm(p => ({ ...p, [f]: v }))
  const set_staff = (f, v) => {
    setStaffForm(p => {
      const next = { ...p, [f]: v }
      if ((f === 'from_date' || f === 'to_date') && next.from_date && next.to_date) {
        const diff = Math.round((new Date(next.to_date) - new Date(next.from_date)) / (1000 * 60 * 60 * 24)) + 1
        if (diff > 0) next.days = String(diff)
      }
      return next
    })
  }

  const loadHL = useCallback(async () => {
    setHLLoading(true)
    const { data } = await supabase.from('hostel_leave_records').select('*').is('deleted_at', null).order('created_at', { ascending: false })
    setHLRecords(data || []); setHLLoading(false)
  }, [])

  const loadStaff = useCallback(async () => {
    setStaffLoading(true)
    const { data } = await supabase.from('staff_leave_requests').select('*').is('deleted_at', null).order('created_at', { ascending: false })
    setStaffRecords(data || []); setStaffLoading(false)
  }, [])

  const loadVisitors = useCallback(async () => {
    const { data } = await supabase.from('reception_visitors').select('*').is('out_time', null).is('deleted_at', null).order('created_at', { ascending: false })
    setVisitors(data || [])
  }, [])

  const refreshAll = useCallback(() => {
    fetchAll(); loadHL(); loadStaff(); loadVisitors()
  }, [fetchAll, loadHL, loadStaff, loadVisitors])

  // FEATURE 1: auto-refresh
  const countdown = useAutoRefresh(refreshAll, 60)

  useEffect(() => {
    loadHL(); loadStaff(); loadVisitors()
  }, [loadHL, loadStaff, loadVisitors])

  const outsideNow    = gatePasses.filter(g => g.status === 'Exited' || g.status === 'Issued')
  const returnedToday = gatePasses.filter(g => g.status === 'Returned' && g.exit_date === today())
  const overdueGP     = outsideNow.filter(g => elapsedLabel(g).color === C.red)
  const hlAway        = hlRecords.filter(r => r.status === 'Out')
  const hlOverdue     = hlRecords.filter(r => r.status === 'Out' && r.return_date && r.return_date < today()).map(r => r.id)
  const staffPending  = staffRecords.filter(r => r.status === 'Pending')
  const staffOnLeave  = staffRecords.filter(r => r.status === 'Approved')

  const updateGPStatusMon = async (id, from, to) => { if (!isGatePassIssuer) return; if (!canTransition(from, to)) return; await supabase.from('reception_gatepasses').update({ status: to }).eq('id', id); fetchAll() }

  // Marking a student back "In" is open to any staff — no issuer restriction —
  // but if the check-in happens after the pass's expected return, it's a
  // mandatory-reason event: block silent late returns from just disappearing
  // into "Returned" with no record of why.
  const checkInGatePassMon = async (record) => {
    if (!canTransition(record.status, 'Returned')) return
    const now = new Date()
    let isLate = false
    if (record.return_date && now > new Date(`${record.return_date}T23:59:59`)) isLate = true
    else if (record.expected_return_time && record.exit_date) {
      const expected = new Date(`${record.exit_date}T${record.expected_return_time}`)
      if (now > expected) isLate = true
    }
    let lateReason = null
    if (isLate) {
      lateReason = window.prompt(`${record.student_name} is returning late. Enter the reason for the late return:`)
      if (lateReason === null) return
      if (!lateReason.trim()) { alert('A reason is required for a late return.'); return }
    }
    await supabase.from('reception_gatepasses').update({
      status: 'Returned', actual_return_at: now.toISOString(),
      is_late: isLate, late_reason: isLate ? lateReason.trim() : null,
    }).eq('id', record.id)
    fetchAll()
  }
  const updateHLStatus    = async (id, from, to) => { if (!canTransition(from, to)) return; await supabase.from('hostel_leave_records').update({ status: to }).eq('id', id); loadHL() }
  const updateStaffStatus = async (id, from, to) => { if (!canTransition(from, to)) return; await supabase.from('staff_leave_requests').update({ status: to }).eq('id', id); loadStaff() }

  const softDelete = async (table, id, reload) => {
    if (!window.confirm('Archive this record?')) return
    await supabase.from(table).update({ deleted_at: new Date().toISOString() }).eq('id', id)
    reload()
  }

  const saveHL = async e => {
    e.preventDefault(); setSaving(true)
    if (hlForm.student_name) {
      const { data: existing } = await supabase.from('hostel_leave_records').select('id').eq('student_name', hlForm.student_name).eq('status', 'Out').is('deleted_at', null)
      if (existing && existing.length > 0) {
        alert(`⚠ ${hlForm.student_name} already has an active hostel leave record.`)
        setSaving(false); return
      }
    }
    const clean = Object.fromEntries(Object.entries(hlForm).map(([k, v]) => [k, v === '' ? null : v]))
    const { error } = await supabase.from('hostel_leave_records').insert(clean)
    if (error) alert(error.message)
    else { setHLForm({ ...HOSTEL_LEAVE_DEF, departure_date: today() }); setHLStudent(null); setHLResetKey(k => k + 1); setShowHLForm(false); loadHL() }
    setSaving(false)
  }

  const saveStaff = async e => {
    e.preventDefault(); setSaving(true)
    const clean = Object.fromEntries(Object.entries(staffForm).map(([k, v]) => [k, v === '' ? null : v]))
    const { error } = await supabase.from('staff_leave_requests').insert(clean)
    if (error) alert(error.message)
    else { setStaffForm({ ...STAFF_LEAVE_DEF, from_date: today() }); setShowStaffForm(false); loadStaff() }
    setSaving(false)
  }

  const onSelectHL = useCallback(s => {
    if (s) { setHLStudent(s); setHLForm(f => ({ ...f, student_name: s.name, class_name: classOf(s) || f.class_name, house: s.house || f.house, course: courseFor(s) || f.course, hostel_type: s.hostel_type || f.hostel_type })) }
    else   { setHLStudent(null); setHLForm(f => ({ ...f, student_name: '', class_name: '', house: '', course: '', hostel_type: '' })) }
  }, [])

  const actionBtn = (label, onClick, style = {}) => (
    <button onClick={onClick} style={{ border: 'none', padding: '5px 10px', borderRadius: 7, cursor: 'pointer', fontSize: 11, fontWeight: 700, fontFamily: font, transition: 'all .12s', ...style }}>{label}</button>
  )

  const subTabPill = t => ({
    padding: '7px 14px', borderRadius: 99, fontFamily: font,
    border: `0.5px solid ${subTab === t ? C.navy : C.slate[200]}`,
    background: subTab === t ? C.navy : 'white',
    color: subTab === t ? 'white' : C.slate[600],
    fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
    transition: 'all .14s', display: 'inline-flex', alignItems: 'center', gap: 5,
  })

  const StatMini = ({ items }) => (
    <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr 1fr' : 'repeat(4,1fr)', gap: 10, marginBottom: 14 }}>
      {items.map(s => (
        <div key={s.label} style={{ background: 'white', borderRadius: 14, overflow: 'hidden', border: `0.5px solid ${C.slate[200]}`, boxShadow: '0 2px 6px rgba(0,0,0,.04)' }}>
          <div style={{ height: 3, background: s.color }} />
          <div style={{ padding: mob ? '10px 12px' : '12px 14px' }}>
            <div style={{ fontSize: 9, fontWeight: 700, color: s.color, textTransform: 'uppercase', letterSpacing: '.06em', marginBottom: 3, fontFamily: font }}>{s.label}</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: s.color, fontFamily: font }}>{s.value}</div>
          </div>
        </div>
      ))}
    </div>
  )

  return (
    <div>
      {/* Sub-tab bar with FEATURE 1 auto-refresh countdown */}
      <div style={{ display: 'flex', gap: 7, marginBottom: 16, overflowX: 'auto', WebkitOverflowScrolling: 'touch', paddingBottom: 4, scrollbarWidth: 'none' }}>
        <button style={subTabPill('gate')} onClick={() => setSubTab('gate')}>
          🪪 Gate Passes
          {outsideNow.length > 0 && <span style={{ background: '#ef4444', color: 'white', borderRadius: 99, fontSize: 10, padding: '0 5px', fontWeight: 800, fontFamily: font }}>{outsideNow.length}</span>}
        </button>
        <button style={subTabPill('hostel')} onClick={() => setSubTab('hostel')}>
          🏠 Hostel Leave
          {hlAway.length > 0 && <span style={{ background: '#ef4444', color: 'white', borderRadius: 99, fontSize: 10, padding: '0 5px', fontWeight: 800, fontFamily: font }}>{hlAway.length}</span>}
        </button>
        <button style={subTabPill('staff')} onClick={() => setSubTab('staff')}>
          👩‍🏫 Staff Leave
          {staffPending.length > 0 && <span style={{ background: C.violet, color: 'white', borderRadius: 99, fontSize: 10, padding: '0 5px', fontWeight: 800, fontFamily: font }}>{staffPending.length}</span>}
        </button>
        <button style={subTabPill('visitors')} onClick={() => setSubTab('visitors')}>
          👤 Visitors Inside
          {visitors.length > 0 && <span style={{ background: '#ef4444', color: 'white', borderRadius: 99, fontSize: 10, padding: '0 5px', fontWeight: 800, fontFamily: font }}>{visitors.length}</span>}
        </button>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {/* FEATURE 1: countdown ring */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: C.slate[50], borderRadius: 99, padding: '5px 10px', border: `0.5px solid ${C.slate[200]}` }}>
            <div style={{ width: 24, height: 24, borderRadius: '50%', background: `conic-gradient(${C.navy} ${(countdown/60)*360}deg, ${C.slate[200]} 0deg)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <div style={{ width: 18, height: 18, borderRadius: '50%', background: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8, fontWeight: 800, color: C.navy, fontFamily: font }}>{countdown}</div>
            </div>
            <span style={{ fontSize: 10, color: C.slate[500], fontFamily: font, whiteSpace: 'nowrap' }}>Auto-refresh</span>
          </div>
          <button onClick={refreshAll} style={{ padding: '7px 12px', borderRadius: 9, border: `0.5px solid ${C.slate[200]}`, background: 'white', color: C.slate[600], fontSize: 11, fontWeight: 700, cursor: 'pointer', fontFamily: font }}>↻ Now</button>
        </div>
      </div>

      {/* FEATURE 2: Critical alert panel */}
      <CriticalAlertPanel gatePasses={gatePasses} hlRecords={hlRecords} mob={mob} />

      {/* ── Gate Pass ── */}
      {subTab === 'gate' && (
        <>
          <StatMini items={[
            { label: 'Currently outside', value: outsideNow.length,    color: C.red     },
            { label: 'Overdue (>8h)',      value: overdueGP.length,    color: C.amber   },
            { label: 'Returned today',     value: returnedToday.length, color: C.emerald },
            { label: 'Total passes',       value: gatePasses.length,   color: C.navy    },
          ]} />
          <Card style={{ marginBottom: 14 }}>
            <CardHead icon="⚠" title={`Students outside (${outsideNow.length})`} accentColor={C.red} isMobile={mob} />
            <div style={{ padding: '0 16px' }}>
              {outsideNow.length === 0
                ? <EmptyState msg="✅ All students are on campus" />
                : outsideNow.map(g => (
                  <MonitorRow key={g.id}
                    initLetter={g.student_name?.[0]} avatarColor={g.status === 'Exited' ? C.red : C.navy}
                    name={g.student_name}
                    sub={[g.class_name, g.course, g.reason].filter(Boolean).join(' · ')}
                    meta={[
                      g.exit_time ? `Out: ${g.exit_time}` : null,
                      g.expected_return_time ? `⏰ Return by: ${g.expected_return_time}` : null,
                      g.approved_by ? `By: ${g.approved_by}` : null,
                      `Parent: ${g.parent_informed}`,
                    ].filter(Boolean)}
                    elapsedRecord={g} statusLabel={g.status}
                    actions={[
                      isGatePassIssuer && canTransition(g.status, 'Exited')   && actionBtn('→ Out',      () => updateGPStatusMon(g.id, g.status, 'Exited'),   { background: '#fee2e2', color: C.red     }),
                      canTransition(g.status, 'Returned') && actionBtn('↩ Returned', () => checkInGatePassMon(g), { background: '#dcfce7', color: '#166534' }),
                      actionBtn('🖨️', () => printGatePass(g), { background: '#fef3c7', color: '#92400e' }),
                      actionBtn('💬', () => sendGatePassToWhatsApp(g), { background: '#25d366', color: 'white' }),
                    ].filter(Boolean)}
                  />
                ))
              }
            </div>
          </Card>
          <Card>
            <CardHead icon="📋" title="All gate passes" sub={`${gatePasses.length} total`} isMobile={mob}
              right={<Btn small variant="ghost" onClick={() => exportToExcel(gatePasses, [
                { key: 'exit_date', label: 'Date' }, { key: 'student_name', label: 'Student' },
                { key: 'class_name', label: 'Class' }, { key: 'reason', label: 'Reason' },
                { key: 'exit_time', label: 'Exit Time' }, { key: 'expected_return_time', label: 'Return By' },
                { key: 'parent_informed', label: 'Parent' }, { key: 'status', label: 'Status' },
              ], 'GatePasses')}>📥 Excel</Btn>}
            />
            <div style={{ padding: '0 0 4px' }}>
              <RecordsTable loading={false} rows={gatePasses}
                columns={[
                  { key: 'exit_date',       label: 'Date',    render: r => fmtDate(r.exit_date) },
                  { key: 'student_name',    label: 'Student', render: r => <b style={{ fontFamily: font }}>{r.student_name}</b> },
                  { key: 'class_name',      label: 'Class' },
                  { key: 'reason',          label: 'Reason' },
                  { key: 'expected_return_time', label: 'Return By', render: r => r.expected_return_time ? <span style={{ color: C.amber, fontWeight: 700, fontFamily: font }}>{r.expected_return_time}</span> : '—' },
                  { key: 'parent_informed', label: 'Parent',  render: r => <span style={{ color: r.parent_informed === 'Yes' ? C.emerald : C.red, fontWeight: 700, fontFamily: font }}>{r.parent_informed}</span> },
                  { key: 'status',          label: 'Status',  render: r => <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Pill label={r.status} />{r.is_late && <span style={{ fontSize: 10, fontWeight: 700, color: C.red, background: '#fee2e2', borderRadius: 6, padding: '2px 6px', fontFamily: font }}>⚠ Late</span>}</span> },
                  { key: '_a',              label: 'Actions', render: r => (
                    <div style={{ display: 'flex', gap: 4 }}>
                      {isGatePassIssuer && canTransition(r.status, 'Exited')   && <button onClick={() => updateGPStatusMon(r.id, r.status, 'Exited')}   style={{ ...delBtn, background: '#fee2e2', color: C.red     }}>→ Out</button>}
                      {canTransition(r.status, 'Returned') && <button onClick={() => checkInGatePassMon(r)} style={{ ...delBtn, background: '#dcfce7', color: '#166534' }}>↩ In</button>}
                      <button onClick={() => printGatePass(r)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e' }}>🖨️</button>
                      <button onClick={() => sendGatePassToWhatsApp(r)} style={{ ...delBtn, background: '#25d366', color: 'white' }}>💬</button>
                    </div>
                  )},
                ]}
                mobileConfig={{
                  accent: r => r.status === 'Exited' ? C.red : r.status === 'Returned' ? C.emerald : '#ca8a04',
                  title:  r => `🎓 ${r.student_name}`,
                  subtitle: r => `${r.reason} · ${r.class_name || '—'}`,
                  badge:  r => <Pill label={r.status} />,
                  meta: r => [
                    `📅 ${fmtDate(r.exit_date)}${r.exit_time ? ' ' + r.exit_time : ''}`,
                    r.expected_return_time ? `⏰ Return: ${r.expected_return_time}` : null,
                    `Parent: ${r.parent_informed}`,
                  ],
                  actions: r => (
                    <div style={{ display: 'flex', gap: 5 }}>
                      {isGatePassIssuer && canTransition(r.status, 'Exited')   && <button onClick={() => updateGPStatusMon(r.id, r.status, 'Exited')}   style={{ ...delBtn, background: '#fee2e2', color: C.red,     fontSize: 11 }}>→ Out</button>}
                      {canTransition(r.status, 'Returned') && <button onClick={() => checkInGatePassMon(r)} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 11 }}>↩ In</button>}
                      <button onClick={() => printGatePass(r)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e', fontSize: 11 }}>🖨️</button>
                      <button onClick={() => sendGatePassToWhatsApp(r)} style={{ ...delBtn, background: '#25d366', color: 'white', fontSize: 11 }}>💬</button>
                    </div>
                  ),
                }}
              />
            </div>
          </Card>
        </>
      )}

      {/* ── Hostel Leave ── */}
      {subTab === 'hostel' && (
        <>
          <StatMini items={[
            { label: 'Currently away', value: hlAway.length,    color: C.red     },
            { label: 'Overdue',        value: hlOverdue.length, color: C.amber   },
            { label: 'Returned',       value: hlRecords.filter(r => r.status === 'Returned').length, color: C.emerald },
            { label: 'Total records',  value: hlRecords.length, color: C.navy    },
          ]} />
          <Card style={{ marginBottom: 14 }}>
            <CardHead icon="🏠" title={`Boarders away (${hlAway.length})`} accentColor={C.red} isMobile={mob} />
            <div style={{ padding: '0 16px' }}>
              {hlLoading && <div style={{ color: C.slate[400], padding: 16, fontFamily: font }}>Loading…</div>}
              {!hlLoading && hlAway.length === 0 && <EmptyState msg="✅ All boarders are in the hostel" />}
              {!hlLoading && hlAway.map(r => {
                const isOverdue = hlOverdue.includes(r.id)
                return (
                  <MonitorRow key={r.id}
                    initLetter={r.student_name?.[0]} avatarColor={isOverdue ? C.red : C.navy}
                    name={<>{r.student_name}{isOverdue && <span style={{ marginLeft: 8, fontSize: 11, color: C.red, fontWeight: 700, fontFamily: font }}>⚠ OVERDUE</span>}</>}
                    sub={['🏠 ' + (r.house || '—'), r.class_name, r.reason].filter(Boolean).join(' · ')}
                    meta={[
                      `Left: ${fmtDate(r.departure_date)}`,
                      r.return_date ? `Return by: ${fmtDate(r.return_date)}${isOverdue ? ' ⚠' : ''}` : null,
                    ].filter(Boolean)}
                    elapsedRecord={{ created_at: r.created_at }}
                    statusLabel={isOverdue ? 'Overdue' : 'Out'}
                    actions={[
                      actionBtn('↩ Returned', () => updateHLStatus(r.id, 'Out', 'Returned'), { background: '#dcfce7', color: '#166534' }),
                      actionBtn('✕', () => softDelete('hostel_leave_records', r.id, loadHL), { background: '#fee2e2', color: C.red }),
                    ]}
                  />
                )
              })}
            </div>
          </Card>
          <Card style={{ marginBottom: 14 }}>
            <CardHead icon="📝" title="Record hostel leave"
              right={<Btn small variant={showHLForm ? 'ghost' : 'primary'} onClick={() => setShowHLForm(v => !v)}>{showHLForm ? '✕ Cancel' : '+ Add'}</Btn>}
              isMobile={mob} />
            {showHLForm && (
              <div style={{ padding: '14px 16px' }}>
                <form onSubmit={saveHL}>
                  <div style={grid2(mob)}>
                    <div style={span2}>
                      <FormField label="Search & select student *">
                        <StudentAutocomplete students={students} resetKey={hlResetKey} onSelect={onSelectHL} />
                        <StudentChip student={hlStudent} onClear={() => { setHLStudent(null); setHLForm(f => ({ ...f, student_name: '', class_name: '', house: '', course: '', hostel_type: '' })); setHLResetKey(k => k + 1) }} />
                      </FormField>
                    </div>
                    <FormField label="Class"><FormSelect field="class_name" value={hlForm.class_name} onChange={set_hl} options={CLASS_OPTIONS} placeholder="Select class…" /></FormField>
                    <FormField label="House"><FormSelect field="house" value={hlForm.house} onChange={set_hl} options={HOUSE_OPTIONS} placeholder="Select house…" /></FormField>
                    <FormField label="Course"><FormSelect field="course" value={hlForm.course} onChange={set_hl} options={COURSES} placeholder="Select course…" /></FormField>
                    <FormField label="Hostel Type"><FormSelect field="hostel_type" value={hlForm.hostel_type} onChange={set_hl} options={HOSTEL_TYPES} placeholder="Select type…" /></FormField>
                    <FormField label="Reason"><FormSelect field="reason" value={hlForm.reason} onChange={set_hl} options={HOSTEL_LEAVE_REASONS} placeholder="Select reason…" /></FormField>
                    <FormField label="Departure Date"><FormInput field="departure_date" value={hlForm.departure_date} onChange={set_hl} type="date" /></FormField>
                    <FormField label="Expected Return"><FormInput field="return_date" value={hlForm.return_date} onChange={set_hl} type="date" /></FormField>
                    <div style={span2}><FormField label="Remarks"><FormTextarea field="remarks" value={hlForm.remarks} onChange={set_hl} /></FormField></div>
                  </div>
                  <SaveBtn label="Record Leave" saving={saving} />
                </form>
              </div>
            )}
          </Card>
          <Card>
            <CardHead icon="📁" title="All hostel leave records" sub={`${hlRecords.length} total`} isMobile={mob}
              right={<Btn small variant="ghost" onClick={() => exportToExcel(hlRecords, [
                { key: 'departure_date', label: 'Departed' }, { key: 'student_name', label: 'Student' },
                { key: 'house', label: 'House' }, { key: 'reason', label: 'Reason' },
                { key: 'return_date', label: 'Return By' }, { key: 'status', label: 'Status' },
              ], 'HostelLeave')}>📥 Excel</Btn>}
            />
            <RecordsTable loading={hlLoading} rows={hlRecords}
              columns={[
                { key: 'departure_date', label: 'Departed',  render: r => fmtDate(r.departure_date) },
                { key: 'student_name',   label: 'Student',   render: r => <b style={{ fontFamily: font }}>{r.student_name}</b> },
                { key: 'house',          label: 'House',     render: r => r.house ? <span style={{ color: C.emerald, fontWeight: 700, fontFamily: font }}>🏠 {r.house}</span> : '—' },
                { key: 'reason',         label: 'Reason' },
                { key: 'return_date',    label: 'Return By', render: r => { const ov = r.status === 'Out' && r.return_date && r.return_date < today(); return <span style={{ color: ov ? C.red : 'inherit', fontWeight: ov ? 700 : 400, fontFamily: font }}>{fmtDate(r.return_date)}{ov ? ' ⚠' : ''}</span> } },
                { key: 'status',         label: 'Status',    render: r => <Pill label={hlOverdue.includes(r.id) ? 'Overdue' : r.status} /> },
                { key: '_a',             label: 'Actions',   render: r => (
                  <div style={{ display: 'flex', gap: 4 }}>
                    {canTransition(r.status, 'Returned') && <button onClick={() => updateHLStatus(r.id, r.status, 'Returned')} style={{ ...delBtn, background: '#dcfce7', color: '#166534' }}>↩</button>}
                    <button onClick={() => softDelete('hostel_leave_records', r.id, loadHL)} style={delBtn}>Archive</button>
                  </div>
                )},
              ]}
              mobileConfig={{
                accent: r => hlOverdue.includes(r.id) ? C.red : r.status === 'Returned' ? C.emerald : C.navy,
                title:  r => `🎓 ${r.student_name}`,
                subtitle: r => `${r.reason} · ${r.house ? '🏠 ' + r.house : '—'}`,
                badge:  r => <Pill label={hlOverdue.includes(r.id) ? 'Overdue' : r.status} />,
                meta: r => [
                  `Left: ${fmtDate(r.departure_date)}`,
                  r.return_date ? `Return by: ${fmtDate(r.return_date)}${hlOverdue.includes(r.id) ? ' ⚠' : ''}` : null,
                  r.class_name || null,
                ].filter(Boolean),
                actions: r => (
                  <div style={{ display: 'flex', gap: 5 }}>
                    {canTransition(r.status, 'Returned') && <button onClick={() => updateHLStatus(r.id, r.status, 'Returned')} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 11 }}>↩ Returned</button>}
                    <button onClick={() => softDelete('hostel_leave_records', r.id, loadHL)} style={{ ...delBtn, fontSize: 11 }}>Archive</button>
                  </div>
                ),
              }}
            />
          </Card>
        </>
      )}

      {/* ── Staff Leave ── */}
      {subTab === 'staff' && (
        <>
          <StatMini items={[
            { label: 'Pending',  value: staffPending.length, color: C.amber   },
            { label: 'On leave', value: staffOnLeave.length, color: C.red     },
            { label: 'Returned', value: staffRecords.filter(r => r.status === 'Returned').length, color: C.emerald },
            { label: 'Total',    value: staffRecords.length, color: C.navy    },
          ]} />
          {staffPending.length > 0 && (
            <Card style={{ marginBottom: 14 }}>
              <CardHead icon="⏳" title={`Pending approval (${staffPending.length})`} accentColor={C.amber} isMobile={mob} />
              <div style={{ padding: '0 16px' }}>
                {staffPending.map(r => (
                  <MonitorRow key={r.id}
                    initLetter={r.staff_name?.[0]} avatarColor="#ca8a04"
                    name={r.staff_name}
                    sub={[r.role, r.department].filter(Boolean).join(' · ')}
                    meta={[
                      r.leave_type || null,
                      `${fmtDate(r.from_date)} – ${fmtDate(r.to_date)}`,
                      r.days ? `${r.days} day${r.days > 1 ? 's' : ''}` : null,
                    ].filter(Boolean)}
                    elapsedRecord={{ created_at: r.created_at }}
                    statusLabel="Pending"
                    actions={[
                      actionBtn('✓ Approve', () => updateStaffStatus(r.id, 'Pending', 'Approved'), { background: '#dcfce7', color: '#166534' }),
                      actionBtn('✕', () => softDelete('staff_leave_requests', r.id, loadStaff), { background: '#fee2e2', color: C.red }),
                    ]}
                  />
                ))}
              </div>
            </Card>
          )}
          <Card style={{ marginBottom: 14 }}>
            <CardHead icon="📝" title="Log staff leave"
              right={<Btn small variant={showStaffForm ? 'ghost' : 'primary'} onClick={() => setShowStaffForm(v => !v)}>{showStaffForm ? '✕ Cancel' : '+ Add'}</Btn>}
              isMobile={mob} />
            {showStaffForm && (
              <div style={{ padding: '14px 16px' }}>
                <form onSubmit={saveStaff}>
                  <div style={grid2(mob)}>
                    <FormField label="Staff Name *"><FormInput field="staff_name" value={staffForm.staff_name} onChange={set_staff} required /></FormField>
                    <FormField label="Role / Designation"><FormInput field="role" value={staffForm.role} onChange={set_staff} placeholder="e.g. Class Teacher" /></FormField>
                    <FormField label="Department"><FormSelect field="department" value={staffForm.department} onChange={set_staff} options={STAFF_DEPARTMENTS} placeholder="Select dept…" /></FormField>
                    <FormField label="Leave Type"><FormSelect field="leave_type" value={staffForm.leave_type} onChange={set_staff} options={STAFF_LEAVE_TYPES} placeholder="Select type…" /></FormField>
                    <FormField label="From Date"><FormInput field="from_date" value={staffForm.from_date} onChange={set_staff} type="date" /></FormField>
                    <FormField label="To Date"><FormInput field="to_date" value={staffForm.to_date} onChange={set_staff} type="date" /></FormField>
                    <FormField label="Days (auto)">
                      <input type="text" readOnly style={{ ...inp, background: C.slate[50], color: C.navy, fontWeight: 700 }} value={staffForm.days || '—'} />
                    </FormField>
                    <FormField label="Status"><FormSelect field="status" value={staffForm.status} onChange={set_staff} options={['Pending', 'Approved', 'Returned']} /></FormField>
                    <div style={span2}><FormField label="Remarks"><FormTextarea field="remarks" value={staffForm.remarks} onChange={set_staff} /></FormField></div>
                  </div>
                  <SaveBtn label="Save Leave Request" saving={saving} />
                </form>
              </div>
            )}
          </Card>
          <Card>
            <CardHead icon="📁" title="All staff leave records" sub={`${staffRecords.length} total`} isMobile={mob}
              right={<Btn small variant="ghost" onClick={() => exportToExcel(staffRecords, [
                { key: 'from_date', label: 'From' }, { key: 'to_date', label: 'To' },
                { key: 'staff_name', label: 'Staff' }, { key: 'department', label: 'Dept' },
                { key: 'leave_type', label: 'Type' }, { key: 'days', label: 'Days' }, { key: 'status', label: 'Status' },
              ], 'StaffLeave')}>📥 Excel</Btn>}
            />
            <RecordsTable loading={staffLoading} rows={staffRecords}
              columns={[
                { key: 'from_date',  label: 'From',   render: r => fmtDate(r.from_date) },
                { key: 'to_date',    label: 'To',     render: r => fmtDate(r.to_date) },
                { key: 'staff_name', label: 'Staff',  render: r => <b style={{ fontFamily: font }}>{r.staff_name}</b> },
                { key: 'department', label: 'Dept',   render: r => r.department ? <span style={{ color: C.violet, fontWeight: 700, fontFamily: font }}>{r.department}</span> : '—' },
                { key: 'leave_type', label: 'Type' },
                { key: 'days',       label: 'Days' },
                { key: 'status',     label: 'Status', render: r => <Pill label={r.status} /> },
                { key: '_a',         label: 'Actions', render: r => (
                  <div style={{ display: 'flex', gap: 4 }}>
                    {canTransition(r.status, 'Approved') && <button onClick={() => updateStaffStatus(r.id, r.status, 'Approved')}  style={{ ...delBtn, background: '#dcfce7', color: '#166534' }}>✓</button>}
                    {canTransition(r.status, 'Returned') && <button onClick={() => updateStaffStatus(r.id, r.status, 'Returned')}  style={{ ...delBtn, background: '#f3f0e8',  color: C.slate[600] }}>↩</button>}
                    <button onClick={() => softDelete('staff_leave_requests', r.id, loadStaff)} style={delBtn}>Archive</button>
                  </div>
                )},
              ]}
              mobileConfig={{
                accent: r => r.status === 'Approved' ? C.emerald : r.status === 'Pending' ? C.amber : r.status === 'Returned' ? C.slate[400] : C.navy,
                title:  r => `👩‍🏫 ${r.staff_name}`,
                subtitle: r => `${r.leave_type || '—'}${r.department ? ' · ' + r.department : ''}`,
                badge:  r => <Pill label={r.status} />,
                meta: r => [
                  `${fmtDate(r.from_date)} – ${fmtDate(r.to_date)}`,
                  r.days ? `${r.days} day${r.days > 1 ? 's' : ''}` : null,
                  r.role || null,
                ].filter(Boolean),
                actions: r => (
                  <div style={{ display: 'flex', gap: 5 }}>
                    {canTransition(r.status, 'Approved') && <button onClick={() => updateStaffStatus(r.id, r.status, 'Approved')} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 11 }}>✓ Approve</button>}
                    {canTransition(r.status, 'Returned') && <button onClick={() => updateStaffStatus(r.id, r.status, 'Returned')} style={{ ...delBtn, background: '#f3f0e8',  color: C.slate[600], fontSize: 11 }}>↩ Return</button>}
                    <button onClick={() => softDelete('staff_leave_requests', r.id, loadStaff)} style={{ ...delBtn, fontSize: 11 }}>Archive</button>
                  </div>
                ),
              }}
            />
          </Card>
        </>
      )}

      {/* ── Visitors Inside ── */}
      {subTab === 'visitors' && (
        <Card>
          <CardHead icon="👤" title={`Visitors currently inside (${visitors.length})`} accentColor={C.teal} isMobile={mob} />
          <div style={{ padding: '0 16px' }}>
            {visitors.length === 0 && <EmptyState msg="✅ No visitors currently inside" />}
            {visitors.map(v => (
              <MonitorRow key={v.id}
                initLetter={v.visitor_name?.[0]} avatarColor={C.teal}
                name={v.visitor_name}
                sub={`${v.purpose} · Meeting: ${v.meeting_with || '—'}`}
                meta={[
                  `In: ${v.in_time || fmtDate(v.visit_date)}`,
                  v.phone ? `📞 ${v.phone}` : null,
                  v.id_proof ? `ID: ${v.id_proof}` : null,
                ].filter(Boolean)}
                elapsedRecord={{ created_at: v.created_at }}
                statusLabel="Active"
                actions={[
                  <button key="out" onClick={async () => {
                    const now = new Date().toTimeString().slice(0, 5)
                    await supabase.from('reception_visitors').update({ out_time: now }).eq('id', v.id)
                    setVisitors(prev => prev.filter(x => x.id !== v.id))
                  }} style={{ ...delBtn, background: '#dcfce7', color: '#166534' }}>✓ Mark Out</button>,
                  <button key="pr" onClick={() => printVisitorBadge(v)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e' }}>🖨️</button>,
                ]}
              />
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN PAGE
// ─────────────────────────────────────────────────────────────────────────────
// ── FRONT DESK (home) ─────────────────────────────────────────────────────────
// One screen the receptionist can run the whole day from: what needs action
// right now (with the action inline), one-key shortcuts, a student finder that
// shows live in/out status, the day's activity feed and a 7-day pulse.
const hhmmNow = () => new Date().toTimeString().slice(0, 5)
const waLink = (phone, msg) => {
  const d = String(phone || '').replace(/\D/g, '')
  if (!d) return null
  return `https://wa.me/${d.length === 10 ? '91' + d : d}?text=${encodeURIComponent(msg)}`
}
const minsSince = iso => iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 60000) : 0
const durLabel = m => m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d`

const QUICK_ACTIONS = [
  { key: 'V', tab: 'Visitor Book',      label: 'Sign in visitor',  icon: RIcon.visitor,   hint: 'Badge & ID proof' },
  { key: 'G', tab: 'Gate Pass',         label: 'Issue gate pass',  icon: RIcon.gate,      hint: 'Exit & return' },
  { key: 'E', tab: 'Enquiry',           label: 'New enquiry',      icon: RIcon.enquiry,   hint: 'Admission lead' },
  { key: 'W', tab: 'Walk-in',           label: 'Walk-in admission', icon: RIcon.enquiry,  hint: 'Parent at the desk' },
  { key: 'L', tab: 'Leave Application', label: 'Leave request',    icon: RIcon.leave,     hint: 'Print & approve' },
  { key: 'P', tab: 'Parent Items',      label: 'Log parcel',       icon: RIcon.items,     hint: 'House-wise' },
  { key: 'C', tab: 'Complaint',         label: 'Log complaint',    icon: RIcon.complaint, hint: 'Assign & track' },
  { key: 'M', tab: 'Monitors',          label: 'Live monitors',    icon: RIcon.monitor,   hint: 'Who is outside' },
  { key: 'S', tab: 'Student 360°',      label: 'Student 360°',     icon: RIcon.s360,      hint: 'Full profile' },
]

function FrontDesk({ currentUserName, mob, students, enquiries, visitors, gatePasses, parentItems, leaveApps, complaints, goTab, onVisitorOut, onGatePassReturn, onFollowUpDone, onSummary }) {
  const [q, setQ] = useState('')
  const finderRef = useRef(null)
  const t = today()

  useEffect(() => {
    const onKey = e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return
      if (e.key === '/') { e.preventDefault(); finderRef.current?.focus(); return }
      const hit = QUICK_ACTIONS.find(a => a.key.toLowerCase() === e.key.toLowerCase())
      if (hit) { e.preventDefault(); goTab(hit.tab) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goTab])

  // ── Action queue ──────────────────────────────────────────────────────────
  const queue = useMemo(() => {
    const items = []
    const nowHM = hhmmNow()

    gatePasses.filter(g => g.status === 'Issued' || g.status === 'Exited').forEach(g => {
      const late = (g.return_date && g.return_date < t) ||
        (g.expected_return_time && (g.exit_date || t) <= t && ((g.exit_date || t) < t || g.expected_return_time < nowHM) && !g.return_date)
      if (!late) return
      items.push({
        id: 'gp' + g.id, sev: 3, icon: '🚪', title: `${g.student_name} is overdue`,
        sub: `${g.reason || 'Gate pass'}${g.house ? ' · ' + g.house : ''}${g.return_date ? ' · due ' + fmtDate(g.return_date) : g.expected_return_time ? ' · due ' + g.expected_return_time : ''}`,
        primary: { label: 'Check in', run: () => onGatePassReturn(g) }, tab: 'Gate Pass',
      })
    })

    visitors.filter(v => !v.out_time && v.visit_date <= t).forEach(v => {
      const m = minsSince(v.created_at)
      const stale = v.visit_date < t
      if (!stale && m < 120) return
      items.push({
        id: 'vi' + v.id, sev: stale ? 3 : 2, icon: '🧑‍💼', title: `${v.visitor_name} still inside`,
        sub: `${stale ? 'Signed in ' + fmtDate(v.visit_date) : 'Inside ' + durLabel(m)}${v.meeting_with ? ' · ' + v.meeting_with : ''}`,
        primary: { label: 'Mark out', run: () => onVisitorOut(v) }, tab: 'Visitor Book',
      })
    })

    complaints.filter(c => ['Open', 'In Progress', 'Reopened'].includes(c.status) && (c.priority === 'Urgent' || c.priority === 'High' || c.status === 'Reopened')).forEach(c => {
      items.push({
        id: 'co' + c.id, sev: c.priority === 'Urgent' ? 3 : 2, icon: '📣', title: `${c.priority || 'High'} complaint · ${c.subject || c.category || 'Complaint'}`,
        sub: `${c.parent_name || c.student_name || '—'} · ${c.status}${c.assigned_to ? ' · ' + c.assigned_to : ' · unassigned'}`,
        primary: { label: 'Open', run: () => goTab('Complaint') }, tab: 'Complaint',
      })
    })

    enquiries.filter(e => e.follow_up_date && e.follow_up_date <= t && !['Converted', 'Closed'].includes(e.status)).forEach(e => {
      const link = waLink(e.phone, `Namaste ${e.parent_name || ''}, this is GNSI. Following up on your admission enquiry${e.student_name ? ' for ' + e.student_name : ''}. May we help you with anything further?`)
      items.push({
        id: 'en' + e.id, sev: e.follow_up_date < t ? 2 : 1, icon: '📞', title: `Follow up · ${e.student_name || e.parent_name || 'Enquiry'}`,
        sub: `${e.follow_up_date < t ? 'Overdue since ' + fmtDate(e.follow_up_date) : 'Due today'}${e.phone ? ' · ' + e.phone : ''}${e.class_interest ? ' · ' + e.class_interest : ''}`,
        link, primary: { label: 'Open', run: () => goTab('Enquiry') }, tab: 'Enquiry',
      })
    })

    visitors.filter(v => v.follow_up_required && v.follow_up_status !== 'Done' && (!v.follow_up_date || v.follow_up_date <= t)).forEach(v => {
      items.push({
        id: 'vf' + v.id, sev: 1, icon: '🔔', title: `Visitor follow-up · ${v.visitor_name}`,
        sub: `${v.purpose || 'Visit'}${v.follow_up_date ? ' · ' + fmtDate(v.follow_up_date) : ''}${v.phone ? ' · ' + v.phone : ''}`,
        link: waLink(v.phone, `Namaste ${v.visitor_name}, this is GNSI following up on your recent visit.`),
        primary: { label: 'Done', run: () => onFollowUpDone(v.id) }, tab: 'Visitor Book',
      })
    })

    leaveApps.filter(a => a.status === 'Pending').forEach(a => {
      items.push({
        id: 'la' + a.id, sev: 1, icon: '📝', title: `Leave awaiting approval · ${a.student_name}`,
        sub: `${fmtDate(a.from_date)} → ${fmtDate(a.to_date)}${a.printed_at ? ' · printed' : ' · print first'}`,
        primary: { label: 'Review', run: () => goTab('Leave Application') }, tab: 'Leave Application',
      })
    })

    const oldParcels = parentItems.filter(p => p.status === 'Pending' && minsSince(p.created_at) > 3 * 1440)
    if (oldParcels.length) items.push({
      id: 'pi', sev: 1, icon: '📦', title: `${oldParcels.length} parcel${oldParcels.length > 1 ? 's' : ''} waiting 3+ days`,
      sub: 'Hand over to students or return to parents',
      primary: { label: 'Open', run: () => goTab('Parent Items') }, tab: 'Parent Items',
    })

    return items.sort((a, b) => b.sev - a.sev)
  }, [gatePasses, visitors, complaints, enquiries, leaveApps, parentItems, t, goTab, onGatePassReturn, onVisitorOut, onFollowUpDone])

  // ── Student finder with live status ───────────────────────────────────────
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (s.length < 2) return []
    return students.filter(x => String(x.name || '').toLowerCase().includes(s) || String(x.gcc_no || '').includes(s) || String(x.phone || '').includes(s)).slice(0, 6)
  }, [q, students])
  const statusOf = s => {
    const gp = gatePasses.find(g => g.student_name === s.name && (g.status === 'Issued' || g.status === 'Exited'))
    if (gp) return { label: gp.status === 'Exited' ? 'Outside campus' : 'Pass issued', color: C.red, bg: '#fee2e2' }
    return { label: 'On campus', color: '#166534', bg: '#dcfce7' }
  }

  // ── Feed + 7-day pulse ────────────────────────────────────────────────────
  const feed = useMemo(() => {
    const isToday = r => (r.created_at || '').slice(0, 10) === t || (r.created_at && new Date(r.created_at).toDateString() === new Date().toDateString())
    const mk = (rows, icon, text) => rows.filter(isToday).map(r => ({ id: icon + r.id, at: r.created_at, icon, text: text(r) }))
    return [
      ...mk(visitors, '🧑‍💼', r => `${r.visitor_name} visited — ${r.purpose || 'visit'}`),
      ...mk(gatePasses, '🚪', r => `Gate pass · ${r.student_name} (${r.status})`),
      ...mk(enquiries, '📞', r => `Enquiry · ${r.student_name || r.parent_name || r.phone || '—'}`),
      ...mk(leaveApps, '📝', r => `Leave · ${r.student_name} (${r.status})`),
      ...mk(parentItems, '📦', r => `Parcel for ${r.student_name || '—'}`),
      ...mk(complaints, '📣', r => `Complaint · ${r.subject || r.category || '—'}`),
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 12)
  }, [visitors, gatePasses, enquiries, leaveApps, parentItems, complaints, t])

  const pulse = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d })
    const key = d => d.toLocaleDateString('en-CA')
    return days.map(d => {
      const k = key(d)
      const v = visitors.filter(x => x.visit_date === k).length
      const e = enquiries.filter(x => (x.enquiry_date || (x.created_at || '').slice(0, 10)) === k).length
      return { label: d.toLocaleDateString('en-IN', { weekday: 'short' }).slice(0, 2), v, e, total: v + e }
    })
  }, [visitors, enquiries])
  const maxPulse = Math.max(1, ...pulse.map(p => p.total))
  const sevColor = s => s >= 3 ? C.red : s === 2 ? C.amber : C.sky

  const urgentCount = queue.filter(i => i.sev >= 3).length
  const health = Math.max(0, Math.min(100, 100 - urgentCount * 18 - queue.filter(i => i.sev === 2).length * 8 - queue.filter(i => i.sev === 1).length * 3))
  const who = (currentUserName || '').split(' ')[0] || 'team'
  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const mini = { height: 30, padding: '0 11px', borderRadius: 9, border: 'none', cursor: 'pointer', fontWeight: 700, fontSize: 12, fontFamily: font, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }

  return (
    <>
      {/* Spotlight */}
      <div className="rx-spot rx-rise" style={{ display: 'flex', alignItems: 'center', gap: mob ? 14 : 24, flexWrap: mob ? 'wrap' : 'nowrap' }}>
        <div className="rx-ring" style={{ '--p': health, '--c': health >= 80 ? C.emerald : health >= 50 ? C.gold : C.red }}><span>{health}</span></div>
        <div style={{ flex: 1, minWidth: 0, position: 'relative', zIndex: 1 }}>
          <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.18em', textTransform: 'uppercase', color: C.gold, fontFamily: font }}>Desk health</div>
          <div style={{ fontFamily: serif, fontSize: mob ? 24 : 30, fontWeight: 600, lineHeight: 1.1, color: C.navy, marginTop: 3 }}>{greet}, <span style={{ fontStyle: 'italic', fontWeight: 500, color: '#8a6118' }}>{who}</span></div>
          <div style={{ fontSize: 13, color: C.slate[600], marginTop: 6, fontFamily: font }}>
            {queue.length ? <>{queue.length} item{queue.length > 1 ? 's' : ''} need your attention{urgentCount ? <> — <b style={{ color: C.red }}>{urgentCount} urgent</b></> : null}.</> : 'Everything is in order. Enjoy the calm.'}
          </div>
        </div>
        {!mob && <span style={{ fontSize: 11, color: C.slate[500], fontFamily: font, position: 'relative', zIndex: 1, textAlign: 'right', lineHeight: 1.7 }}>Press a key to jump<br /><kbd className="rx-kbd">/</kbd> finds a student</span>}
      </div>

      {/* Quick actions */}
      <Card className="rx-rise" style={{ animationDelay: '.08s' }}>
        <CardHead title="Quick actions" sub="One tap — or one key — to the task" isMobile={mob} />
        <div style={{ padding: mob ? 12 : 18, display: 'grid', gridTemplateColumns: mob ? 'repeat(2,1fr)' : 'repeat(3,1fr)', gap: 10 }}>
          {QUICK_ACTIONS.map(a => (
            <button key={a.key} className="rx-act" onClick={() => goTab(a.tab)}>
              <span className="rx-act-ic"><a.icon size={18} /></span>
              <span style={{ flex: 1, textAlign: 'left', minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 700, fontSize: 13, color: C.slate[900] }}>{a.label}</span>
                <span style={{ display: 'block', fontSize: 11, color: C.slate[500], marginTop: 2 }}>{a.hint}</span>
              </span>
              {!mob && <kbd className="rx-kbd">{a.key}</kbd>}
            </button>
          ))}
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr' : '1.35fr 1fr', gap: 16, alignItems: 'start' }}>
        {/* Action queue */}
        <Card className="rx-rise" style={{ animationDelay: '.16s' }}>
          <CardHead title="Needs attention" sub="Ranked by urgency — act without leaving this screen" isMobile={mob}
            right={queue.length > 0 && <span className="rx-badge">{queue.length}</span>} />
          {queue.length === 0 ? (
            <div style={{ padding: '34px 20px', textAlign: 'center', color: C.slate[500], fontFamily: font }}>
              <div style={{ fontSize: 30 }}>✅</div>
              <div style={{ fontFamily: serif, fontSize: 16, color: C.slate[800], marginTop: 6 }}>Desk is clear</div>
              <div style={{ fontSize: 12, marginTop: 3 }}>No overdue returns, stale visitors or due follow-ups.</div>
            </div>
          ) : queue.slice(0, 10).map(it => (
            <div key={it.id} className="rx-q" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: mob ? '11px 14px' : '13px 20px', borderTop: `1px solid ${C.slate[100]}`, borderLeft: `3px solid ${sevColor(it.sev)}` }}>
              <span className={'rx-sev s' + it.sev}>{it.icon}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13, color: C.slate[900], overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</div>
                <div style={{ fontSize: 11.5, color: C.slate[500], marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.sub}</div>
              </div>
              {it.link && <a href={it.link} target="_blank" rel="noreferrer" style={{ ...mini, background: '#dcfce7', color: '#166534' }} title="WhatsApp">💬</a>}
              <button style={{ ...mini, background: `linear-gradient(180deg,${C.navyMid},${C.navy})`, color: '#fff' }} onClick={it.primary.run}>{it.primary.label}</button>
            </div>
          ))}
          {queue.length > 10 && <div style={{ padding: '10px 20px', fontSize: 12, color: C.slate[500], borderTop: `1px solid ${C.slate[100]}`, fontFamily: font }}>+ {queue.length - 10} more — clear the top items first</div>}
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Finder */}
          <Card>
            <CardHead title="Find a student" sub="Name, GCC no. or phone" isMobile={mob} />
            <div style={{ padding: mob ? 12 : 16 }}>
              <input ref={finderRef} value={q} onChange={e => setQ(e.target.value)} placeholder="Type to search…" style={{ ...inp, background: '#fff' }} />
              {matches.map(s => {
                const st = statusOf(s)
                const call = String(s.phone || '').replace(/\D/g, '')
                return (
                  <div key={s.id || s.gcc_no || s.name} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 2px', borderBottom: `1px solid ${C.slate[100]}` }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13, color: C.slate[900] }}>{s.name}</div>
                      <div style={{ fontSize: 11.5, color: C.slate[500] }}>{[classOf(s), s.house, s.gcc_no ? 'GCC ' + gccStr(s.gcc_no) : null].filter(Boolean).join(' · ')}</div>
                    </div>
                    <span style={{ fontSize: 10.5, fontWeight: 800, padding: '3px 8px', borderRadius: 99, background: st.bg, color: st.color, whiteSpace: 'nowrap' }}>{st.label}</span>
                    {call && <a href={`tel:${call}`} style={{ ...mini, background: C.slate[100], color: C.slate[700] }} title="Call parent">📞</a>}
                  </div>
                )
              })}
              {q.trim().length >= 2 && !matches.length && <div style={{ fontSize: 12, color: C.slate[500], padding: '10px 2px' }}>No student matches “{q}”.</div>}
              {matches.length > 0 && <button style={{ ...mini, marginTop: 10, background: C.goldSoft, color: '#8a6118' }} onClick={() => goTab('Student 360°')}>Open full Student 360° →</button>}
            </div>
          </Card>

          {/* Pulse */}
          <Card>
            <CardHead title="7-day pulse" sub="Visitors + enquiries per day" isMobile={mob} right={<button style={{ ...mini, background: C.slate[100], color: C.slate[700] }} onClick={onSummary}>🖨️ Daily summary</button>} />
            <div style={{ padding: mob ? 12 : 16, display: 'flex', alignItems: 'flex-end', gap: 8, height: 120 }}>
              {pulse.map((p, i) => (
                <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: C.slate[600] }}>{p.total || ''}</span>
                  <div className="rx-bar" title={`${p.v} visitors · ${p.e} enquiries`} style={{ animationDelay: `${i * 70}ms`, width: '100%', maxWidth: 30, height: `${Math.max(4, (p.total / maxPulse) * 70)}px`, borderRadius: '8px 8px 4px 4px', boxShadow: i === 6 ? '0 8px 16px -8px rgba(184,146,58,.9)' : 'none', background: i === 6 ? `linear-gradient(180deg,${C.gold},${C.goldLight})` : `linear-gradient(180deg,${C.navyMid},${C.navy})`, opacity: i === 6 ? 1 : .72 }} />
                  <span style={{ fontSize: 10, color: C.slate[400], fontWeight: 600 }}>{p.label}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Activity feed */}
      <Card>
        <CardHead title="Today's activity" sub="Everything logged at the desk, newest first" isMobile={mob} />
        <div className="rx-tl">
        {feed.length === 0 ? <div style={{ padding: 24, fontSize: 12.5, color: C.slate[500], textAlign: 'center', fontFamily: font }}>Nothing logged yet today.</div> : feed.map(f => (
          <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: mob ? '9px 14px' : '10px 20px', fontSize: 13, fontFamily: font }}>
            <span style={{ width: 22, height: 22, borderRadius: '50%', background: '#fff', border: `2px solid ${C.goldLight}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, position: 'relative', zIndex: 1, flexShrink: 0 }}>{f.icon}</span>
            <span style={{ flex: 1, minWidth: 0, color: C.slate[800], overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.text}</span>
            <span style={{ fontSize: 11.5, color: C.slate[400], fontVariantNumeric: 'tabular-nums' }}>{new Date(f.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        ))}
        </div>
      </Card>
    </>
  )
}

export default function ReceptionPage({ currentUser }) {
  const mob = useIsMobile()
  const userRole = (currentUser?.role || '').toLowerCase()
  const isGatePassIssuer = userRole === 'admin' || userRole === 'administrator' || userRole === 'superintendent' || userRole === 'hostel superintendent'
  const [activeTab,   setActiveTab]   = useState('Front Desk')
  const [search,      setSearch]      = useState('')
  const [enqSource,   setEnqSource]   = useState('All')   // Enquiry tab: filter by where the enquiry came from (Walk-in, Phone Call, Website …)
  const [loading,     setLoading]     = useState(false)
  const [saving,      setSaving]      = useState(false)
  const [piView,      setPiView]      = useState('list')

  const [students,    setStudents]    = useState([])
  const [enquiries,   setEnquiries]   = useState([])
  const [visitors,    setVisitors]    = useState([])
  const [gatePasses,  setGatePasses]  = useState([])
  const [parentItems, setParentItems] = useState([])
  const [customItems, setCustomItems] = useState([])
  const [hlRecords,   setHLRecords]   = useState([])
  const [leaveApps,   setLeaveApps]   = useState([])
  const [complaints,  setComplaints]  = useState([])
  const [coDetailId,  setCoDetailId]  = useState(null)   // complaint currently open in detail view
  const [coUpdates,   setCoUpdates]   = useState([])
  const [coUpdateText, setCoUpdateText] = useState('')
  const [coUpdateStatus, setCoUpdateStatus] = useState('')

  const [enquiryForm, setEnquiryForm] = useState(ENQ_DEF)
  const [visitorForm, setVisitorForm] = useState(VIS_DEF)
  const [visitorInq,  setVisitorInq]  = useState(INQ_DEF)
  const [visFilter,   setVisFilter]   = useState('All')
  const [gpForm,      setGpForm]      = useState(GP_DEF)
  const [piForm,      setPiForm]      = useState(PI_DEF)
  const [laForm,      setLaForm]      = useState(LA_DEF)
  const [coForm,      setCoForm]      = useState(CO_DEF)

  const [enquiryResetKey, setEnquiryResetKey] = useState(0)
  const [visitorResetKey, setVisitorResetKey] = useState(0)
  const [gpResetKey,      setGpResetKey]      = useState(0)
  const [piResetKey,      setPiResetKey]      = useState(0)
  const [laResetKey,      setLaResetKey]      = useState(0)
  const [coResetKey,      setCoResetKey]      = useState(0)

  const [enquiryStudent, setEnquiryStudent] = useState(null)
  const [visitorStudent, setVisitorStudent] = useState(null)
  const [gpStudent,      setGpStudent]      = useState(null)
  const [piStudent,      setPiStudent]      = useState(null)
  const [laStudent,      setLaStudent]      = useState(null)
  const [coStudent,      setCoStudent]      = useState(null)

  // FEATURE 4: repeat visitor cache
  const visitorHistoryRef = useRef({})

  useStudentsSync(() => getActiveStudents('*').then(data => setStudents(data || [])))   // a student changed on another page or device
  useEffect(() => {
    fetchAll()
    // ✦ Routed through studentQueries.js — was a plain, fully unfiltered
    // .select() (included dropout/soft-deleted students, and capped at
    // 1000 rows). Now active-only, matching Students.jsx, so the gate-pass/
    // visitor/Student 360° picker here can't show a student who's already
    // left, and won't silently truncate past 1000 students.
    getActiveStudents('*').then(data => setStudents(data || []))
    supabase.from('reception_custom_items').select('name').order('created_at').then(({ data }) => {
      if (data) setCustomItems(data.map(r => r.name))
    })
    supabase.from('hostel_leave_records').select('*').is('deleted_at', null).order('created_at', { ascending: false }).then(({ data }) => setHLRecords(data || []))
  }, [])

  const fetchAll = async () => {
    setLoading(true)
    const [e, v, g, p, la, co] = await Promise.all([
      supabase.from('reception_enquiries').select('*').is('deleted_at', null).order('created_at', { ascending: false }),
      supabase.from('reception_visitors').select('*').is('deleted_at', null).order('created_at', { ascending: false }),
      supabase.from('reception_gatepasses').select('*').is('deleted_at', null).order('created_at', { ascending: false }),
      supabase.from('reception_parent_items').select('*').is('deleted_at', null).order('created_at', { ascending: false }),
      supabase.from('leave_applications').select('*').is('deleted_at', null).order('created_at', { ascending: false }),
      supabase.from('reception_complaints').select('*').is('deleted_at', null).order('created_at', { ascending: false }),
    ])
    if (!e.error) setEnquiries(e.data || [])
    if (!v.error) {
      setVisitors(v.data || [])
      // FEATURE 4: build visitor history cache by phone
      const cache = {}
      ;(v.data || []).forEach(vis => {
        if (vis.phone) {
          if (!cache[vis.phone] || new Date(vis.created_at) > new Date(cache[vis.phone].created_at)) {
            cache[vis.phone] = vis
          }
        }
      })
      visitorHistoryRef.current = cache
    }
    if (!g.error) setGatePasses(g.data || [])
    if (!p.error) setParentItems(p.data || [])
    if (!la.error) setLeaveApps(la.data || [])
    if (!co.error) setComplaints(co.data || [])
    setLoading(false)
  }

  const handleInsert = async (table, payload, reset) => {
    setSaving(true)
    // Direct gate pass issuing is restricted to Admin / Superintendent — the
    // Leave Application → approve flow bypasses this (it inserts directly
    // via approveLeaveApp, not through handleInsert), so this only blocks
    // the standalone "Issue Gate Pass" form for other roles.
    if (table === 'reception_gatepasses' && !isGatePassIssuer) {
      alert('Only Admin or Superintendent can issue a gate pass directly. Use Leave Application instead.')
      setSaving(false)
      return
    }
    // FEATURE 6: duplicate gate pass detection
    if (table === 'reception_gatepasses' && payload.student_name) {
      const { data: existing } = await supabase.from('reception_gatepasses').select('id').eq('student_name', payload.student_name).in('status', ['Issued', 'Exited']).is('deleted_at', null)
      if (existing && existing.length > 0) { alert(`⚠ ${payload.student_name} already has an active gate pass.`); setSaving(false); return }
    }
    // FEATURE 6: duplicate enquiry detection by phone
    if (table === 'reception_enquiries' && payload.phone) {
      const { data: existing } = await supabase.from('reception_enquiries').select('id,student_name,status').eq('phone', payload.phone).is('deleted_at', null).limit(1)
      if (existing && existing.length > 0) {
        const prev = existing[0]
        if (!window.confirm(`⚠ Phone ${payload.phone} already has an enquiry (${prev.student_name || '—'}, status: ${prev.status}). Add another anyway?`)) {
          setSaving(false); return
        }
      }
    }
    const clean = Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, v === '' ? null : v]))
    let { error } = await supabase.from(table).insert(clean)
    // Parent items: if the student_id column hasn't been added yet (SQL not
    // run), save without it rather than blocking Reception.
    // If the student link columns haven't been added yet (SQL not run),
    // save without them rather than blocking Reception.
    if (error && /student_id|student_name/i.test(error.message || '') && (table === 'reception_parent_items' || table === 'reception_visitors')) {
      const { student_id, ...rest } = clean
      if (table === 'reception_visitors') delete rest.student_name
      ;({ error } = await supabase.from(table).insert(rest))
    }
    if (error) alert(error.message)
    else { reset(); fetchAll() }
    setSaving(false)
  }

  const handleDelete = async (table, id) => {
    if (!window.confirm('Archive this record?')) return
    await supabase.from(table).update({ deleted_at: new Date().toISOString() }).eq('id', id)
    fetchAll()
  }

  const deleteLeaveApp = async (app) => {
    if (!app.printed_at) { alert('Print the leave application first — it must be printed before it can be deleted.'); return }
    if (!window.confirm('Archive this leave application?')) return
    await supabase.from('leave_applications').update({ deleted_at: new Date().toISOString() }).eq('id', app.id)
    fetchAll()
  }

  const updateGPStatus = async (id, from, to) => { if (!isGatePassIssuer) return; if (!canTransition(from, to)) return; await supabase.from('reception_gatepasses').update({ status: to }).eq('id', id); fetchAll() }

  const checkInGatePass = async (record) => {
    if (!canTransition(record.status, 'Returned')) return
    const now = new Date()
    let isLate = false
    if (record.return_date && now > new Date(`${record.return_date}T23:59:59`)) isLate = true
    else if (record.expected_return_time && record.exit_date) {
      const expected = new Date(`${record.exit_date}T${record.expected_return_time}`)
      if (now > expected) isLate = true
    }
    let lateReason = null
    if (isLate) {
      lateReason = window.prompt(`${record.student_name} is returning late. Enter the reason for the late return:`)
      if (lateReason === null) return
      if (!lateReason.trim()) { alert('A reason is required for a late return.'); return }
    }
    await supabase.from('reception_gatepasses').update({
      status: 'Returned', actual_return_at: now.toISOString(),
      is_late: isLate, late_reason: isLate ? lateReason.trim() : null,
    }).eq('id', record.id)
    fetchAll()
  }

  // Promote a Pending leave application into an Issued gate pass, and link
  // the two records both ways so the application shows what it became and
  // the pass keeps a trail back to the original request.
  const handlePrintLA = async (app) => {
    const printedByName = currentUser?.userName || currentUser?.name || 'Staff'
    printLeaveApplication(app, printedByName)
    if (!app.printed_at) {
      const { data } = await supabase.from('leave_applications').update({
        printed_at: new Date().toISOString(), printed_by: printedByName,
      }).eq('id', app.id).select().single()
      if (data) fetchAll()
    }
  }

  const approveLeaveApp = async (app) => {
    if (app.status !== 'Pending') return
    if (!app.printed_at) { alert('Print the leave application first — it must be printed for signatures before it can be approved.'); return }
    const approverName = currentUser?.userName || currentUser?.name || 'Receptionist'
    const approverRole = currentUser?.role || ''
    if (!window.confirm(`Approve this leave application as ${approverName}?`)) return
    setSaving(true)
    const { data: existing } = await supabase.from('reception_gatepasses').select('id').eq('student_name', app.student_name).in('status', ['Issued', 'Exited']).is('deleted_at', null)
    if (existing && existing.length > 0) {
      alert(`⚠ ${app.student_name} already has an active gate pass. Resolve that first.`)
      setSaving(false)
      return
    }
    const { data: gp, error: gpErr } = await supabase.from('reception_gatepasses').insert({
      student_name: app.student_name, class_name: app.class_name, course: app.course,
      gcc_no: app.gcc_no, house: app.house, reason: app.reason,
      exit_date: app.from_date, return_date: app.to_date,
      responsible_contact: `${app.responsible_name || ''}${app.relation_to_student ? ' (' + app.relation_to_student + ')' : ''} · ${app.responsible_phone || ''}`,
      approved_by: approverName, parent_informed: 'Yes', status: 'Issued',
      remarks: app.address ? `Address: ${app.address}` : null,
    }).select().single()
    if (gpErr) { alert(gpErr.message); setSaving(false); return }
    const { error: lvErr } = await supabase.from('leave_applications').update({
      status: 'Approved', reviewed_by: approverName, reviewer_role: approverRole,
      reviewed_at: new Date().toISOString(), gate_pass_id: gp.id,
    }).eq('id', app.id)
    if (lvErr) alert('The gate pass was issued but the leave application could not be marked Approved: ' + lvErr.message)
    setSaving(false)
    fetchAll()
  }

  const rejectLeaveApp = async (app) => {
    if (app.status !== 'Pending') return
    if (!app.printed_at) { alert('Print the leave application first — it must be printed before it can be rejected.'); return }
    const reason = window.prompt('Reason for rejecting this leave application:')
    if (reason === null) return
    const reviewerName = currentUser?.userName || currentUser?.name || 'Receptionist'
    const { error: rjErr } = await supabase.from('leave_applications').update({
      status: 'Rejected', reviewed_by: reviewerName, reviewer_role: currentUser?.role || '',
      reviewed_at: new Date().toISOString(), rejection_reason: reason || null,
    }).eq('id', app.id)
    if (rjErr) alert('Could not reject: ' + rjErr.message)
    fetchAll()
  }
  const updatePIStatus = async (id, from, to) => { if (!canTransition(from, to)) return; await supabase.from('reception_parent_items').update({ status: to }).eq('id', id); fetchAll() }

  // Visitor Book save: visit row (+ linked enquiry when it is an admission visit)
  const isAdmissionVisit = visitorForm.purpose === 'Admission Enquiry' || visitorForm.visit_category === 'Admission'
  const resetVisitor = () => { setVisitorForm({ ...VIS_DEF, visit_date: today() }); setVisitorInq(INQ_DEF); setVisitorStudent(null); setVisitorResetKey(k => k + 1) }
  const saveVisitor = async () => {
    if (!visitorForm.visitor_name.trim()) { alert('Visitor name is required.'); return }
    if (!visitorForm.purpose) { alert('Select the purpose of visit.'); return }
    if (isAdmissionVisit) {
      if (!visitorInq.child_name.trim()) { alert("Course inquiry: enter the child's name."); return }
      if (!visitorInq.course_interest) { alert('Course inquiry: pick the course they are interested in.'); return }
      const contact = (visitorInq.contact_phone || visitorForm.phone || '').replace(/\D/g, '')
      if (contact.length < 10) { alert('Course inquiry: enter a 10-digit contact number.'); return }
    }
    setSaving(true)
    const visit = {
      ...visitorForm,
      in_time: visitorForm.in_time || hhmmNow(),
      visitor_count: visitorForm.visitor_count ? Number(visitorForm.visitor_count) : null,
      follow_up_required: visitorForm.follow_up_required || (isAdmissionVisit && !!visitorInq.follow_up_date),
      follow_up_date: visitorForm.follow_up_date || (isAdmissionVisit ? visitorInq.follow_up_date : '') || '',
      follow_up_status: (visitorForm.follow_up_required || (isAdmissionVisit && visitorInq.follow_up_date)) ? 'Pending' : 'None',
      student_id: visitorStudent?.id != null ? String(visitorStudent.id) : null,
      student_name: visitorStudent?.name || (isAdmissionVisit ? visitorInq.child_name : null) || null,
      created_by: currentUser?.userName || currentUser?.name || null,
    }
    const { data: vRow, error } = await insertResilient('reception_visitors', visit)
    if (error) { alert(error.message); setSaving(false); return }
    if (isAdmissionVisit) {
      const enq = enquiryFromVisit(visit, visitorInq, vRow?.id)
      const { data: eRow, error: eErr } = await insertResilient('reception_enquiries', enq)
      if (eErr) alert('Visit saved, but the enquiry could not be created: ' + eErr.message)
      else if (eRow?.id && vRow?.id) await supabase.from('reception_visitors').update({ enquiry_id: String(eRow.id) }).eq('id', vRow.id).then(() => {}, () => {})
    }
    resetVisitor(); fetchAll(); setSaving(false)
  }
  const markVisitorOut = async (v) => {
    await supabase.from('reception_visitors').update({ out_time: hhmmNow() }).eq('id', v.id)
    fetchAll()
  }

  const markVisitorFollowUpDone = async (id) => {
    await supabase.from('reception_visitors').update({ follow_up_status: 'Done' }).eq('id', id)
    fetchAll()
  }

  // ── Complaint detail / update timeline ──────────────────────────────────
  const openComplaintDetail = async (id) => {
    setCoDetailId(id)
    setCoUpdateText('')
    setCoUpdateStatus('')
    const { data } = await supabase.from('complaint_updates').select('*').eq('complaint_id', id).order('created_at', { ascending: true })
    setCoUpdates(data || [])
  }

  const closeComplaintDetail = () => { setCoDetailId(null); setCoUpdates([]) }

  const addComplaintUpdate = async (complaint) => {
    if (!coUpdateText.trim() && !coUpdateStatus) { alert('Add a note or select a new status.'); return }
    const updatedByName = currentUser?.userName || currentUser?.name || 'Staff'
    const statusChange = coUpdateStatus && coUpdateStatus !== complaint.status ? `${complaint.status} → ${coUpdateStatus}` : null

    await supabase.from('complaint_updates').insert({
      complaint_id: complaint.id,
      note: coUpdateText.trim() || `Status changed to ${coUpdateStatus}`,
      status_change: statusChange,
      updated_by: updatedByName,
    })

    if (statusChange) {
      const patch = { status: coUpdateStatus }
      if (coUpdateStatus === 'Resolved' || coUpdateStatus === 'Closed') {
        patch.resolved_at = new Date().toISOString()
        if (coUpdateText.trim()) patch.resolution_notes = coUpdateText.trim()
      }
      await supabase.from('reception_complaints').update(patch).eq('id', complaint.id)
    }

    setCoUpdateText('')
    setCoUpdateStatus('')
    await openComplaintDetail(complaint.id)
    fetchAll()
  }

  const addCustomItem = async item => {
    setCustomItems(prev => [...prev, item])
    await supabase.from('reception_custom_items').insert([{ name: item }])
  }

  const onSelectEnquiry = useCallback(s => {
    if (s) { setEnquiryStudent(s); setEnquiryForm(f => ({ ...f, student_name: s.name, class_interest: classOf(s) || f.class_interest, phone: s.phone || f.phone, parent_name: s.father_name || f.parent_name })) }
    else   { setEnquiryStudent(null); setEnquiryForm(f => ({ ...f, student_name: '', parent_name: '' })) }
  }, [])

  // FEATURE 4: repeat visitor auto-fill
  const onSelectVisitor = useCallback(s => {
    if (s) { setVisitorStudent(s); setVisitorForm(f => ({ ...f, purpose: f.purpose || 'Meet Student', visit_category: f.visit_category || 'General' })) }
    else   { setVisitorStudent(null); setVisitorForm(f => ({ ...f, visitor_relation: '' })) }
  }, [])

  const handleVisitorPhoneBlur = useCallback(phone => {
    if (!phone || phone.length < 6) return
    const prev = visitorHistoryRef.current[phone]
    if (prev) {
      setVisitorForm(f => ({
        ...f,
        visitor_name: f.visitor_name || prev.visitor_name,
        purpose:      f.purpose      || prev.purpose,
        meeting_with: f.meeting_with || prev.meeting_with,
        id_proof:     f.id_proof     || prev.id_proof,
      }))
    }
  }, [])

  const onSelectGP = useCallback(s => {
    if (s) { setGpStudent(s); setGpForm(f => ({ ...f, student_name: s.name, class_name: classOf(s) || f.class_name, course: courseFor(s) || f.course, gcc_no: s.gcc_no ? gccStr(s.gcc_no) : f.gcc_no, house: s.house || f.house })) }
    else   { setGpStudent(null); setGpForm(f => ({ ...f, student_name: '', class_name: '', course: '', gcc_no: '', house: '' })) }
  }, [])

  const onSelectLA = useCallback(s => {
    if (s) { setLaStudent(s); setLaForm(f => ({ ...f, student_name: s.name, class_name: classOf(s) || f.class_name, course: courseFor(s) || f.course, gcc_no: s.gcc_no ? gccStr(s.gcc_no) : f.gcc_no, house: s.house || f.house })) }
    else   { setLaStudent(null); setLaForm(f => ({ ...f, student_name: '', class_name: '', course: '', gcc_no: '', house: '' })) }
  }, [])

  const onSelectCO = useCallback(s => {
    if (s) { setCoStudent(s); setCoForm(f => ({ ...f, student_name: s.name, class_name: classOf(s) || f.class_name, gcc_no: s.gcc_no ? gccStr(s.gcc_no) : f.gcc_no, house: s.house || f.house, parent_name: f.parent_name || s.father_name || '', phone: f.phone || s.phone || '' })) }
    else   { setCoStudent(null); setCoForm(f => ({ ...f, student_name: '', class_name: '', gcc_no: '', house: '' })) }
  }, [])

  const onSelectPI = useCallback(s => {
    if (s) { setPiStudent(s); setPiForm(f => ({ ...f, student_name: s.name, class_name: classOf(s) || f.class_name, house: s.house || f.house, course: courseFor(s) || f.course, hostel_type: s.hostel_type || f.hostel_type })) }
    else   { setPiStudent(null); setPiForm(f => ({ ...f, student_name: '', class_name: '', house: '', course: '', hostel_type: '' })) }
  }, [])

  const filteredRows = useMemo(() => {
    const q = search.toLowerCase()
    const searchCols = {
      'Enquiry':           ['student_name', 'parent_name', 'phone', 'class_interest', 'source', 'status', 'course_interest', 'batch_interest', 'interest_level', 'current_school', 'counsellor'],
      'Visitor Book':      ['visitor_name', 'phone', 'purpose', 'meeting_with', 'visit_category', 'student_name', 'visitor_relation', 'vehicle_no'],
      'Leave Application': ['student_name', 'gcc_no', 'house', 'reason', 'status', 'submitted_by'],
      'Gate Pass':         ['student_name', 'class_name', 'course', 'reason', 'status'],
      'Parent Items':      ['student_name', 'parent_name', 'class_name', 'item_name', 'house', 'status'],
      'Complaint':         ['parent_name', 'student_name', 'gcc_no', 'subject', 'category', 'status', 'priority', 'assigned_to'],
    }
    const cols = searchCols[activeTab] || []
    const arr  = activeTab === 'Enquiry' ? enquiries : activeTab === 'Visitor Book' ? visitors : activeTab === 'Leave Application' ? leaveApps : activeTab === 'Gate Pass' ? gatePasses : activeTab === 'Complaint' ? complaints : parentItems
    const bySource = activeTab === 'Enquiry' && enqSource !== 'All' ? arr.filter(r => String(r.source || '').trim().toLowerCase() === enqSource.toLowerCase()) : arr
    if (!q) return bySource
    return bySource.filter(r => cols.some(c => String(r[c] || '').toLowerCase().includes(q)))
  }, [activeTab, search, enqSource, enquiries, visitors, leaveApps, gatePasses, parentItems, complaints])

  const followUpDue  = enquiries.filter(e => e.follow_up_date === today() && e.status !== 'Converted' && e.status !== 'Closed').length
  const stillOutside = gatePasses.filter(g => g.status === 'Exited').length
  const pendingItems = parentItems.filter(p => p.status === 'Pending').length
  const pendingLA     = leaveApps.filter(a => a.status === 'Pending').length
  const openComplaints = complaints.filter(c => c.status === 'Open' || c.status === 'In Progress' || c.status === 'Reopened').length

  const set_enq = (f, v) => setEnquiryForm(p => ({ ...p, [f]: v }))
  const set_vis = (f, v) => setVisitorForm(p => ({ ...p, [f]: v }))
  const set_gp  = (f, v) => setGpForm(p => ({ ...p, [f]: v }))
  const set_pi  = (f, v) => setPiForm(p => ({ ...p, [f]: v }))
  const set_la  = (f, v) => setLaForm(p => ({ ...p, [f]: v }))
  const set_co  = (f, v) => setCoForm(p => ({ ...p, [f]: v }))

  // Live clock for the header (ticks every 30 s).
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 30000); return () => clearInterval(t) }, [])
  // Switch tab from anywhere (header stats, quick actions, More sheet).
  const [moreOpen, setMoreOpen] = useState(false)
  // 🚶 Walk-in admission inquiry: the parent is at the desk — sign them in (Visitor Book) with the course inquiry open
  const walkInAdmission = () => {
    setVisitorForm({ ...VIS_DEF, visit_date: today(), in_time: hhmmNow(), purpose: 'Admission Enquiry', visit_category: 'Admission', visitor_relation: 'Prospective Parent', meeting_with: 'Counsellor' })
    setVisitorInq({ ...INQ_DEF, source: 'Walk-in' }); setVisitorStudent(null); setVisitorResetKey(k => k + 1)
    setActiveTab('Visitor Book'); setSearch(''); setMoreOpen(false); window.scrollTo?.({ top: 0, behavior: 'smooth' })
  }
  const goTab = tab => { if (tab === 'Walk-in') return walkInAdmission(); setActiveTab(tab); setSearch(''); setMoreOpen(false); try { window.scrollTo({ top: 0, behavior: 'smooth' }) } catch (_) {} }

  const tabBadges = {
    'Front Desk':        followUpDue + pendingLA + stillOutside + openComplaints,
    'Enquiry':           followUpDue,
    'Leave Application': pendingLA,
    'Gate Pass':         stillOutside,
    'Parent Items':      pendingItems,
    'Complaint':         openComplaints,
    'Monitors':          stillOutside,
  }

  const pad = mob ? '12px 14px' : '18px 20px'

  return (
    <div style={{ fontFamily: font, background: C.slate[50], minHeight: '100vh', paddingBottom: mob ? 84 : 0, color: C.slate[800] }}>

      <style>{`
        .rx-tabs{display:flex;align-items:center;gap:4px;padding:5px;background:#fff;border:1px solid ${C.slate[200]};border-radius:14px;box-shadow:0 1px 2px rgba(19,42,79,.05);overflow-x:auto;scrollbar-width:none}
        .rx-tabs::-webkit-scrollbar{display:none}
        .rx-tab{position:relative;display:flex;align-items:center;gap:6px;padding:9px 11px;border:none;border-radius:10px;background:none;cursor:pointer;font:600 13px/1 ${font};color:${C.slate[500]};white-space:nowrap;transition:background .15s,color .15s}
        .rx-tab:hover{color:${C.slate[900]};background:${C.slate[100]}}
        .rx-tab.on{background:linear-gradient(180deg,${C.navyMid},${C.navy});color:#fff;box-shadow:0 6px 14px -6px rgba(19,42,79,.6)}
        .rx-tab.on svg{color:${C.goldLight}}
        .rx-sep{width:1px;align-self:stretch;margin:6px 4px;background:${C.slate[200]};flex-shrink:0}
        .rx-badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:${C.red};color:#fff;font-size:10.5px;font-weight:800;line-height:1}
        .rx-tab.on .rx-badge{background:${C.gold};color:#1a1406}
        .rx-quick{display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 14px;border-radius:11px;cursor:pointer;font:700 12.5px/1 ${font};white-space:nowrap;background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.2);transition:background .15s,transform .12s}
        .rx-quick:hover{background:rgba(255,255,255,.16);transform:translateY(-1px)}
        .rx-quick.gold{background:linear-gradient(180deg,#d4ae58,${C.gold});color:#1a1406;border-color:#a37f2e;box-shadow:0 8px 18px -8px rgba(184,146,58,.8)}
        .rx-stat{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:11px 13px;min-width:0;text-align:left;cursor:pointer;font-family:${font};transition:background .15s}
        .rx-stat:hover{background:rgba(255,255,255,.11)}
        .rx-act{display:flex;align-items:center;gap:11px;padding:12px 13px;border:1px solid ${C.slate[200]};border-radius:14px;background:linear-gradient(180deg,#fff,#fcfbf7);cursor:pointer;font-family:${font};transition:transform .12s,box-shadow .15s,border-color .15s;min-width:0}
        .rx-act:hover{transform:translateY(-2px);border-color:${C.gold};box-shadow:0 10px 22px -14px rgba(19,42,79,.5)}
        .rx-act-ic{width:36px;height:36px;border-radius:11px;display:flex;align-items:center;justify-content:center;flex-shrink:0;background:linear-gradient(180deg,${C.navyMid},${C.navy});color:${C.goldLight}}
        .rx-kbd{font:700 11px/1 ${font};padding:4px 7px;border-radius:6px;background:${C.slate[100]};border:1px solid ${C.slate[300]};color:${C.slate[600]}}
        @keyframes rxRise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
        @keyframes rxSheen{0%{background-position:-200% 0}100%{background-position:200% 0}}
        @keyframes rxPulse{0%{box-shadow:0 0 0 0 rgba(220,38,38,.55)}70%{box-shadow:0 0 0 9px rgba(220,38,38,0)}100%{box-shadow:0 0 0 0 rgba(220,38,38,0)}}
        @keyframes rxFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
        @keyframes rxGrow{from{transform:scaleY(0)}to{transform:scaleY(1)}}
        .rx-rise{animation:rxRise .6s cubic-bezier(.2,.7,.2,1) both}
        .rx-hero-rings{position:absolute;right:-90px;top:-110px;width:380px;height:380px;border-radius:50%;pointer-events:none;
          background:repeating-radial-gradient(circle at center,transparent 0 38px,rgba(233,217,176,.10) 38px 39px)}
        .rx-hero-sheen{position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,transparent,#e9d9b0,#b8923a,#e9d9b0,transparent);background-size:200% 100%;animation:rxSheen 6s linear infinite}
        .rx-crest{position:relative;display:flex;align-items:center;justify-content:center;border-radius:16px;color:#e9d9b0;
          background:linear-gradient(145deg,rgba(233,217,176,.22),rgba(255,255,255,.04));border:1px solid rgba(233,217,176,.55);
          box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 10px 24px -10px rgba(0,0,0,.6)}
        .rx-crest::after{content:'';position:absolute;inset:-5px;border-radius:20px;border:1px solid rgba(233,217,176,.22)}
        .rx-clock{font-family:${serif};font-weight:600;letter-spacing:-.02em;line-height:1;font-variant-numeric:tabular-nums;
          background:linear-gradient(180deg,#fff,#e9d9b0);-webkit-background-clip:text;background-clip:text;color:transparent}
        .rx-stat{position:relative;overflow:hidden;backdrop-filter:blur(6px)}
        .rx-stat::before{content:'';position:absolute;left:12px;right:12px;top:0;height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,rgba(233,217,176,.7),transparent);opacity:.7}
        .rx-stat:hover{transform:translateY(-2px);border-color:rgba(233,217,176,.5)}
        .rx-spot{position:relative;overflow:hidden;border-radius:22px;padding:22px 26px;color:${C.slate[900]};
          background:radial-gradient(70% 120% at 0% 0%,rgba(184,146,58,.16),transparent 60%),linear-gradient(135deg,#fffdf7,#f6efdc);
          border:1px solid ${C.goldLight};box-shadow:0 18px 40px -26px rgba(138,97,24,.6),inset 0 1px 0 #fff}
        .rx-spot::after{content:'';position:absolute;right:-60px;bottom:-80px;width:240px;height:240px;border-radius:50%;
          background:repeating-radial-gradient(circle at center,transparent 0 22px,rgba(184,146,58,.14) 22px 23px);pointer-events:none}
        .rx-ring{--p:0;width:92px;height:92px;border-radius:50%;flex-shrink:0;display:flex;align-items:center;justify-content:center;
          background:conic-gradient(var(--c,#b8923a) calc(var(--p)*1%),rgba(19,42,79,.10) 0);position:relative;animation:rxFloat 5s ease-in-out infinite}
        .rx-ring::before{content:'';position:absolute;inset:8px;border-radius:50%;background:#fffdf7;box-shadow:inset 0 2px 6px rgba(19,42,79,.12)}
        .rx-ring>span{position:relative;font:600 24px/1 ${serif};color:${C.navy}}
        .rx-act{position:relative;overflow:hidden}
        .rx-act::before{content:'';position:absolute;inset:0;background:linear-gradient(120deg,transparent 30%,rgba(233,217,176,.35) 50%,transparent 70%);transform:translateX(-120%);transition:transform .6s}
        .rx-act:hover::before{transform:translateX(120%)}
        .rx-act-ic{box-shadow:0 8px 16px -8px rgba(19,42,79,.8),inset 0 1px 0 rgba(255,255,255,.2);width:40px;height:40px;border-radius:12px}
        .rx-q{transition:background .15s}
        .rx-q:hover{background:#fcfaf3}
        .rx-sev{width:42px;height:42px;border-radius:13px;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;position:relative}
        .rx-sev.s3{background:linear-gradient(145deg,#fee2e2,#fecaca)}
        .rx-sev.s3::after{content:'';position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:50%;background:#dc2626;border:2px solid #fff;animation:rxPulse 1.8s infinite}
        .rx-sev.s2{background:linear-gradient(145deg,#fef3c7,#fde68a)}
        .rx-sev.s1{background:linear-gradient(145deg,#e4ebf6,#cbd8ee)}
        .rx-tl{position:relative;padding:6px 0}
        .rx-tl::before{content:'';position:absolute;left:30px;top:10px;bottom:10px;width:2px;background:linear-gradient(180deg,${C.goldLight},transparent)}
        .rx-bar{transform-origin:bottom;animation:rxGrow .7s cubic-bezier(.2,.7,.2,1) both}
        .rx-tabs{border-radius:16px;box-shadow:0 10px 30px -20px rgba(19,42,79,.45),0 1px 2px rgba(19,42,79,.05)}
        .rx-card{transition:box-shadow .2s,border-color .2s}
        .rx-card:hover{border-color:${C.goldLight}!important;box-shadow:0 1px 2px rgba(19,42,79,.05),0 22px 44px -24px rgba(19,42,79,.45)!important}
        .rx-thead th{position:sticky;top:0}
        .rx-tr{transition:background .15s}
        .rx-tr:hover{background:linear-gradient(90deg,#fcfaf3,#fff)}
        .rx-tr:hover td:first-child{box-shadow:inset 3px 0 0 ${C.gold}}
        .rx-mcard{transition:transform .12s}
        .rx-mcard:active{transform:scale(.99)}
        .rx-save{position:relative;overflow:hidden}
        .rx-save:not(:disabled):hover{filter:brightness(1.1);transform:translateY(-1px)}
        .rx-save:not(:disabled)::after{content:'';position:absolute;inset:0;background:linear-gradient(110deg,transparent 35%,rgba(233,217,176,.35) 50%,transparent 65%);transform:translateX(-120%);transition:transform .7s}
        .rx-save:not(:disabled):hover::after{transform:translateX(120%)}
        .rx-tab.on::after{content:'';position:absolute;left:22%;right:22%;bottom:-6px;height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,${C.gold},transparent)}
        .rx-intro{position:relative;overflow:hidden;display:flex;align-items:center;gap:14px;border-radius:18px;padding:14px 18px;
          background:radial-gradient(60% 160% at 0% 0%,rgba(184,146,58,.13),transparent 65%),linear-gradient(135deg,#fffdf7,#faf5e6);border:1px solid ${C.goldLight};
          box-shadow:0 14px 30px -24px rgba(138,97,24,.6),inset 0 1px 0 #fff}
        .rx-intro::after{content:'';position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,${C.gold},transparent 70%)}
        .rx-intro-ic{width:46px;height:46px;border-radius:14px;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:${C.goldLight};
          background:linear-gradient(145deg,${C.navyMid},${C.navy});box-shadow:0 10px 20px -10px rgba(19,42,79,.8),inset 0 1px 0 rgba(255,255,255,.2)}
        .rx-search:focus-within{box-shadow:0 0 0 4px rgba(184,146,58,.16)!important;border-color:${C.gold}!important}
        @media (prefers-reduced-motion:reduce){.rx-rise,.rx-ring,.rx-bar,.rx-hero-sheen,.rx-sev.s3::after{animation:none}}
        form input:focus,form select:focus,form textarea:focus{border-color:${C.gold}!important;box-shadow:0 0 0 4px rgba(184,146,58,.16)!important}
      `}</style>

      {/* ── Front-office header ── */}
      <div style={{ padding: mob ? '12px 12px 0' : '22px 24px 0' }}>
        <section style={{ maxWidth: 1180, margin: '0 auto', position: 'relative', overflow: 'hidden', borderRadius: mob ? 18 : 22, color: '#fff',
          padding: mob ? '16px 14px 14px' : '22px 26px 20px',
          background: 'radial-gradient(90% 140% at 100% 0%,rgba(184,146,58,.28) 0%,transparent 55%),linear-gradient(135deg,#0e203f 0%,#132a4f 45%,#1e3a6e 100%)',
          boxShadow: '0 24px 48px -24px rgba(19,42,79,.55)' }}>
          <div className="rx-hero-rings" />
          <div className="rx-hero-sheen" />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14, position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
              <div className="rx-crest" style={{ width: mob ? 46 : 56, height: mob ? 46 : 56, flexShrink: 0 }}>
                <RIcon.bell size={mob ? 21 : 24} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.18em', textTransform: 'uppercase', color: C.goldLight, fontFamily: font }}>GNSI · Front office</div>
                <div style={{ fontFamily: serif, fontSize: mob ? 26 : 34, fontWeight: 600, lineHeight: 1.05, marginTop: 3, letterSpacing: '-.01em' }}>Reception <span style={{ color: C.goldLight, fontStyle: 'italic', fontWeight: 500 }}>Desk</span></div>
                <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,.62)', marginTop: 4, fontFamily: font }}>
                  {clock.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · <span style={{ fontVariantNumeric: 'tabular-nums', color: '#fff', fontWeight: 700 }}>{clock.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {!mob && <div className="rx-clock" style={{ fontSize: 44, marginRight: 14 }}>{clock.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })}</div>}
              <button className="rx-quick gold" onClick={() => goTab('Visitor Book')}><RIcon.visitor size={15} /> Sign in visitor</button>
              {!mob && <button className="rx-quick" onClick={() => goTab('Gate Pass')}><RIcon.gate size={15} /> Gate pass</button>}
              {!mob && <button className="rx-quick" onClick={() => goTab('Enquiry')}><RIcon.enquiry size={15} /> Enquiry</button>}
              <button className="rx-quick" onClick={() => printDailySummary({ enquiries, visitors, gatePasses, parentItems, students })}><RIcon.print size={15} /> {mob ? 'Summary' : 'Daily summary'}</button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: mob ? 'repeat(3,minmax(0,1fr))' : 'repeat(6,minmax(0,1fr))', gap: 10, marginTop: 18, position: 'relative' }}>
            {[
              { m: 'Visitors', label: 'Visitors today', value: visitors.filter(v => v.visit_date === today()).length, sub: `${visitors.filter(v => v.visit_date === today() && !v.out_time).length} still on campus`, tab: 'Visitor Book' },
              { m: 'Out now', label: 'Students out', value: stillOutside, sub: stillOutside ? 'on gate pass now' : 'everyone in', tone: stillOutside ? '#fca5a5' : '#86efac', tab: 'Monitors' },
              { m: 'Follow-ups', label: 'Follow-ups due', value: followUpDue, sub: 'enquiries today', tone: followUpDue ? '#fcd34d' : null, tab: 'Enquiry' },
              { m: 'Leave', label: 'Leave requests', value: pendingLA, sub: 'awaiting approval', tone: pendingLA ? '#fcd34d' : null, tab: 'Leave Application' },
              { m: 'Parcels', label: 'Parcels pending', value: pendingItems, sub: 'to hand over', tone: pendingItems ? C.goldLight : null, tab: 'Parent Items' },
              { m: 'Complaints', label: 'Open complaints', value: openComplaints, sub: openComplaints ? 'need action' : 'none open', tone: openComplaints ? '#fca5a5' : null, tab: 'Complaint' },
            ].map(c => (
              <button key={c.label} className="rx-stat" onClick={() => goTab(c.tab)} title={`Open ${c.tab}`}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.11em', textTransform: 'uppercase', color: 'rgba(255,255,255,.58)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{mob ? c.m : c.label}</div>
                <div style={{ fontFamily: serif, fontSize: mob ? 21 : 26, fontWeight: 600, color: c.tone || '#fff', marginTop: 5, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{c.value}</div>
                {!mob && <div style={{ fontSize: 11, color: 'rgba(255,255,255,.5)', marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.sub}</div>}
              </button>
            ))}
          </div>
        </section>
      </div>

      {/* ── Desktop tab bar (grouped: Desk · Front office · Student movement) ── */}
      {!mob && (
        <div style={{ position: 'sticky', top: 0, zIndex: 100, padding: '14px 24px 0', background: `linear-gradient(180deg, ${C.slate[50]} 70%, transparent)` }}>
          <nav className="rx-tabs" role="tablist" style={{ maxWidth: 1180, margin: '0 auto' }}>
            {TAB_GROUPS.map((g, gi) => (
              <React.Fragment key={g}>
                {gi > 0 && <span className="rx-sep" />}
                {TABS.filter(t => TAB_META[t].group === g).map(tab => {
                  const M = TAB_META[tab], on = activeTab === tab
                  return (
                    <button key={tab} role="tab" aria-selected={on} className={'rx-tab' + (on ? ' on' : '')} onClick={() => goTab(tab)} title={M.desc}>
                      <M.icon size={15} /> {M.tabLabel || tab}
                      {tabBadges[tab] > 0 && <span className="rx-badge">{tabBadges[tab]}</span>}
                    </button>
                  )
                })}
              </React.Fragment>
            ))}
          </nav>
        </div>
      )}

      {/* Section intro */}
      {activeTab !== 'Front Desk' && (() => {
        const M = TAB_META[activeTab] || {}
        const count = { 'Enquiry': enquiries.length, 'Visitor Book': visitors.length, 'Leave Application': leaveApps.length, 'Gate Pass': gatePasses.length, 'Parent Items': parentItems.length, 'Complaint': complaints.length }[activeTab]
        const live = tabBadges[activeTab]
        return (
          <div style={{ maxWidth: 1180, margin: '0 auto', padding: mob ? '14px 12px 0' : '18px 24px 0' }}>
            <div className="rx-intro rx-rise">
              {M.icon && <div className="rx-intro-ic"><M.icon size={22} /></div>}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.18em', textTransform: 'uppercase', color: C.gold, fontFamily: font }}>{M.group}</div>
                <div style={{ fontFamily: serif, fontSize: mob ? 21 : 26, fontWeight: 600, color: C.navy, lineHeight: 1.15 }}>{activeTab}</div>
                {M.desc && <div style={{ fontSize: 12.5, color: C.slate[500], marginTop: 3, fontFamily: font }}>{M.desc}</div>}
              </div>
              {!mob && count != null && (
                <div style={{ textAlign: 'right', position: 'relative', zIndex: 1 }}>
                  <div style={{ fontFamily: serif, fontSize: 30, fontWeight: 600, color: C.navy, lineHeight: 1 }}>{count}</div>
                  <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: C.slate[500], marginTop: 3 }}>records</div>
                </div>
              )}
              {live > 0 && <span className="rx-badge" style={{ position: 'relative', zIndex: 1, height: 24, minWidth: 24, fontSize: 12 }} title="Needs action">{live}</span>}
            </div>
          </div>
        )
      })()}

      {/* ── Content ── */}
      <div style={{ maxWidth: 1180, margin: '0 auto', padding: mob ? '12px 12px' : '14px 24px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>

        {/* FEATURE 10: Campus Headcount on Monitors & Student 360° */}
        {(activeTab === 'Front Desk' || activeTab === 'Monitors' || activeTab === 'Student 360°') && (
          <CampusHeadcount students={students} gatePasses={gatePasses} hlRecords={hlRecords} />
        )}

        {/* Search bar */}
        {activeTab !== 'Front Desk' && activeTab !== 'Student 360°' && activeTab !== 'Monitors' && (
          <div className="rx-search" style={{ position: 'relative', borderRadius: 14 }}>
            <span style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: C.slate[400], pointerEvents: 'none', display: 'flex' }}><RIcon.search size={16} /></span>
            <input
              style={{ ...inp, paddingLeft: 38, background: 'white', boxShadow: '0 1px 6px rgba(0,0,0,.05)' }}
              placeholder={`Search ${activeTab.toLowerCase()}…`}
              value={search} onChange={e => setSearch(e.target.value)}
              onFocus={e => { e.target.style.borderColor = C.navy; e.target.style.boxShadow = `0 0 0 3px rgba(30,58,95,.08)` }}
              onBlur={e => { e.target.style.borderColor = C.slate[200]; e.target.style.boxShadow = '0 1px 6px rgba(0,0,0,.05)' }}
            />
          </div>
        )}

        {activeTab === 'Front Desk' && (
          <FrontDesk currentUserName={currentUser?.userName || currentUser?.name} mob={mob} students={students} enquiries={enquiries} visitors={visitors} gatePasses={gatePasses} parentItems={parentItems} leaveApps={leaveApps} complaints={complaints}
            goTab={goTab}
            onVisitorOut={async v => { await supabase.from('reception_visitors').update({ out_time: new Date().toTimeString().slice(0, 5) }).eq('id', v.id); fetchAll() }}
            onGatePassReturn={checkInGatePass}
            onFollowUpDone={markVisitorFollowUpDone}
            onSummary={() => printDailySummary({ enquiries, visitors, gatePasses, parentItems, students })} />
        )}
        {activeTab === 'Student 360°' && <Student360 students={students} />}
        {activeTab === 'Monitors' && <MonitorsTab students={students} gatePasses={gatePasses} hlRecordsExternal={hlRecords} onGPStatusChange={(id, from, to) => updateGPStatus(id, from, to)} fetchAll={fetchAll} currentUser={currentUser} />}

        {/* ── ENQUIRY ── */}
        {activeTab === 'Enquiry' && (
          <>
            {/* FEATURE 8: source analytics */}
            <EnquirySourceChart enquiries={enquiries} />

            <Card>
              <CardHead icon="➕" title="Add Enquiry" sub="New admission or follow-up" isMobile={mob} />
              <div style={{ padding: pad }}>
                <button type="button" onClick={walkInAdmission}
                  style={{ width: '100%', marginBottom: 14, padding: '12px 14px', borderRadius: 12, border: `1.5px dashed ${C.gold}`, background: C.goldSoft, color: C.navy, fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: font, textAlign: 'left' }}>
                  🚶 Walk-in admission inquiry — the parent is here now
                  <span style={{ display: 'block', fontWeight: 500, fontSize: 11.5, color: C.slate[500], marginTop: 2 }}>Signs them in at the Visitor Book with the course inquiry open; the enquiry is saved here automatically (source: Walk-in).</span>
                </button>
                <form onSubmit={e => {
                  e.preventDefault()
                  handleInsert('reception_enquiries', enquiryForm, () => { setEnquiryForm({ ...ENQ_DEF, enquiry_date: today() }); setEnquiryStudent(null); setEnquiryResetKey(k => k + 1) })
                }}>
                  <div style={grid2(mob)}>
                    <div style={span2}>
                      <FormField label="Link to student (optional)">
                        <StudentAutocomplete students={students} resetKey={enquiryResetKey} onSelect={onSelectEnquiry} />
                        <StudentChip student={enquiryStudent} onClear={() => { setEnquiryStudent(null); setEnquiryForm(f => ({ ...f, student_name: '', parent_name: '' })); setEnquiryResetKey(k => k + 1) }} />
                      </FormField>
                    </div>
                    <FormField label="Parent Name"><FormInput field="parent_name" value={enquiryForm.parent_name} onChange={set_enq} /></FormField>
                    <FormField label="Phone"><FormInput field="phone" value={enquiryForm.phone} onChange={set_enq} /></FormField>
                    <FormField label="Class Interest"><FormSelect field="class_interest" value={enquiryForm.class_interest} onChange={set_enq} options={CLASS_OPTIONS} placeholder="Select class…" /></FormField>
                    <FormField label="Source"><FormSelect field="source" value={enquiryForm.source} onChange={set_enq} options={SOURCE_OPTIONS} placeholder="Select source…" /></FormField>
                    <FormField label="Status"><FormSelect field="status" value={enquiryForm.status} onChange={set_enq} options={['New', 'Follow Up', 'Converted', 'Closed']} /></FormField>
                    <FormField label="Enquiry Date"><FormInput field="enquiry_date" value={enquiryForm.enquiry_date} onChange={set_enq} type="date" /></FormField>
                    <FormField label="Follow Up Date"><FormInput field="follow_up_date" value={enquiryForm.follow_up_date} onChange={set_enq} type="date" /></FormField>
                    <div style={span2}><FormField label="Remarks"><FormTextarea field="remarks" value={enquiryForm.remarks} onChange={set_enq} /></FormField></div>
                  </div>
                  <SaveBtn label="Save Enquiry" saving={saving} />
                </form>
              </div>
            </Card>
            <Card>
              <CardHead icon="📋" title="Enquiry Records" sub={`${filteredRows.length} total`} isMobile={mob}
                right={<Btn small variant="ghost" onClick={() => exportToExcel(filteredRows, [
                  { key: 'enquiry_date', label: 'Date' }, { key: 'student_name', label: 'Student' },
                  { key: 'parent_name', label: 'Parent' }, { key: 'phone', label: 'Phone' },
                  { key: 'class_interest', label: 'Class' }, { key: 'source', label: 'Source' },
                  { key: 'status', label: 'Status' }, { key: 'follow_up_date', label: 'Follow Up' }, { key: 'remarks', label: 'Remarks' },
                  { key: 'course_interest', label: 'Course' }, { key: 'batch_interest', label: 'Batch' }, { key: 'hostel_preference', label: 'Hostel' },
                  { key: 'interest_level', label: 'Lead' }, { key: 'child_dob', label: 'DOB' }, { key: 'current_class', label: 'Studying In' },
                  { key: 'current_school', label: 'School' }, { key: 'counsellor', label: 'Counsellor' }, { key: 'quoted_annual_total', label: 'Quoted Total' },
                ], 'Enquiries')}>📥 Excel</Btn>}
              />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', padding: mob ? '10px 12px 0' : '12px 16px 0' }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: C.slate[400], textTransform: 'uppercase', letterSpacing: '.06em', fontFamily: font }}>Source:</span>
                {['All', 'Walk-in', ...[...new Set(enquiries.map(e => String(e.source || '').trim()).filter(x => x && x.toLowerCase() !== 'walk-in'))].sort()].map(src => {
                  const n = src === 'All' ? enquiries.length : enquiries.filter(e => String(e.source || '').trim().toLowerCase() === src.toLowerCase()).length
                  const on = enqSource === src
                  return <button key={src} type="button" onClick={() => setEnqSource(src)}
                    style={{ padding: '5px 13px', borderRadius: 99, border: `0.5px solid ${on ? C.navy : C.slate[200]}`, background: on ? C.navy : 'white', color: on ? 'white' : C.slate[600], fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: font }}>
                    {src === 'Walk-in' ? '🚶 ' : ''}{src} · {n}
                  </button>
                })}
              </div>
              <RecordsTable loading={loading} rows={filteredRows} onDelete={id => handleDelete('reception_enquiries', id)}
                columns={[
                  { key: 'enquiry_date',   label: 'Date',      render: r => fmtDate(r.enquiry_date) },
                  { key: 'student_name',   label: 'Student',   render: r => <b style={{ fontFamily: font }}>{r.student_name || '—'}</b> },
                  { key: 'parent_name',    label: 'Parent' },
                  { key: 'phone',          label: 'Phone',     render: r => (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontFamily: font }}>{r.phone || '—'}</span>
                      {r.phone && (
                        <a href={`https://wa.me/91${r.phone.replace(/\D/g,'')}?text=${encodeURIComponent(`Hello ${r.parent_name || ''},\n\nFollowing up on the admission enquiry for ${r.student_name || 'your child'} at GNSI. Please let us know if you'd like to schedule a visit.\n\nGuidance Navodaya & Sainik Institute\nKhangabok, Thoubal`)}`}
                          target="_blank" rel="noopener noreferrer"
                          style={{ background: '#25d366', color: 'white', borderRadius: 6, padding: '2px 7px', fontSize: 10, fontWeight: 700, textDecoration: 'none', fontFamily: font, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          💬 WA
                        </a>
                      )}
                    </div>
                  )},
                  { key: 'class_interest', label: 'Course / Batch', render: r => (
                    <div>
                      <span>{r.course_interest ? `${r.course_interest}${r.batch_interest ? ' · ' + r.batch_interest : ''}` : (r.class_interest || '—')}</span>
                      {(r.hostel_preference || r.quoted_annual_total) && <div style={{ fontSize: 11, color: C.slate[500] }}>{r.hostel_preference || ''}{r.quoted_annual_total ? ` · quoted ₹${fmt(r.quoted_annual_total)}` : ''}</div>}
                    </div>
                  )},
                  { key: 'interest_level', label: 'Lead', render: r => r.interest_level ? <span style={{ fontSize: 11, fontWeight: 800, color: r.interest_level === 'Hot' ? C.red : r.interest_level === 'Warm' ? C.amber : C.sky, fontFamily: font }}>● {r.interest_level}</span> : '—' },
                  { key: 'source',         label: 'Source' },
                  { key: 'status',         label: 'Status',    render: r => <Pill label={r.status} /> },
                  { key: 'follow_up_date', label: 'Follow Up', render: r => { const due = r.follow_up_date === today(); return <span style={{ color: due ? '#ef4444' : 'inherit', fontWeight: due ? 700 : 400, fontFamily: font }}>{fmtDate(r.follow_up_date)}{due ? ' ⚠' : ''}</span> } },
                ]}
                mobileConfig={{
                  accent: r => r.status === 'Converted' ? C.emerald : r.status === 'Closed' ? C.slate[400] : r.status === 'Follow Up' ? C.amber : C.navy,
                  title:  r => r.student_name || r.parent_name || 'Enquiry',
                  subtitle: r => `${r.parent_name || '—'} · ${r.phone || 'No phone'} · ${r.class_interest || '—'}`,
                  badge:  r => <Pill label={r.status} />,
                  meta:   r => [
                    r.source ? `📣 ${r.source}` : null,
                    `📅 ${fmtDate(r.enquiry_date)}`,
                    r.follow_up_date ? `Follow up: ${fmtDate(r.follow_up_date)}${r.follow_up_date === today() ? ' ⚠' : ''}` : null,
                  ],
                  actions: r => r.phone ? (
                    <a href={`https://wa.me/91${r.phone.replace(/\D/g,'')}?text=${encodeURIComponent(`Hello ${r.parent_name || ''},\n\nFollowing up on the admission enquiry for ${r.student_name || 'your child'} at GNSI.\n\nGuidance Navodaya & Sainik Institute\nKhangabok, Thoubal`)}`}
                      target="_blank" rel="noopener noreferrer"
                      style={{ background: '#25d366', color: 'white', borderRadius: 8, padding: '5px 10px', fontSize: 11, fontWeight: 700, textDecoration: 'none', fontFamily: font, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      💬 WhatsApp
                    </a>
                  ) : null,
                }}
              />
            </Card>
          </>
        )}

        {/* ── VISITOR BOOK ── */}
        {activeTab === 'Visitor Book' && (() => {
          const t = today()
          const counts = {
            All: filteredRows.length,
            Today: filteredRows.filter(r => r.visit_date === t).length,
            Inside: filteredRows.filter(r => !r.out_time).length,
            Admission: filteredRows.filter(r => r.purpose === 'Admission Enquiry' || r.visit_category === 'Admission').length,
            'Follow-up due': filteredRows.filter(r => r.follow_up_required && r.follow_up_status !== 'Done' && r.follow_up_date && r.follow_up_date <= t).length,
          }
          const visRows = filteredRows.filter(r =>
            visFilter === 'Today' ? r.visit_date === t :
            visFilter === 'Inside' ? !r.out_time :
            visFilter === 'Admission' ? (r.purpose === 'Admission Enquiry' || r.visit_category === 'Admission') :
            visFilter === 'Follow-up due' ? (r.follow_up_required && r.follow_up_status !== 'Done' && r.follow_up_date && r.follow_up_date <= t) : true)
          const enqById = Object.fromEntries(enquiries.map(e => [String(e.id), e]))
          const linkedEnq = r => r.enquiry_id ? enqById[String(r.enquiry_id)] : enquiries.find(e => e.visitor_id != null && String(e.visitor_id) === String(r.id))
          return (
          <>
            <Card>
              <CardHead icon="➕" title="Add Visitor" sub={isAdmissionVisit ? 'Admission visit — course inquiry will be added to Enquiry' : 'Record new visitor entry'} isMobile={mob} />
              <div style={{ padding: pad }}>
                <form onSubmit={e => { e.preventDefault(); saveVisitor() }}>
                  <div style={grid2(mob)}>
                    <div style={span2}>
                      <FormField label="Student being visited (optional)">
                        <StudentAutocomplete students={students} resetKey={visitorResetKey} onSelect={onSelectVisitor} placeholder="Search student by name / GCC…" />
                        {visitorStudent && (
                          <>
                            <StudentChip student={visitorStudent} onClear={() => { setVisitorStudent(null); setVisitorForm(f => ({ ...f, visitor_relation: '' })); setVisitorResetKey(k => k + 1) }} />
                            <VisitorStudentPanel student={visitorStudent} mob={mob}
                              visitors={visitors} gatePasses={gatePasses} leaveApps={leaveApps} parentItems={parentItems} complaints={complaints}
                              pickedRelation={visitorForm.visitor_relation} goTab={goTab}
                              onPickVisitor={({ relation, name, phone }) => setVisitorForm(f => ({ ...f, visitor_relation: relation, visitor_name: name || f.visitor_name, phone: phone || f.phone }))} />
                          </>
                        )}
                      </FormField>
                    </div>
                    <FormField label="Visitor Name *"><FormInput field="visitor_name" value={visitorForm.visitor_name} onChange={set_vis} required /></FormField>
                    {/* FEATURE 4: phone field with auto-fill on blur */}
                    <FormField label="Phone">
                      <input type="tel" inputMode="numeric" style={inp} value={visitorForm.phone ?? ''}
                        onChange={e => set_vis('phone', e.target.value.replace(/[^\d+ ]/g, ''))}
                        onBlur={e => handleVisitorPhoneBlur(e.target.value)}
                        placeholder="Enter phone to auto-fill repeat visitor…"
                        onFocus={e => { e.target.style.borderColor = C.navy; e.target.style.boxShadow = `0 0 0 3px rgba(30,58,95,.08)` }}
                      />
                      {visitorHistoryRef.current[visitorForm.phone] && (
                        <div style={{ marginTop: 4, fontSize: 11, color: C.teal, fontWeight: 700, fontFamily: font }}>
                          🔁 Repeat visitor — last came {fmtDate(visitorHistoryRef.current[visitorForm.phone].visit_date)} for {visitorHistoryRef.current[visitorForm.phone].purpose || '—'}
                        </div>
                      )}
                    </FormField>
                    <FormField label="Purpose *"><FormSelect field="purpose" value={visitorForm.purpose} onChange={(f, v) => setVisitorForm(p => ({ ...p, purpose: v, visit_category: v === 'Admission Enquiry' ? 'Admission' : v === 'Fee Payment' ? 'Fee' : p.visit_category, meeting_with: v === 'Admission Enquiry' && !p.meeting_with ? 'Counsellor' : p.meeting_with }))} options={PURPOSE_OPTIONS} placeholder="Select purpose…" /></FormField>
                    <FormField label="Visit Category"><FormSelect field="visit_category" value={visitorForm.visit_category} onChange={set_vis} options={VISIT_CATEGORY_OPTIONS} placeholder="Select category…" /></FormField>
                    <FormField label="Relation to student"><FormSelect field="visitor_relation" value={visitorForm.visitor_relation} onChange={set_vis} options={[...RELATION_OPTIONS, 'Prospective Parent', 'Vendor', 'Official', 'Alumni']} placeholder="Select relation…" /></FormField>
                    <FormField label="Meeting With"><FormSelect field="meeting_with" value={visitorForm.meeting_with} onChange={set_vis} options={MEETING_WITH_OPTIONS} placeholder="Select whom…" /></FormField>
                    <FormField label="No. of persons"><FormInput field="visitor_count" value={visitorForm.visitor_count} onChange={(f, v) => set_vis(f, v.replace(/\D/g, '').slice(0, 2))} /></FormField>
                    <FormField label="Vehicle No."><FormInput field="vehicle_no" value={visitorForm.vehicle_no} onChange={(f, v) => set_vis(f, v.toUpperCase())} placeholder="MN 01 A 1234" /></FormField>
                    <FormField label="In Time (blank = now)"><FormInput field="in_time" value={visitorForm.in_time} onChange={set_vis} type="time" /></FormField>
                    <FormField label="Out Time"><FormInput field="out_time" value={visitorForm.out_time} onChange={set_vis} type="time" /></FormField>
                    <FormField label="Visit Date"><FormInput field="visit_date" value={visitorForm.visit_date} onChange={set_vis} type="date" /></FormField>
                    <FormField label="ID Proof"><FormSelect field="id_proof" value={visitorForm.id_proof} onChange={set_vis} options={ID_PROOF_OPTIONS} placeholder="Select ID…" /></FormField>

                    {isAdmissionVisit && (
                      <CourseInquiryPanel value={visitorInq} onChange={setVisitorInq} mob={mob}
                        visitorPhone={visitorForm.phone} visitorName={visitorForm.visitor_name}
                        students={students} enquiries={enquiries} />
                    )}
                    {!isAdmissionVisit && (
                      <div style={span2}>
                        <button type="button" onClick={() => setVisitorForm(p => ({ ...p, purpose: 'Admission Enquiry', visit_category: 'Admission', visitor_relation: p.visitor_relation || 'Prospective Parent', meeting_with: p.meeting_with || 'Counsellor' }))}
                          style={{ width: '100%', padding: '11px 14px', borderRadius: 12, border: `1.5px dashed ${C.gold}`, background: C.goldSoft, color: C.navy, fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: font }}>
                          🎓 This visitor is asking about a course — open course inquiry
                        </button>
                      </div>
                    )}

                    {!isAdmissionVisit && (
                      <>
                        <FormField label="Follow-up Required">
                          <FormSelect field="follow_up_required" value={visitorForm.follow_up_required ? 'Yes' : 'No'} onChange={(f, v) => set_vis(f, v === 'Yes')} options={['No', 'Yes']} />
                        </FormField>
                        {visitorForm.follow_up_required && (
                          <FormField label="Follow-up Date"><FormInput field="follow_up_date" value={visitorForm.follow_up_date} onChange={set_vis} type="date" /></FormField>
                        )}
                      </>
                    )}
                    <div style={span2}><FormField label="Remarks"><FormTextarea field="remarks" value={visitorForm.remarks} onChange={set_vis} /></FormField></div>
                  </div>
                  <SaveBtn label={isAdmissionVisit ? 'Save Visitor + Enquiry' : 'Save Visitor'} saving={saving} />
                </form>
              </div>
            </Card>
            <Card>
              <CardHead icon="👤" title="Visitor Records" sub={`${visRows.length} shown`} isMobile={mob}
                right={<Btn small variant="ghost" onClick={() => exportToExcel(visRows, [
                  { key: 'visit_date', label: 'Date' }, { key: 'visitor_name', label: 'Visitor' },
                  { key: 'visitor_relation', label: 'Relation' }, { key: 'student_name', label: 'Student' },
                  { key: 'phone', label: 'Phone' }, { key: 'purpose', label: 'Purpose' },
                  { key: 'visit_category', label: 'Category' }, { key: 'meeting_with', label: 'Meeting' },
                  { key: 'visitor_count', label: 'Persons' }, { key: 'vehicle_no', label: 'Vehicle' },
                  { key: 'in_time', label: 'In' }, { key: 'out_time', label: 'Out' }, { key: 'id_proof', label: 'ID' },
                  { key: 'follow_up_date', label: 'Follow Up' }, { key: 'remarks', label: 'Remarks' },
                ], 'Visitors')}>📥 Excel</Btn>}
              />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', padding: mob ? '10px 14px 0' : '12px 20px 0' }}>
                {Object.entries(counts).map(([k, n]) => (
                  <button key={k} type="button" onClick={() => setVisFilter(k)}
                    style={{ border: `1px solid ${visFilter === k ? C.navy : C.slate[200]}`, background: visFilter === k ? C.navy : '#fff', color: visFilter === k ? '#fff' : C.slate[700], borderRadius: 99, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: font }}>
                    {k} <span style={{ opacity: .7 }}>{n}</span>
                  </button>
                ))}
              </div>
              <RecordsTable loading={loading} rows={visRows} onDelete={id => handleDelete('reception_visitors', id)}
                columns={[
                  { key: 'visit_date',   label: 'Date',    render: r => fmtDate(r.visit_date) },
                  { key: 'visitor_name', label: 'Visitor', render: r => (
                    <div>
                      <b style={{ fontFamily: font }}>{r.visitor_name}</b>
                      {(r.visitor_relation || r.visitor_count > 1) && <div style={{ fontSize: 11, color: C.slate[500] }}>{r.visitor_relation || ''}{r.visitor_count > 1 ? ` · ${r.visitor_count} persons` : ''}</div>}
                    </div>
                  )},
                  { key: 'student_name', label: 'Student', render: r => r.student_name || '—' },
                  { key: 'phone',        label: 'Phone' },
                  { key: 'purpose',      label: 'Purpose' },
                  { key: 'visit_category', label: 'Category', render: r => r.visit_category ? <Pill label={r.visit_category} /> : '—' },
                  { key: 'meeting_with', label: 'Meeting' },
                  { key: 'in_time',      label: 'In' },
                  { key: 'out_time',     label: 'Out',     render: r => r.out_time || (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ color: '#ef4444', fontWeight: 700, fontFamily: font }}>Inside</span>
                      <button onClick={() => markVisitorOut(r)} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 10, padding: '2px 7px' }}>Mark out</button>
                    </span>
                  )},
                  { key: '_enq', label: 'Enquiry', render: r => { const e = linkedEnq(r); return e ? <span title={[e.course_interest, e.batch_interest, e.interest_level].filter(Boolean).join(' · ')}><Pill label={e.status} />{e.interest_level ? <span style={{ marginLeft: 4, fontSize: 10, fontWeight: 800, color: e.interest_level === 'Hot' ? C.red : e.interest_level === 'Warm' ? C.amber : C.sky }}>{e.interest_level}</span> : null}</span> : '—' } },
                  { key: 'follow_up_date', label: 'Follow Up', render: r => {
                    if (!r.follow_up_required) return '—'
                    const due = r.follow_up_date && r.follow_up_date <= today() && r.follow_up_status !== 'Done'
                    return (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span style={{ color: due ? '#ef4444' : 'inherit', fontWeight: due ? 700 : 400, fontFamily: font }}>{fmtDate(r.follow_up_date)}{due ? ' ⚠' : ''}</span>
                        {r.follow_up_status === 'Done'
                          ? <span style={{ fontSize: 10, fontWeight: 700, color: '#166534', background: '#dcfce7', borderRadius: 6, padding: '2px 6px', fontFamily: font }}>Done</span>
                          : <button onClick={() => markVisitorFollowUpDone(r.id)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e', fontSize: 10, padding: '2px 7px' }}>Mark done</button>}
                      </span>
                    )
                  }},
                  { key: 'id_proof',     label: 'ID' },
                  { key: '_badge',       label: '🖨️',      render: r => <button onClick={() => printVisitorBadge(r)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e' }}>🖨️</button> },
                ]}
                mobileConfig={{
                  accent: r => r.out_time ? C.slate[400] : C.teal,
                  title:  r => `👤 ${r.visitor_name}${r.visitor_relation ? ` (${r.visitor_relation})` : ''}`,
                  subtitle: r => `${r.purpose}${r.student_name ? ` · ${r.student_name}` : ''} · ${r.meeting_with || '—'}`,
                  badge:  r => r.out_time
                    ? <span style={{ fontSize: 11, fontWeight: 700, color: C.slate[500], background: C.slate[100], borderRadius: 99, padding: '2px 8px', fontFamily: font }}>Out {r.out_time}</span>
                    : <span style={{ fontSize: 11, fontWeight: 700, color: C.red, background: '#fee2e2', borderRadius: 99, padding: '2px 8px', fontFamily: font }}>Inside</span>,
                  meta: r => {
                    const e = linkedEnq(r)
                    return [
                      r.phone ? `📞 ${r.phone}` : null,
                      `In: ${r.in_time || fmtDate(r.visit_date)}`,
                      r.visitor_count > 1 ? `👥 ${r.visitor_count}` : null,
                      r.vehicle_no ? `🚗 ${r.vehicle_no}` : null,
                      r.id_proof ? `ID: ${r.id_proof}` : null,
                      e ? `🎓 Enquiry: ${e.status}${e.interest_level ? ' · ' + e.interest_level : ''}` : null,
                      r.follow_up_required ? `Follow up: ${fmtDate(r.follow_up_date)}${r.follow_up_status === 'Done' ? ' ✓' : (r.follow_up_date && r.follow_up_date <= today() ? ' ⚠' : '')}` : null,
                    ]
                  },
                  actions: r => (
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      {!r.out_time && <button onClick={() => markVisitorOut(r)} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 11 }}>⏏ Mark out</button>}
                      <button onClick={() => printVisitorBadge(r)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e', fontSize: 11 }}>🖨️ Badge</button>
                      {r.follow_up_required && r.follow_up_status !== 'Done' && (
                        <button onClick={() => markVisitorFollowUpDone(r.id)} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 11 }}>✓ Follow-up done</button>
                      )}
                    </div>
                  ),
                }}
              />
            </Card>
          </>
          )
        })()}

        {/* ── LEAVE APPLICATION ── */}
        {activeTab === 'Leave Application' && (
          <>
            <Card>
              <CardHead icon="📝" title="New Leave Application" sub="Request submitted by staff or parent — needs approval before a gate pass is issued" accentColor={C.violet} isMobile={mob} />
              <div style={{ padding: pad }}>
                <form onSubmit={e => {
                  e.preventDefault()
                  if (!laForm.student_name?.trim()) { alert('Please select a student before submitting.'); return }
                  if (!laForm.reason?.trim()) { alert('Reason is required.'); return }
                  if (!laForm.to_date) { alert('Return date is required.'); return }
                  if (!laForm.responsible_name?.trim()) { alert('Name of responsible person is required.'); return }
                  if (!laForm.responsible_phone?.trim()) { alert('Contact number of responsible person is required.'); return }
                  if (!laForm.relation_to_student?.trim()) { alert('Relation with student is required.'); return }
                  if (!laForm.address?.trim()) { alert('Address is required.'); return }
                  const submittedByName = currentUser?.userName || currentUser?.name || 'Staff'
                  handleInsert('leave_applications', { ...laForm, student_name: laStudent?.name || laForm.student_name, status: 'Pending', submitted_by: submittedByName }, () => { setLaForm({ ...LA_DEF, from_date: today() }); setLaStudent(null); setLaResetKey(k => k + 1) })
                }}>
                  <div style={grid2(mob)}>
                    <div style={span2}>
                      <FormField label="Search & select student * (required)">
                        <StudentAutocomplete students={students} resetKey={laResetKey} onSelect={onSelectLA} />
                        <StudentChip student={laStudent} onClear={() => { setLaStudent(null); setLaForm(f => ({ ...f, student_name: '', class_name: '', course: '', gcc_no: '', house: '' })); setLaResetKey(k => k + 1) }} />
                        {!laStudent && <div style={{ marginTop: 6, fontSize: 12, color: '#ef4444', fontWeight: 600, fontFamily: font }}>⚠ Student must be selected</div>}
                      </FormField>
                    </div>
                    <FormField label="GCC No."><FormInput field="gcc_no" value={laForm.gcc_no} onChange={set_la} placeholder="Auto-filled on student select" /></FormField>
                    <FormField label="House"><FormInput field="house" value={laForm.house} onChange={set_la} placeholder="Auto-filled on student select" /></FormField>
                    <FormField label="Reason *"><FormSelect field="reason" value={laForm.reason} onChange={set_la} options={GP_REASON_OPTIONS} placeholder="Select reason…" /></FormField>
                    <FormField label="Submitted By">
                      <input readOnly value={currentUser?.userName || currentUser?.name || 'Staff'} style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: `1.5px solid ${C.slate[200]}`, background: C.slate[50], color: C.slate[500], fontSize: 13, fontFamily: font, boxSizing: 'border-box' }} />
                    </FormField>
                    <FormField label="Date of leave"><FormInput field="from_date" value={laForm.from_date} onChange={set_la} type="date" /></FormField>
                    <FormField label="Date of return *"><FormInput field="to_date" value={laForm.to_date} onChange={set_la} type="date" /></FormField>
                    <FormField label="Name of Responsible Person *"><FormInput field="responsible_name" value={laForm.responsible_name} onChange={set_la} placeholder="Full name" /></FormField>
                    <FormField label="Relation with Student *"><FormSelect field="relation_to_student" value={laForm.relation_to_student} onChange={set_la} options={RELATION_OPTIONS} placeholder="Select relation…" /></FormField>
                    <FormField label="Contact No. *"><FormInput field="responsible_phone" value={laForm.responsible_phone} onChange={set_la} placeholder="10-digit phone number" /></FormField>
                    <FormField label="Address *"><FormInput field="address" value={laForm.address} onChange={set_la} placeholder="Full address" /></FormField>
                    <div style={span2}><FormField label="Note (optional)"><FormTextarea field="applicant_note" value={laForm.applicant_note} onChange={set_la} /></FormField></div>
                  </div>
                  <SaveBtn label="Submit Leave Application" saving={saving} />
                </form>
              </div>
            </Card>
            <Card>
              <CardHead icon="📝" title="Leave Applications" sub={`${filteredRows.length} total`} accentColor={C.violet} isMobile={mob} />
              <RecordsTable loading={loading} rows={filteredRows} onDelete={id => { const app = leaveApps.find(a => a.id === id); if (app) deleteLeaveApp(app) }}
                columns={[
                  // Fewer, combined columns so Status and Actions stay on screen.
                  { key: 'student_name', label: 'Student', render: r => (
                    <div style={{ fontFamily: font, minWidth: 140 }}>
                      <b>{r.student_name}</b>
                      <div style={{ fontSize: 11, color: C.slate[500], marginTop: 2 }}>{[r.gcc_no && `GCC ${r.gcc_no}`, r.house].filter(Boolean).join(' · ') || '—'}</div>
                    </div>
                  ) },
                  { key: 'from_date',    label: 'Leave → Return', render: r => (
                    <div style={{ fontFamily: font, whiteSpace: 'nowrap' }}>
                      {fmtDate(r.from_date)}
                      <div style={{ fontSize: 11, color: C.slate[500], marginTop: 2 }}>→ {fmtDate(r.to_date)}</div>
                    </div>
                  ) },
                  { key: 'reason',       label: 'Reason' },
                  { key: 'responsible_name', label: 'Responsible', render: r => {
                    const name = String(r.responsible_name || '').trim(), rel = String(r.relation_to_student || '').trim()
                    return <span style={{ fontFamily: font }}>{name || rel || '—'}{name && rel && name.toLowerCase() !== rel.toLowerCase() ? ` (${rel})` : ''}</span>
                  } },
                  { key: 'submitted_by', label: 'By' },
                  { key: 'status',       label: 'Status',  render: r => <Pill label={r.status} /> },
                  { key: '_q',           label: 'Actions', render: r => (
                    r.status === 'Pending' ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ display: 'flex', gap: 4 }}>
                          <button onClick={() => handlePrintLA(r)} style={{ ...delBtn, background: r.printed_at ? '#f3f0e8' : '#fef3c7', color: r.printed_at ? C.slate[500] : '#92400e' }}>🖨️ {r.printed_at ? 'Reprint' : 'Print'}</button>
                          <button onClick={() => sendLeaveApplicationToWhatsApp(r)} style={{ ...delBtn, background: '#25d366', color: 'white' }}>💬</button>
                          <button onClick={() => approveLeaveApp(r)} disabled={!r.printed_at} style={{ ...delBtn, background: r.printed_at ? '#dcfce7' : '#f3f0e8', color: r.printed_at ? '#166534' : C.slate[400], cursor: r.printed_at ? 'pointer' : 'not-allowed' }}>✓ Approve</button>
                          <button onClick={() => rejectLeaveApp(r)} disabled={!r.printed_at} style={{ ...delBtn, background: r.printed_at ? '#fee2e2' : '#f3f0e8', color: r.printed_at ? C.red : C.slate[400], cursor: r.printed_at ? 'pointer' : 'not-allowed' }}>✕ Reject</button>
                        </div>
                        {!r.printed_at && <span style={{ fontSize: 10, color: C.amber, fontFamily: font }}>⚠ Print required before approve/reject</span>}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => handlePrintLA(r)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e' }}>🖨️ Reprint</button>
                        <button onClick={() => sendLeaveApplicationToWhatsApp(r)} style={{ ...delBtn, background: '#25d366', color: 'white' }}>💬</button>
                        <span style={{ fontSize: 11, color: C.slate[400], fontFamily: font, alignSelf: 'center' }}>{r.reviewed_by ? `By ${r.reviewed_by}` : '—'}</span>
                      </div>
                    )
                  )},
                ]}
                mobileConfig={{
                  accent: r => r.status === 'Approved' ? C.emerald : r.status === 'Rejected' ? C.red : C.violet,
                  title:  r => `📝 ${r.student_name}`,
                  subtitle: r => `${r.reason} · ${r.house || '—'}`,
                  badge:  r => <Pill label={r.status} />,
                  meta: r => [
                    `📅 ${fmtDate(r.from_date)} → ${fmtDate(r.to_date)}`,
                    r.gcc_no ? `GCC ${r.gcc_no}` : null,
                    r.responsible_name ? `Responsible: ${r.responsible_name}${r.relation_to_student && r.relation_to_student.trim().toLowerCase() !== r.responsible_name.trim().toLowerCase() ? ` (${r.relation_to_student})` : ''}` : null,
                    `By: ${r.submitted_by}`,
                    !r.printed_at && r.status === 'Pending' ? '⚠ Print required first' : null,
                  ],
                  actions: r => (
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button onClick={() => handlePrintLA(r)} style={{ ...delBtn, background: r.printed_at ? '#f3f0e8' : '#fef3c7', color: r.printed_at ? C.slate[500] : '#92400e', fontSize: 11 }}>🖨️ {r.printed_at ? 'Reprint' : 'Print'}</button>
                      <button onClick={() => sendLeaveApplicationToWhatsApp(r)} style={{ ...delBtn, background: '#25d366', color: 'white', fontSize: 11 }}>💬</button>
                      {r.status === 'Pending' && (
                        <>
                          <button onClick={() => approveLeaveApp(r)} disabled={!r.printed_at} style={{ ...delBtn, background: r.printed_at ? '#dcfce7' : '#f3f0e8', color: r.printed_at ? '#166534' : C.slate[400], fontSize: 11, cursor: r.printed_at ? 'pointer' : 'not-allowed' }}>✓ Approve</button>
                          <button onClick={() => rejectLeaveApp(r)} disabled={!r.printed_at} style={{ ...delBtn, background: r.printed_at ? '#fee2e2' : '#f3f0e8', color: r.printed_at ? C.red : C.slate[400], fontSize: 11, cursor: r.printed_at ? 'pointer' : 'not-allowed' }}>✕ Reject</button>
                        </>
                      )}
                    </div>
                  ),
                }}
              />
            </Card>
          </>
        )}

        {/* ── COMPLAINT ── */}
        {activeTab === 'Donations' && <ReceptionDonations currentUser={currentUser} />}

        {activeTab === 'Complaint' && (
          <>
            {coDetailId ? (
              (() => {
                const complaint = complaints.find(c => c.id === coDetailId)
                if (!complaint) return null
                return (
                  <Card>
                    <div style={{ padding: pad }}>
                      <button onClick={closeComplaintDetail} style={{ ...delBtn, marginBottom: 14, background: C.slate[100], color: C.slate[600] }}>← Back to complaints</button>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                        <div>
                          <div style={{ fontSize: 11, fontWeight: 700, color: complaintPriorityColor(complaint.priority), textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 3, fontFamily: font }}>
                            {complaint.priority} priority · {complaint.category}
                          </div>
                          <div style={{ fontSize: 18, fontWeight: 800, color: C.slate[900], fontFamily: font }}>{complaint.subject}</div>
                        </div>
                        <Pill label={complaint.status} />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr' : '1fr 1fr', gap: 10, marginBottom: 14, fontSize: 13, fontFamily: font }}>
                        <div><span style={{ color: C.slate[400] }}>Parent:</span> <b>{complaint.parent_name}</b>{complaint.phone ? ` · ${complaint.phone}` : ''}</div>
                        <div><span style={{ color: C.slate[400] }}>Student:</span> <b>{complaint.student_name || '—'}</b>{complaint.gcc_no ? ` · GCC ${complaint.gcc_no}` : ''}{complaint.house ? ` · ${complaint.house}` : ''}</div>
                        <div><span style={{ color: C.slate[400] }}>Raised:</span> {fmtDate(complaint.raised_date)}{complaint.raised_by ? ` by ${complaint.raised_by}` : ''}</div>
                        <div><span style={{ color: C.slate[400] }}>Assigned to:</span> {complaint.assigned_to || '—'}{complaint.assigned_role ? ` (${complaint.assigned_role})` : ''}</div>
                      </div>

                      {complaint.description && (
                        <div style={{ background: C.slate[50], borderRadius: 8, padding: '10px 14px', marginBottom: 16, fontSize: 13, color: C.slate[700], fontFamily: font }}>
                          {complaint.description}
                        </div>
                      )}

                      <div style={{ fontSize: 12, fontWeight: 700, color: C.slate[500], textTransform: 'uppercase', letterSpacing: '.05em', marginBottom: 8, fontFamily: font }}>Update timeline</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
                        {coUpdates.length === 0 && <EmptyState msg="No updates logged yet" />}
                        {coUpdates.map(u => (
                          <div key={u.id} style={{ borderLeft: `3px solid ${C.violet}`, paddingLeft: 12, paddingBottom: 2 }}>
                            <div style={{ fontSize: 11, color: C.slate[400], fontFamily: font, marginBottom: 2 }}>
                              {new Date(u.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · {u.updated_by || 'Staff'}
                            </div>
                            {u.status_change && (
                              <div style={{ fontSize: 11, fontWeight: 700, color: C.violet, marginBottom: 3, fontFamily: font }}>{u.status_change}</div>
                            )}
                            <div style={{ fontSize: 13, color: C.slate[800], fontFamily: font }}>{u.note}</div>
                          </div>
                        ))}
                      </div>

                      <div style={{ borderTop: `1px solid ${C.slate[200]}`, paddingTop: 14 }}>
                        <FormField label="Add update">
                          <FormTextarea field="coUpdateText" value={coUpdateText} onChange={(f, v) => setCoUpdateText(v)} />
                        </FormField>
                        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 10 }}>
                          <div style={{ flex: 1, minWidth: 160 }}>
                            <FormField label="Change status (optional)">
                              <FormSelect field="coUpdateStatus" value={coUpdateStatus} onChange={(f, v) => setCoUpdateStatus(v)} options={['Open', 'In Progress', 'Resolved', 'Closed', 'Reopened']} placeholder="Keep current status…" />
                            </FormField>
                          </div>
                          <Btn onClick={() => addComplaintUpdate(complaint)}>Add update</Btn>
                        </div>
                      </div>
                    </div>
                  </Card>
                )
              })()
            ) : (
              <>
                <Card>
                  <CardHead icon="📢" title="Log Complaint" sub="Record a parent complaint" accentColor={C.red} isMobile={mob} />
                  <div style={{ padding: pad }}>
                    <form onSubmit={e => {
                      e.preventDefault()
                      if (!coForm.parent_name?.trim()) { alert('Parent name is required.'); return }
                      if (!coForm.category) { alert('Category is required.'); return }
                      if (!coForm.subject?.trim()) { alert('Subject is required.'); return }
                      const raisedByName = currentUser?.userName || currentUser?.name || 'Staff'
                      handleInsert('reception_complaints', { ...coForm, student_name: coStudent?.name || coForm.student_name, raised_by: raisedByName, status: 'Open' }, () => { setCoForm(CO_DEF); setCoStudent(null); setCoResetKey(k => k + 1) })
                    }}>
                      <div style={grid2(mob)}>
                        <FormField label="Parent Name *"><FormInput field="parent_name" value={coForm.parent_name} onChange={set_co} /></FormField>
                        <FormField label="Phone"><FormInput field="phone" value={coForm.phone} onChange={set_co} /></FormField>
                        <div style={span2}>
                          <FormField label="Link to student (optional)">
                            <StudentAutocomplete students={students} resetKey={coResetKey} onSelect={onSelectCO} />
                            <StudentChip student={coStudent} onClear={() => { setCoStudent(null); setCoForm(f => ({ ...f, student_name: '', class_name: '', gcc_no: '', house: '' })); setCoResetKey(k => k + 1) }} />
                          </FormField>
                        </div>
                        <FormField label="Category *"><FormSelect field="category" value={coForm.category} onChange={set_co} options={COMPLAINT_CATEGORY_OPTIONS} placeholder="Select category…" /></FormField>
                        <FormField label="Priority"><FormSelect field="priority" value={coForm.priority} onChange={set_co} options={COMPLAINT_PRIORITY_OPTIONS} /></FormField>
                        <div style={span2}><FormField label="Subject *"><FormInput field="subject" value={coForm.subject} onChange={set_co} placeholder="Short summary of the complaint" /></FormField></div>
                        <div style={span2}><FormField label="Description"><FormTextarea field="description" value={coForm.description} onChange={set_co} /></FormField></div>
                        <FormField label="Assign To"><FormInput field="assigned_to" value={coForm.assigned_to} onChange={set_co} placeholder="Staff name" /></FormField>
                        <FormField label="Assigned Role"><FormSelect field="assigned_role" value={coForm.assigned_role} onChange={set_co} options={COMPLAINT_ASSIGNED_ROLE_OPTIONS} placeholder="Select role…" /></FormField>
                      </div>
                      <SaveBtn label="Log Complaint" saving={saving} />
                    </form>
                  </div>
                </Card>
                <Card>
                  <CardHead icon="📢" title="Complaints" sub={`${filteredRows.length} total`} accentColor={C.red} isMobile={mob}
                    right={<Btn small variant="ghost" onClick={() => exportToExcel(filteredRows, [
                      { key: 'raised_date', label: 'Date' }, { key: 'parent_name', label: 'Parent' },
                      { key: 'student_name', label: 'Student' }, { key: 'category', label: 'Category' },
                      { key: 'priority', label: 'Priority' }, { key: 'subject', label: 'Subject' },
                      { key: 'status', label: 'Status' }, { key: 'assigned_to', label: 'Assigned To' },
                    ], 'Complaints')}>📥 Excel</Btn>}
                  />
                  <RecordsTable loading={loading} rows={filteredRows} onDelete={id => handleDelete('reception_complaints', id)}
                    columns={[
                      { key: 'raised_date', label: 'Date', render: r => fmtDate(r.raised_date) },
                      { key: 'parent_name', label: 'Parent', render: r => <b style={{ fontFamily: font }}>{r.parent_name}</b> },
                      { key: 'student_name', label: 'Student', render: r => r.student_name || '—' },
                      { key: 'category', label: 'Category', render: r => <Pill label={r.category} /> },
                      { key: 'priority', label: 'Priority', render: r => <span style={{ fontSize: 11, fontWeight: 700, color: complaintPriorityColor(r.priority), fontFamily: font }}>{r.priority}</span> },
                      { key: 'subject', label: 'Subject' },
                      { key: 'assigned_to', label: 'Assigned To', render: r => r.assigned_to ? `${r.assigned_to}${r.assigned_role ? ` (${r.assigned_role})` : ''}` : '—' },
                      { key: 'status', label: 'Status', render: r => <Pill label={r.status} /> },
                      { key: '_v', label: 'Actions', render: r => (
                        <button onClick={() => openComplaintDetail(r.id)} style={{ ...delBtn, background: C.slate[100], color: C.navy }}>View →</button>
                      )},
                    ]}
                    mobileConfig={{
                      accent: r => complaintStatusColor(r.status),
                      title:  r => `📢 ${r.subject}`,
                      subtitle: r => `${r.parent_name} · ${r.student_name || '—'}`,
                      badge:  r => <Pill label={r.status} />,
                      meta: r => [
                        `📅 ${fmtDate(r.raised_date)}`,
                        r.category,
                        `${r.priority} priority`,
                        r.assigned_to ? `Assigned: ${r.assigned_to}` : null,
                      ],
                      actions: r => (
                        <button onClick={() => openComplaintDetail(r.id)} style={{ ...delBtn, background: C.slate[100], color: C.navy, fontSize: 11 }}>View →</button>
                      ),
                    }}
                  />
                </Card>
              </>
            )}
          </>
        )}

        {/* ── GATE PASS ── */}
        {activeTab === 'Gate Pass' && (
          <>
            {isGatePassIssuer ? (
              <Card>
                <CardHead icon="🪪" title="Issue Gate Pass" sub="Student exit authorization — Admin / Superintendent only" accentColor="#ca8a04" isMobile={mob} />
                <div style={{ padding: pad }}>
                  <form onSubmit={e => {
                    e.preventDefault()
                    if (!isGatePassIssuer) { alert('Only Admin or Superintendent can issue a gate pass directly. Use Leave Application instead.'); return }
                    if (!gpForm.student_name?.trim()) { alert('Please select a student before issuing a gate pass.'); return }
                    if (gpForm.parent_informed === 'No') {
                      if (!window.confirm('⚠ Parent has NOT been informed. Issue gate pass anyway?')) return
                    }
                    handleInsert('reception_gatepasses', { ...gpForm, student_name: gpStudent?.name || gpForm.student_name }, () => { setGpForm({ ...GP_DEF, exit_date: today() }); setGpStudent(null); setGpResetKey(k => k + 1) })
                  }}>
                    <div style={grid2(mob)}>
                      <div style={span2}>
                        <FormField label="Search & select student * (required)">
                          <StudentAutocomplete students={students} resetKey={gpResetKey} onSelect={onSelectGP} />
                          <StudentChip student={gpStudent} onClear={() => { setGpStudent(null); setGpForm(f => ({ ...f, student_name: '', class_name: '', course: '', gcc_no: '', house: '' })); setGpResetKey(k => k + 1) }} />
                          {!gpStudent && <div style={{ marginTop: 6, fontSize: 12, color: '#ef4444', fontWeight: 600, fontFamily: font }}>⚠ Student must be selected</div>}
                        </FormField>
                      </div>
                      <FormField label="Class"><FormSelect field="class_name" value={gpForm.class_name} onChange={set_gp} options={CLASS_OPTIONS} placeholder="Select class…" /></FormField>
                      <FormField label="Course"><FormSelect field="course" value={gpForm.course} onChange={set_gp} options={COURSES} placeholder="Select course…" /></FormField>
                      <FormField label="GCC No."><FormInput field="gcc_no" value={gpForm.gcc_no} onChange={set_gp} placeholder="Auto-filled on student select" /></FormField>
                      <FormField label="House"><FormInput field="house" value={gpForm.house} onChange={set_gp} placeholder="Auto-filled on student select" /></FormField>
                      <FormField label="Reason *"><FormSelect field="reason" value={gpForm.reason} onChange={set_gp} options={GP_REASON_OPTIONS} placeholder="Select reason…" /></FormField>
                      <FormField label="Exit Date"><FormInput field="exit_date" value={gpForm.exit_date} onChange={set_gp} type="date" /></FormField>
                      <FormField label="Exit Time"><FormInput field="exit_time" value={gpForm.exit_time} onChange={set_gp} type="time" /></FormField>
                      {/* FEATURE 7: expected return time */}
                      <FormField label="Expected Return Time">
                        <FormInput field="expected_return_time" value={gpForm.expected_return_time} onChange={set_gp} type="time" placeholder="When should student return?" />
                      </FormField>
                      <FormField label="Return Date"><FormInput field="return_date" value={gpForm.return_date} onChange={set_gp} type="date" placeholder="For multi-day leave" /></FormField>
                      <FormField label="Responsible Person / Contact"><FormInput field="responsible_contact" value={gpForm.responsible_contact} onChange={set_gp} placeholder="Name and phone number" /></FormField>
                      <FormField label="Approved By"><FormSelect field="approved_by" value={gpForm.approved_by} onChange={set_gp} options={APPROVED_BY_OPTIONS} placeholder="Select approver…" /></FormField>
                      <FormField label="Parent Informed">
                        <FormSelect field="parent_informed" value={gpForm.parent_informed} onChange={set_gp} options={['Yes', 'No']} />
                        {gpForm.parent_informed === 'No' && <div style={{ marginTop: 5, fontSize: 12, color: '#ef4444', fontWeight: 600, fontFamily: font }}>⚠ Parent has not been informed</div>}
                      </FormField>
                      <FormField label="Status"><FormSelect field="status" value={gpForm.status} onChange={set_gp} options={['Issued', 'Exited', 'Returned']} /></FormField>
                      <div style={span2}><FormField label="Remarks"><FormTextarea field="remarks" value={gpForm.remarks} onChange={set_gp} /></FormField></div>
                    </div>
                    <SaveBtn label="Issue Gate Pass" saving={saving} />
                  </form>
                </div>
              </Card>
            ) : (
              <Card>
                <div style={{ padding: pad, textAlign: 'center' }}>
                  <div style={{ fontSize: 32, marginBottom: 8 }}>🔒</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: C.slate[700], fontFamily: font, marginBottom: 6 }}>Direct gate pass issuing is restricted</div>
                  <div style={{ fontSize: 13, color: C.slate[500], fontFamily: font, maxWidth: 440, margin: '0 auto' }}>
                    Only Admin or Superintendent can issue a gate pass directly. To request leave for a student, submit it under the <b>Leave Application</b> tab — once approved by an authorized reviewer, the gate pass is generated automatically.
                  </div>
                </div>
              </Card>
            )}
            <Card>
              <CardHead icon="🪪" title="Gate Pass Records" sub={`${filteredRows.length} total`} accentColor="#ca8a04" isMobile={mob}
                right={<Btn small variant="ghost" onClick={() => exportToExcel(filteredRows, [
                  { key: 'exit_date', label: 'Date' }, { key: 'student_name', label: 'Student' },
                  { key: 'gcc_no', label: 'GCC No.' }, { key: 'class_name', label: 'Class' }, { key: 'house', label: 'House' },
                  { key: 'reason', label: 'Reason' }, { key: 'return_date', label: 'Return Date' },
                  { key: 'exit_time', label: 'Exit Time' }, { key: 'expected_return_time', label: 'Return By' },
                  { key: 'parent_informed', label: 'Parent' }, { key: 'status', label: 'Status' },
                ], 'GatePasses')}>📥 Excel</Btn>}
              />
              <RecordsTable loading={loading} rows={filteredRows} onDelete={isGatePassIssuer ? (id => handleDelete('reception_gatepasses', id)) : undefined}
                columns={[
                  { key: 'exit_date',           label: 'Date',      render: r => fmtDate(r.exit_date) },
                  { key: 'student_name',         label: 'Student',   render: r => <b style={{ fontFamily: font }}>{r.student_name}</b> },
                  { key: 'gcc_no',                label: 'GCC No.' },
                  { key: 'class_name',           label: 'Class' },
                  { key: 'house',                 label: 'House' },
                  { key: 'reason',               label: 'Reason' },
                  { key: 'return_date',           label: 'Return Date', render: r => r.return_date ? fmtDate(r.return_date) : '—' },
                  { key: 'expected_return_time', label: 'Return By', render: r => r.expected_return_time ? <span style={{ color: C.amber, fontWeight: 700, fontFamily: font }}>⏰ {r.expected_return_time}</span> : '—' },
                  { key: 'parent_informed',      label: 'Parent',    render: r => <span style={{ color: r.parent_informed === 'Yes' ? C.emerald : C.red, fontWeight: 700, fontFamily: font }}>{r.parent_informed}</span> },
                  { key: 'status',               label: 'Status',    render: r => <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Pill label={r.status} />{r.is_late && <span style={{ fontSize: 10, fontWeight: 700, color: C.red, background: '#fee2e2', borderRadius: 6, padding: '2px 6px', fontFamily: font }}>⚠ Late</span>}</span> },
                  { key: '_q',                   label: 'Actions',   render: r => (
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button onClick={() => printGatePass(r)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e' }}>🖨️</button>
                      <button onClick={() => sendGatePassToWhatsApp(r)} style={{ ...delBtn, background: '#25d366', color: 'white' }}>💬</button>
                      {isGatePassIssuer && canTransition(r.status, 'Exited')   && <button onClick={() => updateGPStatus(r.id, r.status, 'Exited')}   style={{ ...delBtn, background: '#fee2e2', color: C.red     }}>→ Out</button>}
                      {canTransition(r.status, 'Returned') && <button onClick={() => checkInGatePass(r)} style={{ ...delBtn, background: '#dcfce7', color: '#166534' }}>↩ In</button>}
                    </div>
                  )},
                ]}
                mobileConfig={{
                  accent: r => r.status === 'Exited' ? C.red : r.status === 'Returned' ? C.emerald : '#ca8a04',
                  title:  r => `🎓 ${r.student_name}`,
                  subtitle: r => `${r.reason} · ${r.class_name || '—'}`,
                  badge:  r => <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Pill label={r.status} />{r.is_late && <span style={{ fontSize: 9, fontWeight: 700, color: C.red }}>⚠</span>}</span>,
                  meta: r => [
                    `📅 ${fmtDate(r.exit_date)}${r.exit_time ? ' ' + r.exit_time : ''}`,
                    r.gcc_no ? `GCC ${r.gcc_no}` : null,
                    r.house ? `🏠 ${r.house}` : null,
                    r.return_date ? `↩ Return: ${fmtDate(r.return_date)}` : null,
                    r.expected_return_time ? `⏰ Return by: ${r.expected_return_time}` : null,
                    `Parent: ${r.parent_informed}`,
                    r.approved_by ? `By: ${r.approved_by}` : null,
                    r.is_late && r.late_reason ? `⚠ Late: ${r.late_reason}` : null,
                  ],
                  actions: r => (
                    <div style={{ display: 'flex', gap: 5 }}>
                      <button onClick={() => printGatePass(r)} style={{ ...delBtn, background: '#fef3c7', color: '#92400e', fontSize: 11 }}>🖨️</button>
                      <button onClick={() => sendGatePassToWhatsApp(r)} style={{ ...delBtn, background: '#25d366', color: 'white', fontSize: 11 }}>💬</button>
                      {isGatePassIssuer && canTransition(r.status, 'Exited')   && <button onClick={() => updateGPStatus(r.id, r.status, 'Exited')}   style={{ ...delBtn, background: '#fee2e2', color: C.red,     fontSize: 11 }}>→ Out</button>}
                      {canTransition(r.status, 'Returned') && <button onClick={() => checkInGatePass(r)} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 11 }}>↩ In</button>}
                    </div>
                  ),
                }}
              />
            </Card>
          </>
        )}

        {/* ── PARENT ITEMS ── */}
        {activeTab === 'Parent Items' && (
          <>
            <Card>
              <CardHead icon="📦" title="Record Parent Item" sub="Log item brought by parent / guardian" accentColor={C.violet} isMobile={mob} />
              <div style={{ padding: pad }}>
                <form onSubmit={e => {
                  e.preventDefault()
                  if (!piForm.student_name?.trim()) { alert('Please select a student.'); return }
                  if (!piForm.item_names?.length) { alert('Please select at least one item.'); return }
                  const { item_names, ...restPiForm } = piForm
                  handleInsert('reception_parent_items', {
                    ...restPiForm,
                    student_name: piStudent?.name || piForm.student_name,
                    // Links the item to the exact student (Parents Portal + Hostel match on this)
                    student_id: piStudent?.id != null ? String(piStudent.id) : null,
                    item_name: (item_names || []).join(', '),
                  }, () => { setPiForm({ ...PI_DEF, received_date: today() }); setPiStudent(null); setPiResetKey(k => k + 1) })
                }}>
                  <div style={grid2(mob)}>
                    <div style={span2}>
                      <FormField label="Search & select student * (required)">
                        <StudentAutocomplete students={students} resetKey={piResetKey} onSelect={onSelectPI} />
                        <StudentChip student={piStudent} onClear={() => { setPiStudent(null); setPiForm(f => ({ ...f, student_name: '', class_name: '', house: '', course: '', hostel_type: '' })); setPiResetKey(k => k + 1) }} />
                        {!piStudent && <div style={{ marginTop: 6, fontSize: 12, color: '#ef4444', fontWeight: 600, fontFamily: font }}>⚠ Student must be selected</div>}
                      </FormField>
                    </div>
                    <FormField label="Parent Name *"><FormInput field="parent_name" value={piForm.parent_name} onChange={set_pi} required /></FormField>
                    <FormField label="Class / Batch"><FormSelect field="class_name" value={piForm.class_name} onChange={set_pi} options={CLASS_OPTIONS} placeholder="Select class…" /></FormField>
                    <FormField label="Course"><FormSelect field="course" value={piForm.course} onChange={set_pi} options={COURSES} placeholder="Select course…" /></FormField>
                    <FormField label="Hostel Type"><FormSelect field="hostel_type" value={piForm.hostel_type} onChange={set_pi} options={HOSTEL_TYPES} placeholder="Select type…" /></FormField>
                    <FormField label="House / Block"><FormSelect field="house" value={piForm.house} onChange={set_pi} options={HOUSE_OPTIONS} placeholder="Select house…" /></FormField>
                    <FormField label="Quantity"><FormInput field="quantity" value={piForm.quantity} onChange={set_pi} /></FormField>
                    <FormField label="Received Date"><FormInput field="received_date" value={piForm.received_date} onChange={set_pi} type="date" /></FormField>
                    <FormField label="Received By"><FormInput field="received_by" value={piForm.received_by} onChange={set_pi} placeholder="e.g. Th. Priya…" /></FormField>
                    <FormField label="Status"><FormSelect field="status" value={piForm.status} onChange={set_pi} options={['Pending', 'Delivered', 'Returned']} /></FormField>
                    <div style={span2}><FormField label="Remarks"><FormTextarea field="remarks" value={piForm.remarks} onChange={set_pi} /></FormField></div>
                    <div style={span2}>
                      <label style={lbl}>Select Items * <span style={{ textTransform: 'none', fontWeight: 400, color: C.slate[400], fontSize: 11 }}>(choose or add custom)</span></label>
                      <ItemPicker value={piForm.item_names || []} onChange={v => setPiForm(f => ({ ...f, item_names: v }))} customItems={customItems} onAddCustom={addCustomItem} />
                    </div>
                  </div>
                  <SaveBtn label="Record Item" saving={saving} />
                </form>
              </div>
            </Card>

            <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: C.slate[400], textTransform: 'uppercase', letterSpacing: '.06em', fontFamily: font }}>View:</span>
              {[['list', '📋 List'], ['house', '🏠 By House']].map(([v, l]) => (
                <button key={v} type="button" onClick={() => setPiView(v)}
                  style={{ padding: '7px 14px', borderRadius: 99, border: `0.5px solid ${piView === v ? C.navy : C.slate[200]}`, background: piView === v ? C.navy : 'white', color: piView === v ? 'white' : C.slate[600], fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: font, transition: 'all .12s' }}>
                  {l}
                </button>
              ))}
            </div>

            {piView === 'house' && (
              <Card>
                <CardHead icon="🏠" title="House-wise Item Grid" accentColor={C.violet} isMobile={mob} />
                <div style={{ padding: pad }}>
                  <HouseWiseGrid parentItems={parentItems} onStatusChange={(id, to) => {
                    const item = parentItems.find(p => p.id === id)
                    if (item) updatePIStatus(id, item.status, to)
                  }} />
                </div>
              </Card>
            )}

            {piView === 'list' && (
              <Card>
                <CardHead icon="📦" title="Parent Item Records" sub={`${filteredRows.length} total`} accentColor={C.violet} isMobile={mob}
                  right={<Btn small variant="ghost" onClick={() => exportToExcel(filteredRows, [
                    { key: 'received_date', label: 'Date' }, { key: 'parent_name', label: 'Parent' },
                    { key: 'student_name', label: 'Student' }, { key: 'house', label: 'House' },
                    { key: 'item_name', label: 'Item' }, { key: 'quantity', label: 'Qty' }, { key: 'status', label: 'Status' },
                  ], 'ParentItems')}>📥 Excel</Btn>}
                />
                <RecordsTable loading={loading} rows={filteredRows} onDelete={id => handleDelete('reception_parent_items', id)}
                  columns={[
                    { key: 'received_date', label: 'Date',    render: r => fmtDate(r.received_date) },
                    { key: 'parent_name',   label: 'Parent',  render: r => <b style={{ fontFamily: font }}>{r.parent_name}</b> },
                    { key: 'student_name',  label: 'Student' },
                    { key: 'house',         label: 'House',   render: r => r.house ? <span style={{ color: C.emerald, fontWeight: 700, fontFamily: font }}>🏠 {r.house}</span> : '—' },
                    { key: 'item_name',     label: 'Item',    render: r => <b style={{ fontFamily: font }}>{r.item_name}</b> },
                    { key: 'quantity',      label: 'Qty' },
                    { key: 'status',        label: 'Status',  render: r => <Pill label={r.status} /> },
                    { key: '_actions',      label: 'Actions', render: r => (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => printItemInvoice(r)} style={{ ...delBtn, background: '#fbf3e0', color: C.violet }}>🖨️</button>
                        {canTransition(r.status, 'Delivered') && <button onClick={() => updatePIStatus(r.id, r.status, 'Delivered')} style={{ ...delBtn, background: '#dcfce7', color: '#166534' }}>✓</button>}
                        {canTransition(r.status, 'Returned')  && <button onClick={() => updatePIStatus(r.id, r.status, 'Returned')}  style={{ ...delBtn, background: '#f3f0e8',  color: C.slate[600] }}>↩</button>}
                      </div>
                    )},
                  ]}
                  mobileConfig={{
                    accent: r => r.status === 'Delivered' ? C.emerald : r.status === 'Returned' ? C.slate[400] : C.violet,
                    title:  r => `📦 ${r.item_name}`,
                    subtitle: r => `${r.parent_name} → ${r.student_name || '—'}`,
                    badge:  r => <Pill label={r.status} />,
                    meta:   r => [
                      fmtDate(r.received_date),
                      r.quantity ? `Qty: ${r.quantity}` : null,
                      r.house ? `🏠 ${r.house}` : null,
                      r.received_by ? `Rcvd by: ${r.received_by}` : null,
                    ],
                    actions: r => (
                      <div style={{ display: 'flex', gap: 5 }}>
                        <button onClick={() => printItemInvoice(r)} style={{ ...delBtn, background: '#fbf3e0', color: C.violet, fontSize: 11 }}>🖨️</button>
                        {canTransition(r.status, 'Delivered') && <button onClick={() => updatePIStatus(r.id, r.status, 'Delivered')} style={{ ...delBtn, background: '#dcfce7', color: '#166534', fontSize: 11 }}>✓ Deliver</button>}
                        {canTransition(r.status, 'Returned')  && <button onClick={() => updatePIStatus(r.id, r.status, 'Returned')}  style={{ ...delBtn, background: '#f3f0e8',  color: C.slate[600], fontSize: 11 }}>↩ Return</button>}
                      </div>
                    ),
                  }}
                />
              </Card>
            )}
          </>
        )}
      </div>

      {/* ── Mobile bottom bar: four desk essentials + More ── */}
      {mob && moreOpen && (
        <div onClick={() => setMoreOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 199, background: 'rgba(11,30,61,.35)' }}>
          <div onClick={e => e.stopPropagation()} style={{ position: 'absolute', left: 10, right: 10, bottom: 84, background: '#fff', borderRadius: 18, padding: 8, boxShadow: '0 24px 48px -16px rgba(11,30,61,.6)' }}>
            {TABS.filter(t => !MOBILE_MAIN.includes(t)).map(tab => {
              const M = TAB_META[tab], on = activeTab === tab
              return (
                <button key={tab} onClick={() => goTab(tab)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 12px', borderRadius: 12, border: 'none', background: on ? C.slate[100] : 'transparent', cursor: 'pointer', fontFamily: font, textAlign: 'left' }}>
                  <span style={{ width: 34, height: 34, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: on ? C.navy : C.slate[100], color: on ? C.goldLight : C.navy }}><M.icon size={17} /></span>
                  <span style={{ flex: 1 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: C.slate[900] }}>{tab}</span>
                    <span style={{ display: 'block', fontSize: 11.5, color: C.slate[500] }}>{M.group}</span>
                  </span>
                  {tabBadges[tab] > 0 && <span className="rx-badge">{tabBadges[tab]}</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}
      {mob && (
        <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 200, background: C.navy, borderTop: '1px solid rgba(255,255,255,.08)', boxShadow: '0 -8px 24px rgba(11,30,61,.3)', display: 'flex', padding: '6px 4px calc(6px + env(safe-area-inset-bottom, 0px))' }}>
          {[...MOBILE_MAIN, '__more'].map(tab => {
            const isMore = tab === '__more'
            const M = isMore ? { short: 'More', icon: RIcon.more } : TAB_META[tab]
            const isActive = isMore ? (moreOpen || !MOBILE_MAIN.includes(activeTab)) : activeTab === tab
            const badge = isMore ? TABS.filter(t => !MOBILE_MAIN.includes(t)).reduce((n, t) => n + (tabBadges[t] || 0), 0) : tabBadges[tab]
            return (
              <button key={tab} onClick={() => isMore ? setMoreOpen(v => !v) : goTab(tab)}
                style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, background: 'none', border: 'none', cursor: 'pointer', padding: '5px 2px', fontFamily: font, WebkitTapHighlightColor: 'transparent', color: isActive ? '#fff' : 'rgba(255,255,255,.62)' }}>
                <span style={{ position: 'relative', width: 40, height: 26, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', background: isActive ? C.gold : 'transparent', color: isActive ? '#1a1406' : 'inherit', transition: 'background .15s' }}>
                  <M.icon size={18} />
                  {badge > 0 && <span className="rx-badge" style={{ position: 'absolute', top: -5, right: -4, minWidth: 16, height: 16, fontSize: 9.5 }}>{badge}</span>}
                </span>
                <span style={{ fontSize: 10, fontWeight: isActive ? 800 : 600, lineHeight: 1 }}>{M.short}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}