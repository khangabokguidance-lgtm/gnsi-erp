// reportContacts.js — the teachers printed on report cards for parents to contact: one per subject and a main contact
// (pure, unit-tested). Saved: staff ids, and any phone number typed here (it is used in place of the one in staff records,
// which this screen never changes).
export function parseContacts(value) {
  try {
    const v = JSON.parse(value || '{}')
    const map = x => (x && typeof x === 'object' ? x : {})
    return { main: String(v.main || ''), subjects: map(v.subjects), phones: map(v.phones) }
  } catch { return { main: '', subjects: {}, phones: {} } }
}

// → { main: { name, phone } | null, subjects: { label: { name, phone } } }; a teacher who is no longer on the staff list is left out.
export function resolveContacts(saved, staff) {
  const by = new Map((staff || []).map(s => [String(s.id), { name: s.name, phone: String(saved?.phones?.[s.id] || s.phone || '').trim() }]))
  const subjects = {}
  for (const [label, id] of Object.entries(saved?.subjects || {})) if (by.has(String(id))) subjects[label] = by.get(String(id))
  return { main: by.get(String(saved?.main || '')) || null, subjects }
}

// A typed number: empty (use the staff record) or at least 10 digits.
export const phoneError = value => (String(value || '').trim() && String(value).replace(/\D/g, '').length < 10 ? 'Enter 10 digits' : '')
