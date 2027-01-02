import test from 'node:test'
import assert from 'node:assert/strict'
import { findDuplicates, duplicatesFor, followUps, daysBetween, dailyCollection, historyLines, bulkPlan, skipSummary, admitPhotoPath, admitCardTargets, formPhotoPath, phonesOf } from '../src/lib/formCollectionPlus.js'
import { notReturnedMessage, canFollowUp } from '../src/lib/formWhatsApp.js'
import { cleanDetails, candidateFromForm } from '../src/lib/formCollection.js'

const F = (id, o = {}) => ({ id, form_no: 'F-' + id, student_name: 'Child ' + id, course: 'Navodaya', status: 'Taken', taken_on: '2026-12-12', ...o })

test('duplicates: same name + phone is the same child; same phone alone is a soft warning', () => {
  const rows = [
    F(1, { student_name: 'Thoiba Singh', phone: '98620 12345' }),
    F(2, { student_name: 'THOIBA  SINGH', phone: '+91 9862012345' }),
    F(3, { student_name: 'Sanatombi Devi', phone: '9862012345' }),
    F(4, { student_name: 'Other', phone: '9000000000' }),
  ]
  const d = findDuplicates(rows)
  assert.equal(d.get(1).find(x => x.id === 2).strong, true)
  assert.match(d.get(1).find(x => x.id === 2).why, /name and phone/)
  assert.equal(d.get(1).find(x => x.id === 3).strong, false)
  assert.equal(d.has(4), false)
})
test('duplicates: same name + date of birth or father; cancelled forms ignored', () => {
  const rows = [
    F(1, { student_name: 'A B', details: { dob: '2016-01-01' } }), F(2, { student_name: 'a b', details: { dob: '2016-01-01' } }),
    F(3, { student_name: 'C', details: { father_name: 'X Y' } }), F(4, { student_name: 'C', details: { father_name: 'x  y' } }),
    F(5, { student_name: 'C', details: { father_name: 'X Y' }, status: 'Cancelled' }),
  ]
  const d = findDuplicates(rows)
  assert.match(d.get(1)[0].why, /date of birth/)
  assert.deepEqual(d.get(3).map(x => x.id), [4])
  assert.equal(d.has(5), false)
})
test('duplicatesFor: warnings for a new form, none against itself', () => {
  const rows = [F(1, { student_name: 'Thoiba', phone: '9862012345' })]
  assert.equal(duplicatesFor({ student_name: 'Thoiba', phone: '9862012345' }, rows).length, 1)
  assert.equal(duplicatesFor(rows[0], rows).length, 0)
  assert.deepEqual(phonesOf({ phone: '9862012345', details: { whatsapp: '9862012345', mobile2: '123' } }), ['9862012345'])
})
test('follow-ups: only paper forms still taken, uncalled and overdue first', () => {
  const rows = [F(1, { taken_on: '2026-12-10' }), F(2, { taken_on: '2026-12-20' }), F(3, { status: 'Submitted' }), F(4, { online: true }), F(5, { taken_on: '2026-12-01' })]
  const notes = [
    { form_id: 5, outcome: 'Call again later', next_call: '2027-01-05', created_at: '2026-12-29T10:00:00Z' },
    { form_id: 2, outcome: 'Not interested', created_at: '2026-12-28T10:00:00Z' },
  ]
  const list = followUps(rows, notes, '2026-12-30')
  assert.deepEqual(list.map(x => x.form.id), [1, 5, 2])
  assert.equal(list[0].daysOut, 20)
  assert.equal(list[0].due, true)
  assert.equal(list[1].due, false)
  assert.equal(list[2].gaveUp, true)
  assert.equal(daysBetween('2026-12-25', '2026-12-30'), 5)
})
test('daily collection: fee by mode and staff, free and missing fee counted, online apart', () => {
  const rows = [
    F(1, { pay_mode: 'Cash', fee_paid: 100, received_by: 'Jemsh' }),
    F(2, { pay_mode: 'UPI', fee_paid: 100, received_by: 'Ranbir', received_on: '2026-12-13' }),
    F(3, { pay_mode: 'Free / waived', fee_paid: 0, received_by: 'Jemsh' }),
    F(4, { taken_on: '2026-12-13' }),
    F(5, { pay_mode: 'Cash', fee_paid: 100, status: 'Cancelled' }),
    F(6, { online: true, taken_on: '2026-12-13', fee_paid: 150 }),
  ]
  const r = dailyCollection(rows)
  assert.deepEqual(r.days.map(d => d.date), ['2026-12-13', '2026-12-12'])
  const d12 = r.days[1]
  assert.equal(d12.forms, 3); assert.equal(d12.cash, 100); assert.equal(d12.upi, 100); assert.equal(d12.free, 1); assert.equal(d12.total, 200)
  assert.equal(d12.staff.Jemsh.forms, 2); assert.equal(d12.staff.Jemsh.cash, 100)
  assert.equal(r.days[0].unpaid, 1); assert.equal(r.days[0].returned, 1); assert.equal(r.days[0].online, 1); assert.equal(r.days[0].onlineFee, 150)
  assert.equal(r.total.total, 200)
  assert.equal(dailyCollection(rows, { from: '2026-12-13', to: '2026-12-13' }).days.length, 1)
})
test('history lines: plain words, newest first, detail fields by name', () => {
  const lines = historyLines([
    { action: 'insert', changes: { course: 'Navodaya', status: 'Taken', receipt_no: null }, actor: 'Jemsh', at: '2026-12-12T09:00:00Z' },
    { action: 'update', changes: { status: ['Taken', 'Submitted'], 'details.dob': ['2016-01-01', '2016-01-02'], 'details.photo_path': [null, 'x'] }, actor: 'Ranbir', at: '2026-12-14T09:00:00Z' },
    { action: 'update', changes: { candidate_id: [null, '7'], exam_id: [null, '2'] }, actor: '', at: '2026-12-15T09:00:00Z' },
  ])
  assert.equal(lines[0].by, 'Unknown'); assert.deepEqual(lines[0].parts, ['Roll number given'])
  assert.deepEqual(lines[1].parts, ['Status: Taken → Submitted', 'Date of birth: 2016-01-01 → 2016-01-02', 'Photo for admit card: added'])
  assert.equal(lines[2].what, 'Form entered'); assert.deepEqual(lines[2].parts, ['Course: Navodaya', 'Status: Taken'])
})
test('bulk plan: each action takes only the forms it fits and says why the rest are skipped', () => {
  const rows = [F(1), F(2, { status: 'Submitted' }), F(3, { status: 'Verified' }), F(4, { online: true, status: 'Submitted' }), F(5, { status: 'Verified', candidate_id: '9' })]
  const hasRoll = r => !!r.candidate_id
  assert.deepEqual(bulkPlan('submitted', rows, { hasRoll }).todo.map(r => r.id), [1])
  assert.deepEqual(bulkPlan('verified', rows, { hasRoll }).todo.map(r => r.id), [2])
  assert.deepEqual(bulkPlan('verified', rows, { hasRoll, ready: () => false }).todo, [])
  assert.deepEqual(bulkPlan('roll', rows, { hasRoll }).todo.map(r => r.id), [3])
  assert.deepEqual(bulkPlan('cancel', rows, { hasRoll }).todo.map(r => r.id), [1, 2, 3])
  assert.deepEqual(bulkPlan('admit', rows, { hasRoll }).todo.map(r => r.id), [5])
  assert.equal(bulkPlan('csv', rows).todo.length, 5)
  assert.match(skipSummary(bulkPlan('submitted', rows, { hasRoll }).skip), /3 already back; 1 online form/)
})
test('admit cards: candidate photo first, else the form photo; sorted by roll number', () => {
  assert.equal(admitPhotoPath({ details: { photo_path: 'p' } }, { photo_url: 'c' }), 'c')
  assert.equal(admitPhotoPath({ details: { photo_path: 'p' } }, {}), 'p')
  assert.match(formPhotoPath('2027-28', 'F 12/a', 'image/jpeg', 5), /^student_photos\/admission_forms\/2027-28\/F_12_a-5\.jpg$/)
  const c = { 1: { exam_id: 1, roll_number: 10 }, 2: { exam_id: 1, roll_number: 2 } }
  const t = admitCardTargets([F(1), F(2), F(3), F(4, { status: 'Cancelled' })], r => ({ c: c[r.id] || (r.id === 4 ? { exam_id: 1, roll_number: 1 } : null) }))
  assert.deepEqual(t.map(x => x.r.id), [2, 1])
})
test('form photo is kept in the details and goes to the entrance candidate', () => {
  assert.equal(cleanDetails({ photo_path: 'student_photos/x.jpg' }).details.photo_path, 'student_photos/x.jpg')
  const cand = candidateFromForm({ ...F(1), status: 'Verified', details: { photo_path: 'student_photos/x.jpg' } }, { exam: { id: 1 }, roll: 1, applicationNo: 'A1', feeSettled: true })
  assert.equal(cand.photo_url, 'student_photos/x.jpg')
})
test('not-returned WhatsApp message', () => {
  const r = F(1, { phone: '9862012345' })
  assert.match(notReturnedMessage(r), /not received the filled form yet/)
  assert.equal(canFollowUp(r), true)
  assert.equal(canFollowUp({ ...r, status: 'Submitted' }), false)
})
test('class summary: typed classes grouped, steps counted, cancelled apart, students A to Z', async () => {
  const { classOf } = await import('../src/lib/formCollection.js')
  const { classSummary } = await import('../src/lib/formCollectionPlus.js')
  const st = { 1: 'taken', 2: 'verified', 3: 'admitted', 4: 'cancelled', 5: 'submitted' }
  const rows = [
    F(1, { current_class: '5th', student_name: 'Zed', fee_paid: 100, details: { gender: 'Boy' } }),
    F(2, { current_class: 'Std V', student_name: 'Amu', fee_paid: 100, course: 'Sainik', details: { gender: 'Girl' } }),
    F(3, { current_class: 'class 5', student_name: 'Bala', online: true }),
    F(4, { current_class: '5', status: 'Cancelled' }),
    F(5, { current_class: '' }),
  ]
  const s = classSummary(rows, { classOf, stage: r => st[r.id] })
  assert.deepEqual(s.map(c => c.cls), ['Class 5', 'Not filled'])
  const c5 = s[0]
  assert.equal(c5.total, 3); assert.equal(c5.taken, 1); assert.equal(c5.back, 2); assert.equal(c5.checked, 2); assert.equal(c5.roll, 1); assert.equal(c5.admitted, 1)
  assert.equal(c5.cancelled, 1); assert.equal(c5.fee, 200); assert.equal(c5.online, 1); assert.equal(c5.boys, 1); assert.equal(c5.girls, 1)
  assert.deepEqual(c5.courses, { Navodaya: 2, Sainik: 1 })
  assert.deepEqual(c5.students.map(r => r.student_name), ['Amu', 'Bala', 'Zed'])
})
test('admit desk: checks, exam gaps, print record, WhatsApp link', async () => {
  const { admitChecks, examGaps, admitPrints, withPrint } = await import('../src/lib/formCollectionPlus.js')
  const { admitCardMessage, canSendAdmit } = await import('../src/lib/formWhatsApp.js')
  const keys = admitChecks({ details: {} }, { room: 'A' }, { photo: '' }).map(x => x.key)
  assert.deepEqual(keys, ['photo', 'dob', 'father'])
  assert.equal(admitChecks({ details: { dob: '2016-01-01', father_name: 'X' } }, { seat_no: '3' }, { photo: 'u' }).length, 0)
  assert.deepEqual(examGaps({ exam_date: '2027-01-24', exam_time: '10 AM', reporting_time: '', venue: ' ' }), ['reporting time', 'venue'])
  const c = { reg_details: { course: 'Navodaya' } }
  const rd = withPrint(c, { at: 't1', by: 'Jemsh' })
  assert.equal(rd.course, 'Navodaya'); assert.equal(admitPrints({ reg_details: rd }).length, 1)
  const form = F(1, { phone: '9862012345' })
  const cand = { exam_id: 7, roll_number: 42, application_no: 'APP-1', status: 'Hall Ticket Issued' }
  const msg = admitCardMessage(form, { cand, exam: { exam_name: 'CET', exam_date: '2027-01-24' } })
  assert.match(msg, /GNSI\/7\/0042/); assert.match(msg, /\/admit-card/); assert.match(msg, /APP-1/)
  assert.equal(canSendAdmit(form, cand), true); assert.equal(canSendAdmit(form, { ...cand, status: 'Registered' }), false)
})

test('feeOnlyHold marks verified, unissued candidates held back only by the fee', async () => {
  const { feeOnlyHold, withPrint } = await import('../src/lib/formCollectionPlus.js')
  const ex = { application_fee: '100' }
  assert.equal(feeOnlyHold({ status: 'Registered', verified: true, fee_status: 'Unpaid' }, ex), true)
  assert.equal(feeOnlyHold({ status: 'Registered', verified: false, fee_status: 'Unpaid' }, ex), false)
  assert.equal(feeOnlyHold({ status: 'Registered', verified: true, fee_status: 'Paid' }, ex), false)
  assert.equal(feeOnlyHold({ status: 'Hall Ticket Issued', verified: true, fee_status: 'Unpaid' }, ex), false)
  assert.equal(feeOnlyHold({ status: 'Registered', verified: true, fee_status: 'Unpaid' }, { application_fee: 0 }), false)
  const rd = withPrint({ reg_details: {} }, { at: 't', by: 'a', feeUnpaid: true })
  assert.deepEqual(rd.admit_prints, [{ at: 't', by: 'a', fee_unpaid: true }])
})

test('examCountdown: past, today, tomorrow, soon, later, unset', async () => {
  const { examCountdown } = await import('../src/lib/formCollectionPlus.js')
  const t = '2027-01-02'
  assert.deepEqual(examCountdown({ exam_date: '2026-12-27' }, t), { tone: 'past', days: -6, label: 'Date passed 6 days ago' })
  assert.equal(examCountdown({ exam_date: '2027-01-01' }, t).label, 'Date passed 1 day ago')
  assert.equal(examCountdown({ exam_date: '2027-01-02' }, t).tone, 'today')
  assert.equal(examCountdown({ exam_date: '2027-01-03' }, t).label, 'Test is tomorrow')
  assert.equal(examCountdown({ exam_date: '2027-01-08' }, t).tone, 'soon')
  assert.deepEqual(examCountdown({ exam_date: '2027-01-24' }, t), { tone: 'ok', days: 22, label: '22 days to go' })
  assert.equal(examCountdown({}, t).tone, 'none')
})

test('testPulse counts one test only: paid, issued, printed, seated and rooms in order', async () => {
  const { testPulse } = await import('../src/lib/formCollectionPlus.js')
  const ex = { id: 'e1', application_fee: 100, total_seats: 180 }
  const cands = [
    { exam_id: 'e1', fee_status: 'Paid', status: 'Hall Ticket Issued', room: 'Room 10', reg_details: { admit_prints: [{ at: 'x' }] } },
    { exam_id: 'e1', fee_status: 'Unpaid', status: 'Registered', room: 'Room 3' },
    { exam_id: 'e1', fee_status: 'Waived', status: 'Registered' },
    { exam_id: 'e2', fee_status: 'Paid', status: 'Hall Ticket Issued', room: 'Room 1' },
  ]
  const p = testPulse(cands, ex)
  assert.deepEqual({ ...p, rooms: undefined }, { registered: 3, seats: 180, paid: 2, unpaid: 1, issued: 1, printed: 1, seated: 2, rooms: undefined })
  assert.deepEqual(p.rooms.map(r => r.name), ['Room 3', 'Room 10'])
  assert.equal(testPulse(cands, null).registered, 0)
})

test('cleanExamEdit checks times, order and fee', async () => {
  const { cleanExamEdit } = await import('../src/lib/formCollectionPlus.js')
  const ok = cleanExamEdit({ exam_date: '2027-01-24', exam_time: '10:00', reporting_time: '09:00', venue: ' GNSI ', application_fee: '100' }, { withFee: true })
  assert.deepEqual(ok, { patch: { exam_date: '2027-01-24', exam_time: '10:00', reporting_time: '09:00', venue: 'GNSI', application_fee: 100 }, errors: [] })
  assert.equal(cleanExamEdit({ exam_time: '10am' }).errors.length, 1)
  assert.match(cleanExamEdit({ exam_time: '09:00', reporting_time: '10:00' }).errors[0], /before/)
  assert.equal('application_fee' in cleanExamEdit({ venue: 'x' }).patch, false)
  assert.equal(cleanExamEdit({}).patch.exam_date, null)
})
