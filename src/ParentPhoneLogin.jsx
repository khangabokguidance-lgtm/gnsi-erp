// ParentPhoneLogin.jsx — "Sign in with phone code" for the Parents Portal. The parent enters the guardian mobile number the institute has,
// receives a 6-digit code (WhatsApp or SMS), and is signed in to the children on that number. The server does the checking
// (api/_parent/); this only talks to it and then opens the session. GCC + PIN sign-in stays as it was.
import { useEffect, useState } from 'react'
import { parentSupabase as supabase } from './parentSupabase'

const call = async (action, payload) => {
  const r = await fetch(`/api/entrance?action=${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error || 'Something went wrong. Please try again.')
  return j
}
const box = { width: '100%', borderRadius: 12, border: '1.5px solid #E5DECB', backgroundColor: '#FBFAF7', padding: '13px 16px', color: '#1e293b', outline: 'none', marginBottom: 10, fontSize: 14, boxSizing: 'border-box' }
const gold = { width: '100%', borderRadius: 12, background: 'linear-gradient(180deg,#D9B566,#C9A24B 55%,#B8913F)', color: '#0B1E3D', fontWeight: 800, padding: '13px 0', border: '1px solid #E2C57E', fontSize: 14 }

// onSignedIn(students) is called once the session is open; students = [{ id, gcc_no, name }]
export default function ParentPhoneLogin({ onSignedIn }) {
  const [open, setOpen] = useState(false), [step, setStep] = useState('phone'), [phone, setPhone] = useState(''), [code, setCode] = useState('')
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [wait, setWait] = useState(0)
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(w => w - 1), 1000); return () => clearTimeout(t) }, [wait])

  const sendCode = async () => {
    setErr(''); setMsg(''); setBusy(true)
    try { const j = await call('parent-otp-send', { phone }); setStep('code'); setCode(''); setMsg(j.message); setWait(60) }
    catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const verify = async () => {
    setErr(''); setBusy(true)
    try {
      const j = await call('parent-otp-verify', { phone, code })
      const { error } = await supabase.auth.verifyOtp({ token_hash: j.tokenHash, type: 'magiclink' })
      if (error) throw new Error('Could not open your portal. Please request a new code.')
      onSignedIn(j.students)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} style={{ width: '100%', marginTop: 12, background: 'none', border: '1.5px solid #C9A24B', color: '#0B1E3D', borderRadius: 12, padding: '12px 0', fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}>📱 Sign in with a code sent to my phone</button>
  return (
    <div style={{ marginTop: 14, padding: 14, border: '1px solid #E5DECB', borderRadius: 14, background: '#FFFDF8' }}>
      <div style={{ fontWeight: 800, color: '#0B1E3D', marginBottom: 4 }}>Sign in with phone code</div>
      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 10, lineHeight: 1.45 }}>Use the mobile number you gave the institute. You will see every child registered on that number.</div>
      {err && <div role="alert" style={{ fontSize: 12.5, color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, padding: '8px 12px', marginBottom: 10 }}>{err}</div>}
      {step === 'phone' ? (<>
        <input style={box} inputMode="numeric" autoComplete="tel" placeholder="10-digit mobile number" value={phone} onChange={e => setPhone(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !busy) sendCode() }} />
        <button type="button" style={{ ...gold, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={sendCode}>{busy ? 'Sending…' : 'Send me a code'}</button>
      </>) : (<>
        {msg && <div style={{ fontSize: 12.5, color: '#166534', marginBottom: 8 }}>{msg}</div>}
        <input style={{ ...box, letterSpacing: '.35em', textAlign: 'center', fontSize: 18 }} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" value={code}
          onChange={e => setCode(e.target.value.replace(/\D/g, ''))} onKeyDown={e => { if (e.key === 'Enter' && !busy && code.length === 6) verify() }} />
        <button type="button" style={{ ...gold, opacity: busy || code.length !== 6 ? 0.6 : 1 }} disabled={busy || code.length !== 6} onClick={verify}>{busy ? 'Checking…' : 'Sign in'}</button>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 12.5 }}>
          <button type="button" onClick={() => { setStep('phone'); setErr(''); setMsg('') }} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}>← Change number</button>
          <button type="button" disabled={wait > 0 || busy} onClick={sendCode} style={{ background: 'none', border: 'none', color: wait > 0 ? '#94a3b8' : '#B8913F', fontWeight: 700, cursor: wait > 0 ? 'default' : 'pointer' }}>{wait > 0 ? `Send again in ${wait}s` : 'Send again'}</button>
        </div>
      </>)}
    </div>
  )
}
