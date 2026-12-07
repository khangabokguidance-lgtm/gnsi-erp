import test from 'node:test'
import assert from 'node:assert/strict'
import { vennPresetFromText as P, fromArt, fromWords } from '../src/lib/vennText.js'
import { VENN_PRESETS } from '../src/lib/vennSvg.js'

test('the four Q26 options from the question bank', () => {
  assert.equal(P('( ( ( O ) ) ) (Three concentric circles)'), 'nest3')
  assert.equal(P('( O ) ( ( O ) ) (One circle inside another, and one separate)'), 'in_sep')
  assert.equal(P('( O ) ( O ) ( O ) (Three separate circles)'), 'sep3')
  assert.equal(P('( ( O ) ( O ) ) (Two separate circles inside one large circle)'), 'two_in_one')
})

test('text-art alone is read by bracket structure', () => {
  assert.equal(fromArt('( ( ( O ) ) )'), 'nest3')
  assert.equal(fromArt('(O)(O)(O)'), 'sep3')
  assert.equal(fromArt('((O)(O))'), 'two_in_one')
  assert.equal(fromArt('(O)((O))'), 'in_sep')
  assert.equal(fromArt('( ( O ) )'), 'in2')
  assert.equal(fromArt('( O ) ( O )'), 'sep2')
  assert.equal(fromArt('( ( ( O ) ) '), null)          // unbalanced
  assert.equal(fromArt('Delhi (capital)'), null)       // ordinary words
})

test('words can say what art cannot', () => {
  assert.equal(P('Three overlapping circles'), 'ov3')
  assert.equal(P('Two overlapping circles'), 'ov2')
  assert.equal(P('Two overlapping circles inside one large circle'), 'ov_in')
  assert.equal(P('Two overlapping circles and one separate circle'), 'ov2_sep')
  assert.equal(P('Three circles in a row, the ends apart'), 'chain3')
  assert.equal(P('One circle inside another, the other overlapping it'), 'in_ov')
  assert.equal(P('Two separate circles'), 'sep2')
  assert.equal(P('One circle inside another'), 'in2')
})

test('ordinary options are left alone and every id returned is a real preset', () => {
  for (const t of ['', null, '42', 'Delhi', 'Both A and B', '(a) 3 (b) 4', 'None of these'])
    assert.equal(P(t), null, String(t))
  const ids = new Set(VENN_PRESETS.map(p => p.id))
  for (const t of ['( ( ( O ) ) )', 'Three overlapping circles', 'Two overlapping circles inside one large circle', 'Three circles in a row'])
    assert.ok(ids.has(P(t)), t)
})
