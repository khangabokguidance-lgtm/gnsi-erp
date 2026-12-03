import test from 'node:test'
import assert from 'node:assert/strict'
import { fitDataUrl } from '../src/lib/imageFit.js'

const fake = (w, h) => 'x'.repeat(w * h / 10)          // a "data URL" whose size follows the area

test('scaled to the longest side first, then smaller until it fits', () => {
  const sizes = []
  const out = fitDataUrl(1000, 500, (w, h) => { sizes.push([w, h]); return fake(w, h) }, { max: 400, limit: 5000 })
  assert.deepEqual(sizes[0], [400, 200])                 // longest side 400
  assert.ok(out.length <= 5000 && sizes.length > 1)
})
test('a small picture is not enlarged, and it stops at the floor', () => {
  assert.deepEqual((() => { const s = []; fitDataUrl(100, 50, (w, h) => { s.push([w, h]); return 'x'.repeat(10) }, { max: 400 }); return s[0] })(), [100, 50])
  const s = []; fitDataUrl(2000, 2000, (w, h) => { s.push(Math.max(w, h)); return 'x'.repeat(999999) }, { max: 300, limit: 10, floor: 90 })
  assert.ok(s.at(-1) <= 90 && s.length < 12)
})
