import test from 'node:test'
import assert from 'node:assert/strict'
import { validateForm as rawValidateForm, paymentDone, missingFields, filterForms, formCounts, nextFormNo, normCourse, stageOf, stepCounts, candidateFromForm, inSaleWindow, exportRows, isSubmitted } from '../src/lib/formCollection.js'
// Payment is compulsory; the older tests below are about other rules, so they carry a paid receipt.
// The fields Himan picked as compulsory (12 Dec 2026) are filled in too.
const REQ_DETAILS = { dob: '2016-01-02', gender: 'Boy', category: 'General', idp: 'No', aadhaar_last4: '1234', father_name: 'F', mother_name: 'M',
  whatsapp: '9862012345', addr_village: 'V', addr_district: 'Thoubal', heard: ['Friend / relative'], verified_by: 'Office' }
const PAID = { pay_mode: 'Cash', fee_paid: 100, receipt_no: 'R-1', phone: '9862012345', current_class: 'Class 5', school: 'Sample School' }
const validateForm = (input, existing) => rawValidateForm({ ...PAID, ...input, details: { ...REQ_DETAILS, ...(input.details || {}) } }, existing)
const withReq = o => ({ ...PAID, ...o, details: { ...REQ_DETAILS, ...(o.details || {}) } })

const f = (o = {}) => ({ id: o.id ?? Math.random(), session: '2027-28', form_no: 'F-0001', student_name: 'A Singh', course: 'Sainik', taken_on: '2026-12-10', status: 'Taken', ...o })

test('a new form starts as Taken with no submit date', () => {
  const v = validateForm({ form_no: 'f-0007', student_name: ' Ravi  Kumar ', course: 'sainik school', taken_on: '2026-12-11' })
  assert.equal(v.ok, true)
  assert.equal(v.row.status, 'Taken')
  assert.equal(v.row.received_on, null)
  assert.equal(v.row.form_no, 'F-0007')
  assert.equal(v.row.student_name, 'Ravi Kumar')
  assert.equal(v.row.course, 'Sainik')
  assert.equal(v.row.fee_paid, 100)
})

test('submitted form gets a submit date; submit date cannot be before taken date', () => {
  const v = validateForm({ form_no: 'F-1', student_name: 'Abc', course: 'RMS', taken_on: '2026-12-10', status: 'Submitted' })
  assert.ok(v.row.received_on)
  const bad = validateForm({ form_no: 'F-1', student_name: 'Abc', course: 'RMS', taken_on: '2026-12-10', received_on: '2026-12-09', status: 'Submitted' })
  assert.equal(bad.ok, false)
})

test('duplicate form numbers in a session are refused, other sessions are fine', () => {
  const existing = [f({ id: 1, form_no: 'F-0001' })]
  assert.equal(validateForm({ form_no: 'f-0001', student_name: 'Bcd', course: 'Navodaya' }, existing).ok, false)
  assert.equal(validateForm({ form_no: 'F-0001', student_name: 'Bcd', course: 'Navodaya', session: '2028-29' }, existing).ok, true)
  assert.equal(validateForm({ id: 1, form_no: 'F-0001', student_name: 'Bcd', course: 'Navodaya' }, existing).ok, true) // editing itself
})

test('same student + course twice gives a warning, not an error', () => {
  const v = validateForm({ form_no: 'F-2', student_name: 'a singh', course: 'Sainik' }, [f({ id: 1 })])
  assert.equal(v.ok, true)
  assert.equal(v.warnings.length, 1)
})

test('bad fee, missing course and unknown status are refused', () => {
  assert.equal(validateForm({ form_no: 'F-3', student_name: 'Xyz', course: 'Sainik', fee_paid: -5 }).ok, false)
  assert.equal(validateForm({ form_no: 'F-3', student_name: 'Xyz', course: 'Painting' }).ok, false)
  assert.equal(validateForm({ form_no: 'F-3', student_name: 'Xyz', course: 'Sainik', status: 'Lost' }).ok, false)
})

test('course names are normalised', () => {
  assert.equal(normCourse('JNV'), 'Navodaya')
  assert.equal(normCourse('Rashtriya Military School'), 'RMS')
  assert.equal(normCourse('foundation course'), 'Foundation')
  assert.equal(normCourse('combined'), 'Combined')
})

test('next form number is one past the highest', () => {
  assert.equal(nextFormNo([]), 'F-0001')
  assert.equal(nextFormNo([f({ form_no: 'F-0009' }), f({ form_no: 'F-0003' })]), 'F-0010')
})

test('sale window is 10-25 Dec 2026', () => {
  assert.equal(inSaleWindow('2026-12-10'), true)
  assert.equal(inSaleWindow('2026-12-25'), true)
  assert.equal(inSaleWindow('2026-12-26'), false)
})

test('filters: course, status, paid, search by phone digits', () => {
  const rows = [f({ id: 1, course: 'Sainik', fee_paid: 100, phone: '9876543210' }), f({ id: 2, form_no: 'F-0002', student_name: 'B Devi', course: 'RMS', status: 'Submitted' })]
  assert.equal(filterForms(rows, { course: 'RMS' }).length, 1)
  assert.equal(filterForms(rows, { status: 'Submitted' })[0].id, 2)
  assert.equal(filterForms(rows, { paid: 'Paid' })[0].id, 1)
  assert.equal(filterForms(rows, { q: '43210' })[0].id, 1)
  assert.equal(filterForms(rows, { q: 'devi' })[0].id, 2)
})

test('counts: taken vs submitted per course, cancelled left out', () => {
  const rows = [f({ id: 1 }), f({ id: 2, status: 'Submitted', received_on: '2026-12-11', fee_paid: 200 }), f({ id: 3, status: 'Verified', course: 'RMS', received_on: '2026-12-12' }), f({ id: 4, status: 'Cancelled' })]
  const c = formCounts(rows)
  assert.equal(c.taken, 3)
  assert.equal(c.submitted, 2)
  assert.equal(c.pending, 1)
  assert.equal(c.cancelled, 1)
  assert.equal(c.fee, 200)
  const sainik = c.byCourse.find(x => x.id === 'Sainik')
  assert.deepEqual([sainik.taken, sainik.submitted, sainik.seats], [2, 1, 80])
})

test('stage follows the form, then the entrance candidate and result', () => {
  assert.equal(stageOf(f()), 'taken')
  assert.equal(stageOf(f({ status: 'Submitted' })), 'submitted')
  assert.equal(stageOf(f({ status: 'Verified' })), 'verified')
  const v = f({ status: 'Verified' })
  assert.equal(stageOf(v, { status: 'Registered' }), 'roll')
  assert.equal(stageOf(v, { status: 'Hall Ticket Issued' }), 'admit')
  assert.equal(stageOf(v, { status: 'Appeared' }), 'appeared')
  assert.equal(stageOf(v, { status: 'Appeared' }, { total_marks: 120, result_status: 'Pending' }), 'marks')
  assert.equal(stageOf(v, { status: 'Appeared' }, { total_marks: 120, result_status: 'Pass' }), 'result')
  assert.equal(stageOf(v, { status: 'Appeared' }, { total_marks: 120, result_status: 'Admitted' }), 'admitted')
  assert.equal(stageOf(f({ status: 'Cancelled' })), 'cancelled')
  assert.equal(isSubmitted(f({ status: 'Incomplete' })), true)
})

test('step counts are cumulative', () => {
  const s = stepCounts(['taken', 'submitted', 'admit'])
  assert.equal(s[0].n, 3)
  assert.equal(s[1].n, 2)
  assert.equal(s[4].n, 1)
  assert.equal(s[5].n, 0)
})

test('a checked form becomes an entrance candidate with only what the form holds', () => {
  const c = candidateFromForm(f({ status: 'Verified', phone: '+91 98765 43210', receipt_no: 'R12' }), { exam: { id: 'e1' }, roll: 5, applicationNo: 'SA270005', feeSettled: true })
  assert.equal(c.exam_id, 'e1')
  assert.equal(c.roll_number, 5)
  assert.equal(c.phone, '9876543210')
  assert.equal(c.verified, true)
  assert.equal(c.fee_status, 'Paid')
  assert.equal(c.reg_details.form_no, 'F-0001')
  assert.equal(c.dob, undefined)
})

test('export rows carry the entrance details', () => {
  const [r] = exportRows([f()], () => ({ stage: 'Roll no. given', roll: 3 }))
  assert.equal(r['Roll No'], 3)
  assert.equal(r['Date Taken'], '2026-12-10')
})

test('online entrance applicants show as forms, once, with the right course', async () => {
  const { onlineForms, examCourse } = await import('../src/lib/formCollection.js')
  const exam = { id: 'e1', course: 'sainik', application_fee: 0 }
  const cands = [
    { id: 1, exam_id: 'e1', source: 'online', student_name: 'On Line', application_no: 'SA270001', verified: false, created_at: '2026-12-12T10:00:00Z', status: 'Registered' },
    { id: 2, exam_id: 'e1', source: 'form', student_name: 'Paper' },
    { id: 3, exam_id: 'e1', source: 'online', student_name: 'Linked' },
    { id: 4, exam_id: 'e2', source: 'online', student_name: 'Other exam' },
  ]
  const rows = onlineForms(cands, exam, [{ candidate_id: '3' }])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].form_no, 'SA270001')
  assert.equal(rows[0].course, 'Sainik')
  assert.equal(rows[0].status, 'Submitted')
  assert.equal(rows[0].taken_on, '2026-12-12')
  assert.equal(rows[0].online, true)
  assert.equal(examCourse({ exam_type: 'Navodaya (JNV)' }), 'Navodaya')
  assert.equal(examCourse({ exam_type: 'Combined' }), 'Combined')
  assert.deepEqual(onlineForms(cands, null, []), [])
})

test('GPay: transaction IDs are cleaned and checked; a reported one waits for staff', async () => {
  const { utrOk, utrRef, claimedUtr, upiPending, UPI_PAY } = await import('../src/lib/upiPay.js')
  const { onlineForms } = await import('../src/lib/formCollection.js')
  assert.equal(UPI_PAY.number, '8974298074')
  assert.equal(utrOk('4123 4567 8901'), true)
  assert.equal(utrOk('123'), false)
  assert.equal(utrRef(' 412345678901 '), 'GPAY 412345678901')
  assert.equal(claimedUtr('GPAY 412345678901'), '412345678901')
  assert.equal(claimedUtr('CASH'), '')
  assert.equal(upiPending({ fee_status: 'Unpaid', fee_ref: 'GPAY 412345678901' }), true)
  assert.equal(upiPending({ fee_status: 'Paid', fee_ref: 'GPAY 412345678901' }), false)
  const [row] = onlineForms([{ id: 9, exam_id: 'e', source: 'online', fee_status: 'Unpaid', fee_ref: 'GPAY 412345678901' }], { id: 'e', application_fee: 100 }, [])
  assert.equal(row.upi_pending, true)
  assert.match(row.remarks, /GPay UTR 412345678901/)
})

test('full paper-form details: cleaned, Aadhaar cut to last 4, carried to the entrance candidate', async () => {
  const { cleanDetails, detailsDone, formAddress } = await import('../src/lib/formCollection.js')
  const ok = cleanDetails({ dob: '2016-05-04', gender: 'Boy', category: 'OBC', idp: 'No', aadhaar: '1234 5678 9012', father_name: ' Tomba  Singh ',
    addr_village: 'Khangabok', addr_district: 'Thoubal', addr_pin: '795138', records: [{ class: 'Class 4', school: 'X', year: '2025', marks: 'A' }, {}], heard: ['Our website', 'Nope'] })
  assert.deepEqual(ok.errors, [])
  assert.equal(ok.details.aadhaar_last4, '9012')
  assert.equal(ok.details.aadhaar, undefined)
  assert.equal(ok.details.father_name, 'Tomba Singh')
  assert.equal(ok.details.records.length, 1)
  assert.deepEqual(ok.details.heard, ['Our website'])
  assert.equal(formAddress(ok.details), 'Khangabok, Thoubal, 795138')
  const bad = cleanDetails({ aadhaar: '123', addr_pin: '79', gender: 'X', dob: '2999-01-01' })
  assert.equal(bad.errors.length, 4)
  const v = validateForm({ form_no: 'F-1', student_name: 'A', course: 'Sainik', details: { dob: '2016-05-04', father_name: 'B' } })
  assert.equal(v.ok, true)
  assert.equal(v.row.details.dob, '2016-05-04')
  const c = candidateFromForm({ ...v.row, status: 'Verified', details: ok.details }, { exam: { id: 'e' }, roll: 1, applicationNo: 'A1', feeSettled: true })
  assert.equal(c.dob, '2016-05-04')
  assert.equal(c.gender, 'Boy')
  assert.equal(c.category, 'OBC')
  assert.equal(c.father_name, 'Tomba Singh')
  assert.equal(c.reg_details.aadhaar_last4, '9012')
  assert.equal(detailsDone({ student_name: 'A', course: 'Sainik' }).filled, 2)
})

test('Common Entrance Test: one test, applicant picks the course; Foundation is OOPT', async () => {
  const { applicationNo, isCET, CET_SEATS, EXAM_TYPE_COURSE } = await import('../src/lib/entranceNumbers.js')
  const { validateRegistration, candidatePayload } = await import('../src/lib/entranceReg.js')
  const { onlineForms, examCourse } = await import('../src/lib/formCollection.js')
  const cet = { id: 'x1', exam_type: 'Common Entrance Test', exam_date: '2027-01-10', course: EXAM_TYPE_COURSE['Common Entrance Test'] || null }
  assert.equal(isCET(cet), true)
  assert.equal(CET_SEATS.Navodaya + CET_SEATS.Sainik + CET_SEATS.RMS, 180)
  assert.equal(applicationNo(cet, 7), 'CE270007')
  assert.ok(validateRegistration({}, cet).course)
  assert.equal(validateRegistration({ course: 'RMS' }, cet).course, undefined)
  assert.equal(validateRegistration({}, { exam_type: 'Sainik School' }).course, undefined)
  assert.equal(candidatePayload({ course: 'Sainik' }).reg_details.course, 'Sainik')
  assert.equal(examCourse(cet), '')
  const [row] = onlineForms([{ id: 9, exam_id: 'x1', source: 'online', reg_details: { course: 'RMS' } }], cet, [])
  assert.equal(row.course, 'RMS')
})

test('Common Entrance Test admission: each course fills its own seats; application gets the right course', async () => {
  const { allocateByCourse, candCourse } = await import('../src/lib/entranceSeats.js')
  const { applicationFromCandidate } = await import('../src/lib/candidateToApplication.js')
  const mk = (id, course) => ({ id, qualified: true, decision: '', category: 'General', reg_details: { course } })
  const ranked = [mk(1, 'RMS'), mk(2, 'RMS'), mk(3, 'Sainik'), mk(4, 'Combined'), mk(5, '')]
  const out = allocateByCourse(ranked, { seatsByCourse: { RMS: 1, Sainik: 1 } })
  assert.equal(out[1].status, 'Admitted')
  assert.equal(out[2].status, 'Waitlist')
  assert.equal(out[3].status, 'Admitted')
  assert.equal(out[4], undefined)
  assert.equal(out[5], undefined)
  assert.equal(candCourse({ reg_details: '{"course":"Navodaya"}' }), 'Navodaya')
  const cet = { exam_type: 'Common Entrance Test', course: null, exam_name: 'CET' }
  assert.equal(applicationFromCandidate({ student_name: 'A', reg_details: { course: 'Navodaya' } }, cet, { gcc: 1 }).course, 'Navodaya')
  assert.equal(applicationFromCandidate({ student_name: 'A', reg_details: { course: 'Combined' } }, cet, { gcc: 1 }).course, 'Combined Course')
  assert.equal(applicationFromCandidate({ student_name: 'A', reg_details: { course: 'RMS' } }, cet, { gcc: 1 }).course, null)
})

test('paper form: payment details are compulsory before saving', () => {
  const base = withReq({ form_no: 'F-9', student_name: 'Pay Test', course: 'Sainik', taken_on: '2026-12-11', pay_mode: undefined, fee_paid: undefined, receipt_no: undefined })
  const none = rawValidateForm(base)
  assert.equal(none.ok, false)
  assert.ok(none.errors.some(e => /Payment/.test(e)))
  assert.equal(rawValidateForm({ ...base, pay_mode: 'Cash', fee_paid: 100 }).ok, false)        // receipt missing
  assert.match(rawValidateForm({ ...base, pay_mode: 'UPI', fee_paid: 100 }).errors.join(' '), /UTR/)
  assert.equal(rawValidateForm({ ...base, pay_mode: 'UPI', fee_paid: 100, receipt_no: '412345678901' }).ok, true)
  const free = rawValidateForm({ ...base, pay_mode: 'Free / waived' })
  assert.equal(free.ok, true); assert.equal(free.row.fee_paid, 0)
  assert.equal(rawValidateForm({ ...base, status: 'Cancelled' }).ok, true)                     // cancelled forms need no payment
  assert.equal(paymentDone({ pay_mode: 'Cash', fee_paid: 100, receipt_no: 'R1' }), true)
  assert.equal(paymentDone({ fee_paid: 100 }), false)
  assert.equal(paymentDone({ online: true }), true)
})

test('online form: GPay transaction ID is compulsory when the exam has a fee', async () => {
  const { validateRegistration } = await import('../src/lib/entranceReg.js')
  const exam = { application_fee: 100 }
  assert.ok(validateRegistration({}, exam, { payment: true }).utr)
  assert.equal(validateRegistration({ utr: '4123 4567 8901' }, exam, { payment: true }).utr, undefined)
  assert.equal(validateRegistration({}, { application_fee: 0 }, { payment: true }).utr, undefined)
  assert.equal(validateRegistration({}, exam).utr, undefined)                                    // staff counter form
})

test('paper form: the fields Himan picked are compulsory; the rest are listed, not blocking', () => {
  const base = { form_no: 'F-10', student_name: 'All Fields', course: 'Navodaya', taken_on: '2026-12-10', pay_mode: 'Cash', fee_paid: 100, receipt_no: 'R1' }
  const none = rawValidateForm(base)
  assert.equal(none.ok, false)
  const msg = none.errors.join(' ')
  for (const w of ['date of birth', 'gender', 'class now studying', 'present school', 'category', 'IDP student', 'Aadhaar No.', "father's name", "mother's name",
    'mobile No.', 'WhatsApp No.', 'address (village / town)', 'address (district)', 'how did you hear']) assert.ok(msg.includes(w), w)
  for (const w of ["father's occupation", "mother's occupation", 'photo', 'declaration', 'photocopies', 'guardian', 'other mobile', 'academic record', 'remarks', 'verified by']) assert.ok(!msg.includes(w), w)
  const taken = withReq({ ...base, details: { verified_by: '' } })
  assert.deepEqual(rawValidateForm(taken).errors, [])                                     // optional fields empty: still saves
  assert.ok(missingFields(rawValidateForm(taken).row).includes('photo pasted'))           // ...but listed on the row
  assert.equal(rawValidateForm({ ...taken, status: 'Submitted' }).row.received_on.length, 10)   // date back defaults to today
  assert.match(rawValidateForm({ ...taken, status: 'Verified' }).errors.join(' '), /verified by/)
  assert.equal(rawValidateForm({ ...taken, status: 'Verified', details: { ...taken.details, verified_by: 'Ranbir' } }).ok, true)
  assert.equal(rawValidateForm({ ...base, status: 'Cancelled' }).ok, true)
  assert.equal(rawValidateForm(withReq({ ...base, details: { addr_village: '', addr_locality: 'Leikai' } })).ok, true)   // locality is enough instead of village
})

test('update bar: a new deploy is noticed from the entry file name in index.html', async () => {
  const { entryScript, isNewVersion } = await import('../src/lib/updateCheck.js')
  const html = '<script type="module" crossorigin src="/assets/index-AbC123.js"></script><link rel="stylesheet" href="/assets/index-x.css">'
  assert.equal(entryScript(html), '/assets/index-AbC123.js')
  assert.equal(entryScript('<p>no script</p>'), '')
  assert.equal(isNewVersion('/assets/index-AbC123.js', '/assets/index-ZZZ.js'), true)
  assert.equal(isNewVersion('/assets/index-AbC123.js', '/assets/index-AbC123.js'), false)
  assert.equal(isNewVersion('/assets/index-AbC123.js', ''), false)
})

// ── After submission: the form and its entrance application stay in step (Dec 12 2026 audit) ──────────────────
test('a Free / waived form is waived on the entrance test too, and the WhatsApp no. stands in for a missing mobile', async () => {
  const c = candidateFromForm(f({ status: 'Verified', phone: '', pay_mode: 'Free / waived', fee_paid: 0, details: { whatsapp: '98620 11111' } }), { exam: { id: 'e1' }, roll: 1, applicationNo: 'CE270001', feeSettled: false })
  assert.equal(c.fee_status, 'Waived')
  assert.equal(c.phone, '9862011111')
})

test('a form with a roll number cannot move between the Common Entrance Test and the Foundation OOPT', async () => {
  const { testSwitchBlocked } = await import('../src/lib/formCollection.js')
  assert.match(testSwitchBlocked(f({ course: 'Sainik' }), f({ course: 'Foundation' }), true), /Common Entrance Test/)
  assert.equal(testSwitchBlocked(f({ course: 'Sainik' }), f({ course: 'Navodaya' }), true), '')
  assert.equal(testSwitchBlocked(f({ course: 'Sainik' }), f({ course: 'Foundation' }), false), '')
})

test('editing a form updates only what changed on its entrance application', async () => {
  const { candidateSync } = await import('../src/lib/formCollection.js')
  const cand = { id: 9, student_name: 'A Singh', phone: '9862012345', school: 'Sample School', class_studying: 'Class 5', status: 'Hall Ticket Issued', reg_details: { form_no: 'F-0001', form_session: '2027-28', course: 'Sainik' } }
  const form = f({ phone: '9862012345', school: 'Sample School', current_class: 'Class 5' })
  assert.deepEqual(candidateSync(form, cand), {})
  const p = candidateSync({ ...form, student_name: 'A Kumar Singh', course: 'Navodaya', details: { dob: '2016-01-02' } }, cand)
  assert.equal(p.student_name, 'A Kumar Singh')
  assert.equal(p.dob, '2016-01-02')
  assert.equal(p.reg_details.course, 'Navodaya')
  assert.equal(p.status, undefined)
})

test('a paper form finds the online application of the same child, but not one already tied to another form', async () => {
  const { findTwinCandidate } = await import('../src/lib/formCollection.js')
  const cands = [{ id: 5, exam_id: 1, student_name: 'a  singh', phone: '+91 98620 12345', source: 'online' }, { id: 6, exam_id: 2, student_name: 'A Singh', phone: '9862012345' }]
  const form = f({ id: 1, phone: '9862012345' })
  assert.equal(findTwinCandidate(form, cands, 1, [form])?.id, 5)
  assert.equal(findTwinCandidate(form, cands, 1, [form, f({ id: 2, candidate_id: '5' })]), null)
  assert.equal(findTwinCandidate(f({ phone: '9000000000' }), cands, 1), null)
})

test('cancelling a form withdraws its candidate; un-cancelling brings back only what the form withdrew', async () => {
  const { cancelPatch } = await import('../src/lib/formCollection.js')
  const out = cancelPatch(f({ status: 'Verified' }), f({ status: 'Cancelled' }), { status: 'Hall Ticket Issued', remarks: '' })
  assert.equal(out.status, 'Disqualified')
  assert.match(out.remarks, /^Form cancelled \(F-0001\)/)
  assert.deepEqual(cancelPatch(f({ status: 'Cancelled' }), f({ status: 'Verified' }), { status: 'Disqualified', remarks: out.remarks }), { status: 'Registered', remarks: null })
  assert.equal(cancelPatch(f({ status: 'Cancelled' }), f({ status: 'Verified' }), { status: 'Disqualified', remarks: 'UFM: copying' }), null)
  assert.equal(cancelPatch(f({ status: 'Verified' }), f({ status: 'Verified' }), { status: 'Registered' }), null)
})
