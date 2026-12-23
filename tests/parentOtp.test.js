import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as R from '../api/_parent/otpRules.js'

const S = 'secret'
test('the api copy of parentGuardian matches src/lib (api/ cannot import from src/)', () => {
  assert.equal(readFileSync(new URL('../api/_parent/parentGuardian.js', import.meta.url), 'utf8'), readFileSync(new URL('../src/lib/parentGuardian.js', import.meta.url), 'utf8'))
})
test('codes are 6 digits and hashing binds the phone', () => {
  for (let i = 0; i < 200; i++) assert.match(R.generateCode(), /^\d{6}$/)
  const h = R.hashCode('123456', '98620 12345', S)
  assert.equal(h, R.hashCode('123456', '+91 9862012345', S))
  assert.notEqual(h, R.hashCode('123456', '9862012346', S))
  assert.notEqual(h, R.hashCode('123457', '9862012345', S))
  assert.ok(R.sameHash(h, h) && !R.sameHash(h, 'ab') && !R.sameHash('', ''))
})
test('send limits: one a minute, five an hour, window resets', () => {
  const t0 = Date.UTC(2026, 11, 22, 10, 0, 0)
  assert.ok(R.canSend(null, t0).ok)
  let row = R.afterSend(null, 'h', t0)
  assert.deepEqual([R.canSend(row, t0 + 30_000).ok, R.canSend(row, t0 + 30_000).reason], [false, 'cooldown'])
  for (let i = 1; i < 5; i++) { assert.ok(R.canSend(row, t0 + i * 61_000).ok); row = R.afterSend(row, 'h', t0 + i * 61_000) }
  assert.equal(row.sends, 5)
  assert.equal(R.canSend(row, t0 + 6 * 61_000).reason, 'hourly')
  assert.ok(R.canSend(row, t0 + R.HOUR_MS + 1000).ok)
  assert.equal(R.afterSend(row, 'h', t0 + R.HOUR_MS + 1000).sends, 1)
})
test('verify: right code, wrong code, expiry and the try limit', () => {
  const t0 = Date.now(), code = '482913'
  let row = R.afterSend(null, R.hashCode(code, '9862012345', S), t0)
  assert.ok(R.checkAttempt(row, code, '9862012345', S, t0 + 1000).ok)
  assert.equal(R.checkAttempt(row, '000000', '9862012345', S, t0 + 1000).left, 4)
  assert.equal(R.checkAttempt(row, 'abc', '9862012345', S, t0).reason, 'wrong')
  assert.equal(R.checkAttempt(row, code, '9862012345', S, t0 + R.CODE_TTL_MS + 1).reason, 'expired')
  assert.equal(R.checkAttempt(row, code, '9862012346', S, t0).ok, false)
  row = { ...row, attempts: 5 }
  assert.equal(R.checkAttempt(row, code, '9862012345', S, t0).reason, 'tries')   // even the right code is refused once burned
  assert.equal(R.checkAttempt(null, code, '9862012345', S).reason, 'none')
})
test('family lookup: active students on a real number, never the office or a crowd', () => {
  const st = [{ id: 1, status: 'Active', guardian_phone: '98620 12345' }, { id: 2, status: 'Active', phone: '+919862012345' }, { id: 3, status: 'Inactive', phone: '9862012345' },
    { id: 4, status: 'Active', deleted_at: '2026-01-01', phone: '9862012345' }, { id: 5, status: 'Active', phone: '7005511111' }]
  assert.deepEqual(R.familyForPhone('9862012345', st, ['guardian_phone', 'phone']).map(s => s.id), [1, 2])
  assert.deepEqual(R.familyForPhone('9862012345', st, ['guardian_phone', 'phone'], ['98620-12345']), [])
  assert.deepEqual(R.familyForPhone('9999999999', [{ id: 1, status: 'Active', phone: '9999999999' }], ['phone']), [])
  assert.deepEqual(R.familyForPhone('9862099999', st, ['phone']), [])
  const crowd = Array.from({ length: 8 }, (_, i) => ({ id: 20 + i, status: 'Active', phone: '8794011111' }))
  assert.deepEqual(R.familyForPhone('8794011111', crowd, ['phone']), [])
  assert.equal(R.otpEmail('+91 98620 12345'), 'ph9862012345@parents-otp.guidancekhangabok.in')
})

test('GCC + contact sign-in: exact pair only, lock after five misses', () => {
  const st = [{ id: 1, gcc_no: '0045', status: 'Active', guardian_phone: '98620 12345' }, { id: 2, gcc_no: 46, status: 'Active', guardian_phone: '9862012345' }, { id: 3, gcc_no: 47, status: 'Dropout', guardian_phone: '7005511111' }]
  assert.equal(R.matchGccAndContact('45', '+91 9862012345', st, ['guardian_phone']).id, 1)
  assert.equal(R.matchGccAndContact('46', '9862012345', st, ['guardian_phone']).id, 2)       // sibling on the same number: only the GCC asked for
  assert.equal(R.matchGccAndContact('45', '7005511111', st, ['guardian_phone']), null)        // right GCC, wrong number
  assert.equal(R.matchGccAndContact('47', '7005511111', st, ['guardian_phone']), null)        // student has left
  assert.equal(R.matchGccAndContact('45', '9862012345', st, ['guardian_phone'], ['98620-12345']), null)
  assert.equal(R.matchGccAndContact('', '9862012345', st, ['guardian_phone']), null)
  assert.equal(R.contactEmail('0045'), 'gc45@parents-contact.guidancekhangabok.in')
  const t0 = Date.now(); let row = null
  for (let i = 1; i <= 4; i++) { row = { ...R.afterMiss(row, t0), phone_key: 'x' }; assert.equal(R.lockState(row, t0).locked, false) }
  row = R.afterMiss(row, t0)
  assert.equal(R.lockState(row, t0).locked, true)
  assert.equal(R.lockState(row, t0 + R.LOCK_MS + 1).locked, false)
  assert.equal(R.afterMiss(row, t0 + 1000).expires_at, row.expires_at)           // misses while locked do not extend it
})
