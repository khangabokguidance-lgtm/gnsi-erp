import test from 'node:test'
import assert from 'node:assert/strict'
import { feedbackError, feedbackRow, feedbackSummary } from '../src/lib/parentFeedback.js'

const ratings = { overall: 5 }

test('feedback: every point rated, and a phone number when a call is asked for', () => {
  assert.match(feedbackError({ ratings: {}, name: 'A' }), /stars/)
  assert.match(feedbackError({ ratings, name: ' ' }), /name/)
  assert.match(feedbackError({ ratings, name: 'A', callBack: true, contact: '123' }), /10-digit/)
  assert.equal(feedbackError({ ratings, name: 'A' }), '')
})

test('feedback: saved as a parent portal entry staff can read', () => {
  const row = feedbackRow({ studentId: 7, ratings, name: ' A ', contact: '9876543210', callBack: true, message: 'Thanks' })
  assert.equal(row.source, 'parent_portal')
  assert.equal(row.subject, 'Parent Feedback — call requested')
  assert.ok(row.description.includes('Overall: 5/5 (Very good)') && row.description.includes('CALL REQUESTED: 9876543210') && row.description.includes('Message: Thanks'))
})

test('feedback summary: topics counted, ratings averaged, open call requests counted', () => {
  const a = feedbackRow({ ratings, name: 'A', topics: ['Fees', 'Test results'], callBack: true, contact: '9876543210' })
  const b = feedbackRow({ ratings: { overall: 3 }, name: 'B', topics: ['Fees'], message: 'Wants to know about: Transport' })
  const s = feedbackSummary([a, b, { category: 'Other', description: 'x' }])
  assert.equal(s.total, 2)
  assert.equal(s.calls, 1)
  assert.deepEqual(s.topics, [{ topic: 'Fees', n: 2 }, { topic: 'Test results', n: 1 }])
  assert.equal(s.ratings[0].average, 4)
  assert.equal(feedbackSummary([]), null)
})
