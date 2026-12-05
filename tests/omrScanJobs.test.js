import test from 'node:test'
import assert from 'node:assert/strict'
import { scanJob, setJob, yieldNow, draftRow } from '../src/lib/omrScanJobs.js'

test('a scan job keeps its sheets after the screen that started it is gone', async () => {
  const k = 'test:' + Math.random()
  let heard = 0
  const j = scanJob(k); j.listeners.add(() => heard++)
  setJob(k, { running: true, busy: 'Reading…' })
  setJob(k, { rows: rs => [...rs, { id: 'a', ok: true }] })
  j.listeners.clear()                                   // the screen closes
  setJob(k, { rows: rs => [...rs, { id: 'b', ok: true }] })
  await yieldNow()
  assert.deepEqual(scanJob(k).rows.map(r => r.id), ['a', 'b'])
  assert.equal(scanJob(k).busy, 'Reading…')
  assert.equal(heard, 2)
})

test('the draft of a sheet has no picture data', () => {
  const d = draftRow({ id: 'x', roll: '5', answers: ['A'], thumb: 'data:…', src: {}, pic: 'p.jpg' })
  assert.equal('thumb' in d, false); assert.equal('src' in d, false); assert.equal(d.pic, 'p.jpg')
})
