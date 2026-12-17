import test from 'node:test'
import assert from 'node:assert/strict'
import { validateForm, usualFee, formCounts, parseTable, importDate, parseFormImport, receiptHtml, canReceipt, exportRows, EXPORT_COLUMNS, auditLines } from '../src/lib/formCollection.js'
import { notBackMessage, canRemindNotBack } from '../src/lib/formWhatsApp.js'

const REQ = { dob: '2016-01-02', gender: 'Boy', category: 'General', idp: 'No', aadhaar_last4: '1234', father_name: 'F', mother_name: 'M',
  whatsapp: '9862012345', addr_village: 'V', addr_district: 'Thoubal', heard: ['Friend / relative'] }
const base = o => ({ form_no: 'F-9', student_name: 'Abc Def', course: 'Sainik', taken_on: '2026-12-11', status: 'Taken', pay_mode: 'Cash', fee_paid: 100, receipt_no: 'R-9',
  phone: '9862011111', current_class: 'Class 4', school: 'S', ...o, details: { ...REQ, ...(o?.details || {}) } })
const ex = (o = {}) => ({ id: Math.random(), session: '2027-28', form_no: 'F-1', student_name: 'Other Child', course: 'Sainik', taken_on: '2026-12-10', status: 'Taken', pay_mode: 'Cash', fee_paid: 100, receipt_no: 'R-1', phone: '9000000001', ...o })

test('the same UPI transaction ID cannot be used on two live forms', () => {
  const v = validateForm(base({ pay_mode: 'UPI', receipt_no: 'utr123' }), [ex({ pay_mode: 'UPI', receipt_no: 'UTR123', form_no: 'F-1' })])
  assert.equal(v.ok, false)
  assert.match(v.errors.join(' '), /UPI transaction ID utr123 is already on form F-1/)
})
test('a bank reference is unique too, but a cancelled form frees it', () => {
  assert.equal(validateForm(base({ pay_mode: 'Bank', receipt_no: 'B-77' }), [ex({ pay_mode: 'Bank', receipt_no: 'b-77' })]).ok, false)
  assert.equal(validateForm(base({ pay_mode: 'Bank', receipt_no: 'B-77' }), [ex({ pay_mode: 'Bank', receipt_no: 'B-77', status: 'Cancelled' })]).ok, true)
})
test('a repeated cash receipt number is only a warning', () => {
  const v = validateForm(base({ receipt_no: 'R-1' }), [ex()])
  assert.equal(v.ok, true)
  assert.ok(v.warnings.some(w => /Receipt number R-1 is already on form F-1/.test(w)))
})
test('editing a form does not clash with itself', () => {
  const me = ex({ id: 7, pay_mode: 'UPI', receipt_no: 'UTR9' })
  assert.equal(validateForm({ ...base({ pay_mode: 'UPI', receipt_no: 'UTR9' }), id: 7 }, [me]).ok, true)
})
test('free forms never clash on receipt', () => {
  const v = validateForm(base({ pay_mode: 'Free / waived', receipt_no: 'staff ward' }), [ex({ pay_mode: 'Free / waived', receipt_no: 'staff ward' })])
  assert.equal(v.ok, true)
  assert.ok(!v.warnings.some(w => /already on form/.test(w)))
})

test('usual fee: needs 3 forms and half of them on one amount', () => {
  const rows = [ex({ fee_paid: 100 }), ex({ fee_paid: 100 }), ex({ fee_paid: 100 }), ex({ fee_paid: 150 })]
  assert.deepEqual(usualFee(rows, 'Sainik'), { amount: 100, count: 3, of: 4 })
  assert.equal(usualFee(rows.slice(0, 2), 'Sainik'), null)
  assert.equal(usualFee([ex({ fee_paid: 100 }), ex({ fee_paid: 150 }), ex({ fee_paid: 200 }), ex({ fee_paid: 250 })], 'Sainik'), null)
  assert.equal(usualFee(rows, 'RMS'), null)
})
test('a fee different from the usual fee warns but saves', () => {
  const rows = [ex({ fee_paid: 100 }), ex({ fee_paid: 100 }), ex({ fee_paid: 100 })]
  const v = validateForm(base({ fee_paid: 80, receipt_no: 'R-50' }), rows)
  assert.equal(v.ok, true)
  assert.ok(v.warnings.some(w => /different from the usual ₹100/.test(w)))
  assert.ok(!validateForm(base({ fee_paid: 100, receipt_no: 'R-51' }), rows).warnings.some(w => /usual/.test(w)))
})

test('same phone on another child warns (siblings are allowed)', () => {
  const v = validateForm(base({ phone: '9000000001' }), [ex()])
  assert.equal(v.ok, true)
  assert.ok(v.warnings.some(w => /phone number is also on form F-1/.test(w)))
})

test('refund: only on a cancelled form, with a reason, up to the fee paid', () => {
  const ok = validateForm(base({ status: 'Cancelled', refund_amount: 60, refund_reason: 'Withdrew', refund_on: '2026-12-20' }), [])
  assert.equal(ok.ok, true)
  assert.equal(ok.row.refund_amount, 60)
  assert.match(validateForm(base({ refund_amount: 50, refund_reason: 'x' }), []).errors.join(' '), /only be recorded on a Cancelled form/)
  assert.match(validateForm(base({ status: 'Cancelled', refund_amount: 500, refund_reason: 'x' }), []).errors.join(' '), /more than the fee paid/)
  assert.match(validateForm(base({ status: 'Cancelled', refund_amount: 50 }), []).errors.join(' '), /type the reason/)
  const dated = validateForm(base({ status: 'Cancelled', refund_amount: 50, refund_reason: 'x' }), [])
  assert.match(dated.row.refund_on, /^\d{4}-\d{2}-\d{2}$/)
})
test('no refund means no refund date or reason is kept', () => {
  const v = validateForm(base({ refund_on: '2026-12-20', refund_reason: 'stale' }), [])
  assert.equal(v.row.refund_amount, null); assert.equal(v.row.refund_on, null); assert.equal(v.row.refund_reason, null)
})
test('counts: refunded and fee still held on cancelled forms', () => {
  const c = formCounts([ex({ fee_paid: 100 }), ex({ status: 'Cancelled', fee_paid: 100, refund_amount: 60 }), ex({ status: 'Cancelled', fee_paid: 100 })])
  assert.equal(c.fee, 100); assert.equal(c.refunded, 60); assert.equal(c.feeHeld, 140)
})
test('export has the refund columns', () => {
  assert.ok(EXPORT_COLUMNS.includes('Refund'))
  assert.equal(exportRows([ex({ status: 'Cancelled', refund_amount: 60, refund_reason: 'Withdrew' })])[0].Refund, 60)
})

test('lenient check keeps payment rules but skips the long details list', () => {
  const bare = { form_no: 'F-5', student_name: 'Abc', course: 'RMS', taken_on: '2026-12-11', pay_mode: 'Cash', fee_paid: 100, receipt_no: 'R-5' }
  assert.equal(validateForm(bare, []).ok, false)
  assert.equal(validateForm(bare, [], { lenient: true }).ok, true)
  assert.equal(validateForm({ ...bare, receipt_no: '' }, [], { lenient: true }).ok, false)
})

test('CSV parsing: quotes, commas, tabs and blank lines', () => {
  assert.deepEqual(parseTable('a,b\n"x, y","he said ""hi"""\n\n'), [['a', 'b'], ['x, y', 'he said "hi"']])
  assert.deepEqual(parseTable('a\tb\n1\t2'), [['a', 'b'], ['1', '2']])
})
test('import dates', () => {
  assert.equal(importDate('14/12/2026'), '2026-12-14')
  assert.equal(importDate('4-1-27'), '2027-01-04')
  assert.equal(importDate('2026-12-14'), '2026-12-14')
  assert.equal(importDate('31/02/2026'), '31/02/2026')
})
test('import: good rows, bad rows, repeated forms inside the file', () => {
  const text = [
    'Form No,Student Name,Course,Mobile,Date Taken,Date Submitted,Fee,Mode,Receipt No,Father,Weird Col',
    'F-0001,Ravi Kumar,sainik,9862012345,10/12/2026,14/12/2026,100,cash,R-1,Kumar,x',
    'F-0002,Asha Devi,Navodaya,9862012346,11/12/2026,,100,UPI,UTR55,,x',
    'F-0003,Bad Pay,RMS,9862012347,11/12/2026,,,,,,x',
    'F-0004,Twin Utr,RMS,9862012348,11/12/2026,,100,UPI,UTR55,,x',
  ].join('\n')
  const r = parseFormImport(text, [])
  assert.equal(r.rows.length, 4)
  assert.deepEqual(r.unknown, ['Weird Col'])
  assert.equal(r.rows[0].ok, true)
  assert.equal(r.rows[0].row.status, 'Submitted')
  assert.equal(r.rows[0].row.received_on, '2026-12-14')
  assert.equal(r.rows[1].ok, true)
  assert.equal(r.rows[1].row.status, 'Taken')
  assert.equal(r.rows[2].ok, false)
  assert.match(r.rows[2].errors.join(' '), /Payment/)
  assert.equal(r.rows[3].ok, false)
  assert.match(r.rows[3].errors.join(' '), /already on form F-0002/)
  assert.equal(r.ok, 2); assert.equal(r.bad, 2)
})
test('import: a repeated form number in the file or the database is refused; missing numbers continue the series', () => {
  const r = parseFormImport('Name,Course,Fee,Mode,Receipt\nA B,RMS,100,cash,R-1\nC D,RMS,100,cash,R-2', [{ id: 1, session: '2027-28', form_no: 'F-0007', student_name: 'Old', status: 'Taken' }])
  assert.deepEqual(r.rows.map(x => x.row.form_no), ['F-0008', 'F-0009'])
  const dup = parseFormImport('Form No,Name,Course,Fee,Mode,Receipt\nF-0007,A B,RMS,100,cash,R-1', [{ id: 1, session: '2027-28', form_no: 'F-0007', student_name: 'Old', status: 'Taken' }])
  assert.equal(dup.rows[0].ok, false)
})
test('import: nothing but a header is empty', () => {
  assert.equal(parseFormImport('Form No,Name', []).empty, true)
})

test('receipt: shows the amount and escapes names', () => {
  const html = receiptHtml({ form_no: 'F-1', student_name: '<b>X</b>', course: 'Sainik', session: '2027-28', fee_paid: 1200, pay_mode: 'UPI', receipt_no: 'UTR1', taken_on: '2026-12-10', status: 'Taken' })
  assert.match(html, /₹1,200/); assert.match(html, /UPI transaction ID/); assert.match(html, /10\/12\/2026/)
  assert.ok(!html.includes('<b>X</b>')); assert.match(html, /&lt;b&gt;X&lt;\/b&gt;/)
})
test('receipt only for paid or free paper forms that are not cancelled', () => {
  assert.equal(canReceipt(ex()), true)
  assert.equal(canReceipt(ex({ status: 'Cancelled' })), false)
  assert.equal(canReceipt(ex({ online: true })), false)
  assert.equal(canReceipt(ex({ fee_paid: null })), false)
  assert.equal(canReceipt(ex({ pay_mode: 'Free / waived', fee_paid: 0 })), true)
})

test('not-back reminder message and who gets it', () => {
  const m = notBackMessage({ student_name: 'Ravi', form_no: 'F-3', course: 'Sainik', taken_on: '2026-12-10' }, { lastDate: '2026-12-25' })
  assert.match(m, /Ravi/); assert.match(m, /not been submitted back/); assert.match(m, /25 December 2026/)
  assert.match(notBackMessage({ student_name: 'R' }), /at the office soon/)
  assert.equal(canRemindNotBack({ status: 'Taken', phone: '9862012345' }), true)
  assert.equal(canRemindNotBack({ status: 'Submitted', phone: '9862012345' }), false)
  assert.equal(canRemindNotBack({ status: 'Taken', phone: '' }), false)
  assert.equal(canRemindNotBack({ status: 'Taken', phone: '9862012345', online: true }), false)
})

test('history lines read clearly and hide sensitive values', () => {
  assert.deepEqual(auditLines({ action: 'update', changes: { fee_paid: [100, 150], status: ['Taken', 'Submitted'], 'details.aadhaar_last4': ['1111', '2222'], 'details.father_name': [null, 'Kumar'] } }),
    ['Fee: 100 → 150', 'Status: Taken → Submitted', 'Detail “aadhaar_last4” changed', 'Detail “father_name”: — → Kumar'])
  assert.equal(auditLines({ action: 'delete' })[0], 'Form deleted')
  assert.match(auditLines({ action: 'insert', changes: { course: 'Sainik', fee_paid: 100, pay_mode: 'Cash' } })[0], /Form added — Sainik · ₹100 · Cash/)
})
