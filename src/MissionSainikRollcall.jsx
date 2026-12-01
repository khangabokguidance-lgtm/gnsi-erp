// MissionSainikRollcall.jsx — "Roll call": take the daily roll of the Sainik students group by group (Sainik A–E).
// Groups come from Merit groups (saved there with "Use for Roll call"); the roll is saved per student per day in mission_sainik_rollcall.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSainikRoster } from './useSainikRoster'
import { PremiumCard, PX } from './premiumUI'
import { Pill } from './MissionSainikUI'
import { supabase } from './supabase'
import { downloadCsv } from './lib/missionSainikExport'
import { printPremium } from './lib/printPremium'
import { filterRoster } from './lib/missionSainikStudents'
import { SETTING_KEY, STATUSES, moveStudent, removeStudent, savedToSetting, parseGroups, groupsWithStudents, countStatuses, rowsToSave, marksFromRows, attendanceSummary, rollSheetRows } from './lib/missionSainikRollcall'

const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const TONE = { P: { bg: '#e8f5ee', fg: '#0f7a4c', line: '#0f7a4c' }, A: { bg: '#fdecea', fg: '#b42318', line: '#b42318' }, L: { bg: '#fff5e0', fg: '#9a5b00', line: '#9a5b00' } }
const niceDate = d => { try { return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) } catch { return d } }

export default function MissionSainikRollcall({ institute, isMobile, setMsg, today, settings, currentUser, onGo, canEdit, putSetting }) {
  const roster = useSainikRoster({ photos: false })
  const saved = useMemo(() => parseGroups(settings?.[SETTING_KEY]), [settings])
  const sainik = useMemo(() => filterRoster(roster || [], { view: 'sainik' }), [roster])   // Combined-course students are not part of the A–E groups
  const { groups, unplaced } = useMemo(() => groupsWithStudents(saved, sainik), [saved, sainik])
  const [find, setFind] = useState('')
  const [date, setDate] = useState(today)
  const [gi, setGi] = useState(0)
  const [marks, setMarks] = useState({})        // { studentId: 'P'|'A'|'L' } — this day, every group (saved + not yet saved)
  const [fromDb, setFromDb] = useState({})      // what is saved in the database for this day
  const [month, setMonth] = useState([])        // this month's saved rows, up to the chosen day
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!saved) return
    setLoading(true)
    const out = [], start = date.slice(0, 8) + '01'
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from('mission_sainik_rollcall').select('roll_date,student_id,group_name,status').gte('roll_date', start).lte('roll_date', date).range(from, from + 999)
      if (error) { setMsg?.('❌ Could not load the roll: ' + error.message + ' (migration 20261228 must be run)'); setLoading(false); return }
      out.push(...data); if (data.length < 1000) break
    }
    const day = marksFromRows(out.filter(r => r.roll_date === date))
    setMonth(out); setFromDb(day); setMarks(day); setLoading(false)
  }, [saved, date]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, [load]) // eslint-disable-line react-hooks/set-state-in-effect -- loads the day's roll

  const g = groups[Math.min(gi, Math.max(0, groups.length - 1))]
  const list = useMemo(() => g?.students || [], [g])
  const counts = countStatuses(list, marks)
  const dirty = list.some(s => (marks[String(s.id)] || '') !== (fromDb[String(s.id)] || ''))
  const absentDays = useMemo(() => Object.fromEntries(attendanceSummary(list, month).map(a => [String(a.id), a.absent])), [list, month])
  const set = (id, v) => setMarks(m => ({ ...m, [String(id)]: m[String(id)] === v ? undefined : v }))
  const allPresent = () => setMarks(m => { const n = { ...m }; list.forEach(s => { if (!n[String(s.id)]) n[String(s.id)] = 'P' }); return n })

  const save = async () => {
    const rows = rowsToSave(date, g.name, list, marks, currentUser?.name || '')
    if (!rows.length) return setMsg?.('Mark at least one student first.')
    setBusy(true)
    const { error } = await supabase.from('mission_sainik_rollcall').upsert(rows, { onConflict: 'roll_date,student_id' })
    // A mark that was removed is deleted, so the day shows exactly what is on the screen.
    const cleared = list.filter(s => !marks[String(s.id)] && fromDb[String(s.id)]).map(s => String(s.id))
    if (!error && cleared.length) await supabase.from('mission_sainik_rollcall').delete().eq('roll_date', date).in('student_id', cleared)
    setBusy(false)
    if (error) return setMsg?.('❌ ' + error.message + ' (migration 20261228 must be run)')
    setMsg?.(`✅ ${g.name} roll saved for ${niceDate(date)} — ${counts.P} present, ${counts.A} absent, ${counts.L} on leave.`)
    load()
  }
  // Admin: add an unplaced student to a group, move one to another group, or take one out. Saved at once; the roll already taken keeps its old group name.
  const edit = async (id, name, to) => {
    if (!putSetting) return
    const next = to === '' ? removeStudent(saved, id) : moveStudent(saved, id, to)
    if (await putSetting(SETTING_KEY, savedToSetting(next))) setMsg?.(to === '' ? `✅ ${name} taken out of the groups.` : `✅ ${name} is now in ${to}.`)
  }
  const csv = () => downloadCsv(`Mission_Sainik_roll_${g.name.replace(/\s+/g, '_')}_${date}.csv`, [['#', 'Name', 'GCC no.', 'Batch', 'Status'], ...rollSheetRows(list, marks)])
  const print = () => {
    const body = rollSheetRows(list, marks).map(r => `<tr><td>${r[0]}</td><td class="l"><b>${esc(r[1])}</b></td><td>${esc(r[2])}</td><td>${esc(r[3])}</td><td>${esc(r[4])}</td></tr>`).join('')
    printPremium(`<div class="title">Mission Sainik 2027 · Roll call · ${esc(g.name)}</div><div class="sub">${esc(niceDate(date))} · ${list.length} students · ${counts.P} present · ${counts.A} absent · ${counts.L} leave</div>
      <table class="t"><colgroup><col style="width:7%"><col style="width:43%"><col style="width:14%"><col style="width:16%"><col style="width:20%"></colgroup><thead><tr><th>#</th><th class="l">Student</th><th>GCC no.</th><th>Batch</th><th>Status</th></tr></thead><tbody>${body}</tbody></table>`,
    { title: 'Mission Sainik roll call', institute, docLabel: 'Mission Sainik roll call', official: true })
  }
  const field = { padding: isMobile ? '12px' : '9px 11px', borderRadius: 10, border: `1.5px solid ${PX.line}`, fontFamily: 'inherit', fontSize: isMobile ? 16 : 14, background: '#fff' }

  if (roster === null) return <PremiumCard title="Roll call" subtitle="Daily roll by merit group."><div style={{ padding: 20, color: PX.sub }}>Loading students…</div></PremiumCard>
  if (!saved) return (
    <PremiumCard title="Roll call" subtitle="Daily roll by merit group.">
      <div style={{ padding: 20, color: PX.sub, lineHeight: 1.6 }}>No groups are saved for the roll call yet. Open <b>Merit groups</b>, choose the test, and press <b>📌 Use for Roll call</b> (admins only). The groups then stay fixed from day to day.
        {onGo && <div style={{ marginTop: 12 }}><button className="px-hbtn" onClick={() => onGo('groups')}>Open Merit groups</button></div>}</div>
    </PremiumCard>)

  return (
    <PremiumCard title="Roll call" subtitle={`Daily roll by merit group · groups from ${saved.basis || 'Merit groups'}${saved.at ? ' (' + saved.at + ')' : ''}.`}
      right={<span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="px-hbtn" onClick={print}>🖨 Print</button><button className="px-hbtn" onClick={csv}>⬇ CSV</button></span>}>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginBottom: 12 }}>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: PX.sub }}>Date<input type="date" style={field} value={date} max={today} onChange={e => e.target.value && setDate(e.target.value)} /></label>
        <div style={{ fontSize: 14, fontWeight: 700, color: PX.navy, paddingBottom: 10 }}>{niceDate(date)}</div>
      </div>
      <div role="tablist" aria-label="Groups" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {groups.map((x, i) => {
          const c = countStatuses(x.students, marks), done = x.students.length > 0 && c.none === 0, on = i === gi
          return <button key={x.name} type="button" role="tab" aria-selected={on} onClick={() => setGi(i)}
            style={{ padding: '9px 14px', borderRadius: 99, border: `1.5px solid ${on ? PX.gold : PX.line}`, background: on ? PX.goldBg : '#fff', color: on ? PX.navy : PX.sub, fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit' }}>
            {x.name} <span style={{ fontWeight: 600 }}>{done ? '✓' : `${x.students.length - c.none}/${x.students.length}`}</span></button>
        })}
      </div>
      {loading ? <div style={{ padding: 20, color: PX.sub }}>Loading the roll…</div> : !g ? null : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
            <Pill tone="ok">{counts.P} present</Pill><Pill tone="warn">{counts.A} absent</Pill><Pill tone="info">{counts.L} leave</Pill>{counts.none > 0 && <Pill tone="info">{counts.none} not marked</Pill>}
            <span style={{ flex: 1 }} />
            <button type="button" className="px-hbtn" onClick={allPresent}>✅ Mark the rest present</button>
            <button type="button" className="px-hbtn" onClick={save} disabled={busy || !dirty} style={{ fontWeight: 800 }}>{busy ? 'Saving…' : dirty ? '💾 Save roll' : 'Saved'}</button>
          </div>
          <ol style={{ margin: 0, padding: 0, listStyle: 'none', border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden' }}>
            {list.map((s, i) => {
              const m = marks[String(s.id)]
              return (
                <li key={s.id} style={{ display: 'grid', gridTemplateColumns: isMobile ? '28px minmax(0,1fr)' : '34px minmax(0,1fr) auto', gap: 8, alignItems: 'center', padding: '8px 14px', borderBottom: `1px dashed ${PX.line}`, background: m ? TONE[m].bg + '55' : '#fff' }}>
                  <span style={{ color: PX.sub, fontWeight: 700 }}>{i + 1}</span>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere', fontSize: 14 }}><b>{s.name}</b><small style={{ display: 'block', color: PX.sub }}>{s.gcc || '—'} · {s.batch}{absentDays[String(s.id)] ? ` · absent ${absentDays[String(s.id)]} day${absentDays[String(s.id)] > 1 ? 's' : ''} this month` : ''}</small></span>
                  <span style={{ display: 'flex', gap: 6, gridColumn: isMobile ? '2' : 'auto', alignItems: 'center', flexWrap: 'wrap' }}>
                    {canEdit && <select aria-label={`Move ${s.name} to another group`} value="" onChange={e => e.target.value !== '' && edit(s.id, s.name, e.target.value === '__out' ? '' : e.target.value)}
                      style={{ ...field, padding: '0 6px', minHeight: isMobile ? 44 : 36, fontSize: 13, width: 92 }}>
                      <option value="">⇄ Move</option>{groups.filter(x => x.name !== g.name).map(x => <option key={x.name} value={x.name}>→ {x.name}</option>)}<option value="__out">✕ Take out</option></select>}
                    {STATUSES.map(([k, label]) => (
                      <button key={k} type="button" aria-pressed={m === k} aria-label={`${s.name}: ${label}`} onClick={() => set(s.id, k)}
                        style={{ minWidth: isMobile ? 48 : 40, minHeight: isMobile ? 44 : 36, padding: '0 10px', borderRadius: 10, fontWeight: 800, fontSize: 14, fontFamily: 'inherit', cursor: 'pointer',
                          border: `1.5px solid ${m === k ? TONE[k].line : PX.line}`, background: m === k ? TONE[k].bg : '#fff', color: m === k ? TONE[k].fg : PX.sub }}>{k}</button>))}
                  </span>
                </li>)
            })}
            {!list.length && <li style={{ padding: '12px 14px', color: PX.sub, fontSize: 13 }}>No students in this group.</li>}
          </ol>
          <p style={{ fontSize: 12.5, color: PX.sub, marginTop: 10 }}>P = present · A = absent · L = leave. Tap a button again to clear it. Each group is saved on its own.</p>
        </>)}
      {unplaced.length > 0 && (
        <div style={{ marginTop: 16, border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden' }}>
          <div style={{ padding: '10px 14px', background: PX.warnBg, color: PX.warn, fontWeight: 800, fontSize: 14 }}>Not in any group yet ({unplaced.length}){canEdit ? ' — add them to a group' : ' — ask an admin to add them'}</div>
          {unplaced.length > 8 && <div style={{ padding: '8px 14px' }}><input style={{ ...field, width: '100%', boxSizing: 'border-box' }} placeholder="Search name or GCC…" value={find} onChange={e => setFind(e.target.value)} /></div>}
          <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            {unplaced.filter(s => !find.trim() || (s.name + ' ' + (s.gcc || '')).toLowerCase().includes(find.trim().toLowerCase())).map(s => (
              <li key={s.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 8, alignItems: 'center', padding: '7px 14px', borderTop: `1px dashed ${PX.line}`, fontSize: 14 }}>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><b>{s.name}</b><small style={{ display: 'block', color: PX.sub }}>{s.gcc || '—'} · {s.batch}</small></span>
                {canEdit && <select aria-label={`Add ${s.name} to a group`} value="" onChange={e => e.target.value && edit(s.id, s.name, e.target.value)} style={{ ...field, padding: '0 8px', minHeight: isMobile ? 44 : 36, fontSize: 13 }}>
                  <option value="">＋ Add to…</option>{groups.map(x => <option key={x.name} value={x.name}>{x.name} ({x.students.length})</option>)}</select>}
              </li>))}
          </ul>
        </div>)}
    </PremiumCard>
  )
}
