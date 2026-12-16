// Passages pasted or uploaded without "Passage:" / "End passage" markers still reach their questions.
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'

const P1 = 'Manipur is a small state in the north-east of India, with hills all around a wide valley where most of the people live. Loktak Lake is the largest freshwater lake in the region, and its floating islands are called phumdis. The Keibul Lamjao National Park is on this lake.'
const q = (n, s) => `${n}. ${s}\nA) one\nB) two\nC) three\nD) four\nAns: B`

test('a passage between questions, announced by "Read the passage", goes with the questions after it', () => {
  const src = [q(85, 'What is 2 + 2?'), 'Read the following passage carefully and answer the questions that follow.', P1, q(86, 'Which lake is named?'), q(87, 'What are phumdis?')].join('\n')
  const r = parseQuestions(src)
  assert.equal(r.errors.length, 0); assert.equal(r.questions.length, 3)
  assert.equal(r.questions[0].passage, undefined); assert.equal(r.questions[0].option_d, 'four')
  assert.equal(r.questions[1].passage, P1); assert.equal(r.questions[2].passage, P1)
})

test('a paragraph right after option D (no answer line) is not glued onto option D', () => {
  const src = ['85. What is 2 + 2?', 'A) one', 'B) two', 'C) three', 'D) four', P1, '86. Which lake is named?', 'A) Loktak', 'B) Dal', 'C) Chilika', 'D) Wular', '\n1-B 2-A'].join('\n')
  const r = parseQuestions(src, { needAnswer: false })
  assert.equal(r.questions[0].option_d, 'four'); assert.equal(r.questions[1].passage, P1)
})

test('a Meetei Mayek passage before question 1 is kept even with no markers', () => {
  const mm = 'ꯃꯈꯥꯗ ꯄꯤꯔꯤꯕ ꯄꯦꯁꯦꯖ ꯑꯁꯤ ꯄꯥꯕꯤꯌꯨ꯫'
  const body = 'ꯃꯅꯤꯄꯨꯔ ꯑꯁꯤ ꯏꯟꯗꯤꯌꯥꯒꯤ ꯅꯣꯡꯄꯣꯛ ꯅꯣꯡꯆꯨꯞ ꯂꯩꯕꯥꯛ ꯑꯃꯅꯤ꯫ ꯂꯣꯛꯇꯥꯛ ꯄꯥꯠ ꯑꯁꯤ ꯃꯐꯝ ꯑꯁꯤꯗ ꯈ꯭ꯕꯥꯏꯗꯒꯤ ꯆꯥꯎꯕ ꯏꯁꯤꯡꯒꯤ ꯄꯥꯠꯅꯤ꯫ ꯄꯥꯠ ꯑꯁꯤꯗ ꯐꯨꯝꯗꯤ ꯍꯥꯏꯕ ꯇꯥꯎꯕ ꯂꯝ ꯂꯩ꯫'
  const r = parseQuestions([mm, body, q(86, 'ꯄꯥꯠ ꯑꯁꯤꯒꯤ ꯃꯃꯤꯡ ꯀꯔꯤꯅꯣ?')].join('\n'))
  assert.equal(r.questions.length, 1); assert.equal(r.questions[0].passage, body)
})

test('short headings before question 1 are still not a passage', () => {
  const r = parseQuestions(['SECTION A: MENTAL ABILITY', 'Time: 2 hours', q(1, 'Odd one out?')].join('\n'))
  assert.equal(r.questions[0].passage, undefined)
})

test('a long "Directions" line between questions is not a passage', () => {
  const dir = 'Directions (Q 3-4): In each of the following questions a group of four figures is given, three of which are alike in some way and one is different. Choose the figure that is different from the others.'
  const r = parseQuestions([q(1, 'a?'), q(2, 'b?'), dir, q(3, 'c?')].join('\n'))
  assert.equal(r.questions[2].passage, undefined)
})
