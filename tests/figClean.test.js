// Figure clean-up: grey paper with a shadow becomes white, the drawing stays black, the empty border is cut off.
import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanGrey, isColourful } from '../src/lib/figClean.js'
import { optionsHtml } from '../src/lib/missionFoundationPaper.js'

function photo(w, h) {   // grey paper getting darker to the right (a shadow), a black square outline in the middle
  const a = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 200 - Math.round(60 * x / w)
    const inX = x >= 60 && x <= 140, inY = y >= 50 && y <= 130
    if ((inX && (y === 50 || y === 51 || y === 129 || y === 130)) || (inY && (x === 60 || x === 61 || x === 139 || x === 140))) v = 40
    a[y * w + x] = v
  }
  return a
}

test('grey paper and its shadow turn white, lines stay dark, the border is trimmed', () => {
  const w = 200, h = 180, { grey, box } = cleanGrey(photo(w, h), w, h)
  assert.equal(grey[10 * w + 10], 255); assert.equal(grey[10 * w + 190], 255); assert.equal(grey[90 * w + 100], 255)
  assert.ok(grey[50 * w + 100] < 60); assert.ok(grey[90 * w + 140] < 60)
  assert.ok(box.x > 40 && box.x < 60 && box.x + box.w > 140 && box.x + box.w < 165, JSON.stringify(box))
  assert.ok(box.y > 30 && box.y < 50 && box.y + box.h > 130 && box.y + box.h < 155, JSON.stringify(box))
})

test('a blank picture has no box', () => {
  const a = new Uint8Array(50 * 50).fill(230)
  assert.equal(cleanGrey(a, 50, 50).box, null)
})

test('a coloured chart is recognised and left alone', () => {
  const px = n => Array.from({ length: n }, (_, i) => (i % 5 === 0 ? [220, 40, 40, 255] : [255, 255, 255, 255])).flat()
  assert.equal(isColourful(Uint8Array.from(px(400))), true)
  assert.equal(isColourful(Uint8Array.from(Array.from({ length: 400 }, () => [120, 120, 120, 255]).flat())), false)
})

test('four picture options are set as four equal boxes', () => {
  const pic = '[[img:data:image/png;base64,AAAA]]'
  const html = optionsHtml(['A', 'B', 'C', 'D'].map(k => ({ k, text: pic })))
  assert.match(html, /^<div class="op pic">/)
  assert.match(optionsHtml(['A', 'B', 'C', 'D'].map(k => ({ k, text: 'one' }))), /class="op o2"/)
})

test('figures of a paper are listed once and swapped for print without touching the saved model', async () => {
  const { figureUrls, swapFigures } = await import('../src/lib/missionFoundationPaper.js')
  const F = 'data:image/png;base64,FIG', O = 'data:image/png;base64,OPT'
  const model = { sections: [{ items: [{ image_data: F, opts: [{ k: 'A', text: `[[img:${O}]]` }, { k: 'B', text: 'two' }] }, { image_data: F, opts: [] }] }] }
  assert.deepEqual(figureUrls(model), [{ url: F, opt: false }, { url: O, opt: true }])
  const out = swapFigures(model, new Map([[F, 'data:image/png;base64,NEWF'], [O, 'data:image/png;base64,NEWO']]))
  assert.equal(out.sections[0].items[0].image_data, 'data:image/png;base64,NEWF')
  assert.equal(out.sections[0].items[0].opts[0].text, '[[img:data:image/png;base64,NEWO]]')
  assert.equal(model.sections[0].items[0].image_data, F)
})
