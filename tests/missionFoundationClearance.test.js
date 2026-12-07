import test from 'node:test'
import assert from 'node:assert/strict'
import { hasFoundationClearance, FOUNDATION_CLEARANCE_KEY } from '../src/lib/missionFoundationClearance.js'

const value = 'Ningthoujam Johnson Singh|Sumanta Devi'
test('uses its own setting key', () => assert.equal(FOUNDATION_CLEARANCE_KEY, 'foundation_paper_clearance'))
test('admins always have access', () => assert.equal(hasFoundationClearance({ isAdmin: true, value: '', me: '' }), true))
test('a cleared staff member has access (case and spaces ignored)', () => assert.equal(hasFoundationClearance({ isAdmin: false, value, me: ' ningthoujam johnson singh ' }), true))
test('other staff do not', () => {
  assert.equal(hasFoundationClearance({ isAdmin: false, value, me: 'Ningthoujam Roshan Singh' }), false)
  assert.equal(hasFoundationClearance({ isAdmin: false, value, me: 'Johnson' }), false)
  assert.equal(hasFoundationClearance({ isAdmin: false, value, me: '' }), false)
  assert.equal(hasFoundationClearance({ isAdmin: false, value: '', me: 'Ningthoujam Johnson Singh' }), false)
})
