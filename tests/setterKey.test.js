import test from 'node:test'
import assert from 'node:assert/strict'
import { setterKeyScope, setterKeyNote } from '../src/lib/setterKey.js'

const ALL = ['Mathematics', 'Reasoning', 'Science', 'GK', 'Grammar', 'Vocabulary']

test('a person who sets nothing in the test gets no key', () => {
  assert.deepEqual(setterKeyScope({ mine: [], all: ALL, testDate: '2026-12-01', today: '2026-12-10' }), { sections: [], full: false })
  assert.deepEqual(setterKeyScope({ mine: ['History'], all: ALL, testDate: '2026-12-01', today: '2026-12-10' }), { sections: [], full: false })
})

test('before the test date a setter sees only their own sections, in paper order', () => {
  const r = setterKeyScope({ mine: ['Science', 'Mathematics'], all: ALL, testDate: '2026-12-10', today: '2026-12-05' })
  assert.deepEqual(r, { sections: ['Mathematics', 'Science'], full: false })
})

test('on and after the test date a setter sees the whole key', () => {
  assert.deepEqual(setterKeyScope({ mine: ['Science'], all: ALL, testDate: '2026-12-10', today: '2026-12-10' }), { sections: ALL, full: true })
  assert.deepEqual(setterKeyScope({ mine: ['Science'], all: ALL, testDate: '2026-12-10', today: '2027-01-02' }), { sections: ALL, full: true })
})

test('with no test date the key stays limited to the setter’s sections', () => {
  assert.deepEqual(setterKeyScope({ mine: ['GK'], all: ALL, testDate: '', today: '2026-12-10' }), { sections: ['GK'], full: false })
})

test('a setter of every section sees the full key even before the date', () => {
  assert.equal(setterKeyScope({ mine: ALL, all: ALL, testDate: '2026-12-10', today: '2026-12-01' }).full, true)
})

test('the note says what is shown', () => {
  assert.equal(setterKeyNote({ sections: ALL, full: true }), 'Answer key of the whole test.')
  assert.equal(setterKeyNote({ sections: ['GK'], full: false, testDate: '2026-12-10' }, d => 'D' + d), 'Answer key of your section (GK). The whole key opens on D2026-12-10.')
  assert.equal(setterKeyNote({ sections: [], full: false }), '')
})
