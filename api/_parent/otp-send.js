// POST /api/entrance?action=parent-otp-send { phone } → { ok:true } whether or not the number is registered (so numbers cannot be probed).
import { db, send, only, body } from '../_entrance/_lib.js'
import { rateLimit } from '../_guard/guard.js'
import { phoneKey, usableContact } from './parentGuardian.js'
import { generateCode, hashCode, canSend, afterSend, familyForPhone } from './otpRules.js'
import { channel, deliver, loadRoster, officeNumbers, secret } from './lib.js'

const OK = { ok: true, message: 'If this number is registered with the institute, a 6-digit code has been sent to it.' }

export default async function handler(req, res) {
  if (!only(req, res, 'POST')) return
  if (!rateLimit(req, res, { key: 'parent-otp-send', max: 10, windowMs: 10 * 60_000 })) return
  try {
    const key = phoneKey(body(req).phone)
    if (!usableContact(key)) return send(res, 400, { error: 'Enter the 10-digit mobile number the institute has for you.' })
    if (!channel() || !secret()) return send(res, 503, { error: 'Phone login is not switched on yet. Please use your PIN, or call the office.' })

    const { data: row } = await db().from('parent_otps').select('*').eq('phone_key', key).maybeSingle()
    const gate = canSend(row)
    if (!gate.ok) return gate.reason === 'cooldown' ? send(res, 200, OK) : send(res, 429, { error: 'Too many codes requested. Please try again after some time.' })

    const { cols, rows } = await loadRoster()
    const fam = familyForPhone(key, rows, cols, await officeNumbers())
    if (!fam.length) return send(res, 200, OK)            // not registered: same answer, nothing sent

    const code = generateCode()
    const next = afterSend(row, hashCode(code, key, secret()))
    const { error } = await db().from('parent_otps').upsert({ phone_key: key, ...next, updated_at: new Date().toISOString() })
    if (error) throw new Error(error.message)
    try { await deliver(key, code) } catch (e) {
      console.error('parent-otp-send delivery failed:', e.message)
      await db().from('parent_otps').update({ code_hash: null }).eq('phone_key', key)
      return send(res, 502, { error: 'Could not send the code right now. Please try again, or use your PIN.' })
    }
    return send(res, 200, OK)
  } catch (e) {
    console.error('parent-otp-send', e)
    return send(res, 500, { error: 'Something went wrong. Please try again.' })
  }
}
