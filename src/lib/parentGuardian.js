// parentGuardian.js — which students may a parent see as "my other children" after signing in?
// The portal links brothers and sisters by a shared guardian phone number. A placeholder number (0000000000, 9999999999,
// the office phone) or a number shared by many students would otherwise show a parent unrelated children — and the
// switch between children asks for no second PIN. So a contact only links students when it is a real-looking number
// and is shared by a small family (2 to MAX_FAMILY students).
export const MAX_FAMILY = 6
export const phoneKey = v => String(v ?? '').replace(/\D/g, '').slice(-10)
export function usableContact(v) {
  const k = phoneKey(v)
  if (k.length !== 10) return false
  if (/^(\d)\1{9}$/.test(k)) return false                       // 0000000000, 9999999999 …
  if ('01234567890'.includes(k) || '09876543210'.includes(k)) return false
  return true
}
// student: the signed-in student. rows: students found with the same contact value (include the student).
// → the family to show; just [student] when the contact is not trustworthy
export function pickSiblings(student, rows = [], col, officePhones = []) {
  const mine = phoneKey(student?.[col])
  if (!usableContact(mine) || officePhones.some(p => phoneKey(p) === mine)) return [student]
  const fam = rows.filter(r => phoneKey(r[col]) === mine)
  if (!fam.some(r => String(r.id) === String(student.id))) fam.unshift(student)
  return fam.length >= 2 && fam.length <= MAX_FAMILY ? fam : [student]
}
