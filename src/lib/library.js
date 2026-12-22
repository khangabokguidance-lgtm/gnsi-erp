// library.js — pure rules for the Library module (books, issue, return, fines). No database here.
export const DAY = 86400000
export const LOAN_DAYS = 14
export const FINE_PER_DAY = 2
const day = v => { const d = new Date(String(v || '').slice(0, 10) + 'T00:00:00Z'); return isNaN(d) ? null : d }
const iso = d => d.toISOString().slice(0, 10)
export const gccKey = v => String(parseInt(v) || '')

export const dueDateFor = (issuedOn, days = LOAN_DAYS) => { const d = day(issuedOn); return d ? iso(new Date(d.getTime() + days * DAY)) : '' }
// whole days late (0 if on time / not yet due)
export function daysLate(dueOn, returnedOn, today = new Date()) {
  const due = day(dueOn); if (!due) return 0
  const end = returnedOn ? day(returnedOn) : day(iso(new Date(today.getTime() + 5.5 * 3600000)))
  return Math.max(0, Math.round((end - due) / DAY))
}
export const fineFor = (late, perDay = FINE_PER_DAY) => Math.max(0, late) * perDay

export function validateBook(b = {}, others = []) {
  if (!String(b.title || '').trim()) return 'Enter the book title.'
  const acc = String(b.accession_no || '').trim()
  if (!acc) return 'Enter the accession number.'
  if (others.some(o => o.id !== b.id && String(o.accession_no).trim().toLowerCase() === acc.toLowerCase())) return 'This accession number is already used.'
  const c = Number(b.copies)
  if (!Number.isInteger(c) || c < 1) return 'Copies must be a whole number, 1 or more.'
  return ''
}
export const openIssues = (issues = []) => issues.filter(i => !i.returned_on)
export const copiesOut = (bookId, issues = []) => openIssues(issues).filter(i => String(i.book_id) === String(bookId)).length
export const available = (book, issues = []) => Math.max(0, (Number(book.copies) || 0) - copiesOut(book.id, issues))
// can this borrower take this book? → { ok, reason }
export function canIssue(book, issues = [], borrowerKey, maxBooks = 3) {
  if (!book) return { ok: false, reason: 'Pick a book.' }
  if (available(book, issues) < 1) return { ok: false, reason: 'No copy is on the shelf — all are issued.' }
  const mine = openIssues(issues).filter(i => i.borrower_key === borrowerKey)
  if (mine.some(i => String(i.book_id) === String(book.id))) return { ok: false, reason: 'This borrower already has this book.' }
  if (mine.length >= maxBooks) return { ok: false, reason: `Already holds ${maxBooks} books (the limit).` }
  return { ok: true, reason: '' }
}
export function overdueList(issues = [], today = new Date()) {
  return openIssues(issues).map(i => ({ ...i, late: daysLate(i.due_on, null, today) })).filter(i => i.late > 0).sort((a, b) => b.late - a.late)
}
export const borrowerKeyOf = (type, gccOrId) => type === 'student' ? 'S' + gccKey(gccOrId) : 'T' + String(gccOrId)
