import test from 'node:test'
import assert from 'node:assert/strict'
import { guestRow, withGuests, parseGuests } from '../src/lib/missionSainikStudents.js'
import { sameName } from '../src/lib/resultClasses.js'

const helenika = { id: 'h1', name: 'YUMNAM HELENIKA', gcc_no: 849, course: 'Navodaya', batch: 'Lakshya B', status: 'Active' }

test('a Navodaya student who sat the Sainik test joins the list in her own class or the chosen one', () => {
  const own = guestRow(helenika)
  assert.equal(own.guest, true); assert.equal(own.batch, own.ownClass); assert.equal(own.gcc, 849)
  const ch = guestRow(helenika, 'champion', 'Champion')
  assert.equal(ch.batch, 'Champion'); assert.equal(ch.batchKey, 'champion')
})

test('guests are added once and sorted', () => {
  const roster = [{ id: 'a', name: 'Zed' }]
  const r = withGuests(roster, [helenika], [{ id: 'h1', key: 'champion' }], { champion: 'Champion' })
  assert.deepEqual(r.map(x => x.name), ['YUMNAM HELENIKA', 'Zed'])
  assert.equal(r[0].batch, 'Champion')
  assert.equal(withGuests(r, [helenika], [{ id: 'h1' }]).length, 2)
  assert.deepEqual(parseGuests('bad'), [])
})

test('a short sheet name matches the full name', () => {
  assert.ok(sameName('Y Helenika', 'YUMNAM HELENIKA'))
  assert.ok(sameName('L Deepa', 'DEEPA LAISHRAM'))
  assert.ok(!sameName('Tomba', 'DEEPA LAISHRAM'))
})
