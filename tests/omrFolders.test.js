import test from 'node:test'
import assert from 'node:assert/strict'
import { keepSheet, sheetsForTest } from '../src/lib/omrFix.js'

test('a kept sheet drops pictures and canvas data and keeps the picture path', () => {
  const k = keepSheet({ id: 's1', roll: '12', name: 'Ama', test: '3', answers: ['A', 'B'], ok: true, thumb: 'data:image/jpeg;base64,xx', src: {}, T: [1], layout: {} }, 'sainik/pre/3/s1.jpg')
  assert.equal(k.pic, 'sainik/pre/3/s1.jpg')
  assert.deepEqual(k.answers, ['A', 'B'])
  assert.equal('thumb' in k, false); assert.equal('src' in k, false); assert.equal('layout' in k, false)
  assert.equal(keepSheet({ id: 'x', pic: 'old.jpg' }).pic, 'old.jpg')
})

test('every sheet read OK goes to the open test’s folder, a misread test bubble too', () => {
  const rows = [{ id: 1, ok: true, test: '3' }, { id: 2, ok: true, test: '4' }, { id: 3, ok: true, test: '' }, { id: 4, ok: false, test: '3' }]
  assert.deepEqual(sheetsForTest(rows, 3).map(r => r.id), [1, 2, 3])
  assert.deepEqual(sheetsForTest(null, 3), [])
})
