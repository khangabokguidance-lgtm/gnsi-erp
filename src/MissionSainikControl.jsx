// MissionSainikControl.jsx — the admin Control room (top of the Admin tab): paper readiness for every test, one-click locks of the finished
// papers, a personal reminder for each setter, who has been doing what, and who holds admin powers.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { DESK_SERIES } from './lib/missionSainikDesk'
import { readiness, readySummary, teacherReminders, activityByPerson } from './lib/missionSainikControl'
import { MS_DELEGATES, MS_ADMIN_ROLES, fullName } from './missionSainikData'
import { ADMIN_ROLES } from './roles'

const fmtShort = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—')
const LEVEL = { ready: ['#e6f5ec', '#0f7a4c', 'Ready'], risk: ['#fdeaea', '#b42318', 'At risk'], watch: ['#fff6dc', '#8a5a00', 'In progress'], idle: ['#f1f3f7', '#475467', 'Not started'] }
const taskLabel = r => `${r.kind === 'test' ? 'PMT-' + String(r.test_no).padStart(2, '0') : 'Practice'} · ${r.subject}`

export default function MissionSainikControl({ rows = [], settings = {}, putSetting, delSetting, auditRows = [], today = '', setMsg, isMobile, dueFor, staffDir = [] }) {
  const [series, setSeries] = useState('pre')
  const [qs, setQs] = useState(null), [signoffs, setSignoffs] = useState([])
  const [showAll, setShowAll] = useState(false)
  const load = useCallback(async () => {
    setQs(null)
    const [a, b] = await Promise.all([
      fetchAll(() => supabase.from('mission_sainik_questions').select('id,series,test_no,section,deleted_at').order('id')),
      supabase.from('mission_sainik_signoffs').select('series,test_no,section'),
    ])
    if (a.error) { setMsg?.('❌ ' + a.error.message); setQs([]); return }
    setQs(a.data || []); setSignoffs(b.data || [])
  }, [setMsg])
  useEffect(() => { load() }, [load])

  const list = useMemo(() => readiness(series, qs || [], signoffs, settings, rows, today), [series, qs, signoffs, settings, rows, today])
  const sum = readySummary(list)
  const shown = showAll ? list : list.filter(t => t.daysLeft === null || t.daysLeft >= -2).slice(0, 10)
  const reminders = useMemo(() => teacherReminders(rows, taskLabel, dueFor || (() => ''), fullName), [rows, dueFor])
  const people = useMemo(() => activityByPerson(auditRows), [auditRows])
  const chip = on => ({ padding: '6px 13px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 13, cursor: 'pointer' })
  const copy = async txt => { try { await navigator.clipboard.writeText(txt); setMsg?.('✅ Copied') } catch { setMsg?.('❌ Copy failed — select the text and copy it.') } }

  const lock = async t => { if (await putSetting(`lock:${series}:${t.test_no}`, 'on')) setMsg?.(`🔒 ${t.test} locked`) }
  const unlock = async t => { if (await delSetting(`lock:${series}:${t.test_no}`)) setMsg?.(`🔓 ${t.test} unlocked`) }
  const lockReady = async () => {
    const todo = list.filter(t => t.lockable); if (!todo.length) return
    if (!window.confirm(`Lock ${todo.length} finished paper(s): ${todo.map(t => t.test).join(', ')}?\n\nAfter locking, only admins can change them.`)) return
    for (const t of todo) if (!(await putSetting(`lock:${series}:${t.test_no}`, 'on'))) return
    setMsg?.(`🔒 ${todo.length} paper(s) locked`)
  }

  return (
    <>
      <PremiumCard title="Control room" subtitle="Is every paper ready to print? Typed, verified, locked, seating planned."
        right={<span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button type="button" className="px-hbtn" onClick={load}>↻ Refresh</button>
          <button type="button" className="px-btn gold" disabled={!sum.lockable} onClick={lockReady}>🔒 Lock {sum.lockable} finished paper{sum.lockable === 1 ? '' : 's'}</button></span>}>
        <div data-ti-skip role="tablist" aria-label="Series" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {Object.entries(DESK_SERIES).map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={series === k} style={chip(series === k)} onClick={() => { setSeries(k); setShowAll(false) }}>{v.label}</button>)}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {[[sum.ready, 'ready'], [sum.risk, 'at risk'], [sum.locked, 'locked'], [list.length, 'tests']].map(([n, l]) => <span key={l} style={{ padding: '6px 14px', borderRadius: 12, background: l === 'at risk' && n ? '#fdeaea' : PX.tint, fontSize: 13 }}><b style={{ color: l === 'at risk' && n ? '#b42318' : PX.navy }}>{qs === null ? '…' : n}</b> {l}</span>)}
        </div>
        {qs === null ? <div style={{ padding: 16, color: PX.sub }}>Loading…</div> : (
          <div style={{ display: 'grid', gap: 6 }}>
            {shown.map(t => { const [bg, fg, lab] = LEVEL[t.level]
              return (
                <div key={t.test_no} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '90px 1fr 1.6fr auto', gap: 10, alignItems: 'center', padding: '8px 12px', borderRadius: 14, border: `1px solid ${PX.line}` }}>
                  <b style={{ fontSize: 13 }}>{t.test}<small style={{ display: 'block', color: PX.sub, fontWeight: 600 }}>{fmtShort(t.date)}{t.daysLeft !== null ? ` · ${t.daysLeft < 0 ? Math.abs(t.daysLeft) + ' d ago' : t.daysLeft + ' d'}` : ''}</small></b>
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 12 }}>
                    <span style={{ padding: '3px 10px', borderRadius: 99, background: bg, color: fg, fontWeight: 800 }}>{lab}</span>
                    <span>Typed {t.typed}/{t.total}</span><span>· Verified {t.verified}/{t.total}</span>{t.locked && <span title="Locked">🔒</span>}{t.plan && <span title="Seating plan saved">🪑</span>}
                  </span>
                  <small style={{ color: t.blockers.length ? '#8a5a00' : '#0f7a4c' }}>{t.blockers.length ? t.blockers.join(' · ') : '✅ Ready to print'}</small>
                  {t.locked ? <button type="button" className="px-hbtn" onClick={() => unlock(t)}>🔓 Unlock</button> : <button type="button" className="px-hbtn" disabled={!t.ready} onClick={() => lock(t)} title={t.ready ? 'Lock this paper' : 'Type and verify every section first'}>🔒 Lock</button>}
                </div>) })}
            {list.length > shown.length && <button type="button" className="px-btn ghost" onClick={() => setShowAll(true)}>Show all {list.length} tests</button>}
          </div>)}
      </PremiumCard>

      <PremiumCard title="Personal reminders" subtitle="One message for each setter with only their own pending sections">
        {!reminders.length ? <div style={{ color: PX.sub, fontSize: 13 }}>🎉 No pending sections.</div> : (
          <div style={{ display: 'grid', gap: 8, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill,minmax(320px,1fr))' }}>
            {reminders.slice(0, 24).map(r => (
              <div key={r.setter} style={{ padding: 10, borderRadius: 14, border: `1px solid ${PX.line}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><b style={{ flex: 1, fontSize: 13 }}>{fullName(r.setter)}</b><span style={{ fontSize: 12, color: PX.sub }}>{r.count} pending</span></div>
                <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0', fontFamily: 'inherit', fontSize: 12, background: PX.tint, padding: 8, borderRadius: 10, maxHeight: 130, overflow: 'auto' }}>{r.text}</pre>
                <span style={{ display: 'flex', gap: 6 }}><button type="button" className="px-hbtn" onClick={() => copy(r.text)}>Copy</button><button type="button" className="px-hbtn" onClick={() => window.open('https://wa.me/?text=' + encodeURIComponent(r.text), '_blank', 'noopener')}>💬 WhatsApp</button></span>
              </div>))}
          </div>)}
      </PremiumCard>

      <PremiumCard title="Who is doing what" subtitle={`From the latest ${auditRows.length} audit entries (Admin → Audit log has the detail)`}>
        {!people.length ? <div style={{ color: PX.sub, fontSize: 13 }}>No activity loaded yet. Open the Audit log and press Refresh.</div> : (
          <div style={{ display: 'grid', gap: 4 }}>
            {people.slice(0, 15).map(p => <div key={p.who} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr auto' : '1.2fr 60px 2fr 1fr', gap: 8, padding: '6px 10px', borderRadius: 10, background: PX.tint, fontSize: 13 }}><b>{p.who}</b><span>{p.n}</span><span style={{ color: PX.sub }}>{p.top}</span><span style={{ color: PX.sub }}>{String(p.last || '').slice(0, 10)}</span></div>)}
          </div>)}
      </PremiumCard>

      <PremiumCard title="Who has admin powers" subtitle="Two levels: full admins can do everything; Computer Staffs and named helpers have limited access">
        {(() => {
          const helpers = MS_DELEGATES.map(t => { const hit = staffDir.map(x => x.name).filter(n => String(n).toLowerCase().split(/[^a-z0-9]+/).includes(t.toLowerCase())); return hit.length === 1 ? { name: hit[0] } : { name: t, warn: hit.length > 1 ? `matches ${hit.length} staff — not active` : 'no matching staff — not active' } })
          const box = { padding: '10px 14px', borderRadius: 12, border: `1px solid ${PX.line}`, background: PX.tint, fontSize: 13, lineHeight: 1.5 }
          return <div style={{ display: 'grid', gap: 10, gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr' }}>
            <div style={box}>
              <b style={{ color: PX.navy }}>Full admins</b>
              <div><b>By role:</b> {ADMIN_ROLES.join(', ')}</div>
              <div style={{ color: PX.sub, marginTop: 4 }}>Everything: this Admin tab, the syllabus plan, deleting tasks and marks, choosing setters and verifiers, printing, <b>changing the Panel</b> and the <b>Teacher League</b>.</div>
            </div>
            <div style={box}>
              <b style={{ color: PX.navy }}>Computer Staffs &amp; named helpers</b>
              <div><b>By role:</b> {MS_ADMIN_ROLES.join(', ')}</div>
              <div><b>Named helpers:</b> {helpers.map((h, i) => <span key={h.name}>{i ? ' · ' : ''}{h.name}{h.warn && <span style={{ color: PX.warn }}> ({h.warn})</span>}</span>)}</div>
              <div style={{ color: PX.sub, marginTop: 4 }}>Limited access. They can work in every other Mission Sainik screen, but <b>cannot</b>: open the Admin tab, change the syllabus plan, delete tasks or marks, choose setters or verifiers, change the Panel, see the Teacher League or print.</div>
            </div>
          </div>
        })()}
        <small style={{ color: PX.sub, display: 'block', marginTop: 8 }}>Helpers are set in <code>MS_DELEGATES</code> and in the Supabase table <code>mission_sainik_delegates</code>.</small>
      </PremiumCard>
    </>
  )
}
