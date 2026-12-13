import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { supabase } from './supabase'

// Top-bar bell for staff: unread count, a dropdown of the latest notices, and a toast the moment the
// office publishes a new one. It reads the same `notices` table the Notice page writes, so nothing
// new is stored except each person's "already seen" list, kept in this browser (localStorage).

const NAVY = '#0B1E3D', GOLD = '#A87A1F', LINE = '#E8E1D0'
const TODAY = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const STAFF_AUD = ['all', 'staff', 'teachers']
const POLL_MS = 90000

function ago(ts) {
  const s = Math.max(0, (Date.now() - new Date(ts).getTime()) / 1000)
  if (!isFinite(s)) return ''
  if (s < 60) return 'Just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

function visibleToStaff(n, isAdmin, today = TODAY()) {
  if (!n || n.status !== 'Published') return false
  if (n.publish_date && n.publish_date > today) return false
  if (n.expiry_date && n.expiry_date < today) return false
  if (isAdmin) return true
  return STAFF_AUD.includes(String(n.audience || 'All').trim().toLowerCase())
}

export default function NotificationBell({ username, isAdmin, onOpenNotices }) {
  const key = `gnsi_notice_seen_${username || 'anon'}`
  const [list, setList] = useState([])
  const [seen, setSeen] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')) } catch { return new Set() }
  })
  const [open, setOpen] = useState(false)
  const [toasts, setToasts] = useState([])
  const known = useRef(null)
  const box = useRef(null)

  const persist = useCallback(next => {
    try { localStorage.setItem(key, JSON.stringify([...next].slice(-500))) } catch { /* storage unavailable */ }
  }, [key])

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('notices')
      .select('id,title,description,body,category,audience,priority,status,pinned,publish_date,expiry_date,created_at')
      .eq('status', 'Published')
      .order('created_at', { ascending: false })
      .limit(40)
    if (error || !data) return
    const rows = data.filter(n => visibleToStaff(n, isAdmin))
    if (known.current) {
      const fresh = rows.filter(n => !known.current.has(n.id))
      if (fresh.length) {
        setToasts(t => [...t, ...fresh.slice(0, 3).map(n => ({ id: n.id, title: n.title, text: n.description || n.body || '', urgent: n.priority === 'Urgent' }))])
        fresh.slice(0, 3).forEach(n => setTimeout(() => setToasts(t => t.filter(x => x.id !== n.id)), n.priority === 'Urgent' ? 12000 : 6000))
      }
    } else if (rows.length && seen.size === 0) {
      // First ever visit on this browser: don't show the whole history as unread.
      const all = new Set(rows.map(n => n.id))
      setSeen(all); persist(all)
    }
    known.current = new Set(rows.map(n => n.id))
    setList(rows)
  }, [isAdmin, persist, seen.size])

  useEffect(() => {
    load()
    const poll = setInterval(load, POLL_MS)
    let ch
    try {
      ch = supabase.channel('gnsi-notice-bell')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notices' }, () => load())
        .subscribe()
    } catch { /* realtime unavailable: polling still works */ }
    return () => { clearInterval(poll); if (ch) supabase.removeChannel(ch) }
  }, [load])

  useEffect(() => {
    if (!open) return
    const away = e => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const esc = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])

  const sorted = useMemo(() => [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.created_at) - new Date(a.created_at)), [list])
  const unread = sorted.filter(n => !seen.has(n.id))
  const urgentUnread = unread.filter(n => n.priority === 'Urgent').length

  const markSeen = ids => setSeen(prev => { const next = new Set(prev); ids.forEach(i => next.add(i)); persist(next); return next })
  const openOne = n => { markSeen([n.id]); setOpen(false); onOpenNotices?.() }

  return (
    <div ref={box} style={{ position: 'relative', flex: 'none' }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-label={unread.length ? `Notifications, ${unread.length} unread` : 'Notifications'} aria-haspopup="true" aria-expanded={open}
        title="Notices from the office"
        style={{ position: 'relative', width: 38, height: 38, borderRadius: 999, background: '#fff', border: `1px solid ${LINE}`, cursor: 'pointer', color: NAVY, display: 'grid', placeItems: 'center' }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        {unread.length > 0 && (
          <span style={{ position: 'absolute', top: -5, right: -5, minWidth: 19, height: 19, padding: '0 5px', borderRadius: 999, background: '#dc2626', color: '#fff', fontSize: 11, lineHeight: '19px', fontWeight: 800, textAlign: 'center', border: '2px solid #fff', fontVariantNumeric: 'tabular-nums' }}>{unread.length > 99 ? '99+' : unread.length}</span>
        )}
      </button>

      {open && (
        <div role="dialog" aria-label="Notifications" style={{ position: 'absolute', right: 0, top: 46, width: 'min(380px, 92vw)', background: '#fff', borderRadius: 16, boxShadow: '0 24px 48px -16px rgba(19,42,79,.45)', border: `1px solid ${LINE}`, zIndex: 400, overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '13px 16px', borderBottom: `1px solid ${LINE}` }}>
            <b style={{ fontSize: 15, color: NAVY }}>Notifications{urgentUnread > 0 && <span style={{ marginLeft: 8, fontSize: 11, color: '#b42318', background: '#fdecea', borderRadius: 999, padding: '2px 8px' }}>{urgentUnread} urgent</span>}</b>
            <button type="button" disabled={!unread.length} onClick={() => markSeen(unread.map(n => n.id))} style={{ background: 'none', border: 0, color: GOLD, fontWeight: 700, fontSize: 12.5, cursor: unread.length ? 'pointer' : 'default', opacity: unread.length ? 1 : .5 }}>Mark all read</button>
          </div>
          <div style={{ maxHeight: 360, overflowY: 'auto' }}>
            {sorted.length === 0 && <div style={{ padding: 28, textAlign: 'center', color: '#5d6b82' }}>No notices yet.</div>}
            {sorted.slice(0, 8).map(n => {
              const isNew = !seen.has(n.id)
              return (
                <button key={n.id} type="button" onClick={() => openOne(n)}
                  style={{ display: 'flex', gap: 10, width: '100%', textAlign: 'left', padding: '12px 16px', border: 0, borderBottom: '1px solid #f1ede3', background: isNew ? '#fffaf0' : '#fff', cursor: 'pointer' }}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', marginTop: 6, flex: 'none', background: isNew ? '#dc2626' : 'transparent' }} />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: 'block', fontWeight: isNew ? 800 : 600, color: NAVY, fontSize: 13.5 }}>{n.pinned ? '📌 ' : ''}{n.title}</span>
                    <span style={{ display: 'block', color: '#2e3b52', fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.description || n.body || ''}</span>
                    <span style={{ display: 'block', color: '#5d6b82', fontSize: 11.5, marginTop: 3 }}>
                      {n.priority && n.priority !== 'Normal' && <b style={{ color: n.priority === 'Urgent' ? '#b42318' : '#9a5b00' }}>{n.priority} · </b>}{n.category || 'General'} · {ago(n.created_at)}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
          <button type="button" onClick={() => { setOpen(false); onOpenNotices?.() }} style={{ width: '100%', padding: 11, border: 0, borderTop: `1px solid ${LINE}`, background: '#faf8f3', color: GOLD, fontWeight: 700, cursor: 'pointer' }}>Open Notice Board</button>
        </div>
      )}

      <div aria-live="polite" style={{ position: 'fixed', right: 16, bottom: 16, display: 'flex', flexDirection: 'column', gap: 10, zIndex: 10000, width: 'min(360px, calc(100vw - 32px))' }}>
        {toasts.map(t => (
          <button key={t.id} type="button" onClick={() => { setToasts(x => x.filter(y => y.id !== t.id)); onOpenNotices?.() }}
            style={{ textAlign: 'left', background: NAVY, color: '#fff', border: 0, borderLeft: `4px solid ${t.urgent ? '#dc2626' : '#b8923a'}`, borderRadius: 14, padding: '12px 14px', boxShadow: '0 18px 36px -12px rgba(19,42,79,.6)', cursor: 'pointer' }}>
            <b style={{ display: 'block' }}>{t.urgent ? 'Urgent: ' : 'New notice: '}{t.title}</b>
            <span style={{ color: '#cfd8ea', fontSize: 12.5 }}>{String(t.text).slice(0, 110)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
