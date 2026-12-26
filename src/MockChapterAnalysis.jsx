// MockChapterAnalysis.jsx — "Chapter Analysis" tab of the Pre Mock Analyser: the weak chapters of every student, and of the class.
import { useEffect, useMemo, useState, Fragment } from 'react'
import { supabase } from './supabase'
import { printPremium } from './lib/printPremium'
import { downloadCsv } from './lib/missionSainikExport'
import { chapterAnalysis, chapterMatrix, planMap, PLAN_SERIES, comingTests, GAP, DROP, revisionList, revisionGroups, classComparison, averagesOf, teacherNeeds, NEED } from './lib/chapterAnalysis'
import { passFor } from './lib/mockTestEngine'
import { TESTS } from './missionSainikData'
import MockTeacherPlan from './MockTeacherPlan'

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
.mca .tag{display:inline-block;padding:2px 9px;border-radius:10px;font-size:12px;font-weight:700;white-space:nowrap}
.mca .adv{background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:8px 12px;font-size:13px;margin:0 0 12px}
`

const PRI = { high: ['High', '#991b1b', '#fee2e2'], medium: ['Medium', '#92400e', '#fef3c7'], watch: ['Watch', '#1e40af', '#dbeafe'] }
const Priority = ({ p }) => (PRI[p] ? <span className="tag" style={{ color: PRI[p][1], background: PRI[p][2] }}>{PRI[p][0]}</span> : <span className="meta">—</span>)
const NEED_TONE = { class: ['#991b1b', '#fee2e2'], group: ['#92400e', '#fef3c7'], one: ['#1e40af', '#dbeafe'] }
const names = list => list.map(x => `${x.name} (${x.pct}%)`).join(', ')
const spreadText = h => (h.spread === 'all' ? 'Weak in every subject' : h.spread === 'one' ? `Only ${h.subjects[0]}` : h.subjects.join(', '))
const signed = v => (v === null ? '—' : `${v > 0 ? '+' : ''}${v}`)
const tone = v => (v === null || v === 0 ? '#5d6b82' : v > 0 ? '#047857' : '#b91c1c')
const heat = (x, pass) => (x.pct < pass ? '#fecaca' : x.pct < 60 ? '#fef3c7' : x.pct < 75 ? '#e4ebf6' : '#bbf7d0')
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const day = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const nextText = n => (n ? `PMT-${String(n.no).padStart(2, '0')}, ${day(n.date)}` : '')
const steps = c => c.byTest.map(x => `${x.pct}%`).join(' → ')

const table = list => `<table class="t"><tr><th>Priority</th><th>Subject</th><th>Chapter</th><th>%</th><th>vs class</th><th>Change</th><th>Why</th></tr>${list.map(c =>
  `<tr><td><b>${PRI[c.priority]?.[0] || '—'}</b></td><td style="text-align:left">${esc(c.subject)}</td><td style="text-align:left"><b>${esc(c.chapter)}</b><br><small>${pmt(c.tests)}</small></td><td style="color:${c.level.color};font-weight:700">${c.pct}%</td><td>${signed(c.gap)}</td><td>${signed(c.change)}</td><td style="text-align:left">${esc(c.why.join('; ')) || esc(c.level.label)}</td></tr>`).join('')}</table>`

export default function MockChapterAnalysis({ rows, series, seriesName, passPct = 40, passBy, institute }) {
  const [plan, setPlan] = useState(null)
  const [err, setErr] = useState('')
  const [view, setView] = useState('students')
  const [q, setQ] = useState(''), [batch, setBatch] = useState(''), [subject, setSubject] = useState(''), [only, setOnly] = useState(''), [open, setOpen] = useState(null)
  useEffect(() => {
    let live = true
    supabase.from('mission_sainik_syllabus').select('test_no,subject,chapter').then(({ data, error }) => {
      if (!live) return
      if (error) setErr(error.message); else setPlan(planMap(data))
    }, e => { if (live) setErr(e.message || String(e)) })
    return () => { live = false }
  }, [])
  const full = useMemo(() => (plan ? chapterAnalysis(rows, plan, { passPct, passByBatch: passBy }) : null), [rows, plan, passPct, passBy])
  const batches = useMemo(() => [...new Set((full?.students || []).map(s => s.batch))].filter(Boolean).sort(), [full])
  const subjects = useMemo(() => [...new Set((full?.chapters || []).map(c => c.subject))].sort(), [full])
  // class and subject filters apply to every view; class averages are always taken from the whole class
  const inView = useMemo(() => (full?.students || []).filter(s => !batch || s.batch === batch)
    .map(s => (subject ? { ...s, chapters: s.chapters.filter(c => c.subject === subject), weak: s.weak.filter(c => c.subject === subject) } : s)).filter(s => s.chapters.length), [full, batch, subject])
  const cmpAll = useMemo(() => classComparison(full?.students || []), [full])
  const cmp = useMemo(() => classComparison(inView), [inView])
  const coming = useMemo(() => (plan ? comingTests(plan, TESTS, new Set(rows.map(r => Number(r.test_no))), today()) : new Map()), [plan, rows])
  const groups = useMemo(() => revisionGroups(inView, coming), [inView, coming])
  const needs = useMemo(() => teacherNeeds(inView, coming), [inView, coming])
  const lists = useMemo(() => { const avg = new Map(batches.concat('').map(b => [b, averagesOf(cmpAll, b)])); return new Map(inView.map(s => [s.sid, revisionList(s, avg.get(s.batch) || new Map(), coming)])) }, [inView, cmpAll, coming, batches])
  const listOf = s => lists.get(s.sid) || []
  const list = inView.filter(s => (!only || listOf(s).some(c => c.priority === only)) && (!q.trim() || `${s.name} ${s.gcc}`.toLowerCase().includes(q.trim().toLowerCase())))

  if (seriesName !== PLAN_SERIES) return <div className="mca"><style>{css}</style><div className="card"><h3>Chapter analysis is not available for “{seriesName}”</h3><div className="meta">It needs a chapter plan for each test. Only “{PLAN_SERIES}” has one (Mission Sainik → Syllabus). Choose that series at the top.</div></div></div>
  if (err) return <div className="mca"><style>{css}</style><div className="card" role="alert">❌ Could not load the syllabus plan: {err}</div></div>
  if (!full) return <div style={{ padding: 30, textAlign: 'center', color: '#5d6b82' }}>⏳ Loading the syllabus plan…</div>

  const passOf = b => passFor({ passPct, passByBatch: passBy }, b)
  const scope = [batch || 'All classes', subject || 'all subjects'].join(' · ')
  const show = (html, title) => printPremium(html, { title, institute: institute || undefined, docLabel: title })
  const pages = list => list.map((h, i) => `<div style="${i ? 'page-break-before:always' : ''}">${h}</div>`).join('')
  const print = students => show(pages(students.map(s => { const l = listOf(s), first = l.filter(c => c.weak); return `<div class="title">Chapter-wise Analysis — ${esc(s.name)}</div>
    <div class="sub">${esc([s.gcc && 'GCC ' + s.gcc, s.batch, series, `${s.tests} test${s.tests === 1 ? '' : 's'}`, `pass mark ${s.pass}%`, subject].filter(Boolean).join(' · '))}</div>
    <div class="box"><b>Revise in this order:</b> ${first.length ? first.map((c, i) => `${i + 1}. ${esc(c.chapter)} (${esc(c.subject)}, ${c.pct}%${c.next ? ', again in ' + nextText(c.next) : ''})`).join('; ') : 'no chapter is below the pass mark'}</div>${table(l)}` })), 'Chapter-wise Analysis')
  const printGroups = gs => show(pages(gs.map(g => `<div class="title">Revision Group — ${esc(g.chapter)}</div><div class="sub">${esc([g.subject, batch || 'All classes', series, `${g.list.length} student${g.list.length === 1 ? '' : 's'}`, g.next && 'asked again in ' + nextText(g.next)].filter(Boolean).join(' · '))}</div>
    <table class="t"><tr><th>No.</th><th>Student</th><th>GCC</th><th>Class</th><th>%</th><th>Present</th><th>Remarks</th></tr>${g.list.map((x, i) => `<tr><td>${i + 1}</td><td style="text-align:left"><b>${esc(x.name)}</b></td><td>${esc(x.gcc)}</td><td>${esc(x.batch)}</td><td>${x.pct}%</td><td></td><td></td></tr>`).join('')}</table>`)), 'Revision Groups')
  const printCompare = () => show(`<div class="title">Chapter × Class Comparison</div><div class="sub">${esc(series)} · ${esc(scope)}</div><table class="t"><tr><th>Subject</th><th>Chapter</th>${cmp.batches.map(b => `<th>${esc(b)}</th>`).join('')}<th>Gap</th></tr>${cmp.rows.map(r =>
    `<tr><td style="text-align:left">${esc(r.subject)}</td><td style="text-align:left"><b>${esc(r.chapter)}</b></td>${cmp.batches.map(b => { const x = r.cells[b]; return x ? `<td style="background:${heat(x, passOf(b))}">${x.pct}%<br><small>${x.weak} of ${x.n} weak</small></td>` : '<td>—</td>' }).join('')}<td>${r.gap ?? '—'}</td></tr>`).join('')}</table>`, 'Chapter Class Comparison')

  const printNeeds = subs => show(pages(subs.map(u => `<div class="title">Teaching Needs — ${esc(u.subject)}</div><div class="sub">${esc([batch || 'All classes', series, `subject average ${u.pct}%`, `${u.weakStudents} of ${u.students} students weak in a chapter`].join(' · '))}</div>
    <table class="t"><tr><th>What to do</th><th>Class</th><th>Chapter</th><th>Weak</th><th>Average</th><th>Asked again</th><th>Done on</th></tr>${u.items.map(x => `<tr><td style="text-align:left"><b>${NEED[x.need]}</b></td><td>${esc(x.batch)}</td><td style="text-align:left"><b>${esc(x.chapter)}</b></td><td>${x.weak.length} of ${x.n}</td><td>${x.pct}%</td><td>${nextText(x.next) || '—'}</td><td></td></tr><tr><td colspan="7" style="text-align:left"><small><b>Weakest first:</b> ${esc(names(x.weak))}</small></td></tr>`).join('')}</table>
    <p style="margin-top:24px">Teacher: ______________________ &nbsp;&nbsp; Signature: ______________________ &nbsp;&nbsp; Date: ______________</p>`)), 'Teaching Needs')

  return (
    <div className="mca">
      <style>{css}</style>
      <div className="card">
        <h3>Chapter-wise weak analysis</h3>
        <div className="meta">Each subject of a Pre Mock Test is set on its planned chapter, so its marks show how the student did in that chapter. Weak means below the pass mark. A chapter tested only once is an early sign, not a final verdict.</div>
        <div className="row">
          {[['students', 'Every student'], ['class', 'Class comparison'], ['groups', 'Revision groups'], ['needs', 'Teacher needs'], ['plan', 'Teacher plan']].map(([k, l]) => <button key={k} type="button" className={'chip' + (view === k ? ' on' : '')} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}
          {view !== 'plan' && <><select aria-label="Class" value={batch} onChange={e => setBatch(e.target.value)}><option value="">All classes</option>{batches.map(b => <option key={b}>{b}</option>)}</select>
          <select aria-label="Subject" value={subject} onChange={e => setSubject(e.target.value)}><option value="">All subjects</option>{subjects.map(b => <option key={b}>{b}</option>)}</select></>}
        </div>
      </div>
      {full.unplanned.length > 0 && <div className="adv">No chapter is planned for {full.unplanned.slice(0, 8).join(', ')}{full.unplanned.length > 8 ? ` and ${full.unplanned.length - 8} more` : ''}. Those marks are left out until the chapter is added in Mission Sainik → Syllabus.</div>}

      {view === 'students' && <div className="card">
        <div className="row" style={{ marginTop: 0 }}>
          <input aria-label="Find a student" placeholder="Name or GCC No." value={q} onChange={e => setQ(e.target.value)} />
          <select aria-label="Priority" value={only} onChange={e => setOnly(e.target.value)}><option value="">Any priority</option><option value="high">With High priority</option><option value="medium">With Medium priority</option><option value="watch">With Watch</option></select>
          <button type="button" className="btn" disabled={!list.length} onClick={() => print(list)}>🖨️ Print {list.length} (new page for each)</button>
          <button type="button" className="chip" disabled={!list.length} onClick={() => downloadCsv('Chapter_analysis.csv', chapterMatrix(list, listOf))}>⬇ Excel (CSV)</button>
        </div>
        <div className="meta" style={{ marginTop: 8 }}><b>High</b>: below the pass mark, and asked again in a coming test, {GAP}+ points behind the class, or down {DROP}+ points. <b>Medium</b>: below the pass mark. <b>Watch</b>: passed, but behind the class or falling.</div>
        <div className="tw"><table>
          <thead><tr><th className="l">Student</th><th>Class</th><th>Tests</th><th>Weak chapters</th><th className="l">Revise first</th></tr></thead>
          <tbody>
            {list.map(s => { const l = listOf(s), first = l.filter(c => c.weak); return <Fragment key={s.sid}>
              <tr>
                <td className="l"><button type="button" className="who" aria-expanded={open === s.sid} onClick={() => setOpen(open === s.sid ? null : s.sid)}>{s.name}</button>{s.gcc ? <div className="meta">GCC {s.gcc}</div> : null}</td>
                <td>{s.batch}</td><td>{s.tests}</td><td><b>{s.weak.length}</b> of {s.chapters.length}</td>
                <td className="l">{first.length ? first.slice(0, 4).map(c => <span key={c.key} className="wk">{c.chapter} · {c.pct}%</span>) : <span className="meta">None below {s.pass}%</span>}{first.length > 4 ? <span className="meta">+{first.length - 4} more</span> : null}</td>
              </tr>
              {open === s.sid && <tr><td colSpan={5} className="l" style={{ background: '#f8fafc' }}>
                <table>
                  <thead><tr><th className="l">Chapter</th><th>Priority</th><th>Marks</th><th>%</th><th>vs class</th><th>Change</th><th className="l">Why</th></tr></thead>
                  <tbody>{l.map(c => <tr key={c.key}><td className="l"><b>{c.chapter}</b><div className="meta">{c.subject} · {pmt(c.tests)}</div></td><td><Priority p={c.priority} /></td><td>{c.got} / {c.max}</td><td style={{ color: c.level.color, fontWeight: 700 }}>{c.pct}%</td>
                    <td style={{ color: tone(c.gap) }}>{signed(c.gap)}</td><td style={{ color: tone(c.change) }}>{signed(c.change)}{c.change !== null ? <div className="meta">{steps(c)}</div> : null}</td><td className="l">{c.why.join('; ') || c.level.label}{c.priority && c.next ? <div className="meta">{day(c.next.date)}</div> : null}</td></tr>)}</tbody>
                </table>
                <div className="row"><button type="button" className="btn" onClick={() => print([s])}>🖨️ Print this student</button></div>
              </td></tr>}
            </Fragment> })}
            {!list.length && <tr><td colSpan={5} className="meta">No student to show.</td></tr>}
          </tbody>
        </table></div>
      </div>}

      {view === 'class' && <div className="card">
        <div className="row" style={{ marginTop: 0, justifyContent: 'space-between' }}><h3>Chapter average of each class</h3><button type="button" className="btn" disabled={!cmp.rows.length} onClick={printCompare}>🖨️ Print comparison</button></div>
        <div className="meta">Students are counted in the class of their latest test. Red is below the pass mark. Gap is the difference between the best and the lowest class.</div>
        <div className="tw"><table>
          <thead><tr><th className="l">Chapter</th>{cmp.batches.map(b => <th key={b}>{b}</th>)}<th>Gap</th><th>Lowest class</th></tr></thead>
          <tbody>{cmp.rows.map(r => <tr key={r.key}><td className="l"><b>{r.chapter}</b><div className="meta">{r.subject}</div></td>
            {cmp.batches.map(b => { const x = r.cells[b]; return x ? <td key={b} style={{ background: heat(x, passOf(b)) }}><b>{x.pct}%</b><div className="meta">{x.weak} of {x.n} weak</div></td> : <td key={b}>—</td> })}
            <td>{r.gap ?? '—'}</td><td>{r.lowest || '—'}</td></tr>)}
            {!cmp.rows.length && <tr><td colSpan={cmp.batches.length + 3} className="meta">No chapter to show.</td></tr>}</tbody>
        </table></div>
      </div>}

      {view === 'groups' && <div className="card">
        <div className="row" style={{ marginTop: 0, justifyContent: 'space-between' }}><h3>Students to teach together</h3><button type="button" className="btn" disabled={!groups.length} onClick={() => printGroups(groups)}>🖨️ Print {groups.length} group{groups.length === 1 ? '' : 's'}</button></div>
        <div className="meta">One group for each chapter, with every student below the pass mark in it. The largest group comes first.</div>
        <div className="tw"><table>
          <thead><tr><th className="l">Chapter</th><th>Students</th><th>Asked again</th><th className="l">Who, weakest first</th><th>Sheet</th></tr></thead>
          <tbody>{groups.map(g => <tr key={g.key}><td className="l"><b>{g.chapter}</b><div className="meta">{g.subject}</div></td><td><b>{g.list.length}</b></td><td>{nextText(g.next) || '—'}</td>
            <td className="l"><details><summary style={{ cursor: 'pointer' }}>Show names</summary>{g.list.map(x => `${x.name} (${x.pct}%)`).join(', ')}</details></td><td><button type="button" className="chip" onClick={() => printGroups([g])}>🖨️ Print</button></td></tr>)}
            {!groups.length && <tr><td colSpan={5} className="meta">No student is below the pass mark here.</td></tr>}</tbody>
        </table></div>
      </div>}

      {view === 'plan' && <MockTeacherPlan students={full.students} coming={coming} series={series} institute={institute} />}

      {view === 'needs' && <>
        <div className="card">
          <div className="row" style={{ marginTop: 0, justifyContent: 'space-between' }}><h3>What the teachers need to do</h3><button type="button" className="btn" disabled={!needs.withWeak} onClick={() => printNeeds(needs.subjects.filter(u => u.items.length))}>🖨️ Print a page for each subject</button></div>
          <div style={{ fontSize: 14, margin: '8px 0' }}><b>{needs.withWeak} of {needs.total}</b> students are below the pass mark in at least one chapter. <b>{needs.reteach}</b> chapter{needs.reteach === 1 ? ' needs' : 's need'} teaching again to a whole class{needs.reteach > 1 ? ' (each class counted separately)' : ''}.</div>
          <div className="meta"><b>Whole class</b>: at least half the class is weak, and 3 or more students. <b>Small group</b>: 3 or more students, under half the class. <b>One by one</b>: 1 or 2 students. If a whole class is weak, look at how the chapter was taught and at the question paper before blaming the students.</div>
          <div className="tw"><table>
            <thead><tr><th className="l">Subject</th><th>Average</th><th>Students weak in a chapter</th><th>Whole class</th><th>Small group</th><th>One by one</th></tr></thead>
            <tbody>{needs.subjects.map(u => <tr key={u.subject}><td className="l"><b>{u.subject}</b></td><td>{u.pct}%</td><td><b>{u.weakStudents}</b> of {u.students}</td>{['class', 'group', 'one'].map(k => <td key={k}>{u.items.filter(x => x.need === k).length || '—'}</td>)}</tr>)}
              {!needs.subjects.length && <tr><td colSpan={6} className="meta">No chapter to show.</td></tr>}</tbody>
          </table></div>
        </div>
        {needs.subjects.filter(u => u.items.length).map(u => <div className="card" key={u.subject}>
          <div className="row" style={{ marginTop: 0, justifyContent: 'space-between' }}><h3>{u.subject} teacher</h3><button type="button" className="chip" onClick={() => printNeeds([u])}>🖨️ Print</button></div>
          <div className="tw"><table>
            <thead><tr><th className="l">What to do</th><th>Class</th><th className="l">Chapter</th><th>Weak</th><th>Average</th><th>Asked again</th><th className="l">Students</th></tr></thead>
            <tbody>{u.items.map(x => <tr key={x.key}><td className="l"><span className="tag" style={{ color: NEED_TONE[x.need][0], background: NEED_TONE[x.need][1] }}>{NEED[x.need]}</span></td><td>{x.batch}</td><td className="l"><b>{x.chapter}</b></td><td><b>{x.weak.length}</b> of {x.n}</td><td>{x.pct}%</td><td>{nextText(x.next) || '—'}</td>
              <td className="l">{x.weak.length < 3 ? names(x.weak) : <details><summary style={{ cursor: 'pointer' }}>Show names</summary>{names(x.weak)}</details>}</td></tr>)}</tbody>
          </table></div>
        </div>)}
        {needs.help.length > 0 && <div className="card">
          <h3>Students who need the most help</h3>
          <div className="meta">Largest share of weak chapters first. A student weak in every subject may need help with reading, attendance or study habits, not only one chapter.</div>
          <div className="tw"><table>
            <thead><tr><th className="l">Student</th><th>Class</th><th>Weak chapters</th><th className="l">Where</th></tr></thead>
            <tbody>{needs.help.slice(0, 20).map(h => <tr key={h.sid}><td className="l"><b>{h.name}</b></td><td>{h.batch}</td><td><b>{h.weak}</b> of {h.chapters}</td><td className="l">{spreadText(h)}</td></tr>)}</tbody>
          </table></div>
          {needs.help.length > 20 && <div className="meta" style={{ marginTop: 6 }}>Showing 20 of {needs.help.length}. “Every student” lists them all.</div>}
        </div>}
      </>}
    </div>
  )
}
