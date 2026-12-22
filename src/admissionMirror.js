// admissionMirror.js — keep the admission record (admissions table) in step when a student's house, batch, course,
// hostel type or session is changed straight on the students table (hostel allocation, session move, bulk batch fixes…).
// Students.jsx's own edits already do this; this is the same copy for every other module that writes students directly.
// It never throws: a failed copy is logged and the student change itself stands.
import { supabase } from './supabase'

const CHUNK = 100
const parts = (a, n = CHUNK) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o }

// ids: student ids. patch: only these keys are copied.
const FIELDS = ['house', 'hostel_type', 'course', 'batch', 'class_name', 'session']
export async function mirrorStudentsToAdmissions(ids, patch) {
  try {
    const list = [...new Set((ids || []).filter(v => v != null))]
    const upd = {}
    for (const k of FIELDS) if (patch && patch[k] !== undefined) upd[k] = patch[k]
    if (!list.length || !Object.keys(upd).length) return 0
    let n = 0
    for (const part of parts(list)) {
      const { data: rows, error } = await supabase.from('students').select('gcc_no').in('id', part)
      if (error) { console.error('mirror to admissions (lookup) failed:', error.message); continue }
      const gccs = [...new Set((rows || []).map(r => r.gcc_no).filter(g => g != null))]
      for (const g of parts(gccs)) {
        const { error: e2 } = await supabase.from('admissions').update(upd).in('gcc_no', g)
        if (e2) console.error('mirror to admissions failed:', e2.message); else n += g.length
      }
    }
    return n
  } catch (e) { console.error('mirror to admissions failed:', e?.message || e); return 0 }
}
