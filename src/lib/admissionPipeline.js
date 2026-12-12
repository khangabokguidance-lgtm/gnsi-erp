// admissionPipeline.js — the rules behind Admissions → Pipeline, kept free of React and Supabase so they can be tested.
//
// One Reception enquiry (reception_enquiries row) moves through the stages below inside one admission session.
// Pipeline-only details (form no, roll no, OMR answers, marks, result, concession, stage dates, history) live in its
// `pipeline` jsonb column; "Admit" creates the normal `admissions` row (GCC) from it.

// Where each student is. Step 6 (Question maker) is work on the paper, not a place a student stands, so it has no stage.
export const STAGES = [
  { id: 'inquiry',        name: 'Inquiry',                   color: '#185FA5' },
  { id: 'form_taken',     name: 'Form taken',                color: '#7c3aed' },
  { id: 'form_submitted', name: 'Form submitted',            color: '#a7771f' },
  { id: 'admit_card',     name: 'Admit card issued',         color: '#c2410c' },
  { id: 'omr',            name: 'OMR checked',               color: '#0e7490' },
  { id: 'result',         name: 'Result out',                color: '#9d174d' },
  { id: 'admission_form', name: 'Admission form sent',       color: '#a16207' },
  { id: 'admitted',       name: 'Admitted',                  color: '#0f7a4c' },
  { id: 'dropped',        name: 'Dropped',                   color: '#64748b' },
]
export const STAGE_INDEX = Object.fromEntries(STAGES.map((s, i) => [s.id, i]))
export const stageName = id => STAGES[STAGE_INDEX[id]]?.name || id || '—'

// The eight steps the office works through, in order.
export const STEPS = [
  { n: 1, id: 'inquiry',        stage: 'inquiry',        title: 'Inquiry',                          hint: 'Parents who asked. Reply on WhatsApp with the prospectus and links.' },
  { n: 2, id: 'form_taken',     stage: 'form_taken',     title: 'Form taken records',               hint: 'Form No., form fee and receipt for every form given out.' },
  { n: 3, id: 'form_submitted', stage: 'form_submitted', title: 'Form submission',                  hint: 'Filled forms received. Roll No. is given here.' },
  { n: 4, id: 'admit_card',     stage: 'admit_card',     title: 'Entrance admit card',              hint: 'Print admit cards and send the test details to parents.' },
  { n: 5, id: 'omr',            stage: 'omr',            title: 'OMR check',                        hint: 'Answer key, each candidate’s answers, automatic marks.' },
  { n: 6, id: 'question',       stage: null,             title: 'Question maker',                   hint: 'Paper pattern per course, and the ERP’s question paper tools.' },
  { n: 7, id: 'result',         stage: 'result',         title: 'Result out',                       hint: 'Ranks, selected list, merit list, results to parents.' },
  { n: 8, id: 'admission_form', stage: 'admission_form', title: 'Admission form & prospectus',      hint: 'Send the admission form and prospectus to parents’ WhatsApp, then admit.' },
]

// Institute links used in the Links panel and in every WhatsApp message. Empty ones are left out.
export const LINK_FIELDS = [
  ['website', 'Website'], ['applyOnline', 'Apply online'], ['applyStatus', 'Application status'],
  ['prospectus', 'Prospectus (PDF)'], ['admissionForm', 'Admission form (PDF)'],
  ['maps', 'Google Maps'], ['review', 'Google review'],
  ['facebook', 'Facebook'], ['instagram', 'Instagram'], ['youtube', 'YouTube'], ['whatsappChannel', 'WhatsApp channel'],
  ['phone1', 'Phone 1'], ['phone2', 'Phone 2'],
]
export const DEFAULT_LINKS = {
  website: 'https://www.guidancekhangabok.in',
  applyOnline: 'https://www.guidancekhangabok.in/apply',
  applyStatus: 'https://www.guidancekhangabok.in/apply-status',
  prospectus: '', admissionForm: '',
  maps: 'https://maps.google.com/?q=GNSI+Khangabok,+Thoubal,+Manipur',
  review: 'https://g.page/gnsikhangabok/review',
  facebook: 'https://facebook.com/gnsikhangabok',
  instagram: 'https://instagram.com/gnsikhangabok',
  youtube: 'https://youtube.com/@gnsikhangabok',
  whatsappChannel: '',
  phone1: '+91 76309 44831', phone2: '+91 98562 69094',
}

// WhatsApp messages per stage. {placeholders} are filled by fillTemplate().
export const DEFAULT_TEMPLATES = {
  inquiry: 'Namaste {parent}, thank you for asking about Guidance Navodaya & Sainik Institute, Khangabok. Admission forms for the {course} (Session {session}) are available from {formsFrom}. Last date to submit: {lastDate}.\n\nProspectus: {prospectus}\nApply online: {applyOnline}\nWebsite: {website}\nLocation: {maps}\n\nFor help, call {phone1} / {phone2}.',
  form_taken: 'Dear {parent}, the admission form for {student} (Form No. {formNo}) has been issued. Please submit the filled form with the documents by {lastDate}. For help, call {phone1}.',
  form_submitted: 'Dear {parent}, we have received the admission form of {student} for the {course}. Form No. {formNo}, Roll No. {rollNo}. The {testName} is on {testDate}. The admit card will be sent to you.',
  admit_card: 'Dear {parent}, the admit card of {student} is ready.\nRoll No.: {rollNo}\n{testName}: {testDate} {testTime}\nReporting: {reportingTime}\nCentre: {venue}\nLocation: {maps}\n\nPlease collect the admit card from the office and bring it with a pen and pencil. For help, call {phone1}.',
  omr: 'Dear {parent}, the answer sheet of {student} (Roll No. {rollNo}) has been checked. The result will be announced on {resultDate}.',
  result: 'Dear {parent}, the {course} result is out. {student} (Roll No. {rollNo}): {result}. Marks: {score}, Rank: {rank}. Please contact the office at {phone1} for the next step.',
  admission_form: 'Dear {parent}, congratulations! {student} is {result} for the {course} (Session {session}).\n\nAdmission form: {admissionForm}\nProspectus: {prospectus}\nApply online: {applyOnline}\n\nPlease bring the filled admission form, original documents and 4 passport-size photos to the office. Classes begin in the {classesBegin}. For help, call {phone1} / {phone2}.',
  admitted: 'Dear {parent}, welcome to the Guidance family! The admission of {student} to the {course} (Session {session}) is confirmed. GCC No. {gcc}. Classes begin in the {classesBegin}. For any help, call {phone1}.',
  dropped: 'Dear {parent}, thank you for considering Guidance Khangabok for {student}. If you would like to join later, please call {phone1}.',
}

// Courses on the 2027-28 registration form. `erp` is the ERP course an admission is filed under (blank = staff choose
// when admitting). `code` starts the roll number (N27-001 …). `paper` is the entrance paper pattern used by the OMR check.
const paper = (questions, marks = 1, negative = 0, duration = 120) => ({ questions, marks, negative, duration, key: '' })
export const DEFAULT_SETTINGS = {
  formPrefix: 'GNSI/27/',
  formsFrom: '10 Dec 2026', lastDate: '25 Dec 2026', classesBegin: '1st week of January 2027',
  testDate: '', ooptDate: '', resultDate: '', testTime: '10:00 AM', reportingTime: '9:30 AM', venue: 'GNSI Campus, Khangabok',
  courses: [
    { name: 'Foundation', code: 'F', seats: 60, mode: 'oopt', erp: 'Foundation', paper: paper(50) },
    { name: 'Navodaya', code: 'N', seats: 80, mode: 'test', erp: 'Navodaya', paper: paper(80, 1.25) },
    { name: 'Sainik', code: 'S', seats: 80, mode: 'test', erp: 'Sainik', paper: paper(125, 2, 0, 150) },
    { name: 'RMS', code: 'R', seats: 20, mode: 'test', erp: '', paper: paper(100) },
    { name: 'Combined Course', code: 'C', seats: '', mode: 'test', erp: 'Combined Course', paper: paper(100) },
  ],
  links: DEFAULT_LINKS,
  templates: DEFAULT_TEMPLATES,
  sources: ['Facebook / Instagram', 'Banner / poster', 'Our website', 'Friend / relative', 'Parent of a Guidance student', 'Walk-in', 'Phone call', 'WhatsApp', 'Other'],
  dropReasons: ['Chose another institute', 'Fees', 'Distance / hostel', 'Not selected', 'Not eligible (class/age)', 'No response', 'Will join next year', 'Other'],
}

// Saved settings over the defaults. `site` = website_settings (Website Manager) used where the pipeline has no link of its own.
export function mergeSettings(saved, site = {}) {
  const s = { ...DEFAULT_SETTINGS, ...(saved || {}) }
  if (!Array.isArray(s.courses) || !s.courses.length) s.courses = DEFAULT_SETTINGS.courses
  s.courses = s.courses.map(c => ({ ...c, paper: { ...paper(100), ...(DEFAULT_SETTINGS.courses.find(d => d.name === c.name)?.paper || {}), ...(c.paper || {}) } }))
  const http = v => /^https?:\/\//i.test(String(v || '').trim()) ? String(v).trim() : ''
  const fromSite = Object.fromEntries(Object.entries({
    facebook: http(site.social_facebook), instagram: http(site.social_instagram), youtube: http(site.social_youtube),
    whatsappChannel: http(site.social_whatsapp_channel), prospectus: http(site.brochure_url),
  }).filter(([, v]) => v))
  const savedLinks = Object.fromEntries(Object.entries(saved?.links || {}).filter(([, v]) => String(v || '').trim()))
  s.links = { ...DEFAULT_LINKS, ...fromSite, ...savedLinks }
  s.templates = { ...DEFAULT_TEMPLATES, ...(saved?.templates || {}) }
  return s
}

export const courseOf = (settings, name) =>
  (settings.courses || []).find(c => c.name === name) || { name: name || '', code: '', seats: '', mode: 'test', erp: '', paper: paper(100) }

// Two-digit year for roll numbers, from a session name like "2027-2028" or "2027-28".
export const sessionYY = session => { const m = String(session || '').match(/(\d{4})/); return m ? m[1].slice(2) : '' }

// The Reception status an enquiry should show for a pipeline stage (Reception uses New / Follow Up / Converted / Closed).
export function receptionStatusFor(stage, current) {
  if (stage === 'admitted') return 'Converted'
  if (stage === 'dropped') return 'Closed'
  if (stage === 'inquiry' && (!current || current === 'New')) return 'New'
  return 'Follow Up'
}

// Where an enquiry stands. Old stage ids (from the first version and the offline tracker) map to the new steps.
const OLD_STAGE = { form_issued: 'form_taken', test: 'admit_card', counselling: 'admission_form' }
export function stageOf(row) {
  const s = OLD_STAGE[row.pipeline_stage] || row.pipeline_stage
  if (s && STAGE_INDEX[s] !== undefined) return s
  if (row.status === 'Converted') return 'admitted'
  if (row.status === 'Closed') return 'dropped'
  return 'inquiry'
}
export const reached = (row, stage) => stageOf(row) !== 'dropped' && STAGE_INDEX[stageOf(row)] >= STAGE_INDEX[stage]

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
  if (to !== 'dropped' && at >= STAGE_INDEX.form_taken && !p.form_no) p.form_no = nextFormNo(rows, settings.formPrefix)
  if (to !== 'dropped' && at >= STAGE_INDEX.form_submitted && !p.roll_no) p.roll_no = nextRollNo(rows, courseOf(settings, row.course_interest).code, sessionYY(session || row.session))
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

// OMR answers and keys are typed as letters, one per question ("ABDC…"); "-", ".", "_", "0", "X" or a space = left blank.
// Numbered input ("1A 2B 3-") is also understood; commas and line breaks are ignored.
export function cleanAnswers(text) {
  const s = String(text || '').toUpperCase()
  if (/\d\s*[).:-]?\s*[A-E]/.test(s) && /^\s*\d/.test(s)) {
    const out = []
    for (const m of s.matchAll(/(\d+)\s*[).:]?\s*([A-E]|-)/g)) out[parseInt(m[1], 10) - 1] = m[2] === '-' ? '' : m[2]
    return Array.from(out, x => x || '')
  }
  return [...s.replace(/[,;|/\n\r\t]/g, '')].map(ch => /[A-E]/.test(ch) ? ch : '')
}
export function scoreOmr(answers, key, { marks = 1, negative = 0 } = {}) {
  const a = cleanAnswers(answers), k = cleanAnswers(key)
  let correct = 0, wrong = 0, blank = 0
  for (let i = 0; i < k.length; i++) {
    if (!k[i]) continue                 // a question with no key (dropped / bonus) is not counted
    if (!a[i]) blank++
    else if (a[i] === k[i]) correct++
    else wrong++
  }
  const score = Math.round((correct * Number(marks || 0) - wrong * Number(negative || 0)) * 100) / 100
  return { correct, wrong, blank, score }
}

export const niceDate = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); if (!m) return d || ''; return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) }

// Fills {placeholders} in a WhatsApp template. A line left with only a label (e.g. "Prospectus: " when no prospectus
// link is set) is dropped, so parents never get an empty link.
export function fillTemplate(tpl, row, { settings, session } = {}) {
  const p = row.pipeline || {}, c = courseOf(settings, row.course_interest), L = settings.links || {}
  const test = c.mode === 'oopt' ? settings.ooptDate : settings.testDate
  const v = {
    ...L,
    parent: row.parent_name || 'Parent', student: row.student_name || '', course: row.course_interest ? `${row.course_interest} Course` : 'course',
    session: session || row.session || '', formNo: p.form_no || '', rollNo: p.roll_no || '', score: p.score ?? '', rank: p.rank ?? '',
    result: p.result || '', concession: p.concession ? `${p.concession}%` : '', gcc: row.admitted_gcc || '',
    testName: c.mode === 'oopt' ? 'Counselling + OOPT' : 'Entrance test', testDate: test ? niceDate(test) : 'to be announced',
    testTime: settings.testTime || '', reportingTime: settings.reportingTime || '', venue: settings.venue || '',
    resultDate: settings.resultDate ? niceDate(settings.resultDate) : 'to be announced',
    formsFrom: settings.formsFrom || '', lastDate: settings.lastDate || '', classesBegin: settings.classesBegin || '',
  }
  return String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '')
    .split('\n').filter(line => !/^[^:]{2,30}:\s*$/.test(line.trim())).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

// All institute links as one message, for "Share all links".
export function linksMessage(links) {
  return ['Guidance Navodaya & Sainik Institute, Khangabok', ...LINK_FIELDS.filter(([k]) => links[k]).map(([k, label]) => `${label}: ${links[k]}`)].join('\n')
}

// wa.me link to a parent (Indian mobile numbers get the 91 country code).
export const digits = v => String(v || '').replace(/\D/g, '').slice(-10)
export const waLink = (phone, text) => { const d = digits(phone); return d.length === 10 ? `https://wa.me/91${d}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}` }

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
  const stage = stageOf({ pipeline_stage: r.stage })
  const course = LEGACY_COURSE[r.course] || nn(r.course)
  const address = [r.village, r.district].map(nn).filter(Boolean).join(', ')
  const dates = {}
  ;['form_issued', 'form_submitted', 'result', 'admitted'].forEach(k => { if (r['d_' + k]) dates[OLD_STAGE[k] || k] = r['d_' + k] })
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
      concession_note: r.concessionNote, drop_reason: r.dropReason, dates,
      log: Array.isArray(r.log) ? r.log.map(l => ({ at: l.t, msg: l.m })) : [],
    }).filter(([, v]) => v !== undefined && v !== null && v !== '')),
  }
}
