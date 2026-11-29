import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { htmlRuns, imageInfo } from '../src/lib/questionsDocx.js'

const hasDocx = existsSync(new URL('../node_modules/docx', import.meta.url)), opts = { skip: hasDocx ? false : 'docx not installed' }
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
const card = (o = {}) => ({ id: 'a', question: 'What is x^2 when x = 3?', a: '6', b: '9', c: '12', d: '\\frac{1}{2}', ans: 'B', exp: 'Square it', topic: 'Powers', passage: '', image: '', type: 'normal', ...o })

test('html runs: superscripts, subscripts and entities', () => {
  assert.deepEqual(htmlRuns('x<sup>2</sup> &amp; H<sub>2</sub>O'), [{ text: 'x' }, { text: '2', sup: true }, { text: ' & H' }, { text: '2', sub: true }, { text: 'O' }])
  assert.deepEqual(htmlRuns(''), [])
})

test('html runs: bold, italic, underline', () => {
  assert.deepEqual(htmlRuns('a <b>b</b> <i>i</i><u>u</u>'), [{ text: 'a ' }, { text: 'b', b: true }, { text: ' ' }, { text: 'i', i: true }, { text: 'u', u: true }])
})

test('image size is read from PNG and JPEG headers without decoding', () => {
  assert.deepEqual({ w: imageInfo(PNG).w, h: imageInfo(PNG).h }, { w: 1, h: 1 })
  assert.equal(imageInfo('data:text/plain;base64,AAAA'), null)
})

test('a real .docx comes out, with the questions, options, answers and a figure', opts, async () => {
  const { buildQuestionsDocx } = await import('../src/lib/questionsDocx.js')
  const blob = await buildQuestionsDocx({ title: 'PMT-01 Mathematics', cards: [card(), card({ id: 'b', question: 'Which figure?', image: PNG, a: 'one', b: 'two', c: 'three', d: 'four' })], startNo: 5, showAns: true, style: { font: 'Arial', size: 11, cols: 2 }, institute: 'GNSI' })
  const buf = Buffer.from(await blob.arrayBuffer()); assert.equal(buf.subarray(0, 2).toString(), 'PK')
  const JSZip = (await import('jszip')).default, zip = await JSZip.loadAsync(buf), xml = await zip.file('word/document.xml').async('string')
  assert.ok(xml.includes('PMT-01 MATHEMATICS') && xml.includes('What is x') && xml.includes('Which figure?') && xml.includes('Ans: B') && xml.includes('Square it'))
  assert.ok(/w:vertAlign w:val="superscript"/.test(xml), 'x squared uses a real superscript'); assert.ok(/<w:cols [^>]*w:num="2"/.test(xml), 'two columns')
  assert.ok(Object.keys(zip.files).some(n => n.startsWith('word/media/')), 'the figure is embedded'); assert.ok(xml.includes('>5.') || xml.includes('5.'), 'numbering starts at 5')
  assert.ok(/w:rFonts[^>]*Arial/.test(xml))
})

test('an empty list still gives a valid file', opts, async () => {
  const { buildQuestionsDocx } = await import('../src/lib/questionsDocx.js')
  assert.ok((await buildQuestionsDocx({ cards: [] })).size > 1000)
})

test('paper, orientation, header, footer, border, bold text and centred alignment reach the file', opts, async () => {
  const { buildQuestionsDocx } = await import('../src/lib/questionsDocx.js')
  const blob = await buildQuestionsDocx({ title: 'T', cards: [card({ question: 'a \\textbf{bold} \\underline{under} word' })], style: { paper: 'Letter', orient: 'landscape', header: 'MY HEADER', footer: 'MY FOOTER', border: true, align: 'center', pageNum: 'num' } })
  const JSZip = (await import('jszip')).default, zip = await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()))
  const xml = await zip.file('word/document.xml').async('string'), names = Object.keys(zip.files)
  assert.ok(/w:orient="landscape"/.test(xml)); assert.ok(/w:pgBorders/.test(xml)); assert.ok(/<w:b\/>|<w:b /.test(xml) && /<w:u /.test(xml)); assert.ok(/w:jc w:val="center"/.test(xml))
  const hf = (await Promise.all(names.filter(n => /word\/(header|footer)/.test(n)).map(n => zip.file(n).async('string')))).join('')
  assert.ok(hf.includes('MY HEADER') && hf.includes('MY FOOTER'))
})
