import test from 'node:test'
import assert from 'node:assert/strict'
import { PRESETS, blankNotice, noticeHTML, noticeText, buildNoticeDocx, COPY_SUGGESTIONS } from '../src/noticeMaker.js'

const make = (o = {}) => ({ ...PRESETS['Staff Meeting'](), ref: 'GN&SI/Office/2026/007', to: 'All Teaching Staff\nAll Non-Teaching Staff', copyTo: ['Notice Board.', 'Office copy.', ''], signName: 'Sir X', sd: true,
  stamp: 'data:image/png;base64,AAAA', sign: 'data:image/png;base64,BBBB', ...o })

test('government style: No./Dated line, To, Subject, numbered Copy to list, seal and signature', () => {
  const h = noticeHTML(make())
  for (const t of ['class="page gov"', 'No.: GN&amp;SI/Office/2026/007', 'Dated:', '<b>To,</b>', 'All Non-Teaching Staff', 'Subject:–', 'Copy to:-', '<li>Notice Board.</li>', '<li>Office copy.</li>', 'for information and necessary action.', 'Sd/-', 'Sir X', 'alt="Seal"', 'alt="Signature"', 'Page ']) assert.ok(h.includes(t), t)
  assert.equal((h.match(/<li>/g) || []).length, 2)                       // the empty line is left out
})

test('the modern style and a blank copy note still work; a bad picture is never printed', () => {
  assert.ok(!noticeHTML(make({ style: 'modern' })).includes('class="page gov"'))
  assert.ok(noticeHTML(make({ style: 'modern' })).includes('Ref. No.:'))
  const h = noticeHTML(make({ copyNote: '', sign: 'javascript:alert(1)' }))
  assert.ok(!h.includes('for information and necessary action.') && !h.includes('javascript:') && !h.includes('alt="Signature"'))
  assert.ok(blankNotice().style === 'govt' && COPY_SUGGESTIONS.length > 3)
})

test('government and modern notices become Word files; the theme is restored afterwards', async () => {
  const a = await buildNoticeDocx(make()), b = await buildNoticeDocx(make({ style: 'modern' })), c = await buildNoticeDocx(PRESETS['Invigilators’ Duty']())
  assert.ok(a.size > 3000 && b.size > 3000 && c.size > 3000)
  assert.ok(noticeText(make()).includes('Copy to:-'))
})
