import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paperModel, paperHtml, answerKeyHtml, nextPosition, auditPaper, paperCode, repeatPairKey, legacyEditFits } from '../src/lib/missionFoundationPaper.js'

const papers = [
  { subject: 'Mathematics I', questions: 2, marks_each: 2 },
  { subject: 'Reasoning', questions: 3, marks_each: 1 },
  { subject: 'EVS', questions: 1, marks_each: 2 },
]
const q = (id, subject, position, answer = 'A') => ({ id, subject, position, question: `${subject} q${position}`, option_a: 'w', option_b: 'x', option_c: 'y', option_d: 'z', answer })
const qs = [q('1', 'Reasoning', 2, 'C'), q('2', 'Mathematics I', 1), q('3', 'Reasoning', 1, 'B'), q('4', 'Mathematics I', 2, 'D'), q('5', 'Other', 1)]

test('combined paper numbers questions straight through the sections', () => {
  const m = paperModel(papers, qs)
  assert.deepEqual(m.sections.map(s => [s.letter, s.subject, s.start, s.end, s.items.length]), [['A', 'Mathematics I', 1, 2, 2], ['B', 'Reasoning', 3, 4, 2], ['C', 'EVS', 5, 4, 0]])
  assert.equal(m.total, 4)
  assert.equal(m.marks, 2 * 2 + 2 * 1)
  assert.equal(m.wanted, 6)
  assert.deepEqual(m.sections[1].items.map(x => x.answer), ['B', 'C'])   // typed order kept in Set A
})

test('set B shuffles inside a section but keeps answers right', () => {
  const many = Array.from({ length: 12 }, (_, i) => q(String(i), 'Reasoning', i + 1, 'ABCD'[i % 4]))
  const b = paperModel(papers, many, { set: 'B', seed: 't1' })
  const sec = b.sections[1]
  assert.equal(sec.items.length, 12)
  sec.items.forEach(it => {
    const orig = many.find(x => x.id === it.id)
    assert.equal(it.opts.find(o => o.k === it.answer).text, orig['option_' + orig.answer.toLowerCase()])
  })
  assert.deepEqual(paperModel(papers, many, { set: 'B', seed: 't1' }).sections[1].items.map(x => x.id), sec.items.map(x => x.id))
})

test('paper and answer key html', () => {
  const m = paperModel(papers, qs)
  const html = paperHtml(m, { title: 'Test 01', minutes: 120, instructions: 'One\nTwo' })
  assert.match(html, /<i>Section A<\/i>Mathematics I/)
  assert.match(html, /<i>Section B<\/i>Reasoning/)
  assert.doesNotMatch(html, /<i>Section C<\/i>EVS/)       // empty section left out
  assert.match(html, /<small>Duration<\/small><b>120 minutes<\/b>/)
  assert.match(html, /<small>Maximum marks<\/small><b>6<\/b>/)
  assert.match(html, /<b>3\.<\/b>/)
  const key = answerKeyHtml(m, { title: 'Test 01' })
  assert.match(key, /<b>3\.<\/b> B/)
  assert.match(key, /<b>4\.<\/b> C/)
  assert.match(key, /<i class="on">C<\/i>/)              // OMR-style bubble filled for the right option
})

test('paper code on the paper and the key', () => {
  assert.equal(paperCode({ mission: 'Mission Foundation', testName: 'Test 5', set: 'B' }), 'MF-T05-B')
  assert.equal(paperCode({ code: 'X1' }), 'X1')
  const html = paperHtml(paperModel(papers, qs), { mission: 'Mission Foundation', testName: 'Test 05' })
  assert.match(html, /Paper code: MF-T05-A/)
  assert.match(html, /counter\(pages\)/)
})

test('next position', () => {
  assert.equal(nextPosition(qs, 'Reasoning'), 3)
  assert.equal(nextPosition(qs, 'EVS'), 1)
})

test('audit: empty, short and complete sections are told apart', () => {
  const a = auditPaper(paperModel(papers, qs))
  assert.equal(a.kind, 'incomplete')
  assert.deepEqual(a.sections.map(x => x.state), ['full', 'short', 'empty'])
  assert.match(a.text, /4 of 6 questions in 3 sections/); assert.match(a.text, /EVS: no questions yet/); assert.match(a.text, /Reasoning 2\/3 still short/)
  const done = auditPaper(paperModel([{ subject: 'Mathematics I', questions: 2, marks_each: 2 }], [q('1', 'Mathematics I', 1), q('2', 'Mathematics I', 2, 'B')]))
  assert.equal(done.kind, 'complete'); assert.equal(done.ready, true); assert.match(done.text, /Every question has four options and an answer/)
  assert.equal(auditPaper(paperModel(papers, [])).kind, 'empty')
})

test('audit: missing options, missing answers and repeats are listed with their question numbers', () => {
  const bad = [
    { ...q('1', 'Mathematics I', 1), option_c: '' },
    { ...q('2', 'Mathematics I', 2), answer: '' },
    { ...q('3', 'Reasoning', 1), question: 'Mathematics I q2' },
  ]
  const a = auditPaper(paperModel(papers, bad))
  assert.deepEqual(a.issues.map(i => [i.no, i.problem]), [[1, 'needs all four options'], [2, 'has no answer'], [3, 'repeats Q2']])
  assert.match(a.text, /1 without all four options/); assert.match(a.text, /1 without an answer/); assert.match(a.text, /1 repeated/)
})

test('audit: figure questions with the same wording are not repeats; marked pairs are kept', () => {
  const fig = (id, pos, img, opts) => ({ ...q(id, 'Reasoning', pos), question: 'Select the figure which continues the series.', image_data: img, option_a: opts[0], option_b: opts[1], option_c: opts[2], option_d: opts[3] })
  const list = [
    fig('a', 1, 'data:image/png;base64,AAA', ['[[img:data:image/png;base64,1]]', '[[img:data:image/png;base64,2]]', '[[img:data:image/png;base64,3]]', '[[img:data:image/png;base64,4]]']),
    fig('b', 2, 'data:image/png;base64,BBB', ['[[img:data:image/png;base64,5]]', '[[img:data:image/png;base64,6]]', '[[img:data:image/png;base64,7]]', '[[img:data:image/png;base64,8]]']),
    fig('c', 3, 'data:image/png;base64,CCC', ['[[img:data:image/png;base64,1]]', '[[img:data:image/png;base64,2]]', '[[img:data:image/png;base64,3]]', '[[img:data:image/png;base64,4]]']),
  ]
  const one = [{ subject: 'Reasoning', questions: 4, marks_each: 1 }]
  assert.equal(auditPaper(paperModel(one, list)).sections[0].dups, 0)          // same words, different figures
  const twin = { ...list[0], id: 'd', position: 4, option_a: list[0].option_d, option_d: list[0].option_a }   // same figure + options, other order
  const a = auditPaper(paperModel(one, [...list, twin]))
  assert.deepEqual(a.issues.filter(i => i.repeat).map(i => [i.no, i.problem, i.repeat.id, i.repeat.of]), [[4, 'repeats Q1', 'd', 'a']])
  const kept = auditPaper(paperModel(one, [...list, twin]), { keep: new Set([repeatPairKey('a', 'd')]) })
  assert.equal(kept.sections[0].dups, 0)
  // plain text questions with the same words but different options are not repeats either
  const t = [{ ...q('x', 'Reasoning', 1), question: 'Find the odd one out.' }, { ...q('y', 'Reasoning', 2), question: 'Find the odd one out.', option_a: 'k' }]
  assert.equal(auditPaper(paperModel(one, t)).sections[0].dups, 0)
})

test('paper code names the test and the class; an old editor copy fits only its own class', () => {
  assert.equal(paperCode({ mission: 'Mission Foundation 2026-27', testName: 'Knowledge Based Test II', batch: 'Pragati' }), 'MF-KBT2-P-A')
  assert.equal(paperCode({ mission: 'Mission Foundation 2026-27', testName: 'Knowledge Based Test II', batch: 'Udaan', set: 'B' }), 'MF-KBT2-U-B')
  const udaan = '<div class="ti"><h1>Knowledge Based Test II<span class="bt">Udaan</span></h1></div>'
  assert.equal(legacyEditFits(udaan, 'Udaan', false), true)
  assert.equal(legacyEditFits(udaan, 'Pragati', false), false)
  assert.equal(legacyEditFits(udaan, '', false), false)
  assert.equal(legacyEditFits('<div class="ti"><h1>Test</h1></div>', '', false), true)
  assert.equal(legacyEditFits('<div class="ti"><h1>Test</h1></div>', '', true), false)
})
