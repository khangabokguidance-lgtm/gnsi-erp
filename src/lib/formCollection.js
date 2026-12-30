// formCollection.js — the rules behind Admissions → Form Collection (one row per entrance/admission form
// received at the office for a session). Pure functions only, so the screen and the tests share them.
//
// Facts below are the ones the institute has confirmed for session 2027-28 (11th batch). Anything not yet
// confirmed (the form fee, the entrance test date) is deliberately NOT filled in: the screen shows it as
// "to be confirmed" and staff type the amount actually paid on each form.

export const FORM_SESSION = '2027-28'
export const FORM_BATCH_LABEL = '11th batch'
// Form sale window announced on the 2027-28 material.
export const FORM_SALE = { from: '2026-12-10', to: '2026-12-25' }

// Courses a form can be for, with the seats announced for 2027-28. null = seats not announced.
export const FORM_COURSES = [
  { id: 'Foundation', label: 'Foundation', seats: 60 },
  { id: 'Navodaya', label: 'Navodaya (JNVST)', seats: 80 },
  { id: 'Sainik', label: 'Sainik (AISSEE)', seats: 80 },
  { id: 'RMS', label: 'RMS', seats: 20 },
  { id: 'Combined', label: 'Combined course', seats: null },
]
export const FORM_COURSE_IDS = FORM_COURSES.map(c => c.id)

// A form's life at the office: taken (sold / given to a parent) → submitted back filled in → checked.
// Incomplete = sent back for missing papers; Cancelled = withdrawn (kept for the record, not counted).
// Roll numbers, admit cards, test day, marks and admission then run on the linked Entrance exam.
export const FORM_STATUSES = ['Taken', 'Submitted', 'Incomplete', 'Verified', 'Cancelled']
export const FORM_STATUS_COLOR = {
  Taken: '#A16207', Submitted: '#1D4F91', Incomplete: '#B45309', Verified: '#15803D', Cancelled: '#8A94A6',
}
// Has the filled form come back to the office?
export const isSubmitted = r => ['Submitted', 'Incomplete', 'Verified'].includes(r?.status)
export const PAY_MODES = ['Cash', 'UPI', 'Bank', 'Free / waived']
export const FREE_MODE = 'Free / waived'
// Has this paper form got its payment details? (amount + mode + receipt/UTR, or marked free / waived)
export function paymentDone(r) {
  if (!r || r.online) return true
  if (r.pay_mode === FREE_MODE) return true
  return !!r.pay_mode && Number(r.fee_paid) > 0 && !!clean(r.receipt_no)
}

const clean = v => String(v ?? '').trim().replace(/\s+/g, ' ')
export const today = () => new Date().toLocaleDateString('en-CA')

// ── Everything the paper Entrance Test Application Form 2027-28 asks (Legal form, 2 pages) ─────────────────
// Kept in admission_forms.details (jsonb). Aadhaar: only the last 4 digits are kept, as on the online form.
export const FORM_GENDERS = ['Boy', 'Girl']
export const FORM_CATEGORIES = ['General', 'OBC', 'SC', 'ST']
export const HEARD_OPTIONS = ['Facebook / Instagram', 'Banner / poster', 'Our website', 'Friend / relative', 'Parent of a GNSI student']
// Photocopies the form asks parents to attach.
export const FORM_DOCS = ['Aadhaar card of the student', '4 passport-size colour photos', 'IDP certificate / proof (if IDP)']
const DETAIL_TEXT = ['dob', 'gender', 'category', 'idp', 'father_name', 'father_job', 'mother_name', 'mother_job', 'guardian_name', 'guardian_relation',
  'whatsapp', 'mobile2', 'addr_locality', 'addr_village', 'addr_po', 'addr_district', 'addr_pin', 'verified_by', 'marks_rank', 'photo_path']
const digitsOf = v => String(v ?? '').replace(/\D/g, '')
const blankRec = { class: '', school: '', year: '', marks: '' }

// Clean the details typed in the form window. Returns { details, errors }; empty fields are left out.
export function cleanDetails(input = {}) {
  const d = {}, errors = []
  DETAIL_TEXT.forEach(k => { const v = clean(input[k]); if (v) d[k] = v })
  if (d.dob) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dob) || Number.isNaN(new Date(d.dob).getTime()) || d.dob >= today()) errors.push('Date of birth is not a valid date.')
  }
  if (d.gender && !FORM_GENDERS.includes(d.gender)) errors.push('Choose Boy or Girl.')
  if (d.category && !FORM_CATEGORIES.includes(d.category)) errors.push('Unknown category.')
  if (d.idp && !['Yes', 'No'].includes(d.idp)) errors.push('IDP student must be Yes or No.')
  const a = digitsOf(input.aadhaar)
  if (a) {
    if (a.length === 12) d.aadhaar_last4 = a.slice(-4)
    else if (a.length === 4 && input.aadhaar_last4) d.aadhaar_last4 = a
    else errors.push('Aadhaar number must be 12 digits (only the last 4 are kept).')
  } else if (clean(input.aadhaar_last4)) d.aadhaar_last4 = digitsOf(input.aadhaar_last4).slice(-4)
  for (const k of ['whatsapp', 'mobile2']) {
    if (d[k]) { d[k] = d[k].replace(/[^\d+]/g, ''); if (digitsOf(d[k]).length < 10) errors.push(`${k === 'whatsapp' ? 'WhatsApp' : 'Other mobile'} number looks too short.`) }
  }
  if (d.addr_pin && !/^\d{6}$/.test(d.addr_pin)) errors.push('PIN code must be 6 digits.')
  const recs = (Array.isArray(input.records) ? input.records : []).slice(0, 2)
    .map(r => ({ class: clean(r?.class), school: clean(r?.school), year: clean(r?.year), marks: clean(r?.marks) }))
    .filter(r => r.class || r.school || r.year || r.marks)
  if (recs.length) d.records = recs
  const heard = (Array.isArray(input.heard) ? input.heard : []).filter(h => HEARD_OPTIONS.includes(h))
  if (heard.length) d.heard = [...new Set(heard)]
  const docs = (Array.isArray(input.docs) ? input.docs : []).filter(x => FORM_DOCS.includes(x))
  if (docs.length) d.docs = [...new Set(docs)]
  if (input.photo === true) d.photo = true
  if (input.declaration === true) d.declaration = true
  return { details: d, errors }
}
// The details of a saved form, ready for the form window (two academic-record rows always present).
export function detailsForEdit(details) {
  const d = details && typeof details === 'object' ? details : {}
  const recs = Array.isArray(d.records) ? d.records : []
  return { ...d, aadhaar: d.aadhaar_last4 ? '•••• •••• ' + d.aadhaar_last4 : '', records: [recs[0] || { ...blankRec }, recs[1] || { ...blankRec }], heard: d.heard || [], docs: d.docs || [] }
}
// One-line address from the form's address boxes.
export const formAddress = d => [d?.addr_locality, d?.addr_village, d?.addr_po ? 'PO ' + d.addr_po : '', d?.addr_district, d?.addr_pin].map(clean).filter(Boolean).join(', ')
// Fields of the paper form still empty (shown on each row; not required for saving). Guardian, other mobile and the
// second school record are only for students who have them; IDP proof only for IDP students.
export function missingFields(r) {
  const d = r?.details || {}, m = []
  const need = (v, label) => { if (!clean(v)) m.push(label) }
  need(d.dob, 'date of birth'); need(d.gender, 'gender'); need(r?.current_class, 'class now studying'); need(r?.school, 'present school')
  need(d.category, 'category'); need(d.idp, 'IDP student'); need(d.aadhaar_last4, 'Aadhaar No.')
  if (!d.photo) m.push('photo pasted')
  need(d.father_name, "father's name"); need(d.father_job, "father's occupation"); need(d.mother_name, "mother's name"); need(d.mother_job, "mother's occupation")
  need(r?.phone, 'mobile No.'); need(d.whatsapp, 'WhatsApp No.')
  need(d.addr_locality, 'house / locality'); need(d.addr_village, 'village / town'); need(d.addr_po, 'post office'); need(d.addr_district, 'district'); need(d.addr_pin, 'PIN code')
  const rec = (d.records || [])[0] || {}
  if (!clean(rec.class) || !clean(rec.school) || !clean(rec.year) || !clean(rec.marks)) m.push('academic record (class, school, year, marks)')
  if (!(d.heard || []).length) m.push('how did you hear')
  if (!d.declaration) m.push('declaration signed')
  const docs = d.docs || []
  const needDocs = FORM_DOCS.filter(x => !/IDP/.test(x) || d.idp === 'Yes')
  if (needDocs.some(x => !docs.includes(x))) m.push('photocopies attached')
  if (r?.status === 'Verified') need(d.verified_by, 'verified by')
  return m
}
// How much of the paper form has been typed in (for the "details" badge on each row).
export function detailsDone(r) {
  const d = r?.details || {}
  const need = [r?.student_name, r?.course, d.dob, d.gender, d.category, d.father_name, d.mother_name, r?.phone, d.addr_village || d.addr_locality, d.addr_district]
  return { filled: need.filter(v => clean(v)).length, of: need.length }
}

// A course name as saved, whatever spelling was typed or imported ("navodaya", "JNV", "Sainik School").
export function normCourse(raw) {
  const s = clean(raw).toLowerCase()
  if (!s) return ''
  if (/found/.test(s)) return 'Foundation'
  if (/navod|jnv/.test(s)) return 'Navodaya'
  if (/rms|military/.test(s)) return 'RMS'
  if (/sainik|aissee/.test(s)) return 'Sainik'
  if (/comb/.test(s)) return 'Combined'
  return clean(raw)
}

// Form numbers: "F-0001"-style, per session. The next number is one past the highest number seen,
// so a deleted or skipped form never makes two forms share a number.
export function formSeq(formNo) {
  const m = /(\d+)\s*$/.exec(clean(formNo))
  return m ? Number(m[1]) : 0
}
export function nextFormNo(rows, prefix = 'F-') {
  const top = (rows || []).reduce((mx, r) => Math.max(mx, formSeq(r.form_no)), 0)
  return prefix + String(top + 1).padStart(4, '0')
}

// Was the form received inside the announced sale window?
export function inSaleWindow(date, win = FORM_SALE) {
  const d = clean(date)
  return !!d && d >= win.from && d <= win.to
}

// Check one form before it is saved. Returns { ok, errors, row } — row is the cleaned record to write.
export function validateForm(input, existing = []) {
  const errors = []
  const row = {
    session: clean(input.session) || FORM_SESSION,
    form_no: clean(input.form_no).toUpperCase(),
    student_name: clean(input.student_name),
    course: normCourse(input.course),
    current_class: clean(input.current_class),
    school: clean(input.school),
    phone: clean(input.phone).replace(/[^\d+]/g, ''),
    taken_on: clean(input.taken_on) || today(),
    received_on: clean(input.received_on) || null,
    fee_paid: input.fee_paid === '' || input.fee_paid == null ? null : Number(input.fee_paid),
    pay_mode: clean(input.pay_mode) || null,
    receipt_no: clean(input.receipt_no) || null,
    status: clean(input.status) || 'Taken',
    remarks: clean(input.remarks) || null,
  }
  const det = cleanDetails(input.details || {})
  row.details = Object.keys(det.details).length ? det.details : null
  errors.push(...det.errors)
  if (!row.form_no) errors.push('Form number is needed.')
  if (!row.student_name) errors.push('Student name is needed.')
  if (!FORM_COURSE_IDS.includes(row.course)) errors.push('Choose the course the form is for.')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.taken_on)) errors.push('Date the form was taken is not a valid date.')
  // A submitted form needs its return date; default it to today so the counter is quick.
  if (isSubmitted(row) && !row.received_on) row.received_on = today()
  if (row.received_on && !/^\d{4}-\d{2}-\d{2}$/.test(row.received_on)) errors.push('Date submitted is not a valid date.')
  if (row.received_on && row.received_on < row.taken_on) errors.push('Date submitted cannot be before the date the form was taken.')
  if (row.fee_paid != null && (!Number.isFinite(row.fee_paid) || row.fee_paid < 0)) errors.push('Fee paid must be a number (0 or more).')
  // Payment is compulsory (Himan, 11 Dec 2026): no form is saved without how much was paid, how, and the receipt / UTR no.
  if (row.status !== 'Cancelled') {
    if (row.pay_mode === FREE_MODE) { row.fee_paid = 0 }
    else {
      if (!row.pay_mode) errors.push('Payment: choose how the fee was paid (Cash, UPI, Bank, or Free / waived).')
      if (!(row.fee_paid > 0)) errors.push('Payment: type the amount paid (₹).')
      if (!row.receipt_no) errors.push(row.pay_mode === 'UPI' ? 'Payment: type the UPI transaction ID (UTR).' : 'Payment: type the receipt number.')
    }
  }
  if (row.phone && row.phone.replace(/\D/g, '').length < 10) errors.push('Phone number looks too short.')
  // Fields Himan picked as compulsory (12 Dec 2026). The rest stay optional; missingFields() shows staff what is still empty.
  if (row.status !== 'Cancelled') {
    const dd = row.details || {}, miss = []
    const need = (v, label) => { if (!clean(v)) miss.push(label) }
    need(dd.dob, 'date of birth'); need(dd.gender, 'gender'); need(row.current_class, 'class now studying'); need(row.school, 'present school')
    need(dd.category, 'category'); need(dd.idp, 'IDP student (Yes / No)'); need(dd.aadhaar_last4, 'Aadhaar No.')
    need(dd.father_name, "father's name"); need(dd.mother_name, "mother's name")
    need(row.phone, 'mobile No.'); need(dd.whatsapp, 'WhatsApp No.')
    need(dd.addr_village || dd.addr_locality, 'address (village / town)'); need(dd.addr_district, 'address (district)')
    if (!(dd.heard || []).length) miss.push('how did you hear about GNSI')
    if (isSubmitted(row)) need(row.received_on, 'date submitted back')
    if (row.status === 'Verified') need(dd.verified_by, 'verified by')
    if (miss.length) errors.push(`Please fill: ${miss.join(', ')}.`)
  }
  if (!FORM_STATUSES.includes(row.status)) errors.push('Unknown status.')
  const dup = (existing || []).find(r => r.id !== input.id && clean(r.session) === row.session && clean(r.form_no).toUpperCase() === row.form_no)
  if (dup) errors.push(`Form number ${row.form_no} is already used (${dup.student_name}).`)
  const twin = (existing || []).find(r => r.id !== input.id && clean(r.session) === row.session && r.status !== 'Cancelled'
    && clean(r.student_name).toLowerCase() === row.student_name.toLowerCase() && r.course === row.course
    && (!row.phone || !r.phone || r.phone === row.phone))
  const warnings = twin ? [`${row.student_name} already has a ${row.course} form (${twin.form_no}). Saved anyway if you continue.`] : []
  return { ok: errors.length === 0, errors, warnings, row }
}

// Search + filters used by the list. q matches name, form no., school, receipt no. or phone digits.
// "Class now studying" is typed by hand, so "5", "5th", "Std V" and "class 5" must count as one class.
export const NO_CLASS = 'Not filled'
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 }
export function classOf(value) {
  const raw = clean(value)
  if (!raw) return NO_CLASS
  // Online forms may hold "Class 5→6" (now → joining): the first class is the one being studied.
  const s = raw.toLowerCase().split(/→|->/)[0].replace(/\b(class|std|standard|grade)\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
  const m = s.match(/^(\d{1,2}) ?(?:st|nd|rd|th)?(?: [a-e])?$/) || s.match(/^([ivx]+)(?: [a-e])?$/)
  const n = m ? Number(m[1]) || ROMAN[m[1]] : 0
  return n >= 1 && n <= 12 ? `Class ${n}` : raw
}
// The choices for the Class filter: only classes that some form actually has, lowest first, "Not filled" last.
export function classOptions(rows) {
  const set = new Set((rows || []).map(r => classOf(r.current_class)))
  return [...set].sort((a, b) => (a === NO_CLASS) - (b === NO_CLASS) || a.localeCompare(b, undefined, { numeric: true }))
}

// ── Extra list filters ──────────────────────────────────────────────────────────────────────────────────
// Each reads one value of a form. Typed values are grouped without regard to capitals and extra spaces.
const FILTER_FIELDS = {
  gender: r => ({ male: 'Boy', female: 'Girl' }[clean(r.details?.gender).toLowerCase()] || r.details?.gender),
  category: r => r.details?.category,
  school: r => r.school,
  district: r => r.details?.addr_district,
  payMode: r => r.pay_mode,
}
const fieldKey = (r, field) => clean(FILTER_FIELDS[field](r)).toLowerCase() || NO_CLASS.toLowerCase()
// The choices for one of those filters: only values some form has, A to Z, "Not filled" last, with how many forms each.
export function fieldOptions(rows, field) {
  const map = new Map()
  ;(rows || []).forEach(r => {
    const value = fieldKey(r, field)
    const o = map.get(value) || { value, label: clean(FILTER_FIELDS[field](r)) || NO_CLASS, n: 0 }
    o.n++
    map.set(value, o)
  })
  const last = NO_CLASS.toLowerCase()
  return [...map.values()].sort((a, b) => (a.value === last) - (b.value === last) || a.label.localeCompare(b.label, undefined, { numeric: true }))
}
export const SORTS = [
  { id: 'newest', label: 'Newest first' }, { id: 'oldest', label: 'Oldest first' },
  { id: 'name', label: 'Student name A–Z' }, { id: 'formNo', label: 'Form number' },
]
export function sortForms(rows, sort = 'newest') {
  const num = (a, b) => String(a.form_no).localeCompare(String(b.form_no), undefined, { numeric: true })
  const day = (a, b) => (a.taken_on || '').localeCompare(b.taken_on || '') || num(a, b)
  const by = { newest: (a, b) => day(b, a), oldest: day, formNo: num, name: (a, b) => clean(a.student_name).localeCompare(clean(b.student_name)) || num(a, b) }
  return [...(rows || [])].sort(by[sort] || by.newest)
}

export function filterForms(rows, { q = '', course = 'All', status = 'All', from = '', to = '', paid = 'All', stage = 'All', cls = 'All', gender = 'All', category = 'All', school = 'All', district = 'All', payMode = 'All', source = 'All', details = 'All' } = {}, stageOf = null) {
  const picked = Object.entries({ gender, category, school, district, payMode }).filter(([, v]) => v !== 'All')
  const s = clean(q).toLowerCase(), digits = s.replace(/\D/g, '')
  return (rows || []).filter(r => {
    if (course !== 'All' && r.course !== course) return false
    if (status !== 'All' && r.status !== status) return false
    if (cls !== 'All' && classOf(r.current_class) !== cls) return false
    if (picked.some(([field, v]) => fieldKey(r, field) !== v)) return false
    if (source !== 'All' && (r.online ? 'Online' : 'Paper') !== source) return false
    // Only paper forms are typed in at the office, so online applications are in neither group.
    if (details !== 'All' && (r.online || (missingFields(r).length ? 'Missing' : 'Complete') !== details)) return false
    if (from && (r.taken_on || '') < from) return false
    if (to && (r.taken_on || '') > to) return false
    if (stage !== 'All' && stageOf && stageOf(r) !== stage) return false
    const hasFee = Number(r.fee_paid) > 0
    if (paid === 'Paid' && !hasFee) return false
    if (paid === 'Not paid' && hasFee) return false
    if (!s) return true
    const hay = [r.student_name, r.form_no, r.school, r.receipt_no, r.current_class, r.remarks, r.application_no].map(v => clean(v).toLowerCase()).join(' | ')
    if (hay.includes(s)) return true
    return digits.length >= 4 && String(r.phone || '').includes(digits)
  })
}

// Counts per course (live forms only — Cancelled is counted separately) and totals.
export function formCounts(rows) {
  const live = (rows || []).filter(r => r.status !== 'Cancelled')
  const byCourse = FORM_COURSES.map(c => {
    const mine = live.filter(r => r.course === c.id)
    return {
      ...c,
      taken: mine.length,
      submitted: mine.filter(isSubmitted).length,
      verified: mine.filter(r => r.status === 'Verified').length,
      fee: mine.reduce((t, r) => t + (Number(r.fee_paid) || 0), 0),
      ratio: c.seats ? mine.filter(isSubmitted).length / c.seats : null,
    }
  })
  const byStatus = Object.fromEntries(FORM_STATUSES.map(s => [s, (rows || []).filter(r => r.status === s).length]))
  const days = {}
  live.forEach(r => {
    if (r.taken_on) (days[r.taken_on] ||= { taken: 0, submitted: 0 }).taken++
    if (r.received_on && isSubmitted(r)) (days[r.received_on] ||= { taken: 0, submitted: 0 }).submitted++
  })
  return {
    taken: live.length,
    submitted: live.filter(isSubmitted).length,
    pending: live.filter(r => r.status === 'Taken').length,
    verified: live.filter(r => r.status === 'Verified').length,
    cancelled: byStatus.Cancelled,
    fee: live.reduce((t, r) => t + (Number(r.fee_paid) || 0), 0),
    todayTaken: days[today()]?.taken || 0,
    todaySubmitted: days[today()]?.submitted || 0,
    byCourse, byStatus,
    byDay: Object.entries(days).sort(([a], [b]) => a.localeCompare(b)).map(([date, n]) => ({ date, ...n })),
  }
}

// Rows for the CSV export (staff-only file; the screen is behind log-in).
export const EXPORT_COLUMNS = ['Form No', 'Session', 'Student Name', 'Course', 'Present Class', 'School', 'Phone', 'Date of Birth', 'Gender', 'Category', 'IDP', 'Aadhaar (last 4)',
  'Father', 'Father Occupation', 'Mother', 'Mother Occupation', 'Guardian', 'WhatsApp', 'Other Mobile', 'Address', 'District', 'PIN', 'Previous School / Marks', 'Heard From', 'Documents', 'Date Taken', 'Date Submitted', 'Fee Paid', 'Pay Mode', 'Receipt No', 'Form Status', 'Stage', 'Application No', 'Roll No', 'Marks', 'Rank', 'Result', 'Remarks', 'Entered By']
export function exportRows(rows, info = () => ({})) {
  return (rows || []).map(r => {
    const x = info(r) || {}
    const d = r.details || {}
    return {
      'Form No': r.form_no, Session: r.session, 'Student Name': r.student_name, Course: r.course,
      'Present Class': r.current_class || '', School: r.school || '', Phone: r.phone || '',
      'Date of Birth': d.dob || '', Gender: d.gender || '', Category: d.category || '', IDP: d.idp || '', 'Aadhaar (last 4)': d.aadhaar_last4 || '',
      Father: d.father_name || '', 'Father Occupation': d.father_job || '', Mother: d.mother_name || '', 'Mother Occupation': d.mother_job || '',
      Guardian: d.guardian_name ? d.guardian_name + (d.guardian_relation ? ` (${d.guardian_relation})` : '') : '', WhatsApp: d.whatsapp || '', 'Other Mobile': d.mobile2 || '',
      Address: formAddress(d), District: d.addr_district || '', PIN: d.addr_pin || '',
      'Previous School / Marks': (d.records || []).map(x => [x.class, x.school, x.year, x.marks].filter(Boolean).join(' · ')).join(' | '),
      'Heard From': (d.heard || []).join(', '), Documents: (d.docs || []).join(', '),
      'Date Taken': r.taken_on || '', 'Date Submitted': r.received_on || '', 'Fee Paid': r.fee_paid ?? '', 'Pay Mode': r.pay_mode || '',
      'Receipt No': r.receipt_no || '', 'Form Status': r.status, Stage: x.stage || '', 'Application No': x.application_no || '',
      'Roll No': x.roll ?? '', Marks: x.marks ?? '', Rank: x.rank ?? '', Result: x.result || '', Remarks: r.remarks || '', 'Entered By': r.received_by || '',
    }
  })
}

// ── The whole journey of one form, step by step ─────────────────────────────────────────────────────────
// cand = the linked entrance_candidates row (or null), res = its latest entrance_results row (or null).
export const STEPS = [
  { id: 'taken', label: 'Form taken' },
  { id: 'submitted', label: 'Form submitted' },
  { id: 'verified', label: 'Checked' },
  { id: 'roll', label: 'Roll no. given' },
  { id: 'admit', label: 'Admit card' },
  { id: 'appeared', label: 'Test taken' },
  { id: 'marks', label: 'Marks entered' },
  { id: 'result', label: 'Result' },
  { id: 'admitted', label: 'Admitted' },
]
export function stageOf(form, cand = null, res = null) {
  if (!form || form.status === 'Cancelled') return 'cancelled'
  if (res && res.result_status === 'Admitted') return 'admitted'
  if (res && ['Pass', 'Fail', 'Waitlist', 'Rejected'].includes(res.result_status)) return 'result'
  if (res && res.total_marks != null) return 'marks'
  if (cand && ['Appeared', 'Absent'].includes(cand.status)) return 'appeared'
  if (cand && cand.status === 'Hall Ticket Issued') return 'admit'
  if (cand) return 'roll'
  if (form.status === 'Verified') return 'verified'
  if (isSubmitted(form)) return 'submitted'
  return 'taken'
}
export const stepIndex = id => STEPS.findIndex(s => s.id === id)
// How many forms have reached each step (a form at "marks" has also passed every earlier step).
export function stepCounts(stages) {
  return STEPS.map((s, i) => ({ ...s, n: stages.filter(st => stepIndex(st) >= i).length }))
}

// The entrance_candidates row a checked form becomes. Only what the paper form holds is copied; the rest
// (date of birth, parents, address) is filled in the Entrance module from the paper form if needed.
export const COURSE_CLASS = { Foundation: '', Navodaya: 'Class 5→6', Sainik: 'Class 5→6', RMS: 'Class 5→6', Combined: '' }
export function candidateFromForm(form, { exam, roll, applicationNo, feeSettled }) {
  return {
    exam_id: exam.id,
    student_name: form.student_name,
    phone: String(form.phone || '').replace(/\D/g, '').slice(-10) || null,
    school: form.school || null,
    class_studying: form.current_class || COURSE_CLASS[form.course] || null,
    category: 'General',
    status: 'Registered',
    verified: form.status === 'Verified',
    source: 'form',
    roll_number: roll,
    application_no: applicationNo,
    fee_status: feeSettled ? 'Paid' : 'Unpaid',
    fee_ref: form.receipt_no || (feeSettled ? 'FORM ' + form.form_no : null),
    reg_details: { form_no: form.form_no, form_session: form.session, course: form.course, ...regExtras(form.details) },
    ...candidateExtras(form.details),
  }
}
// What the paper form adds to the entrance candidate (only fields that were filled in).
function candidateExtras(d) {
  if (!d) return {}
  const o = {}
  if (d.dob) o.dob = d.dob
  if (d.gender) o.gender = d.gender
  if (d.category) o.category = d.category
  if (d.father_name || d.guardian_name) o.father_name = d.father_name || d.guardian_name
  if (d.mother_name) o.mother_name = d.mother_name
  const addr = formAddress(d)
  if (addr) o.address = addr
  if (d.photo_path) o.photo_url = d.photo_path   // the photo taken for the form prints on the admit card
  return o
}
function regExtras(d) {
  if (!d) return {}
  const o = {}
  if (d.aadhaar_last4) o.aadhaar_last4 = d.aadhaar_last4
  if (d.idp) o.idp = d.idp
  if (d.mobile2) o.alt_phone = digitsOf(d.mobile2).slice(-10)
  if (d.whatsapp) o.whatsapp = digitsOf(d.whatsapp).slice(-10)
  if (d.addr_district) o.district = d.addr_district
  if (d.addr_pin) o.pincode = d.addr_pin
  if (d.father_job) o.father_occupation = d.father_job
  if (d.mother_job) o.mother_occupation = d.mother_job
  if (d.guardian_name) o.guardian = d.guardian_name + (d.guardian_relation ? ` (${d.guardian_relation})` : '')
  return o
}

// ── Online forms ─────────────────────────────────────────────────────────────────────────────────────────
// "Apply online" on the website opens the online entrance form (/exam-registration). Those applicants land in
// entrance_candidates (source 'online') with a roll number already, so they are shown here as forms too —
// read-only rows, numbered by their application number — so the counts cover paper and online forms alike.
const EXAM_COURSE = { sainik: 'Sainik', navodaya: 'Navodaya', rms: 'RMS', foundation: 'Foundation' }
export function examCourse(exam) {
  const key = String(exam?.course || '').toLowerCase()
  if (EXAM_COURSE[key]) return EXAM_COURSE[key]
  // The Common Entrance Test covers several courses: the applicant's own choice (reg_details.course) decides.
  const n = normCourse(exam?.exam_type)
  return FORM_COURSE_IDS.includes(n) ? n : ''
}
export function onlineForms(cands, exam, forms, session = FORM_SESSION) {
  if (!exam) return []
  const linked = new Set((forms || []).map(f => String(f.candidate_id || '')).filter(Boolean))
  return (cands || [])
    .filter(c => String(c.exam_id) === String(exam.id) && c.source === 'online' && !linked.has(String(c.id)))
    .map(c => {
      const day = String(c.created_at || '').slice(0, 10) || null
      const fee = Math.max(0, Number(exam.application_fee) || 0)
      const regCourse = normCourse(c.reg_details?.course)
      return {
        id: 'online-' + c.id, online: true, session,
        form_no: c.application_no || `ONLINE-${c.id}`,
        student_name: c.student_name || '',
        course: FORM_COURSE_IDS.includes(regCourse) ? regCourse : examCourse(exam),
        current_class: c.class_studying || '', school: c.school || '', phone: c.phone || '',
        taken_on: day, received_on: day,
        fee_paid: c.fee_status === 'Paid' && fee > 0 ? fee : null,
        pay_mode: c.fee_status === 'Paid' ? 'Online' : null, receipt_no: c.fee_ref || null,
        status: c.status === 'Disqualified' ? 'Cancelled' : c.verified ? 'Verified' : 'Submitted',
        remarks: 'Applied online' + (fee > 0 && c.fee_status !== 'Paid' && c.fee_status !== 'Waived'
          ? (/^GPAY [A-Z0-9]+$/.test(String(c.fee_ref || '')) ? ` · GPay UTR ${String(c.fee_ref).slice(5)} — to confirm` : ' · fee not paid yet') : ''),
        upi_pending: fee > 0 && !['Paid', 'Waived'].includes(c.fee_status) && /^GPAY [A-Z0-9]+$/.test(String(c.fee_ref || '')),
        exam_id: String(exam.id), candidate_id: String(c.id), received_by: 'Website',
      }
    })
}
