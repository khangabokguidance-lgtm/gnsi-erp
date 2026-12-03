import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { extractDocx, docxText, attachFigures, figureSummary, needsFigureCue } from '../src/lib/docxQuestions.js'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'
import { hasPicture, pictureOf } from '../src/lib/mathText.js'

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const p = (t, extra = '') => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r>${extra}</w:p>`
const pic = rid => `<w:r><w:drawing><wp:inline><a:graphic><a:graphicData><pic:pic><pic:blipFill><a:blip r:embed="${rid}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
async function makeDocx(body, { numbering = '', media = { 'image1.png': PNG, 'image2.png': PNG } } = {}) {
  const z = new JSZip()
  z.file('word/document.xml', `<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`)
  z.file('word/_rels/document.xml.rels', '<Relationships><Relationship Id="rId5" Type="x" Target="media/image1.png"/><Relationship Id="rId6" Type="x" Target="media/image2.png"/><Relationship Id="rId7" Type="x" Target="media/old.wmf"/></Relationships>')
  if (numbering) z.file('word/numbering.xml', numbering)
  for (const [n, b] of Object.entries(media)) z.file('word/media/' + n, b)
  z.file('word/media/old.wmf', Buffer.from('x'))
  return z.generateAsync({ type: 'uint8array' })
}
const URLS = ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB']

test('text, entities and a picture inside the question are read in order', async () => {
  const d = await extractDocx(await makeDocx(p('1. Find the missing figure in the series &amp; choose', pic('rId5')) + p('A) one') + p('B) two') + p('C) three') + p('D) four') + p('Ans: B')))
  assert.equal(d.images.length, 1); assert.equal(d.images[0].supported, true); assert.equal(d.images[0].mime, 'image/png')
  assert.match(docxText(d.lines), /^1\. Find the missing figure in the series & choose ⟦IMG1⟧\nA\) one/)
  const q = parseQuestions(docxText(d.lines)).questions; assert.equal(q.length, 1)
  const { questions, report } = attachFigures(q, URLS)
  assert.equal(questions[0].image_data, URLS[0]); assert.ok(!questions[0].question.includes('⟦')); assert.equal(report.withFigure, 1); assert.equal(report.needFigure.length, 0)
})

test('a picture in an option becomes that option’s picture', async () => {
  const d = await extractDocx(await makeDocx(p('2. Which is the mirror image of the figure shown?') + p('A) ', pic('rId5')) + p('B) ', pic('rId6')) + p('C) none') + p('D) all') + p('Ans: A')))
  const { questions, report } = attachFigures(parseQuestions(docxText(d.lines)).questions, URLS)
  assert.equal(hasPicture(questions[0].option_a), true); assert.equal(pictureOf(questions[0].option_b), URLS[1]); assert.equal(questions[0].option_c, 'C'.length ? 'none' : '')
  assert.equal(report.optionPictures, 2); assert.deepEqual(report.needFigure, [1])   // asks about "the figure shown" but has no figure of its own
})

test('word numbering (1. / a) / A)) is written into the text', async () => {
  const numbering = '<w:numbering><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="upperLetter"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>'
  const np = (lvl, t) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="${lvl}"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`
  const d = await extractDocx(await makeDocx(np(0, 'What is 2+2?') + np(1, '3') + np(1, '4') + np(1, '5') + np(1, '6') + p('Ans: B') + np(0, 'What is 3+3?') + np(1, '5') + np(1, '6') + np(1, '7') + np(1, '8') + p('Ans: B'), { numbering }))
  const q = parseQuestions(docxText(d.lines)).questions
  assert.equal(q.length, 2); assert.equal(q[1].option_a, '5'); assert.equal(q[1].answer, 'B')   // lettering restarted for question 2
})

test('wmf pictures are reported as unusable, not silently dropped', async () => {
  const d = await extractDocx(await makeDocx(p('1. See the figure', pic('rId7')) + p('A) a') + p('B) b') + p('C) c') + p('D) d') + p('Ans: A')))
  assert.equal(d.images[0].supported, false)
  const { report } = attachFigures(parseQuestions(docxText(d.lines)).questions, [null])
  assert.equal(report.lost, 1); assert.match(figureSummary(report), /could not be used/)
})

test('cue words, summary text and a bad file', async () => {
  assert.equal(needsFigureCue({ question: 'Which Venn diagram shows this?' }), true); assert.equal(needsFigureCue({ question: 'What is 5 plus 3?' }), false)
  assert.match(figureSummary({ questions: 3, withFigure: 1, optionPictures: 0, needFigure: [2], lost: 0, extraInStem: 0 }), /Q2 mentions a figure but has none/)
  await assert.rejects(() => extractDocx(new Uint8Array([1, 2, 3])))
})

const run = (t, sup = false, sub = false) => `<w:r><w:rPr>${sup ? '<w:vertAlign w:val="superscript"/>' : ''}${sub ? '<w:vertAlign w:val="subscript"/>' : ''}</w:rPr><w:t>${t}</w:t></w:r>`

test('typed fractions (superscript / slash / subscript) and powers keep their meaning instead of being flattened', async () => {
  const body = `<w:p>${run('1.  Simplify:  3')}${run('1', true)}${run('⁄')}${run('2', false, true)}${run(' + 2')}${run('3', true)}${run('⁄')}${run('4', false, true)}${run(' and x')}${run('2', true)}</w:p>`
  const d = await extractDocx(await makeDocx(body))
  assert.equal(d.lines[0], '1. Simplify: 3\\frac{1}{2} + 2\\frac{3}{4} and x^{2}')
})

test('a question paper whose answer lines read “Answer: (C) 16 | Solution: …” is read in full, with the solutions', async () => {
  const q = n => p(`${n}.  Simplify:  ${n} + 1`) + ['A', 'B', 'C', 'D'].map((l, i) => p(`(${l}) ${n + i}`)).join('') + p(`Answer: (B) ${n + 1}   |   Solution: ${n} + 1 = ${n + 1}.`)
  const d = await extractDocx(await makeDocx(p('PRACTICE QUESTIONS &amp; SOLUTIONS') + q(1) + q(2) + q(3)))
  const { applyAnswerKey } = await import('../src/lib/questionPaste.js')
  const parsed = parseQuestions(applyAnswerKey(docxText(d.lines))).questions
  assert.equal(parsed.length, 3)
  assert.deepEqual(parsed.map(x => x.answer), ['B', 'B', 'B'])
  assert.equal(parsed[1].explanation, '2 + 1 = 3.')
})
