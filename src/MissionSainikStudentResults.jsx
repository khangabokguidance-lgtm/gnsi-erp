// MissionSainikStudentResults.jsx — one student's whole Mock Test record: every Pre Mock and Mega Mock result, rank, subject strengths, trend and the
// tests missed. Reads the saved mock results (the same store as Mock marks and the OMR tab).
import { useEffect, useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { useSainikRoster, toSainikClasses, withPhotoLinks } from './useSainikRoster'
import { useRollAttendance } from './useRollAttendance'
import { LOW_ATTENDANCE } from './lib/missionSainikRollcall'
import { loadAll } from './lib/mockTestStore'
import { withOnlyOmr } from './lib/missionSainikExam'
import { filterRoster } from './lib/missionSainikStudents'
import { studentSheet, studentSheetCsv, studentMessage } from './lib/missionSainikStudentResults'
import { downloadCsv } from './lib/missionSainikExport'
import { feedbackFormsHtml } from './lib/feedbackForm'
import { preSeries, reportCards, reportCardsHtml } from './lib/reportCard'
import { FONT_LINKS, PRINT_NOW, DESIGN_CREDIT, logoSrc } from './lib/printPremium'
import { fullInstitute, OFFICE_PHONES } from './lib/printHead'
import { getInstitute } from './systemSettings'
import { denyPrint } from './lib/printGuard'
import ReportContacts from './ReportContacts'
import { parseContacts, resolveContacts } from './lib/reportContacts'
import { SUBJECTS } from './missionSainikData'
import { supabase } from './supabase'
import QRCode from 'qrcode'

const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const tone = p => (p == null ? PX.sub : p < 40 ? '#b42318' : p >= 70 ? '#0f7a4c' : '#8a5a00')

// Used by Mission Sainik (reads the saved mock results) and by Mission Foundation (passes its own students and results).
export default function MissionSainikStudentResults({ institute, isMobile, setMsg, onGo, students = null, results = null, unmarked = [], noun = 'Mock Test', kindName = t => (t.kind === 'mega' ? 'Mega' : 'Pre'), marksTab = 'mockmarks', marksLabel = 'Mock marks', programme = 'Mission Sainik 2027', cardOpts = { test: 'PMT', seriesName: 'Pre Mock Test (PMT) series', noNegative: true }, contactKey = 'report_contacts', subjects = SUBJECTS.map(x => x.label) }) {
  const own = useSainikRoster({ photos: false, resultClasses: true }), roster = students || own
  const att = useRollAttendance()
  const [stored0, setStored] = useState(null), [q, setQ] = useState(''), [pick, setPick] = useState('')
  const stored = useMemo(() => (results ? { rows: results } : stored0), [results, stored0])
  useEffect(() => { if (results) return; loadAll().then(r => toSainikClasses(withOnlyOmr(r))).then(setStored).catch(e => { setStored({ rows: [] }); setMsg?.('❌ Could not load the saved marks: ' + (e.message || e)) }) }, [results]) // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => filterRoster(roster || [], { q }).slice(0, 60), [roster, q])
  const st = (roster || []).find(s => String(s.id) === String(pick))
  const sheet = useMemo(() => (st && stored ? studentSheet(stored.rows, st) : null), [st, stored])
  const name = institute?.name || ''
  const [cardBatch, setCardBatch] = useState(''), [cardSeries, setCardSeries] = useState(''), [cardTest, setCardTest] = useState('')
  const [staff, setStaff] = useState([]), [chosen, setChosen] = useState({ main: '', subjects: {}, phones: {} })
  useEffect(() => {
    let live = true
    supabase.from('staff_profiles').select('id, name, phone, status').order('name').then(({ data }) => { if (live) setStaff((data || []).filter(x => x.name && !/inactive|left|resigned/i.test(x.status || ''))) })
    supabase.from('mission_sainik_settings').select('value').eq('key', contactKey).maybeSingle().then(({ data }) => { if (live && data) setChosen(parseContacts(data.value)) })
    return () => { live = false }
  }, [contactKey])
  const saveContacts = async next => {
    setChosen(next)
    const { error } = await supabase.from('mission_sainik_settings').upsert({ key: contactKey, value: JSON.stringify(next), updated_at: new Date().toISOString() }, { onConflict: 'key' })
    if (error) setMsg?.('❌ Not saved for others (only an admin can save this): ' + error.message + '. It still prints from this screen.')
  }
  const seriesList = useMemo(() => preSeries(stored?.rows), [stored])
  const series = seriesList.includes(cardSeries) ? cardSeries : seriesList[0]
  // the tests of the chosen series that have saved marks; '' = all of them on one card
  const testList = useMemo(() => [...new Map((stored?.rows || []).filter(r => r.series === series).map(r => [String(Number(r.test_no)), { no: String(Number(r.test_no)), order: Number(r.order ?? r.test_no), name: r.test_name || `Test ${r.test_no}` }])).values()].sort((a, b) => a.order - b.order), [stored, series])
  const one = testList.find(t => t.no === cardTest)
  const batches = useMemo(() => [...new Set((roster || []).map(r => r.batch).filter(Boolean))].sort(), [roster])
  // the paper form that goes home with the report card; blank when no students are given
  const printForms = async students => {
    if (denyPrint()) return
    const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print')
    w.document.write('<p style="font-family:sans-serif">Preparing feedback forms…</p>')
    const qr = await QRCode.toDataURL(`${window.location.origin}/?portal=1`, { margin: 0, width: 220 }).catch(() => '')
    const list = [...await withPhotoLinks(students)].sort((a, b) => String(a.batch || '').localeCompare(String(b.batch || '')) || String(a.name || '').localeCompare(String(b.name || '')))
    w.document.open()
    w.document.write(feedbackFormsHtml(list, { institute: fullInstitute(getInstitute({ phone: OFFICE_PHONES }), institute), programme, logo: logoSrc(institute), qr, fonts: FONT_LINKS, printNow: PRINT_NOW })); w.document.close()
  }
  const printCards = async students => {
    if (!stored || !series) return setMsg?.(`❌ No ${cardOpts.test} marks are saved yet`)
    if (denyPrint()) return
    const cards = reportCards(one ? stored.rows.filter(r => String(Number(r.test_no)) === one.no) : stored.rows, students, series, roster)
    if (!cards.length) return setMsg?.(`❌ No ${cardOpts.test} marks are saved for these students`)
    const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print')   // opened before the photo links are fetched, or the browser blocks it
    w.document.write('<p style="font-family:sans-serif">Preparing report cards…</p>')
    const withPhotos = await withPhotoLinks(cards.map(c => c.student))
    cards.forEach((c, i) => { c.student = withPhotos[i] })
    const noPhoto = cards.filter(c => !c.student.photo).length
    if (noPhoto) setMsg?.(`✅ ${cards.length} report card${cards.length === 1 ? '' : 's'} ready · ${noPhoto} without a saved photo`)
    const feedbackQr = await QRCode.toDataURL(`${window.location.origin}/?portal=1`, { margin: 0, width: 220 }).catch(() => '')
    w.document.open()
    w.document.write(reportCardsHtml(cards, { institute: fullInstitute(getInstitute({ phone: OFFICE_PHONES }), institute), programme, logo: logoSrc(institute), credit: DESIGN_CREDIT, fonts: FONT_LINKS, printNow: PRINT_NOW, ...cardOpts, ...(one ? { seriesName: one.name } : {}), feedbackQr, contacts: resolveContacts(chosen, staff) })); w.document.close()
  }
  const copy = async () => { try { await navigator.clipboard.writeText(studentMessage(st, sheet, name, noun)); setMsg?.('✅ Message copied — paste it into WhatsApp') } catch { setMsg?.('❌ The browser blocked copying') } }
  const print = () => {
    const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print')
    const s = sheet.summary
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(st.name)} — ${noun} record</title><style>@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12px}h1{margin:0;font-size:18px;color:#132a4f}h2{margin:14px 0 6px;font-size:13px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:4px 6px;text-align:left}th{background:#eef1f6}.r{text-align:right}</style></head><body>
<h1>${esc(name)}</h1><div>${noun} record · <b>${esc(st.name)}</b> · GCC ${esc(st.gcc)} · ${esc(st.batch)}</div>
<h2>Summary</h2><div>Appeared in ${s.sat} test${s.sat === 1 ? '' : 's'}${s.absent ? `, absent in ${s.absent}` : ''}${s.avg != null ? ` · average ${s.avg}%` : ''}${s.trend != null ? ` · trend ${s.trend > 0 ? '+' : ''}${s.trend} points` : ''}</div>
<h2>Tests</h2><table><tr><th>Test</th><th class="r">Marks</th><th class="r">%</th><th class="r">Rank</th></tr>${sheet.tests.map(t => `<tr><td>${esc(t.series)} · ${esc(t.name)}</td><td class="r">${t.absent ? 'Absent' : `${t.total}/${t.max}`}</td><td class="r">${t.absent ? '—' : t.pct}</td><td class="r">${t.absent ? '—' : `${t.rank} of ${t.of}`}</td></tr>`).join('')}</table>
<h2>Subjects (all tests together)</h2><table><tr><th>Subject</th><th class="r">Marks</th><th class="r">%</th></tr>${s.subjects.map(x => `<tr><td>${esc(x.label)}</td><td class="r">${x.got}/${x.max}</td><td class="r">${x.pct}</td></tr>`).join('')}</table>
<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`); w.document.close()
  }
  const chip = on => ({ padding: '6px 12px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' })
  const s = sheet?.summary, pts = sheet ? sheet.tests.filter(t => !t.absent) : []
  const W = 520, H = 130, pad = 26, xy = (t, i) => [pad + (pts.length > 1 ? (i / (pts.length - 1)) * (W - 2 * pad) : (W - 2 * pad) / 2), H - pad - (t.pct / 100) * (H - 2 * pad)]
  return (
    <>
      <PremiumCard title="Report cards for parents" subtitle={`Every ${cardOpts.test}, or one chosen test, of a student on one A4 page, with space for the parent’s signature`}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <select className="px-input" style={{ width: isMobile ? '100%' : 220 }} value={cardBatch} onChange={e => setCardBatch(e.target.value)} aria-label="Batch for report cards">
            <option value="">All batches</option>
            {batches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
          {seriesList.length > 1 && <select className="px-input" style={{ width: isMobile ? '100%' : 220 }} value={series} onChange={e => { setCardSeries(e.target.value); setCardTest('') }} aria-label="Test series">{seriesList.map(x => <option key={x} value={x}>{x}</option>)}</select>}
          <select className="px-input" style={{ width: isMobile ? '100%' : 180 }} value={one ? one.no : ''} onChange={e => setCardTest(e.target.value)} aria-label="Test for report cards">
            <option value="">All tests</option>
            {testList.map(t => <option key={t.no} value={t.no}>{t.name} only</option>)}
          </select>
          <button type="button" className="px-btn gold" disabled={!roster || !stored} onClick={() => printCards((roster || []).filter(r => !cardBatch || r.batch === cardBatch))}>{!roster || !stored ? 'Loading…' : '🖨 Print report cards'}</button>
          <button type="button" className="px-btn ghost" disabled={!roster} onClick={() => { const list = (roster || []).filter(r => !cardBatch || r.batch === cardBatch); if (list.length) printForms(list); else setMsg?.('❌ No students to print') }}>📝 Print feedback forms</button>
          <button type="button" className="px-hbtn" onClick={() => printForms([])}>Blank form</button>
          <span style={{ color: PX.sub, fontSize: 12.5 }}>One student only: choose them below, then “Report card”.</span>
        </div>
        {unmarked.length > 0 && <div role="status" style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: '#fff4d6', color: '#8a5a00', fontSize: 13, fontWeight: 700 }}>⚠️ Not on the report cards, because no marks are saved: {unmarked.join(', ')}. {onGo && <button type="button" className="px-hbtn" onClick={() => onGo(marksTab)}>Open {marksLabel}</button>}</div>}
        <ReportContacts subjects={subjects} staff={staff} chosen={chosen} onChange={saveContacts} isMobile={isMobile} />
      </PremiumCard>
      <PremiumCard title="Student results" subtitle="One student’s complete record — every test, rank, subjects and progress">
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          <input className="px-input" style={{ width: isMobile ? '100%' : 260 }} type="search" placeholder="🔍 Name, GCC or batch…" value={q} onChange={e => setQ(e.target.value)} aria-label="Find a student" />
          <select className="px-input" style={{ width: isMobile ? '100%' : 320 }} value={pick} onChange={e => setPick(e.target.value)} aria-label="Student">
            <option value="">{roster === null ? 'Loading students…' : `Choose a student (${list.length}${list.length === 60 ? '+' : ''})`}</option>
            {list.map(r => <option key={r.id} value={r.id}>{r.name} · {r.gcc || 'no GCC'} · {r.batch}</option>)}
          </select>
        </div>
        {!st ? <div style={{ color: PX.sub, fontSize: 13 }}>Choose a student to see the record.</div> : !sheet ? <div style={{ color: PX.sub }}>Loading marks…</div> : !sheet.tests.length ? <div style={{ color: PX.sub, fontSize: 13 }}>No {noun} marks are saved for {st.name} yet. Enter them in {marksLabel} or save them from the OMR tab.{onGo && <> <button type="button" className="px-hbtn" onClick={() => onGo(marksTab)}>Open {marksLabel}</button></>}</div> : (<>
          {!students && att && att[String(st.id)] && att[String(st.id)].days > 0 && (() => { const a = att[String(st.id)], low = a.pct != null && a.pct < LOW_ATTENDANCE
            return <div style={{ padding: '8px 12px', borderRadius: 10, marginBottom: 10, fontSize: 13.5, fontWeight: 700, background: low ? '#fdecea' : '#f2faf5', color: low ? '#b42318' : '#12492f' }}>📋 Roll-call attendance this year: {a.pct == null ? '—' : a.pct + '%'} · present {a.present}, absent {a.absent}{a.late ? `, late ${a.late}` : ''}{a.leave ? `, leave ${a.leave}` : ''}{a.streak >= 3 ? ` · ${a.streak} days absent in a row` : ''}{low ? ' — below the ' + LOW_ATTENDANCE + '% limit' : ''}</div> })()}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(5, 1fr)', gap: 10, marginBottom: 12 }}>
            {[['Tests appeared', s.sat, s.absent ? `${s.absent} absent` : 'no test missed', s.absent > 0], ['Average', s.avg != null ? s.avg + '%' : '—', 'across tests', false], ['Best test', s.best ? s.best.pct + '%' : '—', s.best ? s.best.name : '', false],
              ['Progress', s.trend != null ? (s.trend > 0 ? '+' : '') + s.trend : '—', 'points, early → late', s.trend != null && s.trend < 0], ['Needs practice', s.weakest ? s.weakest.label : '—', s.weakest ? s.weakest.pct + '%' : '', !!s.weakest && s.weakest.pct < 40]].map(([l, v, sub, bad]) =>
              <div key={l} style={{ padding: 10, borderRadius: 12, background: bad ? '#fdecea' : '#f7f9fc', border: `1px solid ${PX.line}` }}><div style={{ fontSize: 11, fontWeight: 800, color: PX.sub, textTransform: 'uppercase' }}>{l}</div><div style={{ fontSize: 18, fontWeight: 900, color: bad ? '#b42318' : PX.navy }}>{v}</div><div style={{ fontSize: 11.5, color: PX.sub }}>{sub}</div></div>)}
          </div>
          <div style={{ overflowX: 'auto', border: `1px solid ${PX.line}`, borderRadius: 10 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead><tr style={{ background: '#f2f5fa', textAlign: 'left' }}><th style={{ padding: '6px 8px' }}>Test</th><th style={{ padding: '6px 8px' }}>Marks</th><th style={{ padding: '6px 8px' }}>%</th><th style={{ padding: '6px 8px' }}>Rank</th><th style={{ padding: '6px 8px' }}>Subjects</th></tr></thead>
              <tbody>{sheet.tests.map(t => <tr key={t.series + t.no} style={{ borderTop: `1px solid ${PX.line}`, background: t.absent ? '#fffaf0' : undefined }}>
                <td style={{ padding: '4px 8px', fontWeight: 700 }}>{kindName(t)} · {t.name}</td>
                <td style={{ padding: '4px 8px' }}>{t.absent ? <b style={{ color: '#8a5a00' }}>Absent</b> : `${t.total}/${t.max}`}</td>
                <td style={{ padding: '4px 8px', fontWeight: 800, color: tone(t.absent ? null : t.pct) }}>{t.absent ? '—' : t.pct + '%'}</td>
                <td style={{ padding: '4px 8px' }}>{t.absent ? '—' : `${t.rank} of ${t.of}`}</td>
                <td style={{ padding: '4px 8px', color: PX.sub }}>{t.subjects.map(x => `${x.label} ${x.got}${x.max ? '/' + x.max : ''}`).join(' · ')}</td></tr>)}</tbody>
            </table>
          </div>
          {pts.length > 0 && <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 560, marginTop: 12 }} role="img" aria-label="Percentage in each test">
            <line x1={pad} x2={W - pad} y1={H - pad - 0.4 * (H - 2 * pad)} y2={H - pad - 0.4 * (H - 2 * pad)} stroke="#b42318" strokeDasharray="4 4" opacity=".4" />
            <polyline fill="none" stroke={PX.navy} strokeWidth="2" points={pts.map((t, i) => xy(t, i).join(',')).join(' ')} />
            {pts.map((t, i) => { const [x, y] = xy(t, i); return <g key={t.series + t.no}><circle cx={x} cy={y} r="3.5" fill={t.pct < 40 ? '#b42318' : PX.navy} /><text x={x} y={H - 8} fontSize="9" textAnchor="middle" fill={PX.sub}>{kindName(t).slice(0, 1)}{t.no}</text><text x={x} y={y - 7} fontSize="9" textAnchor="middle" fill={PX.sub}>{t.pct}</text></g> })}
          </svg>}
          <div style={{ display: 'grid', gap: 6, marginTop: 12, maxWidth: 520 }}>
            {s.subjects.map(x => <div key={x.label} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}><span style={{ width: 150, fontWeight: 700 }}>{x.label}</span><div style={{ flex: 1, height: 8, background: '#eef1f6', borderRadius: 99 }}><div style={{ width: `${Math.min(100, x.pct)}%`, height: 8, borderRadius: 99, background: tone(x.pct) }} /></div><b style={{ width: 48, textAlign: 'right', color: tone(x.pct) }}>{x.pct}%</b></div>)}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <button type="button" className="px-btn gold" onClick={() => printCards([st])}>🖨 Report card</button>
            <button type="button" className="px-btn ghost" onClick={print}>🖨 Print record</button>
            <button type="button" className="px-btn ghost" onClick={copy}>📱 Copy parent message</button>
            <button type="button" className="px-hbtn" onClick={() => downloadCsv(`Mock_record_${st.name}.csv`.replace(/\s+/g, '_'), studentSheetCsv(st, sheet))}>⬇ CSV</button>
            <button type="button" style={chip(false)} onClick={() => { setPick(''); setQ('') }}>Choose another</button>
          </div>
        </>)}
      </PremiumCard>
    </>
  )
}
