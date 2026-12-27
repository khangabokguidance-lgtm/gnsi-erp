// MissionSainikPracticePreview.jsx — Mission Sainik → Practice Maker → "Teacher preview": what each practice teacher has made.
// Pick a teacher (admins: any practice teacher; others: only themselves) and see every practice question they set, set by set
// (PB-01 … PB-20), laid out like the paper: question, figure, options, answer and explanation, with the planned chapter and
// whether the set is verified. Read only: changes are made in the Practice Maker ("Open in Practice Maker").
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { Pill, MiniBar, PersonCell } from './MissionSainikUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { mathToHtml, MATH_CSS } from './lib/mathText'
import { splitStatementLines } from './lib/statementQuestions'
import { TESTS, fullName, nameMatches, matchesOne, isOwnUpload } from './missionSainikData'

const pb = n => 'PB-' + String(n).padStart(2, '0')
const LIGHT = 'id,test_no,section,uploaded_by,created_at'
const IMG = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/
const fmt = ts => (ts ? new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '')
const field = { height: 40, padding: '0 12px', borderRadius: 10, border: `1px solid ${PX.line2}`, background: '#fff', fontSize: 14, fontFamily: 'inherit', color: PX.ink, minWidth: 0 }
const Html = ({ html, style }) => <span style={style} dangerouslySetInnerHTML={{ __html: html }} />

// teachers: [{ name, subjectKey, subjectLabel }] — the practice setters from Panel → Practice panel
export default function MissionSainikPracticePreview({ teachers, isAdmin, currentUser, staffNames = [], practiceQ, syllabus = {}, photoOf, onOpenPractice, isMobile }) {
  const [light, setLight] = useState(null)       // every practice question, without the heavy text/figure columns
  const [signoffs, setSignoffs] = useState([])
  const [err, setErr] = useState('')
  const isMe = n => [currentUser?.name, currentUser?.matchName].some(me => me && isOwnUpload(me, n, staffNames)) || matchesOne(currentUser?.matchName || currentUser?.name, n, staffNames)
  const visible = useMemo(() => (isAdmin ? teachers : teachers.filter(t => isMe(t.name))), [teachers, isAdmin, currentUser]) // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState(null)         // index into visible
  const [test, setTest] = useState(0)            // 0 = all sets
  const [q, setQ] = useState('')
  const [showAns, setShowAns] = useState(true)
  const [full, setFull] = useState({})           // id -> full question row
  const [tried, setTried] = useState({})         // id -> true once a fetch for it has finished (found or not)

  useEffect(() => {
    let live = true
    ;(async () => {
      let { data, error } = await fetchAll(() => supabase.from('mission_sainik_questions').select(LIGHT).eq('series', 'practice').is('deleted_at', null).order('id'))
      if (error && /deleted_at/.test(error.message || '')) ({ data, error } = await fetchAll(() => supabase.from('mission_sainik_questions').select(LIGHT).eq('series', 'practice').order('id')))
      const so = await supabase.from('mission_sainik_signoffs').select('*').eq('series', 'practice')
      if (!live) return
      if (error) setErr(error.message)
      setLight(data || []); setSignoffs(so.error ? [] : so.data || [])
    })()
    return () => { live = false }
  }, [])

  const mineOf = t => (light || []).filter(x => x.section === t.subjectLabel && nameMatches(x.uploaded_by, t.name))
  const cards = useMemo(() => visible.map(t => {
    const list = mineOf(t), need = Number(practiceQ?.[t.subjectKey]) || 25
    const per = TESTS.map(x => ({ no: x.no, n: list.filter(r => r.test_no === x.no).length }))
    const today = new Date().toLocaleDateString('en-CA')
    return { ...t, total: list.length, need, per, done: per.filter(p => p.n >= need).length, today: list.filter(r => r.created_at && new Date(r.created_at).toLocaleDateString('en-CA') === today).length, last: list.reduce((m, r) => (r.created_at > m ? r.created_at : m), '') }
  }), [visible, light, practiceQ]) // eslint-disable-line react-hooks/exhaustive-deps
  const cur = pick != null ? cards[pick] : (cards.length === 1 ? cards[0] : null)

  // Load the full rows (text, options, figures) of the chosen teacher's questions.
  const ids = useMemo(() => (cur ? mineOf(cur).filter(r => !test || r.test_no === test).map(r => r.id) : []), [cur, light, test]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const need = ids.filter(id => !full[id] && !tried[id])
    if (!need.length) return
    let live = true
    ;(async () => {
      const got = {}
      for (let i = 0; i < need.length; i += 150) {
        const { data } = await supabase.from('mission_sainik_questions').select('*').in('id', need.slice(i, i + 150))
        ;(data || []).forEach(r => { got[r.id] = r })
      }
      if (live) { setFull(f => ({ ...f, ...got })); setTried(t => ({ ...t, ...Object.fromEntries(need.map(id => [id, true])) })) }
    })()
    return () => { live = false }
  }, [ids]) // eslint-disable-line react-hooks/exhaustive-deps

  const loadingFull = ids.some(id => !full[id] && !tried[id])
  const needle = q.trim().toLowerCase()
  const groups = useMemo(() => {
    if (!cur) return []
    const rows = ids.map(id => full[id]).filter(Boolean)
      .filter(r => !needle || [r.question, r.option_a, r.option_b, r.option_c, r.option_d, r.explanation, r.topic].join(' ').toLowerCase().includes(needle))
    return TESTS.map(t => ({ t: t.no, rows: rows.filter(r => r.test_no === t.no).sort((a, b) => a.id - b.id) })).filter(g => g.rows.length)
  }, [cur, ids, full, needle])

  if (err) return <PremiumCard title="Teacher preview"><div style={{ color: PX.bad }}>Could not load the practice questions: {err}</div></PremiumCard>
  if (!light) return <PremiumCard title="Teacher preview"><div style={{ color: PX.sub }}>Loading practice questions…</div></PremiumCard>
  if (!visible.length) return <PremiumCard title="Teacher preview"><div style={{ color: PX.sub }}>{isAdmin ? 'No practice setters on Panel → Practice panel yet.' : 'You are not a practice setter on the Panel, so there is nothing to preview.'}</div></PremiumCard>

  return (
    <>
      <style>{MATH_CSS}</style>
      <PremiumCard title="Teacher preview" subtitle={isAdmin ? 'Pick a practice teacher to see every question they have made, set by set.' : 'Everything you have made for the Practice Maker, set by set.'}>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill,minmax(250px,1fr))', gap: 10 }}>
          {cards.map((c, i) => {
            const on = cur && cur.name === c.name && cur.subjectKey === c.subjectKey
            return (
              <button key={c.subjectKey + c.name} type="button" onClick={() => { setPick(i); setTest(0) }} aria-pressed={on}
                style={{ textAlign: 'left', padding: 12, borderRadius: 12, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? '#eef2f9' : '#fff', cursor: 'pointer', fontFamily: 'inherit', display: 'grid', gap: 8 }}>
                <PersonCell name={c.name} photoName={photoOf?.(c.name)} size={40} sub={c.subjectLabel}>{fullName(c.name)}</PersonCell>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: PX.ink2 }}>
                  <MiniBar pct={(c.done / TESTS.length) * 100} tone={c.done === TESTS.length ? 'ok' : 'gold'} width={70} />
                  <b>{c.done}/{TESTS.length}</b> sets · {c.total} Q{c.today ? <Pill tone="info" dot={false}>+{c.today} today</Pill> : null}
                </div>
                {c.last && <div style={{ fontSize: 11.5, color: PX.faint }}>Last added {fmt(c.last)}</div>}
              </button>)
          })}
        </div>
      </PremiumCard>

      {cur && (
        <>
          <PremiumCard title={`${fullName(cur.name)} · ${cur.subjectLabel}`} subtitle={`${cur.total} practice questions · ${cur.done} of ${TESTS.length} sets complete (${cur.need} each)`}
            right={<label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13.5, cursor: 'pointer' }}><input type="checkbox" checked={showAns} onChange={e => setShowAns(e.target.checked)} /> Show answers</label>}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
              <button type="button" onClick={() => setTest(0)} style={chip(!test)}>All sets</button>
              {cur.per.map(p => {
                const ok = p.n >= cur.need, ver = signoffs.some(s => s.test_no === p.no && s.section === cur.subjectLabel)
                return <button key={p.no} type="button" onClick={() => setTest(p.no)} title={`${pb(p.no)}: ${p.n}/${cur.need}${ver ? ' · verified' : ''}`}
                  style={{ ...chip(test === p.no), borderColor: test === p.no ? PX.navy : ok ? '#9fd8b8' : p.n ? PX.goldLine : PX.line, background: test === p.no ? PX.navy : ok ? PX.okBg : p.n ? PX.goldBg : '#fff', color: test === p.no ? '#fff' : ok ? PX.ok : p.n ? '#8a6118' : PX.faint }}>
                  {pb(p.no)} · {p.n}{ver ? ' ✓' : ''}</button>
              })}
            </div>
            <input type="search" aria-label="Search this teacher's questions" placeholder="Search questions, options, chapter…" style={{ ...field, width: '100%' }} value={q} onChange={e => setQ(e.target.value)} />
          </PremiumCard>

          {loadingFull && !groups.length && <PremiumCard><div style={{ color: PX.sub }}>Loading questions…</div></PremiumCard>}
          {!loadingFull && !groups.length && <PremiumCard><div style={{ color: PX.sub }}>{needle ? 'No question matches the search.' : test ? `Nothing in ${pb(test)} yet.` : 'No practice questions yet.'}</div></PremiumCard>}
          {groups.map(g => {
            const ver = signoffs.find(s => s.test_no === g.t && s.section === cur.subjectLabel)
            const plan = syllabus?.[g.t + '|' + cur.subjectLabel] || ''
            return (
              <PremiumCard key={g.t} title={`${pb(g.t)} · ${cur.subjectLabel}`}
                subtitle={[`${g.rows.length}/${cur.need} questions`, plan ? `planned chapter: ${plan}` : null, ver ? `verified by ${ver.verified_by}` : 'not verified yet'].filter(Boolean).join(' · ')}
                right={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  {ver ? <Pill tone="ok" dot={false}>✓ Verified</Pill> : g.rows.length >= cur.need ? <Pill tone="gold" dot={false}>Ready to verify</Pill> : <Pill tone="mute" dot={false}>In progress</Pill>}
                  {onOpenPractice && <button type="button" className="px-btn ghost" onClick={() => onOpenPractice(g.t, cur.subjectLabel)}>Open in Practice Maker</button>}
                </span>}>
                {g.rows.map((r, i) => (
                  <div key={r.id} style={{ padding: '12px 0', borderTop: i ? `1px solid ${PX.line}` : 'none', fontSize: 15, lineHeight: 1.55 }}>
                    {r.passage && <div style={{ margin: '0 0 8px', padding: '8px 12px', borderLeft: `4px solid ${PX.navy}`, background: '#f7f8fb', borderRadius: 8, fontSize: 14, fontStyle: 'italic', color: PX.ink2 }}><Html html={mathToHtml(r.passage)} /></div>}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <b style={{ color: PX.navy, flex: 'none' }}>{i + 1}.</b>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Html html={mathToHtml(splitStatementLines(r.question || ''))} style={{ fontWeight: 600 }} />
                        {IMG.test(String(r.image_data || '')) && <img src={r.image_data} alt="Question figure" style={{ display: 'block', maxWidth: 'min(100%,420px)', margin: '6px 0', borderRadius: 6 }} />}
                        <div style={{ display: 'grid', gridTemplateColumns: ['a', 'b', 'c', 'd'].every(k => String(r['option_' + k] || '').length < 26) ? 'repeat(auto-fit,minmax(150px,1fr))' : '1fr', gap: '3px 16px', marginTop: 6 }}>
                          {['A', 'B', 'C', 'D'].map(k => {
                            const right = showAns && String(r.answer || '').toUpperCase() === k
                            return <div key={k} style={{ padding: '2px 8px', borderRadius: 8, background: right ? PX.okBg : 'transparent', color: right ? PX.ok : PX.ink2, fontWeight: right ? 800 : 400 }}>({k.toLowerCase()}) <Html html={mathToHtml(r['option_' + k.toLowerCase()] || '')} />{right ? ' ✓' : ''}</div>
                          })}
                        </div>
                        {showAns && r.explanation && <div style={{ marginTop: 6, fontSize: 13.5, color: PX.sub }}><b>Explanation:</b> <Html html={mathToHtml(r.explanation)} /></div>}
                        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6, fontSize: 12, color: PX.faint }}>
                          {r.topic && <span>Chapter: {r.topic}</span>}{r.difficulty && <span>Level: {r.difficulty}</span>}<span>Added {fmt(r.created_at)}</span>
                        </div>
                      </div>
                    </div>
                  </div>))}
              </PremiumCard>)
          })}
        </>
      )}
    </>
  )
}

function chip(on) {
  return { padding: '5px 10px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.ink2, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }
}
