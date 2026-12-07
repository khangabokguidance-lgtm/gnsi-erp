import test from 'node:test'
import assert from 'node:assert/strict'
import { pickTarget, PAGE_SIZES } from '../src/lib/missionSainikPages.js'
import { mergePaperConfig } from '../src/lib/missionSainikPaper.js'

test('only 8 or 12 pages are ever chosen', () => {
  assert.deepEqual(PAGE_SIZES, [8, 12])
  for (const [n, want] of [[1, 8], [8, 8], [9, 12], [10, 12], [12, 12], [13, null], [20, null]]) assert.equal(pickTarget(n), want, `${n} pages`)
})

test('the page format setting is kept only when valid, otherwise it follows the series', () => {
  const secs = [{ label: 'Maths' }]
  assert.equal(mergePaperConfig(secs, { pageMode: 'booklet' }).pageMode, 'booklet')
  assert.equal(mergePaperConfig(secs, { pageMode: 'free' }).pageMode, 'free')
  assert.equal(mergePaperConfig(secs, { pageMode: '10' }).pageMode, null)
  assert.equal(mergePaperConfig(secs, null).pageMode, null)
})
