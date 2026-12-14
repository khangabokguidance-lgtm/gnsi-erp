// Questions typed in the old BMEI04 font (Word) come into the question makers (Mission Foundation, Mission Sainik)
// as Unicode Meetei Mayek, so they show on every device; English runs stay as typed.
import test from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { extractDocx, convertBmeiMarks } from '../src/lib/docxQuestions.js'
import { parseQuestions } from '../src/lib/missionSainikQuestions.js'

const r = (t, font) => `<w:r>${font ? `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/></w:rPr>` : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`
async function makeDocx(body, styles = '') {
  const z = new JSZip()
  z.file('word/document.xml', `<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`)
  if (styles) z.file('word/styles.xml', `<?xml version="1.0"?><w:styles>${styles}</w:styles>`)
  return z.generateAsync({ type: 'uint8array' })
}

test('BMEI04 runs become Unicode Meetei Mayek, English labels stay', async () => {
  const d = await extractDocx(await makeDocx(
    `<w:p>${r('49. ', 'Arial')}${r('pesej Asigi ', 'Bmei04')}${r('mtuZ', 'Bmei04')}${r('?', 'Bmei04')}</w:p>` +
    `<w:p>${r('A) ', 'Arial')}${r('tr_Kn', 'Bmei04')}</w:p><w:p>${r('B) ', 'Arial')}${r('haTp', 'Bmei04')}</w:p>` +
    `<w:p>${r('C) ', 'Arial')}${r('tab', 'Bmei04')}</w:p><w:p>${r('D) ', 'Arial')}${r('yeZb', 'Bmei04')}</w:p><w:p>${r('Ans: B')}</w:p>`))
  assert.equal(d.lines[0], '49. ꯄꯦꯁꯦꯖ ꯑꯁꯤꯒꯤ ꯃꯇꯨꯡ?')
  assert.equal(d.lines[1], 'A) ꯇ꯭ꯔꯛꯅ')
  const q = parseQuestions(d.lines.join('\n')).questions
  assert.equal(q.length, 1); assert.equal(q[0].option_b, 'ꯍꯥꯠꯄ'); assert.equal(q[0].answer, 'B')
})

test('the font kept only on a paragraph style (based on another) still counts', async () => {
  const styles = '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri"/></w:rPr></w:rPrDefault></w:docDefaults>' +
    '<w:style w:styleId="Mm"><w:rPr><w:rFonts w:ascii="Bmei04"/></w:rPr></w:style><w:style w:styleId="MmQ"><w:basedOn w:val="Mm"/></w:style>'
  const d = await extractDocx(await makeDocx(`<w:p><w:pPr><w:pStyle w:val="MmQ"/></w:pPr>${r('zaK-seNb')}</w:p><w:p>${r('Plain English')}</w:p>`, styles))
  assert.deepEqual(d.lines, ['ꯉꯥꯛ-ꯁꯦꯟꯕ', 'Plain English'])
})

test('a Word file with no BMEI04 text is unchanged', async () => {
  const d = await extractDocx(await makeDocx(`<w:p>${r('1. What is 3 + 4?', 'Arial')}</w:p>`))
  assert.deepEqual(d.lines, ['1. What is 3 + 4?'])
  assert.equal(convertBmeiMarks('no marks here'), 'no marks here')
})
