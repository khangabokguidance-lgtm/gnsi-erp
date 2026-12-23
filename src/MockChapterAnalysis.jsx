// MockChapterAnalysis.jsx — "Chapter Analysis" tab of the Pre Mock Analyser: the weak chapters of every student, and of the class.
import { useEffect, useMemo, useState, Fragment } from 'react'
import { supabase } from './supabase'
import { printPremium } from './lib/printPremium'
import { downloadCsv } from './lib/missionSainikExport'
import { chapterAnalysis, chapterMatrix, planMap, PLAN_SERIES } from './lib/chapterAnalysis'

const NAVY = '#132a4f'
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const pmt = list => list.map(t => 'PMT-' + String(t).padStart(2, '0')).join(', ')
const css = `
.mca{color:#0f1b2e}.mca *{box-sizing:border-box}
.mca .card{background:#fff;border:1px solid #e8e3d8;border-radius:14px;padding:14px;margin-bottom:12px}
.mca h3{margin:0 0 4px;font-size:16px}.mca .meta{font-size:12.5px;color:#5d6b82}
.mca .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px}
.mca .chip,.mca .btn{border:1px solid #d9d2c2;background:#fff;color:#0f1b2e;border-radius:12px;padding:8px 14px;font:600 13px inherit;font-family:inherit;cursor:pointer;min-height:38px}
.mca .chip.on,.mca .btn{background:${NAVY};color:#fff;border-color:${NAVY}}
.mca .btn:disabled{opacity:.5;cursor:default}
.mca input,.mca select{padding:8px 12px;border-radius:12px;border:1px solid #d9d2c2;font:13px inherit;font-family:inherit;background:#fff;color:#0f1b2e;min-width:0}
.mca .tw{overflow-x:auto;border:1px solid #e8e3d8;border-radius:12px;margin-top:10px}
.mca table{border-collapse:collapse;width:100%}
.mca th{background:${NAVY};color:#fff;padding:7px 8px;font-size:11px;text-transform:uppercase;letter-spacing:.4px;text-align:center}
.mca td{padding:7px 8px;border-bottom:1px solid #eee;font-size:13px;text-align:center;vertical-align:top}
.mca .l{text-align:left}
.mca .who{background:none;border:0;padding:0;font:700 13px inherit;font-family:inherit;color:${NAVY};cursor:pointer;text-align:left;text-decoration:underline;text-underline-offset:3px}
.mca .wk{display:inline-block;margin:0 6px 4px 0;padding:2px 9px;border-radius:10px;background:#fee2e2;color:#991b1b;font-size:12px;font-weight:600}
.mca .adv{background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:8px 12px;font-size:13px;margin:0 0 12px}
`

const table = s => `<table class="t"><tr><th>Subject</th><th>Chapter</th><th>Tests</th><th>Marks</th><th>%</th><th>Level</th></tr>${s.chapters.map(c =>
  `<tr><td style="text-align:left">${esc(c.subject)}</td><td style="text-align:left"><b>${esc(c.chapter)}</b></td><td>${pmt(c.tests)}</td><td>${c.got} / ${c.max}</td><td style="color:${c.level.color};font-weight:700">${c.pct}%</td><td>${esc(c.level.label)}${c.weak ? ' · below pass' : ''}</td></tr>`).join('')}</table>`

export default function MockChapterAnalysis({ rows, series, seriesName, passPct = 40, passBy, institute }) {
  const [plan, setPlan] = useState(null)
  const [err, setErr] = useState('')
  const [view, setView] = useState('students')
  const [q, setQ] = useState(''), [batch, setBatch] = useState(''), [open, setOpen] = useState(null)
  useEffect(() => {
    let live = true
    supabase.from('mission_sainik_syllabus').select('test_no,subject,chapter').then(({ data, error }) => {
      if (!live) return
      if (error) setErr(error.message); else setPlan(planMap(data))
    }, e => { if (live) setErr(e.message || String(e)) })
    return () => { live = false }
  }, [])
  const an = useMemo(() => (plan ? chapterAnalysis(rows, plan, { passPct, passByBatch: passBy }) : null), [rows, plan, passPct, passBy])
  const batches = useMemo(() => [...new Set((an?.students || []).map(s => s.batch))].filter(Boolean).sort(), [an])
  const list = useMemo(() => (an?.students || []).filter(s => s.chapters.length && (!batch || s.batch === batch) && (!q.trim() || `${s.name} ${s.gcc}`.toLowerCase().includes(q.trim().toLowerCase()))), [an, batch, q])

  if (seriesName !== PLAN_SERIES) return <div className="mca"><style>{css}</style><div className="card"><h3>Chapter analysis is not available for “{seriesName}”</h3><div className="meta">It needs a chapter plan for each test. Only “{PLAN_SERIES}” has one (Mission Sainik → Syllabus). Choose that series at the top.</div></div></div>
  if (err) return <div className="mca"><style>{css}</style><div className="card" role="alert">❌ Could not load the syllabus plan: {err}</div></div>
  if (!an) return <div style={{ padding: 30, textAlign: 'center', color: '#5d6b82' }}>⏳ Loading the syllabus plan…</div>

  const print = students => printPremium(students.map((s, i) => `<div style="${i ? 'page-break-before:always' : ''}"><div class="title">Chapter-wise Analysis — ${esc(s.name)}</div>
    <div class="sub">${esc([s.gcc && 'GCC ' + s.gcc, s.batch, series, `${s.tests} test${s.tests === 1 ? '' : 's'}`, `pass mark ${s.pass}%`].filter(Boolean).join(' · '))}</div>
    <div class="box"><b>Chapters to revise first:</b> ${s.weak.length ? s.weak.map(c => `${esc(c.chapter)} (${esc(c.subject)}, ${c.pct}%)`).join('; ') : 'none below the pass mark'}</div>${table(s)}</div>`).join(''),
  { title: 'Chapter-wise Analysis', institute: institute || undefined, docLabel: 'Chapter-wise Analysis' })

  return (
    <div className="mca">
      <style>{css}</style>
      <div className="card">
        <h3>Chapter-wise weak analysis</h3>
        <div className="meta">Each subject of a Pre Mock Test is set on its planned chapter, so its marks show how the student did in that chapter. Weak means below the pass mark. A chapter tested only once is an early sign, not a final verdict.</div>
        <div className="row">
          {[['students', 'Every student'], ['class', 'Chapters of all students']].map(([k, l]) => <button key={k} type="button" className={'chip' + (view === k ? ' on' : '')} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}
        </div>
      </div>
      {an.unplanned.length > 0 && <div className="adv">No chapter is planned for {an.unplanned.slice(0, 8).join(', ')}{an.unplanned.length > 8 ? ` and ${an.unplanned.length - 8} more` : ''}. Those marks are left out until the chapter is added in Mission Sainik → Syllabus.</div>}

      {view === 'students' && <div className="card">
        <div className="row" style={{ marginTop: 0 }}>
          <input aria-label="Find a student" placeholder="Name or GCC No." value={q} onChange={e => setQ(e.target.value)} />
          <select aria-label="Class" value={batch} onChange={e => setBatch(e.target.value)}><option value="">All classes</option>{batches.map(b => <option key={b}>{b}</option>)}</select>
          <button type="button" className="btn" disabled={!list.length} onClick={() => print(list)}>🖨️ Print {list.length} (new page for each)</button>
          <button type="button" className="chip" disabled={!list.length} onClick={() => downloadCsv('Chapter_analysis.csv', chapterMatrix(list))}>⬇ Excel (CSV)</button>
        </div>
        <div className="tw"><table>
          <thead><tr><th className="l">Student</th><th>Class</th><th>Tests</th><th>Weak chapters</th><th className="l">Weakest first</th></tr></thead>
          <tbody>
            {list.map(s => <Fragment key={s.sid}>
              <tr>
                <td className="l"><button type="button" className="who" aria-expanded={open === s.sid} onClick={() => setOpen(open === s.sid ? null : s.sid)}>{s.name}</button>{s.gcc ? <div className="meta">GCC {s.gcc}</div> : null}</td>
                <td>{s.batch}</td><td>{s.tests}</td><td><b>{s.weak.length}</b> of {s.chapters.length}</td>
                <td className="l">{s.weak.length ? s.weak.slice(0, 4).map(c => <span key={c.key} className="wk">{c.chapter} · {c.pct}%</span>) : <span className="meta">None below {s.pass}%</span>}{s.weak.length > 4 ? <span className="meta">+{s.weak.length - 4} more</span> : null}</td>
              </tr>
              {open === s.sid && <tr><td colSpan={5} className="l" style={{ background: '#f8fafc' }}>
                <table>
                  <thead><tr><th className="l">Subject</th><th className="l">Chapter</th><th>Tests</th><th>Marks</th><th>%</th><th>Level</th></tr></thead>
                  <tbody>{s.chapters.map(c => <tr key={c.key}><td className="l">{c.subject}</td><td className="l"><b>{c.chapter}</b></td><td>{pmt(c.tests)}</td><td>{c.got} / {c.max}</td><td style={{ color: c.level.color, fontWeight: 700 }}>{c.pct}%</td><td style={{ color: c.level.color }}>{c.level.label}{c.weak ? ' · below pass' : ''}</td></tr>)}</tbody>
                </table>
                <div className="row"><button type="button" className="btn" onClick={() => print([s])}>🖨️ Print this student</button></div>
              </td></tr>}
            </Fragment>)}
            {!list.length && <tr><td colSpan={5} className="meta">No student to show.</td></tr>}
          </tbody>
        </table></div>
      </div>}

      {view === 'class' && <div className="card"><h3>Weakest chapters first</h3><div className="tw" style={{ marginTop: 6 }}><table>
        <thead><tr><th className="l">Subject</th><th className="l">Chapter</th><th>Tests</th><th>Average</th><th>Weak students</th><th className="l">Who</th></tr></thead>
        <tbody>{an.chapters.map(c => <tr key={c.key}><td className="l">{c.subject}</td><td className="l"><b>{c.chapter}</b></td><td>{pmt(c.tests)}</td><td style={{ color: c.level.color, fontWeight: 700 }}>{c.pct}%</td><td>{c.weakNames.length} of {c.students}</td>
          <td className="l">{c.weakNames.length ? <details><summary style={{ cursor: 'pointer' }}>Show names</summary>{c.weakNames.join(', ')}</details> : '—'}</td></tr>)}</tbody>
      </table></div></div>}
    </div>
  )
}
