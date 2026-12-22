// crudEnforce.js — the Add / Edit / Delete switches of the Permissions matrix.
// Most older screens never read them (they use fixed role names), so ticking "no edit" did nothing there.
// An admin can now turn on enforcement (Admin → Permissions): these modules then open view-only for anyone whose role has
// no Add / Edit / Delete right on them. Off by default, so nothing changes until an admin has looked at the preview.
export const ENFORCE_KEY = 'enforce_crud_matrix'
export const ENFORCED_MODULES = ['students', 'hostel', 'fees', 'accounts', 'reports', 'reception', 'teaching', 'store', 'kitchen', 'attendance']
// Modules every staff member can open whatever the matrix says (App.jsx canAccess); their matrix rows have no effect.
export const ALWAYS_OPEN = { dashboard: 'every staff member', missionsainik: 'every staff member', missionfoundation: 'every staff member' }

export const isOn = v => v === true || v === 'true' || v === 1 || v === '1'
const canWrite = r => !!(r && (r.can_add === true || r.can_edit === true || r.can_delete === true))
const canRead = r => !!(r && (r.can_read ?? r.allowed) === true)

// rows: role_permissions rows for ALL roles. → [{ role, modules: [keys that would open view-only] }] (admin roles never listed)
export function wouldBecomeViewOnly(rows = [], isAdminRole = () => false) {
  const by = new Map()
  for (const r of rows) {
    if (isAdminRole(r.role) || !ENFORCED_MODULES.includes(r.module_key)) continue
    if (canRead(r) && !canWrite(r)) { const l = by.get(r.role) || []; l.push(r.module_key); by.set(r.role, l) }
  }
  return [...by.entries()].map(([role, modules]) => ({ role, modules: modules.sort() })).sort((a, b) => a.role.localeCompare(b.role))
}
