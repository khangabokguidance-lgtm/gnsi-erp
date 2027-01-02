// formCollectionPlus.js — the extra tools of Admissions → Form Collection (no React, no database: unit-tested).
//   Duplicate warning     findDuplicates, duplicatesFor
//   Follow-up list        followUps, FOLLOW_OUTCOMES
//   Daily collection      dailyCollection
//   Change history        historyLines
//   Bulk actions          bulkPlan
//   Admit cards           admitPhotoPath, admitCardTargets

const clean = v => String(v ?? '').trim().replace(/\s+/g, ' ')
const digits = v => String(v ?? '').replace(/\D/g, '')

// ── Duplicate warning ──────────────────────────────────────────────────────────────────────────────────────
// The same child entered twice: on two paper forms, or on a paper form and the website. Cancelled forms are left
// out (cancelling one of the pair is how the office settles it).
export const nameKey = v => clean(v).toUpperCase().replace(/[^A-Z]/g, '')
export function phonesOf(r) {
  const d = r?.details || {}
  return [...new Set([r?.phone, d.whatsapp, d.mobile2].map(p => digits(p).slice(-10)).filter(p => p.length === 10))]
}
// A row's "who is this" keys. Same name + same date of birth, or same name + same father, is the same child.
function keysOf(r) {
  const d = r?.details || {}
  const n = nameKey(r?.student_name)
  const k = []
  if (n && d.dob) k.push(['dob', n + '|' + d.dob])
  if (n && nameKey(d.father_name)) k.push(['father', n + '|' + nameKey(d.father_name)])
  phonesOf(r).forEach(p => { k.push(['phone', p]); if (n) k.push(['namephone', n + '|' + p]) })
  return k
}
const WHY = {
  namephone: 'same name and phone',
  dob: 'same name and date of birth',
  father: "same name and father's name",
  phone: 'same phone number (brother or sister?)',
}
const RANK = ['namephone', 'dob', 'father', 'phone']
// Map of row id → [{ id, form_no, student_name, why, strong }] — the other rows it looks like.
// "strong" = almost surely the same child; a shared phone alone may be a brother or sister.
export function findDuplicates(rows) {
  const live = (rows || []).filter(r => r && r.status !== 'Cancelled')
  const buckets = new Map()
  live.forEach(r => keysOf(r).forEach(([kind, key]) => {
    const b = kind + ':' + key
    if (!buckets.has(b)) buckets.set(b, [])
    buckets.get(b).push(r)
  }))
  const out = new Map()
  for (const [b, list] of buckets) {
    if (list.length < 2) continue
    const kind = b.slice(0, b.indexOf(':'))
    for (const r of list) {
      for (const o of list) {
        if (o === r) continue
        const have = out.get(r.id) || []
        const prev = have.find(x => x.id === o.id)
        if (prev) { if (RANK.indexOf(kind) < RANK.indexOf(prev.kind)) Object.assign(prev, { kind, why: WHY[kind], strong: kind !== 'phone' }) }
        else have.push({ id: o.id, form_no: o.form_no, student_name: o.student_name, online: !!o.online, kind, why: WHY[kind], strong: kind !== 'phone' })
        out.set(r.id, have)
      }
    }
  }
  return out
}
// Warnings for a form about to be saved (input may be new: no id yet).
export function duplicatesFor(input, rows) {
  const me = { ...input, id: input?.id ?? '__new__' }
  const others = (rows || []).filter(r => r.id !== me.id)
  if (me.status === 'Cancelled') return []
  const found = findDuplicates([me, ...others]).get(me.id) || []
  return found.map(x => `${x.form_no} ${x.student_name}${x.online ? ' (online)' : ''}: ${x.why}`)
}

// ── Follow-up list ─────────────────────────────────────────────────────────────────────────────────────────
// Forms taken but not brought back: oldest first, with the last call note and the next call date.
export const FOLLOW_OUTCOMES = ['Will bring the form', 'Not reachable', 'Call again later', 'Not interested', 'Other']
const dayNum = iso => Math.floor(new Date(String(iso).slice(0, 10) + 'T00:00:00Z').getTime() / 86400000)
export function daysBetween(from, to) {
  if (!from || !to) return 0
  return Math.max(0, dayNum(to) - dayNum(from))
}
// notes: rows of admission_form_followups ({ form_id, note, outcome, next_call, by_name, created_at }).
export function followUps(rows, notes = [], todayIso) {
  const byForm = new Map()
  ;(notes || []).forEach(n => {
    const k = String(n.form_id)
    if (!byForm.has(k)) byForm.set(k, [])
    byForm.get(k).push(n)
  })
  for (const l of byForm.values()) l.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
  return (rows || [])
    .filter(r => r && !r.online && r.status === 'Taken')
    .map(r => {
      const calls = byForm.get(String(r.id)) || []
      const last = calls[0] || null
      const next = last?.next_call || null
      return {
        form: r, calls, last,
        daysOut: daysBetween(r.taken_on, todayIso),
        nextCall: next,
        due: !last || (next ? next <= todayIso : daysBetween(String(last.created_at).slice(0, 10), todayIso) >= 3),
        gaveUp: last?.outcome === 'Not interested',
      }
    })
    .sort((a, b) => (a.gaveUp - b.gaveUp) || (b.due - a.due) || (b.daysOut - a.daysOut) || String(a.form.form_no).localeCompare(String(b.form.form_no), undefined, { numeric: true }))
}

// ── Daily collection report ────────────────────────────────────────────────────────────────────────────────
// Paper forms by the day they were taken (the fee is paid at the counter when the form is taken): forms, fee by
// cash / UPI / bank, free forms, and who took them. Online forms are counted apart (paid by GPay on the website).
const MODE_KEY = { Cash: 'cash', UPI: 'upi', Bank: 'bank' }
const blankDay = date => ({ date, forms: 0, returned: 0, cash: 0, upi: 0, bank: 0, other: 0, free: 0, unpaid: 0, total: 0, online: 0, onlineFee: 0, staff: {} })
export function dailyCollection(rows, { from = '', to = '' } = {}) {
  const days = new Map()
  const get = d => { if (!days.has(d)) days.set(d, blankDay(d)); return days.get(d) }
  const inRange = d => !!d && (!from || d >= from) && (!to || d <= to)
  for (const r of rows || []) {
    if (!r || r.status === 'Cancelled') continue
    if (r.online) {
      if (inRange(r.taken_on)) { const x = get(r.taken_on); x.online++; x.onlineFee += Number(r.fee_paid) || 0 }
      continue
    }
    if (inRange(r.received_on)) get(r.received_on).returned++
    if (!inRange(r.taken_on)) continue
    const x = get(r.taken_on)
    x.forms++
    const amt = Number(r.fee_paid) || 0
    const who = clean(r.received_by) || 'Not recorded'
    const s = x.staff[who] || (x.staff[who] = { forms: 0, total: 0, cash: 0 })
    s.forms++
    if (r.pay_mode === 'Free / waived') { x.free++; continue }
    if (!amt) { x.unpaid++; continue }
    const k = MODE_KEY[r.pay_mode] || 'other'
    x[k] += amt; x.total += amt; s.total += amt
    if (k === 'cash') s.cash += amt
  }
  const list = [...days.values()].sort((a, b) => b.date.localeCompare(a.date))
  const sum = list.reduce((t, d) => {
    for (const k of ['forms', 'returned', 'cash', 'upi', 'bank', 'other', 'free', 'unpaid', 'total', 'online', 'onlineFee']) t[k] += d[k]
    for (const [who, s] of Object.entries(d.staff)) {
      const ts = t.staff[who] || (t.staff[who] = { forms: 0, total: 0, cash: 0 })
      ts.forms += s.forms; ts.total += s.total; ts.cash += s.cash
    }
    return t
  }, blankDay('total'))
  return { days: list, total: sum }
}

// ── Change history ─────────────────────────────────────────────────────────────────────────────────────────
// Rows of admission_form_audit, written by the database trigger admission_forms_audit on every change:
//   { action: insert | update | delete, changes, actor, at }. On an update, changes is { field: [old, new] } and a
//   detail field is named "details.<key>"; on insert / delete it holds the main values of the form.
const FIELD_LABEL = {
  form_no: 'Form No.', student_name: 'Name', course: 'Course', current_class: 'Class', school: 'School', phone: 'Mobile',
  taken_on: 'Date taken', received_on: 'Date back', fee_paid: 'Fee', pay_mode: 'Paid by', receipt_no: 'Receipt / UTR',
  status: 'Status', remarks: 'Remarks', exam_id: 'Entrance test', candidate_id: 'Roll number link', session: 'Session',
}
const DETAIL_LABEL = {
  dob: 'Date of birth', gender: 'Gender', category: 'Category', idp: 'IDP', father_name: "Father's name", father_job: "Father's job",
  mother_name: "Mother's name", mother_job: "Mother's job", guardian_name: 'Guardian', guardian_relation: 'Relation', whatsapp: 'WhatsApp',
  mobile2: 'Other mobile', addr_locality: 'Locality', addr_village: 'Village', addr_po: 'Post office', addr_district: 'District',
  addr_pin: 'PIN', verified_by: 'Verified by', aadhaar_last4: 'Aadhaar (last 4)', photo: 'Photo pasted', photo_path: 'Photo for admit card',
  declaration: 'Declaration', heard: 'How they heard', docs: 'Documents', records: 'Academic record',
}
const show = v => {
  if (v == null || v === '') return '—'
  if (v === true) return 'Yes'
  if (Array.isArray(v)) return v.length ? v.map(x => (typeof x === 'object' ? Object.values(x).filter(Boolean).join(' ') : x)).join(', ') : '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}
export function historyLines(entries) {
  return (entries || [])
    .slice()
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .map(e => {
      const parts = []
      const ch = e.changes && typeof e.changes === 'object' ? e.changes : {}
      if (e.action === 'update') {
        for (const [k, pair] of Object.entries(ch)) {
          if (k === 'updated_at' || k === 'created_at' || k === 'id') continue
          const [a, b] = Array.isArray(pair) ? pair : [null, pair]
          if (k.startsWith('details.')) {
            const dk = k.slice(8)
            if (dk === 'photo_path') parts.push(`${DETAIL_LABEL[dk]}: ${b ? (a ? 'changed' : 'added') : 'removed'}`)
            else parts.push(`${DETAIL_LABEL[dk] || dk}: ${show(a)} → ${show(b)}`)
            continue
          }
          if (k === 'candidate_id' || k === 'exam_id') { parts.push(b ? 'Roll number given' : 'Roll number link removed'); continue }
          parts.push(`${FIELD_LABEL[k] || k}: ${show(a)} → ${show(b)}`)
        }
      } else {
        for (const [k, v] of Object.entries(ch)) if (v != null && v !== '') parts.push(`${FIELD_LABEL[k] || k}: ${show(v)}`)
      }
      const what = e.action === 'insert' ? 'Form entered' : e.action === 'delete' ? 'Form deleted' : parts.length ? '' : 'Saved (no change)'
      return { at: e.at, by: clean(e.actor) || 'Unknown', what, parts: [...new Set(parts)] }
    })
}

// ── Bulk actions ───────────────────────────────────────────────────────────────────────────────────────────
// Which of the ticked forms an action applies to, and why the others are skipped.
// ready(r, patch) = the form passes the save checks with that change (compulsory fields filled).
export const BULK_ACTIONS = {
  submitted: 'Mark submitted',
  verified: 'Mark checked',
  cancel: 'Cancel forms',
  roll: 'Give roll numbers',
  admit: 'Print admit cards',
  remind: 'WhatsApp one by one',
  csv: 'CSV of ticked forms',
}
export function bulkPlan(action, rows, { ready = () => true, hasRoll = () => false, canMessage = () => false, todayIso = '' } = {}) {
  const todo = [], skip = []
  const no = (r, why) => skip.push({ r, why })
  for (const r of rows || []) {
    if (action === 'csv') { todo.push(r); continue }
    if (action === 'admit') { hasRoll(r) ? todo.push(r) : no(r, 'no roll number yet'); continue }
    if (action === 'remind') { canMessage(r) ? todo.push(r) : no(r, 'no WhatsApp number, or nothing to send at this step'); continue }
    if (r.online) { no(r, 'online form (change it in the Entrance Exam tab)'); continue }
    if (action === 'submitted') {
      if (r.status !== 'Taken') no(r, 'already back')
      else if (!ready(r, { status: 'Submitted', received_on: todayIso })) no(r, 'details missing: open the form')
      else todo.push(r)
    } else if (action === 'verified') {
      if (!['Submitted', 'Incomplete'].includes(r.status)) no(r, r.status === 'Taken' ? 'not back yet' : 'already ' + r.status.toLowerCase())
      else if (!ready(r, { status: 'Verified', received_on: r.received_on || todayIso })) no(r, 'details missing: open the form')
      else todo.push(r)
    } else if (action === 'cancel') {
      if (r.status === 'Cancelled') no(r, 'already cancelled')
      else if (hasRoll(r)) no(r, 'has a roll number (remove it in the Entrance Exam tab first)')
      else todo.push(r)
    } else if (action === 'roll') {
      if (r.status !== 'Verified') no(r, 'not checked yet')
      else if (hasRoll(r)) no(r, 'already has a roll number')
      else todo.push(r)
    }
  }
  return { todo, skip }
}
export function skipSummary(skip) {
  const by = new Map()
  skip.forEach(({ why }) => by.set(why, (by.get(why) || 0) + 1))
  return [...by].map(([why, n]) => `${n} ${why}`).join('; ')
}

// ── Admit cards ────────────────────────────────────────────────────────────────────────────────────────────
// The photo to print: the candidate's own (uploaded online or in the Entrance tab), else the form's photo.
export const admitPhotoPath = (form, cand) => cand?.photo_url || form?.details?.photo_path || ''
// Storage path for a photo taken for a paper form (inside student_photos/, which staff may write to).
export function formPhotoPath(session, formNo, type = 'image/jpeg', stamp = Date.now()) {
  const ext = (String(type).split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace(/[^a-z0-9]/g, '')
  const safe = String(formNo || 'form').replace(/[^A-Za-z0-9-]/g, '_')
  return `student_photos/admission_forms/${String(session || '').replace(/[^0-9-]/g, '')}/${safe}-${stamp}.${ext}`
}
// Forms that will get a printed card, sorted by roll number (so the pile comes out in seating order).
export function admitCardTargets(rows, linkOf) {
  return (rows || [])
    .map(r => ({ r, c: linkOf(r)?.c || null }))
    .filter(x => x.c && x.r.status !== 'Cancelled')
    .sort((a, b) => String(a.c.exam_id).localeCompare(String(b.c.exam_id)) || (Number(a.c.roll_number) || 0) - (Number(b.c.roll_number) || 0) || String(a.c.roll_number).localeCompare(String(b.c.roll_number), undefined, { numeric: true }))
}

// ── Class-wise summary ─────────────────────────────────────────────────────────────────────────────────────
// One row per class now studying ("5", "5th", "Std V" count as Class 5): how far its forms have got, the fee,
// courses, boys / girls, and its students A to Z. stage(r) is the row's step id (see STEPS); cancelled forms are
// counted apart and left out of the rest.
const STEP_ORDER = ['taken', 'submitted', 'verified', 'roll', 'admit', 'appeared', 'marks', 'result', 'admitted']
export function classSummary(rows, { classOf, stage, noClass = 'Not filled' }) {
  const by = new Map()
  for (const r of rows || []) {
    const cls = classOf(r.current_class)
    if (!by.has(cls)) by.set(cls, { cls, total: 0, taken: 0, back: 0, checked: 0, roll: 0, admitted: 0, cancelled: 0, fee: 0, online: 0, boys: 0, girls: 0, courses: {}, students: [] })
    const c = by.get(cls)
    const st = stage(r)
    if (st === 'cancelled' || r.status === 'Cancelled') { c.cancelled++; continue }
    const at = STEP_ORDER.indexOf(st)
    c.total++
    if (at === 0) c.taken++
    if (at >= 1) c.back++
    if (at >= 2) c.checked++
    if (at >= 3) c.roll++
    if (st === 'admitted') c.admitted++
    if (r.online) c.online++
    c.fee += Number(r.fee_paid) || 0
    const g = clean(r.details?.gender).toLowerCase()
    if (g === 'boy' || g === 'male') c.boys++
    else if (g === 'girl' || g === 'female') c.girls++
    if (r.course) c.courses[r.course] = (c.courses[r.course] || 0) + 1
    c.students.push(r)
  }
  const list = [...by.values()].filter(c => c.total || c.cancelled)
  list.forEach(c => c.students.sort((a, b) => clean(a.student_name).localeCompare(clean(b.student_name))))
  return list.sort((a, b) => (a.cls === noClass) - (b.cls === noClass) || a.cls.localeCompare(b.cls, undefined, { numeric: true }))
}

// ── Admit card print desk ──────────────────────────────────────────────────────────────────────────────────
// What a card would print badly with. block = the card is left out unless staff choose to print anyway.
export function admitChecks(form, cand, { photo = '' } = {}) {
  const out = []
  if (!photo) out.push({ key: 'photo', label: 'No photo', block: true })
  if (!cand?.dob && !form?.details?.dob) out.push({ key: 'dob', label: 'No date of birth', block: true })
  if (!clean(cand?.father_name) && !clean(form?.details?.father_name)) out.push({ key: 'father', label: "No father's name", block: false })
  if (!clean(cand?.room) && !clean(cand?.seat_no)) out.push({ key: 'seat', label: 'No room / seat', block: false })
  return out
}
// Verified, not issued yet, and held back only by an unpaid fee: an admin may still print this card.
export function feeOnlyHold(cand, exam) {
  return !!cand && cand.status === 'Registered' && !!cand.verified && Number(exam?.application_fee) > 0 && !['Paid', 'Waived'].includes(cand.fee_status)
}
// Exam details that would print as "To be announced".
export function examGaps(exam) {
  if (!exam) return []
  return [['exam_date', 'exam date'], ['exam_time', 'exam time'], ['reporting_time', 'reporting time'], ['venue', 'venue']]
    .filter(([k]) => !clean(exam[k])).map(([, l]) => l)
}
// Earlier prints of this card (kept in the candidate's reg_details.admit_prints).
export const admitPrints = cand => (Array.isArray(cand?.reg_details?.admit_prints) ? cand.reg_details.admit_prints : [])
export function withPrint(cand, { at, by, feeUnpaid = false }) {
  const prints = [...admitPrints(cand), feeUnpaid ? { at, by, fee_unpaid: true } : { at, by }].slice(-20)
  return { ...(cand?.reg_details || {}), admit_prints: prints }
}

// ---- Test cards at the top of Form Collection: countdown, live numbers and quick edit ----

// How far the test date is from today: { tone: 'none' | 'past' | 'today' | 'soon' | 'ok', days, label }.
export function examCountdown(exam, todayIso) {
  const d = clean(exam?.exam_date).slice(0, 10)
  if (!d || !todayIso) return { tone: 'none', days: null, label: 'Date not set' }
  const days = dayNum(d) - dayNum(todayIso)
  if (!Number.isFinite(days)) return { tone: 'none', days: null, label: 'Date not set' }
  if (days < 0) return { tone: 'past', days, label: `Date passed ${-days} day${days === -1 ? '' : 's'} ago` }
  if (days === 0) return { tone: 'today', days, label: 'Test is today' }
  if (days === 1) return { tone: 'soon', days, label: 'Test is tomorrow' }
  return { tone: days <= 7 ? 'soon' : 'ok', days, label: `${days} days to go` }
}

// Live numbers of one test from its candidates.
export function testPulse(cands, exam) {
  const list = exam ? (cands || []).filter(c => String(c.exam_id) === String(exam.id)) : []
  const feeDue = Number(exam?.application_fee) > 0
  const rooms = {}
  for (const c of list) if (clean(c.room)) rooms[clean(c.room)] = (rooms[clean(c.room)] || 0) + 1
  return {
    registered: list.length,
    seats: Number(exam?.total_seats) || 0,
    paid: feeDue ? list.filter(c => ['Paid', 'Waived'].includes(c.fee_status)).length : list.length,
    unpaid: feeDue ? list.filter(c => !['Paid', 'Waived'].includes(c.fee_status)).length : 0,
    issued: list.filter(c => ['Hall Ticket Issued', 'Appeared', 'Absent'].includes(c.status)).length,
    printed: list.filter(c => admitPrints(c).length > 0).length,
    seated: list.filter(c => clean(c.room)).length,
    rooms: Object.entries(rooms).sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([name, n]) => ({ name, n })),
  }
}

// Check the quick-edit form of a test; returns { patch, errors }. Times are HH:MM (24 hour).
export function cleanExamEdit(input, { withFee = false } = {}) {
  const errors = [], patch = {}
  const date = clean(input?.exam_date)
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push('Date must be a full date.')
  patch.exam_date = date || null
  for (const [k, label] of [['exam_time', 'Exam time'], ['reporting_time', 'Reporting time']]) {
    const v = clean(input?.[k])
    if (v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) errors.push(`${label} must be like 10:00.`)
    patch[k] = v || null
  }
  if (patch.exam_time && patch.reporting_time && patch.reporting_time > patch.exam_time) errors.push('Reporting time must be before the exam time.')
  patch.venue = clean(input?.venue) || null
  if (withFee) {
    const fee = clean(input?.application_fee)
    if (fee && !(Number(fee) >= 0)) errors.push('Fee must be a number.')
    patch.application_fee = fee === '' ? null : Number(fee)
  }
  return { patch, errors }
}
