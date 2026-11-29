import test from 'node:test'
import assert from 'node:assert/strict'
import { mathToHtml, mathPlain, setMathStacked, withPicture, pictureOf, hasPicture, withoutPicture } from '../src/lib/mathText.js'

test('fractions are stacked', () => {
  assert.match(mathToHtml('\\frac{3}{4}'), /<span class="fr"><span>3<\/span><span>4<\/span><\/span>/)
  assert.match(mathToHtml('2\\frac{1}{3} + 1'), /2<span class="fr"><span>1<\/span><span>3<\/span><\/span> \+ 1/)
})

test('fractions fall back to sup/sub for Word', () => {
  setMathStacked(false)
  try { assert.equal(mathToHtml('\\frac{1}{2}'), '<sup>1</sup>⁄<sub>2</sub>') } finally { setMathStacked(true) }
})

test('powers, subscripts and roots', () => {
  assert.equal(mathToHtml('x^2'), 'x<sup>2</sup>')
  assert.equal(mathToHtml('10^{-3}'), '10<sup>-3</sup>')
  assert.equal(mathToHtml('H_2O'), 'H<sub>2</sub>O')
  assert.match(mathToHtml('\\sqrt{16}'), /√<span class="rt">16<\/span>/)
})

test('symbols', () => {
  assert.equal(mathToHtml('3 \\times 4 \\div 2'), '3 × 4 ÷ 2')
  assert.equal(mathToHtml('90\\deg'), '90°')
})

test('blanks, ordinary slashes and unknown commands are untouched', () => {
  assert.equal(mathToHtml('Fill in the ____ here'), 'Fill in the ____ here')
  assert.equal(mathToHtml('3/4 and/or 1/2'), '3/4 and/or 1/2')
  assert.equal(mathToHtml('\\unknown'), '\\unknown')
})

test('HTML in the text is escaped', () => {
  assert.equal(mathToHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;')
  assert.ok(!mathToHtml('\\frac{<b>}{2}').includes('<b>'))
})

test('picture tokens become images only for safe data URLs', () => {
  const u = 'data:image/jpeg;base64,AAAA'
  assert.equal(mathToHtml(withPicture('', u)), `<img class="oi" src="${u}" alt="">`)
  assert.ok(!mathToHtml('[[img:javascript:alert(1)]]').includes('<img'))
  assert.ok(!mathToHtml('[[img:data:text/html;base64,AAAA]]').includes('<img'))
})

test('picture helpers', () => {
  const u = 'data:image/png;base64,QUJD'
  const t = withPicture('caption', u)
  assert.ok(hasPicture(t)); assert.equal(pictureOf(t), u); assert.equal(withoutPicture(t), 'caption')
  assert.ok(!hasPicture('plain'))
})

test('plain length ignores markup and pictures', () => {
  assert.equal(mathPlain('\\frac{3}{4}'), '3/4')
  assert.equal(mathPlain('[[img:data:image/jpeg;base64,AAAA]]'), 'IMG')
})

test('advanced: nested fractions, powers and roots hold each other', () => {
  assert.match(mathToHtml('x^{\\frac{1}{2}}'), /^x<sup><span class="fr"><span>1<\/span><span>2<\/span><\/span><\/sup>$/)
  assert.match(mathToHtml('\\frac{x^{2}+1}{\\sqrt{x}}'), /<span class="fr"><span>x<sup>2<\/sup>\+1<\/span><span>√<span class="rt">x<\/span><\/span><\/span>/)
  assert.match(mathToHtml('\\frac{1}{1+\\frac{1}{x}}'), /<span class="fr"><span>1<\/span><span>1\+<span class="fr"><span>1<\/span><span>x<\/span><\/span><\/span><\/span>/)
  assert.match(mathToHtml('\\sqrt{b^{2}-4ac}'), /√<span class="rt">b<sup>2<\/sup>-4ac<\/span>/)
})

test('advanced: nth root, bars, vectors, text and sets', () => {
  assert.match(mathToHtml('\\sqrt[3]{27}'), /<sup class="ix">3<\/sup>√<span class="rt">27<\/span>/)
  assert.equal(mathToHtml('0.\\overline{3}'), '0.<span class="ov">3</span>')
  assert.equal(mathToHtml('\\vec{AB}'), '<span class="vc">AB</span>')
  assert.equal(mathToHtml('\\text{Speed} = \\frac{d}{t}').startsWith('Speed = '), true)
  assert.equal(mathToHtml('x \\in \\mathbb{R}'), 'x ∈ ℝ')
  assert.equal(mathToHtml('A \\cup B \\cap C \\subset D'), 'A ∪ B ∩ C ⊂ D')
  assert.equal(mathToHtml('\\alpha + \\beta = 90\\deg'), 'α + β = 90°')
  assert.equal(mathToHtml('\\sum_{i=1}^{n} i'), '∑<sub>i=1</sub><sup>n</sup> i')
})

test('advanced: still safe and forgiving', () => {
  assert.ok(!mathToHtml('\\frac{<img src=x onerror=alert(1)>}{2}').includes('<img'))
  assert.ok(!mathToHtml('\\text{<script>}').includes('<script'))
  assert.equal(mathToHtml('\\frac{1}{'), '\\frac{1}{')          // unfinished: left as typed
  assert.equal(mathToHtml('\\foo{1}'), '\\foo{1}')
  assert.equal(mathToHtml('x^2 and y_1'), 'x<sup>2</sup> and y<sub>1</sub>')
})

test('advanced: plain and Word forms', () => {
  assert.equal(mathPlain('\\frac{x^{2}}{3}'), 'x2/3')
  setMathStacked(false)
  try { assert.equal(mathToHtml('\\sqrt[3]{8}'), '<sup>3</sup>√(8)'); assert.equal(mathToHtml('\\overline{AB}'), 'AB̅') } finally { setMathStacked(true) }
})

test('escaped characters print as themselves', () => {
  assert.equal(mathToHtml('\\{1, 2\\} and 5\\%'), '{1, 2} and 5%')
  assert.equal(mathToHtml('50\\% of x_1'), '50% of x<sub>1</sub>')
})

test('bold, italic and underline words', () => {
  assert.equal(mathToHtml('a \\textbf{bold} and \\textit{italic} word'), 'a <b>bold</b> and <i>italic</i> word')
  assert.equal(mathToHtml('\\textbf{x^{2}}'), '<b>x<sup>2</sup></b>')
  assert.equal(mathToHtml('\\underline{this}'), '<span class="ul">this</span>')
  assert.equal(mathPlain('\\textbf{bold} \\textit{it}'), 'bold it')
  setMathStacked(false)
  try { assert.equal(mathToHtml('\\underline{this}'), '<u>this</u>'); assert.equal(mathToHtml('\\textbf{b}'), '<b>b</b>') } finally { setMathStacked(true) }
  assert.equal(mathToHtml('\\textbf{<script>}'), '<b>&lt;script&gt;</b>')
})
