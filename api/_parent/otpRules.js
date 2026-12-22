// api/_parent/otpRules.js — pure rules for the parent phone-OTP login (no network, no database), so they can be tested.
// A code is 6 digits, valid 10 minutes, 5 wrong tries burn it; one new code per minute and 5 per hour per phone.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto'
import { phoneKey, usableContact, MAX_FAMILY } from './parentGuardian.js'

export const CODE_TTL_MS = 10 * 60 * 1000
export const MAX_TRIES = 5
export const RESEND_MS = 60 * 1000
export const MAX_SENDS_PER_HOUR = 5
export const HOUR_MS = 60 * 60 * 1000

export const generateCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0')
// Only a scrambled copy is stored. The phone and a server secret are mixed in, so a leaked table cannot be replayed for another number.
export const hashCode = (code, phone, secret) => createHash('sha256').update(`${secret}|${phoneKey(phone)}|${String(code).trim()}`).digest('hex')
export function sameHash(a, b) {
  const x = Buffer.from(String(a || ''), 'hex'), y = Buffer.from(String(b || ''), 'hex')
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y)
}

// row: the stored state for this phone (or null). → { ok, reason, wait }  (reason: 'cooldown' | 'hourly')
export function canSend(row, now = Date.now()) {
  if (!row) return { ok: true }
  const last = row.last_sent_at ? new Date(row.last_sent_at).getTime() : 0
  if (now - last < RESEND_MS) return { ok: false, reason: 'cooldown', wait: Math.ceil((RESEND_MS - (now - last)) / 1000) }
  const start = row.window_start ? new Date(row.window_start).getTime() : 0
  if (now - start < HOUR_MS && (row.sends || 0) >= MAX_SENDS_PER_HOUR) return { ok: false, reason: 'hourly', wait: Math.ceil((HOUR_MS - (now - start)) / 1000) }
  return { ok: true }
}
// the row to store after sending a new code
export function afterSend(row, codeHash, now = Date.now()) {
  const start = row?.window_start ? new Date(row.window_start).getTime() : 0
  const fresh = !row || now - start >= HOUR_MS
  return { code_hash: codeHash, expires_at: new Date(now + CODE_TTL_MS).toISOString(), attempts: 0, sends: fresh ? 1 : (row.sends || 0) + 1,
    window_start: new Date(fresh ? now : start).toISOString(), last_sent_at: new Date(now).toISOString() }
}
// → { ok } or { ok:false, reason: 'none' | 'expired' | 'tries' | 'wrong', left }
export function checkAttempt(row, code, phone, secret, now = Date.now()) {
  if (!row || !row.code_hash) return { ok: false, reason: 'none' }
  if (new Date(row.expires_at).getTime() <= now) return { ok: false, reason: 'expired' }
  if ((row.attempts || 0) >= MAX_TRIES) return { ok: false, reason: 'tries' }
  if (!/^\d{6}$/.test(String(code || '').trim())) return { ok: false, reason: 'wrong', left: MAX_TRIES - (row.attempts || 0) }
  if (sameHash(row.code_hash, hashCode(code, phone, secret))) return { ok: true }
  return { ok: false, reason: 'wrong', left: Math.max(0, MAX_TRIES - (row.attempts || 0) - 1) }
}

// Students a guardian number belongs to. students: rows with the guardian columns; cols: which columns hold guardian phones;
// office: numbers that must never log in (the institute's own). → active students sharing this number, or [] when not trustworthy.
export function familyForPhone(phone, students = [], cols = [], office = []) {
  const key = phoneKey(phone)
  if (!usableContact(key) || office.some(o => phoneKey(o) === key)) return []
  const live = s => !s.deleted_at && !['Inactive', 'Dropout', 'Withdrawn', 'Passed Out'].includes(s.status)
  const fam = students.filter(s => live(s) && cols.some(c => phoneKey(s[c]) === key))
  return fam.length >= 1 && fam.length <= MAX_FAMILY ? fam : []
}
// the login identity for a phone — one account per guardian number, separate from the per-student PIN accounts
export const otpEmail = phone => `ph${phoneKey(phone)}@parents-otp.guidancekhangabok.in`
