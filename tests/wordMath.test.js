import test from 'node:test'
import assert from 'node:assert/strict'
import { ommlToMarkup } from '../src/lib/wordMath.js'

const r = t => `<m:r><m:rPr><m:sty m:val="bi"/></m:rPr><w:rPr><w:sz w:val="24"/></w:rPr><m:t xml:space="preserve">${t}</m:t></m:r>`
test('Word fraction stays a fraction (was "13 of 24")', () => {
  assert.equal(ommlToMarkup(`<m:oMath>${r('30-')}<m:f><m:fPr><m:ctrlPr/></m:fPr><m:num>${r('1')}</m:num><m:den>${r('3')}</m:den></m:f>${r(' of 24+7')}</m:oMath>`), '30-\\frac{1}{3} of 24+7')
})
test('mixed number, power, root, brackets, bar, linear fraction', () => {
  assert.equal(ommlToMarkup(`<m:oMath>${r('2')}<m:f><m:num>${r('1')}</m:num><m:den>${r('4')}</m:den></m:f></m:oMath>`), '2\\frac{1}{4}')
  assert.equal(ommlToMarkup(`<m:oMath><m:sSup><m:e>${r('x')}</m:e><m:sup>${r('2')}</m:sup></m:sSup></m:oMath>`), 'x^{2}')
  assert.equal(ommlToMarkup(`<m:oMath><m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${r('49')}</m:e></m:rad></m:oMath>`), '\\sqrt{49}')
  assert.equal(ommlToMarkup(`<m:oMath><m:rad><m:deg>${r('3')}</m:deg><m:e>${r('27')}</m:e></m:rad></m:oMath>`), '\\sqrt[3]{27}')
  assert.equal(ommlToMarkup(`<m:oMath><m:d><m:dPr><m:begChr m:val="["/><m:endChr m:val="]"/></m:dPr><m:e>${r('a+b')}</m:e></m:d></m:oMath>`), '[a+b]')
  assert.equal(ommlToMarkup(`<m:oMath><m:bar><m:e>${r('AB')}</m:e></m:bar></m:oMath>`), '\\overline{AB}')
  assert.equal(ommlToMarkup(`<m:oMath><m:f><m:fPr><m:type m:val="lin"/></m:fPr><m:num>${r('3')}</m:num><m:den>${r('4')}</m:den></m:f></m:oMath>`), '3/4')
  assert.equal(ommlToMarkup(`<m:oMath>${r('a &amp; b &lt; c')}</m:oMath>`), 'a & b < c')
})
