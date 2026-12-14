// Redraw: a tilted figure is straightened, and a black-and-white drawing is traced into an SVG with a white background.
import test from 'node:test'
import assert from 'node:assert/strict'
import { skewAngle, binarize, traceSvg, dropEdgeBlobs } from '../src/lib/figRedraw.js'

function square(w, h, deg) {   // the outline of a square turned by deg
  const g = new Uint8ClampedArray(w * h).fill(255), a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  for (let t = -60; t <= 60; t += 0.25) for (const [x, y] of [[t, -60], [t, 60], [-60, t], [60, t]]) for (let d = -1; d <= 1; d++) {
    const px = Math.round(w / 2 + (x + (y === 60 || y === -60 ? 0 : d)) * c - (y + (y === 60 || y === -60 ? d : 0)) * s), py = Math.round(h / 2 + (x) * s + (y) * c)
    if (px >= 0 && px < w && py >= 0 && py < h) g[py * w + px] = 0
  }
  return g
}

test('a square turned by 3° is found to be turned by 3°', () => {
  assert.equal(skewAngle(square(200, 200, 3), 200, 200), 3)
  assert.equal(skewAngle(square(200, 200, -4), 200, 200), -4)
  assert.equal(skewAngle(square(200, 200, 0), 200, 200), 0)
})

test('a drawing is traced into a black-on-white SVG', () => {
  const svg = traceSvg(binarize(square(120, 120, 0), 120, 120))
  assert.match(svg, /^<svg [^>]*><rect width="100%" height="100%" fill="#fff"\/>/)
  assert.match(svg, /fill="rgb\(0,0,0\)"/)
})

test('a solid dark patch on the edge goes, a frame drawn to the edge stays', () => {
  const w = 60, h = 40, g = new Uint8ClampedArray(w * h).fill(255)
  for (let y = 0; y < h; y++) for (let x = 52; x < w; x++) g[y * w + x] = 0          // page-edge shadow on the right
  for (let x = 0; x < 40; x++) { g[x] = 0; g[(h - 1) * w + x] = 0 }                    // frame lines along the top and bottom edge
  for (let y = 0; y < h; y++) { g[y * w] = 0; g[y * w + 39] = 0 }
  dropEdgeBlobs(g, w, h)
  assert.equal(g[20 * w + 55], 255); assert.equal(g[0], 0); assert.equal(g[20 * w + 39], 0)
})
