import test from 'node:test'
import assert from 'node:assert/strict'
import { buildItems, previewStats, filterItems, answerKeyLine, nextProblem, plainText } from '../src/lib/previewTools.js'

const card = (o = {}) => ({ question: 'What is 2+2?', a: '3', b: '4', c: '5', d: '6', ans: 'B', exp: '', topic: '', level: '', passage: '', image: '', ...o })
const miss = c => (c.ans ? [] : ['correct answer'])
const items = buildItems([card(), card({ question: 'Capital?', ans: '', level: 'Easy' }), card({ question: ' what is 2+2 ' }), card({ question: 'Fig?', image: 'data:x', exp: 'because' })], 5, miss)

test('items are numbered from the start number and in-file copies point at the first', () => {
  assert.deepEqual(items.map(x => x.n), [5, 6, 7, 8]); assert.deepEqual(items.map(x => x.dup), [0, 0, 5, 0])
})
test('stats count answers, figures, problems, duplicates, levels and explanations', () => {
  const s = previewStats(items)
  assert.equal(s.total, 4); assert.equal(s.answered, 3); assert.equal(s.noAnswer, 1); assert.equal(s.figures, 1); assert.equal(s.problems, 1); assert.equal(s.dups, 1); assert.equal(s.levels.Easy, 1); assert.equal(s.withExp, 1)
})
test('filters by mode and searches the text', () => {
  assert.deepEqual(filterItems(items, { mode: 'problems' }).map(x => x.n), [6]); assert.deepEqual(filterItems(items, { mode: 'noans' }).map(x => x.n), [6])
  assert.deepEqual(filterItems(items, { mode: 'fig' }).map(x => x.n), [8]); assert.deepEqual(filterItems(items, { mode: 'dup' }).map(x => x.n), [7])
  assert.deepEqual(filterItems(items, { q: 'capital' }).map(x => x.n), [6]); assert.equal(filterItems(items, {}).length, 4)
})
test('answer key line, next problem (wraps round) and plain text', () => {
  assert.equal(answerKeyLine(items), '5-B  6-?  7-B  8-B')
  assert.equal(nextProblem(items, 0).n, 6); assert.equal(nextProblem(items, 6).n, 7); assert.equal(nextProblem(items, 7).n, 6)
  assert.equal(nextProblem(buildItems([card()], 1, miss), 0), null)
  assert.equal(plainText([items[3]]), '8. Fig?\n(A) 3\n(B) 4\n(C) 5\n(D) 6\nAnswer: B\nExplanation: because')
  assert.ok(!plainText([items[3]], { showAns: false }).includes('Answer'))
})
