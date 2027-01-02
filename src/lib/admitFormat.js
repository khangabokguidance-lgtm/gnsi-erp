// admitFormat.js: small, pure formatters for the admit card (entrancePrint.js).

// "09:00" → "9:00 AM"; anything that is not a plain 24-hour time is printed as typed.
export function clock(t) {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (!m) return String(t || '').trim()
  const h = Number(m[1]) % 24
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`
}
// "10:00" + 120 min → "10:00 AM – 12:00 PM".
export function examWindow(start, mins) {
  const from = clock(start)
  const m = String(start || '').trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m || !(Number(mins) > 0) || !/^\d{1,2}:\d{2}(:\d{2})?$/.test(String(start).trim())) return from
  const end = (Number(m[1]) * 60 + Number(m[2]) + Number(mins)) % 1440
  return `${from} – ${clock(`${Math.floor(end / 60)}:${String(end % 60).padStart(2, '0')}`)}`
}
// "4" / "class 4" → "Class 4"; "Class 5→6" → "Class 5 to 6".
export function classLabel(v) {
  const t = String(v || '').trim().replace(/\s*(→|->)\s*/g, ' to ')
  if (!t) return ''
  return /^class\b/i.test(t) ? t.replace(/^class/i, 'Class') : /^\d/.test(t) ? `Class ${t}` : t
}
