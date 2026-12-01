// missionSainikLeague.js — the Mission Sainik Teacher League: points ONLY for work that has been accepted.
// Pure (no React, no Supabase) and unit-tested.
//
// Every point is a tally entry { kind, pts, at, what, by } dated on the day the work was ACCEPTED, and naming who accepted it:
//   • a Pre Mock section scores when it is verified (or approved) — not when it is merely submitted
//   • a verification scores when the admin approves that section (the verification itself was accepted)
//   • questions and practice sets score when their section is signed off (verified) in the paper builder
//   • quality and style, on accepted sections only: early upload, explanations, hard questions, a balanced Easy/Medium/Hard mix,
//     and a section that passed with no review note
// Work that is in but not accepted yet is listed as "waiting" and scores nothing until it is accepted.
// Overdue sections cost points (that is a fact on the board, not something to accept).

export const RULES = [
  ['submit', 20, 'Pre Mock section accepted (verified or approved)'],
  ['early', 10, 'It was submitted on or before the due date (bonus)'],
  ['approved', 10, 'Your section approved by the admin'],
  ['verify', 15, 'Your verification accepted (the section was approved)'],
  ['question', 1, 'Each question in a verified section (Practice, Pre Mock, Mega, Daily)'],
  ['set', 15, 'Your complete practice set, verified'],
  ['earlyup', 10, 'Early uploader: all your questions in a section were in 3+ days before its test date'],
  ['explain', 1, 'Each accepted question with an explanation'],
  ['hard', 1, 'Each accepted Hard question'],
  ['balanced', 5, 'Balanced setter: Easy, Medium and Hard all in one accepted section'],
  ['clean', 5, 'Clean section: verified with no review note against it'],
  ['overdue', -10, 'Each of your sections now overdue'],
]
export const PTS = Object.fromEntries(RULES.map(([k, p]) => [k, p]))
export const PERIODS = [['week', 'This week'], ['month', 'This month'], ['all', 'All time']]
const SERIES = { practice: 'PB', pre: 'PMT', mega: 'MT', daily: 'T' }

export const EARLY_DAYS = 3
const day = ts => (ts ? String(ts).slice(0, 10) : '')
const DAY = 86400000
const isoOf = ms => new Date(ms).toISOString().slice(0, 10)
const code = (series, n) => `${SERIES[series] || series}-${String(n).padStart(2, '0')}`
const taskName = t => `${t.kind === 'test' ? code('pre', t.test_no) : 'Practice ' + (t.test_no ? code('practice', t.test_no) : '')} · ${t.subject}`

// The first day of the period that contains `today` (weeks start on Monday).
export function periodStart(period, today) {
  if (period === 'all') return ''
  if (period === 'month') return today.slice(0, 8) + '01'
  const d = new Date(today + 'T00:00:00Z')
  return isoOf(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY)
}

// people: [name] · tasks: mission_sainik_tasks rows (+ due) · questions: [{ series, test_no, section, uploaded_by, created_at }]
// signoffs: mission_sainik_signoffs rows [{ series, test_no, section, verified_by, verified_at }] · practiceQ: { [section label]: per set }
// questions may carry explanation and difficulty ('Easy' | 'Medium' | 'Hard') · reviews: [{ series, test_no, section }] review notes
// dateOf(series, testNo): the test's date 'YYYY-MM-DD' (Practice: the Pre Mock it prepares for), for the early-upload bonus
// match(raw, name): does a stored name belong to this person · settersOf(task): names that set a task
export function league({ people = [], tasks = [], questions = [], signoffs = [], reviews = [], practiceQ = {}, dateOf = () => '', today, period = 'week', match, settersOf }) {
  const from = periodStart(period, today)
  const inPeriod = d => !!d && (!from || d >= from) && d <= today
  const signed = new Map(signoffs.map(s => [`${s.series}|${s.test_no}|${s.section}`, s]))
  const noted = new Set(reviews.map(r => `${r.series}|${r.test_no}|${r.section}`))

  const out = people.map(name => {
    const all = []       // every accepted entry, all time (for the tally and the streak)
    const waiting = []   // in, but not accepted yet: { what, why }
    const add = (kind, at, what, by, n = 1) => all.push({ kind, pts: PTS[kind] * n, n, at, what, by: by || '' })

    const mine = tasks.filter(t => (settersOf(t) || []).some(s => match(s, name)))
    for (const t of mine) {
      if (t.status === 'Verified' || t.status === 'Approved') {
        const at = t.verified_on || t.approved_on
        add('submit', at, taskName(t), t.verifier ? `verified by ${t.verifier}` : 'verified')
        if (t.due && t.submitted_on && t.submitted_on <= t.due) add('early', at, `${taskName(t)} · in by ${t.due}`, 'on time')
      } else if (t.status === 'Submitted') waiting.push({ what: taskName(t), why: 'submitted — waiting for verification' })
      if (t.status === 'Approved' && t.approved_on) add('approved', t.approved_on, taskName(t), 'approved by the admin')
    }
    for (const t of tasks) {
      if (!t.verifier || !match(t.verifier, name)) continue
      if (t.status === 'Approved' && t.approved_on) add('verify', t.approved_on, `verified ${taskName(t)}`, 'approved by the admin')
      else if (t.status === 'Verified') waiting.push({ what: `verified ${taskName(t)}`, why: 'waiting for the admin to approve' })
    }

    // questions, grouped by the section they sit in; they score only when that section is signed off
    const groups = new Map()
    for (const q of questions) {
      if (!match(q.uploaded_by, name)) continue
      const k = `${q.series}|${q.test_no}|${q.section}`
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(q)
    }
    for (const [k, list] of groups) {
      const [series, no, section] = k.split('|'), n = list.length
      const so = signed.get(k), what = `${code(series, no)} · ${section}`
      if (!so) { waiting.push({ what: `${n} question${n === 1 ? '' : 's'} · ${what}`, why: 'section not verified yet' }); continue }
      const at = day(so.verified_at), by = `verified by ${so.verified_by}`
      add('question', at, `${n} question${n === 1 ? '' : 's'} · ${what}`, by, n)
      if (series === 'practice' && n >= (Number(practiceQ[section]) || 25)) add('set', at, `practice set ${what}`, by)
      const explained = list.filter(q => String(q.explanation || '').trim().length >= 10).length
      if (explained) add('explain', at, `${explained} explained · ${what}`, by, explained)
      const levels = new Set(list.map(q => q.difficulty).filter(Boolean))
      const hard = list.filter(q => q.difficulty === 'Hard').length
      if (hard) add('hard', at, `${hard} Hard · ${what}`, by, hard)
      if (levels.has('Easy') && levels.has('Medium') && levels.has('Hard')) add('balanced', at, `Easy + Medium + Hard · ${what}`, by)
      if (!noted.has(k)) add('clean', at, `no review notes · ${what}`, by)
      const due = dateOf(series, Number(no)), lastUp = list.map(q => day(q.created_at)).sort().pop()
      if (due && lastUp && new Date(due + 'T00:00:00Z') - new Date(lastUp + 'T00:00:00Z') >= EARLY_DAYS * DAY) add('earlyup', at, `${what} · all in by ${lastUp}, test ${due}`, by)
    }

    const overdue = mine.filter(t => t.status === 'Pending' && t.due && today > t.due)
    const entries = all.filter(e => inPeriod(e.at)).sort((a, b) => b.at.localeCompare(a.at) || b.pts - a.pts)
    if (overdue.length) entries.push({ kind: 'overdue', pts: PTS.overdue * overdue.length, n: overdue.length, at: today, what: overdue.map(taskName).join('; '), by: 'overdue now' })

    const sum = k => entries.filter(e => e.kind === k).reduce((a, e) => a + e.n, 0)
    const points = entries.reduce((a, e) => a + e.pts, 0)
    // streak: consecutive days (ending today or yesterday) on which some of their work was accepted
    const days = new Set(all.map(e => e.at).filter(Boolean))
    const t0 = new Date(today + 'T00:00:00Z').getTime()
    let streak = 0, c = days.has(today) ? t0 : t0 - DAY
    while (days.has(isoOf(c))) { streak++; c -= DAY }
    const allN = k => all.filter(e => e.kind === k).reduce((a, e) => a + e.n, 0)
    const badges = [
      ['🔥', 'On fire', `work accepted ${streak} days running`, streak >= 3],
      ['⚡', 'Early bird', 'an accepted section that came in on time', allN('early') > 0],
      ['📚', 'Question machine', '100+ accepted questions', allN('question') >= 100],
      ['🧩', 'Set finisher', '5+ verified practice sets', allN('set') >= 5],
      ['🔍', 'Sharp eye', '3+ verifications accepted', allN('verify') >= 3],
      ['🛡️', 'Never late', 'nothing overdue', mine.length > 0 && overdue.length === 0],
      ['💎', 'Quality setter', '3+ clean sections', allN('clean') >= 3],
      ['🎯', 'Balanced setter', 'Easy, Medium and Hard mixed in 3+ sections', allN('balanced') >= 3],
      ['🌅', 'Early uploader', '3+ sections in well before the test', allN('earlyup') >= 3],
    ].filter(b => b[3]).map(([icon, label, hint]) => ({ icon, label, hint }))
    return {
      name, points, streak, badges, overdue: overdue.length, entries, waiting,
      parts: Object.fromEntries(RULES.filter(([k]) => k !== 'overdue').map(([k]) => [k, sum(k)])),
      quality: sum('explain') + sum('hard') + sum('balanced') * 5 + sum('clean') * 5 + sum('earlyup') * 10,
    }
  })
  out.sort((a, b) => b.points - a.points || b.parts.question - a.parts.question || a.name.localeCompare(b.name))
  let rank = 0, last = null
  out.forEach((r, i) => { if (r.points !== last) { rank = i + 1; last = r.points } r.rank = rank })
  return out
}
