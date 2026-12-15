import { test } from 'node:test'
import assert from 'node:assert/strict'
import { UPLOAD_TYPES, PASSAGE_CARDS, TEMPLATES, startCards, setPassage, pickedType } from '../src/lib/uploadTypes.js'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'

let n = 0
const blank = () => ({ id: 'c' + (++n), question: '', a: '', b: '', c: '', d: '', exp: '', topic: '', passage: '', image: '', type: 'normal' })

test('picking Passage opens one group of question cards in place of the blank card', () => {
  const cards = startCards([blank()], 'passage', blank)
  assert.equal(cards.length, PASSAGE_CARDS)
  assert.ok(cards.every(c => c.type === 'passage' && c.group === cards[0].group))
})

test('typing the passage once fills its group only', () => {
  const one = startCards([], 'passage', blank)
  const first = startCards(setPassage(one, one[0].id, 'First'), 'passage', blank)
  assert.equal(first.length, PASSAGE_CARDS * 2)
  const typed = setPassage(first, first[PASSAGE_CARDS].id, 'Second')
  assert.deepEqual(typed.map(c => c.passage), [...Array(PASSAGE_CARDS).fill('First'), ...Array(PASSAGE_CARDS).fill('Second')])
})

test('work already typed is never thrown away', () => {
  const written = { ...blank(), question: 'Q' }, onlyPassage = { ...blank(), type: 'passage', passage: 'Text' }
  const cards = startCards([written, onlyPassage, blank()], 'venn', blank)
  assert.deepEqual(cards.map(c => c.type), ['normal', 'passage', 'venn'])
})

test('every card type on offer opens a card the form understands', () => {
  for (const t of UPLOAD_TYPES.filter(t => t.key !== 'paste')) {
    const type = startCards([], t.key, blank)[0].type
    assert.ok(['normal', 'figure', 'nonverbal', 'venn', 'passage'].includes(type), t.key)
  }
})

test('an untouched layout gives way to the next pick; an edited one stays', () => {
  const match = startCards([blank()], 'match', blank)
  assert.deepEqual(startCards(match, 'assertion', blank).map(c => c.question), [TEMPLATES.assertion.question])
  assert.equal(startCards([{ ...match[0], question: 'Mine' }], 'blank', blank).length, 2)
})

test('the match and assertion layouts keep their lines when read back', () => {
  for (const key of ['match', 'assertion']) {
    const t = TEMPLATES[key]
    const r = parseQuestions(`Q1. ${t.question.split('\n').map(x => x.trim()).join('\n')}\nA) ${t.a}\nB) ${t.b}\nC) ${t.c}\nD) ${t.d}\nAns: A`)
    assert.equal(r.questions.length, 1, key)
    assert.equal(r.questions[0].question.split('\n').length, t.question.split('\n').length, key)
  }
})

test('the picked type stays lit even when it opens a normal or figure card', () => {
  for (const t of UPLOAD_TYPES.filter(t => t.key !== 'paste')) assert.equal(pickedType('cards', startCards([blank()], t.key, blank)), t.key, t.key)
  assert.equal(pickedType('paste', []), 'paste')
  assert.equal(pickedType('one', [blank()]), null)
  assert.equal(pickedType('cards', [blank()]), 'normal')   // a card from before (no pick) still lights its own type
})
