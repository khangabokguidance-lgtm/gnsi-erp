import test from 'node:test'
import assert from 'node:assert/strict'
import * as Y from 'yjs'
import { canUseWorkspace, childFolders, breadcrumbs, descendantIds, filterDocs, toB64, fromB64 } from '../src/lib/workspaceDocs.js'
import { runStyle, toDocxDocument } from '../src/lib/workspaceDocx.js'

test('only admins and Computer Staffs may use the workspace', () => {
  assert.equal(canUseWorkspace({ role: 'Computer Staffs' }), true)
  assert.equal(canUseWorkspace({ role: 'Admin' }), true)
  assert.equal(canUseWorkspace({ role: 'Teacher' }), false)
  assert.equal(canUseWorkspace(null), false)
})

test('folder tree helpers', () => {
  const f = [{ id: 'a', parent_id: null, name: 'A' }, { id: 'b', parent_id: 'a', name: 'B' }, { id: 'c', parent_id: 'b', name: 'C' }]
  assert.deepEqual(childFolders(f, null).map(x => x.id), ['a'])
  assert.deepEqual(breadcrumbs(f, 'c').map(x => x.name), ['A', 'B', 'C'])
  assert.deepEqual([...descendantIds(f, 'a')].sort(), ['a', 'b', 'c'])
  assert.equal(filterDocs([{ title: 'Exam plan', body_text: '' }, { title: 'x', body_text: 'sainik list' }], 'sainik').length, 1)
})

test('base64 round trip and two offline editors converge', () => {
  const u = new Uint8Array(70000).map((_, i) => i % 251)
  assert.deepEqual(fromB64(toB64(u)), u)
  const a = new Y.Doc(), b = new Y.Doc()
  a.getText('t').insert(0, 'hello')
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a))
  a.getText('t').insert(5, ' A'); b.getText('t').insert(0, 'B ')       // both edit while apart
  const server = new Y.Doc(); Y.applyUpdate(server, Y.encodeStateAsUpdate(a))
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)))  // b catches up
  Y.applyUpdate(server, Y.encodeStateAsUpdate(b, Y.encodeStateVector(server)))
  Y.applyUpdate(a, Y.encodeStateAsUpdate(server, Y.encodeStateVector(a)))
  assert.equal(a.getText('t').toString(), b.getText('t').toString())
  assert.match(a.getText('t').toString(), /B hello A/)
})

test('docx export keeps text styles and builds a document', () => {
  const s = runStyle([{ type: 'bold' }, { type: 'textStyle', attrs: { color: '#ff0000', fontSize: '14pt', fontFamily: 'Arial' } }])
  assert.equal(s.bold, true); assert.equal(s.color, 'FF0000'); assert.equal(s.size, 28); assert.equal(s.font, 'Arial')
  const doc = toDocxDocument({ type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', attrs: {}, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] }] }] },
  ] })
  assert.ok(doc)
})

import { checkMayek, parseWordList, toMayekDigits } from '../src/lib/mayekCheck.js'
import { readPaper, setsHtml, headingsOf } from '../src/lib/workspacePaper.js'
import { buildPrintHtml } from '../src/lib/workspacePrint.js'
import { TEMPLATES, templateHtml } from '../src/lib/workspaceTemplates.js'

test('Mayek check flags wrong letter order and honours the word list', () => {
  assert.equal(checkMayek('ꯐ꯭ꯌꯨꯇꯥꯏꯜ ꯃꯥꯇꯦꯛ').length, 0)
  assert.equal(checkMayek('ꯥꯃ').length, 1)            // vowel sign starts the word
  assert.equal(checkMayek('ꯃꯥꯥ').length, 1)           // two vowel signs
  assert.equal(checkMayek('ꯃꯛꯥ').length, 1)           // word-final letter then a vowel sign
  assert.equal(checkMayek('ꯃ꯭').length, 1)             // Apun Iyek with nothing to join
  const list = parseWordList('ꯥꯃ\nꯃꯥꯥ=ꯃꯥ')
  assert.equal(checkMayek('ꯥꯃ', list).length, 0)
  assert.equal(checkMayek('ꯃꯥꯥ', list)[0].fix, 'ꯃꯥ')
  assert.equal(toMayekDigits('2026'), '꯲꯰꯲꯶')
})

test('question-paper mode: sets keep each answer with its option, plus a key table', () => {
  const lines = ['Section A', '1. Capital of India?', '(a) Mumbai', '(b) Delhi', '(c) Kolkata', '(d) Chennai', 'Ans: b', '2. Largest planet?', '(a) Mars', '(b) Venus', '(c) Jupiter', '(d) Earth', 'Ans: c', '3. No answer?', '(a) x', '(b) y']
  const r = readPaper(lines)
  assert.equal(r.count, 3)
  assert.equal(r.problems.length, 1)
  const html = setsHtml(r.model, { sets: 3, title: 'Test' })
  assert.match(html, /Set A/); assert.match(html, /Set C/); assert.match(html, /Answer key/)
  assert.equal((html.match(/data-page-break/g) || []).length, 3)
})

test('print page: fixed header and footer, page numbers, contents list, page breaks', () => {
  const h = buildPrintHtml({ title: 'T', bodyHtml: '<h1>One</h1><div data-toc></div><div data-page-break></div>', json: { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'One' }] }] },
    settings: { headerOn: true, logo: false, inst: true, footerOn: true, pageNums: true }, inst: { name: 'GNSI', address: 'Khangabok' } })
  assert.match(h, /counter\(page\)/); assert.match(h, /class="hd"/); assert.match(h, /class="toc"/); assert.match(h, /GNSI/)
  assert.deepEqual(headingsOf({ type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'A' }] }] }), [{ level: 2, text: 'A' }])
})

test('templates all produce content', () => {
  for (const t of TEMPLATES) assert.ok(templateHtml(t.id).length > 3)
})

import { thumbOf } from '../src/lib/workspaceDocs.js'
test('thumbnail keeps the first blocks as plain text and flags Bmei04 text', () => {
  const t = thumbOf({ type: 'doc', content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Title' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'pesej', marks: [{ type: 'textStyle', attrs: { fontFamily: 'Bmei04' } }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: '<script>x</script>' }] },
    { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }] },
  ] })
  assert.equal(t.b[0].k, 'h'); assert.equal(t.b[1].m, 1); assert.equal(t.b[3].k, 'li')
  assert.equal(t.b[2].s, '<script>x</script>')   // kept as text; the page shows it as text, never as HTML
})

import { paragraphsOf, diffParagraphs, wordCount, colorOf, initials } from '../src/lib/workspaceVersions.js'
test('version helpers: paragraphs, diff, words, names', () => {
  const doc = (...t) => ({ type: 'doc', content: t.map(x => ({ type: 'paragraph', content: [{ type: 'text', text: x }] })) })
  assert.deepEqual(paragraphsOf(doc('a', '', 'b')), ['a', 'b'])
  const d = diffParagraphs(doc('one', 'two', 'three'), doc('one', 'TWO', 'three', 'four'))
  assert.deepEqual(d.removed, ['two']); assert.deepEqual(d.added, ['TWO', 'four']); assert.equal(d.same, 2)
  assert.equal(wordCount(doc('hello world', 'x')), 3)
  assert.equal(colorOf('Johnson'), colorOf('Johnson')); assert.equal(initials('Ningthoujam Johnson'), 'NJ')
})

test('print: the logo watermark is on every page unless an admin turned it off', () => {
  const on = buildPrintHtml({ title: 'T', bodyHtml: '<p>x</p>', settings: {}, logoSrc: 'data:image/jpeg;base64,AAAA' })
  assert.match(on, /class="wml"/)
  const off = buildPrintHtml({ title: 'T', bodyHtml: '<p>x</p>', settings: { wmLogo: false }, logoSrc: 'data:image/jpeg;base64,AAAA' })
  assert.doesNotMatch(off, /class="wml"/)
  assert.match(buildPrintHtml({ title: 'T', bodyHtml: '<p>x</p>', settings: { watermark: 'DRAFT' }, logoSrc: '' }), /class="wm">DRAFT/)
})

import { parseTable, fieldsIn, fillOne, mergeHtml, missingFields } from '../src/lib/workspaceMerge.js'
test('mail-merge: parse a pasted table and fill the letter, even when {{name}} is split by styling', () => {
  const t = parseTable('name\tclass\nAsha\t6\n"Singh, Bobby"\t7\n')
  assert.deepEqual(t.fields, ['name', 'class'])
  assert.equal(t.rows.length, 2)
  assert.equal(t.rows[1].name, 'Singh, Bobby')
  const csv = parseTable('name,class\nAsha,6')
  assert.equal(csv.rows[0].class, '6')
  const html = '<p>Dear {{<span style="font-family:Arial">name</span>}}, class {{ class }}</p>'
  assert.deepEqual(fieldsIn(html).sort(), ['class', 'name'])
  assert.equal(fillOne(html, { name: 'A<b>', class: '6' }), '<p>Dear A&lt;b&gt;, class 6</p>')
  assert.equal(fillOne('{{x}}', {}), '{{x}}')
  assert.deepEqual(missingFields(html, ['name']), ['class'])
  assert.equal(mergeHtml('<p>{{name}}</p>', t.rows).split('data-page-break').length, 2)
})

test('page border: Word export accepts it, and print draws it on every page and repeats the letterhead', () => {
  assert.doesNotThrow(() => toDocxDocument({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] }, { settings: { border: 'double' } }))
  const html = buildPrintHtml({ title: 'T', bodyHtml: '<p>x</p>', settings: { border: 'thick', headerOn: true, inst: true, footerOn: true }, inst: { name: 'GNSI' } })
  assert.match(html, /@page\{[^}]*background:url/)
  assert.match(html, /<thead><tr><td><div class="hd">/)
  assert.match(html, /<tfoot>/)
  assert.doesNotMatch(html, /position:fixed;left:0;right:0;top:-/)
})

test('footnotes: numbered and listed in print, kept in the Word file', () => {
  const html = buildPrintHtml({ title: 'T', bodyHtml: '<p>A<sup data-fn="First note" class="fn"></sup> B<sup data-fn="Second" class="fn"></sup></p>', settings: {} })
  assert.match(html, /<sup class="fnr">1<\/sup>/)
  assert.match(html, /<sup class="fnr">2<\/sup>/)
  assert.match(html, /<li>First note<\/li><li>Second<\/li>/)
  const json = { type: 'doc', content: [{ type: 'paragraph', attrs: { spaceBefore: 6, spaceAfter: 12 }, content: [{ type: 'text', text: 'x' }, { type: 'footnote', attrs: { text: 'Note' } }] }] }
  assert.doesNotThrow(() => toDocxDocument(json, { settings: {} }))
})

import JSZip from 'jszip'
import { Packer } from 'docx'
import { BMEI04_BASE64 } from '../src/bmei04_font_base64.js'
import { fixFontEmbedding } from '../src/lib/workspaceDocx.js'
test('Word export embeds the Bmei04 font when the text uses it, with the key Word expects', async () => {
  const json = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'pesej', marks: [{ type: 'textStyle', attrs: { fontFamily: 'Bmei04' } }] }] }] }
  const blob = await fixFontEmbedding(await Packer.toBlob(toDocxDocument(json, { settings: {}, fonts: { bmei: BMEI04_BASE64 } })))
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  assert.ok(Object.keys(zip.files).some(f => /word\/fonts\/.*\.odttf$/.test(f)), 'font file is in the docx')
  const ft = await zip.file('word/fontTable.xml').async('string')
  assert.match(ft, /Bmei04/)
  assert.match(ft, /w:fontKey="\{[0-9A-F-]+\}"/)
  assert.match(await zip.file('word/settings.xml').async('string'), /embedTrueTypeFonts/)
  const plain = await Packer.toBlob(toDocxDocument({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] }, { settings: {}, fonts: { bmei: BMEI04_BASE64 } }))
  assert.ok(!Object.keys((await JSZip.loadAsync(await plain.arrayBuffer())).files).some(f => /fonts\//.test(f)), 'no font embedded when unused')
})
