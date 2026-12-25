import test from 'node:test'
import assert from 'node:assert/strict'
import { autoAccountType, accountTypes } from '../src/lib/accountTypes.js'

test('cash and unknown dates stay in the Cash A/c', () => {
  assert.equal(autoAccountType('Cash', '2027-05-01'), 'Cash A/c')
  assert.equal(autoAccountType('UPI', ''), 'Cash A/c')
  assert.equal(autoAccountType('Bank', '2024-06-01'), 'Cash A/c')
})

test('bank money goes to the financial year A/c, also after 2026-27', () => {
  assert.equal(autoAccountType('UPI', '2026-03-31'), '2025-26 A/c')
  assert.equal(autoAccountType('UPI', '2026-04-01'), '2026-27 A/c')
  assert.equal(autoAccountType('Bank', '2027-04-01'), '2027-28 A/c')
})

test('the A/c list grows each April', () => {
  assert.deepEqual(accountTypes('2026-12-25'), ['Cash A/c', '2026-27 A/c', '2025-26 A/c'])
  assert.deepEqual(accountTypes('2027-04-01'), ['Cash A/c', '2027-28 A/c', '2026-27 A/c', '2025-26 A/c'])
})
