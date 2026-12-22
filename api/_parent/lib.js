// api/_parent/lib.js — database and message helpers for the parent phone-OTP login. Service role only; never reachable from the browser.
import { db } from '../_entrance/_lib.js'
import { phoneKey } from './parentGuardian.js'

export const secret = () => process.env.PARENT_OTP_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const GUARDIAN_CANDIDATES = ['guardian_phone', 'father_phone', 'mother_phone', 'parent_phone', 'guardian_mobile', 'mobile', 'phone', 'contact_no', 'contact_number']

// Which delivery route is set up: WhatsApp template first, then MSG91. null = none.
export function channel() {
  const want = String(process.env.PARENT_OTP_CHANNEL || '').toLowerCase()
  const wa = !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID && process.env.WHATSAPP_OTP_TEMPLATE)
  const sms = !!(process.env.MSG91_AUTH_KEY && process.env.MSG91_OTP_TEMPLATE_ID)
  if (want === 'sms') return sms ? 'sms' : null
  if (want === 'whatsapp') return wa ? 'whatsapp' : null
  return wa ? 'whatsapp' : sms ? 'sms' : null
}

const timed = (ms) => AbortSignal.timeout(ms)
export async function deliver(phone, code) {
  const to = '91' + phoneKey(phone)
  if (channel() === 'whatsapp') {
    const comps = [{ type: 'body', parameters: [{ type: 'text', text: code }] }]
    if (process.env.WHATSAPP_OTP_BUTTON === '1') comps.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] })
    const r = await fetch(`https://graph.facebook.com/v20.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST', signal: timed(12000), headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: { name: process.env.WHATSAPP_OTP_TEMPLATE, language: { code: process.env.WHATSAPP_TEMPLATE_LANG || 'en' }, components: comps } }),
    })
    if (!r.ok) throw new Error('WhatsApp ' + r.status + ' ' + (await r.text()).slice(0, 200))
    return
  }
  if (channel() === 'sms') {
    const u = new URL('https://control.msg91.com/api/v5/otp')
    u.searchParams.set('template_id', process.env.MSG91_OTP_TEMPLATE_ID); u.searchParams.set('mobile', to); u.searchParams.set('otp', code)
    u.searchParams.set('otp_expiry', '10'); u.searchParams.set('authkey', process.env.MSG91_AUTH_KEY)
    const r = await fetch(u, { method: 'POST', signal: timed(12000), headers: { 'content-type': 'application/json' }, body: '{}' })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || j.type === 'error') throw new Error('MSG91 ' + r.status + ' ' + JSON.stringify(j).slice(0, 200))
    return
  }
  throw new Error('No delivery route is configured')
}

// All students with their guardian phone columns, kept for 5 minutes (a serverless instance is reused between requests).
let cache = null
async function roster() {
  if (cache && Date.now() - cache.at < 5 * 60 * 1000) return cache
  const probe = await db().from('students').select('*').limit(1)
  if (probe.error) throw new Error(probe.error.message)
  const have = Object.keys((probe.data || [])[0] || {})
  const cols = GUARDIAN_CANDIDATES.filter(c => have.includes(c))
  const select = ['id', 'gcc_no', 'name', 'status', 'deleted_at', ...cols].filter(c => have.includes(c)).join(',')
  const rows = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from('students').select(select).order('id', { ascending: true }).range(from, from + 999)
    if (error) throw new Error(error.message)
    rows.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  cache = { at: Date.now(), cols, rows }
  return cache
}
export const loadRoster = roster

// the institute's own numbers, which must never act as a parent's number
export async function officeNumbers() {
  const { data } = await db().from('system_settings').select('key,value').in('key', ['school_phone'])
  const out = (data || []).map(r => r.value).filter(Boolean)
  if (process.env.OFFICE_PHONES) out.push(...process.env.OFFICE_PHONES.split(','))
  return out
}
