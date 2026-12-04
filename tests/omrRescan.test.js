import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeScanRows } from '../src/lib/omrFix.js'

const row = (id, roll, ok = true) => ({ id, roll, ok })

test('a sheet scanned again replaces the earlier one with the same roll', () => {
  const { rows, replaced } = mergeScanRows([row('a', '0101'), row('b', '0102')], [row('c', '0101')])
  assert.equal(replaced, 1)
  assert.deepEqual(rows.map(r => r.id), ['c', 'b'])
})

test('new rolls, unclear rolls and unread pages are added', () => {
  const { rows, replaced } = mergeScanRows([row('a', '0101')], [row('b', '0102'), row('c', '01?1'), row('d', '', false)])
  assert.equal(replaced, 0)
  assert.deepEqual(rows.map(r => r.id), ['a', 'b', 'c', 'd'])
})

test('Replace puts the new scan in place of the chosen row, even a page that could not be read', () => {
  const { rows, replaced } = mergeScanRows([row('a', '', false), row('b', '0102')], [row('n', '0105')], { replaceId: 'a' })
  assert.equal(replaced, 1)
  assert.deepEqual(rows.map(r => r.id), ['n', 'b'])
})
