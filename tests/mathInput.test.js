import test from 'node:test'
import assert from 'node:assert/strict'
import { asciiToMath, TEMPLATES, hasHole, nextHole, HOLE } from '../src/lib/mathInput.js'
import { mathToHtml } from '../src/lib/mathText.js'

test('typing like a calculator becomes markup', () => {
  assert.equal(asciiToMath('3/4'), '\\frac{3}{4}')
  assert.equal(asciiToMath('(a+b)/(c-d)'), '\\frac{a+b}{c-d}')
  assert.equal(asciiToMath('sqrt(x+1)'), '\\sqrt{x+1}')
  assert.equal(asciiToMath('sqrt(b^2-4ac)'), '\\sqrt{b^2-4ac}')
  assert.equal(asciiToMath('cbrt(27)'), '\\sqrt[3]{27}')
  assert.equal(asciiToMath('x^(n+1)'), 'x^{n+1}')
  assert.equal(asciiToMath('10^-3'), '10^{-3}')
  assert.equal(asciiToMath('2 1/3 + 1'), '2\\frac{1}{3} + 1')
})

test('signs, degrees and Greek words', () => {
  assert.equal(asciiToMath('a>=b'), 'a \\ge b')
  assert.equal(asciiToMath('x!=y'), 'x \\ne y')
  assert.equal(asciiToMath('+-3'), '\\pm 3')
  assert.equal(asciiToMath('2*3'), '2 \\times 3')
  assert.equal(asciiToMath('90deg'), '90\\deg')
  assert.equal(asciiToMath('pi r^2'), '\\pi r^2')
  assert.equal(asciiToMath('theta = 30'), '\\theta = 30')
  assert.equal(asciiToMath('alphabet'), 'alphabet')           // only whole words
  assert.equal(asciiToMath('a -> b'), 'a \\rightarrow b')
})

test('everything it makes typesets, with nothing left raw', () => {
  for (const t of ['(a+b)/(c-d)', 'sqrt(b^2-4ac)', 'x^(n+1)', '2 1/3', 'pi r^2', 'a>=b', 'cbrt(27)']) {
    const h = mathToHtml(asciiToMath(t)); assert.ok(!h.includes('\\') && !h.includes('{'), t + ' → ' + h)
  }
})

test('templates all typeset cleanly and placeholders can be found', () => {
  let n = 0
  for (const [, list] of TEMPLATES) for (const [, text] of list) { n++; const h = mathToHtml(text.split(HOLE).join('x')); assert.ok(!/\\[a-z]+/i.test(h), text + ' → ' + h) }
  assert.ok(n > 60)
  assert.equal(hasHole('\\frac{▢}{▢}'), true); assert.equal(hasHole('x'), false)
  assert.equal(nextHole('a▢b▢', 2), 3); assert.equal(nextHole('a▢b▢', 4), 1)   // wraps round
})
