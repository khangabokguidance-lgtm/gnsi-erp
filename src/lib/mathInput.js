// mathInput.js — helpers of the Equation editor (pure, unit-tested): type maths the way you would on a calculator and turn it into the
// markup the paper understands, plus the ready-made templates. ▢ marks a place still to be filled in.
export const HOLE = '▢'
export const hasHole = t => String(t || '').includes(HOLE)
export const nextHole = (text, from = 0) => { const i = String(text || '').indexOf(HOLE, from); return i >= 0 ? i : String(text || '').indexOf(HOLE) }   // wraps round to the first one

const GREEK = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'theta', 'lambda', 'mu', 'sigma', 'phi', 'omega', 'rho', 'tau', 'pi']
// a balanced (...) starting at i → [inner, nextIndex] or null
const paren = (s, i) => { if (s[i] !== '(') return null; let d = 0; for (let j = i; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')' && --d === 0) return [s.slice(i + 1, j), j + 1] } return null }

// "(a+b)/(c-d)", "sqrt(x+1)", "x^(n+1)", "3 1/4", "a>=b", "90deg", "pi r^2" → \frac{a+b}{c-d}, \sqrt{x+1}, x^{n+1}, 3\frac{1}{4}, a \ge b, 90\deg, \pi r^2
export function asciiToMath(src) {
  let s = String(src ?? '')
  const conv = t => asciiToMath(t)
  // functions with a bracketed argument
  s = s.replace(/(^|[^A-Za-z\\])(sqrt|cbrt)\(/g, (m, pre, fn) => pre + '\u0001' + fn + '(')
  let out = '', i = 0
  while (i < s.length) {
    if (s[i] === '\u0001') {
      const fn = /^(sqrt|cbrt)/.exec(s.slice(i + 1))[1], p = paren(s, i + 1 + fn.length)
      if (p) { out += (fn === 'cbrt' ? '\\sqrt[3]{' : '\\sqrt{') + conv(p[0]) + '}'; i = p[1]; continue }
      i++; continue
    }
    out += s[i]; i++
  }
  s = out
  // powers and subscripts with brackets: x^(n+1) → x^{n+1}, a_(ij) → a_{ij}; also negative / multi-digit exponents: 10^-3 → 10^{-3}
  s = s.replace(/([\^_])\(([^()]*)\)/g, '$1{$2}').replace(/\^(-?\d{2,}|-\d)/g, '^{$1}')
  // mixed numbers and fractions: operands are numbers, words or bracketed groups
  const operand = '(?:\\d+(?:\\.\\d+)?|[A-Za-z]+|\\([^()]*\\))'
  s = s.replace(new RegExp(`(^|[^\\w\\\\.])(\\d+)\\s+(\\d+)\\s*/\\s*(\\d+)(?![\\w/])`, 'g'), '$1$2\\frac{$3}{$4}')
  const frac = new RegExp(`(${operand})\\s*/\\s*(${operand})`, 'g')
  for (let k = 0; k < 3; k++) s = s.replace(frac, (m, a, b) => `\\frac{${a.replace(/^\(([^()]*)\)$/, '$1')}}{${b.replace(/^\(([^()]*)\)$/, '$1')}}`)
  // relations, signs and words
  s = s.replace(/>=/g, ' \\ge ').replace(/<=/g, ' \\le ').replace(/!=|<>/g, ' \\ne ').replace(/\+-/g, '\\pm ').replace(/->/g, ' \\rightarrow ').replace(/=>/g, ' \\Rightarrow ')
  s = s.replace(/(\d|\)|[A-Za-z])\s*\*\s*(?=[\dA-Za-z(])/g, '$1 \\times ').replace(/(\d)\s*deg(?:rees?)?\b/gi, '$1\\deg ').replace(/\binfinity\b|\binf\b/gi, '\\infty ')
  for (const g of GREEK) s = s.replace(new RegExp(`(^|[^A-Za-z\\\\])${g}(?![A-Za-z])`, 'g'), `$1\\${g} `)
  return s.replace(/[ \t]{2,}/g, ' ').replace(/ \\frac/g, '\\frac').replace(/\s+$/, '').replace(/^\s+/, '')
}

// Ready-made pieces. [label shown on the button, text inserted, tip]
export const TEMPLATES = [
  ['Basic', [
    ['a⁄b', '\\frac{▢}{▢}', 'Fraction'], ['1 ¼', '▢\\frac{▢}{▢}', 'Mixed number'], ['xⁿ', '▢^{▢}', 'Power'], ['x²', '▢^{2}', 'Square'], ['x³', '▢^{3}', 'Cube'], ['x₁', '▢_{▢}', 'Subscript'],
    ['√', '\\sqrt{▢}', 'Square root'], ['∛', '\\sqrt[3]{▢}', 'Cube root'], ['ⁿ√', '\\sqrt[▢]{▢}', 'nth root'], ['x̅', '\\overline{▢}', 'Bar (recurring decimal, line segment)'], ['|x|', '|▢|', 'Modulus'], ['%', '\\%', 'Percent'],
  ]],
  ['Algebra', [
    ['(a+b)²', '(a + b)^{2} = a^{2} + 2ab + b^{2}', '(a + b) squared'], ['(a−b)²', '(a - b)^{2} = a^{2} - 2ab + b^{2}', '(a − b) squared'], ['a²−b²', 'a^{2} - b^{2} = (a + b)(a - b)', 'Difference of squares'],
    ['Quadratic', 'x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}', 'Quadratic formula'], ['∑', '\\sum_{i=1}^{n} ▢', 'Sum'], ['a : b', '▢ : ▢', 'Ratio'], ['log', '\\log_{▢} ▢', 'Logarithm'], ['0.3̅', '0.\\overline{3}', 'Recurring decimal'],
  ]],
  ['Geometry', [
    ['∠', '\\angle ▢', 'Angle'], ['90°', '90\\deg', 'Right angle'], ['△', '\\triangle ▢', 'Triangle'], ['⊥', '▢ \\perp ▢', 'Perpendicular'], ['∥', '▢ \\parallel ▢', 'Parallel'], ['≅', '▢ \\cong ▢', 'Congruent'], ['∼', '▢ \\sim ▢', 'Similar'],
    ['AB̅', '\\overline{AB}', 'Line segment'], ['AB⃗', '\\vec{AB}', 'Vector'], ['πr²', '\\pi r^{2}', 'Area of a circle'], ['2πr', '2\\pi r', 'Circumference'], ['a²+b²=c²', 'a^{2} + b^{2} = c^{2}', 'Pythagoras'],
  ]],
  ['Sets', [
    ['∈', '\\in', 'Belongs to'], ['∉', '\\notin', 'Does not belong'], ['⊂', '\\subset', 'Subset'], ['⊆', '\\subseteq', 'Subset or equal'], ['∪', '\\cup', 'Union'], ['∩', '\\cap', 'Intersection'], ['∅', '\\emptyset', 'Empty set'],
    ['ℕ', '\\mathbb{N}', 'Natural numbers'], ['ℤ', '\\mathbb{Z}', 'Integers'], ['ℚ', '\\mathbb{Q}', 'Rational numbers'], ['ℝ', '\\mathbb{R}', 'Real numbers'], ['{ }', '\\{▢\\}', 'Set brackets'],
  ]],
  ['Symbols', [
    ['×', '\\times', 'Multiply'], ['÷', '\\div', 'Divide'], ['±', '\\pm', 'Plus or minus'], ['≤', '\\le', 'Less or equal'], ['≥', '\\ge', 'Greater or equal'], ['≠', '\\ne', 'Not equal'], ['≈', '\\approx', 'Approximately'], ['∞', '\\infty', 'Infinity'],
    ['·', '\\cdot', 'Dot'], ['…', '\\dots', 'Dots'], ['∴', '\\therefore', 'Therefore'], ['∵', '\\because', 'Because'], ['→', '\\rightarrow', 'Arrow'], ['⇒', '\\Rightarrow', 'Implies'], ['°', '\\deg', 'Degree'], ['₹', '\\rupee', 'Rupee'],
  ]],
  ['Greek', ['α', 'β', 'γ', 'δ', 'θ', 'λ', 'μ', 'π', 'σ', 'φ', 'ω', 'Δ', 'Σ', 'Ω'].map(g => [g, ({ α: '\\alpha', β: '\\beta', γ: '\\gamma', δ: '\\delta', θ: '\\theta', λ: '\\lambda', μ: '\\mu', π: '\\pi', σ: '\\sigma', φ: '\\phi', ω: '\\omega', Δ: '\\Delta', Σ: '\\Sigma', Ω: '\\Omega' })[g], g])],
  ['Formulas', [
    ['Simple interest', 'SI = \\frac{P \\times R \\times T}{100}', 'Simple interest'], ['Compound interest', 'A = P(1 + \\frac{R}{100})^{n}', 'Compound interest'], ['Speed', '\\text{Speed} = \\frac{\\text{Distance}}{\\text{Time}}', 'Speed'],
    ['Average', '\\text{Average} = \\frac{\\text{Sum of observations}}{\\text{Number of observations}}', 'Average'], ['Profit %', '\\text{Profit \\%} = \\frac{\\text{Profit}}{\\text{C.P.}} \\times 100', 'Profit percent'], ['Area of triangle', '\\frac{1}{2} \\times b \\times h', 'Area of a triangle'],
    ['Volume of cylinder', '\\pi r^{2} h', 'Volume of a cylinder'], ['Area of trapezium', '\\frac{1}{2}(a + b) \\times h', 'Area of a trapezium'],
  ]],
]
