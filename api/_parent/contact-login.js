// POST /api/entrance?action=parent-contact-login { gcc, phone } → { tokenHash, students:[{id,gcc_no,name}] }
// Signs a parent in with the child's GCC number and the guardian mobile number the institute has on record — no code, no PIN.
// The account created is separate from the PIN and phone-code accounts and is linked to THAT ONE child only. Guarding against guessing:
// five wrong tries on a GCC lock it for 15 minutes (kept on the server), plus a per-connection limit; every failure gives the same answer.
import { db, send, only, body } from '../_entrance/_lib.js'
import { rateLimit } from '../_guard/guard.js'
import { phoneKey } from './parentGuardian.js'
import { gccKey, lockState, afterMiss, matchGccAndContact, contactEmail } from './contactRules.js'
import { loadRoster, officeNumbers } from './lib.js'

const NO = 'The GCC No. and contact number do not match our records.'

export default async function handler(req, res) {
  if (!only(req, res, 'POST')) return
  if (!rateLimit(req, res, { key: 'parent-contact', max: 12, windowMs: 10 * 60_000 })) return
  try {
    const { gcc, phone } = body(req), g = gccKey(gcc)
    if (!g || phoneKey(phone).length !== 10) return send(res, 400, { error: 'Enter the GCC No. and the 10-digit contact number the institute has for you.' })
    const lockKey = 'gcc:' + g
    const { data: row } = await db().from('parent_otps').select('*').eq('phone_key', lockKey).maybeSingle()
    const lock = lockState(row)
    if (lock.locked) return send(res, 429, { error: `Too many wrong tries for this GCC No. Please try again in ${lock.wait} minute(s), or call the office.` })

    const { cols, rows } = await loadRoster()
    const stu = matchGccAndContact(g, phone, rows, cols, await officeNumbers())
    if (!stu) {
      await db().from('parent_otps').upsert({ phone_key: lockKey, ...afterMiss(row), updated_at: new Date().toISOString() })
      return send(res, 401, { error: NO })
    }
    if (row?.attempts) await db().from('parent_otps').update({ attempts: 0, expires_at: null }).eq('phone_key', lockKey)

    const email = contactEmail(g), admin = db().auth.admin
    const made = await admin.createUser({ email, email_confirm: true, password: crypto.randomUUID() + crypto.randomUUID() })
    if (made.error && !/already|exists|registered/i.test(made.error.message)) throw new Error('createUser: ' + made.error.message)
    const link = await admin.generateLink({ type: 'magiclink', email })
    if (link.error || !link.data?.properties?.hashed_token || !link.data?.user?.id) throw new Error('generateLink: ' + (link.error?.message || 'no token'))
    const uid = link.data.user.id, sid = String(stu.id)

    // this login may see this child only (a student moved to another GCC loses nothing here; a different child is never added)
    const { data: have } = await db().from('parent_auth_links').select('student_id').eq('auth_uid', uid)
    const stale = (have || []).map(l => String(l.student_id)).filter(i => i !== sid)
    if (stale.length) await db().from('parent_auth_links').delete().eq('auth_uid', uid).in('student_id', stale)
    if (!(have || []).some(l => String(l.student_id) === sid)) {
      const { error } = await db().from('parent_auth_links').insert({ auth_uid: uid, student_id: sid })
      if (error) throw new Error('link: ' + error.message)
    }
    return send(res, 200, { tokenHash: link.data.properties.hashed_token, students: [{ id: stu.id, gcc_no: stu.gcc_no, name: stu.name }] })
  } catch (e) {
    console.error('parent-contact-login', e)
    return send(res, 500, { error: 'Could not sign you in right now. Please try again.' })
  }
}
