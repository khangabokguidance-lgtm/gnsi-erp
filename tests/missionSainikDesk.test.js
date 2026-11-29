import test from 'node:test'
import assert from 'node:assert/strict'
import { queueRows, queueSummary, typingOrder, findIssues, backupFile, queueCsv, DESK_SERIES } from '../src/lib/missionSainikDesk.js'

const q = (o = {}) => ({ id: Math.random(), series: 'pre', test_no: 1, section: 'Mathematics', question: 'What is 2 plus 2 here?', option_a: '1', option_b: '2', option_c: '3', option_d: '4', answer: 'D', topic: 'Addition', ...o })

test('queue has one row per test and section, with what is typed and what is missing', () => {
  const rows = queueRows('pre', [q(), q({ question: 'Another one entirely' }), q({ deleted_at: 'x', question: 'gone' })], [{ kind: 'test', test_no: 1, subject: 'Mathematics', setter: 'Sumanta', co_setters: 'Kabiraj' }], '2020-01-01')
  assert.equal(rows.length, DESK_SERIES.pre.tests().length * 6)
  const r = rows.find(x => x.test_no === 1 && x.section === 'Mathematics'); assert.equal(r.have, 2); assert.equal(r.missing, 23); assert.deepEqual(r.setters, ['Sumanta', 'Kabiraj'])
  assert.equal(queueSummary(rows).sections, rows.length)
})

test('a full section is done, a past empty one is late, a near empty one is urgent', () => {
  const full = Array.from({ length: 25 }, (_, i) => q({ question: 'Question number ' + i }))
  const first = DESK_SERIES.pre.tests()[0].date
  const rows = queueRows('pre', full, [], first)
  assert.equal(rows.find(x => x.test_no === 1 && x.section === 'Mathematics').state, 'done')
  assert.equal(rows.find(x => x.test_no === 1 && x.section === 'Science').state, 'urgent')
  assert.equal(queueRows('pre', [], [], '2099-01-01').find(x => x.test_no === 1).state, 'late')
})

test('typing order: upcoming tests first (soonest first), past ones last, done ones left out', () => {
  const rows = queueRows('pre', [], [], DESK_SERIES.pre.tests()[3].date), order = typingOrder(rows)
  assert.equal(order[0].test_no, 4); assert.ok(order.findIndex(r => r.test_no === 1) > order.findIndex(r => r.test_no === 5))
})

test('quality checks: empty or equal options, bad answers, missing chapter, duplicates (deleted ones ignored)', () => {
  const list = [q(), q({ option_b: '1' }), q({ answer: 'E', question: 'Different question text one' }), q({ topic: '', question: 'Another different question' }), q({ question: '  what IS 2 plus 2   here? ' }), q({ question: 'What is 2 plus 2 here?', deleted_at: 'x' })]
  const r = findIssues(list)
  assert.equal(r.bad.length, 3); assert.ok(r.bad.some(b => b.why.includes('two options are the same'))); assert.ok(r.bad.some(b => b.why.includes('answer is not A–D')))
  assert.equal(r.dups.length, 2); assert.equal(r.live, 5)
})

test('backup uses the import format and drops ids and deleted rows; csv has a header', () => {
  const b = backupFile('pre', [q(), q({ series: 'mega' }), q({ deleted_at: 'x' })], 'GNSI')
  assert.equal(b.format, 'gnsi-qbank'); assert.equal(b.count, 1); assert.ok(!('id' in b.questions[0]))
  assert.equal(queueCsv(queueRows('mega', [], [], '2020-01-01')).split('\n')[0], '"Test","Date","Section","Needed","Typed","Missing","Setters","Status"')
})
