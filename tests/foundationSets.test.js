import test from 'node:test'
import assert from 'node:assert/strict'
import { questionsForSet } from '../src/missionFoundationData.js'

const Q = [
  { id: 1, subject: 'Maths', class_name: '' }, { id: 2, subject: 'English', class_name: '' },
  { id: 3, subject: 'Maths', class_name: 'Udaan' }, { id: 4, subject: 'Maths', class_name: '', set_kind: 'practice' },
  { id: 5, subject: 'English', class_name: 'Pragati', set_kind: 'practice' },
]
test('a class sits its own subject questions, the common ones for the rest; practice is kept apart', () => {
  assert.deepEqual(questionsForSet(Q).map(q => q.id), [1, 2])
  assert.deepEqual(questionsForSet(Q, { cls: 'Udaan' }).map(q => q.id), [3, 2])
  assert.deepEqual(questionsForSet(Q, { cls: 'Pragati' }).map(q => q.id), [1, 2])
  assert.deepEqual(questionsForSet(Q, { cls: 'Udaan', fallback: false }).map(q => q.id), [3])
  assert.deepEqual(questionsForSet(Q, { kind: 'practice' }).map(q => q.id), [4])
  assert.deepEqual(questionsForSet(Q, { kind: 'practice', cls: 'Pragati' }).map(q => q.id), [5, 4])
})
