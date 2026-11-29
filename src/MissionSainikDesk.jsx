// MissionSainikDesk.jsx — the Computer desk: what still has to be typed in (typing queue), quality checks on the question bank, and backups.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { DESK_SERIES, queueRows, queueSummary, typingOrder, findIssues, backupFile, queueCsv } from './lib/missionSainikDesk'

const fmtShort = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—')
const STATE = { done: ['#e6f5ec', '#0f7a4c', 'Done'], started: ['#eef4ff', '#1d4ed8', 'In progress'], empty: ['#f1f3f7', '#475467', 'Not started'], urgent: ['#fff6dc', '#8a5a00', 'Test within a week'], late: ['#fdeaea', '#b42318', 'Test date passed'] }
const download = (name, text, type) => { const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url) }

export default function MissionSainikDesk({ tasks = [], today = '', isMobile, setMsg, institute = '', onOpen, canUse = false }) {
  const [series, setSeries] = useState('pre')
  const [qs, setQs] = useState(null)
  const [onlyOpen, setOnlyOpen] = useState(true)
  const [limit, setLimit] = useState(25)
  const [view, setView] = useState('')          // which quality list is open: 'bad' | 'dups'
  const load = useCallback(async () => {
    setQs(null)
    const { data, error } = await fetchAll(() => supabase.from('mission_sainik_questions').select('id,series,test_no,section,question,option_a,option_b,option_c,option_d,answer,topic,difficulty,uploaded_by,deleted_at,passage,image_data,explanation').order('id'))
    if (error) { setMsg?.('❌ ' + error.message); setQs([]); return }
    setQs(data || [])
  }, [setMsg])
  useEffect(() => { load() }, [load])

  const all = qs || []
  const rows = useMemo(() => queueRows(series, all, tasks, today), [series, all, tasks, today])
  const sum = queueSummary(rows)
  const list = (onlyOpen ? typingOrder(rows) : rows)
  const issues = useMemo(() => findIssues(all.filter(q => q.series === series)), [all, series])
  const chip = on => ({ padding: '6px 13px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 13, cursor: 'pointer' })
  const stat = (n, l, bad) => <span style={{ padding: '6px 14px', borderRadius: 12, background: bad && n ? '#fdeaea' : PX.tint, fontSize: 13 }}><b style={{ color: bad && n ? '#b42318' : PX.navy }}>{n}</b> {l}</span>

  return (
    <>
      <PremiumCard title="Computer desk" subtitle="What is left to type, what is wrong in the bank, and backups."
        right={<button type="button" className="px-hbtn" onClick={load}>↻ Refresh</button>}>
        <div data-ti-skip role="tablist" aria-label="Series" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {Object.entries(DESK_SERIES).map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={series === k} style={chip(series === k)} onClick={() => { setSeries(k); setLimit(25); setView('') }}>{v.label}</button>)}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {stat(qs === null ? '…' : all.filter(q => q.series === series && !q.deleted_at).length, 'questions in the bank')}
          {stat(sum.missing, 'still to type')}
          {stat(`${sum.done}/${sum.sections}`, 'sections complete')}
          {stat(sum.urgent, 'urgent or late', true)}
          {stat(issues.bad.length, 'need fixing', true)}
          {stat(issues.dups.length, 'duplicates', true)}
        </div>
      </PremiumCard>

      <PremiumCard title="Typing queue" subtitle={onlyOpen ? 'Sections that still need questions — soonest test first' : 'Every test and section'}
        right={<span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, fontWeight: 700 }}><input type="checkbox" checked={onlyOpen} onChange={e => { setOnlyOpen(e.target.checked); setLimit(25) }} /> Only what is left</label>
          <button type="button" className="px-hbtn" onClick={() => download(`Typing_queue_${series}.csv`, queueCsv(list), 'text/csv')}>⬇ CSV</button></span>}>
        {qs === null ? <div style={{ padding: 16, color: PX.sub }}>Loading…</div> : !list.length ? <div style={{ padding: 16, color: '#0f7a4c', fontWeight: 700 }}>✅ Nothing left to type in {DESK_SERIES[series].label}.</div> : (
          <div style={{ display: 'grid', gap: 6 }}>
            {list.slice(0, limit).map(r => { const [bg, fg, lab] = STATE[r.state], pct = Math.min(100, Math.round(r.have / r.need * 100))
              return (
                <div key={r.test + r.section} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr auto' : '90px 1.3fr 1.2fr 1fr auto', gap: 10, alignItems: 'center', padding: '8px 12px', borderRadius: 14, border: `1px solid ${PX.line}` }}>
                  <b style={{ fontSize: 13 }}>{r.test}<small style={{ display: 'block', color: PX.sub, fontWeight: 600 }}>{fmtShort(r.date)}{r.daysLeft !== null ? ` · ${r.daysLeft < 0 ? Math.abs(r.daysLeft) + ' d ago' : r.daysLeft + ' d'}` : ''}</small></b>
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>{r.section}<small style={{ display: 'block', color: PX.sub, fontWeight: 600 }}>{r.setters.length ? 'Setter: ' + r.setters.join(' + ') : 'Setter not allotted'}</small></span>
                  <span><span style={{ display: 'block', height: 8, borderRadius: 99, background: '#e8ecf3', overflow: 'hidden' }}><i style={{ display: 'block', width: pct + '%', height: '100%', background: r.state === 'done' ? '#16a34a' : PX.navy }} /></span><small style={{ color: PX.sub }}>{r.have} of {r.need}{r.missing ? ` · ${r.missing} to type` : r.extra ? ` · ${r.extra} extra` : ''}</small></span>
                  <span style={{ justifySelf: 'start', padding: '3px 10px', borderRadius: 99, background: bg, color: fg, fontSize: 12, fontWeight: 800 }}>{lab}</span>
                  {canUse && <button type="button" className="px-btn gold" onClick={() => onOpen?.(DESK_SERIES[series].tab, r.test_no, r.section)}>Type ›</button>}
                </div>) })}
            {list.length > limit && <button type="button" className="px-btn ghost" onClick={() => setLimit(l => l + 25)}>Show 25 more ({list.length - limit} left)</button>}
          </div>)}
      </PremiumCard>

      <PremiumCard title="Quality checks" subtitle={`Looks at every live ${DESK_SERIES[series].label} question`}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <button type="button" style={chip(view === 'bad')} onClick={() => setView(view === 'bad' ? '' : 'bad')}>Need fixing · {issues.bad.length}</button>
          <button type="button" style={chip(view === 'dups')} onClick={() => setView(view === 'dups' ? '' : 'dups')}>Duplicates · {issues.dups.length}</button>
        </div>
        {!view && <div style={{ color: PX.sub, fontSize: 13 }}>{issues.bad.length + issues.dups.length ? 'Open a list to see the questions.' : '✅ No problems found.'}</div>}
        {view === 'bad' && <div style={{ display: 'grid', gap: 6 }}>{issues.bad.slice(0, 60).map(({ q, why }) => (
          <div key={q.id} style={{ padding: '8px 12px', borderRadius: 12, background: '#fff8f0', border: '1px solid #f1d9b8', fontSize: 13 }}>
            <b>{DESK_SERIES[series].tests().find(t => t.no === q.test_no)?.id || q.test_no} · {q.section}</b> · {why.join(', ')}<div style={{ color: PX.sub, marginTop: 2 }}>{String(q.question || '(empty)').slice(0, 140)}</div>
            {canUse && <button type="button" className="px-hbtn" style={{ marginTop: 4 }} onClick={() => onOpen?.(DESK_SERIES[series].tab, q.test_no, q.section)}>Open section ›</button>}
          </div>))}{issues.bad.length > 60 && <small style={{ color: PX.sub }}>Showing the first 60 of {issues.bad.length}.</small>}</div>}
        {view === 'dups' && <div style={{ display: 'grid', gap: 6 }}>{issues.dups.slice(0, 60).map(([a, b]) => (
          <div key={a.id + '-' + b.id} style={{ padding: '8px 12px', borderRadius: 12, background: '#f5f3ff', border: '1px solid #ddd6fe', fontSize: 13 }}>
            <b>{String(a.question).slice(0, 120)}</b>
            <div style={{ color: PX.sub, marginTop: 2 }}>in {DESK_SERIES[series].tests().find(t => t.no === a.test_no)?.id} · {a.section} <i>and</i> {DESK_SERIES[series].tests().find(t => t.no === b.test_no)?.id} · {b.section}</div>
            {canUse && <button type="button" className="px-hbtn" style={{ marginTop: 4 }} onClick={() => onOpen?.(DESK_SERIES[series].tab, b.test_no, b.section)}>Open the second ›</button>}
          </div>))}{issues.dups.length > 60 && <small style={{ color: PX.sub }}>Showing the first 60 of {issues.dups.length}.</small>}</div>}
      </PremiumCard>

      <PremiumCard title="Backup" subtitle="A file of every live question of this series. Import it again from the builder's Question bank → Import JSON.">
        <button type="button" className="px-btn gold" disabled={!all.length} onClick={() => { const f = backupFile(series, all, institute); download(`QBank_${series}_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(f, null, 1), 'application/json'); setMsg?.(`✅ ${f.count} question(s) saved to a file`) }}>⬇ Download {DESK_SERIES[series].label} backup</button>
      </PremiumCard>
    </>
  )
}
