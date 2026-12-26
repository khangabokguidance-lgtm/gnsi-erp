// MockTeacherPlan.jsx — Chapter Analysis → "Teacher plan": for every Sainik teacher, the groups they teach, the weak chapters
// of each group and the date to take each one. Time table: timetable_master (the standard schedule when it is not loaded).
// Groups: the Sainik A–E saved from Merit groups for the Roll call.
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { loadSainikRoster } from './useSainikRoster'
import { printPremium } from './lib/printPremium'
import { downloadCsv } from './lib/missionSainikExport'
import { SETTING_KEY, parseGroups, groupsWithStudents } from './lib/missionSainikRollcall'
import { NEED } from './lib/chapterAnalysis'
import { sainikTeachers, placeInGroups, teacherPlan } from './lib/teacherPlan'
import { flattenPeriods } from './timetableData'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
const day = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '—')
const names = list => list.map(x => `${x.name} (${x.pct}%)`).join(', ')
const asked = n => (n ? `PMT-${String(n.no).padStart(2, '0')}, ${day(n.date)}` : '—')
const TONE = { class: ['#991b1b', '#fee2e2'], group: ['#92400e', '#fef3c7'], one: ['#1e40af', '#dbeafe'] }
const seed = () => flattenPeriods().map(p => ({ class_name: p.batch, subject_name: p.subject, teacher_name: p.teacher_name, period_name: `${p.period_from}–${p.period_to}` }))

async function load() {
  const [tt, set, roster] = await Promise.all([
    supabase.from('timetable_master').select('class_name,subject_name,teacher_name,period_name'),
    supabase.from('mission_sainik_settings').select('value').eq('key', SETTING_KEY).maybeSingle(),
    loadSainikRoster({ photos: false }),
  ])
  if (set.error) throw set.error
  const live = tt.error ? [] : sainikTeachers(tt.data)
  const saved = parseGroups(set.data?.value)
  return { teachers: live.length ? live : sainikTeachers(seed()), standard: !live.length, groups: saved ? groupsWithStudents(saved, roster).groups : null }
}

export default function MockTeacherPlan({ students, coming, series, institute }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [who, setWho] = useState('')
  useEffect(() => {
    let live = true
    load().then(d => { if (live) setData(d) }, e => { if (live) setErr(e.message || String(e)) })
    return () => { live = false }
  }, [])
  const placed = useMemo(() => placeInGroups(students, data?.groups), [students, data])
  const plans = useMemo(() => (data?.teachers || []).map(t => ({ name: t.name, classes: teacherPlan(t, students, placed.of, coming, today()) })), [data, students, placed, coming])
  const shown = plans.filter(p => !who || p.name === who)

  if (err) return <div className="card" role="alert">❌ Could not load the teacher plan: {err}</div>
  if (!data) return <div className="card meta">⏳ Loading the time table and groups…</div>
  if (!data.groups) return <div className="card"><h3>Save the Sainik groups first</h3><div className="meta">The plan needs to know who is in Sainik A–E. Open Mission Sainik → Merit groups and save the groups for the Roll call, then come back.</div></div>

  const print = list => printPremium(list.map((p, i) => `<div style="${i ? 'page-break-before:always' : ''}"><div class="title">Teacher Plan — ${esc(p.name)}</div><div class="sub">${esc(series)}</div>${p.classes.map(c =>
    `<div class="box"><b>${esc(c.group)} · ${esc(c.subject)}</b> · ${esc(c.periods.join(', '))} · ${c.tested} of ${c.size} students with marks${c.pct === null ? '' : ` · average ${c.pct}%`}</div>${c.items.length
      ? `<table class="t"><tr><th>Date</th><th>What to do</th><th>Chapter</th><th>Weak</th><th>Asked again</th><th>Done</th></tr>${c.items.map(x => `<tr><td>${day(x.date)}</td><td style="text-align:left"><b>${NEED[x.need]}</b></td><td style="text-align:left"><b>${esc(x.chapter)}</b></td><td>${x.weak.length} of ${x.n}</td><td>${asked(x.next)}</td><td></td></tr><tr><td colspan="6" style="text-align:left"><small>${esc(names(x.weak))}</small></td></tr>`).join('')}</table>`
      : `<p>${c.tested ? 'No chapter is below the pass mark.' : 'No marks yet.'}</p>`}`).join('')}<p style="margin-top:24px">Teacher: ______________________ &nbsp;&nbsp; Signature: ______________________ &nbsp;&nbsp; Date: ______________</p></div>`).join(''),
  { title: 'Teacher Plan', institute: institute || undefined, docLabel: 'Teacher Plan' })

  const csv = () => downloadCsv('Teacher_plan.csv', [['Teacher', 'Group', 'Subject', 'Period', 'Date', 'What to do', 'Chapter', 'Weak', 'Students with marks', 'Asked again', 'Weak students'],
    ...shown.flatMap(p => p.classes.flatMap(c => c.items.map(x => [p.name, c.group, c.subject, c.periods.join(', '), x.date, NEED[x.need], x.chapter, x.weak.length, x.n, x.next ? asked(x.next) : '', names(x.weak)])))])

  return (<>
    <div className="card">
      <div className="row" style={{ marginTop: 0, justifyContent: 'space-between' }}>
        <h3>Teacher-wise plan</h3>
        <div className="row" style={{ marginTop: 0 }}>
          <select aria-label="Teacher" value={who} onChange={e => setWho(e.target.value)}><option value="">All teachers</option>{plans.map(p => <option key={p.name}>{p.name}</option>)}</select>
          <button type="button" className="btn" disabled={!shown.length} onClick={() => print(shown)}>🖨️ Print {who ? 'this plan' : 'a page for each teacher'}</button>
          <button type="button" className="chip" disabled={!shown.length} onClick={csv}>⬇ Excel (CSV)</button>
        </div>
      </div>
      <div className="meta">Each teacher’s Sainik groups from the time table. One weak chapter for each teaching day (Monday–Saturday): whole class first, then small groups, then one by one.</div>
      {data.standard && <div className="adv" style={{ margin: '10px 0 0' }}>No Sainik periods were found in HR → Timetable, so the standard time table is used.</div>}
    </div>
    {placed.unplaced.length > 0 && <div className="adv">{placed.unplaced.length} student{placed.unplaced.length === 1 ? ' with marks is' : 's with marks are'} not in any saved group and {placed.unplaced.length === 1 ? 'is' : 'are'} left out: {placed.unplaced.slice(0, 10).map(s => s.name).join(', ')}{placed.unplaced.length > 10 ? ` and ${placed.unplaced.length - 10} more` : ''}.</div>}
    {shown.map(p => <div className="card" key={p.name}>
      <div className="row" style={{ marginTop: 0, justifyContent: 'space-between' }}><h3>{p.name}</h3><button type="button" className="chip" onClick={() => print([p])}>🖨️ Print</button></div>
      {p.classes.map(c => <div key={c.group + c.subject} style={{ marginTop: 12 }}>
        <div><b>{c.group} · {c.subject}</b> <span className="meta">· {c.periods.join(', ')} · {c.tested} of {c.size} students with marks{c.pct === null ? '' : ` · average ${c.pct}%`}</span></div>
        {c.items.length ? <div className="tw"><table>
          <thead><tr><th>Date</th><th className="l">What to do</th><th className="l">Chapter</th><th>Weak</th><th>Asked again</th><th className="l">Students</th></tr></thead>
          <tbody>{c.items.map(x => <tr key={x.key}><td style={{ whiteSpace: 'nowrap' }}>{day(x.date)}</td><td className="l"><span className="tag" style={{ color: TONE[x.need][0], background: TONE[x.need][1] }}>{NEED[x.need]}</span></td><td className="l"><b>{x.chapter}</b></td><td><b>{x.weak.length}</b> of {x.n}</td><td>{asked(x.next)}</td>
            <td className="l">{x.weak.length < 3 ? names(x.weak) : <details><summary style={{ cursor: 'pointer' }}>Show names</summary>{names(x.weak)}</details>}</td></tr>)}</tbody>
        </table></div> : <div className="meta">{c.tested ? 'No chapter is below the pass mark.' : 'No marks yet for this group in this subject.'}</div>}
      </div>)}
    </div>)}
  </>)
}
