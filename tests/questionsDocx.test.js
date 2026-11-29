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

test('a whole paper: letterhead, sections, sets and a footer; and its answer key as tables', opts, async () => {
  const { buildPaperDocx } = await import('../src/lib/questionsDocx.js')
  const item = (no, o = {}) => ({ no, question: 'Q number ' + no + ' with x^2', a: '1', b: '2', c: '3', d: '4', ans: 'C', topic: 'Powers', level: 'Easy', exp: 'because', image: '', passage: '', ...o })
  const groups = [{ heading: 'SET A', sections: [{ title: 'Mathematics · Q1–Q2 — 2 question(s) × 2 mark(s)', items: [item(1), item(2, { image: PNG })] }, { title: 'Science · Q3–Q3', items: [] }] }, { heading: 'SET B', sections: [{ title: 'Mathematics · Q1–Q1', items: [item(1)] }] }]
  const JSZip = (await import('jszip')).default
  const paper = await buildPaperDocx({ title: 'PMT-01 Question Paper', letterhead: ['GNSI INSTITUTE', 'Mission Sainik 2027 · Pre Mock Test'], meta: 'PMT-01 · 30 Nov 2026   Marks: 4', note: 'Choose one answer.', groups, notes: ['All questions are confidential until the test is held.'], footer: 'GNSI', style: { cols: 2 } })
  const zip = await JSZip.loadAsync(Buffer.from(await paper.arrayBuffer())), xml = await zip.file('word/document.xml').async('string')
  for (const t of ['GNSI INSTITUTE', 'SET A', 'SET B', 'Q number 1', 'Mathematics · Q1–Q2', 'No questions uploaded yet.', 'confidential', 'Choose one answer.']) assert.ok(xml.includes(t), t)
  assert.ok(/w:br w:type="page"/.test(xml), 'sets start on a new page'); assert.ok(/<w:cols [^>]*w:num="2"/.test(xml)); assert.ok(Object.keys(zip.files).some(n => n.startsWith('word/media/')))
  const key = await buildPaperDocx({ title: 'PMT-01 Answer Key', key: true, groups, style: { cols: 2 } })
  const kx = await (await JSZip.loadAsync(Buffer.from(await key.arrayBuffer()))).file('word/document.xml').async('string')
  assert.ok(kx.includes('Explanation') && kx.includes('because') && kx.includes('>C<') && !/<w:cols [^>]*w:num="2"/.test(kx), 'the key is a table, in one column')
})

test('a paper with answers shows the answer line and marks the right option', opts, async () => {
  const { buildPaperDocx } = await import('../src/lib/questionsDocx.js')
  const blob = await buildPaperDocx({ title: 'T', showAns: true, groups: [{ sections: [{ title: 'Maths', items: [{ no: 1, question: 'Q one', a: 'x', b: 'y', c: 'z', d: 'w', ans: 'B', topic: 'Powers', exp: 'because' }] }] }] })
  const xml = await (await (await import('jszip')).default.loadAsync(Buffer.from(await blob.arrayBuffer()))).file('word/document.xml').async('string')
  assert.ok(xml.includes('Ans: B') && xml.includes('Topic: Powers') && xml.includes('because') && xml.includes('15803D'))
})

test('page border and watermark reach the Word file (paper and preview)', opts, async () => {
  const { buildPaperDocx, buildQuestionsDocx } = await import('../src/lib/questionsDocx.js'), JSZip = (await import('jszip')).default
  const groups = [{ sections: [{ title: 'Maths', items: [{ no: 1, question: 'Q', a: '1', b: '2', c: '3', d: '4' }] }] }]
  const open = async blob => { const z = await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer())); const get = async re => (await Promise.all(Object.keys(z.files).filter(n => re.test(n)).map(n => z.file(n).async('string')))).join(''); return { doc: await get(/word\/document\.xml$/), head: await get(/word\/header\d*\.xml$/), media: Object.keys(z.files).filter(n => n.startsWith('word/media/')) } }
  const a = await open(await buildPaperDocx({ groups, pageBorder: 'double', watermarkPng: PNG }))
  assert.ok(/w:pgBorders/.test(a.doc) && /w:val="double"/.test(a.doc), 'double border'); assert.ok(/behindDoc="1"/.test(a.head) && /<w:drawing>/.test(a.head), 'watermark behind the text in the header'); assert.ok(a.media.length >= 1)
  const b = await open(await buildPaperDocx({ groups, pageBorder: 'thin' })); assert.ok(/w:pgBorders/.test(b.doc) && /w:val="single"/.test(b.doc) && !/behindDoc/.test(b.head))
  const c = await open(await buildPaperDocx({ groups })); assert.ok(!/w:pgBorders/.test(c.doc), 'no border unless asked')
  const d2 = await open(await buildQuestionsDocx({ cards: [card()], style: { border: true }, watermarkPng: PNG })); assert.ok(/w:pgBorders/.test(d2.doc) && /behindDoc="1"/.test(d2.head))
})
