import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyFilter, isActive, activeParts, passes, filterItems, scanFacts, checkedFacts } from '../src/lib/omrFilter.js'
import { scoreSheet } from '../src/lib/omrCheck.js'

const SECS = [{ label: 'Mathematics', q: 3 }, { label: 'Reasoning', q: 2 }]
const KEY = ['A', 'B', 'C', 'D', 'A'], MARKS = { right: 2, wrong: 0 }, MAXBY = { Mathematics: 6, Reasoning: 4 }
const st = (name, gcc, batch) => ({ id: gcc, name, gcc, batch })
const scan = (roll, name, section, test, resp, extra = {}) => ({ roll, name, section, test, label: `${roll}.jpg`, answers: resp, faint: [], flipped: false, ...extra })
const mk = (r, s) => scanFacts(r, s, scoreSheet(r.answers, KEY, SECS, MARKS), { maxBy: MAXBY })

const A = mk(scan('1114', 'ABHINAV LAISHRAM', 'B', '1', ['A', 'B', 'C', 'D', 'A']), st('Abhinav Laishram', '1114', 'Achiever'))
const B = mk(scan('0809', 'BRANDON THOKCHOM', 'C', '1', ['A', 'B', 'D', '', 'A'], { flipped: true }), st('Brandon Thokchom', '809', 'Achiever'))
const C = mk(scan('0761', 'CALYX SINGH', '', '2', ['B', '*', '', 'C', ''], { faint: [3] }), st('Calyx Singh', '761', 'Leader'))
const D = mk(scan('5555', 'UNKNOWN', 'A', '', ['A', 'B', 'C', 'D', 'A']), null)
const ALL = [['A', A], ['B', B], ['C', C], ['D', D]]
const run = (f, o = { testNo: 1 }) => filterItems(ALL, x => x[1], f, o).map(x => x[0]).join('')

test('an empty filter lets everything through and is not "active"', () => {
  assert.equal(isActive(emptyFilter()), false); assert.equal(run(emptyFilter()), 'ABCD')
})

test('text search matches name, roll and batch (every word must match)', () => {
  assert.equal(run({ ...emptyFilter(), q: 'brandon' }), 'B'); assert.equal(run({ ...emptyFilter(), q: 'achiever' }), 'AB'); assert.equal(run({ ...emptyFilter(), q: 'achiever thok' }), 'B'); assert.equal(run({ ...emptyFilter(), q: '1114' }), 'A')
})

test('roll number range', () => {
  assert.equal(run({ ...emptyFilter(), rollFrom: '800', rollTo: '1200' }), 'AB'); assert.equal(run({ ...emptyFilter(), rollFrom: '1000' }), 'AD'); assert.equal(run({ ...emptyFilter(), rollTo: '800' }), 'C')
})

test('section and test number printed on the sheet', () => {
  assert.equal(run({ ...emptyFilter(), section: 'B' }), 'A'); assert.equal(run({ ...emptyFilter(), section: 'none' }), 'C')
  assert.equal(run({ ...emptyFilter(), test: 'this' }), 'AB'); assert.equal(run({ ...emptyFilter(), test: 'other' }), 'C'); assert.equal(run({ ...emptyFilter(), test: 'none' }), 'D')
})

test('batch and matched / not matched', () => {
  assert.equal(run({ ...emptyFilter(), batch: 'Leader' }), 'C'); assert.equal(run({ ...emptyFilter(), match: 'unmatched' }), 'D'); assert.equal(run({ ...emptyFilter(), match: 'matched' }), 'ABC')
})

test('marks and percentage ranges', () => {
  assert.equal(run({ ...emptyFilter(), scoreMin: '8' }), 'AD'); assert.equal(run({ ...emptyFilter(), scoreMax: '6' }), 'BC')
  assert.equal(run({ ...emptyFilter(), pctMin: '50', pctMax: '99' }), 'B'); assert.equal(run({ ...emptyFilter(), pctMin: '100' }), 'AD')
})

test('double marks, blanks, subject below a percentage, needs a look, upside down', () => {
  assert.equal(run({ ...emptyFilter(), doubleMin: '1' }), 'C'); assert.equal(run({ ...emptyFilter(), blankMin: '2' }), 'C'); assert.equal(run({ ...emptyFilter(), blankMin: '1' }), 'BC')
  assert.equal(run({ ...emptyFilter(), subject: 'Reasoning', subjectMax: '50' }), 'BC')            // B: 2/4 = 50 %, C: 0 %
  assert.equal(run({ ...emptyFilter(), review: true }), 'CD')                                        // C: double mark + faint, D: not matched
  assert.equal(run({ ...emptyFilter(), flipped: true }), 'B')
})

test('filters combine (all must hold) and are described in words', () => {
  const f = { ...emptyFilter(), batch: 'Achiever', scoreMax: '8' }
  assert.equal(run(f), 'B')
  assert.deepEqual(activeParts(f).map(p => p.text), ['Achiever', 'Marks …–8'])
  assert.equal(isActive(f), true)
})

test('checked rows (typed or sent from the scan) have the same facts', () => {
  const row = { who: '0809', result: scoreSheet(['A', 'B', 'D', '', 'A'], KEY, SECS, MARKS) }
  const x = checkedFacts(row, st('Brandon Thokchom', '809', 'Achiever'), { section: 'C', test: '1', flipped: true }, { maxBy: MAXBY })
  assert.deepEqual([x.roll, x.section, x.test, x.batch, x.matched, x.score, x.pct, x.blank, x.flipped], [809, 'C', 1, 'Achiever', true, 6, 60, 1, true])
  assert.equal(passes(x, { ...emptyFilter(), section: 'C', batch: 'Achiever' }), true); assert.equal(passes(x, { ...emptyFilter(), section: 'B' }), false)
})
