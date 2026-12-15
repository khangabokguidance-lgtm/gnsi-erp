import test from 'node:test'
import assert from 'node:assert/strict'
import { CHAPTERS, makeOne, makeSet } from '../src/lib/reasoning/index.js'
import { keyOf, contains, mirror, unfold } from '../src/lib/reasoning/figures.js'
import { follows } from '../src/lib/reasoning/verbal.js'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'

const SEEDS = [...Array(150)].map((_, i) => i * 101 + 3)

test('all 29 chapters make questions with four different options and one key', () => {
  assert.equal(CHAPTERS.length, 29)
  for (const c of CHAPTERS) for (const seed of SEEDS) {
    const x = makeOne(c.id, seed)
    assert.ok(x, `${c.id} ${seed}`)
    assert.ok(x.question && x.explanation && x.answer >= 0 && x.answer < 4, c.id)
    const opts = x.optionFigures ? x.optionFigures.map(f => f.svg) : x.options
    assert.equal(new Set(opts).size, 4, `${c.id} ${seed}`)
    if (x.optionShapes) assert.equal(new Set(x.optionShapes.map(keyOf)).size, 4, `${c.id} ${seed}`)
    assert.doesNotMatch(x.question + opts.join(), /undefined|NaN/, `${c.id} ${seed}`)
  }
})

test('the text of every question survives the ERP question reader', () => {
  for (const c of CHAPTERS) for (const seed of SEEDS.slice(0, 40)) {
    const x = makeOne(c.id, seed), o = x.optionFigures ? ['p', 'q', 'r', 's'] : x.options
    const read = parseQuestions(`Q1. ${x.question}\nA) ${o[0]}\nB) ${o[1]}\nC) ${o[2]}\nD) ${o[3]}\nAns: ${'ABCD'[x.answer]}\nExplanation: ${x.explanation}`).questions
    assert.equal(read.length, 1, `${c.id} ${x.question}`)
    assert.deepEqual([read[0].option_a, read[0].option_b, read[0].option_c, read[0].option_d], o, `${c.id} ${x.question}`)
    assert.equal(read[0].answer, 'ABCD'[x.answer], c.id)
    assert.equal(read[0].question.replace(/\s+/g, ' '), x.question.replace(/\s+/g, ' '), c.id)
  }
})

test('picture keys are checked independently', () => {
  for (const seed of SEEDS) {
    const e = makeOne('embedded', seed)
    const part = e.optionShapes[e.answer].slice(0, 5)
    assert.deepEqual(e.optionShapes.map(s => contains(s, part)).filter(Boolean).length, 1)
    const s = makeOne('figureClass', seed)
    assert.equal(s.optionShapes.length, 4)
  }
  const hole = [{ t: 'c', pts: [[20, 20]], rad: 5, fill: true }]
  assert.equal(keyOf(unfold(hole, 1)), keyOf([...hole, ...mirror(hole)]))
  assert.equal(unfold(hole, 2).length, 4)
})

test('syllogism logic', () => {
  assert.equal(follows([['all', 0, 1], ['all', 1, 2]], ['all', 0, 2]), true)
  assert.equal(follows([['all', 0, 1], ['no', 1, 2]], ['no', 0, 2]), true)
  assert.equal(follows([['some', 0, 1], ['some', 1, 2]], ['some', 0, 2]), false)
})

test('a set has no repeats', () => {
  const set = makeSet('coding', 10, 5)
  assert.equal(set.length, 10)
  assert.equal(new Set(set.map(x => x.question + x.options[x.answer])).size, 10)
  assert.ok(makeSet('assertion', 40, 1).length <= 12)
})
