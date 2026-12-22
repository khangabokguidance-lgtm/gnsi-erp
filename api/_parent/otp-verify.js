// POST /api/entrance?action=parent-otp-verify { phone, code } → { tokenHash, students:[{id,gcc_no,name}] }
// The browser then calls supabase.auth.verifyOtp({ token_hash, type:'magiclink' }) to open the session. The session belongs to ONE account
// per guardian number (ph<number>@parents-otp…), linked in parent_auth_links to exactly the students on that number right now.
import { db, send, only, body } from '../_entrance/_lib.js'
import { rateLimit } from '../_guard/guard.js'
import { phoneKey } from './parentGuardian.js'
import { checkAttempt, familyForPhone, otpEmail } from './otpRules.js'
import { loadRoster, officeNumbers, secret } from './lib.js'

const BAD = 'That code is not right or has expired. Request a new one.'

export default async function handler(req, res) {
  if (!only(req, res, 'POST')) return
  if (!rateLimit(req, res, { key: 'parent-otp-verify', max: 20, windowMs: 10 * 60_000 })) return
  try {
    const { phone, code } = body(req), key = phoneKey(phone)
    if (key.length !== 10 || !secret()) return send(res, 400, { error: BAD })
    const { data: row } = await db().from('parent_otps').select('*').eq('phone_key', key).maybeSingle()
    const r = checkAttempt(row, code, key, secret())
    if (!r.ok) {
      if (r.reason === 'wrong') await db().from('parent_otps').update({ attempts: (row.attempts || 0) + 1, updated_at: new Date().toISOString() }).eq('phone_key', key)
      return send(res, 400, { error: r.reason === 'tries' ? 'Too many wrong codes. Request a new one.' : r.reason === 'wrong' && r.left ? `Wrong code. ${r.left} ${r.left === 1 ? 'try' : 'tries'} left.` : BAD })
    }
    // the code is single-use: burn it before anything else
    // (conditional on the stored hash: of two simultaneous requests with the same code, only one gets through)
    const burn = await db().from('parent_otps').update({ code_hash: null, attempts: 0, updated_at: new Date().toISOString() }).eq('phone_key', key).eq('code_hash', row.code_hash).select('phone_key')
    if (burn.error || !burn.data?.length) return send(res, 400, { error: BAD })

    const { cols, rows } = await loadRoster()
    const fam = familyForPhone(key, rows, cols, await officeNumbers())
    if (!fam.length) return send(res, 400, { error: BAD })

    const email = otpEmail(key)
    const admin = db().auth.admin
    const made = await admin.createUser({ email, email_confirm: true, password: crypto.randomUUID() + crypto.randomUUID() })
    if (made.error && !/already|exists|registered/i.test(made.error.message)) throw new Error('createUser: ' + made.error.message)
    const link = await admin.generateLink({ type: 'magiclink', email })
    if (link.error || !link.data?.properties?.hashed_token || !link.data?.user?.id) throw new Error('generateLink: ' + (link.error?.message || 'no token'))
    const uid = link.data.user.id

    // links = exactly this family. Anything the number no longer owns is removed, so a changed phone number cannot keep old access.
    const want = fam.map(s => String(s.id))
    const { data: have, error: hErr } = await db().from('parent_auth_links').select('student_id').eq('auth_uid', uid)
    if (hErr) throw new Error('links: ' + hErr.message)
    const haveIds = (have || []).map(l => String(l.student_id))
    const stale = haveIds.filter(i => !want.includes(i)), missing = want.filter(i => !haveIds.includes(i))
    if (stale.length) { const { error } = await db().from('parent_auth_links').delete().eq('auth_uid', uid).in('student_id', stale); if (error) throw new Error('unlink: ' + error.message) }
    for (const student_id of missing) {   // one by one: if the table only allows one link per login, the first child still gets in
      const { error } = await db().from('parent_auth_links').insert({ auth_uid: uid, student_id })
      if (error) console.error('parent-otp-verify: could not link student', student_id, error.message)
    }
    const { data: after } = await db().from('parent_auth_links').select('student_id').eq('auth_uid', uid)
    const linked = new Set((after || []).map(l => String(l.student_id)))
    const students = fam.filter(s => linked.has(String(s.id))).map(s => ({ id: s.id, gcc_no: s.gcc_no, name: s.name }))
    if (!students.length) throw new Error('no student could be linked')
    return send(res, 200, { tokenHash: link.data.properties.hashed_token, students })
  } catch (e) {
    console.error('parent-otp-verify', e)
    return send(res, 500, { error: 'Could not sign you in right now. Please try again, or use your PIN.' })
  }
}
