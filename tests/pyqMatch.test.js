import test from 'node:test'
import assert from 'node:assert/strict'
import { tokens, buildPyqIndex, bestMatch, rankByPyq, pickBest, qualityOf, band } from '../src/lib/pyqMatch.js'

const docs = [
  { id: 1, sid: 'maths', ref: '2018 Q1 · Natural Numbers', text: 'The greatest 8-digit number with the given digits 5, 8, 7, 5, 2, 0, 6 and 1 is 88765210 87765210' },
  { id: 2, sid: 'maths', ref: '2019 Q4 · Fractions', text: 'What is 3/4 of 24? 12 16 18 20' },
  { id: 3, sid: 'gk', ref: '2020 Q9 · Rivers', text: 'Which river is the longest in India? Ganga Yamuna Godavari Brahmaputra' },
]
const index = buildPyqIndex(docs)
const q = (question, o = ['a', 'b', 'c', 'd']) => ({ question, option_a: o[0], option_b: o[1], option_c: o[2], option_d: o[3] })

test('tokens: meaningful words and numbers only', () => {
  assert.deepEqual([...tokens('What is the greatest 8-digit number of 5, 8 and 7.5?')], ['greatest', '8', 'digit', 'number', '5', '7.5'])
})
test('a similar question finds its PYQ; an unrelated one scores low', () => {
  const a = bestMatch('The greatest 6-digit number with the given digits 5, 8, 7, 2, 0, 6 is 876520', index)
  assert.equal(a.doc.id, 1); assert.ok(a.score >= 50, String(a.score))
  const b = bestMatch('Which planet is closest to the Sun? Mercury Venus Earth Mars', index)
  assert.ok(b.score < 35, String(b.score))
  assert.deepEqual(bestMatch('', index), { score: 0, doc: null })
})
test('rank and choose: the best matches first, ties in upload order', () => {
  const items = rankByPyq([q('Which planet is closest to the Sun?', ['Mercury', 'Venus', 'Earth', 'Mars']), q('What is 3/4 of 32?', ['12', '16', '24', '20']), q('Which river is the longest in India?', ['Ganga', 'Yamuna', 'Godavari', 'Brahmaputra'])], index)
  assert.equal(items[1].ref, '2019 Q4 · Fractions'); assert.equal(items[2].ref, '2020 Q9 · Rivers')
  assert.deepEqual([...pickBest(items, 2)].sort(), [1, 2])
  assert.deepEqual([...pickBest(items, 0)], [])
  assert.equal(band(70), 'strong'); assert.equal(band(40), 'close'); assert.equal(band(10), 'none')
})

test('only PYQs of the same subject can match', () => {
  const t = 'Which river is the longest in India? Ganga Yamuna Godavari Brahmaputra'
  assert.equal(bestMatch(t, index, { sid: 'gk' }).doc.id, 3)
  assert.equal(bestMatch(t, index, { sid: 'maths' }).score < 35, true)
})
test('quality counts: a valid answer, an explanation, four options, the planned chapter', () => {
  const good = { question: 'Q', option_a: 'a', option_b: 'b', option_c: 'c', option_d: 'd', answer: 'B', explanation: 'because of the rule', topic: 'Fractions' }
  assert.deepEqual(qualityOf(good, { chapters: ['Fractions'] }), { points: 20, why: [] })
  assert.deepEqual(qualityOf({ question: 'Q', option_a: 'a', option_b: 'b' }), { points: 0, why: ['no answer', 'no explanation', 'options missing'] })
})
test('accuracy: a question that matches AND is complete beats one that matches but has no answer', () => {
  const full = { ...q('What is 3/4 of 32?', ['12', '16', '24', '20']), answer: 'C', explanation: '32 divided by 4 times 3', topic: 'Fractions' }
  const bare = q('What is 3/4 of 32?', ['12', '16', '24', '20'])
  const items = rankByPyq([bare, full], index, { sid: 'maths', chapters: ['Fractions'] })
  assert.ok(items[1].accuracy > items[0].accuracy)
  assert.deepEqual([...pickBest(items, 1)], [1])
})
