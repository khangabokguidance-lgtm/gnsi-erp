import test from 'node:test'
import assert from 'node:assert/strict'
import { BATCHES, TIMETABLE_ROWS, flattenPeriods } from '../src/timetableData.js'

test('the time table has Sainik A–E, Udaan and Pragati', () => {
  assert.deepEqual(BATCHES.map(b => b.name), ['Sainik A', 'Sainik B', 'Sainik C', 'Sainik D', 'Sainik E', 'Udaan', 'Pragati'])
  assert.deepEqual(BATCHES.slice(0, 5).map(b => b.sub), Array(5).fill('Sainik'))
  assert.deepEqual(BATCHES.slice(5).map(b => b.sub), ['Foundation', 'Foundation'])
  assert.ok(TIMETABLE_ROWS.filter(r => !r.wholeInstitute).every(r => r.cells.length === BATCHES.length))
})

test('periods 1–6 run 8:00 AM – 2:00 PM with the interval after period 3', () => {
  const rows = TIMETABLE_ROWS.filter(r => /^(8:00|8:50|9:40|11:30|12:20|1:10) /.test(r.from) && !r.wholeInstitute)
  assert.deepEqual(rows.map(r => r.from + '–' + r.to), ['8:00 AM–8:50 AM', '8:50 AM–9:40 AM', '9:40 AM–10:30 AM', '11:30 AM–12:20 PM', '12:20 PM–1:10 PM', '1:10 PM–2:00 PM'])
  assert.ok(TIMETABLE_ROWS.some(r => r.wholeInstitute && r.from === '10:30 AM' && r.to === '11:30 AM'))
})

test('no teacher is booked in two batches in the same period', () => {
  const seen = new Map()
  for (const p of flattenPeriods()) {
    const k = p.period_from + '|' + p.teacher_name
    assert.ok(!seen.has(k), `${p.teacher_name} twice at ${p.period_from}: ${seen.get(k)} and ${p.batch}`)
    seen.set(k, p.batch)
  }
})

test('every Sainik group gets all six subjects once', () => {
  const by = {}
  for (const p of flattenPeriods()) (by[p.batch] ||= []).push(p.subject)
  for (const g of ['Sainik A', 'Sainik B', 'Sainik C', 'Sainik D', 'Sainik E'])
    assert.deepEqual([...by[g]].sort(), ['GK', 'Grammar', 'Mathematics', 'Reasoning', 'Science', 'Vocabulary'])
})
