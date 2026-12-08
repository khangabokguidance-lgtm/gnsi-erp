// admissionPipeline.js — the rules behind Admissions → Pipeline, kept free of React and Supabase so they can be tested.
//
// One Reception enquiry (reception_enquiries row) moves through the stages below inside one admission session.
// Pipeline-only details (form no, roll no, marks, result, concession, stage dates, history) live in its `pipeline`
// jsonb column; "Admitted" creates the normal `admissions` row (GCC) from it.

export const STAGES = [
  { id: 'inquiry',        name: 'Inquiry',                  color: '#185FA5' },
  { id: 'form_issued',    name: 'Form issued',              color: '#7c3aed' },
  { id: 'form_submitted', name: 'Form submitted',           color: '#a7771f' },
  { id: 'test',           name: 'Entrance test / OOPT',     color: '#c2410c' },
  { id: 'result',         name: 'Result',                   color: '#0e7490' },
  { id: 'counselling',    name: 'Counselling & concession', color: '#9d174d' },
  { id: 'admitted',       name: 'Admitted',                 color: '#0f7a4c' },
  { id: 'dropped',        name: 'Dropped',                  color: '#64748b' },
]
export const STAGE_INDEX = Object.fromEntries(STAGES.map((s, i) => [s.id, i]))
export const stageName = id => STAGES[STAGE_INDEX[id]]?.name || id || '—'

// Courses offered in the 2027-28 registration form. `erp` is the course the admission is filed under in the ERP
// (blank = staff choose when admitting). `code` starts the roll number (N27-001 …).
export const DEFAULT_SETTINGS = {
  formPrefix: 'GNSI/27/',
  testDate: '', ooptDate: '', resultDate: '',
  courses: [
    { name: 'Foundation', code: 'F', seats: 60, mode: 'oopt', erp: 'Foundation' },
    { name: 'Navodaya',   code: 'N', seats: 80, mode: 'test', erp: 'Navodaya' },
    { name: 'Sainik',     code: 'S', seats: 80, mode: 'test', erp: 'Sainik' },
    { name: 'RMS',        code: 'R', seats: 20, mode: 'test', erp: '' },
    { name: 'Combined Course', code: 'C', seats: '', mode: 'test', erp: 'Combined Course' },
  ],
  sources: ['Facebook / Instagram', 'Banner / poster', 'Our website', 'Friend / relative', 'Parent of a Guidance student', 'Walk-in', 'Phone call', 'WhatsApp', 'Other'],
  dropReasons: ['Chose another institute', 'Fees', 'Distance / hostel', 'Not selected', 'Not eligible (class/age)', 'No response', 'Will join next year', 'Other'],
}

export function mergeSettings(saved) {
  const s = { ...DEFAULT_SETTINGS, ...(saved || {}) }
  if (!Array.isArray(s.courses) || !s.courses.length) s.courses = DEFAULT_SETTINGS.courses
  return s
}

export const courseOf = (settings, name) =>
  (settings.courses || []).find(c => c.name === name) || { name: name || '', code: '', seats: '', mode: 'test', erp: '' }

// Two-digit year for roll numbers, from a session name like "2027-2028" or "2027-28".
export const sessionYY = session => { const m = String(session || '').match(/(\d{4})/); return m ? m[1].slice(2) : '' }

// The Reception status an enquiry should show for a pipeline stage (Reception uses New / Follow Up / Converted / Closed).
export function receptionStatusFor(stage, current) {
  if (stage === 'admitted') return 'Converted'
  if (stage === 'dropped') return 'Closed'
  if (stage === 'inquiry' && (!current || current === 'New')) return 'New'
  return 'Follow Up'
}

// Where an enquiry that was never put in the pipeline starts.
export function stageOf(row) {
  if (row.pipeline_stage) return row.pipeline_stage
  if (row.status === 'Converted') return 'admitted'
  if (row.status === 'Closed') return 'dropped'
  return 'inquiry'
}

const pad = (n, w = 3) => String(n).padStart(w, '0')
const tailNumber = v => { const m = String(v || '').match(/(\d+)\s*$/); return m ? parseInt(m[1], 10) : 0 }

// Next form number for the session: prefix + 3 digits, one more than the highest already used.
export function nextFormNo(rows, prefix) {
  const used = rows.map(r => r.pipeline?.form_no).filter(v => v && String(v).startsWith(prefix)).map(tailNumber)
  return prefix + pad(Math.max(0, ...used) + 1)
}

// Next roll number for a course: code + yy + '-' + 3 digits (N27-001).
export function nextRollNo(rows, code, yy) {
  if (!code) return ''
  const head = `${code}${yy}-`
  const used = rows.map(r => r.pipeline?.roll_no).filter(v => v && String(v).startsWith(head)).map(tailNumber)
  return head + pad(Math.max(0, ...used) + 1)
}

// Applies a stage change: fills the form / roll number when the stage needs one, stamps the date, keeps history,
// and returns the columns to write. `rows` = the other enquiries of the same session (for numbering).
export function stagePatch(row, to, { rows = [], settings, session, who = '', today = new Date().toISOString().slice(0, 10), extra = {} } = {}) {
  const p = { ...(row.pipeline || {}), ...extra }
  const from = stageOf(row)
  const at = STAGE_INDEX[to]
  if (at >= STAGE_INDEX.form_issued && to !== 'dropped' && !p.form_no) p.form_no = nextFormNo(rows, settings.formPrefix)
  if (at >= STAGE_INDEX.form_submitted && to !== 'dropped' && !p.roll_no) p.roll_no = nextRollNo(rows, courseOf(settings, row.course_interest).code, sessionYY(session || row.session))
  if (to !== from) {
    p.dates = { ...(p.dates || {}), [to]: today }
    p.log = [...(p.log || []), { at: today, by: who, msg: `${stageName(from)} → ${stageName(to)}` }].slice(-50)
    if (to !== 'dropped') p.max_stage = Math.max(p.max_stage ?? 0, at)
  }
  return {
    pipeline_stage: to,
    pipeline: p,
    status: receptionStatusFor(to, row.status),
    session: row.session || session || null,
    ...(to !== from ? { stage_changed_at: new Date().toISOString() } : {}),
  }
}

// Seats already taken in a course (admitted in this session), optionally not counting one enquiry.
export const admittedCount = (rows, course, exceptId) =>
  rows.filter(r => stageOf(r) === 'admitted' && r.course_interest === course && r.id !== exceptId).length

// Ranks candidates by marks (highest first; equal marks share a rank). Rows without marks get no rank.
export function rankByMarks(rows) {
  const scored = rows.filter(r => r.pipeline?.score !== '' && r.pipeline?.score != null && !isNaN(Number(r.pipeline.score)))
    .sort((a, b) => Number(b.pipeline.score) - Number(a.pipeline.score))
  const out = new Map()
  scored.forEach((r, i) => {
    const prev = scored[i - 1]
    out.set(r.id, prev && Number(prev.pipeline.score) === Number(r.pipeline.score) ? out.get(prev.id) : i + 1)
  })
  return out
}

const nn = v => (v === undefined || v === null || String(v).trim() === '') ? null : String(v).trim()

// The `admissions` row that "Admit" creates (same shape the counter form and the online portal use).
export function admissionRowFromEnquiry(e, { gcc, course, batch, hostelType, session }) {
  const p = e.pipeline || {}
  const parentIsMother = /mother/i.test(p.relation || '')
  return {
    gcc_no: parseInt(gcc, 10),
    applicant_name: nn(e.student_name), dob: e.child_dob || null,
    gender: nn(e.child_gender) ? (/^(girl|f)/i.test(e.child_gender) ? 'Female' : /^(boy|m)/i.test(e.child_gender) ? 'Male' : e.child_gender) : null,
    category: nn(p.category),
    referral_source: nn(e.source) || 'Admission pipeline',
    course: nn(course), batch: nn(batch), hostel_type: nn(hostelType) || 'Day Scholar', session: nn(session),
    status: 'Admitted',
    father_name: parentIsMother ? null : nn(e.parent_name), mother_name: parentIsMother ? nn(e.parent_name) : null,
    phone: nn(e.phone), whatsapp: nn(p.whatsapp) || nn(e.phone),
    prev_school: nn(e.current_school), address: nn(e.address),
    instalment_plan: 'monthly',
    remarks: [
      p.form_no && `Form ${p.form_no}`, p.roll_no && `Roll ${p.roll_no}`,
      p.score != null && p.score !== '' && `Marks ${p.score}${p.max_score ? '/' + p.max_score : ''}`, p.rank && `Rank ${p.rank}`,
      p.concession && `Concession ${p.concession}%${p.concession_note ? ' (' + p.concession_note + ')' : ''}`,
      p.idp && 'IDP', e.current_class && `last class ${e.current_class}`,
    ].filter(Boolean).join(' · ') || null,
  }
}

// Turns records from the offline tracker (GNSI-Admission-Pipeline-2027-28.html backup JSON) into enquiry rows.
const LEGACY_COURSE = { F: 'Foundation', N: 'Navodaya', S: 'Sainik', R: 'RMS', C: 'Combined Course' }
// The tracker writes sessions short ("2027-28"); the ERP writes them long ("2027-2028").
export function longSession(v) {
  const m = String(v || '').trim().match(/^(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/)
  if (!m) return String(v || '').trim()
  return `${m[1]}-${m[2].length === 2 ? m[1].slice(0, 2) + m[2] : m[2]}`
}
export function enquiryFromLegacy(r, fallbackSession) {
  const session = r.session ? longSession(r.session) : fallbackSession
  const stage = STAGE_INDEX[r.stage] !== undefined ? r.stage : 'inquiry'
  const course = LEGACY_COURSE[r.course] || nn(r.course)
  const address = [r.village, r.district].map(nn).filter(Boolean).join(', ')
  const dates = {}
  ;['form_issued', 'form_submitted', 'result', 'admitted'].forEach(k => { if (r['d_' + k]) dates[k] = r['d_' + k] })
  return {
    student_name: nn(r.student), parent_name: nn(r.parent), phone: nn(r.phone),
    child_gender: nn(r.gender), child_dob: nn(r.dob), current_class: nn(r.classNow), current_school: nn(r.school),
    address: address || null, source: nn(r.source), enquiry_date: nn(r.inquiryDate) || (r.created || '').slice(0, 10) || null,
    follow_up_date: nn(r.followUp), course_interest: course, class_interest: course,
    hostel_preference: r.hostel === 'Yes' ? 'Boarder' : r.hostel === 'No' ? 'Day Scholar' : null,
    remarks: [nn(r.notes), nn(r.followNote)].filter(Boolean).join(' · ') || null,
    session, pipeline_stage: stage, status: receptionStatusFor(stage),
    pipeline: Object.fromEntries(Object.entries({
      legacy_id: r.id, relation: r.relation, whatsapp: r.whatsapp, category: r.category, idp: !!r.idp,
      form_no: r.formNo, form_fee: r.formFee, receipt_no: r.receiptNo, roll_no: r.rollNo, test_date: r.testDate,
      score: r.score, max_score: r.maxScore, rank: r.rank, result: r.result, concession: r.concession,
      concession_note: r.concessionNote, drop_reason: r.dropReason, max_stage: r.maxStage, dates,
      log: Array.isArray(r.log) ? r.log.map(l => ({ at: l.t, msg: l.m })) : [],
    }).filter(([, v]) => v !== undefined && v !== null && v !== '')),
  }
}

export const digits = v => String(v || '').replace(/\D/g, '').slice(-10)
