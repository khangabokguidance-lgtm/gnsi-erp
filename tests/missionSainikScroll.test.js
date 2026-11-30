import test from 'node:test'
import assert from 'node:assert/strict'
import { scrollToTop } from '../src/lib/missionSainikScroll.js'

test('scrollToTop scrolls the window and the .msx root (full screen mode scrolls the root)', () => {
  const calls = []
  globalThis.window = { scrollTo: o => calls.push(['window', o]) }
  globalThis.document = { querySelector: sel => (sel === '.msx' ? { scrollTo: o => calls.push(['msx', o]) } : null) }
  scrollToTop(true)
  assert.deepEqual(calls, [['window', { top: 0, behavior: 'smooth' }], ['msx', { top: 0, behavior: 'smooth' }]])
  calls.length = 0; scrollToTop()
  assert.equal(calls[0][1].behavior, 'auto')
  delete globalThis.window; delete globalThis.document
})

test('scrollToTop does not throw without a DOM', () => {
  assert.doesNotThrow(() => scrollToTop())
})
