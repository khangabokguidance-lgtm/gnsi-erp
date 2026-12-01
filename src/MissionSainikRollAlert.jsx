// MissionSainikRollAlert.jsx — Home card: which groups have not had today's roll taken yet (hidden on Sundays and holidays).
import { useEffect, useMemo, useState } from 'react'
import { PX } from './premiumUI'
import { supabase } from './supabase'
import { useSainikRoster } from './useSainikRoster'
import { SETTING_KEY, parseGroups, groupsNotMarked, combinedRollGroups, COMBINED_KEY, isOffDay, pendingReminderText, waShareLink } from './lib/missionSainikRollcall'

export default function MissionSainikRollAlert({ settings, today, onGo }) {
  const saved = useMemo(() => parseGroups(settings?.[SETTING_KEY]), [settings])
  const roster = useSainikRoster({ photos: false })
  const [state, setState] = useState(null)   // { off, rows } | null while loading
  useEffect(() => {
    if (!saved) return undefined
    let live = true
    ;(async () => {
      const [d, r] = await Promise.all([supabase.from('mission_sainik_roll_days').select('roll_date,kind,title').eq('roll_date', today), supabase.from('mission_sainik_rollcall').select('student_id').eq('roll_date', today).limit(2000)])
      if (live && !r.error) setState({ off: isOffDay(today, d.data || []), rows: r.data || [] })
    })().catch(() => {})
    return () => { live = false }
  }, [saved, today])
  if (!saved || !state || state.off || roster === null) return null
  const pending = groupsNotMarked([...saved.groups.map(g => ({ name: g.name, students: g.ids.map(id => ({ id })) })), ...combinedRollGroups(parseGroups(settings?.[COMBINED_KEY]), roster)], state.rows)
  const dateText = new Date(today + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  if (!pending.length) return <div style={{ padding: '10px 16px', borderRadius: 10, background: PX.okBg, color: PX.ok, fontWeight: 700, fontSize: 14, marginBottom: 14 }}>📋 Roll call: every group has been marked today. ✓</div>
  return (
    <div role="status" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', padding: '12px 16px', borderRadius: 10, background: PX.warnBg, border: `1px solid ${PX.goldLine}`, marginBottom: 14 }}>
      <span style={{ flex: 1, minWidth: 220, color: PX.warn, fontWeight: 700, fontSize: 14.5 }}>📋 Roll not taken yet today: <b>{pending.join(', ')}</b></span>
      <button type="button" className="px-hbtn" onClick={() => onGo?.('rollcall')} style={{ fontWeight: 800 }}>Take roll</button>
      <a className="px-hbtn" style={{ textDecoration: 'none' }} target="_blank" rel="noopener noreferrer" href={waShareLink(pendingReminderText(pending, dateText))}>💬 Remind on WhatsApp</a>
    </div>
  )
}
