// MissionSainikRollCheckin.jsx — quick check-in: type or scan a student's GCC number (USB barcode scanner, phone camera or a printed QR card)
// and the student is marked Present — or Late after the cut-off set in Setup. Only today's roll, and only groups the user may mark.
import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { PX } from './premiumUI'
import { supabase } from './supabase'
import { findByGcc, checkinStatus, canMarkGroup, STATUS_LABEL } from './lib/missionSainikRollcall'
import { printPremium } from './lib/printPremium'

const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export default function MissionSainikRollCheckin({ groups, today, date, lateAfter, userName, userNames, teachers, isAdmin, setMsg, institute, isMobile, onSaved, offTitle }) {
  const [code, setCode] = useState(''), [recent, setRecent] = useState([]), [busy, setBusy] = useState(false), [cam, setCam] = useState(false)
  const inp = useRef(null), vid = useRef(null)
  const all = groups.flatMap(g => g.students.map(s => ({ ...s, group: g.name })))
  const canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia
  useEffect(() => { inp.current?.focus() }, [])

  const mark = async raw => {
    const s = findByGcc(all, raw)
    if (!s) return setMsg?.(`No Sainik student with GCC “${String(raw).trim()}”.`)
    if (!canMarkGroup(s.group, userNames, teachers, isAdmin)) return setMsg?.(`Only the teacher of ${s.group} (or an admin) can check in ${s.name}.`)
    const status = checkinStatus(new Date(), lateAfter)
    setBusy(true)
    const { error } = await supabase.from('mission_sainik_rollcall').upsert({ roll_date: today, student_id: String(s.id), group_name: s.group, status, marked_by: userName || null, marked_at: new Date().toISOString() }, { onConflict: 'roll_date,student_id' })
    setBusy(false)
    if (error) return setMsg?.('❌ ' + error.message)
    setRecent(r => [{ name: s.name, group: s.group, status, at: new Date() }, ...r.filter(x => x.name !== s.name)].slice(0, 12))
    onSaved?.()
  }
  const submit = e => { e.preventDefault(); if (code.trim()) { mark(code); setCode('') } inp.current?.focus() }

  useEffect(() => {
    if (!cam) return undefined
    let stop = false, stream = null, last = '', lastAt = 0
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (stop) return stream.getTracks().forEach(t => t.stop())
        vid.current.srcObject = stream; await vid.current.play()
        const det = new window.BarcodeDetector({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13'] })
        const tick = async () => {
          if (stop) return
          try { const f = await det.detect(vid.current); const v = f[0]?.rawValue; if (v && (v !== last || Date.now() - lastAt > 4000)) { last = v; lastAt = Date.now(); await mark(v) } } catch { /* a frame that cannot be read */ }
          setTimeout(tick, 350)
        }
        tick()
      } catch (e) { setMsg?.('Could not open the camera: ' + (e.message || e)); setCam(false) }
    })()
    return () => { stop = true; stream?.getTracks().forEach(t => t.stop()) }
  }, [cam]) // eslint-disable-line react-hooks/exhaustive-deps

  const printQr = async () => {
    const people = all.filter(s => s.gcc)
    if (!people.length) return setMsg?.('No student has a GCC number to print.')
    setMsg?.('Making QR cards…')
    const cards = await Promise.all(people.map(async s => `<div style="break-inside:avoid;border:1px solid #999;border-radius:8px;padding:8px;text-align:center;font-size:11px"><img src="${await QRCode.toDataURL(String(s.gcc), { margin: 1, width: 150 })}" width="110" height="110" alt=""/><div style="font-weight:800;margin-top:4px">${esc(s.name)}</div><div>GCC ${esc(s.gcc)} · ${esc(s.group)}</div></div>`))
    printPremium(`<div class="title">Mission Sainik 2027 · Check-in QR cards</div><div class="sub">Scan at the door with the Roll call → Quick check-in page. ${people.length} students</div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">${cards.join('')}</div>`,
      { title: 'Mission Sainik QR cards', institute, docLabel: 'Mission Sainik QR cards', official: true })
  }

  const field = { padding: isMobile ? '14px' : '10px 12px', borderRadius: 10, border: `1.5px solid ${PX.line}`, fontFamily: 'inherit', fontSize: isMobile ? 18 : 16, flex: 1, minWidth: 0 }
  if (date !== today) return <div style={{ padding: 20, color: PX.sub }}>Quick check-in works for today only. Set the date to today.</div>
  if (offTitle) return <div style={{ padding: 20, color: PX.warn }}>Today is {offTitle}. Check-in is switched off on off days (an admin can add a working day in Setup).</div>
  return (
    <div>
      <p style={{ fontSize: 13, color: PX.sub, marginTop: 0 }}>Type or scan a GCC number and press Enter. The student is marked <b>{lateAfter ? `Present (Late after ${lateAfter})` : 'Present'}</b>. A USB barcode scanner works as a keyboard.</p>
      <form onSubmit={submit} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <input ref={inp} style={field} inputMode="numeric" autoComplete="off" placeholder="GCC number" aria-label="GCC number" value={code} onChange={e => setCode(e.target.value)} />
        <button type="submit" className="px-hbtn" disabled={busy || !code.trim()} style={{ fontWeight: 800 }}>✔ Check in</button>
        {canScan && <button type="button" className="px-hbtn" onClick={() => setCam(c => !c)}>{cam ? '■ Stop camera' : '📷 Scan with camera'}</button>}
        <button type="button" className="px-hbtn" onClick={printQr}>🖨 Print QR cards</button>
      </form>
      {cam && <video ref={vid} muted playsInline style={{ width: '100%', maxWidth: 420, borderRadius: 14, border: `2px solid ${PX.gold}`, marginBottom: 12 }} />}
      {!canScan && <p style={{ fontSize: 12.5, color: PX.sub }}>Camera scanning needs a browser with barcode detection (Chrome on Android). Typing and USB scanners work everywhere.</p>}
      {recent.length > 0 && <ul style={{ margin: 0, padding: 0, listStyle: 'none', border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden' }}>
        {recent.map(r => <li key={r.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 14px', borderBottom: `1px dashed ${PX.line}`, fontSize: 14 }}>
          <span><b>{r.name}</b> <small style={{ color: PX.sub }}>{r.group}</small></span><b style={{ color: r.status === 'D' ? PX.warn : PX.ok }}>{STATUS_LABEL[r.status]} · {r.at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</b></li>)}</ul>}
    </div>
  )
}
