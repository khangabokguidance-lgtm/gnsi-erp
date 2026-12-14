import test from 'node:test'
import assert from 'node:assert/strict'
import { isBmeiText, findBmeiLines, convertBmeiText, convertBmeiLine, bmeiRowFix } from '../src/lib/bmeiDetect.js'

test('BMEI04 keystrokes are spotted; English and Unicode are not', () => {
  assert.equal(isBmeiText('pesej Asigi mtuZ INn mHagisidgi AraNbdu krMbno?'), true)
  assert.equal(isBmeiText('msi maleM Asid IsiZd taUb nesneL parK AmHKni|'), true)
  assert.equal(isBmeiText('haTp'), true)
  assert.equal(isBmeiText('Which of the following is the largest number?'), false)
  assert.equal(isBmeiText('Find the value of CCCIV in Hindu-Arabic numerals.'), false)
  assert.equal(isBmeiText('ꯄꯦꯁꯦꯖ ꯑꯁꯤꯒꯤ ꯃꯇꯨꯡ'), false)
  assert.equal(isBmeiText('iPhone and McDonald are names'), false)
})

test('pasted question: labels stay, stem and options convert, the answer line is kept', () => {
  const src = "50. 'AkaIb AoIhNdnb yeZsiNb' haIbgi ArY pib pesejgi wahE Adu krino?\n(a) haTp\n(b) zaK-seNb\n(c) tab\n(d) yeZb\nAns: B\n51. What is 2 + 2?\nA) four\nB) five"
  const f = findBmeiLines(src)
  assert.deepEqual(f.lines, [0, 1, 2, 3, 4])
  const out = convertBmeiText(src).split('\n')
  assert.equal(out[1], '(a) ꯍꯥꯠꯄ')
  assert.equal(out[3], '(c) ꯇꯥꯕ')
  assert.match(out[0], /^50\. 'ꯑꯀꯥꯏꯕ/)
  assert.equal(out[5], 'Ans: B'); assert.equal(out[7], 'A) four')
})

test('inline options in one line keep their (a) (b) labels', () => {
  assert.equal(convertBmeiLine('(a) tr_Kn (b) tr_eNn'), '(a) ꯇ꯭ꯔꯛꯅ (b) ꯇ꯭ꯔꯦꯟꯅ')
})

test('a saved row: every BMEI04 field is fixed, English rows are left alone', () => {
  const p = bmeiRowFix({ question: 'tureL AmsuZ paTsiZd misiZn krMn cTlMbge:', option_a: 'hi ApiKpsiZd', option_b: 'AcOb jhajsiZd', option_c: 'bs siZd', option_d: 'sN garisiZd', answer: 'A' })
  assert.equal(p.option_c, 'ꯕꯁ ꯁꯤꯡꯗ'); assert.ok(p.question.startsWith('ꯇꯨꯔꯦꯜ')); assert.equal(Object.keys(p).length, 5)
  assert.equal(bmeiRowFix({ question: 'What is 3/4 of 20?', option_a: '15', option_b: '12', option_c: 'ten', option_d: '5' }), null)
  assert.equal(bmeiRowFix({ question: 'ꯃꯁꯤ ꯀꯔꯤꯅꯣ?', option_a: 'ꯍꯥꯠꯄ' }), null)
})
