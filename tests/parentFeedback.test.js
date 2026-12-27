import test from 'node:test'
import assert from 'node:assert/strict'
import { feedbackError, feedbackRow } from '../src/lib/parentFeedback.js'

const ratings = { teaching: 5, progress: 3, care: 4, contact: 2 }

test('feedback: every point rated, and a phone number when a call is asked for', () => {
  assert.match(feedbackError({ ratings: { teaching: 5 }, name: 'A' }), /rating/)
  assert.match(feedbackError({ ratings, name: ' ' }), /name/)
  assert.match(feedbackError({ ratings, name: 'A', callBack: true, contact: '123' }), /10-digit/)
  assert.equal(feedbackError({ ratings, name: 'A' }), '')
})

test('feedback: saved as a parent portal entry staff can read', () => {
  const row = feedbackRow({ studentId: 7, ratings, name: ' A ', contact: '9876543210', callBack: true, callTime: 'Evening', message: 'Thanks' })
  assert.equal(row.source, 'parent_portal')
  assert.equal(row.subject, 'Parent Feedback — call requested')
  assert.ok(row.description.includes('Teaching: 5/5 (Very good)') && row.description.includes('CALL REQUESTED — Evening: 9876543210') && row.description.includes('Message: Thanks'))
})
