import test from 'node:test'
import assert from 'node:assert/strict'
import { inkCounts, findDivider, findCaptionCut, optionColumns, inkBox, planSplit, findOptionRuns } from '../src/lib/stripSplit.js'

// Draw a synthetic strip: question box on the left, a divider, four option boxes, caption text rows underneath.
function strip({ w = 1000, h = 250, div = 200, captions = true } = {}) {
  const lum = new Uint8Array(w * h).fill(255)
  const rect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  rect(div, 0, div + 2, h)                                   // divider line, full height
  rect(40, 30, 150, 140)                                     // question figure
  const colW = (w - div - 3) / 4
  for (let i = 0; i < 4; i++) {
    const x = Math.round(div + 3 + colW * i + 30)
    rect(x, 30, x + 90, 140)                                 // option figure
    if (captions) rect(x + 35, 200, x + 55, 214)             // "(A)" caption band
  }
  return { lum, w, h }
}

test('finds the divider line', () => {
  const { lum, w, h } = strip()
  const { colInk } = inkCounts(lum, w, h)
  const d = findDivider(colInk, h)
  assert.ok(d >= 199 && d <= 202, 'divider at ' + d)
})

test('no divider when the picture has none', () => {
  const w = 400, h = 100, lum = new Uint8Array(w * h).fill(255)
  for (let y = 20; y < 60; y++) for (let x = 100; x < 140; x++) lum[y * w + x] = 0
  assert.equal(findDivider(inkCounts(lum, w, h).colInk, h), null)
})

test('finds where the printed captions start', () => {
  const { lum, w, h } = strip()
  const rows = new Array(h).fill(0)
  for (let y = 0; y < h; y++) for (let x = 205; x < w; x++) if (lum[y * w + x] < 150) rows[y]++
  const cut = findCaptionCut(rows)
  assert.ok(cut >= 140 && cut <= 200, 'cut at ' + cut)
})

test('keeps the whole height when there are no captions', () => {
  const { lum, w, h } = strip({ captions: false })
  const rows = new Array(h).fill(0)
  for (let y = 0; y < h; y++) for (let x = 205; x < w; x++) if (lum[y * w + x] < 150) rows[y]++
  // figures end at 140 followed by blank rows: that trailing blank is not a caption band
  assert.equal(findCaptionCut(rows), h)
})

test('four equal option columns', () => {
  const c = optionColumns(100, 500)
  assert.deepEqual(c, [[100, 200], [200, 300], [300, 400], [400, 500]])
})

test('inkBox pads and clips', () => {
  const w = 50, lum = new Uint8Array(w * 50).fill(255)
  lum[10 * w + 10] = 0
  assert.deepEqual(inkBox(lum, w, 0, 50, 0, 50, 3), { x0: 7, x1: 14, y0: 7, y1: 14 })
  assert.equal(inkBox(new Uint8Array(100).fill(255), 10, 0, 10, 0, 10), null)
})

test('plan: question box, four equal-height option boxes, captions dropped', () => {
  const { lum, w, h } = strip()
  const p = planSplit(lum, w, h)
  assert.ok(p.detected.divider && p.detected.caption)
  assert.ok(p.cut < 200)
  assert.equal(p.options.length, 4)
  assert.ok(p.options.every(o => o.y0 === p.options[0].y0 && o.y1 === p.options[0].y1))
  assert.ok(p.question.x1 <= p.divider)
  assert.ok(p.options[0].x0 > p.divider)
})

test('manual overrides win over detection', () => {
  const { lum, w, h } = strip()
  const p = planSplit(lum, w, h, { dividerX: 300, cutY: 180 })
  assert.equal(p.divider, 300); assert.equal(p.cut, 180)
})

test('option frames: specks are ignored and touching frames are split', () => {
  const w = 1000, h = 200, lum = new Uint8Array(w * h).fill(255)
  const rect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  rect(204, 20, 206, 150)                       // speck right after the divider
  rect(300, 20, 400, 150); rect(500, 20, 700, 150); rect(800, 20, 900, 150)   // middle run is two frames side by side
  const runs = findOptionRuns(lum, w, 203, 150, 6)
  assert.equal(runs.length, 4)
  assert.ok(runs[1][1] <= runs[2][0] + 1)
})

// ── a whole page of figure questions ──
import { findRows, fourFrames, planPage } from '../src/lib/stripSplit.js'
function page(w, h, rows, { touching = false, noNumber = false } = {}) {
  const lum = new Uint8Array(w * h).fill(255)
  const rect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  rows.forEach((top, i) => {
    if (!noNumber) rect(20, top + 40, 40, top + 56)                         // the question number
    ;[80, 200, 320, 440].forEach(x => { rect(x, top, x + (touching ? 120 : 100), top + 100); rect(x + 35, top + 108, x + 65, top + 116) })   // frame + caption
  })
  return lum
}
test('a page: five rows with captions, number and four frames each', () => {
  const lum = page(600, 800, [60, 200, 340, 480, 620]), p = planPage(lum, 600, 800)
  assert.equal(p.found, 5)
  for (const r of p.rows) { assert.equal(r.exact, true); assert.equal(r.options.length, 4); assert.ok(r.options[0].x0 >= 70 && r.options[0].x1 <= 200) }
  assert.ok(p.rows[0].options[0].y1 <= 175, 'captions are cut off')   // frame ends at 160, caption would run to 176
})
test('a thin band at the very top (the previous page’s captions) is not a row', () => {
  const lum = page(600, 800, [100, 240, 380]); for (let y = 10; y < 18; y++) for (let x = 100; x < 130; x++) lum[y * 600 + x] = 0
  assert.equal(planPage(lum, 600, 800).found, 3)
})
test('rows without a number, and frames that touch, still give four options', () => {
  assert.equal(planPage(page(600, 800, [60, 200]), 600, 800).rows.every(r => r.options.length === 4), true)
  const t = planPage(page(600, 800, [100, 260], { noNumber: true, touching: true }), 600, 800)
  assert.equal(t.found, 2); assert.equal(t.rows[0].options.length, 4)
})
test('findRows / fourFrames basics', () => {
  assert.deepEqual(findRows(new Array(100).fill(0)), [])
  assert.equal(fourFrames([[0, 5], [50, 100]], 10), null); assert.equal(fourFrames([[0, 100], [150, 400]], 10).exact, false)
  assert.equal(fourFrames([[10, 30], [50, 120], [140, 210], [230, 300], [320, 390]], 10).frames.length, 4)
})
