import test from 'node:test'
import assert from 'node:assert/strict'
import { guessClassKey, parseClassSheet, applyResultClasses, matchReport, oldClassFinder } from '../src/lib/resultClasses.js'

const classes = [{ key: 'achiever', label: 'Achiever' }, { key: 'champion', label: 'Champion' }, { key: 'leader', label: 'Leader' }]

test('class from the file name, misspelt too', () => {
  assert.equal(guessClassKey('8e9fdd21-ACHIEVER_result.xls', classes), 'achiever')
  assert.equal(guessClassKey('3dfd44e5-CHAMPION_RESULT.xls', classes), 'champion')
  assert.equal(guessClassKey('d6e8a67e-LEDER_RESULT.xls', classes), 'leader')
  assert.equal(guessClassKey('marks.xls', classes), '')
})

test('the list is read below the GCC / Name header', () => {
  const { list } = parseClassSheet([['Result'], ['SL No', 'GCC No', 'Name of the Student', 'MATHS'], [1, 910, 'SALAINGANBI L', 144], [2, '0054', 'SUPREME', 1], [null, null, null]])
  assert.deepEqual(list, [{ g: '910', n: 'SALAINGANBI L' }, { g: '54', n: 'SUPREME' }])
  assert.ok(parseClassSheet([['a', 'b']]).error)
})

const setting = { on: true, classes: { achiever: [{ g: '1073', n: 'SH LUXMI' }], leader: [{ g: '1103', n: 'UMAKANTA L' }, { g: '', n: 'ANGAMBA' }] } }
const roster = [
  { id: 1, name: 'Shagolsem Luxmi', gcc: '1073', batch: 'Champion', batchKey: 'champion' },     // moved since: back to Achiever
  { id: 2, name: 'Umakanta Laishram', gcc: '1103', batch: 'Leader', batchKey: 'leader' },       // same class
  { id: 3, name: 'Angamba', gcc: '', batch: 'Achiever', batchKey: 'achiever' },                 // by name
  { id: 4, name: 'Someone Else', gcc: '777', batch: 'Leader', batchKey: 'leader' },             // not listed
]
const labels = { achiever: 'Achiever', champion: 'Champion', leader: 'Leader' }

test('listed students are put in their old class for results', () => {
  const r = applyResultClasses(roster, setting, labels)
  assert.equal(r[0].batch, 'Achiever'); assert.equal(r[0].batchNow, 'Champion'); assert.ok(r[0].resultClass)
  assert.equal(r[1].batch, 'Leader'); assert.ok(r[1].resultClass)
  assert.equal(r[2].batchKey, 'leader')
  assert.equal(r[3].batch, 'Leader'); assert.equal(r[3].resultClass, undefined)
  assert.equal(applyResultClasses(roster, { ...setting, on: false }, labels), roster)
})

test('a GCC whose name is completely different is reported', () => {
  const f = oldClassFinder({ leader: [{ g: '5', n: 'TOMBA SINGH' }] })
  assert.equal(f({ gcc: '5', name: 'Bembem Devi' }).how, 'gcc-name-differs')
  const rep = matchReport(roster, setting.classes)
  assert.equal(rep.matched, 3); assert.equal(rep.moved.length, 2); assert.equal(rep.listed, 3); assert.equal(rep.notFound.length, 0)
})

import { placeStudents, splitByMarks } from '../src/lib/resultClasses.js'
test('combined students are placed in one class only, and can be split by marks', () => {
  const c = placeStudents({ achiever: [{ g: '5', n: 'A' }], leader: [] }, [{ s: { gcc: '5', name: 'A' }, key: 'leader' }, { s: { gcc: '', name: 'Bembem' }, key: 'champion' }])
  assert.deepEqual(c.achiever, []); assert.deepEqual(c.leader, [{ g: '5', n: 'A' }]); assert.deepEqual(c.champion, [{ g: '', n: 'BEMBEM' }])
  assert.deepEqual(placeStudents(c, [{ s: { gcc: '5', name: 'A' }, key: '' }]).leader, [])
  const st = [1, 2, 3, 4, 5, 6, 7].map(id => ({ id }))
  const tot = new Map([[1, 10], [2, 90], [3, 50], [4, 70], [5, 30], [6, 60]])
  const r = Object.fromEntries(splitByMarks(st, tot, ['achiever', 'champion', 'leader']).map(x => [x.s.id, x.key]))
  assert.deepEqual(r, { 2: 'achiever', 4: 'achiever', 6: 'champion', 3: 'champion', 5: 'leader', 1: 'leader', 7: '' })
})

import { toResultClasses } from '../src/lib/resultClasses.js'
test('results keep only Achiever, Champion and Leader; placed Combined students move in', () => {
  const rows = [
    { gcc_no: '1', student_name: 'A', batch: 'Achiever' },
    { gcc_no: '2', student_name: 'B', batch: 'Combined · Manipuri' },
    { gcc_no: '3', student_name: 'C', batch: 'Combined · English' },
    { gcc_no: '4', student_name: 'D', batch: 'Lakshya A' },
  ]
  const setting = { on: true, classes: { leader: [{ g: '2', n: 'B' }] } }
  const r = toResultClasses(rows, setting, { achiever: 'Achiever', leader: 'Leader', champion: 'Champion' })
  assert.deepEqual(r.rows.map(x => [x.student_name, x.batch]), [['A', 'Achiever'], ['B', 'Leader']])
  assert.equal(r.rows[1].batchSaved, 'Combined · Manipuri')
  assert.deepEqual(r.outside.map(x => x.name), ['C', 'D'])
})

test('a student now in Combined is grouped in the class of their previous test', () => {
  const rows = [
    { gcc_no: '9', student_name: 'Nao', batch: 'Champion', test_no: 1, test_date: '2026-11-10' },
    { gcc_no: '9', student_name: 'Nao', batch: 'Leader', test_no: 2, test_date: '2026-11-20' },
    { gcc_no: '9', student_name: 'Nao', batch: 'Combined · English', test_no: 3, test_date: '2026-12-01' },
    { gcc_no: '8', student_name: 'New', batch: 'Combined · English', test_no: 3, test_date: '2026-12-01' },
  ]
  const r = toResultClasses(rows, null, {})
  const t3 = r.rows.find(x => x.test_no === 3)
  assert.equal(t3.batch, 'Leader'); assert.equal(t3.classFrom, 'previous'); assert.equal(t3.batchSaved, 'Combined · English')
  assert.deepEqual(r.outside.map(x => x.name), ['New'])
  assert.equal(r.previous.get('9'), 'leader')
})

import { autoPlaceFromScan } from '../src/lib/resultClasses.js'
test('Combined students on a scan are placed: previous class first, else their section', () => {
  const st = { 1: { id: 1, batchKey: 'leader' }, 2: { id: 2, batchKey: 'leader' }, 3: { id: 3, batchKey: 'achiever' }, 4: { id: 4, batchKey: 'combined-eng' }, 5: { id: 5, batchKey: 'champion', classFrom: 'previous' }, 6: { id: 6, batchKey: 'combined' } }
  const sheets = [{ roll: 1, section: 'E', ok: true }, { roll: 2, section: 'E', ok: true }, { roll: 3, section: 'D', ok: true }, { roll: 4, section: 'E', ok: true }, { roll: 5, section: 'D', ok: true }, { roll: 6, section: 'Z', ok: true }]
  const r = autoPlaceFromScan(sheets, x => st[x.roll])
  assert.deepEqual(r.map(x => [x.s.id, x.key]), [[4, 'leader'], [5, 'champion'], [6, 'leader']])
  assert.equal(autoPlaceFromScan(sheets, x => st[x.roll], new Set([4, 5, 6])).length, 0)
})
