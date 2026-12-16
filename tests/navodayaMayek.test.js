import test from 'node:test'
import assert from 'node:assert/strict'
import { canUseMayekMaker, checkQuestion, parsePasted, toModel, progress, SECTIONS } from '../src/lib/navodayaMayek.js'
import { buildModel, numbered, answerKey, makeSet } from '../src/mayekPaper.js'

test('only admins and Computer Staffs may use the maker', () => {
  assert.equal(canUseMayekMaker({ role: 'Admin' }), true)
  assert.equal(canUseMayekMaker({ role: 'Computer Staffs' }), true)
  assert.equal(canUseMayekMaker({ role: 'Teacher' }), false)
  assert.equal(canUseMayekMaker(null), false)
})

test('a question needs text, four different options and an answer that exists', () => {
  const ok = { question: 'ꯃꯥꯌ', option_a: 'ꯀ', option_b: 'ꯈ', option_c: 'ꯒ', option_d: 'ꯉ', answer: 'B' }
  assert.deepEqual(checkQuestion(ok), [])
  assert.ok(checkQuestion({ ...ok, option_c: '' }).some(x => /option C/.test(x)))
  assert.ok(checkQuestion({ ...ok, option_d: 'ꯀ' }).some(x => /same/.test(x)))
  assert.ok(checkQuestion({ ...ok, answer: 'E' }).length)
  assert.ok(checkQuestion({ ...ok, question: ' ' }).length)
})

test('pasted blocks: options on lines or on one line, answer line, bad blocks are reported', () => {
  const t = '1. Q one\nA) a1\nB) b1\nC) c1\nD) d1\nAns: C\n\n2. Q two\n(A) a2 (B) b2 (C) c2 (D) d2\nAnswer: B\n\n3. Q three\nA) x\nB) y\nAns: A'
  const { good, bad } = parsePasted(t)
  assert.equal(good.length, 2); assert.equal(bad.length, 1)
  assert.deepEqual([good[0].question, good[0].option_c, good[0].answer], ['Q one', 'c1', 'C'])
  assert.deepEqual([good[1].option_a, good[1].option_d, good[1].answer], ['a2', 'd2', 'B'])
  assert.equal(bad[0].block, 3)
})

test('the saved questions become a paper the Mayek print page understands, with sets and an answer key', () => {
  const q = (section, n, ans) => ({ section, question: 'Q' + n, option_a: 'a' + n, option_b: 'b' + n, option_c: 'c' + n, option_d: 'd' + n, answer: ans })
  const m = toModel([q('language', 3, 'D'), q('mental', 1, 'A'), q('mental', 2, 'B')])
  assert.deepEqual(m.blocks.map(b => b.type), ['section', 'question', 'question', 'section', 'question'])   // sections in pattern order
  assert.equal(numbered(m).filter(b => b.type === 'question').length, 3)
  assert.deepEqual(answerKey(m).map(k => [k.no, k.letter]), [[1, 'a'], [2, 'b'], [3, 'd']])
  const b = makeSet(m, 1)                                     // a shuffled set keeps each answer with its option
  const text = x => x.body.filter(o => o.kind === 'option').map(o => o.mm)
  for (const qq of b.blocks.filter(x => x.type === 'question')) {
    const i = 'abcd'.indexOf(qq.answer); const n = qq.mm.slice(1)
    assert.equal(text(qq)[i], ['a', 'b', 'c', 'd'][{ 1: 0, 2: 1, 3: 3 }[n]] + n)
  }
  assert.equal(buildModel([]).blocks.length, 0)
})

test('progress counts the questions of each section against the pattern', () => {
  const p = progress([{ section: 'mental' }, { section: 'mental' }, { section: 'language' }])
  assert.deepEqual(p.map(x => [x.key, x.have, x.q]), [['mental', 2, 40], ['arithmetic', 0, 20], ['language', 1, 20]])
  assert.equal(SECTIONS.reduce((s, x) => s + x.q, 0), 80)
})

test('a teacher the admin ticked by name may use the maker', async () => {
  const { serializeStaff, parseStaff } = await import('../src/lib/navodayaMayek.js')
  const value = serializeStaff(['Sandhya', 'Kabiraj', 'Sandhya'])
  assert.deepEqual(parseStaff(value), ['Kabiraj', 'Sandhya'])
  assert.equal(canUseMayekMaker({ role: 'Teacher', name: 'Kabiraj' }, value), true)
  assert.equal(canUseMayekMaker({ role: 'Teacher', name: 'Someone' }, value, 'sandhya'), true)   // staff name, any case
  assert.equal(canUseMayekMaker({ role: 'Teacher', name: 'Someone' }, value), false)
  assert.equal(canUseMayekMaker({ role: 'Teacher', name: 'Someone' }, ''), false)
})
