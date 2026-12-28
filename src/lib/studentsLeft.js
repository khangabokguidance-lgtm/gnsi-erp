// studentsLeft.js — who can be marked as left, and who already is (pure).
import { courseOf } from '../courseMap.js'

// Only these two statuses take a student off the class, hostel and attendance lists (studentQueries.activeStudentFilter).
export const GONE = ['Inactive', 'Dropout']
export const isGone = s => GONE.includes(s?.status)

const courseIs = (s, course) => course === 'All' || courseOf(s) === course
export function studentsFor(rows, { gone = false, course = 'All', q = '' } = {}) {
  const needle = q.trim().toLowerCase()
  return (rows || [])
    .filter(s => !s.deleted_at && isGone(s) === gone && courseIs(s, course))
    .filter(s => !needle || `${s.name} ${s.gcc_no} ${s.batch} ${s.house} ${s.father_name}`.toLowerCase().includes(needle))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
}
