import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as R from '../api/_parent/contactRules.js'

const S = 'secret'
test('the api copy of parentGuardian matches src/lib (api/ cannot import from src/)', () => {
  assert.equal(readFileSync(new URL('../api/_parent/parentGuardian.js', import.meta.url), 'utf8'), readFileSync(new URL('../src/lib/parentGuardian.js', import.meta.url), 'utf8'))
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
