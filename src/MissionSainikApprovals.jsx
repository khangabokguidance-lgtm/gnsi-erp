// MissionSainikApprovals.jsx — Mission Sainik → "Approve today" (admins only): one desk for the day's sign-offs.
//   • Ready to approve      — tasks a verifier has passed (Verified): approve or send back, one by one or ticked together
//   • Submitted, unverified — tasks in but not yet verified: the admin can approve them straight away
//   • Practice sets         — Practice Maker sections with a complete set and no sign-off (only an admin verifies practice): open to verify
//   • Due today, not in     — who still owes work today, with a reminder to copy into WhatsApp
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { Pill, PersonCell } from './MissionSainikUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { TESTS, fullName, nameMatches } from './missionSainikData'

const TASKS = 'mission_sainik_tasks'
const pmt = n => 'PMT-' + String(n).padStart(2, '0')
const pb = n => 'PB-' + String(n).padStart(2, '0')
const taskLabel = r => `${r.kind === 'test' ? pmt(r.test_no) : 'Practice ' + (r.test_no ? pb(r.test_no) : '')} · ${r.subject}`
const fmt = d => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '')
const dayOf = ts => (ts ? String(ts).slice(0, 10) : '')

// practiceQ: { subjectKey: questions per teacher per set } · practiceSetters(key): the panel's practice setters for a subject
export default function MissionSainikApprovals({ rows, today, dueFor, reload, setMsg, audit, currentUser, isMobile, subjects, practiceQ, practiceSetters, photoOf, onOpenPractice, onOpenTask }) {
  const [picked, setPicked] = useState([])
  const [busy, setBusy] = useState(false)
  const [pq, setPq] = useState(null)          // practice questions: [{ test_no, section, uploaded_by, created_at }]
  const [signoffs, setSignoffs] = useState([])
  const [pqErr, setPqErr] = useState('')

  useEffect(() => {
    let live = true
    ;(async () => {
      let { data, error } = await fetchAll(() => supabase.from('mission_sainik_questions').select('id,test_no,section,uploaded_by,created_at').eq('series', 'practice').is('deleted_at', null).order('id'))
      if (error && /deleted_at/.test(error.message || '')) ({ data, error } = await fetchAll(() => supabase.from('mission_sainik_questions').select('id,test_no,section,uploaded_by,created_at').eq('series', 'practice').order('id')))
      const so = await supabase.from('mission_sainik_signoffs').select('*').eq('series', 'practice')
      if (!live) return
      if (error) setPqErr(error.message)
      setPq(data || []); setSignoffs(so.error ? [] : so.data || [])
    })()
    return () => { live = false }
  }, [])

  const verified = useMemo(() => rows.filter(r => r.status === 'Verified').sort((a, b) => String(a.verified_on || '').localeCompare(String(b.verified_on || '')) || a.test_no - b.test_no), [rows])
  const submitted = useMemo(() => rows.filter(r => r.status === 'Submitted').sort((a, b) => String(dueFor(a)).localeCompare(String(dueFor(b)))), [rows, dueFor])
  const dueToday = useMemo(() => rows.filter(r => r.status === 'Pending' && dueFor(r) && dueFor(r) <= today).sort((a, b) => String(dueFor(a)).localeCompare(String(dueFor(b)))), [rows, dueFor, today])
  const inToday = rows.filter(r => r.submitted_on === today).length
  const approvedToday = rows.filter(r => r.approved_on === today).length

  // Practice sets waiting for the admin: per test + subject, each practice setter's own set; ready when a set is full and there is no sign-off.
  const practice = useMemo(() => {
    if (!pq) return []
    const out = []
    for (const t of TESTS) for (const sub of subjects) {
      const list = pq.filter(q => q.test_no === t.no && q.section === sub.label)
      if (!list.length) continue
      if (signoffs.some(s => s.test_no === t.no && s.section === sub.label)) continue
      const q = Number(practiceQ?.[sub.key]) || 25
      const setters = practiceSetters(sub.key)
      const sets = setters.map(n => ({ name: n, n: list.filter(x => nameMatches(x.uploaded_by, n)).length }))
      const full = sets.filter(s => s.n >= q).length
      if (!full) continue
      out.push({ t: t.no, sub, q, sets, full, today: list.filter(x => dayOf(x.created_at) === today).length })
    }
    return out.sort((a, b) => b.today - a.today || a.t - b.t)
  }, [pq, signoffs, subjects, practiceQ, practiceSetters, today])

  const setStatus = async (ids, status) => {
    if (!ids.length) return setMsg('❌ Tick at least one task.')
    if (ids.length > 1 && !window.confirm(`${status === 'Approved' ? 'Approve' : 'Send back'} ${ids.length} tasks?`)) return
    setBusy(true)
    const now = new Date().toISOString(), who = currentUser?.name || ''
    const patch = status === 'Approved'
      ? { status, approved_on: today, updated_by: who, updated_at: now }
      : { status: 'Submitted', verified_on: null, approved_on: null, updated_by: who, updated_at: now }
    // approving straight from Submitted also stamps the verification (the admin checked it)
    const fromSubmitted = status === 'Approved' ? rows.filter(r => ids.includes(r.id) && r.status === 'Submitted').map(r => r.id) : []
    let { error } = fromSubmitted.length ? await supabase.from(TASKS).update({ ...patch, verified_on: today }).in('id', fromSubmitted) : { error: null }
    const rest = ids.filter(id => !fromSubmitted.includes(id))
    if (!error && rest.length) ({ error } = await supabase.from(TASKS).update(patch).in('id', rest))
    setBusy(false)
    if (error) return setMsg('❌ ' + error.message)
    audit(status === 'Approved' ? 'approve_today' : 'send_back_today', null, { count: ids.length })
    setPicked(p => p.filter(id => !ids.includes(id)))
    setMsg(status === 'Approved' ? `✅ ${ids.length} task${ids.length === 1 ? '' : 's'} approved` : `↩ ${ids.length} task${ids.length === 1 ? '' : 's'} sent back`)
    reload()
  }
  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))

  const reminder = useMemo(() => {
    if (!dueToday.length) return ''
    const by = {}; dueToday.forEach(r => { (by[r.setter] ||= []).push(r) })
    return `Mission Sainik 2027 — due by today (${fmt(today)})\n\n` + Object.entries(by).map(([n, l]) => `• ${fullName(n)}: ${l.map(taskLabel).join('; ')}`).join('\n') + '\n\nPlease submit today. — GNSI'
  }, [dueToday, today])
  const copy = async () => { try { await navigator.clipboard.writeText(reminder); setMsg('✅ Reminder copied — paste it into WhatsApp') } catch { setMsg('❌ The browser blocked copying') } }

  const kpi = [
    ['Ready to approve', verified.length, PX.ok],
    ['Submitted · not verified', submitted.length, PX.navy],
    ['Practice sets to verify', pq ? practice.length : '…', '#8a6118'],
    ['Due today · not in', dueToday.length, dueToday.length ? PX.bad : PX.sub],
  ]
  const row = (r, opts = {}) => (
    <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 16px', borderTop: `1px solid ${PX.line}` }}>
      {opts.tick && <input type="checkbox" aria-label={`Select ${taskLabel(r)}`} checked={picked.includes(r.id)} onChange={() => toggle(r.id)} style={{ width: 18, height: 18 }} />}
      <span style={{ flex: '1 1 220px', minWidth: 0 }}>
        <PersonCell name={r.setter} photoName={photoOf?.(r.setter)} size={36} sub={[taskLabel(r), r.verifier ? `verifier ${r.verifier}` : null, r.question_count ? `${r.question_count} Q` : null].filter(Boolean).join(' · ')}>{fullName(r.setter)}</PersonCell>
      </span>
      <span style={{ fontSize: 12.5, color: PX.sub, minWidth: 120 }}>{opts.when}</span>
      {opts.actions}
    </div>)

  return (
    <>
      <PremiumCard title={`Approve today · ${fmt(today)}`} subtitle={`${approvedToday} approved today · ${inToday} submitted today. Only admins see this screen.`}>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4,1fr)', gap: 10 }}>
          {kpi.map(([l, n, c]) => (
            <div key={l} style={{ padding: '12px 14px', borderRadius: 12, border: `1px solid ${PX.line}`, borderTop: `4px solid ${c}`, background: '#fff' }}>
              <div style={{ fontSize: 26, fontWeight: 800, color: c, lineHeight: 1.1 }}>{n}</div>
              <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: PX.sub }}>{l}</div>
            </div>))}
        </div>
      </PremiumCard>

      <PremiumCard title="Ready to approve" subtitle="Verified by the panel. Approve, or send back if something is wrong." bodyStyle={{ padding: 0 }}
        right={verified.length > 0 && <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="px-btn ghost" onClick={() => setPicked(p => (verified.every(r => p.includes(r.id)) ? p.filter(id => !verified.some(r => r.id === id)) : [...new Set([...p, ...verified.map(r => r.id)])]))}>{verified.every(r => picked.includes(r.id)) ? 'Untick all' : 'Tick all'}</button>
          <button type="button" className="px-btn gold" disabled={busy || !picked.some(id => verified.some(r => r.id === id))} onClick={() => setStatus(picked.filter(id => verified.some(r => r.id === id)), 'Approved')}>✓ Approve ticked</button>
        </span>}>
        {verified.length ? verified.map(r => row(r, {
          tick: true, when: `verified ${fmt(r.verified_on)}`,
          actions: <span style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="px-btn gold" disabled={busy} onClick={() => setStatus([r.id], 'Approved')}>✓ Approve</button>
            <button type="button" className="px-btn ghost" disabled={busy} onClick={() => setStatus([r.id], 'Submitted')}>↩ Send back</button>
            {onOpenTask && <button type="button" className="px-btn ghost" onClick={() => onOpenTask(r)}>Open</button>}
          </span>,
        })) : <div style={{ padding: '14px 16px', color: PX.sub }}>Nothing is waiting for approval. 🎉</div>}
      </PremiumCard>

      <PremiumCard title="Submitted · not yet verified" subtitle="In from the setter, waiting for the verifier. You can approve directly after checking." bodyStyle={{ padding: 0 }}>
        {submitted.length ? submitted.map(r => row(r, {
          when: `in ${fmt(r.submitted_on)}${dueFor(r) ? ` · due ${fmt(dueFor(r))}` : ''}`,
          actions: <span style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="px-btn gold" disabled={busy} onClick={() => setStatus([r.id], 'Approved')}>✓ Approve</button>
            {onOpenTask && <button type="button" className="px-btn ghost" onClick={() => onOpenTask(r)}>Open</button>}
          </span>,
        })) : <div style={{ padding: '14px 16px', color: PX.sub }}>No submitted tasks are waiting.</div>}
      </PremiumCard>

      <PremiumCard title="Practice sets to verify" subtitle="Practice Maker sections with at least one teacher’s set complete and no sign-off. Only an admin verifies practice sets." bodyStyle={{ padding: 0 }}>
        {pqErr && <div style={{ padding: '10px 16px', color: PX.bad }}>Could not load practice questions: {pqErr}</div>}
        {!pq ? <div style={{ padding: '14px 16px', color: PX.sub }}>Loading practice sets…</div>
          : practice.length ? practice.map(p => (
            <div key={p.t + p.sub.key} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 16px', borderTop: `1px solid ${PX.line}` }}>
              <span style={{ flex: '1 1 220px', minWidth: 0 }}>
                <b style={{ color: PX.navy }}>{pb(p.t)} · {p.sub.label}</b>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  {p.sets.map(s => <Pill key={s.name} tone={s.n >= p.q ? 'ok' : s.n ? 'gold' : 'mute'} dot={false}>{s.name} {Math.min(s.n, p.q)}/{p.q}</Pill>)}
                  {p.today > 0 && <Pill tone="info" dot={false}>{p.today} added today</Pill>}
                </div>
              </span>
              <span style={{ fontSize: 12.5, color: PX.sub }}>{p.full}/{p.sets.length} set{p.sets.length === 1 ? '' : 's'} complete</span>
              <button type="button" className="px-btn gold" onClick={() => onOpenPractice(p.t, p.sub.label)}>Open to verify →</button>
            </div>))
          : <div style={{ padding: '14px 16px', color: PX.sub }}>No practice set is waiting for verification.</div>}
      </PremiumCard>

      <PremiumCard title="Due today · not submitted" subtitle="Tasks due today or earlier that have not come in yet." bodyStyle={{ padding: 0 }}
        right={reminder && <button type="button" className="px-btn ghost" onClick={copy}>📋 Copy reminder</button>}>
        {dueToday.length ? dueToday.map(r => row(r, {
          when: <span style={{ color: dueFor(r) < today ? PX.bad : PX.warn, fontWeight: 700 }}>{dueFor(r) < today ? `overdue · was due ${fmt(dueFor(r))}` : 'due today'}</span>,
          actions: onOpenTask && <button type="button" className="px-btn ghost" onClick={() => onOpenTask(r)}>Open</button>,
        })) : <div style={{ padding: '14px 16px', color: PX.ok }}>Everything due today is in. 🎉</div>}
      </PremiumCard>
    </>
  )
}
