// MissionSainikStudyBank.jsx — Mission Sainik → Study material: the bank of every question uploaded in the Practice Maker,
// arranged as study material (subject → chapter), with answers and explanations.
// A teacher sees only the questions they set; an admin sees every teacher's, can filter by teacher, and can print a selection.
// Read only: questions are added, changed and deleted in the Practice Maker ("Open in Practice Maker").
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { Pill } from './MissionSainikUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { mathToHtml, MATH_CSS } from './lib/mathText'
import { splitStatementLines } from './lib/statementQuestions'
import { printPremium } from './lib/printPremium'
import { TESTS, SUBJECTS, fullName, matchesOne } from './missionSainikData'

const TABLE = 'mission_sainik_questions'
const LIGHT = 'id,test_no,section,uploaded_by,topic,created_at'
const IMG = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/
const HUE = { maths: '#1d4f91', reasoning: '#6d28d9', science: '#0f7a4c', gk: '#c2410c', grammar: '#be185d', vocab: '#0e7490' }
const pb = n => 'PB-' + String(n).padStart(2, '0')
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const chap = r => String(r.topic || '').trim() || 'Chapter not set'
const field = { height: 40, padding: '0 12px', borderRadius: 10, border: `1px solid ${PX.line2 || '#dfe4ee'}`, background: '#fff', fontSize: 14, fontFamily: 'inherit', color: PX.ink, minWidth: 0 }
const Html = ({ html, style }) => <span style={style} dangerouslySetInnerHTML={{ __html: html }} />
const PAGE = 30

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
  const isMe = n => matchesOne(currentUser?.matchName || currentUser?.name, n, staffNames)

  useEffect(() => {
    let live = true
    ;(async () => {
      let { data, error } = await fetchAll(() => supabase.from(TABLE).select(LIGHT).eq('series', 'practice').is('deleted_at', null).order('id'))
      if (error && /deleted_at/.test(error.message || '')) ({ data, error } = await fetchAll(() => supabase.from(TABLE).select(LIGHT).eq('series', 'practice').order('id')))
      if (!live) return
      if (error) setErr(error.message)
      setLight(data || [])
    })()
    return () => { live = false }
  }, [])

  // Teachers see only their own questions; the admin sees everyone's.
  const mine = useMemo(() => (light || []).filter(r => isAdmin || isMe(r.uploaded_by)), [light, isAdmin, currentUser, staffNames]) // eslint-disable-line react-hooks/exhaustive-deps
  const teachers = useMemo(() => [...new Set(mine.map(r => r.uploaded_by).filter(Boolean))].sort((a, b) => fullName(a).localeCompare(fullName(b))), [mine])
  const subjCount = useMemo(() => Object.fromEntries(SUBJECTS.map(s => [s.label, mine.filter(r => r.section === s.label && (!teacher || r.uploaded_by === teacher)).length])), [mine, teacher])
  const base = useMemo(() => mine.filter(r => (!subj || r.section === subj) && (!test || r.test_no === test) && (!teacher || r.uploaded_by === teacher)), [mine, subj, test, teacher])
  const chapters = useMemo(() => [...new Set(base.map(chap))].sort(), [base])
  const order = SUBJECTS.map(s => s.label)
  const hits = q.trim() && found.q === q.trim() ? found.ids : null
  const filtered = useMemo(() => base.filter(r => (!chapter || chap(r) === chapter) && (!hits || hits.has(r.id)))
    .sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section) || chap(a).localeCompare(chap(b)) || a.test_no - b.test_no || a.id - b.id), [base, chapter, hits]) // eslint-disable-line react-hooks/exhaustive-deps

  // Search runs on the server (the bank is too big to download whole), over the question, options, explanation and chapter.
  useEffect(() => {
    const needle = q.trim()
    if (!needle) return undefined
    let live = true
    const t = setTimeout(async () => {
      const like = `%${needle.replace(/[%_,()]/g, ' ')}%`
      const { data } = await supabase.from(TABLE).select('id').eq('series', 'practice').is('deleted_at', null)
        .or(['question', 'option_a', 'option_b', 'option_c', 'option_d', 'explanation', 'topic'].map(c => `${c}.ilike.${like}`).join(',')).limit(2000)
      if (live) setFound({ q: needle, ids: new Set((data || []).map(r => r.id)) })
    }, 350)
    return () => { live = false; clearTimeout(t) }
  }, [q])

  const fkey = [subj, test, chapter, teacher, q.trim()].join('|')
  const lim = more.key === fkey ? more.n : PAGE   // a new filter starts from the first page
  const page = filtered.slice(0, lim)
  useEffect(() => {
    const need = page.map(r => r.id).filter(id => !full[id])
    if (!need.length) return undefined
    let live = true
    fullRows(need).then(got => { if (live) setFull(f => ({ ...f, ...got })) })
    return () => { live = false }
  }, [page.map(r => r.id).join(',')]) // eslint-disable-line react-hooks/exhaustive-deps

  const print = async () => {
    if (!isAdmin) return
    const list = filtered.slice(0, 400)
    if (!list.length) return
    if (filtered.length > 400 && !window.confirm(`Only the first 400 of ${filtered.length} questions will be printed. Narrow the filters to print the rest. Continue?`)) return
    setBusy(true)
    const got = { ...full, ...(await fullRows(list.map(r => r.id).filter(id => !full[id]))) }
    setBusy(false)
    let n = 0, lastS = '', lastC = ''
    const body = list.map(l => got[l.id]).filter(Boolean).map(r => {
      let head = ''
      if (r.section !== lastS) { head += `<h2 style="margin:16px 0 4px;font-size:16px;color:#132a4f;border-bottom:2px solid #b8923a;padding-bottom:3px">${esc(r.section)}</h2>`; lastS = r.section; lastC = '' }
      if (chap(r) !== lastC) { head += `<h3 style="margin:10px 0 4px;font-size:13px;color:#8a6118;text-transform:uppercase;letter-spacing:.06em">${esc(chap(r))}</h3>`; lastC = chap(r) }
      n++
      const opts = ['A', 'B', 'C', 'D'].map(k => `<span style="display:inline-block;min-width:45%;margin:1px 0;${showAns && r.answer === k ? 'font-weight:700;color:#0f7a4c' : ''}">(${k.toLowerCase()}) ${mathToHtml(r['option_' + k.toLowerCase()] || '')}</span>`).join(' ')
      return `${head}<div style="break-inside:avoid;page-break-inside:avoid;margin:0 0 9px;font-size:12.5px;line-height:1.5">
        ${r.passage ? `<div style="margin:0 0 4px;padding:4px 8px;border-left:3px solid #132a4f;font-style:italic">${mathToHtml(r.passage)}</div>` : ''}
        <div><b>${n}.</b> ${mathToHtml(splitStatementLines(r.question || ''))}</div>
        ${IMG.test(String(r.image_data || '')) ? `<img src="${r.image_data}" alt="" style="max-width:300px;margin:4px 0">` : ''}
        <div style="padding-left:16px">${opts}</div>
        ${showAns && r.explanation ? `<div style="padding-left:16px;color:#46526b;font-size:11.5px"><b>Explanation:</b> ${mathToHtml(r.explanation)}</div>` : ''}
      </div>`
    }).join('')
    const title = `Study Material${subj ? ' · ' + subj : ''}${chapter ? ' · ' + chapter : ''}`
    printPremium(`<style>${MATH_CSS}</style><div class="title">${esc(title)}</div><div class="sub">Mission Sainik 2027 · ${n} questions${test ? ' · ' + pb(test) : ''}${teacher ? ' · ' + esc(fullName(teacher)) : ''}${showAns ? ' · with answers' : ''}</div>${body}`,
      { title, institute, docLabel: title })
    audit('print_study_bank', subj || 'all', { count: n })
    setMsg(`🖨 ${n} questions sent to print`)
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
        <div style={{ fontSize: 11, fontWeight: 900, letterSpacing: '.18em', textTransform: 'uppercase', color: '#e6c35e' }}>Mission Sainik 2027 · Practice Maker</div>
        <h2 style={{ margin: '4px 0 4px', fontFamily: "'Fraunces','Playfair Display',Georgia,serif", fontSize: isMobile ? 24 : 30, color: '#fff' }}>Study Material Bank</h2>
        <div style={{ fontSize: 13.5, color: 'rgba(255,255,255,.8)' }}>{isAdmin ? 'Every question uploaded in the Practice Maker, by subject and chapter, with answers.' : 'The questions you uploaded in the Practice Maker, by subject and chapter, with answers.'}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {[[mine.length, 'Questions'], [new Set(mine.map(r => r.section)).size, 'Subjects'], [new Set(mine.map(chap)).size, 'Chapters'], ...(isAdmin ? [[teachers.length, 'Teachers']] : [])].map(([v, l]) => (
            <div key={l} style={{ minWidth: 84, padding: '6px 12px', borderRadius: 10, background: 'rgba(255,255,255,.09)', border: '1px solid rgba(230,195,94,.4)', textAlign: 'center' }}>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#f1dca0' }}>{v}</div>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,.75)' }}>{l}</div>
            </div>))}
        </div>
      </section>

      <PremiumCard title="Find questions" subtitle={`${filtered.length} question${filtered.length === 1 ? '' : 's'} match`}
        right={<span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13.5, cursor: 'pointer' }}><input type="checkbox" checked={showAns} onChange={e => setShowAns(e.target.checked)} /> Show answers</label>
          {isAdmin && <button type="button" className="px-btn ghost" disabled={busy || !filtered.length} onClick={print}>{busy ? 'Preparing…' : '🖨 Print'}</button>}
        </span>}>
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, marginBottom: 10 }}>
          <button type="button" data-ti-skip style={chip(!subj)} onClick={() => { setSubj(''); setChapter('') }}>All · {Object.values(subjCount).reduce((a, b) => a + b, 0)}</button>
          {SUBJECTS.map(s => <button key={s.key} type="button" data-ti-skip style={chip(subj === s.label, HUE[s.key])} onClick={() => { setSubj(s.label); setChapter('') }}>{s.label} · {subjCount[s.label] || 0}</button>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : `repeat(${isAdmin ? 4 : 3},minmax(0,1fr))`, gap: 8 }}>
          <select aria-label="Practice set" style={field} value={test} onChange={e => setTest(Number(e.target.value))}>
            <option value={0}>All sets</option>{TESTS.map(t => <option key={t.no} value={t.no}>{pb(t.no)}</option>)}
          </select>
          <select aria-label="Chapter" style={field} value={chapter} onChange={e => setChapter(e.target.value)}>
            <option value="">All chapters</option>{chapters.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          {isAdmin && <select aria-label="Teacher" style={field} value={teacher} onChange={e => setTeacher(e.target.value)}>
            <option value="">All teachers</option>{teachers.map(t => <option key={t} value={t}>{fullName(t)}</option>)}
          </select>}
          <input type="search" aria-label="Search the bank" placeholder="Search questions…" style={{ ...field, gridColumn: isMobile ? '1 / -1' : undefined }} value={q} onChange={e => setQ(e.target.value)} />
        </div>
      </PremiumCard>

      {!filtered.length && <PremiumCard><div style={{ color: PX.sub }}>{mine.length ? 'No question matches these filters.' : isAdmin ? 'No questions have been uploaded in the Practice Maker yet.' : 'You have not uploaded any questions in the Practice Maker yet. Your questions appear here as study material once you do.'}</div></PremiumCard>}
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
                  {!full[l.id] ? <div style={{ color: PX.faint, fontSize: 13 }}>Loading…</div> : <>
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
                          {isAdmin && <span>by <b style={{ color: PX.ink2 }}>{fullName(l.uploaded_by)}</b></span>}
                          {onOpenPractice && <button type="button" className="px-hbtn" style={{ marginLeft: 'auto' }} onClick={() => onOpenPractice(l.test_no, l.section)}>Open in Practice Maker</button>}
                        </div>
                      </div>
                    </div>
                  </>}
                </div>
              </div>)
          })}
          {filtered.length > lim && <button type="button" className="px-btn ghost" style={{ width: '100%', marginTop: 10 }} onClick={() => setMore({ key: fkey, n: lim + PAGE })}>Show more · {filtered.length - lim} left</button>}
        </PremiumCard>)}
    </>
  )
}
