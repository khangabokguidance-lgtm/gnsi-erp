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
import { safeWrite, fmtDate, resultByCandidate, eligibility, applicationNo, nextApplicationSeq, nextRoll, hallTicketNo, PHOTO_BUCKET } from './entranceCore'
import { printAdmitCards, printWindow } from './entranceAdmit'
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
  paymentDone, FREE_MODE, isSubmitted, classOptions, fieldOptions, sortForms, SORTS,
} from './lib/formCollection'
import { FORM_LINKS_KEY, LINK_FIELDS, resolveLinks, cleanLinks, getsStudyLinks, submittedMessage, reminderMessage, notReturnedMessage, canFollowUp, admitCardMessage, canSendAdmit, waUrl, canMessage, STUDY_COURSES } from './lib/formWhatsApp'
import { findDuplicates, duplicatesFor, bulkPlan, skipSummary, admitPhotoPath, admitCardTargets, formPhotoPath, admitPrints, withPrint, examCountdown, testPulse, cleanExamEdit } from './lib/formCollectionPlus'
import { FollowUpPanel, DailyReport, ClassPanel, BulkBar, WaQueue, FormHistory, AdmitDesk, TestPulse } from './FormCollectionTools'
import { TOOLS_CSS, PULSE_CSS, isMissingTable } from './formCollectionToolsCss'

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

const NO_FILTERS = { q: '', course: 'All', cls: 'All', status: 'All', stage: 'All', paid: 'All', from: '', to: '', gender: 'All', category: 'All', school: 'All', district: 'All', payMode: 'All', source: 'All', details: 'All', dupes: 'All' }
const DATA_FILTERS = [['gender', 'Gender'], ['category', 'Category'], ['school', 'School'], ['district', 'District'], ['payMode', 'Paid by']]
const dayAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA') }
const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase()
const EMPTY = { form_no: '', student_name: '', course: '', current_class: '', school: '', phone: '', taken_on: '', received_on: '', fee_paid: '', pay_mode: '', receipt_no: '', status: 'Taken', remarks: '' }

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
  const [f, setF] = useState(NO_FILTERS)
  const [sort, setSort] = useState('newest')
  const [editing, setEditing] = useState(null)   // null | row (new rows have no id)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState(null)
  const [tick, setTick] = useState(0)
  const [more, setMore] = useState(false)   // the extra filters (status, fee, dates)
  // WhatsApp links (syllabus + study material) sent to Class 5 group parents; saved in system_settings.
  const [links, setLinks] = useState(() => resolveLinks(null))
  const [linksOpen, setLinksOpen] = useState(false)
  const [waPrompt, setWaPrompt] = useState(null)   // the form just marked submitted: offer the "form received" message
  const [view, setView] = useState('forms')         // forms | followup | daily
  const [picked, setPicked] = useState(() => new Set())   // ticked form ids (bulk actions)
  const [notes, setNotes] = useState([])            // follow-up call notes (admission_form_followups)
  const [notesMissing, setNotesMissing] = useState(false)
  const [desk, setDesk] = useState(null)           // admit card desk: { targets: [{ r, c, ex }], photos }
  const [waQueue, setWaQueue] = useState(null)      // { items: [{ r, kind }], i }: WhatsApp messages sent one by one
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
    const text = kind === 'admit' ? admitCardMessage(r, { cand: c, exam: exams.find(e => String(e.id) === String(r.exam_id)) || ex }) : kind === 'reminder' ? reminderMessage(r, { links, exam: ex, roll: c?.roll_number }) : kind === 'notreturned' ? notReturnedMessage(r, { exam: ex }) : submittedMessage(r, { links, exam: ex, session })
    const url = waUrl(r, text)
    if (!url) return flash(false, `${r.form_no}: no WhatsApp or mobile number on this form.`)
    window.open(url, '_blank', 'noopener')
    if (waPrompt && waPrompt.id === r.id) setWaPrompt(null)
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
      // Follow-up call notes of this session's forms (the table comes from a later SQL file: missing = notes hidden).
      const formIds = (fr.data || []).map(r => r.id)
      if (formIds.length) {
        const nt = await fetchAllPages(() => supabase.from('admission_form_followups').select('*').in('form_id', formIds).order('id', { ascending: true }))
        if (!live) return
        setNotesMissing(!!nt.error && isMissingTable(nt.error)); setNotes(nt.error ? [] : nt.data || [])
      } else setNotes([])
      setExams(ex.data || [])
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
  const dupes = useMemo(() => findDuplicates(rows), [rows])
  const dupCount = useMemo(() => [...dupes.values()].filter(l => l.some(x => x.strong)).length, [dupes])
  const list = useMemo(() => {
    const base = filterForms(rows, f, stage)
    const want = f.dupes === 'Likely' ? (r => (dupes.get(r.id) || []).some(x => x.strong)) : f.dupes === 'Any' ? (r => dupes.has(r.id)) : null
    return sortForms(want ? base.filter(want) : base, sort)
  }, [rows, f, stage, sort, dupes])
  const counts = useMemo(() => formCounts(rows), [rows])
  const steps = useMemo(() => stepCounts(rows.map(stage).filter(s => s !== 'cancelled')), [rows, stage])

  // ── writes ──────────────────────────────────────────────────────────────────
  const save = async input => {
    const v = validateForm({ ...input, session }, rows)
    if (!v.ok) return v.errors.join(' ')
    const prevRow = input.id ? rows.find(x => x.id === input.id) : null
    // Warn about a child already entered, only when this is a new form or the warning is new for it.
    const dupNow = duplicatesFor({ ...v.row, id: input.id }, rows)
    const dupBefore = prevRow ? duplicatesFor(prevRow, rows) : []
    const dupNew = dupNow.filter(x => !dupBefore.includes(x))
    const warns = [...v.warnings, ...(dupNew.length ? ['This child may already have a form:', ...dupNew.map(x => '• ' + x)] : [])]
    if (warns.length && !window.confirm(warns.join('\n') + '\n\nSave anyway?')) return 'Not saved.'
    setBusy('save')
    const payload = { ...v.row, updated_at: new Date().toISOString() }
    const q = input.id
      ? supabase.from('admission_forms').update(payload).eq('id', input.id)
      : supabase.from('admission_forms').insert({ ...payload, received_by: user })
    let { error } = await q
    // The details column comes from a later SQL file: until it is run, save the basic form and say so.
    let noDetails = false
    if (error && /details/i.test(error.message || '')) {
      noDetails = true
      const basic = { ...payload }; delete basic.details
      const r2 = input.id ? await supabase.from('admission_forms').update(basic).eq('id', input.id) : await supabase.from('admission_forms').insert({ ...basic, received_by: user })
      error = r2.error
    }
    setBusy('')
    if (error) return error.message
    setEditing(null); reload()
    const prev = input.id ? rows.find(x => x.id === input.id) : null
    if (isSubmitted(v.row) && v.row.status !== 'Verified' && (!prev || !isSubmitted(prev))) setWaPrompt({ ...v.row, id: input.id || null })
    if (noDetails) flash(false, `Form ${v.row.form_no} saved, but the full details were NOT saved: an admin must run supabase/migrations/20270119_admission_forms_details.sql once.`)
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

  // Step 5: issue (if allowed) and print admit cards with the Entrance module's own card, with the student's photo
  // (the candidate's own photo, else the photo taken for the paper form). One form, or many in one print window.
  const signPhotos = async paths => {
    const out = {}, todo = []
    for (const p of new Set(paths.filter(Boolean))) (/^(https?:|data:|blob:)/.test(p) ? (out[p] = p) : todo.push(p))
    for (let i = 0; i < todo.length; i += 100) {
      const part = todo.slice(i, i + 100)
      const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(part, 3600)
      ;(data || []).forEach((d, j) => { if (d?.signedUrl) out[part[j]] = d.signedUrl })
    }
    return out
  }
  // Issue the hall ticket of every candidate still "Registered" that may get one; returns the cards that may print.
  const issueCards = async (targets, { feeOk = false } = {}) => {
    const ok = [], refused = []
    for (const t of targets) {
      const ex = exams.find(e => String(e.id) === String(t.c.exam_id))
      if (!ex) { refused.push(`${t.r.form_no}: test not found`); continue }
      if (t.c.status === 'Registered') {
        const el = eligibility(t.c, ex)
        // An admin may print a card held back only by an unpaid fee. It is printed, not issued: the candidate stays
        // "Registered" and the fee stays unpaid, so the card doesn't open on the public download page.
        if (!el.ok && feeOk && canWrite && el.reasons.length === 1 && el.reasons[0] === 'fee unpaid') { ok.push({ ...t, ex, cand: t.c }); continue }
        if (!el.ok) { refused.push(`${t.r.form_no}: ${el.reasons.join(', ')}`); continue }
        if (!canWrite) { refused.push(`${t.r.form_no}: not issued yet`); continue }
        const { error } = await safeWrite('entrance_candidates', 'update', { status: 'Hall Ticket Issued' }, { id: t.c.id })
        if (error) { refused.push(`${t.r.form_no}: ${error.message}`); continue }
      }
      ok.push({ ...t, ex, cand: { ...t.c, status: t.c.status === 'Registered' ? 'Hall Ticket Issued' : t.c.status } })
    }
    return { ok, refused }
  }
  // The admit card desk: checks every card (photo, date of birth, seat, cleared to issue), previews it and prints
  // the ticked cards in one window. Reprints carry a DUPLICATE stamp; every print is recorded on the candidate.
  const openDesk = forRows => {
    const targets = admitCardTargets(forRows, linkOf).map(t => ({ ...t, ex: exams.find(e => String(e.id) === String(t.c.exam_id)) || null })).filter(t => t.ex)
    if (!targets.length) return flash(false, 'None of these forms has a roll number yet.')
    setDesk({ targets, photos: null })
    signPhotos(targets.map(t => admitPhotoPath(t.r, t.c))).then(photos => setDesk(d => (d && d.targets === targets ? { ...d, photos } : d)))
  }
  const admitCard = r => openDesk([r])
  // Admin quick edit of a test's date, times, venue (and fee) from the test card; returns an error text or ''.
  const saveTest = async (ex, input, withFee) => {
    const { patch, errors } = cleanExamEdit(input, { withFee })
    if (errors.length) return errors.join(' ')
    const { data, error } = await safeWrite('entrance_exams', 'update', patch, { id: ex.id })
    if (error) return 'Not saved: ' + error.message
    if (!data?.length) return 'Not saved: your login may not change tests. Ask an admin.'
    flash(true, `${ex.exam_name}: details saved.`); reload()
    return ''
  }
  const printFromDesk = async (chosen, { stub, perPage = 1, feeOk = false }) => {
    const win = printWindow(`${chosen.length} admit cards`)   // opened inside the click, so pop-up blockers allow it
    if (!win) return
    setBusy('admit')
    try {
      const { ok, refused } = await issueCards(chosen, { feeOk })
      if (!ok.length) { win.close(); return flash(false, `No admit card could be printed: ${refused.slice(0, 5).join('; ')}${refused.length > 5 ? '…' : ''}`) }
      const photos = desk?.photos || {}
      const at = new Date().toISOString()
      await printAdmitCards(ok.map(t => ({
        candidate: t.cand, exam: t.ex, photo: photos[admitPhotoPath(t.r, t.c)] || '', signature: '',
        duplicate: admitPrints(t.c).length > 0, stub, issuedOn: today(), issuedBy: user,
      })), `Admit cards · ${ok.length}`, win, { perPage })
      // Keep a record of who printed which card (a later print is a duplicate).
      let unrecorded = 0
      for (const t of ok) {
        const { error } = await safeWrite('entrance_candidates', 'update', { reg_details: withPrint(t.c, { at, by: user, feeUnpaid: !['Paid', 'Waived'].includes(t.c.fee_status) && Number(t.ex?.application_fee) > 0 }) }, { id: t.c.id })
        if (error) unrecorded++
      }
      const dups = ok.filter(t => admitPrints(t.c).length > 0).length
      setDesk(null); reload()
      flash(!refused.length && !unrecorded, `${ok.length} admit card${ok.length === 1 ? '' : 's'} sent to print${dups ? ` (${dups} marked DUPLICATE)` : ''}.${refused.length ? ` Not printed: ${refused.slice(0, 5).join('; ')}${refused.length > 5 ? '…' : ''}` : ''}${unrecorded ? ` ${unrecorded} print(s) could not be recorded.` : ''}`)
    } catch (e) { flash(false, 'Printing stopped: ' + e.message) } finally { setBusy('') }
  }
  const sendAdmitLinks = chosen => {
    const ready = chosen.filter(t => canSendAdmit(t.r, t.c) && (t.c.dob || t.r.details?.dob))
    const left = chosen.length - ready.length
    setDesk(null)
    if (!ready.length) return flash(false, 'None of the ticked cards can be sent yet: the card must be issued (printed once) and the form needs a WhatsApp number and date of birth.')
    startQueue(ready.map(t => ({ r: t.r, kind: 'admit' })))
    if (left) flash(false, `${left} card(s) left out: not issued yet, or no WhatsApp number / date of birth.`)
  }

  // ── bulk actions on the ticked forms ────────────────────────────────────────────────────────────────────
  const toggle = id => setPicked(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  const pickedRows = rows.filter(r => picked.has(r.id))
  const startQueue = items => { if (items.length) setWaQueue({ items, i: 0 }) }
  const runBulk = async action => {
    const { todo, skip } = bulkPlan(action, pickedRows, {
      ready: readyFor, hasRoll, todayIso: today(),
      canMessage: r => canMessage(r, stage(r)) || canFollowUp(r),
    })
    const skipped = skip.length ? ` Skipped ${skip.length}: ${skipSummary(skip)}.` : ''
    if (!todo.length) return flash(false, `Nothing to do for the ${pickedRows.length} ticked form(s).${skipped}`)
    if (action === 'csv') return downloadCSV(exportRows(todo, r => { const { c, res } = linkOf(r); return { stage: STAGE_LABEL[stage(r)], application_no: c?.application_no, roll: c?.roll_number, marks: res?.total_marks, rank: res?.overall_rank, result: res?.result_status } }), `GNSI-forms-ticked-${session}-${today()}.csv`, EXPORT_COLUMNS)
    if (action === 'admit') return openDesk(todo)
    if (action === 'roll') return giveRoll(todo)
    if (action === 'remind') return startQueue(todo.map(r => ({ r, kind: canFollowUp(r) ? 'notreturned' : stage(r) === 'submitted' ? 'received' : 'reminder' })))
    const change = { submitted: () => ({ status: 'Submitted', received_on: today() }), verified: r => ({ status: 'Verified', received_on: r.received_on || today() }), cancel: () => ({ status: 'Cancelled' }) }[action]
    const word = { submitted: 'marked submitted', verified: 'marked checked', cancel: 'cancelled' }[action]
    if (!window.confirm(`${todo.length} form(s) will be ${word}.${skipped}\n\nGo ahead?`)) return
    setBusy('bulk')
    let done = 0, failed = ''
    for (const r of todo) {
      const { error } = await supabase.from('admission_forms').update({ ...change(r), updated_at: new Date().toISOString() }).eq('id', r.id)
      if (error) { failed = error.message; break }
      done++
    }
    setBusy(''); setPicked(new Set()); reload()
    flash(!failed, `${done} form(s) ${word}.${failed ? ` Stopped: ${failed}` : ''}${skipped}`)
  }

  const printRegister = () => {
    const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))
    const body = `<h2 style="margin:0 0 4px">Form Collection Register · Session ${esc(session)}</h2>
      <div style="margin-bottom:10px;color:#555">Printed ${esc(fmtDate(today()))} · ${list.length} form(s) · ${esc(chips.map(([, label]) => label).join(' · ') || 'all forms')}</div>
      <table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr>${['#', 'Form No', 'Student', 'Course', 'Class', 'Taken', 'Submitted', 'Fee', 'Status', 'Stage', 'Roll No'].map(h => `<th style="border:1px solid #999;padding:4px;background:#eee;text-align:left">${h}</th>`).join('')}</tr></thead>
      <tbody>${list.map((r, i) => { const { c } = linkOf(r); return `<tr>${[i + 1, r.form_no, r.student_name, r.course, r.current_class, fmtDate(r.taken_on), r.received_on ? fmtDate(r.received_on) : '—', r.fee_paid != null ? inr(r.fee_paid) : '—', r.status, STAGE_LABEL[stage(r)], c ? c.roll_number : '—'].map(v => `<td style="border:1px solid #bbb;padding:4px">${esc(v)}</td>`).join('')}</tr>` }).join('')}</tbody></table>`
    openPrint(`Form register ${session}`, body)
  }
  const doExport = () => downloadCSV(exportRows(list, r => {
    const { c, res } = linkOf(r)
    return { stage: STAGE_LABEL[stage(r)], application_no: c?.application_no, roll: c?.roll_number, marks: res?.total_marks, rank: res?.overall_rank, result: res?.result_status }
  }), `GNSI-forms-${session}-${today()}.csv`, EXPORT_COLUMNS)

  // ── render ──────────────────────────────────────────────────────────────────
  if (!forms) return <div className="px-root fc"><PremiumStyles /><style>{FC_CSS + TOOLS_CSS + PULSE_CSS}</style><div className="px-wrap"><div className="fc-skel" /><div className="fc-skel short" /></div></div>
  if (missingTable) return (
    <div className="px-root fc"><PremiumStyles /><style>{FC_CSS + TOOLS_CSS + PULSE_CSS}</style>
      <div className="px-wrap"><PremiumCard title="One-time database step needed">
        <p style={{ fontSize: 13.5, color: PX.sub, lineHeight: 1.6, margin: 0 }}>Form Collection keeps its records in a new table. An admin must open the Supabase SQL editor and run the file <code>supabase/migrations/20270118_admission_form_collection.sql</code> once. Then reload this page.</p>
      </PremiumCard></div>
    </div>
  )
  const saleOpen = inSaleWindow(today())
  const saleState = saleOpen ? 'Form sale on now' : today() < FORM_SALE.from ? 'Form sale not started' : 'Form sale closed'
  const waitingRoll = paperRows.filter(r => r.status === 'Verified' && !hasRoll(r)).length
  const filtersOn = Object.keys(NO_FILTERS).some(k => f[k] !== NO_FILTERS[k])
  const dataOptions = Object.fromEntries(DATA_FILTERS.map(([k]) => [k, fieldOptions(rows, k)]))
  // One removable tag per filter in use.
  const chips = [
    f.q && ['q', `Search: ${f.q}`],
    f.course !== 'All' && ['course', `Course: ${f.course}`],
    f.cls !== 'All' && ['cls', `Class: ${f.cls.replace(/^Class /, '')}`],
    f.stage !== 'All' && ['stage', `Step: ${STAGE_LABEL[f.stage]}`],
    f.status !== 'All' && ['status', `Status: ${f.status}`],
    f.paid !== 'All' && ['paid', `Fee: ${f.paid}`],
    ...DATA_FILTERS.map(([k, label]) => f[k] !== 'All' && [k, `${label}: ${dataOptions[k].find(o => o.value === f[k])?.label || f[k]}`]),
    f.source !== 'All' && ['source', `${f.source} forms`],
    f.details !== 'All' && ['details', `Details: ${f.details}`],
    f.dupes !== 'All' && ['dupes', f.dupes === 'Likely' ? 'Likely duplicates' : 'Any duplicate warning'],
    f.from && ['from', `From ${fmtDate(f.from)}`],
    f.to && ['to', `To ${fmtDate(f.to)}`],
  ].filter(Boolean)
  const moreCount = chips.filter(([k]) => !['q', 'course', 'cls', 'stage'].includes(k)).length
  const pick = k => e => setF(x => ({ ...x, [k]: e.target.value }))
  const range = (from, to) => setF(x => ({ ...x, from, to }))
  const quick = [['Any date', '', ''], ['Today', today(), today()], ['Last 7 days', dayAgo(6), today()]]
  const setStage = id => setF(x => ({ ...x, stage: x.stage === id ? 'All' : id }))
  const newForm = () => setEditing({ ...EMPTY, form_no: nextFormNo(paperRows), taken_on: today() })
  const totalSeats = FORM_COURSES.reduce((n, c) => n + (c.seats || 0), 0)
  const admitN = list.filter(r => r.status !== 'Cancelled' && linkOf(r).c).length
  const allPicked = list.length > 0 && list.every(r => picked.has(r.id))
  const pickAll = () => setPicked(p => { const n = new Set(p); if (allPicked) list.forEach(r => n.delete(r.id)); else list.forEach(r => n.add(r.id)); return n })
  // "Looks like F-012": the other form(s) this child may already have.
  const dupBadge = r => {
    const d = dupes.get(r.id)
    if (!d?.length) return null
    const strong = d.filter(x => x.strong), show = strong.length ? strong : d
    return <div className={'fc-dup' + (strong.length ? '' : ' soft')} title={show.map(x => `${x.form_no} ${x.student_name}: ${x.why}`).join('\n')}>⚠ {strong.length ? 'Same child as' : 'Same phone as'} {show.map(x => x.form_no).slice(0, 2).join(', ')}{show.length > 2 ? ` +${show.length - 2}` : ''}</div>
  }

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
        {canMessage(r, stage(r)) && <>
          <button type="button" className="fc-ico wa" title={getsStudyLinks(r) ? 'WhatsApp: form received + syllabus & study material' : 'WhatsApp: form received'} aria-label={`WhatsApp form received ${r.form_no}`} onClick={() => sendWa(r, 'received')}>💬</button>
          <button type="button" className="fc-ico wa" title={getsStudyLinks(r) ? 'WhatsApp reminder: test + syllabus & study material' : 'WhatsApp reminder: test'} aria-label={`WhatsApp reminder ${r.form_no}`} onClick={() => sendWa(r, 'reminder')}>⏰</button>
        </>}
        {canWrite && !r.online && <button type="button" className="fc-ico" title="Edit" aria-label={`Edit ${r.form_no}`} onClick={() => openForm(r)}>✎</button>}
        {canDelete && !r.online && !hasRoll(r) && <button type="button" className="fc-ico bad" title="Delete" aria-label={`Delete ${r.form_no}`} onClick={() => remove(r)}>🗑</button>}
      </div>
    )
  }
  const rollText = (c, res) => c ? <>Roll <b>{c.roll_number}</b> · {c.application_no}<div className="fc-sub">{res?.total_marks != null ? `${res.total_marks} marks${res.overall_rank ? ` · rank ${res.overall_rank}` : ''} · ${res.result_status || 'Pending'}` : c.status === 'Absent' ? 'Absent' : hallTicketNo(c.exam_id, c.roll_number)}</div></> : <span className="fc-faint">—</span>
  // "Details 7/10": how much of the paper form is typed in; tap to open the full form.
  const detBadge = r => {
    if (r.online) return null
    if (r.status === 'Taken' || r.status === 'Cancelled') { const { filled, of } = detailsDone(r); return filled > 2 ? <button type="button" className="fc-det" onClick={() => openForm(r, !canWrite)} title="Open the full form">{`Details ${filled}/${of}`}</button> : null }
    const miss = missingFields(r), full = !miss.length
    return <button type="button" className={'fc-det' + (full ? ' full' : '')} onClick={() => openForm(r, !canWrite)} title={full ? 'Open the full form' : 'Missing: ' + miss.join(', ')}>{full ? '✓ All fields filled' : `${miss.length} field${miss.length > 1 ? 's' : ''} missing`}</button>
  }
  const pill = st => <span className="fc-pill" style={{ background: STAGE_COLOR[st] + '16', color: STAGE_COLOR[st], borderColor: STAGE_COLOR[st] + '40' }}>{STAGE_LABEL[st]}</span>

  return (
    <div className="px-root fc">
      <PremiumStyles /><style>{FC_CSS + TOOLS_CSS + PULSE_CSS}</style>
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
        {waPrompt && canMessage(waPrompt, 'submitted') && (
          <div className="fc-note ok fc-wa-prompt" role="status">
            <span>💬 {waPrompt.student_name} ({waPrompt.form_no}) form is back. Send the parent the “form received” message{getsStudyLinks(waPrompt) ? ' with the syllabus and study material links' : ''}?</span>
            <span style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="fc-act green" onClick={() => sendWa(waPrompt, 'received')}>Send on WhatsApp</button>
              <button type="button" className="fc-act" style={{ background: "#fff", color: NAVY, border: `1px solid ${LINE}` }} onClick={() => setWaPrompt(null)}>Not now</button>
            </span>
          </div>
        )}
        <WaQueue queue={waQueue}
          onSend={() => { const cur = waQueue.items[waQueue.i]; sendWa(cur.r, cur.kind); setWaQueue(q => ({ ...q, i: q.i + 1 })) }}
          onSkip={() => setWaQueue(q => ({ ...q, i: q.i + 1 }))} onStop={() => setWaQueue(null)} />
        {dupCount > 0 && f.dupes === 'All' && (
          <div className="fc-note bad fc-wa-prompt" role="status">
            <span>⚠ {dupCount} form{dupCount === 1 ? '' : 's'} look{dupCount === 1 ? 's' : ''} like the same child entered twice (same name with the same phone, date of birth or father). Cancel the extra form to keep the counts right.</span>
            <button type="button" className="fc-act navy" onClick={() => { setView('forms'); setF(x => ({ ...x, dupes: 'Likely' })) }}>Show them</button>
          </div>
        )}
        <div className="fc-wa-links">
          <button type="button" className="fc-wa-links-h" onClick={() => setLinksOpen(o => !o)} aria-expanded={linksOpen}>
            <span>📎 WhatsApp links for {STUDY_COURSES.join(', ')} (Class 5 group)</span>
            <span className="fc-sub">{LINK_FIELDS.map(x => links[x.key] ? '✓ ' + x.label.split(' (')[0] : '✕ ' + x.label.split(' (')[0] + ' left out').join(' · ')} {linksOpen ? '▲' : '▼'}</span>
          </button>
          {linksOpen && <LinksEditor links={links} canEdit={canWrite} onSave={saveLinks} />}
        </div>

        {/* Linked tests: Common Entrance Test (Navodaya, Sainik, RMS, Combined) + Foundation OOPT */}
        {[
          { key: 'cet', icon: '🏆', title: 'Common Entrance Test', who: 'Navodaya 80 · Sainik 80 · RMS 20 = 180 seats (Combined counts under Sainik)', id: examId, set: setExamId, ex: exam, fee: true },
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
            {!t.ex && onNavigate && <button type="button" className="px-btn ghost" onClick={() => onNavigate('entrance')}>Open Entrance Exam →</button>}
            {t.ex && (() => {
              const testRows = rows.filter(r => testFor(r) === t.ex && hasRoll(r))
              return <TestPulse ex={t.ex} withFee={!!t.fee} pulse={testPulse(cands, t.ex)} countdown={examCountdown(t.ex, today())}
                canEdit={canDelete} onSave={input => saveTest(t.ex, input, !!t.fee)}
                admitN={testRows.length} onAdmit={() => openDesk(testRows)}
                onOpen={onNavigate ? () => onNavigate('entrance') : null} openLabel={t.key === 'cet' ? 'Open Entrance Exam' : 'Open Personal Test'} />
            })()}
          </div>
        ))}
        <div style={{ height: 8 }} />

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

        <div className="fc-views" role="group" aria-label="Show">
          {[['forms', '🗂 Forms', rows.length], ['classes', '🏫 By class', null], ['followup', '📞 Follow-up', paperRows.filter(r => r.status === 'Taken').length], ['daily', '💰 Daily collection', null]].map(([k, l, n]) => (
            <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)}>{l}{n ? <em>{n}</em> : null}</button>
          ))}
        </div>

        {view === 'followup' && <FollowUpPanel rows={paperRows} notes={notes} notesMissing={notesMissing} canWrite={canWrite} user={user} isMobile={isMobile}
          onSaved={reload} onSubmitted={markSubmitted} onRemind={r => sendWa(r, 'notreturned')} canRemind={canFollowUp}
          onRemindAll={list => startQueue(list.map(r => ({ r, kind: 'notreturned' })))} />}
        {view === 'daily' && <DailyReport rows={rows} session={session} />}
        {view === 'classes' && <ClassPanel rows={rows} stage={stage} session={session} stepLabel={r => STAGE_LABEL[stage(r)]} stepColor={r => STAGE_COLOR[stage(r)]} rollOf={r => linkOf(r).c?.roll_number || ''}
          onShow={cls => { setF({ ...NO_FILTERS, cls }); setView('forms') }} />}

        {view === 'forms' && <>
        <BulkBar count={pickedRows.length} canWrite={canWrite} canExport={canExport} busy={busy} onAction={runBulk} onClear={() => setPicked(new Set())} />
        {/* Toolbar */}
        <div className="fc-tools">
          <div className="fc-row">
            <div className="fc-search"><span aria-hidden="true">🔍</span><input placeholder="Search name, form no., school, phone…" value={f.q} onChange={pick('q')} aria-label="Search forms" /></div>
            <select className="px-input fc-f" value={f.course} onChange={pick('course')} aria-label="Course"><option value="All">All courses</option>{FORM_COURSES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
            <select className="px-input fc-f" value={f.cls} onChange={pick('cls')} aria-label="Class"><option value="All">All classes</option>{[...new Set([...classOptions(rows), ...(f.cls !== 'All' ? [f.cls] : [])])].map(c => <option key={c}>{c}</option>)}</select>
            <select className="px-input fc-f" value={f.stage} onChange={pick('stage')} aria-label="Step"><option value="All">All steps</option>{STEPS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}<option value="cancelled">Cancelled</option></select>
            <button type="button" className={'px-btn ghost' + (more ? ' on' : '')} onClick={() => setMore(m => !m)} aria-expanded={more}>⚙ Filters{moreCount > 0 && <span className="fc-count">{moreCount}</span>}</button>
          </div>
          {more && (
            <div className="fc-panel">
              <fieldset><legend>Student</legend>
                {DATA_FILTERS.filter(([k]) => k !== 'payMode').map(([k, label]) => (
                  <label key={k}>{label}<select className="px-input" value={f[k]} onChange={pick(k)}><option value="All">All</option>{dataOptions[k].map(o => <option key={o.value} value={o.value}>{o.label} ({o.n})</option>)}</select></label>
                ))}
              </fieldset>
              <fieldset><legend>Form</legend>
                <label>Status<select className="px-input" value={f.status} onChange={pick('status')}><option value="All">All statuses</option>{FORM_STATUSES.map(x => <option key={x}>{x}</option>)}</select></label>
                <label>Source<select className="px-input" value={f.source} onChange={pick('source')}><option value="All">Paper and online</option><option value="Paper">Paper</option><option value="Online">Online</option></select></label>
                <label>Details typed in<select className="px-input" value={f.details} onChange={pick('details')}><option value="All">All</option><option value="Complete">All fields filled</option><option value="Missing">Fields missing (paper)</option></select></label>
                <label>Duplicates<select className="px-input" value={f.dupes} onChange={pick('dupes')}><option value="All">All</option><option value="Likely">Likely the same child</option><option value="Any">Any warning (also same phone)</option></select></label>
              </fieldset>
              <fieldset><legend>Payment and date taken</legend>
                <label>Fee<select className="px-input" value={f.paid} onChange={pick('paid')}><option value="All">All</option><option>Paid</option><option>Not paid</option></select></label>
                <label>Paid by<select className="px-input" value={f.payMode} onChange={pick('payMode')}><option value="All">All</option>{dataOptions.payMode.map(o => <option key={o.value} value={o.value}>{o.label} ({o.n})</option>)}</select></label>
                <label>From<input type="date" className="px-input" value={f.from} onChange={pick('from')} /></label>
                <label>To<input type="date" className="px-input" value={f.to} onChange={pick('to')} /></label>
              </fieldset>
            </div>
          )}
          <div className="fc-row fc-row2">
            <div className="fc-seg" role="group" aria-label="Date taken">
              {quick.map(([label, from, to]) => <button key={label} type="button" aria-pressed={f.from === from && f.to === to} onClick={() => range(from, to)}>{label}</button>)}
            </div>
            <select className="px-input fc-f" value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort by">{SORTS.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
            <div style={{ flex: 1 }} />
            {canWrite && waitingRoll > 0 && <button type="button" disabled={!!busy} className="px-btn fc-green" onClick={() => giveRoll(paperRows)}>{busy === 'roll' ? 'Giving…' : `Give roll numbers (${waitingRoll})`}</button>}
            {admitN > 0 && <button type="button" disabled={!!busy} className="px-btn fc-gold" onClick={() => openDesk(list)} title="Print the admit cards of the forms shown, one per page, with photos">{busy === 'admit' ? 'Preparing…' : `🎫 Admit cards (${admitN})`}</button>}
            {canExport && <button type="button" className="px-btn ghost" onClick={doExport} disabled={!list.length}>⬇ CSV</button>}
            <button type="button" className="px-btn ghost" onClick={printRegister} disabled={!list.length}>🖨 Print</button>
          </div>
          {filtersOn && (
            <div className="fc-chips">
              <b>{list.length} of {rows.length}</b>
              {chips.map(([k, label]) => <button key={k} type="button" onClick={() => setF(x => ({ ...x, [k]: NO_FILTERS[k] }))} aria-label={`Remove filter ${label}`}>{label} <span aria-hidden="true">✕</span></button>)}
              <button type="button" className="fc-clear" onClick={() => setF(NO_FILTERS)}>Clear all</button>
            </div>
          )}
        </div>

        {/* Forms */}
        <div className="px-card">
          <div className="px-card-h"><div className="bar" /><div><div className="px-card-t">Forms</div><div className="px-card-s">{list.length} of {rows.length} shown · {SORTS.find(o => o.id === sort).label.toLowerCase()}</div></div></div>
          {!list.length ? (
            <div className="fc-empty">
              <div style={{ fontSize: 34 }}>🗂️</div>
              <b>{rows.length ? 'No form matches these filters.' : 'No forms yet.'}</b>
              <span>{rows.length ? 'Clear the filters to see every form.' : canWrite ? 'Press “＋ Form taken” when a parent takes a form.' : 'Forms appear here when the office records them.'}</span>
            </div>
          ) : isMobile ? (
            <div className="fc-cards">
              <label className="fc-sub" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" className="fc-tick" checked={allPicked} onChange={pickAll} /> Tick every form shown</label>
              {list.map(r => {
                const { c, res } = linkOf(r), st = stage(r)
                return (
                  <div key={r.id} className="fc-card" style={{ opacity: r.status === 'Cancelled' ? .55 : 1 }}>
                    <div className="fc-card-top"><label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" className="fc-tick" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Tick ${r.form_no}`} /><span className="fc-no">{r.form_no}{r.online && <em>ONLINE</em>}</span></label>{pill(st)}</div>
                    <div className="fc-name">{r.student_name}</div>
                    <div className="fc-sub">{[r.course, r.current_class, r.school].filter(Boolean).join(' · ')}</div>
                    <div>{detBadge(r)}{dupBadge(r)}</div>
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
                <thead><tr><th style={{ width: 34 }}><input type="checkbox" className="fc-tick" checked={allPicked} onChange={pickAll} aria-label="Tick every form shown" /></th>{['Form', 'Student', 'Course', 'Taken', 'Back', 'Fee', 'Step', 'Roll / result', ''].map(h => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {list.map(r => {
                    const { c, res } = linkOf(r), st = stage(r)
                    return (
                      <tr key={r.id} style={{ opacity: r.status === 'Cancelled' ? .55 : 1, background: picked.has(r.id) ? PX.goldBg : undefined }}>
                        <td><input type="checkbox" className="fc-tick" checked={picked.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Tick ${r.form_no}`} /></td>
                        <td><span className="fc-no">{r.form_no}</span>{r.online && <div className="fc-online">ONLINE</div>}</td>
                        <td><div className="fc-who"><span className="fc-av" aria-hidden="true">{initials(r.student_name)}</span><div><div className="fc-name sm">{r.student_name}</div><div className="fc-sub">{[r.current_class, r.school].filter(Boolean).join(' · ')}</div>{detBadge(r)}{dupBadge(r)}{r.remarks ? <div className="fc-sub">📝 {r.remarks}</div> : null}</div></div></td>
                        <td>{r.course}</td>
                        <td className="nw">{fmtDate(r.taken_on)}</td>
                        <td className="nw">{r.received_on ? fmtDate(r.received_on) : <span className="fc-wait">not yet</span>}</td>
                        <td className="nw">{!paymentDone(r) ? <span className="fc-nopay">Payment missing</span> : r.pay_mode === FREE_MODE ? 'Free' : r.fee_paid != null ? inr(r.fee_paid) : <span className="fc-faint">—</span>}{r.pay_mode ? <div className="fc-sub">{r.pay_mode}{r.receipt_no ? ` · ${r.receipt_no}` : ''}</div> : null}</td>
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
        </>}
        <p className="fc-foot">
          Steps 6 to 9 (test day, marks, merit list and seat offers) are done in the Entrance Exam tab; this page shows the result against every form.
          Forms and phone numbers here are for staff only and are never shown on the public website.
        </p>
      </div>

      {desk && <AdmitDesk targets={desk.targets} photos={desk.photos} photoOf={t => admitPhotoPath(t.r, t.c)} canWrite={canWrite} canMessage busy={busy}
        onPrint={printFromDesk} onWhatsApp={sendAdmitLinks} onClose={() => setDesk(null)} onOpenEntrance={onNavigate ? () => { setDesk(null); onNavigate('entrance') } : null} />}
      {editing && <FormEditor row={editing} busy={busy === 'save'} onSave={save} onClose={() => setEditing(null)} session={session} />}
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

const FC_CSS = `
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
.fc .fc-tools{display:flex;flex-direction:column;gap:10px;background:#fff;border:1px solid ${PX.line};border-radius:16px;padding:12px;margin-bottom:14px;box-shadow:0 8px 24px -20px rgba(19,42,79,.5)}
.fc .fc-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.fc .fc-row2{border-top:1px solid ${PX.line};padding-top:10px}
.fc .fc-search{display:flex;align-items:center;gap:8px;flex:1 1 240px;min-width:0;height:42px;padding:0 13px;border:1px solid ${PX.line};border-radius:12px;background:${PX.tint}}
.fc .fc-search input{flex:1;min-width:0;border:0;background:none;font-size:14px;color:${PX.ink};outline:none}
.fc .fc-search:focus-within{border-color:${PX.gold};box-shadow:0 0 0 4px rgba(184,146,58,.16);background:#fff}
.fc .fc-f{width:auto;height:42px;padding:0 12px}
.fc .px-btn{height:42px}
.fc .px-btn.ghost.on{border-color:${PX.gold};background:${PX.goldBg}}
.fc .fc-green{background:linear-gradient(180deg,#16955f,${PX.ok})}
.fc .fc-gold{background:linear-gradient(180deg,#d4ae58,${PX.gold});color:#1a1406}
.fc .fc-clear{border:0;background:none;color:${PX.bad};font-weight:700;font-size:13px;cursor:pointer;padding:0 6px}
.fc .fc-count{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:${PX.navy};color:#fff;font-size:10.5px;font-weight:800}
.fc .fc-panel{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px}
.fc .fc-panel fieldset{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-content:start;margin:0;min-width:0;border:1px solid ${PX.line};border-radius:12px;padding:8px 12px 12px;background:${PX.tint}}
.fc .fc-panel legend{font-size:10.5px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:${PX.gold};padding:0 6px}
.fc .fc-panel label{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:11.5px;font-weight:700;color:${PX.sub}}
.fc .fc-seg{display:inline-flex;gap:2px;padding:3px;border-radius:12px;background:#f1ede3}
.fc .fc-seg button{border:0;background:none;border-radius:9px;height:36px;padding:0 12px;font-weight:700;font-size:12.5px;color:${PX.sub};cursor:pointer}
.fc .fc-seg button[aria-pressed=true]{background:#fff;color:${PX.navy};box-shadow:0 1px 4px rgba(19,42,79,.18)}
.fc .fc-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12.5px;color:${PX.sub}}
.fc .fc-chips b{color:${PX.ink};margin-right:4px}
.fc .fc-chips button:not(.fc-clear){border:1px solid ${PX.goldLine};background:${PX.goldBg};color:#5f4710;border-radius:99px;padding:5px 11px;font-weight:700;font-size:12px;cursor:pointer}
.fc .fc-who{display:flex;gap:10px;align-items:flex-start}
.fc .fc-av{width:34px;height:34px;flex-shrink:0;border-radius:10px;display:flex;align-items:center;justify-content:center;background:#eaeef6;color:${PX.navy};font-weight:800;font-size:12px}
.fc .fc-table td{padding:13px 14px}
.fc .nw{white-space:nowrap}
.fc .fc-no{white-space:nowrap;font:800 13px/1 ${PX.sans};color:${PX.navy};letter-spacing:.02em;display:inline-flex;align-items:center;gap:6px}
.fc .fc-no em,.fc .fc-online{font-style:normal;font-size:9.5px;font-weight:800;letter-spacing:.08em;color:#0e7490;background:#e0f2f7;border-radius:6px;padding:2px 6px;display:inline-block;margin-top:4px}
.fc .fc-name{font-weight:800;font-size:16px;color:${PX.ink};margin-top:6px}
.fc .fc-name.sm{font-size:13.5px;margin:0}
.fc .fc-sub{font-size:11.5px;color:${PX.sub};margin-top:2px}
.fc .fc-faint{color:${PX.faint}}
.fc .fc-nopay{color:${PX.bad};font-weight:800;font-size:12px}
.fc .fc-wait{color:${PX.warn};font-weight:700}
.fc .fc-det{margin-top:5px;display:inline-block;padding:3px 9px;border-radius:8px;border:1px dashed ${PX.gold};background:${PX.goldBg};color:#7a5a12;font:700 11px/1.3 ${PX.sans};cursor:pointer}
.fc .fc-det.full{border:1px solid #bfe3cf;background:${PX.okBg};color:${PX.ok}}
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
  .fc .fc-tools{border-radius:14px}
  .fc .fc-f{flex:1 1 calc(50% - 4px)}
  .fc .fc-tools .px-btn{flex:1 1 auto}
  .fc .fc-panel{grid-template-columns:1fr}
  .fc .fc-seg{width:100%}
  .fc .fc-seg button{flex:1;height:40px}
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
const secId = n => 'fc-sec-' + (n === '₹' ? 'pay' : n)
const SECTIONS = [['1', 'Form'], ['₹', 'Payment'], ['2', 'Student'], ['3', 'Parents'], ['4', 'Address'], ['5', 'Academics'], ['6', 'Source'], ['7', 'Documents'], ['8', 'Office']]
const Sec = ({ n, title, sub, children }) => (
  <section id={secId(n)} style={{ margin: '14px 16px 0', padding: '16px 16px 18px', border: `1px solid ${PX.line}`, borderRadius: 16, scrollMarginTop: 170 }}>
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

function FormEditor({ row, busy, onSave, onClose, session }) {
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
  const [histOpen, setHistOpen] = useState(false)
  // Photo for the admit card: uploaded to the private bucket; the form keeps its storage path.
  const [signed, setSigned] = useState({ path: '', url: '' })
  const photoUrl = d.photo_path && signed.path === d.photo_path ? signed.url : ''
  const [photoBusy, setPhotoBusy] = useState(false)
  useEffect(() => {
    let live = true
    const p = d.photo_path
    if (p) supabase.storage.from(PHOTO_BUCKET).createSignedUrl(p, 3600).then(({ data }) => { if (live) setSigned({ path: p, url: data?.signedUrl || '' }) })
    return () => { live = false }
  }, [d.photo_path])
  const pickPhoto = async e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setErr('Photo must be JPG, PNG or WebP.')
    if (file.size > 2 * 1024 * 1024) return setErr('Photo must be under 2 MB.')
    setErr(''); setPhotoBusy(true)
    const path = formPhotoPath(v.session || session, v.form_no, file.type)
    const { error } = await supabase.storage.from(PHOTO_BUCKET).upload(path, file, { contentType: file.type })
    setPhotoBusy(false)
    if (error) return setErr('Photo not uploaded: ' + error.message)
    setV(x => ({ ...x, details: { ...x.details, photo_path: path, photo: true } }))
  }
  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(8,20,45,.55)', backdropFilter: 'blur(4px)', zIndex: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <form onSubmit={submit} onClick={e => e.stopPropagation()} style={{ fontFamily: PX.sans, background: '#fff', borderRadius: 20, width: 'min(760px, 100%)', maxHeight: '94vh', overflowY: 'auto', boxShadow: '0 30px 80px -20px rgba(8,20,45,.6)' }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 2 }}>
        <div style={{ background: `radial-gradient(90% 140% at 100% 0%, rgba(184,146,58,.3), transparent 55%), linear-gradient(135deg, ${PX.navyDeep}, ${PX.navy})`, color: '#fff', padding: '18px 22px', borderRadius: '20px 20px 0 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, borderBottom: `2px solid ${PX.gold}` }}>
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.16em', textTransform: 'uppercase', color: PX.goldLt }}>Entrance test application form · 2027-28</div>
            <div style={{ fontFamily: PX.serif, fontSize: 22, fontWeight: 600, marginTop: 2 }}>{row.id ? `Form ${row.form_no}` : 'Form taken'}{ro ? ' · view only' : ''}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,.7)', marginTop: 3 }}>Main details filled: {done.filled} of {done.of}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.25)', color: '#fff', fontSize: 16, cursor: 'pointer', flexShrink: 0 }}>✕</button>
        </div>
        <div role="progressbar" aria-label="Main details filled" aria-valuemin={0} aria-valuemax={done.of} aria-valuenow={done.filled} style={{ height: 4, background: PX.line }}>
          <div style={{ height: '100%', width: `${(done.filled / done.of) * 100}%`, background: done.filled === done.of ? PX.ok : PX.gold, transition: 'width .2s' }} />
        </div>
        <nav aria-label="Form sections" style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '8px 16px', background: '#fff', borderBottom: `1px solid ${PX.line}`, scrollbarWidth: 'none' }}>
          {SECTIONS.map(([n, label]) => <button key={n} type="button" onClick={() => document.getElementById(secId(n))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            style={{ flexShrink: 0, border: `1px solid ${PX.line2}`, background: PX.tint, color: PX.ink2, borderRadius: 99, padding: '6px 12px', font: `700 12px/1 ${PX.sans}`, cursor: 'pointer' }}>{label}</button>)}
        </nav>
        </div>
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
            <L t="Photo for the admit card" wide hint="Take a photo of the picture pasted on the form, or choose a file (JPG / PNG, under 2 MB). It prints on the admit card. Save the form to keep it.">
              <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ width: 72, height: 90, borderRadius: 8, border: `1px dashed ${PX.line2}`, background: PX.tint, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: PX.faint, textAlign: 'center' }}>
                  {photoUrl ? <img src={photoUrl} alt="Student" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : d.photo_path ? '…' : 'No photo'}
                </div>
                {!ro && <label style={{ ...btn('navy'), display: 'inline-flex', alignItems: 'center', height: 40, borderRadius: 10, cursor: photoBusy ? 'wait' : 'pointer' }}>
                  {photoBusy ? 'Uploading…' : d.photo_path ? '📷 Change photo' : '📷 Add photo'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={pickPhoto} disabled={photoBusy} style={{ display: 'none' }} />
                </label>}
                {!ro && d.photo_path && <button type="button" style={btn()} onClick={() => setD('photo_path', '')}>Remove</button>}
              </div>
            </L>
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
          <Sec n="8" title="For office use only">
            <L t={v.status === "Verified" ? "Verified by *" : "Verified by"}><input style={inp} value={d.verified_by || ''} onChange={inD('verified_by')} /></L>
            <L t="Remarks" wide hint="Roll No. and marks / rank fill in by themselves from the Entrance Exam tab."><textarea style={{ ...inp, minHeight: 58 }} value={v.remarks || ''} onChange={set('remarks')} placeholder="e.g. Aadhaar copy missing" /></L>
          </Sec>
        </fieldset>
        {row.id && !row.online && (
          <section style={{ margin: '0 16px 14px', padding: '12px 16px', border: `1px solid ${PX.line}`, borderRadius: 16 }}>
            <button type="button" onClick={() => setHistOpen(o => !o)} aria-expanded={histOpen} style={{ all: 'unset', cursor: 'pointer', fontWeight: 800, fontSize: 13.5, color: PX.navy }}>🕘 Change history {histOpen ? '▲' : '▼'}</button>
            {histOpen && <div style={{ marginTop: 10 }}><FormHistory formId={row.id} /></div>}
          </section>
        )}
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
