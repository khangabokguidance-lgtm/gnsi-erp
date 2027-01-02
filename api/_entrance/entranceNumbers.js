// entranceNumbers.js — application numbers, roll numbers and hall-ticket numbers for the entrance exam board.
// Pure and import-free, so the server functions in api/entrance can use exactly the same rules as the portal.
export const EXAM_TYPE_COURSE = {
  'Common Entrance Test': '', 'Sainik School': 'sainik', 'Navodaya (JNV)': 'navodaya', 'RMS (Military School)': 'rms', 'Foundation': 'foundation', 'Combined': '',
}
export const COURSE_CODE = { sainik: 'SA', navodaya: 'NV', rms: 'RM', foundation: 'FD' }

// GNSI Common Entrance Test (owner, 11 Dec 2026): ONE test for the Navodaya, Sainik and RMS courses — 180 seats
// (80 + 80 + 20); Combined course students sit it too. Foundation has no written test: One-to-One Personal Test (OOPT).
export const CET_TYPE = 'Common Entrance Test'
export const CET_SEATS = { Navodaya: 80, Sainik: 80, RMS: 20 }
export const CET_COURSES = ['Navodaya', 'Sainik', 'RMS', 'Combined']
export const isCET = exam => exam?.exam_type === CET_TYPE

// Same format tickets have always carried, so already-printed ones still match.
// A roll number of 6 digits or more (the 2027-28 entrance test starts at 527201) is printed as it is; a short running
// number keeps the old GNSI/<exam>/0001 form.
export const hallTicketNo = (examId, roll) => (Number(roll) >= 100000 ? String(roll) : `GNSI/${examId?.toString().slice(-4).toUpperCase() || 'XXXX'}/${String(roll ?? 0).padStart(4, '0')}`)

export function nextRoll(cands, examId) {
  return cands.filter(c => c.exam_id === examId).reduce((m, c) => Math.max(m, Number(c.roll_number) || 0), 0) + 1
}

// SA260001 — course code, 2-digit exam year, running number within the exam.
export function applicationNo(exam, seq) {
  const code = isCET(exam) ? 'CE' : COURSE_CODE[exam?.course || EXAM_TYPE_COURSE[exam?.exam_type]] || 'GN'
  const yy = String(exam?.exam_date ? new Date(exam.exam_date).getFullYear() : new Date().getFullYear()).slice(-2)
  return `${code}${yy}${String(seq).padStart(4, '0')}`
}

export function nextApplicationSeq(cands, examId) {
  return cands.filter(c => c.exam_id === examId).reduce((m, c) => {
    const n = Number(String(c.application_no || '').slice(-4))
    return Math.max(m, Number.isFinite(n) ? n : 0)
  }, 0) + 1
}
