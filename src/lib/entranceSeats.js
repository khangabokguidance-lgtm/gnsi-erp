// Seat rules for the Entrance module. Kept free of Supabase so tests can load it.
export const RESERVED = ['OBC', 'SC', 'ST', 'EWS']

// ── Seat allocation ───────────────────────────────────────────────────────────
// Standard method: open (unreserved) seats go first on pure merit to anyone;
// then each reserved category's quota is filled from its own remaining
// candidates; reserved seats left unfilled revert to open merit. Decisions
// already made are respected: Admitted rows keep their seat, Rejected
// (declined / cancelled) rows are out, so re-running fills vacancies from
// the waitlist.
export function allocateSeats(ranked, { seats = 0, quotas = {} } = {}) {
  const total = Math.max(0, Number(seats) || 0)
  const reserved = {}
  for (const c of RESERVED) reserved[c] = Math.floor((total * (Number(quotas[c]) || 0)) / 100)
  let open = total - Object.values(reserved).reduce((a, b) => a + b, 0)
  const out = {}

  const pool = ranked.filter(r => r.qualified && r.decision !== 'Rejected')
  for (const r of pool.filter(r => r.decision === 'Admitted')) {
    const q = r.quota && r.quota !== 'Open' && reserved[r.quota] != null ? r.quota : 'Open'
    if (q === 'Open') open--; else reserved[q]--
    out[r.id] = { status: 'Admitted', quota: q, kept: true }
  }
  const free = pool.filter(r => !out[r.id])
  for (const r of free) { if (open <= 0) break; out[r.id] = { status: 'Admitted', quota: 'Open' }; open-- }
  for (const c of RESERVED) {
    for (const r of free) {
      if (reserved[c] <= 0) break
      if (!out[r.id] && (r.category || 'General') === c) { out[r.id] = { status: 'Admitted', quota: c }; reserved[c]-- }
    }
  }
  let spare = Math.max(0, open) + RESERVED.reduce((t, c) => t + Math.max(0, reserved[c]), 0)
  for (const r of free) { if (spare <= 0) break; if (!out[r.id]) { out[r.id] = { status: 'Admitted', quota: 'Open' }; spare-- } }
  let wl = 0
  for (const r of free) if (!out[r.id]) out[r.id] = { status: 'Waitlist', quota: '', waitlist: ++wl }
  return out
}

// ── Common Entrance Test: seats per course ───────────────────────────────────
// One test, but the 180 seats belong to courses (Navodaya 80, Sainik 80, RMS 20). The course comes from the
// online form or the paper form (reg_details.course). Each course fills its own seats on merit, with the same
// quota rules; Combined candidates compete for the Sainik seats (their recorded course
// stays Combined). A candidate whose course has no seats at all is left for staff to decide.
export function candCourse(c) {
  let d = c?.reg_details
  if (typeof d === 'string') { try { d = JSON.parse(d) } catch { d = null } }
  d = d || {}
  const s = String(d.course || '').toLowerCase()
  if (/navod|jnv/.test(s)) return 'Navodaya'
  if (/rms|military/.test(s)) return 'RMS'
  if (/sainik|aissee/.test(s)) return 'Sainik'
  if (/comb/.test(s)) return 'Combined'
  if (/found/.test(s)) return 'Foundation'
  return ''
}
// The course whose seats a candidate competes for.
export function seatCourse(c) {
  const course = candCourse(c)
  return course === 'Combined' ? 'Sainik' : course
}
export function allocateByCourse(ranked, { seatsByCourse = {}, quotas = {} } = {}) {
  const out = {}
  for (const [course, seats] of Object.entries(seatsByCourse)) {
    if (!(Number(seats) > 0)) continue
    Object.assign(out, allocateSeats(ranked.filter(r => seatCourse(r) === course), { seats, quotas }))
  }
  return out
}

