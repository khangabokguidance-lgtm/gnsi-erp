import test from 'node:test'
import assert from 'node:assert/strict'
import { splitPastedQuestion, countQuestionStarts, applyAnswerKey } from '../src/lib/questionPaste.js'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'

test('splits one pasted question into question, options and answer', () => {
  const f = splitPastedQuestion('Q5. What is 3/4 + 1/4?\nA) 1/2\nB) 1\nC) 3/4\nD) 2\nAns: B\nExp: same denominator')
  assert.equal(f.question, 'What is 3/4 + 1/4?')
  assert.deepEqual([f.a, f.b, f.c, f.d], ['1/2', '1', '3/4', '2'])
  assert.equal(f.ans, 'B')
  assert.equal(f.exp, 'same denominator')
})

test('works without a question number, lowercase and bracketed options, and no answer', () => {
  const f = splitPastedQuestion('Which is a prime?\n(a) 4\n(b) 6\n(c) 7\n(d) 9')
  assert.equal(f.question, 'Which is a prime?')
  assert.equal(f.c, '7')
  assert.equal(f.ans, '')
})

test('multi-line question text is kept together', () => {
  const f = splitPastedQuestion('1. The sum of two numbers\nis 10. Find one.\nA. 3\nB. 4\nC. 5\nD. 6')
  assert.equal(f.question, 'The sum of two numbers is 10. Find one.')
})

test('returns null for text that is not a question with options', () => {
  assert.equal(splitPastedQuestion('just a sentence\nand another'), null)
  assert.equal(splitPastedQuestion('hello'), null)
})

test('counts question starts but not Ans/Exp lines', () => {
  assert.equal(countQuestionStarts('Q1. a\nA) x\nAns: A\nQ2. b\nA) y'), 2)
  assert.equal(countQuestionStarts('1) one\n2) two\n3) three'), 3)
})

test('trailing answer key fills in missing answers', () => {
  const text = 'Q1. First?\nA) a\nB) b\nC) c\nD) d\nQ2. Second?\nA) a\nB) b\nC) c\nD) d\nAnswer key: 1-B 2-D'
  const r = parseQuestions(applyAnswerKey(text))
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.questions.map(q => q.answer), ['B', 'D'])
})

test('answer key does not override an answer already given', () => {
  const text = '1. First?\nA) a\nB) b\nC) c\nD) d\nAns: A\n2. Second?\nA) a\nB) b\nC) c\nD) d\nAnswers: 1.C 2.C'
  const r = parseQuestions(applyAnswerKey(text))
  assert.deepEqual(r.questions.map(q => q.answer), ['A', 'C'])
})

test('text without a key is returned unchanged', () => {
  const t = 'Q1. x\nA) a\nB) b\nC) c\nD) d\nAns: A'
  assert.equal(applyAnswerKey(t), t)
})

test('a question’s own “Answer: (C) 16 | Solution: …” line is not the start of an answer key', () => {
  const t = '1. Simplify: 8 + 8\n(A) 15\n(B) 17\n(C) 16\n(D) 18\nAnswer: (C) 16 | Solution: 8 + 8 = 16.\n2. Simplify: 2 + 2\n(A) 3\n(B) 4\n(C) 5\n(D) 6\nAnswer: (B) 4 | Solution: 2 + 2 = 4.'
  assert.equal(applyAnswerKey(t), t)
  const q = parseQuestions(applyAnswerKey(t)).questions
  assert.deepEqual(q.map(x => [x.answer, x.explanation]), [['C', '8 + 8 = 16.'], ['B', '2 + 2 = 4.']])
  assert.match(applyAnswerKey('1. Q?\nA) a\nB) b\nC) c\nD) d\n2. Q2?\nA) a\nB) b\nC) c\nD) d\nAnswer key: 1-B 2-C'), /Ans: B/)   // a real key still works
})

test('Match the following: lettered list rows stay in the question, not in the options', async () => {
  const { parseQuestions } = await import('../src/lib/missionSainikQuestions.js')
  const text = `81. Match List-I with List-II:
List-I List-II
A. First Indian in space 1. Vikram Sarabhai
B. First Nobel in Physics 2. Kalpana Chawla
C. Father of Indian space programme 3. Rakesh Sharma
D. First Indian woman in space 4. C.V. Raman
(a) A-3, B-4, C-1, D-2
(b) A-4, B-3, C-1, D-2
(c) A-3, B-1, C-4, D-2
(d) A-2, B-4, C-1, D-3
Ans: A`
  const { questions, errors } = parseQuestions(text)
  assert.deepEqual(errors, [])
  assert.match(questions[0].question, /A\. First Indian in space 1\. Vikram Sarabhai\nB\. First Nobel/)
  assert.equal(questions[0].option_a, 'A-3, B-4, C-1, D-2')
  const f = splitPastedQuestion(text.replace('81. ', ''))
  assert.match(f.question, /\nD\. First Indian woman in space/)
  assert.equal(f.d, 'A-2, B-4, C-1, D-3')
  // an ordinary question that merely says "match" keeps its real A–D options
  const o = parseQuestions(`1. Which pair is a correct match?\nA. Sun - Star\nB. Moon - Planet\nC. Earth - Star\nD. Mars - Star\nAns: A`)
  assert.equal(o.questions[0].option_a, 'Sun - Star')
})

test('Match the following: numbered rows then lettered rows — every row stays in the question (none lost to the options)', async () => {
  const { parseQuestions } = await import('../src/lib/missionSainikQuestions.js')
  const text = `86. Match the following dams with their respective records:
Column A – Dams Column B – Records
1. Bhakra Nagar
2. Hirakud
3. Tehri
4. Nagarjuna Sagar
A. Highest gravity dam
B. Longest dam
C. Highest dam
D. Largest masonry
(a) 1-B, 2-A, 3-C, 4-D
(b) 1-A, 2-B, 3-D, 4-C
(c) 1-B, 2-C, 3-A, 4-D
(d) 1-D, 2-A, 3-C, 4-B
Ans: A`
  const { questions, errors } = parseQuestions(text)
  assert.deepEqual(errors, [])
  assert.match(questions[0].question, /\nC\. Highest dam\nD\. Largest masonry$/)
  assert.equal(questions[0].option_a, '1-B, 2-A, 3-C, 4-D')
  const f = splitPastedQuestion(text.replace('86. ', ''))
  assert.match(f.question, /\nD\. Largest masonry$/)
  assert.equal(f.a, '1-B, 2-A, 3-C, 4-D')
})

test('Match the following as staff write it: "1. Goa  B. …" rows, "Choose the correct answer:", A–D options, and more questions after it', async () => {
  const { parseQuestions } = await import('../src/lib/missionSainikQuestions.js')
  const plain = n => `${n}. Which is the largest port in India?\nA. Chennai Port\nB. Mumbai Port\nC. Kolkata Port\nD. Paradip Port\nAnswer: B. Mumbai Port\n`
  const match = `3. Match the following states with their respective records:
Column A – States Column B – Position
1. Rajasthan A. Smallest state by population
2. Goa B. Largest state by population
3. Uttar Pradesh C. Smallest state by area
4. Sikkim D. Largest state by area
Choose the correct answer:
A. 1-D, 2-C, 3-B, 4-A
B. 1-C, 2-D, 3-A, 4-B
C. 1-D, 2-A, 3-B, 4-C
D. 1-B, 2-C, 3-D, 4-A
Answer: A. 1-D, 2-C, 3-B, 4-A
`
  const { questions, errors } = parseQuestions(plain(1) + plain(2) + match + plain(4) + plain(5))
  assert.deepEqual(errors, [])
  assert.equal(questions.length, 5)
  assert.match(questions[2].question, /\n1\. Rajasthan A\. Smallest[\s\S]*\n4\. Sikkim D\. Largest state by area/)
  assert.equal(questions[2].option_a, '1-D, 2-C, 3-B, 4-A')
  assert.equal(questions[2].answer, 'A')
  assert.equal(questions[3].option_b, 'Mumbai Port')
})

test('Match the following from a Word table: "(a) …" / "(i) …" cell lines stay in the question, not in the options', () => {
  // a Word table comes out one cell per line: header cells, then (a) row, (i) row, (b) row, (ii) row …
  const text = `19. Match List-I with List-II:
List-I
List-II
(a) 12.5%
(i) 3/4
(b) 75%
(ii) 1/8
(c) 60%
(iii) 1/20
(d) 5%
(iv) 3/5
A) (a)-(i), (b)-(ii), (c)-(iii), (d)-(iv)
B) (a)-(ii), (b)-(iv), (c)-(i), (d)-(iii)
C) (a)-(iii), (b)-(i), (c)-(iv), (d)-(ii)
D) (a)-(ii), (b)-(i), (c)-(iv), (d)-(iii)
Answer: D`
  const { questions, errors } = parseQuestions(text)
  assert.deepEqual(errors, [])
  assert.match(questions[0].question, /\(a\) 12\.5%\n\(i\) 3\/4\n\(b\) 75%\n\(ii\) 1\/8\n\(c\) 60%\n\(iii\) 1\/20\n\(d\) 5%\n\(iv\) 3\/5$/)
  assert.equal(questions[0].option_a, '(a)-(i), (b)-(ii), (c)-(iii), (d)-(iv)')
  assert.equal(questions[0].option_d, '(a)-(ii), (b)-(i), (c)-(iv), (d)-(iii)')
  const f = splitPastedQuestion(text.replace('19. ', ''))
  assert.match(f.question, /\(d\) 5%\n\(iv\) 3\/5$/)
  assert.equal(f.a, '(a)-(i), (b)-(ii), (c)-(iii), (d)-(iv)')
  // ordinary lowercase (a)–(d) options on a question that merely says "match" are still options
  const o = parseQuestions(`2. Which pair is a correct match?\n(a) Sun - Star\n(b) Moon - Planet\n(c) Earth - Star\n(d) Mars - Star\nAns: A`)
  assert.equal(o.questions[0].option_a, 'Sun - Star')
})
