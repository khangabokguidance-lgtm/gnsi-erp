import test from 'node:test'
import assert from 'node:assert/strict'
import { clock, examWindow, classLabel } from '../src/lib/admitFormat.js'

test('clock turns 24-hour times into AM/PM and keeps other text', () => {
  assert.equal(clock('09:00'), '9:00 AM')
  assert.equal(clock('13:30:00'), '1:30 PM')
  assert.equal(clock('00:15'), '12:15 AM')
  assert.equal(clock('12:00'), '12:00 PM')
  assert.equal(clock('10 AM sharp'), '10 AM sharp')
  assert.equal(clock(''), '')
})

test('examWindow adds the duration to the start time', () => {
  assert.equal(examWindow('10:00', 120), '10:00 AM – 12:00 PM')
  assert.equal(examWindow('10:00', 119), '10:00 AM – 11:59 AM')
  assert.equal(examWindow('10:00', 0), '10:00 AM')
  assert.equal(examWindow('Morning', 60), 'Morning')
  assert.equal(examWindow('', 60), '')
})

test('classLabel reads the ways classes are typed', () => {
  assert.equal(classLabel('4'), 'Class 4')
  assert.equal(classLabel('class 5'), 'Class 5')
  assert.equal(classLabel('Class 5→6'), 'Class 5 to 6')
  assert.equal(classLabel('Std V'), 'Std V')
  assert.equal(classLabel(''), '')
})

test('hallTicketNo prints 6-digit roll numbers as they are', async () => {
  const { hallTicketNo } = await import('../src/lib/entranceNumbers.js')
  assert.equal(hallTicketNo('c6f8fdff-5c40-4565-a859-f49a035c7386', 527201), '527201')
  assert.equal(hallTicketNo('c6f8fdff-5c40-4565-a859-f49a035c7386', 12), 'GNSI/7386/0012')
})
