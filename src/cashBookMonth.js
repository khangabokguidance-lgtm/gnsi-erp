// One month of the Accounts ledger for the staff modules' Cash Book tabs, dated the
// same way as Accounts (income by payment date, expenses by entry date) and, like
// Accounts' totals, without deleted or pending entries.
import { supabase } from './supabase'
import { fetchAllPages } from './StudyMaterialBridge'
import { cashBookRows } from './lib/accountSummary'

export async function loadCashBookMonth(month) {
  const [y, m] = month.split('-').map(Number)
  const from = `${month}-01`, to = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
  const { data, error } = await fetchAllPages(() => supabase.from('accounts').select('*').eq('is_soft_deleted', false)
    .or(`and(entry_date.gte.${from},entry_date.lte.${to}),and(payment_date.gte.${from},payment_date.lte.${to})`)
    .order('id', { ascending: true }))
  if (error) return { data: null, error }
  return { data: cashBookRows(data, month), error: null }
}
