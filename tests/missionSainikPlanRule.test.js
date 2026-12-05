import test from 'node:test'
import assert from 'node:assert/strict'
import { matchChapter, routePreMock } from '../src/lib/missionSainikPlanRule.js'

const q = (n, topic) => ({ question: 'Q' + n, topic })
const PLAN = ['Natural Numbers, Prime and Composite Numbers, Roman Numerals']

test('matchChapter ignores case and spacing and returns the plan spelling', () => {
  assert.equal(matchChapter(PLAN, '  natural numbers,  prime and composite numbers, roman numerals '), PLAN[0])
  assert.equal(matchChapter(PLAN, 'Fractions'), null)
  assert.equal(matchChapter([], 'x'), null)
})

test('a single planned chapter tags untagged questions', () => {
  const r = routePreMock({ list: [q(1, ''), q(2, undefined)], chapters: PLAN, defTopic: PLAN[0], room: 25 })
  assert.deepEqual(r.paper.map(x => x.topic), [PLAN[0], PLAN[0]])
  assert.equal(r.extra.length, 0)
})

test('a chapter outside the plan is refused with the planned list', () => {
  const r = routePreMock({ list: [q(1, PLAN[0]), q(2, 'Fractions')], chapters: PLAN, defTopic: '', room: 25 })
  assert.equal(r.error, 'chapter'); assert.equal(r.bad.length, 1); assert.equal(r.bad[0].topic, 'Fractions'); assert.deepEqual(r.planned, PLAN)
})

test('several planned chapters and no pick: untagged questions are refused', () => {
  const r = routePreMock({ list: [q(1, '')], chapters: ['A', 'B'], defTopic: '', room: 25 })
  assert.equal(r.error, 'chapter')
})

test('only the room left goes to the paper; the rest are extra, in order', () => {
  const list = Array.from({ length: 6 }, (_, i) => q(i + 1, PLAN[0]))
  const r = routePreMock({ list, chapters: PLAN, defTopic: PLAN[0], room: 4 })
  assert.deepEqual(r.paper.map(x => x.question), ['Q1', 'Q2', 'Q3', 'Q4'])
  assert.deepEqual(r.extra.map(x => x.question), ['Q5', 'Q6'])
})

test('a full section sends everything to the practice bank', () => {
  const r = routePreMock({ list: [q(1, PLAN[0])], chapters: PLAN, defTopic: PLAN[0], room: 0 })
  assert.equal(r.paper.length, 0); assert.equal(r.extra.length, 1)
})

test('no plan for this test: nothing is refused, the topic is kept as typed', () => {
  const r = routePreMock({ list: [q(1, 'Anything')], chapters: [], room: 25 })
  assert.equal(r.paper[0].topic, 'Anything')
})

import { offPlan, planState } from '../src/lib/missionSainikPlanRule.js'

test('planState: one chapter is ok, none is not planned, several is a problem', () => {
  assert.equal(planState(PLAN), 'ok'); assert.equal(planState([]), 'none'); assert.equal(planState(['A', 'B']), 'multi')
})

test('offPlan lists untagged and other-chapter questions, and nothing when there is no plan', () => {
  const list = [q(1, PLAN[0]), q(2, 'Fractions'), q(3, ''), q(4, '  natural numbers, prime and composite numbers, roman numerals')]
  assert.deepEqual(offPlan(list, PLAN).map(x => x.question), ['Q2', 'Q3'])
  assert.deepEqual(offPlan(list, []), [])
})

test('figure chapters match however they are written, and the plan spelling is kept', () => {
  const COMPOSITE = ['Pattern Completion and Geometrical figure completion']
  assert.equal(matchChapter(COMPOSITE, 'Pattern Completion'), COMPOSITE[0])
  assert.equal(matchChapter(COMPOSITE, 'Geometrical Figure Completion'), COMPOSITE[0])
  assert.equal(matchChapter(COMPOSITE, 'Mirror Image'), null)
  assert.equal(matchChapter(['Odd Man Out'], 'Odd Figure Out'), 'Odd Man Out')
  assert.equal(matchChapter(['Series Completion'], 'Figure Series Completion'), 'Series Completion')
  assert.equal(matchChapter(['Embedded Figure'], 'Embedded Figures'), 'Embedded Figure')
  assert.equal(matchChapter(['Figure Series'], 'Series Completion'), null)   // a different chapter stays different
  assert.equal(matchChapter(['Natural Numbers, Prime and Composite Numbers, Roman Numerals'], 'Roman Numerals'), 'Natural Numbers, Prime and Composite Numbers, Roman Numerals')
  assert.equal(matchChapter(['Natural Numbers, Prime and Composite Numbers, Roman Numerals'], 'Fractions'), null)
  const r = routePreMock({ list: [{ question: 'q', topic: 'Pattern Completion' }], chapters: COMPOSITE, defTopic: '', room: 25 })
  assert.equal(r.paper[0].topic, COMPOSITE[0])
})

test('a sub-topic of a planned chapter matches it (Relative Pronoun → Pronouns)', () => {
  const plan = ['Pronouns']
  for (const t of ['Relative Pronoun', 'Personal Pronoun', 'Interrogative pronoun', 'Distributive Pronoun', 'pronouns', 'Indefinite Pronouns'])
    assert.equal(matchChapter(plan, t), 'Pronouns', t)
  assert.equal(matchChapter(plan, 'Adjectives'), null)
  assert.equal(matchChapter(['Tenses'], 'Present Perfect Tense'), 'Tenses')
  assert.equal(matchChapter(['Number System'], 'Number'), null)          // every word of the chapter must be there
  assert.equal(matchChapter(['Nouns and Pronouns'], 'Relative Pronoun'), 'Nouns and Pronouns')
  const r = routePreMock({ list: [{ question: 'x', topic: 'Relative Pronoun' }], chapters: plan, room: 25 })
  assert.equal(r.error, undefined); assert.equal(r.paper[0].topic, 'Pronouns')
})

test('sub-topics that do not name their chapter still match it', async () => {
  const { matchChapter, routePreMock } = await import('../src/lib/missionSainikPlanRule.js')
  assert.equal(matchChapter(['Adjectives'], 'Comparison of Degrees'), 'Adjectives')
  assert.equal(matchChapter(['Adjectives'], 'Degrees of Comparison'), 'Adjectives')
  assert.equal(matchChapter(['Tense Forms'], 'Present Perfect Tense'), 'Tense Forms')
  assert.equal(matchChapter(['Kinds of Nouns'], 'Collective Nouns'), 'Kinds of Nouns')
  assert.equal(matchChapter(['Adjectives'], 'Tense Forms'), null)
  assert.equal(matchChapter(['Adjectives'], 'Collective Nouns'), null)
  const r = routePreMock({ list: [{ topic: 'Comparison of Degrees' }], chapters: ['Adjectives'], room: Infinity })
  assert.equal(r.paper[0].topic, 'Adjectives')
})
