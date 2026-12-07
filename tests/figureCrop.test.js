import test from 'node:test'
import assert from 'node:assert/strict'
import { trimBox, edgeBox } from '../src/lib/figureCrop.js'

const img = (w, h, dark) => { const p = new Uint8ClampedArray(w * h * 4).fill(255); dark.forEach(([x, y]) => { const i = (y * w + x) * 4; p[i] = p[i + 1] = p[i + 2] = 0 }); return p }

test('trims the white margin round the drawing, keeping a small pad', () => {
  assert.deepEqual(trimBox(img(20, 10, [[5, 3], [9, 6]]), 20, 10, { pad: 1 }), { x: 4, y: 2, w: 7, h: 6 })
})
test('pad never runs past the picture edge', () => {
  assert.deepEqual(trimBox(img(10, 10, [[0, 0], [9, 9]]), 10, 10, { pad: 4 }), { x: 0, y: 0, w: 10, h: 10 })
})
test('an all-white picture has nothing to keep', () => assert.equal(trimBox(img(5, 5, []), 5, 5), null))
test('transparent pixels count as blank', () => {
  const p = new Uint8ClampedArray(4 * 4 * 4); const i = (2 * 4 + 1) * 4; p[i + 3] = 255
  assert.deepEqual(trimBox(p, 4, 4, { pad: 0 }), { x: 1, y: 2, w: 1, h: 1 })
})
test('edge crop by percentages; opposite sides always leave 2% of the picture', () => {
  assert.deepEqual(edgeBox(200, 100, { t: 10, r: 25, b: 0, l: 5 }), { x: 10, y: 10, w: 140, h: 90 })
  assert.deepEqual(edgeBox(100, 100, { l: 90 }), { x: 90, y: 0, w: 10, h: 100 })
  assert.deepEqual(edgeBox(100, 100, { l: 60, r: 60 }), { x: 60, y: 0, w: 2, h: 100 })
})
