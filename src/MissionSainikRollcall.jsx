// MissionSainikRollcall.jsx — "Roll call": the daily roll of the Sainik students, group by group (Sainik A–E).
// Groups come from Merit groups (saved there with "Use for Roll call"); the roll is one row per student per day in mission_sainik_rollcall.
// Pages: Take roll · Quick check-in · Absent today (parent messages) · Report (month, year heat-map, trend) · Setup (admin: teachers, holidays, late cut-off).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSainikRoster } from './useSainikRoster'
import { PremiumCard, PX } from './premiumUI'
import { Pill } from './MissionSainikUI'
import { supabase } from './supabase'
import { downloadCsv } from './lib/missionSainikExport'
import { printPremium } from './lib/printPremium'
import { filterRoster } from './lib/missionSainikStudents'
import {
  SETTING_KEY, STATUSES, STATUS_LABEL, LOW_ATTENDANCE, MESSAGE_LANGS, moveStudent, removeStudent, savedToSetting, parseGroups, groupsWithStudents, countStatuses, rowsToSave, marksFromRows, notesFromRows,
  attendanceSummary, absentStreaks, absentOnDay, parentMessage, waLink, waNumber, monthlyReport, lowAttendance, rollSummaryText, waShareLink, rollSheetRows, isOffDay, offDayTitle, workingDays, addDays,
  teachersMap, canMarkGroup, isLockedDay, combineSchoolStatuses,
} from './lib/missionSainikRollcall'
import { mergeQueue, loadQueue, saveQueue, isNetworkError } from './lib/missionSainikRollQueue'
import MissionSainikRollSetup from './MissionSainikRollSetup'
import MissionSainikRollHistory from './MissionSainikRollHistory'
import MissionSainikRollYear from './MissionSainikRollYear'
import MissionSainikRollCheckin from './MissionSainikRollCheckin'

const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const TONE = { P: { bg: '#e8f5ee', fg: '#0f7a4c', line: '#0f7a4c' }, A: { bg: '#fdecea', fg: '#b42318', line: '#b42318' }, D: { bg: '#fff8d6', fg: '#8a6a00', line: '#c99700' }, H: { bg: '#ffeedd', fg: '#a4520a', line: '#e98a3a' }, L: { bg: '#e9eef8', fg: '#33476f', line: '#7f93b8' } }
const niceDate = d => { try { return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) } catch { return d } }
const shortDate = d => { try { return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) } catch { return d } }
const T = 'mission_sainik_rollcall'
const upsertRows = async rows => { try { const { error } = await supabase.from(T).upsert(rows, { onConflict: 'roll_date,student_id' }); return error } catch (e) { return e } }   // → the error or null

export default function MissionSainikRollcall({ institute, isMobile, setMsg, today, settings, currentUser, onGo, canEdit, putSetting, staffNames = [] }) {
  const roster = useSainikRoster({ photos: false })
  // Keyed on the stored text, not the settings object: the settings refresh every minute and on window focus, and a new object must not reload the roll.
  const savedText = settings?.[SETTING_KEY]
  const saved = useMemo(() => parseGroups(savedText), [savedText])
  const sainik = useMemo(() => filterRoster(roster || [], { view: 'all' }), [roster])   // Sainik and Combined course students: one merit list, one set of groups
  const { groups, unplaced } = useMemo(() => groupsWithStudents(saved, sainik), [saved, sainik])
  const [find, setFind] = useState('')
  const [view, setView] = useState('roll')          // roll | checkin | absent | report | setup
  const [rview, setRview] = useState('month')       // month | year | trend
  const [minPct, setMinPct] = useState(LOW_ATTENDANCE)
  const [rg, setRg] = useState('all')
  const [date, setDate] = useState(today)
  const [gi, setGi] = useState(0)
  const [marks, setMarks] = useState({}), [notes, setNotes] = useState({})     // this day, every group (saved + not yet saved)
  const [fromDb, setFromDb] = useState({}), [notesDb, setNotesDb] = useState({})
  const [month, setMonth] = useState([])            // saved rows of the last 40 days up to the chosen day
  const [offDays, setOffDays] = useState([]), [teacherRows, setTeacherRows] = useState([])
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [showLog, setShowLog] = useState(false)
  const [queue, setQueue] = useState(() => loadQueue())
  const [lang, setLang] = useState('en'), [custom, setCustom] = useState(() => { try { return localStorage.getItem('ms_roll_custom_msg') || '' } catch { return '' } })
  const [qi, setQi] = useState(null)               // bulk parent messages: index of the next parent, null = not started
  const monthStart = date.slice(0, 8) + '01'
  const userName = currentUser?.name || ''
  const userNames = [currentUser?.name, currentUser?.matchName, currentUser?.username]
  const teachers = useMemo(() => teachersMap(teacherRows), [teacherRows])

  const loadMeta = useCallback(async () => {
    const [d, t] = await Promise.all([supabase.from('mission_sainik_roll_days').select('roll_date,kind,title'), supabase.from('mission_sainik_roll_teachers').select('group_name,staff_name')])
    if (!d.error) setOffDays(d.data || [])
    if (!t.error) setTeacherRows(t.data || [])
  }, [])
  useEffect(() => { loadMeta() }, [loadMeta]) // eslint-disable-line react-hooks/set-state-in-effect

  const dbRef = useRef({ marks: {}, notes: {} }), shownDate = useRef('')   // what the database said last time, and for which day
  const load = useCallback(async () => {
    if (!saved) return
    setLoading(true)
    const out = [], start = addDays(date, -40)   // 40 days back covers the month and the absent streaks
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from(T).select('roll_date,student_id,group_name,status,note').gte('roll_date', start).lte('roll_date', date).range(from, from + 999)
      if (error) { setMsg?.('❌ Could not load the roll: ' + error.message + ' (migrations 20261228 and 20261229 must be run)'); setLoading(false); return }
      out.push(...data); if (data.length < 1000) break
    }
    const day = out.filter(r => r.roll_date === date)
    // A reload (refresh, groups changed) never throws away marks the teacher has tapped but not saved yet on the same day.
    const dbMarks = marksFromRows(day), dbNotes = notesFromRows(day)
    const same = shownDate.current === date, oldM = dbRef.current.marks, oldN = dbRef.current.notes
    setMarks(prev => { const o = { ...dbMarks }; if (same) for (const k of Object.keys(prev)) if ((prev[k] || '') !== (oldM[k] || '')) o[k] = prev[k]; return o })
    setNotes(prev => { const o = { ...dbNotes }; if (same) for (const k of Object.keys(prev)) if ((prev[k] || '') !== (oldN[k] || '')) o[k] = prev[k]; return o })
    dbRef.current = { marks: dbMarks, notes: dbNotes }; shownDate.current = date
    setMonth(out); setFromDb(dbMarks); setNotesDb(dbNotes); setLoading(false)
  }, [saved, date]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load]) // eslint-disable-line react-hooks/set-state-in-effect -- loads the day's roll

  const g = groups[Math.min(gi, Math.max(0, groups.length - 1))]
  const list = useMemo(() => g?.students || [], [g])
  const counts = countStatuses(list, marks)
  const dirty = list.some(s => (marks[String(s.id)] || '') !== (fromDb[String(s.id)] || '') || (marks[String(s.id)] && (notes[String(s.id)] || '') !== (notesDb[String(s.id)] || '')))
  const off = offDayTitle(date, offDays)
  const locked = isLockedDay(date, today, canEdit)
  const allowed = !g || canMarkGroup(g.name, userNames, teachers, canEdit)
  const readOnly = locked || !allowed
  const why = locked ? 'This day is locked: only an admin can change the roll of a past day.' : !allowed ? `Only ${(teachers[g.name] || []).join(', ')} (or an admin) can take ${g.name}.` : ''
  const monthRows = useMemo(() => month.filter(r => r.roll_date >= monthStart), [month, monthStart])
  const absentDays = useMemo(() => Object.fromEntries(attendanceSummary(list, monthRows).map(a => [String(a.id), a.absent])), [list, monthRows])
  const streaks = useMemo(() => absentStreaks(month), [month])
  const absentList = useMemo(() => absentOnDay(groups, fromDb, streaks), [groups, fromDb, streaks])
  const report = useMemo(() => monthlyReport(groups, month, monthStart, date, streaks, offDays), [groups, month, monthStart, date, streaks, offDays])
  const shownReport = rg === 'all' ? report : report.filter(x => x.name === rg)
  const low = useMemo(() => lowAttendance(shownReport.flatMap(x => x.students.map(e => ({ ...e, group: x.name }))), Number(minPct) || 0), [shownReport, minPct])
  const dayAll = useMemo(() => countStatuses(groups.flatMap(x => x.students), marks), [groups, marks])
  const prevDay = useMemo(() => { const w = workingDays(addDays(date, -7), addDays(date, -1), offDays); return w[w.length - 1] || '' }, [date, offDays])
  const prevMissing = !!g && !!prevDay && prevDay >= addDays(today, -40) && !month.some(r => r.roll_date === prevDay && list.some(s => String(s.id) === String(r.student_id))) && list.length > 0
  const reachable = useMemo(() => absentList.filter(x => waNumber(x.student.phone)), [absentList])
  const msgFor = x => parentMessage(lang, x.student.name, niceDate(date), institute?.name || '', custom)

  const set = (id, v) => { if (!readOnly) setMarks(m => ({ ...m, [String(id)]: m[String(id)] === v ? undefined : v })) }
  const allPresent = () => { if (!readOnly) setMarks(m => { const n = { ...m }; list.forEach(s => { if (!n[String(s.id)]) n[String(s.id)] = 'P' }); return n }) }

  // ── Saving, with a phone-side queue when the network is down ──
  const syncQueue = useCallback(async (quiet) => {
    const q = loadQueue(); if (!q.length) return
    const error = await upsertRows(q)
    if (error) { if (!quiet && !isNetworkError(error)) setMsg?.('❌ Could not send the saved rolls: ' + (error.message || error)); return }
    saveQueue([]); setQueue([]); setMsg?.(`✅ ${q.length} roll entr${q.length === 1 ? 'y' : 'ies'} saved on this phone were sent.`); load()
  }, [load]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { syncQueue(true); const on = () => syncQueue(true); window.addEventListener('online', on); return () => window.removeEventListener('online', on) }, [syncQueue]) // eslint-disable-line react-hooks/set-state-in-effect -- sends rolls kept offline
  const save = async () => {
    const rows = rowsToSave(date, g.name, list, marks, userName, notes)
    if (!rows.length) return setMsg?.('Mark at least one student first.')
    setBusy(true)
    const error = await upsertRows(rows)
    if (error && isNetworkError(error)) { const q = mergeQueue(loadQueue(), rows); saveQueue(q); setQueue(q); setBusy(false); return setMsg?.(`📴 No network — ${g.name}’s roll is kept on this phone and will be sent when you are online.`) }
    // A mark that was removed is deleted, so the day shows exactly what is on the screen.
    const cleared = list.filter(s => !marks[String(s.id)] && fromDb[String(s.id)]).map(s => String(s.id))
    const removed = !error && cleared.length ? await supabase.from(T).delete().eq('roll_date', date).in('student_id', cleared) : null
    setBusy(false)
    if (error) return setMsg?.('❌ ' + error.message)
    if (removed?.error) return setMsg?.('❌ The roll was saved, but the removed marks could not be deleted: ' + removed.error.message)
    const c = countStatuses(list, marks)
    setMsg?.(`✅ ${g.name} roll saved for ${niceDate(date)} — ${c.P + c.D + c.H} present, ${c.A} absent, ${c.L} on leave.`)
    load()
  }
  // Fill the still-unmarked students from the main Attendance module (school-wide sessions of the same day).
  const fromSchool = async () => {
    const gccs = list.map(s => s.gcc).filter(Boolean)
    if (!gccs.length) return setMsg?.('These students have no GCC numbers to match.')
    setBusy(true)
    const ses = await supabase.from('attendance_sessions').select('id').eq('session_date', date)
    if (ses.error) { setBusy(false); return setMsg?.('❌ ' + ses.error.message) }
    const ids = (ses.data || []).map(x => x.id)
    const recs = []
    for (let i = 0; i < ids.length; i += 100) { const r = await supabase.from('attendance_records').select('gcc_no,status').in('session_id', ids.slice(i, i + 100)).in('gcc_no', gccs); if (!r.error) recs.push(...(r.data || [])) }
    setBusy(false)
    const by = {}; recs.forEach(r => { (by[String(r.gcc_no)] = by[String(r.gcc_no)] || []).push(r.status) })
    let n = 0; const next = { ...marks }
    list.forEach(s => { if (next[String(s.id)]) return; const st = combineSchoolStatuses(by[String(s.gcc)] || []); if (st) { next[String(s.id)] = st; n++ } })
    setMarks(next); setMsg?.(n ? `📥 ${n} student${n === 1 ? '' : 's'} filled from the school attendance of ${shortDate(date)}. Check them, then press Save.` : 'The school attendance has no records for these students on this day.')
  }
  // Any staff member can add an unplaced student to a group or move one; only an admin can take one out.
  // Saved at once (and logged); roll already taken keeps its old group name.
  const edit = async (id, name, to, from) => {
    if (!putSetting) return
    if (to === '' && !canEdit) return
    if (!window.confirm(to === '' ? `Take ${name} out of the groups?` : from ? `Move ${name} from ${from} to ${to}?` : `Add ${name} to ${to}?`)) return
    const next = to === '' ? removeStudent(saved, id) : moveStudent(saved, id, to)
    if (await putSetting(SETTING_KEY, savedToSetting(next))) setMsg?.(to === '' ? `✅ ${name} taken out of the groups.` : `✅ ${name} is now in ${to}.`)
  }

  const csv = () => downloadCsv(`Mission_Sainik_roll_${g.name.replace(/\s+/g, '_')}_${date}.csv`, [['#', 'Name', 'GCC no.', 'Batch', 'Status', 'Reason'], ...rollSheetRows(list, marks, notes)])
  const print = () => {
    const body = rollSheetRows(list, marks, notes).map(r => `<tr><td>${r[0]}</td><td class="l"><b>${esc(r[1])}</b></td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td>${esc(r[4])}</td><td class="l">${esc(r[5])}</td></tr>`).join('')
    printPremium(`<div class="title">Mission Sainik 2027 · Roll call · ${esc(g.name)}</div><div class="sub">${esc(niceDate(date))} · ${list.length} students · ${counts.P + counts.D + counts.H} present · ${counts.A} absent · ${counts.L} leave</div>
      <table class="t"><colgroup><col style="width:6%"><col style="width:34%"><col style="width:12%"><col style="width:14%"><col style="width:14%"><col style="width:20%"></colgroup><thead><tr><th>#</th><th class="l">Student</th><th>GCC no.</th><th>Batch</th><th>Status</th><th class="l">Reason</th></tr></thead><tbody>${body}</tbody></table>`,
    { title: 'Mission Sainik roll call', institute, docLabel: 'Mission Sainik roll call', official: true })
  }
  const shareLink = g ? waShareLink(rollSummaryText(g.name, niceDate(date), list, marks, institute?.name || '')) : ''
  const reportCsv = () => downloadCsv(`Mission_Sainik_attendance_${monthStart.slice(0, 7)}.csv`, [['Group', 'Name', 'GCC no.', 'Present', 'Late', 'Half day', 'Absent', 'Leave', 'Percent present', 'Absent in a row'],
    ...shownReport.flatMap(x => x.students.map(e => [x.name, e.name, e.gcc || '—', e.present, e.late, e.half, e.absent, e.leave, e.pct ?? '', e.streak || '']))])
  const reportPrint = () => {
    const tbl = x => `<div style="break-inside:avoid-page;margin:0 0 14px"><div style="display:flex;justify-content:space-between;border-bottom:2px solid #132a4f;margin-bottom:4px"><b style="font-size:15px">${esc(x.name)}</b><span style="font-size:11px">${x.days} roll days of ${x.expected} working days</span></div>
      <table class="t"><thead><tr><th class="l">Student</th><th>GCC no.</th><th>Present</th><th>Late</th><th>Half</th><th>Absent</th><th>Leave</th><th>%</th></tr></thead><tbody>${x.students.map(e => `<tr><td class="l"><b>${esc(e.name)}</b></td><td>${esc(e.gcc || '—')}</td><td>${e.present}</td><td>${e.late}</td><td>${e.half}</td><td>${e.absent}</td><td>${e.leave}</td><td>${e.pct ?? '—'}</td></tr>`).join('')}</tbody></table></div>`
    printPremium(`<div class="title">Mission Sainik 2027 · Attendance report</div><div class="sub">${esc(niceDate(monthStart))} to ${esc(niceDate(date))}${rg === 'all' ? '' : ' · ' + esc(rg)} · holidays and Sundays left out · leave not counted in the percentage</div>${shownReport.map(tbl).join('')}`,
      { title: 'Mission Sainik attendance report', institute, docLabel: 'Mission Sainik attendance report', official: true })
  }
  const absentPrint = () => printPremium(`<div class="title">Mission Sainik 2027 · Absent list</div><div class="sub">${esc(niceDate(date))} · ${absentList.length} absent</div>
    <table class="t"><thead><tr><th>#</th><th class="l">Student</th><th>Group</th><th>Phone</th><th class="l">Reason</th><th>Days in a row</th></tr></thead><tbody>${absentList.map((x, i) => `<tr><td>${i + 1}</td><td class="l"><b>${esc(x.student.name)}</b></td><td>${esc(x.group)}</td><td>${esc(x.student.phone || '—')}</td><td class="l">${esc(notesDb[String(x.student.id)] || '')}</td><td>${x.streak}</td></tr>`).join('')}</tbody></table>`,
    { title: 'Mission Sainik absent list', institute, docLabel: 'Mission Sainik absent list', official: true })
  const field = { padding: isMobile ? '12px' : '9px 11px', borderRadius: 10, border: `1.5px solid ${PX.line}`, fontFamily: 'inherit', fontSize: isMobile ? 16 : 14, background: '#fff' }
  const tab = (k, l, cur, setCur) => <button key={k} type="button" role="tab" aria-selected={cur === k} onClick={() => setCur(k)}
    style={{ padding: '9px 16px', borderRadius: 99, border: `1.5px solid ${cur === k ? PX.gold : PX.line}`, background: cur === k ? PX.goldBg : '#fff', color: cur === k ? PX.navy : PX.sub, fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>

  if (roster === null) return <PremiumCard title="Roll call" subtitle="Daily roll by merit group."><div style={{ padding: 20, color: PX.sub }}>Loading students…</div></PremiumCard>
  if (!saved) return (
    <PremiumCard title="Roll call" subtitle="Daily roll by merit group.">
      <div style={{ padding: 20, color: PX.sub, lineHeight: 1.6 }}>No groups are saved for the roll call yet. Open <b>Merit groups</b>, choose the test, and press <b>📌 Use for Roll call</b> (admins only). The groups then stay fixed from day to day.
        {onGo && <div style={{ marginTop: 12 }}><button className="px-hbtn" onClick={() => onGo('groups')}>Open Merit groups</button></div>}</div>
    </PremiumCard>)

  return (
    <PremiumCard title="Roll call" subtitle={`Daily roll by merit group · groups from ${saved.basis || 'Merit groups'}${saved.at ? ' (' + saved.at + ')' : ''}.`}
      right={view === 'roll' || view === 'report' || view === 'absent' ? <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="px-hbtn" onClick={view === 'report' ? reportPrint : view === 'absent' ? absentPrint : print}>🖨 Print</button>
        {view !== 'absent' && <button className="px-hbtn" onClick={view === 'report' ? reportCsv : csv}>⬇ CSV</button>}</span> : null}>
      {queue.length > 0 && <div role="status" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '9px 12px', borderRadius: 10, background: PX.warnBg, color: PX.warn, fontWeight: 700, fontSize: 13.5, marginBottom: 12 }}>
        📴 {queue.length} roll entr{queue.length === 1 ? 'y is' : 'ies are'} waiting on this phone to be sent.<span style={{ flex: 1 }} />
        <button type="button" className="px-hbtn" onClick={() => syncQueue(false)}>Send now</button>
        <button type="button" className="px-hbtn" onClick={() => { if (window.confirm('Throw away the unsent roll entries on this phone?')) { saveQueue([]); setQueue([]) } }}>Discard</button></div>}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginBottom: 12 }}>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: PX.sub }}>Date<input type="date" style={field} value={date} max={today} onChange={e => e.target.value && setDate(e.target.value)} /></label>
        <div style={{ fontSize: 14, fontWeight: 700, color: PX.navy, paddingBottom: 10 }}>{niceDate(date)}{date === today ? ' · today' : ''}</div>
      </div>
      {off && <div role="status" style={{ padding: '9px 12px', borderRadius: 10, background: PX.warnBg, color: PX.warn, fontWeight: 700, fontSize: 13.5, marginBottom: 12 }}>🏖 {off}: no class. A roll marked on this day is not counted in the attendance percentage{canEdit ? ' (to hold a class, add an extra working day in Setup)' : ''}.</div>}
      <div role="tablist" aria-label="Roll call pages" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {tab('roll', '📋 Take roll', view, setView)}{tab('checkin', '📷 Quick check-in', view, setView)}{tab('absent', `📞 Absent${absentList.length ? ' (' + absentList.length + ')' : ''}`, view, setView)}{tab('report', '📊 Reports', view, setView)}{canEdit && tab('setup', '⚙ Setup', view, setView)}
      </div>

      {view === 'setup' && canEdit && <MissionSainikRollSetup groupNames={groups.map(x => x.name)} staffNames={staffNames} teacherRows={teacherRows} offDays={offDays} reload={loadMeta} setMsg={setMsg} settings={settings} putSetting={putSetting} currentUser={currentUser} isMobile={isMobile} today={today} />}

      {view === 'checkin' && <MissionSainikRollCheckin groups={groups} today={today} date={date} lateAfter={settings?.rollcall_late_after || ''} userName={userName} userNames={userNames} teachers={teachers} isAdmin={canEdit} setMsg={setMsg} institute={institute} isMobile={isMobile} onSaved={load} offTitle={isOffDay(today, offDays) ? offDayTitle(today, offDays) : ''} />}

      {view === 'absent' && (loading ? <div style={{ padding: 20, color: PX.sub }}>Loading…</div> : !absentList.length ? <div style={{ padding: 20, color: PX.sub }}>No student is saved as absent on {niceDate(date)}. Save the roll first, then come back here.</div> : (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end', marginBottom: 10 }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: PX.sub }}>Message language<select style={field} value={lang} onChange={e => { setLang(e.target.value); setQi(null) }}>{MESSAGE_LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
            {reachable.length > 0 && (qi === null
              ? <button type="button" className="px-hbtn" style={{ fontWeight: 800 }} onClick={() => setQi(0)}>💬 Message all {reachable.length} parents, one by one</button>
              : qi >= reachable.length
                ? <><Pill tone="ok">All {reachable.length} opened ✓</Pill><button type="button" className="px-hbtn" onClick={() => setQi(null)}>Start again</button></>
                : <><a className="px-hbtn" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', fontWeight: 800 }} href={waLink(reachable[qi].student.phone, msgFor(reachable[qi]))} onClick={() => setQi(qi + 1)}>💬 {qi + 1}/{reachable.length} · {reachable[qi].student.name} ▶</a><button type="button" className="px-hbtn" onClick={() => setQi(qi + 1)}>Skip</button><button type="button" className="px-hbtn" onClick={() => setQi(null)}>Stop</button></>)}
          </div>
          {lang === 'custom' && <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: PX.sub, marginBottom: 10 }}>Your message — use {'{name}'}, {'{date}'} and {'{school}'}; it is remembered on this phone (write it in Manipuri, Hindi or any language)
            <textarea rows={3} style={{ ...field, fontWeight: 400 }} value={custom} onChange={e => { setCustom(e.target.value); try { localStorage.setItem('ms_roll_custom_msg', e.target.value) } catch { /* private mode */ } }} /></label>}
          <p style={{ fontSize: 13, color: PX.sub, marginTop: 0 }}>Each button opens WhatsApp with the message ready; you press send. Students with no usable phone number are skipped. A red badge means absent several days in a row.</p>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden' }}>
            {absentList.map(x => {
              const wa = waLink(x.student.phone, msgFor(x))
              return (
                <li key={x.student.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 8, alignItems: 'center', padding: '9px 14px', borderBottom: `1px dashed ${PX.line}` }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere', fontSize: 14 }}><b>{x.student.name}</b>
                    {x.streak >= 3 && <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 99, background: PX.badBg, color: PX.bad, fontSize: 11.5, fontWeight: 800 }}>{x.streak} days in a row</span>}
                    <small style={{ display: 'block', color: PX.sub }}>{x.group} · {x.student.gcc || '—'} · {waNumber(x.student.phone) ? x.student.phone : 'no phone number'}{notesDb[String(x.student.id)] ? ` · “${notesDb[String(x.student.id)]}”` : ''}</small></span>
                  <span style={{ display: 'flex', gap: 6 }}>
                    {wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className="px-hbtn" style={{ textDecoration: 'none' }}>💬 WhatsApp</a> : null}
                    {waNumber(x.student.phone) ? <a href={'tel:+' + waNumber(x.student.phone)} className="px-hbtn" style={{ textDecoration: 'none' }}>📞 Call</a> : null}
                  </span>
                </li>)
            })}
          </ul>
        </>))}

      {view === 'report' && (loading ? <div style={{ padding: 20, color: PX.sub }}>Loading…</div> : (
        <>
          <div role="tablist" aria-label="Report pages" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>{tab('month', 'This month', rview, setRview)}{tab('year', 'Year heat-map', rview, setRview)}{tab('trend', 'Weekly trend', rview, setRview)}</div>
          {rview !== 'month' ? <MissionSainikRollYear groups={groups} offDays={offDays} date={date} isMobile={isMobile} mode={rview === 'trend' ? 'trend' : 'heat'} /> : (
            <>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginBottom: 12 }}>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: PX.sub }}>Group<select style={field} value={rg} onChange={e => setRg(e.target.value)}><option value="all">All groups</option>{groups.map(x => <option key={x.name}>{x.name}</option>)}</select></label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: PX.sub }}>Flag below (% present)<input type="number" min="0" max="100" style={{ ...field, width: 110 }} value={minPct} onChange={e => setMinPct(e.target.value)} /></label>
                <span style={{ fontSize: 13, color: PX.sub, paddingBottom: 10 }}>{niceDate(monthStart)} to {niceDate(date)} · holidays and Sundays left out · leave not counted</span>
              </div>
              <div style={{ display: 'grid', gap: 12, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit,minmax(150px,1fr))', marginBottom: 14 }}>
                {shownReport.map(x => { const t = x.students.filter(e => e.pct != null), avg = t.length ? Math.round(t.reduce((n, e) => n + e.pct, 0) / t.length * 10) / 10 : null
                  return <div key={x.name} style={{ border: `1px solid ${PX.line}`, borderRadius: 12, padding: '10px 12px', background: '#fff' }}><div style={{ fontSize: 12, color: PX.sub, fontWeight: 700 }}>{x.name}</div><div style={{ fontSize: 22, fontWeight: 800, color: PX.navy }}>{avg == null ? '—' : avg + '%'}</div><div style={{ fontSize: 12, color: PX.sub }}>average · roll taken on {x.days} of {x.expected} working days</div></div> })}
              </div>
              {shownReport.some(x => x.missing.length) && <div role="alert" style={{ padding: '10px 14px', borderRadius: 10, background: PX.badBg, color: PX.bad, fontSize: 13.5, marginBottom: 12 }}>
                <b>⚠ Working days with no roll taken</b>
                {shownReport.filter(x => x.missing.length).map(x => <div key={x.name} style={{ marginTop: 4 }}>{x.name}: {x.missing.map(d => <button key={d} type="button" onClick={() => { setDate(d); setGi(groups.findIndex(q => q.name === x.name)); setView('roll') }} style={{ marginRight: 6, padding: '2px 8px', borderRadius: 99, border: `1px solid ${PX.bad}`, background: '#fff', color: PX.bad, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{shortDate(d)}</button>)}</div>)}
                <div style={{ fontSize: 12, marginTop: 6 }}>Tap a date to open it{canEdit ? '; as an admin you can fill it in' : '. Only an admin can fill in a past day'}. If it was a holiday, add it in Setup.</div></div>}
              {!shownReport.some(x => x.days) ? <div style={{ padding: 20, color: PX.sub }}>No roll has been saved this month yet.</div> : (
                <>
                  <div style={{ fontWeight: 800, color: PX.navy, margin: '4px 0 6px' }}>Below {Number(minPct) || 0}% ({low.length})</div>
                  {low.length ? <ul style={{ margin: '0 0 16px', padding: 0, listStyle: 'none', border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden' }}>
                    {low.map(e => <li key={e.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 8, padding: '8px 14px', borderBottom: `1px dashed ${PX.line}`, fontSize: 14 }}>
                      <span style={{ overflowWrap: 'anywhere' }}><b>{e.name}</b><small style={{ display: 'block', color: PX.sub }}>{e.group} · {e.gcc || '—'} · present {e.present}{e.late ? ` (late ${e.late})` : ''}, absent {e.absent}{e.half ? `, half ${e.half}` : ''}, leave {e.leave}{e.streak >= 3 ? ` · ${e.streak} days absent in a row` : ''}</small></span>
                      <b style={{ color: PX.bad }}>{e.pct}%</b></li>)}</ul> : <p style={{ color: PX.ok, marginTop: 0 }}>Everyone is at or above {Number(minPct) || 0}%.</p>}
                  {shownReport.map(x => (
                    <div key={x.name} style={{ border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden', marginBottom: 12 }}>
                      <div style={{ padding: '9px 14px', background: PX.navy, color: '#fff', fontWeight: 800 }}>{x.name} <span style={{ fontWeight: 500, fontSize: 12, opacity: 0.9 }}>· {x.days} roll days</span></div>
                      <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
                        <thead><tr style={{ textAlign: 'left', color: PX.sub, fontSize: 12 }}><th style={{ padding: '6px 14px' }}>Student</th><th>P</th><th>Late</th><th>Half</th><th>A</th><th>L</th><th style={{ paddingRight: 14 }}>%</th></tr></thead>
                        <tbody>{x.students.map(e => <tr key={e.id} style={{ borderTop: `1px dashed ${PX.line}` }}><td style={{ padding: '6px 14px' }}><b>{e.name}</b></td><td>{e.present}</td><td>{e.late}</td><td>{e.half}</td><td>{e.absent}</td><td>{e.leave}</td><td style={{ paddingRight: 14, fontWeight: 800, color: e.pct != null && e.pct < (Number(minPct) || 0) ? PX.bad : PX.ink }}>{e.pct ?? '—'}</td></tr>)}</tbody></table></div>
                    </div>))}
                </>)}
            </>)}
        </>))}

      {view === 'roll' && <>
        <div role="tablist" aria-label="Groups" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {groups.map((x, i) => {
            const c = countStatuses(x.students, marks), done = x.students.length > 0 && c.none === 0, on = i === gi
            return <button key={x.name} type="button" role="tab" aria-selected={on} onClick={() => setGi(i)}
              style={{ padding: '9px 14px', borderRadius: 99, border: `1.5px solid ${on ? PX.gold : PX.line}`, background: on ? PX.goldBg : '#fff', color: on ? PX.navy : PX.sub, fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>
              {x.name} <span style={{ fontWeight: 600 }}>{done ? '✓' : `${x.students.length - c.none}/${x.students.length}`}</span></button>
          })}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}><Pill tone="info">All groups: {dayAll.P + dayAll.D + dayAll.H} present · {dayAll.A} absent · {dayAll.L} leave{dayAll.none ? ` · ${dayAll.none} not marked` : ''}</Pill></div>
        {loading ? <div style={{ padding: 20, color: PX.sub }}>Loading the roll…</div> : !g ? null : (
          <>
            {why && <div role="status" style={{ padding: '9px 12px', borderRadius: 10, background: PX.badBg, color: PX.bad, fontWeight: 700, fontSize: 13.5, marginBottom: 12 }}>🔒 {why}</div>}
            {prevMissing && !off && <div role="status" style={{ padding: '9px 12px', borderRadius: 10, background: PX.warnBg, color: PX.warn, fontWeight: 700, fontSize: 13.5, marginBottom: 12 }}>⚠ No roll was taken for {g.name} on the previous working day ({niceDate(prevDay)}). {canEdit ? <button type="button" className="px-hbtn" onClick={() => setDate(prevDay)}>Open that day</button> : 'Ask an admin to fill it in.'}</div>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
              <Pill tone="ok">{counts.P + counts.D + counts.H} present</Pill>{counts.D > 0 && <Pill tone="warn">{counts.D} late</Pill>}{counts.H > 0 && <Pill tone="warn">{counts.H} half day</Pill>}<Pill tone="warn">{counts.A} absent</Pill><Pill tone="info">{counts.L} leave</Pill>{counts.none > 0 && <Pill tone="info">{counts.none} not marked</Pill>}
              <span style={{ flex: 1 }} />
              <button type="button" className="px-hbtn" onClick={allPresent} disabled={readOnly}>✅ Mark the rest present</button>
              <button type="button" className="px-hbtn" onClick={fromSchool} disabled={readOnly || busy} title="Fill the unmarked students from the school Attendance module">📥 From school attendance</button>
              <button type="button" className="px-hbtn" onClick={save} disabled={busy || !dirty || readOnly} style={{ fontWeight: 800 }}>{busy ? 'Saving…' : dirty ? '💾 Save roll' : 'Saved'}</button>
              {counts.none < list.length && <a href={shareLink} target="_blank" rel="noopener noreferrer" className="px-hbtn" style={{ textDecoration: 'none', fontWeight: 800, ...(!dirty ? { background: PX.okBg, color: PX.ok, borderColor: PX.ok } : {}) }} title="Opens WhatsApp with the roll summary; choose the group to send it to">💬 Send to WhatsApp group</a>}
              <button type="button" className="px-hbtn" onClick={() => setShowLog(v => !v)}>🕘 History</button>
            </div>
            {showLog && <div style={{ marginBottom: 12 }}><MissionSainikRollHistory date={date} group={g.name} students={list} /></div>}
            <ol style={{ margin: 0, padding: 0, listStyle: 'none', border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden' }}>
              {list.map((s, i) => {
                const m = marks[String(s.id)]
                return (
                  <li key={s.id} style={{ display: 'grid', gridTemplateColumns: isMobile ? '28px minmax(0,1fr)' : '34px minmax(0,1fr) auto', gap: 8, alignItems: 'center', padding: '8px 14px', borderBottom: `1px dashed ${PX.line}`, background: m ? TONE[m].bg + '55' : '#fff' }}>
                    <span style={{ color: PX.sub, fontWeight: 700 }}>{i + 1}</span>
                    <span style={{ minWidth: 0, overflowWrap: 'anywhere', fontSize: 14 }}><b>{s.name}</b><small style={{ display: 'block', color: PX.sub }}>{s.gcc || '—'} · {s.batch}{absentDays[String(s.id)] ? ` · absent ${absentDays[String(s.id)]} day${absentDays[String(s.id)] > 1 ? 's' : ''} this month` : ''}</small>
                      {m && m !== 'P' && <input aria-label={`Reason for ${s.name}`} disabled={readOnly} maxLength={120} placeholder={`Reason (${STATUS_LABEL[m].toLowerCase()})`} value={notes[String(s.id)] || ''} onChange={e => setNotes(n => ({ ...n, [String(s.id)]: e.target.value }))}
                        style={{ ...field, marginTop: 4, padding: '5px 8px', fontSize: 13, width: '100%', boxSizing: 'border-box' }} />}</span>
                    <span style={{ display: 'flex', gap: 6, gridColumn: isMobile ? '2' : 'auto', alignItems: 'center', flexWrap: 'wrap' }}>
                      {putSetting && groups.length > 1 && <select aria-label={`Move ${s.name} to another group`} title="Move this student to another group" value="" onChange={e => e.target.value !== '' && edit(s.id, s.name, e.target.value === '__out' ? '' : e.target.value, g.name)}
                        style={{ ...field, padding: '0 6px', minHeight: isMobile ? 44 : 36, fontSize: 13, width: 92 }}>
                        <option value="">⇄ Move</option>{groups.filter(x => x.name !== g.name).map(x => <option key={x.name} value={x.name}>→ {x.name}</option>)}{canEdit && <option value="__out">✕ Take out</option>}</select>}
                      {STATUSES.map(([k, label]) => (
                        <button key={k} type="button" aria-pressed={m === k} aria-label={`${s.name}: ${label}`} title={label} disabled={readOnly} onClick={() => set(s.id, k)}
                          style={{ minWidth: isMobile ? 44 : 38, minHeight: isMobile ? 44 : 36, padding: '0 8px', borderRadius: 10, fontWeight: 800, fontSize: 14, fontFamily: 'inherit', cursor: readOnly ? 'not-allowed' : 'pointer', opacity: readOnly && m !== k ? 0.55 : 1,
                            border: `1.5px solid ${m === k ? TONE[k].line : PX.line}`, background: m === k ? TONE[k].bg : '#fff', color: m === k ? TONE[k].fg : PX.sub }}>{k}</button>))}
                    </span>
                  </li>)
              })}
              {!list.length && <li style={{ padding: '12px 14px', color: PX.sub, fontSize: 13 }}>No students in this group.</li>}
            </ol>
            <p style={{ fontSize: 12.5, color: PX.sub, marginTop: 10 }}>P present · A absent · D late (counts present) · H half day (counts half) · L leave (not counted). Tap again to clear. A reason box opens for every status except P. Each group is saved on its own.</p>
          </>)}
        {unplaced.length > 0 && (
          <div style={{ marginTop: 16, border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden' }}>
            <div style={{ padding: '10px 14px', background: PX.warnBg, color: PX.warn, fontWeight: 800, fontSize: 14 }}>Not in any group yet ({unplaced.length}){putSetting ? ' — add them to a group' : ''}</div>
            {unplaced.length > 8 && <div style={{ padding: '8px 14px' }}><input style={{ ...field, width: '100%', boxSizing: 'border-box' }} placeholder="Search name or GCC…" value={find} onChange={e => setFind(e.target.value)} /></div>}
            <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
              {unplaced.filter(s => !find.trim() || (s.name + ' ' + (s.gcc || '')).toLowerCase().includes(find.trim().toLowerCase())).map(s => (
                <li key={s.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 8, alignItems: 'center', padding: '7px 14px', borderTop: `1px dashed ${PX.line}`, fontSize: 14 }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{s.name}</b><small style={{ display: 'block', color: PX.sub }}>{s.gcc || '—'} · {s.batch}</small></span>
                  {putSetting && <select aria-label={`Add ${s.name} to a group`} value="" onChange={e => e.target.value && edit(s.id, s.name, e.target.value)} style={{ ...field, padding: '0 8px', minHeight: isMobile ? 44 : 36, fontSize: 13 }}>
                    <option value="">＋ Add to…</option>{groups.map(x => <option key={x.name} value={x.name}>{x.name} ({x.students.length})</option>)}</select>}
                </li>))}
            </ul>
          </div>)}
      </>}
    </PremiumCard>
  )
}
