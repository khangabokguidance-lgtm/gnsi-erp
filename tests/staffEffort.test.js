import test from 'node:test'
import assert from 'node:assert/strict'
import { staffBoard, questionPoints, badgesOf } from '../src/lib/staffEffort.js'

const q = (by, difficulty, extra = {}) => ({ uploaded_by: by, test_no: 1, section: 'Maths', difficulty, explanation: '', ...extra })
const many = (n, by, lv, extra) => Array.from({ length: n }, () => q(by, lv, extra))

test('points weigh the question level, and an explanation adds a quarter', () => {
  assert.equal(questionPoints(q('A', 'Easy')), 1)
  assert.equal(questionPoints(q('A', 'Medium')), 2)
  assert.equal(questionPoints(q('A', 'Hard', { explanation: 'because' })), 3.25)
  assert.equal(questionPoints(q('A', null)), 1)
})

test('hard questions outrank the same number of easy ones', () => {
  const assignments = [{ name: 'Ravi', test_no: 1, section: 'Maths', target: 20 }, { name: 'Bina', test_no: 1, section: 'Maths', target: 20 }, { name: 'Tomba', test_no: 1, section: 'Maths', target: 20 }]
  const rows = [...many(20, 'Ravi', 'Hard'), ...many(20, 'Bina', 'Easy'), ...many(5, 'Tomba', 'Medium')]
  const b = staffBoard({ assignments, rows })
  assert.deepEqual(b.people.map(p => p.name), ['Ravi', 'Bina', 'Tomba'])
  assert.equal(b.people[0].detector.id, 'star')
  assert.equal(b.people[1].detector.id, 'easyHeavy')
  assert.equal(b.people[2].detector.id, 'behind')
  assert.equal(b.people[0].progress, 100)
  assert.equal(b.people[2].progress, 25)
})

test('an allotted setter with nothing uploaded is flagged, and has no rank', () => {
  const b = staffBoard({ assignments: [{ name: 'Ravi', test_no: 1, section: 'Maths', target: 25 }, { name: 'Bina', test_no: 1, section: 'English', target: 25 }], rows: many(3, 'Ravi', 'Medium') })
  const bina = b.people.find(p => p.name === 'Bina')
  assert.equal(bina.detector.id, 'notStarted'); assert.equal(bina.rank, null)
})

test('uploads are matched to the panel name, and verified sections count', () => {
  const same = (who, name) => String(who).toLowerCase().includes(name.toLowerCase())
  const b = staffBoard({ assignments: [{ name: 'Ravi', test_no: 1, section: 'Maths', target: 10 }], rows: many(10, 'Ravi Kumar Singh', 'Hard'), signoffs: [{ test_no: 1, section: 'Maths' }], same })
  const r = b.people[0]
  assert.equal(b.people.length, 1); assert.equal(r.secsDone, 1); assert.equal(r.secsVerified, 1)
  assert.deepEqual(r.badges.map(x => x.id).sort(), ['allDone', 'finisher', 'first', 'hard', 'tagged', 'verified'].sort())
})

test('a balanced mix and explanations earn badges', () => {
  const p = { uploaded: 10, levels: { Easy: 4, Medium: 4, Hard: 2, untagged: 0 }, explained: 10, secsDone: 0, assignedSecs: 1, secsVerified: 0 }
  const ids = badgesOf(p).map(b => b.id)
  assert.ok(ids.includes('balanced')); assert.ok(ids.includes('explainer')); assert.ok(!ids.includes('hard'))
})

import { mergeTeacherSets } from '../src/lib/missionSainikPick.js'
test('merging teachers keeps each set in order, drops repeats and names who is missing', () => {
  const r = (id, by, question) => ({ id, uploaded_by: by, question })
  const list = [r(1, 'Sunder', 'Q one'), r(2, 'Kabiraj', 'Q two'), r(3, 'Sunder', 'Q three'), r(4, 'Kabiraj', 'q  ONE'), r(5, 'Sunder', 'Q four')]
  const m = mergeTeacherSets(list, 2, ['Sunder', 'Kabiraj', 'Bronson'])
  assert.deepEqual(m.items.map(x => x.id), [1, 3, 2])                  // Sunder's 2 (the 3rd is an extra), then Kabiraj's minus the repeat
  assert.deepEqual(m.groups.map(g => [g.by, g.letter, g.count, g.dropped]), [['Sunder', 'A', 2, 0], ['Kabiraj', 'B', 1, 1]])
  assert.deepEqual(m.missing, [{ name: 'Bronson', have: 0, q: 2 }])
})

test('merging keeps figure questions that share the same wording but have different figures', () => {
  const f = (id, by, img) => ({ id, uploaded_by: by, question: 'Choose the figure that completes the series.', image_data: img, option_a: 'data:a', option_b: 'data:b' })
  const m = mergeTeacherSets([f(1, 'Sunder', 'data:i1'), f(2, 'Sunder', 'data:i2'), f(3, 'Kabiraj', 'data:i1'), f(4, 'Kabiraj', 'data:i3')], 2, [])
  assert.deepEqual(m.items.map(x => x.id), [1, 2, 4])   // 3 is a true repeat (same figure and options); 2 and 4 only share the wording
})

test('a teacher\'s own questions are never dropped as repeats of each other', () => {
  const r = (id, by) => ({ id, uploaded_by: by, question: 'Same stem', option_a: '1', option_b: '2', option_c: '3', option_d: '4' })
  const m = mergeTeacherSets([r(1, 'Sunder'), r(2, 'Sunder'), r(3, 'Kabiraj')], 5, [])
  assert.deepEqual(m.items.map(x => x.id), [1, 2])
})
