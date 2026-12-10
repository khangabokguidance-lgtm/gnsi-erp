import test from 'node:test'
import assert from 'node:assert/strict'
import {
  weeklyDates, buildSchedule, checkerFor, rankResults, markError, subjectStats, scoreBands, seriesRanking, topPerBatch,
  batchAverages, ordinal, DEFAULT_PANEL, SUBJECTS, nameMatches, safeUrl,
} from '../src/missionFoundationData.js'

test('8 Monday tests from 7 Dec 2026 to 25 Jan 2027', () => {
  const d = weeklyDates('2026-12-07', 8, 1)
  assert.deepEqual(d, ['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'])
  assert.equal(weeklyDates('2026-12-01', 1, 1)[0], '2026-12-07')   // a Tuesday start moves to the next Monday
  assert.deepEqual(weeklyDates('bad', 3), [])
})

test('schedule: every test has all six subjects; setters take turns; nobody checks their own paper', () => {
  const rows = buildSchedule({ start: '2026-12-07', count: 8 })
  assert.equal(rows.length, 8)
  assert.equal(rows[0].test.title, 'Test 01')
  rows.forEach(r => {
    assert.equal(r.papers.length, SUBJECTS.length)
    r.papers.forEach(p => { assert.ok(p.setter); assert.ok(p.verifier); assert.notEqual(p.setter, p.verifier) })
  })
  const m1 = rows.map(r => r.papers.find(p => p.subject === 'Mathematics I').setter)
  assert.deepEqual(m1.slice(0, 4), ['Kabiraj', 'Lenin', 'Kabiraj', 'Lenin'])
  const more = buildSchedule({ start: '2026-12-07', count: 8, startNo: 9, skipDates: ['2026-12-07'] })
  assert.equal(more.length, 7)
  assert.equal(more[0].test.test_no, 9)
})

test('Sir Himan checks every paper; if he is the setter the next teacher does', () => {
  assert.equal(checkerFor('Reasoning', 'Roshan', DEFAULT_PANEL), 'Himan')
  assert.equal(checkerFor('English Grammar', 'Manglemba', DEFAULT_PANEL), 'Himan')
  assert.equal(checkerFor('English Grammar', 'Himan', { 'English Grammar': ['Himan', 'Adison'] }), 'Adison')
})

test('Reasoning papers get Umesh as co-setter; every paper is checked by Himan', () => {
  const [week] = buildSchedule({ start: '2026-12-07', count: 1 })
  const reasoning = week.papers.find(p => p.subject === 'Reasoning')
  assert.equal(reasoning.setter, 'Roshan'); assert.equal(reasoning.setter2, 'Umesh')
  assert.ok(week.papers.filter(p => p.subject !== 'Reasoning').every(p => !p.setter2))
  assert.ok(week.papers.every(p => p.verifier === 'Himan'))
})

const papers = [{ subject: 'Mathematics I', questions: 25, marks_each: 2 }, { subject: 'EVS', questions: 10, marks_each: 2 }]
const rows = [
  { student_id: 'a', student_name: 'Asha', batch: 'Udaan', subject: 'Mathematics I', marks: 40 },
  { student_id: 'a', student_name: 'Asha', batch: 'Udaan', subject: 'EVS', marks: 20 },
  { student_id: 'b', student_name: 'Bina', batch: 'Pragati', subject: 'Mathematics I', marks: 30 },
  { student_id: 'b', student_name: 'Bina', batch: 'Pragati', subject: 'EVS', absent: true, marks: null },
  { student_id: 'c', student_name: 'Chaoba', batch: 'Udaan', subject: 'Mathematics I', absent: true },
  { student_id: 'd', student_name: 'Dina', batch: 'Pragati', subject: 'Mathematics I', marks: 30 },
]

test('ranking uses % of papers sat; ties share a rank; fully absent last', () => {
  const r = rankResults(rows, papers)
  assert.deepEqual(r.map(x => [x.student_name, x.rank, x.pct]), [['Asha', 1, 85.7], ['Bina', 2, 60], ['Dina', 2, 60], ['Chaoba', null, null]])
  assert.equal(r[1].subjects.EVS, 'AB')
})

test('mark validation', () => {
  assert.equal(markError('', 50), '')
  assert.equal(markError('51', 50), 'More than 50')
  assert.equal(markError('-1', 50), 'Below 0')
  assert.equal(markError('x', 50), 'Not a number')
  assert.equal(markError('49.5', 50), '')
})

test('analyser figures', () => {
  const s = subjectStats(rows, papers)
  assert.deepEqual(s[0], { subject: 'Mathematics I', max: 50, sat: 3, absent: 1, avg: 33.3, high: 40, low: 30, avgPct: 66.7, weak: 0 })
  const ranked = rankResults(rows, papers)
  assert.deepEqual(scoreBands(ranked).map(b => b.count), [0, 1, 2, 0, 0])
  assert.deepEqual(batchAverages(ranked), [{ batch: 'Udaan', students: 1, avgPct: 85.7 }, { batch: 'Pragati', students: 2, avgPct: 60 }])
  assert.deepEqual(topPerBatch(ranked, 1).map(w => [w.student_name, w.batchRank]), [['Asha', 1], ['Bina', 1], ['Dina', 1]])
})

test('series ranking averages across tests and shows the change', () => {
  const tests = [{ id: 't1' }, { id: 't2' }]
  const p = { t1: papers, t2: papers }
  const marks = [
    ...rows.map(r => ({ ...r, test_id: 't1' })),
    { test_id: 't2', student_id: 'b', student_name: 'Bina', batch: 'Pragati', subject: 'Mathematics I', marks: 50 },
    { test_id: 't2', student_id: 'b', student_name: 'Bina', batch: 'Pragati', subject: 'EVS', marks: 20 },
  ]
  const s = seriesRanking(marks, tests, p)
  const bina = s.find(x => x.student_name === 'Bina')
  assert.equal(bina.pct, 80); assert.equal(bina.change, 40); assert.equal(bina.rank, 2)
  assert.equal(s[0].student_name, 'Asha')
})

test('helpers', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st'])
  assert.ok(nameMatches('Sir Roshan Singh', 'Roshan')); assert.ok(!nameMatches('Ramesh Singh', 'Roshan')); assert.ok(nameMatches('Sandhyarani Devi', 'Sandhya'))   // a short panel name also matches the longer login name
  assert.equal(safeUrl('javascript:alert(1)'), ''); assert.equal(safeUrl('https://x.org/a'), 'https://x.org/a')
})

import { prizeList, testCycle, splitChapters } from '../src/missionFoundationData.js'

test('prize list: toppers, subject toppers, most improved and full attendance', () => {
  const tests = [{ id: 't1' }, { id: 't2' }]
  const p = { t1: papers, t2: papers }
  const marks = [
    ...rows.map(r => ({ ...r, test_id: 't1' })),
    { test_id: 't2', student_id: 'b', student_name: 'Bina', batch: 'Pragati', subject: 'Mathematics I', marks: 50 },
    { test_id: 't2', student_id: 'b', student_name: 'Bina', batch: 'Pragati', subject: 'EVS', marks: 20 },
  ]
  const one = prizeList({ marks, tests: [tests[0]], papersByTest: p, topN: 1 })
  assert.deepEqual(one.filter(x => x.group === 'Toppers').map(x => x.student_name), ['Asha', 'Bina', 'Dina'])
  assert.deepEqual(one.filter(x => x.group === 'Subject toppers').map(x => [x.award, x.student_name]), [['Subject Topper · Mathematics I', 'Asha'], ['Subject Topper · EVS', 'Asha']])
  const all = prizeList({ marks, tests, papersByTest: p, series: true, topN: 1 })
  assert.deepEqual(all.filter(x => x.group === 'Most improved').map(x => x.student_name), ['Bina'])
  assert.deepEqual(all.filter(x => x.group === 'Full attendance').map(x => x.student_name), ['Bina'])
  // Maths I: Asha 80% (one test), Bina (60 + 100) / 2 = 80% → a tie, both get the prize
  assert.deepEqual(all.filter(x => x.award_key === 'subject-maths1').map(x => x.student_name).sort(), ['Asha', 'Bina'])
})

test('test cycle shows the next step', () => {
  const papers2 = [{ subject: 'EVS', syllabus: 'Plants; Water', status: 'Approved' }]
  const c = testCycle({ papers: papers2, teaching: [{ subject: 'EVS', chapter: 'Plants', done: true }], checklist: {}, marksRows: 0, students: 10 })
  assert.equal(c.current, 0)
  assert.equal(c.steps[0].value, 0.5)
  assert.equal(c.steps[1].value, 1)
  assert.deepEqual(splitChapters('A; B\nC;'), ['A', 'B', 'C'])
})

import { copyFormatPlan } from '../src/missionFoundationData.js'

test('copy format: updates matching papers, adds missing subjects, skips approved ones', () => {
  const src = [
    { subject: 'Mathematics I', questions: 20, marks_each: 1, setter: 'Kabiraj', verifier: 'Roshan', syllabus: 'Fractions' },
    { subject: 'EVS', questions: 20, marks_each: 1, setter: 'Arjun', verifier: 'Roshan' },
  ]
  const targets = [
    { test_id: 't2', papers: [{ id: 'p1', subject: 'Mathematics I', questions: 25, marks_each: 2, setter: 'Lenin', status: 'Pending' }] },
    { test_id: 't3', papers: [
      { id: 'p2', subject: 'Mathematics I', questions: 20, marks_each: 1, status: 'Pending' },
      { id: 'p3', subject: 'EVS', questions: 25, marks_each: 2, status: 'Approved' },
    ] },
  ]
  const plan = copyFormatPlan(src, targets, { pattern: true })
  assert.deepEqual(plan.updates, [{ id: 'p1', patch: { questions: 20, marks_each: 1 } }])
  assert.equal(plan.inserts.length, 1)
  assert.deepEqual([plan.inserts[0].test_id, plan.inserts[0].subject, plan.inserts[0].questions, plan.inserts[0].setter], ['t2', 'EVS', 20, ''])
  assert.equal(plan.skipped, 1)
  const withTeachers = copyFormatPlan(src, targets.slice(0, 1), { pattern: true, teachers: true, syllabus: true })
  assert.deepEqual(withTeachers.updates[0].patch, { questions: 20, marks_each: 1, setter: 'Kabiraj', verifier: 'Roshan', syllabus: 'Fractions' })
})

test('foundation roster takes every Udaan / Pragati student and flags Foundation students with no batch', async () => {
  const { foundationRoster } = await import('../src/missionFoundationData.js')
  const r = foundationRoster([
    { id: 1, name: 'Zed', batch: 'UDAAN — ENG', course: '' },
    { id: 2, name: 'Amy', batch: 'Elite', course: 'Foundation' },
    { id: 3, name: 'Bo', batch: 'prime', course: '' },
    { id: 4, name: 'Cy', batch: '', course: 'Foundation' },
    { id: 5, name: 'Di', batch: 'Achiever', course: 'Sainik' },
  ])
  assert.deepEqual(r.placed.map(s => [s.name, s.batchName]), [['Amy', 'Udaan'], ['Bo', 'Pragati'], ['Zed', 'Udaan']])
  assert.deepEqual(r.unplaced.map(s => s.name), ['Cy'])
})

test('teacher names: honorifics dropped and never doubled', async () => {
  const { cleanTeacherName, titled } = await import('../src/missionFoundationData.js')
  assert.equal(cleanTeacherName('  Sir  Umesh '), 'Umesh')
  assert.equal(cleanTeacherName('Mr. Umesh'), 'Umesh')
  assert.equal(titled('Umesh'), 'Sir Umesh')
  assert.equal(titled('Sir Umesh'), 'Sir Umesh')
  assert.equal(titled('Sandhya'), 'Madam Sandhya')
})

test('share tests between a subject\'s teachers in turn', async () => {
  const { shareTests } = await import('../src/missionFoundationData.js')
  const ps = [1, 2, 3, 4, 5].map(n => ({ id: 'p' + n, subject: 'Reasoning', status: n === 3 ? 'Approved' : 'Pending' }))
  const out = shareTests(ps, ['Roshan', 'Umesh'])
  assert.deepEqual(out.map(o => [o.id, o.setter, o.verifier]), [['p1', 'Roshan', 'Umesh'], ['p2', 'Umesh', 'Roshan'], ['p4', 'Roshan', 'Umesh'], ['p5', 'Umesh', 'Roshan']])
})

test('a teacher saved as "Sir Umesh" still matches the login Umesh', async () => {
  const { nameMatches } = await import('../src/missionFoundationData.js')
  assert.equal(nameMatches('Umesh Singh', 'Sir Umesh'), true)
  assert.equal(nameMatches('Roshan', 'Umesh'), false)
})

import { BATCHES as B2, DEFAULT_CLASSES, applyClasses, settersOf, isSetter, papersForClass, copyForClass } from '../src/missionFoundationData.js'

test('applyClasses replaces the shared class list in place and falls back to Udaan / Pragati', () => {
  const ref = B2
  assert.deepEqual(applyClasses(['Class 5', ' Class 6 ', 'Class 5', '']), ['Class 5', 'Class 6'])
  assert.equal(ref, B2); assert.deepEqual([...B2], ['Class 5', 'Class 6'])          // same array object, new contents
  assert.deepEqual(applyClasses([]), DEFAULT_CLASSES); assert.deepEqual([...B2], DEFAULT_CLASSES)
})

test('two setters: both count, the second is optional', () => {
  assert.deepEqual(settersOf({ setter: 'Kabiraj', setter2: 'Lenin' }), ['Kabiraj', 'Lenin'])
  assert.deepEqual(settersOf({ setter: 'Kabiraj', setter2: 'Kabiraj' }), ['Kabiraj'])
  assert.deepEqual(settersOf({ setter: '', setter2: null }), [])
  assert.equal(isSetter('Sir Lenin Singh', { setter: 'Kabiraj', setter2: 'Lenin' }), true)
  assert.equal(isSetter('Sir Roshan', { setter: 'Kabiraj', setter2: 'Lenin' }), false)
})

test('papersForClass: a class paper replaces the shared one for that subject only', () => {
  const rows = [
    { id: 1, subject: 'Mathematics I', class_name: '', questions: 25 }, { id: 2, subject: 'Reasoning', class_name: '', questions: 25 },
    { id: 3, subject: 'Mathematics I', class_name: 'Pragati', questions: 40 },
  ]
  assert.deepEqual(papersForClass(rows, '').map(p => p.id), [1, 2])
  assert.deepEqual(papersForClass(rows, 'Udaan').map(p => p.id), [1, 2])               // no own paper: shared ones
  assert.deepEqual(papersForClass(rows, 'Pragati').map(p => p.id), [3, 2])             // own Maths I + shared Reasoning
})

test('copyForClass copies the shared papers for a class, skipping subjects it already has', () => {
  const shared = [{ test_id: 't', subject: 'Mathematics I', class_name: '', questions: 25, marks_each: 2, setter: 'A', verifier: 'B', syllabus: 'Fractions' }, { test_id: 't', subject: 'EVS', class_name: '', questions: 25, marks_each: 2 }]
  const out = copyForClass(shared, 'Udaan', [{ subject: 'EVS', class_name: 'Udaan' }])
  assert.equal(out.length, 1); assert.deepEqual([out[0].subject, out[0].class_name, out[0].setter, out[0].status], ['Mathematics I', 'Udaan', 'A', 'Pending'])
})

test('a class with its own paper is ranked out of its own full marks', async () => {
  const { rankResults } = await import('../src/missionFoundationData.js')
  const shared = [{ subject: 'EVS', questions: 25, marks_each: 2 }]
  const all = [...shared, { subject: 'EVS', questions: 25, marks_each: 4, class_name: 'Pragati' }]
  const rows = [{ student_id: 1, student_name: 'A', batch: 'Pragati', subject: 'EVS', marks: 50 }, { student_id: 2, student_name: 'B', batch: 'Udaan', subject: 'EVS', marks: 25 }]
  const r = Object.fromEntries(rankResults(rows, shared, all).map(x => [x.student_id, x]))
  assert.equal(r[1].max, 100); assert.equal(r[1].pct, 50)
  assert.equal(r[2].max, 50); assert.equal(r[2].pct, 50)
  assert.equal(rankResults(rows, shared)[0].max, 50)          // without the class papers it behaves as before
})
