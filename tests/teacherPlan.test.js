import test from 'node:test'
import assert from 'node:assert/strict'
import { subjectKeys, sainikTeachers, placeInGroups, teachingDays, teacherPlan } from '../src/lib/teacherPlan.js'
import { flattenPeriods } from '../src/timetableData.js'

test('subject names from the time table and the papers meet', () => {
  assert.deepEqual(subjectKeys('Mathematics'), subjectKeys('Maths'))
  assert.deepEqual(subjectKeys('GK'), subjectKeys('General Knowledge'))
  assert.deepEqual(subjectKeys('Science + GK'), ['science', 'gk'])
  assert.deepEqual(subjectKeys('English Grammar'), ['grammar'])
})

test('teachers get only their Sainik classes, once however many days', () => {
  const e = (day_name, class_name, teacher_name) => ({ day_name, class_name, teacher_name, subject_name: 'GK', period_name: '8:00 AM–8:50 AM' })
  const t = sainikTeachers([e('Monday', 'Sainik A', 'Sir Deepak'), e('Tuesday', 'Sainik A', 'Deepak'), e('Monday', 'Udaan', 'Sir Deepak')])
  assert.equal(t.length, 1)
  assert.deepEqual(t[0].classes, [{ group: 'Sainik A', subject: 'GK', periods: ['8:00 AM–8:50 AM'] }])
  const sunder = sainikTeachers(flattenPeriods().map(p => ({ class_name: p.batch, subject_name: p.subject, teacher_name: p.teacher_name, period_name: p.period_from }))).find(x => x.name === 'Sir Sunder')
  assert.deepEqual(sunder.classes.map(c => c.group + ' ' + c.subject), ['Sainik A Mathematics', 'Sainik D GK', 'Sainik C GK'])
})

test('students are placed by GCC, then name; a name in two groups is not guessed', () => {
  const groups = [{ name: 'Sainik A', students: [{ name: 'Ana', gcc: 'GCC-007' }, { name: 'Bo', gcc: '' }] }, { name: 'Sainik B', students: [{ name: 'Bo', gcc: '' }] }]
  const { of, unplaced } = placeInGroups([{ sid: 1, name: 'Anna', gcc: '7' }, { sid: 2, name: 'Bo', gcc: '' }], groups)
  assert.equal(of.get(1), 'Sainik A')
  assert.deepEqual(unplaced.map(s => s.sid), [2])
})

test('teaching days skip Sunday', () => {
  assert.deepEqual(teachingDays('2026-12-26', 2), ['2026-12-28', '2026-12-29'])   // the 26th is a Saturday
})

test('the plan has the teacher’s own subject and group, whole class first', () => {
  const ch = (subject, chapter, got) => ({ key: `${subject}|${chapter}`, subject, chapter, got, max: 10, pct: got * 10, weak: got < 4 })
  const st = (sid, a, b) => ({ sid, name: 'S' + sid, batch: 'Achiever', chapters: [ch('Mathematics', 'Ratio', a), ch('Mathematics', 'LCM', b), ch('Science', 'Cell', 0)] })
  const students = [st(1, 1, 1), st(2, 2, 8), st(3, 3, 9), st(4, 9, 9), st(5, 0, 0)]
  const placed = new Map([[1, 'Sainik A'], [2, 'Sainik A'], [3, 'Sainik A'], [4, 'Sainik A'], [5, 'Sainik B']])
  const [c] = teacherPlan({ classes: [{ group: 'Sainik A', subject: 'Mathematics', periods: [] }] }, students, placed, new Map(), '2026-12-27')
  assert.equal(c.size, 4)
  assert.deepEqual(c.items.map(x => [x.chapter, x.need, x.weak.length, x.date]), [['Ratio', 'class', 3, '2026-12-28'], ['LCM', 'one', 1, '2026-12-29']])
})
