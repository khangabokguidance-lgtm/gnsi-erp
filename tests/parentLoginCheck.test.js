import test from 'node:test'
import assert from 'node:assert/strict'
import { buildLoginCheck } from '../src/lib/parentLoginCheck.js'

const st = (id, gcc, extra = {}) => ({ id, gcc_no: gcc, name: 'S' + id, status: 'Active', ...extra })
test('finds the students who cannot sign in, and counts the ones who can', () => {
  const r = buildLoginCheck({ office: ['89742 98074'], students: [
    st(1, 101, { guardian_phone: '98620 12345' }),                       // ok
    st(2, 102, { guardian_phone: '' }),                                  // no contact
    st(3, 103, { guardian_phone: '9999999999' }),                        // placeholder
    st(4, 104, { guardian_phone: '+91 8974298074' }),                    // the institute's own
    st(5, '', { guardian_phone: '7005511111' }),                         // no GCC
    st(6, 106, { guardian_phone: '7005522222' }), st(7, 106, { guardian_phone: '7005533333' }),   // same GCC twice
    st(8, 108, { status: 'Inactive' }),                                  // left: not counted
    st(9, 109, { guardian_phone: '123', phone: '9862099999' }),          // a second column rescues it
  ] })
  assert.equal(r.total, 8)
  assert.equal(r.ok, 2)
  assert.deepEqual(r.problems.map(p => [p.name, p.reason]), [['S5', 'no_gcc'], ['S6', 'duplicate_gcc'], ['S7', 'duplicate_gcc'], ['S2', 'no_contact'], ['S3', 'bad_contact'], ['S4', 'office_contact']])
})
test('works when the table has no guardian column at all', () => {
  const r = buildLoginCheck({ students: [st(1, 1)] })
  assert.deepEqual([r.ok, r.problems[0].reason], [0, 'no_contact'])
})
