// MissionSainikOmr.jsx — the OMR tab of Mission Sainik: pick the series and test, see the answer sheet, print it blank, or print one sheet per student
// with the roll number (from the GCC number) and the name already written and darkened.
import { useEffect, useMemo, useRef, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { DESK_SERIES } from './lib/missionSainikDesk'
import { omrSheetsHtml } from './lib/omrSheet'
import { OmrStudentsPanel } from './MissionSainikOmrStudents'

const KINDS = {
  pre: { headline: 'GUIDANCE PRE MOCK TEST SERIES OMR SHEET FOR SAINIK', testLabel: 'PRE MOCK TEST NO.' },
  mega: { headline: 'GUIDANCE MEGA MOCK TEST SERIES OMR SHEET FOR SAINIK', testLabel: 'MEGA MOCK TEST NO.' },
  daily: { headline: 'GUIDANCE DAILY CLASS TEST OMR SHEET FOR SAINIK', testLabel: 'TEST NO.' },
}
const fmtDay = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '')
const PAGE_W = 794, PAGE_H = 1123      // A4 at 96 dpi

export default function MissionSainikOmr({ institute, isMobile, setMsg, today = '', audit = () => {} }) {
  const [kind, setKind] = useState('pre')
  const tests = useMemo(() => DESK_SERIES[kind].tests(), [kind])
  const [testNo, setTestNo] = useState(() => (DESK_SERIES.pre.tests().find(t => t.date >= today) || DESK_SERIES.pre.tests()[0]).no)
  useEffect(() => { setTestNo(n => (tests.some(t => t.no === n) ? n : (tests.find(t => t.date >= today) || tests[0]).no)) }, [tests]) // eslint-disable-line react-hooks/exhaustive-deps
  const test = tests.find(t => t.no === Number(testNo)) || tests[0]
  const sections = useMemo(() => DESK_SERIES[kind].sections(), [kind])
  const [prefill, setPrefill] = useState(true)
  const total = sections.reduce((n, s) => n + s.q, 0)

  const opts = useMemo(() => ({
    ...KINDS[kind], testCount: tests.length, testNo: test.no, prefill, sections, institute: institute?.name || '',
    title: [test.id, fmtDay(test.date)].filter(Boolean).join(' · '),
  }), [kind, tests, test, prefill, sections, institute])
  const preview = useMemo(() => omrSheetsHtml({ ...opts, autoPrint: false }), [opts])

  // fit the A4 preview to the width of its box
  const box = useRef(null), [scale, setScale] = useState(0.6)
  useEffect(() => {
    const el = box.current; if (!el) return
    const m = () => setScale(Math.max(0.3, Math.min(1, (el.clientWidth - 2) / PAGE_W)))
    m(); const ro = new ResizeObserver(m); ro.observe(el); return () => ro.disconnect()
  }, [])

  const print = (students = []) => {
    const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print')
    w.document.write(omrSheetsHtml({ ...opts, autoPrint: true }, students)); w.document.close()
    audit(students.length ? 'print_omr_students' : 'print_omr', `${kind}:${test.no}`, students.length ? { sheets: students.length } : null)
  }
  const chip = on => ({ padding: '6px 14px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 13, cursor: 'pointer' })

  return (
    <>
      <PremiumCard title="OMR answer sheets" subtitle="The same sheet layout as the printed Pre Mock sheet: name, roll number, test number, Sainik section and the answer boxes.">
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(280px, 1fr) minmax(0, 1.1fr)', gap: 18, alignItems: 'start' }}>
          <div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
              {Object.keys(KINDS).map(k => <button key={k} type="button" style={chip(kind === k)} onClick={() => setKind(k)}>{DESK_SERIES[k].label}</button>)}
            </div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: PX.sub, marginBottom: 10 }}>Test
              <select className="px-input" style={{ width: '100%', marginTop: 3 }} value={test.no} onChange={e => setTestNo(Number(e.target.value))}>
                {tests.map(t => <option key={t.no} value={t.no}>{t.id} · {fmtDay(t.date)}</option>)}
              </select>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, marginBottom: 12 }}>
              <input type="checkbox" checked={prefill} onChange={e => setPrefill(e.target.checked)} /> Darken this test’s number on the sheet
            </label>
            <div style={{ fontSize: 12.5, color: PX.sub, marginBottom: 12, lineHeight: 1.5 }}>
              <b style={{ color: PX.navy }}>{total} questions</b> in {sections.length} section{sections.length === 1 ? '' : 's'}:<br />{sections.map(s => `${s.label} (${s.q})`).join(' · ')}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="px-btn gold" onClick={() => print()}>🖨 Print blank sheet</button>
            </div>
            <div style={{ fontSize: 12, color: PX.sub, marginTop: 8, lineHeight: 1.5 }}>Use the browser’s “Save as PDF” to keep a copy. Print at 100% (actual size) with “Background graphics” on, and scan one printed sheet to check it against your OMR software.</div>
          </div>
          <div ref={box} style={{ minWidth: 0 }}>
            <div style={{ height: PAGE_H * scale, border: `1px solid ${PX.line}`, borderRadius: 8, overflow: 'hidden', background: '#e8e8e8' }}>
              <iframe title="OMR sheet preview" srcDoc={preview} sandbox="" style={{ width: PAGE_W, height: PAGE_H, border: 0, transform: `scale(${scale})`, transformOrigin: 'top left', background: '#fff', pointerEvents: 'none' }} />
            </div>
          </div>
        </div>
      </PremiumCard>

      <PremiumCard title="OMR sheet for each student" subtitle={`${test.id} · roll number from the GCC number and the name already written and darkened`}>
        <OmrStudentsPanel onPrint={print} isMobile={isMobile} />
      </PremiumCard>
    </>
  )
}
