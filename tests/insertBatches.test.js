import test from 'node:test'
import assert from 'node:assert/strict'
import { toBatches, insertBatches } from '../src/lib/insertBatches.js'

const row = (n, pad = 0) => ({ id: n, question: 'q' + n, image_data: 'x'.repeat(pad) })
test('rows are grouped by size and count, order kept', () => {
  const b = toBatches([row(1, 800), row(2, 800), row(3, 800), row(4, 10)], { maxBytes: 1700, maxRows: 25 })
  assert.deepEqual(b.map(x => x.map(r => r.id)), [[1, 2], [3, 4]])
  assert.deepEqual(toBatches(Array.from({ length: 60 }, (_, i) => row(i))).map(x => x.length), [25, 25, 10])
  assert.deepEqual(toBatches([row(1, 5000)], { maxBytes: 100 }).map(x => x.length), [1])   // one huge row still goes alone
})
test('a failing later batch removes the earlier ones', async () => {
  let removed = null, calls = 0
  const r = await insertBatches([row(1, 800), row(2, 800), row(3, 800)], async b => (++calls === 2 ? { error: { message: 'too big' } } : { data: b }), { maxBytes: 1000, removeSaved: s => { removed = s.map(x => x.id) } })
  assert.equal(r.error.message, 'too big'); assert.deepEqual(removed, [1]); assert.equal(r.rolledBack, true)
})
test('all batches saved → every saved row comes back', async () => {
  const r = await insertBatches([row(1), row(2), row(3)], async b => ({ data: b }), { maxRows: 2 })
  assert.equal(r.error, null); assert.deepEqual(r.data.map(x => x.id), [1, 2, 3])
})
