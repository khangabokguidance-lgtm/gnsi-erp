import test from 'node:test'
import assert from 'node:assert/strict'
import { rowLetter, seatLabel, parseSeat, capacityOf, allocate, moveStudent, autoDuty, checkPlan, orderStudents, planToCsv, readPlan, roomOfStudent } from '../src/lib/missionSainikSeating.js'

const mk = (n, batch = 'A') => Array.from({ length: n }, (_, i) => ({ id: batch + i, name: batch + 'name' + String(i).padStart(2, '0'), gcc: String(100 + i), batch, batchKey: batch }))
const rooms = [{ id: 'r1', name: 'Room 1', rows: 2, cols: 3 }, { id: 'r2', name: 'Room 2', rows: 2, cols: 3 }]

test('seat labels round-trip', () => {
  assert.equal(seatLabel(0, 0), 'A1'); assert.equal(seatLabel(1, 6), 'B7'); assert.equal(rowLetter(26), 'AA')
  assert.deepEqual(parseSeat('B7'), { row: 1, col: 6 }); assert.equal(parseSeat('7B'), null)
  assert.equal(capacityOf(rooms[0]), 6)
})

test('fill: room after room, nobody shares a seat', () => {
  const { assign, unseated } = allocate(mk(8), rooms, { fill: 'fill' })
  assert.equal(unseated.length, 0); assert.equal(Object.values(assign).filter(a => a.room === 'r1').length, 6)
  assert.equal(new Set(Object.values(assign).map(a => a.room + a.seat)).size, 8)
})

test('spread: the same number in every room; extra students are reported, not lost', () => {
  const { assign } = allocate(mk(8), rooms, { fill: 'spread' })
  assert.equal(Object.values(assign).filter(a => a.room === 'r1').length, 4)
  const over = allocate(mk(14), rooms, { fill: 'fill' }); assert.equal(over.unseated.length, 2)
})

test('mix: neighbours come from different batches while possible', () => {
  const list = [...mk(4, 'A'), ...mk(4, 'B')]
  const o = orderStudents(list, 'mix'); for (let i = 1; i < o.length; i++) assert.notEqual(o[i].batchKey, o[i - 1].batchKey)
})

test('random is repeatable for the same shuffle number and changes with another', () => {
  const a = orderStudents(mk(20), 'random', 5).map(s => s.id), b = orderStudents(mk(20), 'random', 5).map(s => s.id), c = orderStudents(mk(20), 'random', 6).map(s => s.id)
  assert.deepEqual(a, b); assert.notDeepEqual(a, c)
})

test('kept seats stay and others fill around them', () => {
  const st = mk(3), { assign } = allocate(st, rooms, { keep: { A0: { room: 'r2', seat: 'A1' } }, fill: 'fill' })
  assert.deepEqual(assign.A0, { room: 'r2', seat: 'A1' }); assert.equal(new Set(Object.values(assign).map(a => a.room + a.seat)).size, 3)
})

test('moving onto an occupied seat swaps; onto a free seat just moves', () => {
  const a = { x: { room: 'r1', seat: 'A1' }, y: { room: 'r1', seat: 'A2' } }
  const s = moveStudent(a, 'x', 'r1', 'A2'); assert.deepEqual(s.x, { room: 'r1', seat: 'A2' }); assert.deepEqual(s.y, { room: 'r1', seat: 'A1' })
  assert.deepEqual(moveStudent(a, 'x', 'r1', 'B3').x, { room: 'r1', seat: 'B3' })
})

test('duty: shared evenly, nobody in two rooms, excluded staff skipped', () => {
  const d = autoDuty(rooms, ['p', 'q', 'r', 's', 't'], 2, { exclude: ['t'] }), all = Object.values(d).flat()
  assert.equal(all.length, 4); assert.equal(new Set(all).size, 4); assert.ok(!all.includes('t'))
})

test('checkPlan finds shortage, unseated students, double seats and missing invigilators', () => {
  const st = mk(8), plan = { rooms, assign: {}, duty: {} }
  assert.match(checkPlan(plan, mk(20)).map(x => x.text).join(' '), /only 12 seats/)
  assert.match(checkPlan(plan, st).map(x => x.text).join(' '), /not seated/)
  const a = allocate(st, rooms).assign
  assert.match(checkPlan({ rooms, assign: a, duty: {} }, st).map(x => x.text).join(' '), /no invigilator/)
  const dup = { ...a, A1: { ...a.A0 } }
  assert.match(checkPlan({ rooms, assign: dup, duty: { r1: ['p'], r2: ['q'] } }, st).map(x => x.text).join(' '), /two students/)
  assert.match(checkPlan({ rooms, assign: a, duty: { r1: ['p'], r2: ['p'] } }, st).map(x => x.text).join(' '), /two rooms/)
  assert.equal(checkPlan({ rooms, assign: a, duty: { r1: ['p'], r2: ['q'] } }, mk(8, 'A').map((s, i) => ({ ...s, batchKey: 'k' + i }))).at(-1).level, 'ok')
})

test('csv lists room, seat, name; readPlan survives bad data', () => {
  const st = mk(2), plan = { rooms, assign: allocate(st, rooms).assign }
  assert.equal(planToCsv(plan, st).split('\n').length, 3); assert.deepEqual(roomOfStudent(plan, 'A0'), { room: 'Room 1', seat: 'A1' })
  assert.equal(readPlan('not json').rooms.length, 2)
})
