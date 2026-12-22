import test from 'node:test'
import assert from 'node:assert/strict'
import { wouldBecomeViewOnly, isOn, ENFORCED_MODULES } from '../src/lib/crudEnforce.js'

const admin = r => r === 'Admin'
test('read-only rows on enforced modules are listed per role; admins and writers are not', () => {
  const rows = [
    { role: 'Teacher', module_key: 'attendance', can_read: true, can_add: false, can_edit: false, can_delete: false },
    { role: 'Teacher', module_key: 'exams', can_read: true },
    { role: 'Teacher', module_key: 'students', can_read: true, can_edit: true },
    { role: 'Accounts', module_key: 'fees', allowed: true },
    { role: 'Admin', module_key: 'fees', can_read: true },
    { role: 'Hostel', module_key: 'hostel', can_read: false },
  ]
  const r = wouldBecomeViewOnly(rows, admin)
  assert.deepEqual(r, [{ role: 'Accounts', modules: ['fees'] }, { role: 'Teacher', modules: ['attendance'] }])
})
test('setting value forms and the module list', () => {
  assert.ok(isOn('true') && isOn(true) && !isOn('false') && !isOn(undefined))
  assert.ok(ENFORCED_MODULES.includes('students') && !ENFORCED_MODULES.includes('exams'))
})
