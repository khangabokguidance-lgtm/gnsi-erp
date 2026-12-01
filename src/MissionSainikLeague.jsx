// MissionSainikLeague.jsx — Mission Sainik → "Teacher League": a friendly competition among the question-setting teachers.
// Points come only from ACCEPTED work (verified / approved sections, see lib/missionSainikLeague.js RULES), with bonuses for quality and
// setting style, ranked for this week, this month or all time. Each teacher's row opens their tally: every point, its date and who
// accepted it, plus the work still waiting for acceptance. Everyone sees the same board.
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { Avatar } from './MissionSainikUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { league, periodStart, RULES, PERIODS } from './lib/missionSainikLeague'
import { fullName } from './missionSainikData'

const MEDAL = [['#e6c35e', '#8a6a1f', '🥇'], ['#d9dee7', '#6b7689', '🥈'], ['#e3a77a', '#8a4b22', '🥉']]
const PART = [['submit', 'Accepted'], ['early', 'On time'], ['approved', 'Approved'], ['verify', 'Verifications'], ['question', 'Questions'], ['set', 'Sets'], ['earlyup', 'Early upload'], ['explain', 'Explained'], ['hard', 'Hard'], ['balanced', 'Balanced'], ['clean', 'Clean']]
const DAY = 86400000

export default function MissionSainikLeague({ people, tasks, practiceQ, dateOf, today, photoOf, isMe, match, settersOf, isMobile }) {
  const [period, setPeriod] = useState('week')
  const [qs, setQs] = useState(null)
  const [signoffs, setSignoffs] = useState([])
  const [reviews, setReviews] = useState([])
  const [open, setOpen] = useState('')   // teacher whose tally is open
  useEffect(() => {
    let live = true
    ;(async () => {
      const cols = 'id,series,test_no,section,uploaded_by,created_at,difficulty,explanation'
      let { data, error } = await fetchAll(() => supabase.from('mission_sainik_questions').select(cols).is('deleted_at', null).order('id'))
      if (error && /deleted_at/.test(error.message || '')) ({ data } = await fetchAll(() => supabase.from('mission_sainik_questions').select(cols).order('id')))
      const so = await supabase.from('mission_sainik_signoffs').select('series,test_no,section,verified_by,verified_at')
      const rv = await supabase.from('mission_sainik_reviews').select('series,test_no,section')
      if (!live) return
      setSignoffs(so.error ? [] : so.data || []); setReviews(rv.error ? [] : rv.data || []); setQs(data || [])
    })()
    return () => { live = false }
  }, [])

  const args = { people, tasks, questions: qs || [], signoffs, reviews, practiceQ, dateOf, match, settersOf }
  const board = useMemo(() => league({ ...args, today, period }), [people, tasks, qs, signoffs, reviews, practiceQ, today, period]) // eslint-disable-line react-hooks/exhaustive-deps
  // last week's champion: score the week that ended yesterday-of-this-Monday
  const lastWeekEnd = useMemo(() => new Date(new Date(periodStart('week', today) + 'T00:00:00Z').getTime() - DAY).toISOString().slice(0, 10), [today])
  const champ = useMemo(() => { const b = league({ ...args, today: lastWeekEnd, period: 'week' }); return b[0]?.points > 0 ? b[0] : null }, [people, tasks, qs, signoffs, reviews, practiceQ, lastWeekEnd]) // eslint-disable-line react-hooks/exhaustive-deps
  const me = board.find(r => isMe(r.name))
  const ahead = me && board.filter(r => r.points > me.points).sort((a, b) => a.points - b.points)[0]
  const top = board.filter(r => r.points > 0).slice(0, 3)
  const label = PERIODS.find(p => p[0] === period)[1]

  return (
    <>
      <section aria-label="Teacher League" style={{ position: 'relative', overflow: 'hidden', borderRadius: 14, marginBottom: 18, color: '#fff', border: '1px solid #0b1d3d',
        background: 'radial-gradient(700px 260px at 100% -10%, rgba(230,195,94,.25), transparent 60%), linear-gradient(135deg,#0b1d3d 0%,#132a4f 55%,#1e3a6e 100%)', boxShadow: '0 18px 40px -22px rgba(11,29,61,.75)' }}>
        <div aria-hidden="true" style={{ height: 4, background: 'linear-gradient(90deg,#8a6a1f,#e6c35e 50%,#8a6a1f)' }} />
        <div style={{ padding: isMobile ? '16px 14px' : '22px 26px' }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <span aria-hidden="true" style={{ fontSize: isMobile ? 34 : 44 }}>🏆</span>
            <div style={{ flex: '1 1 220px' }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.18em', textTransform: 'uppercase', color: '#e6c35e' }}>Mission Sainik 2027</div>
              <h2 style={{ margin: '2px 0', fontFamily: "'Fraunces','Playfair Display',Georgia,serif", fontSize: isMobile ? 24 : 30, color: '#fff' }}>Teacher League</h2>
              <div style={{ fontSize: 13.5, color: 'rgba(255,255,255,.78)' }}>Only accepted work scores — verified sections, approved tasks — with bonuses for quality questions and early uploads.</div>
            </div>
            <div data-ti-skip role="tablist" aria-label="Period" style={{ display: 'flex', gap: 6, background: 'rgba(255,255,255,.08)', padding: 4, borderRadius: 99 }}>
              {PERIODS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={period === k} onClick={() => setPeriod(k)}
                style={{ padding: '7px 14px', borderRadius: 99, border: 0, background: period === k ? '#e6c35e' : 'transparent', color: period === k ? '#0b1d3d' : '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>)}
            </div>
          </div>
          {champ && (
            <div style={{ marginTop: 14, display: 'inline-flex', alignItems: 'center', gap: 10, padding: '6px 14px 6px 6px', borderRadius: 99, background: 'rgba(230,195,94,.16)', border: '1px solid rgba(230,195,94,.45)' }}>
              <Avatar name={champ.name} photoName={photoOf?.(champ.name)} size={28} />
              <span style={{ fontSize: 13 }}>👑 Last week’s champion: <b style={{ color: '#f1dca0' }}>{fullName(champ.name)}</b> · {champ.points} pts</span>
            </div>)}

          {/* Podium */}
          {top.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${top.length},minmax(0,1fr))`, alignItems: 'end', gap: isMobile ? 8 : 16, marginTop: 18, maxWidth: 720, marginInline: 'auto' }}>
              {(top.length === 3 ? [top[1], top[0], top[2]] : top).map(r => {
                const [c1, c2, medal] = MEDAL[Math.min(r.rank, 3) - 1], h = [isMobile ? 70 : 96, isMobile ? 50 : 70, isMobile ? 36 : 52][Math.min(r.rank, 3) - 1]
                return (
                  <div key={r.name} style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: isMobile ? 22 : 28 }}>{medal}</div>
                    <div style={{ display: 'inline-block', borderRadius: '50%', padding: 3, background: `linear-gradient(135deg,${c1},${c2})` }}><Avatar name={r.name} photoName={photoOf?.(r.name)} size={r.rank === 1 ? 60 : 48} /></div>
                    <div style={{ fontWeight: 800, fontSize: isMobile ? 13 : 15, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fullName(r.name)}</div>
                    <div style={{ fontSize: isMobile ? 18 : 22, fontWeight: 800, color: '#f1dca0' }}>{r.points}<small style={{ fontSize: 11, color: 'rgba(255,255,255,.7)' }}> pts</small></div>
                    <div style={{ height: h, marginTop: 6, borderRadius: '10px 10px 0 0', background: `linear-gradient(180deg,${c1}55,${c2}22)`, border: `1px solid ${c1}88`, borderBottom: 0, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', paddingTop: 6, fontWeight: 800, fontSize: isMobile ? 18 : 24, color: c1 }}>{r.rank}</div>
                  </div>)
              })}
            </div>
          ) : <div style={{ marginTop: 16, color: 'rgba(255,255,255,.75)' }}>{qs ? `No points yet ${label.toLowerCase()} — the first section submitted takes the lead!` : 'Counting points…'}</div>}
        </div>
      </section>

      {me && (
        <PremiumCard title={`You are #${me.rank} ${label.toLowerCase()}`} subtitle={ahead ? `${ahead.points - me.points + 1} more point${ahead.points - me.points + 1 === 1 ? '' : 's'} to pass ${fullName(ahead.name)} (#${ahead.rank}).` : me.points > 0 ? 'You are at the top. Keep it up!' : 'Submit a section or write practice questions to get on the board.'}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <b style={{ fontSize: 26, color: PX.navy }}>{me.points} pts</b>
            {me.streak > 0 && <span style={{ padding: '3px 10px', borderRadius: 99, background: '#fff5e0', color: '#b45309', fontWeight: 800, fontSize: 13 }}>🔥 {me.streak}-day streak</span>}
            {me.waiting.length > 0 && <span style={{ padding: '3px 10px', borderRadius: 99, background: '#eef2f9', color: PX.navy, fontWeight: 700, fontSize: 13 }}>⏳ {me.waiting.length} waiting for acceptance</span>}
            {me.overdue > 0 && <span style={{ padding: '3px 10px', borderRadius: 99, background: PX.badBg, color: PX.bad, fontWeight: 800, fontSize: 13 }}>{me.overdue} overdue · {me.overdue * -10} pts — submit to win them back</span>}
          </div>
        </PremiumCard>)}

      <PremiumCard title={`Standings · ${label}`} subtitle={`${board.filter(r => r.points > 0).length} of ${board.length} teachers have points`} bodyStyle={{ padding: 0 }}>
        {board.map(r => {
          const mine = isMe(r.name)
          const isOpen = open === r.name
          return (
            <div key={r.name}>
            <div role="button" tabIndex={0} aria-expanded={isOpen} title="Open the tally" onClick={() => setOpen(isOpen ? '' : r.name)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(isOpen ? '' : r.name) } }}
              style={{ cursor: 'pointer', display: 'grid', gridTemplateColumns: isMobile ? '34px 1fr auto' : '44px minmax(200px,1.2fr) 2fr auto', gap: isMobile ? 8 : 14, alignItems: 'center', padding: isMobile ? '10px 12px' : '10px 18px', borderTop: `1px solid ${PX.line}`, background: mine ? '#fbf6e6' : undefined }}>
              <b style={{ fontSize: r.rank <= 3 ? 20 : 15, color: r.rank <= 3 && r.points > 0 ? MEDAL[r.rank - 1][1] : PX.sub, textAlign: 'center' }}>{r.rank <= 3 && r.points > 0 ? MEDAL[r.rank - 1][2] : r.rank}</b>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <Avatar name={r.name} photoName={photoOf?.(r.name)} size={34} />
                <span style={{ minWidth: 0 }}>
                  <b style={{ display: 'block', color: PX.navy, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{fullName(r.name)}{mine ? ' (you)' : ''}</b>
                  <span style={{ fontSize: 12.5 }}>{r.streak > 0 && <span style={{ color: '#b45309', fontWeight: 700 }}>🔥 {r.streak} </span>}{r.badges.map(b => <span key={b.label} title={`${b.label}: ${b.hint}`} style={{ marginRight: 2 }}>{b.icon}</span>)}</span>
                </span>
              </span>
              {!isMobile && (
                <span style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                  {r.quality > 0 && <span title="Quality and style points: early upload, explanations, Hard questions, balanced and clean sections" style={{ padding: '2px 8px', borderRadius: 99, background: '#fbf3e0', color: '#8a6118', fontSize: 12, fontWeight: 800 }}>💎 Quality {r.quality}</span>}
                  {PART.filter(([k]) => r.parts[k]).map(([k, l]) => <span key={k} style={{ padding: '2px 8px', borderRadius: 99, background: '#eef2f9', color: PX.ink2, fontSize: 12, fontWeight: 700 }}>{l} {r.parts[k]}</span>)}
                  {r.overdue > 0 && <span style={{ padding: '2px 8px', borderRadius: 99, background: PX.badBg, color: PX.bad, fontSize: 12, fontWeight: 700 }}>Overdue {r.overdue}</span>}
                </span>)}
              <b style={{ fontSize: 18, color: r.points < 0 ? PX.bad : PX.navy, textAlign: 'right', minWidth: 60 }}>{r.points}<small style={{ fontSize: 11, color: PX.sub }}> pts</small> <span aria-hidden="true" style={{ fontSize: 12, color: PX.sub }}>{isOpen ? '▴' : '▾'}</span></b>
            </div>
            {isOpen && (
              <div style={{ padding: isMobile ? '4px 12px 14px' : '4px 18px 16px 76px', background: '#fafbfd', borderTop: `1px dashed ${PX.line}` }}>
                <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub, margin: '8px 0 4px' }}>Tally · {label}</div>
                {r.entries.length ? r.entries.map((e, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr auto' : '86px 1fr 1fr auto', gap: 8, padding: '5px 0', borderBottom: `1px solid ${PX.line}`, fontSize: 13 }}>
                    {!isMobile && <span style={{ color: PX.sub }}>{e.at}</span>}
                    <span>{RULES.find(x => x[0] === e.kind)?.[2].split(':')[0].split('(')[0]}{e.n > 1 && e.kind !== 'overdue' ? ` ×${e.n}` : ''}<div style={{ fontSize: 12, color: PX.sub }}>{e.what}{isMobile ? ` · ${e.at}` : ''}</div></span>
                    {!isMobile && <span style={{ color: PX.sub, fontSize: 12.5 }}>{e.by}</span>}
                    <b style={{ color: e.pts < 0 ? PX.bad : PX.ok, textAlign: 'right' }}>{e.pts > 0 ? '+' : ''}{e.pts}</b>
                  </div>)) : <div style={{ fontSize: 13, color: PX.sub }}>No accepted work {label.toLowerCase()}.</div>}
                {r.waiting.length > 0 && <>
                  <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub, margin: '12px 0 4px' }}>Waiting for acceptance · not counted yet</div>
                  {r.waiting.map((w, i) => <div key={i} style={{ fontSize: 13, padding: '3px 0', color: PX.ink2 }}>⏳ {w.what} <span style={{ color: PX.sub }}>— {w.why}</span></div>)}
                </>}
              </div>)}
            </div>)
        })}
      </PremiumCard>

      <PremiumCard title="How to earn points" subtitle="The same rules for everyone. Only accepted work counts, on the day it is accepted. Tap any teacher above to see their tally.">
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2,1fr)', gap: '6px 24px' }}>
          {RULES.map(([k, p, l]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderBottom: `1px dashed ${PX.line}`, fontSize: 14 }}>
              <span>{l}</span><b style={{ color: p < 0 ? PX.bad : PX.ok, whiteSpace: 'nowrap' }}>{p > 0 ? '+' : ''}{p}</b>
            </div>))}
        </div>
        <div style={{ marginTop: 12, fontSize: 13, color: PX.sub }}>Badges: 🔥 work accepted 3 days running · ⚡ on-time section · 📚 100+ accepted questions · 🧩 5+ verified practice sets · 🔍 3+ accepted verifications · 🛡️ nothing overdue · 💎 3+ clean sections · 🎯 3+ balanced sections · 🌅 3+ early uploads</div>
      </PremiumCard>
    </>
  )
}
