import test from 'node:test'
import assert from 'node:assert/strict'
import { solveFractionQuestion as S } from '../src/lib/fractionSolver.js'

const ans = (q, o) => S(q, o)?.answer ?? null
const F = (n, d) => `\\frac{${n}}{${d}}`

test('decimal sums (docx Q1–Q5, Q23–Q28)', () => {
  assert.equal(ans(`The simplification of $1 + ${F(1, 10)} + ${F(1, 100)} + ${F(1, 1000)} + ${F(1, 10000)}$ in the decimal form is`, ['0.1111', '1.111', '1.1111', '1.0111']), 'C')
  assert.equal(ans(`What is the decimal representation of ${F(9, 10)} + ${F(4, 1000)} + ${F(6, 10000)}?`, ['0.946', '0.90406', '0.9046', '9.046']), 'C')
  assert.equal(ans(`$5 - ${F(16, 10)} - ${F(27, 100)} - ${F(146, 1000)} = ?$`, ['2.984', '2.894', '3.984', '2.948']), 'A')
  assert.equal(ans(`$${F(4, 10)} - ${F(6, 100)} + ${F(8, 1000)} = ?$`, ['0.348', '0.384', '0.438', '0.483']), 'A')
})
test('fraction sums with LCM, mixed numbers', () => {
  const s = S(`${F(3, 4)} - ${F(2, 5)} + ${F(5, 8)} = ?`, [F(39, 40), F(31, 40), F(41, 40), F(33, 40)])
  assert.equal(s.answer, 'A'); assert.match(s.explanation, /LCM of the denominators 4, 5, 8 = 40/)
  assert.equal(ans(`3\\frac{1}{2} + 4\\frac{1}{2} = ....`, ['9', '18', '2', '8']), 'D')
  assert.equal(ans(`2\\frac{1}{3} + 4\\frac{1}{2} = ....`, ['6\\frac{1}{5}', '6\\frac{2}{5}', '6\\frac{5}{6}', '6\\frac{1}{6}']), 'C')
  assert.equal(ans(`The difference between ${F(9, 10)} and ${F(7, 15)} is`, [F(2, 15), F(7, 20), F(11, 15), F(13, 30)]), 'D')
  assert.equal(ans(`7 + ${F(3, 4)} - ${F(13, 8)} - ${F(3, 5)} = ?`, ['5.525', '5.255', '5.552', '5.225']), 'A')
})
test('× ÷ and "of"', () => {
  assert.equal(ans(`On dividing 7 by 1\\frac{1}{35}, we get`, ['7', '35', '\\frac{245}{36}', '36']), 'C')
  assert.equal(ans(`7 ÷ 1\\frac{1}{35} = ?`, ['7', '35', '6\\frac{29}{36}', '36']), 'C')
  const s = S(`Find ${F(2, 3)} of 27`, ['18', '9', '12', '21']); assert.equal(s.answer, 'A')
  assert.equal(ans(`one-third of 52\\frac{1}{2} m is`, ['17\\frac{1}{2} m', '17 m', '18 m', '16 m']), 'A')
})
test('decimal ↔ fraction ↔ mixed', () => {
  assert.equal(ans(`Which is the decimal equivalent to $3\\frac{1}{4}$?`, ['3.14', '3.5', '3.25', '3.4']), 'C')
  assert.equal(ans(`Which of the following decimal equivalent to $4\\frac{7}{20}$?`, ['4.35', '4.07', '4.72', '4.53']), 'A')
  assert.equal(ans(`$${F(43, 1000)}$ Can be converted into decimals as :`, ['0.43', '0.043', '4.3', '0.0043']), 'B')
  assert.equal(ans(`Which of the simplest fractional form of 0.48?`, [F(12, 25), F(24, 50), F(48, 100), F(6, 25)]), 'A')
  assert.equal(ans(`When 0.54 is written in the simplest fractional form, the sum of the numerator and denominator is`, ['77', '154', '50', '27']), 'A')
  assert.equal(ans(`The mixed numeral for the fraction ${F(37, 8)} is`, ['4\\frac{5}{8}', '3\\frac{13}{8}', '4\\frac{1}{8}', '5\\frac{4}{8}']), 'A')
})
test('order, greatest, statements', () => {
  assert.equal(ans('Which of the following numbers are arranged in the ascending order?', [`${F(1, 3)}, ${F(1, 5)}, 0.15`, `0.15, ${F(1, 5)}, ${F(1, 3)}`, `0.15, ${F(1, 3)}, ${F(1, 5)}`, `${F(1, 5)}, ${F(1, 3)}, 0.15`]), 'B')
  assert.equal(ans('Which of the following numbers are arranged in the descending order?', [`${F(2, 3)}, ${F(1, 2)}, 0.33, 0.3`, `0.3, 0.33, ${F(2, 3)}, ${F(1, 2)}`, `0.3, 0.33, ${F(1, 2)}, ${F(2, 3)}`, `0.3, ${F(1, 2)}, 0.33, ${F(2, 3)}`]), 'A')
  assert.equal(ans('Which of the following fractions is the greatest?', [F(13, 15), F(13, 17), F(13, 19), F(13, 20)]), 'A')
  assert.equal(ans(`Which fraction is greater than ${F(1, 2)}?`, [F(1, 4), F(2, 7), F(3, 8), F(3, 4)]), null)  // "greater than" is not "greatest"
  assert.equal(ans('Which of the following statements is incorrect?', [`${F(2, 3)} > ${F(2, 5)}`, `${F(7, 5)} > ${F(9, 9)}`, `${F(10, 11)} = ${F(100, 110)}`, `${F(3, 8)} > ${F(7, 12)}`]), 'D')
})
test('reciprocal, lowest terms, proper, like, find x', () => {
  assert.equal(ans('Reciprocal of 3\\frac{1}{2} is', [F(7, 2), F(2, 7), '1\\frac{2}{3}', F(1, 3)]), 'B')
  assert.equal(ans('What is the sum of the reciprocals of 8 and 6?', ['6\\frac{1}{8}', F(7, 24), F(8, 49), F(6, 49)]), 'B')
  assert.equal(ans('Which of the following fractions is in its lowest terms?', [F(28, 79), F(31, 93), F(27, 156), F(57, 152)]), 'A')
  assert.equal(ans('Which of the following is an improper fraction?', [F(2, 3), F(16, 17), F(5, 4), F(19, 50)]), 'C')
  assert.equal(ans('Which of the following is a pair of like fractions?', [`${F(5, 7)}, ${F(7, 5)}`, `${F(2, 3)}, ${F(6, 9)}`, `${F(7, 9)}, ${F(7, 11)}`, `${F(13, 17)}, ${F(13, 17)}`]), 'D')
  assert.equal(ans(`If ${F(1, 3)} + ${F(1, 2)} + x = 4, then x = ?`, [F(5, 18), '3\\frac{1}{6}', F(18, 5), F(24, 11)]), 'B')
})
test('not a fraction question → null; explanation lines', () => {
  assert.equal(S('Who is the President of India?', ['A', 'B', 'C', 'D']), null)
  assert.equal(S('How many fractions lie between 0 and 1?', ['½', 'Infinite', '2', 'None']), null)
  const s = S(`${F(1, 3)} + ${F(1, 4)} = ?`, [F(7, 12), F(2, 7), F(1, 12), F(5, 12)])
  assert.deepEqual(s.explanation.split('\n'), ['LCM of the denominators 3, 4 = 12', `${F(1, 3)} + ${F(1, 4)} = ${F('4 + 3', 12)} = ${F(7, 12)}`, `∴ The answer is (A) ${F(7, 12)}`])
})
test('"of" before × ÷ (BODMAS), whole-number simplify', () => {
  const s = S('Simplify: 30-\\frac{1}{3} of 24+7.', ['15', '29', '22', '31'])
  assert.equal(s.answer, 'B'); assert.match(s.explanation, /\\frac\{1\}\{3\} of 24 = /)
  assert.equal(ans('Simplify: 48 ÷ 4 of 3', ['36', '4', '12', '16']), 'B')
  assert.equal(ans('Simplify: 18 - 6 × 2 + 4', ['28', '10', '16', '2']), 'B')
})
