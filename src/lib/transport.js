// transport.js — pure rules for the Transport module (routes, vehicles, who rides which bus). No database here.
export const DAY = 86400000
const asDate = v => { const d = new Date(String(v || '').slice(0, 10) + 'T00:00:00Z'); return isNaN(d) ? null : d }
export const gccKey = v => String(parseInt(v) || '')

// → error text, or '' when the route can be saved
export function validateRoute(r = {}, others = []) {
  if (!String(r.name || '').trim()) return 'Give the route a name.'
  if (others.some(o => o.id !== r.id && String(o.name).trim().toLowerCase() === String(r.name).trim().toLowerCase())) return 'A route with this name already exists.'
  const fee = Number(r.monthly_fee)
  if (r.monthly_fee === '' || r.monthly_fee == null || !Number.isFinite(fee) || fee < 0) return 'Enter the monthly fee (0 if free).'
  return ''
}
export function validateVehicle(v = {}, others = []) {
  const reg = String(v.reg_no || '').replace(/\s+/g, '').toUpperCase()
  if (!reg) return 'Enter the registration number.'
  if (others.some(o => o.id !== v.id && String(o.reg_no || '').replace(/\s+/g, '').toUpperCase() === reg)) return 'This vehicle is already registered.'
  const cap = Number(v.capacity)
  if (!Number.isInteger(cap) || cap < 1) return 'Enter the number of seats (a whole number, 1 or more).'
  return ''
}

// seats per route = sum of capacity of its active vehicles; riders = open assignments
export function routeLoad(routes = [], vehicles = [], assignments = []) {
  return routes.map(r => {
    const seats = vehicles.filter(v => v.active !== false && String(v.route_id) === String(r.id)).reduce((s, v) => s + (Number(v.capacity) || 0), 0)
    const riders = assignments.filter(a => a.status === 'Active' && String(a.route_id) === String(r.id)).length
    return { route: r, seats, riders, free: seats - riders, full: seats > 0 && riders >= seats, noBus: seats === 0 }
  })
}
// can this student be added to this route? → { ok, reason }
export function canAssign(route, load, existing) {
  if (existing) return { ok: false, reason: 'Already on a route — end that first.' }
  if (!load) return { ok: true, reason: '' }
  if (load.noBus) return { ok: true, reason: 'No vehicle is linked to this route yet.' }
  if (load.full) return { ok: false, reason: `Route is full (${load.riders}/${load.seats} seats).` }
  return { ok: true, reason: '' }
}
// documents expiring within `days` (or already expired)
export function expiringDocs(vehicles = [], today = new Date(), days = 30) {
  const out = []
  for (const v of vehicles) {
    if (v.active === false) continue
    for (const [k, label] of [['insurance_expiry', 'Insurance'], ['fitness_expiry', 'Fitness certificate']]) {
      const d = asDate(v[k]); if (!d) continue
      const left = Math.round((d - new Date(new Date(today.getTime() + 5.5 * 3600000).toISOString().slice(0, 10) + 'T00:00:00Z')) / DAY)
      if (left <= days) out.push({ vehicle: v.reg_no, what: label, date: String(v[k]).slice(0, 10), daysLeft: left, expired: left < 0 })
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft)
}
export const monthlyIncome = (assignments = []) => assignments.filter(a => a.status === 'Active').reduce((s, a) => s + (Number(a.monthly_fee) || 0), 0)
// riders who are no longer active students (left school) but still hold a seat
export function ridersWhoLeft(assignments = [], students = []) {
  const live = new Set(students.map(s => gccKey(s.gcc_no)))
  return assignments.filter(a => a.status === 'Active' && !live.has(gccKey(a.gcc_no)))
}
