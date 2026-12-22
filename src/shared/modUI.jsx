// modUI.jsx — small building blocks shared by the Transport and Library screens (same look as the premium modules).
import { useState, useRef, useCallback } from 'react'
import { PX } from '../premiumUI'

export const inputStyle = { padding: '8px 10px', borderRadius: 9, border: `1px solid ${PX.line2}`, fontSize: 13, fontFamily: PX.sans, background: '#fff', width: '100%', boxSizing: 'border-box' }
export function Btn({ children, kind = 'primary', ...p }) {
  const base = { padding: '8px 14px', borderRadius: 9, fontWeight: 700, fontSize: 13, cursor: p.disabled ? 'not-allowed' : 'pointer', opacity: p.disabled ? 0.55 : 1, fontFamily: PX.sans }
  const look = kind === 'primary' ? { border: 'none', background: PX.navy2, color: '#fff' } : kind === 'danger' ? { border: `1px solid ${PX.bad}`, background: '#fff', color: PX.bad } : { border: `1px solid ${PX.line2}`, background: '#fff', color: PX.ink2 }
  return <button type="button" {...p} style={{ ...base, ...look, ...(p.style || {}) }}>{children}</button>
}
export const Field = ({ label, children, hint }) => (
  <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: PX.sub }}>{label}{children}{hint && <span style={{ fontWeight: 500, color: PX.faint }}>{hint}</span>}</label>
)
export const Card = ({ title, right, children, tone }) => (
  <section style={{ background: '#fff', border: `1px solid ${tone === 'warn' ? '#f1d9a6' : PX.line}`, borderRadius: 14, padding: 14, marginBottom: 14 }}>
    {(title || right) && <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}><b style={{ color: PX.navy, flex: 1 }}>{title}</b>{right}</div>}
    {children}
  </section>
)
export const Stat = ({ label, value, tone }) => (
  <div style={{ background: tone === 'bad' ? PX.badBg : tone === 'warn' ? PX.warnBg : PX.tint, border: `1px solid ${PX.line}`, borderRadius: 12, padding: '10px 14px', minWidth: 130 }}>
    <div style={{ fontSize: 11, color: PX.sub, fontWeight: 700 }}>{label}</div><div style={{ fontSize: 22, fontWeight: 800, color: PX.navy }}>{value}</div>
  </div>
)
export function Tabs({ tabs, value, onChange }) {
  return <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>{tabs.map(([k, l]) => (
    <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)} style={{ padding: '8px 14px', borderRadius: 999, cursor: 'pointer', fontWeight: 700, fontSize: 13, border: `1px solid ${value === k ? PX.navy2 : PX.line2}`, background: value === k ? PX.navy2 : '#fff', color: value === k ? '#fff' : PX.ink2 }}>{l}</button>))}</div>
}
export const Table = ({ head, rows, empty = 'Nothing here yet.' }) => rows.length === 0
  ? <div style={{ padding: 18, textAlign: 'center', color: PX.faint, fontSize: 13 }}>{empty}</div>
  : <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
      <thead><tr>{head.map(h => <th key={h} style={{ textAlign: 'left', padding: '7px 10px', color: PX.sub, fontSize: 11, textTransform: 'uppercase', borderBottom: `1px solid ${PX.line}`, whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={r.key ?? i} style={{ borderBottom: `1px solid ${PX.line}` }}>{r.cells.map((c, j) => <td key={j} style={{ padding: '8px 10px', verticalAlign: 'top' }}>{c}</td>)}</tr>)}</tbody>
    </table></div>
export function useToast() {
  const [t, setT] = useState(null); const timer = useRef(0)
  const show = useCallback((msg, bad) => { setT({ msg, bad }); clearTimeout(timer.current); timer.current = setTimeout(() => setT(null), 4500) }, [])
  const node = t ? <div role="status" style={{ position: 'fixed', right: 18, bottom: 18, zIndex: 9999, background: t.bad ? PX.bad : PX.ok, color: '#fff', padding: '10px 16px', borderRadius: 10, fontWeight: 700, fontSize: 13, maxWidth: 360 }}>{t.msg}</div> : null
  return [show, node]
}
// student picker: type a GCC number or name, pick from the list
export function StudentPicker({ students, value, onPick, placeholder = 'GCC number or name' }) {
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const hits = needle.length < 2 ? [] : students.filter(s => String(s.gcc_no).includes(needle) || String(s.name || '').toLowerCase().includes(needle)).slice(0, 8)
  return (
    <div style={{ position: 'relative' }}>
      <input style={inputStyle} value={value ? `${value.name} · GCC ${value.gcc_no}` : q} placeholder={placeholder}
        onChange={e => { if (value) onPick(null); setQ(e.target.value) }} />
      {!value && hits.length > 0 && <div style={{ position: 'absolute', zIndex: 20, left: 0, right: 0, top: '100%', background: '#fff', border: `1px solid ${PX.line2}`, borderRadius: 9, boxShadow: '0 8px 24px #0002', maxHeight: 240, overflow: 'auto' }}>
        {hits.map(s => <div key={s.id} onClick={() => { onPick(s); setQ('') }} style={{ padding: '8px 10px', cursor: 'pointer', fontSize: 13, borderBottom: `1px solid ${PX.line}` }}><b>{s.name}</b> · GCC {s.gcc_no} <span style={{ color: PX.faint }}>{[s.course, s.batch].filter(Boolean).join(' · ')}</span></div>)}
      </div>}
    </div>
  )
}
