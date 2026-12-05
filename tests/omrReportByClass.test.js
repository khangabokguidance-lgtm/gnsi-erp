import test from 'node:test'
import assert from 'node:assert/strict'
import { buildReports, byClassHtml, reportsByClass } from '../src/lib/omrReport.js'

const sections = [{ label: 'Maths', q: 2, start: 1 }]
const roster = [{ id: 1, name: 'A', gcc: '1001', batch: 'Leader' }, { id: 2, name: 'B', gcc: '1002', batch: 'Achiever' }, { id: 3, name: 'C', gcc: '1003', batch: 'Achiever' }]
const sc = m => ({ total: m, max: 4, right: m / 2, wrong: 0, blank: 0, sections: [{ label: 'Maths', marks: m, max: 4, right: m / 2, wrong: 0, blank: 0, q: 2 }] })
const r = buildReports({ rows: [{ who: '1001', result: sc(4) }, { who: '1002', result: sc(2) }, { who: '1003', result: sc(4) }], roster, sections, marks: { right: 2, wrong: 0 } })

test('each class is its own section, in Achiever, Champion, Leader order, ranked inside the class', () => {
  const parts = reportsByClass(r)
  assert.deepEqual(parts.map(p => p.batch), ['Achiever', 'Leader'])
  assert.deepEqual(parts[0].report.cards.map(c => [c.name, c.rank, c.overall]), [['C', 1, 1], ['B', 2, 3]])
  const html = byClassHtml('merit', r, { title: 'PMT-02' }, { autoPrint: false })
  assert.equal((html.match(/<section/g) || []).length, 2)
  assert.ok(html.includes('Overall rank'))
  assert.ok(byClassHtml('summary', r, {}, { autoPrint: false }).includes('Achiever (2 students'))
})

import { filterReports } from '../src/lib/omrReport.js'
test('print filters: class, qualified, top N of each class, class order', () => {
  const cards = [
    { name: 'L1', batch: 'Leader', rank: 1, batchRank: 1, qualified: { ok: true } },
    { name: 'A1', batch: 'Achiever', rank: 2, batchRank: 1, qualified: { ok: true } },
    { name: 'A2', batch: 'Achiever', rank: 3, batchRank: 2, qualified: { ok: false } },
    { name: 'C1', batch: 'Champion', rank: 4, batchRank: 1, qualified: { ok: false } },
  ]
  const R = { cards, count: 4 }
  assert.deepEqual(filterReports(R, { byClass: true }).cards.map(c => c.name), ['A1', 'A2', 'C1', 'L1'])
  assert.deepEqual(filterReports(R, { byClass: true, top: 1 }).cards.map(c => c.name), ['A1', 'C1', 'L1'])
  assert.deepEqual(filterReports(R, { top: 2 }).cards.map(c => c.name), ['L1', 'A1'])
  assert.deepEqual(filterReports(R, { result: 'qualified' }).cards.map(c => c.name), ['L1', 'A1'])
  assert.deepEqual(filterReports(R, { result: 'not', cls: 'Achiever' }).cards.map(c => c.name), ['A2'])
  assert.equal(filterReports(R, { cls: 'Champion' }).count, 1)
})
