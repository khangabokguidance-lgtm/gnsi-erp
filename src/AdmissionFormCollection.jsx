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
import { PX, PremiumStyles, PremiumHero, PremiumCard } from './premiumUI'
import { useIsMobile } from './entranceHooks'
import {
  FORM_SESSION, FORM_BATCH_LABEL, FORM_SALE, FORM_COURSES, FORM_STATUSES, FORM_STATUS_COLOR, PAY_MODES, STEPS,
  validateForm, filterForms, formCounts, exportRows, EXPORT_COLUMNS, nextFormNo, inSaleWindow,
  stageOf, stepCounts, candidateFromForm, today, onlineForms,
} from './lib/formCollection'

const NAVY = '#0E3266', NAVY2 = '#081F45', GOLD_LT = '#F2C14E', LINE = '#D9DEE8'
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')
const EXAM_KEY = 'gnsi_form_collection_exam'
const PENDING = <span style={{ background: '#FDE68A', color: '#713F12', padding: '1px 7px', borderRadius: 4, fontWeight: 700 }}>to be confirmed</span>
const btn = (kind = 'ghost') => ({
  padding: '7px 12px', borderRadius: 7, border: kind === 'ghost' ? `1px solid ${LINE}` : 0, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, fontSize: 12.5,
  background: kind === 'navy' ? NAVY : kind === 'gold' ? GOLD_LT : kind === 'green' ? '#15803D' : '#fff', color: kind === 'ghost' ? NAVY : kind === 'gold' ? NAVY2 : '#fff',
})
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
  const [more, setMore] = useState(false)   // the extra filters (status, fee, dates)
  const isMobile = useIsMobile()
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
  if (!forms) return <div className="px-root fc"><PremiumStyles /><style>{FC_CSS}</style><div className="px-wrap"><div className="fc-skel" /><div className="fc-skel short" /></div></div>
  if (missingTable) return (
    <div className="px-root fc"><PremiumStyles /><style>{FC_CSS}</style>
      <div className="px-wrap"><PremiumCard title="One-time database step needed">
        <p style={{ fontSize: 13.5, color: PX.sub, lineHeight: 1.6, margin: 0 }}>Form Collection keeps its records in a new table. An admin must open the Supabase SQL editor and run the file <code>supabase/migrations/20270118_admission_form_collection.sql</code> once. Then reload this page.</p>
      </PremiumCard></div>
    </div>
  )
  const saleOpen = inSaleWindow(today())
  const saleState = saleOpen ? 'Form sale on now' : today() < FORM_SALE.from ? 'Form sale not started' : 'Form sale closed'
  const waitingRoll = paperRows.filter(r => r.status === 'Verified' && !r.candidate_id).length
  const filtersOn = ['course', 'status', 'stage', 'paid'].some(k => f[k] !== 'All') || f.from || f.to || f.q
  const setStage = id => setF(x => ({ ...x, stage: x.stage === id ? 'All' : id }))
  const newForm = () => setEditing({ ...EMPTY, form_no: nextFormNo(paperRows), taken_on: today() })
  const totalSeats = FORM_COURSES.reduce((n, c) => n + (c.seats || 0), 0)

  // The main next action of a row (one big button) + small extra actions.
  const rowActions = (r, c) => {
    const main = []
    if (canWrite && !r.online && r.status === 'Taken') main.push(<button key="s" type="button" className="fc-act navy" onClick={() => markSubmitted(r)}>✓ Submitted</button>)
    if (canWrite && !r.online && ['Submitted', 'Incomplete'].includes(r.status)) main.push(<button key="v" type="button" className="fc-act green" onClick={() => markVerified(r)}>✓ Checked</button>)
    if (canWrite && !r.online && r.status === 'Verified' && !r.candidate_id) main.push(<button key="r" type="button" disabled={!!busy} className="fc-act green" onClick={() => giveRoll([r])}>Give roll no.</button>)
    if (canWrite && r.online && r.upi_pending) main.push(<button key="g" type="button" className="fc-act green" onClick={() => confirmGpay(r)}>Confirm GPay</button>)
    if (c && (canWrite || c.status !== 'Registered')) main.push(<button key="a" type="button" className="fc-act gold" onClick={() => admitCard(r)}>🎫 Admit card</button>)
    return (
      <div className="fc-acts">
        {main}
        {canWrite && !r.online && <button type="button" className="fc-ico" title="Edit" aria-label={`Edit ${r.form_no}`} onClick={() => setEditing({ ...EMPTY, ...r, fee_paid: r.fee_paid ?? '', received_on: r.received_on || '' })}>✎</button>}
        {canDelete && !r.online && !r.candidate_id && <button type="button" className="fc-ico bad" title="Delete" aria-label={`Delete ${r.form_no}`} onClick={() => remove(r)}>🗑</button>}
      </div>
    )
  }
  const rollText = (c, res) => c ? <>Roll <b>{c.roll_number}</b> · {c.application_no}<div className="fc-sub">{res?.total_marks != null ? `${res.total_marks} marks${res.overall_rank ? ` · rank ${res.overall_rank}` : ''} · ${res.result_status || 'Pending'}` : c.status === 'Absent' ? 'Absent' : hallTicketNo(c.exam_id, c.roll_number)}</div></> : <span className="fc-faint">—</span>
  const pill = st => <span className="fc-pill" style={{ background: STAGE_COLOR[st] + '16', color: STAGE_COLOR[st], borderColor: STAGE_COLOR[st] + '40' }}>{STAGE_LABEL[st]}</span>

  return (
    <div className="px-root fc">
      <PremiumStyles /><style>{FC_CSS}</style>
      <div className="px-wrap">
        <PremiumHero isMobile={isMobile}
          eyebrow={`Admissions · ${FORM_BATCH_LABEL}`}
          title={<>Form Collection <span style={{ color: PX.goldLt }}>{session}</span></>}
          subtitle={<>{fmtDate(FORM_SALE.from)} – {fmtDate(FORM_SALE.to)} · <span className={'fc-live' + (saleOpen ? ' on' : '')}>{saleState}</span></>}
          icon={<span style={{ fontSize: 24 }}>📝</span>}
          actions={<>
            <select className="fc-hsel" value={session} onChange={e => setSession(e.target.value)} aria-label="Session">
              {[...new Set([FORM_SESSION, '2026-27', '2028-29', session])].sort().map(s => <option key={s}>{s}</option>)}
            </select>
            {canWrite && <button type="button" className="px-hbtn gold" onClick={newForm}>＋ Form taken</button>}
          </>}
          stats={[
            { label: 'Forms taken', value: counts.taken, sub: `${counts.todayTaken} today`, onClick: () => setF(x => ({ ...x, status: 'All', stage: 'All' })), active: !filtersOn },
            { label: 'Submitted', value: counts.submitted, sub: `${counts.todaySubmitted} today`, onClick: () => setStage('submitted'), active: f.stage === 'submitted' },
            { label: 'Not back yet', value: counts.pending, sub: 'taken, not returned', tone: counts.pending ? '#fcd38d' : undefined, onClick: () => setStage('taken'), active: f.stage === 'taken' },
            { label: 'Checked', value: counts.verified, sub: 'complete forms', onClick: () => setStage('verified'), active: f.stage === 'verified' },
            { label: 'Online', value: exam ? onlineCount : '—', sub: exam ? 'from the website' : 'choose the test' },
            { label: 'Fee recorded', value: inr(counts.fee), sub: counts.cancelled ? `${counts.cancelled} cancelled` : 'paper forms' },
          ]}
        />

        {!canWrite && <div className="fc-note warn">👁 View only. Only Jemsh, Ranbir, Praveen and admins can enter or change forms here.</div>}
        {msg && <div className={'fc-note ' + (msg.ok ? 'ok' : 'bad')} role="status">{msg.ok ? '✓ ' : '⚠ '}{msg.text}</div>}

        {/* Linked entrance test */}
        <div className="fc-link">
          <div className="fc-link-ico">🏆</div>
          <div className="fc-link-main">
            <div className="px-eyebrow">Entrance test for these forms</div>
            <select className="px-input fc-link-sel" value={examId} onChange={e => setExamId(e.target.value)}>
              <option value="">— choose the entrance test —</option>
              {exams.map(e => <option key={e.id} value={e.id}>{e.exam_name}</option>)}
            </select>
          </div>
          <div className="fc-link-facts">
            {exam ? <>
              <div><small>Test date</small><b>{exam.exam_date ? fmtDate(exam.exam_date) : PENDING}{exam.exam_time ? ` · ${exam.exam_time}` : ''}</b></div>
              <div><small>Venue</small><b>{exam.venue || PENDING}</b></div>
              <div><small>Form fee</small><b>{Number(exam.application_fee) > 0 ? inr(exam.application_fee) : PENDING}</b><em>online: GPay {UPI_PAY.number}</em></div>
            </> : <div className="fc-link-help">{exams.length ? 'Choose the test to give roll numbers and admit cards.' : <>No entrance test yet. Create one in the Entrance Exam tab (date and venue can stay {PENDING}).</>}</div>}
          </div>
          {onNavigate && <button type="button" className="px-btn ghost" onClick={() => onNavigate('entrance')}>Open Entrance Exam →</button>}
        </div>

        {/* The journey: every step with how many forms reached it */}
        <div className="px-section"><span className="px-eyebrow">Step by step</span><span className="px-h2">From form to admission</span></div>
        <div className="fc-steps" role="list">
          {steps.map((s, i) => (
            <button key={s.id} type="button" role="listitem" className={'fc-step' + (f.stage === s.id ? ' on' : '') + (s.n ? ' has' : '')} onClick={() => setStage(s.id)}
              title={i >= 5 ? 'Done in the Entrance Exam tab (Exam Day, Evaluation, Results, Admission)' : 'Show forms at this step'} style={{ '--c': STAGE_COLOR[s.id] }}>
              <span className="fc-dot">{i + 1}</span>
              <b>{s.n}</b>
              <span className="fc-step-l">{s.label}</span>
            </button>
          ))}
        </div>

        {/* Courses */}
        <div className="px-section"><span className="px-eyebrow">Courses</span><span className="px-h2">Forms against seats</span>{totalSeats ? <span className="fc-faint" style={{ fontSize: 12.5 }}>{totalSeats} seats announced</span> : null}</div>
        <div className="fc-courses">
          {counts.byCourse.map(c => {
            const pct = c.seats ? Math.min(100, (c.submitted / c.seats) * 100) : 0
            return (
              <button key={c.id} type="button" className={'fc-course' + (f.course === c.id ? ' on' : '')} onClick={() => setF(x => ({ ...x, course: x.course === c.id ? 'All' : c.id }))}>
                <div className="fc-course-h"><b>{c.label}</b>{c.seats ? <span>{c.seats} seats</span> : <span className="muted">seats not announced</span>}</div>
                <div className="fc-course-n"><div><strong>{c.taken}</strong><small>taken</small></div><div><strong>{c.submitted}</strong><small>submitted</small></div></div>
                {c.seats ? <>
                  <div className="fc-bar"><i style={{ width: pct + '%' }} /></div>
                  <div className="fc-sub">{c.submitted >= c.seats ? `${(c.submitted / c.seats).toFixed(1)} forms per seat` : `${c.seats - c.submitted} more forms to fill seats`}</div>
                </> : <div className="fc-sub">Entrance test</div>}
              </button>
            )
          })}
        </div>

        {/* Toolbar */}
        <div className="fc-tools">
          <div className="fc-search"><span>🔍</span><input placeholder="Search name, form no., school, phone…" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} aria-label="Search forms" /></div>
          <select className="px-input fc-f" value={f.course} onChange={e => setF({ ...f, course: e.target.value })} aria-label="Course"><option value="All">All courses</option>{FORM_COURSES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
          <select className="px-input fc-f" value={f.stage} onChange={e => setF({ ...f, stage: e.target.value })} aria-label="Step"><option value="All">All steps</option>{STEPS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}<option value="cancelled">Cancelled</option></select>
          <button type="button" className={'px-btn ghost' + (more ? ' on' : '')} onClick={() => setMore(m => !m)}>⚙ More filters</button>
          {filtersOn && <button type="button" className="fc-clear" onClick={() => setF({ q: '', course: 'All', status: 'All', stage: 'All', paid: 'All', from: '', to: '' })}>✕ Clear</button>}
          <div style={{ flex: 1 }} />
          {canWrite && waitingRoll > 0 && <button type="button" disabled={!!busy} className="px-btn fc-green" onClick={() => giveRoll(paperRows)}>{busy === 'roll' ? 'Giving…' : `Give roll numbers (${waitingRoll})`}</button>}
          {canExport && <button type="button" className="px-btn ghost" onClick={doExport} disabled={!list.length}>⬇ CSV</button>}
          <button type="button" className="px-btn ghost" onClick={printRegister} disabled={!list.length}>🖨 Print</button>
          {more && (
            <div className="fc-more">
              <label>Status<select className="px-input" value={f.status} onChange={e => setF({ ...f, status: e.target.value })}><option value="All">All statuses</option>{FORM_STATUSES.map(x => <option key={x}>{x}</option>)}</select></label>
              <label>Fee<select className="px-input" value={f.paid} onChange={e => setF({ ...f, paid: e.target.value })}><option value="All">All</option><option>Paid</option><option>Not paid</option></select></label>
              <label>Taken from<input type="date" className="px-input" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></label>
              <label>to<input type="date" className="px-input" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></label>
            </div>
          )}
        </div>

        {/* Forms */}
        <div className="px-card">
          <div className="px-card-h"><div className="bar" /><div><div className="px-card-t">Forms</div><div className="px-card-s">{list.length} of {rows.length} shown · newest first</div></div></div>
          {!list.length ? (
            <div className="fc-empty">
              <div style={{ fontSize: 34 }}>🗂️</div>
              <b>{rows.length ? 'No form matches these filters.' : 'No forms yet.'}</b>
              <span>{rows.length ? 'Clear the filters to see every form.' : canWrite ? 'Press “＋ Form taken” when a parent takes a form.' : 'Forms appear here when the office records them.'}</span>
            </div>
          ) : isMobile ? (
            <div className="fc-cards">
              {list.map(r => {
                const { c, res } = linkOf(r), st = stage(r)
                return (
                  <div key={r.id} className="fc-card" style={{ opacity: r.status === 'Cancelled' ? .55 : 1 }}>
                    <div className="fc-card-top"><span className="fc-no">{r.form_no}{r.online && <em>ONLINE</em>}</span>{pill(st)}</div>
                    <div className="fc-name">{r.student_name}</div>
                    <div className="fc-sub">{[r.course, r.current_class, r.school].filter(Boolean).join(' · ')}</div>
                    <div className="fc-card-facts">
                      <span>Taken <b>{fmtDate(r.taken_on)}</b></span>
                      <span>Back {r.received_on ? <b>{fmtDate(r.received_on)}</b> : <b className="fc-wait">not yet</b>}</span>
                      <span>Fee <b>{r.fee_paid != null ? inr(r.fee_paid) : '—'}</b></span>
                      {c && <span>Roll <b>{c.roll_number}</b></span>}
                    </div>
                    {r.remarks ? <div className="fc-sub">📝 {r.remarks}</div> : null}
                    {rowActions(r, c)}
                    {res?.total_marks != null && <div className="fc-sub">{res.total_marks} marks{res.overall_rank ? ` · rank ${res.overall_rank}` : ''} · {res.result_status || 'Pending'}</div>}
                  </div>
                )
              })}
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="px-table fc-table">
                <thead><tr>{['Form', 'Student', 'Course', 'Taken', 'Back', 'Fee', 'Step', 'Roll / result', ''].map(h => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {list.map(r => {
                    const { c, res } = linkOf(r), st = stage(r)
                    return (
                      <tr key={r.id} style={{ opacity: r.status === 'Cancelled' ? .55 : 1 }}>
                        <td><span className="fc-no">{r.form_no}</span>{r.online && <div className="fc-online">ONLINE</div>}</td>
                        <td><div className="fc-name sm">{r.student_name}</div><div className="fc-sub">{[r.current_class, r.school].filter(Boolean).join(' · ')}</div>{r.remarks ? <div className="fc-sub">📝 {r.remarks}</div> : null}</td>
                        <td>{r.course}</td>
                        <td className="nw">{fmtDate(r.taken_on)}</td>
                        <td className="nw">{r.received_on ? fmtDate(r.received_on) : <span className="fc-wait">not yet</span>}</td>
                        <td className="nw">{r.fee_paid != null ? inr(r.fee_paid) : <span className="fc-faint">—</span>}{r.pay_mode ? <div className="fc-sub">{r.pay_mode}{r.receipt_no ? ` · ${r.receipt_no}` : ''}</div> : null}</td>
                        <td>{pill(st)}<div className="fc-sub" style={{ color: FORM_STATUS_COLOR[r.status] }}>● {r.status}</div></td>
                        <td className="nw">{rollText(c, res)}</td>
                        <td className="nw">{rowActions(r, c)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <p className="fc-foot">
          Steps 6 to 9 (test day, marks, merit list and seat offers) are done in the Entrance Exam tab; this page shows the result against every form.
          Forms and phone numbers here are for staff only and are never shown on the public website.
        </p>
      </div>

      {editing && <FormEditor row={editing} busy={busy === 'save'} onSave={save} onClose={() => setEditing(null)} />}
    </div>
  )
}

const FC_CSS = `
.fc .fc-skel{height:150px;border-radius:22px;background:linear-gradient(90deg,#ece7dc,#f6f2ea,#ece7dc);background-size:200% 100%;animation:fcsk 1.2s infinite;margin-bottom:14px}
.fc .fc-skel.short{height:90px;border-radius:18px}
@keyframes fcsk{to{background-position:-200% 0}}
.fc .fc-live{display:inline-block;padding:2px 9px;border-radius:99px;background:rgba(255,255,255,.12);color:#fff;font-weight:700}
.fc .fc-live.on{background:rgba(74,222,128,.18);color:#bbf7d0}
.fc .fc-live.on::before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:#4ade80;margin-right:6px;box-shadow:0 0 0 3px rgba(74,222,128,.25)}
.fc .fc-hsel{height:40px;padding:0 12px;border-radius:12px;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.1);color:#fff;font:700 14px/1 ${PX.sans};cursor:pointer}
.fc .fc-hsel option{color:${PX.ink}}
.fc .fc-note{padding:11px 16px;border-radius:14px;font-size:13.5px;font-weight:600;margin-bottom:14px;border:1px solid}
.fc .fc-note.warn{background:${PX.warnBg};color:${PX.warn};border-color:#f3dcae}
.fc .fc-note.ok{background:${PX.okBg};color:${PX.ok};border-color:#bfe3cf}
.fc .fc-note.bad{background:${PX.badBg};color:${PX.bad};border-color:#f5c2bd}
.fc .fc-link{display:flex;align-items:center;gap:16px;flex-wrap:wrap;background:#fff;border:1px solid ${PX.goldLine};border-radius:18px;padding:14px 18px;margin-bottom:22px;box-shadow:0 12px 30px -24px rgba(19,42,79,.45);background-image:linear-gradient(90deg,${PX.goldBg},#fff 40%)}
.fc .fc-link-ico{width:46px;height:46px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:22px;background:#fff;border:1px solid ${PX.goldLine};flex-shrink:0}
.fc .fc-link-main{flex:1 1 260px;min-width:0}
.fc .fc-link-sel{margin-top:6px;font-weight:700}
.fc .fc-link-facts{display:flex;gap:18px;flex-wrap:wrap;flex:2 1 360px}
.fc .fc-link-facts div{display:flex;flex-direction:column;gap:2px;min-width:0}
.fc .fc-link-facts small{font-size:10.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${PX.faint}}
.fc .fc-link-facts b{font-size:14px;color:${PX.ink}}
.fc .fc-link-facts em{font-style:normal;font-size:11px;color:${PX.sub}}
.fc .fc-link-help{font-size:13px;color:${PX.sub}}
.fc .fc-steps{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:0;background:#fff;border:1px solid ${PX.line};border-radius:18px;padding:16px 8px 12px;margin-bottom:22px;position:relative;box-shadow:0 12px 30px -26px rgba(19,42,79,.45)}
.fc .fc-step{position:relative;background:none;border:0;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:4px;padding:4px 2px 6px;border-radius:12px;font-family:inherit;color:${PX.ink};transition:background .12s}
.fc .fc-step:hover{background:${PX.tint}}
.fc .fc-step::before{content:'';position:absolute;top:19px;left:-50%;width:100%;height:2px;background:${PX.line};z-index:0}
.fc .fc-step:first-child::before{display:none}
.fc .fc-step.has::before{background:linear-gradient(90deg,${PX.goldLt},${PX.gold})}
.fc .fc-dot{position:relative;z-index:1;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:800 13px/1 ${PX.sans};background:#fff;border:2px solid ${PX.line2};color:${PX.faint}}
.fc .fc-step.has .fc-dot{background:var(--c);border-color:var(--c);color:#fff;box-shadow:0 6px 14px -6px var(--c)}
.fc .fc-step b{font-family:${PX.serif};font-size:22px;font-weight:600;line-height:1.1;font-variant-numeric:tabular-nums}
.fc .fc-step-l{font-size:11.5px;font-weight:600;color:${PX.sub};text-align:center;line-height:1.25}
.fc .fc-step.on{background:${PX.goldBg};box-shadow:inset 0 0 0 1.5px ${PX.gold}}
.fc .fc-courses{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:22px}
.fc .fc-course{text-align:left;background:#fff;border:1px solid ${PX.line};border-radius:18px;padding:15px 16px;cursor:pointer;font-family:inherit;color:${PX.ink};box-shadow:0 12px 30px -26px rgba(19,42,79,.45);transition:transform .12s,border-color .12s}
.fc .fc-course:hover{transform:translateY(-2px);border-color:${PX.goldLine}}
.fc .fc-course.on{border-color:${PX.gold};box-shadow:0 0 0 3px rgba(184,146,58,.18)}
.fc .fc-course-h{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.fc .fc-course-h b{font-size:14px}
.fc .fc-course-h span{font-size:11px;font-weight:700;color:${PX.gold};white-space:nowrap}
.fc .fc-course-h span.muted{color:${PX.faint};font-weight:600}
.fc .fc-course-n{display:flex;gap:22px;margin:10px 0 8px}
.fc .fc-course-n div{display:flex;flex-direction:column}
.fc .fc-course-n strong{font-family:${PX.serif};font-size:26px;font-weight:600;line-height:1;color:${PX.navy}}
.fc .fc-course-n small{font-size:11px;color:${PX.sub};margin-top:3px}
.fc .fc-bar{height:7px;border-radius:99px;background:#efeae0;overflow:hidden;margin-bottom:6px}
.fc .fc-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,${PX.goldLt},${PX.gold})}
.fc .fc-tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:#fff;border:1px solid ${PX.line};border-radius:16px;padding:10px;margin-bottom:14px;position:sticky;top:0;z-index:20;box-shadow:0 8px 24px -20px rgba(19,42,79,.5)}
.fc .fc-search{display:flex;align-items:center;gap:8px;flex:1 1 240px;min-width:0;height:42px;padding:0 13px;border:1px solid ${PX.line};border-radius:12px;background:${PX.tint}}
.fc .fc-search input{flex:1;min-width:0;border:0;background:none;font-size:14px;color:${PX.ink};outline:none}
.fc .fc-search:focus-within{border-color:${PX.gold};box-shadow:0 0 0 4px rgba(184,146,58,.16);background:#fff}
.fc .fc-f{width:auto;height:42px;padding:0 12px}
.fc .px-btn{height:42px}
.fc .px-btn.ghost.on{border-color:${PX.gold};background:${PX.goldBg}}
.fc .fc-green{background:linear-gradient(180deg,#16955f,${PX.ok})}
.fc .fc-clear{border:0;background:none;color:${PX.bad};font-weight:700;font-size:13px;cursor:pointer;padding:0 6px}
.fc .fc-more{flex:1 1 100%;display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;padding:8px 2px 2px;border-top:1px dashed ${PX.line}}
.fc .fc-more label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:700;color:${PX.sub}}
.fc .fc-table td{padding:13px 14px}
.fc .nw{white-space:nowrap}
.fc .fc-no{font:800 13px/1 ${PX.sans};color:${PX.navy};letter-spacing:.02em;display:inline-flex;align-items:center;gap:6px}
.fc .fc-no em,.fc .fc-online{font-style:normal;font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#0e7490;background:#e0f2f7;border-radius:6px;padding:2px 6px;display:inline-block;margin-top:4px}
.fc .fc-name{font-weight:800;font-size:16px;color:${PX.ink};margin-top:6px}
.fc .fc-name.sm{font-size:13.5px;margin:0}
.fc .fc-sub{font-size:11.5px;color:${PX.sub};margin-top:2px}
.fc .fc-faint{color:${PX.faint}}
.fc .fc-wait{color:${PX.warn};font-weight:700}
.fc .fc-pill{display:inline-block;padding:4px 10px;border-radius:99px;font-weight:700;font-size:11.5px;white-space:nowrap;border:1px solid}
.fc .fc-acts{display:flex;gap:6px;justify-content:flex-end;align-items:center;flex-wrap:wrap}
.fc .fc-act{height:36px;padding:0 14px;border-radius:10px;border:0;font:700 13px/1 ${PX.sans};cursor:pointer;color:#fff;white-space:nowrap;transition:transform .1s,filter .1s}
.fc .fc-act:hover{transform:translateY(-1px);filter:brightness(1.06)}
.fc .fc-act:disabled{opacity:.6;cursor:wait}
.fc .fc-act.navy{background:linear-gradient(180deg,${PX.navy2},${PX.navy});box-shadow:0 6px 14px -8px rgba(19,42,79,.8)}
.fc .fc-act.green{background:linear-gradient(180deg,#16955f,${PX.ok});box-shadow:0 6px 14px -8px rgba(15,122,76,.8)}
.fc .fc-act.gold{background:linear-gradient(180deg,#d4ae58,${PX.gold});color:#1a1406;box-shadow:0 6px 14px -8px rgba(184,146,58,.9)}
.fc .fc-ico{width:36px;height:36px;border-radius:10px;border:1px solid ${PX.line2};background:#fff;color:${PX.ink2};cursor:pointer;font-size:15px}
.fc .fc-ico:hover{border-color:${PX.gold};background:${PX.goldBg}}
.fc .fc-ico.bad:hover{border-color:#f5c2bd;background:${PX.badBg}}
.fc .fc-empty{display:flex;flex-direction:column;align-items:center;gap:6px;padding:40px 16px;text-align:center;color:${PX.sub};font-size:13px}
.fc .fc-empty b{color:${PX.ink};font-size:15px}
.fc .fc-cards{display:flex;flex-direction:column;gap:10px;padding:12px}
.fc .fc-card{border:1px solid ${PX.line};border-radius:16px;padding:14px;background:#fff;display:flex;flex-direction:column;gap:6px}
.fc .fc-card-top{display:flex;justify-content:space-between;align-items:center;gap:8px}
.fc .fc-card-facts{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:${PX.sub};margin:4px 0}
.fc .fc-card-facts b{color:${PX.ink}}
.fc .fc-card .fc-acts{justify-content:flex-start;margin-top:4px}
.fc .fc-card .fc-act{height:44px;flex:1 1 auto}
.fc .fc-card .fc-ico{width:44px;height:44px}
.fc .fc-foot{font-size:12px;color:${PX.faint};margin:14px 4px 0;line-height:1.6}
@media (max-width:900px){
  .fc .fc-steps{display:flex;overflow-x:auto;scroll-snap-type:x proximity;scrollbar-width:none;padding:14px 6px 10px}
  .fc .fc-steps::-webkit-scrollbar{display:none}
  .fc .fc-step{flex:0 0 92px;scroll-snap-align:start}
}
@media (max-width:640px){
  .fc .fc-link{padding:14px}
  .fc .fc-link .px-btn{flex:1 1 100%}
  .fc .fc-tools{top:0;border-radius:14px}
  .fc .fc-f{flex:1 1 calc(50% - 4px)}
  .fc .fc-tools .px-btn{flex:1 1 auto}
  .fc .fc-courses{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .fc .fc-course{padding:12px}
  .fc .fc-course-n{gap:14px}
  .fc .fc-course-n strong{font-size:22px}
}
`

// Defined outside FormEditor so the inputs keep focus while typing.
const L = ({ t, children, wide }) => <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700, color: PX.ink2, gridColumn: wide ? '1 / -1' : undefined }}>{t}{children}</label>

function FormEditor({ row, busy, onSave, onClose }) {
  const [v, setV] = useState(row)
  const [err, setErr] = useState('')
  const set = k => e => setV(x => ({ ...x, [k]: e.target.value }))
  const inp = { width: '100%', boxSizing: 'border-box', padding: '11px 13px', minHeight: 44, border: `1px solid ${PX.line2}`, borderRadius: 12, fontSize: 15, fontFamily: 'inherit', background: PX.tint, color: PX.ink }
  const submit = async e => { e.preventDefault(); setErr(''); const m = await onSave(v); if (m) setErr(m) }
  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(8,20,45,.55)', backdropFilter: 'blur(4px)', zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} style={{ fontFamily: PX.sans, background: '#fff', borderRadius: 20, width: 'min(660px, 100%)', maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 30px 80px -20px rgba(8,20,45,.6)' }}>
        <div style={{ background: `radial-gradient(90% 140% at 100% 0%, rgba(184,146,58,.3), transparent 55%), linear-gradient(135deg, ${PX.navyDeep}, ${PX.navy})`, color: '#fff', padding: '18px 22px', borderRadius: '20px 20px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: `2px solid ${PX.gold}` }}>
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.16em', textTransform: 'uppercase', color: PX.goldLt }}>{row.id ? 'Edit form' : 'New form'}</div>
            <div style={{ fontFamily: PX.serif, fontSize: 22, fontWeight: 600, marginTop: 2 }}>{row.id ? `Form ${row.form_no}` : 'Form taken'}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.25)', color: '#fff', fontSize: 16, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ padding: 22, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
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
        <div style={{ padding: '14px 22px', display: 'flex', gap: 10, justifyContent: 'flex-end', borderTop: `1px solid ${PX.line}`, background: PX.tint, borderRadius: '0 0 20px 20px', position: 'sticky', bottom: 0 }}>
          <button type="button" style={{ ...btn(), height: 44, padding: '0 20px', borderRadius: 12 }} onClick={onClose}>Close</button>
          <button type="submit" disabled={busy} style={{ ...btn('navy'), height: 44, padding: '0 24px', borderRadius: 12, background: `linear-gradient(180deg, ${PX.navy2}, ${PX.navy})`, boxShadow: '0 8px 18px -8px rgba(19,42,79,.8)' }}>{busy ? 'Saving…' : '✓ Save form'}</button>
        </div>
      </form>
    </div>,
    document.body
  )
}
