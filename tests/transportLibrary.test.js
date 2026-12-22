import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../src/lib/transport.js'
import * as L from '../src/lib/library.js'

test('route and vehicle validation', () => {
  assert.match(T.validateRoute({ name: ' ', monthly_fee: 100 }), /name/)
  assert.match(T.validateRoute({ name: 'A', monthly_fee: '' }), /fee/)
  assert.match(T.validateRoute({ name: 'a', monthly_fee: 0 }, [{ id: 1, name: 'A' }]), /already/)
  assert.equal(T.validateRoute({ id: 1, name: 'A', monthly_fee: 0 }, [{ id: 1, name: 'A' }]), '')
  assert.match(T.validateVehicle({ reg_no: 'mn 01 a 1', capacity: 40 }, [{ id: 9, reg_no: 'MN01A1' }]), /already/)
  assert.match(T.validateVehicle({ reg_no: 'X', capacity: 0 }), /seats/)
})
test('seats, riders and full routes', () => {
  const routes = [{ id: 1 }, { id: 2 }]
  const vehicles = [{ id: 1, route_id: 1, capacity: 2 }, { id: 2, route_id: 1, capacity: 1, active: false }]
  const a = [{ route_id: 1, status: 'Active' }, { route_id: 1, status: 'Active' }, { route_id: 1, status: 'Ended' }]
  const [r1, r2] = T.routeLoad(routes, vehicles, a)
  assert.deepEqual([r1.seats, r1.riders, r1.full], [2, 2, true])
  assert.ok(r2.noBus)
  assert.equal(T.canAssign(routes[0], r1, null).ok, false)
  assert.equal(T.canAssign(routes[1], r2, null).ok, true)
  assert.equal(T.canAssign(routes[1], r2, { id: 5 }).ok, false)
})
test('expiring documents and income', () => {
  const out = T.expiringDocs([{ reg_no: 'A', insurance_expiry: '2026-12-30', fitness_expiry: '2027-06-01' }, { reg_no: 'B', insurance_expiry: '2026-12-01' }], new Date('2026-12-22T00:00:00Z'))
  assert.deepEqual(out.map(o => [o.vehicle, o.expired]), [['B', true], ['A', false]])
  assert.equal(T.monthlyIncome([{ status: 'Active', monthly_fee: 500 }, { status: 'Ended', monthly_fee: 900 }, { status: 'Active', monthly_fee: '250' }]), 750)
  assert.equal(T.ridersWhoLeft([{ status: 'Active', gcc_no: '0012' }, { status: 'Active', gcc_no: '9' }], [{ gcc_no: 12 }]).length, 1)
})
test('library dates and fines', () => {
  assert.equal(L.dueDateFor('2026-12-01'), '2026-12-15')
  assert.equal(L.daysLate('2026-12-15', '2026-12-18'), 3)
  assert.equal(L.daysLate('2026-12-15', '2026-12-10'), 0)
  assert.equal(L.daysLate('2026-12-15', null, new Date('2026-12-20T06:00:00Z')), 5)
  assert.equal(L.fineFor(3), 6)
})
test('library availability and issue rules', () => {
  const book = { id: 1, copies: 2 }
  const issues = [{ book_id: 1, borrower_key: 'S5' }, { book_id: 1, borrower_key: 'S6', returned_on: '2026-12-01' }]
  assert.equal(L.available(book, issues), 1)
  assert.equal(L.canIssue(book, issues, 'S5').ok, false)
  assert.equal(L.canIssue(book, issues, 'S7').ok, true)
  assert.equal(L.canIssue(book, [...issues, { book_id: 1, borrower_key: 'S8' }], 'S9').ok, false)
  const many = [1, 2, 3].map(n => ({ book_id: 10 + n, borrower_key: 'S7' }))
  assert.match(L.canIssue(book, many, 'S7').reason, /limit/)
  assert.match(L.validateBook({ title: 'X', accession_no: 'a1', copies: 1 }, [{ id: 2, accession_no: 'A1' }]), /accession/)
  assert.equal(L.overdueList([{ book_id: 1, due_on: '2026-12-10' }, { book_id: 2, due_on: '2026-12-30' }, { book_id: 3, due_on: '2026-12-01', returned_on: '2026-12-02' }], new Date('2026-12-22T06:00:00Z')).length, 1)
})
