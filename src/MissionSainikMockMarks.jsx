// MissionSainikMockMarks.jsx — the marks of every student in a Pre Mock or Mega Mock test, exactly as they were checked in the OMR tab.
// Read-only: marks are made only by scanning the OMR sheets (Build papers → OMR sheets); a student with no checked sheet shows as Absent.
import { useEffect, useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { Avatar, Pill } from './MissionSainikUI'
import { useSainikRoster, toSainikClasses, CLASS_LABELS } from './useSainikRoster'
import { loadAll } from './lib/mockTestStore'
import { filterRoster, rosterCounts } from './lib/missionSainikStudents'
import { readSel, writeSel, handOff } from './lib/omrSync'
import { EXAM_KINDS, examSections, withOnlyOmr, keyOf } from './lib/missionSainikExam'
import { marksExcel, marksWord } from './lib/mockMarksExport'
import MissionSainikResultClasses from './MissionSainikResultClasses'
import { isResultClass, studentKey } from './lib/resultClasses'

const fmtDay = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '')

export default function MissionSainikMockMarks({ setMsg, isMobile, today = '', onGo = null, isAdmin = false, currentUser = null }) {
  const sel0 = useMemo(() => readSel(), [])
  const k0 = sel0 && EXAM_KINDS[sel0.kind] ? sel0.kind : 'pre'
  const roster = useSainikRoster({ photos: false, resultClasses: true })
  const [kind, setKind] = useState(k0)
  const tests = useMemo(() => EXAM_KINDS[kind].tests(), [kind])
  const [testNo, setTestNo] = useState(() => (sel0 && EXAM_KINDS[k0].tests().some(t => t.no === sel0.testNo) ? sel0.testNo : (EXAM_KINDS[k0].tests().filter(t => t.date <= today).pop() || EXAM_KINDS[k0].tests()[0]).no))
  const test = tests.find(t => t.no === Number(testNo)) || tests[0]
  const sections = useMemo(() => examSections(kind), [kind])
  useEffect(() => { writeSel(kind, test.no) }, [kind, test.no])
  const [batchKey, setBatchKey] = useState('')
  const [stored, setStored] = useState({ rows: [], mode: 'cloud', note: '' })
  const [series, setSeries] = useState(EXAM_KINDS[k0].series)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => { loadAll().then(r => toSainikClasses(withOnlyOmr(r))).then(setStored).catch(e => setMsg?.('❌ Could not load saved marks: ' + (e.message || e))).finally(() => setLoaded(true)) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // results are given out in Achiever, Champion and Leader only
  // a student in another class today (e.g. Combined) is grouped in their PREVIOUS class: the latest of the three they were saved in
  const resultRoster = useMemo(() => (roster || []).map(s => {
    if (isResultClass(s.batchKey)) return s
    const k = stored.previous?.get(studentKey(s.gcc, s.name))
    return k ? { ...s, batch: CLASS_LABELS[k] || k, batchKey: k, batchNow: s.batchNow || s.batch, classFrom: 'previous' } : null
  }).filter(Boolean), [roster, stored])
  const counts = useMemo(() => rosterCounts(resultRoster, 'all'), [resultRoster])
  const batch = counts.batches.find(b => b.key === batchKey)
  const students = useMemo(() => filterRoster(resultRoster, { batchKey }), [resultRoster, batchKey])
  const seriesOptions = useMemo(() => [...new Set([EXAM_KINDS[kind].series, ...stored.rows.map(r => r.series).filter(n => (kind === 'mega') === /mega/i.test(n || ''))])], [stored, kind])
  const switchKind = k => { setKind(k); setSeries(EXAM_KINDS[k].series); const t = EXAM_KINDS[k].tests(); setTestNo((t.filter(x => x.date <= today).pop() || t[0]).no) }

  // the OMR-checked rows of this (series, test) by student, whichever class they were saved under (a student may have moved since)
  const byStudent = useMemo(() => new Map(stored.rows.filter(r => r.series === series && Number(r.test_no) === test.no).map(r => [keyOf(r), r])), [stored, series, test.no])
  const rowOf = s => byStudent.get(keyOf({ gcc_no: s.gcc, student_name: s.name }))
  const appeared = students.filter(s => rowOf(s)).length
  // rank among the students of this class who sat the test (equal totals share a place)
  const totals = students.map(rowOf).filter(Boolean).map(r => Number(r.total))
  const rankOf = r => totals.filter(t => t > Number(r.total)).length + 1
  const maxTotal = sections.reduce((a, x) => a + x.max, 0)
  const toOmr = () => { handOff('omr', kind, test.no); onGo?.('omr') }
  const chip = on => ({ padding: '7px 14px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' })
  const lab = { fontSize: 12, fontWeight: 700, color: PX.sub, display: 'block' }
  // ⬇ every student's marks with details, as an Excel sheet or a Word file — this class, or all classes
  const [xBusy, setXBusy] = useState('')
  const exportMarks = async (fmt, all) => {
    const rows = stored.rows.filter(r => r.series === series && Number(r.test_no) === test.no)
    const list = all ? resultRoster : students
    if (!rows.length) return setMsg?.(`No saved marks for ${test.id} yet.`)
    setXBusy(fmt + (all ? ':all' : ''))
    try {
      const opt = { phones: isAdmin, title: test.id, date: fmtDay(test.date), series, scope: all ? 'All classes' : (batch?.label || ''), students: list, rows, sections }
      await (fmt === 'word' ? marksWord(opt) : marksExcel(opt))
      setMsg?.(`✅ ${fmt === 'word' ? 'Word file' : 'Excel sheet'} downloaded · ${opt.scope}`)
    } catch (e) { setMsg?.('❌ Could not make the file: ' + (e.message || e)) }
    setXBusy('')
  }
  const xBtn = (fmt, all, label) => <button type="button" className={fmt === 'excel' ? 'px-btn gold' : 'px-btn ghost'} disabled={!!xBusy || !loaded || (!all && !batchKey)} onClick={() => exportMarks(fmt, all)}>{xBusy === fmt + (all ? ':all' : '') ? '⏳ Making…' : label}</button>

  return (<>
    <MissionSainikResultClasses isAdmin={isAdmin} setMsg={setMsg} isMobile={isMobile} who={currentUser?.name || ''} />
    <PremiumCard title="Mock test marks" subtitle="Marks of every student in a Pre Mock or Mega Mock test, as checked in the OMR tab. A student whose sheet was not checked shows as Absent."
      right={onGo && <button type="button" className="px-btn gold" onClick={toOmr} title="Scan the answer sheets of this test and save the marks here">⭕ Scan in OMR</button>}>
      {stored.mode === 'local' && <div role="note" style={{ padding: '9px 12px', borderRadius: 12, background: PX.warnBg, color: PX.warn, fontSize: 13, marginBottom: 12 }}>{stored.note || 'The results table is not created in Supabase yet, so marks are kept in this browser only.'}</div>}
      {(stored.outside?.length > 0 || (roster || []).length > resultRoster.length) && <div role="note" style={{ padding: '9px 12px', borderRadius: 12, background: PX.warnBg, color: PX.warn, fontSize: 13, marginBottom: 12 }}>
        Results show Achiever, Champion and Leader only. {(roster || []).length - resultRoster.length} student{(roster || []).length - resultRoster.length === 1 ? ' is' : 's are'} in another class (e.g. Combined) and {stored.outside?.length || 0} with saved marks {stored.outside?.length === 1 ? 'is' : 'are'} left out — place them with <b>🔀 Combined students</b> in the card above.</div>}
      <div data-ti-skip role="tablist" aria-label="Test series" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {Object.entries(EXAM_KINDS).map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={kind === k} style={chip(kind === k)} onClick={() => switchKind(k)}>{v.label}</button>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.4fr 1.6fr 1.4fr', gap: 10, marginBottom: 12 }}>
        <label style={lab}>Test<select className="px-input" value={test.no} onChange={e => setTestNo(Number(e.target.value))}>{tests.map(t => <option key={t.no} value={t.no}>{t.id} · {fmtDay(t.date)}</option>)}</select></label>
        <label style={lab}>Series<select className="px-input" value={series} onChange={e => setSeries(e.target.value)}>{seriesOptions.map(n => <option key={n}>{n}</option>)}</select></label>
        <label style={lab}>Batch<select className="px-input" value={batchKey} onChange={e => setBatchKey(e.target.value)}><option value="">Choose a batch…</option>{counts.batches.map(b => <option key={b.key} value={b.key}>{b.label} · {b.n}</option>)}</select></label>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12, padding: '10px 12px', borderRadius: 14, background: '#f6f8fc', border: `1px solid ${PX.line}` }}>
        <b style={{ fontSize: 12.5, color: PX.navy }}>⬇ Export marks with details</b>
        {batchKey && <>{xBtn('excel', false, `📊 Excel · ${batch?.label || 'this class'}`)}{xBtn('word', false, `📝 Word · ${batch?.label || 'this class'}`)}</>}
        {xBtn('excel', true, '📊 Excel · all classes')}{xBtn('word', true, '📝 Word · all classes')}
        <span style={{ fontSize: 11.5, color: PX.sub }}>Rank, class rank, GCC, phone, class, every subject, total, %, grade, best and weakest subject, present / absent</span>
      </div>
      {!batchKey ? <div style={{ padding: 18, color: PX.sub }}>{roster === null || !loaded ? 'Loading…' : 'Choose a batch to see its students.'}</div> : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <Pill tone="ok" dot={false}>{appeared} checked</Pill><Pill tone="warn" dot={false}>{students.length - appeared} absent / not scanned</Pill>
            <span style={{ fontSize: 12.5, color: PX.sub, alignSelf: 'center' }}>Out of {maxTotal} · {sections.map(x => `${x.subject} ${x.max}`).join(' · ')}</span>
          </div>
          {appeared === 0 && <div role="status" style={{ padding: '10px 12px', borderRadius: 12, background: PX.warnBg, color: PX.warn, fontSize: 13.5, marginBottom: 10 }}>No OMR sheet of this batch has been checked for {test.id} yet. Use “Scan in OMR”, check the sheets and save the marks.</div>}
          {isMobile ? (
            <div style={{ display: 'grid', gap: 10 }}>
              {students.map(s => {
                const r = rowOf(s)
                return (
                  <div key={s.id} style={{ border: `1px solid ${r ? PX.line : '#f1d9a8'}`, borderRadius: 18, padding: 12, background: r ? '#fff' : '#fffaf0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: r ? 10 : 0 }}>
                      <Avatar name={s.name} size={44} staff={false} />
                      <div style={{ flex: 1, minWidth: 0 }}><b style={{ display: 'block', fontSize: 15, color: PX.ink }}>{s.name}</b><small style={{ color: PX.sub }}>{s.gcc ? 'GCC ' + s.gcc : ''}{r ? ` · total ${r.total}/${maxTotal}` : ''}</small></div>
                      {!r && <Pill tone="warn" dot={false}>Absent</Pill>}
                    </div>
                    {r && <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>{sections.map(x => <div key={x.subject} style={{ fontSize: 11.5, fontWeight: 800, color: PX.sub }}>{x.subject} <span style={{ fontWeight: 600 }}>/{x.max}</span><div style={{ fontSize: 16, color: PX.ink }}>{r.marks?.[x.subject] ?? '—'}</div></div>)}</div>}
                  </div>)
              })}
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="px-table" style={{ width: '100%', minWidth: 760 }}>
                <thead><tr><th>Student</th>{sections.map(x => <th key={x.subject}>{x.subject}<br /><small>/{x.max}</small></th>)}<th>Total</th><th>Rank</th></tr></thead>
                <tbody>
                  {students.map(s => {
                    const r = rowOf(s)
                    return (
                      <tr key={s.id} style={r ? undefined : { opacity: .55 }}>
                        <td><span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Avatar name={s.name} size={30} staff={false} /><span><b>{s.name}</b><br /><small style={{ color: PX.sub }}>{s.gcc ? 'GCC ' + s.gcc : ''}{s.batchNow ? ` · now in ${s.batchNow}${s.classFrom === 'previous' ? ' (previous class used)' : ''}` : ''}</small></span></span></td>
                        {r ? sections.map(x => <td key={x.subject}>{r.marks?.[x.subject] ?? '—'}</td>) : <td colSpan={sections.length} style={{ color: PX.warn, fontWeight: 700 }}>Absent (no checked OMR sheet)</td>}
                        <td><b>{r ? r.total : '—'}</b></td><td>{r ? rankOf(r) : '—'}</td>
                      </tr>)
                  })}
                </tbody>
              </table>
            </div>)}
          <div style={{ marginTop: 10, fontSize: 12.5, color: PX.sub }}>These marks cannot be typed here. To add or correct them, scan or re-check the sheets in the OMR tab and save again.</div>
        </>)}
    </PremiumCard>
  </>)
}
