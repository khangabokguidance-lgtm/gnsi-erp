// printGuard: while blocked, print windows, window.print and Ctrl+P are refused; links still open; everything comes back on release.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const alerts = [], opened = [], listeners = {}
globalThis.window = {
  alert: m => alerts.push(m),
  open: (url) => { opened.push(url); return { url } },
  print: () => opened.push('print'),
  addEventListener: (t, f) => { listeners[t] = f },
  removeEventListener: (t) => { delete listeners[t] },
}
const { blockPrinting, denyPrint, isPrintBlocked, MISSION_SAINIK_PRINT_MESSAGE } = await import('../src/lib/printGuard.js')

test('blocks print windows, window.print and Ctrl+P, then restores', () => {
  const realOpen = window.open
  const release = blockPrinting(MISSION_SAINIK_PRINT_MESSAGE)
  assert.equal(isPrintBlocked(), true)
  const w = window.open('', '_blank')
  w.document.write('<p>x</p>'); w.document.close(); w.print()   // the stand-in window swallows the screen's print code
  assert.deepEqual(opened, [])
  assert.equal(alerts.at(-1), MISSION_SAINIK_PRINT_MESSAGE)
  window.print()
  let stopped = false
  listeners.keydown({ ctrlKey: true, key: 'p', preventDefault: () => { stopped = true }, stopPropagation: () => {} })
  assert.equal(stopped, true)
  assert.deepEqual(window.open('https://wa.me/?text=hi', '_blank', 'noopener'), { url: 'https://wa.me/?text=hi' })
  assert.equal(denyPrint(), true)
  release(); release()   // a second release is harmless
  assert.equal(isPrintBlocked(), false)
  assert.equal(window.open, realOpen)
  assert.equal(denyPrint(), false)
  assert.ok(!listeners.keydown)
})

test('nested blocks: printing returns only when the last one is released', () => {
  const a = blockPrinting(), b = blockPrinting()
  a()
  assert.equal(isPrintBlocked(), true)
  b()
  assert.equal(isPrintBlocked(), false)
})

test('Exams block (kept from the original test): engaged only while on, with its own message', async () => {
  const g = await import('../src/lib/printGuard.js')
  const before = alerts.length
  assert.equal(g.denyPrint(), false); assert.equal(alerts.length, before)
  const off = g.blockExamPrinting()
  assert.equal(g.isPrintBlocked(), true); assert.equal(g.denyPrint(), true); assert.equal(alerts.at(-1), g.PRINT_BLOCKED_MESSAGE)
  let prevented = false
  listeners.keydown({ ctrlKey: true, key: 'P', preventDefault: () => { prevented = true }, stopPropagation() {} })
  assert.ok(prevented)
  off()
  assert.equal(g.isPrintBlocked(), false); assert.equal(g.denyPrint(), false); assert.equal(listeners.keydown, undefined)
})

test('withPrintAllowed lets one approved print through while the block stays on', async () => {
  const { blockPrinting, withPrintAllowed, denyPrint } = await import('../src/lib/printGuard.js')
  const opened = []
  globalThis.window = { open: url => { opened.push(url); return { ok: true } }, print: () => {}, alert: () => {}, addEventListener: () => {}, removeEventListener: () => {} }
  const release = blockPrinting('blocked')
  const w1 = window.open('')
  assert.equal(opened.length, 0)
  assert.notEqual(w1?.ok, true)
  const w2 = withPrintAllowed(() => window.open('', '_blank'))
  assert.equal(w2.ok, true)
  assert.equal(opened.length, 1)
  assert.equal(denyPrint(), true)
  release()
  delete globalThis.window
})
