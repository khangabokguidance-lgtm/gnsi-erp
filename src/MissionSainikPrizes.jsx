// MissionSainikPrizes.jsx — the winners of a Mock Test series: toppers, subject toppers, most improved and full attendance, from the saved marks.
// A list to print for the ceremony; certificates are made in the Certificates tab.
import { useEffect, useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { loadAll } from './lib/mockTestStore'
import { toSainikClasses, useSainikRoster } from './useSainikRoster'
import { withPresentBatch } from './lib/missionSainikStudentResults'
import { EXAM_KINDS, withOnlyOmr } from './lib/missionSainikExam'
import { prizeList, prizeCsv } from './lib/missionSainikPrizes'
import { downloadCsv } from './lib/missionSainikExport'
import { takeHandoff, handOff } from './lib/omrSync'

const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export default function MissionSainikPrizes({ institute, isMobile, setMsg, onGo }) {
  const hand0 = useMemo(() => { const h = takeHandoff('prizes'); return h && EXAM_KINDS[h.kind] ? h : null }, [])   // arrived from the OMR screen: open on its test
  const [stored, setStored] = useState(null), [kind, setKind] = useState(hand0 ? hand0.kind : 'pre'), [testNo, setTestNo] = useState(hand0 ? hand0.testNo : 0), [topN, setTopN] = useState(3)
  useEffect(() => { loadAll().then(r => toSainikClasses(withOnlyOmr(r))).then(setStored).catch(e => { setStored({ rows: [] }); setMsg?.('❌ Could not load the saved marks: ' + (e.message || e)) }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const series = EXAM_KINDS[kind].series
  const roster = useSainikRoster({ photos: false, resultClasses: true })
  const rows = useMemo(() => withPresentBatch((stored?.rows || []).filter(r => r.series === series), roster), [stored, series, roster])
  const tests = useMemo(() => [...new Map(rows.map(r => [Number(r.test_no), r.test_name || `Test ${r.test_no}`])).entries()].sort((a, b) => a[0] - b[0]), [rows])
  const list = useMemo(() => prizeList(rows, { testNo: Number(testNo), topN: Math.max(1, Number(topN) || 3) }), [rows, testNo, topN])
  const groups = [...new Set(list.map(a => a.group))]
  const label = `${EXAM_KINDS[kind].label} · ${Number(testNo) ? tests.find(t => t[0] === Number(testNo))?.[1] || '' : 'whole series'}`
  const print = () => {
    const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print')
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Prize list</title><style>@page{size:A4;margin:14mm}body{font-family:Arial,sans-serif;color:#111;font-size:12.5px}h1{margin:0;font-size:19px;color:#132a4f}h2{margin:16px 0 6px;font-size:14px;color:#132a4f}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bbb;padding:5px 8px;text-align:left}th{background:#eef1f6}</style></head><body><h1>${esc(institute?.name || '')}</h1><div>Prize list · ${esc(label)}</div>${groups.map(g => `<h2>${esc(g)}</h2><table><tr><th>Award</th><th>Student</th><th>GCC</th><th>Batch</th><th>Detail</th><th>Signature</th></tr>${list.filter(a => a.group === g).map(a => `<tr><td>${esc(a.award)}</td><td><b>${esc(a.name)}</b></td><td>${esc(a.gcc)}</td><td>${esc(a.batch)}</td><td>${esc(a.detail)}</td><td style="width:110px"></td></tr>`).join('')}</table>`).join('')}<script>window.onload=()=>setTimeout(()=>window.print(),300)</script></body></html>`); w.document.close()
  }
  const chip = on => ({ padding: '6px 14px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' })
  return (
    <PremiumCard title="Prizes" subtitle="Winners from the saved Mock Test marks — toppers, subject toppers, most improved and full attendance. Tied students all win."
      right={list.length ? <span style={{ display: 'flex', gap: 6 }}><button type="button" className="px-hbtn" onClick={print}>🖨 Print list</button><button type="button" className="px-hbtn" onClick={() => downloadCsv(`Prizes_${label}.csv`.replace(/\s+/g, '_'), prizeCsv(list))}>⬇ CSV</button></span> : null}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        {Object.entries(EXAM_KINDS).map(([k, v]) => <button key={k} type="button" style={chip(kind === k)} onClick={() => { setKind(k); setTestNo(0) }}>{v.label}</button>)}
        <select className="px-input" style={{ width: 'auto' }} value={testNo} onChange={e => setTestNo(Number(e.target.value))} aria-label="Test"><option value={0}>Whole series</option>{tests.map(([n, name]) => <option key={n} value={n}>{name}</option>)}</select>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: PX.sub }}>Top <input className="px-input" type="number" min="1" max="20" style={{ width: 64 }} value={topN} onChange={e => setTopN(e.target.value)} aria-label="How many toppers" /></label>
        {onGo && <button type="button" className="px-hbtn" onClick={() => onGo('certs')}>🏆 Certificates</button>}
        {onGo && <button type="button" className="px-hbtn" onClick={() => { handOff('omr', kind, Number(testNo) || (tests.length ? tests[tests.length - 1][0] : 1)); onGo('omr') }} title="Scan and check the OMR sheets of this test">⭕ OMR sheets</button>}
      </div>
      {!stored || !roster ? <div style={{ color: PX.sub }}>Loading…</div> : !list.length ? <div style={{ color: PX.sub, fontSize: 13 }}>No marks are saved for {EXAM_KINDS[kind].label} yet. Enter them in Mock marks or save them from the OMR tab.</div> : groups.map(g => (
        <div key={g} style={{ marginBottom: 12 }}>
          <div style={{ fontWeight: 800, color: PX.navy, marginBottom: 4 }}>{g}</div>
          <div style={{ overflowX: 'auto', border: `1px solid ${PX.line}`, borderRadius: 10 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <tbody>{list.filter(a => a.group === g).map((a, i) => <tr key={g + i} style={{ borderTop: i ? `1px solid ${PX.line}` : 'none' }}><td style={{ padding: '5px 8px', fontWeight: 800, width: isMobile ? 120 : 170 }}>{a.award}</td><td style={{ padding: '5px 8px', fontWeight: 700 }}>{a.name}</td><td style={{ padding: '5px 8px', color: PX.sub }}>{a.gcc ? 'GCC ' + a.gcc : ''} {a.batch}</td><td style={{ padding: '5px 8px', textAlign: 'right', fontWeight: 800 }}>{a.detail}</td></tr>)}</tbody>
            </table></div>
        </div>))}
    </PremiumCard>
  )
}
