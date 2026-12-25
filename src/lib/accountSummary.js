// Month totals for Accounts (Budgets, Analytics P&L, Forecast), built from the
// entries themselves so a category can never be missing from a list yet counted
// in its total. Every function expects entries that are already confirmed.

// The day an entry counts on, everywhere in Accounts: income on the day the money
// came in (payment date), expenses on their entry date.
export const bookDate = e => String((e.type === 'Income' ? e.payment_date || e.entry_date : e.entry_date) || '').slice(0, 10)
const monthOf = e => bookDate(e).slice(0, 7)

// Rows for a month's Cash Book: real money only (not deleted, not pending; a blank
// status is an old confirmed entry), newest first.
export const cashBookRows = (rows, month) => rows
  .filter(r => !r.is_soft_deleted && (r.status == null || r.status === '' || r.status === 'Confirmed') && monthOf(r) === month)
  .sort((a, b) => bookDate(b).localeCompare(bookDate(a)))
const catOf = e => e.category || 'Other'
const sum = map => Object.values(map).reduce((s, v) => s + v, 0)

export function previousMonth(month) {
  const [y, m] = month.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

export function monthTotals(entries, month) {
  const income = {}, expense = {}
  for (const e of entries) {
    if (monthOf(e) !== month) continue
    const map = e.type === 'Income' ? income : e.type === 'Expense' ? expense : null
    if (map) map[catOf(e)] = (map[catOf(e)] || 0) + Number(e.amount || 0)
  }
  return { income, expense, totalIncome: sum(income), totalExpense: sum(expense) }
}

// One row per category that moved in either month, biggest first.
export function compareRows(thisMap, prevMap) {
  return [...new Set([...Object.keys(thisMap), ...Object.keys(prevMap)])]
    .map(cat => ({ cat, thisVal: thisMap[cat] || 0, prevVal: prevMap[cat] || 0 }))
    .filter(r => r.thisVal || r.prevVal)
    .sort((a, b) => b.thisVal - a.thisVal || b.prevVal - a.prevVal)
}

// Categories shown on the Budgets screen: anything with a limit or with spending
// this/last month; while editing, also every head a limit could be set for.
export function budgetCategories({ budgets, spent, prev, choices = [], editing = false }) {
  const used = [...Object.keys(budgets).filter(c => Number(budgets[c]) > 0), ...Object.keys(spent), ...Object.keys(prev)]
  const all = [...new Set(editing || !used.length ? [...used, ...choices] : used)]
  return all.sort((a, b) => (spent[b] || 0) - (spent[a] || 0) || (Number(budgets[b]) || 0) - (Number(budgets[a]) || 0) || a.localeCompare(b))
}

// Budget limits as positive numbers (the inputs give strings; blank = no limit).
export const cleanBudgets = draft => Object.fromEntries(
  Object.entries(draft).map(([c, v]) => [c, Number(v)]).filter(([, v]) => v > 0))

// Total limit against actual spending, over the budgeted categories only.
export function budgetVsActual(entries, budgets, months) {
  const limits = cleanBudgets(budgets), Budget = sum(limits)
  return months.map(month => {
    const { expense } = monthTotals(entries, month)
    return { month, Budget, Actual: Object.keys(limits).reduce((s, c) => s + (expense[c] || 0), 0) }
  })
}

// Recurring items are matched to entries by type + category. Items that share a
// category split what was logged (earliest day first) instead of each counting
// all of it; the last one keeps any excess.
export function allocateRecurring(templates, monthEntries) {
  const key = x => `${x.type}|${catOf(x)}`
  const pool = {}, left = {}
  for (const e of monthEntries) pool[key(e)] = (pool[key(e)] || 0) + Number(e.amount || 0)
  for (const t of templates) left[key(t)] = (left[key(t)] || 0) + 1
  return [...templates].sort((a, b) => (a.day_of_month || 99) - (b.day_of_month || 99)).map(t => {
    const k = key(t), expected = Number(t.expected_amount) || 0, available = pool[k] || 0
    left[k] -= 1
    const loggedTotal = left[k] ? Math.min(available, expected) : available
    pool[k] = available - loggedTotal
    return { ...t, loggedTotal, outstanding: Math.max(expected - loggedTotal, 0), isLogged: loggedTotal >= expected }
  })
}
