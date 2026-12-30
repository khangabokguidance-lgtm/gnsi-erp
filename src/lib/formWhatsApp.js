// formWhatsApp.js — WhatsApp (wa.me) messages that Admissions → Form Collection sends to a parent once the filled
// form is back at the office: "form received" and a test "reminder". Pure functions only, so the screen and the
// tests share them.
//
// Class 5 group = the courses that sit the Common Entrance Test: Navodaya, Sainik, RMS and Combined (the children
// are in Class 4 now and join Class 5 with us). Their messages carry links to the latest entrance syllabus and the
// complete study material. Foundation (Class 4, One-to-One Personal Test, no written test) gets no study links.
//
// The links are saved in system_settings under FORM_LINKS_KEY as JSON { syllabus, study }. Unset → the PDFs this
// repository serves from public/syllabus/ on the website. A field saved empty → that link is left out of messages.
import { hallTicketNo } from './entranceNumbers.js'

export const FORM_LINKS_KEY = 'form_whatsapp_links'
export const SITE = 'https://guidancekhangabok.in'
export const DEFAULT_LINKS = {
  syllabus: `${SITE}/syllabus/GNSI-Entrance-Test-Syllabus-2027-28-Class4-Simple.pdf`,
  study: `${SITE}/syllabus/GNSI-Entrance-Complete-Study-Material-2027-28-Class4.pdf`,
}
export const LINK_FIELDS = [
  { key: 'syllabus', label: 'Entrance test syllabus (PDF link)' },
  { key: 'study', label: 'Complete study material (PDF link)' },
]
// The Common Entrance Test courses ("Class 5 group").
export const STUDY_COURSES = ['Navodaya', 'Sainik', 'RMS', 'Combined']
export const getsStudyLinks = form => STUDY_COURSES.includes(form?.course)

const clean = v => String(v ?? '').trim()

// Saved value (JSON text or object) → { syllabus, study }. A key missing from the saved value uses the default; a key
// saved as '' stays '' (the office removed that link on purpose).
export function resolveLinks(saved) {
  let obj = saved
  if (typeof saved === 'string') { try { obj = JSON.parse(saved) } catch { obj = null } }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) obj = {}
  const out = {}
  for (const { key } of LINK_FIELDS) out[key] = key in obj ? clean(obj[key]) : DEFAULT_LINKS[key]
  return out
}

// Check what an admin typed in the links box. Returns { links, errors }.
export function cleanLinks(input = {}) {
  const links = {}, errors = []
  for (const { key, label } of LINK_FIELDS) {
    const v = clean(input[key])
    if (v && !/^https?:\/\/[^\s/$.?#][^\s]*$/i.test(v)) errors.push(`${label}: must start with https:// (or leave it empty to leave it out).`)
    links[key] = v
  }
  return { links, errors }
}

// Number to send to: the WhatsApp No. on the form, else the mobile No. Digits with India's 91, or '' when unusable.
export function waNumber(form) {
  let d = String(form?.details?.whatsapp || form?.phone || '').replace(/\D/g, '')
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  if (d.length === 10) d = '91' + d
  return d.length >= 12 ? d : ''
}
export const waUrl = (form, text) => {
  const n = waNumber(form)
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : ''
}

const COURSE_NAME = { Navodaya: 'Navodaya (JNVST)', Sainik: 'Sainik School (AISSEE)', RMS: 'RMS', Combined: 'Combined course', Foundation: 'Foundation' }
const SIGN = '— Guidance Navodaya & Sainik Institute, Khangabok'
const fmtDay = iso => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(iso || ''))) return ''
  const d = new Date(String(iso).slice(0, 10) + 'T00:00:00')
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
}
// "on 10 January 2027 at 10 AM, at <venue>" or "will be announced soon".
function testWhen(exam) {
  const day = fmtDay(exam?.exam_date)
  if (!day) return 'will be announced soon'
  return `is on ${day}${clean(exam?.exam_time) ? ' at ' + clean(exam.exam_time) : ''}${clean(exam?.venue) ? ', at ' + clean(exam.venue) : ''}`
}
// The links block, leaving out any empty link. [] when there is nothing to send.
export function studyLines(links) {
  const l = resolveLinks(links)
  const out = []
  if (l.syllabus) out.push(`📄 Syllabus: ${l.syllabus}`)
  if (l.study) out.push(`📚 Complete study material: ${l.study}`)
  return out
}
const who = form => `${clean(form?.student_name) || 'your child'} (Form No. ${clean(form?.form_no) || '—'}, ${COURSE_NAME[form?.course] || clean(form?.course) || '—'})`

// Sent when the filled form comes back to the office.
export function submittedMessage(form, { links, exam, session = '2027-28' } = {}) {
  const lines = ['Dear Parent,', '', `We have received the entrance test form of ${who(form)} for session ${clean(form?.session) || session}. Thank you!`]
  if (getsStudyLinks(form)) {
    const study = studyLines(links)
    lines.push('', `The Common Entrance Test ${testWhen(exam)}.`)
    if (study.length) lines.push('', 'Please start preparing today with our syllabus and study material:', ...study)
  } else {
    lines.push('', `Foundation has no written test: the One-to-One Personal Test (OOPT) ${testWhen(exam)}.`)
  }
  lines.push('', SIGN)
  return lines.join('\n')
}

// A reminder for a submitted form that has not sat the test yet (roll no. shown once given).
export function reminderMessage(form, { links, exam, roll } = {}) {
  const lines = ['Dear Parent,', '', `Reminder for ${who(form)}:`]
  if (getsStudyLinks(form)) {
    lines.push(`The Common Entrance Test ${testWhen(exam)}.`)
    if (clean(roll)) lines.push(`Roll No.: ${clean(roll)}. Please bring the admit card on the test day.`)
    const study = studyLines(links)
    if (study.length) lines.push('', 'Please make sure your child studies a little every day from the syllabus and study material:', ...study)
  } else {
    lines.push(`The Foundation One-to-One Personal Test (OOPT) ${testWhen(exam)}.`)
    if (clean(roll)) lines.push(`Roll No.: ${clean(roll)}.`)
  }
  lines.push('', SIGN)
  return lines.join('\n')
}

// Which WhatsApp buttons a row shows, by its step: "received" from submitted until the test; "reminder" too once
// the form is back, until the test is taken.
const BEFORE_TEST = ['submitted', 'verified', 'roll', 'admit']
export const canMessage = (form, stage) => !!form && form.status !== 'Cancelled' && BEFORE_TEST.includes(stage) && !!waNumber(form)

// Follow-up for a form that was taken but has not come back yet.
export function notReturnedMessage(form, { exam } = {}) {
  const lines = ['Dear Parent,', '', `This is a reminder from GNSI about the entrance test form of ${who(form)}.`,
    'We have not received the filled form yet. Please fill it in and bring it back to the office as soon as possible, with the photos and photocopies it asks for.']
  if (exam) lines.push('', `The ${getsStudyLinks(form) ? 'Common Entrance Test' : 'One-to-One Personal Test (OOPT)'} ${testWhen(exam)}.`)
  lines.push('', 'If you need help with the form, please call the office.', '', SIGN)
  return lines.join('\n')
}
export const canFollowUp = form => !!form && !form.online && form.status === 'Taken' && !!waNumber(form)

// Admit card ready: the parent downloads it from the website with the application number and date of birth.
export function admitCardMessage(form, { cand, exam } = {}) {
  const lines = ['Dear Parent,', '', `The admit card of ${who(form)} is ready.`]
  if (clean(cand?.roll_number)) lines.push(`Roll No.: ${cand.exam_id != null ? hallTicketNo(cand.exam_id, cand.roll_number) : clean(cand.roll_number)}${clean(cand?.room) ? ` · Room ${clean(cand.room)}${clean(cand?.seat_no) ? `, Seat ${clean(cand.seat_no)}` : ''}` : ''}`)
  lines.push(`The ${clean(exam?.exam_name) || 'entrance test'} ${testWhen(exam)}.`)
  if (clean(exam?.reporting_time)) lines.push(`Please report by ${clean(exam.reporting_time)}.`)
  lines.push('', `Download and print the admit card: ${SITE}/admit-card`, `Enter Application No. ${clean(cand?.application_no) || '—'} and your child's date of birth.`,
    '', 'Bring the printed admit card and one photo ID (school ID or Aadhaar) on the test day.', '', SIGN)
  return lines.join('\n')
}
export const canSendAdmit = (form, cand) => !!cand && !!cand.application_no && cand.status !== 'Registered' && !!waNumber(form)
