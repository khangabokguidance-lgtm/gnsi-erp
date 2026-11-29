import test from 'node:test'
import assert from 'node:assert/strict'
import { MM, readStyle, WP_DEFAULTS, geometry, paginate, optionLayout, sheetCss, FONTS } from '../src/lib/wordLayout.js'

test('A4 geometry follows the margin and columns', () => {
  const g = geometry(readStyle({ margin: 'normal', cols: 1 }))
  assert.equal(Math.round(g.pageW / MM), 210); assert.equal(Math.round(g.pageH / MM), 297); assert.equal(Math.round(g.colW / MM), 174)
  const g2 = geometry(readStyle({ margin: 'narrow', cols: 2 })); assert.ok(g2.colW < g.colW / 1.7 + 30 && g2.colW > 0)
  assert.ok(geometry(readStyle({ margin: 'wide' })).bodyH < g.bodyH)
})

test('style is read safely and clamped', () => {
  assert.deepEqual(readStyle('not json'), WP_DEFAULTS)
  const s = readStyle({ font: 'Comic Sans', size: 99, cols: 7, line: 0, align: 'x', margin: 'huge', opts: 'zzz', zoom: 5 })
  assert.equal(s.font, 'Times New Roman'); assert.equal(s.size, 20); assert.equal(s.cols, 1); assert.equal(s.margin, 'normal'); assert.equal(s.opts, 'auto'); assert.equal(s.zoom, 40); assert.equal(s.align, 'left'); assert.ok(s.line >= 1)
  assert.equal(readStyle({ font: FONTS[1][0], boldQ: 1 }).boldQ, true)
})

test('pagination: blocks fill a page, then start the next; nothing is lost or split', () => {
  const p = paginate([100, 100, 100, 100, 100], 250, 1)
  assert.deepEqual(p.map(x => x.cols[0]), [[0, 1], [2, 3], [4]])
  assert.equal(p.flatMap(x => x.cols[0]).length, 5)
  assert.deepEqual(paginate([300], 250, 1).map(x => x.cols[0]), [[0]])                 // taller than a column: alone
  assert.deepEqual(paginate([], 250, 1), [{ cols: [[]] }])                              // an empty paper is still one page
})

test('two columns fill column by column, left then right, then the next page', () => {
  const p = paginate([100, 100, 100, 100, 100, 100, 100], 250, 2)
  assert.deepEqual(p.map(x => x.cols), [[[0, 1], [2, 3]], [[4, 5], [6]]])
})

test('the first column can be shorter (a title banner above it)', () => {
  assert.deepEqual(paginate([100, 100, 100], 250, 1, 60).map(x => x.cols[0]), [[0], [1, 2]])
})

test('option layout and css', () => {
  assert.equal(optionLayout([3, 5, 2, 4]), 'four'); assert.equal(optionLayout([20, 4]), 'two'); assert.equal(optionLayout([40]), 'one'); assert.equal(optionLayout([3], 'one'), 'one')
  assert.match(sheetCss(readStyle({ font: 'Arial', size: 14 })), /font-family:Arial.*font-size:14pt/)
})

test('with two columns the banner shortens both columns of the first page', () => {
  assert.deepEqual(paginate([100, 100, 100, 100], 250, 2, 100).map(x => x.cols), [[[0], [1]], [[2, 3], []]])
})
