import test from 'node:test'
import assert from 'node:assert/strict'
import { omrSheetHtml, omrColumns } from '../src/lib/omrSheet.js'

const PMT = ['Mathematics', 'Reasoning', 'Science', 'General Knowledge', 'English Grammar', 'Vocabulary'].map(label => ({ label, q: 25 }))
const count = (html, re) => (html.match(re) || []).length

test('PMT sheet: six subject columns of 25, numbered 1 to 150, four bubbles each', () => {
  const cols = omrColumns(PMT)
  assert.deepEqual(cols.map(c => [c.from, c.count]), [[1, 25], [26, 25], [51, 25], [76, 25], [101, 25], [126, 25]])
  const html = omrSheetHtml({ sections: PMT, testNo: 7, autoPrint: false })
  assert.equal(count(html, /class="q"/g), 150)
  assert.equal(count(html, /class="qb"/g), 30)                 // 6 columns × 5 boxes of 5 questions
  for (const n of [1, 25, 26, 75, 100, 126, 150]) assert.match(html, new RegExp(`<b>${n}</b>`))
  assert.match(html, /Mathematics/); assert.match(html, /Vocabulary/)
})

test('PMT sheet: name grid, roll number, test number and Sainik section', () => {
  const html = omrSheetHtml({ sections: PMT, testNo: 7, autoPrint: false })
  assert.equal(count(html, /class="bx"/g), 26 + 4)            // 26 name boxes + 4 roll-number boxes
  assert.equal(count(html, /class="nc"/g), 26 + 4)
  assert.equal(count(html, /class="tr"/g), 20)                // PMT 1 – 20
  assert.equal(count(html, /class="gc"/g), 5)                 // Sainik A – E
  assert.match(html, /GUIDANCE PRE MOCK TEST SERIES OMR SHEET FOR SAINIK/)
  assert.match(html, /SIGNATURE OF CANDIDATE/); assert.match(html, /SIGNATURE OF INVIGILATOR/)
})

test('the test number bubble is printed darkened for that test only (and can be left blank)', () => {
  const on = omrSheetHtml({ sections: PMT, testNo: 7, autoPrint: false })
  assert.equal(count(on, /class="b f"/g), 1)
  assert.match(on, /<b>7<\/b><i class="b f">/)
  const off = omrSheetHtml({ sections: PMT, testNo: 7, prefill: false, autoPrint: false })
  assert.equal(count(off, /class="b f"/g), 0)
})

test('sections longer than 25 continue in the next column; shorter ones keep their own column', () => {
  const cols = omrColumns([{ label: 'Mathematics', q: 50 }, { label: 'Intelligence', q: 25 }, { label: 'Quick', q: 12 }])
  assert.deepEqual(cols.map(c => [c.label, c.from, c.count]), [['Mathematics', 1, 25], ['Mathematics (contd.)', 26, 25], ['Intelligence', 51, 25], ['Quick', 76, 12]])
  const html = omrSheetHtml({ sections: [{ label: 'Quick', q: 12 }], autoPrint: false })
  assert.equal(count(html, /class="q"/g), 12); assert.equal(count(html, /class="qb"/g), 3)   // 5 + 5 + 2
})

test('labels are escaped', () => {
  const html = omrSheetHtml({ sections: [{ label: 'A & <B>', q: 1 }], title: '<script>x</script>', autoPrint: false })
  assert.doesNotMatch(html, /<script>x<\/script>/); assert.match(html, /A &amp; &lt;B&gt;/)
})
