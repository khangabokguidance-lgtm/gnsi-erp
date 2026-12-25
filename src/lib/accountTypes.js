// Accounts ledger A/c names. Cash sits in the Cash A/c; bank / UPI / card money
// goes to the A/c of the financial year (April–March) the entry falls in.
export const CASH_ACCOUNT = 'Cash A/c'
const FIRST_FY = 2025 // the oldest bank A/c in the books: 2025-26

const fyStart = date => {
  const [y, m] = String(date || '').split('-').map(Number)
  if (!y || !m) return null
  return m >= 4 ? y : y - 1
}
const fyAccount = start => `${start}-${String((start + 1) % 100).padStart(2, '0')} A/c`

export const autoAccountType = (mode, date) => {
  if (!mode || String(mode).trim().toLowerCase() === 'cash') return CASH_ACCOUNT
  const start = fyStart(date)
  return start === null || start < FIRST_FY ? CASH_ACCOUNT : fyAccount(start)
}

// Cash first, then every financial-year A/c up to the one `today` falls in, newest first.
export const accountTypes = today => {
  const last = Math.max(fyStart(today) ?? FIRST_FY, FIRST_FY)
  return [CASH_ACCOUNT, ...Array.from({ length: last - FIRST_FY + 1 }, (_, i) => fyAccount(last - i))]
}
