import { test } from 'node:test'
import assert from 'node:assert/strict'
import { patternForFullMarks, maxMarks } from '../src/missionFoundationData.js'

test('typed full marks become a pattern with the same full marks', () => {
  assert.deepEqual(patternForFullMarks({}, 15), { questions: 15, marks_each: 1 })
  assert.deepEqual(patternForFullMarks({ marks_each: 2 }, 20), { questions: 10, marks_each: 2 })
  assert.equal(maxMarks(patternForFullMarks({ marks_each: 2 }, 15)), 15)
})
test('a blank or wrong number changes nothing', () => {
  for (const v of ['', null, 0, -5, 12.5, 'abc', 900]) assert.equal(patternForFullMarks({}, v), null)
})
