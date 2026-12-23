// api/_parent/contactRules.js — pure rules for the Parents Portal sign-in with GCC No. + guardian contact number (no network, no database).
import { phoneKey, usableContact } from './parentGuardian.js'

export const gccKey = v => String(parseInt(String(v ?? '').replace(/\D/g, '')) || '')
export const LOCK_TRIES = 5
export const LOCK_MS = 15 * 60 * 1000

// row: stored state for this GCC ({ attempts, expires_at = locked until }) → { locked, wait (minutes) }
export function lockState(row, now = Date.now()) {
  const until = row?.expires_at ? new Date(row.expires_at).getTime() : 0
  return until > now ? { locked: true, wait: Math.ceil((until - now) / 60000) } : { locked: false }
}
// the row to store after a wrong guess: the 5th wrong guess locks this GCC for 15 minutes; misses while locked do not extend it
export function afterMiss(row, now = Date.now()) {
  const locked = lockState(row, now).locked
  const n = locked ? (row.attempts || 0) : (row?.attempts || 0) + 1
  return n >= LOCK_TRIES ? { attempts: 0, expires_at: new Date(now + LOCK_MS).toISOString() } : { attempts: n, expires_at: locked ? row.expires_at : null }
}
// The one active student whose GCC number is `gcc` and whose guardian contact is `phone` — or null. A placeholder number or one of the
// institute's own numbers (`office`) never matches. `cols` = the student columns that hold guardian phone numbers.
export function matchGccAndContact(gcc, phone, students = [], cols = [], office = []) {
  const key = phoneKey(phone), g = gccKey(gcc)
  if (!g || !usableContact(key) || office.some(o => phoneKey(o) === key)) return null
  const live = s => !s.deleted_at && !['Inactive', 'Dropout', 'Withdrawn', 'Passed Out'].includes(s.status)
  return students.find(s => live(s) && gccKey(s.gcc_no) === g && cols.some(c => phoneKey(s[c]) === key)) || null
}
// the login identity for a child — separate from the PIN accounts, linked to that one child only
export const contactEmail = gcc => `gc${gccKey(gcc)}@parents-contact.guidancekhangabok.in`
