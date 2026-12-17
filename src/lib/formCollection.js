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
  'whatsapp', 'mobile2', 'addr_locality', 'addr_village', 'addr_po', 'addr_district', 'addr_pin', 'verified_by', 'marks_rank']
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
  const files = (Array.isArray(input.files) ? input.files : []).slice(0, 12)
    .map(x => ({ path: clean(x?.path), name: clean(x?.name).slice(0, 80), at: clean(x?.at).slice(0, 10) })).filter(x => x.path)
  if (files.length) d.files = files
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
export function validateForm(input, existing = [], { lenient = false } = {}) {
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
    refund_amount: input.refund_amount === '' || input.refund_amount == null ? null : Number(input.refund_amount),
    refund_on: clean(input.refund_on) || null,
    refund_reason: clean(input.refund_reason) || null,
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
  // `lenient` (bulk import of old paper forms) skips only this block: the form then shows "N fields missing" until typed in.
  if (row.status !== 'Cancelled' && !lenient) {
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
  const live = (existing || []).filter(r => r.id !== input.id && clean(r.session) === row.session && r.status !== 'Cancelled')
  // The same phone number on a form of another child: a sibling, or the same child entered twice under a spelling.
  const p10 = last10(row.phone)
  if (p10) {
    const same = live.find(r => last10(r.phone) === p10 && (!twin || r.id !== twin.id) && clean(r.student_name).toLowerCase() !== row.student_name.toLowerCase())
    if (same) warnings.push(`This phone number is also on form ${same.form_no} (${same.student_name}). Brothers / sisters are fine; check it is not the same child twice.`)
  }
  // A UPI / bank reference is unique to one payment; a cash receipt number should be too (one book receipt may cover two children).
  if (row.receipt_no && row.status !== 'Cancelled' && row.pay_mode !== FREE_MODE) {
    const rcpt = row.receipt_no.toLowerCase()
    const used = live.find(r => r.pay_mode !== FREE_MODE && clean(r.receipt_no).toLowerCase() === rcpt)
    if (used) {
      const msg = `${row.pay_mode === 'UPI' ? 'UPI transaction ID' : row.pay_mode === 'Bank' ? 'Bank reference' : 'Receipt number'} ${row.receipt_no} is already on form ${used.form_no} (${used.student_name}).`
      if (['UPI', 'Bank'].includes(row.pay_mode)) errors.push(msg + ' A payment can be used for one form only.')
      else warnings.push(msg + ' Two children on one receipt?')
    }
  }
  // The usual fee of this course (what most paid forms paid): flag a different amount.
  if (row.status !== 'Cancelled' && row.pay_mode !== FREE_MODE && row.fee_paid > 0) {
    const u = usualFee(live, row.course)
    if (u && u.amount !== row.fee_paid) warnings.push(`Fee ₹${row.fee_paid} is different from the usual ₹${u.amount} for ${row.course} (${u.count} of ${u.of} paid forms).`)
  }
  // Refund: only on a cancelled form, never more than was paid, with a reason.
  if (row.refund_amount != null) {
    if (!Number.isFinite(row.refund_amount) || row.refund_amount < 0) errors.push('Refund must be a number (0 or more).')
    else if (row.refund_amount === 0) { row.refund_amount = null; row.refund_on = null; row.refund_reason = null }
    else {
      if (row.status !== 'Cancelled') errors.push('A refund can only be recorded on a Cancelled form.')
      if (row.refund_amount > (Number(row.fee_paid) || 0)) errors.push(`Refund cannot be more than the fee paid (₹${Number(row.fee_paid) || 0}).`)
      if (!row.refund_reason) errors.push('Refund: type the reason.')
      if (!row.refund_on) row.refund_on = today()
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.refund_on)) errors.push('Refund date is not a valid date.')
    }
  } else { row.refund_on = null; row.refund_reason = null }
  return { ok: errors.length === 0, errors, warnings, row }
}

const last10 = v => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : '' }
// The fee most paid paper forms of a course paid: the amount must be on at least 3 forms and on half of them. Else null.
export function usualFee(rows, course) {
  const paid = (rows || []).filter(r => !r.online && r.status !== 'Cancelled' && r.course === course && r.pay_mode !== FREE_MODE && Number(r.fee_paid) > 0)
  if (paid.length < 3) return null
  const tally = {}
  paid.forEach(r => { const a = Number(r.fee_paid); tally[a] = (tally[a] || 0) + 1 })
  const [amount, count] = Object.entries(tally).sort((a, b) => b[1] - a[1] || Number(b[0]) - Number(a[0]))[0]
  return count >= 3 && count * 2 >= paid.length ? { amount: Number(amount), count, of: paid.length } : null
}

// Search + filters used by the list. q matches name, form no., school, receipt no. or phone digits.
export function filterForms(rows, { q = '', course = 'All', status = 'All', from = '', to = '', paid = 'All', stage = 'All' } = {}, stageOf = null) {
  const s = clean(q).toLowerCase(), digits = s.replace(/\D/g, '')
  return (rows || []).filter(r => {
    if (course !== 'All' && r.course !== course) return false
    if (status !== 'All' && r.status !== status) return false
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
    refunded: (rows || []).filter(r => r.status === 'Cancelled').reduce((t, r) => t + (Number(r.refund_amount) || 0), 0),
    // fee taken on forms that were cancelled and not (fully) refunded: money still held by the institute
    feeHeld: (rows || []).filter(r => r.status === 'Cancelled' && !r.online).reduce((t, r) => t + Math.max(0, (Number(r.fee_paid) || 0) - (Number(r.refund_amount) || 0)), 0),
    fee: live.reduce((t, r) => t + (Number(r.fee_paid) || 0), 0),
    todayTaken: days[today()]?.taken || 0,
    todaySubmitted: days[today()]?.submitted || 0,
    byCourse, byStatus,
    byDay: Object.entries(days).sort(([a], [b]) => a.localeCompare(b)).map(([date, n]) => ({ date, ...n })),
  }
}

// Rows for the CSV export (staff-only file; the screen is behind log-in).
export const EXPORT_COLUMNS = ['Form No', 'Session', 'Student Name', 'Course', 'Present Class', 'School', 'Phone', 'Date of Birth', 'Gender', 'Category', 'IDP', 'Aadhaar (last 4)',
  'Father', 'Father Occupation', 'Mother', 'Mother Occupation', 'Guardian', 'WhatsApp', 'Other Mobile', 'Address', 'District', 'PIN', 'Previous School / Marks', 'Heard From', 'Documents', 'Date Taken', 'Date Submitted', 'Fee Paid', 'Pay Mode', 'Receipt No', 'Refund', 'Refund Date', 'Refund Reason', 'Form Status', 'Stage', 'Application No', 'Roll No', 'Marks', 'Rank', 'Result', 'Remarks', 'Entered By']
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
      'Receipt No': r.receipt_no || '', Refund: r.refund_amount ?? '', 'Refund Date': r.refund_on || '', 'Refund Reason': r.refund_reason || '', 'Form Status': r.status, Stage: x.stage || '', 'Application No': x.application_no || '',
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

// ── Bulk import of paper forms (CSV / tab-separated text pasted or opened from Excel) ───────────────────────
// First line = column names. Names are matched loosely ("Form No", "form number", "Student Name", "Mobile" ...).
// Forms are checked one by one with the same rules as the form window, except the long compulsory-details list
// (old paper forms are rarely complete: they show "N fields missing" until someone types the rest in).
const IMPORT_COLS = {
  form_no: ['form no', 'form number', 'form', 'formno', 'sl no'],
  student_name: ['student name', 'name', 'student', 'name of student', 'candidate'],
  course: ['course', 'entrance test for'],
  current_class: ['class', 'present class', 'class now studying', 'current class'],
  school: ['school', 'present school', 'name of school'],
  phone: ['phone', 'mobile', 'mobile no', 'mobile number', 'contact', 'phone no'],
  taken_on: ['taken', 'date taken', 'date form taken', 'taken on', 'date'],
  received_on: ['submitted', 'date submitted', 'received', 'received on', 'returned'],
  fee_paid: ['fee', 'fee paid', 'amount', 'amount paid'],
  pay_mode: ['mode', 'pay mode', 'paid by', 'payment mode', 'payment'],
  receipt_no: ['receipt', 'receipt no', 'receipt number', 'utr', 'transaction id', 'reference'],
  status: ['status', 'form status'],
  remarks: ['remarks', 'remark', 'note', 'notes'],
  dob: ['dob', 'date of birth', 'birth date'],
  gender: ['gender', 'sex'],
  category: ['category', 'caste'],
  idp: ['idp'],
  aadhaar: ['aadhaar', 'aadhar', 'aadhaar no'],
  father_name: ['father', 'father name', "father's name"],
  mother_name: ['mother', 'mother name', "mother's name"],
  whatsapp: ['whatsapp', 'whatsapp no'],
  addr_village: ['village', 'town', 'village town', 'address'],
  addr_district: ['district'],
  addr_pin: ['pin', 'pin code', 'pincode'],
}
const DETAIL_IMPORT = ['dob', 'gender', 'category', 'idp', 'aadhaar', 'father_name', 'mother_name', 'whatsapp', 'addr_village', 'addr_district', 'addr_pin']
const normHead = h => clean(h).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
const HEAD_TO_KEY = Object.fromEntries(Object.entries(IMPORT_COLS).flatMap(([k, names]) => names.map(n => [normHead(n), k])))

// Split CSV / TSV text into rows of cells (quotes and doubled quotes honoured).
export function parseTable(text) {
  const src = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const first = src.split('\n').find(l => l.trim()) || ''
  const delim = first.includes('\t') ? '\t' : ','
  const rows = []
  let cell = '', row = [], q = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (q) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += ch
    } else if (ch === '"' && !cell) q = true
    else if (ch === delim) { row.push(cell); cell = '' }
    else if (ch === '\n') { row.push(cell); cell = ''; if (row.some(c => clean(c))) rows.push(row); row = [] }
    else cell += ch
  }
  row.push(cell); if (row.some(c => clean(c))) rows.push(row)
  return rows
}
// 2026-12-14, 14/12/2026, 14-12-26 or 14.12.2026 → 2026-12-14. Anything else is returned as typed (and then rejected).
export function importDate(v) {
  const s = clean(v)
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s)
  if (!m) return s
  const y = m[3].length === 2 ? '20' + m[3] : m[3]
  const iso = `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return Number.isNaN(new Date(iso + 'T00:00:00').getTime()) || new Date(iso + 'T00:00:00').getDate() !== Number(m[1]) ? s : iso
}
const normMode = v => {
  const s = clean(v).toLowerCase()
  if (!s) return ''
  if (/free|waiv/.test(s)) return FREE_MODE
  if (/upi|gpay|google|phone ?pe|paytm/.test(s)) return 'UPI'
  if (/bank|neft|imps|cheque|transfer/.test(s)) return 'Bank'
  if (/cash/.test(s)) return 'Cash'
  return clean(v)
}
const normStatus = (v, received) => {
  const s = clean(v).toLowerCase()
  const hit = FORM_STATUSES.find(x => x.toLowerCase() === s)
  if (hit) return hit
  if (/verif|check/.test(s)) return 'Verified'
  if (/submit|receiv|return|back/.test(s)) return 'Submitted'
  if (/incomplete|pending doc/.test(s)) return 'Incomplete'
  if (/cancel|withdr/.test(s)) return 'Cancelled'
  return received ? 'Submitted' : 'Taken'
}
// → { rows: [{ line, ok, errors, warnings, row }], ok, bad, unknown: [unrecognised column names] }
export function parseFormImport(text, existing = [], { session = FORM_SESSION } = {}) {
  const table = parseTable(text)
  if (table.length < 2) return { rows: [], ok: 0, bad: 0, unknown: [], empty: true }
  const keys = table[0].map(h => HEAD_TO_KEY[normHead(h)] || '')
  const unknown = table[0].filter((h, i) => clean(h) && !keys[i]).map(clean)
  const seen = [...(existing || [])]
  const out = []
  let nextNo = nextFormNo(existing)
  table.slice(1).forEach((cells, idx) => {
    const raw = {}
    keys.forEach((k, i) => { if (k && clean(cells[i])) raw[k] = clean(cells[i]) })
    const details = {}
    DETAIL_IMPORT.forEach(k => { if (raw[k]) details[k] = raw[k] })
    if (details.dob) details.dob = importDate(details.dob)
    if (details.gender) details.gender = /^(g|f)/i.test(details.gender) ? 'Girl' : /^(b|m)/i.test(details.gender) ? 'Boy' : details.gender
    if (details.category) details.category = FORM_CATEGORIES.find(c => c.toLowerCase() === details.category.toLowerCase()) || details.category
    if (details.idp) details.idp = /^y/i.test(details.idp) ? 'Yes' : /^n/i.test(details.idp) ? 'No' : details.idp
    const received = importDate(raw.received_on)
    const input = {
      session, form_no: raw.form_no || nextNo, student_name: raw.student_name, course: raw.course, current_class: raw.current_class, school: raw.school,
      phone: raw.phone, taken_on: importDate(raw.taken_on) || today(), received_on: received,
      fee_paid: raw.fee_paid ? Number(String(raw.fee_paid).replace(/[₹,\s]|rs\.?/gi, '')) : '', pay_mode: normMode(raw.pay_mode), receipt_no: raw.receipt_no,
      status: normStatus(raw.status, received), remarks: raw.remarks, details,
    }
    const v = validateForm(input, seen, { lenient: true })
    if (v.ok) { seen.push({ ...v.row, id: 'import-' + idx }); nextNo = nextFormNo(seen) }
    out.push({ line: idx + 2, ok: v.ok, errors: v.errors, warnings: v.warnings, row: v.row })
  })
  const ok = out.filter(r => r.ok).length
  return { rows: out, ok, bad: out.length - ok, unknown }
}
// A downloadable header + example line for the import.
export const IMPORT_TEMPLATE = 'Form No,Student Name,Course,Class,School,Phone,Date Taken,Date Submitted,Fee Paid,Mode,Receipt No,Status,Father,Mother,Village,District\n'
  + 'F-0001,RAVI KUMAR,Sainik,Class 4,Sample School,9862012345,10/12/2026,14/12/2026,100,Cash,R-101,Submitted,Kumar Singh,Devi,Khangabok,Thoubal\n'

// ── The fee receipt for the parent (printed from the row) ────────────────────────────────────────────────
const escH = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
const dmy = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : '' }
const rupees = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')
// Is there a payment worth a receipt? (paid or free, not an online row, not cancelled)
export const canReceipt = r => !!r && !r.online && r.status !== 'Cancelled' && paymentDone(r)
export function receiptHtml(r, { institute = 'Guidance Navodaya & Sainik Institute, Khangabok', printedOn = today(), by = '' } = {}) {
  const free = r.pay_mode === FREE_MODE
  const rows = [
    ['Form No.', r.form_no], ['Student', r.student_name], ['Course', r.course], ['Session', r.session],
    ['Amount', free ? 'Free / waived' : rupees(r.fee_paid)], ['Paid by', r.pay_mode || '—'],
    [r.pay_mode === 'UPI' ? 'UPI transaction ID' : r.pay_mode === 'Bank' ? 'Bank reference' : 'Receipt No.', r.receipt_no || '—'],
    ['Date form taken', dmy(r.taken_on)],
  ]
  return `<div style="max-width:560px;margin:0 auto;border:2px solid #0E3266;border-radius:10px;padding:18px 22px;font-family:Arial,sans-serif">
    <div style="text-align:center;border-bottom:2px solid #B8923A;padding-bottom:8px;margin-bottom:12px">
      <div style="font-size:17px;font-weight:700;color:#0E3266">${escH(institute)}</div>
      <div style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#555;margin-top:2px">Entrance test form fee receipt</div>
    </div>
    <table style="width:100%;border-collapse:collapse;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:6px 4px;color:#555;width:42%;border-bottom:1px solid #eee">${escH(k)}</td><td style="padding:6px 4px;font-weight:700;border-bottom:1px solid #eee">${escH(v)}</td></tr>`).join('')}</table>
    <div style="display:flex;justify-content:space-between;margin-top:34px;font-size:12px;color:#555">
      <span>Printed ${escH(dmy(printedOn))}${by ? ' by ' + escH(by) : ''}</span><span style="border-top:1px solid #333;padding-top:4px;min-width:140px;text-align:center">Authorised signature</span>
    </div>
    <div style="margin-top:10px;font-size:11px;color:#777">The form fee is not refundable once the form is submitted, except as the institute decides.</div>
  </div>`
}

// ── Edit history lines (admission_form_audit rows → readable text) ───────────────────────────────────────
const AUDIT_LABEL = { status: 'Status', fee_paid: 'Fee', pay_mode: 'Paid by', receipt_no: 'Receipt / UTR', refund_amount: 'Refund', refund_on: 'Refund date', refund_reason: 'Refund reason',
  student_name: 'Name', course: 'Course', phone: 'Mobile', current_class: 'Class', school: 'School', taken_on: 'Date taken', received_on: 'Date submitted', remarks: 'Remarks',
  exam_id: 'Test', candidate_id: 'Roll number given', form_no: 'Form No.', received_by: 'Entered by', session: 'Session' }
const auditVal = v => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))
export function auditLines(entry) {
  const e = entry || {}
  if (e.action === 'insert') return ['Form added' + (e.changes ? ` — ${[e.changes.course, e.changes.fee_paid != null ? '₹' + e.changes.fee_paid : '', e.changes.pay_mode].filter(Boolean).join(' · ')}` : '')]
  if (e.action === 'delete') return ['Form deleted']
  return Object.entries(e.changes || {}).map(([k, pair]) => {
    const [from, to] = Array.isArray(pair) ? pair : [null, pair]
    const name = k.startsWith('details.') ? `Detail “${k.slice(8)}”` : AUDIT_LABEL[k] || k
    // never print an Aadhaar number or a file path into the history list
    if (k === 'details.aadhaar_last4') return `${name} changed`
    if (k === 'details.files') return 'Attached documents changed'
    return `${name}: ${auditVal(from)} → ${auditVal(to)}`
  })
}
