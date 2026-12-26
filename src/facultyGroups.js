// facultyGroups.js — no imports, so tests can load it without Supabase.
// ─── FACULTY GROUPS (Leadership → Heads of Department → Incharges → …) ─────
// Each website_faculty row can carry a `category` (set in Website Manager →
// Faculty → "Show under"). Rows without one — or before the category column
// is added — are placed by the words in their Role, so "Navodaya Incharge"
// lands under Incharges and "Vice Principal" under Leadership with no extra
// typing. The landing page shows the groups in this order.
export const FACULTY_GROUPS = [
  { key: 'leadership', label: 'Leadership', badge: '' },
  { key: 'hod',        label: 'Heads of Department', badge: 'Head of Department' },
  { key: 'incharge',   label: 'Course Incharges', badge: 'Incharge' },
  { key: 'faculty',    label: 'Teaching Faculty', badge: '' },
  { key: 'hostel',     label: 'Hostel & Student Care', badge: '' },
  { key: 'office',     label: 'Office & Support', badge: '' },
];
const FACULTY_GROUP_KEYS = new Set(FACULTY_GROUPS.map((g) => g.key));

// Rank inside Leadership: founder first, then co-founder, principal, VP.
function leaderRank(role) {
  const r = String(role || '');
  if (/\bco[\s-]?founder\b/i.test(r)) return 1;       // before "founder" so it isn't read as Founder
  if (/\bfounder\b|head of (the )?institute|\bdirector\b|\bchairman\b/i.test(r)) return 0;
  if (/vice[\s-]?principal/i.test(r)) return 3;
  if (/\bprincipal\b/i.test(r)) return 2;
  return 4;
}

export function inferFacultyGroup(role) {
  const r = String(role || '').toLowerCase();
  if (!r.trim()) return 'faculty';
  if (/\bfounder\b|head of (the )?institute|\bdirector\b|\bchairman\b|\bprincipal\b|\badministrator\b/.test(r)) return 'leadership';
  if (/head of (the )?dep(t|artment)|\bh\.?o\.?d\b|department head|\bdept\.? head\b/.test(r)) return 'hod';
  if (/in[\s-]?charge|\bcoordinator\b|\bco-ordinator\b/.test(r)) return 'incharge';
  if (/faculty|teacher|lecturer|tutor|instructor|\bpt\b|physical/.test(r)) return 'faculty';
  if (/house (master|mistress)|hostel|warden|superintendent|matron/.test(r)) return 'hostel';
  if (/reception|computer|manager|account|security|clerk|office|driver|cook|staff|peon|guard/.test(r)) return 'office';
  return 'faculty';
}

export function facultyGroup(row) {
  const c = String((row && row.category) || '').trim().toLowerCase();
  return FACULTY_GROUP_KEYS.has(c) ? c : inferFacultyGroup(row && row.role);
}

// → [{ key, label, badge, members: [...] }, …] in FACULTY_GROUPS order,
// empty groups left out. Inside a group: sort_order set in Website Manager
// first (0 = not set), then the leadership rank, then name.
export function groupFaculty(rows) {
  const by = new Map(FACULTY_GROUPS.map((g) => [g.key, []]));
  (rows || []).forEach((r) => by.get(facultyGroup(r)).push(r));
  const so = (r) => (Number(r.sort_order) > 0 ? Number(r.sort_order) : 1e6);
  return FACULTY_GROUPS.map((g) => ({
    ...g,
    members: by.get(g.key).slice().sort((a, b) =>
      (g.key === 'leadership' ? leaderRank(a.role) - leaderRank(b.role) : 0) ||
      so(a) - so(b) ||
      String(a.name || '').localeCompare(String(b.name || ''))),
  })).filter((g) => g.members.length);
}

// Flat list in group order — for the Home preview (first 6 = leaders,
// heads of department and incharges before teachers).
export function sortFacultyByGroup(rows) {
  return groupFaculty(rows).flatMap((g) => g.members);
}

