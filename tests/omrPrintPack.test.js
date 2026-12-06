import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReports } from '../src/lib/omrReport.js'
import { subjectToppers, classComparison, gradeDistribution, resultPackHtml, absenteesHtml, resultSlipsHtml, markRegisterHtml, classesOf } from '../src/lib/omrPrintPack.js'

const sections = [{ label: 'Maths', q: 2, start: 1 }, { label: 'GK', q: 2, start: 3 }]
const roster = [{ id: 1, name: 'A', gcc: '1001', batch: 'Leader' }, { id: 2, name: 'B', gcc: '1002', batch: 'Achiever' }, { id: 3, name: 'C', gcc: '1003', batch: 'Achiever' }]
const sc = (m, g) => ({ total: m + g, max: 8, right: (m + g) / 2, wrong: 0, blank: 0, attempted: 0, status: [], sections: [{ label: 'Maths', marks: m, max: 4, right: m / 2, wrong: 0, blank: 0, q: 2 }, { label: 'GK', marks: g, max: 4, right: g / 2, wrong: 0, blank: 0, q: 2 }] })
const R = buildReports({ rows: [{ who: '1001', result: sc(4, 0) }, { who: '1002', result: sc(2, 4) }, { who: '1003', result: sc(4, 4) }], roster, sections, marks: { right: 2, wrong: 0 } })

test('classes in Achiever, Champion, Leader order', () => {
  assert.deepEqual(classesOf(R).map(k => k.batch), ['Achiever', 'Leader'])
})
test('subject toppers share a rank on equal marks', () => {
  const t = subjectToppers(R.cards, 2)
  assert.deepEqual(t[0].top.map(x => [x.name, x.rank]), [['A', 1], ['C', 1], ['B', 2]])
  assert.deepEqual(t[1].top.map(x => x.name), ['B', 'C', 'A'])
})
test('class comparison and grades', () => {
  const c = classComparison(R)
  assert.deepEqual(c.map(r => [r.batch, r.n, r.avg, r.topper]), [['Achiever', 2, 7, 'C'], ['Leader', 1, 4, 'A']])
  const g = gradeDistribution(R)
  assert.equal(g.rows.reduce((a, r) => a + r.counts.reduce((x, y) => x + y, 0), 0), 3)
})
test('every printout renders', () => {
  const o = { institute: 'GNSI', title: 'PMT-02' }
  const pack = resultPackHtml(R, o, { parts: ['comparison', 'grades', 'toppers', 'register', 'absent', 'slips'], absent: [{ name: 'Z', gcc: '9', batch: 'Leader' }], autoPrint: false })
  for (const w of ['Class comparison', 'Grade distribution', 'Subject toppers', 'Mark register', 'Absentees', 'class="slip"']) assert.ok(pack.includes(w), w)
  assert.ok(absenteesHtml([], o, { autoPrint: false }).includes('Every student has a sheet'))
  assert.equal((resultSlipsHtml(R, o, { autoPrint: false }).match(/class="slip"/g) || []).length, 3)
  assert.equal((markRegisterHtml(R, o, { autoPrint: false }).match(/Mark register —/g) || []).length, 2)
})

test('subject toppers with more students than N (no crash, ties kept)', () => {
  const cards = [9, 8, 8, 7, 6, 5].map((m, i) => ({ name: 'S' + i, batch: 'Achiever', subjects: [{ label: 'Maths', marks: m, max: 10, pct: m * 10, q: 5 }] }))
  assert.deepEqual(subjectToppers(cards, 3)[0].top.map(x => [x.name, x.rank]), [['S0', 1], ['S1', 2], ['S2', 2], ['S3', 3]])
})
