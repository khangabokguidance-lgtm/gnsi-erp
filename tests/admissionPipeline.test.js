// Run with: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_SETTINGS, stagePatch, nextFormNo, nextRollNo, rankByMarks, admissionRowFromEnquiry, enquiryFromLegacy,
  receptionStatusFor, stageOf, admittedCount, sessionYY, longSession, scoreOmr, cleanAnswers, fillTemplate, mergeSettings, waLink,
} from '../src/lib/admissionPipeline.js'

const S = DEFAULT_SETTINGS

test('form and roll numbers continue from the highest used in the session', () => {
  const rows = [{ pipeline: { form_no: 'GNSI/27/004', roll_no: 'N27-002' } }, { pipeline: { form_no: 'GNSI/27/001', roll_no: 'S27-009' } }, { pipeline: {} }]
  assert.equal(nextFormNo(rows, 'GNSI/27/'), 'GNSI/27/005')
  assert.equal(nextFormNo([], 'GNSI/27/'), 'GNSI/27/001')
  assert.equal(nextRollNo(rows, 'N', '27'), 'N27-003')
  assert.equal(nextRollNo(rows, 'F', '27'), 'F27-001')
  assert.equal(sessionYY('2027-2028'), '27')
})

test('moving to Form submitted fills form no, roll no, date and history, and keeps Reception in step', () => {
  const row = { id: 'a', status: 'New', course_interest: 'Navodaya', pipeline: {} }
  const p = stagePatch(row, 'form_submitted', { rows: [], settings: S, session: '2027-2028', who: 'Desk', today: '2026-12-10' })
  assert.equal(p.pipeline_stage, 'form_submitted')
  assert.equal(p.pipeline.form_no, 'GNSI/27/001')
  assert.equal(p.pipeline.roll_no, 'N27-001')
  assert.equal(p.pipeline.dates.form_submitted, '2026-12-10')
  assert.equal(p.pipeline.log.at(-1).msg, 'Inquiry → Form submitted')
  assert.equal(p.status, 'Follow Up')
  assert.equal(p.session, '2027-2028')
  assert.equal(stagePatch(row, 'dropped', { settings: S }).status, 'Closed')
  assert.equal(stagePatch(row, 'dropped', { settings: S }).pipeline.form_no, undefined)
})

test('Reception statuses map both ways', () => {
  assert.equal(receptionStatusFor('admitted'), 'Converted')
  assert.equal(receptionStatusFor('inquiry', 'New'), 'New')
  assert.equal(receptionStatusFor('inquiry', 'Follow Up'), 'Follow Up')
  assert.equal(stageOf({ status: 'Converted' }), 'admitted')
  assert.equal(stageOf({ status: 'Follow Up' }), 'inquiry')
  assert.equal(stageOf({ status: 'Closed', pipeline_stage: 'result' }), 'result')
})

test('ranks by marks, ties share a rank, blanks get none', () => {
  const rows = [{ id: 1, pipeline: { score: 70 } }, { id: 2, pipeline: { score: 90 } }, { id: 3, pipeline: { score: 70 } }, { id: 4, pipeline: {} }, { id: 5, pipeline: { score: 50 } }]
  const r = rankByMarks(rows)
  assert.deepEqual([r.get(2), r.get(1), r.get(3), r.get(5), r.get(4)], [1, 2, 2, 4, undefined])
})

test('seat count only counts admitted rows of the course', () => {
  const rows = [{ id: 1, course_interest: 'Sainik', pipeline_stage: 'admitted' }, { id: 2, course_interest: 'Sainik', pipeline_stage: 'result' }, { id: 3, course_interest: 'Navodaya', status: 'Converted' }]
  assert.equal(admittedCount(rows, 'Sainik'), 1)
  assert.equal(admittedCount(rows, 'Sainik', 1), 0)
  assert.equal(admittedCount(rows, 'Navodaya'), 1)
})

test('admission row carries the enquiry details and pipeline notes', () => {
  const e = { student_name: 'Tomba Singh', child_dob: '2016-05-01', child_gender: 'Boy', parent_name: 'Ibomcha', phone: '9876543210', current_school: 'ABC School', address: 'Khangabok', source: 'Banner / poster', current_class: 'Class 5',
    pipeline: { form_no: 'GNSI/27/003', roll_no: 'N27-002', score: 82, max_score: 100, rank: 4, concession: 20, concession_note: 'merit', relation: 'Father' } }
  const row = admissionRowFromEnquiry(e, { gcc: '1201', course: 'Navodaya', batch: 'Umeed', hostelType: 'Boarder', session: '2027-2028' })
  assert.equal(row.gcc_no, 1201)
  assert.equal(row.applicant_name, 'Tomba Singh')
  assert.equal(row.gender, 'Male')
  assert.equal(row.father_name, 'Ibomcha')
  assert.equal(row.status, 'Admitted')
  assert.equal(row.session, '2027-2028')
  assert.match(row.remarks, /Form GNSI\/27\/003 · Roll N27-002 · Marks 82\/100 · Rank 4 · Concession 20% \(merit\)/)
})

test('records from the offline tracker become enquiries', () => {
  const e = enquiryFromLegacy({ id: 'x1', stage: 'form_submitted', course: 'N', student: 'Thoibi', parent: 'Mother name', relation: 'Mother', phone: '9000000000', hostel: 'Yes', village: 'Khangabok', district: 'Thoubal', formNo: 'GNSI/27/002', rollNo: 'N27-001', log: [{ t: '2026-12-08', m: 'Created' }] }, '2027-2028')
  assert.equal(e.course_interest, 'Navodaya')
  assert.equal(e.pipeline_stage, 'form_submitted')
  assert.equal(e.status, 'Follow Up')
  assert.equal(e.hostel_preference, 'Boarder')
  assert.equal(e.address, 'Khangabok, Thoubal')
  assert.equal(e.pipeline.roll_no, 'N27-001')
  assert.equal(e.pipeline.legacy_id, 'x1')
  assert.equal(e.session, '2027-2028')
})

test('tracker sessions ("2027-28") map to ERP sessions ("2027-2028")', () => {
  assert.equal(longSession('2027-28'), '2027-2028')
  assert.equal(longSession('2027-2028'), '2027-2028')
  assert.equal(enquiryFromLegacy({ id: 'y', student: 'A', session: '2028-29' }, '2027-2028').session, '2028-2029')
  assert.equal(enquiryFromLegacy({ id: 'z', student: 'B' }, '2027-2028').session, '2027-2028')
})

test('old stage names map onto the eight steps', () => {
  assert.equal(stageOf({ pipeline_stage: 'form_issued' }), 'form_taken')
  assert.equal(stageOf({ pipeline_stage: 'test' }), 'admit_card')
  assert.equal(stageOf({ pipeline_stage: 'counselling' }), 'admission_form')
  assert.equal(enquiryFromLegacy({ id: 'q', student: 'C', stage: 'test' }, '2027-2028').pipeline_stage, 'admit_card')
})

test('OMR check scores answers against the key with negative marks', () => {
  assert.deepEqual(cleanAnswers('ab-d'), ['A', 'B', '', 'D'])
  assert.deepEqual(cleanAnswers('1A 2B 3- 4D'), ['A', 'B', '', 'D'])
  assert.deepEqual(scoreOmr('ABCD', 'ABDD', { marks: 2, negative: 0.5 }), { correct: 3, wrong: 1, blank: 0, score: 5.5 })
  assert.deepEqual(scoreOmr('A-', 'AB'), { correct: 1, wrong: 0, blank: 1, score: 1 })
  assert.equal(scoreOmr('AAAA', 'A-A-').correct, 2)   // questions without a key are not counted
})

test('WhatsApp messages fill in the student, dates and links, and drop empty link lines', () => {
  const settings = mergeSettings({ testDate: '2027-01-03', links: { prospectus: '' } }, { social_facebook: 'https://facebook.com/x' })
  assert.equal(settings.links.facebook, 'https://facebook.com/x')
  const row = { student_name: 'Tomba', parent_name: 'Ibomcha', course_interest: 'Navodaya', pipeline: { roll_no: 'N27-001' } }
  const a = fillTemplate(settings.templates.admit_card, row, { settings, session: '2027-2028' })
  assert.match(a, /Roll No\.: N27-001/)
  assert.match(a, /Entrance test: 3 Jan 2027/)
  const b = fillTemplate(settings.templates.inquiry, row, { settings, session: '2027-2028' })
  assert.doesNotMatch(b, /Prospectus:/)
  assert.match(b, /Apply online: https:\/\/www\.guidancekhangabok\.in\/apply/)
  assert.equal(waLink('98765 43210', 'hi'), 'https://wa.me/919876543210?text=hi')
})
