// MissionSainikStudyBank.jsx — Mission Sainik → Study material: the bank of every question uploaded in the Practice Maker,
// arranged as study material (subject → chapter), with answers and explanations.
// Every staff member sees the whole bank — what each teacher has set, subject by subject and chapter by chapter — but only
// the setter (and the admin) can open a question's parts: the question, options, answer and explanation. Others see a locked
// line naming the setter. The admin can print any selection; a teacher prints only their own questions, with approval.
// Read only: questions are added, changed and deleted in the Practice Maker ("Open in Practice Maker").
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { Pill } from './MissionSainikUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { mathToHtml, MATH_CSS } from './lib/mathText'
import { splitStatementLines } from './lib/statementQuestions'
import { studyBankPaperHtml } from './lib/studyBankPaper'
import PaperPreview from './PaperPreview'
import { withPrintAllowed } from './lib/printGuard'
import { TESTS, SUBJECTS, fullName, matchesOne, isOwnUpload } from './missionSainikData'

const TABLE = 'mission_sainik_questions'
const LIGHT = 'id,series,test_no,section,uploaded_by,topic,created_at'
// Study material covers the Practice sets (PB-01…) and the Pre Mock Test papers (PMT-01…); the same rule applies to both:
// everyone sees the list, only the setter (and the admin) opens a question.
const SERIES = [['practice', 'Practice sets', 'PB'], ['pre', 'Pre Mock Test', 'PMT']]
const IMG = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/
const HUE = { maths: '#1d4f91', reasoning: '#6d28d9', science: '#0f7a4c', gk: '#c2410c', grammar: '#be185d', vocab: '#0e7490' }
const tag = (series, n) => (series === 'pre' ? 'PMT-' : 'PB-') + String(n).padStart(2, '0')
const chap = r => String(r.topic || '').trim() || 'Chapter not set'
const field = { height: 40, padding: '0 12px', borderRadius: 10, border: `1px solid ${PX.line2 || '#dfe4ee'}`, background: '#fff', fontSize: 14, fontFamily: 'inherit', color: PX.ink, minWidth: 0 }
const Html = ({ html, style }) => <span style={style} dangerouslySetInnerHTML={{ __html: html }} />
const PAGE = 30
const REQ = 'mission_sainik_print_requests'
const LOG_ACTIONS = ['study_open', 'print_request', 'print_approve', 'print_deny', 'study_preview', 'print_study_bank']
const LOG_LABEL = { study_open: '👀 Opened study material', print_request: '📨 Asked to print', print_approve: '✅ Approved printing', print_deny: '✋ Denied printing', study_preview: '📄 Opened print preview', print_study_bank: '🖨 Printed' }
const when = ts => { try { return new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) } catch { return '' } }

async function fullRows(ids) {
  const got = {}
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await supabase.from(TABLE).select('*').in('id', ids.slice(i, i + 150))
    ;(data || []).forEach(r => { got[r.id] = r })
  }
  return got
}

export default function MissionSainikStudyBank({ isAdmin, currentUser, staffNames = [], institute, onOpenPractice, isMobile, setMsg = () => {}, audit = () => {} }) {
  const [light, setLight] = useState(null)
  const [err, setErr] = useState('')
  const [subj, setSubj] = useState('')
  const [test, setTest] = useState(0)
  const [chapter, setChapter] = useState('')
  const [teacher, setTeacher] = useState('')
  const [q, setQ] = useState('')
  const [found, setFound] = useState({ q: '', ids: null })   // ids that match the search (searched on the server)
  const [showAns, setShowAns] = useState(true)
  const [more, setMore] = useState({ key: '', n: PAGE })
  const [full, setFull] = useState({})
  const [busy, setBusy] = useState(false)
  const isMe = n => [currentUser?.name, currentUser?.matchName].some(me => me && isOwnUpload(me, n, staffNames)) || matchesOne(currentUser?.matchName || currentUser?.name, n, staffNames)
  const me = currentUser?.name || ''
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  // Print requests: a teacher asks to print their own questions of one subject; an admin approves it for that day.
  const [reqs, setReqs] = useState(null)   // null = loading; [] also when the table is not set up yet
  const [reqSetup, setReqSetup] = useState(false)
  const [log, setLog] = useState([])
  const loadReqs = async () => {
    const { data, error } = await supabase.from(REQ).select('*').order('created_at', { ascending: false }).limit(200)
    setReqSetup(!!error); setReqs(error ? [] : data || [])
  }
  const loadLog = async () => {
    const { data } = await supabase.from('mission_sainik_audit').select('*').in('action', LOG_ACTIONS).order('at', { ascending: false }).limit(60)
    setLog(data || [])
  }
  useEffect(() => { const t = setTimeout(() => { loadReqs(); if (isAdmin) loadLog() }, 0); return () => clearTimeout(t) }, [isAdmin])
  useEffect(() => { audit('study_open', isAdmin ? 'admin' : 'teacher') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const myReq = subject => (reqs || []).find(r => r.subject === subject && r.requested_by === me && (r.status === 'pending' || (r.status === 'approved' && r.valid_until >= today)))
  const pending = (reqs || []).filter(r => r.status === 'pending')
  const requestPrint = async () => {
    if (!subj) return setMsg('Choose your subject first.')
    const note = window.prompt(`Ask the admin to let you print your ${subj} questions today.\nReason (optional):`, '')
    if (note === null) return
    const { error } = await supabase.from(REQ).insert({ requested_by: me, subject: subj, note: note.trim() })
    if (error) return setMsg('❌ ' + error.message)
    audit('print_request', subj, { note: note.trim() }); setMsg(`📨 Print request for ${subj} sent to the admin.`); loadReqs()
  }
  const decide = async (r, status) => {
    if (!isAdmin) return
    const patch = { status, decided_by: me, decided_at: new Date().toISOString(), valid_until: status === 'approved' ? today : null }
    const { error } = await supabase.from(REQ).update(patch).eq('id', r.id)
    if (error) return setMsg('❌ ' + error.message)
    audit(status === 'approved' ? 'print_approve' : 'print_deny', r.subject, { teacher: r.requested_by, id: r.id })
    setMsg(status === 'approved' ? `✅ ${r.requested_by} can print ${r.subject} today.` : `✋ Request from ${r.requested_by} denied.`); loadReqs(); loadLog()
  }

  useEffect(() => {
    let live = true
    ;(async () => {
      let { data, error } = await fetchAll(() => supabase.from(TABLE).select(LIGHT).in('series', ['practice', 'pre']).is('deleted_at', null).order('id'))
      if (error && /deleted_at/.test(error.message || '')) ({ data, error } = await fetchAll(() => supabase.from(TABLE).select(LIGHT).in('series', ['practice', 'pre']).order('id')))
      if (!live) return
      if (error) setErr(error.message)
      setLight(data || [])
    })()
    return () => { live = false }
  }, [])

  // Everyone sees every teacher's material; a question's parts open only for its setter and the admin.
  const canOpen = r => isAdmin || isMe(r.uploaded_by)
  const [series, setSeries] = useState('practice')
  const pb = n => tag(series, n)
  const mine = useMemo(() => (light || []).filter(r => (r.series || 'practice') === series), [light, series])
  const ownCount = useMemo(() => mine.filter(r => isAdmin || isMe(r.uploaded_by)).length, [mine, isAdmin, currentUser, staffNames]) // eslint-disable-line react-hooks/exhaustive-deps
  const teachers = useMemo(() => [...new Set(mine.map(r => r.uploaded_by).filter(Boolean))].sort((a, b) => fullName(a).localeCompare(fullName(b))), [mine])
  const subjCount = useMemo(() => Object.fromEntries(SUBJECTS.map(s => [s.label, mine.filter(r => r.section === s.label && (!teacher || r.uploaded_by === teacher)).length])), [mine, teacher])
  const base = useMemo(() => mine.filter(r => (!subj || r.section === subj) && (!test || r.test_no === test) && (!teacher || r.uploaded_by === teacher)), [mine, subj, test, teacher])
  const chapters = useMemo(() => [...new Set(base.map(chap))].sort(), [base])
  const order = SUBJECTS.map(s => s.label)
  const hits = q.trim() && found.q === q.trim() ? found.ids : null   // search matches inside the text, so it only finds questions you can open
  const filtered = useMemo(() => base.filter(r => (!chapter || chap(r) === chapter) && (!hits || (hits.has(r.id) && canOpen(r))))
    .sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section) || chap(a).localeCompare(chap(b)) || a.test_no - b.test_no || a.id - b.id), [base, chapter, hits]) // eslint-disable-line react-hooks/exhaustive-deps

  // Search runs on the server (the bank is too big to download whole), over the question, options, explanation and chapter.
  useEffect(() => {
    const needle = q.trim()
    if (!needle) return undefined
    let live = true
    const t = setTimeout(async () => {
      const like = `%${needle.replace(/[%_,()]/g, ' ')}%`
      const { data } = await fetchAll(() => supabase.from(TABLE).select('id').in('series', ['practice', 'pre']).is('deleted_at', null)
        .or(['question', 'option_a', 'option_b', 'option_c', 'option_d', 'explanation', 'topic'].map(c => `${c}.ilike.${like}`).join(',')).order('id'))
      if (live) setFound({ q: needle, ids: new Set((data || []).map(r => r.id)) })
    }, 350)
    return () => { live = false; clearTimeout(t) }
  }, [q])

  const fkey = [series, subj, test, chapter, teacher, q.trim()].join('|')
  const lim = more.key === fkey ? more.n : PAGE   // a new filter starts from the first page
  const page = filtered.slice(0, lim)
  useEffect(() => {
    const need = page.filter(canOpen).map(r => r.id).filter(id => !full[id])   // never download another teacher's questions
    if (!need.length) return undefined
    let live = true
    fullRows(need).then(got => { if (live) setFull(f => ({ ...f, ...got })) })
    return () => { live = false }
  }, [page.filter(canOpen).map(r => r.id).join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const [preview, setPreview] = useState(null)
  const approved = !isAdmin && subj ? myReq(subj) : null
  const canPrint = isAdmin || approved?.status === 'approved'
  const print = async () => {
    if (!canPrint) return
    const list = filtered.filter(canOpen).slice(0, 400)
    if (!list.length) return
    if (filtered.length > 400 && !window.confirm(`Only the first 400 of ${filtered.length} questions will be printed. Narrow the filters to print the rest. Continue?`)) return
    setBusy(true)
    const got = { ...full, ...(await fullRows(list.map(r => r.id).filter(id => !full[id]))) }
    const cfgRow = await supabase.from('mission_sainik_paper_cfg').select('config').eq('series', series).maybeSingle().then(r => r, () => ({}))
    setBusy(false)
    const rows = list.map(l => got[l.id]).filter(Boolean).map(r => ({ ...r, topic: r.topic }))
    const title = `Study Material${subj ? ' · ' + subj : ''}${chapter ? ' · ' + chapter : ''}`
    const sub = [`${rows.length} questions`, test ? pb(test) : 'all sets', teacher ? fullName(teacher) : null].filter(Boolean).join(' · ')
    const html = studyBankPaperHtml({ rows, sections: SUBJECTS.map(x => ({ label: x.label, short: x.short, q: 25, marks: 0, key: x.key })), savedCfg: cfgRow?.data?.config || null,
      institute, title, sub, chapterOf: chap, fullName, showAns, byTeacher: !teacher })
    setPreview({ html, title, count: rows.length, req: isAdmin ? null : approved })
    audit('study_preview', subj || 'all', { count: rows.length, approved_by: approved?.decided_by || null })
  }

  if (err) return <PremiumCard title="Study material"><div style={{ color: PX.bad }}>Could not load the question bank: {err}</div></PremiumCard>
  if (!light) return <PremiumCard title="Study material"><div style={{ color: PX.sub }}>Loading the question bank…</div></PremiumCard>

  const chip = (on, c = PX.navy) => ({ padding: '7px 12px', borderRadius: 99, border: `1.5px solid ${on ? c : PX.line}`, background: on ? c : '#fff', color: on ? '#fff' : PX.ink2, fontWeight: 800, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' })
  const heads = page.map((l, i) => !i || l.section + '|' + chap(l) !== page[i - 1].section + '|' + chap(page[i - 1]))
  return (
    <>
      <style>{MATH_CSS}</style>
      <section style={{ position: 'relative', overflow: 'hidden', borderRadius: 16, marginBottom: 16, padding: isMobile ? '18px 16px' : '22px 26px', color: '#fff',
        background: 'radial-gradient(500px 220px at 100% -20%, rgba(230,195,94,.3), transparent 60%), linear-gradient(140deg,#0b1d3d,#1e3a6e)', borderTop: '4px solid #e6c35e' }}>
        <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '.18em', textTransform: 'uppercase', color: '#e6c35e' }}>Mission Sainik 2027 · Practice sets & Pre Mock Test</div>
        <h2 style={{ margin: '4px 0 4px', fontFamily: "'Fraunces','Playfair Display',Georgia,serif", fontSize: isMobile ? 24 : 30, color: '#fff' }}>Study Material Bank</h2>
        <div style={{ fontSize: 13.5, color: 'rgba(255,255,255,.8)' }}>{isAdmin ? 'Every Practice set and Pre Mock Test question, by subject and chapter, with answers.' : 'Every teacher’s study material, by subject and chapter. You can open the questions you set; the others show who set them.'}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {[[mine.length, 'Questions'], [new Set(mine.map(r => r.section)).size, 'Subjects'], [new Set(mine.map(chap)).size, 'Chapters'], [teachers.length, 'Teachers'], ...(isAdmin ? [] : [[ownCount, 'Set by you']])].map(([v, l]) => (
            <div key={l} style={{ minWidth: 84, padding: '6px 12px', borderRadius: 10, background: 'rgba(255,255,255,.09)', border: '1px solid rgba(230,195,94,.4)', textAlign: 'center' }}>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#f1dca0' }}>{v}</div>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,.75)' }}>{l}</div>
            </div>))}
        </div>
      </section>

      {isAdmin && (pending.length > 0 || reqSetup) && (
        <PremiumCard title={`Print requests · ${pending.length} waiting`} subtitle="Teachers asking to print their own questions of one subject. An approval is good for today only.">
          {reqSetup ? <div style={{ color: PX.warn, fontSize: 13 }}>Run the migration 20270101_mission_sainik_print_requests.sql in Supabase to turn on print requests.</div>
            : pending.map(r => (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 0', borderTop: `1px solid ${PX.line}` }}>
                <div style={{ flex: 1, minWidth: 200 }}>
                  <b>{r.requested_by}</b> · {r.subject} <span style={{ color: PX.faint, fontSize: 12 }}>· {when(r.created_at)}</span>
                  {r.note && <div style={{ fontSize: 13, color: PX.sub }}>“{r.note}”</div>}
                  <div style={{ fontSize: 12, color: PX.faint }}>{mine.filter(x => x.section === r.subject && matchesOne(r.requested_by, x.uploaded_by, staffNames)).length} of their questions in {r.subject}</div>
                </div>
                <button type="button" className="px-btn gold" onClick={() => decide(r, 'approved')}>✓ Approve for today</button>
                <button type="button" className="px-btn ghost" onClick={() => decide(r, 'denied')}>Deny</button>
              </div>))}
        </PremiumCard>)}

      <PremiumCard title="Find questions" subtitle={`${filtered.length} question${filtered.length === 1 ? '' : 's'} match`}
        right={<span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13.5, cursor: 'pointer' }}><input type="checkbox" checked={showAns} onChange={e => setShowAns(e.target.checked)} /> Show answers</label>
          {canPrint ? <button type="button" className="px-btn ghost" disabled={busy || !filtered.length} onClick={print}>{busy ? 'Preparing…' : isAdmin ? '🖨 Print paper' : `🖨 Print my ${subj}`}</button>
            : !isAdmin && (approved?.status === 'pending' ? <Pill tone="gold" dot={false}>⏳ Print request waiting for the admin</Pill>
              : <button type="button" className="px-btn ghost" disabled={!subj || !filtered.length || reqSetup} title={subj ? '' : 'Choose your subject first'} onClick={requestPrint}>{subj ? `📨 Ask to print ${subj}` : '📨 Choose a subject to ask to print'}</button>)}
        </span>}>
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, marginBottom: 10 }}>
          <button type="button" data-ti-skip style={chip(!subj)} onClick={() => { setSubj(''); setChapter('') }}>All · {Object.values(subjCount).reduce((a, b) => a + b, 0)}</button>
          {SERIES.map(([k, label, short]) => <button key={k} type="button" data-ti-skip aria-pressed={series === k} style={chip(series === k, '#0b1d3d')} onClick={() => { setSeries(k); setTest(0); setChapter('') }}>{short} · {label} · {(light || []).filter(r => (r.series || 'practice') === k).length}</button>)}
          <span aria-hidden="true" style={{ width: 1, alignSelf: 'stretch', background: PX.line, margin: '0 2px' }} />
          {SUBJECTS.map(s => <button key={s.key} type="button" data-ti-skip style={chip(subj === s.label, HUE[s.key])} onClick={() => { setSubj(s.label); setChapter('') }}>{s.label} · {subjCount[s.label] || 0}</button>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4,minmax(0,1fr))', gap: 8 }}>
          <select aria-label="Practice set" style={field} value={test} onChange={e => setTest(Number(e.target.value))}>
            <option value={0}>All sets</option>{TESTS.map(t => <option key={t.no} value={t.no}>{pb(t.no)}</option>)}
          </select>
          <select aria-label="Chapter" style={field} value={chapter} onChange={e => setChapter(e.target.value)}>
            <option value="">All chapters</option>{chapters.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          {<select aria-label="Teacher" style={field} value={teacher} onChange={e => setTeacher(e.target.value)}>
            <option value="">All teachers</option>{teachers.map(t => <option key={t} value={t}>{fullName(t)}{!isAdmin && isMe(t) ? " (you)" : ""}</option>)}
          </select>}
          <input type="search" aria-label="Search the bank" placeholder="Search questions…" style={{ ...field, gridColumn: isMobile ? '1 / -1' : undefined }} value={q} onChange={e => setQ(e.target.value)} />
        </div>
      </PremiumCard>

      {!filtered.length && <PremiumCard><div style={{ color: PX.sub }}>{mine.length ? 'No question matches these filters.' : isAdmin ? 'No questions have been uploaded in the Practice Maker yet.' : 'No questions have been uploaded in the Practice Maker yet.'}</div></PremiumCard>}
      {!!filtered.length && (
        <PremiumCard>
          {page.map((l, i) => {
            const r = full[l.id] || l
            const head = heads[i]
            const hue = HUE[SUBJECTS.find(s => s.label === l.section)?.key] || PX.navy
            return (
              <div key={l.id}>
                {head && <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: i ? '18px 0 6px' : '0 0 6px', padding: '8px 12px', borderRadius: 10, background: hue + '14', borderLeft: `4px solid ${hue}` }}>
                  <b style={{ color: hue, fontSize: 12, letterSpacing: '.08em', textTransform: 'uppercase' }}>{l.section}</b>
                  <span style={{ color: PX.ink, fontWeight: 800, fontSize: 14 }}>· {chap(l)}</span>
                </div>}
                <div style={{ padding: '12px 4px', borderTop: head ? 'none' : `1px solid ${PX.line}`, fontSize: 15, lineHeight: 1.55 }}>
                  {!canOpen(l) ? <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13.5, color: PX.sub }}>
                    <b style={{ color: hue, flex: 'none' }}>{i + 1}.</b><span aria-hidden="true">🔒</span>
                    <span>Set by <b style={{ color: PX.ink2 }}>{fullName(l.uploaded_by) || 'a teacher'}</b> · only the setter can open it</span>
                    <Pill tone="info" dot={false}>{pb(l.test_no)}</Pill>
                  </div>
                  : !full[l.id] ? <div style={{ color: PX.faint, fontSize: 13 }}>Loading…</div> : <>
                    {r.passage && <div style={{ margin: '0 0 8px', padding: '8px 12px', borderLeft: `4px solid ${PX.navy}`, background: '#f7f8fb', borderRadius: 8, fontSize: 14, fontStyle: 'italic', color: PX.ink2 }}><Html html={mathToHtml(r.passage)} /></div>}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <b style={{ color: hue, flex: 'none' }}>{i + 1}.</b>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <Html html={mathToHtml(splitStatementLines(r.question || ''))} style={{ fontWeight: 600 }} />
                        {IMG.test(String(r.image_data || '')) && <img src={r.image_data} alt="Question figure" style={{ display: 'block', maxWidth: 'min(100%,420px)', margin: '6px 0', borderRadius: 6 }} />}
                        <div style={{ display: 'grid', gridTemplateColumns: ['a', 'b', 'c', 'd'].every(k => String(r['option_' + k] || '').length < 26) ? 'repeat(auto-fit,minmax(140px,1fr))' : '1fr', gap: '3px 16px', marginTop: 6 }}>
                          {['A', 'B', 'C', 'D'].map(k => {
                            const right = showAns && String(r.answer || '').toUpperCase() === k
                            return <div key={k} style={{ padding: '2px 8px', borderRadius: 8, background: right ? PX.okBg : 'transparent', color: right ? PX.ok : PX.ink2, fontWeight: right ? 800 : 400 }}>({k.toLowerCase()}) <Html html={mathToHtml(r['option_' + k.toLowerCase()] || '')} />{right ? ' ✓' : ''}</div>
                          })}
                        </div>
                        {showAns && r.explanation && <div style={{ marginTop: 6, fontSize: 13.5, color: PX.sub }}><b>Explanation:</b> <Html html={mathToHtml(r.explanation)} /></div>}
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 6, fontSize: 12, color: PX.faint }}>
                          <Pill tone="info" dot={false}>{pb(l.test_no)}</Pill>
                          <span>by <b style={{ color: PX.ink2 }}>{isMe(l.uploaded_by) ? 'you' : fullName(l.uploaded_by)}</b></span>
                          {onOpenPractice && series === 'practice' && <button type="button" className="px-hbtn" style={{ marginLeft: 'auto' }} onClick={() => onOpenPractice(l.test_no, l.section)}>Open in Practice Maker</button>}
                        </div>
                      </div>
                    </div>
                  </>}
                </div>
              </div>)
          })}
          {filtered.length > lim && <button type="button" className="px-btn ghost" style={{ width: '100%', marginTop: 10 }} onClick={() => setMore({ key: fkey, n: lim + PAGE })}>Show more · {filtered.length - lim} left</button>}
        </PremiumCard>)}
      {isAdmin && (
        <PremiumCard title="Activity" subtitle="Who opened the study material, asked to print, was approved, and printed (latest 60)"
          right={<button type="button" className="px-hbtn" onClick={() => { loadLog(); loadReqs() }}>↻ Refresh</button>}>
          {!log.length ? <div style={{ color: PX.sub, fontSize: 13 }}>No activity yet.</div> : log.map(a => (
            <div key={a.id} style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap', padding: '7px 0', borderTop: `1px solid ${PX.line}`, fontSize: 13.5 }}>
              <span style={{ flex: 'none', width: 120, color: PX.faint, fontSize: 12 }}>{when(a.at)}</span>
              <b style={{ minWidth: 120 }}>{a.actor || '—'}</b>
              <span>{LOG_LABEL[a.action] || a.action}{a.ref && a.ref !== 'admin' && a.ref !== 'teacher' ? ` · ${a.ref}` : ''}{a.detail?.teacher ? ` for ${a.detail.teacher}` : ''}{a.detail?.count ? ` · ${a.detail.count} questions` : ''}</span>
            </div>))}
        </PremiumCard>)}
      {preview && <PaperPreview html={preview.html} title={preview.title} isAdmin={false} onClose={() => setPreview(null)}
        onPrint={out => {
          const w = withPrintAllowed(() => window.open('', '_blank'))   // an approved print gets past the Mission Sainik print block
          if (!w) return setMsg('❌ Allow pop-ups to print')
          w.document.write(out.replace('</body>', '<script>window.onload=()=>window.print()</script></body>')); w.document.close()
          if (preview.req) supabase.rpc('mission_sainik_print_used', { req: preview.req.id }).then(() => {}, () => {})
          audit('print_study_bank', subj || 'all', { printed: true, count: preview.count, request: preview.req?.id || null })
        }} />}
    </>
  )
}
