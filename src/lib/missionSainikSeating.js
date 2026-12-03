// missionSainikSeating.js — exam arrangement for the Mission Sainik mock tests: rooms, seat allocation, invigilator duty and checks
// (pure, unit-tested). A plan is plain JSON so it can be saved as one setting:
//   { rooms:[{id,name,rows,cols}], assign:{ [studentId]: { room, seat } }, duty:{ [roomId]: [names] }, mode, seed, time, locked }
// A seat is "row letter + column number" inside its room, e.g. B7 = second row, seventh seat.

export const MODES = [
  ['roll', 'By GCC / roll number'],
  ['name', 'By name (A–Z)'],
  ['mix', 'Mix batches (neighbours from different batches)'],
  ['random', 'Random (fixed by the shuffle number)'],
]

export const rowLetter = i => { let s = '', n = i; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1 } while (n >= 0); return s }
export const seatLabel = (row, col) => `${rowLetter(row)}${col + 1}`          // 0-based row / col → "A1"
export function parseSeat(label) {
  const m = /^([A-Z]+)(\d+)$/.exec(String(label || '').trim().toUpperCase()); if (!m) return null
  let r = 0; for (const ch of m[1]) r = r * 26 + (ch.charCodeAt(0) - 64)
  return { row: r - 1, col: Number(m[2]) - 1 }
}
export const capacityOf = room => Math.max(0, Number(room?.rows) || 0) * Math.max(0, Number(room?.cols) || 0)
export const totalCapacity = rooms => (rooms || []).reduce((n, r) => n + capacityOf(r), 0)
export const newRoom = (n, rows = 6, cols = 8) => ({ id: 'r' + n + '-' + Math.random().toString(36).slice(2, 6), name: 'Room ' + n, rows, cols })

// deterministic shuffle (mulberry32) so "Random" gives the same arrangement for the same shuffle number
function rng(seed) { let a = (Number(seed) || 1) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
export function shuffled(list, seed) { const r = rng(seed), a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
const num = x => { const m = String(x ?? '').match(/\d+/g); return m ? Number(m.join('').slice(0, 15)) : Infinity }
const byRoll = (a, b) => (num(a.gcc) - num(b.gcc)) || String(a.gcc).localeCompare(String(b.gcc)) || a.name.localeCompare(b.name)

// Order the students for seating.
export function orderStudents(students, mode = 'roll', seed = 1) {
  const list = [...students]
  if (mode === 'name') return list.sort((a, b) => a.name.localeCompare(b.name))
  if (mode === 'random') return shuffled(list.sort(byRoll), seed)
  if (mode === 'mix') {   // round-robin across batches: the next student always comes from another batch while one is left
    const groups = new Map(); list.sort(byRoll).forEach(s => { const k = s.batchKey || s.batch || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s) })
    const qs = [...groups.values()].sort((a, b) => b.length - a.length), out = []
    while (qs.some(q => q.length)) for (const q of qs) if (q.length) out.push(q.shift())
    return out
  }
  return list.sort(byRoll)
}

// Seats of a room in the order they are filled: row by row, left to right.
export const seatsOf = room => { const out = []; for (let r = 0; r < (Number(room.rows) || 0); r++) for (let c = 0; c < (Number(room.cols) || 0); c++) out.push(seatLabel(r, c)); return out }
export const blockKey = (roomId, seat) => roomId + '|' + seat

// Allocate. fill: 'fill' = room after room until full; 'spread' = the same number in every room (as far as capacity allows).
// keep = existing assignments to leave untouched (pinned or manually moved students).
export function allocate(students, rooms, { mode = 'roll', seed = 1, fill = 'fill', keep = {}, blocked = [] } = {}) {
  const assign = {}, taken = new Set(blocked)   // blocked seats (broken desk, reserved) are never given out
  const ids = new Set(students.map(s => s.id))
  for (const [id, a] of Object.entries(keep)) if (ids.has(id) || ids.has(Number(id))) { assign[id] = a; taken.add(a.room + '|' + a.seat) }
  const todo = orderStudents(students.filter(s => !assign[s.id]), mode, seed)
  const free = rooms.map(r => ({ room: r, seats: seatsOf(r).filter(s => !taken.has(r.id + '|' + s)) }))
  const n = todo.length, left = []
  if (fill === 'spread' && free.length) {
    const target = Array(free.length).fill(0); let rest = n, pass = true
    while (rest > 0 && pass) { pass = false; for (let i = 0; i < free.length && rest > 0; i++) if (target[i] < free[i].seats.length) { target[i]++; rest--; pass = true } }
    // students of a room are a contiguous slice of the ordered list, except in "mix" where we deal round-robin so every room mixes batches
    const deal = mode === 'mix' || mode === 'random'
    const buckets = free.map(() => [])
    if (deal) { let i = 0; todo.forEach(s => { let guard = 0; while (buckets[i % free.length].length >= target[i % free.length] && guard++ < free.length) i++; buckets[i % free.length].push(s); i++ }) }
    else { let p = 0; free.forEach((f, k) => { buckets[k] = todo.slice(p, p + target[k]); p += target[k] }) }
    buckets.forEach((b, k) => b.forEach((s, j) => { assign[s.id] = { room: free[k].room.id, seat: free[k].seats[j] } }))
    todo.forEach(s => { if (!assign[s.id]) left.push(s) })
  } else {
    let k = 0, j = 0
    for (const s of todo) {
      while (k < free.length && j >= free[k].seats.length) { k++; j = 0 }
      if (k >= free.length) { left.push(s); continue }
      assign[s.id] = { room: free[k].room.id, seat: free[k].seats[j++] }
    }
  }
  return { assign, unseated: left }
}

// Move a student to a seat; if somebody sits there they swap.
export function moveStudent(assign, id, room, seat) {
  const next = { ...assign }, from = next[id], other = Object.entries(next).find(([k, a]) => String(k) !== String(id) && a.room === room && a.seat === seat)
  if (other) { if (from) next[other[0]] = { ...from }; else delete next[other[0]] }
  next[id] = { room, seat }
  return next
}

// Invigilators: perRoom for every room, dealt round-robin from the available staff so duty is shared evenly and nobody is in two rooms.
export function autoDuty(rooms, staff, perRoom = 2, { seed = 1, exclude = [] } = {}) {
  const pool = shuffled([...new Set(staff)].filter(n => n && !exclude.includes(n)), seed), duty = {}
  rooms.forEach(r => { duty[r.id] = [] })
  let i = 0
  for (let round = 0; round < perRoom; round++) for (const r of rooms) { if (i < pool.length) duty[r.id].push(pool[i++]) }
  return duty
}

// Everything the organiser should look at before printing.
export function checkPlan(plan, students) {
  const out = [], rooms = plan.rooms || [], assign = plan.assign || {}, byId = new Map(students.map(s => [String(s.id), s]))
  const cap = totalCapacity(rooms) - (plan.blocked || []).length, seated = students.filter(s => assign[s.id]).length
  if (!rooms.length) out.push({ level: 'bad', text: 'Add at least one room.' })
  if (students.length > cap) out.push({ level: 'bad', text: `${students.length} students but only ${cap} usable seats. Add ${students.length - cap} more.` })
  const un = students.length - seated
  if (un > 0 && students.length <= cap) out.push({ level: 'warn', text: `${un} student${un === 1 ? ' is' : 's are'} not seated yet. Press Arrange.` })
  const roomIds = new Set(rooms.map(r => r.id)), seen = new Map()
  for (const [id, a] of Object.entries(assign)) {
    if (!byId.has(String(id))) continue
    const room = rooms.find(r => r.id === a.room), p = parseSeat(a.seat)
    if (!room || !roomIds.has(a.room) || !p || p.row >= room.rows || p.col >= room.cols) { out.push({ level: 'bad', text: `${byId.get(String(id)).name} sits at a seat that no longer exists (${a.seat}). Press Arrange.` }); continue }
    const k = a.room + '|' + a.seat
    if ((plan.blocked || []).includes(k)) out.push({ level: 'bad', text: `${byId.get(String(id)).name} sits on a blocked seat (${a.seat} in ${room.name}).` })
    if (seen.has(k)) out.push({ level: 'bad', text: `${a.seat} in ${room.name} is given to two students: ${byId.get(String(id)).name} and ${seen.get(k)}.` }); else seen.set(k, byId.get(String(id)).name)
  }
  const used = {}; Object.values(assign).forEach(a => { used[a.room] = (used[a.room] || 0) + 1 })
  rooms.forEach(r => { if (used[r.id] && !(plan.duty?.[r.id] || []).length) out.push({ level: 'warn', text: `${r.name} has students but no invigilator.` }) })
  const who = new Map(); Object.entries(plan.duty || {}).forEach(([rid, names]) => names.forEach(n => { if (who.has(n) && who.get(n) !== rid) out.push({ level: 'bad', text: `${n} is on duty in two rooms.` }); who.set(n, rid) }))
  // neighbours from the same batch (left / right) — what "Mix batches" is meant to avoid
  let twins = 0; const at = new Map(); Object.entries(assign).forEach(([id, a]) => at.set(a.room + '|' + a.seat, byId.get(String(id))))
  for (const [k, s] of at) { const [rid, seat] = k.split('|'), p = parseSeat(seat); if (!p || !s) continue; const r = at.get(rid + '|' + seatLabel(p.row, p.col + 1)); if (r && s.batchKey && s.batchKey === r.batchKey) twins++ }
  if (twins) out.push({ level: 'info', text: `${twins} pair${twins === 1 ? '' : 's'} of neighbours are from the same batch. Use “Mix batches” to reduce this.` })
  if (!out.length) out.push({ level: 'ok', text: 'Everything is in order.' })
  return out
}

export const roomOfStudent = (plan, id) => { const a = plan?.assign?.[id]; if (!a) return null; const r = (plan.rooms || []).find(x => x.id === a.room); return r ? { room: r.name, seat: a.seat } : null }

export function planToCsv(plan, students) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  const rows = [['Room', 'Seat', 'Name', 'GCC', 'Batch']]
  const rooms = new Map((plan.rooms || []).map((r, i) => [r.id, { r, i }]))
  students.filter(s => plan.assign?.[s.id]).map(s => ({ s, a: plan.assign[s.id] }))
    .sort((x, y) => ((rooms.get(x.a.room)?.i ?? 99) - (rooms.get(y.a.room)?.i ?? 99)) || ((parseSeat(x.a.seat)?.row ?? 0) - (parseSeat(y.a.seat)?.row ?? 0)) || ((parseSeat(x.a.seat)?.col ?? 0) - (parseSeat(y.a.seat)?.col ?? 0)))
    .forEach(({ s, a }) => rows.push([rooms.get(a.room)?.r.name || '', a.seat, s.name, s.gcc, s.batch]))
  return rows.map(r => r.map(q).join(',')).join('\n')
}

export const emptyPlan = () => ({ blocked: [], pinned: [], absent: [], rooms: [newRoom(1), newRoom(2)], assign: {}, duty: {}, mode: 'mix', fill: 'spread', seed: 1, perRoom: 2, time: '10:00 AM', locked: false })
// A saved seat that is not a seat label (an old or hand-edited plan: "5", "A 1", no seat at all) would crash the screen; such a student is simply unseated.
export const cleanAssign = a => Object.fromEntries(Object.entries(a || {}).filter(([, v]) => v && v.room != null && parseSeat(v.seat)))
// where a seat sits, for sorting; a seat that does not parse goes last instead of crashing
export const seatPos = label => parseSeat(label) || { row: 9999, col: 9999 }

export function readPlan(raw) {
  try { const p = typeof raw === 'string' ? JSON.parse(raw) : raw; if (p && Array.isArray(p.rooms)) return { ...emptyPlan(), ...p, assign: cleanAssign(p.assign), duty: p.duty || {}, blocked: p.blocked || [], pinned: p.pinned || [], absent: p.absent || [] } } catch { /* fall through */ }
  return emptyPlan()
}

// Attendance on the exam day: per room and overall.
export function attendanceSummary(plan, students) {
  const absent = new Set((plan.absent || []).map(String)), rows = (plan.rooms || []).map(r => {
    const ids = students.filter(s => plan.assign?.[s.id]?.room === r.id).map(s => String(s.id))
    return { id: r.id, name: r.name, total: ids.length, absent: ids.filter(i => absent.has(i)).length, present: ids.filter(i => !absent.has(i)).length }
  })
  return { rows, total: rows.reduce((n, r) => n + r.total, 0), absent: rows.reduce((n, r) => n + r.absent, 0), present: rows.reduce((n, r) => n + r.present, 0) }
}

// Copy rooms, blocked seats, duty and seats of students who are still on the roll from another test's plan.
export function copyPlan(from, students) {
  const ids = new Set(students.map(s => String(s.id))), assign = {}
  for (const [id, a] of Object.entries(from.assign || {})) if (ids.has(String(id))) assign[id] = { ...a }
  return { ...from, assign, absent: [], locked: false, pinned: (from.pinned || []).filter(i => ids.has(String(i))) }
}
