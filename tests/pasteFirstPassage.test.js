import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'

const q = n => `${n}. Question ${n}?\nA) one\nB) two\nC) three\nD) four\nAns: A`
const long = 'ꯃꯨꯛꯅꯥ ꯑꯁꯤ ꯃꯅꯤꯄꯨꯔꯒꯤ ꯃꯁꯥꯟꯅ ꯑꯃꯅꯤ꯫ '.repeat(8).trim()

test('a long opening text is the first passage when "Passage:" was lost', () => {
  const r = parseQuestions(`${long}\n${q(1)}\n${q(2)}\nEnd passage\nPassage: Second.\n${q(3)}`)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.questions.map(x => x.passage), [long, long, 'Second.'])
})

test('the next "Passage:" replaces it even without "End passage"', () => {
  const r = parseQuestions(`${long}\n${q(1)}\nPassage: Second.\n${q(2)}`)
  assert.deepEqual(r.questions.map(x => x.passage), [long, 'Second.'])
})

test('a short heading is not taken as a passage', () => {
  const r = parseQuestions(`Section A\n${q(1)}\nPassage: Second.\n${q(2)}`)
  assert.equal(r.questions[0].passage, undefined)
})

test('long instructions on a paper without passages stay ignored', () => {
  const r = parseQuestions(`${long}\n${q(1)}`)
  assert.equal(r.questions[0].passage, undefined)
})
