import test from 'node:test'
import assert from 'node:assert/strict'
import { groupItems, needsOcr, cleanOcr, summarise } from '../src/lib/textExtract.js'

const it = (str, x, y, width = str.length * 5) => ({ str, width, transform: [1, 0, 0, 1, x, y] })

test('items on one baseline join left to right; lines read top to bottom', () => {
  const items = [it('Cabinet,', 120, 700), it('11.', 40, 700), it('Which one', 40, 740), it('Minister.', 170, 700.5)]
  assert.equal(groupItems(items), 'Which one\n11. Cabinet, Minister.')
})

test('a gap gets a space; touching pieces and blank items do not', () => {
  assert.equal(groupItems([it('Ex', 10, 5, 10), it('ample', 20, 5, 25), it('  ', 50, 5), it('end', 90, 5)]), 'Example end')
  assert.equal(groupItems([]), '')
  assert.equal(groupItems(null), '')
})

test('picture pages are told apart from text pages', () => {
  assert.equal(needsOcr(''), true)
  assert.equal(needsOcr('Page 1 of 5'), true)
  assert.equal(needsOcr('Choose the Venn diagram that best represents the relationship.'), false)
})

test('AI replies lose code fences and lead-in lines', () => {
  assert.equal(cleanOcr('```text\n1. Q?\n(A) x\n```'), '1. Q?\n(A) x')
  assert.equal(cleanOcr("Here is the transcription:\n1. Q?"), '1. Q?')
  assert.equal(cleanOcr(null), '')
})

test('summary counts pictures read by AI and pages that stayed empty', () => {
  const r = summarise([{ n: 1, text: 'a', source: 'text' }, { n: 2, text: 'b', source: 'ocr' }, { n: 3, text: '', source: 'empty' }])
  assert.deepEqual([r.text, r.ocrPages, r.emptyPages], ['a\n\nb', 1, 1])
})
