// MissionSainikInstBank.jsx — the Institute Question bank (ADMIN ONLY): every question a teacher uploaded beyond a practice set's limit, for all subjects.
// The database lets only admins read it; this screen is shown to admins only as well. Search, filter by subject and PYQ match, export, delete.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { BANK_TABLE, filterBank, subjectCounts, teacherCounts, liveToBank, withKey, bankToJson, bankCsv, markDuplicates, sortBank, SORTS, teacherSubjectMatrix, teacherReportCsv, questionText } from './lib/instBank'
import { downloadCsv } from './lib/missionSainikExport'
import { mathToHtml } from './lib/mathText'

export default function MissionSainikInstBank({ isAdmin, institute, isMobile, setMsg, audit = () => {} }) {
  const [rows, setRows] = useState(null), [err, setErr] = useState('')
  // remembered between visits (per browser): the filters, the sort and the compact view
  const saved = (() => { try { return JSON.parse(localStorage.getItem('ms-instbank-view') || '{}') } catch { return {} } })()
  const [sort, setSort] = useState(saved.sort || 'new'), [difficulty, setDifficulty] = useState(saved.difficulty || ''), [from, setFrom] = useState(saved.from || ''), [to, setTo] = useState(saved.to || '')
  const [noAnswer, setNoAnswer] = useState(!!saved.noAnswer), [dupOnly, setDupOnly] = useState(!!saved.dupOnly), [compact, setCompact] = useState(!!saved.compact), [summary, setSummary] = useState(false)
  useEffect(() => { try { localStorage.setItem('ms-instbank-view', JSON.stringify({ sort, difficulty, from, to, noAnswer, dupOnly, compact })) } catch { /* private mode */ } }, [sort, difficulty, from, to, noAnswer, dupOnly, compact])
  const [subject, setSubject] = useState(''), [teacher, setTeacher] = useState(''), [source, setSource] = useState(''), [q, setQ] = useState(''), [minPyq, setMinPyq] = useState(0), [picked, setPicked] = useState(() => new Set()), [lim, setLim] = useState(40)
  const load = useCallback(async () => {
    // every question each teacher uploaded (live table) + the extras kept in the bank table; the extras table may not exist yet, the live one is what matters
    const [live, extra] = await Promise.all([
      fetchAll(() => supabase.from('mission_sainik_questions').select('*').order('id', { ascending: false })),
      fetchAll(() => supabase.from(BANK_TABLE).select('*').order('id', { ascending: false })),
    ])
    if (live.error) { setErr(live.error.message); setRows([]); return }
    setErr(extra.error ? 'The extra-questions table could not be read (' + extra.error.message + ') — showing the uploaded questions only.' : '')
    setRows(markDuplicates([...liveToBank(live.data), ...withKey(extra.error ? [] : extra.data)]))
  }, [])
  useEffect(() => { if (isAdmin) load() }, [isAdmin, load])
  const counts = useMemo(() => subjectCounts(rows), [rows])
  const teachers = useMemo(() => teacherCounts(rows), [rows])
  const sources = useMemo(() => [...new Set((rows || []).map(r => r.source))], [rows])
  const shown = useMemo(() => sortBank(filterBank(rows, { subject, q, minPyq, teacher, source, difficulty, from, to, noAnswer, dupOnly }), sort), [rows, subject, q, minPyq, teacher, source, difficulty, from, to, noAnswer, dupOnly, sort])
  const matrix = useMemo(() => teacherSubjectMatrix(rows), [rows])
  const dupCount = useMemo(() => (rows || []).filter(r => r.dup).length, [rows])
  const copyQ = r => navigator.clipboard?.writeText(questionText(r)).then(() => setMsg?.('✅ Question copied'), () => setMsg?.('❌ Copy failed'))
  if (!isAdmin) return <PremiumCard title="Institute bank"><div style={{ color: PX.sub }}>🔒 The Institute Question bank is for admins only.</div></PremiumCard>
  const ticked = shown.filter(r => picked.has(r.key))
  const ids = ticked.filter(r => !r.live).map(r => r.id)   // only the extra questions can be deleted here; uploaded ones belong to their papers
  const toggle = id => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const exportRows = ticked.length ? ticked : shown
  const exportJson = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(bankToJson(exportRows, { institute: institute?.name || '' }), null, 1)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = `Institute_bank_${subject || 'all'}.json`.replace(/\s+/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000)
    audit('inst_bank_export', subject || 'all', { count: exportRows.length })
  }
  const del = async () => {
    if (!ids.length || !window.confirm(`Delete ${ids.length} question${ids.length === 1 ? '' : 's'} from the Institute Question bank? This cannot be undone.`)) return
    const { error } = await supabase.from(BANK_TABLE).delete().in('id', ids)
    if (error) return setMsg?.('❌ ' + error.message)
    audit('inst_bank_delete', subject || 'all', { count: ids.length }); setPicked(new Set()); setMsg?.(`🗑 ${ids.length} deleted`); load()
  }
  const chip = on => ({ padding: '6px 13px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' })
  return (
    <PremiumCard title="Institute Question bank" subtitle="Every question each teacher has uploaded (Pre, Mega, Daily, Practice) plus the extras over a practice limit, for every subject. Only admins can see this."
      right={<span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" className="px-hbtn" disabled={!exportRows.length} onClick={exportJson} title="The builders' bank file: import it into any test and section">⬇ Bank file (JSON)</button>
        <button type="button" className="px-hbtn" disabled={!exportRows.length} onClick={() => downloadCsv(`Institute_bank_${subject || 'all'}.csv`.replace(/\s+/g, '_'), bankCsv(exportRows))}>⬇ CSV</button>
        <button type="button" className="px-hbtn" disabled={!rows?.length} onClick={() => downloadCsv('Teacher_upload_report.csv', teacherReportCsv(rows))} title="How many questions each teacher uploaded, per subject">⬇ Teacher report</button>
        <button type="button" className="px-hbtn" style={{ color: '#b42318' }} disabled={!ids.length} onClick={del}>🗑 Delete {ids.length || ''}</button></span>}>
      {err && <div role="alert" style={{ padding: 10, borderRadius: 10, background: '#fff5f5', color: '#b42318', fontSize: 13, marginBottom: 10 }}>❌ {err}{/relation|does not exist|schema cache/i.test(err) ? ' — run supabase/migrations/20270109_institute_question_bank.sql in Supabase.' : ''}</div>}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        <button type="button" style={chip(!subject)} onClick={() => setSubject('')}>All {rows ? rows.length : ''}</button>
        {counts.map(([s, n]) => <button key={s} type="button" style={chip(subject === s)} onClick={() => setSubject(subject === s ? '' : s)}>{s} {n}</button>)}
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 6 }}>Sort
          <select className="px-input" style={{ width: 'auto' }} value={sort} onChange={e => setSort(e.target.value)}>{SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 6 }}>Level
          <select className="px-input" style={{ width: 'auto' }} value={difficulty} onChange={e => setDifficulty(e.target.value)}><option value="">any</option><option>Easy</option><option>Medium</option><option>Hard</option><option value="none">not set</option></select></label>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 6 }}>Uploaded
          <input type="date" className="px-input" style={{ width: 'auto' }} value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} aria-label="From date" />–<input type="date" className="px-input" style={{ width: 'auto' }} value={to} min={from || undefined} onChange={e => setTo(e.target.value)} aria-label="To date" /></label>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={noAnswer} onChange={e => setNoAnswer(e.target.checked)} />No answer key</label>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={dupOnly} onChange={e => setDupOnly(e.target.checked)} />Duplicates only ({dupCount})</label>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={compact} onChange={e => setCompact(e.target.checked)} />Compact</label>
        <button type="button" className="px-hbtn" onClick={() => setSummary(v => !v)}>{summary ? 'Hide' : 'Show'} teacher summary</button>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 6 }}>Teacher
          <select className="px-input" style={{ width: 'auto' }} value={teacher} onChange={e => { setTeacher(e.target.value); setLim(40) }}><option value="">all teachers</option>{teachers.map(([t, n]) => <option key={t} value={t}>{t} ({n})</option>)}</select></label>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 6 }}>From
          <select className="px-input" style={{ width: 'auto' }} value={source} onChange={e => { setSource(e.target.value); setLim(40) }}><option value="">everywhere</option>{sources.map(x => <option key={x} value={x}>{x}</option>)}</select></label>
        <input className="px-input" style={{ flex: '1 1 240px', maxWidth: 420 }} placeholder="Search question, option, topic, teacher…" aria-label="Search the Institute bank" value={q} onChange={e => { setQ(e.target.value); setLim(40) }} />
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 6 }}>PYQ match at least
          <select className="px-input" style={{ width: 'auto' }} value={minPyq} onChange={e => setMinPyq(Number(e.target.value))}><option value={0}>any</option><option value={35}>35% (close)</option><option value={60}>60% (strong)</option></select></label>
        <span style={{ fontSize: 12.5, color: PX.sub }}>{shown.length} shown{ticked.length ? ` · ${ticked.length} ticked` : ''}</span>
        {shown.length > 0 && <button type="button" className="px-hbtn" onClick={() => setPicked(ticked.length === shown.length ? new Set() : new Set(shown.map(r => r.key)))}>{ticked.length === shown.length ? 'Untick all' : 'Tick all shown'}</button>}
      </div>
      {summary && rows && (
        <div style={{ overflowX: 'auto', marginBottom: 12, border: `1px solid ${PX.line}`, borderRadius: 10 }}>
          <table className="px-table" style={{ width: '100%', fontSize: 12.5 }}>
            <thead><tr><th style={{ textAlign: 'left' }}>Teacher</th>{matrix.subjects.map(s => <th key={s}>{s}</th>)}<th>Total</th></tr></thead>
            <tbody>{matrix.teachers.map(t => (
              <tr key={t.teacher}><td><button type="button" className="px-hbtn" onClick={() => { setTeacher(t.teacher === '—' ? '—' : t.teacher); setLim(40) }}>{t.teacher}</button></td>{matrix.subjects.map(s => <td key={s} style={{ textAlign: 'center' }}>{t.by[s] || ''}</td>)}<td style={{ textAlign: 'center', fontWeight: 800 }}>{t.total}</td></tr>))}</tbody>
          </table>
        </div>)}
      {rows === null ? <div style={{ color: PX.sub }}>Loading…</div> : !shown.length ? <div style={{ color: PX.sub, padding: 8 }}>{rows.length ? 'No question matches.' : 'The bank is empty. Extra questions from practice uploads appear here.'}</div> : (
        <div style={{ display: 'grid', gap: 8 }}>
          {shown.slice(0, lim).map(r => (
            <label key={r.key} style={{ display: 'grid', gridTemplateColumns: '24px 1fr', gap: 8, border: `1.5px solid ${picked.has(r.key) ? PX.gold : PX.line}`, borderRadius: 12, padding: '10px 12px', background: picked.has(r.key) ? PX.goldBg : '#fff', cursor: 'pointer' }}>
              <input type="checkbox" checked={picked.has(r.key)} onChange={() => toggle(r.key)} aria-label={`Question ${r.id}`} style={{ marginTop: 3 }} />
              <span>
                <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline', fontSize: 11.5, color: PX.sub, marginBottom: 3 }}>
                  <b style={{ color: PX.navy }}>{r.subject}</b><span>· {r.source}</span>{r.test_no ? <span>· set {r.test_no}</span> : null}<span>· {r.uploaded_by || '—'}</span>{r.difficulty ? <span>· {r.difficulty}</span> : null}{!/^[ABCD]$/.test(r.answer || '') && <span style={{ color: '#b42318', fontWeight: 800 }}>· no answer</span>}{r.dup ? <span style={{ color: '#8a5a00', fontWeight: 800 }}>· duplicate ×{r.dup}</span> : null}<span>· {String(r.created_at || '').slice(0, 10)}</span>
                  {r.pyq_score != null && <span style={{ fontWeight: 800, color: r.pyq_score >= 60 ? '#0f7a4c' : r.pyq_score >= 35 ? '#8a5a00' : PX.sub }}>· PYQ {r.pyq_score}%{r.pyq_ref ? ` (${r.pyq_ref})` : ''}</span>}
                </span>
                <span style={{ display: 'block', fontSize: 14, color: '#14284a', lineHeight: 1.5 }} dangerouslySetInnerHTML={{ __html: mathToHtml(r.question) }} />
                {!compact && <span style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: '2px 14px', marginTop: 5, fontSize: 13 }}>
                  {['A', 'B', 'C', 'D'].map(l => <span key={l} style={{ fontWeight: r.answer === l ? 800 : 500, color: r.answer === l ? '#0f7a4c' : '#26354f' }}>({l}) <span dangerouslySetInnerHTML={{ __html: mathToHtml(r['option_' + l.toLowerCase()] || '') }} /></span>)}
                </span>}
                <button type="button" className="px-hbtn" style={{ marginTop: 6, fontSize: 12 }} onClick={e => { e.preventDefault(); copyQ(r) }}>⧉ Copy</button>
                {!compact && (r.topic || r.explanation) && <span style={{ display: 'block', fontSize: 12, color: PX.sub, marginTop: 4 }}>{r.topic ? `Topic: ${r.topic}. ` : ''}{r.explanation ? `Exp: ${String(r.explanation).slice(0, 160)}` : ''}</span>}
              </span>
            </label>))}
          {shown.length > lim && <button type="button" className="px-hbtn" onClick={() => setLim(l => l + 40)}>Show more ({shown.length - lim} left)</button>}
        </div>)}
    </PremiumCard>
  )
}
