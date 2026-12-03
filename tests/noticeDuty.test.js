import test from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, dutyNotice, noticeText, noticeHTML, buildNoticeDocx } from '../src/noticeMaker.js'

const make = () => {
  const n = PRESETS['Invigilators’ Duty']()
  n.duty.dateLine = 'Date: 2nd December, 2026 (Wednesday)'
  n.duty.rows = [{ room: '1', name: 'Sir Umesh' }, { room: '2', name: 'Sir Bidyachandra' }, { room: '', name: '' }, { room: '3', name: 'Miss <Divya>' }]
  return n
}

test('duty notice: heading, shift, rooms, note and the Examination Controller signature', () => {
  const h = noticeHTML(make())
  for (const t of ['INVIGILATORS’ DUTY', 'Evening Shift: 08:00 PM – 10:15 PM', 'Sir Umesh', 'Sir Bidyachandra', 'Room No.', 'Invigilator’s Name', 'Sd/-', 'Examination Controller', 'Khangabok', 'report 15 minutes prior']) assert.ok(h.includes(t), t)
  assert.equal((h.match(/<td class="r">/g) || []).length, 3)          // the empty row is left out
  assert.ok(h.includes('Miss &lt;Divya&gt;') && !h.includes('<Divya>'))   // names are escaped
})

test('duty notice: seal and signature pictures only when they are real images', () => {
  const n = make(); n.duty.stamp = 'data:image/png;base64,AAAA'; n.duty.sign = 'javascript:alert(1)'
  const h = noticeHTML(n)
  assert.ok(h.includes('alt="Seal"')); assert.ok(!h.includes('alt="Signature"')); assert.ok(!h.includes('javascript:'))
  n.duty.sd = false; assert.ok(!noticeHTML(n).includes('Sd/-'))
})

test('duty notice: text and Word file', async () => {
  const n = make(), t = noticeText(n)
  assert.ok(t.includes('1. Sir Umesh') && t.includes('3. Miss <Divya>') && t.includes('Sd/- Examination Controller') && !t.includes('4.'))
  const blob = await buildNoticeDocx(n)
  assert.ok(blob.size > 3000)
  assert.equal(dutyNotice({ place: 'X' }).duty.place, 'X')
})
