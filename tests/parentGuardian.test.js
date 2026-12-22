import test from 'node:test'
import assert from 'node:assert/strict'
import { usableContact, pickSiblings, phoneKey } from '../src/lib/parentGuardian.js'

test('placeholder and short numbers are not trusted', () => {
  for (const v of ['', null, '12345', '0000000000', '9999999999', '1234567890', '9876543210']) assert.equal(usableContact(v), false, String(v))
  assert.ok(usableContact('98620 12345') && usableContact('+91 9862012345'))
  assert.equal(phoneKey('+91 98620-12345'), '9862012345')
})
test('a real family of two is linked; strangers on a shared number are not', () => {
  const me = { id: 1, p: '9862012345' }, sis = { id: 2, p: '+919862012345' }
  assert.deepEqual(pickSiblings(me, [me, sis, { id: 3, p: '7005511111' }], 'p').map(s => s.id), [1, 2])
  const crowd = Array.from({ length: 9 }, (_, i) => ({ id: 10 + i, p: '9862012345' }))
  assert.deepEqual(pickSiblings(me, [me, ...crowd], 'p').map(s => s.id), [1])           // too many: not a family
  assert.deepEqual(pickSiblings({ id: 1, p: '9999999999' }, [{ id: 2, p: '9999999999' }], 'p').map(s => s.id), [1])
  assert.deepEqual(pickSiblings(me, [me, sis], 'p', ['98620 12345']).map(s => s.id), [1])   // the office number
  assert.deepEqual(pickSiblings(me, [], 'p').map(s => s.id), [1])
})
