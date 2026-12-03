import test from 'node:test'
import assert from 'node:assert/strict'
import { kindOf, detectTarget, isKeyOnly, assembleText, figureNeeds, giveFigures, shiftMarkers, pdfLines, shapesFromOps, dropRunningHeads, smartReport, KIND_HELP, readErrorText, MAX_UPLOAD_BYTES } from '../src/lib/smartUpload.js'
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
  assert.deepEqual(detectTarget('PMT-05 Mathematics\n1. What', '', { tests: TESTS, sections: SEC }), { test: 5, section: 'Mathematics', series: 'pre' })
  assert.deepEqual(detectTarget('1. What is', 'Test_07_reasoning.docx', { tests: TESTS, sections: SEC }), { test: 7, section: 'Reasoning', series: null })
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

test('pdf: stacked fractions are joined back, mixed numbers kept, columns read in order', async () => {
  const { tidyPdfOptions, dropRunningHeads } = await import('../src/lib/smartUpload.js')
  const it = (s, x, y, w = 10, h = 15) => ({ str: s, transform: [1, 0, 0, h, x, y], width: w, height: h })
  // "(a) 2/3   (b) 4 5/8" with small numerator / denominator digits above and below the line
  const items = [it('2.', 36, 718, 11), it('Which is improper?', 51, 718, 120), it('(a)', 46, 678, 17), it('2', 67, 687, 6, 10), it('3', 67, 671, 6, 10), it('(b)', 83, 678, 17), it('4', 101, 678, 8), it('5', 110, 687, 6, 10), it('8', 110, 671, 6, 10)]
  assert.deepEqual(pdfLines(items), ['2. Which is improper?', '(a) \\frac{2}{3} (b) 4\\frac{5}{8}'])
  // two numbers in a list above each other are not a fraction (nothing sits between them)
  assert.deepEqual(pdfLines([it('15', 40, 700), it('29', 40, 682)]), ['15', '29'])
  assert.deepEqual(tidyPdfOptions(['(a ) 6 (b) 7 (c)', '8 (d) 9', '5. Next']), ['(a) 6', '(b) 7', '(c) 8', '(d) 9', '5. Next'])
  assert.deepEqual(dropRunningHeads([['FRACTIONS [ 1 ]', '1. a', '\\frac{1}{2}'], ['FRACTIONS [ 2 ]', '2. b', '\\frac{3}{4}']]), ['1. a', '\\frac{1}{2}', '2. b', '\\frac{3}{4}'])
})

test('PDF: "Answer: (B) 5" lines repeat on every page but are answers, not running heads', () => {
  const page = n => [`${n}. Simplify: 2 + 3`, '(a) 4', '(b) 5', '(c) 6', '(d) 7', 'Answer: (B) 5', `${n + 1}. Simplify: 4 + 3`, '(a) 4', '(b) 7', '(c) 6', '(d) 8', 'Answer: (B) 7']
  const out = dropRunningHeads([page(1), page(3), page(5), page(7)])
  assert.equal(out.filter(l => /^Answer:/.test(l)).length, 8)
  // a real running head is still dropped
  const heads = [1, 2, 3].map(n => ['FRACTIONS [ ' + n + ' ]', `${n}. Simplify: 1 + 1`, '(a) 2', '(b) 3'])
  assert.ok(!dropRunningHeads(heads).some(l => /FRACTIONS/.test(l)))
})

test('PDF: unmapped maths glyphs from WPS/Cambria Math become × and x', () => {
  const item = (str, x, y = 700) => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5, height: 10 })
  const lines = pdfLines([item('7. Simplify: 4 ', 10), item('\u{1D400}\u{27000}', 80), item(' 2 + ', 95), item('\u{1D400}', 130), item(' = 5', 140)])
  assert.match(lines[0], /4\s*×\s*2 \+\s*x\s*= 5/)
})

test('target: "3RD MEGA MOCK TEST" file names give the test number and the series', () => {
  const tests = Array.from({ length: 20 }, (_, i) => ({ no: i + 1 }))
  assert.deepEqual(detectTarget('1. Simplify: 2 + 2', '3TH_MEGA_MOCK_TEST_SAINIK_CLASS_6.pdf', { tests, sections: [] }), { test: 3, section: null, series: 'mega' })
  assert.equal(detectTarget('', '13th Pre Mock Maths.docx', { tests, sections: [] }).test, 13)
  assert.equal(detectTarget('', 'PMT-05 Maths.docx', { tests, sections: [] }).series, 'pre')
  assert.equal(detectTarget('', 'questions.docx', { tests, sections: [] }).series, null)
})

// pdf.js operator codes (only the ones the reader looks at)
const OPS = { save: 10, restore: 11, transform: 12, constructPath: 91, moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17, closePath: 18, rectangle: 19 }
const item = (str, x, y, w = 6, h = 10) => ({ str, transform: [h, 0, 0, h, x, y], width: w, height: h })
const draw = (...paths) => ({ fn: paths.map(() => OPS.constructPath), args: paths.map(([ops, co]) => [ops, co, []]) })

test('PDF: a drawn fraction bar makes \\frac, nested ones nest (1 + 1/(1 + 1/2))', () => {
  const items = [item('8.', 36, 114.2, 9), item('Simplify:', 48, 114.2, 42), item('1 +', 92.5, 114.4, 18), item('1', 118.6, 121.4, 4.7, 7), item('1+', 113.5, 107, 11, 8), item('1', 124.6, 111.9, 3.8, 7), item('2', 124.6, 102.6, 3.8, 7)]
  const d = draw([[OPS.moveTo, OPS.lineTo], [113.5, 117.7, 128.4, 117.7]], [[OPS.moveTo, OPS.lineTo], [124.6, 109.3, 128.4, 109.3]])
  const shapes = shapesFromOps(d.fn, d.args, OPS)
  assert.equal(shapes.bars.length, 2)
  assert.match(pdfLines(items, shapes)[0], /8\. Simplify: 1 \+\s*\\frac\{1\}\{1\+\s*\\frac\{1\}\{2\}\s*\}/)
})

test('PDF: a drawn root sign makes \\sqrt, with its index and nested roots', () => {
  // the sign: a tick, then a long top edge (a closed outline); sqrt(30 + sqrt(36)) and a cube root of 729
  const sign = (x0, bar1, bar2, yb) => [[OPS.moveTo, ...Array(13).fill(OPS.lineTo)], [x0 + 1.5, yb + 5, x0 + 3.5, yb + 1, x0 + 6.4, yb + 12, bar2, yb + 12, bar2, yb + 11.2, x0 + 8, yb + 11.2, x0 + 8, yb + 11.2, x0 + 7, yb + 11.2, x0 + 3.7, yb - 1.5, x0 + 3.1, yb - 1.5, x0 + 0.8, yb + 4, x0 - 0.2, yb + 3.6, x0 - 0.3, yb + 4, x0 + 1.5, yb + 5]]
  const d = draw(sign(100, 106.4, 202, 700), sign(140, 146.4, 202, 700), sign(180, 186.4, 202, 700), sign(215, 221.4, 245, 700))
  const shapes = shapesFromOps(d.fn, d.args, OPS)
  assert.equal(shapes.roots.length, 4)
  const items = [item('25. Simplify:', 40, 702, 55), item('30 +', 108, 702, 24), item('30 +', 148, 702, 24), item('36', 188, 702, 13), item('3', 210, 710, 4, 6), item('729', 223, 702, 20)]
  const line = pdfLines(items, shapes)[0]
  assert.match(line, /\\sqrt\{30 \+ \\sqrt\{30 \+ \\sqrt\{36\}\}\}/)
  assert.match(line, /\\sqrt\[3\]\{729\}/)
})

test('unsupported files are recognised and each has its own advice', () => {
  const k = n => kindOf({ name: n, type: '' })
  const cases = { 'q.xlsx': 'sheet', 'q.XLS': 'sheet', 'q.pptx': 'slides', 'q.rtf': 'otherdoc', 'q.odt': 'otherdoc', 'p.heic': 'otherimage', 'p.svg': 'otherimage', 'a.zip': 'archive', 'q.html': 'html', 'v.mp4': 'media', 'x.abc': 'unknown', 'q.doc': 'olddoc' }
  for (const [name, kind] of Object.entries(cases)) { assert.equal(k(name), kind, name); assert.ok(KIND_HELP[kind], kind) }
  assert.match(KIND_HELP.sheet, /CSV/); assert.match(KIND_HELP.archive, /unzip/)
  assert.equal(kindOf({ name: 'p', type: 'image/heic' }), 'otherimage')
  assert.equal(kindOf({ name: 'q.txt', type: '' }), 'text')
})

test('reader errors become plain advice', () => {
  assert.match(readErrorText({ name: 'PasswordException', message: 'No password given' }), /password/)
  assert.match(readErrorText(new Error('Invalid PDF structure.')), /damaged/)
  assert.match(readErrorText(new Error("Can't find end of central directory : is this a zip file ?")), /damaged/)
  assert.equal(MAX_UPLOAD_BYTES, 30 * 1024 * 1024)
})
