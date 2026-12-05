// useSainikRoster.js — loads the Mission Sainik student roster (every Sainik student + the Combined course) once per screen.
// Shared by Students, Admit cards, Mock marks and Certificates.
import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { getActiveStudents } from './studentQueries'
import { sainikRoster, withGuests, parseGuests, GUESTS_KEY } from './lib/missionSainikStudents'
import { CLASS_DEFS } from './lib/studentClass'
import { RESULT_CLASSES_KEY, applyResultClasses, parseSetting, toResultClasses } from './lib/resultClasses'

export const CLASS_LABELS = Object.fromEntries(CLASS_DEFS.map(d => [d.key, d.label]))
// the old class division for results (see lib/resultClasses.js), or null
export async function loadResultClasses() {
  try { const { data } = await supabase.from('mission_sainik_settings').select('value').eq('key', RESULT_CLASSES_KEY).maybeSingle(); return parseSetting(data?.value) } catch { return null }
}

const PHOTO_BUCKET = 'gnsi'

// Students keep photos in private storage (photo_path); turn them into temporary viewing links, in memory only.
export async function withPhotoLinks(rows) {
  const need = rows.filter(r => r.photoPath && !r.photo)
  if (!need.length) return rows
  try {
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(need.map(r => r.photoPath), 86400)
    if (error || !data) return rows
    const by = new Map(data.filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]))
    return rows.map(r => (r.photoPath && !r.photo && by.get(r.photoPath) ? { ...r, photo: by.get(r.photoPath) } : r))
  } catch { return rows }
}

// saved results → Achiever / Champion / Leader only (results are given out in these three classes); others in stored.outside
export async function toSainikClasses(stored) {
  const r = toResultClasses(stored?.rows || [], await loadResultClasses(), CLASS_LABELS)
  return { ...stored, rows: r.rows, outside: r.outside, previous: r.previous }
}

export async function loadSainikRoster({ photos = true, resultClasses = false } = {}) {
  let rows = null
  try { rows = await getActiveStudents('id,name,gcc_no,admission_no,phone,course,batch,class_name,status,photo_url,photo_path') } catch { rows = null }
  if (!rows || !rows.length) { try { rows = await getActiveStudents('id,name,gcc_no,admission_no,phone,course,batch,class_name,status') } catch { rows = [] } }   // a database without the photo columns
  let list = sainikRoster(rows || [])
  // guests: students of another course who sit the Mission Sainik tests (added from the OMR scan)
  try {
    const { data } = await supabase.from('mission_sainik_settings').select('value').eq('key', GUESTS_KEY).maybeSingle()
    const guests = parseGuests(data?.value)
    if (guests.length) {
      const { data: gs } = await supabase.from('students').select('id,name,gcc_no,admission_no,phone,course,batch,class_name,status,photo_url,photo_path').in('id', guests.map(g => g.id))
      list = withGuests(list, (gs || []).filter(x => String(x.status || 'Active').toLowerCase() === 'active'), guests, CLASS_LABELS)
    }
  } catch { /* no guests */ }
  // result screens: students in the old class division where it is switched on (today's class kept as batchNow)
  if (resultClasses) list = applyResultClasses(list, await loadResultClasses(), CLASS_LABELS)
  return photos ? withPhotoLinks(list) : list
}

// null while loading, then the roster. opts: { photos, skip, resultClasses } — resultClasses: put students in the old class division for results.
export function useSainikRoster(opts) {
  const [roster, setRoster] = useState(null)
  useEffect(() => {
    if (opts?.skip) return undefined   // the caller brings its own students (Mission Foundation)
    let live = true
    // a stalled connection must not leave "Loading…" on screen for ever: after 20 s show the screen with an empty roster
    Promise.race([loadSainikRoster(opts), new Promise(res => setTimeout(() => res([]), 20000))]).then(r => { if (live) setRoster(r) }).catch(() => { if (live) setRoster([]) })
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return roster
}
