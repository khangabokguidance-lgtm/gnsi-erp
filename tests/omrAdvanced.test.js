import test from 'node:test'
import assert from 'node:assert/strict'
import { advancedChecks, advancedMatrix, ADVANCED_CHECKS } from '../src/lib/omrAdvanced.js'
import { scoreSheet } from '../src/lib/omrCheck.js'

const sections = [{ label: 'Maths', q: 10 }, { label: 'GK', q: 10 }]
const key = 'ABCDABCDABCDABCDABCD'.split('')
const sheet = (who, s) => { const resp = s.split('').map(c => (c === '-' ? '' : c)); return { who, resp, result: scoreSheet(resp, key, sections, { right: 2, wrong: 0 }) } }
const info = who => (String(who).startsWith('?') ? null : { name: who, gcc: 'G' + who })

test('ten checks are listed', () => assert.equal(ADVANCED_CHECKS.length, 10))

test('finds a likely wrong key, a question nobody got right, doubles, blanks, a blank section, patterns, twins and identity problems', () => {
  // Q1 key A but everyone answers B
  const base = 'BBCDABCDABCDABCDABCD'
  const rows = [
    sheet('s1', base), sheet('s2', base), sheet('s3', 'BBCDABCDAB*DABCDABCD'), sheet('s4', 'BBCDABCDAB----------'),
    sheet('s5', 'CCCCCCCCCCABCDABCDAB'), sheet('s6', 'BBCDABCDABCDABCDABCD'), sheet('s7', 'BBCDABCDABCDABCDABCA'),
    sheet('?x', 'BBCDABCDABCDABCDABDD'), sheet('s1', 'BACDABCDABCDABCDABCD'),
  ]
  const f = advancedChecks({ rows, key, info })
  assert.ok(f.key.some(x => x.q === 1), 'wrong key on Q1')
  assert.ok(f.nobody.some(x => x.q === 1))
  assert.ok(f.double.some(x => x.who === 's3'))
  assert.ok(f.blank.some(x => x.who === 's4'))
  assert.ok(f.section.some(x => x.who === 's4' && /GK/.test(x.detail)))
  assert.ok(f.pattern.some(x => x.who === 's5'))
  assert.ok(f.twins.some(x => /s1 & s2/.test(x.who)))
  assert.ok(f.identity.some(x => x.who === '?x'))
  assert.ok(f.identity.some(x => /Checked 2 times/.test(x.detail)))
  assert.equal(advancedMatrix(f)[0][0], 'Check')
})

test('a run of letters that matches the key is not pattern filling', () => {
  const k = 'AAAAAAAAAABCDABCDABC'.split('')
  const resp = k.slice()
  const r = { who: 'a', resp, result: scoreSheet(resp, k, sections, { right: 1, wrong: 0 }) }
  assert.equal(advancedChecks({ rows: [r], key: k, info }).pattern.length, 0)
})
