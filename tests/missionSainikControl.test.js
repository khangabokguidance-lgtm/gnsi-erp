import test from 'node:test'
import assert from 'node:assert/strict'
import { readiness, readySummary, teacherReminders, activityByPerson } from '../src/lib/missionSainikControl.js'
import { DESK_SERIES } from '../src/lib/missionSainikDesk.js'

const secs = DESK_SERIES.pre.sections()
const full = (testNo, upTo = secs.length) => secs.slice(0, upTo).flatMap(s => Array.from({ length: s.q }, (_, i) => ({ series: 'pre', test_no: testNo, section: s.label, question: 'q' + testNo + s.label + i })))
const sign = (testNo, upTo = secs.length) => secs.slice(0, upTo).map(s => ({ series: 'pre', test_no: testNo, section: s.label }))

test('a test is ready when every section is typed and signed off; then it can be locked', () => {
  const day = DESK_SERIES.pre.tests()[0].date
  const t1 = readiness('pre', full(1), sign(1), {}, [], day).find(t => t.test_no === 1)
  assert.equal(t1.ready, true); assert.equal(t1.level, 'ready'); assert.equal(t1.lockable, true); assert.deepEqual(t1.blockers, [])
  assert.equal(readiness('pre', full(1), sign(1), { 'lock:pre:1': 'on' }, [], day).find(t => t.test_no === 1).lockable, false)
})

test('blockers say what is missing; a near test that is not ready is at risk', () => {
  const day = DESK_SERIES.pre.tests()[0].date
  const t = readiness('pre', full(1, 4), sign(1, 2), {}, [], day).find(x => x.test_no === 1)
  assert.equal(t.typed, 4); assert.equal(t.verified, 2); assert.equal(t.level, 'risk'); assert.equal(t.blockers.length, 2)
  assert.match(t.blockers[1], /not verified/)
  assert.equal(readySummary(readiness('pre', full(1), sign(1), {}, [], day)).ready, 1)
})

test('seating plan and lock flags come from settings', () => {
  const t = readiness('pre', [], [], { 'arrange:pre:2': '{}', 'lock:pre:2': 'on' }, [], '2020-01-01').find(x => x.test_no === 2)
  assert.equal(t.plan, true); assert.equal(t.locked, true)
})

test('one reminder per setter with only their own pending sections', () => {
  const tasks = [{ status: 'Pending', setter: 'Sumanta', test_no: 1, subject: 'Maths' }, { status: 'Pending', setter: 'Sumanta', test_no: 2, subject: 'Maths' }, { status: 'Approved', setter: 'Sumanta', test_no: 3, subject: 'Maths' }, { status: 'Pending', setter: 'Kabiraj', test_no: 1, subject: 'GK' }]
  const r = teacherReminders(tasks, t => `PMT-${t.test_no} · ${t.subject}`, () => '2027-01-15', n => 'Sir ' + n)
  assert.equal(r.length, 2); assert.equal(r[0].setter, 'Sumanta'); assert.equal(r[0].count, 2)
  assert.match(r[0].text, /Dear Sir Sumanta/); assert.ok(!r[0].text.includes('PMT-3')); assert.match(r[0].text, /due 01-15/)
})

test('activity ranks people by number of actions and shows their top actions', () => {
  const a = activityByPerson([{ actor: 'A', action: 'upload', at: '2026-01-01' }, { actor: 'A', action: 'upload', at: '2026-01-03' }, { actor: 'A', action: 'edit', at: '2026-01-02' }, { actor: 'B', action: 'lock', at: '2026-01-02' }])
  assert.equal(a[0].who, 'A'); assert.equal(a[0].n, 3); assert.equal(a[0].top, 'upload ×2, edit ×1'); assert.equal(a[0].lastAction, 'upload')
})
