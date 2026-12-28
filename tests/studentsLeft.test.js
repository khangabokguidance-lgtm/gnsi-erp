import { test } from 'node:test'
import assert from 'node:assert/strict'
import { studentsFor } from '../src/lib/studentsLeft.js'

const rows = [
  { id: 1, name: 'B', course: 'Navodaya', status: 'Active' }, { id: 2, name: 'A', course: 'Navodaya', status: 'Withdrawn' },
  { id: 3, name: 'C', course: 'Navodaya', status: 'Inactive' }, { id: 4, name: 'D', course: 'Sainik', status: 'Active' },
  { id: 5, name: 'E', course: 'Navodaya', status: 'Active', deleted_at: '2026-01-01' },
]
test('studying now keeps Withdrawn (still on the class lists) and already-left holds Inactive', () => {
  assert.deepEqual(studentsFor(rows, { course: 'Navodaya' }).map(s => s.id), [2, 1])
  assert.deepEqual(studentsFor(rows, { course: 'Navodaya', gone: true }).map(s => s.id), [3])
})
