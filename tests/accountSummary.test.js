import test from 'node:test'
import assert from 'node:assert/strict'
import { bookDate, cashBookRows, previousMonth, monthTotals, compareRows, budgetCategories, cleanBudgets, budgetVsActual, allocateRecurring } from '../src/lib/accountSummary.js'

const x = (entry_date, category, amount, type = 'Expense') => ({ entry_date, category, amount, type })
const entries = [
  x('2027-01-05', 'Food & Kitchen', 5000), x('2027-01-06', 'Salary', '2000'), x('2027-01-07', null, 100),
  x('2026-12-30', 'Rent', 900), x('2027-01-08', 'Fees', 7000, 'Income'),
]

test('previous month crosses the year', () => {
  assert.equal(previousMonth('2027-01'), '2026-12')
  assert.equal(previousMonth('2026-11'), '2026-10')
})

test('category rows always add up to the month total, whatever the category is called', () => {
  const now = monthTotals(entries, '2027-01'), prev = monthTotals(entries, '2026-12')
  const rows = compareRows(now.expense, prev.expense)
  assert.equal(now.totalExpense, 7100)
  assert.equal(rows.reduce((s, r) => s + r.thisVal, 0), now.totalExpense)
  assert.equal(rows.reduce((s, r) => s + r.prevVal, 0), prev.totalExpense)
  assert.deepEqual(rows.map(r => r.cat), ['Food & Kitchen', 'Salary', 'Other', 'Rent'])
  assert.equal(now.totalIncome, 7000)
})

test('budget cards cover every category in use, and all heads while editing', () => {
  const o = { budgets: { Event: '500', Salary: 0 }, spent: { Rent: 10 }, prev: { Medical: 5 }, choices: ['Rent', 'Transport'] }
  assert.deepEqual(budgetCategories(o), ['Rent', 'Event', 'Medical'])
  assert.deepEqual(budgetCategories({ ...o, editing: true }), ['Rent', 'Event', 'Medical', 'Transport'])
  assert.deepEqual(budgetCategories({ budgets: {}, spent: {}, prev: {}, choices: ['A'] }), ['A'])
})

test('budget limits are saved as numbers and blanks are dropped', () => {
  assert.deepEqual(cleanBudgets({ Salary: '5000', Rent: '', Event: 0, Medical: 20 }), { Salary: 5000, Medical: 20 })
})

test('budget vs actual compares budgeted categories only', () => {
  assert.deepEqual(budgetVsActual(entries, { Salary: '3000' }, ['2026-12', '2027-01']),
    [{ month: '2026-12', Budget: 3000, Actual: 0 }, { month: '2027-01', Budget: 3000, Actual: 2000 }])
})

test('two recurring items in one category do not both claim the same payment', () => {
  const t = [{ id: 2, type: 'Expense', category: 'Rent', expected_amount: 400, day_of_month: 9 }, { id: 1, type: 'Expense', category: 'Rent', expected_amount: 1000, day_of_month: 1 }]
  const r = allocateRecurring(t, [x('2027-01-01', 'Rent', 1000)])
  assert.deepEqual(r.map(i => [i.id, i.loggedTotal, i.outstanding, i.isLogged]), [[1, 1000, 0, true], [2, 0, 400, false]])
  assert.equal(allocateRecurring([t[1]], [x('2027-01-01', 'Rent', 1500)])[0].loggedTotal, 1500)
})

test('income counts on the day it was paid, expenses on their entry date', () => {
  const late = { ...x('2027-01-02', 'Fees', 300, 'Income'), payment_date: '2026-12-31' }
  assert.equal(bookDate(late), '2026-12-31')
  assert.equal(bookDate({ ...late, payment_date: null }), '2027-01-02')
  assert.equal(bookDate({ ...late, type: 'Expense' }), '2027-01-02')
  assert.equal(monthTotals([late], '2026-12').totalIncome, 300)
  assert.equal(monthTotals([late], '2027-01').totalIncome, 0)
})

test('cash book leaves out deleted, pending and other-month entries', () => {
  const row = (id, extra) => ({ ...x('2027-01-05', 'Rent', 10), id, ...extra })
  const rows = [
    row(1, { status: 'Confirmed' }), row(2, { status: null }), row(3, { status: 'Pending' }),
    row(4, { is_soft_deleted: true }), row(5, { entry_date: '2027-02-01' }),
    row(6, { type: 'Income', payment_date: '2026-12-31' }), row(7, { type: 'Income', entry_date: '2027-02-02', payment_date: '2027-01-30' }),
  ]
  assert.deepEqual(cashBookRows(rows, '2027-01').map(r => r.id), [7, 1, 2])
})
