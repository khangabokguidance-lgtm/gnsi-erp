// Sainik PYQs: data integrity, chapter ranking, Syllabus-plan matching, paper maker, year papers and weak areas.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { flatten, rankChapters, matchChapters, buildPaper, yearPaper, weakAreas, chapterStats, PYQ_YEARS } from '../src/lib/sainikPyq.js'
import { planRows } from '../src/data/syllabusPlan2026.js'

const data = JSON.parse(fs.readFileSync(new URL('../public/sainik-pyq/pyq.json', import.meta.url)))
const all = flatten(data)

test('every question is there once, with four options or a figure, and an answer', () => {
  assert.equal(all.length, 1125)
  assert.equal(new Set(all.map(r => r.id)).size, 1125)
  for (const y of PYQ_YEARS) assert.equal(all.filter(r => r.year === y).length, 125, `year ${y}`)
  for (const r of all) {
    assert.match(r.q.ans || '', /^([a-d]|none)$/, r.id)
    assert.ok(r.q.opts.length === 4 || r.q.img?.length, r.id)
    if (r.q.opts.length) assert.deepEqual(r.q.opts.map(o => o.k), ['a', 'b', 'c', 'd'], r.id)
  }
  for (const img of all.flatMap(r => r.q.img || [])) assert.ok(fs.existsSync(new URL('../public/sainik-pyq/' + img.src, import.meta.url)), img.src)
})

test('chapter ranking: stats add up and the top quarter is must-teach', () => {
  const maths = data.subjects.find(s => s.id === 'maths')
  const r = rankChapters(maths)
  assert.equal(r.reduce((n, x) => n + x.total, 0), maths.count)
  assert.equal(r[0].tier, 'must')
  assert.ok(r.every((x, i) => i === 0 || r[i - 1].score >= x.score))
  const s = chapterStats(maths.chapters[0])
  assert.equal(Object.values(s.per).reduce((a, b) => a + b, 0), s.total)
})

test('Syllabus plan chapters link to PYQ chapters', () => {
  const t = (subj, text) => matchChapters(data, subj, text).map(x => x.c.title)
  assert.deepEqual(t('Mathematics', 'LCM & HCF'), ['LCM and HCF'])
  assert.ok(t('Reasoning', 'Analogy').includes('Analogies'))
  assert.ok(t('Reasoning', 'Coding Decoding').includes('Critical Thinking and Problem Solving'))
  assert.ok(t('Reasoning', 'Mirror Image').includes('Visual and Logical Reasoning'))
  assert.ok(!t('Science', 'Shape of the earth & Gravitation').includes('Art and Culture of India'))
  let miss = 0
  for (const row of planRows()) for (const c of row.chapter.split(';').map(x => x.trim()).filter(Boolean)) if (!matchChapters(data, row.subject, c).length) miss++
  assert.equal(miss, 0)
})

test('paper maker: AISSEE order, counts, chapter and year filters, repeatable by seed', () => {
  const p = buildPaper(data, { counts: { language: 25, maths: 50, intelligence: 25, gk: 25 }, spread: 'weighted', seed: 3 })
  assert.deepEqual(p.map(s => s.sec), ['A', 'B', 'C', 'D'])
  assert.deepEqual(p.map(s => s.rows.length), [25, 50, 25, 25])
  assert.deepEqual(p.flatMap(s => s.rows.map(r => r.serial)), Array.from({ length: 125 }, (_, i) => i + 1))
  assert.equal(new Set(p.flatMap(s => s.rows.map(r => r.id))).size, 125)
  const again = buildPaper(data, { counts: { language: 25, maths: 50, intelligence: 25, gk: 25 }, spread: 'weighted', seed: 3 })
  assert.deepEqual(again.flatMap(s => s.rows.map(r => r.id)), p.flatMap(s => s.rows.map(r => r.id)))
  const only = buildPaper(data, { counts: { maths: 10 }, chapters: { maths: new Set([3]) }, from: 2019, to: 2021, seed: 1 })
  assert.equal(only.length, 1)
  assert.ok(only[0].rows.every(r => r.chNo === 3 && r.year >= 2019 && r.year <= 2021))
  assert.equal(only[0].rows.length + only[0].short, 10)
})

test('year paper rebuilds the printed order 1–125', () => {
  const b = yearPaper(data, 2024)
  assert.deepEqual(b.flatMap(x => x.rows.map(r => r.no)), Array.from({ length: 125 }, (_, i) => i + 1))
})

test('weak areas: below the cut-off, a Pre Mock points to its syllabus chapters; a Mega Mock to must-teach chapters', () => {
  const results = [
    { series: 'pre', test_no: 1, gcc_no: 'G1', student_name: 'Asha', batch: 'A', marks: { Mathematics: 10, Reasoning: 18 }, max_marks: { Mathematics: 60, Reasoning: 20 } },
    { series: 'Mega Mock', test_no: 2, gcc_no: 'G1', student_name: 'Asha', batch: 'A', marks: { English: 5 }, max_marks: { English: 50 } },
    { series: 'pre', test_no: 1, gcc_no: 'G2', student_name: 'Bina', batch: 'A', marks: { Mathematics: 55 }, max_marks: { Mathematics: 60 } },
  ]
  const w = weakAreas(data, results, { '1|Mathematics': 'LCM and HCF; Fractions' }, 50)
  assert.equal(w.students.length, 1)
  const ch = w.students[0].chapters
  assert.ok(ch.some(c => c.title === 'LCM and HCF' && !c.general && c.from.includes('Pre 1')))
  assert.ok(ch.some(c => c.sid === 'language' && c.general))
  assert.ok(!ch.some(c => c.sid === 'intelligence'))
  assert.equal(w.classWide[0].students, 1)
})

test('limitBrowse draws only the first questions and keeps passages with their questions', async () => {
  const { limitBrowse } = await import('../src/lib/sainikPyq.js')
  const Q = n => ({ q: { no: n } }), N = { t: 'Read the passage' }
  const list = [[{ no: 1 }, [{ y: 2024, items: [Q(1), Q(2), N, Q(3)] }, { y: 2025, items: [Q(4)] }]], [{ no: 2 }, [{ y: 2024, items: [N, Q(5)] }]]]
  const a = limitBrowse(list, 2)
  assert.equal(a.hidden, 3)
  assert.equal(a.list.length, 1); assert.deepEqual(a.list[0][1][0].items.map(i => i.q?.no), [1, 2])   // the passage before Q3 is not left hanging
  const b = limitBrowse(list, 100)
  assert.equal(b.hidden, 0); assert.equal(b.list.length, 2)
})
