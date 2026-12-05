import test from 'node:test'
import assert from 'node:assert/strict'
import { isOwnUpload } from '../src/missionSainikData.js'

const staff = ['Pawan Nongthombam', 'Arjun Singh', 'Sandhyarani Devi', 'Sandhya Chanu']
test('the setter opens their own questions however the name is written', () => {
  assert.ok(isOwnUpload('Pawan Nongthombam', 'Pawan Nongthombam', staff))
  assert.ok(isOwnUpload('Sir Pawan Nongthombam', 'Pawan Nongthombam', staff))
  assert.ok(isOwnUpload('Pawan Nongthombam', 'Pawan', staff))
  assert.ok(isOwnUpload('pawan nongthombam', 'Sir Pawan Nongthombam', staff))
})
test('other teachers do not', () => {
  assert.ok(!isOwnUpload('Arjun Singh', 'Pawan Nongthombam', staff))
  assert.ok(!isOwnUpload('Sandhya Chanu', 'Sandhyarani Devi', staff))
  assert.ok(!isOwnUpload('', 'Pawan', staff))
})
