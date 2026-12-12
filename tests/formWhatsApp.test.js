// WhatsApp messages from Form Collection: Class 5 group (Navodaya, Sainik, RMS, Combined) get the syllabus and
// study material links; Foundation does not; an empty link is left out.
import test from 'node:test'
import assert from 'node:assert/strict'
const W = await import('../src/lib/formWhatsApp.js')

const form = { form_no: 'GNSI/27/004', student_name: 'Test Child', course: 'Sainik', phone: '98765 43210', status: 'Submitted', session: '2027-28', details: { whatsapp: '9123456789' } }

test('defaults point to the hosted PDFs; saved empty removes a link', () => {
  assert.deepEqual(W.resolveLinks(null), W.DEFAULT_LINKS)
  assert.equal(W.resolveLinks('{"syllabus":""}').syllabus, '')
  assert.equal(W.resolveLinks('{"syllabus":""}').study, W.DEFAULT_LINKS.study)
  assert.equal(W.resolveLinks('not json').study, W.DEFAULT_LINKS.study)
})

test('Class 5 group message carries both links', () => {
  const m = W.submittedMessage(form, { links: null })
  assert.match(m, /Syllabus: https:\/\/guidancekhangabok\.in\/syllabus\/GNSI-Entrance-Test-Syllabus/)
  assert.match(m, /Complete study material: https:\/\/guidancekhangabok\.in\/syllabus\/GNSI-Entrance-Complete-Study-Material/)
  assert.match(m, /will be announced soon/)
  for (const course of ['Navodaya', 'RMS', 'Combined']) assert.match(W.reminderMessage({ ...form, course }, {}), /Syllabus:/)
})

test('empty links are skipped; both empty drops the study paragraph', () => {
  const one = W.reminderMessage(form, { links: { syllabus: '', study: 'https://x.in/s.pdf' }, roll: 'S27-001' })
  assert.doesNotMatch(one, /Syllabus:/)
  assert.match(one, /study material: https:\/\/x\.in\/s\.pdf/)
  assert.match(one, /Roll No\.: S27-001/)
  const none = W.submittedMessage(form, { links: { syllabus: '', study: '' } })
  assert.doesNotMatch(none, /http/)
  assert.doesNotMatch(none, /start preparing/)
})

test('Foundation gets no study links', () => {
  const m = W.submittedMessage({ ...form, course: 'Foundation' }, {})
  assert.doesNotMatch(m, /Syllabus:|study material/)
  assert.match(m, /OOPT/)
})

test('test date is shown when set', () => {
  assert.match(W.reminderMessage(form, { exam: { exam_date: '2027-01-10', exam_time: '10 AM', venue: 'GNSI campus' } }), /is on 10 January 2027 at 10 AM, at GNSI campus/)
})

test('wa.me uses the WhatsApp No., else the mobile', () => {
  assert.match(W.waUrl(form, 'hi'), /^https:\/\/wa\.me\/919123456789\?text=hi$/)
  assert.match(W.waUrl({ ...form, details: {} }, 'hi'), /^https:\/\/wa\.me\/919876543210/)
  assert.equal(W.waUrl({ ...form, phone: '', details: {} }, 'hi'), '')
})

test('buttons only between submitted and the test', () => {
  assert.ok(W.canMessage(form, 'submitted'))
  assert.ok(W.canMessage(form, 'admit'))
  assert.ok(!W.canMessage(form, 'taken'))
  assert.ok(!W.canMessage(form, 'result'))
  assert.ok(!W.canMessage({ ...form, status: 'Cancelled' }, 'submitted'))
})

test('link box rejects non-links', () => {
  assert.equal(W.cleanLinks({ syllabus: 'drive file', study: '' }).errors.length, 1)
  assert.deepEqual(W.cleanLinks({ syllabus: ' https://a.in/x.pdf ', study: '' }), { links: { syllabus: 'https://a.in/x.pdf', study: '' }, errors: [] })
})
