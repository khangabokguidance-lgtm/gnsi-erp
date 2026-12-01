// MissionSainikPyq.jsx — Mission Sainik → "Sainik PYQs": read-only, subject-wise previous-year questions of AISSEE Class VI (2018–2026).
// Data: public/sainik-pyq/pyq.json (+ img/), made from the GNSI "Chapter-wise Year-wise PYQ Booklet" by tools/buildSainikPyq.py.
// Nothing here writes anywhere: pick a subject, then a chapter or year, search, and reveal answers.
import { useEffect, useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'

// http(s): the app is served from the site root; Electron/Capacitor (file:) use the relative build base.
const ROOT = typeof location !== 'undefined' && location.protocol.startsWith('http') ? '/' : import.meta.env.BASE_URL
const DIR = ROOT + 'sainik-pyq/'
const TONE = { maths: '#1e3a6e', intelligence: '#8a6118', language: '#0f7a4c', gk: '#9b2c5a' }
let cache = null

const pill = (on, tone = PX.navy) => ({ padding: '8px 14px', borderRadius: 99, border: `1.5px solid ${on ? tone : PX.line2}`, background: on ? tone : '#fff', color: on ? '#fff' : PX.ink2, fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' })
const field = { height: 40, padding: '0 12px', borderRadius: 10, border: `1px solid ${PX.line2}`, background: '#fff', fontSize: 14, fontFamily: 'inherit', color: PX.ink, minWidth: 0 }

const qText = q => [q.t, ...(q.extra || []), ...q.opts.map(o => o.t)].join(' ').toLowerCase()

function Img({ im }) {
  return <img src={DIR + im.src} alt="Question figure" loading="lazy" style={{ display: 'block', maxWidth: '100%', width: im.w ? Math.min(im.w * 1.25, 640) : undefined, height: 'auto', margin: '6px 0', borderRadius: 6, background: '#fff' }} />
}

function Question({ q, year, showAll, tone }) {
  const [open, setOpen] = useState(false)
  const reveal = showAll || open
  return (
    <div style={{ padding: '12px 0', borderBottom: `1px solid ${PX.line}` }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <span style={{ flex: 'none', minWidth: 54, textAlign: 'center', padding: '3px 6px', borderRadius: 8, background: '#eef2f9', color: tone, fontWeight: 800, fontSize: 12.5 }}>{year} · Q{q.no}</span>
        <div style={{ flex: 1, minWidth: 0, fontSize: 15, lineHeight: 1.55, color: PX.ink }}>
          {q.t && <div style={{ fontWeight: 600 }}>{q.t}</div>}
          {(q.extra || []).map((x, i) => <div key={i} style={{ marginTop: 4 }}>{x}</div>)}
          {(q.img || []).map(im => <Img key={im.src} im={im} />)}
          {q.opts.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: q.opts.every(o => o.t.length < 28) ? 'repeat(auto-fit,minmax(150px,1fr))' : '1fr', gap: '4px 16px', marginTop: 6 }}>
              {q.opts.map(o => {
                const right = reveal && o.k === q.ans
                return <div key={o.k} style={{ padding: '3px 8px', borderRadius: 8, background: right ? PX.okBg : 'transparent', color: right ? PX.ok : PX.ink2, fontWeight: right ? 800 : 400 }}>({o.k}) {o.t}{right ? ' ✓' : ''}</div>
              })}
            </div>)}
          <div style={{ marginTop: 6 }}>
            {reveal
              ? <span style={{ fontSize: 13, fontWeight: 800, color: PX.ok }}>Answer: ({q.ans})</span>
              : <button type="button" onClick={() => setOpen(true)} style={{ border: 0, background: 'none', padding: 0, color: PX.sub, fontSize: 13, fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit' }}>Show answer</button>}
          </div>
        </div>
      </div>
    </div>
  )
}

// The years of a chapter left after the year filter and search; a passage note stays when a question after it matches.
function filterYears(c, year, needle) {
  return c.years
    .filter(y => !year || y.y === year)
    .map(y => {
      if (!needle) return y
      const out = []; let note = null
      for (const it of y.items) {
        if (!it.q) { note = it; continue }
        if (qText(it.q).includes(needle)) { if (note) { out.push(note); note = null } out.push(it) }
      }
      return { ...y, items: out }
    })
    .filter(y => y.items.some(it => it.q))
}

function Chapter({ s, c, years, year, showAll, showNotes, tone }) {
  const n = years.reduce((k, y) => k + y.items.filter(it => it.q).length, 0)
  const m = c.meta || {}
  return (
    <PremiumCard title={`${c.no}. ${c.title}`} subtitle={`${s.title} · ${n} question${n === 1 ? '' : 's'}${year ? ' · ' + year : ' · 2018–2026'}`}>
      {showNotes && (m.style || m.level || m.expert) && (
        <div style={{ display: 'grid', gap: 4, padding: '10px 12px', borderRadius: 12, background: PX.goldBg, border: `1px solid ${PX.goldLine}`, fontSize: 13.5, lineHeight: 1.5, color: PX.ink2, marginBottom: 6 }}>
          {m.types && <div>{m.types}</div>}
          {m.style && <div><b>Style:</b> {m.style}</div>}
          {m.level && <div><b>Level and logic:</b> {m.level}</div>}
          {m.expert && <div><b>Expert level:</b> {m.expert}</div>}
        </div>)}
      {years.map(y => (
        <div key={y.y}>
          <div style={{ marginTop: 12, padding: '5px 12px', borderRadius: 8, background: tone, color: '#fff', fontWeight: 800, fontSize: 13, letterSpacing: '.05em', display: 'inline-block' }}>AISSEE {y.y}</div>
          {y.items.map((it, i) => it.q
            ? <Question key={y.y + '-' + it.q.no + '-' + i} q={it.q} year={y.y} showAll={showAll} tone={tone} />
            : <div key={'n' + i} style={{ margin: '10px 0 2px', padding: '10px 12px', borderLeft: `4px solid ${tone}`, background: '#f7f8fb', borderRadius: 8, fontSize: 14, lineHeight: 1.6, color: PX.ink2, fontStyle: 'italic' }}>
                {it.note}{(it.img || []).map(im => <Img key={im.src} im={im} />)}
              </div>)}
        </div>))}
    </PremiumCard>
  )
}

export default function MissionSainikPyq({ isMobile }) {
  const [data, setData] = useState(cache)
  const [err, setErr] = useState('')
  const [sid, setSid] = useState('maths')
  const [ch, setCh] = useState(0)          // 0 = all chapters
  const [year, setYear] = useState(0)      // 0 = all years
  const [q, setQ] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [showNotes, setShowNotes] = useState(true)

  useEffect(() => {
    if (cache) return
    fetch(DIR + 'pyq.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
      .then(d => { cache = d; setData(d) }).catch(e => setErr('Could not load the PYQs: ' + e.message))
  }, [])

  const subj = data?.subjects.find(s => s.id === sid)
  const needle = q.trim().toLowerCase()
  const chapters = useMemo(() => (subj ? subj.chapters.filter(c => !ch || c.no === ch) : []), [subj, ch])
  const yearCount = useMemo(() => {
    const m = {}
    subj?.chapters.forEach(c => c.years.forEach(y => { m[y.y] = (m[y.y] || 0) + y.items.filter(it => it.q).length }))
    return m
  }, [subj])

  if (err) return <PremiumCard title="Sainik PYQs"><div style={{ color: PX.bad }}>{err}</div></PremiumCard>
  if (!data) return <PremiumCard title="Sainik PYQs"><div style={{ color: PX.sub }}>Loading previous-year questions…</div></PremiumCard>

  const tone = TONE[sid] || PX.navy
  const visible = chapters.map(c => [c, filterYears(c, year, needle)]).filter(([, ys]) => ys.length)
    .map(([c, ys]) => <Chapter key={sid + c.no} s={subj} c={c} years={ys} year={year} showAll={showAll} showNotes={showNotes} tone={tone} />)

  return (
    <>
      <PremiumCard title="Sainik PYQs · AISSEE Class VI 2018–2026" subtitle={`${data.total} previous-year questions, subject-wise and chapter-wise, with answers. Read only.`}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {data.subjects.map(s => (
            <button key={s.id} type="button" style={pill(s.id === sid, TONE[s.id])} onClick={() => { setSid(s.id); setCh(0); setYear(0) }}>
              {s.title} <span style={{ opacity: .75, fontWeight: 700 }}>· {s.count}</span>
            </button>))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(220px,2fr) minmax(130px,1fr) minmax(200px,2fr)', gap: 8 }}>
          <select aria-label="Chapter" style={field} value={ch} onChange={e => setCh(Number(e.target.value))}>
            <option value={0}>All chapters ({subj.chapters.length})</option>
            {subj.chapters.map(c => <option key={c.no} value={c.no}>{c.no}. {c.title} ({c.count})</option>)}
          </select>
          <select aria-label="Year" style={field} value={year} onChange={e => setYear(Number(e.target.value))}>
            <option value={0}>All years</option>
            {data.years.map(y => <option key={y} value={y} disabled={!yearCount[y]}>{y} ({yearCount[y] || 0})</option>)}
          </select>
          <input type="search" aria-label="Search questions" placeholder="Search words in questions…" style={field} value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 10, fontSize: 13.5, color: PX.ink2 }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show all answers</label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={showNotes} onChange={e => setShowNotes(e.target.checked)} /> Chapter notes (style · level · expert)</label>
        </div>
        {subj.intro && <div style={{ marginTop: 10, fontSize: 12.5, color: PX.sub, lineHeight: 1.5 }}>{subj.intro}</div>}
      </PremiumCard>
      {visible.length ? visible : <PremiumCard><div style={{ color: PX.sub }}>No questions match. Clear the search or pick another year.</div></PremiumCard>}
    </>
  )
}
