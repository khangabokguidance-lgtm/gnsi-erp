import test from 'node:test'
import assert from 'node:assert/strict'
import { groupStats, groupCsv, rollOfWho, cleanWho } from '../src/lib/omrGroupStats.js'

const row = (who, m, g) => ({ who, g, result: { score: m + g, sections: [{ label: 'Maths', marks: m }, { label: 'GK', marks: g }] } })
const rows = [row('AARAV [0732]', 40, 10), row('BIDYA [0733]', 20, 6), row('CALYX [0800]', 50, 20), row('DANIEL', 10, 4)]
const sec = { 'AARAV [0732]': 'A', 'BIDYA [0733]': 'A', 'CALYX [0800]': 'B' }

test('roll and name from the line sent to the checker', () => {
  assert.equal(rollOfWho('AARAV [0732]'), '0732'); assert.equal(rollOfWho('732'), '0732'); assert.equal(rollOfWho('scan1.png'), '')
  assert.equal(cleanWho('AARAV [0732]'), 'AARAV')
})
test('groups are compared by average, with the best, the lowest and the subjects', () => {
  const s = groupStats(rows, { groupOf: r => sec[r.who], maxBy: { Maths: 60, GK: 20 } })
  assert.deepEqual(s.map(g => [g.key, g.n, g.avg]), [['B', 1, 70], ['A', 2, 38], ['Not marked', 1, 14]])
  const a = s.find(g => g.key === 'A')
  assert.deepEqual([a.best.name, a.best.score, a.worst.name, a.worst.score], ['AARAV', 50, 'BIDYA', 26])
  assert.deepEqual(a.subjects, [{ label: 'Maths', avg: 30, pct: 50 }, { label: 'GK', avg: 8, pct: 40 }])
  assert.equal(a.avgPct, 47.5)
  assert.deepEqual(groupCsv(s)[0].slice(0, 4), ['Group', 'Sheets', 'Average', 'Average %'])
  assert.deepEqual(groupStats([], {}), [])
})
