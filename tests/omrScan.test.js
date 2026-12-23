import test from 'node:test'
import assert from 'node:assert/strict'
import { MARK, markY, findMarks, fitAffine, apply, grayOf, chooseChannel, alignSheet, readSheet, scanPage, discMean, redOf } from '../src/lib/omrScan.js'

// ── a tiny synthetic scanner: draws a sheet (timing marks, pink bubble rings, pen marks) through a known sheet-mm → pixel map ──
const layout = (() => {
  const bubbles = []
  for (let q = 1; q <= 6; q++) 'ABCD'.split('').forEach((v, i) => bubbles.push({ k: 'a', q, v, x: 30 + i * 6, y: 140 + q * 8 }))          // answers 1–6
  for (let c = 0; c < 4; c++) for (let d = 0; d < 10; d++) bubbles.push({ k: 'r', c, v: String(d), x: 150 + c * 8, y: 40 + d * 4 })      // roll number: 4 digits
  for (let c = 0; c < 3; c++) for (let l = 0; l < 4; l++) bubbles.push({ k: 'n', c, v: 'ABCD'[l], x: 30 + c * 6, y: 40 + l * 4 })        // 3 name letters
  return { bubbles }
})()

function render({ lay = layout, w = 940, h = 1330, T, marked = new Set(), partial = new Set(), pen = [20, 30, 160], pink = true, noisy = false, gray = false, cutRight = 0, feed = 0 }) {
  const inv = (() => { const det = T.a * T.e - T.b * T.d; return (u, v) => [(T.e * (u - T.c) - T.b * (v - T.f)) / det, (-T.d * (u - T.c) + T.a * (v - T.f)) / det] })()
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255)
  const key = b => `${b.k}${b.q ?? b.c}${b.v}`
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
    const [x, y] = inv(u, v - feed * S * Math.sin((2 * Math.PI * v) / h)); let col = null      // feed: mm the scanner pulled the paper unevenly
    // timing marks
    if ((x >= 3.2 && x <= 6.4) || (x >= 203.6 && x <= 206.8)) { const k = (y - MARK.y0) / MARK.pitch; if (y >= MARK.y0 && y <= MARK.y0 + MARK.pitch * MARK.count && k - Math.floor(k) < 0.5 && !(x > 100 && Math.floor(k) >= MARK.count - cutRight)) col = [0, 0, 0] }
    if (!col && x > 20 && x < 190 && y > 35 && y < 200) {
      for (const b of lay.bubbles) {
        const dx = x - b.x, dy = y - b.y; if (Math.abs(dx) > 2 || Math.abs(dy) > 2) continue
        const d = Math.hypot(dx, dy), id = key(b)
        if (marked.has(id) && d < 1.3) { col = pen; break }
        if (partial.has(id) && d < 1.3 && dy < 0) { col = pen; break }
        if (pink && d > 1.3 && d < 1.55) { col = [230, 0, 126]; break }
      }
    }
    if (col) { const p = (v * w + u) * 4; rgba[p] = col[0]; rgba[p + 1] = col[1]; rgba[p + 2] = col[2] }
  }
  if (gray) for (let i = 0; i < w * h; i++) { const p = i * 4, y = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000; rgba[p] = rgba[p + 1] = rgba[p + 2] = y }
  if (noisy) for (let i = 0; i < rgba.length; i += 4) { const n = (((i * 2654435761) >>> 8) % 31) - 15; rgba[i] += n; rgba[i + 1] += n; rgba[i + 2] += n }
  return { rgba, w, h }
}
const S = 4.3                                                              // pixels per mm
const upright = (rot = 0, dx = 0, dy = 0) => { const c = Math.cos(rot) * S, s = Math.sin(rot) * S; return { a: c, b: -s, c: 12 + dx, d: s, e: c, f: 14 + dy } }
const upsideDown = () => ({ a: -S, b: 0, c: 12 + 210 * S, d: 0, e: -S, f: 14 + 297 * S })

test('affine fit recovers tilt, scale and shift from point pairs', () => {
  const T = { a: 4.2, b: -0.3, c: 15, d: 0.3, e: 4.2, f: 9 }
  const pairs = [[0, 0], [210, 0], [0, 297], [210, 297], [100, 150]].map(([x, y]) => ({ mm: [x, y], px: apply(T, x, y) }))
  const F = fitAffine(pairs)
  for (const k of ['a', 'b', 'c', 'd', 'e', 'f']) assert.ok(Math.abs(F[k] - T[k]) < 1e-6, k)
})

test('finds the 46 timing marks on each edge, even when the page is tilted', () => {
  const { rgba, w, h } = render({ T: upright(0.03, 6, -4) })
  const m = findMarks(grayOf(rgba, w, h), w, h)
  assert.equal(m.left.length, MARK.count); assert.equal(m.right.length, MARK.count)
  assert.ok(m.left[0].y < m.left[1].y)
})

test('reads marked answers, roll digits and name letters; blank and double marks are told apart', () => {
  const marked = new Set(['a1B', 'a2D', 'a3A', 'a3C', 'a5C', 'r00', 'r11', 'r20', 'r39', 'n0A', 'n2C'])        // Q3 has two marks, Q4 none; name column 1 is left blank
  const { rgba, w, h } = render({ T: upright(0.02, 3, 2), marked, partial: new Set(['a6D']) })
  const r = scanPage(rgba, w, h, layout)
  assert.equal(r.ok, true, r.error); assert.equal(r.channel, 'r')
  assert.deepEqual(r.answers, ['B', 'D', '*', '', 'C', 'D'])          // Q6: a half-filled bubble still counts
  assert.equal(r.roll, '0109'); assert.equal(r.name, 'A C')           // a blank column inside the name → a space
})

test('marks missing on one edge do not shift the answers on the far side by a row', () => {
  const far = { bubbles: [] }                                            // answers near the RIGHT edge, where a mis-numbered right edge hurts most
  for (let q = 1; q <= 6; q++) 'ABCD'.split('').forEach((v, i) => far.bubbles.push({ k: 'a', q, v, x: 150 + i * 6, y: 140 + q * 8 }))
  const marked = new Set(['a1B', 'a2D', 'a3A', 'a4C', 'a5C', 'a6D'])
  for (const cut of [3, 5]) {
    const { rgba, w, h } = render({ lay: far, T: upright(0.01, 3, 12), marked, cutRight: cut })      // last marks of the right edge lost, page a little low
    const r = scanPage(rgba, w, h, far)
    assert.equal(r.ok, true, r.error); assert.equal(r.flipped, false)
    assert.deepEqual(r.answers, ['B', 'D', 'A', 'C', 'C', 'D'], `cut ${cut}`)
  }
})

test('a box of answers that sits a little off the straight-line map is nudged onto its own rings', () => {
  const box = []; for (let q = 21; q <= 25; q++) 'ABCD'.split('').forEach((v, i) => box.push({ k: 'a', q, v, x: 60 + i * 6, y: 40 + (q - 20) * 3.7 }))
  const scanLayout = { bubbles: [...layout.bubbles, ...box] }
  const drawn = { bubbles: [...layout.bubbles, ...box.map(b => ({ ...b, x: b.x + 1.1, y: b.y + 1.5 }))] }     // that box is printed 1.1 mm right and 1.5 mm low (crease)
  const marked = new Set(['a21C', 'a22B', 'a23B', 'a24D', 'a25A', 'a1B', 'a2D'])
  const { rgba, w, h } = render({ lay: drawn, T: upright(0.005, 2, 1), marked })
  const r = scanPage(rgba, w, h, scanLayout)
  assert.equal(r.ok, true, r.error)
  assert.deepEqual(r.answers.slice(20, 25), ['C', 'B', 'B', 'D', 'A']); assert.deepEqual(r.answers.slice(0, 2), ['B', 'D'])
})

test('an unevenly fed page is followed mark by mark, never renumbered off the sheet', () => {
  // answers in rows 3.1 mm apart (two rows = one edge mark) high on the page, where a shifted numbering can look better than the true one
  const tight = { bubbles: [] }
  for (let q = 1; q <= 10; q++) 'ABCD'.split('').forEach((v, i) => tight.bubbles.push({ k: 'a', q, v, x: 60 + i * 6, y: 58 + q * 3.1 }))
  const want = ['B', 'D', 'A', 'C', 'C', 'D', 'A', 'B', 'D', 'C'], marked = new Set(want.map((v, i) => `a${i + 1}${v}`))
  for (const feed of [-2, -1.5, -1, 1, 1.5, 2]) {
    const { rgba, w, h } = render({ lay: tight, T: upright(0.005, 2, 1), marked, feed })
    const r = scanPage(rgba, w, h, tight)
    assert.equal(r.ok, true, `feed ${feed}: ${r.error}`)
    assert.deepEqual(r.answers, want, `feed ${feed}`)
  }
})

test('a sheet scanned upside down is turned the right way round', () => {
  const marked = new Set(['a1A', 'a2B', 'a4D', 'a5C', 'r01'])
  const { rgba, w, h } = render({ T: upsideDown(), marked })
  const r = scanPage(rgba, w, h, layout)
  assert.equal(r.ok, true, r.error); assert.equal(r.flipped, true)
  assert.deepEqual(r.answers.slice(0, 5), ['A', 'B', '', 'D', 'C']); assert.equal(r.roll[0], '1')
})

test('black-and-white scans and noise are fine', () => {
  const marked = new Set(['a1C', 'a2A', 'a3D', 'a4B'])
  const { rgba, w, h } = render({ T: upright(-0.015, -5, 4), marked, gray: true, noisy: true, pen: [10, 10, 10] })
  assert.equal(chooseChannel(rgba, w, h), 'gray')
  const r = scanPage(rgba, w, h, layout)
  assert.equal(r.ok, true, r.error); assert.deepEqual(r.answers.slice(0, 4), ['C', 'A', 'D', 'B'])
})

test('a very light mark is not counted but is listed for a look', () => {
  const { rgba, w, h } = render({ T: upright(), marked: new Set(['a1A']), pen: [190, 190, 190] })
  const r = scanPage(rgba, w, h, layout)
  assert.equal(r.answers[0], ''); assert.ok(r.faint.includes(1))
})

test('a page with no edge marks is refused with a helpful message', () => {
  const w = 600, h = 800, rgba = new Uint8ClampedArray(w * h * 4).fill(255)
  const r = scanPage(rgba, w, h, layout)
  assert.equal(r.ok, false); assert.match(r.error, /edge marks/)
})

test('disc mean: a filled bubble is much darker than the paper', () => {
  const { rgba, w, h } = render({ T: upright(), marked: new Set(['a1A']) }), red = redOf(rgba, w, h), T = upright()
  const filled = discMean(red, w, h, T, layout.bubbles[0].x, layout.bubbles[0].y), empty = discMean(red, w, h, T, layout.bubbles[1].x, layout.bubbles[1].y)
  assert.ok(filled < 60 && empty > 230, `${filled} ${empty}`)
})

test('a dim photo (marks only mid-grey) is still aligned and read', () => {
  const { rgba, w, h } = render({ T: upright(0.01, 2, 2), marked: new Set(['a1B', 'a2D']) })
  for (let i = 0; i < rgba.length; i += 4) for (let c = 0; c < 3; c++) rgba[i + c] = 90 + rgba[i + c] * 0.45     // black becomes ~90–135 grey
  const r = scanPage(rgba, w, h, layout)
  assert.equal(r.ok, true, r.error); assert.deepEqual(r.answers.slice(0, 2), ['B', 'D'])
})

test('a timing mark lost in the middle does not shift the others', () => {
  const T = upright(0.01, 2, 2), { rgba, w, h } = render({ T, marked: new Set(['a1B', 'a2D']) })
  const [u, v] = apply(T, MARK.xl + 1.5, markY(20))
  for (let y = Math.round(v - 8); y <= v + 8; y++) for (let x = Math.round(u - 10); x <= u + 10; x++) { const p = (y * w + x) * 4; rgba[p] = rgba[p + 1] = rgba[p + 2] = 255 }
  const r = scanPage(rgba, w, h, layout)
  assert.equal(r.ok, true, r.error); assert.ok(r.fitError < 0.3, 'fit ' + r.fitError); assert.deepEqual(r.answers.slice(0, 2), ['B', 'D'])
})
