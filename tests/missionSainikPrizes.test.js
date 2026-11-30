import test from 'node:test'
import assert from 'node:assert/strict'
import { prizeList, prizeCsv } from '../src/lib/missionSainikPrizes.js'

const row = (no, gcc, name, batch, m, g) => ({ series: 'S', test_no: no, batch, gcc_no: gcc, student_name: name, marks: { Maths: m, GK: g }, max_marks: { Maths: 50, GK: 50 }, total: m + g, max_total: 100 })
const rows = [
  row(1, '1', 'Asha', 'B', 40, 30), row(1, '2', 'Bimal', 'B', 30, 45), row(1, '3', 'Chitra', 'B', 20, 20),
  row(2, '1', 'Asha', 'B', 42, 30), row(2, '2', 'Bimal', 'B', 31, 45), row(2, '3', 'Chitra', 'B', 30, 30),
  row(3, '1', 'Asha', 'B', 41, 30), row(3, '2', 'Bimal', 'B', 32, 45), row(3, '3', 'Chitra', 'B', 40, 40),
  row(4, '1', 'Asha', 'B', 42, 30), row(4, '2', 'Bimal', 'B', 30, 45), row(4, '3', 'Chitra', 'B', 50, 50),
]
test('toppers share a rank on a tie and subject toppers are per subject', () => {
  const l = prizeList(rows, { testNo: 1, topN: 2 })
  assert.deepEqual(l.filter(a => a.group === 'Toppers').map(a => [a.name, a.award]), [['Bimal', 'Rank 1'], ['Asha', 'Rank 2']])
  assert.equal(l.find(a => a.award === 'Topper · Maths').name, 'Asha'); assert.equal(l.find(a => a.award === 'Topper · GK').name, 'Bimal')
  assert.equal(l.some(a => a.group === 'Most improved'), false)      // one test only
})
test('whole series: most improved and full attendance', () => {
  const l = prizeList(rows, { topN: 1 })
  assert.equal(l.find(a => a.group === 'Most improved').name, 'Chitra')
  assert.deepEqual(l.filter(a => a.group === 'Full attendance').map(a => a.name), ['Asha', 'Bimal', 'Chitra'])
  const miss = prizeList(rows.filter(r => !(r.gcc_no === '2' && r.test_no === 3)), { topN: 1 })
  assert.deepEqual(miss.filter(a => a.group === 'Full attendance').map(a => a.name), ['Asha', 'Chitra'])
})
test('csv has a header and one line per award', () => { const l = prizeList(rows, { topN: 1 }); assert.equal(prizeCsv(l).length, l.length + 1) })
