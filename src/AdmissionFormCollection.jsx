// AdmissionFormCollection.jsx — Admissions → Form Collection.
// Every admission / entrance form for a session, from the counter to the final seat:
//   1 Form taken (sold / given to a parent)  2 Form submitted back  3 Checked
//   4 Roll number  5 Admit card  6 Test day  7 Marks  8 Result  9 Admitted
// Steps 1-3 live here (table admission_forms). From step 4 the form becomes a candidate of the linked Entrance
// exam (entrance_candidates), so roll numbers, admit cards, attendance, marks, merit list and seat offers use the
// Entrance module exactly as before; this page reads them back to show where every form stands.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { isAdminRole } from './roles'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import { fetchAllPages } from './StudyMaterialBridge'
import { safeWrite, fmtDate, resultByCandidate, eligibility, applicationNo, nextApplicationSeq, nextRoll, hallTicketNo } from './entranceCore'
import { printAdmitCard } from './entranceAdmit'
import { openPrint } from './entrancePrint'
import { downloadCSV } from './exportUtils'
import { UPI_PAY } from './lib/upiPay'
import {
  FORM_SESSION, FORM_BATCH_LABEL, FORM_SALE, FORM_COURSES, FORM_STATUSES, FORM_STATUS_COLOR, PAY_MODES, STEPS,
  validateForm, filterForms, formCounts, exportRows, EXPORT_COLUMNS, nextFormNo, inSaleWindow,
  stageOf, stepCounts, candidateFromForm, today, onlineForms,
} from './lib/formCollection'

const NAVY = '#0E3266', NAVY2 = '#081F45', GOLD = '#C9950C', GOLD_LT = '#F2C14E', CREAM = '#FBF7EC', LINE = '#D9DEE8', SUB = '#4A5B73'
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')
const EXAM_KEY = 'gnsi_form_collection_exam'
const PENDING = <span style={{ background: '#FDE68A', color: '#713F12', padding: '1px 7px', borderRadius: 4, fontWeight: 700 }}>to be confirmed</span>
const btn = (kind = 'ghost') => ({
  padding: '7px 12px', borderRadius: 7, border: kind === 'ghost' ? `1px solid ${LINE}` : 0, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, fontSize: 12.5,
  background: kind === 'navy' ? NAVY : kind === 'gold' ? GOLD_LT : kind === 'green' ? '#15803D' : '#fff', color: kind === 'ghost' ? NAVY : kind === 'gold' ? NAVY2 : '#fff',
})
const box = { background: '#fff', border: `1px solid ${LINE}`, borderRadius: 10, padding: 16 }
const STAGE_LABEL = Object.fromEntries([...STEPS.map(s => [s.id, s.label]), ['cancelled', 'Cancelled']])
const STAGE_COLOR = { taken: '#A16207', submitted: '#1D4F91', verified: '#15803D', roll: '#0E7490', admit: '#6D28D9', appeared: '#9333EA', marks: '#B45309', result: '#0F766E', admitted: '#15803D', cancelled: '#8A94A6' }

const EMPTY = { form_no: '', student_name: '', course: '', current_class: '', school: '', phone: '', taken_on: '', received_on: '', fee_paid: '', pay_mode: '', receipt_no: '', status: 'Taken', remarks: '' }

// Any staff member may open this page and view it. Entering data (add, edit, roll numbers, export) is for admins and the
// staff named in admission_form_editors (Jemsh, Ranbir, Praveen) — the database decides, through
// admission_forms_can_write(), and its row rules refuse writes from anyone else. Deleting is for admins only.
export default function AdmissionFormCollection({ currentUser, onNavigate }) {
  const [canWrite, setCanWrite] = useState(false)
  const canDelete = canWrite && isAdminRole(currentUser?.role)
  const canExport = canWrite
  const [session, setSession] = useState(FORM_SESSION)
  const [forms, setForms] = useState(null)
  const [missingTable, setMissingTable] = useState(false)
  const [exams, setExams] = useState([])
  const [examId, setExamIdState] = useState(() => { try { return localStorage.getItem(EXAM_KEY) || '' } catch { return '' } })
  const [cands, setCands] = useState([])
  const [results, setResults] = useState([])
  const [f, setF] = useState({ q: '', course: 'All', status: 'All', stage: 'All', paid: 'All', from: '', to: '' })
  const [editing, setEditing] = useState(null)   // null | row (new rows have no id)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(null)
  const [tick, setTick] = useState(0)
  const reload = () => setTick(t => t + 1)
  const flash = (ok, text) => { setMsg({ ok, text }); setTimeout(() => setMsg(m => (m?.text === text ? null : m)), 5000) }
  const user = currentUser?.name || currentUser?.username || currentUser?.role || 'staff'
  const setExamId = id => { setExamIdState(id); try { localStorage.setItem(EXAM_KEY, id) } catch { /* private mode */ } }

  useEffect(() => {
    let live = true
    supabase.rpc('admission_forms_can_write').then(({ data, error }) => { if (live) setCanWrite(!error && data === true) })
    return () => { live = false }
  }, [])

  // Forms of the session, the entrance exams, and the candidates/results of every exam a form is linked to.
  useEffect(() => {
    let live = true
    ;(async () => {
      const [fr, ex] = await Promise.all([
        fetchAllPages(() => supabase.from('admission_forms').select('*').eq('session', session).order('id', { ascending: true })),
        supabase.from('entrance_exams').select('*').order('exam_date', { ascending: false }),
      ])
      if (!live) return
      if (fr.error) {
        setMissingTable(/admission_forms|does not exist|schema cache/i.test(fr.error.message || ''))
        if (!/admission_forms|does not exist|schema cache/i.test(fr.error.message || '')) flash(false, 'Could not load forms: ' + fr.error.message)
        setForms([])
      } else { setMissingTable(false); setForms(fr.data || []) }
      setExams(ex.data || [])
      const ids = [...new Set([examId, ...(fr.data || []).map(r => r.exam_id)].filter(Boolean).map(String))]
      if (!ids.length) { setCands([]); setResults([]); return }
      const [cd, rs] = await Promise.all([
        fetchAllPages(() => supabase.from('entrance_candidates').select('*').in('exam_id', ids).order('id', { ascending: true })),
        fetchAllPages(() => supabase.from('entrance_results').select('*').in('exam_id', ids).order('id', { ascending: true })),
      ])
      if (!live) return
      setCands(cd.data || []); setResults(rs.data || [])
    })()
    return () => { live = false }
  }, [session, examId, tick])

  const exam = useMemo(() => exams.find(e => String(e.id) === String(examId)) || null, [exams, examId])
  const candById = useMemo(() => Object.fromEntries(cands.map(c => [String(c.id), c])), [cands])
  const resMap = useMemo(() => resultByCandidate(results), [results])
  const linkOf = useCallback(r => {
    const c = r.candidate_id ? candById[String(r.candidate_id)] || null : null
    return { c, res: c ? resMap[c.id] || null : null }
  }, [candById, resMap])
  const stage = useCallback(r => { const { c, res } = linkOf(r); return stageOf(r, c, res) }, [linkOf])

  const paperRows = useMemo(() => forms || [], [forms])
  // Paper forms + online entrance applications for the chosen test (read-only rows).
  const rows = useMemo(() => [...paperRows, ...onlineForms(cands, exam, paperRows, session)], [paperRows, cands, exam, session])
  const onlineCount = rows.length - paperRows.length
  const list = useMemo(() => filterForms(rows, f, stage).sort((a, b) => (b.taken_on || '').localeCompare(a.taken_on || '') || String(b.form_no).localeCompare(String(a.form_no))), [rows, f, stage])
  const counts = useMemo(() => formCounts(rows), [rows])
  const steps = useMemo(() => stepCounts(rows.map(stage).filter(s => s !== 'cancelled')), [rows, stage])

  // ── writes ──────────────────────────────────────────────────────────────────
  const save = async input => {
    const v = validateForm({ ...input, session }, rows)
    if (!v.ok) return v.errors.join(' ')
    if (v.warnings.length && !window.confirm(v.warnings.join('\n') + '\n\nSave anyway?')) return 'Not saved.'
    setBusy('save')
    const payload = { ...v.row, updated_at: new Date().toISOString() }
    const q = input.id
      ? supabase.from('admission_forms').update(payload).eq('id', input.id)
      : supabase.from('admission_forms').insert({ ...payload, received_by: user })
    const { error } = await q
    setBusy('')
    if (error) return error.message
    setEditing(null); flash(true, `Form ${v.row.form_no} saved.`); reload()
    return ''
  }
  const patch = async (r, p, okText) => {
    const { error } = await supabase.from('admission_forms').update({ ...p, updated_at: new Date().toISOString() }).eq('id', r.id)
    if (error) flash(false, error.message); else { flash(true, okText); reload() }
  }
  const markSubmitted = r => patch(r, { status: 'Submitted', received_on: today() }, `${r.form_no}: filled form received today.`)
  const markVerified = r => patch(r, { status: 'Verified', received_on: r.received_on || today() }, `${r.form_no}: checked and complete.`)
  // Online applicant paid by GPay and sent the transaction ID: staff check it in the GPay history, then confirm.
  const confirmGpay = async r => {
    const c = candById[String(r.candidate_id)]
    if (!c || !exam) return
    const utr = String(c.fee_ref || '').slice(5)
    if (!window.confirm(`Confirm GPay payment for ${r.student_name} (${r.form_no})?\n\nTransaction ID: ${utr}\nAmount: ${inr(exam.application_fee)}\n\nCheck this ID in the GPay history of ${UPI_PAY.number} first.`)) return
    const { error } = await safeWrite('entrance_candidates', 'update', { fee_status: 'Paid', fee_paid_on: today(), verified: true }, { id: c.id })
    if (error) flash(false, error.message); else { flash(true, `${r.form_no}: GPay payment confirmed.`); reload() }
  }
  const remove = async r => {
    if (!window.confirm(`Delete form ${r.form_no} (${r.student_name})? This cannot be undone. Use “Cancelled” to keep a record instead.`)) return
    const { error } = await supabase.from('admission_forms').delete().eq('id', r.id)
    if (error) flash(false, error.message); else { flash(true, `Form ${r.form_no} deleted.`); reload() }
  }

  // Step 4: a checked form becomes a candidate of the linked entrance exam (roll number + application number).
  const giveRoll = async targets => {
    if (!exam) return flash(false, 'First choose the entrance test these forms are for (box at the top).')
    const todo = targets.filter(r => r.status === 'Verified' && !r.candidate_id)
    if (!todo.length) return flash(false, 'No checked forms are waiting for a roll number.')
    if (todo.length > 1 && !window.confirm(`Give roll numbers in “${exam.exam_name}” to ${todo.length} checked form(s)?`)) return
    setBusy('roll')
    const pool = [...cands]
    let done = 0
    try {
      for (const r of [...todo].sort((a, b) => String(a.form_no).localeCompare(String(b.form_no), undefined, { numeric: true }))) {
        const examFee = Math.max(0, Number(exam.application_fee) || 0)
        const payload = candidateFromForm(r, {
          exam, roll: nextRoll(pool, exam.id), applicationNo: applicationNo(exam, nextApplicationSeq(pool, exam.id)),
          feeSettled: examFee === 0 || Number(r.fee_paid) > 0,
        })
        if (examFee === 0) payload.fee_status = 'Waived'
        const res = await safeWrite('entrance_candidates', 'insert', payload)
        if (res.error) throw new Error(res.error.message)
        const cand = res.data?.[0]
        if (!cand) throw new Error('The entrance test did not return the new candidate.')
        pool.push(cand)
        const { error } = await supabase.from('admission_forms').update({ exam_id: String(exam.id), candidate_id: String(cand.id), updated_at: new Date().toISOString() }).eq('id', r.id)
        if (error) throw new Error(error.message)
        done++
      }
      flash(true, `${done} roll number${done === 1 ? '' : 's'} given in ${exam.exam_name}.`)
    } catch (e) { flash(false, `${done} done, then stopped: ${e.message}`) } finally { setBusy(''); reload() }
  }

  // Step 5: issue (if allowed) and print the admit card with the Entrance module's own card.
  const admitCard = async r => {
    const { c } = linkOf(r)
    const ex = exams.find(e => String(e.id) === String(r.exam_id))
    if (!c || !ex) return flash(false, 'This form has no roll number yet.')
    if (c.status === 'Registered') {
      const el = eligibility(c, ex)
      if (!el.ok) return flash(false, `Admit card not issued: ${el.reasons.join(', ')}. Fix this in Entrance → Applications.`)
      const { error } = await safeWrite('entrance_candidates', 'update', { status: 'Hall Ticket Issued' }, { id: c.id })
      if (error) return flash(false, error.message)
      reload()
    }
    printAdmitCard({ candidate: { ...c, status: c.status === 'Registered' ? 'Hall Ticket Issued' : c.status }, exam: ex, photo: '', signature: '' })
  }

  const printRegister = () => {
    const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))
    const body = `<h2 style="margin:0 0 4px">Form Collection Register · Session ${esc(session)}</h2>
      <div style="margin-bottom:10px;color:#555">Printed ${esc(fmtDate(today()))} · ${list.length} form(s) · ${esc([f.course, f.status].filter(x => x !== 'All').join(' · ') || 'all courses')}</div>
      <table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr>${['#', 'Form No', 'Student', 'Course', 'Class', 'Taken', 'Submitted', 'Fee', 'Status', 'Stage', 'Roll No'].map(h => `<th style="border:1px solid #999;padding:4px;background:#eee;text-align:left">${h}</th>`).join('')}</tr></thead>
      <tbody>${list.map((r, i) => { const { c } = linkOf(r); return `<tr>${[i + 1, r.form_no, r.student_name, r.course, r.current_class, fmtDate(r.taken_on), r.received_on ? fmtDate(r.received_on) : '—', r.fee_paid != null ? inr(r.fee_paid) : '—', r.status, STAGE_LABEL[stage(r)], c ? c.roll_number : '—'].map(v => `<td style="border:1px solid #bbb;padding:4px">${esc(v)}</td>`).join('')}</tr>` }).join('')}</tbody></table>`
    openPrint(`Form register ${session}`, body)
  }
  const doExport = () => downloadCSV(exportRows(list, r => {
    const { c, res } = linkOf(r)
    return { stage: STAGE_LABEL[stage(r)], application_no: c?.application_no, roll: c?.roll_number, marks: res?.total_marks, rank: res?.overall_rank, result: res?.result_status }
  }), `GNSI-forms-${session}-${today()}.csv`, EXPORT_COLUMNS)

  // ── render ──────────────────────────────────────────────────────────────────
  if (!forms) return <div style={box}>Loading forms…</div>
  if (missingTable) return (
    <div style={{ ...box, borderTop: `4px solid ${GOLD}` }}>
      <b style={{ color: NAVY }}>One-time database step needed.</b>
      <p style={{ fontSize: 13, color: SUB, lineHeight: 1.6 }}>Form Collection keeps its records in a new table. An admin must open the Supabase SQL editor and run the file <code>supabase/migrations/20270118_admission_form_collection.sql</code> once. Then reload this page.</p>
    </div>
  )
  const saleOpen = inSaleWindow(today())
  const sel = { padding: '7px 9px', border: `1px solid ${LINE}`, borderRadius: 7, fontSize: 12.5, fontFamily: 'inherit', background: '#fff', color: NAVY2 }
  const th = { textAlign: 'left', padding: '9px 8px', fontSize: 10.5, letterSpacing: '.06em', textTransform: 'uppercase', color: '#fff', background: NAVY, whiteSpace: 'nowrap' }
  const td = { padding: '8px', fontSize: 12.5, borderBottom: '1px solid #EEF1F6', verticalAlign: 'middle' }
  const waitingRoll = paperRows.filter(r => r.status === 'Verified' && !r.candidate_id).length

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {!canWrite && <div style={{ padding: '9px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, color: '#713F12', background: '#FEF3C7' }}>View only. Only Jemsh, Ranbir, Praveen and admins can enter or change forms here.</div>}
      {msg && <div style={{ padding: '9px 14px', borderRadius: 8, fontSize: 13, fontWeight: 600, color: msg.ok ? '#15803D' : '#B42318', background: msg.ok ? '#E8F7EE' : '#FEF3F2' }}>{msg.text}</div>}

      {/* Session + linked entrance test */}
      <div style={{ ...box, background: `linear-gradient(135deg, ${NAVY2}, ${NAVY})`, color: '#fff', border: 0, display: 'flex', gap: 18, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div style={{ minWidth: 260 }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.16em', color: GOLD_LT }}>FORM COLLECTION · {FORM_BATCH_LABEL.toUpperCase()}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <span style={{ fontSize: 22, fontWeight: 800 }}>Session</span>
            <select value={session} onChange={e => setSession(e.target.value)} style={{ ...sel, fontSize: 16, fontWeight: 800 }}>
              {[...new Set([FORM_SESSION, '2026-27', '2028-29', session])].sort().map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div style={{ fontSize: 12.5, lineHeight: 1.7, marginTop: 6, color: '#DCE3F0' }}>
            Form sale {fmtDate(FORM_SALE.from)} – {fmtDate(FORM_SALE.to)} · <b style={{ color: saleOpen ? '#86EFAC' : GOLD_LT }}>{saleOpen ? 'on now' : today() < FORM_SALE.from ? 'not started' : 'closed'}</b><br />
            Form fee: {exam && Number(exam.application_fee) > 0 ? <b>{inr(exam.application_fee)}</b> : PENDING} <span style={{ opacity: .8 }}>(online: GPay to {UPI_PAY.number}; paper: type the amount paid on each form)</span><br />
            Online forms (website “Apply online”): <b>{exam ? onlineCount : '—'}</b>{exam ? ' · shown below with the paper forms' : ' · choose the entrance test to see them'}
          </div>
        </div>
        <div style={{ minWidth: 260, flex: '0 1 420px' }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.16em', color: GOLD_LT }}>ENTRANCE TEST FOR THESE FORMS</div>
          <select value={examId} onChange={e => setExamId(e.target.value)} style={{ ...sel, width: '100%', marginTop: 6, fontWeight: 700 }}>
            <option value="">— choose the entrance test —</option>
            {exams.map(e => <option key={e.id} value={e.id}>{e.exam_name}</option>)}
          </select>
          <div style={{ fontSize: 12.5, lineHeight: 1.7, marginTop: 6, color: '#DCE3F0' }}>
            {exam ? <>Test date: {exam.exam_date ? <b>{fmtDate(exam.exam_date)}</b> : PENDING}{exam.exam_time ? ` · ${exam.exam_time}` : ''} · Venue: {exam.venue ? <b>{exam.venue}</b> : PENDING}<br />Change date, venue, rooms and paper in the Entrance module.</>
              : exams.length ? 'Choose the test to give roll numbers and admit cards.' : <>No entrance test is set up yet. Create one in the Entrance module (date and venue can stay {PENDING}).</>}
          </div>
          {onNavigate && <button type="button" style={{ ...btn('gold'), marginTop: 8 }} onClick={() => onNavigate('entrance')}>Open Entrance module →</button>}
        </div>
      </div>

      {/* The journey: every step with how many forms reached it */}
      <div style={{ ...box, padding: 12 }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.14em', color: GOLD, marginBottom: 8 }}>ALL STEPS · FORM TO ADMISSION</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(98px, 1fr))', gap: 6 }}>
          {steps.map((s, i) => (
            <button key={s.id} type="button" onClick={() => setF(x => ({ ...x, stage: x.stage === s.id ? 'All' : s.id }))} title={i >= 5 ? 'Done in the Entrance module (Exam Day, Evaluation, Results, Admission)' : 'Show forms at this step'}
              style={{ textAlign: 'left', border: `1px solid ${f.stage === s.id ? NAVY : LINE}`, background: f.stage === s.id ? CREAM : '#fff', borderRadius: 8, padding: '8px 9px', cursor: 'pointer', fontFamily: 'inherit' }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: STAGE_COLOR[s.id] }}>STEP {i + 1}</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: NAVY2, lineHeight: 1.2 }}>{s.n}</div>
              <div style={{ fontSize: 11.5, color: SUB, fontWeight: 600 }}>{s.label}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Counts per course */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
        <div style={{ ...box, background: CREAM, borderColor: '#EADFC2' }}>
          <div style={{ fontSize: 11, fontWeight: 800, color: GOLD, letterSpacing: '.1em' }}>ALL COURSES</div>
          <div style={{ fontSize: 13, color: NAVY2, marginTop: 4, lineHeight: 1.7 }}>
            Taken <b style={{ fontSize: 18 }}>{counts.taken}</b> · Submitted <b style={{ fontSize: 18 }}>{counts.submitted}</b><br />
            Not back yet <b>{counts.pending}</b> · Checked <b>{counts.verified}</b><br />
            Today: {counts.todayTaken} taken, {counts.todaySubmitted} submitted<br />
            Fee recorded <b>{inr(counts.fee)}</b>{counts.cancelled ? ` · ${counts.cancelled} cancelled` : ''}
          </div>
        </div>
        {counts.byCourse.map(c => (
          <button key={c.id} type="button" onClick={() => setF(x => ({ ...x, course: x.course === c.id ? 'All' : c.id }))} style={{ ...box, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', borderColor: f.course === c.id ? NAVY : LINE, borderTop: `4px solid ${f.course === c.id ? GOLD : NAVY}` }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: NAVY }}>{c.label}</div>
            <div style={{ fontSize: 12.5, color: SUB, marginTop: 4, lineHeight: 1.7 }}>
              Taken <b style={{ color: NAVY2 }}>{c.taken}</b> · Submitted <b style={{ color: NAVY2 }}>{c.submitted}</b><br />
              {c.seats ? <>Seats <b style={{ color: NAVY2 }}>{c.seats}</b> · {c.submitted >= c.seats ? `${(c.submitted / c.seats).toFixed(1)} forms per seat` : `${c.seats - c.submitted} more forms to fill seats`}</> : 'Seats not announced'}
            </div>
            {c.seats ? <div style={{ height: 5, background: '#EEF1F6', borderRadius: 4, marginTop: 6 }}><div style={{ width: `${Math.min(100, (c.submitted / c.seats) * 100)}%`, height: '100%', background: GOLD, borderRadius: 4 }} /></div> : null}
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div style={{ ...box, padding: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input placeholder="Search name, form no., school, phone…" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} style={{ ...sel, flex: '1 1 220px' }} />
        <select value={f.course} onChange={e => setF({ ...f, course: e.target.value })} style={sel}><option value="All">All courses</option>{FORM_COURSES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        <select value={f.status} onChange={e => setF({ ...f, status: e.target.value })} style={sel}><option value="All">All statuses</option>{FORM_STATUSES.map(s => <option key={s}>{s}</option>)}</select>
        <select value={f.stage} onChange={e => setF({ ...f, stage: e.target.value })} style={sel}><option value="All">All steps</option>{STEPS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}<option value="cancelled">Cancelled</option></select>
        <select value={f.paid} onChange={e => setF({ ...f, paid: e.target.value })} style={sel}><option value="All">Fee: all</option><option>Paid</option><option>Not paid</option></select>
        <label style={{ fontSize: 12, color: SUB }}>Taken from <input type="date" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} style={sel} /></label>
        <label style={{ fontSize: 12, color: SUB }}>to <input type="date" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} style={sel} /></label>
        <div style={{ flex: 1 }} />
        {canWrite && <button type="button" style={btn('navy')} onClick={() => setEditing({ ...EMPTY, form_no: nextFormNo(paperRows), taken_on: today() })}>＋ Form taken</button>}
        {canWrite && waitingRoll > 0 && <button type="button" disabled={!!busy} style={btn('green')} onClick={() => giveRoll(paperRows)}>{busy === 'roll' ? 'Giving…' : `Give roll numbers (${waitingRoll})`}</button>}
        {canExport && <button type="button" style={btn()} onClick={doExport} disabled={!list.length}>Export CSV</button>}
        <button type="button" style={btn()} onClick={printRegister} disabled={!list.length}>Print register</button>
      </div>

      {/* Forms */}
      <div style={{ ...box, padding: 0, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 980 }}>
          <thead><tr>{['Form No', 'Student', 'Course', 'Taken', 'Submitted', 'Fee', 'Status', 'Step', 'Roll / Result', ''].map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {!list.length && <tr><td colSpan={10} style={{ ...td, textAlign: 'center', color: SUB, padding: 28 }}>{rows.length ? 'No form matches these filters.' : 'No forms yet. Press “＋ Form taken” when a parent takes a form.'}</td></tr>}
            {list.map(r => {
              const { c, res } = linkOf(r), st = stage(r)
              return (
                <tr key={r.id} style={{ opacity: r.status === 'Cancelled' ? .55 : 1 }}>
                  <td style={{ ...td, fontWeight: 800, color: NAVY, whiteSpace: 'nowrap' }}>{r.form_no}{r.online && <div style={{ fontSize: 10, fontWeight: 800, color: '#0E7490', letterSpacing: '.06em' }}>ONLINE</div>}</td>
                  <td style={td}><b>{r.student_name}</b><div style={{ fontSize: 11, color: SUB }}>{[r.current_class, r.school].filter(Boolean).join(' · ')}</div></td>
                  <td style={td}>{r.course}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtDate(r.taken_on)}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{r.received_on ? fmtDate(r.received_on) : <span style={{ color: '#A16207' }}>not back</span>}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{r.fee_paid != null ? inr(r.fee_paid) : '—'}{r.pay_mode ? <div style={{ fontSize: 10.5, color: SUB }}>{r.pay_mode}{r.receipt_no ? ` · ${r.receipt_no}` : ''}</div> : null}</td>
                  <td style={td}><span style={{ color: FORM_STATUS_COLOR[r.status], fontWeight: 700 }}>● {r.status}</span>{r.remarks ? <div style={{ fontSize: 10.5, color: SUB, maxWidth: 160 }}>{r.remarks}</div> : null}</td>
                  <td style={td}><span style={{ background: STAGE_COLOR[st] + '18', color: STAGE_COLOR[st], padding: '2px 8px', borderRadius: 99, fontWeight: 700, fontSize: 11.5, whiteSpace: 'nowrap' }}>{STAGE_LABEL[st]}</span></td>
                  <td style={{ ...td, fontSize: 11.5, whiteSpace: 'nowrap' }}>{c ? <>Roll {c.roll_number} · {c.application_no}<br />{res?.total_marks != null ? `${res.total_marks} marks${res.overall_rank ? ` · rank ${res.overall_rank}` : ''} · ${res.result_status || 'Pending'}` : c.status === 'Absent' ? 'Absent' : hallTicketNo(c.exam_id, c.roll_number)}</> : '—'}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'flex', gap: 5, justifyContent: 'flex-end' }}>
                      {canWrite && !r.online && r.status === 'Taken' && <button type="button" style={btn('navy')} onClick={() => markSubmitted(r)}>Submitted</button>}
                      {canWrite && !r.online && ['Submitted', 'Incomplete'].includes(r.status) && <button type="button" style={btn('green')} onClick={() => markVerified(r)}>Checked ✓</button>}
                      {canWrite && !r.online && r.status === 'Verified' && !r.candidate_id && <button type="button" disabled={!!busy} style={btn('green')} onClick={() => giveRoll([r])}>Roll no.</button>}
                      {canWrite && r.online && r.upi_pending && <button type="button" style={btn('green')} onClick={() => confirmGpay(r)}>Confirm GPay</button>}
                      {c && (canWrite || c.status !== 'Registered') && <button type="button" style={btn('gold')} onClick={() => admitCard(r)}>Admit card</button>}
                      {canWrite && !r.online && <button type="button" style={btn()} onClick={() => setEditing({ ...EMPTY, ...r, fee_paid: r.fee_paid ?? '', received_on: r.received_on || '' })}>Edit</button>}
                      {canDelete && !r.online && !r.candidate_id && <button type="button" style={{ ...btn(), color: '#B42318' }} onClick={() => remove(r)} title="Delete">✕</button>}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 11.5, color: SUB }}>
        Steps 6 to 9 (test day attendance, marks, merit list and seat offers) are done in the Entrance module for the chosen test; this page shows the result against every form.
        Forms and phone numbers here are for staff only and are never shown on the public website.
      </div>

      {editing && <FormEditor row={editing} busy={busy === 'save'} onSave={save} onClose={() => setEditing(null)} />}
    </div>
  )
}

// Defined outside FormEditor so the inputs keep focus while typing.
const L = ({ t, children, wide }) => <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, fontWeight: 700, color: SUB, gridColumn: wide ? '1 / -1' : undefined }}>{t}{children}</label>

function FormEditor({ row, busy, onSave, onClose }) {
  const [v, setV] = useState(row)
  const [err, setErr] = useState('')
  const set = k => e => setV(x => ({ ...x, [k]: e.target.value }))
  const inp = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 7, fontSize: 13.5, fontFamily: 'inherit' }
  const submit = async e => { e.preventDefault(); setErr(''); const m = await onSave(v); if (m) setErr(m) }
  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(8,31,69,.55)', zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} style={{ fontFamily: "'Montserrat', 'Plus Jakarta Sans', system-ui, sans-serif", background: '#fff', borderRadius: 12, width: 'min(640px, 100%)', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,.35)' }}>
        <div style={{ background: NAVY, color: '#fff', padding: '14px 18px', borderRadius: '12px 12px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <b style={{ fontSize: 16 }}>{row.id ? `Edit form ${row.form_no}` : 'Form taken'}</b>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 0, color: '#fff', fontSize: 20, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ padding: 18, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
          <L t="Form number *"><input style={inp} value={v.form_no} onChange={set('form_no')} required /></L>
          <L t="Course *"><select style={inp} value={v.course} onChange={set('course')} required><option value="">— choose —</option>{FORM_COURSES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></L>
          <L t="Student name *" wide><input style={inp} value={v.student_name} onChange={set('student_name')} required /></L>
          <L t="Present class"><input style={inp} value={v.current_class} onChange={set('current_class')} placeholder="e.g. Class 5" /></L>
          <L t="Present school"><input style={inp} value={v.school} onChange={set('school')} /></L>
          <L t="Parent's phone (staff only)"><input style={inp} value={v.phone} onChange={set('phone')} inputMode="tel" /></L>
          <L t="Status"><select style={inp} value={v.status} onChange={set('status')}>{FORM_STATUSES.map(s => <option key={s}>{s}</option>)}</select></L>
          <L t="Date form taken *"><input type="date" style={inp} value={v.taken_on} onChange={set('taken_on')} required /></L>
          <L t="Date submitted back"><input type="date" style={inp} value={v.received_on} onChange={set('received_on')} /></L>
          <L t="Fee paid (₹) — leave empty if none"><input type="number" min="0" style={inp} value={v.fee_paid} onChange={set('fee_paid')} /></L>
          <L t="Paid by"><select style={inp} value={v.pay_mode || ''} onChange={set('pay_mode')}><option value="">—</option>{PAY_MODES.map(m => <option key={m}>{m}</option>)}</select></L>
          <L t="Receipt no."><input style={inp} value={v.receipt_no || ''} onChange={set('receipt_no')} /></L>
          <L t="Remarks" wide><textarea style={{ ...inp, minHeight: 58 }} value={v.remarks || ''} onChange={set('remarks')} placeholder="e.g. Aadhaar copy missing" /></L>
        </div>
        {err && <div style={{ margin: '0 18px 12px', padding: '8px 12px', background: '#FEF3F2', color: '#B42318', borderRadius: 7, fontSize: 13, fontWeight: 600 }}>{err}</div>}
        <div style={{ padding: '0 18px 18px', display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" style={btn()} onClick={onClose}>Close</button>
          <button type="submit" disabled={busy} style={btn('navy')}>{busy ? 'Saving…' : 'Save form'}</button>
        </div>
      </form>
    </div>,
    document.body
  )
}
