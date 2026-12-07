import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planVennPage } from '../src/lib/vennPage.js'

// A synthetic page: a line of "text", then a ruled 2 × 2 box with a dot in every cell.
const page = (w = 600, h = 800) => {
  const lum = new Uint8Array(w * h).fill(255)
  const fill = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  for (let x = 60; x < 400; x += 14) fill(x, 100, x + 9, 112)          // question text
  const bx0 = 80, bx1 = 520, by0 = 140, by1 = 460, mx = 300, my = 300
  for (const y of [by0, my, by1]) fill(bx0, y, bx1, y + 2)              // rules
  for (const x of [bx0, mx, bx1]) fill(x, by0, x + 2, by1 + 2)
  for (const [cx, cy] of [[190, 220], [410, 220], [190, 380], [410, 380]]) fill(cx - 20, cy - 20, cx + 20, cy + 20)   // diagrams
  return { lum, w, h }
}

test('a ruled 2 × 2 box becomes one question with four options in reading order', () => {
  const { lum, w, h } = page()
  const r = planVennPage(lum, w, h)
  assert.equal(r.items.length, 1)
  const it = r.items[0]
  assert.ok(it.question && it.question.y1 <= 140 && it.question.y0 <= 100)
  assert.equal(it.options.length, 4)
  const mid = o => [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2]
  assert.deepEqual(it.options.map(mid).map(([x, y]) => [Math.round(x), Math.round(y)]), [[190, 220], [410, 220], [190, 380], [410, 380]])
})

test('a page without ruled boxes gives nothing', () => {
  const w = 300, h = 300, lum = new Uint8Array(w * h).fill(255)
  assert.equal(planVennPage(lum, w, h).items.length, 0)
})

test('a "Directions" set: numbered one-line questions under a box share that box', () => {
  const w = 600, h = 1200, lum = new Uint8Array(w * h).fill(255)
  const fill = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  const grid = (y0, y1) => {
    const my = (y0 + y1) >> 1
    for (const y of [y0, my, y1]) fill(80, y, 520, y + 2)
    for (const x of [80, 300, 520]) fill(x, y0, x + 2, y1 + 2)
    for (const [cx, cy] of [[190, y0 + 40], [410, y0 + 40], [190, my + 40], [410, my + 40]]) fill(cx - 15, cy - 15, cx + 15, cy + 15)
  }
  for (let x = 60; x < 500; x += 14) fill(x, 60, x + 9, 72)                       // directions text
  grid(100, 400)
  for (let i = 0; i < 3; i++) { const y = 440 + i * 30; fill(60, y, 80, y + 12); for (let x = 130; x < 400; x += 14) fill(x, y, x + 9, y + 12) }   // "11.   words"
  const qy = 560; fill(60, qy, 80, qy + 12); for (let x = 130; x < 500; x += 14) fill(x, qy, x + 9, qy + 12)   // the next question
  grid(600, 900)
  const r = planVennPage(lum, w, h)
  assert.equal(r.items.length, 4)                     // three set questions + the last question
  assert.ok(r.items.slice(0, 3).every(it => it.directions && it.options[0].y0 < 400))
  assert.ok(!r.items[3].directions && r.items[3].options[0].y0 > 600)
})
