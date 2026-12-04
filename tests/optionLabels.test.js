import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeOptionLabels } from '../src/lib/optionLabels.js'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'
import { detectQuestions } from '../src/lib/detectQuestions.js'
import { applyAnswerKey } from '../src/lib/questionPaste.js'

const opts = q => [q.option_a, q.option_b, q.option_c, q.option_d]

test('(1) (2) (3) (4) options on their own lines, answer by number', () => {
  const r = parseQuestions('1. Which is the largest planet?\n(1) Earth\n(2) Jupiter\n(3) Mars\n(4) Venus\nAns: 2\n2. 12 × 3 = ?\n(1) 36\n(2) 32\n(3) 38\n(4) 24\nAns: (1)')
  assert.deepEqual(r.errors, [])
  assert.deepEqual(opts(r.questions[0]), ['Earth', 'Jupiter', 'Mars', 'Venus'])
  assert.deepEqual(r.questions.map(q => q.answer), ['B', 'A'])
})

test('options side by side and two per line', () => {
  const r = parseQuestions('Q1. Odd one out?\n(1) Rose (2) Lily (3) Mango (4) Lotus\nAns: 3\nQ2. 5 + 7 = ?\n(1) 10   (2) 11\n(3) 12   (4) 13\nAnswer: (3)')
  assert.deepEqual(r.errors, [])
  assert.deepEqual(opts(r.questions[0]), ['Rose', 'Lily', 'Mango', 'Lotus'])
  assert.deepEqual(r.questions.map(q => q.answer), ['C', 'C'])
})

test('bare 1) 2) 3) 4) and roman (i)…(iv) options', () => {
  const r = parseQuestions('1. Capital of India?\n1) Mumbai\n2) New Delhi\n3) Kolkata\n4) Chennai\nAns: 2\n2. Which is a fruit?\n(i) Potato\n(ii) Apple\n(iii) Onion\n(iv) Carrot\nAns: (ii)')
  assert.deepEqual(r.errors, [])
  assert.equal(r.questions.length, 2)
  assert.deepEqual(r.questions.map(q => q.answer), ['B', 'B'])
  assert.equal(r.questions[1].option_b, 'Apple')
})

test('numbered statements before lettered options stay in the question', () => {
  const t = 'Q1. Consider the statements:\n1. It was first sung in 1911.\n2. It was adopted in 1950.\n3. It has five stanzas.\n4. It takes 52 seconds.\n(A) 1 and 2\n(B) 2 only\n(C) 1, 2 and 4\n(D) all\nAns: C'
  assert.equal(normalizeOptionLabels(t), t)
  const r = parseQuestions(t)
  assert.deepEqual(r.errors, [])
  assert.match(r.questions[0].question, /3\. It has five stanzas/)
})

test('numbered questions with lettered options are untouched', () => {
  const t = '1. a?\n(A) x\n(B) y\n(C) z\n(D) w\nAns: A\n2. b?\n(A) x\n(B) y\n(C) z\n(D) w\nAns: B\n3. c?\nA) 1\nB) 2\nC) 3\nD) 4\nAns: C'
  assert.equal(normalizeOptionLabels(t), t)
  assert.equal(parseQuestions(t).questions.length, 3)
})

test('detectQuestions counts (1)…(4) questions and a numeric answer key fills answers', () => {
  const t = '1. First?\n(1) a\n(2) b\n(3) c\n(4) d\n2. Second?\n(1) a\n(2) b\n(3) c\n(4) d\nAnswer key: 1-4 2-(2)'
  assert.equal(detectQuestions(t).questions, 2)
  const r = parseQuestions(applyAnswerKey(t))
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.questions.map(q => q.answer), ['D', 'B'])
})

test('decimal answers are not mistaken for option numbers', () => {
  const t = 'Q1. Half of 5?\n(1) 2.5\n(2) 3\n(3) 2\n(4) 5\nAns: 1'
  assert.equal(parseQuestions(t).questions[0].option_a, '2.5')
  assert.equal(normalizeOptionLabels('Q1. x\n(A) 1\n(B) 2\n(C) 3\n(D) 4\nAns: 2.5'), 'Q1. x\n(A) 1\n(B) 2\n(C) 3\n(D) 4\nAns: 2.5')
})
