import test from 'node:test'
import assert from 'node:assert/strict'
import { parseClearance, serializeClearance, hasClearance, CLEARANCE_KEY } from '../src/lib/missionSainikClearance.js'

test('the list round-trips and ignores blanks and repeats', () => {
  assert.deepEqual(parseClearance(' Sir Umesh | |Miss Divya|Sir Umesh '), ['Sir Umesh', 'Miss Divya'])
  assert.equal(serializeClearance(['Sir Umesh', 'Miss Divya', 'Sir Umesh', '']), 'Miss Divya|Sir Umesh')
  assert.deepEqual(parseClearance(null), []); assert.equal(CLEARANCE_KEY, 'paper_clearance')
})
test('admins always have clearance; staff only when named', () => {
  const me = n => n === 'Miss Divya'
  assert.equal(hasClearance({ isAdmin: true, value: '', isMe: me }), true)
  assert.equal(hasClearance({ isAdmin: false, value: '', isMe: me }), false)
  assert.equal(hasClearance({ isAdmin: false, value: 'Sir Umesh|Miss Divya', isMe: me }), true)
  assert.equal(hasClearance({ isAdmin: false, value: 'Sir Umesh', isMe: me }), false)
})
