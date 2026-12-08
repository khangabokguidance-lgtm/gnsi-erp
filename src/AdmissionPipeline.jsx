// AdmissionPipeline.jsx — Admissions → Pipeline
//
// Follows every Reception enquiry of one admission session from inquiry to admission:
//   Inquiry → Form issued → Form submitted → Entrance test / OOPT → Result → Counselling & concession → Admitted / Dropped
// The data is the ERP's own `reception_enquiries` (so Reception, Student 360° and the follow-up lists see the same
// people); "Admit" creates the normal `admissions` row (GCC) that then goes to fees and enrolment as usual.
// Rules (numbering, ranks, the admission row) are in lib/admissionPipeline.js. Needs 20270118_admission_pipeline.sql.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import { NEW_RECORD_BATCHES, COURSE_ORDER } from './courseMap'
import {
  STAGES, STAGE_INDEX, stageName, mergeSettings, courseOf, stageOf, stagePatch, admittedCount, rankByMarks,
  admissionRowFromEnquiry, enquiryFromLegacy, receptionStatusFor, digits,
} from './lib/admissionPipeline'

const NAVY = '#0b1e3d', GOLD = '#b8923a', LINE = '#e3e8ef', SUB = '#5d6b82', GOOD = '#0f7a4c', BAD = '#b42318', SOFT = '#f6f8fb'
const font = "'Plus Jakarta Sans', system-ui, sans-serif"
const btn = (kind = 'plain') => ({
  padding: '7px 13px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: font,
  border: kind === 'primary' ? `1px solid ${NAVY}` : kind === 'gold' ? `1px solid ${GOLD}` : `1px solid ${LINE}`,
  background: kind === 'primary' ? NAVY : kind === 'gold' ? GOLD : '#fff', color: kind === 'primary' || kind === 'gold' ? '#fff' : NAVY,
})
const inp = { width: '100%', boxSizing: 'border-box', padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 7, fontSize: 13, fontFamily: font, background: '#fff' }
const today = () => new Date().toLocaleDateString('en-CA')
const fmtDate = d => { if (!d) return ''; const x = new Date(d); return isNaN(x) ? d : x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) }
const MISSING_COLS = /pipeline_stage|pipeline|admitted_gcc|stage_changed_at|session|admission_pipeline_settings/i

function staffName() {
  try { const s = JSON.parse(localStorage.getItem('gnsi_session') || 'null'); const u = s?.user || s || {}; return u.name || u.username || u.full_name || u.role || 'Staff' } catch { return 'Staff' }
}

function Modal({ title, onClose, children, wide }) {
  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(11,30,61,.55)', zIndex: 9999, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', padding: '30px 12px', fontFamily: font }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, width: '100%', maxWidth: wide || 760, boxShadow: '0 30px 80px -20px rgba(0,0,0,.5)' }}>
        <div style={{ display: 'flex', alignItems: 'center', padding: '14px 20px', borderBottom: `1px solid ${LINE}` }}>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 800, color: NAVY }}>{title}</div>
          <button type="button" onClick={onClose} style={{ ...btn(), padding: '4px 10px' }}>✕</button>
        </div>
        <div style={{ padding: 20 }}>{children}</div>
      </div>
    </div>, document.body)
}

const Field = ({ label, children, wide }) => (
  <label style={{ display: 'block', gridColumn: wide ? '1 / -1' : undefined }}>
    <span style={{ display: 'block', fontSize: 11, fontWeight: 800, color: SUB, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 4 }}>{label}</span>
    {children}
  </label>
)
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 12 }
const Sel = ({ value, onChange, options, blank = true }) => (
  <select style={inp} value={value ?? ''} onChange={e => onChange(e.target.value)}>
    {blank && <option value="" />}
    {options.map(o => Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>)}
  </select>
)

// ── Add / edit one enquiry ───────────────────────────────────────────────────────
function EditModal({ row, settings, onClose, onSave, canWrite }) {
  const [v, setV] = useState(() => ({ ...row, pipeline: { ...(row.pipeline || {}) }, pipeline_stage: stageOf(row) }))
  const set = (k, x) => setV(o => ({ ...o, [k]: x }))
  const setP = (k, x) => setV(o => ({ ...o, pipeline: { ...o.pipeline, [k]: x } }))
  const p = v.pipeline
  const t = (k, ph, type = 'text') => <input style={inp} type={type} value={v[k] ?? ''} placeholder={ph} onChange={e => set(k, e.target.value)} />
  const tp = (k, ph, type = 'text') => <input style={inp} type={type} value={p[k] ?? ''} placeholder={ph} onChange={e => setP(k, e.target.value)} />
  const save = () => {
    if (!String(v.student_name || '').trim()) { alert('Enter the student name.'); return }
    if (digits(v.phone).length < 10) { alert('Enter a 10-digit mobile number.'); return }
    onSave(v)
  }
  const box = { border: `1px solid ${LINE}`, borderRadius: 10, padding: 14, marginBottom: 14 }
  const legend = txt => <div style={{ fontSize: 12, fontWeight: 800, color: GOLD, marginBottom: 10, textTransform: 'uppercase', letterSpacing: '.06em' }}>{txt}</div>
  return (
    <Modal title={row.id ? `${row.student_name || 'Student'} ${p.form_no ? '· ' + p.form_no : ''}` : 'New inquiry'} onClose={onClose} wide={880}>
      <div style={box}>{legend('Stage')}<div style={grid}>
        <Field label="Stage"><Sel blank={false} value={v.pipeline_stage} onChange={x => set('pipeline_stage', x)} options={STAGES.filter(s => s.id !== 'admitted' || stageOf(row) === 'admitted').map(s => [s.id, s.name])} /></Field>
        <Field label="Course applied for"><Sel value={v.course_interest} onChange={x => set('course_interest', x)} options={settings.courses.map(c => [c.name, c.name + (c.seats ? ` · ${c.seats} seats` : '')])} /></Field>
        <Field label="Next follow-up">{t('follow_up_date', '', 'date')}</Field>
        {v.pipeline_stage === 'dropped' && <Field label="Reason for dropping"><Sel value={p.drop_reason} onChange={x => setP('drop_reason', x)} options={settings.dropReasons} /></Field>}
      </div></div>
      <div style={box}>{legend('Student')}<div style={grid}>
        <Field label="Student name *">{t('student_name', 'As on the form')}</Field>
        <Field label="Gender"><Sel value={v.child_gender} onChange={x => set('child_gender', x)} options={['Boy', 'Girl']} /></Field>
        <Field label="Date of birth">{t('child_dob', '', 'date')}</Field>
        <Field label="Class now studying"><Sel value={v.current_class} onChange={x => set('current_class', x)} options={['Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Other']} /></Field>
        <Field label="Present school">{t('current_school')}</Field>
        <Field label="Category"><Sel value={p.category} onChange={x => setP('category', x)} options={['General', 'OBC', 'SC', 'ST']} /></Field>
        <Field label="Hostel"><Sel value={v.hostel_preference} onChange={x => set('hostel_preference', x)} options={['Boarder', 'Day Scholar']} /></Field>
        <Field label="IDP student"><label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, paddingTop: 8 }}><input type="checkbox" checked={!!p.idp} onChange={e => setP('idp', e.target.checked)} /> Special incentives</label></Field>
      </div></div>
      <div style={box}>{legend('Parent and contact')}<div style={grid}>
        <Field label="Parent / guardian">{t('parent_name')}</Field>
        <Field label="Relation"><Sel value={p.relation} onChange={x => setP('relation', x)} options={['Father', 'Mother', 'Guardian']} /></Field>
        <Field label="Mobile *">{t('phone', '10-digit mobile', 'tel')}</Field>
        <Field label="WhatsApp (if different)">{tp('whatsapp', '', 'tel')}</Field>
        <Field label="Address / village" wide>{t('address')}</Field>
        <Field label="How did they hear about us"><Sel value={v.source} onChange={x => set('source', x)} options={settings.sources} /></Field>
        <Field label="Inquiry date">{t('enquiry_date', '', 'date')}</Field>
      </div></div>
      <div style={box}>{legend('Form, test and result')}<div style={grid}>
        <Field label="Form No.">{tp('form_no', 'Given when the form is issued')}</Field>
        <Field label="Form fee ₹">{tp('form_fee', '', 'number')}</Field>
        <Field label="Receipt No.">{tp('receipt_no')}</Field>
        <Field label="Roll No.">{tp('roll_no', 'Given when the form is submitted')}</Field>
        <Field label="Marks">{tp('score', '', 'number')}</Field>
        <Field label="Out of">{tp('max_score', '', 'number')}</Field>
        <Field label="Result"><Sel value={p.result} onChange={x => setP('result', x)} options={['Selected', 'Wait-list', 'Not selected', 'Absent']} /></Field>
        <Field label="Fee concession %">{tp('concession', '', 'number')}</Field>
        <Field label="Concession note" wide>{tp('concession_note', 'e.g. merit rank 3, IDP incentive')}</Field>
      </div></div>
      <div style={box}>{legend('Notes')}
        <textarea style={{ ...inp, minHeight: 60 }} value={v.remarks || ''} onChange={e => set('remarks', e.target.value)} />
        {(p.log || []).length > 0 && <div style={{ marginTop: 10, fontSize: 12, color: SUB, display: 'grid', gap: 3 }}>
          {[...p.log].reverse().map((l, i) => <div key={i}><b style={{ color: NAVY }}>{l.at}</b> {l.msg}{l.by ? ` · ${l.by}` : ''}</div>)}
        </div>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" style={btn()} onClick={onClose}>Cancel</button>
        {canWrite && <button type="button" style={btn('primary')} onClick={save}>Save</button>}
      </div>
    </Modal>
  )
}

// ── Admit: creates the admissions row (GCC) ─────────────────────────────────────
function AdmitModal({ row, settings, session, sessionRows, onClose, onDone }) {
  const c = courseOf(settings, row.course_interest)
  const [v, setV] = useState({ gcc: '', course: c.erp || (COURSE_ORDER.includes(row.course_interest) ? row.course_interest : ''), batch: '', hostelType: row.hostel_preference || 'Boarder' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  useEffect(() => {
    supabase.from('admissions').select('gcc_no').order('gcc_no', { ascending: false }).limit(1)
      .then(({ data }) => setV(o => o.gcc ? o : { ...o, gcc: String((parseInt(data?.[0]?.gcc_no, 10) || 0) + 1) }))
  }, [])
  const lim = parseInt(c.seats, 10)
  const taken = admittedCount(sessionRows, row.course_interest, row.id)
  const batches = NEW_RECORD_BATCHES[v.course] || []
  const go = async () => {
    const gcc = parseInt(v.gcc, 10)
    if (!(gcc > 0)) { setMsg('Enter the GCC number.'); return }
    if (!v.course) { setMsg('Pick the ERP course this admission goes under.'); return }
    if (lim && taken >= lim && !window.confirm(`All ${lim} ${c.name} seats are already filled for ${session}. Admit anyway?`)) return
    setBusy(true); setMsg('')
    try {
      const { data: clash } = await supabase.from('admissions').select('gcc_no').eq('gcc_no', gcc).maybeSingle()
      if (clash) { setMsg(`GCC ${gcc} is already used.`); return }
      const ins = await supabase.from('admissions').insert(admissionRowFromEnquiry(row, { gcc, course: v.course, batch: v.batch, hostelType: v.hostelType, session })).select().single()
      if (ins.error) { setMsg(ins.error.code === '23505' ? `GCC ${gcc} is already used.` : 'Could not create the admission: ' + ins.error.message); return }
      const patch = stagePatch(row, 'admitted', { rows: sessionRows, settings, session, who: staffName() })
      patch.pipeline.log = [...patch.pipeline.log.slice(0, -1), { ...patch.pipeline.log.at(-1), msg: `${patch.pipeline.log.at(-1).msg} · GCC ${gcc}` }]
      const up = await supabase.from('reception_enquiries').update({ ...patch, admitted_gcc: gcc }).eq('id', row.id)
      if (up.error) { await supabase.from('admissions').delete().eq('gcc_no', gcc); setMsg('Could not update the enquiry, so nothing was created: ' + up.error.message); return }
      onDone(gcc)
    } finally { setBusy(false) }
  }
  return (
    <Modal title={`Admit ${row.student_name}`} onClose={onClose} wide={560}>
      <div style={{ fontSize: 13, color: SUB, marginBottom: 14 }}>
        Creates the admission record in Applications (status Admitted, session {session}). Fees, house and enrolment then continue there as usual.
        {lim ? <div style={{ marginTop: 6, fontWeight: 700, color: taken >= lim ? BAD : GOOD }}>{c.name}: {taken} of {lim} seats filled</div> : null}
      </div>
      <div style={{ ...grid, gridTemplateColumns: '1fr 1fr' }}>
        <Field label="GCC No."><input style={inp} value={v.gcc} onChange={e => setV({ ...v, gcc: e.target.value })} /></Field>
        <Field label="ERP course"><Sel value={v.course} onChange={x => setV({ ...v, course: x, batch: '' })} options={COURSE_ORDER} /></Field>
        <Field label="Batch">{batches.length ? <Sel value={v.batch} onChange={x => setV({ ...v, batch: x })} options={batches} /> : <input style={inp} value={v.batch} onChange={e => setV({ ...v, batch: e.target.value })} />}</Field>
        <Field label="Hostel"><Sel blank={false} value={v.hostelType} onChange={x => setV({ ...v, hostelType: x })} options={['Boarder', 'Day Scholar']} /></Field>
      </div>
      {msg && <div style={{ color: BAD, fontSize: 13, fontWeight: 600, marginTop: 12 }}>{msg}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <button type="button" style={btn()} onClick={onClose}>Cancel</button>
        <button type="button" style={btn('primary')} disabled={busy} onClick={go}>{busy ? 'Admitting…' : 'Admit and create GCC'}</button>
      </div>
    </Modal>
  )
}

// ── Settings for the session: seats, form prefix, dates ─────────────────────────
function SettingsModal({ settings, session, onClose, onSave }) {
  const [s, setS] = useState(() => JSON.parse(JSON.stringify(settings)))
  const setC = (i, k, x) => setS(o => ({ ...o, courses: o.courses.map((c, j) => j === i ? { ...c, [k]: x } : c) }))
  return (
    <Modal title={`Pipeline settings · ${session}`} onClose={onClose} wide={820}>
      <div style={{ ...grid, marginBottom: 16 }}>
        <Field label="Form No. prefix"><input style={inp} value={s.formPrefix} onChange={e => setS({ ...s, formPrefix: e.target.value })} /></Field>
        <Field label="Entrance test date"><input style={inp} type="date" value={s.testDate || ''} onChange={e => setS({ ...s, testDate: e.target.value })} /></Field>
        <Field label="OOPT date (Foundation)"><input style={inp} type="date" value={s.ooptDate || ''} onChange={e => setS({ ...s, ooptDate: e.target.value })} /></Field>
        <Field label="Result date"><input style={inp} type="date" value={s.resultDate || ''} onChange={e => setS({ ...s, resultDate: e.target.value })} /></Field>
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead><tr style={{ textAlign: 'left', color: SUB, fontSize: 11, textTransform: 'uppercase' }}><th>Course</th><th>Roll code</th><th>Seats</th><th>Selection</th><th>Admit under ERP course</th></tr></thead>
        <tbody>{s.courses.map((c, i) => (
          <tr key={i}>
            <td style={{ padding: 4 }}><input style={inp} value={c.name} onChange={e => setC(i, 'name', e.target.value)} /></td>
            <td style={{ padding: 4, width: 80 }}><input style={inp} value={c.code} onChange={e => setC(i, 'code', e.target.value.toUpperCase().slice(0, 2))} /></td>
            <td style={{ padding: 4, width: 90 }}><input style={inp} type="number" value={c.seats} onChange={e => setC(i, 'seats', e.target.value)} placeholder="No limit" /></td>
            <td style={{ padding: 4 }}><Sel blank={false} value={c.mode} onChange={x => setC(i, 'mode', x)} options={[['test', 'Entrance test'], ['oopt', 'Counselling + OOPT']]} /></td>
            <td style={{ padding: 4 }}><Sel value={c.erp} onChange={x => setC(i, 'erp', x)} options={COURSE_ORDER} /></td>
          </tr>))}
        </tbody>
      </table>
      <button type="button" style={{ ...btn(), marginTop: 8 }} onClick={() => setS({ ...s, courses: [...s.courses, { name: '', code: '', seats: '', mode: 'test', erp: '' }] })}>＋ Add course</button>
      <div style={{ fontSize: 12, color: SUB, marginTop: 10 }}>Leave Seats empty for no limit. Renaming a course does not rename enquiries already filed under the old name.</div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <button type="button" style={btn()} onClick={onClose}>Cancel</button>
        <button type="button" style={btn('primary')} onClick={() => onSave({ ...s, courses: s.courses.filter(c => c.name.trim()) })}>Save settings</button>
      </div>
    </Modal>
  )
}

// ── The page ────────────────────────────────────────────────────────────────────
export default function AdmissionPipeline({ canWrite = true, defaultSession = '', onAdmitted, onOpenGcc }) {
  const [sessions, setSessions] = useState([])
  const [activeName, setActiveName] = useState('')
  const [session, setSession] = useState(defaultSession)
  const [all, setAll] = useState([])
  const [settings, setSettings] = useState(mergeSettings())
  const [loading, setLoading] = useState(true)
  const [needsSql, setNeedsSql] = useState(false)
  const [view, setView] = useState('board')
  const [q, setQ] = useState('')
  const [course, setCourse] = useState('')
  const [onlyDue, setOnlyDue] = useState(false)
  const [editing, setEditing] = useState(null)
  const [admitting, setAdmitting] = useState(null)
  const [showSettings, setShowSettings] = useState(false)
  const [testCourse, setTestCourse] = useState('')
  const [toast, setToast] = useState(null)
  const [dragId, setDragId] = useState(null)
  const flash = (text, ok = true) => { setToast({ text, ok }); setTimeout(() => setToast(null), 3500) }

  useEffect(() => {
    supabase.from('admission_sessions').select('session_name, is_active').order('session_name', { ascending: false }).then(({ data }) => {
      const names = (data || []).map(s => s.session_name).filter(Boolean)
      setSessions(names)
      setActiveName((data || []).find(s => s.is_active)?.session_name || '')
      setSession(cur => cur || (data || []).find(s => s.is_active)?.session_name || names[0] || '')
    })
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    const out = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('reception_enquiries').select('*').order('created_at', { ascending: false }).range(from, from + 999)
      if (error) { flash('Could not load enquiries: ' + error.message, false); break }
      out.push(...(data || []))
      if (!data || data.length < 1000) break
    }
    const rows = out.filter(r => !r.deleted_at)
    setNeedsSql(rows.length > 0 && !('pipeline_stage' in rows[0]))
    setAll(rows)
    setLoading(false)
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the enquiries on open
  useEffect(() => { load() }, [load])
  useEffect(() => {
    const ch = supabase.channel('pipeline_enquiries').on('postgres_changes', { event: '*', schema: 'public', table: 'reception_enquiries' }, () => load()).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [load])

  useEffect(() => {
    if (!session) return
    supabase.from('admission_pipeline_settings').select('settings').eq('session', session).maybeSingle().then(({ data, error }) => {
      if (error && MISSING_COLS.test(error.message || '')) setNeedsSql(true)
      setSettings(mergeSettings(data?.settings))
    })
  }, [session])

  // Enquiries of this session. Open Reception enquiries that were never given a session (added at the desk since June of
  // the year before the session starts) show under the active session; they get the session the first time they move.
  const sessionRows = useMemo(() => {
    const start = parseInt(String(session).slice(0, 4), 10)
    const since = start ? `${start - 1}-06-01` : ''
    const isHome = session === (activeName || sessions[0] || session)
    return all.filter(r => r.session ? r.session === session
      : isHome && !r.pipeline_stage && !['Converted', 'Closed'].includes(r.status) && String(r.enquiry_date || r.created_at || '') >= since)
  }, [all, session, sessions, activeName])
  const t = today()
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return sessionRows.filter(r => (!course || r.course_interest === course)
      && (!onlyDue || (r.follow_up_date && r.follow_up_date <= t && !['admitted', 'dropped'].includes(stageOf(r))))
      && (!term || [r.student_name, r.parent_name, r.phone, r.pipeline?.form_no, r.pipeline?.roll_no, r.address].some(x => String(x || '').toLowerCase().includes(term))))
  }, [sessionRows, q, course, onlyDue, t])
  const dueCount = sessionRows.filter(r => r.follow_up_date && r.follow_up_date <= t && !['admitted', 'dropped'].includes(stageOf(r))).length

  const write = async (row, cols) => {
    const { error } = await supabase.from('reception_enquiries').update(cols).eq('id', row.id)
    if (error) { flash(MISSING_COLS.test(error.message) ? 'Run the pipeline SQL (20270118_admission_pipeline.sql) in Supabase first.' : 'Could not save: ' + error.message, false); return false }
    setAll(rs => rs.map(r => r.id === row.id ? { ...r, ...cols } : r))
    return true
  }

  const move = async (row, to) => {
    if (!canWrite) return
    if (to === 'admitted') { setAdmitting(row); return }
    if (stageOf(row) === 'admitted') { flash(`Already admitted (GCC ${row.admitted_gcc || '—'}). Change it in Applications.`, false); return }
    let extra = {}
    if (to === 'dropped') { const why = window.prompt('Reason for dropping:', settings.dropReasons[0]); if (why === null) return; extra = { drop_reason: why } }
    const patch = stagePatch(row, to, { rows: sessionRows, settings, session, who: staffName(), extra })
    if (await write(row, patch)) flash(`${row.student_name} → ${stageName(to)}${patch.pipeline.form_no && !row.pipeline?.form_no ? ` · Form ${patch.pipeline.form_no}` : ''}${patch.pipeline.roll_no && !row.pipeline?.roll_no ? ` · Roll ${patch.pipeline.roll_no}` : ''}`)
  }

  const saveEdit = async v => {
    const { id, pipeline_stage, ...rest } = v
    const base = { student_name: rest.student_name, parent_name: rest.parent_name, phone: rest.phone, child_gender: rest.child_gender || null, child_dob: rest.child_dob || null,
      current_class: rest.current_class || null, current_school: rest.current_school || null, address: rest.address || null, source: rest.source || null,
      enquiry_date: rest.enquiry_date || t, follow_up_date: rest.follow_up_date || null, course_interest: rest.course_interest || null,
      class_interest: rest.course_interest || rest.class_interest || null, hostel_preference: rest.hostel_preference || null, remarks: rest.remarks || null }
    if (!id) {
      const dup = all.find(r => digits(r.phone) === digits(base.phone) && (r.session || '') === session)
      if (dup && !window.confirm(`${base.phone} already has an enquiry this session (${dup.student_name}). Add another anyway?`)) return
      const row = { ...base, session, pipeline: rest.pipeline || {}, pipeline_stage: 'inquiry', status: 'New' }
      const patch = pipeline_stage !== 'inquiry' ? stagePatch(row, pipeline_stage, { rows: sessionRows, settings, session, who: staffName() }) : { pipeline: { ...row.pipeline, log: [{ at: t, by: staffName(), msg: 'Inquiry added' }] } }
      const { data, error } = await supabase.from('reception_enquiries').insert({ ...row, ...patch, stage_changed_at: new Date().toISOString() }).select().single()
      if (error) { flash(MISSING_COLS.test(error.message) ? 'Run the pipeline SQL (20270118_admission_pipeline.sql) in Supabase first.' : 'Could not save: ' + error.message, false); return }
      setAll(rs => [data, ...rs]); setEditing(null); flash('Inquiry added'); return
    }
    const old = all.find(r => r.id === id)
    if (pipeline_stage === 'admitted' && stageOf(old) !== 'admitted') { setEditing(null); setAdmitting({ ...old, ...base, pipeline: rest.pipeline }); return }
    const patch = pipeline_stage !== stageOf(old)
      ? stagePatch({ ...old, ...base, pipeline: rest.pipeline }, pipeline_stage, { rows: sessionRows, settings, session, who: staffName() })
      : { pipeline: rest.pipeline, status: receptionStatusFor(pipeline_stage, old.status) }
    if (await write(old, { ...base, ...patch })) { setEditing(null); flash('Saved') }
  }

  const saveSettings = async s => {
    const { error } = await supabase.from('admission_pipeline_settings').upsert({ session, settings: s, updated_by: staffName(), updated_at: new Date().toISOString() })
    if (error) { flash(MISSING_COLS.test(error.message) || /does not exist/.test(error.message) ? 'Run the pipeline SQL (20270118_admission_pipeline.sql) in Supabase first.' : 'Could not save settings: ' + error.message, false); return }
    setSettings(mergeSettings(s)); setShowSettings(false); flash('Settings saved')
  }

  // Bring in records typed into the offline tracker file (its "Backup" JSON).
  const importBackup = async file => {
    let recs
    try { const j = JSON.parse(await file.text()); recs = Array.isArray(j) ? j : j.records } catch { flash('That file is not a tracker backup (.json).', false); return }
    if (!Array.isArray(recs) || !recs.length) { flash('No records in that file.', false); return }
    const known = new Set(all.map(r => r.pipeline?.legacy_id).filter(Boolean))
    const rows = recs.filter(r => r && r.student && !known.has(r.id)).map(r => enquiryFromLegacy(r, session))
    if (!rows.length) { flash('Everything in that file is already here.'); return }
    const per = Object.entries(rows.reduce((m, r) => ({ ...m, [r.session]: (m[r.session] || 0) + 1 }), {})).map(([k, n]) => `${n} in ${k}`).join(', ')
    if (!window.confirm(`Add ${rows.length} record${rows.length > 1 ? 's' : ''} from the tracker file (${per})? Each keeps the session it has in the file.`)) return
    const { error } = await supabase.from('reception_enquiries').insert(rows)
    if (error) { flash(MISSING_COLS.test(error.message) ? 'Run the pipeline SQL (20270118_admission_pipeline.sql) in Supabase first.' : 'Import failed: ' + error.message, false); return }
    flash(`${rows.length} record${rows.length > 1 ? 's' : ''} imported`); load()
  }

  const exportCsv = () => {
    const cols = [['Stage', r => stageName(stageOf(r))], ['Course', r => r.course_interest], ['Student', r => r.student_name], ['Parent', r => r.parent_name], ['Mobile', r => r.phone],
      ['Form No', r => r.pipeline?.form_no], ['Roll No', r => r.pipeline?.roll_no], ['Marks', r => r.pipeline?.score], ['Rank', r => r.pipeline?.rank], ['Result', r => r.pipeline?.result],
      ['Concession %', r => r.pipeline?.concession], ['GCC', r => r.admitted_gcc], ['Source', r => r.source], ['Inquiry date', r => r.enquiry_date], ['Next follow-up', r => r.follow_up_date], ['Notes', r => r.remarks]]
    const q2 = x => `"${String(x ?? '').replace(/"/g, '""')}"`
    const csv = [cols.map(c => q2(c[0])).join(','), ...shown.map(r => cols.map(c => q2(c[1](r))).join(','))].join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = `GNSI-pipeline-${session}.csv`; a.click()
  }

  // ── numbers ──
  const funnel = STAGES.slice(0, 7).map((s, i) => ({ ...s, reached: sessionRows.filter(r => stageOf(r) !== 'dropped' ? STAGE_INDEX[stageOf(r)] >= i : (r.pipeline?.max_stage ?? 0) >= i).length, now: sessionRows.filter(r => stageOf(r) === s.id).length }))
  const top = Math.max(1, funnel[0].reached)

  const Card = ({ r }) => {
    const st = stageOf(r), i = STAGE_INDEX[st], p = r.pipeline || {}
    const due = r.follow_up_date && r.follow_up_date <= t && !['admitted', 'dropped'].includes(st)
    return (
      <div draggable={canWrite && st !== 'admitted'} onDragStart={() => setDragId(r.id)} onClick={() => setEditing(r)}
        style={{ background: '#fff', border: `1px solid ${due ? '#f5c26b' : LINE}`, borderRadius: 9, padding: '9px 10px', marginBottom: 8, cursor: 'pointer', fontSize: 12.5, boxShadow: '0 1px 2px rgba(11,30,61,.05)' }}>
        <div style={{ fontWeight: 800, color: NAVY }}>{r.student_name || '—'}</div>
        <div style={{ color: SUB, fontSize: 11.5 }}>{[r.course_interest, p.form_no, p.roll_no].filter(Boolean).join(' · ') || r.phone}</div>
        {(p.score != null && p.score !== '') && <div style={{ fontSize: 11.5 }}>Marks {p.score}{p.rank ? ` · Rank ${p.rank}` : ''}{p.result ? ` · ${p.result}` : ''}</div>}
        {r.admitted_gcc && <div style={{ fontSize: 11.5, fontWeight: 700, color: GOOD }}>GCC {r.admitted_gcc}</div>}
        {due && <div style={{ fontSize: 11, fontWeight: 700, color: '#a15c00' }}>Follow up {fmtDate(r.follow_up_date)}</div>}
        {canWrite && st !== 'admitted' && st !== 'dropped' && (
          <div style={{ display: 'flex', gap: 4, marginTop: 6 }} onClick={e => e.stopPropagation()}>
            {i > 0 && <button type="button" style={{ ...btn(), padding: '2px 8px', fontSize: 11 }} title="Back one stage" onClick={() => move(r, STAGES[i - 1].id)}>‹</button>}
            <button type="button" style={{ ...btn(i === 5 ? 'gold' : 'plain'), padding: '2px 8px', fontSize: 11, flex: 1 }} onClick={() => move(r, STAGES[i + 1].id)}>{i === 5 ? 'Admit' : `→ ${STAGES[i + 1].name}`}</button>
            <button type="button" style={{ ...btn(), padding: '2px 8px', fontSize: 11 }} title="Drop" onClick={() => move(r, 'dropped')}>✕</button>
          </div>)}
        {r.admitted_gcc && onOpenGcc && <button type="button" style={{ ...btn(), padding: '2px 8px', fontSize: 11, marginTop: 6 }} onClick={e => { e.stopPropagation(); onOpenGcc(r.admitted_gcc) }}>Open admission</button>}
      </div>
    )
  }

  // Test & results for one course
  const tc = testCourse || settings.courses[0]?.name || ''
  const candidates = sessionRows.filter(r => r.course_interest === tc && STAGE_INDEX[stageOf(r)] >= STAGE_INDEX.form_submitted && stageOf(r) !== 'dropped')
    .sort((a, b) => String(a.pipeline?.roll_no || '').localeCompare(String(b.pipeline?.roll_no || '')))
  const ranks = rankByMarks(candidates)
  const setMarks = (r, score) => write(r, { pipeline: { ...(r.pipeline || {}), score } })
  const saveRanks = async () => {
    for (const r of candidates) { const rank = ranks.get(r.id) || null; if ((r.pipeline?.rank || null) !== rank) await write(r, { pipeline: { ...(r.pipeline || {}), rank } }) }
    flash('Ranks saved')
  }
  const selectTop = async () => {
    const n = parseInt(window.prompt(`Mark how many top-ranked ${tc} candidates as Selected? (Others with marks become Wait-list.)`, courseOf(settings, tc).seats || ''), 10)
    if (!(n > 0)) return
    for (const r of candidates) {
      const rank = ranks.get(r.id); if (!rank) continue
      const result = rank <= n ? 'Selected' : 'Wait-list'
      const p = { ...(r.pipeline || {}), rank, result }
      const cols = STAGE_INDEX[stageOf(r)] < STAGE_INDEX.result ? stagePatch({ ...r, pipeline: p }, 'result', { rows: sessionRows, settings, session, who: staffName() }) : { pipeline: p }
      await write(r, cols)
    }
    flash(`Top ${n} marked Selected`)
  }

  const tabs = [['board', 'Board'], ['list', 'List'], ['test', 'Test & results']]
  return (
    <div style={{ fontFamily: font, color: NAVY, padding: '14px 0 40px' }}>
      {needsSql && (
        <div style={{ background: '#fff7e6', border: '1px solid #f5c26b', borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 13 }}>
          <b>One-time setup:</b> run <code>supabase/migrations/20270118_admission_pipeline.sql</code> in Supabase → SQL editor. Until then the pipeline can show enquiries but cannot save stages.
        </div>)}
      {/* toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <select style={{ ...inp, width: 'auto', fontWeight: 800 }} value={session} onChange={e => setSession(e.target.value)} title="Admission session">
          {[...new Set([session, ...sessions].filter(Boolean))].map(s => <option key={s} value={s}>Session {s}</option>)}
        </select>
        <select style={{ ...inp, width: 'auto' }} value={course} onChange={e => setCourse(e.target.value)}>
          <option value="">All courses</option>{settings.courses.map(c => <option key={c.name}>{c.name}</option>)}
        </select>
        <input style={{ ...inp, width: 220 }} placeholder="Search name, mobile, form / roll no" value={q} onChange={e => setQ(e.target.value)} />
        <button type="button" style={{ ...btn(), borderColor: onlyDue ? '#f5c26b' : LINE, background: onlyDue ? '#fff7e6' : '#fff' }} onClick={() => setOnlyDue(v => !v)}>Follow-ups due {dueCount ? `(${dueCount})` : ''}</button>
        <div style={{ display: 'flex', gap: 4, marginLeft: 'auto', flexWrap: 'wrap' }}>
          {tabs.map(([k, l]) => <button key={k} type="button" style={view === k ? btn('primary') : btn()} onClick={() => setView(k)}>{l}</button>)}
          <button type="button" style={btn()} onClick={exportCsv}>Export CSV</button>
          {canWrite && <label style={{ ...btn(), display: 'inline-block' }} title="Bring in records from the offline tracker file (Settings → Backup there)">Import tracker backup<input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importBackup(f) }} /></label>}
          {canWrite && <button type="button" style={btn()} onClick={() => setShowSettings(true)}>Settings</button>}
          {canWrite && <button type="button" style={btn('gold')} onClick={() => setEditing({ pipeline: {}, enquiry_date: t, pipeline_stage: 'inquiry', status: 'New' })}>＋ New inquiry</button>}
        </div>
      </div>

      {/* funnel and seats */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12, marginBottom: 14 }}>
        <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, background: '#fff' }}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Funnel · {session || '—'}</div>
          {funnel.map(f => (
            <div key={f.id} style={{ display: 'grid', gridTemplateColumns: '150px 1fr 70px', alignItems: 'center', gap: 8, fontSize: 12.5, marginBottom: 4 }}>
              <span>{f.name}</span>
              <div style={{ background: SOFT, borderRadius: 99, height: 9 }}><div style={{ width: `${(f.reached / top) * 100}%`, background: f.color, height: 9, borderRadius: 99 }} /></div>
              <span style={{ textAlign: 'right', fontWeight: 700 }}>{f.reached}{f.now ? <span style={{ color: SUB, fontWeight: 500 }}> ({f.now})</span> : null}</span>
            </div>))}
          <div style={{ fontSize: 11, color: SUB, marginTop: 4 }}>Reached the stage (now in it). Dropped: {sessionRows.filter(r => stageOf(r) === 'dropped').length}</div>
        </div>
        <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, background: '#fff' }}>
          <div style={{ fontWeight: 800, marginBottom: 8 }}>Seats filled</div>
          {settings.courses.map(c => {
            const ad = admittedCount(sessionRows, c.name), lim = parseInt(c.seats, 10)
            const inPipe = sessionRows.filter(r => r.course_interest === c.name && !['admitted', 'dropped'].includes(stageOf(r))).length
            return (
              <div key={c.name} style={{ marginBottom: 7, fontSize: 12.5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{c.name}</b><span>{ad}{lim ? ` / ${lim}` : ''}</span></div>
                {lim ? <div style={{ background: SOFT, borderRadius: 99, height: 7 }}><div style={{ width: `${Math.min(100, (ad / lim) * 100)}%`, background: ad >= lim ? BAD : GOOD, height: 7, borderRadius: 99 }} /></div> : null}
                <div style={{ fontSize: 11, color: SUB }}>{lim ? `${Math.max(0, lim - ad)} left · ` : 'No seat limit · '}{inPipe} in pipeline</div>
              </div>)
          })}
        </div>
      </div>

      {loading ? <div style={{ color: SUB, padding: 20 }}>Loading enquiries…</div>
        : view === 'board' ? (
          <div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(210px, 1fr)', gap: 10, overflowX: 'auto', paddingBottom: 8 }}>
            {STAGES.map(s => {
              const items = shown.filter(r => stageOf(r) === s.id)
              return (
                <div key={s.id} onDragOver={e => e.preventDefault()} onDrop={() => { const r = all.find(x => x.id === dragId); setDragId(null); if (r && stageOf(r) !== s.id) move(r, s.id) }}
                  style={{ background: SOFT, borderRadius: 12, padding: 8, minHeight: 200, borderTop: `3px solid ${s.color}` }}>
                  <div style={{ fontSize: 12, fontWeight: 800, margin: '2px 2px 8px', display: 'flex', justifyContent: 'space-between' }}><span>{s.name}</span><span style={{ color: SUB }}>{items.length}</span></div>
                  {items.slice(0, 150).map(r => <Card key={r.id} r={r} />)}
                  {items.length > 150 && <div style={{ fontSize: 11, color: SUB }}>+{items.length - 150} more · use List</div>}
                </div>)
            })}
          </div>)
        : view === 'list' ? (
          <div style={{ overflowX: 'auto', border: `1px solid ${LINE}`, borderRadius: 12, background: '#fff' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead><tr style={{ background: SOFT, textAlign: 'left' }}>{['Student', 'Course', 'Stage', 'Mobile', 'Form', 'Roll', 'Marks', 'Result', 'Follow-up', 'Source', ''].map(h => <th key={h} style={{ padding: '8px 10px', fontSize: 11, color: SUB, textTransform: 'uppercase' }}>{h}</th>)}</tr></thead>
              <tbody>{shown.map(r => (
                <tr key={r.id} style={{ borderTop: `1px solid ${LINE}` }}>
                  <td style={{ padding: '7px 10px', fontWeight: 700, cursor: 'pointer' }} onClick={() => setEditing(r)}>{r.student_name}<div style={{ fontWeight: 400, color: SUB, fontSize: 11 }}>{r.parent_name}</div></td>
                  <td style={{ padding: '7px 10px' }}>{r.course_interest || '—'}</td>
                  <td style={{ padding: '7px 10px' }}>{canWrite && stageOf(r) !== 'admitted'
                    ? <select style={{ ...inp, padding: '4px 6px', width: 'auto' }} value={stageOf(r)} onChange={e => move(r, e.target.value)}>{STAGES.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                    : <span>{stageName(stageOf(r))}{r.admitted_gcc ? ` · GCC ${r.admitted_gcc}` : ''}</span>}</td>
                  <td style={{ padding: '7px 10px' }}><a href={`tel:${digits(r.phone)}`}>{r.phone}</a></td>
                  <td style={{ padding: '7px 10px' }}>{r.pipeline?.form_no || ''}</td>
                  <td style={{ padding: '7px 10px' }}>{r.pipeline?.roll_no || ''}</td>
                  <td style={{ padding: '7px 10px' }}>{r.pipeline?.score ?? ''}</td>
                  <td style={{ padding: '7px 10px' }}>{r.pipeline?.result || ''}</td>
                  <td style={{ padding: '7px 10px', color: r.follow_up_date && r.follow_up_date <= t ? '#a15c00' : undefined }}>{fmtDate(r.follow_up_date)}</td>
                  <td style={{ padding: '7px 10px' }}>{r.source || ''}</td>
                  <td style={{ padding: '7px 10px' }}><a target="_blank" rel="noreferrer" href={`https://wa.me/91${digits(r.pipeline?.whatsapp || r.phone)}`}>WhatsApp</a></td>
                </tr>))}
                {!shown.length && <tr><td colSpan={11} style={{ padding: 20, color: SUB }}>No enquiries for this session{course ? ` in ${course}` : ''} yet.</td></tr>}
              </tbody>
            </table>
          </div>)
        : (
          <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, background: '#fff', padding: 14 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
              <select style={{ ...inp, width: 'auto', fontWeight: 700 }} value={tc} onChange={e => setTestCourse(e.target.value)}>{settings.courses.map(c => <option key={c.name}>{c.name}</option>)}</select>
              <span style={{ fontSize: 12.5, color: SUB }}>{courseOf(settings, tc).mode === 'oopt' ? 'Counselling + OOPT' : 'Entrance test'}{(courseOf(settings, tc).mode === 'oopt' ? settings.ooptDate : settings.testDate) ? ` on ${fmtDate(courseOf(settings, tc).mode === 'oopt' ? settings.ooptDate : settings.testDate)}` : ' · date to be announced'} · {candidates.length} candidates</span>
              {canWrite && <><button type="button" style={{ ...btn(), marginLeft: 'auto' }} onClick={saveRanks}>Save ranks</button><button type="button" style={btn('gold')} onClick={selectTop}>Mark top N selected</button></>}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead><tr style={{ background: SOFT, textAlign: 'left' }}>{['Roll', 'Student', 'Form', 'Marks', 'Rank', 'Result', 'Stage'].map(h => <th key={h} style={{ padding: '8px 10px', fontSize: 11, color: SUB, textTransform: 'uppercase' }}>{h}</th>)}</tr></thead>
              <tbody>{candidates.map(r => (
                <tr key={r.id} style={{ borderTop: `1px solid ${LINE}` }}>
                  <td style={{ padding: '6px 10px', fontWeight: 700 }}>{r.pipeline?.roll_no}</td>
                  <td style={{ padding: '6px 10px' }}>{r.student_name}</td>
                  <td style={{ padding: '6px 10px' }}>{r.pipeline?.form_no}</td>
                  <td style={{ padding: '6px 10px', width: 90 }}>{canWrite ? <input style={{ ...inp, padding: '4px 6px' }} type="number" defaultValue={r.pipeline?.score ?? ''} onBlur={e => { if (String(e.target.value) !== String(r.pipeline?.score ?? '')) setMarks(r, e.target.value === '' ? null : Number(e.target.value)) }} /> : r.pipeline?.score}</td>
                  <td style={{ padding: '6px 10px' }}>{ranks.get(r.id) || ''}</td>
                  <td style={{ padding: '6px 10px' }}>{canWrite ? <Sel value={r.pipeline?.result} onChange={x => write(r, { pipeline: { ...(r.pipeline || {}), result: x } })} options={['Selected', 'Wait-list', 'Not selected', 'Absent']} /> : r.pipeline?.result}</td>
                  <td style={{ padding: '6px 10px' }}>{stageName(stageOf(r))}</td>
                </tr>))}
                {!candidates.length && <tr><td colSpan={7} style={{ padding: 20, color: SUB }}>No submitted forms in {tc} yet. Candidates appear here once their form is submitted (they get a roll number then).</td></tr>}
              </tbody>
            </table>
          </div>)}

      {editing && <EditModal row={editing} settings={settings} canWrite={canWrite} onClose={() => setEditing(null)} onSave={saveEdit} />}
      {admitting && <AdmitModal row={admitting} settings={settings} session={session} sessionRows={sessionRows} onClose={() => setAdmitting(null)}
        onDone={gcc => { setAdmitting(null); flash(`Admitted · GCC ${gcc} created in Applications`); load(); onAdmitted?.(gcc) }} />}
      {showSettings && <SettingsModal settings={settings} session={session} onClose={() => setShowSettings(false)} onSave={saveSettings} />}
      {toast && createPortal(<div style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', background: toast.ok ? NAVY : BAD, color: '#fff', padding: '10px 18px', borderRadius: 10, fontSize: 13, fontWeight: 700, zIndex: 10000, fontFamily: font }}>{toast.text}</div>, document.body)}
    </div>
  )
}
