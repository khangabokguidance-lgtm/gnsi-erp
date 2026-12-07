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
