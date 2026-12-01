// MissionSainikGroups.jsx — "Merit groups": rank the Sainik students by a monthly test of the Exams module (or a saved mock test) and split them into
// Sainik A–E of 30 in merit order. Reads the Sainik roster (Students) and the saved mock results (the same store as Mock marks).
import { useEffect, useMemo, useState } from 'react'
import { useSainikRoster } from './useSainikRoster'
import { PremiumCard, PX } from './premiumUI'
import { Pill } from './MissionSainikUI'
import { loadAll } from './lib/mockTestStore'
import { supabase } from './supabase'
import { filterRoster } from './lib/missionSainikStudents'
import { rankStudents, rankFromExams, scheduledCourses, splitGroups, testsWithResults, groupRange } from './lib/missionSainikGroups'
import { downloadCsv } from './lib/missionSainikExport'
import { printPremium } from './lib/printPremium'
import { SETTING_KEY, COMBINED_KEY, COMBINED_NAMES, groupsToSetting, parseGroups, groupMovements } from './lib/missionSainikRollcall'

const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export default function MissionSainikGroups({ institute, isMobile, setMsg, canSave, putSetting, onGo, today, settings }) {
  const roster = useSainikRoster({ photos: false })
  const [source, setSource] = useState('exam')             // 'exam' = a monthly test of the Exams module · 'mock' = the saved Pre / Mega mock results
  const [stored, setStored] = useState(null)               // { rows, mode, note } or null while loading
  const [exam, setExam] = useState(null)                   // { types, schedules } from the Exams module, or null while loading
  const [typeId, setTypeId] = useState('')
  const [examMarks, setExamMarks] = useState(null)         // marks of the chosen exam type (null while loading)
  const [series, setSeries] = useState('')
  const [testNo, setTestNo] = useState(null)               // null = the latest test, 0 = every test of the series together
  const [course, setCourse] = useState('sainik')        // 'sainik' = Sainik A–E · 'combined' = the Combined course students, ranked and grouped on their own
  const [size, setSize] = useState(30)
  const [keepTies, setKeepTies] = useState(true)
  const [openG, setOpenG] = useState(null)                 // groups opened on a phone: null = only the first one
  useEffect(() => { loadAll().then(setStored).catch(e => { setStored({ rows: [], mode: 'cloud', note: '' }); setMsg?.('❌ Could not load the mock results: ' + (e.message || e)) }) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Exams module: every exam type that has a schedule for a Sainik class, newest first.
  useEffect(() => {
    let live = true
    ;(async () => {
      const page = async (table, cols, order) => { const out = []; for (let from = 0; ; from += 1000) { let q = supabase.from(table).select(cols).range(from, from + 999); if (order) q = q.order(order, { ascending: false }); const { data, error } = await q; if (error) throw error; out.push(...data); if (data.length < 1000) break } return out }
      try {
        const [types, schedules] = await Promise.all([page('exam_types', '*'), page('exam_schedule', 'id,exam_type_id,subject,total_marks,course,exam_date')])
        if (live) setExam({ types, schedules })
      } catch (e) { if (live) { setExam({ types: [], schedules: [] }); setMsg?.('❌ Could not load the Exams module: ' + (e.message || e)) } }
    })()
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const pool = useMemo(() => filterRoster(roster || [], { view: course }), [roster, course])
  const sainikKeys = useMemo(() => new Set(pool.map(r => r.batchKey)), [pool])
  const examSchedules = useMemo(() => (exam?.schedules || []).filter(r => scheduledCourses([r]).some(k => sainikKeys.has(k))), [exam, sainikKeys])
  const examTypes = useMemo(() => {
    const has = new Set(examSchedules.map(r => String(r.exam_type_id)))
    // "Latest" = the newest schedule date of the test; a test with no dates falls back to the day it was created.
    const when = t => examSchedules.filter(r => String(r.exam_type_id) === String(t.id)).reduce((m, r) => (r.exam_date && r.exam_date > m ? r.exam_date : m), '') || String(t.created_at || '').slice(0, 10)
    return (exam?.types || []).filter(t => has.has(String(t.id))).sort((a, b) => when(b).localeCompare(when(a)))
  }, [exam, examSchedules])
  const effType = examTypes.some(t => String(t.id) === String(typeId)) ? typeId : (examTypes[0]?.id ?? '')
  useEffect(() => {
    if (source !== 'exam' || effType === '') return undefined
    let live = true
    setExamMarks(null)   // eslint-disable-line react-hooks/set-state-in-effect -- loading flag before the fetch
    ;(async () => {
      const out = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('exam_marks').select('student_id,exam_id,marks_obtained').eq('exam_type_id', effType).range(from, from + 999)
        if (error) { if (live) { setExamMarks([]); setMsg?.('❌ Could not load the marks: ' + error.message) } return }
        out.push(...data); if (data.length < 1000) break
      }
      if (live) setExamMarks(out)
    })()
    return () => { live = false }
  }, [source, effType]) // eslint-disable-line react-hooks/exhaustive-deps
  const examName = examTypes.find(t => String(t.id) === String(effType))?.name || ''
  const seriesList = useMemo(() => [...new Set((stored?.rows || []).map(r => r.series))].sort(), [stored])
  const sel = series || (seriesList.includes('Pre Mock Test 2026') ? 'Pre Mock Test 2026' : seriesList[0] || '')
  const tests = useMemo(() => testsWithResults(stored?.rows || [], sel, pool), [stored, sel, pool])
  const latest = tests.length ? tests[tests.length - 1].no : 0
  const effNo = testNo === 0 ? 0 : testNo && tests.some(t => t.no === testNo) ? testNo : latest
  const ranked = useMemo(() => (source === 'exam'
    ? rankFromExams(pool, examSchedules.filter(r => String(r.exam_type_id) === String(effType)), examMarks || [])
    : rankStudents(pool, stored?.rows || [], { series: sel, testNos: effNo ? [effNo] : [] })), [source, pool, examSchedules, effType, examMarks, stored, sel, effNo])
  const split = useMemo(() => splitGroups(ranked, course === 'combined'
    ? { size: Math.max(1, Number(size) || 30), keepTies, names: COMBINED_NAMES, groups: Math.min(COMBINED_NAMES.length, Math.max(1, Math.ceil(ranked.filter(r => r.pct != null).length / Math.max(1, Number(size) || 30)))) }
    : { size: Math.max(1, Number(size) || 30), keepTies }), [ranked, size, keepTies, course])
  const what = (course === 'combined' ? 'Combined course · ' : '') + (source === 'exam' ? `Exams · ${examName}` : effNo ? `${sel} · Test ${effNo}` : `${sel} · all tests together`)
  // Overall toppers: every Sainik and Combined student ranked together by percentage on the chosen exam (groups stay separate). Exams only.
  const topN = 5
  const overall = useMemo(() => {
    if (source !== 'exam' || !exam || examMarks === null || effType === '') return null
    const everyone = filterRoster(roster || [], { view: 'all' })
    const r = rankFromExams(everyone, (exam.schedules || []).filter(x => String(x.exam_type_id) === String(effType)), examMarks)
    return { top: r.filter(x => x.pct != null && x.rank <= topN), ranked: r.filter(x => x.pct != null).length, combined: r.some(x => x.pct != null && everyone.find(e => String(e.id) === String(x.id))?.group === 'combined') }
  }, [source, exam, examMarks, effType, roster])
  const courseOfId = id => ((roster || []).find(r => String(r.id) === String(id))?.group === 'combined' ? 'Combined' : 'Sainik')
  const topCsv = () => downloadCsv('Mission_Sainik_overall_top5.csv', [['Rank', 'Name', 'GCC no.', 'Course', 'Batch', 'Marks', 'Out of', 'Percent'], ...overall.top.map(s => [s.rank, s.name, s.gcc || '—', courseOfId(s.id), s.batch, s.total, s.max, s.pct])])
  const total = split.groups.reduce((n, g) => n + g.students.length, 0)

  const csv = () => downloadCsv('Mission_Sainik_merit_groups.csv', [['Group', 'Merit rank', 'Name', 'GCC no.', 'Batch', 'Marks', 'Out of', 'Percent'],
    ...split.groups.flatMap(g => g.students.map(s => [g.name, s.rank, s.name, s.gcc || '—', s.batch, s.total, s.max, s.pct])),
    ...split.noResult.map(s => ['No result', '', s.name, s.gcc || '—', s.batch, '', '', ''])])
  const print = () => {
    if (!total) return setMsg?.('No ranked students to print.')
    const tbl = g => `<div style="break-inside:avoid-page;margin:0 0 14px"><div style="display:flex;justify-content:space-between;align-items:baseline;border-bottom:2px solid #132a4f;margin-bottom:4px"><b style="font-size:15px">${esc(g.name)}</b><span style="font-size:11px">${g.students.length} students · ${esc(groupRange(g))}</span></div>
      <table class="t"><colgroup><col style="width:9%"><col style="width:41%"><col style="width:16%"><col style="width:16%"><col style="width:18%"></colgroup>
      <thead><tr><th>Rank</th><th class="l">Student</th><th>GCC no.</th><th>Batch</th><th>Score</th></tr></thead>
      <tbody>${g.students.map(s => `<tr><td>${s.rank}</td><td class="l"><b>${esc(s.name)}</b></td><td>${esc(s.gcc || '—')}</td><td>${esc(s.batch)}</td><td>${s.pct}%</td></tr>`).join('')}</tbody></table></div>`
    printPremium(`<div class="title">Mission Sainik 2027 · Merit groups</div><div class="sub">${esc(what)} · ${total} ranked students${split.noResult.length ? ` · ${split.noResult.length} with no result` : ''}</div>
      ${split.groups.filter(g => g.students.length).map(tbl).join('')}
      ${split.noResult.length ? `<div style="font-size:11px;margin-top:6px"><b>No result in this test:</b> ${split.noResult.map(s => esc(s.name)).join(', ')}</div>` : ''}`,
    { title: 'Mission Sainik merit groups', institute, docLabel: 'Mission Sainik merit groups', official: true })
  }
  const rollKey = course === 'combined' ? COMBINED_KEY : SETTING_KEY
  const savedRoll = useMemo(() => parseGroups(settings?.[rollKey]), [settings, rollKey])
  const [preview, setPreview] = useState(null)             // who would move if the Roll call groups were replaced
  const newerTest = source === 'exam' && !!savedRoll?.basisId && examTypes.findIndex(t => String(t.id) === savedRoll.basisId) > 0
  const commitRoll = async () => {
    if (await putSetting(rollKey, groupsToSetting(split, what, today, source === 'exam' ? String(effType) : ''))) { setPreview(null); setMsg?.(`✅ ${split.groups.filter(g => g.students.length).length} groups saved for the Roll call (${total} students).`); onGo?.('rollcall') }
  }
  const useForRoll = () => {
    if (!total) return setMsg?.('No ranked students to save.')
    if (!savedRoll) return commitRoll()
    const names = new Map((roster || []).map(r => [String(r.id), r.name]))
    setPreview(groupMovements(savedRoll, split, id => names.get(String(id)) || id))
  }
  const field = { padding: isMobile ? '12px 12px' : '9px 11px', borderRadius: 10, border: `1.5px solid ${PX.line}`, fontFamily: 'inherit', fontSize: isMobile ? 16 : 14, background: '#fff', minWidth: 0, width: '100%', boxSizing: 'border-box', textOverflow: 'ellipsis' }
  const isOpen = gi => (!isMobile ? true : openG === null ? gi === 0 : openG.has(gi))
  const toggleG = gi => setOpenG(cur => { const n = new Set(cur === null ? [0] : cur); n.has(gi) ? n.delete(gi) : n.add(gi); return n })
  const label = { display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: PX.sub }

  return (
    <PremiumCard title="Merit groups" subtitle="Rank the Sainik students by a monthly or mock test and split them into Sainik A–E."
      right={<span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{canSave && putSetting && <button className="px-hbtn" onClick={useForRoll} title="Save these groups for the daily Roll call">📌 Use for Roll call</button>}<button className="px-hbtn" onClick={print}>🖨 Print</button><button className="px-hbtn" onClick={csv}>⬇ CSV</button></span>}>
      {newerTest && !preview && <div role="status" style={{ padding: '9px 12px', borderRadius: 10, background: PX.warnBg, color: PX.warn, fontWeight: 700, fontSize: 13.5, marginBottom: 12 }}>🆕 A newer test than the one the Roll call groups were made from ({savedRoll.basis}) is available: {examTypes[0]?.name}. Pick it below and press “📌 Use for Roll call” to preview who would move up or down.</div>}
      {preview && (
        <div style={{ border: `2px solid ${PX.gold}`, borderRadius: 14, background: '#fff', padding: '12px 14px', marginBottom: 14 }}>
          <div style={{ fontWeight: 800, color: PX.navy, marginBottom: 6 }}>Preview: replace the Roll call groups with “{what}”</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
            <Pill tone="ok">{preview.counts.up} move up</Pill><Pill tone="warn">{preview.counts.down} move down</Pill><Pill tone="info">{preview.counts.same} stay</Pill>
            {preview.counts.new > 0 && <Pill tone="info">{preview.counts.new} new</Pill>}{preview.counts.out > 0 && <Pill tone="warn">{preview.counts.out} no result</Pill>}</div>
          {(preview.moves.length > 0 || preview.out.length > 0) && <ul style={{ margin: 0, padding: 0, listStyle: 'none', maxHeight: 280, overflow: 'auto', border: `1px solid ${PX.line}`, borderRadius: 10 }}>
            {preview.moves.map(m => <li key={m.id} style={{ padding: '5px 10px', borderBottom: `1px dashed ${PX.line}`, fontSize: 13.5 }}><b>{m.name}</b> <span style={{ color: m.kind === 'up' ? PX.ok : m.kind === 'down' ? PX.bad : PX.sub, fontWeight: 700 }}>{m.kind === 'up' ? '▲' : m.kind === 'down' ? '▼' : '＋'} {m.from ? `${m.from} → ` : ''}{m.to}</span></li>)}
            {preview.out.map(m => <li key={m.id} style={{ padding: '5px 10px', borderBottom: `1px dashed ${PX.line}`, fontSize: 13.5 }}><b>{m.name}</b> <span style={{ color: PX.warn, fontWeight: 700 }}>✕ leaves {m.from} (no result in this test)</span></li>)}</ul>}
          <p style={{ fontSize: 12.5, color: PX.sub, margin: '8px 0' }}>Replacing also discards any students you added or moved by hand in the Roll call. Rolls already taken keep their old group name.</p>
          <div style={{ display: 'flex', gap: 8 }}><button type="button" className="px-hbtn" style={{ fontWeight: 800 }} onClick={commitRoll}>✔ Replace the groups</button><button type="button" className="px-hbtn" onClick={() => setPreview(null)}>Cancel</button></div>
        </div>)}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit,minmax(170px,1fr))', marginBottom: 12 }}>
        <label style={label}>Students<select style={field} value={course} onChange={e => { setCourse(e.target.value); setPreview(null) }}><option value="sainik">Sainik (A–E)</option><option value="combined">Combined course</option></select></label>
        <label style={label}>Take marks from<select style={field} value={source} onChange={e => setSource(e.target.value)}><option value="exam">Exams module · monthly tests</option><option value="mock">Mock tests (saved results)</option></select></label>
        {source === 'exam'
          ? <label style={label}>Test<select style={field} value={effType} onChange={e => setTypeId(e.target.value)}>{examTypes.map(t => <option key={t.id} value={t.id}>{t.name}{t.id === examTypes[0]?.id ? ' (latest)' : ''}</option>)}</select></label>
          : <>
            <label style={label}>Series<select style={field} value={sel} onChange={e => { setSeries(e.target.value); setTestNo(null) }}>{seriesList.map(x => <option key={x}>{x}</option>)}</select></label>
            <label style={label}>Test<select style={field} value={effNo} onChange={e => setTestNo(Number(e.target.value))}>
              <option value={0}>All tests together</option>{tests.map(t => <option key={t.no} value={t.no}>Test {t.no}{t.no === latest ? ' (latest)' : ''}</option>)}</select></label>
          </>}
        <label style={label}>Students per group<input style={field} type="number" min="1" max="200" value={size} onChange={e => setSize(e.target.value)} /></label>
      </div>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 12, fontSize: 13.5 }}>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={keepTies} onChange={e => setKeepTies(e.target.checked)} />Keep students on the same score in one group</label>
      </div>
      {roster === null || (source === 'exam' ? exam === null || (effType !== '' && examMarks === null) : stored === null) ? <div style={{ padding: 20, color: PX.sub }}>Loading students and results…</div>
        : !pool.length ? <div style={{ padding: 20, color: PX.sub }}>No {course === 'combined' ? 'Combined course' : 'Sainik'} students found in Students.</div>
          : source === 'exam' && !examTypes.length ? <div style={{ padding: 20, color: PX.sub }}>The Exams module has no test with a schedule for {course === 'combined' ? 'the Combined course (Manipuri / English)' : 'the Sainik classes (Achiever, Leader, Champion)'} yet.</div>
          : source === 'mock' && !tests.length ? <div style={{ padding: 20, color: PX.sub }}>No saved mock results for these {pool.length} Sainik students in “{sel || 'any series'}” yet. Enter them under Mock marks (or upload the result sheet in the Pre / Mega analyzer), then come back.</div> : (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <Pill tone="info">{what}</Pill><Pill tone="ok">{total} ranked</Pill>{split.noResult.length > 0 && <Pill tone="warn">{split.noResult.length} with no result</Pill>}
              </div>
              {overall && (
                <div style={{ border: `2px solid ${PX.gold}`, borderRadius: 14, background: PX.goldBg, padding: '12px 14px', marginBottom: 14 }}>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
                    <b style={{ color: PX.navy, fontSize: 15 }}>🏆 Overall top {topN} · Sainik + Combined together</b><span style={{ flex: 1 }} />
                    {overall.top.length > 0 && <button type="button" className="px-hbtn" onClick={topCsv}>⬇ CSV</button>}</div>
                  <div style={{ fontSize: 12.5, color: PX.sub, marginBottom: 8 }}>{examName} · {overall.ranked} students ranked together by percentage (each course sits its own paper). The groups below stay separate.</div>
                  {!overall.combined && <div style={{ fontSize: 13, color: PX.warn, fontWeight: 700, marginBottom: 8 }}>This test has no Combined course marks, so only Sainik students appear. Pick a test that has both (for example the July or August monthly test).</div>}
                  {!overall.top.length ? <div style={{ color: PX.sub }}>No marks yet for this test.</div> : (
                    <ol style={{ margin: 0, padding: 0, listStyle: 'none', background: '#fff', borderRadius: 10, overflow: 'hidden' }}>
                      {overall.top.map(t => (
                        <li key={t.id} style={{ display: 'grid', gridTemplateColumns: '34px minmax(0,1fr) auto', gap: 8, alignItems: 'center', padding: '8px 12px', borderBottom: `1px dashed ${PX.line}`, fontSize: 14 }}>
                          <b style={{ color: PX.navy }}>{t.rank}</b>
                          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{t.name}</b><small style={{ display: 'block', color: PX.sub }}>{t.gcc || '—'} · {t.batch} · <b style={{ color: courseOfId(t.id) === 'Combined' ? '#7f5bb5' : PX.navy }}>{courseOfId(t.id)}</b> · {t.total}/{t.max}</small></span>
                          <b>{t.pct}%</b></li>))}
                    </ol>)}
                </div>)}
              {isMobile && <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                <button type="button" className="px-hbtn" onClick={() => setOpenG(new Set(split.groups.map((_, i) => i)))}>Open all groups</button>
                <button type="button" className="px-hbtn" onClick={() => setOpenG(new Set())}>Close all</button>
              </div>}
              <div style={{ display: 'grid', gap: 12, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit,minmax(300px,1fr))' }}>
                {split.groups.map((g, gi) => (
                  <div key={g.name} style={{ border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden', alignSelf: 'start' }}>
                    <button type="button" onClick={() => isMobile && toggleG(gi)} aria-expanded={isOpen(gi)} disabled={!isMobile}
                      style={{ width: '100%', minHeight: 48, padding: '10px 14px', background: PX.navy, color: '#fff', border: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, textAlign: 'left', fontFamily: 'inherit', cursor: isMobile ? 'pointer' : 'default' }}>
                      <b style={{ fontSize: 15 }}>{g.name}</b>
                      <span style={{ fontSize: 12, opacity: 0.92, display: 'flex', alignItems: 'center', gap: 8 }}>{g.students.length} students{g.students.length ? ` · ${groupRange(g)}` : ''}{isMobile && <span aria-hidden="true" style={{ transform: isOpen(gi) ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }}>▾</span>}</span>
                    </button>
                    {isOpen(gi) && (
                      <ol style={{ margin: 0, padding: '4px 0', listStyle: 'none' }}>
                        {g.students.map(s => (
                          <li key={s.id} style={{ display: 'grid', gridTemplateColumns: '34px minmax(0,1fr) auto', gap: 8, alignItems: 'center', padding: '7px 14px', fontSize: 13.5, borderBottom: `1px dashed ${PX.line}` }}>
                            <span style={{ color: PX.sub, fontWeight: 700 }}>{s.rank}</span>
                            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{s.name}</b><small style={{ display: 'block', color: PX.sub }}>{s.gcc || '—'} · {s.batch}</small></span>
                            <b>{s.pct}%</b>
                          </li>))}
                        {!g.students.length && <li style={{ padding: '10px 14px', color: PX.sub, fontSize: 13 }}>No students in this group.</li>}
                      </ol>)}
                  </div>))}
              </div>
              {split.noResult.length > 0 && <p style={{ fontSize: 13, color: PX.sub, marginTop: 12 }}><b>No result in this test</b> (not placed in a group): {split.noResult.map(s => s.name).join(', ')}.</p>}
            </>)}
    </PremiumCard>
  )
}
