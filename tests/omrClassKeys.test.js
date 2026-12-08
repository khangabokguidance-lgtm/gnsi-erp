import test from 'node:test'
import assert from 'node:assert/strict'
import { splitKeys, packKeys } from '../src/lib/omrClassKeys.js'
import { parseKey } from '../src/lib/omrCheck.js'

test('one key text carries the common key and each class\'s own key', () => {
  const text = packKeys('1A 2B 3C', { udaan: '1D 2D 3D', pragati: '1B 2A 3C' })
  assert.equal(text, '1A 2B 3C\n#UDAAN\n1D 2D 3D\n#PRAGATI\n1B 2A 3C')
  const p = splitKeys(text)
  assert.equal(p.common, '1A 2B 3C'); assert.deepEqual(p.classes, { udaan: '1D 2D 3D', pragati: '1B 2A 3C' })
  assert.deepEqual(parseKey(p.classes.udaan, 3), ['D', 'D', 'D'])
})

test('a plain key has no class keys, and empty class keys are not written', () => {
  assert.deepEqual(splitKeys('ABCD'), { common: 'ABCD', classes: {} })
  assert.equal(packKeys('ABCD', { udaan: '  ' }), 'ABCD')
  assert.equal(packKeys('', { udaan: 'AB' }), '\n#UDAAN\nAB')
  assert.deepEqual(splitKeys(packKeys('', { udaan: 'AB' })), { common: '', classes: { udaan: 'AB' } })
})
