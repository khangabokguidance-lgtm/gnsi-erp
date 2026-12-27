// reportContacts.js — the teachers printed on report cards for parents to contact: one per subject and a main contact
// (pure, unit-tested). Only staff ids are saved; names and phone numbers are read from staff records when printing.
export function parseContacts(value) {
  try {
    const v = JSON.parse(value || '{}')
    return { main: String(v.main || ''), subjects: v.subjects && typeof v.subjects === 'object' ? v.subjects : {} }
  } catch { return { main: '', subjects: {} } }
}

// → { main: { name, phone } | null, subjects: { label: { name, phone } } }; a teacher who is no longer on the staff list is left out.
export function resolveContacts(saved, staff) {
  const by = new Map((staff || []).map(s => [String(s.id), { name: s.name, phone: s.phone || '' }]))
  const subjects = {}
  for (const [label, id] of Object.entries(saved?.subjects || {})) if (by.has(String(id))) subjects[label] = by.get(String(id))
  return { main: by.get(String(saved?.main || '')) || null, subjects }
}
