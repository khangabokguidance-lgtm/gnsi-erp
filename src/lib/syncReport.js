// syncReport.js — pure checks that Admissions, Students, Fees, Exams and Hostel agree about each student.
// buildSyncReport({ students, admissions, allocations, feeGccs, markStudentIds }) → { checks, totals }
// Read-only: it only reports. Each check: { key, area, level: 'red'|'amber'|'info', title, why, items: [{ gcc, name, detail }] }.
const g = v => String(parseInt(v) || 0)
const norm = v => String(v ?? '').trim().toLowerCase()
const isGone = s => s.status === 'Inactive' || s.status === 'Dropout' || !!s.deleted_at
const isLive = s => !s.deleted_at && !isGone(s) && (s.status || 'Active') === 'Active'
const DAY_HOUSES = ['dayscholar']
const boardingHouse = h => !!h && !DAY_HOUSES.includes(norm(h).replace(/\s+/g, ''))

export function buildSyncReport({ students = [], admissions = [], allocations = [], feeGccs = new Set(), markStudentIds = new Set() } = {}) {
  const admBy = new Map(admissions.map(a => [g(a.gcc_no), a]))
  const stuBy = new Map(students.map(s => [g(s.gcc_no), s]))
  const bedBy = new Map()
  for (const a of allocations) if (a.student_id != null && (a.status || 'Active') === 'Active') bedBy.set(String(a.student_id), a)
  const C = []
  const add = (key, area, level, title, why) => { const c = { key, area, level, title, why, items: [] }; C.push(c); return (s, detail) => c.items.push({ gcc: s.gcc_no ?? '', name: s.name || s.applicant_name || '—', detail: detail || '' }) }

  // ── Admissions ↔ Students
  const noAdm = add('student_no_admission', 'Admissions ↔ Students', 'red', 'Student has no admission record', 'Added straight to the roster; fee and history screens may not find the application.')
  const enrolledNoStu = add('enrolled_no_student', 'Admissions ↔ Students', 'red', 'Admission is Enrolled but there is no student', 'The enrolment did not finish; the person is missing from every module.')
  const fieldDiff = add('field_mismatch', 'Admissions ↔ Students', 'amber', 'Admission and student disagree (course, batch, house, hostel type, session)', 'One side was changed without the other. Students is the record the rest of the app uses.')
  const goneButEnrolled = add('inactive_still_enrolled', 'Admissions ↔ Students', 'info', 'Student left (Inactive/Dropout) but the admission still says Enrolled/Admitted', 'Status is not copied between the two on purpose; use Students for the real status.')
  for (const s of students) {
    if (s.deleted_at) continue
    const a = admBy.get(g(s.gcc_no))
    if (!a) { noAdm(s); continue }
    const diffs = []
    for (const [k, label] of [['course', 'course'], ['batch', 'batch'], ['house', 'house'], ['hostel_type', 'hostel type'], ['session', 'session']]) {
      const x = norm(s[k]), y = norm(a[k])
      if (k === 'session') { const f = v => { const m = String(v).match(/^(\d{4})-(?:\d{2}|\d{4})$/); return m ? m[1] : v }; if (f(x) !== f(y) && (x || y)) diffs.push(`${label}: student “${s[k] ?? ''}” / admission “${a[k] ?? ''}”`); continue }
      if (x !== y && (x || y)) diffs.push(`${label}: student “${s[k] ?? ''}” / admission “${a[k] ?? ''}”`)
    }
    if (diffs.length) fieldDiff(s, diffs.join(' · '))
    if (isGone(s) && ['enrolled', 'admitted'].includes(norm(a.status))) goneButEnrolled(s, `${s.status || 'Inactive'} / admission ${a.status}`)
  }
  for (const a of admissions) if (norm(a.status) === 'enrolled' && !stuBy.has(g(a.gcc_no))) enrolledNoStu(a)

  // ── Students ↔ Hostel
  const houseNoBed = add('house_no_bed', 'Students ↔ Hostel', 'red', 'House is set but there is no hostel bed', 'Boarding house on the record, no allocation: occupancy and roll call disagree.')
  const bedNoHouse = add('bed_no_house', 'Students ↔ Hostel', 'red', 'Has a hostel bed but no house on the student', 'Allocation exists without a house on the profile.')
  const bedNotBoarder = add('bed_not_boarder', 'Students ↔ Hostel', 'amber', 'Has a hostel bed but is not recorded as Boarder', 'Fees may be charged at the wrong (day) rate.')
  const boarderNoBed = add('boarder_no_bed', 'Students ↔ Hostel', 'amber', 'Recorded as Boarder but has no hostel bed', 'Fees may be charged at the Boarder rate by mistake.')
  const leftKeepsBed = add('left_keeps_bed', 'Students ↔ Hostel', 'red', 'Inactive/Dropout student still holds a house or bed', 'Bed shows as occupied and the house count is inflated. Release it (Hostel → batch Inactive tool).')
  for (const s of students) {
    if (s.deleted_at) continue
    const bed = bedBy.get(String(s.id))
    if (isGone(s)) { if (bed || boardingHouse(s.house)) leftKeepsBed(s, `${s.status || 'Inactive'} · house ${s.house || '—'}${bed ? ' · bed ' + (bed.room_number || '') : ''}`); continue }
    if (boardingHouse(s.house) && !bed) houseNoBed(s, `house ${s.house}`)
    if (!s.house && bed) bedNoHouse(s, `bed ${bed.hostel_name || ''} ${bed.room_number || ''}`)
    if (bed && (s.hostel_type || 'Day Scholar') !== 'Boarder') bedNotBoarder(s, `recorded ${s.hostel_type || 'Day Scholar'}`)
    if (!bed && s.hostel_type === 'Boarder') boarderNoBed(s)
  }

  // ── Students ↔ Fees
  const noFees = add('no_fees', 'Students ↔ Fees', 'amber', 'Active student with no fee payment on record', 'Never paid, or payments were recorded against another GCC number.')
  const orphanFees = add('fees_no_student', 'Students ↔ Fees', 'red', 'Fee payments exist for a GCC number with no student', 'Money recorded against a person who is not on the roster.')
  const leftWithFees = add('left_with_fees', 'Students ↔ Fees', 'info', 'Inactive/Dropout students who have paid fees', 'Their unpaid dues no longer appear on the Fees page; check the Student Fee Ledger for any balance.')
  for (const s of students) {
    if (s.deleted_at) continue
    const has = feeGccs.has(g(s.gcc_no))
    if (isLive(s) && !has) noFees(s)
    if (isGone(s) && has) leftWithFees(s, s.status || 'Inactive')
  }
  for (const gc of feeGccs) if (gc !== '0' && !stuBy.has(gc)) orphanFees({ gcc_no: gc, name: '' }, 'no student with this GCC')

  // ── Students ↔ Exams
  const noCourse = add('no_course_batch', 'Students ↔ Exams', 'amber', 'Active student with no course or batch', 'Cannot be placed on an exam roll, report card or roll call.')
  const orphanMarks = add('marks_no_student', 'Students ↔ Exams', 'red', 'Exam marks saved for a student that no longer exists', 'Marks point at a deleted or missing student.')
  const leftWithMarks = add('left_with_marks', 'Students ↔ Exams', 'info', 'Inactive/Dropout students who have exam marks', 'Their marks stay saved but they are not on new exam rolls.')
  const stuById = new Map(students.map(s => [String(s.id), s]))
  for (const s of students) {
    if (s.deleted_at) continue
    if (isLive(s) && (!norm(s.course) || !norm(s.batch) || s.batch === '???')) noCourse(s, `course “${s.course || ''}” · batch “${s.batch || ''}”`)
    if (isGone(s) && markStudentIds.has(String(s.id))) leftWithMarks(s, s.status || 'Inactive')
  }
  for (const id of markStudentIds) { const s = stuById.get(String(id)); if (!s || s.deleted_at) orphanMarks({ gcc_no: '', name: String(id) }, 'student id ' + id) }

  const checks = C.filter(c => true)
  const totals = { students: students.filter(s => !s.deleted_at).length, red: 0, amber: 0, info: 0 }
  for (const c of checks) totals[c.level] += c.items.length
  return { checks, totals }
}

export const reportRows = report => report.checks.flatMap(c => c.items.map(i => ({ Area: c.area, Check: c.title, Level: c.level, GCC: i.gcc, Name: i.name, Detail: i.detail })))
