import test from 'node:test'
import assert from 'node:assert/strict'
import { planSessionMove, sameSession } from '../src/lib/sessionMove.js'

test('short and long session labels are the same session', () => {
  assert.ok(sameSession('2026-27', '2026-2027'))
  assert.ok(!sameSession('2025-26', '2026-2027'))
})
test('a student already in the target session (other format) is not moved', () => {
  const r = planSessionMove([{ id: 1, status: 'Active', session: '2026-2027' }, { id: 2, status: 'Active', session: '2025-26' }], '2026-27')
  assert.equal(r.alreadyThere, 1)
  assert.equal(r.moves.length, 1)
})
