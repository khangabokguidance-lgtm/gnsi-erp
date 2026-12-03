// MissionSainikNotices.jsx — Notices inside Mission Sainik: the newest notice flashes by itself when Mission Sainik opens (and when a new one is posted),
// a Notices screen lists the latest ones, and an admin can write a new notice with the Notice Maker right here.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { insertDroppingMissing } from './lib/noticeInsert'
import { liveNotices, newestFirst, unseenOf, seenKey, readSeen, writeSeen, excerpt } from './lib/missionSainikNotices'

const NoticeMaker = lazy(() => import('./NoticeMaker.jsx'))   // the maker brings the Word library with it: loaded only when opened

const fmt = iso => (iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

// The notices for this user, kept fresh: read again every 5 minutes and whenever the window is focused.
export function useSainikNotices(currentUser, today) {
  const key = seenKey(currentUser)
  const [rows, setRows] = useState(null)
  const [seen, setSeen] = useState(() => readSeen(key))
  const load = useCallback(async () => {
    try {
      const { data, error } = await supabase.from('notices').select('*').eq('status', 'Published').order('created_at', { ascending: false }).limit(60)
      if (!error) setRows(data || [])
      else setRows(r => r ?? [])      // a failed first load must not leave "Loading…" on screen for ever
    } catch { setRows(r => r ?? []) }   // offline: keep what is shown
  }, [])
  useEffect(() => {
    load(); const t = setInterval(load, 300000), f = () => load()
    window.addEventListener('focus', f)
    return () => { clearInterval(t); window.removeEventListener('focus', f) }
  }, [load])
  const list = useMemo(() => liveNotices(rows, today), [rows, today])
  const unseen = useMemo(() => unseenOf(list, seen), [list, seen])
  const markSeen = useCallback(ids => setSeen(prev => { const next = new Set(prev); ids.forEach(i => next.add(String(i))); writeSeen(key, next); return next }), [key])
  return { list, unseen, markSeen, reload: load, loaded: rows !== null }
}

// The flash: a card that slides in over the screen with the newest unread notice.
export function NoticeFlash({ unseen, onRead, onDismiss, isMobile }) {
  const first = useMemo(() => newestFirst(unseen)[0], [unseen])
  if (!first) return null
  return (
    <div role="alertdialog" aria-live="polite" aria-label="New notice" style={{ position: 'fixed', zIndex: 75, top: isMobile ? 'calc(10px + env(safe-area-inset-top))' : 176, right: isMobile ? 10 : 18, left: isMobile ? 10 : 'auto', width: isMobile ? 'auto' : 400, maxWidth: 'calc(100vw - 20px)',
      background: '#fff', borderRadius: 14, border: '1px solid #e9d9b0', borderLeft: '6px solid #b8923a', boxShadow: '0 18px 44px -12px rgba(11,28,54,.45)', padding: '14px 16px', animation: 'msn-in .45s cubic-bezier(.2,.9,.3,1) both, msn-glow 2.2s ease-in-out 3' }}>
      <style>{'@keyframes msn-in{from{opacity:0;transform:translateY(-16px) scale(.97)}to{opacity:1;transform:none}}@keyframes msn-glow{50%{box-shadow:0 0 0 5px rgba(184,146,58,.35),0 18px 44px -12px rgba(11,28,54,.45)}}@media (prefers-reduced-motion:reduce){[aria-label="New notice"]{animation:none!important}}'}</style>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: '.14em', color: '#8a6a1f', textTransform: 'uppercase' }}>📢 New notice{first.priority === 'Urgent' ? ' · urgent' : ''}</span>
        <span style={{ marginLeft: 'auto', fontSize: 11.5, color: PX.sub }}>{fmt(first.publish_date || first.created_at)}</span>
      </div>
      <div style={{ fontWeight: 800, fontSize: 15.5, color: PX.navy, margin: '6px 0 4px', lineHeight: 1.3 }}>{first.title}</div>
      <div style={{ fontSize: 13, color: '#26354f', lineHeight: 1.5, maxHeight: 84, overflow: 'hidden' }}>{excerpt(first.description, 230)}</div>
      {unseen.length > 1 && <div style={{ fontSize: 12, color: PX.sub, marginTop: 6 }}>+ {unseen.length - 1} more unread notice{unseen.length === 2 ? '' : 's'}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
        <button type="button" className="px-btn gold" onClick={onRead}>Read the notice</button>
        <button type="button" className="px-hbtn" onClick={onDismiss}>Got it</button>
      </div>
    </div>
  )
}

// The Notices screen.
export default function MissionSainikNotices({ notices, isAdmin, currentUser, isMobile, setMsg }) {
  const { list, markSeen, reload, loaded } = notices
  const [page, setPage] = useState('latest')
  const [open, setOpen] = useState(null)
  const allIds = useRef([]); allIds.current = list.map(n => n.id)
  useEffect(() => { if (list.length) markSeen(allIds.current) }, [list]) // eslint-disable-line react-hooks/exhaustive-deps   // looking at the list = read
  const post = async payload => {
    const { error, dropped } = await insertDroppingMissing(row => supabase.from('notices').insert([row]), { ...payload, created_by: currentUser?.name || '' })
    if (!error) { reload(); setMsg?.(dropped.length ? `✅ Notice posted${dropped.includes('audience') ? ', but the database has no audience column, so it is visible to everyone' : ''} (missing column${dropped.length === 1 ? '' : 's'}: ${dropped.join(', ')} — run migration 20270108_notices_columns.sql)` : '✅ Notice posted — staff see it as soon as they open Mission Sainik') }
    return error ? error.message : ''
  }
  // admin only: pin a notice to the top, or take it down (it goes back to Draft; the Notice Board can publish it again)
  const [busyId, setBusyId] = useState(null)
  const change = async (n, patch, done) => {
    if (!isAdmin) return
    setBusyId(n.id)
    const { error } = await supabase.from('notices').update(patch).eq('id', n.id)
    setBusyId(null)
    if (error) return setMsg?.('❌ ' + error.message)
    setMsg?.('✅ ' + done); reload()
  }
  const takeDown = n => { if (window.confirm(`Take down “${n.title}”? Staff will no longer see it. It stays as a Draft in the Notice Board.`)) change(n, { status: 'Draft' }, 'Notice taken down') }
  const printOne = async n => {
    try {
      const [m, { getInstitute }] = await Promise.all([import('./noticeMaker.js'), import('./systemSettings')])
      m.setInstitute(getInstitute()); m.printNotice(m.noticeFromBoard(n))
    } catch { setMsg?.('❌ Could not open the notice for printing') }
  }
  const chip = on => ({ padding: '8px 16px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 13.5, cursor: 'pointer' })
  return (
    <>
      {isAdmin && <div role="tablist" data-ti-skip aria-label="Notices" style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <button type="button" role="tab" aria-selected={page === 'latest'} style={chip(page === 'latest')} onClick={() => setPage('latest')}>📢 Latest notices</button>
        <button type="button" role="tab" aria-selected={page === 'maker'} style={chip(page === 'maker')} onClick={() => setPage('maker')}>✍️ Notice maker</button>
      </div>}
      {page === 'maker' && isAdmin
        ? <Suspense fallback={<div style={{ padding: 30, textAlign: 'center', color: PX.sub }}>Opening the notice maker…</div>}><NoticeMaker onPost={post} mobile={isMobile} /></Suspense>
        : <PremiumCard title="Latest notices" subtitle="Posted for all staff and teachers. The newest one also pops up when you open Mission Sainik.">
          {!loaded ? <div style={{ color: PX.sub }}>Loading…</div> : !list.length ? <div style={{ color: PX.sub, padding: 8 }}>No notice right now.{isAdmin ? ' Use the Notice maker to write one.' : ''}</div> : (
            <div style={{ display: 'grid', gap: 10 }}>
              {list.map((n, i) => {
                const on = open === n.id, urgent = n.priority === 'Urgent'
                return (
                  <div key={n.id} style={{ border: `1.5px solid ${urgent ? '#f1b5ae' : i === 0 ? '#e9d9b0' : PX.line}`, borderLeft: `6px solid ${urgent ? '#b42318' : i === 0 ? '#b8923a' : PX.navy}`, borderRadius: 12, background: i === 0 ? '#fffaf0' : '#fff', padding: '12px 14px' }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                      {n.pinned && <span title="Pinned">📌</span>}
                      <b style={{ color: PX.navy, fontSize: 15 }}>{n.title}</b>
                      {i === 0 && <span style={{ fontSize: 10.5, fontWeight: 900, letterSpacing: '.1em', color: '#8a6a1f', background: '#fbf1d6', borderRadius: 99, padding: '2px 8px' }}>LATEST</span>}
                      {urgent && <span style={{ fontSize: 10.5, fontWeight: 900, letterSpacing: '.1em', color: '#fff', background: '#b42318', borderRadius: 99, padding: '2px 8px' }}>URGENT</span>}
                      <span style={{ marginLeft: 'auto', fontSize: 12, color: PX.sub }}>{fmt(n.publish_date || n.created_at)}{n.category && n.category !== 'General' ? ` · ${n.category}` : ''}</span>
                    </div>
                    <div style={{ fontSize: 13.5, color: '#26354f', lineHeight: 1.55, marginTop: 6, whiteSpace: on ? 'pre-wrap' : undefined }}>{on ? n.description : excerpt(n.description, 200)}</div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                      <button type="button" className="px-hbtn" onClick={() => setOpen(on ? null : n.id)}>{on ? 'Show less' : 'Read in full'}</button>
                      <button type="button" className="px-hbtn" onClick={() => printOne(n)}>🖨 Print on letterhead</button>
                      {isAdmin && <button type="button" className="px-hbtn" disabled={busyId === n.id} onClick={() => change(n, { pinned: !n.pinned }, n.pinned ? 'Notice unpinned' : 'Notice pinned to the top')}>{n.pinned ? '📌 Unpin' : '📌 Pin to top'}</button>}
                      {isAdmin && <button type="button" className="px-hbtn" disabled={busyId === n.id} onClick={() => takeDown(n)} style={{ color: PX.bad }}>⏏ Take down</button>}
                    </div>
                  </div>)
              })}
            </div>)}
        </PremiumCard>}
    </>
  )
}
