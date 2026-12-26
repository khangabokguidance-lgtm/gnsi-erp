import test from 'node:test'
import assert from 'node:assert/strict'
import { inkCounts, findDivider, findCaptionCut, optionColumns, inkBox, planSplit, findOptionRuns, planSeriesPage, frameSpan, tightFrames, planStackedPage, detectFigurePage, figureIssues } from '../src/lib/stripSplit.js'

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

// A Navodaya-style series page: banner on top, question strips on the left, a divider, four answer figures with captions on the right, footer bar.
test('planSeriesPage cuts one question strip and four answer figures per row, ignoring banner, headings and footer', () => {
  const w = 1000, h = 1260, lum = new Uint8Array(w * h).fill(255)
  const fill = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) lum[y * w + x] = 0 }
  const box = (x0, y0, x1, y1) => { fill(x0, y0, x1, y0 + 1); fill(x0, y1 - 1, x1, y1); fill(x0, y0, x0 + 1, y1); fill(x1 - 1, y0, x1, y1) }
  fill(496, 150, 498, 1215); fill(90, 5, 900, 40); fill(90, 1216, 900, 1245); fill(290, 160, 330, 172); fill(690, 160, 730, 172)
  for (let i = 0; i < 9; i++) {
    const y0 = 185 + 113 * i
    fill(128, y0 + 30, 142, y0 + 45)
    for (let k = 0; k < 4; k++) box(165 + 74 * k, y0, 165 + 74 * (k + 1), y0 + 74)
    for (let k = 0; k < 4; k++) { const x0 = 528 + 95 * k; box(x0, y0, x0 + 74, y0 + 74); fill(x0 + 28, y0 + 84, x0 + 46, y0 + 94) }
  }
  const p = planSeriesPage(lum, w, h)
  assert.equal(p.found, 9)
  assert.ok(p.divider >= 495 && p.divider <= 499)
  for (const r of p.rows) {
    assert.ok(r.exact)
    assert.equal(r.options.length, 4)
    assert.ok(r.question.x0 >= 150 && r.question.x1 <= 480, 'the strip, without the printed number')
    assert.ok(r.options.every(o => o.x0 > 500))
  }
})

test('option boxes stop at the frame, so printed "(1)" captions right under it are not kept', () => {
  const w = 400, h = 140, lum = new Uint8Array(w * h).fill(255)
  const fill = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) lum[y * w + x] = 0 }
  const cols = []
  for (let k = 0; k < 4; k++) { const x0 = 20 + 90 * k; fill(x0, 10, x0 + 70, 11); fill(x0, 80, x0 + 70, 81); fill(x0, 10, x0 + 1, 81); fill(x0 + 69, 10, x0 + 70, 81); fill(x0 + 30, 84, x0 + 40, 94); cols.push([x0 - 6, x0 + 76]) }   // caption starts 2 rows under the frame
  const span = frameSpan(lum, w, cols[0][0], cols[0][1], 0, h)
  assert.equal(span.y0, 10); assert.equal(span.y1, 82)
  const { top, bottom } = tightFrames(lum, w, cols, 0, 100)
  assert.ok(top >= 7 && top <= 10, 'top ' + top)
  assert.ok(bottom >= 82 && bottom <= 85, 'bottom ' + bottom)
})

// ── framed-grid pages (Radian / Navodaya "Problem Figure + Answer Figures" rows) ──
import { planFramePage } from '../src/lib/stripSplit.js'
function framedPage({ w = 1400, h = 900, cols = [60, 750], rows = [80, 280, 480], f = 100, skew = [0, 0] } = {}) {
  const lum = new Uint8Array(w * h).fill(255)
  const line = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  const box = (x, y) => { line(x, y, x + f + 3, y + 3); line(x, y + f, x + f + 3, y + f + 3); line(x, y, x + 3, y + f + 3); line(x + f, y, x + f + 3, y + f + 3) }
  cols.forEach((cx, ci) => rows.forEach((ry, ri) => {
    const dx = skew[ci] * ri
    box(cx + dx, ry)                                               // problem figure
    for (let k = 0; k < 4; k++) box(cx + dx + f + 25 + k * f, ry)  // four answer figures, touching each other
    line(cx + dx + 20, ry + 40, cx + dx + 60, ry + 44)             // a stroke inside the problem figure
  }))
  return { lum, w, h }
}

test('framed page: two columns of three rows, in reading order', () => {
  const { lum, w, h } = framedPage()
  const r = planFramePage(lum, w, h)
  assert.equal(r.found, 6)
  assert.equal(r.columns, 2)
  assert.ok(r.rows.every(x => x.exact && x.options.length === 4))
  assert.ok(r.rows[0].question.x0 < 100 && r.rows[3].question.x0 > 700, 'left column first, then right')
  assert.ok(r.rows[0].question.y0 < r.rows[1].question.y0 && r.rows[1].question.y0 < r.rows[2].question.y0)
})

test('framed page: option boxes are same-size and lie right of the question box', () => {
  const { lum, w, h } = framedPage()
  const r = planFramePage(lum, w, h).rows[0]
  const sizes = r.options.map(o => [o.x1 - o.x0, o.y1 - o.y0].join('x'))
  assert.equal(new Set(sizes).size, 1)
  assert.ok(r.options[0].x0 > r.question.x1 - 5)
  for (let i = 1; i < 4; i++) assert.ok(r.options[i].x0 > r.options[i - 1].x0)
})

test('framed page: rows that sit a few pixels off each other are still found', () => {
  const { lum, w, h } = framedPage({ skew: [0, 7] })
  assert.equal(planFramePage(lum, w, h).found, 6)
})

test('framed page: a single column works; a page that is not a framed grid gives nothing', () => {
  const one = framedPage({ cols: [100], rows: [100, 330, 560] })
  assert.equal(planFramePage(one.lum, one.w, one.h).found, 3)
  const blank = new Uint8Array(800 * 600).fill(255)
  assert.equal(planFramePage(blank, 800, 600).found, 0)
  const s = strip()
  assert.equal(planFramePage(s.lum, s.w, s.h).found, 0)
})

test('framed page: a worked example set far above the numbered rows is left out', () => {
  const { lum, w, h } = framedPage({ w: 800, h: 1300, cols: [100], rows: [60, 450, 620, 790, 960] })   // example, then a long gap of text, then 4 questions
  const r = planFramePage(lum, w, h)
  assert.equal(r.found, 4)
  assert.ok(r.rows[0].question.y0 > 400)
  assert.equal(planFramePage(...(p => [p.lum, p.w, p.h])(framedPage({ cols: [100], rows: [100, 330, 560] }))).found, 3)   // evenly spaced rows: nothing dropped
})

// A column page: heading, one boxed question figure, heading, four boxed answers (the last touching the page edge), captions — twice.
function stacked({ w = 800, h = 900 } = {}) {
  const lum = new Uint8Array(w * h).fill(255)
  const rect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  const box = (x0, y0, x1, y1) => { rect(x0, y0, x1, y0 + 3); rect(x0, y1 - 3, x1, y1); rect(x0, y0, x0 + 3, y1); rect(x1 - 3, y0, x1, y1); rect(x0 + 20, y0 + 20, x0 + 60, y0 + 24) }
  for (const top of [0, 440]) {
    rect(40, top + 10, 300, top + 24)                         // "Question Figure" heading
    box(60, top + 40, 190, top + 170)                         // question figure
    rect(40, top + 190, 300, top + 204)                       // "Answer Figures" heading
    for (let i = 0; i < 4; i++) box(60 + i * 160, top + 220, Math.min(w, 190 + i * 160) , top + 350)
    rect(100, top + 365, 130, top + 380)                      // captions
  }
  return { lum, w, h }
}
test('a column page gives question, answers, question, answers — every answer picture has ink', () => {
  const { lum, w, h } = stacked()
  const r = planStackedPage(lum, w, h)
  assert.equal(r.stacked, true)
  assert.deepEqual(r.items.map(i => i.kind), ['q', 'a', 'q', 'a'])
  for (const it of r.items.filter(i => i.kind === 'a')) {
    assert.equal(it.options.length, 4)
    it.options.forEach(o => { let n = 0; for (let y = o.y0; y < o.y1; y++) for (let x = o.x0; x < o.x1; x++) if (lum[y * w + x] < 150) n++; assert.ok(n > 300, 'option picture is not blank') })
  }
})
test('a page with the question beside its answers is not a column page', () => {
  const { lum, w, h } = strip({ div: 200 })
  assert.equal(planStackedPage(lum, w, h).stacked, false)
})

// Rows with a heading touching the boxes and a page-border rule down the right edge (a scanned model-paper page).
test('series rows survive a page-border rule and a heading touching the boxes', () => {
  const w = 800, h = 700, lum = new Uint8Array(w * h).fill(255)
  const rect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  const box = (x0, y0, x1, y1) => { rect(x0, y0, x1, y0 + 3); rect(x0, y1 - 3, x1, y1); rect(x0, y0, x0 + 3, y1); rect(x1 - 3, y0, x1, y1); rect(x0 + 15, y0 + 20, x0 + 50, y0 + 24) }
  rect(790, 0, 792, h)                                            // the page border
  for (const top of [20, 250, 480]) {
    for (let k = 0; k < 8; k++) rect(120 + k * 14, top, 128 + k * 14, top + 16)       // "Answer Figures" heading letters
    box(60, top + 30, 190, top + 160)                              // question figure
    for (let i = 0; i < 4; i++) box(300 + i * 120, top + 17, 300 + i * 120 + 100, top + 147)   // answers, top edge right under the heading
    rect(340, top + 175, 360, top + 189)                           // captions
  }
  const r = planSeriesPage(lum, w, h)
  assert.equal(r.rows.length, 3)
  for (const row of r.rows) row.options.forEach(o => { let n = 0; for (let y = o.y0; y < o.y1; y++) for (let x = o.x0; x < o.x1; x++) if (lum[y * w + x] < 150) n++; assert.ok(n > 300) })
})

test('smart detector names the layout and flags a blank option', () => {
  const { lum, w, h } = stacked()
  const d = detectFigurePage(lum, w, h)
  assert.equal(d.layout, 'stacked')
  const a = d.items.find(i => i.kind === 'a'), q = d.items.find(i => i.kind === 'q')
  const ok = figureIssues(lum, w, h, { question: q.box, options: a.options })
  assert.deepEqual(ok.issues, [])
  // wipe option D: it must be reported as blank
  const o = a.options[3]; for (let y = o.y0; y < o.y1; y++) for (let x = o.x0; x < o.x1; x++) lum[y * w + x] = 255
  const bad = figureIssues(lum, w, h, { question: q.box, options: a.options })
  assert.deepEqual(bad.blank, [false, false, false, true])
  assert.ok(bad.issues.some(t => /option D looks blank/.test(t)))
})
test('a strip page is detected as the series layout', () => {
  const { lum, w, h } = strip({ div: 200 })
  assert.equal(detectFigurePage(lum, w, h).layout === 'stacked', false)
})

// ── boxed series pages: four question boxes, then four smaller answer boxes, row after row ──
import { planBoxSeriesPage } from '../src/lib/stripSplit.js'
function boxedPage(rows = 3, { answers = 4 } = {}) {
  const w = 1000, h = 1300, lum = new Uint8Array(w * h).fill(255)
  const fill = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  const box = (x0, y0, x1, y1) => { fill(x0, y0, x1, y0 + 2); fill(x0, y1 - 2, x1, y1); fill(x0, y0, x0 + 2, y1); fill(x1 - 2, y0, x1, y1) }
  for (let r = 0; r < rows; r++) {
    const y = 100 + r * 200
    for (let k = 0; k < 4; k++) box(80 + k * 90, y, 80 + k * 90 + 92, y + 92)          // question boxes touch: one strip
    for (let k = 0; k < answers; k++) { box(560 + k * 90, y, 560 + k * 90 + 70, y + 70); fill(560 + k * 90 + 25, y + 85, 560 + k * 90 + 45, y + 97) }   // answers stand apart, "(1)" below
    fill(100, y + 30, 140, y + 33)                                                      // a figure inside the first box
    fill(40, y + 5, 55, y + 20)                                                         // the question number
  }
  return { lum, w, h }
}

test('boxed series page: each row gives one question strip and four options', () => {
  const { lum, w, h } = boxedPage()
  const det = detectFigurePage(lum, w, h)
  assert.equal(det.layout, 'boxes')
  assert.equal(det.rows.length, 3)
  const r = det.rows[0]
  assert.ok(r.question.x0 <= 80 && r.question.x1 >= 442 && r.question.x1 < 560, 'all four question boxes, no answer')
  assert.equal(r.options.length, 4)
  assert.ok(r.options.every(o => o.y1 < 182), 'the "(1)" captions are not kept')
})

test('boxed series page: a row without eight boxes is counted, not guessed', () => {
  const { lum, w, h } = boxedPage(2, { answers: 3 })
  const p = planBoxSeriesPage(lum, w, h)
  assert.equal(p.found, 0)
  assert.equal(p.odd, 2)
})
