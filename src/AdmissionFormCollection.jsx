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
  FORM_GENDERS, FORM_CATEGORIES, HEARD_OPTIONS, FORM_DOCS, detailsForEdit, detailsDone, missingFields,
  paymentDone, FREE_MODE, isSubmitted,
  parseFormImport, IMPORT_TEMPLATE, receiptHtml, canReceipt, auditLines,
} from './lib/formCollection'
import { FORM_LINKS_KEY, LINK_FIELDS, resolveLinks, cleanLinks, getsStudyLinks, submittedMessage, reminderMessage, waUrl, canMessage, STUDY_COURSES, notBackMessage, canRemindNotBack } from './lib/formWhatsApp'

const NAVY = '#0E3266', NAVY2 = '#081F45', GOLD_LT = '#F2C14E', LINE = '#D9DEE8'
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')
const EXAM_KEY = 'gnsi_form_collection_exam', OOPT_KEY = 'gnsi_form_collection_oopt'
const PENDING = <span style={{ background: '#FDE68A', color: '#713F12', padding: '1px 7px', borderRadius: 4, fontWeight: 700 }}>to be confirmed</span>
const btn = (kind = 'ghost') => ({
  padding: '7px 12px', borderRadius: 7, border: kind === 'ghost' ? `1px solid ${LINE}` : 0, cursor: 'pointer', fontFamily: 'inherit', fontWeight: 700, fontSize: 12.5,
  background: kind === 'navy' ? NAVY : kind === 'gold' ? GOLD_LT : kind === 'green' ? '#15803D' : '#fff', color: kind === 'ghost' ? NAVY : kind === 'gold' ? NAVY2 : '#fff',
})
const STAGE_LABEL = Object.fromEntries([...STEPS.map(s => [s.id, s.label]), ['cancelled', 'Cancelled']])
const STAGE_COLOR = { taken: '#A16207', submitted: '#1D4F91', verified: '#15803D', roll: '#0E7490', admit: '#6D28D9', appeared: '#9333EA', marks: '#B45309', result: '#0F766E', admitted: '#15803D', cancelled: '#8A94A6' }

const EMPTY = { form_no: '', student_name: '', course: '', current_class: '', school: '', phone: '', taken_on: '', received_on: '', fee_paid: '', pay_mode: '', receipt_no: '', status: 'Taken', remarks: '', refund_amount: '', refund_on: '', refund_reason: '' }

// Any staff member may open this page and view it. Entering data (add, edit, roll numbers, export) is for admins and the
// staff named in admission_form_editors (Jemsh, Ranbir, Praveen) — the database decides, through
// admission_forms_can_write(), and its row rules refuse writes from anyone else. Deleting is for admins only
// (Admin, Administrator, Co-Admin): the page hides the button and the database checks admission_forms_is_true_admin().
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
  const [candsReady, setCandsReady] = useState(false)   // true once the candidates of the linked tests have loaded
  const [f, setF] = useState({ q: '', course: 'All', status: 'All', stage: 'All', paid: 'All', from: '', to: '' })
  const [editing, setEditing] = useState(null)   // null | row (new rows have no id)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(null)
  const [tick, setTick] = useState(0)
  const [more, setMore] = useState(false)   // the extra filters (status, fee, dates)
  // WhatsApp links (syllabus + study material) sent to Class 5 group parents; saved in system_settings.
  const [links, setLinks] = useState(() => resolveLinks(null))
  const [linksOpen, setLinksOpen] = useState(false)
  const [waPrompt, setWaPrompt] = useState(null)   // the form just marked submitted: offer the "form received" message
  const [reminders, setReminders] = useState([])    // admission_form_reminders: who was sent which WhatsApp, when
  const [importOpen, setImportOpen] = useState(false)
  // The setup and the overview fold away so the forms list sits right under the title (choice remembered on this device).
  const pref = (k, dflt) => { try { const v = localStorage.getItem(k); return v === null ? dflt : v === '1' } catch { return dflt } }
  const [setupOpen, setSetupOpenS] = useState(() => pref('gnsi_fc_setup', !(localStorage.getItem?.(EXAM_KEY) || localStorage.getItem?.(OOPT_KEY))))
  const [overviewOpen, setOverviewOpenS] = useState(() => pref('gnsi_fc_overview', false))
  const keep = (k, set) => v => { set(v); try { localStorage.setItem(k, v ? '1' : '0') } catch { /* private mode */ } }
  const setSetupOpen = keep('gnsi_fc_setup', setSetupOpenS), setOverviewOpen = keep('gnsi_fc_overview', setOverviewOpenS)
  const [remindOpen, setRemindOpen] = useState(false)
  const isMobile = useIsMobile()
  const reload = () => setTick(t => t + 1)
  const flash = (ok, text) => { setMsg({ ok, text }); setTimeout(() => setMsg(m => (m?.text === text ? null : m)), 5000) }
  const user = currentUser?.name || currentUser?.username || currentUser?.role || 'staff'
  const setExamId = id => { setExamIdState(id); try { localStorage.setItem(EXAM_KEY, id) } catch { /* private mode */ } }
  // Foundation forms go to the One-to-One Personal Test (OOPT); every other course to the Common Entrance Test.
  const [ooptId, setOoptIdState] = useState(() => { try { return localStorage.getItem(OOPT_KEY) || '' } catch { return '' } })
  const setOoptId = id => { setOoptIdState(id); try { localStorage.setItem(OOPT_KEY, id) } catch { /* private mode */ } }

  useEffect(() => {
    let live = true
    supabase.from('system_settings').select('value').eq('key', FORM_LINKS_KEY).maybeSingle()
      .then(({ data, error }) => { if (live && !error) setLinks(resolveLinks(data?.value ?? null)) })
    return () => { live = false }
  }, [])
  const saveLinks = async input => {
    const { links: next, errors } = cleanLinks(input)
    if (errors.length) return errors.join(' ')
    const { data, error } = await supabase.from('system_settings').upsert({ key: FORM_LINKS_KEY, value: JSON.stringify(next) }, { onConflict: 'key' }).select('key')
    if (error || !data?.length) return 'Not saved' + (error ? ': ' + error.message : '') + '. Ask an admin to save the links (System Settings rows are admin-only).'
    setLinks(resolveLinks(next)); setLinksOpen(false); flash(true, 'WhatsApp links saved.')
    return ''
  }
  // Open WhatsApp with the message for this form (kind = 'received' | 'reminder').
  const sendWa = (r, kind) => {
    const { c } = linkOf(r)
    const ex = testFor(r) || exams.find(e => String(e.id) === String(r.exam_id)) || null
    const text = kind === 'reminder' ? reminderMessage(r, { links, exam: ex, roll: c?.roll_number }) : submittedMessage(r, { links, exam: ex, session })
    const url = waUrl(r, text)
    if (!url) return flash(false, `${r.form_no}: no WhatsApp or mobile number on this form.`)
    window.open(url, '_blank', 'noopener')
    if (waPrompt && waPrompt.id === r.id) setWaPrompt(null)
    logReminder(r, kind)
  }
  // Remember that this parent was messaged (best effort: the message is already open in WhatsApp).
  const logReminder = async (r, kind) => {
    if (!r?.id || r.online || !canWrite) return
    const { error } = await supabase.from('admission_form_reminders').insert({ form_id: r.id, form_no: r.form_no, kind })
    if (!error) setReminders(a => [{ form_id: r.id, kind, sent_at: new Date().toISOString() }, ...a])
  }
  // The "form not back yet" WhatsApp message.
  const sendNotBack = r => {
    const url = waUrl(r, notBackMessage(r, { lastDate: FORM_SALE.to }))
    if (!url) return flash(false, `${r.form_no}: no WhatsApp or mobile number on this form.`)
    window.open(url, '_blank', 'noopener')
    logReminder(r, 'not_back')
  }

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
      supabase.from('admission_form_reminders').select('form_id, kind, sent_at').order('sent_at', { ascending: false }).limit(5000)
        .then(({ data, error }) => { if (live) setReminders(error ? [] : data || []) })
      const ids = [...new Set([examId, ooptId, ...(fr.data || []).map(r => r.exam_id)].filter(Boolean).map(String))]
      if (!ids.length) { setCands([]); setResults([]); setCandsReady(true); return }
      const [cd, rs] = await Promise.all([
        fetchAllPages(() => supabase.from('entrance_candidates').select('*').in('exam_id', ids).order('id', { ascending: true })),
        fetchAllPages(() => supabase.from('entrance_results').select('*').in('exam_id', ids).order('id', { ascending: true })),
      ])
      if (!live) return
      setCands(cd.data || []); setResults(rs.data || []); setCandsReady(!cd.error)
    })()
    return () => { live = false }
  }, [session, examId, ooptId, tick])

  const exam = useMemo(() => exams.find(e => String(e.id) === String(examId)) || null, [exams, examId])
  const oopt = useMemo(() => exams.find(e => String(e.id) === String(ooptId)) || null, [exams, ooptId])
  const testFor = r => (r.course === 'Foundation' ? oopt : exam)
  const candById = useMemo(() => Object.fromEntries(cands.map(c => [String(c.id), c])), [cands])
  const resMap = useMemo(() => resultByCandidate(results), [results])
  // A form keeps its roll number only while its entrance candidate still exists. If the candidate was removed in the
  // Entrance Exam tab, the form's old link is stale: it can get a new roll number again, and an admin can delete it.
  const hasRoll = r => !!r.candidate_id && (!candsReady || !!candById[String(r.candidate_id)])
  const linkOf = useCallback(r => {
    const c = r.candidate_id ? candById[String(r.candidate_id)] || null : null
    return { c, res: c ? resMap[c.id] || null : null }
  }, [candById, resMap])
  const stage = useCallback(r => { const { c, res } = linkOf(r); return stageOf(r, c, res) }, [linkOf])

  const paperRows = useMemo(() => forms || [], [forms])
  // Paper forms + online entrance applications for the chosen test (read-only rows).
  const rows = useMemo(() => [...paperRows, ...onlineForms(cands, exam, paperRows, session), ...(oopt && oopt !== exam ? onlineForms(cands, oopt, paperRows, session) : [])], [paperRows, cands, exam, oopt, session])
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
    let { error } = await q
    // Columns from later SQL files (details, refund): until the file is run, save the basic form and say so.
    let noDetails = false, noRefund = false
    if (error && /details|refund_/i.test(error.message || '')) {
      const basic = { ...payload }
      if (/details/i.test(error.message)) { noDetails = true; delete basic.details }
      if (/refund_/i.test(error.message)) { noRefund = true; delete basic.refund_amount; delete basic.refund_on; delete basic.refund_reason }
      const r2 = input.id ? await supabase.from('admission_forms').update(basic).eq('id', input.id) : await supabase.from('admission_forms').insert({ ...basic, received_by: user })
      error = r2.error
    }
    setBusy('')
    if (error) return error.message
    setEditing(null); reload()
    const prev = input.id ? rows.find(x => x.id === input.id) : null
    if (isSubmitted(v.row) && v.row.status !== 'Verified' && (!prev || !isSubmitted(prev))) setWaPrompt({ ...v.row, id: input.id || null })
    if (noRefund) flash(false, `Form ${v.row.form_no} saved, but the refund was NOT saved: an admin must run supabase/migrations/20270129_admission_forms_safeguards.sql once.`)
    else if (noDetails) flash(false, `Form ${v.row.form_no} saved, but the full details were NOT saved: an admin must run supabase/migrations/20270119_admission_forms_details.sql once.`)
    else flash(true, `Form ${v.row.form_no} saved.`)
    return ''
  }
  const patch = async (r, p, okText) => {
    const { error } = await supabase.from('admission_forms').update({ ...p, updated_at: new Date().toISOString() }).eq('id', r.id)
    if (error) flash(false, error.message); else { flash(true, okText); reload() }
    return !error
  }
  // Filled form comes back: open it so the office types every detail from the paper (already typed → just mark it).
  // One-tap buttons save straight away only when every compulsory field is filled; otherwise the form opens to fill the gaps.
  const readyFor = (r, p) => validateForm({ ...r, ...p, session: r.session || session }, rows).ok
  const markSubmitted = r => readyFor(r, { status: 'Submitted', received_on: today() })
    ? patch(r, { status: 'Submitted', received_on: today() }, `${r.form_no}: filled form received today.`).then(ok => { if (ok) setWaPrompt({ ...r, status: 'Submitted', received_on: today() }) })
    : openForm({ ...r, status: 'Submitted', received_on: today() })
  const openForm = (r, readOnly = false) => setEditing({ ...EMPTY, ...r, fee_paid: r.fee_paid ?? '', received_on: r.received_on || '', readOnly })
  const markVerified = r => !readyFor(r, { status: 'Verified', received_on: r.received_on || today() }) ? openForm({ ...r, status: 'Verified', received_on: r.received_on || today() }) : patch(r, { status: 'Verified', received_on: r.received_on || today() }, `${r.form_no}: checked and complete.`)
  // Online applicant paid by GPay and sent the transaction ID: staff check it in the GPay history, then confirm.
  const confirmGpay = async r => {
    const c = candById[String(r.candidate_id)]
    const ex = exams.find(e => String(e.id) === String(r.exam_id))
    if (!c || !ex) return
    const utr = String(c.fee_ref || '').slice(5)
    if (!window.confirm(`Confirm GPay payment for ${r.student_name} (${r.form_no})?\n\nTransaction ID: ${utr}\nAmount: ${inr(ex.application_fee)}\n\nCheck this ID in the GPay history of ${UPI_PAY.number} first.`)) return
    const { error } = await safeWrite('entrance_candidates', 'update', { fee_status: 'Paid', fee_paid_on: today(), verified: true }, { id: c.id })
    if (error) flash(false, error.message); else { flash(true, `${r.form_no}: GPay payment confirmed.`); reload() }
  }
  const remove = async r => {
    if (!canDelete) { flash(false, 'Only an admin can delete a form.'); return }
    if (!window.confirm(`Delete form ${r.form_no} (${r.student_name})? This cannot be undone. Use “Cancelled” to keep a record instead.`)) return
    // .select() returns the deleted rows: the database's row rules refuse a non-admin silently (0 rows), so check the count.
    const { data, error } = await supabase.from('admission_forms').delete().eq('id', r.id).select('id')
    if (error) flash(false, error.message)
    else if (!data?.length) flash(false, `Form ${r.form_no} was not deleted: only an admin can delete a form.`)
    else { flash(true, `Form ${r.form_no} deleted.`); reload() }
  }

  // Step 4: a checked form becomes a candidate of the linked entrance exam (roll number + application number).
  const giveRoll = async targets => {
    const waiting = targets.filter(r => r.status === 'Verified' && !hasRoll(r))
    if (!waiting.length) return flash(false, 'No checked forms are waiting for a roll number.')
    const todo = waiting.filter(r => testFor(r))
    const noTest = waiting.length - todo.length
    if (!todo.length) return flash(false, waiting.some(r => r.course === 'Foundation') ? 'First choose the Foundation One-to-One Personal Test (box at the top).' : 'First choose the Common Entrance Test (box at the top).')
    if (todo.length > 1 && !window.confirm(`Give roll numbers to ${todo.length} checked form(s)?\n\nNavodaya, Sainik, RMS, Combined → ${exam?.exam_name || '—'}\nFoundation → ${oopt?.exam_name || '—'}`)) return
    setBusy('roll')
    const pool = [...cands]
    let done = 0
    try {
      for (const r of [...todo].sort((a, b) => String(a.form_no).localeCompare(String(b.form_no), undefined, { numeric: true }))) {
        const exam = testFor(r)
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
      flash(true, `${done} roll number${done === 1 ? '' : 's'} given.${noTest ? ` ${noTest} form(s) waiting: choose their test at the top.` : ''}`)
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

  const printReceipt = r => {
    if (!canReceipt(r)) return flash(false, `${r.form_no}: no payment recorded to print a receipt for.`)
    openPrint(`Receipt ${r.form_no}`, receiptHtml(r, { by: user }))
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
  const notBackList = paperRows.filter(canRemindNotBack)
  const anyRoll = list.some(r => linkOf(r).c)
  const waitingRoll = paperRows.filter(r => r.status === 'Verified' && !hasRoll(r)).length
  const filtersOn = ['course', 'status', 'stage', 'paid'].some(k => f[k] !== 'All') || f.from || f.to || f.q
  const setStage = id => setF(x => ({ ...x, stage: x.stage === id ? 'All' : id }))
  const newForm = () => setEditing({ ...EMPTY, form_no: nextFormNo(paperRows), taken_on: today() })
  const totalSeats = FORM_COURSES.reduce((n, c) => n + (c.seats || 0), 0)

  // The main next action of a row (one big button) + small extra actions.
  const rowActions = (r, c) => {
    const main = []
    if (canWrite && !r.online && r.status === 'Taken') main.push(<button key="s" type="button" className="fc-act navy" onClick={() => markSubmitted(r)}>✓ Submitted</button>)
    if (canWrite && !r.online && ['Submitted', 'Incomplete'].includes(r.status)) main.push(<button key="v" type="button" className="fc-act green" onClick={() => markVerified(r)}>✓ Checked</button>)
    if (canWrite && !r.online && r.status === 'Verified' && !hasRoll(r)) main.push(<button key="r" type="button" disabled={!!busy} className="fc-act green" onClick={() => giveRoll([r])}>Give roll no.</button>)
    if (canWrite && r.online && r.upi_pending) main.push(<button key="g" type="button" className="fc-act green" onClick={() => confirmGpay(r)}>Confirm GPay</button>)
    if (c && (canWrite || c.status !== 'Registered')) main.push(<button key="a" type="button" className="fc-act gold" onClick={() => admitCard(r)}>🎫 Admit card</button>)
    return (
      <div className="fc-acts">
        {main}
        {canWrite && !r.online && <button type="button" className="fc-ico" title="Edit" aria-label={`Edit ${r.form_no}`} onClick={() => openForm(r)}>✎</button>}
        {!canWrite && !r.online && <button type="button" className="fc-ico" title="Open" aria-label={`Open ${r.form_no}`} onClick={() => openForm(r, true)}>👁</button>}
        <RowMenu label={r.form_no} items={[
          canMessage(r, stage(r)) && { icon: '💬', text: 'WhatsApp: form received' + (getsStudyLinks(r) ? ' + study links' : ''), run: () => sendWa(r, 'received') },
          canMessage(r, stage(r)) && { icon: '⏰', text: 'WhatsApp: test reminder', run: () => sendWa(r, 'reminder') },
          canRemindNotBack(r) && { icon: '📨', text: 'WhatsApp: form not back yet', run: () => sendNotBack(r) },
          canReceipt(r) && { icon: '🧾', text: 'Print fee receipt', run: () => printReceipt(r) },
          canDelete && !r.online && !hasRoll(r) && { icon: '🗑', text: 'Delete form', danger: true, run: () => remove(r) },
        ].filter(Boolean)} />
      </div>
    )
  }
  const rollText = (c, res) => c ? <>Roll <b>{c.roll_number}</b> · {c.application_no}<div className="fc-sub">{res?.total_marks != null ? `${res.total_marks} marks${res.overall_rank ? ` · rank ${res.overall_rank}` : ''} · ${res.result_status || 'Pending'}` : c.status === 'Absent' ? 'Absent' : hallTicketNo(c.exam_id, c.roll_number)}</div></> : <span className="fc-faint">—</span>
  // "Details 7/10": how much of the paper form is typed in; tap to open the full form.
  const detBadge = r => {
    if (r.online) return null
    if (r.status === 'Taken' || r.status === 'Cancelled') { const { filled, of } = detailsDone(r); return filled > 2 ? <button type="button" className={'fc-det' + (filled === of ? ' full' : '')} onClick={() => openForm(r, !canWrite)} title="Open the full form">{filled === of ? '✓ Main details typed' : `Details ${filled}/${of}`}</button> : null }
    const miss = missingFields(r), full = !miss.length
    return <button type="button" className={'fc-det' + (full ? ' full' : '')} onClick={() => openForm(r, !canWrite)} title={full ? 'Open the full form' : 'Missing: ' + miss.join(', ')}>{full ? '✓ All fields filled' : `${miss.length} field${miss.length > 1 ? 's' : ''} missing`}</button>
  }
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
            { label: 'Fee recorded', value: inr(counts.fee), sub: counts.cancelled ? `${counts.cancelled} cancelled${counts.refunded ? ` · ${inr(counts.refunded)} refunded` : ''}${counts.feeHeld ? ` · ${inr(counts.feeHeld)} held` : ''}` : 'paper forms' },
          ]}
        />

        {!canWrite && <div className="fc-note warn">👁 View only. Only Jemsh, Ranbir, Praveen and admins can enter or change forms here.</div>}
        {msg && <div className={'fc-note ' + (msg.ok ? 'ok' : 'bad')} role="status">{msg.ok ? '✓ ' : '⚠ '}{msg.text}</div>}
        {waPrompt && canMessage(waPrompt, 'submitted') && (
          <div className="fc-note ok fc-wa-prompt" role="status">
            <span>💬 {waPrompt.student_name} ({waPrompt.form_no}) form is back. Send the parent the “form received” message{getsStudyLinks(waPrompt) ? ' with the syllabus and study material links' : ''}?</span>
            <span style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="fc-act green" onClick={() => sendWa(waPrompt, 'received')}>Send on WhatsApp</button>
              <button type="button" className="fc-act" style={{ background: "#fff", color: NAVY, border: `1px solid ${LINE}` }} onClick={() => setWaPrompt(null)}>Not now</button>
            </span>
          </div>
        )}
        <button type="button" className="fc-fold" aria-expanded={setupOpen} onClick={() => setSetupOpen(!setupOpen)}>
          <span className="fc-fold-t">⚙ Tests &amp; WhatsApp setup</span>
          <span className="fc-fold-s">
            <span className={'fc-chip' + (exam ? ' ok' : ' warn')}>{exam ? '✓ Common test: ' + exam.exam_name : 'Common test not chosen'}</span>
            <span className={'fc-chip' + (oopt ? ' ok' : ' warn')}>{oopt ? '✓ Foundation: ' + oopt.exam_name : 'Foundation test not chosen'}</span>
          </span>
          <span className="fc-fold-a">{setupOpen ? 'Hide ▲' : 'Show ▼'}</span>
        </button>
        {setupOpen && <>
        <div className="fc-wa-links">
          <button type="button" className="fc-wa-links-h" onClick={() => setLinksOpen(o => !o)} aria-expanded={linksOpen}>
            <span>📎 WhatsApp links for {STUDY_COURSES.join(', ')} (Class 5 group)</span>
            <span className="fc-sub">{LINK_FIELDS.map(x => links[x.key] ? '✓ ' + x.label.split(' (')[0] : '✕ ' + x.label.split(' (')[0] + ' left out').join(' · ')} {linksOpen ? '▲' : '▼'}</span>
          </button>
          {linksOpen && <LinksEditor links={links} canEdit={canWrite} onSave={saveLinks} />}
        </div>

        {/* Linked tests: Common Entrance Test (Navodaya, Sainik, RMS, Combined) + Foundation OOPT */}
        {[
          { key: 'cet', icon: '🏆', title: 'Common Entrance Test', who: 'Navodaya 80 · Sainik 80 · RMS 20 = 180 seats (Combined sits it too)', id: examId, set: setExamId, ex: exam, fee: true },
          { key: 'oopt', icon: '🤝', title: 'Foundation · One-to-One Personal Test', who: 'Foundation 60 seats · no written test', id: ooptId, set: setOoptId, ex: oopt },
        ].map(t => (
          <div className="fc-link" key={t.key}>
            <div className="fc-link-ico">{t.icon}</div>
            <div className="fc-link-main">
              <div className="px-eyebrow">{t.title}</div>
              <div className="fc-sub" style={{ marginTop: 2 }}>{t.who}</div>
              <select className="px-input fc-link-sel" value={t.id} onChange={e => t.set(e.target.value)} aria-label={t.title}>
                <option value="">— choose the test in the Entrance Exam tab —</option>
                {exams.map(e => <option key={e.id} value={e.id}>{e.exam_name}</option>)}
              </select>
            </div>
            <div className="fc-link-facts">
              {t.ex ? <>
                <div><small>Date</small><b>{t.ex.exam_date ? fmtDate(t.ex.exam_date) : PENDING}{t.ex.exam_time ? ` · ${t.ex.exam_time}` : ''}</b></div>
                <div><small>Venue</small><b>{t.ex.venue || PENDING}</b></div>
                {t.fee && <div><small>Form fee</small><b>{Number(t.ex.application_fee) > 0 ? inr(t.ex.application_fee) : PENDING}</b><em>online: GPay {UPI_PAY.number}</em></div>}
              </> : <div className="fc-link-help">{exams.length ? 'Choose the test to give roll numbers and admit cards.' : <>No test yet. Create it in the Entrance Exam tab with “New exam” (date and venue can stay {PENDING}).</>}</div>}
            </div>
            {onNavigate && t.key === 'cet' && <button type="button" className="px-btn ghost" onClick={() => onNavigate('entrance')}>Open Entrance Exam →</button>}
          </div>
        ))}
        </>}
        <button type="button" className="fc-fold" aria-expanded={overviewOpen} onClick={() => setOverviewOpen(!overviewOpen)}>
          <span className="fc-fold-t">📊 Overview</span>
          <span className="fc-fold-s"><span className="fc-chip">{counts.submitted} submitted</span><span className="fc-chip">{counts.verified} checked</span><span className="fc-chip">{steps[3]?.n || 0} roll numbers</span><span className="fc-chip">{steps[8]?.n || 0} admitted</span></span>
          <span className="fc-fold-a">{overviewOpen ? 'Hide ▲' : 'Show ▼'}</span>
        </button>
        {overviewOpen && <>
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
        </>}

        {/* Toolbar */}
        <div className="fc-tools">
          <div className="fc-search"><span>🔍</span><input placeholder="Search name, form no., school, phone…" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} aria-label="Search forms" /></div>
          <select className="px-input fc-f" value={f.course} onChange={e => setF({ ...f, course: e.target.value })} aria-label="Course"><option value="All">All courses</option>{FORM_COURSES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
          <select className="px-input fc-f" value={f.stage} onChange={e => setF({ ...f, stage: e.target.value })} aria-label="Step"><option value="All">All steps</option>{STEPS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}<option value="cancelled">Cancelled</option></select>
          <button type="button" className={'px-btn ghost' + (more ? ' on' : '')} onClick={() => setMore(m => !m)}>⚙ Filters</button>
          {filtersOn && <button type="button" className="fc-clear" onClick={() => setF({ q: '', course: 'All', status: 'All', stage: 'All', paid: 'All', from: '', to: '' })}>✕ Clear</button>}
          <div style={{ flex: 1 }} />
          {canWrite && waitingRoll > 0 && <button type="button" disabled={!!busy} className="px-btn fc-green" onClick={() => giveRoll(paperRows)}>{busy === 'roll' ? 'Giving…' : `Roll numbers (${waitingRoll})`}</button>}
          <RowMenu label="the list" trigger="⋯ More" items={[
            canWrite && { icon: '⬆', text: 'Import old paper forms (CSV / Excel)', run: () => setImportOpen(true) },
            canExport && list.length > 0 && { icon: '⬇', text: `Download ${list.length} form${list.length === 1 ? '' : 's'} as CSV`, run: doExport },
            list.length > 0 && { icon: '🖨', text: 'Print the register', run: printRegister },
          ].filter(Boolean)} />
          {canWrite && notBackList.length > 0 && <button type="button" className="px-btn ghost" onClick={() => setRemindOpen(true)}>⏰ Not back ({notBackList.length})</button>}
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
                    <div>{detBadge(r)}</div>
                    <div className="fc-card-facts">
                      <span>Taken <b>{fmtDate(r.taken_on)}</b></span>
                      <span>Back {r.received_on ? <b>{fmtDate(r.received_on)}</b> : <b className="fc-wait">not yet</b>}</span>
                      <span>Fee {paymentDone(r) ? <b>{r.pay_mode === FREE_MODE ? 'Free' : r.fee_paid != null ? inr(r.fee_paid) : '—'}</b> : <b className="fc-nopay">payment missing</b>}</span>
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
                <thead><tr>{['Form', 'Student', 'Course', 'Taken', 'Back', 'Fee', 'Step', ...(anyRoll ? ['Roll / result'] : []), ''].map((h, i) => <th key={h + i}>{h}</th>)}</tr></thead>
                <tbody>
                  {list.map(r => {
                    const { c, res } = linkOf(r), st = stage(r)
                    return (
                      <tr key={r.id} style={{ opacity: r.status === 'Cancelled' ? .55 : 1 }}>
                        <td><span className="fc-no">{r.form_no}</span>{r.online && <div className="fc-online">ONLINE</div>}</td>
                        <td><div className="fc-name sm">{r.student_name}</div><div className="fc-sub">{[r.current_class, r.school].filter(Boolean).join(' · ')}</div>{detBadge(r)}{r.remarks ? <div className="fc-sub">📝 {r.remarks}</div> : null}</td>
                        <td>{r.course}</td>
                        <td className="nw">{fmtDate(r.taken_on)}</td>
                        <td className="nw">{r.received_on ? fmtDate(r.received_on) : <span className="fc-wait">not yet</span>}</td>
                        <td className="nw">{!paymentDone(r) ? <span className="fc-nopay">Payment missing</span> : r.pay_mode === FREE_MODE ? 'Free' : r.fee_paid != null ? inr(r.fee_paid) : <span className="fc-faint">—</span>}{r.pay_mode ? <div className="fc-sub">{r.pay_mode}{r.receipt_no ? ` · ${r.receipt_no}` : ''}</div> : null}</td>
                        <td>{pill(st)}{['Incomplete', 'Cancelled'].includes(r.status) && st !== 'cancelled' ? <div className="fc-sub" style={{ color: FORM_STATUS_COLOR[r.status], fontWeight: 700 }}>● {r.status}</div> : null}</td>
                        {anyRoll && <td className="nw">{rollText(c, res)}</td>}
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

      {editing && <FormEditor row={editing} busy={busy === 'save'} onSave={save} onClose={() => setEditing(null)} canWrite={canWrite} />}
      {importOpen && <ImportDialog existing={rows} session={session} user={user} onClose={() => setImportOpen(false)} onDone={n => { setImportOpen(false); flash(true, `${n} form${n === 1 ? '' : 's'} imported.`); reload() }} />}
      {remindOpen && <RemindPanel forms={notBackList} reminders={reminders} onSend={sendNotBack} onClose={() => setRemindOpen(false)} lastDate={FORM_SALE.to} />}
    </div>
  )
}

// The syllabus / study material links used in the WhatsApp messages. Empty = that link is left out of messages.
function LinksEditor({ links, canEdit, onSave }) {
  const [v, setV] = useState(links)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async e => { e.preventDefault(); setBusy(true); const m = await onSave(v); setBusy(false); setErr(m) }
  return (
    <form className="fc-wa-links-b" onSubmit={submit}>
      <p className="fc-sub" style={{ margin: 0 }}>Sent with the 💬 “form received” and ⏰ reminder messages to parents of Navodaya, Sainik, RMS and Combined forms. Foundation messages have no links. Leave a box empty to leave that link out.</p>
      {LINK_FIELDS.map(x => (
        <label key={x.key}>{x.label}
          <input className="px-input" type="url" value={v[x.key] || ''} readOnly={!canEdit} placeholder="https://… (empty = left out)" onChange={e => setV({ ...v, [x.key]: e.target.value })} />
          {v[x.key] ? <a className="fc-sub" href={v[x.key]} target="_blank" rel="noopener noreferrer">Open link ↗</a> : null}
        </label>
      ))}
      {err && <div className="fc-note bad">⚠ {err}</div>}
      {canEdit && <div><button type="submit" className="fc-act navy" disabled={busy}>{busy ? 'Saving…' : 'Save links'}</button></div>}
    </form>
  )
}


// "⋯" menu with a plain-words list of the less common actions of a row. Drawn in the page body so a table never clips it.
function RowMenu({ items, label, trigger = null }) {
  const [pos, setPos] = useState(null)
  useEffect(() => {
    if (!pos) return
    const close = () => setPos(null)
    const key = e => { if (e.key === 'Escape') close() }
    window.addEventListener('scroll', close, true); window.addEventListener('resize', close); window.addEventListener('keydown', key)
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); window.removeEventListener('keydown', key) }
  }, [pos])
  if (!items.length) return null
  const open = e => {
    const r = e.currentTarget.getBoundingClientRect()
    const below = window.innerHeight - r.bottom > items.length * 42 + 20
    setPos({ right: Math.max(8, window.innerWidth - r.right), ...(below ? { top: r.bottom + 4 } : { bottom: window.innerHeight - r.top + 4 }) })
  }
  return (
    <>
      <button type="button" className={trigger ? 'px-btn ghost' : 'fc-ico'} title="More actions" aria-label={`More actions for ${label}`} aria-haspopup="menu" aria-expanded={!!pos} onClick={e => (pos ? setPos(null) : open(e))}>{trigger || '⋯'}</button>
      {pos && createPortal(
        <div className="fc fc-menu-bg" onClick={() => setPos(null)}>
          <div className="fc-menu" role="menu" style={{ position: 'fixed', ...pos }} onClick={e => e.stopPropagation()}>
            {items.map(it => <button key={it.text} type="button" role="menuitem" className={it.danger ? 'bad' : ''} onClick={() => { setPos(null); it.run() }}><span aria-hidden="true">{it.icon}</span>{it.text}</button>)}
          </div>
        </div>, document.body)}
    </>
  )
}

// ── Bulk import: paste or open a CSV / Excel-saved text file, check every row, then add the good ones ──────
function ImportDialog({ existing, session, user, onClose, onDone }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const res = useMemo(() => (text.trim() ? parseFormImport(text, existing, { session }) : null), [text, existing, session])
  const openFile = e => {
    const f = e.target.files?.[0]; if (!f) return
    if (f.size > 2 * 1024 * 1024) { setErr('That file is too big (2 MB limit). Split it into smaller files.'); return }
    const rd = new FileReader(); rd.onload = () => { setErr(''); setText(String(rd.result || '')) }; rd.readAsText(f)
  }
  const template = () => {
    const url = URL.createObjectURL(new Blob([IMPORT_TEMPLATE], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = 'form-import-template.csv'; a.click(); URL.revokeObjectURL(url)
  }
  const run = async () => {
    const good = res.rows.filter(r => r.ok).map(r => ({ ...r.row, received_by: user + ' (import)', updated_at: new Date().toISOString() }))
    if (!good.length) return
    if (!window.confirm(`Add ${good.length} form${good.length === 1 ? '' : 's'}${res.bad ? ` (${res.bad} row${res.bad === 1 ? '' : 's'} with problems will be left out)` : ''}?`)) return
    setBusy(true); setErr('')
    let done = 0
    try {
      for (let i = 0; i < good.length; i += 100) {
        let chunk = good.slice(i, i + 100)
        let { error } = await supabase.from('admission_forms').insert(chunk)
        if (error && /refund_|details/i.test(error.message || '')) {
          chunk = chunk.map(c => { const b = { ...c }; if (/refund_/i.test(error.message)) { delete b.refund_amount; delete b.refund_on; delete b.refund_reason } if (/details/i.test(error.message)) delete b.details; return b })
          ;({ error } = await supabase.from('admission_forms').insert(chunk))
        }
        if (error) throw new Error(error.message)
        done += chunk.length
      }
      onDone(done)
    } catch (e) { setErr(`${done} added, then stopped: ${e.message}`); if (done) setText(''); setBusy(false) }
  }
  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(8,20,45,.55)', backdropFilter: 'blur(4px)', zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <div onClick={e => e.stopPropagation()} style={{ fontFamily: PX.sans, background: '#fff', borderRadius: 20, width: 'min(900px, 100%)', maxHeight: '94vh', overflowY: 'auto', padding: 22, boxShadow: '0 30px 80px -20px rgba(8,20,45,.6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
          <div style={{ fontFamily: PX.serif, fontSize: 21, fontWeight: 600, color: PX.ink }}>⬆ Import paper forms</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ ...btn(), height: 38, width: 38, borderRadius: 12 }}>✕</button>
        </div>
        <p style={{ fontSize: 13, color: PX.sub, lineHeight: 1.6 }}>For forms already written in a register or Excel. First line = column names (Form No, Student Name, Course, Phone, Date Taken, Fee, Mode, Receipt No …). Every row is checked like a form typed by hand: it needs a name, a course and its payment. The long details list is not needed here: those forms show “N fields missing” until typed in. Dates may be 14/12/2026.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <label style={{ ...btn('navy'), display: 'inline-flex', alignItems: 'center' }}>Open CSV / text file<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" onChange={openFile} style={{ display: 'none' }} /></label>
          <button type="button" style={btn()} onClick={template}>⬇ Template</button>
        </div>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={6} aria-label="Forms to import" placeholder="…or paste the rows here (copy from Excel works)" style={{ width: '100%', boxSizing: 'border-box', padding: 12, borderRadius: 12, border: `1px solid ${PX.line2}`, fontFamily: 'monospace', fontSize: 12.5 }} />
        {res?.empty && <div style={{ color: PX.warn, fontSize: 13, marginTop: 8 }}>Only a header line was found: add one row per form below it.</div>}
        {res && !res.empty && (
          <>
            <div style={{ margin: '10px 0 6px', fontWeight: 700, fontSize: 13.5 }}>
              <span style={{ color: PX.ok }}>✓ {res.ok} ready</span>{res.bad ? <span style={{ color: PX.bad }}> · ✕ {res.bad} with problems (left out)</span> : null}
              {res.unknown.length ? <span style={{ color: PX.sub, fontWeight: 500 }}> · columns not used: {res.unknown.join(', ')}</span> : null}
            </div>
            <div style={{ overflowX: 'auto', border: `1px solid ${PX.line}`, borderRadius: 12, maxHeight: 280, overflowY: 'auto' }}>
              <table className="px-table" style={{ fontSize: 12.5 }}>
                <thead><tr>{['Line', 'Form', 'Student', 'Course', 'Status', 'Fee', 'Check'].map(h => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>{res.rows.map(r => (
                  <tr key={r.line} style={{ background: r.ok ? undefined : PX.badBg }}>
                    <td>{r.line}</td><td>{r.row.form_no}</td><td>{r.row.student_name}</td><td>{r.row.course}</td><td>{r.row.status}</td><td>{r.row.fee_paid ?? '—'}</td>
                    <td style={{ color: r.ok ? PX.ok : PX.bad, fontWeight: 600 }}>{r.ok ? '✓ ok' : r.errors.join(' ')}{r.ok && r.warnings.length ? <div style={{ color: PX.warn, fontWeight: 500 }}>{r.warnings.join(' ')}</div> : null}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {err && <div style={{ marginTop: 10, padding: '10px 14px', background: PX.badBg, color: PX.bad, borderRadius: 12, fontSize: 13, fontWeight: 600 }}>⚠ {err}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
          <button type="button" style={{ ...btn(), height: 44, padding: '0 20px', borderRadius: 12 }} onClick={onClose}>Close</button>
          <button type="button" disabled={busy || !res?.ok} style={{ ...btn('navy'), height: 44, padding: '0 24px', borderRadius: 12, opacity: busy || !res?.ok ? .6 : 1 }} onClick={run}>{busy ? 'Adding…' : `Add ${res?.ok || 0} form${res?.ok === 1 ? '' : 's'}`}</button>
        </div>
      </div>
    </div>, document.body)
}

// ── Parents who took a form and have not brought it back: one WhatsApp each, remembered ─────────────────────
function RemindPanel({ forms, reminders, onSend, onClose, lastDate }) {
  const [hideRecent, setHideRecent] = useState(true)
  const lastBy = useMemo(() => {
    const m = {}
    reminders.forEach(x => { if (x.kind === 'not_back' && (!m[x.form_id] || x.sent_at > m[x.form_id])) m[x.form_id] = x.sent_at })
    return m
  }, [reminders])
  const [now] = useState(() => Date.now())   // fixed when the panel opens
  const recent = id => lastBy[id] && now - new Date(lastBy[id]).getTime() < 2 * 86400000
  const list = [...forms].filter(r => !hideRecent || !recent(r.id)).sort((a, b) => String(a.taken_on).localeCompare(String(b.taken_on)) || String(a.form_no).localeCompare(String(b.form_no), undefined, { numeric: true }))
  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(8,20,45,.55)', backdropFilter: 'blur(4px)', zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <div onClick={e => e.stopPropagation()} style={{ fontFamily: PX.sans, background: '#fff', borderRadius: 20, width: 'min(680px, 100%)', maxHeight: '94vh', overflowY: 'auto', padding: 22, boxShadow: '0 30px 80px -20px rgba(8,20,45,.6)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
          <div style={{ fontFamily: PX.serif, fontSize: 21, fontWeight: 600, color: PX.ink }}>⏰ Form not back yet</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ ...btn(), height: 38, width: 38, borderRadius: 12 }}>✕</button>
        </div>
        <p style={{ fontSize: 13, color: PX.sub, lineHeight: 1.6 }}>{forms.length} parent{forms.length === 1 ? '' : 's'} took a form and has not returned it. Press Remind to open WhatsApp with the message (last date {fmtDate(lastDate)}); each reminder is written down so nobody is messaged twice by mistake.</p>
        <label style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}><input type="checkbox" checked={hideRecent} onChange={e => setHideRecent(e.target.checked)} /> Hide parents reminded in the last 2 days</label>
        {!list.length ? <div style={{ padding: 20, textAlign: 'center', color: PX.sub }}>Nobody to remind right now.</div> : list.map(r => (
          <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 0', borderTop: `1px solid ${PX.line}` }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 14 }}>{r.student_name} <span style={{ color: PX.faint, fontWeight: 600, fontSize: 12 }}>{r.form_no} · {r.course}</span></div>
              <div className="fc-sub" style={{ fontSize: 12, color: PX.sub }}>Taken {fmtDate(r.taken_on)}{lastBy[r.id] ? ` · last reminded ${fmtDate(String(lastBy[r.id]).slice(0, 10))}` : ' · never reminded'}</div>
            </div>
            <button type="button" className="fc-act green" style={{ flexShrink: 0 }} onClick={() => onSend(r)}>{lastBy[r.id] ? 'Remind again' : '💬 Remind'}</button>
          </div>
        ))}
      </div>
    </div>, document.body)
}

// ── Scans / photos kept in the private admission-docs bucket ────────────────────────────────────────────────
function DocFiles({ files, formId, canEdit, onChange }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const upload = async e => {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    setErr('')
    if (!formId) return setErr('Save the form first, then attach the scans.')
    if (files.length >= 12) return setErr('Up to 12 files per form.')
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type)) return setErr('Only JPG, PNG, WebP or PDF files.')
    if (file.size > 5 * 1024 * 1024) return setErr('That file is over 5 MB.')
    setBusy(true)
    const safe = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-60)
    const path = `${formId}/${Date.now()}-${safe}`
    const { error } = await supabase.storage.from('admission-docs').upload(path, file, { contentType: file.type, upsert: false })
    setBusy(false)
    if (error) return setErr(/bucket/i.test(error.message) ? 'Not ready: an admin must run supabase/migrations/20270129_admission_forms_safeguards.sql once.' : error.message)
    onChange([...files, { path, name: file.name, at: today() }])
  }
  const view = async f => {
    const { data, error } = await supabase.storage.from('admission-docs').createSignedUrl(f.path, 300)
    if (error || !data?.signedUrl) return setErr(error?.message || 'Could not open the file.')
    window.open(data.signedUrl, '_blank', 'noopener')
  }
  const remove = async f => {
    if (!window.confirm(`Remove ${f.name}? The file is deleted.`)) return
    const { error } = await supabase.storage.from('admission-docs').remove([f.path])
    if (error) return setErr(error.message)
    onChange(files.filter(x => x.path !== f.path))
  }
  return (
    <div style={{ gridColumn: '1 / -1' }}>
      {files.map(f => (
        <div key={f.path} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', fontSize: 13 }}>
          <span>📄</span><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}{f.at ? <span style={{ color: PX.faint }}> · {f.at}</span> : null}</span>
          <button type="button" style={btn()} onClick={() => view(f)}>Open</button>
          {canEdit && <button type="button" style={{ ...btn(), color: PX.bad }} onClick={() => remove(f)}>Remove</button>}
        </div>
      ))}
      {!files.length && <div style={{ fontSize: 12.5, color: PX.faint }}>No files attached.</div>}
      {canEdit && <label style={{ ...btn('navy'), display: 'inline-flex', alignItems: 'center', marginTop: 8, opacity: busy ? .6 : 1 }}>{busy ? 'Uploading…' : '＋ Attach a scan / photo'}<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={upload} disabled={busy} style={{ display: 'none' }} /></label>}
      {err && <div style={{ marginTop: 8, color: PX.bad, fontSize: 12.5, fontWeight: 600 }}>⚠ {err}</div>}
    </div>
  )
}

// ── Who changed what on this form (written by the database, cannot be edited) ──────────────────────────────
function HistoryBox({ formId }) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    if (!open || rows) return
    let live = true
    supabase.from('admission_form_audit').select('*').eq('form_id', formId).order('at', { ascending: false }).limit(60)
      .then(({ data, error }) => { if (!live) return; if (error) setErr(/audit|does not exist|schema cache/i.test(error.message) ? 'History is not set up yet: an admin must run supabase/migrations/20270129_admission_forms_safeguards.sql once.' : error.message); else setRows(data || []) })
    return () => { live = false }
  }, [open, rows, formId])
  return (
    <div style={{ margin: '0 22px 12px', border: `1px solid ${PX.line}`, borderRadius: 12, background: PX.tint }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} style={{ all: 'unset', boxSizing: 'border-box', width: '100%', padding: '10px 14px', cursor: 'pointer', fontWeight: 700, fontSize: 13, color: NAVY }}>🕘 Edit history {open ? '▲' : '▼'}</button>
      {open && (
        <div style={{ padding: '0 14px 12px', fontSize: 12.5, maxHeight: 220, overflowY: 'auto' }}>
          {err ? <div style={{ color: PX.bad }}>{err}</div> : !rows ? <div style={{ color: PX.sub }}>Loading…</div> : !rows.length ? <div style={{ color: PX.sub }}>No changes recorded yet.</div> : rows.map(r => (
            <div key={r.id} style={{ padding: '6px 0', borderTop: `1px solid ${PX.line}` }}>
              <div style={{ color: PX.sub }}>{new Date(r.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })} · <b style={{ color: PX.ink }}>{r.actor || 'unknown'}</b></div>
              {auditLines(r).map((l, i) => <div key={i}>{l}</div>)}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const FC_CSS = `
.fc .fc-fold{all:unset;box-sizing:border-box;width:100%;display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:#fff;border:1px solid ${LINE};border-radius:14px;padding:11px 16px;margin-bottom:10px;cursor:pointer;box-shadow:0 8px 22px -20px rgba(19,42,79,.5)}
.fc .fc-fold:hover{border-color:${PX.goldLine};background:${PX.goldBg}}
.fc .fc-fold:focus-visible{outline:3px solid rgba(184,146,58,.45);outline-offset:2px}
.fc .fc-fold-t{font-weight:800;font-size:13.5px;color:${NAVY};white-space:nowrap}
.fc .fc-fold-s{display:flex;gap:6px;flex-wrap:wrap;flex:1 1 220px;min-width:0}
.fc .fc-fold-a{font-size:12px;font-weight:700;color:${PX.sub};white-space:nowrap;margin-left:auto}
.fc .fc-chip{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:700;background:${PX.tint};color:${PX.ink2};border:1px solid ${LINE};max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc .fc-chip.ok{background:${PX.okBg};color:${PX.ok};border-color:#bfe3cf}
.fc .fc-chip.warn{background:${PX.warnBg};color:${PX.warn};border-color:#f3dcae}
.fc-menu-bg{position:fixed;inset:0;z-index:450}
.fc-menu{font-family:${PX.sans};min-width:250px;background:#fff;border:1px solid ${LINE};border-radius:12px;padding:6px;box-shadow:0 18px 40px -12px rgba(8,20,45,.35);display:flex;flex-direction:column}
.fc-menu button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:8px;cursor:pointer;font-weight:600;font-size:13.5px;line-height:1.2;font-family:inherit;color:${NAVY};min-height:20px}
.fc-menu button:hover,.fc-menu button:focus-visible{background:${PX.goldBg}}
.fc-menu button.bad{color:${PX.bad}}
.fc-menu button.bad:hover{background:${PX.badBg}}
.fc .fc-no{white-space:nowrap}
.fc .fc-table th{white-space:nowrap}
.fc .fc-table td{vertical-align:middle}
.fc .fc-table .fc-acts{flex-wrap:nowrap}
.fc .fc-table tbody tr:hover{background:${PX.tint}}
.fc-todo{font-family:${PX.sans};margin:0;padding:10px 22px;font-size:12.5px;border-bottom:1px solid ${LINE};display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.fc-todo.ok{background:${PX.okBg};color:${PX.ok};font-weight:700}
.fc-todo.warn{background:${PX.warnBg};color:${PX.warn}}
.fc-todo b{margin-right:4px}
.fc-todo .fc-chip{display:inline-block;padding:3px 10px;border-radius:99px;font-size:11.5px;font-weight:700;border:1px solid #f3dcae;background:#fff;color:${PX.warn};max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc .fc-wa-prompt{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.fc .fc-ico.wa{color:#15803D}
.fc .fc-wa-links{background:#fff;border:1px solid ${LINE};border-radius:14px;margin-bottom:12px;overflow:hidden}
.fc .fc-wa-links-h{all:unset;box-sizing:border-box;width:100%;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 16px;cursor:pointer;font-weight:700;font-size:13px;color:${NAVY}}
.fc .fc-wa-links-b{display:flex;flex-direction:column;gap:10px;padding:0 16px 14px}
.fc .fc-wa-links-b label{display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700;color:${NAVY}}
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
.fc .fc-link{display:flex;align-items:center;gap:16px;flex-wrap:wrap;background:#fff;border:1px solid ${PX.goldLine};border-radius:18px;padding:14px 18px;margin-bottom:12px;box-shadow:0 12px 30px -24px rgba(19,42,79,.45);background-image:linear-gradient(90deg,${PX.goldBg},#fff 40%)}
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
.fc .fc-f{width:auto;max-width:148px;height:42px;padding:0 10px}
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
.fc .fc-nopay{color:${PX.bad};font-weight:800;font-size:12px}
.fc .fc-wait{color:${PX.warn};font-weight:700}
.fc .fc-det{margin-top:3px;display:inline-block;padding:0;border:0;background:none;color:${PX.warn};font:700 11.5px/1.3 ${PX.sans};cursor:pointer;text-decoration:underline dotted}
.fc .fc-det.full{color:${PX.ok};text-decoration:none}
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
const L = ({ t, children, wide, hint }) => (
  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700, color: PX.ink2, gridColumn: wide ? '1 / -1' : undefined, minWidth: 0 }}>
    {t}{children}{hint && <span style={{ fontSize: 11, fontWeight: 500, color: PX.faint }}>{hint}</span>}
  </label>
)
const Sec = ({ n, title, sub, children }) => (
  <section style={{ padding: '18px 22px 4px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
      <span style={{ width: 28, height: 28, borderRadius: 9, background: `linear-gradient(180deg, ${PX.navy2}, ${PX.navy})`, color: PX.goldLt, display: 'flex', alignItems: 'center', justifyContent: 'center', font: `800 13px/1 ${PX.sans}`, flexShrink: 0 }}>{n}</span>
      <div><div style={{ fontFamily: PX.serif, fontSize: 17, fontWeight: 600, color: PX.ink }}>{title}</div>{sub && <div style={{ fontSize: 11.5, color: PX.sub }}>{sub}</div>}</div>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>{children}</div>
  </section>
)
// Tap-to-choose buttons (one choice, or several when multi).
const Choice = ({ options, value, onChange, multi }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
    {options.map(o => {
      const on = multi ? (value || []).includes(o) : value === o
      return (
        <button key={o} type="button" aria-pressed={on} onClick={() => onChange(multi ? (on ? value.filter(x => x !== o) : [...(value || []), o]) : (on ? '' : o))}
          style={{ minHeight: 40, padding: '0 14px', borderRadius: 11, cursor: 'pointer', font: `700 13px/1 ${PX.sans}`, border: `1.5px solid ${on ? PX.navy : PX.line2}`,
            background: on ? `linear-gradient(180deg, ${PX.navy2}, ${PX.navy})` : '#fff', color: on ? '#fff' : PX.ink2 }}>{on ? '✓ ' : ''}{o}</button>
      )
    })}
  </div>
)

function FormEditor({ row, busy, onSave, onClose, canWrite = false }) {
  const ro = !!row.readOnly
  const [v, setV] = useState(() => ({ ...row, details: detailsForEdit(row.details) }))
  const [err, setErr] = useState('')
  const set = k => e => setV(x => ({ ...x, [k]: e.target.value }))
  const d = v.details
  const setD = (k, val) => setV(x => ({ ...x, details: { ...x.details, [k]: val } }))
  const inD = k => e => setD(k, e.target.value)
  const setRec = (i, k) => e => setV(x => ({ ...x, details: { ...x.details, records: x.details.records.map((r, j) => (j === i ? { ...r, [k]: e.target.value } : r)) } }))
  const inp = { width: '100%', boxSizing: 'border-box', padding: '11px 13px', minHeight: 44, border: `1px solid ${PX.line2}`, borderRadius: 12, fontSize: 15, fontFamily: 'inherit', background: PX.tint, color: PX.ink }
  const submit = async e => {
    e.preventDefault(); setErr('')
    // A masked Aadhaar ("•••• •••• 1234") that was not retyped keeps the saved last 4 digits.
    const det = { ...v.details }
    if (/•/.test(det.aadhaar || '')) { det.aadhaar = ''; det.aadhaar_last4 = row.details?.aadhaar_last4 || '' }
    const m = await onSave({ ...v, details: det }); if (m) setErr(m)
  }
  const done = detailsDone({ ...v, details: d })
  // What is still needed before this form can be saved (the same rules as Save), updated as you type.
  const todo = validateForm({ ...v, session: v.session || FORM_SESSION }, []).errors.flatMap(e => (/^Please fill: /.test(e) ? e.replace(/^Please fill: /, '').replace(/\.$/, '').split(', ') : [e]))
  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(8,20,45,.55)', backdropFilter: 'blur(4px)', zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} style={{ fontFamily: PX.sans, background: '#fff', borderRadius: 20, width: 'min(760px, 100%)', maxHeight: '94vh', overflowY: 'auto', boxShadow: '0 30px 80px -20px rgba(8,20,45,.6)' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 2, background: `radial-gradient(90% 140% at 100% 0%, rgba(184,146,58,.3), transparent 55%), linear-gradient(135deg, ${PX.navyDeep}, ${PX.navy})`, color: '#fff', padding: '18px 22px', borderRadius: '20px 20px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, borderBottom: `2px solid ${PX.gold}` }}>
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.16em', textTransform: 'uppercase', color: PX.goldLt }}>Entrance test application form · 2027-28</div>
            <div style={{ fontFamily: PX.serif, fontSize: 22, fontWeight: 600, marginTop: 2 }}>{row.id ? `Form ${row.form_no}` : 'Form taken'}{ro ? ' · view only' : ''}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,.7)', marginTop: 3 }}>Main details filled: {done.filled} of {done.of}{!ro && <> · <b style={{ color: todo.length ? PX.goldLt : '#86efac' }}>{todo.length ? `${todo.length} still needed` : 'ready to save'}</b></>}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.25)', color: '#fff', fontSize: 16, cursor: 'pointer', flexShrink: 0 }}>✕</button>
        </div>
        {!ro && (todo.length
          ? <div className="fc-todo warn" role="status"><b>Still needed to save ({todo.length}):</b>{todo.map(t => <span key={t} className="fc-chip warn" title={t}>{t}</span>)}</div>
          : <div className="fc-todo ok" role="status">✓ Everything needed is filled. Press Save form.</div>)}
        <fieldset disabled={ro} style={{ border: 0, margin: 0, padding: '0 0 10px', minWidth: 0 }}>
          <Sec n="1" title="Form & course" sub="Course ticked on page 1 of the form">
            <L t="Form number *"><input style={inp} value={v.form_no} onChange={set('form_no')} required /></L>
            <L t="Status"><select style={inp} value={v.status} onChange={set('status')}>{FORM_STATUSES.map(x => <option key={x}>{x}</option>)}</select></L>
            <L t="Entrance test for (course)" wide><Choice options={FORM_COURSES.map(c => c.id)} value={v.course} onChange={val => setV(x => ({ ...x, course: val }))} /></L>
            <L t="Date form taken *"><input type="date" style={inp} value={v.taken_on} onChange={set('taken_on')} required /></L>
            <L t={isSubmitted(v) ? "Date submitted back *" : "Date submitted back"} hint="Leave empty while the form is only taken"><input type="date" style={inp} value={v.received_on} onChange={set('received_on')} /></L>
          </Sec>
          <Sec n="₹" title="Payment collected *" sub="Compulsory: the form cannot be saved without it">
            <L t="Paid by" wide><Choice options={PAY_MODES} value={v.pay_mode || ''} onChange={val => setV(x => ({ ...x, pay_mode: val, ...(val === FREE_MODE ? { fee_paid: 0 } : {}) }))} /></L>
            {!(v.pay_mode === FREE_MODE) && <L t="Amount paid (₹) *"><input type="number" min="1" style={inp} value={v.fee_paid} onChange={set('fee_paid')} required={!ro} /></L>}
            {!(v.pay_mode === FREE_MODE) && <L t={v.pay_mode === 'UPI' ? 'UPI transaction ID (UTR) *' : 'Receipt No. *'}><input style={inp} value={v.receipt_no || ''} onChange={set('receipt_no')} required={!ro} /></L>}
            {v.pay_mode === FREE_MODE && <L t="Reason / receipt (optional)"><input style={inp} value={v.receipt_no || ''} onChange={set('receipt_no')} placeholder="e.g. staff ward" /></L>}
          </Sec>
          {(v.status === 'Cancelled' || Number(v.refund_amount) > 0) && (
            <Sec n="↩" title="Refund" sub="Only for a cancelled form. Leave empty if nothing is returned.">
              <L t="Refund amount (₹)"><input type="number" min="0" style={inp} value={v.refund_amount ?? ''} onChange={set('refund_amount')} /></L>
              <L t="Refund date"><input type="date" style={inp} value={v.refund_on || ''} onChange={set('refund_on')} /></L>
              <L t="Reason *" wide><input style={inp} value={v.refund_reason || ''} onChange={set('refund_reason')} placeholder="e.g. Student joined another institute" /></L>
            </Sec>
          )}
          <Sec n="2" title="Student details">
            <L t="Full name of student *" wide><input style={{ ...inp, textTransform: 'uppercase' }} value={v.student_name} onChange={set('student_name')} required /></L>
            <L t="Date of birth *"><input type="date" style={inp} value={d.dob || ''} max={today()} onChange={inD('dob')} /></L>
            <L t="Gender *"><Choice options={FORM_GENDERS} value={d.gender || ''} onChange={val => setD('gender', val)} /></L>
            <L t="Class now studying *"><input style={inp} value={v.current_class} onChange={set('current_class')} placeholder="e.g. Class 5" /></L>
            <L t="Present school *"><input style={inp} value={v.school} onChange={set('school')} /></L>
            <L t="Category *"><Choice options={FORM_CATEGORIES} value={d.category || ''} onChange={val => setD('category', val)} /></L>
            <L t="IDP student? *"><Choice options={['Yes', 'No']} value={d.idp || ''} onChange={val => setD('idp', val)} /></L>
            <L t="Aadhaar No. of student *" hint="Type all 12 digits. Only the last 4 are kept."><input style={inp} inputMode="numeric" maxLength={16} value={d.aadhaar || ''} onChange={inD('aadhaar')} /></L>
            <L t="Photo pasted on the form?"><Choice options={['Yes']} value={d.photo ? 'Yes' : ''} onChange={val => setD('photo', val === 'Yes')} /></L>
          </Sec>
          <Sec n="3" title="Parents / guardian" sub="Staff only, never shown on the website">
            <L t="Father's name *"><input style={inp} value={d.father_name || ''} onChange={inD('father_name')} /></L>
            <L t="Father's occupation"><input style={inp} value={d.father_job || ''} onChange={inD('father_job')} /></L>
            <L t="Mother's name *"><input style={inp} value={d.mother_name || ''} onChange={inD('mother_name')} /></L>
            <L t="Mother's occupation"><input style={inp} value={d.mother_job || ''} onChange={inD('mother_job')} /></L>
            <L t="Guardian (if not a parent)"><input style={inp} value={d.guardian_name || ''} onChange={inD('guardian_name')} /></L>
            <L t="Relation"><input style={inp} value={d.guardian_relation || ''} onChange={inD('guardian_relation')} /></L>
            <L t="Mobile No. *"><input style={inp} value={v.phone} onChange={set('phone')} inputMode="tel" /></L>
            <L t="WhatsApp No. *"><input style={inp} value={d.whatsapp || ''} onChange={inD('whatsapp')} inputMode="tel" /></L>
            <L t="Other mobile No."><input style={inp} value={d.mobile2 || ''} onChange={inD('mobile2')} inputMode="tel" /></L>
          </Sec>
          <Sec n="4" title="Address">
            <L t="House / locality / leikai"><input style={inp} value={d.addr_locality || ''} onChange={inD('addr_locality')} /></L>
            <L t="Village / town *" hint="Or fill House / locality"><input style={inp} value={d.addr_village || ''} onChange={inD('addr_village')} /></L>
            <L t="Post office"><input style={inp} value={d.addr_po || ''} onChange={inD('addr_po')} /></L>
            <L t="District *"><input style={inp} value={d.addr_district || ''} onChange={inD('addr_district')} list="fc-districts" /></L>
            <L t="PIN code"><input style={inp} value={d.addr_pin || ''} onChange={inD('addr_pin')} inputMode="numeric" maxLength={6} /></L>
            <datalist id="fc-districts">{['Thoubal', 'Kakching', 'Imphal East', 'Imphal West', 'Bishnupur', 'Churachandpur', 'Ukhrul', 'Senapati', 'Chandel', 'Tengnoupal', 'Kangpokpi', 'Jiribam', 'Kamjong', 'Noney', 'Pherzawl', 'Tamenglong'].map(x => <option key={x} value={x} />)}</datalist>
          </Sec>
          <Sec n="5" title="Academic record">
            {d.records.map((r, i) => (
              <div key={i} style={{ gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, padding: 12, borderRadius: 14, background: PX.tint, border: `1px solid ${PX.line}` }}>
                <L t={`Class (${i + 1})`}><input style={{ ...inp, background: '#fff' }} value={r.class} onChange={setRec(i, 'class')} placeholder={i ? 'e.g. Class 3' : 'e.g. Class 4'} /></L>
                <L t="Name of school"><input style={{ ...inp, background: '#fff' }} value={r.school} onChange={setRec(i, 'school')} /></L>
                <L t="Year"><input style={{ ...inp, background: '#fff' }} value={r.year} onChange={setRec(i, 'year')} inputMode="numeric" /></L>
                <L t="Marks / grade"><input style={{ ...inp, background: '#fff' }} value={r.marks} onChange={setRec(i, 'marks')} /></L>
              </div>
            ))}
          </Sec>
          <Sec n="6" title="How did you hear about GNSI?">
            <L t="Tick all that apply *" wide><Choice multi options={HEARD_OPTIONS} value={d.heard} onChange={val => setD('heard', val)} /></L>
          </Sec>
          <Sec n="7" title="Declaration & documents">
            <L t="Declaration signed by student and parent?"><Choice options={['Yes']} value={d.declaration ? 'Yes' : ''} onChange={val => setD('declaration', val === 'Yes')} /></L>
            <L t="Photocopies attached" wide><Choice multi options={FORM_DOCS} value={d.docs} onChange={val => setD('docs', val)} /></L>
          </Sec>
          <Sec n="📎" title="Scans / photos of attached papers" sub="Aadhaar copy, photo, IDP proof … (JPG, PNG or PDF, up to 5 MB each)">
            <DocFiles files={d.files || []} formId={row.id} canEdit={canWrite && !ro} onChange={files => setD('files', files)} />
          </Sec>
          <Sec n="8" title="For office use only">
            <L t={v.status === "Verified" ? "Verified by *" : "Verified by"}><input style={inp} value={d.verified_by || ''} onChange={inD('verified_by')} /></L>
            <L t="Remarks" wide hint="Roll No. and marks / rank fill in by themselves from the Entrance Exam tab."><textarea style={{ ...inp, minHeight: 58 }} value={v.remarks || ''} onChange={set('remarks')} placeholder="e.g. Aadhaar copy missing" /></L>
          </Sec>
        </fieldset>
        {row.id && <HistoryBox formId={row.id} />}
        {err && <div style={{ margin: '0 22px 12px', padding: '10px 14px', background: PX.badBg, color: PX.bad, borderRadius: 12, fontSize: 13, fontWeight: 600 }}>⚠ {err}</div>}
        <div style={{ padding: '14px 22px', display: 'flex', gap: 10, justifyContent: 'flex-end', borderTop: `1px solid ${PX.line}`, background: PX.tint, borderRadius: '0 0 20px 20px', position: 'sticky', bottom: 0, zIndex: 2 }}>
          <button type="button" style={{ ...btn(), height: 44, padding: '0 20px', borderRadius: 12 }} onClick={onClose}>Close</button>
          {!ro && <button type="submit" disabled={busy} style={{ ...btn('navy'), height: 44, padding: '0 24px', borderRadius: 12, background: `linear-gradient(180deg, ${PX.navy2}, ${PX.navy})`, boxShadow: '0 8px 18px -8px rgba(19,42,79,.8)' }}>{busy ? 'Saving…' : '✓ Save form'}</button>}
        </div>
      </form>
    </div>,
    document.body
  )
}
