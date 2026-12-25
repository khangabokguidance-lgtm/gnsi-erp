// One month of the Accounts ledger for the staff modules' Cash Book tabs, dated the
// same way as Accounts: income by payment date, expenses by entry date.
import { supabase } from './supabase'
import { bookDate } from './lib/accountSummary'

export async function loadCashBookMonth(month) {
  const [y, m] = month.split('-').map(Number)
  const from = `${month}-01`, to = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
  const { data, error } = await supabase.from('accounts').select('*')
    .or(`and(entry_date.gte.${from},entry_date.lte.${to}),and(payment_date.gte.${from},payment_date.lte.${to})`)
  if (error) return { data: null, error }
  const rows = (data || []).filter(r => bookDate(r).startsWith(month))
  return { data: rows.sort((a, b) => bookDate(b).localeCompare(bookDate(a))), error: null }
}
