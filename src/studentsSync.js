// studentsSync.js — one way for every module to hear about student changes.
//
//  • announceStudentsUpdated(detail): tell the screens open in THIS tab ('gnsi:students-updated').
//  • startStudentsSyncBridge(supabase): turns real-time changes made on OTHER devices (students / hostel beds / admissions)
//    into that same event, so every screen that already listens also updates across computers and phones.
//    Needs the tables in Supabase's realtime list: supabase/migrations/20270121_students_realtime.sql.
export const STUDENTS_EVENT = 'gnsi:students-updated'
let lastLocal = 0

export function announceStudentsUpdated(detail = {}) {
  lastLocal = Date.now()
  try { window.dispatchEvent(new CustomEvent(STUDENTS_EVENT, { detail })) } catch { /* screens refresh on their next load */ }
}

const TABLES = ['students', 'hostel_allocations']

export function startStudentsSyncBridge(supabase, { delay = 700 } = {}) {
  let timer = null, tables = new Set()
  const flush = () => {
    timer = null
    const t = [...tables]; tables = new Set()
    // A change this tab just made already refreshed its own screens: skip the echo.
    if (Date.now() - lastLocal < 2500) return
    try { window.dispatchEvent(new CustomEvent(STUDENTS_EVENT, { detail: { type: 'remote', tables: t } })) } catch { /* ignore */ }
  }
  const onChange = table => () => { tables.add(table); clearTimeout(timer); timer = setTimeout(flush, delay) }   // a bulk change arrives as many rows: reload once
  // Any module announcing a change from this tab counts as local (so its own real-time echo is skipped).
  const markLocal = e => { if (e?.detail?.type !== 'remote') lastLocal = Date.now() }
  window.addEventListener(STUDENTS_EVENT, markLocal)
  let ch = null
  try {
    ch = supabase.channel('gnsi-students-sync')
    for (const t of TABLES) ch = ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, onChange(t))
    ch.subscribe()
  } catch (e) { console.warn('students sync bridge not started:', e?.message || e) }
  return () => { clearTimeout(timer); window.removeEventListener(STUDENTS_EVENT, markLocal); try { if (ch) supabase.removeChannel(ch) } catch { /* ignore */ } }
}
