import test from 'node:test'
import assert from 'node:assert/strict'
import { rollFits, suggestStudents, searchRoster, attentionOf } from '../src/lib/omrFix.js'

const roster = [
  { id: 1, name: 'YUMNAM DANIEL SINGH', gcc: 'GCC/2026/0764' },
  { id: 2, name: 'K LOYUMBA SINGH', gcc: '7321' },
  { id: 3, name: 'W LAMNGANBA MEITEI', gcc: '800' },
  { id: 4, name: 'OTHER PERSON', gcc: '7329' },
  { id: 5, name: 'NO NUMBER', gcc: '' },
]

test('rollFits: ? stands for an unread digit', () => {
  assert.equal(rollFits('732?', '7321'), true)
  assert.equal(rollFits('732?', '7421'), false)
  assert.equal(rollFits('?800', '0800'), true)
  assert.equal(rollFits('73', '7321'), false)
})

test('suggestStudents: roll pattern and the name on the sheet', () => {
  const a = suggestStudents(roster, { roll: '732?', name: 'K LOYUMBA' })
  assert.equal(a[0].s.id, 2)                       // fits the roll AND the name
  assert.equal(a[0].why, 'roll and name')
  assert.ok(a.some(x => x.s.id === 4 && x.why === 'roll'))
  const b = suggestStudents(roster, { roll: '?800', name: 'W LAMNGANBA' })
  assert.equal(b[0].s.id, 3)
  const c = suggestStudents(roster, { roll: '????', name: 'DANIEL SINGH' })    // nothing readable: the name decides
  assert.equal(c[0].s.id, 1)
  assert.deepEqual(suggestStudents(roster, { roll: '????', name: '' }), [])
})

test('searchRoster: by name part, GCC or roll', () => {
  assert.deepEqual(searchRoster(roster, 'loyu').map(s => s.id), [2])
  assert.deepEqual(searchRoster(roster, '764').map(s => s.id), [1])
  assert.deepEqual(searchRoster(roster, '0800').map(s => s.id), [3])
  assert.deepEqual(searchRoster(roster, ''), [])
})

test('attentionOf: what still needs a look', () => {
  assert.deepEqual(attentionOf({ ok: false, error: 'x' }), ['could not be read'])
  assert.deepEqual(attentionOf({ ok: true, roll: '0764', faint: [], fitError: 0 }, { student: {} }), [])
  assert.deepEqual(attentionOf({ ok: true, roll: '732?', faint: [3], fitError: 0.4, manual: true }, {}), ['typed by hand', 'roll not fully read', '1 faint mark', 'page not flat'])
  assert.deepEqual(attentionOf({ ok: true, roll: '0999', faint: [] }, { dup: true, nameDiff: true, wrongTest: true }), ['no student with this roll', 'duplicate roll', 'name differs', 'other test'])
})

test('a sheet the person pressed OK on no longer asks for a look (unless it could not be read)', () => {
  const r = { ok: true, roll: '732?', faint: [3], fitError: 0.4, manual: true, confirmed: true }
  assert.deepEqual(attentionOf(r, {}), [])
  assert.deepEqual(attentionOf({ ...r, confirmed: false }, {}), ['typed by hand', 'roll not fully read', '1 faint mark', 'page not flat'])
  assert.deepEqual(attentionOf({ ok: false, confirmed: true, error: 'x' }), ['could not be read'])
})

test('sending the same student again replaces the earlier line', async () => {
  const { mergeSheetLines } = await import('../src/lib/omrFix.js')
  const old = 'AARAV SINGH [0732]: ABCD\nDANIEL [0764]: AAAA'
  assert.equal(mergeSheetLines(old, 'AARAV SINGH [0732]: BBBB\nNEW STUDENT [0801]: CCCC'), 'DANIEL [0764]: AAAA\nAARAV SINGH [0732]: BBBB\nNEW STUDENT [0801]: CCCC')
  assert.equal(mergeSheetLines('', 'X [0001]: A'), 'X [0001]: A')
  assert.equal(mergeSheetLines('0732: ABCD', '0732: BBBB'), '0732: BBBB')
  assert.equal(mergeSheetLines('scan1.png: AB', 'scan1.png: CD\nscan2.png: EF'), 'scan1.png: CD\nscan2.png: EF')
})
