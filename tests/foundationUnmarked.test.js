// A past Foundation test with no saved marks was silently left off the report cards; Student results now names it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { testsWithoutMarks } from '../src/lib/omrFoundation.js'

const tests = [
  { id: 'a', test_no: 1, title: 'Knowledge Based Test I', test_date: '2026-12-07' },
  { id: 'b', test_no: 2, title: 'Knowledge Based Test II', test_date: '2026-12-14' },
  { id: 'c', test_no: 3, title: '', test_date: '2026-12-21' },
  { id: 'd', test_no: 4, title: 'Knowledge Based Test IV', test_date: '2026-12-28' },
]
const today = '2026-12-27'

test('names past tests without marks, not future ones', () => {
  assert.deepEqual(testsWithoutMarks({ tests, today, allMarks: [{ test_id: 'b', marks: 40, absent: false }] }), ['Knowledge Based Test I', 'Test 3'])
})

test('a mark of 0 or an absent entry counts as saved; an empty mark does not', () => {
  const allMarks = [{ test_id: 'a', marks: 0, absent: false }, { test_id: 'b', marks: null, absent: true }, { test_id: 'c', marks: null, absent: false }]
  assert.deepEqual(testsWithoutMarks({ tests, today, allMarks }), ['Test 3'])
})

test('says nothing while the marks are loading', () => {
  assert.deepEqual(testsWithoutMarks({ tests, today, allMarks: null }), [])
})

test('names the batch when only the other batch has marks', () => {
  const both = tests.slice(0, 2).map(t => ({ ...t, batches: ['Udaan', 'Pragati'] }))
  const allMarks = [['a', 'Udaan'], ['b', 'Udaan'], ['b', 'Pragati']].map(([test_id, batch]) => ({ test_id, batch, marks: 9, absent: false }))
  assert.deepEqual(testsWithoutMarks({ tests: both, today, allMarks }), ['Knowledge Based Test I (Pragati)'])
})
