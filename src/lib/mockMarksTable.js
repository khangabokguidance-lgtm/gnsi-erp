// mockMarksTable.js — the saved Mock marks of a test as an export table: one line per student with every detail
// (rank, class rank, GCC, phone, class, each subject with its %, total, %, grade, best / weakest subject, present or absent).
// Pure: the Excel and Word writers (mockMarksExport.js) and the tests use it.
import { keyOf } from './missionSainikExam.js'

export const gradeOf = p => (p == null ? '' : p >= 90 ? 'A+' : p >= 75 ? 'A' : p >= 60 ? 'B' : p >= 45 ? 'C' : p >= 33 ? 'D' : 'E')
const pct = (a, b) => (b ? Math.round((Number(a) || 0) / b * 1000) / 10 : null)
const num = v => (v == null || v === '' ? null : Number(v))

// students: roster entries ({ id, name, gcc, phone, batch }); rows: the saved results of THIS test (any batch)
// → { head, lines: [{ cells, present, batch }], summary }
export function mockMarksTable({ students = [], rows = [], sections = [], phones = true }) {
  const byKey = new Map(), byKeyBatch = new Map()
  for (const r of rows) { byKey.set(keyOf(r), r); byKeyBatch.set(`${r.batch}|${keyOf(r)}`, r) }
  const maxTotal = sections.reduce((a, x) => a + x.max, 0)
  const items = students.map(s => {
    const k = keyOf({ gcc_no: s.gcc, student_name: s.name })
    const r = byKeyBatch.get(`${s.batch}|${k}`) || byKey.get(k) || null
    const total = r ? num(r.total) ?? 0 : null
    return { s, r, total, percent: r ? pct(total, num(r.max_total) || maxTotal) : null }
  })
  // ranks among the students who sat the test: overall, and within their class
  const sat = items.filter(i => i.r).sort((a, b) => b.total - a.total)
  const rank = new Map(), cls = new Map()
  sat.forEach((i, n) => { rank.set(i, n && sat[n - 1].total === i.total ? rank.get(sat[n - 1]) : n + 1) })
  for (const b of new Set(sat.map(i => i.s.batch))) {
    const l = sat.filter(i => i.s.batch === b)
    l.forEach((i, n) => { cls.set(i, n && l[n - 1].total === i.total ? cls.get(l[n - 1]) : n + 1) })
  }
  const head = ['Rank', 'Class rank', 'Name', 'GCC no.', 'Phone', 'Class', ...sections.flatMap(x => [`${x.subject} (/${x.max})`, `${x.subject} %`]), `Total (/${maxTotal})`, '%', 'Grade', 'Best subject', 'Weakest subject', 'Status']
  const order = [...items].sort((a, b) => (a.r ? 0 : 1) - (b.r ? 0 : 1) || (a.r && b.r ? b.total - a.total : 0) || String(a.s.batch).localeCompare(String(b.s.batch)) || a.s.name.localeCompare(b.s.name))
  const lines = order.map(i => {
    const { s, r } = i
    if (!r) return { present: false, batch: s.batch, cells: ['—', '—', s.name, s.gcc || '', s.phone || '', s.batch || '', ...sections.flatMap(() => ['', '']), '', '', '', '', '', 'Absent'] }
    const subj = sections.map(x => ({ x, m: num(r.marks?.[x.subject]), p: pct(r.marks?.[x.subject], num(r.max_marks?.[x.subject]) || x.max) }))
    const have = subj.filter(v => v.m != null)
    const best = have.length ? have.reduce((a, b) => (b.p > a.p ? b : a)) : null
    const weak = have.length ? have.reduce((a, b) => (b.p < a.p ? b : a)) : null
    return {
      present: true, batch: s.batch,
      cells: [rank.get(i), cls.get(i), s.name, s.gcc || r.gcc_no || '', s.phone || '', s.batch || r.batch || '', ...subj.flatMap(v => [v.m ?? '', v.p ?? '']), i.total, i.percent ?? '', gradeOf(i.percent), best ? best.x.subject : '', weak && have.length > 1 ? weak.x.subject : '', 'Present'],
    }
  })
  const totals = sat.map(i => i.total)
  const avg = totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) / totals.length * 10) / 10 : null
  const summary = {
    students: items.length, present: sat.length, absent: items.length - sat.length, maxTotal,
    average: avg, highest: totals.length ? Math.max(...totals) : null, lowest: totals.length ? Math.min(...totals) : null,
    topper: sat[0] ? sat[0].s.name : '',
    subjects: sections.map(x => { const ms = sat.map(i => num(i.r.marks?.[x.subject])).filter(v => v != null); return { subject: x.subject, max: x.max, average: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length * 10) / 10 : null, highest: ms.length ? Math.max(...ms) : null } }),
  }
  if (!phones) { const k = head.indexOf('Phone'); if (k >= 0) { head.splice(k, 1); lines.forEach(l => l.cells.splice(k, 1)) } }   // teachers' copies carry no phone numbers
  return { head, lines, summary }
}
