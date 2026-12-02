// ReceptionVisitorKit.jsx — GNSI Portal · Reception › Visitor Book add-ons
// ─────────────────────────────────────────────────────────────────────────────
//  1. VisitorStudentPanel  — complete student profile when a visitor is here
//     to see an enrolled student: photo, identity, family contacts, hostel
//     room, live fee dues (feeDues.js), 30-day attendance, open gate pass /
//     leave / parent items / complaints, and this student's past visitors.
//     "Visitor is Father / Mother / Guardian" fills the visitor's name+phone.
//  2. CourseInquiryPanel   — advanced admission/course enquiry captured
//     during the visit: child details, indicative exam-age eligibility,
//     course/batch/hostel choice with a live fee quote (feeEngine.getFeeRates,
//     same rates Fee Setup uses), sibling + earlier-enquiry detection, lead
//     temperature, counsellor, follow-up — printable quote + WhatsApp.
//  3. insertResilient      — insert that drops columns the database does not
//     have yet (migration not run) instead of blocking the front desk.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { getStudentDues } from './feeDues'
import { getFeeRates, getSessionYear, PROSPECTUS_FEE, FLAT_FEE_MONTHS } from './feeEngine'
import { NEW_RECORD_BATCHES, COURSE_ORDER, canonicalBatch, courseOf } from './courseMap'
import { receiptHeader, infoGrid, receiptSheet, receiptDocument, openReceiptWindow, esc } from './premiumReceipt'

// ── Tokens (same as Reception.jsx) ───────────────────────────────────────────
const C = {
  navy: '#132a4f', navyMid: '#1e3a6e', gold: '#b8923a', goldLight: '#e9d9b0', goldSoft: '#f6efdc',
  emerald: '#059669', amber: '#d97706', red: '#dc2626', sky: '#0284c7', teal: '#0f766e', violet: '#a7771f',
  slate: { 50: '#faf8f3', 100: '#f3f0e8', 200: '#e8e3d8', 300: '#d9d2c2', 400: '#8a93a6', 500: '#5d6b82', 600: '#4b5870', 700: '#2e3b52', 800: '#14213d', 900: '#0f1b2e' },
}
const font = "'Plus Jakarta Sans','Inter',system-ui,sans-serif"
const serif = "'Fraunces','Playfair Display',Georgia,serif"
const mono = "'IBM Plex Mono','SF Mono',Menlo,monospace"
const inp = { width: '100%', padding: '10px 12px', borderRadius: 11, border: `1px solid ${C.slate[200]}`, fontSize: 13, boxSizing: 'border-box', fontFamily: font, outline: 'none', background: '#fff', color: C.slate[800] }
const lbl = { display: 'block', marginBottom: 5, fontSize: 10.5, fontWeight: 700, color: C.slate[500], textTransform: 'uppercase', letterSpacing: '.09em', fontFamily: font }
const chip = (on, color = C.navy) => ({ border: `1px solid ${on ? color : C.slate[200]}`, background: on ? color : '#fff', color: on ? '#fff' : C.slate[700], borderRadius: 99, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: font, whiteSpace: 'nowrap' })

const rupee = n => '₹' + Number(n || 0).toLocaleString('en-IN')
const fmtDate = d => { if (!d) return '—'; const x = new Date(d); return isNaN(x) ? '—' : x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) }
const digits = p => String(p || '').replace(/\D/g, '').slice(-10)
const todayISO = () => new Date().toLocaleDateString('en-CA')
const PHOTO_BUCKET = 'gnsi'

// ── 3. Resilient insert ──────────────────────────────────────────────────────
// PostgREST reports an unknown column as:
//   Could not find the 'visitor_relation' column of 'reception_visitors' in the schema cache
// Drop that key and retry, so the desk keeps working before the SQL is run.
export async function insertResilient(table, payload, { select = true } = {}) {
  let row = Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, v === '' || v === undefined ? null : v]))
  const dropped = []
  for (let i = 0; i < 25; i++) {
    const q = supabase.from(table).insert(row)
    const { data, error } = select ? await q.select().single() : await q
    if (!error) {
      if (dropped.length) console.warn(`[Reception] ${table}: saved without columns not yet in DB → ${dropped.join(', ')}. Run supabase/migrations/20270103_reception_visitor_inquiry.sql`)
      return { data, error: null, dropped }
    }
    const m = /'([a-z0-9_]+)' column/i.exec(error.message || '') || /column "?([a-z0-9_]+)"? (?:of relation \S+ )?does not exist/i.exec(error.message || '')
    if (!m || !(m[1] in row)) return { data: null, error, dropped }
    dropped.push(m[1]); delete row[m[1]]
  }
  return { data: null, error: { message: 'Too many unknown columns' }, dropped }
}

// ── Small UI bits ────────────────────────────────────────────────────────────
function Stat({ label, value, sub, color = C.navy }) {
  return (
    <div style={{ background: '#fff', border: `1px solid ${C.slate[200]}`, borderRadius: 12, padding: '10px 12px', borderTop: `3px solid ${color}` }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.slate[500], textTransform: 'uppercase', letterSpacing: '.08em' }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color, fontFamily: serif, marginTop: 2 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: C.slate[500], marginTop: 1 }}>{sub}</div>}
    </div>
  )
}
function KV({ k, v, monoV }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: C.slate[400], textTransform: 'uppercase', letterSpacing: '.08em' }}>{k}</div>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.slate[800], fontFamily: monoV ? mono : font, overflowWrap: 'anywhere' }}>{v || '—'}</div>
    </div>
  )
}
function Flag({ color, children }) {
  return <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 11px', borderRadius: 10, background: color + '14', border: `1px solid ${color}40`, color, fontSize: 12, fontWeight: 600 }}>{children}</div>
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. VisitorStudentPanel
// ═════════════════════════════════════════════════════════════════════════════
export function VisitorStudentPanel({ student, mob, visitors = [], gatePasses = [], leaveApps = [], parentItems = [], complaints = [], onPickVisitor, pickedRelation, goTab }) {
  const [photo, setPhoto] = useState(null)
  const [dues, setDues] = useState(null)
  const [duesBusy, setDuesBusy] = useState(false)
  const [att, setAtt] = useState(null)
  const [room, setRoom] = useState(null)

  useEffect(() => {
    if (!student) return
    let alive = true
    setPhoto(student.photo_url || null); setDues(null); setAtt(null); setRoom(null)

    if (!student.photo_url && student.photo_path) {
      supabase.storage.from(PHOTO_BUCKET).createSignedUrl(student.photo_path, 3600)
        .then(({ data }) => { if (alive && data?.signedUrl) setPhoto(data.signedUrl) }).catch(() => {})
    }
    if (student.gcc_no) {
      setDuesBusy(true)
      getStudentDues(student).then(d => { if (alive) setDues(d || null) }).catch(() => {}).finally(() => alive && setDuesBusy(false))
    }
    ;(async () => {
      try {
        const from = new Date(Date.now() - 30 * 86400000).toLocaleDateString('en-CA')
        const { data: sess } = await supabase.from('attendance_sessions').select('id,session_date').gte('session_date', from)
        const ids = (sess || []).map(s => s.id)
        if (!ids.length) { alive && setAtt({ days: 0 }); return }
        const byId = Object.fromEntries((sess || []).map(s => [s.id, s.session_date]))
        const q = supabase.from('attendance_records').select('session_id,status').in('session_id', ids)
        const { data: recs } = student.gcc_no != null && student.gcc_no !== '' ? await q.eq('gcc_no', student.gcc_no) : await q.eq('student_name', student.name)
        const RANK = { Present: 0, Late: 1, Leave: 2, Absent: 3 }
        const day = new Map()
        ;(recs || []).forEach(r => { const d = byId[r.session_id]; if (!d) return; const e = day.get(d); if (!e || (RANK[r.status] ?? 0) > (RANK[e] ?? 0)) day.set(d, r.status) })
        const vals = [...day.values()]
        const present = vals.filter(s => s === 'Present' || s === 'Late').length
        if (alive) setAtt({ days: vals.length, present, absent: vals.filter(s => s === 'Absent').length, leave: vals.filter(s => s === 'Leave').length, pct: vals.length ? Math.round(present / vals.length * 100) : null })
      } catch { alive && setAtt({ days: 0 }) }
    })()
    supabase.from('hostel_allocations').select('*,hostel_rooms(room_no,floor)').eq('student_id', student.id).order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => { if (alive) setRoom(data?.[0] || null) }).catch(() => {})
    return () => { alive = false }
  }, [student])

  const live = useMemo(() => {
    if (!student) return null
    const nm = student.name
    const gp = gatePasses.find(g => g.student_name === nm && ['Issued', 'Exited'].includes(g.status))
    const la = leaveApps.filter(a => a.student_name === nm && a.status === 'Pending')
    const pi = parentItems.filter(p => p.student_name === nm && p.status === 'Pending')
    const co = complaints.filter(c => c.student_name === nm && ['Open', 'In Progress', 'Reopened'].includes(c.status))
    const past = visitors.filter(v => String(v.student_id || '') === String(student.id) || v.student_name === nm).slice(0, 6)
    return { gp, la, pi, co, past }
  }, [student, gatePasses, leaveApps, parentItems, complaints, visitors])

  if (!student) return null
  const course = student.course || (courseOf(student) !== 'Unassigned' ? courseOf(student) : '')
  const batch = canonicalBatch(student.batch || student.class_name)
  const contacts = [
    { rel: 'Father', name: student.father_name, phone: student.father_phone || student.phone || student.whatsapp_no },
    { rel: 'Mother', name: student.mother_name, phone: student.mother_phone || student.whatsapp_no || student.phone },
    { rel: 'Guardian', name: student.guardian_name || '', phone: student.emergency_contact || student.guardian_phone || '' },
  ]
  const age = student.dob ? Math.floor((Date.now() - new Date(student.dob)) / (365.25 * 86400000)) : null
  const dueColor = !dues ? C.slate[500] : dues.totalDue > 0 ? C.red : C.emerald
  const attColor = att?.pct == null ? C.slate[500] : att.pct >= 85 ? C.emerald : att.pct >= 70 ? C.amber : C.red

  return (
    <div style={{ marginTop: 10, border: `1px solid ${C.goldLight}`, borderRadius: 16, overflow: 'hidden', background: C.slate[50], fontFamily: font }}>
      {/* Header */}
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', padding: mob ? 12 : 16, background: `linear-gradient(135deg,${C.navy},${C.navyMid})`, color: '#fff' }}>
        <div style={{ width: mob ? 56 : 68, height: mob ? 56 : 68, borderRadius: 14, background: C.goldSoft, border: `2px solid ${C.gold}`, overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: C.navy, fontWeight: 800, fontSize: 24, fontFamily: serif }}>
          {photo ? <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (student.name || '?')[0].toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: serif, fontSize: mob ? 17 : 20, fontWeight: 700 }}>{student.name}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 5, fontSize: 11.5 }}>
            {student.gcc_no && <span style={{ background: C.gold, color: C.navy, borderRadius: 6, padding: '2px 7px', fontWeight: 800, fontFamily: mono }}>GCC-{student.gcc_no}</span>}
            {course && <span style={{ background: 'rgba(255,255,255,.14)', borderRadius: 6, padding: '2px 7px' }}>{course}</span>}
            {batch && <span style={{ background: 'rgba(255,255,255,.14)', borderRadius: 6, padding: '2px 7px' }}>{batch}</span>}
            {student.hostel_type && <span style={{ background: 'rgba(255,255,255,.14)', borderRadius: 6, padding: '2px 7px' }}>{student.hostel_type}</span>}
            {student.house && <span style={{ background: 'rgba(255,255,255,.14)', borderRadius: 6, padding: '2px 7px' }}>🏠 {student.house}</span>}
            {student.status && <span style={{ background: student.status === 'Active' ? '#05966955' : '#dc262655', borderRadius: 6, padding: '2px 7px' }}>{student.status}</span>}
          </div>
        </div>
        {goTab && <button type="button" onClick={() => goTab('Student 360°')} style={{ ...chip(false), background: 'rgba(255,255,255,.1)', color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}>360° ↗</button>}
      </div>

      <div style={{ padding: mob ? 12 : 16, display: 'grid', gap: 12 }}>
        {/* Who is visiting */}
        {onPickVisitor && (
          <div>
            <div style={lbl}>Visitor is — tap to auto-fill name & phone</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {contacts.map(c => (
                <button type="button" key={c.rel} style={chip(pickedRelation === c.rel, C.teal)}
                  onClick={() => onPickVisitor({ relation: c.rel, name: c.name || '', phone: digits(c.phone) })}>
                  {c.rel}{c.name ? ` · ${c.name}` : ''}{c.phone ? ` · ${digits(c.phone)}` : ''}
                </button>
              ))}
              {['Brother', 'Sister', 'Relative', 'Other'].map(r => (
                <button type="button" key={r} style={chip(pickedRelation === r, C.teal)} onClick={() => onPickVisitor({ relation: r })}>{r}</button>
              ))}
            </div>
          </div>
        )}

        {/* Live stats */}
        <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr 1fr' : 'repeat(4,1fr)', gap: 8 }}>
          <Stat label="Fee due" color={dueColor}
            value={duesBusy ? '…' : dues ? rupee(dues.totalDue) : '—'}
            sub={dues ? `${dues.monthsOverdue || 0} month(s) pending${dues.arrears ? ` · arrears ${rupee(dues.arrears)}` : ''}${dues.incomplete ? ' · partial data' : ''}` : (student.gcc_no ? '' : 'No GCC no.')} />
          <Stat label="Attendance · 30d" color={attColor} value={att == null ? '…' : att.pct == null ? '—' : `${att.pct}%`} sub={att?.days ? `${att.present}/${att.days} days · ${att.absent} absent` : 'No register data'} />
          <Stat label="Whereabouts" color={live.gp?.status === 'Exited' ? C.amber : C.emerald} value={live.gp?.status === 'Exited' ? 'Outside' : 'On campus'} sub={live.gp ? `Gate pass ${live.gp.status} · ${fmtDate(live.gp.exit_date)}` : 'No active gate pass'} />
          <Stat label="Hostel room" color={C.navyMid} value={room?.hostel_rooms?.room_no || '—'} sub={room?.hostel_rooms?.floor != null ? `Floor ${room.hostel_rooms.floor}` : (student.hostel_type || '')} />
        </div>

        {/* Alerts */}
        {(live.la.length > 0 || live.pi.length > 0 || live.co.length > 0 || (dues && dues.totalDue > 0)) && (
          <div style={{ display: 'grid', gap: 6 }}>
            {dues && dues.totalDue > 0 && <Flag color={C.red}>💰 Fee pending {rupee(dues.totalDue)} — good moment to remind the parent.</Flag>}
            {live.la.length > 0 && <Flag color={C.amber}>📝 {live.la.length} leave application(s) pending approval{goTab && <> · <a onClick={() => goTab('Leave Application')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>open</a></>}</Flag>}
            {live.pi.length > 0 && <Flag color={C.violet}>📦 {live.pi.length} parent item(s) not yet handed over: {live.pi.map(p => (p.item_names || [p.item_name]).filter(Boolean).join(', ')).join('; ')}</Flag>}
            {live.co.length > 0 && <Flag color={C.red}>⚠ {live.co.length} open complaint(s): {live.co.map(c => c.subject || c.category).join('; ')}</Flag>}
          </div>
        )}

        {/* Full record */}
        <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr 1fr' : 'repeat(4,1fr)', gap: '10px 14px', background: '#fff', border: `1px solid ${C.slate[200]}`, borderRadius: 12, padding: 12 }}>
          <KV k="Admission no." v={student.admission_no || student.adm_no} monoV />
          <KV k="Gender" v={student.gender} />
          <KV k="Date of birth" v={student.dob ? `${fmtDate(student.dob)}${age != null ? ` (${age} y)` : ''}` : ''} />
          <KV k="Admitted on" v={fmtDate(student.admission_date)} />
          <KV k="Father" v={student.father_name} />
          <KV k="Mother" v={student.mother_name} />
          <KV k="Phone" v={student.phone} monoV />
          <KV k="WhatsApp" v={student.whatsapp_no} monoV />
          <KV k="Emergency contact" v={student.emergency_contact} monoV />
          <KV k="Session" v={student.session} />
          <KV k="District" v={student.district} />
          <KV k="Blood group" v={student.blood_group} />
          <div style={{ gridColumn: '1 / -1' }}><KV k="Address" v={student.address} /></div>
        </div>

        {/* Past visitors */}
        <div>
          <div style={lbl}>Recent visitors for this student ({live.past.length})</div>
          {live.past.length === 0
            ? <div style={{ fontSize: 12, color: C.slate[400] }}>First recorded visit.</div>
            : <div style={{ display: 'grid', gap: 4 }}>
                {live.past.map(v => (
                  <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '6px 10px', background: '#fff', borderRadius: 8, border: `1px solid ${C.slate[100]}` }}>
                    <span><b>{v.visitor_name}</b>{v.visitor_relation ? ` (${v.visitor_relation})` : ''} · {v.purpose || '—'}</span>
                    <span style={{ color: C.slate[500], whiteSpace: 'nowrap' }}>{fmtDate(v.visit_date)}</span>
                  </div>
                ))}
              </div>}
        </div>
      </div>
    </div>
  )
}

// ═════════════════════════════════════════════════════════════════════════════
// 2. CourseInquiryPanel
// ═════════════════════════════════════════════════════════════════════════════
export const INQ_DEF = {
  child_name: '', contact_phone: '', alt_phone: '', child_gender: '', child_dob: '', current_class: '', current_school: '', address: '',
  course_interest: '', batch_interest: '', hostel_preference: 'Boarder', target_year: '',
  interest_level: 'Warm', counsellor: '', source: '', follow_up_date: '', documents_given: [], notes: '',
}
const CURRENT_CLASS_OPTIONS = ['Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Other']
const INTEREST_LEVELS = [{ v: 'Hot', c: C.red, d: 'Ready to join' }, { v: 'Warm', c: C.amber, d: 'Comparing / deciding' }, { v: 'Cold', c: C.sky, d: 'Just exploring' }]
const DOCS_GIVEN = ['Prospectus', 'Fee structure', 'Application form', 'Syllabus', 'Hostel rules', 'Campus tour done']
const COURSE_HINT = {
  Sainik: 'AISSEE · Sainik School Class VI',
  Navodaya: 'JNVST · Navodaya Class VI',
  Foundation: 'Foundation for Classes 3–5',
  'Combined Course': 'Sainik + Navodaya together',
}

const defaultTargetYear = () => { const d = new Date(); return String(d.getMonth() >= 5 ? d.getFullYear() + 1 : d.getFullYear()) }
const ageOn = (dob, iso) => {
  const b = new Date(dob), t = new Date(iso)
  if (isNaN(b) || isNaN(t)) return null
  let months = (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth())
  if (t.getDate() < b.getDate()) months--
  return { y: Math.floor(months / 12), m: months % 12 }
}

// Indicative only — official bands change every notification.
function eligibility(dob, targetYear, currentClass) {
  if (!dob || !targetYear) return []
  const a = ageOn(dob, `${targetYear}-03-31`)
  if (!a) return []
  const yrs = a.y + a.m / 12
  const cls = parseInt(String(currentClass).replace(/\D/g, '')) || null
  const out = []
  out.push({ course: 'Sainik', ok: yrs >= 10 && yrs < 12.999, text: `AISSEE Class VI: needs age 10–12 on 31 Mar ${targetYear} — child will be ${a.y}y ${a.m}m` })
  out.push({ course: 'Navodaya', ok: (cls ? cls === 5 || cls === 4 : true) && yrs >= 9 && yrs < 13.5, text: `JNVST Class VI: must be in Class V during ${Number(targetYear) - 1}-${String(targetYear).slice(2)}${cls ? ` (now ${currentClass})` : ''}, age band ≈ 9–13` })
  out.push({ course: 'Foundation', ok: cls ? cls >= 2 && cls <= 5 : yrs < 11, text: 'Foundation: Classes 3–5 building towards entrance' })
  return out
}

export function CourseInquiryPanel({ value, onChange, mob, visitorPhone, visitorName, students = [], enquiries = [] }) {
  const v = value
  const set = (k, val) => onChange({ ...v, [k]: val })
  const [rates, setRates] = useState(null)
  const [ratesBusy, setRatesBusy] = useState(false)
  const sessionYear = getSessionYear()
  const batches = v.course_interest ? (NEW_RECORD_BATCHES[v.course_interest] || []) : []

  useEffect(() => { if (!v.target_year) onChange({ ...v, target_year: defaultTargetYear() }) }, []) // eslint-disable-line

  useEffect(() => {
    if (!v.course_interest) { setRates(null); return }
    let alive = true
    setRatesBusy(true)
    getFeeRates(sessionYear, v.course_interest, v.batch_interest || batches[0] || '', v.hostel_preference || 'Day Scholar')
      .then(r => { if (alive) setRates(r) }).catch(() => alive && setRates(null)).finally(() => alive && setRatesBusy(false))
    return () => { alive = false }
  }, [v.course_interest, v.batch_interest, v.hostel_preference, sessionYear]) // eslint-disable-line

  const quote = useMemo(() => {
    if (!rates) return null
    const courseMonths = 12 - FLAT_FEE_MONTHS.length
    const admission = Number(rates.admissionFee || 0)
    const monthly = Number(rates.courseFee || 0)
    const flat = Number(rates.flatFee || 0)
    const annual = admission + monthly * courseMonths + flat * FLAT_FEE_MONTHS.length
    return { admission, monthly, flat, courseMonths, prospectus: PROSPECTUS_FEE, annual, atJoining: admission + monthly + PROSPECTUS_FEE }
  }, [rates])

  const elig = useMemo(() => eligibility(v.child_dob, v.target_year, v.current_class), [v.child_dob, v.target_year, v.current_class])

  const phone = digits(v.contact_phone) || digits(visitorPhone)   // the inquiry's own contact number, else the visitor's
  const siblings = useMemo(() => phone.length < 10 ? [] : students.filter(s => [s.phone, s.whatsapp_no, s.emergency_contact, s.father_phone, s.mother_phone].some(p => digits(p) === phone)), [students, phone])
  const earlier = useMemo(() => phone.length < 10 ? [] : enquiries.filter(e => digits(e.phone) === phone), [enquiries, phone])

  // Expose quote to the parent so it is stored with the enquiry
  useEffect(() => { if (quote && (v._quote?.annual !== quote.annual || v._quote?.monthly !== quote.monthly)) onChange({ ...v, _quote: quote }) }, [quote]) // eslint-disable-line

  const doc = () => ({ ...v, visitorName, phone, quote, sessionYear })

  return (
    <div style={{ gridColumn: '1 / -1', border: `1.5px solid ${C.gold}`, borderRadius: 16, background: `linear-gradient(180deg,${C.goldSoft},#fff 120px)`, padding: mob ? 12 : 16, fontFamily: font }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontFamily: serif, fontSize: 17, fontWeight: 700, color: C.navy }}>🎓 Course inquiry</div>
          <div style={{ fontSize: 11.5, color: C.slate[500] }}>Saved to Enquiry pipeline automatically, linked to this visit.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" disabled={!quote} onClick={() => printCourseQuote(doc())} style={{ ...chip(false), opacity: quote ? 1 : .5 }}>🖨 Quote</button>
          <button type="button" disabled={!quote || !phone} onClick={() => sendQuoteWhatsApp(doc())} style={{ ...chip(true, '#25d366'), opacity: quote && phone ? 1 : .5 }}>💬 WhatsApp</button>
        </div>
      </div>

      {(siblings.length > 0 || earlier.length > 0) && (
        <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
          {siblings.length > 0 && <Flag color={C.emerald}>👨‍👩‍👧 Existing GNSI family — {siblings.map(s => `${s.name}${s.gcc_no ? ` (GCC-${s.gcc_no})` : ''}`).join(', ')}. Mention sibling concession if applicable.</Flag>}
          {earlier.length > 0 && <Flag color={C.amber}>🔁 {earlier.length} earlier enquiry(ies) from this number — last {fmtDate(earlier[0].enquiry_date || earlier[0].created_at)}, {earlier[0].class_interest || earlier[0].course_interest || '—'}, status {earlier[0].status}.</Flag>}
        </div>
      )}

      {/* Contact */}
      <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr' : '1fr 1fr', gap: 10, marginBottom: 10 }}>
        <div><label style={lbl}>Contact no. *</label>
          <input style={inp} type="tel" inputMode="tel" maxLength={14} placeholder={digits(visitorPhone) ? `Same as visitor: ${visitorPhone}` : '10-digit mobile number'} value={v.contact_phone} onChange={e => set('contact_phone', e.target.value.replace(/[^\d+ ]/g, ''))} />
          {v.contact_phone && digits(v.contact_phone).length < 10 && <div style={{ fontSize: 11, color: C.red, marginTop: 3 }}>Enter a 10-digit number.</div>}
        </div>
        <div><label style={lbl}>WhatsApp / other no.</label>
          <input style={inp} type="tel" inputMode="tel" maxLength={14} placeholder="Optional" value={v.alt_phone} onChange={e => set('alt_phone', e.target.value.replace(/[^\d+ ]/g, ''))} />
        </div>
      </div>

      {/* Child */}
      <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr' : '1fr 1fr 1fr', gap: 10 }}>
        <div><label style={lbl}>Child's name *</label><input style={inp} value={v.child_name} onChange={e => set('child_name', e.target.value)} required /></div>
        <div><label style={lbl}>Gender</label>
          <div style={{ display: 'flex', gap: 6 }}>{['Boy', 'Girl'].map(g => <button type="button" key={g} style={chip(v.child_gender === g)} onClick={() => set('child_gender', g)}>{g}</button>)}</div>
        </div>
        <div><label style={lbl}>Date of birth</label><input type="date" style={inp} value={v.child_dob} onChange={e => set('child_dob', e.target.value)} /></div>
        <div><label style={lbl}>Studying now in</label>
          <select style={inp} value={v.current_class} onChange={e => set('current_class', e.target.value)}><option value="">Select…</option>{CURRENT_CLASS_OPTIONS.map(o => <option key={o}>{o}</option>)}</select>
        </div>
        <div><label style={lbl}>Current school</label><input style={inp} value={v.current_school} onChange={e => set('current_school', e.target.value)} /></div>
        <div><label style={lbl}>Target exam year</label><input style={inp} inputMode="numeric" value={v.target_year} onChange={e => set('target_year', e.target.value.replace(/\D/g, '').slice(0, 4))} /></div>
      </div>

      {elig.length > 0 && (
        <div style={{ marginTop: 10, display: 'grid', gap: 5 }}>
          {elig.map(e => <div key={e.course} style={{ fontSize: 12, color: e.ok ? C.emerald : C.red, fontWeight: 600 }}>{e.ok ? '✓' : '✗'} {e.text}</div>)}
          <div style={{ fontSize: 10.5, color: C.slate[400] }}>Indicative — confirm against the current official notification.</div>
        </div>
      )}

      {/* Course */}
      <div style={{ marginTop: 14 }}>
        <label style={lbl}>Course interested in *</label>
        <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr 1fr' : 'repeat(4,1fr)', gap: 8 }}>
          {COURSE_ORDER.map(c => {
            const on = v.course_interest === c
            const el = elig.find(e => e.course === c)
            return (
              <button type="button" key={c} onClick={() => onChange({ ...v, course_interest: c, batch_interest: '' })}
                style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 12, cursor: 'pointer', fontFamily: font, border: `1.5px solid ${on ? C.navy : C.slate[200]}`, background: on ? C.navy : '#fff', color: on ? '#fff' : C.slate[800] }}>
                <div style={{ fontWeight: 800, fontSize: 13 }}>{c} {el && <span style={{ color: el.ok ? '#34d399' : '#f87171' }}>{el.ok ? '●' : '○'}</span>}</div>
                <div style={{ fontSize: 10.5, opacity: .75, marginTop: 2 }}>{COURSE_HINT[c]}</div>
              </button>
            )
          })}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr' : '1fr 1fr', gap: 10, marginTop: 12 }}>
        <div><label style={lbl}>Batch</label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {batches.length === 0 && <span style={{ fontSize: 12, color: C.slate[400] }}>{v.course_interest ? 'No batches for this course' : 'Pick a course'}</span>}
            {batches.map(b => <button type="button" key={b} style={chip(v.batch_interest === b)} onClick={() => set('batch_interest', b)}>{b}</button>)}
          </div>
        </div>
        <div><label style={lbl}>Hostel preference</label>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {['Boarder', 'Day Boarder', 'Day Scholar'].map(h => <button type="button" key={h} style={chip(v.hostel_preference === h)} onClick={() => set('hostel_preference', h)}>{h}</button>)}
          </div>
        </div>
      </div>

      {/* Quote */}
      {v.course_interest && (
        <div style={{ marginTop: 14, background: '#fff', border: `1px solid ${C.slate[200]}`, borderRadius: 12, padding: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
            <div style={{ fontWeight: 800, color: C.navy, fontSize: 13 }}>Fee quote · session {sessionYear}</div>
            <div style={{ fontSize: 11, color: C.slate[500] }}>{v.course_interest}{v.batch_interest ? ` · ${v.batch_interest}` : ''} · {v.hostel_preference}</div>
          </div>
          {ratesBusy ? <div style={{ fontSize: 12, color: C.slate[400] }}>Fetching rates from Fee Setup…</div> : quote ? (
            <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr 1fr' : 'repeat(5,1fr)', gap: 8 }}>
              <Stat label="Admission" value={rupee(quote.admission)} color={C.navyMid} />
              <Stat label="Monthly course fee" value={rupee(quote.monthly)} sub={`× ${quote.courseMonths} months`} color={C.navyMid} />
              <Stat label="Flat fee" value={rupee(quote.flat)} sub={FLAT_FEE_MONTHS.join(', ')} color={C.navyMid} />
              <Stat label="At joining" value={rupee(quote.atJoining)} sub={`incl. prospectus ${rupee(quote.prospectus)}`} color={C.gold} />
              <Stat label="Full session est." value={rupee(quote.annual)} color={C.emerald} />
            </div>
          ) : <div style={{ fontSize: 12, color: C.red }}>Could not read fee rates.</div>}
        </div>
      )}

      {/* Lead */}
      <div style={{ marginTop: 14 }}>
        <label style={lbl}>Lead temperature</label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {INTEREST_LEVELS.map(l => <button type="button" key={l.v} style={chip(v.interest_level === l.v, l.c)} onClick={() => set('interest_level', l.v)}>{l.v} · {l.d}</button>)}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr' : '1fr 1fr 1fr', gap: 10, marginTop: 12 }}>
        <div><label style={lbl}>Counselled by</label><input style={inp} value={v.counsellor} onChange={e => set('counsellor', e.target.value)} /></div>
        <div><label style={lbl}>Heard about us</label>
          <select style={inp} value={v.source} onChange={e => set('source', e.target.value)}><option value="">Select…</option>{['Walk-in', 'Referral / Word of Mouth', 'Existing parent', 'Facebook / Instagram', 'Website', 'Google Search', 'Pamphlet / Poster', 'School Fair / Event', 'Other'].map(o => <option key={o}>{o}</option>)}</select>
        </div>
        <div><label style={lbl}>Next follow-up</label>
          <input type="date" style={inp} value={v.follow_up_date} min={todayISO()} onChange={e => set('follow_up_date', e.target.value)} />
          <div style={{ display: 'flex', gap: 4, marginTop: 5 }}>
            {[1, 3, 7].map(d => <button type="button" key={d} style={{ ...chip(false), padding: '3px 8px', fontSize: 11 }} onClick={() => set('follow_up_date', new Date(Date.now() + d * 86400000).toLocaleDateString('en-CA'))}>+{d}d</button>)}
          </div>
        </div>
      </div>
      <div style={{ marginTop: 12 }}>
        <label style={lbl}>Given / done at desk</label>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {DOCS_GIVEN.map(d => { const on = v.documents_given.includes(d); return <button type="button" key={d} style={chip(on, C.emerald)} onClick={() => set('documents_given', on ? v.documents_given.filter(x => x !== d) : [...v.documents_given, d])}>{on ? '✓ ' : ''}{d}</button> })}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: mob ? '1fr' : '1fr 1fr', gap: 10, marginTop: 12 }}>
        <div><label style={lbl}>Address / village</label><input style={inp} value={v.address} onChange={e => set('address', e.target.value)} /></div>
        <div><label style={lbl}>Parent's questions / notes</label><input style={inp} value={v.notes} onChange={e => set('notes', e.target.value)} /></div>
      </div>
    </div>
  )
}

// Build the reception_enquiries row from a visit + inquiry
export function enquiryFromVisit(visit, inq, visitId) {
  const q = inq._quote || {}
  return {
    student_name: inq.child_name || null,
    parent_name: visit.visitor_name || null,
    phone: (inq.contact_phone || '').trim() || visit.phone || null,
    alt_phone: (inq.alt_phone || '').trim() || null,
    class_interest: inq.batch_interest || inq.course_interest || null,
    source: inq.source || 'Walk-in',
    enquiry_date: visit.visit_date || todayISO(),
    follow_up_date: inq.follow_up_date || null,
    status: inq.interest_level === 'Cold' && !inq.follow_up_date ? 'New' : 'Follow Up',
    remarks: [inq.notes, inq.alt_phone?.trim() ? `Other no.: ${inq.alt_phone.trim()}` : '', inq.documents_given.length ? `Given: ${inq.documents_given.join(', ')}` : ''].filter(Boolean).join(' · ') || null,
    // advanced columns (dropped automatically if migration not run)
    visitor_id: visitId != null ? String(visitId) : null,
    course_interest: inq.course_interest || null,
    batch_interest: inq.batch_interest || null,
    hostel_preference: inq.hostel_preference || null,
    child_gender: inq.child_gender || null,
    child_dob: inq.child_dob || null,
    current_class: inq.current_class || null,
    current_school: inq.current_school || null,
    address: inq.address || null,
    target_year: inq.target_year || null,
    interest_level: inq.interest_level || null,
    counsellor: inq.counsellor || null,
    documents_given: inq.documents_given.length ? inq.documents_given.join(', ') : null,
    quoted_admission_fee: q.admission ?? null,
    quoted_monthly_fee: q.monthly ?? null,
    quoted_annual_total: q.annual ?? null,
  }
}

// ── Quote print / WhatsApp ───────────────────────────────────────────────────
export function printCourseQuote(d) {
  const q = d.quote || {}
  const rows = [
    ['Admission fee (one time)', q.admission],
    [`Course fee per month (× ${q.courseMonths} months)`, q.monthly],
    [`Flat fee per month (${FLAT_FEE_MONTHS.join(', ')})`, q.flat],
    ['Prospectus', q.prospectus],
  ]
  const inner = `${receiptHeader('Course Information & Fee Quote', 'FOR PARENT')}
    <div style="padding:14px 22px">
      ${infoGrid([
        [['Child', esc(d.child_name || '—')], ['Parent / visitor', esc(d.visitorName || '—')], ['Phone', esc(d.phone || '—')]],
        [['Course', esc(d.course_interest || '—')], ['Batch', esc(d.batch_interest || '—')], ['Hostel', esc(d.hostel_preference || '—')]],
        [['Studying in', esc(d.current_class || '—')], ['School', esc(d.current_school || '—')], ['Target exam', esc(d.target_year || '—')]],
      ])}
      <table style="width:100%;border-collapse:collapse;margin-top:14px;font-size:13px">
        <tr><th style="text-align:left;padding:8px;border-bottom:2px solid #0B1E3D">Fee head — session ${esc(d.sessionYear)}</th><th style="text-align:right;padding:8px;border-bottom:2px solid #0B1E3D">Amount</th></tr>
        ${rows.map(([k, v]) => `<tr><td style="padding:8px;border-bottom:1px solid #E2E8F0">${esc(k)}</td><td style="padding:8px;border-bottom:1px solid #E2E8F0;text-align:right">${rupee(v)}</td></tr>`).join('')}
        <tr><td style="padding:9px 8px;font-weight:800">Payable at joining</td><td style="padding:9px 8px;text-align:right;font-weight:800">${rupee(q.atJoining)}</td></tr>
        <tr style="background:#F6EFDC"><td style="padding:9px 8px;font-weight:800">Estimated full-session total</td><td style="padding:9px 8px;text-align:right;font-weight:800">${rupee(q.annual)}</td></tr>
      </table>
      <div style="margin-top:12px;font-size:11px;color:#64748B">Rates as configured in GNSI Fee Setup on ${fmtDate(new Date())}. Subject to change; concessions (sibling, merit) are decided at admission.</div>
    </div>`
  openReceiptWindow('Fee Quote', receiptDocument('Fee Quote', receiptSheet(inner)), { autoPrint: false })
}

export function sendQuoteWhatsApp(d) {
  const q = d.quote || {}
  const msg = [
    `Namaste ${d.visitorName || ''},`,
    '',
    `Thank you for visiting Guidance Navodaya & Sainik Institute (GNSI), Khangabok.`,
    `Course details for ${d.child_name || 'your child'}:`,
    `• Course: ${d.course_interest}${d.batch_interest ? ' – ' + d.batch_interest : ''} (${d.hostel_preference})`,
    `• Admission fee: ${rupee(q.admission)}`,
    `• Monthly course fee: ${rupee(q.monthly)}`,
    `• Flat fee (${FLAT_FEE_MONTHS.join('/')}): ${rupee(q.flat)}`,
    `• Payable at joining: ${rupee(q.atJoining)}`,
    `• Full session estimate: ${rupee(q.annual)}`,
    '',
    'Please call or reply here for any question. 🙏',
    'GNSI, Khangabok, Thoubal',
  ].join('\n')
  window.open(`https://wa.me/91${digits(d.phone)}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener')
}
