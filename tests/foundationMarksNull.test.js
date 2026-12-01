// Mission Foundation opened with a blank screen: the marks start as null while loading, and marksAsResults / foundationKit
// looped over null ("allMarks is not iterable"). Both must treat null as "no marks yet".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { marksAsResults, foundationKit } from '../src/lib/omrFoundation.js'

test('marksAsResults and foundationKit accept null while marks load', () => {
  assert.deepEqual(marksAsResults({ tests: [], allPapersByTest: {}, allMarks: null }), [])
  assert.deepEqual(marksAsResults({ tests: null, allPapersByTest: null, allMarks: null }), [])
  assert.doesNotThrow(() => foundationKit({ tests: [], papersByTest: {}, allMarks: null }))
})
