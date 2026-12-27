// MissionSainikDesk.jsx — the Computer desk: what still has to be typed in (typing queue), quality checks on the question bank, and backups.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { DESK_SERIES, queueRows, queueSummary, typingOrder, findIssues, backupFile, queueCsv } from './lib/missionSainikDesk'
import { INTAKE_STATES, intakeKey, readIntake, setIntake, intakeCounts, parseKey, planKey, planReplace, REPLACE_FIELDS } from './lib/missionSainikTools'

const fmtShort = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '—')
const STATE = { done: ['#e6f5ec', '#0f7a4c', 'Done'], started: ['#eef4ff', '#1d4ed8', 'In progress'], empty: ['#f1f3f7', '#475467', 'Not started'], urgent: ['#fff6dc', '#8a5a00', 'Test within a week'], late: ['#fdeaea', '#b42318', 'Test date passed'] }
const download = (name, text, type) => { const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url) }

export default function MissionSainikDesk({ tasks = [], today = '', isMobile, setMsg, institute = '', onOpen, canUse = false, settings = {}, putSetting, audit = () => {} }) {
  const [series, setSeries] = useState('pre')
  const [qs, setQs] = useState(null)
  const [onlyOpen, setOnlyOpen] = useState(true)
  const [limit, setLimit] = useState(25)
  const [view, setView] = useState('')          // which quality list is open: 'bad' | 'dups'
  const [keyTest, setKeyTest] = useState(1), [keySec, setKeySec] = useState(''), [keyText, setKeyText] = useState(''), [busy, setBusy] = useState(false)
  const [fr, setFr] = useState({ find: '', repl: '', cs: false, ww: false, fields: REPLACE_FIELDS.map(f => f[0]), scope: 'series' })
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
  const intake = useMemo(() => readIntake(settings['intake:' + series]), [settings, series])
  const setState = async (r, st) => {
    const key = intakeKey(r.test_no, r.section), cur = intake[key] || {}
    const next = setIntake(intake, key, { s: st, on: st ? (cur.on || today) : '' })
    if (await putSetting?.('intake:' + series, JSON.stringify(next))) setMsg?.(`✅ ${r.test} · ${r.section}: ${INTAKE_STATES.find(x => x[0] === st)?.[1]}`)
  }
  const iCounts = intakeCounts(intake, rows.map(r => intakeKey(r.test_no, r.section)))
  const locked = t => settings[`lock:${series}:${t}`] === 'on'

  // ── bulk answer key ──
  const secs = DESK_SERIES[series].sections(), tests = DESK_SERIES[series].tests()
  const secName = keySec && secs.some(x => x.label === keySec) ? keySec : secs[0].label
  const secQs = useMemo(() => all.filter(q => q.series === series && q.test_no === Number(keyTest) && q.section === secName && !q.deleted_at).sort((a, b) => a.id - b.id), [all, series, keyTest, secName])
  const parsedKey = useMemo(() => parseKey(keyText), [keyText])
  const keyPlan = useMemo(() => planKey(secQs, parsedKey.key), [secQs, parsedKey])
  const applyKey = async () => {
    if (locked(keyTest)) return setMsg?.('❌ This paper is locked. Unlock it first (Admin → Control room).')
    const todo = keyPlan.rows.filter(r => r.changed); if (!todo.length) return
    if (!window.confirm(`Change the answer of ${todo.length} question(s) in ${DESK_SERIES[series].tests().find(t => t.no === Number(keyTest))?.id} · ${secName}?\n\nThe section's verification is reset.`)) return
    setBusy(true)
    for (let i = 0; i < todo.length; i += 10) { const res = await Promise.all(todo.slice(i, i + 10).map(r => supabase.from('mission_sainik_questions').update({ answer: r.to }).eq('id', r.q.id))); const bad = res.find(x => x.error); if (bad) { setBusy(false); return setMsg?.('❌ ' + bad.error.message) } }
    const so = await supabase.from('mission_sainik_signoffs').delete().eq('series', series).eq('test_no', Number(keyTest)).eq('section', secName)
    if (so.error) { setBusy(false); load(); return setMsg?.('❌ Answers updated, but the verification could not be reset: ' + so.error.message) }
    audit('answer_key', `${series}:${keyTest}:${secName}`, { changed: todo.length })
    setBusy(false); setKeyText(''); setMsg?.(`✅ ${todo.length} answer(s) updated`); load()
  }

  // ── find & replace ──
  const scoped = useMemo(() => all.filter(q => q.series === series && !q.deleted_at && (fr.scope === 'series' || q.test_no === Number(keyTest))), [all, series, fr.scope, keyTest])
  const rp = useMemo(() => (fr.find.trim() ? planReplace(scoped, fr.find, fr.repl, { caseSensitive: fr.cs, wholeWord: fr.ww, fields: fr.fields, locked: q => locked(q.test_no) }) : null), [scoped, fr, settings]) // eslint-disable-line react-hooks/exhaustive-deps
  const applyReplace = async () => {
    if (!rp?.hits.length) return
    if (rp.hits.length > 500) return setMsg?.('❌ More than 500 questions would change. Narrow it to one test first.')
    if (!window.confirm(`Replace “${fr.find}” with “${fr.repl}” in ${rp.hits.length} question(s) (${rp.total} place${rp.total === 1 ? '' : 's'})?\n\nDownload the backup first if you are not sure. Verification of the changed sections is reset.`)) return
    setBusy(true)
    for (let i = 0; i < rp.hits.length; i += 10) { const res = await Promise.all(rp.hits.slice(i, i + 10).map(h => supabase.from('mission_sainik_questions').update(h.patch).eq('id', h.q.id))); const bad = res.find(x => x.error); if (bad) { setBusy(false); return setMsg?.('❌ ' + bad.error.message + ' (some questions may already be changed — press Refresh)') } }
    for (const k of new Set(rp.hits.map(h => h.q.test_no + '|' + h.q.section))) { const [t, sc] = k.split('|'); const so = await supabase.from('mission_sainik_signoffs').delete().eq('series', series).eq('test_no', Number(t)).eq('section', sc); if (so.error) { setBusy(false); load(); return setMsg?.('❌ Questions updated, but verification could not be reset: ' + so.error.message) } }
    audit('find_replace', series, { find: fr.find, replace: fr.repl, questions: rp.hits.length, places: rp.total })
    setBusy(false); setMsg?.(`✅ ${rp.hits.length} question(s) updated`); load()
  }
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

      <PremiumCard title="Intake register" subtitle="Where each setter's paper stands — set it in the queue below">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{INTAKE_STATES.map(([k, l]) => <span key={k || 'none'} style={{ padding: '6px 14px', borderRadius: 12, background: PX.tint, fontSize: 13 }}><b style={{ color: PX.navy }}>{iCounts[k] || 0}</b> {l}</span>)}</div>
      </PremiumCard>

      <PremiumCard title="Typing queue" subtitle={onlyOpen ? 'Sections that still need questions — soonest test first' : 'Every test and section'}
        right={<span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, fontWeight: 700 }}><input type="checkbox" checked={onlyOpen} onChange={e => { setOnlyOpen(e.target.checked); setLimit(25) }} /> Only what is left</label>
          <button type="button" className="px-hbtn" onClick={() => download(`Typing_queue_${series}.csv`, queueCsv(list), 'text/csv')}>⬇ CSV</button></span>}>
        {qs === null ? <div style={{ padding: 16, color: PX.sub }}>Loading…</div> : !list.length ? <div style={{ padding: 16, color: '#0f7a4c', fontWeight: 700 }}>✅ Nothing left to type in {DESK_SERIES[series].label}.</div> : (
          <div style={{ display: 'grid', gap: 6 }}>
            {list.slice(0, limit).map(r => { const [bg, fg, lab] = STATE[r.state], pct = Math.min(100, Math.round(r.have / r.need * 100))
              return (
                <div key={r.test + r.section} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '90px 1.2fr 1fr 1fr auto', gap: 10, alignItems: 'center', padding: '8px 12px', borderRadius: 14, border: `1px solid ${PX.line}` }}>
                  <b style={{ fontSize: 13 }}>{r.test}<small style={{ display: 'block', color: PX.sub, fontWeight: 600 }}>{fmtShort(r.date)}{r.daysLeft !== null ? ` · ${r.daysLeft < 0 ? Math.abs(r.daysLeft) + ' d ago' : r.daysLeft + ' d'}` : ''}</small></b>
                  <span style={{ fontSize: 13.5, fontWeight: 700 }}>{r.section}<small style={{ display: 'block', color: PX.sub, fontWeight: 600 }}>{r.setters.length ? 'Setter: ' + r.setters.join(' + ') : 'Setter not allotted'}</small></span>
                  <span><span style={{ display: 'block', height: 8, borderRadius: 99, background: '#e8ecf3', overflow: 'hidden' }}><i style={{ display: 'block', width: pct + '%', height: '100%', background: r.state === 'done' ? '#16a34a' : PX.navy }} /></span><small style={{ color: PX.sub }}>{r.have} of {r.need}{r.missing ? ` · ${r.missing} to type` : r.extra ? ` · ${r.extra} extra` : ''}</small></span>
                  <span style={{ justifySelf: 'start', padding: '3px 10px', borderRadius: 99, background: bg, color: fg, fontSize: 12, fontWeight: 800 }}>{lab}</span>
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <select className="px-input" style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }} disabled={!canUse} aria-label={`Intake status for ${r.test} ${r.section}`} value={intake[intakeKey(r.test_no, r.section)]?.s || ''} onChange={e => setState(r, e.target.value)}>{INTAKE_STATES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    {intake[intakeKey(r.test_no, r.section)]?.on && <small style={{ color: PX.sub }}>since {fmtShort(intake[intakeKey(r.test_no, r.section)].on)}</small>}
                    {canUse && <button type="button" className="px-btn gold" onClick={() => onOpen?.(DESK_SERIES[series].tab, r.test_no, r.section)}>Type ›</button>}
                  </span>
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

      {canUse && <PremiumCard title="Answer key" subtitle="Paste a setter's answer key (1-B 2-C 3-A … or B C A …) and apply it to a section">
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: isMobile ? '1fr 1fr' : '1fr 1fr 2fr' }}>
          <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub }}>Test<select className="px-input" value={keyTest} onChange={e => setKeyTest(Number(e.target.value))}>{tests.map(t => <option key={t.no} value={t.no}>{t.id}</option>)}</select></label>
          <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub }}>Section<select className="px-input" value={secName} onChange={e => setKeySec(e.target.value)}>{secs.map(x => <option key={x.label}>{x.label}</option>)}</select></label>
          <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub, gridColumn: isMobile ? '1 / -1' : 'auto' }}>Answer key<textarea className="px-input" rows={2} value={keyText} onChange={e => setKeyText(e.target.value)} placeholder="1-B 2-C 3-A 4-D …" /></label>
        </div>
        <div style={{ marginTop: 10, fontSize: 13, color: PX.sub }}>{secQs.length} question(s) in this section · {parsedKey.count} answer(s) read{parsedKey.repeated.length ? ` · ⚠ Q${parsedKey.repeated.join(', Q')} given twice` : ''}</div>
        {keyText.trim() && parsedKey.count > 0 && <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
            <span style={{ padding: '4px 12px', borderRadius: 99, background: '#fff6dc', fontSize: 12.5, fontWeight: 800 }}>{keyPlan.changed} will change</span>
            <span style={{ padding: '4px 12px', borderRadius: 99, background: '#e6f5ec', fontSize: 12.5, fontWeight: 800 }}>{keyPlan.same} already right</span>
            {keyPlan.missing > 0 && <span style={{ padding: '4px 12px', borderRadius: 99, background: '#f1f3f7', fontSize: 12.5, fontWeight: 800 }}>{keyPlan.missing} have no key</span>}
            {keyPlan.beyond.length > 0 && <span style={{ padding: '4px 12px', borderRadius: 99, background: '#fdeaea', fontSize: 12.5, fontWeight: 800, color: '#b42318' }}>Key has Q{keyPlan.beyond.join(', Q')} but the section has only {secQs.length}</span>}
          </div>
          <div style={{ display: 'grid', gap: 3, maxHeight: 260, overflow: 'auto' }}>{keyPlan.rows.filter(r => r.changed).slice(0, 60).map(r => <div key={r.q.id} style={{ fontSize: 12.5, padding: '4px 10px', borderRadius: 8, background: '#fff8f0' }}><b>Q{r.no}</b> {r.from || '—'} → <b>{r.to}</b> · {String(r.q.question).slice(0, 80)}</div>)}</div>
          <button type="button" className="px-btn gold" style={{ marginTop: 10 }} disabled={busy || !keyPlan.changed} onClick={applyKey}>Apply {keyPlan.changed} change{keyPlan.changed === 1 ? '' : 's'}</button>
        </>}
      </PremiumCard>}

      {canUse && <PremiumCard title="Find & replace" subtitle={`Fix a repeated spelling or sign across ${DESK_SERIES[series].label} questions. Locked papers and pictures are never touched.`}>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr auto' }}>
          <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub }}>Find<input className="px-input" value={fr.find} onChange={e => setFr({ ...fr, find: e.target.value })} /></label>
          <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub }}>Replace with<input className="px-input" value={fr.repl} onChange={e => setFr({ ...fr, repl: e.target.value })} /></label>
          <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub }}>Where<select className="px-input" value={fr.scope} onChange={e => setFr({ ...fr, scope: e.target.value })}><option value="series">Every test</option><option value="test">Only {tests.find(t => t.no === Number(keyTest))?.id} (chosen above)</option></select></label>
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '10px 0', fontSize: 13 }}>
          <label><input type="checkbox" checked={fr.cs} onChange={e => setFr({ ...fr, cs: e.target.checked })} /> Match case</label>
          <label><input type="checkbox" checked={fr.ww} onChange={e => setFr({ ...fr, ww: e.target.checked })} /> Whole word</label>
          {REPLACE_FIELDS.map(([k, l]) => <label key={k}><input type="checkbox" checked={fr.fields.includes(k)} onChange={e => setFr({ ...fr, fields: e.target.checked ? [...fr.fields, k] : fr.fields.filter(x => x !== k) })} /> {l}</label>)}
        </div>
        {rp && <>
          <div style={{ fontSize: 13, marginBottom: 6 }}><b>{rp.total}</b> place{rp.total === 1 ? '' : 's'} in <b>{rp.hits.length}</b> question{rp.hits.length === 1 ? '' : 's'}{rp.skippedLocked ? ` · ${rp.skippedLocked} in locked papers skipped` : ''}</div>
          <div style={{ display: 'grid', gap: 3, maxHeight: 200, overflow: 'auto' }}>{rp.hits.slice(0, 8).map(h => { const f = Object.keys(h.patch)[0]; return <div key={h.q.id} style={{ fontSize: 12.5, padding: '4px 10px', borderRadius: 8, background: '#f5f3ff' }}><small style={{ color: PX.sub }}>{DESK_SERIES[series].tests().find(t => t.no === h.q.test_no)?.id} · {h.q.section} · {f}</small><div><s style={{ color: '#b42318' }}>{String(h.q[f]).slice(0, 90)}</s></div><div style={{ color: '#0f7a4c' }}>{String(h.patch[f]).slice(0, 90)}</div></div> })}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button type="button" className="px-hbtn" disabled={!rp.hits.length} onClick={() => download(`Before_replace_${series}.json`, JSON.stringify({ format: 'gnsi-qbank', version: 1, series, note: 'rows before find & replace', questions: rp.hits.map(h => h.q) }, null, 1), 'application/json')}>⬇ Backup of these {rp.hits.length} first</button>
            <button type="button" className="px-btn gold" disabled={busy || !rp.hits.length} onClick={applyReplace}>Replace in {rp.hits.length} question{rp.hits.length === 1 ? '' : 's'}</button>
          </div>
        </>}
      </PremiumCard>}

      <PremiumCard title="Backup" subtitle="A file of every live question of this series. Import it again from the builder's Question bank → Import JSON.">
        <button type="button" className="px-btn gold" disabled={!all.length} onClick={() => { const f = backupFile(series, all, institute); download(`QBank_${series}_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(f, null, 1), 'application/json'); setMsg?.(`✅ ${f.count} question(s) saved to a file`) }}>⬇ Download {DESK_SERIES[series].label} backup</button>
      </PremiumCard>
    </>
  )
}
