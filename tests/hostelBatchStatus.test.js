import test from 'node:test'
import assert from 'node:assert/strict'
import { batchGroups, activeOfBatch, inactiveOfBatch, snapshotOf, lastSnapshots } from '../src/lib/hostelBatchStatus.js'

const S = (id, batch, status, extra = {}) => ({ id, name: 'S' + id, batch, status, course: batch.startsWith('Lakshya') ? 'Navodaya' : 'Sainik', ...extra })
const list = [S(1, 'Lakshya A', 'Active'), S(2, 'Lakshya A', 'Inactive'), S(3, 'Lakshya A', 'Dropout'), S(4, 'Achiever', 'Active')]

test('groups count active and inactive per batch and ignore other statuses', () => {
  const g = batchGroups(list)
  const n = g.find(x => x.key.includes('Lakshya A'))
  assert.equal(n.active, 1); assert.equal(n.inactive, 1); assert.equal(n.total, 2)
  assert.equal(g.length, 2)
})
test('active and inactive students of a batch are picked separately', () => {
  const key = batchGroups(list).find(x => x.key.includes('Lakshya A')).key
  assert.deepEqual(activeOfBatch(list, key).map(s => s.id), [1])
  assert.deepEqual(inactiveOfBatch(list, key).map(s => s.id), [2])
})
test('snapshot keeps the room and bed so Reactivate can restore them', () => {
  const snap = snapshotOf([S(1, 'Lakshya A', 'Active', { house: 'Alpha' })], [{ student_id: 1, hostel_name: 'Alpha', room_number: '12', bed_number: 3 }])
  assert.deepEqual([snap[0].hostel_name, snap[0].room, snap[0].bed], ['Alpha', '12', 3])
})
test('newest saved snapshot wins per student', () => {
  const m = lastSnapshots([{ metadata: { students: [{ id: 1, room: 'new' }] } }, { metadata: { students: [{ id: 1, room: 'old' }, { id: 2, room: 'x' }] } }])
  assert.equal(m.get('1').room, 'new'); assert.equal(m.get('2').room, 'x')
})
