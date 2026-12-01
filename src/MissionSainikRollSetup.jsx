// MissionSainikRollSetup.jsx — admin side of the Roll call: a teacher for each group, holidays / extra working days, and the late cut-off.
import { useState } from 'react'
import { PX } from './premiumUI'
import { supabase } from './supabase'
import { teachersMap, offDayTitle } from './lib/missionSainikRollcall'

const box = { border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', padding: '14px 16px', marginBottom: 14 }
const head = { fontWeight: 800, color: PX.navy, fontSize: 15, marginBottom: 4 }
const sub = { fontSize: 12.5, color: PX.sub, margin: '0 0 10px' }
const fmt = d => { try { return new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) } catch { return d } }

export default function MissionSainikRollSetup({ groupNames, staffNames, teacherRows, offDays, reload, setMsg, settings, putSetting, currentUser, isMobile, today }) {
  const map = teachersMap(teacherRows)
  const [hDate, setHDate] = useState(today), [hTitle, setHTitle] = useState(''), [hKind, setHKind] = useState('holiday')
  const [late, setLate] = useState(settings?.rollcall_late_after || '')
  const [busy, setBusy] = useState(false)
  const field = { padding: isMobile ? '12px' : '8px 10px', borderRadius: 10, border: `1.5px solid ${PX.line}`, fontFamily: 'inherit', fontSize: isMobile ? 16 : 14, background: '#fff', minWidth: 0 }
  const names = [...new Set((staffNames || []).filter(Boolean))].sort((a, b) => a.localeCompare(b))

  const run = async (p, ok) => { setBusy(true); const { error } = await p; setBusy(false); if (error) return setMsg?.('❌ ' + error.message + ' (admins only; migration 20261229 must be run)'); if (ok) setMsg?.(ok); reload?.() }
  const addTeacher = (group, name) => name && run(supabase.from('mission_sainik_roll_teachers').upsert({ group_name: group, staff_name: name }, { onConflict: 'group_name,staff_name' }), `✅ ${name} added to ${group}.`)
  const delTeacher = (group, name) => run(supabase.from('mission_sainik_roll_teachers').delete().eq('group_name', group).eq('staff_name', name), `${name} removed from ${group}.`)
  const addDay = () => { if (!hDate) return; if (hKind === 'holiday' && !hTitle.trim()) return setMsg?.('Give the holiday a name (for example Diwali).'); run(supabase.from('mission_sainik_roll_days').upsert({ roll_date: hDate, kind: hKind, title: hTitle.trim(), set_by: currentUser?.name || '' }, { onConflict: 'roll_date' }), `✅ ${fmt(hDate)} saved.`); setHTitle('') }
  const delDay = d => run(supabase.from('mission_sainik_roll_days').delete().eq('roll_date', d), 'Removed.')
  const saveLate = async () => { if (late && !/^\d{1,2}:\d{2}$/.test(late)) return setMsg?.('Use the time as HH:MM, for example 09:30.'); if (await putSetting('rollcall_late_after', late || '')) setMsg?.(late ? `✅ Check-in after ${late} counts as Late.` : '✅ Late cut-off cleared.') }

  return (
    <div>
      <div style={box}>
        <div style={head}>👩‍🏫 Teacher of each group</div>
        <p style={sub}>Only the teachers listed for a group (and admins) can take that group’s roll. A group with nobody listed can be marked by any staff member.</p>
        {groupNames.map(gn => (
          <div key={gn} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '8px 0', borderTop: `1px dashed ${PX.line}` }}>
            <b style={{ width: 82 }}>{gn}</b>
            {(map[gn] || []).map(n => <span key={n} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', padding: '4px 10px', borderRadius: 99, background: PX.goldBg, fontSize: 13, fontWeight: 700 }}>{n}<button type="button" aria-label={`Remove ${n}`} disabled={busy} onClick={() => delTeacher(gn, n)} style={{ border: 0, background: 'transparent', cursor: 'pointer', fontWeight: 800, color: PX.bad }}>×</button></span>)}
            {!(map[gn] || []).length && <span style={{ color: PX.sub, fontSize: 13 }}>anyone</span>}
            <select aria-label={`Add a teacher to ${gn}`} style={{ ...field, marginLeft: 'auto', maxWidth: 200 }} value="" disabled={busy} onChange={e => addTeacher(gn, e.target.value)}>
              <option value="">＋ Add teacher…</option>{names.filter(n => !(map[gn] || []).includes(n)).map(n => <option key={n}>{n}</option>)}</select>
          </div>))}
      </div>

      <div style={box}>
        <div style={head}>🗓 Holidays and extra working days</div>
        <p style={sub}>Sundays are off automatically. Holidays and off days are left out of the attendance percentage and the “no roll taken” warnings. Add a <b>working day</b> for a Sunday class.</p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          <input type="date" aria-label="Date" style={field} value={hDate} onChange={e => setHDate(e.target.value)} />
          <select aria-label="Kind" style={field} value={hKind} onChange={e => setHKind(e.target.value)}><option value="holiday">Holiday / no class</option><option value="working">Extra working day</option></select>
          {hKind === 'holiday' && <input aria-label="Holiday name" style={{ ...field, flex: 1, minWidth: 150 }} placeholder="Name, e.g. Diwali" value={hTitle} onChange={e => setHTitle(e.target.value)} />}
          <button type="button" className="px-hbtn" disabled={busy} onClick={addDay}>＋ Add</button>
        </div>
        {[...(offDays || [])].sort((a, b) => b.roll_date.localeCompare(a.roll_date)).slice(0, 40).map(d => (
          <div key={d.roll_date} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 0', borderTop: `1px dashed ${PX.line}`, fontSize: 14 }}>
            <span style={{ width: 150 }}>{fmt(d.roll_date)}</span><b style={{ flex: 1 }}>{d.kind === 'working' ? 'Extra working day' : offDayTitle(d.roll_date, [d])}</b>
            <button type="button" className="px-hbtn" disabled={busy} onClick={() => delDay(d.roll_date)}>Remove</button></div>))}
        {!(offDays || []).length && <div style={{ color: PX.sub, fontSize: 13 }}>No holidays added yet.</div>}
      </div>

      <div style={box}>
        <div style={head}>⏰ Late cut-off for quick check-in</div>
        <p style={sub}>Students who check in (scan or GCC number) after this time are marked Late instead of Present. Leave empty to always mark Present.</p>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="time" aria-label="Late after" style={field} value={late} onChange={e => setLate(e.target.value)} />
          <button type="button" className="px-hbtn" onClick={saveLate}>Save</button></div>
      </div>
    </div>
  )
}
