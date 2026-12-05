import { test } from 'node:test'
import assert from 'node:assert/strict'
import { UPLOAD_TYPES, PASSAGE_CARDS, startCards, setPassage } from '../src/lib/uploadTypes.js'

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
    assert.equal(type, t.key === 'statement' ? 'normal' : t.key)
  }
})
