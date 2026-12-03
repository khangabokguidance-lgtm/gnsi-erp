// MissionSainikInstBank.jsx — the Institute Question bank (ADMIN ONLY): every question a teacher uploaded beyond a practice set's limit, for all subjects.
// The database lets only admins read it; this screen is shown to admins only as well. Search, filter by subject and PYQ match, export, delete.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { BANK_TABLE, filterBank, subjectCounts, teacherCounts, liveToBank, withKey, bankToJson, bankCsv, markDuplicates, sortBank, SORTS, teacherSubjectMatrix, teacherReportCsv, questionText } from './lib/instBank'
import { downloadCsv } from './lib/missionSainikExport'
import { mathToHtml, MATH_CSS } from './lib/mathText'
import { Avatar } from './MissionSainikUI'

export default function MissionSainikInstBank({ isAdmin, photoOf = n => n, institute, isMobile, setMsg, audit = () => {} }) {
  const [rows, setRows] = useState(null), [err, setErr] = useState('')
  // remembered between visits (per browser): the filters, the sort and the compact view
  const saved = (() => { try { return JSON.parse(localStorage.getItem('ms-instbank-view') || '{}') } catch { return {} } })()
  const [sort, setSort] = useState(saved.sort || 'new'), [difficulty, setDifficulty] = useState(saved.difficulty || ''), [from, setFrom] = useState(saved.from || ''), [to, setTo] = useState(saved.to || '')
  const [noAnswer, setNoAnswer] = useState(!!saved.noAnswer), [dupOnly, setDupOnly] = useState(!!saved.dupOnly), [compact, setCompact] = useState(saved.compact !== false), [openIds, setOpenIds] = useState(() => new Set()), [view, setView] = useState(saved.view || 'folders'), [summary, setSummary] = useState(false)
  useEffect(() => { try { localStorage.setItem('ms-instbank-view', JSON.stringify({ sort, difficulty, from, to, noAnswer, dupOnly, compact, view })) } catch { /* private mode */ } }, [sort, difficulty, from, to, noAnswer, dupOnly, compact, view])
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
  // one folder per teacher: photo, name, how many questions and from which series / subjects
  const folders = useMemo(() => {
    const m = new Map()
    ;(rows || []).forEach(r => {
      const t = r.uploaded_by || '—', f = m.get(t) || { teacher: t, total: 0, subjects: {}, sources: {}, dups: 0, noAns: 0, last: '' }
      f.total++; f.subjects[r.subject] = (f.subjects[r.subject] || 0) + 1; f.sources[r.source] = (f.sources[r.source] || 0) + 1
      if (r.dup) f.dups++; if (!/^[ABCD]$/.test(r.answer || '')) f.noAns++
      const d = String(r.created_at || '').slice(0, 10); if (d > f.last) f.last = d
      m.set(t, f)
    })
    const needle = q.trim().toLowerCase()
    return [...m.values()].filter(f => !needle || f.teacher.toLowerCase().includes(needle)).sort((a, b) => b.total - a.total || a.teacher.localeCompare(b.teacher))
  }, [rows, q])
  const openFolder = t => { setTeacher(t); setSubject(''); setSource(''); setLim(40); setPicked(new Set()); setView('list') }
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
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10, alignItems: 'center' }}>
        <button type="button" style={chip(view === 'folders')} onClick={() => { setTeacher(''); setView('folders') }}>📁 Teacher folders</button>
        <button type="button" style={chip(view === 'list')} onClick={() => setView('list')}>☰ All questions</button>
        {view === 'folders' && <input className="px-input" style={{ flex: '1 1 200px', maxWidth: 320 }} placeholder="Find a teacher…" aria-label="Find a teacher folder" value={q} onChange={e => setQ(e.target.value)} />}
        {view === 'list' && teacher && <span style={{ fontSize: 13, fontWeight: 800, color: PX.navy, display: 'inline-flex', alignItems: 'center', gap: 8 }}>📂 <Avatar name={teacher} photoName={photoOf(teacher)} size={26} /> {teacher}'s folder <button type="button" className="px-hbtn" onClick={() => { setTeacher(''); setView('folders') }}>← All folders</button></span>}
      </div>
      {view === 'folders' && (rows === null ? <div style={{ color: PX.sub }}>Loading…</div> : !folders.length ? <div style={{ color: PX.sub, padding: 8 }}>No teacher folder yet.</div> : (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
          {folders.map(f => (
            <button key={f.teacher} type="button" onClick={() => openFolder(f.teacher)} aria-label={`Open ${f.teacher}'s folder, ${f.total} questions`}
              style={{ textAlign: 'left', cursor: 'pointer', background: '#fff', border: `1.5px solid ${PX.line}`, borderTop: `4px solid ${PX.gold}`, borderRadius: '4px 14px 14px 14px', padding: 14, display: 'grid', gap: 8, boxShadow: '0 6px 16px -12px rgba(11,28,54,.5)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Avatar name={f.teacher} photoName={photoOf(f.teacher)} size={56} />
                <span style={{ minWidth: 0 }}>
                  <b style={{ display: 'block', color: PX.navy, fontSize: 15.5, lineHeight: 1.25 }}>{f.teacher}</b>
                  <span style={{ fontSize: 12.5, color: PX.sub }}>{f.total} question{f.total === 1 ? '' : 's'}{f.last ? ` · last ${f.last}` : ''}</span>
                </span>
              </span>
              <span style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {Object.entries(f.subjects).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([s, n]) => <span key={s} style={{ fontSize: 11.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, background: '#f1ede3', color: PX.navy }}>{s} {n}</span>)}
              </span>
              <span style={{ fontSize: 11.5, color: PX.sub }}>{Object.entries(f.sources).map(([s, n]) => `${s} ${n}`).join(' · ')}{f.dups ? ` · ${f.dups} duplicate` : ''}{f.noAns ? ` · ${f.noAns} no answer` : ''}</span>
            </button>))}
        </div>))}
      {view === 'list' && <>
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
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={compact} onChange={e => setCompact(e.target.checked)} />Collapsed rows</label>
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
          <style>{MATH_CSS + `.ib-q{border-radius:10px;padding:8px 6px;transition:background .15s}.ib-q:hover{background:#f6f9fe}.ib-q .no{display:inline-flex;align-items:center;justify-content:center;min-width:38px;margin-right:8px;padding:2px 8px;border-radius:7px;background:#e6edf9;color:#10305f;font-size:12px;font-weight:800}.ib-q img.fig{max-width:100%;max-height:220px;border-radius:8px;border:1px solid #e2e7f0;margin:6px 0}.ib-q .pass{margin:6px 0;padding:8px 10px;border-left:3px solid #b8923a;background:#faf6ea;border-radius:0 8px 8px 0;font-size:13px;line-height:1.55}`}</style>
          {shown.slice(0, lim).map((r, i) => {
            const isOpen = !compact || openIds.has(r.key), no = i + 1, fig = r.image_data || ''
            return (
              <div key={r.key} className="ib-q" style={{ borderTop: i ? `1px solid ${PX.line}` : 'none', background: picked.has(r.key) ? PX.goldBg : undefined }}>
                <div style={{ display: 'flex', gap: 8, alignItems: isMobile ? 'center' : 'flex-start', flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
                  <input type="checkbox" checked={picked.has(r.key)} onChange={() => toggle(r.key)} aria-label={`Select question ${no}`} style={{ marginTop: 6 }} />
                  <button type="button" aria-expanded={isOpen} onClick={() => setOpenIds(o => { const n = new Set(o); if (n.has(r.key)) n.delete(r.key); else n.add(r.key); return n })}
                    style={{ all: 'unset', cursor: 'pointer', flex: isMobile ? '1 1 calc(100% - 36px)' : 1, fontSize: isMobile ? 14.5 : 13.5, lineHeight: 1.45 }}>
                    <b className="no">Q{no}</b>{r.passage ? <span title="Has a reading passage">📖 </span> : null}{fig ? <span title="Has a figure">🖼 </span> : null}
                    <span dangerouslySetInnerHTML={{ __html: mathToHtml(r.question) }} />
                  </button>
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    <span title={r.uploaded_by ? `Set by ${r.uploaded_by}` : ''} style={{ fontSize: 11, color: PX.sub, whiteSpace: 'nowrap' }}>{r.uploaded_by || ''}</span>
                    <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 99, whiteSpace: 'nowrap', background: '#f1f3f7', color: PX.navy }}>{r.subject}</span>
                    <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 99, whiteSpace: 'nowrap', background: r.live ? '#e6f5ec' : '#fff4dc', color: r.live ? '#0f7a4c' : '#8a5a00' }}>{r.source}{r.test_no ? ` · ${r.series === 'mega' ? 'MMT' : r.series === 'pre' ? 'PMT' : 'Set'}-${String(r.test_no).padStart(2, '0')}` : ''}</span>
                    {r.difficulty && <span style={{ fontSize: 11, color: PX.sub }}>{r.difficulty}</span>}
                    {r.pyq_score != null && <span style={{ fontSize: 11, fontWeight: 800, color: r.pyq_score >= 60 ? '#0f7a4c' : r.pyq_score >= 35 ? '#8a5a00' : PX.sub }}>PYQ {r.pyq_score}%</span>}
                    {r.dup ? <span style={{ fontSize: 11, fontWeight: 800, color: '#8a5a00' }}>duplicate ×{r.dup}</span> : null}
                    {!/^[ABCD]$/.test(r.answer || '') && <span style={{ fontSize: 11, fontWeight: 800, color: '#b42318' }}>no answer</span>}
                    <button type="button" className="px-hbtn" style={{ height: 32, minHeight: 32, padding: '0 10px' }} onClick={() => copyQ(r)} aria-label="Copy question" title="Copy this question">⧉</button>
                  </span>
                </div>
                {isOpen && (
                  <div style={{ marginTop: 6, marginLeft: 18, fontSize: 13, lineHeight: 1.55 }}>
                    {r.passage && <div className="pass" dangerouslySetInnerHTML={{ __html: mathToHtml(r.passage) }} />}
                    {fig && <img className="fig" src={fig} alt="Figure" loading="lazy" />}
                    {['A', 'B', 'C', 'D'].map(k => <div key={k} style={{ fontWeight: r.answer === k ? 700 : 400, color: r.answer === k ? PX.ok : undefined }}>({k}) <span dangerouslySetInnerHTML={{ __html: mathToHtml(r['option_' + k.toLowerCase()]) }} />{r.answer === k ? ' ✓' : ''}</div>)}
                    {r.explanation && <div style={{ color: PX.sub }}>Exp: <span dangerouslySetInnerHTML={{ __html: mathToHtml(r.explanation) }} /></div>}
                    <div style={{ color: PX.sub, fontSize: 12 }}>{[r.topic, r.uploaded_by, String(r.created_at || '').slice(0, 10), r.pyq_ref].filter(Boolean).join(' · ')}</div>
                  </div>)}
              </div>)
          })}
          {shown.length > lim && <button type="button" className="px-hbtn" onClick={() => setLim(l => l + 40)}>Show more ({shown.length - lim} left)</button>}
        </div>)}
      </>}
    </PremiumCard>
  )
}
