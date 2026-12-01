// useRollAttendance.js — each Sainik student's attendance for the academic year so far, from the roll call (shared by Admit cards and Student results).
// null while loading (or when the roll-call table is missing); then { [studentId]: { pct, absent, days, streak, … } }.
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { academicYear, attendanceByStudent } from './lib/missionSainikRollcall'

let cache = null   // { at, key, value } — one fetch is shared by the screens opened within a minute
const todayISO = () => new Date().toLocaleDateString('en-CA')

export function useRollAttendance() {
  const [stats, setStats] = useState(null)
  useEffect(() => {
    let live = true
    const today = todayISO(), { from } = academicYear(today), key = from + '|' + today
    if (cache && cache.key === key && Date.now() - cache.at < 60000) { setStats(cache.value); return undefined } // eslint-disable-line react-hooks/set-state-in-effect
    ;(async () => {
      const rows = []
      for (let f = 0; ; f += 1000) {
        const { data, error } = await supabase.from('mission_sainik_rollcall').select('roll_date,student_id,status').gte('roll_date', from).lte('roll_date', today).range(f, f + 999)
        if (error) return
        rows.push(...data); if (data.length < 1000) break
      }
      const days = await supabase.from('mission_sainik_roll_days').select('roll_date,kind,title')
      const value = attendanceByStudent(rows, from, today, days.data || [])
      cache = { at: Date.now(), key, value }
      if (live) setStats(value)
    })().catch(() => {})
    return () => { live = false }
  }, [])
  return stats
}
