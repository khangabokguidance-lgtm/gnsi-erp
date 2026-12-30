import test from 'node:test'
import assert from 'node:assert/strict'
import { planFourBoxPage } from '../src/lib/stripSplit.js'

// A synthetic odd-one-out page: two columns of rows, each row four boxed figures. Touching boxes share one border line.
function page({ touching = true, table = false, rows = 3 } = {}) {
  const w = 1200, h = 1600, lum = new Uint8Array(w * h).fill(255)
  const rect = (x0, y0, x1, y1) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) lum[y * w + x] = 0 }
  const frame = (x0, y0, x1, y1, t = 3) => { rect(x0, y0, x1, y0 + t); rect(x0, y1 - t, x1, y1); rect(x0, y0, x0 + t, y1); rect(x1 - t, y0, x1, y1) }
  const S = 120, gap = touching ? 0 : 20
  for (const cx of [60, 640]) for (let r = 0; r < rows; r++) {
    const y = 100 + r * 220
    for (let k = 0; k < 4; k++) { const x = cx + k * (S + gap); frame(x, y, x + S + (touching ? 3 : 0), y + S); rect(x + 40, y + 40, x + 80, y + 80) }
    rect(cx + 50, y + S + 20, cx + 70, y + S + 34)                          // "(1)" caption band
  }
  if (table) { frame(60, 1300, 1140, 1420); for (let x = 60; x < 1140; x += 108) rect(x, 1300, x + 3, 1420); rect(60, 1360, 1140, 1363) }
  return { lum, w, h }
}

test('reads touching rows of four boxes in two columns, left column first', () => {
  const { lum, w, h } = page()
  const r = planFourBoxPage(lum, w, h)
  assert.equal(r.found, 6)
  assert.ok(r.rows[0].options[0].x0 < 100 && r.rows[2].options[0].x0 < 100 && r.rows[3].options[0].x0 > 600, 'reading order')
  for (const row of r.rows) { const ws = row.options.map(o => o.x1 - o.x0); assert.ok(Math.max(...ws) - Math.min(...ws) <= 6, 'equal boxes'); assert.ok(row.options[0].x1 <= row.options[1].x0 + 10) }
})

test('reads separate boxes too', () => {
  const { lum, w, h } = page({ touching: false })
  assert.equal(planFourBoxPage(lum, w, h).found, 6)
})

test('an answer-key table is not read as questions', () => {
  const { lum, w, h } = page({ table: true })
  assert.equal(planFourBoxPage(lum, w, h).found, 6)
})

test('a page with no boxes finds nothing', () => {
  const w = 600, h = 800, lum = new Uint8Array(w * h).fill(255)
  for (let y = 100; y < 140; y++) for (let x = 100; x < 400; x++) lum[y * w + x] = 0
  assert.equal(planFourBoxPage(lum, w, h).found, 0)
})
