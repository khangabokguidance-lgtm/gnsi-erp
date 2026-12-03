import test from 'node:test'
import assert from 'node:assert/strict'

const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } }
globalThis.localStorage = store(); globalThis.sessionStorage = store()
const { readSel, handOff, takeHandoff } = await import('../src/lib/omrSync.js')

test('a jump to a Results screen carries the series and test, only for that screen', () => {
  assert.equal(takeHandoff('prizes'), null)
  handOff('prizes', 'mega', 4)
  assert.deepEqual(takeHandoff('prizes'), { kind: 'mega', testNo: 4 })
  assert.equal(takeHandoff('groups'), null)                    // another screen is not affected
  assert.deepEqual(readSel(), { kind: 'mega', testNo: 4 })     // Mock marks and the OMR screen follow the same test
})

test('a hand-off is forgotten after a short while, so a later normal visit is unchanged', () => {
  handOff('groups', 'pre', 2)
  const real = Date.now; Date.now = () => real() + 20000
  try { assert.equal(takeHandoff('groups'), null) } finally { Date.now = real }
})
