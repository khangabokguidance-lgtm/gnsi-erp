import test from 'node:test'
import assert from 'node:assert/strict'
import { kindOf, detectTarget, isKeyOnly, assembleText, figureNeeds, giveFigures, shiftMarkers, pdfLines, smartReport } from '../src/lib/smartUpload.js'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'
import { applyAnswerKey } from '../src/lib/questionPaste.js'

const TESTS = Array.from({ length: 20 }, (_, i) => ({ no: i + 1 })), SEC = ['Mathematics', 'Reasoning', 'Science', 'General Knowledge', 'English Grammar', 'Vocabulary']
const MEGA = ['Mathematics', 'Intelligence', 'Grammar + Vocabulary', 'Science + GK']

test('file kinds', () => {
  const k = n => kindOf({ name: n, type: '' })
  assert.deepEqual(['a.docx', 'a.PDF', 'a.json', 'a.csv', 'a.txt', 'a.png', 'a.JPG', 'a.wmf', 'a.doc', 'a.xyz'].map(k), ['docx', 'pdf', 'json', 'csv', 'text', 'image', 'image', 'wmf', 'olddoc', 'unknown'])
  assert.equal(kindOf({ name: 'x', type: 'image/webp' }), 'image')
})

test('target: test number and section from the heading or file name', () => {
  assert.deepEqual(detectTarget('PMT-05 Mathematics\n1. What', '', { tests: TESTS, sections: SEC }), { test: 5, section: 'Mathematics' })
  assert.deepEqual(detectTarget('1. What is', 'Test_07_reasoning.docx', { tests: TESTS, sections: SEC }), { test: 7, section: 'Reasoning' })
  assert.equal(detectTarget('hello', 'x.txt', { tests: TESTS, sections: SEC }).test, null)
  assert.equal(detectTarget('MT-30 Maths', '', { tests: TESTS, sections: SEC }).test, null)   // no such test
  assert.equal(detectTarget('Grammar + Vocabulary paper', '', { tests: TESTS, sections: MEGA }).section, 'Grammar + Vocabulary')
  assert.equal(detectTarget('Science and GK', '', { tests: TESTS, sections: MEGA }).section, 'Science + GK')
  assert.equal(detectTarget('General Knowledge', '', { tests: TESTS, sections: SEC }).section, 'General Knowledge')
})

test('a separate key file is recognised and joins the questions', () => {
  const qs = '1. What is 2+2?\nA) 3\nB) 4\nC) 5\nD) 6\n\n2. What is 3+3?\nA) 6\nB) 7\nC) 8\nD) 9'
  assert.equal(isKeyOnly('1-B 2-A 3-C'), true); assert.equal(isKeyOnly(qs), false)
  const joined = applyAnswerKey(assembleText([qs], ['1-B 2-A']))
  const r = parseQuestions(joined); assert.equal(r.questions.length, 2); assert.equal(r.questions[0].answer, 'B'); assert.equal(r.questions[1].answer, 'A')
})

test('loose pictures go, in order, to the questions that talk about a figure', () => {
  const t = '1. What is 2+2?\nA) 3\nB) 4\nC) 5\nD) 6\nAns: B\n2. Find the missing figure in the series\nA) a\nB) b\nC) c\nD) d\nAns: A\n3. Choose the mirror image of the figure shown\nA) a\nB) b\nC) c\nD) d\nAns: C'
  assert.deepEqual(figureNeeds(t).map(b => b.n), [2, 3])
  const g = giveFigures(t, 3, 4); assert.equal(g.given, 2); assert.equal(g.left, 1); assert.match(g.text, /series ⟦IMG4⟧/); assert.match(g.text, /figure shown ⟦IMG5⟧/)
  assert.deepEqual(figureNeeds(g.text), [])   // already marked
  assert.equal(giveFigures(t, 1).unmatched, 1)
})

test('markers shift when several Word files are joined', () => { assert.equal(shiftMarkers('a ⟦IMG1⟧ b ⟦IMG2⟧', 3), 'a ⟦IMG4⟧ b ⟦IMG5⟧'); assert.equal(shiftMarkers('x', 0), 'x') })

test('pdf fragments are joined into lines top to bottom, left to right', () => {
  const it = (s, x, y) => ({ str: s, transform: [1, 0, 0, 1, x, y] })
  assert.deepEqual(pdfLines([it('B) four', 10, 600), it('1. What is 2+2?', 10, 700), it('A) three', 10, 640), it('? ', 200, 700), it('  ', 5, 5)]), ['1. What is 2+2? ?', 'A) three', 'B) four'])
})

test('report words', () => {
  const s = smartReport({ files: [1, 2], questions: 10, withAnswers: 8, figures: 3, given: 2, left: 1, unmatched: 1, target: { testLabel: 'PMT-05', section: 'Mathematics' }, skipped: ['x.doc'] })
  assert.match(s, /2 files read · 10 questions found · ⚠ 2 without an answer/); assert.match(s, /PMT-05 · Mathematics/); assert.match(s, /skipped: x\.doc/)
})
