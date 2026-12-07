import test from 'node:test'
import assert from 'node:assert/strict'
import { paperWordHtml, wordMhtml, vennIdsIn } from '../src/paperTools.js'

const q = (extra = {}) => ({ question: 'Which of the following figures best represents Dogs, Animals, Cats?', correct_option: 'D', marks: 1, difficulty: 'Easy',
  option_a: '( ( ( O ) ) ) (Three concentric circles)', option_b: '( O ) ( ( O ) ) (One circle inside another, and one separate)',
  option_c: '( O ) ( O ) ( O ) (Three separate circles)', option_d: '( ( O ) ( O ) ) (Two separate circles inside one large circle)', ...extra })
const sets = [{ code: 'A', questions: [q(), q({ question: 'Capital of India?', option_a: 'Delhi', option_b: 'Mumbai', option_c: 'Pune', option_d: 'Agra' })] }]
const o = { institute: 'GNSI', tagline: '', fields: {}, sections: 'none', answerKey: 'none', marksMode: 'flat', marksFlat: 1, negative: 0 }
const base = { title: 'T', subject: 'S', chapterLabel: 'C', sets, o, timeMinutes: 30, instructions: 'Go' }

test('Venn options become pictures; other options stay text', () => {
  const html = paperWordHtml({ ...base, vennFile: t => (/concentric/.test(t) ? 'venn-nest3.jpg' : /separate circles inside/.test(t) ? 'venn-two_in_one.jpg' : null) })
  assert.equal((html.match(/<img src="venn-/g) || []).length, 2)
  assert.ok(html.includes('(B) ( O ) ( ( O ) ) (One circle'))          // not mapped here, so the text stays
  assert.ok(html.includes('(A) Delhi'))
})

test('without vennFile the page is unchanged', () => {
  assert.ok(!paperWordHtml(base).includes('<img'))
})

test('the Venn ids used by a paper are found once each', () => {
  assert.deepEqual([...vennIdsIn(sets)].sort(), ['in_sep', 'nest3', 'sep3', 'two_in_one'])
})

test('MHTML wraps the page and attaches each picture by the name the page uses', () => {
  const m = wordMhtml('<html><body><img src="venn-nest3.jpg">é</body></html>', [{ name: 'venn-nest3.jpg', base64: 'QUJD' }])
  assert.ok(m.startsWith('MIME-Version: 1.0\r\nContent-Type: multipart/related'))
  assert.ok(m.includes('Content-Location: file:///C:/paper.htm') && m.includes('Content-Location: file:///C:/venn-nest3.jpg'))
  const html64 = m.split('\r\n\r\n')[2].split('\r\n--')[0].replace(/\r\n/g, '')
  assert.equal(Buffer.from(html64, 'base64').toString('utf8'), '<html><body><img src="venn-nest3.jpg">é</body></html>')
  assert.ok(m.trimEnd().endsWith('--'))
})
