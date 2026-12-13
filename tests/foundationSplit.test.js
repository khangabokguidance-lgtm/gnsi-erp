import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitPaper, placeBlocks } from '../src/lib/foundationSplit.js'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'

const subjects = ['Mathematics I', 'Mathematics II', 'Reasoning', 'English Grammar', 'EVS', 'Passage']
const batches = ['Udaan', 'Pragati']
const parts = (text, at = { batch: '', subject: 'Mathematics I' }) =>
  placeBlocks(splitPaper(text, { subjects, batches }), at).map(b => ({ batch: b.batch, subject: b.subject, qs: parseQuestions(b.text).questions }))
    .filter(b => b.qs.length)

const PAPER = `MISSION FOUNDATION TEST 01
PRAGATI
SECTION A : MATHEMATICS - I
1. 2 + 3 = ?
(A) 4 (B) 5 (C) 6 (D) 7
2. 10 - 4 = ?
(A) 5 (B) 6 (C) 7 (D) 8
SECTION B : MATHEMATICS - II
1. Area of a square of side 2?
(A) 2 (B) 4 (C) 6 (D) 8
2. Which is a prime?
(i) 4 (ii) 6 (iii) 7 (iv) 9
UDAAN
MATHEMATICS I
1. 3 x 3 = ?
1) 6
2) 9
3) 12
4) 3
Answer key · Pragati
Maths I: 1-B 2-B
Maths II: 1-B 2-C
Udaan
Maths-I: 1-B`

test('a whole paper is split into batch × Maths I / Maths II, headings are not glued onto option D', () => {
  const p = parts(PAPER)
  assert.deepEqual(p.map(b => `${b.batch}|${b.subject}|${b.qs.length}`), ['Pragati|Mathematics I|2', 'Pragati|Mathematics II|2', 'Udaan|Mathematics I|1'])
  assert.equal(p[0].qs[1].option_d, '8')
  assert.equal(p[1].qs[1].option_d, '9')
})

test('each section keeps its own answer key when numbering restarts', () => {
  const p = parts(PAPER)
  assert.deepEqual(p[0].qs.map(q => q.answer), ['B', 'B'])   // Maths I Q2 is B (the Maths II key used to overwrite it with C)
  assert.deepEqual(p[1].qs.map(q => q.answer), ['B', 'C'])
  assert.deepEqual(p[2].qs.map(q => q.answer), ['B'])
})

test('Mathematics I and II are told apart in every common spelling', () => {
  for (const [h, want] of [['MATHEMATICS-I', 'Mathematics I'], ['Maths II', 'Mathematics II'], ['Mathematics – 2', 'Mathematics II'], ['Section B: Maths (II)', 'Mathematics II'], ['Math Paper 1', 'Mathematics I'], ['MATHS-1', 'Mathematics I']]) {
    const p = parts(`${h}\n1. q?\n(A) a (B) b (C) c (D) d\nAns: A`, { batch: '', subject: 'Reasoning' })
    assert.equal(p[0].subject, want, h)
  }
})

test('"Mathematics" alone goes to the open section with a warning; a range is not a paper number', () => {
  const sp = splitPaper('SECTION-A: MATHEMATICS (Q.1 to 25)\n1. q?\n(A) a (B) b (C) c (D) d\nAns: A', { subjects, batches })
  assert.equal(sp.warnings.length, 1)
  assert.equal(placeBlocks(sp, { subject: 'Mathematics II' })[0].subject, 'Mathematics II')
  const r = parts('Mathematics 1-25\n1. q?\n(A) a (B) b (C) c (D) d\nAns: A', { batch: '', subject: 'Mathematics II' })
  assert.equal(r[0].subject, 'Mathematics II')
})

test('a file with no headings is unchanged: one block in the open section and batch', () => {
  const t = '1. q?\n(A) a\n(B) b\n(C) c\n(D) d\n2. r?\n(A) a\n(B) b\n(C) c\n(D) d\nAnswer key: 1-A 2-D'
  const p = parts(t, { batch: 'Udaan', subject: 'Mathematics II' })
  assert.equal(p.length, 1)
  assert.deepEqual([p[0].batch, p[0].subject, p[0].qs.map(q => q.answer).join('')], ['Udaan', 'Mathematics II', 'AD'])
})

test('a batch-only heading sends the file to that batch, in the open section', () => {
  const p = parts('UDAAN BATCH\n1. q?\n(A) a (B) b (C) c (D) d\nAns: C', { batch: 'Pragati', subject: 'Mathematics II' })
  assert.deepEqual([p[0].batch, p[0].subject], ['Udaan', 'Mathematics II'])
})

test('question text that mentions a subject or batch is not a heading', () => {
  const t = '1. Pragati read 12 pages of her mathematics book on Monday and 15 on Tuesday. How many in all?\n(A) 25 (B) 27 (C) 3 (D) 30\nAns: B'
  const p = parts(t, { batch: 'Udaan', subject: 'Mathematics I' })
  assert.deepEqual([p.length, p[0].batch, p[0].qs[0].answer], [1, 'Udaan', 'B'])
})

test('an answer key without section names warns when numbers restart', () => {
  const t = 'Maths I\n1. a?\n(A) a (B) b (C) c (D) d\nMaths II\n1. b?\n(A) a (B) b (C) c (D) d\nAnswer key: 1-A'
  assert.equal(splitPaper(t, { subjects, batches }).warnings.length, 1)
})
