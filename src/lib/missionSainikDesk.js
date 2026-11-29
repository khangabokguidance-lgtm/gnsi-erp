// missionSainikDesk.js — the Computer desk of Mission Sainik (pure, unit-tested): the typing queue (which sections still need questions typed in),
// quality checks on the question bank (duplicates, broken options, answers, missing chapter) and a backup file.
import { TESTS, MOCK_TESTS, SUBJECTS, MOCK_SECTIONS } from '../missionSainikData.js'
import { settersOfRow } from './missionSainikAllot.js'

const norm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim()

// What each series needs: tests with their date, and sections with the number of questions.
export const DESK_SERIES = {
  pre:   { label: 'Pre Mock',  tab: 'prebuilder',   tests: () => TESTS.map(t => ({ no: t.no, id: t.id, date: t.date })),      sections: () => SUBJECTS.map(s => ({ label: s.label, q: 25 })) },
  mega:  { label: 'Mega Mock', tab: 'megabuilder',  tests: () => MOCK_TESTS.map(t => ({ no: t.no, id: t.id, date: t.date })),  sections: () => MOCK_SECTIONS.map(s => ({ label: s.label, q: s.q })) },
  daily: { label: 'Daily Test', tab: 'dailybuilder', tests: () => TESTS.map(t => ({ no: t.no, id: 'T-' + String(t.no).padStart(2, '0'), date: t.date })), sections: () => [['Mathematics', 20], ['Reasoning', 10], ['English Grammar', 10], ['General Knowledge', 10]].map(([label, q]) => ({ label, q })) },
}

const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000)

// One row per test × section: how many questions are in, how many are missing, who sets it, how close the test is.
export function queueRows(series, questions, tasks = [], today = '') {
  const def = DESK_SERIES[series]; if (!def) return []
  const have = new Map()
  for (const q of questions) if (q.series === series && !q.deleted_at) { const k = q.test_no + '|' + q.section; have.set(k, (have.get(k) || 0) + 1) }
  const setters = new Map()
  for (const t of tasks) if (t.kind === 'test' && series === 'pre') setters.set(t.test_no + '|' + t.subject, settersOfRow(t))
  const rows = []
  for (const t of def.tests()) for (const s of def.sections()) {
    const n = have.get(t.no + '|' + s.label) || 0, left = today && t.date ? daysBetween(today, t.date) : null
    rows.push({ series, test_no: t.no, test: t.id, date: t.date, section: s.label, need: s.q, have: n, missing: Math.max(0, s.q - n), extra: Math.max(0, n - s.q), setters: setters.get(t.no + '|' + s.label) || [], daysLeft: left,
      state: n >= s.q ? 'done' : left !== null && left < 0 ? 'late' : left !== null && left <= 7 ? 'urgent' : n > 0 ? 'started' : 'empty' })
  }
  return rows
}
export const queueSummary = rows => ({ sections: rows.length, done: rows.filter(r => r.state === 'done').length, missing: rows.reduce((n, r) => n + r.missing, 0), urgent: rows.filter(r => r.state === 'urgent' || r.state === 'late').length })
// What to type next: not done, tests still ahead first (soonest first), then past ones.
export const typingOrder = rows => rows.filter(r => r.state !== 'done').sort((a, b) => ((a.daysLeft ?? 9999) < 0) - ((b.daysLeft ?? 9999) < 0) || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999) || a.test_no - b.test_no || b.missing - a.missing)

// Quality checks on live questions.
export function findIssues(questions) {
  const live = questions.filter(q => !q.deleted_at), bad = [], seen = new Map(), dups = []
  for (const q of live) {
    const opts = ['option_a', 'option_b', 'option_c', 'option_d'].map(k => norm(q[k])), why = []
    if (!norm(q.question)) why.push('empty question')
    if (opts.some(o => !o)) why.push('an option is empty')
    else if (new Set(opts).size < 4) why.push('two options are the same')
    if (!/^[A-D]$/.test(String(q.answer || '').toUpperCase())) why.push('answer is not A–D')
    if (!norm(q.topic)) why.push('no chapter / topic')
    if (norm(q.question).length > 0 && norm(q.question).length < 8) why.push('question is very short')
    if (why.length) bad.push({ q, why })
    const k = q.series + '|' + norm(q.question)
    if (norm(q.question)) { if (seen.has(k)) dups.push([seen.get(k), q]); else seen.set(k, q) }
  }
  return { bad, dups, live: live.length }
}

// Backup file in the format the builders' "Import JSON" already reads.
export function backupFile(series, questions, institute = '') {
  const list = questions.filter(q => q.series === series && !q.deleted_at).map(({ id, created_at, deleted_at, deleted_by, ...r }) => r)   // eslint-disable-line no-unused-vars
  return { format: 'gnsi-qbank', version: 1, series, institute, exported_at: new Date().toISOString(), count: list.length, questions: list }
}

export function queueCsv(rows) {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`
  return [['Test', 'Date', 'Section', 'Needed', 'Typed', 'Missing', 'Setters', 'Status'], ...rows.map(r => [r.test, r.date, r.section, r.need, r.have, r.missing, r.setters.join(' + '), r.state])].map(r => r.map(q).join(',')).join('\n')
}
