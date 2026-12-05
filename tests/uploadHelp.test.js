import test from 'node:test'
import assert from 'node:assert/strict'
import { explainFailure, isFailure, diagnoseText, whatsappLink } from '../src/lib/uploadHelp.js'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'

test('real ERP and database messages get the right reason', () => {
  const cases = {
    '❌ Only the section setter can upload here: Sir Roshan.': 'setter',
    '❌ This paper is locked by an admin.': 'locked',
    '❌ No setter is allotted to this section yet. An admin must allot one.': 'setter',
    '❌ All 3 questions are already in this section (same question and options)': 'duplicate',
    '❌ PMT-01 · Reasoning follows the Syllabus Plan: Series. “Venn” is not planned for this test.': 'chapter',
    '❌ Upload at most 200 questions at a time.': 'limit',
    'TypeError: Failed to fetch': 'network',
    'new row violates row-level security policy for table "x"': 'rights',
    'Could not load questions: JWT expired': 'login',
    'column "passage" of relation "q" does not exist': 'setup',
    'Question 3: missing answer': 'incomplete',
    '❌ No questions found — check the format.': 'empty',
    'x.pdf (a scanned PDF has no text to read)': 'scanned',
    'Allow pop-ups to print.': 'popup',
    'Could not open the PDF: Invalid PDF structure': 'filetype',
    'No rows were found. Use a straight, well-lit picture of ONE page': 'figures',
    'something strange': 'unknown',
    "Can't find end of central directory : is this a zip file ?": 'filetype',
  }
  for (const [m, id] of Object.entries(cases)) assert.equal(explainFailure(m).id, id, m)
})

test('only failures are flagged', () => {
  assert.equal(isFailure('✅ 5 questions uploaded'), false)
  assert.equal(isFailure('🗑 Deleted.'), false)
  assert.equal(isFailure('❌ No valid questions in the file.'), true)
  assert.equal(isFailure('⚠ The Word file has no text.'), true)
})

test('pasted text is diagnosed', () => {
  const read = t => diagnoseText(t, parseQuestions(t))
  assert.deepEqual(read('1. Two plus two?\nA) 1\nB) 2\nC) 3\nD) 4\nAns: D'), [])
  assert.match(read('꯱. abc\nA) 1\nB) 2\nC) 3\nD) 4\nAns: D').join(' '), /Meitei Mayek digits/)
  assert.match(read('Two plus two?\none\ntwo').join(' '), /question number.*options.*answers/is)
})

test('WhatsApp link carries the teacher and the problem to the help number', () => {
  const u = new URL(whatsappLink({ who: 'Sandhya', where: 'Navodaya builder', title: 'This paper is locked', details: ['Locked & closed #1'] }))
  assert.equal(u.origin + u.pathname, 'https://wa.me/918974298074')
  assert.equal(u.searchParams.get('text'), 'GNSI ERP upload problem\nTeacher: Sandhya\nPage: Navodaya builder\nProblem: This paper is locked\nLocked & closed #1')
})
