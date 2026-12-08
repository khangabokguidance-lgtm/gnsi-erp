// AdmissionPipeline.jsx — Admissions → Pipeline
//
// Follows every Reception enquiry of one admission session, step by step:
//   1 Inquiry → 2 Form taken records → 3 Form submission → 4 Entrance admit card → 5 OMR check → 6 Question maker
//   → 7 Result out → 8 Admission form & prospectus (to the parent's WhatsApp) → Admitted
// A Guidance links panel holds the institute's links; every WhatsApp message to parents uses them.
// The data is the ERP's own `reception_enquiries` (so Reception, Student 360° and the follow-up lists see the same
// people); "Admit" creates the normal `admissions` row (GCC) that then goes to fees and enrolment as usual.
// Rules (numbering, ranks, the admission row) are in lib/admissionPipeline.js. Needs 20270118_admission_pipeline.sql.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import { NEW_RECORD_BATCHES, COURSE_ORDER } from './courseMap'
import {
  STAGES, STAGE_INDEX, STEPS, LINK_FIELDS, stageName, mergeSettings, courseOf, stageOf, reached, stagePatch, admittedCount,
  rankByMarks, admissionRowFromEnquiry, enquiryFromLegacy, receptionStatusFor, digits, scoreOmr, cleanAnswers, fillTemplate,
  linksMessage, waLink, niceDate,
} from './lib/admissionPipeline'
import { printAdmitCards, printOmrSheets, printMeritList } from './admissionPipelinePrint'
import { getSettings as getWebsiteSettings, uploadWebsiteImage } from './websiteApi'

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

// ── Settings for the session: dates, courses & seats, paper pattern, links, WhatsApp messages ───────────────
function SettingsModal({ settings, session, onClose, onSave, initialTab = 'dates' }) {
  const [s, setS] = useState(() => JSON.parse(JSON.stringify(settings)))
  const [tab, setTab] = useState(initialTab)
  const [uploading, setUploading] = useState('')
  const setC = (i, k, x) => setS(o => ({ ...o, courses: o.courses.map((c, j) => j === i ? { ...c, [k]: x } : c) }))
  const setL = (k, x) => setS(o => ({ ...o, links: { ...o.links, [k]: x } }))
  const upload = async (k, file) => {
    setUploading(k)
    const { url, error } = await uploadWebsiteImage(file, `admission/${String(session).replace(/[^0-9-]/g, '')}`)
    setUploading('')
    if (error || !url) { alert('Upload failed: ' + (error?.message || 'no link returned')); return }
    setL(k, url)
  }
  const tabs = [['dates', 'Dates & test'], ['courses', 'Courses & seats'], ['links', 'Guidance links'], ['messages', 'WhatsApp messages']]
  const d = (k, label, type = 'text', ph = '') => <Field label={label}><input style={inp} type={type} value={s[k] || ''} placeholder={ph} onChange={e => setS({ ...s, [k]: e.target.value })} /></Field>
  return (
    <Modal title={`Pipeline settings · ${session}`} onClose={onClose} wide={900}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        {tabs.map(([k, l]) => <button key={k} type="button" style={tab === k ? btn('primary') : btn()} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'dates' && <div style={grid}>
        {d('formPrefix', 'Form No. prefix')}{d('formsFrom', 'Forms available from', 'text', '10 Dec 2026')}{d('lastDate', 'Last date to submit', 'text', '25 Dec 2026')}
        {d('testDate', 'Entrance test date', 'date')}{d('ooptDate', 'OOPT date (Foundation)', 'date')}{d('resultDate', 'Result date', 'date')}
        {d('testTime', 'Test time', 'text', '10:00 AM')}{d('reportingTime', 'Reporting time', 'text', '9:30 AM')}{d('venue', 'Test centre')}
        {d('classesBegin', 'Classes begin', 'text', '1st week of January 2027')}
      </div>}
      {tab === 'courses' && <>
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
        <button type="button" style={{ ...btn(), marginTop: 8 }} onClick={() => setS({ ...s, courses: [...s.courses, { name: '', code: '', seats: '', mode: 'test', erp: '', paper: { questions: 100, marks: 1, negative: 0, duration: 120, key: '' } }] })}>＋ Add course</button>
        <div style={{ fontSize: 12, color: SUB, marginTop: 10 }}>Leave Seats empty for no limit. The paper pattern and answer key are set in step 6 and step 5.</div>
      </>}
      {tab === 'links' && <>
        <div style={{ fontSize: 12.5, color: SUB, marginBottom: 12 }}>These links go into the Guidance links panel and into WhatsApp messages to parents. Facebook, Instagram, YouTube and the brochure come from Website Manager → Settings when left empty here. Upload the prospectus and admission form PDFs to get a link parents can open.</div>
        <div style={{ ...grid, gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
          {LINK_FIELDS.map(([k, label]) => (
            <Field key={k} label={label}>
              <div style={{ display: 'flex', gap: 6 }}>
                <input style={inp} value={s.links?.[k] || ''} onChange={e => setL(k, e.target.value)} placeholder={k.startsWith('phone') ? '+91 …' : 'https://…'} />
                {(k === 'prospectus' || k === 'admissionForm') && <label style={{ ...btn(), whiteSpace: 'nowrap' }}>{uploading === k ? '…' : 'Upload PDF'}<input type="file" accept="application/pdf" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(k, f) }} /></label>}
              </div>
            </Field>))}
        </div>
      </>}
      {tab === 'messages' && <>
        <div style={{ fontSize: 12.5, color: SUB, marginBottom: 12 }}>Words in braces are filled in for each student: {'{parent} {student} {course} {session} {formNo} {rollNo} {testName} {testDate} {testTime} {reportingTime} {venue} {score} {rank} {result} {resultDate} {formsFrom} {lastDate} {classesBegin} {gcc}'} and every link: {LINK_FIELDS.map(([k]) => `{${k}}`).join(' ')}. A line whose link is empty is left out.</div>
        {STAGES.map(st => (
          <Field key={st.id} label={st.name} wide>
            <textarea style={{ ...inp, minHeight: 74, marginBottom: 10 }} value={s.templates?.[st.id] || ''} onChange={e => setS({ ...s, templates: { ...s.templates, [st.id]: e.target.value } })} />
          </Field>))}
      </>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <button type="button" style={btn()} onClick={onClose}>Cancel</button>
        <button type="button" style={btn('primary')} onClick={() => onSave({ ...s, courses: s.courses.filter(c => c.name.trim()) })}>Save settings</button>
      </div>
    </Modal>
  )
}

// ── Guidance links: every institute link in one place, to open, copy or share ──────────────────────────
function LinksModal({ settings, onClose, onEdit, canWrite }) {
  const L = settings.links || {}
  const [copied, setCopied] = useState('')
  const copy = (k, v) => { navigator.clipboard?.writeText(v).then(() => { setCopied(k); setTimeout(() => setCopied(''), 1500) }, () => {}) }
  const missing = LINK_FIELDS.filter(([k]) => !L[k]).map(([, l]) => l)
  return (
    <Modal title="Guidance links" onClose={onClose} wide={680}>
      <div style={{ display: 'grid', gap: 6 }}>
        {LINK_FIELDS.filter(([k]) => L[k]).map(([k, label]) => {
          const isPhone = k.startsWith('phone'), href = isPhone ? `tel:${L[k].replace(/[^\d+]/g, '')}` : L[k]
          return (
            <div key={k} style={{ display: 'grid', gridTemplateColumns: '150px 1fr auto auto', gap: 8, alignItems: 'center', fontSize: 13, padding: '6px 0', borderBottom: `1px solid ${LINE}` }}>
              <b>{label}</b>
              <a href={href} target="_blank" rel="noreferrer" style={{ color: '#185FA5', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{L[k]}</a>
              <button type="button" style={{ ...btn(), padding: '3px 10px', fontSize: 11.5 }} onClick={() => copy(k, L[k])}>{copied === k ? 'Copied' : 'Copy'}</button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`${label}: ${L[k]}`)}`} target="_blank" rel="noreferrer" style={{ ...btn(), padding: '3px 10px', fontSize: 11.5, textDecoration: 'none', color: '#128c7e' }}>WhatsApp</a>
            </div>)
        })}
      </div>
      {missing.length > 0 && <div style={{ fontSize: 12, color: '#a15c00', marginTop: 10 }}>Not set yet: {missing.join(', ')}.{canWrite ? ' Add them in Settings → Guidance links.' : ''}</div>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
        <button type="button" style={btn()} onClick={() => copy('all', linksMessage(L))}>{copied === 'all' ? 'Copied' : 'Copy all'}</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(linksMessage(L))}`} target="_blank" rel="noreferrer" style={{ ...btn('primary'), textDecoration: 'none', background: '#128c7e', borderColor: '#128c7e' }}>Share all on WhatsApp</a>
        {canWrite && <button type="button" style={btn()} onClick={onEdit}>Edit links</button>}
      </div>
    </Modal>
  )
}

// One step's table. Kept outside the page so its rows are not re-created (and inputs not reset) on every render.
function Table({ heads, rows, render, empty }) {
  return (
    <div style={{ overflowX: 'auto', border: `1px solid ${LINE}`, borderRadius: 12, background: '#fff' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
        <thead><tr style={{ background: SOFT, textAlign: 'left' }}>{heads.map(h => <th key={h} style={{ padding: '8px 10px', fontSize: 11, color: SUB, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(r => <tr key={r.id} style={{ borderTop: `1px solid ${LINE}` }}>{render(r)}</tr>)}
          {!rows.length && <tr><td colSpan={heads.length} style={{ padding: 20, color: SUB }}>{empty}</td></tr>}
        </tbody>
      </table>
    </div>)
}

// ── The page ────────────────────────────────────────────────────────────────────
export default function AdmissionPipeline({ canWrite = true, defaultSession = '', onAdmitted, onOpenGcc, onNavigate }) {
  const [sessions, setSessions] = useState([])
  const [activeName, setActiveName] = useState('')
  const [session, setSession] = useState(defaultSession)
  const [all, setAll] = useState([])
  const [site, setSite] = useState({})
  const [saved, setSaved] = useState(null)
  const [loading, setLoading] = useState(true)
  const [needsSql, setNeedsSql] = useState(false)
  const [view, setView] = useState('inquiry')       // a step id, or 'overview'
  const [q, setQ] = useState('')
  const [course, setCourse] = useState('')
  const [onlyDue, setOnlyDue] = useState(false)
  const [editing, setEditing] = useState(null)
  const [admitting, setAdmitting] = useState(null)
  const [showSettings, setShowSettings] = useState(null)   // null | settings tab id
  const [showLinks, setShowLinks] = useState(false)
  const [testCourse, setTestCourse] = useState('')
  const [toast, setToast] = useState(null)
  const [dragId, setDragId] = useState(null)
  const flash = (text, ok = true) => { setToast({ text, ok }); setTimeout(() => setToast(null), 3500) }
  const settings = useMemo(() => mergeSettings(saved, site), [saved, site])

  useEffect(() => {
    supabase.from('admission_sessions').select('session_name, is_active').order('session_name', { ascending: false }).then(({ data }) => {
      const names = (data || []).map(s => s.session_name).filter(Boolean)
      setSessions(names)
      setActiveName((data || []).find(s => s.is_active)?.session_name || '')
      setSession(cur => cur || (data || []).find(s => s.is_active)?.session_name || names[0] || '')
    })
    getWebsiteSettings().then(setSite, () => {})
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
      setSaved(data?.settings || null)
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
  const isDue = r => r.follow_up_date && r.follow_up_date <= t && !['admitted', 'dropped'].includes(stageOf(r))
  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return sessionRows.filter(r => (!course || r.course_interest === course) && (!onlyDue || isDue(r))
      && (!term || [r.student_name, r.parent_name, r.phone, r.pipeline?.form_no, r.pipeline?.roll_no, r.address].some(x => String(x || '').toLowerCase().includes(term))))
  }, [sessionRows, q, course, onlyDue, t]) // eslint-disable-line react-hooks/exhaustive-deps
  const dueCount = sessionRows.filter(isDue).length

  const sqlMsg = 'Run the pipeline SQL (20270118_admission_pipeline.sql) in Supabase first.'
  const write = async (row, cols) => {
    const { error } = await supabase.from('reception_enquiries').update(cols).eq('id', row.id)
    if (error) { flash(MISSING_COLS.test(error.message) ? sqlMsg : 'Could not save: ' + error.message, false); return false }
    setAll(rs => rs.map(r => r.id === row.id ? { ...r, ...cols } : r))
    return true
  }
  const setP = (row, fields) => write(row, { pipeline: { ...(row.pipeline || {}), ...fields } })

  const move = async (row, to, { quiet = false, extra = {} } = {}) => {
    if (!canWrite) return false
    if (to === 'admitted') { setAdmitting(row); return false }
    if (stageOf(row) === 'admitted') { flash(`Already admitted (GCC ${row.admitted_gcc || '—'}). Change it in Applications.`, false); return false }
    if (to === 'dropped') { const why = window.prompt('Reason for dropping:', settings.dropReasons[0]); if (why === null) return false; extra = { ...extra, drop_reason: why } }
    const patch = stagePatch(row, to, { rows: sessionRows, settings, session, who: staffName(), extra })
    const ok = await write(row, patch)
    if (ok && !quiet) flash(`${row.student_name} → ${stageName(to)}${patch.pipeline.form_no && !row.pipeline?.form_no ? ` · Form ${patch.pipeline.form_no}` : ''}${patch.pipeline.roll_no && !row.pipeline?.roll_no ? ` · Roll ${patch.pipeline.roll_no}` : ''}`)
    return ok
  }

  // WhatsApp to the parent with the stage's message; `stage` picks the template.
  const wa = (row, stage) => waLink(row.pipeline?.whatsapp || row.phone, fillTemplate(settings.templates[stage], row, { settings, session }))
  // Sending also records the date; `advanceTo` moves the student on in the same save (so nothing is overwritten).
  const waBtn = (row, stage, label = 'WhatsApp', advanceTo) => (
    <a href={wa(row, stage)} target="_blank" rel="noreferrer"
      onClick={() => { const extra = { wa_sent: { ...(row.pipeline?.wa_sent || {}), [stage]: t } }; if (canWrite && advanceTo && !reached(row, advanceTo)) move(row, advanceTo, { quiet: true, extra }); else if (canWrite) setP(row, extra) }}
      style={{ ...btn(), padding: '3px 9px', fontSize: 11.5, textDecoration: 'none', color: '#128c7e', borderColor: '#9fd9cf', display: 'inline-block' }}>
      {row.pipeline?.wa_sent?.[stage] ? '✓ ' : ''}{label}
    </a>)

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
      if (error) { flash(MISSING_COLS.test(error.message) ? sqlMsg : 'Could not save: ' + error.message, false); return }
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
    if (error) { flash(MISSING_COLS.test(error.message) || /does not exist/.test(error.message) ? sqlMsg : 'Could not save settings: ' + error.message, false); return false }
    setSaved(s); flash('Settings saved'); return true
  }
  const saveCourse = (name, fields) => saveSettings({ ...settings, courses: settings.courses.map(c => c.name === name ? { ...c, ...fields } : c) })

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
    if (error) { flash(MISSING_COLS.test(error.message) ? sqlMsg : 'Import failed: ' + error.message, false); return }
    flash(`${rows.length} record${rows.length > 1 ? 's' : ''} imported`); load()
  }

  const exportCsv = () => {
    const cols = [['Stage', r => stageName(stageOf(r))], ['Course', r => r.course_interest], ['Student', r => r.student_name], ['Parent', r => r.parent_name], ['Mobile', r => r.phone],
      ['Form No', r => r.pipeline?.form_no], ['Form fee', r => r.pipeline?.form_fee], ['Receipt No', r => r.pipeline?.receipt_no], ['Roll No', r => r.pipeline?.roll_no],
      ['Marks', r => r.pipeline?.score], ['Rank', r => r.pipeline?.rank], ['Result', r => r.pipeline?.result],
      ['Concession %', r => r.pipeline?.concession], ['GCC', r => r.admitted_gcc], ['Source', r => r.source], ['Inquiry date', r => r.enquiry_date], ['Next follow-up', r => r.follow_up_date], ['Notes', r => r.remarks]]
    const q2 = x => `"${String(x ?? '').replace(/"/g, '""')}"`
    const csv = [cols.map(c => q2(c[0])).join(','), ...shown.map(r => cols.map(c => q2(c[1](r))).join(','))].join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = `GNSI-pipeline-${session}.csv`; a.click()
  }

  // ── numbers ──
  const atStage = id => shown.filter(r => stageOf(r) === id)
  const funnel = STAGES.slice(0, 8).map((s, i) => ({ ...s, reached: sessionRows.filter(r => stageOf(r) !== 'dropped' ? STAGE_INDEX[stageOf(r)] >= i : (r.pipeline?.max_stage ?? 0) >= i).length, now: sessionRows.filter(r => stageOf(r) === s.id).length }))
  const top = Math.max(1, funnel[0].reached)

  const card = r => {
    const st = stageOf(r), i = STAGE_INDEX[st], p = r.pipeline || {}
    return (
      <div draggable={canWrite && st !== 'admitted'} onDragStart={() => setDragId(r.id)} onClick={() => setEditing(r)}
        style={{ background: '#fff', border: `1px solid ${isDue(r) ? '#f5c26b' : LINE}`, borderRadius: 9, padding: '9px 10px', marginBottom: 8, cursor: 'pointer', fontSize: 12.5, boxShadow: '0 1px 2px rgba(11,30,61,.05)' }}>
        <div style={{ fontWeight: 800, color: NAVY }}>{r.student_name || '—'}</div>
        <div style={{ color: SUB, fontSize: 11.5 }}>{[r.course_interest, p.form_no, p.roll_no].filter(Boolean).join(' · ') || r.phone}</div>
        {(p.score != null && p.score !== '') && <div style={{ fontSize: 11.5 }}>Marks {p.score}{p.rank ? ` · Rank ${p.rank}` : ''}{p.result ? ` · ${p.result}` : ''}</div>}
        {r.admitted_gcc && <div style={{ fontSize: 11.5, fontWeight: 700, color: GOOD }}>GCC {r.admitted_gcc}</div>}
        {isDue(r) && <div style={{ fontSize: 11, fontWeight: 700, color: '#a15c00' }}>Follow up {fmtDate(r.follow_up_date)}</div>}
        {canWrite && st !== 'admitted' && st !== 'dropped' && (
          <div style={{ display: 'flex', gap: 4, marginTop: 6 }} onClick={e => e.stopPropagation()}>
            <button type="button" style={{ ...btn(i === 6 ? 'gold' : 'plain'), padding: '2px 8px', fontSize: 11, flex: 1 }} onClick={() => move(r, STAGES[i + 1].id)}>{i === 6 ? 'Admit' : `→ ${STAGES[i + 1].name}`}</button>
          </div>)}
      </div>
    )
  }

  // ── shared bits for the step tables ──
  const td = { padding: '7px 10px', verticalAlign: 'middle' }
  const small = { ...btn(), padding: '3px 9px', fontSize: 11.5 }
  const smallGo = { ...btn('primary'), padding: '3px 9px', fontSize: 11.5 }
  const who = r => <td style={{ ...td, fontWeight: 700, cursor: 'pointer' }} onClick={() => setEditing(r)}>{r.student_name}<div style={{ fontWeight: 400, color: SUB, fontSize: 11 }}>{[r.parent_name, r.phone].filter(Boolean).join(' · ')}</div></td>
  const cell = (r, k, w = 110, type = 'text', ph) => canWrite
    ? <input style={{ ...inp, padding: '4px 6px', width: w }} type={type} placeholder={ph} defaultValue={r.pipeline?.[k] ?? ''} onBlur={e => { if (String(e.target.value) !== String(r.pipeline?.[k] ?? '')) setP(r, { [k]: e.target.value }) }} />
    : <span>{r.pipeline?.[k] ?? ''}</span>
  // Steps 3 and 4 can show every course; steps 5 and 7 work on one course (marks and ranks are per course).
  const coursePick = (allowAll = false) => (
    <select style={{ ...inp, width: 'auto', fontWeight: 700 }} value={allowAll ? listCourse : tc} onChange={e => setTestCourse(e.target.value)}>
      {allowAll && <option value="">All courses</option>}{settings.courses.map(c => <option key={c.name}>{c.name}</option>)}</select>)
  const bar = children => <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>{children}</div>

  // Course-wise candidates (steps 4, 5, 7)
  const listCourse = testCourse || course
  const tc = listCourse || settings.courses.find(c => sessionRows.some(r => r.course_interest === c.name && reached(r, 'admit_card')))?.name || settings.courses[0]?.name || ''
  const tcCourse = courseOf(settings, tc)
  const inCourse = r => r.course_interest === tc
  const inList = r => !listCourse || r.course_interest === listCourse
  const byRoll = (a, b) => String(a.pipeline?.roll_no || '').localeCompare(String(b.pipeline?.roll_no || ''))
  const candidates = shown.filter(r => inCourse(r) && reached(r, 'form_submitted')).sort(byRoll)
  const ranks = rankByMarks(candidates)

  const issueAll = async () => {
    const list = atStage('form_submitted').filter(inList)
    if (!list.length) { flash('No submitted forms waiting.', false); return }
    if (!window.confirm(`Issue admit cards to all ${list.length} ${listCourse || ''} candidates?`)) return
    for (const r of list) await move(r, 'admit_card', { quiet: true })
    flash(`${list.length} admit cards issued`)
  }
  const checkOmr = async (r, answers) => {
    const key = tcCourse.paper?.key
    if (!cleanAnswers(key).some(Boolean)) { flash(`Enter the ${tc} answer key first.`, false); return }
    const res = scoreOmr(answers, key, tcCourse.paper)
    const extra = { answers, score: res.score, max_score: cleanAnswers(key).filter(Boolean).length * Number(tcCourse.paper.marks || 1), omr: res }
    if (reached(r, 'omr')) await setP(r, extra)
    else await write(r, stagePatch(r, 'omr', { rows: sessionRows, settings, session, who: staffName(), extra }))
  }
  const rescoreAll = async () => {
    const list = candidates.filter(r => r.pipeline?.answers)
    for (const r of list) await checkOmr(r, r.pipeline.answers)
    flash(`${list.length} answer sheets re-checked with the key`)
  }
  const setMarks = async (r, score) => {
    const extra = { score }
    if (score !== null && !reached(r, 'omr')) await write(r, stagePatch(r, 'omr', { rows: sessionRows, settings, session, who: staffName(), extra }))
    else await setP(r, extra)
  }
  const setResult = async (r, result) => {
    const extra = { result, rank: ranks.get(r.id) || r.pipeline?.rank || null }
    if (result && !reached(r, 'result')) await write(r, stagePatch(r, 'result', { rows: sessionRows, settings, session, who: staffName(), extra }))
    else await setP(r, extra)
  }
  const selectTop = async () => {
    const n = parseInt(window.prompt(`Mark how many top-ranked ${tc} candidates as Selected? (Others with marks become Wait-list.)`, tcCourse.seats || ''), 10)
    if (!(n > 0)) return
    for (const r of candidates) { const rank = ranks.get(r.id); if (rank) await setResult(r, rank <= n ? 'Selected' : 'Wait-list') }
    flash(`Top ${n} marked Selected · result out`)
  }
  const saveRanks = async () => {
    for (const r of candidates) { const rank = ranks.get(r.id) || null; if ((r.pipeline?.rank || null) !== rank) await setP(r, { rank }) }
    flash('Ranks saved')
  }

  // ── one view per step ──
  const stepView = () => {
    switch (view) {
      case 'inquiry': return (
        <Table heads={['Student', 'Course', 'Source', 'Inquiry', 'Follow-up', 'Message', '']} rows={atStage('inquiry')} empty="No new inquiries. Add one with ＋ New inquiry."
          render={r => <>
            {who(r)}<td style={td}>{r.course_interest || '—'}</td><td style={td}>{r.source || ''}</td><td style={td}>{fmtDate(r.enquiry_date)}</td>
            <td style={{ ...td, color: isDue(r) ? '#a15c00' : undefined }}>{canWrite ? <input style={{ ...inp, padding: '4px 6px', width: 140 }} type="date" defaultValue={r.follow_up_date || ''} onBlur={e => { if (e.target.value !== (r.follow_up_date || '')) write(r, { follow_up_date: e.target.value || null }) }} /> : fmtDate(r.follow_up_date)}</td>
            <td style={td}>{waBtn(r, 'inquiry', 'Prospectus & links')}</td>
            <td style={td}>{canWrite && <><button type="button" style={smallGo} onClick={() => move(r, 'form_taken')}>Form taken →</button> <button type="button" style={small} title="Drop" onClick={() => move(r, 'dropped')}>✕</button></>}</td>
          </>} />)
      case 'form_taken': return (
        <Table heads={['Form No.', 'Student', 'Course', 'Form fee ₹', 'Receipt No.', 'Taken on', 'Message', '']} rows={atStage('form_taken').sort((a, b) => String(a.pipeline?.form_no).localeCompare(String(b.pipeline?.form_no)))} empty="No forms given out yet. Move an inquiry here with “Form taken →”."
          render={r => <>
            <td style={{ ...td, fontWeight: 800 }}>{r.pipeline?.form_no}</td>{who(r)}<td style={td}>{r.course_interest || '—'}</td>
            <td style={td}>{cell(r, 'form_fee', 80, 'number')}</td><td style={td}>{cell(r, 'receipt_no', 100)}</td>
            <td style={td}>{fmtDate(r.pipeline?.dates?.form_taken)}</td>
            <td style={td}>{waBtn(r, 'form_taken')}</td>
            <td style={td}>{canWrite && <><button type="button" style={smallGo} onClick={() => move(r, 'form_submitted')}>Submitted →</button> <button type="button" style={small} title="Drop" onClick={() => move(r, 'dropped')}>✕</button></>}</td>
          </>} />)
      case 'form_submitted': return (<>
        {bar(<>{coursePick(true)}<span style={{ fontSize: 12.5, color: SUB }}>{atStage('form_submitted').filter(inList).length} submitted forms waiting for an admit card</span>
          {canWrite && <button type="button" style={{ ...btn('gold'), marginLeft: 'auto' }} onClick={issueAll}>Issue admit cards to all {listCourse || 'courses'}</button>}</>)}
        <Table heads={['Roll No.', 'Form No.', 'Student', 'Course', 'Submitted on', 'Message', '']} rows={atStage('form_submitted').filter(inList).sort(byRoll)} empty="No submitted forms waiting."
          render={r => <>
            <td style={{ ...td, fontWeight: 800 }}>{r.pipeline?.roll_no}</td><td style={td}>{r.pipeline?.form_no}</td>{who(r)}<td style={td}>{r.course_interest || '—'}</td>
            <td style={td}>{fmtDate(r.pipeline?.dates?.form_submitted)}</td><td style={td}>{waBtn(r, 'form_submitted')}</td>
            <td style={td}>{canWrite && <button type="button" style={smallGo} onClick={() => move(r, 'admit_card')}>Issue admit card →</button>}</td>
          </>} /></>)
      case 'admit_card': {
        const list = shown.filter(r => inList(r) && stageOf(r) === 'admit_card').sort((a, b) => String(a.course_interest).localeCompare(String(b.course_interest)) || byRoll(a, b))
        return (<>
          {bar(<>{coursePick(true)}<span style={{ fontSize: 12.5, color: SUB }}>Entrance test: {settings.testDate ? niceDate(settings.testDate) : 'date to be announced'} · OOPT (Foundation): {settings.ooptDate ? niceDate(settings.ooptDate) : 'to be announced'}{settings.testTime ? ` · ${settings.testTime}` : ''} · {settings.venue}</span>
            {canWrite && <button type="button" style={small} onClick={() => setShowSettings('dates')}>Set date & centre</button>}
            <button type="button" style={{ ...btn('gold'), marginLeft: 'auto' }} disabled={!list.length} onClick={() => printAdmitCards(list, settings, session)}>Print all {list.length} admit cards</button></>)}
          <Table heads={['Roll No.', 'Student', 'Course', 'Form No.', 'Issued on', 'Admit card', 'Message']} rows={list} empty="No admit cards issued yet. Issue them in step 3."
            render={r => <>
              <td style={{ ...td, fontWeight: 800 }}>{r.pipeline?.roll_no}</td>{who(r)}<td style={td}>{r.course_interest}</td><td style={td}>{r.pipeline?.form_no}</td><td style={td}>{fmtDate(r.pipeline?.dates?.admit_card)}</td>
              <td style={td}><button type="button" style={small} onClick={() => printAdmitCards([r], settings, session)}>Print</button></td>
              <td style={td}>{waBtn(r, 'admit_card', 'Send test details')}</td>
            </>} />
          <div style={{ fontSize: 12, color: SUB, marginTop: 8 }}>Candidates move to step 5 when their OMR sheet is checked.</div></>)
      }
      case 'omr': {
        const list = candidates.filter(r => ['admit_card', 'omr'].includes(stageOf(r)) || r.pipeline?.answers)
        const keyN = cleanAnswers(tcCourse.paper?.key).filter(Boolean).length
        return (<>
          {bar(<>{coursePick()}
            <span style={{ fontSize: 12.5, color: SUB }}>{tcCourse.paper.questions} questions · +{tcCourse.paper.marks} right{Number(tcCourse.paper.negative) ? ` · −${tcCourse.paper.negative} wrong` : ' · no negative'} · key has {keyN} answers</span>
            <button type="button" style={{ ...small, marginLeft: 'auto' }} onClick={() => printOmrSheets(list, tcCourse, settings, session)}>Print OMR sheets ({list.length})</button>
            {canWrite && <button type="button" style={small} onClick={rescoreAll}>Re-check all with key</button>}</>)}
          <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: 12, background: '#fff', marginBottom: 10 }}>
            <Field label={`${tc} answer key (one letter per question, e.g. ABDC… or 1A 2C 3B; “-” = no key / bonus)`}>
              <textarea key={tc} style={{ ...inp, minHeight: 50, fontFamily: 'monospace', letterSpacing: 1 }} defaultValue={tcCourse.paper?.key || ''} readOnly={!canWrite}
                onBlur={e => { if (e.target.value !== (tcCourse.paper?.key || '')) saveCourse(tc, { paper: { ...tcCourse.paper, key: e.target.value } }) }} />
            </Field>
          </div>
          <Table heads={['Roll No.', 'Student', 'Answers from the OMR sheet', 'Right', 'Wrong', 'Blank', 'Marks', 'Message']} rows={list} empty={`No admit cards in ${tc} yet.`}
            render={r => { const o = r.pipeline?.omr; return <>
              <td style={{ ...td, fontWeight: 800 }}>{r.pipeline?.roll_no}</td>{who(r)}
              <td style={td}>{canWrite ? <input style={{ ...inp, padding: '4px 6px', fontFamily: 'monospace', minWidth: 260 }} placeholder="Type the marked letters in order" defaultValue={r.pipeline?.answers || ''} onBlur={e => { if (e.target.value !== (r.pipeline?.answers || '') && e.target.value.trim()) checkOmr(r, e.target.value) }} /> : r.pipeline?.answers}</td>
              <td style={{ ...td, color: GOOD }}>{o?.correct ?? ''}</td><td style={{ ...td, color: BAD }}>{o?.wrong ?? ''}</td><td style={td}>{o?.blank ?? ''}</td>
              <td style={td}>{canWrite ? <input key={String(r.pipeline?.score)} style={{ ...inp, padding: '4px 6px', width: 80, fontWeight: 800 }} type="number" defaultValue={r.pipeline?.score ?? ''} onBlur={e => { if (String(e.target.value) !== String(r.pipeline?.score ?? '')) setMarks(r, e.target.value === '' ? null : Number(e.target.value)) }} /> : r.pipeline?.score}</td>
              <td style={td}>{stageOf(r) === 'omr' && waBtn(r, 'omr')}</td>
            </>}} />
          <div style={{ fontSize: 12, color: SUB, marginTop: 8 }}>Type the answers to have them marked against the key, or type the marks straight in. Either way the candidate moves to “OMR checked”. For scanned OMR sheets, use the Entrance Exam board (step 6).</div></>)
      }
      case 'question': return (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, background: '#fff' }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>Make the question paper in the ERP</div>
            <div style={{ fontSize: 12.5, color: SUB, marginBottom: 10 }}>The ERP already has the tools: the Question Bank, the Model Set Maker, and the Entrance Exam board (paper from the bank with shuffled sets, OMR sheets, scanning and merit lists).</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {[['entrance', 'Entrance Exam board'], ['questionbank', 'Question Bank'], ['setmaker', 'Model Set Maker'], ['modelsets', 'Model Sets']].map(([id, l]) =>
                <button key={id} type="button" style={btn('primary')} disabled={!onNavigate} onClick={() => onNavigate?.(id)}>{l} →</button>)}
            </div>
          </div>
          <div style={{ border: `1px solid ${LINE}`, borderRadius: 12, padding: 14, background: '#fff' }}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Paper pattern per course (used by the admit card and the OMR check)</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead><tr style={{ textAlign: 'left', color: SUB, fontSize: 11, textTransform: 'uppercase' }}><th>Course</th><th>Questions</th><th>Marks each</th><th>Negative</th><th>Duration (min)</th><th>Full marks</th><th>Key</th></tr></thead>
              <tbody>{settings.courses.map(c => (
                <tr key={c.name} style={{ borderTop: `1px solid ${LINE}` }}>
                  <td style={{ padding: 6, fontWeight: 700 }}>{c.name}</td>
                  {['questions', 'marks', 'negative', 'duration'].map(k => <td key={k} style={{ padding: 4 }}>
                    <input key={`${c.name}-${k}-${c.paper[k]}`} style={{ ...inp, width: 90 }} type="number" step="any" readOnly={!canWrite} defaultValue={c.paper[k]} onBlur={e => { if (String(e.target.value) !== String(c.paper[k])) saveCourse(c.name, { paper: { ...c.paper, [k]: e.target.value } }) }} /></td>)}
                  <td style={{ padding: 6 }}>{Math.round(Number(c.paper.questions || 0) * Number(c.paper.marks || 0) * 100) / 100}</td>
                  <td style={{ padding: 6 }}>{cleanAnswers(c.paper.key).filter(Boolean).length ? `${cleanAnswers(c.paper.key).filter(Boolean).length} answers` : <button type="button" style={small} onClick={() => { setTestCourse(c.name); setView('omr') }}>Add in step 5</button>}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        </div>)
      case 'result': return (<>
        {bar(<>{coursePick()}<span style={{ fontSize: 12.5, color: SUB }}>{candidates.filter(r => ranks.get(r.id)).length} with marks · {candidates.filter(r => r.pipeline?.result === 'Selected').length} selected{tcCourse.seats ? ` · ${tcCourse.seats} seats` : ''}</span>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" style={small} onClick={() => printMeritList(candidates, tcCourse, session, ranks)}>Print merit list</button>
            {canWrite && <><button type="button" style={small} onClick={saveRanks}>Save ranks</button><button type="button" style={btn('gold')} onClick={selectTop}>Mark top N selected</button></>}
          </div></>)}
        <Table heads={['Rank', 'Roll No.', 'Student', 'Marks', 'Result', 'Stage', 'Message', '']} rows={[...candidates].sort((a, b) => (ranks.get(a.id) || 1e9) - (ranks.get(b.id) || 1e9))} empty={`No ${tc} candidates with a roll number yet.`}
          render={r => <>
            <td style={{ ...td, fontWeight: 800 }}>{ranks.get(r.id) || ''}</td><td style={td}>{r.pipeline?.roll_no}</td>{who(r)}<td style={{ ...td, fontWeight: 700 }}>{r.pipeline?.score ?? ''}</td>
            <td style={td}>{canWrite ? <Sel value={r.pipeline?.result} onChange={x => setResult(r, x)} options={['Selected', 'Wait-list', 'Not selected', 'Absent']} /> : r.pipeline?.result}</td>
            <td style={td}>{stageName(stageOf(r))}</td>
            <td style={td}>{r.pipeline?.result && waBtn(r, 'result', 'Send result')}</td>
            <td style={td}>{canWrite && stageOf(r) === 'result' && ['Selected', 'Wait-list'].includes(r.pipeline?.result) && <button type="button" style={smallGo} onClick={() => setView('admission_form')}>Step 8 →</button>}</td>
          </>} /></>)
      case 'admission_form': {
        const list = shown.filter(r => (stageOf(r) === 'result' && ['Selected', 'Wait-list'].includes(r.pipeline?.result)) || stageOf(r) === 'admission_form')
          .sort((a, b) => String(a.course_interest).localeCompare(String(b.course_interest)) || (Number(a.pipeline?.rank) || 1e9) - (Number(b.pipeline?.rank) || 1e9))
        const L = settings.links
        return (<>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10, fontSize: 12.5 }}>
            {L.admissionForm ? <a style={{ ...btn(), textDecoration: 'none' }} href={L.admissionForm} target="_blank" rel="noreferrer">Download admission form</a> : <span style={{ color: '#a15c00' }}>No admission form PDF yet.</span>}
            {L.prospectus ? <a style={{ ...btn(), textDecoration: 'none' }} href={L.prospectus} target="_blank" rel="noreferrer">Download prospectus</a> : <span style={{ color: '#a15c00' }}>No prospectus PDF yet.</span>}
            {canWrite && (!L.admissionForm || !L.prospectus) && <button type="button" style={btn('gold')} onClick={() => setShowSettings('links')}>Upload the PDFs</button>}
          </div>
          <Table heads={['Course', 'Rank', 'Student', 'Result', 'Concession %', 'Form & prospectus to WhatsApp', 'Sent on', '']} rows={list} empty="No selected candidates yet. Declare results in step 7."
            render={r => <>
              <td style={td}>{r.course_interest}</td><td style={{ ...td, fontWeight: 800 }}>{r.pipeline?.rank || ''}</td>{who(r)}<td style={td}>{r.pipeline?.result}</td>
              <td style={td}>{cell(r, 'concession', 70, 'number')}</td>
              <td style={td}>{waBtn(r, 'admission_form', 'Send form & prospectus', 'admission_form')}</td>
              <td style={td}>{fmtDate(r.pipeline?.wa_sent?.admission_form || r.pipeline?.dates?.admission_form)}</td>
              <td style={td}>{canWrite && <button type="button" style={btn('gold')} onClick={() => setAdmitting(r)}>Admit</button>}</td>
            </>} />
          {shown.some(r => stageOf(r) === 'admitted') && <div style={{ marginTop: 14 }}>
            <div style={{ fontWeight: 800, marginBottom: 6 }}>Admitted</div>
            <Table heads={['GCC', 'Student', 'Course', 'Admitted on', 'Message', '']} rows={shown.filter(r => stageOf(r) === 'admitted')} empty=""
              render={r => <>
                <td style={{ ...td, fontWeight: 800, color: GOOD }}>{r.admitted_gcc || '—'}</td>{who(r)}<td style={td}>{r.course_interest}</td><td style={td}>{fmtDate(r.pipeline?.dates?.admitted)}</td>
                <td style={td}>{waBtn(r, 'admitted', 'Welcome message')}</td>
                <td style={td}>{r.admitted_gcc && onOpenGcc && <button type="button" style={small} onClick={() => onOpenGcc(r.admitted_gcc)}>Open admission</button>}</td>
              </>} />
          </div>}</>)
      }
      default: return null
    }
  }

  const stepCount = s => !s.stage ? null
    : s.stage === 'admission_form' ? sessionRows.filter(r => stageOf(r) === 'admission_form' || (stageOf(r) === 'result' && ['Selected', 'Wait-list'].includes(r.pipeline?.result))).length
    : sessionRows.filter(r => stageOf(r) === s.stage).length
  return (
    <div style={{ fontFamily: font, color: NAVY, padding: '14px 0 40px' }}>
      {needsSql && (
        <div style={{ background: '#fff7e6', border: '1px solid #f5c26b', borderRadius: 10, padding: '10px 14px', marginBottom: 12, fontSize: 13 }}>
          <b>One-time setup:</b> run <code>supabase/migrations/20270118_admission_pipeline.sql</code> in Supabase → SQL editor. Until then the pipeline can show enquiries but cannot save.
        </div>)}
      {/* toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <select style={{ ...inp, width: 'auto', fontWeight: 800 }} value={session} onChange={e => setSession(e.target.value)} title="Admission session">
          {[...new Set([session, ...sessions].filter(Boolean))].map(s => <option key={s} value={s}>Session {s}</option>)}
        </select>
        <select style={{ ...inp, width: 'auto' }} value={course} onChange={e => { setCourse(e.target.value); if (e.target.value) setTestCourse(e.target.value) }}>
          <option value="">All courses</option>{settings.courses.map(c => <option key={c.name}>{c.name}</option>)}
        </select>
        <input style={{ ...inp, width: 220 }} placeholder="Search name, mobile, form / roll no" value={q} onChange={e => setQ(e.target.value)} />
        <button type="button" style={{ ...btn(), borderColor: onlyDue ? '#f5c26b' : LINE, background: onlyDue ? '#fff7e6' : '#fff' }} onClick={() => setOnlyDue(v => !v)}>Follow-ups due {dueCount ? `(${dueCount})` : ''}</button>
        <div style={{ display: 'flex', gap: 4, marginLeft: 'auto', flexWrap: 'wrap' }}>
          <button type="button" style={{ ...btn(), color: '#128c7e', borderColor: '#9fd9cf' }} onClick={() => setShowLinks(true)}>🔗 Guidance links</button>
          <button type="button" style={btn()} onClick={exportCsv}>Export CSV</button>
          {canWrite && <label style={{ ...btn(), display: 'inline-block' }} title="Bring in records from the offline tracker file (its Backup .json)">Import tracker backup<input type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importBackup(f) }} /></label>}
          {canWrite && <button type="button" style={btn()} onClick={() => setShowSettings('dates')}>Settings</button>}
          {canWrite && <button type="button" style={btn('gold')} onClick={() => setEditing({ pipeline: {}, enquiry_date: t, pipeline_stage: 'inquiry', status: 'New' })}>＋ New inquiry</button>}
        </div>
      </div>

      {/* the eight steps */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(118px, 1fr))', gap: 6, marginBottom: 12 }}>
        {STEPS.map(s => {
          const on = view === s.id, n = stepCount(s)
          return (
            <button key={s.id} type="button" onClick={() => setView(s.id)} title={s.hint}
              style={{ textAlign: 'left', padding: '9px 10px', borderRadius: 10, cursor: 'pointer', fontFamily: font, border: `1.5px solid ${on ? NAVY : LINE}`, background: on ? NAVY : '#fff', color: on ? '#fff' : NAVY }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ width: 22, height: 22, borderRadius: 99, background: on ? GOLD : SOFT, color: on ? '#fff' : NAVY, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11.5, fontWeight: 800 }}>{s.n}</span>
                {n !== null && <span style={{ fontSize: 12, fontWeight: 800, opacity: n ? 1 : .45 }}>{n}</span>}
              </div>
              <div style={{ fontSize: 12, fontWeight: 800, marginTop: 5, lineHeight: 1.2 }}>{s.title}</div>
            </button>)
        })}
        <button type="button" onClick={() => setView('overview')} title="Funnel, seats and the whole board"
          style={{ textAlign: 'left', padding: '9px 10px', borderRadius: 10, cursor: 'pointer', fontFamily: font, border: `1.5px solid ${view === 'overview' ? NAVY : LINE}`, background: view === 'overview' ? NAVY : SOFT, color: view === 'overview' ? '#fff' : NAVY }}>
          <div style={{ fontSize: 11.5, fontWeight: 800 }}>All</div>
          <div style={{ fontSize: 12, fontWeight: 800, marginTop: 5 }}>Overview & board</div>
        </button>
      </div>
      {view !== 'overview' && <div style={{ fontSize: 12.5, color: SUB, marginBottom: 10 }}><b style={{ color: NAVY }}>Step {STEPS.find(s => s.id === view)?.n}: {STEPS.find(s => s.id === view)?.title}.</b> {STEPS.find(s => s.id === view)?.hint}</div>}

      {loading ? <div style={{ color: SUB, padding: 20 }}>Loading enquiries…</div>
        : view !== 'overview' ? stepView()
        : (<>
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
          <div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(200px, 1fr)', gap: 10, overflowX: 'auto', paddingBottom: 8 }}>
            {STAGES.map(s => {
              const items = shown.filter(r => stageOf(r) === s.id)
              return (
                <div key={s.id} onDragOver={e => e.preventDefault()} onDrop={() => { const r = all.find(x => x.id === dragId); setDragId(null); if (r && stageOf(r) !== s.id) move(r, s.id) }}
                  style={{ background: SOFT, borderRadius: 12, padding: 8, minHeight: 200, borderTop: `3px solid ${s.color}` }}>
                  <div style={{ fontSize: 12, fontWeight: 800, margin: '2px 2px 8px', display: 'flex', justifyContent: 'space-between' }}><span>{s.name}</span><span style={{ color: SUB }}>{items.length}</span></div>
                  {items.slice(0, 150).map(r => <div key={r.id}>{card(r)}</div>)}
                  {items.length > 150 && <div style={{ fontSize: 11, color: SUB }}>+{items.length - 150} more · use Export CSV</div>}
                </div>)
            })}
          </div></>)}

      {editing && <EditModal row={editing} settings={settings} canWrite={canWrite} onClose={() => setEditing(null)} onSave={saveEdit} />}
      {admitting && <AdmitModal row={admitting} settings={settings} session={session} sessionRows={sessionRows} onClose={() => setAdmitting(null)}
        onDone={gcc => { setAdmitting(null); flash(`Admitted · GCC ${gcc} created in Applications`); load(); onAdmitted?.(gcc) }} />}
      {showSettings && <SettingsModal settings={settings} session={session} initialTab={showSettings} onClose={() => setShowSettings(null)} onSave={async s => { if (await saveSettings(s)) setShowSettings(null) }} />}
      {showLinks && <LinksModal settings={settings} canWrite={canWrite} onClose={() => setShowLinks(false)} onEdit={() => { setShowLinks(false); setShowSettings('links') }} />}
      {toast && createPortal(<div style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', background: toast.ok ? NAVY : BAD, color: '#fff', padding: '10px 18px', borderRadius: 10, fontSize: 13, fontWeight: 700, zIndex: 10000, fontFamily: font }}>{toast.text}</div>, document.body)}
    </div>
  )
}
