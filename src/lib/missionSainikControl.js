// missionSainikControl.js — the admin Control room (pure, unit-tested): is each paper ready to print, who to remind, who did what.
import { queueRows } from './missionSainikDesk.js'

// One row per test: sections typed, sections signed off by the verifier, paper lock, saved seating plan, and what is still blocking.
export function readiness(series, questions, signoffs, settings, tasks, today) {
  const rows = queueRows(series, questions, tasks, today), by = new Map()
  for (const r of rows) { if (!by.has(r.test_no)) by.set(r.test_no, { series, test_no: r.test_no, test: r.test, date: r.date, daysLeft: r.daysLeft, sections: [] }); by.get(r.test_no).sections.push(r) }
  const signed = new Set((signoffs || []).filter(s => s.series === series).map(s => s.test_no + '|' + s.section))
  return [...by.values()].map(t => {
    const typed = t.sections.filter(s => s.state === 'done').length, verified = t.sections.filter(s => signed.has(t.test_no + '|' + s.section)).length
    const total = t.sections.length, locked = settings?.[`lock:${series}:${t.test_no}`] === 'on', plan = !!settings?.[`arrange:${series}:${t.test_no}`]
    const blockers = []
    const open = t.sections.filter(s => s.state !== 'done'); if (open.length) blockers.push(`${open.reduce((n, s) => n + s.missing, 0)} question(s) still to type in ${open.map(s => s.section).join(', ')}`)
    const unver = t.sections.filter(s => s.state === 'done' && !signed.has(t.test_no + '|' + s.section)); if (unver.length) blockers.push(`not verified: ${unver.map(s => s.section).join(', ')}`)
    const ready = typed === total && verified === total
    const level = ready ? 'ready' : t.daysLeft !== null && t.daysLeft <= 7 ? 'risk' : typed + verified > 0 ? 'watch' : 'idle'
    return { ...t, typed, verified, total, locked, plan, blockers, ready, level, lockable: ready && !locked }
  })
}
export const readySummary = list => ({ ready: list.filter(t => t.ready).length, risk: list.filter(t => t.level === 'risk').length, locked: list.filter(t => t.locked).length, lockable: list.filter(t => t.lockable).length })

// A message for every setter, listing only their own pending sections.
export function teacherReminders(tasks, labelOf, dueOf, nameOf = x => x, org = 'GNSI') {
  const by = new Map()
  for (const r of tasks) { if (r.status !== 'Pending' || !r.setter) continue; if (!by.has(r.setter)) by.set(r.setter, []); by.get(r.setter).push(r) }
  return [...by.entries()].map(([setter, list]) => {
    const lines = list.slice(0, 8).map(r => `• ${labelOf(r)} — due ${String(dueOf(r)).slice(5)}`)
    return { setter, count: list.length, text: `Dear ${nameOf(setter)},\nMission Sainik 2027: ${list.length} section${list.length === 1 ? ' is' : 's are'} still pending with you:\n${lines.join('\n')}${list.length > 8 ? `\n… and ${list.length - 8} more` : ''}\nPlease submit on time. — ${org}` }
  }).sort((a, b) => b.count - a.count)
}

// Audit entries → who did how much, most recently what.
export function activityByPerson(auditRows) {
  const by = new Map()
  for (const a of auditRows || []) {
    const k = a.actor || '(unknown)'; if (!by.has(k)) by.set(k, { who: k, n: 0, last: a.at, lastAction: a.action, actions: {} })
    const e = by.get(k); e.n++; e.actions[a.action] = (e.actions[a.action] || 0) + 1
    if (String(a.at) > String(e.last)) { e.last = a.at; e.lastAction = a.action }
  }
  return [...by.values()].map(e => ({ ...e, top: Object.entries(e.actions).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `${k} ×${v}`).join(', ') })).sort((a, b) => b.n - a.n)
}
