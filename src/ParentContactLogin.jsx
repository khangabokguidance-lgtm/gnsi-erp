// ParentContactLogin.jsx — the main Parents Portal sign-in: the child's GCC No. and the guardian contact number the institute has.
// The server (api/_parent/contact-login.js) checks the pair, locks a GCC after five wrong tries, and links the session to that child only.
import { useState } from 'react'
import { parentSupabase as supabase } from './parentSupabase'

const box = { width: '100%', borderRadius: 12, border: '1.5px solid #E5DECB', backgroundColor: '#FBFAF7', padding: '14px 16px', color: '#1e293b', outline: 'none', marginBottom: 14, fontSize: 14, boxSizing: 'border-box' }
const lbl = { display: 'block', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: '#64748b', marginBottom: 6 }

// onSignedIn(students) → [{ id, gcc_no, name }] once the session is open
export default function ParentContactLogin({ onSignedIn, initialGcc = '' }) {
  const [gcc, setGcc] = useState(initialGcc), [phone, setPhone] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const go = async () => {
    if (busy) return
    setErr('')
    if (!gcc.trim() || phone.replace(/\D/g, '').length < 10) { setErr('Please enter the GCC No. and the 10-digit contact number.'); return }
    setBusy(true)
    try {
      const r = await fetch('/api/entrance?action=parent-contact-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gcc, phone }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.error || 'Could not sign in. Please try again.')
      const { error } = await supabase.auth.verifyOtp({ token_hash: j.tokenHash, type: 'magiclink' })
      if (error) throw new Error('Could not open your portal. Please try again.')
      try { localStorage.setItem('gnsi_pp_remember_gcc', gcc.trim()) } catch { /* private mode */ }
      onSignedIn(j.students)
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <div>
      {err && <div role="alert" style={{ fontSize: 12.5, color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 10, padding: '9px 12px', marginBottom: 14, lineHeight: 1.4 }}>{err}</div>}
      <label style={lbl}>GCC No.</label>
      <input style={box} inputMode="numeric" placeholder="e.g. 1107" value={gcc} onChange={e => setGcc(e.target.value)} />
      <label style={lbl}>Contact number</label>
      <input style={box} inputMode="tel" autoComplete="tel" placeholder="Mobile number given to the institute" value={phone} onChange={e => setPhone(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') go() }} />
      <button type="button" className="pp-btn" disabled={busy} onClick={go} style={{ width: '100%', borderRadius: 12, background: 'linear-gradient(180deg,#D9B566,#C9A24B 55%,#B8913F)', color: '#0B1E3D', fontWeight: 800, padding: '15px 0', border: '1px solid #E2C57E', cursor: busy ? 'not-allowed' : 'pointer', fontSize: 15, opacity: busy ? 0.6 : 1 }}>{busy ? 'Checking…' : 'Sign In to Portal →'}</button>
    </div>
  )
}
