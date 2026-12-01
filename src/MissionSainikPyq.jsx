// MissionSainikPyq.jsx — Mission Sainik → "Sainik PYQs": AISSEE Class VI previous-year questions (2018–2026), subject- and chapter-wise.
// The questions are read-only files (public/sainik-pyq, built by tools/buildSainikPyq.py). Teachers can add a note and a difficulty tag
// to a question and report an error; the admin resolves reports. Views:
//   Browse · Paper maker · Year papers · Chapter map (heatmap + must-teach ranking) · Weak areas (from Mock results) · Reports
// Any list can be shown in Board mode (one big question at a time for the classroom screen).
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { printPremium } from './lib/printPremium'
import { loadAll as loadMockResults } from './lib/mockTestStore'
import {
  loadPyq, cachedPyq, imgUrl, qid, qText, flatten, rankChapters, buildPaper, yearPaper, weakAreas,
  PYQ_DIR, PYQ_YEARS, PYQ_TONE, PYQ_PATTERN, DIFFICULTY, TIER, limitBrowse,
} from './lib/sainikPyq'
import { loadMeta, saveMeta, loadReports, addReport, resolveReport, REPORT_KINDS } from './lib/sainikPyqStore'

const VIEWS = [['browse', '📖 Browse'], ['paper', '🧾 Paper maker'], ['year', '🗓️ Year papers'], ['map', '🔥 Chapter map'], ['weak', '🎯 Weak areas'], ['reports', '⚑ Reports']]
const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const pill = (on, tone = PX.navy) => ({ padding: '8px 14px', borderRadius: 99, border: `1.5px solid ${on ? tone : PX.line2}`, background: on ? tone : '#fff', color: on ? '#fff' : PX.ink2, fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' })
const field = { height: 40, padding: '0 12px', borderRadius: 10, border: `1px solid ${PX.line2}`, background: '#fff', fontSize: 14, fontFamily: 'inherit', color: PX.ink, minWidth: 0 }
const linkBtn = { border: 0, background: 'none', padding: 0, color: PX.sub, fontSize: 13, fontWeight: 700, cursor: 'pointer', textDecoration: 'underline', fontFamily: 'inherit' }
const diffOf = k => DIFFICULTY.find(d => d[0] === k)
// The booklet marks three questions "none": no printed option is correct.
const ansText = a => (a === 'none' ? 'none of the options is correct' : `(${a})`)

function Img({ im, big }) {
  return <img src={PYQ_DIR + im.src} alt="Question figure" loading="lazy" style={{ display: 'block', maxWidth: '100%', width: im.w ? Math.min(im.w * (big ? 2 : 1.25), big ? 1100 : 640) : undefined, height: 'auto', margin: '6px 0', borderRadius: 6, background: '#fff' }} />
}

function Passage({ note, tone, big }) {
  return (
    <div style={{ margin: '10px 0 2px', padding: big ? '16px 20px' : '10px 12px', borderLeft: `4px solid ${tone}`, background: '#f7f8fb', borderRadius: 8, fontSize: big ? 21 : 14, lineHeight: 1.6, color: PX.ink2, fontStyle: 'italic' }}>
      {note.note}{(note.img || []).map(im => <Img key={im.src} im={im} big={big} />)}
    </div>)
}

// ── One question, with answer reveal, teacher note + difficulty, and "report an error" ─────────────────────────
function Question({ q, year, showAll, tone, label, meta, ctx }) {
  const id = qid(year, q.no)
  const m = meta?.[id]
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState(null)        // { note, difficulty }
  const [rep, setRep] = useState(null)          // { kind, message }
  const [busy, setBusy] = useState(false)
  const reveal = showAll || open
  const d = diffOf(m?.difficulty)
  const save = async () => {
    setBusy(true)
    try { ctx.onMeta(id, await saveMeta(id, edit, ctx.who)); setEdit(null); ctx.flash('✅ Saved') } catch (e) { ctx.flash('❌ ' + e.message) }
    setBusy(false)
  }
  const send = async () => {
    if (!rep.message.trim()) return ctx.flash('❌ Write what is wrong')
    setBusy(true)
    try { ctx.onReport(await addReport(id, rep.kind, rep.message, ctx.who)); setRep(null); ctx.flash('✅ Report sent to the admin') } catch (e) { ctx.flash('❌ ' + e.message) }
    setBusy(false)
  }
  const openReports = ctx.openReports?.[id] || 0
  return (
    <div style={{ padding: '12px 0', borderBottom: `1px solid ${PX.line}` }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <span style={{ flex: 'none', minWidth: 54, textAlign: 'center', padding: '3px 6px', borderRadius: 8, background: '#eef2f9', color: tone, fontWeight: 800, fontSize: 12.5 }}>{label || `${year} · Q${q.no}`}</span>
        <div style={{ flex: 1, minWidth: 0, fontSize: 15, lineHeight: 1.55, color: PX.ink }}>
          {(d || openReports > 0) && <div style={{ display: 'flex', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
            {d && <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.05em', textTransform: 'uppercase', color: d[2], background: d[2] + '14', padding: '2px 8px', borderRadius: 99 }}>{d[1]}</span>}
            {openReports > 0 && <span style={{ fontSize: 11, fontWeight: 800, color: PX.bad, background: PX.badBg, padding: '2px 8px', borderRadius: 99 }}>⚑ {openReports} open report{openReports > 1 ? 's' : ''}</span>}
          </div>}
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
          {m?.note && !edit && (
            <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 10, background: '#eef4fd', border: '1px solid #cfdcf2', fontSize: 13.5, color: PX.ink2, whiteSpace: 'pre-wrap' }}>
              <b style={{ color: PX.navy }}>Teacher note:</b> {m.note}
              {m.updated_by && <span style={{ color: PX.faint, fontSize: 12 }}> — {m.updated_by}</span>}
            </div>)}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginTop: 6 }}>
            {reveal ? <span style={{ fontSize: 13, fontWeight: 800, color: PX.ok }}>Answer: {ansText(q.ans)}</span> : <button type="button" style={linkBtn} onClick={() => setOpen(true)}>Show answer</button>}
            {ctx.canNote && !edit && <button type="button" style={linkBtn} onClick={() => { setRep(null); setEdit({ note: m?.note || '', difficulty: m?.difficulty || '' }) }}>✎ {m?.note || m?.difficulty ? 'Edit note / level' : 'Add note / level'}</button>}
            {ctx.canNote && !rep && <button type="button" style={{ ...linkBtn, color: PX.bad }} onClick={() => { setEdit(null); setRep({ kind: 'answer', message: '' }) }}>⚑ Report error</button>}
          </div>
          {edit && (
            <div style={{ marginTop: 8, padding: 12, borderRadius: 12, border: `1px solid ${PX.line2}`, background: PX.tint, display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: PX.sub }}>Level:</span>
                {[['', 'None', PX.sub], ...DIFFICULTY].map(([k, l, c]) => (
                  <button key={k || 'none'} type="button" onClick={() => setEdit(e => ({ ...e, difficulty: k }))} style={{ ...pill(edit.difficulty === k, c), padding: '5px 12px', fontSize: 12.5 }}>{l}</button>))}
              </div>
              <textarea rows={3} value={edit.note} onChange={e => setEdit(x => ({ ...x, note: e.target.value }))} placeholder="Method, short trick or common mistake — every teacher will see it" aria-label="Teacher note"
                style={{ ...field, height: 'auto', padding: 10, fontSize: 14, resize: 'vertical' }} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="px-btn gold" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
                <button type="button" className="px-btn ghost" onClick={() => setEdit(null)}>Cancel</button>
              </div>
            </div>)}
          {rep && (
            <div style={{ marginTop: 8, padding: 12, borderRadius: 12, border: '1px solid #f2c4bf', background: '#fff8f7', display: 'grid', gap: 8 }}>
              <select aria-label="What is wrong" style={field} value={rep.kind} onChange={e => setRep(r => ({ ...r, kind: e.target.value }))}>
                {REPORT_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <textarea rows={2} value={rep.message} onChange={e => setRep(r => ({ ...r, message: e.target.value }))} placeholder="What is wrong, and what should it be? e.g. Answer should be (b) 17" aria-label="Report details"
                style={{ ...field, height: 'auto', padding: 10, fontSize: 14, resize: 'vertical' }} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="px-btn gold" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send report'}</button>
                <button type="button" className="px-btn ghost" onClick={() => setRep(null)}>Cancel</button>
              </div>
            </div>)}
        </div>
      </div>
    </div>
  )
}

// ── Board mode: one big question at a time for the classroom screen (← → to move, Space to reveal, Esc to close) ──
function Board({ rows, title, onClose }) {
  const [i, setI] = useState(0)
  const [show, setShow] = useState(false)
  const r = rows[i]
  const go = useCallback(n => { setI(x => Math.max(0, Math.min(rows.length - 1, x + n))); setShow(false) }, [rows.length])
  useEffect(() => {
    const k = e => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(1) }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(-1) }
      else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setShow(s => !s) }
      else if (e.key === 'Escape') onClose()
      else if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.().catch(() => {}) }
    }
    window.addEventListener('keydown', k)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = prev }
  }, [go, onClose])
  if (!r) return null
  const tone = PYQ_TONE[r.sid] || PX.navy
  const btn = { padding: '12px 22px', borderRadius: 12, border: '1.5px solid #ffffff55', background: 'transparent', color: '#fff', fontSize: 17, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
  return (
    <div role="dialog" aria-modal="true" aria-label="Board mode" style={{ position: 'fixed', inset: 0, zIndex: 3000, background: '#fff', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 22px', background: tone, color: '#fff', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 18 }}>{title}</b>
        <span style={{ opacity: .85, fontSize: 15 }}>{r.subject} · {r.chapter} · AISSEE {r.year} Q{r.no}</span>
        <span style={{ marginLeft: 'auto', fontSize: 16, fontWeight: 800 }}>{i + 1} / {rows.length}</span>
        <button type="button" onClick={onClose} style={{ ...btn, padding: '8px 16px', fontSize: 15 }} aria-label="Close board mode">✕ Close</button>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: 'clamp(16px,4vw,56px)' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', color: PX.ink }}>
          {r.note && <Passage note={r.note} tone={tone} big />}
          <div style={{ fontSize: 'clamp(22px,2.6vw,36px)', fontWeight: 700, lineHeight: 1.4, marginTop: 14 }}>
            <span style={{ color: tone }}>Q{r.serial || i + 1}. </span>{r.q.t}
          </div>
          {(r.q.extra || []).map((x, k) => <div key={k} style={{ fontSize: 'clamp(20px,2.2vw,30px)', marginTop: 8 }}>{x}</div>)}
          {(r.q.img || []).map(im => <Img key={im.src} im={im} big />)}
          <div style={{ display: 'grid', gridTemplateColumns: r.q.opts.every(o => o.t.length < 30) ? 'repeat(2,1fr)' : '1fr', gap: 14, marginTop: 22 }}>
            {r.q.opts.map(o => {
              const right = show && o.k === r.q.ans
              return <div key={o.k} style={{ padding: '14px 20px', borderRadius: 14, border: `2px solid ${right ? PX.ok : PX.line2}`, background: right ? PX.okBg : '#fff', fontSize: 'clamp(20px,2.2vw,30px)', fontWeight: right ? 800 : 500, color: right ? PX.ok : PX.ink }}>({o.k}) {o.t}{right ? '  ✓' : ''}</div>
            })}
          </div>
          {show && (!r.q.opts.length || r.q.ans === 'none') && <div style={{ marginTop: 20, fontSize: 30, fontWeight: 800, color: PX.ok }}>Answer: {ansText(r.q.ans)}</div>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'center', padding: 14, background: PX.navyDeep, flexWrap: 'wrap' }}>
        <button type="button" style={btn} onClick={() => go(-1)} disabled={i === 0}>← Previous</button>
        <button type="button" style={{ ...btn, background: show ? '#ffffff22' : PX.gold, borderColor: PX.gold }} onClick={() => setShow(s => !s)}>{show ? 'Hide answer' : 'Show answer'}</button>
        <button type="button" style={btn} onClick={() => go(1)} disabled={i === rows.length - 1}>Next →</button>
        <span style={{ color: '#ffffffaa', fontSize: 13, alignSelf: 'center' }}>Keys: ← → · Space · F full screen · Esc</span>
      </div>
    </div>
  )
}

// ── Printing (premium A4 frame): a paper with optional answer key on its own page ────────────────────────────────
function printPaper({ title, sub, sections, withKey, institute, source = true }) {
  const opt = q => q.opts.length ? `<div style="display:grid;grid-template-columns:${q.opts.every(o => o.t.length < 26) ? '1fr 1fr' : '1fr'};gap:2px 18px;margin:3px 0 0 22px">${q.opts.map(o => `<div>(${o.k}) ${esc(o.t)}</div>`).join('')}</div>` : ''
  const img = q => (q.img || []).map(im => `<img src="${esc(imgUrl(im.src))}" style="display:block;max-width:100%;width:${im.w ? Math.min(im.w * 1.1, 560) : 360}px;margin:4px 0 4px 22px">`).join('')
  let lastNote = null
  const qs = sections.map(s => `<h3 style="margin:14px 0 4px;padding:5px 10px;background:#eef2f9;border-left:4px solid #132a4f;font-size:13.5px">${s.sec ? `Section ${s.sec} · ` : ''}${esc(s.title)}${s.marks ? ` <small style="font-weight:500">· ${s.rows.length} questions × ${s.marks} marks = ${s.rows.length * s.marks}</small>` : ''}</h3>` +
    s.rows.map(r => {
      const note = r.note && r.note !== lastNote ? `<div style="margin:8px 0 4px;padding:6px 10px;border-left:3px solid #999;background:#f6f6f6;font-style:italic;font-size:12px">${esc(r.note.note)}${(r.note.img || []).map(im => `<img src="${esc(imgUrl(im.src))}" style="display:block;max-width:100%">`).join('')}</div>` : ''
      lastNote = r.note || lastNote
      return `${note}<div style="break-inside:avoid;margin:7px 0;font-size:12.5px;line-height:1.45"><b>${r.serial}.</b> ${esc(r.q.t)}${source ? ` <span style="color:#8a93a6;font-size:10px">[${r.year} Q${r.no}]</span>` : ''}${(r.q.extra || []).map(x => `<div style="margin-left:22px">${esc(x)}</div>`).join('')}${img(r.q)}${opt(r.q)}</div>`
    }).join('')).join('')
  const all = sections.flatMap(s => s.rows)
  const key = withKey ? `<div style="break-before:page"></div><h3 style="margin:0 0 8px;font-size:15px">Answer key</h3><div style="columns:5;column-gap:14px;font-size:12px">${all.map(r => `<div style="break-inside:avoid">${r.serial}. <b>${r.q.ans === 'none' ? 'none' : '(' + esc(r.q.ans) + ')'}</b> <span style="color:#8a93a6;font-size:10px">${r.year}·${r.no}</span></div>`).join('')}</div>` : ''
  const marks = sections.reduce((n, s) => n + s.rows.length * (s.marks || 0), 0)
  printPremium(`<div class="title">${esc(title)}</div><div class="sub">${esc(sub || '')}${marks ? ` · ${all.length} questions · ${marks} marks` : ` · ${all.length} questions`}</div>${qs}${key}`,
    { title, institute: institute || undefined, docLabel: title })
}

// ── Browse ──────────────────────────────────────────────────────────────────────────────────────────────────────
function filterYears(c, year, needle, diff, meta) {
  return c.years.filter(y => !year || y.y === year).map(y => {
    if (!needle && !diff) return y
    const out = []; let note = null
    for (const it of y.items) {
      if (!it.q) { note = it; continue }
      const tag = meta?.[qid(y.y, it.q.no)]?.difficulty
      const okText = !needle || qText(it.q).includes(needle)
      const okDiff = !diff || (diff === 'none' ? !tag : tag === diff)
      if (okText && okDiff) { if (note) { out.push(note); note = null } out.push(it) }
    }
    return { ...y, items: out }
  }).filter(y => y.items.some(it => it.q))
}

const BROWSE_PAGE = 30

function Browse({ data, init, meta, ctx, isMobile, onBoard }) {
  const [sid, setSid] = useState(init.sid || 'maths')
  const [ch, setCh] = useState(init.ch || 0)
  const [year, setYear] = useState(init.year || 0)
  const [q, setQ] = useState('')
  const [diff, setDiff] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [showNotes, setShowNotes] = useState(true)
  const subj = data.subjects.find(s => s.id === sid)
  const needle = q.trim().toLowerCase()
  const tone = PYQ_TONE[sid] || PX.navy
  const yearCount = useMemo(() => { const m = {}; subj.chapters.forEach(c => c.years.forEach(y => { m[y.y] = (m[y.y] || 0) + y.items.filter(it => it.q).length })); return m }, [subj])
  const list = subj.chapters.filter(c => !ch || c.no === ch).map(c => [c, filterYears(c, year, needle, diff, meta)]).filter(([, ys]) => ys.length)
  const boardRows = () => list.flatMap(([c, ys]) => ys.flatMap(y => { let note = null; return y.items.flatMap(it => { if (!it.q) { note = it; return [] } return [{ sid, subject: subj.title, chapter: c.title, year: y.y, no: it.q.no, q: it.q, note }] }) }))
  const n = list.reduce((k, [, ys]) => k + ys.reduce((a, y) => a + y.items.filter(it => it.q).length, 0), 0)
  // Questions are drawn in pages of 30 (more load by themselves as you reach the end), so the page stays light on any phone.
  const fkey = [sid, ch, year, needle, diff].join('|')
  const [more, setMore] = useState({ key: '', n: BROWSE_PAGE })
  const lim = more.key === fkey ? more.n : BROWSE_PAGE
  const shown = limitBrowse(list, lim)
  const loadMore = () => setMore({ key: fkey, n: lim + BROWSE_PAGE })
  const sentinel = useRef(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el || !shown.hidden || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setMore(m => ({ key: fkey, n: (m.key === fkey ? m.n : BROWSE_PAGE) + BROWSE_PAGE })) }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [fkey, shown.hidden])
  return (
    <>
      <PremiumCard title="Browse" subtitle={`${n} question${n === 1 ? '' : 's'} shown`}
        right={<button type="button" className="px-hbtn" disabled={!n} onClick={() => onBoard(boardRows(), `${subj.title}${ch ? ' · ' + subj.chapters.find(c => c.no === ch)?.title : ''}`)}>🖥 Board mode</button>}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {data.subjects.map(s => <button key={s.id} type="button" style={pill(s.id === sid, PYQ_TONE[s.id])} onClick={() => { setSid(s.id); setCh(0); setYear(0) }}>{s.title} <span style={{ opacity: .75, fontWeight: 700 }}>· {s.count}</span></button>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(220px,2fr) minmax(120px,1fr) minmax(120px,1fr) minmax(180px,2fr)', gap: 8 }}>
          <select aria-label="Chapter" style={field} value={ch} onChange={e => setCh(Number(e.target.value))}>
            <option value={0}>All chapters ({subj.chapters.length})</option>
            {subj.chapters.map(c => <option key={c.no} value={c.no}>{c.no}. {c.title} ({c.count})</option>)}
          </select>
          <select aria-label="Year" style={field} value={year} onChange={e => setYear(Number(e.target.value))}>
            <option value={0}>All years</option>
            {PYQ_YEARS.map(y => <option key={y} value={y} disabled={!yearCount[y]}>{y} ({yearCount[y] || 0})</option>)}
          </select>
          <select aria-label="Level" style={field} value={diff} onChange={e => setDiff(e.target.value)}>
            <option value="">Any level</option>
            {DIFFICULTY.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            <option value="none">Not tagged yet</option>
          </select>
          <input type="search" aria-label="Search questions" placeholder="Search words in questions…" style={field} value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 10, fontSize: 13.5, color: PX.ink2 }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show all answers</label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={showNotes} onChange={e => setShowNotes(e.target.checked)} /> Chapter notes (style · level · expert)</label>
        </div>
        {subj.intro && <div style={{ marginTop: 10, fontSize: 12.5, color: PX.sub, lineHeight: 1.5 }}>{subj.intro}</div>}
      </PremiumCard>
      {shown.list.length ? shown.list.map(([c, ys]) => {
        const k = (list.find(([x]) => x === c)?.[1] || ys).reduce((a, y) => a + y.items.filter(it => it.q).length, 0), m = c.meta || {}
        return (
          <PremiumCard key={sid + c.no} title={`${c.no}. ${c.title}`} subtitle={`${subj.title} · ${k} question${k === 1 ? '' : 's'}${year ? ' · ' + year : ' · 2018–2026'}`}>
            {showNotes && (m.style || m.level || m.expert) && (
              <div style={{ display: 'grid', gap: 4, padding: '10px 12px', borderRadius: 12, background: PX.goldBg, border: `1px solid ${PX.goldLine}`, fontSize: 13.5, lineHeight: 1.5, color: PX.ink2, marginBottom: 6 }}>
                {m.types && <div>{m.types}</div>}
                {m.style && <div><b>Style:</b> {m.style}</div>}
                {m.level && <div><b>Level and logic:</b> {m.level}</div>}
                {m.expert && <div><b>Expert level:</b> {m.expert}</div>}
              </div>)}
            {ys.map(y => (
              <div key={y.y}>
                <div style={{ marginTop: 12, padding: '5px 12px', borderRadius: 8, background: tone, color: '#fff', fontWeight: 800, fontSize: 13, letterSpacing: '.05em', display: 'inline-block' }}>AISSEE {y.y}</div>
                {y.items.map((it, i) => it.q
                  ? <Question key={y.y + '-' + it.q.no} q={it.q} year={y.y} showAll={showAll} tone={tone} meta={meta} ctx={ctx} />
                  : <Passage key={'n' + i} note={it} tone={tone} />)}
              </div>))}
          </PremiumCard>)
      }) : <PremiumCard><div style={{ color: PX.sub }}>No questions match. Clear the search, level or year.</div></PremiumCard>}
      {shown.hidden > 0 && (
        <div ref={sentinel} style={{ display: 'flex', justifyContent: 'center', margin: '6px 0 18px' }}>
          <button type="button" className="px-btn ghost" onClick={loadMore}>Show more · {shown.hidden} question{shown.hidden === 1 ? '' : 's'} left</button>
        </div>)}
    </>
  )
}

// ── Paper maker (feature 1) ─────────────────────────────────────────────────────────────────────────────────────
const PRESETS = [['Full AISSEE (125)', { language: 25, maths: 50, intelligence: 25, gk: 25 }], ['Half paper (62)', { language: 12, maths: 25, intelligence: 13, gk: 12 }], ['Maths only (50)', { language: 0, maths: 50, intelligence: 0, gk: 0 }], ['Quick 20', { language: 5, maths: 5, intelligence: 5, gk: 5 }]]
function PaperMaker({ data, meta, ctx, isMobile, onBoard, institute, canPrint }) {
  const ranked = useMemo(() => Object.fromEntries(data.subjects.map(s => [s.id, rankChapters(s)])), [data])
  const [title, setTitle] = useState('AISSEE PYQ Practice Paper')
  const [counts, setCounts] = useState(Object.fromEntries(PYQ_PATTERN.map(p => [p.sid, p.n])))
  const [mode, setMode] = useState(Object.fromEntries(PYQ_PATTERN.map(p => [p.sid, 'all'])))   // all | top | pick
  const [pick, setPick] = useState(Object.fromEntries(PYQ_PATTERN.map(p => [p.sid, []])))
  const [from, setFrom] = useState(2018), [to, setTo] = useState(2026)
  const [diff, setDiff] = useState([])
  const [noFig, setNoFig] = useState(false)
  const [spread, setSpread] = useState('weighted')
  const [seed, setSeed] = useState(() => Date.now() % 100000)
  const [paper, setPaper] = useState(null)
  const chapterSet = sid => mode[sid] === 'all' ? null : mode[sid] === 'top' ? new Set(ranked[sid].filter(r => r.tier !== 'occasional').map(r => r.c.no)) : new Set(pick[sid])
  const make = (s = seed) => {
    const p = buildPaper(data, { counts, chapters: Object.fromEntries(PYQ_PATTERN.map(x => [x.sid, chapterSet(x.sid)])), from, to: Math.max(from, to), diff: diff.length ? new Set(diff) : null, meta, noFigures: noFig, spread, seed: s })
    setPaper(p)
    const short = p.filter(x => x.short)
    ctx.flash(short.length ? `⚠ Not enough questions for ${short.map(x => x.title + ' (' + x.short + ' short)').join(', ')} — widen the chapters, years or level.` : `✅ Paper ready: ${p.reduce((n, x) => n + x.rows.length, 0)} questions`)
  }
  const total = PYQ_PATTERN.reduce((n, p) => n + (Number(counts[p.sid]) || 0), 0)
  const marks = PYQ_PATTERN.reduce((n, p) => n + (Number(counts[p.sid]) || 0) * p.marks, 0)
  const lbl = { fontSize: 11.5, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: PX.sub, display: 'block', marginBottom: 4 }
  const sub = `AISSEE Class VI previous-year questions ${from}–${Math.max(from, to)}`
  return (
    <>
      <PremiumCard title="Paper maker" subtitle="Pick how many questions per section, which chapters and years — get a ready paper of real AISSEE questions, numbered in the exam order.">
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr 1fr', gap: 10, marginBottom: 12 }}>
          <label><span style={lbl}>Paper title</span><input style={{ ...field, width: '100%' }} value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label><span style={lbl}>From year</span><select style={{ ...field, width: '100%' }} value={from} onChange={e => setFrom(Number(e.target.value))}>{PYQ_YEARS.map(y => <option key={y} value={y}>{y}</option>)}</select></label>
          <label><span style={lbl}>To year</span><select style={{ ...field, width: '100%' }} value={Math.max(from, to)} onChange={e => setTo(Number(e.target.value))}>{PYQ_YEARS.filter(y => y >= from).map(y => <option key={y} value={y}>{y}</option>)}</select></label>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {PRESETS.map(([l, c]) => <button key={l} type="button" style={{ ...pill(JSON.stringify(c) === JSON.stringify(counts)), padding: '6px 12px', fontSize: 12.5 }} onClick={() => setCounts(c)}>{l}</button>)}
        </div>
        <div style={{ display: 'grid', gap: 10 }}>
          {PYQ_PATTERN.map(p => {
            const s = data.subjects.find(x => x.id === p.sid), tone = PYQ_TONE[p.sid]
            return (
              <div key={p.sid} style={{ border: `1px solid ${PX.line}`, borderLeft: `4px solid ${tone}`, borderRadius: 12, padding: '10px 12px' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <b style={{ color: tone, minWidth: 190 }}>Section {p.sec} · {s.title}</b>
                  <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>Questions <input type="number" min={0} max={s.count} value={counts[p.sid]} onChange={e => setCounts(c => ({ ...c, [p.sid]: Math.max(0, Math.min(s.count, Number(e.target.value) || 0)) }))} style={{ ...field, width: 76, height: 34 }} /></label>
                  <span style={{ fontSize: 12.5, color: PX.sub }}>× {p.marks} marks</span>
                  <span style={{ display: 'flex', gap: 6, marginLeft: 'auto', flexWrap: 'wrap' }}>
                    {[['all', 'All chapters'], ['top', 'Must-teach + important'], ['pick', 'Choose chapters']].map(([k, l]) => (
                      <button key={k} type="button" style={{ ...pill(mode[p.sid] === k, tone), padding: '5px 11px', fontSize: 12 }} onClick={() => setMode(m => ({ ...m, [p.sid]: k }))}>{l}</button>))}
                  </span>
                </div>
                {mode[p.sid] === 'pick' && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: '2px 12px', marginTop: 8, fontSize: 13 }}>
                    {s.chapters.map(c => (
                      <label key={c.no} style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer', padding: '2px 0' }}>
                        <input type="checkbox" checked={pick[p.sid].includes(c.no)} onChange={e => setPick(x => ({ ...x, [p.sid]: e.target.checked ? [...x[p.sid], c.no] : x[p.sid].filter(n => n !== c.no) }))} />
                        {c.no}. {c.title} <span style={{ color: PX.faint }}>({c.count})</span>
                      </label>))}
                  </div>)}
              </div>)
          })}
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginTop: 12, fontSize: 13.5, color: PX.ink2 }}>
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Level:
            {DIFFICULTY.map(([k, l, c]) => <button key={k} type="button" style={{ ...pill(diff.includes(k), c), padding: '4px 10px', fontSize: 12 }} onClick={() => setDiff(d => (d.includes(k) ? d.filter(x => x !== k) : [...d, k]))}>{l}</button>)}
            {!diff.length && <span style={{ color: PX.faint, fontSize: 12 }}>(any)</span>}
          </span>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={spread === 'weighted'} onChange={e => setSpread(e.target.checked ? 'weighted' : 'random')} /> More questions from chapters asked more often</label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={noFig} onChange={e => setNoFig(e.target.checked)} /> Leave out picture-only questions</label>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14, alignItems: 'center' }}>
          <button type="button" className="px-btn gold" disabled={!total} onClick={() => make()}>✨ Make paper ({total} Q · {marks} marks)</button>
          {paper && <>
            <button type="button" className="px-btn ghost" onClick={() => { const s = (seed * 7919 + 17) % 100003; setSeed(s); make(s) }}>🔀 New mix</button>
            {canPrint && <button type="button" className="px-btn ghost" onClick={() => printPaper({ title, sub, sections: paper, withKey: false, institute })}>🖨 Print paper</button>}
            {canPrint && <button type="button" className="px-btn ghost" onClick={() => printPaper({ title, sub, sections: paper, withKey: true, institute })}>🖨 Print with answer key</button>}
            <button type="button" className="px-btn ghost" onClick={() => onBoard(paper.flatMap(s => s.rows), title)}>🖥 Board mode</button>
          </>}
        </div>
      </PremiumCard>
      {paper && paper.map(s => (
        <PremiumCard key={s.sid} title={`Section ${s.sec} · ${s.title}`} subtitle={`${s.rows.length} questions × ${s.marks} marks${s.short ? ` · ${s.short} short` : ''}`}>
          {s.rows.map((r, k) => <div key={r.id}>{r.note && r.note !== s.rows[k - 1]?.note && <Passage note={r.note} tone={PYQ_TONE[s.sid]} />}<Question q={r.q} year={r.year} label={`Q${r.serial}`} tone={PYQ_TONE[s.sid]} meta={meta} ctx={ctx} />
            <div style={{ fontSize: 11.5, color: PX.faint, margin: '-6px 0 4px 64px' }}>{r.chapter} · AISSEE {r.year} Q{r.no}</div></div>)}
        </PremiumCard>))}
    </>
  )
}

// ── Year papers (feature 6) ─────────────────────────────────────────────────────────────────────────────────────
function YearPapers({ data, meta, ctx, onBoard, institute, canPrint }) {
  const [year, setYear] = useState(2026)
  const [showAll, setShowAll] = useState(false)
  const blocks = useMemo(() => yearPaper(data, year), [data, year])
  const sections = blocks.map(b => ({ sid: b.sid, title: b.title, marks: PYQ_PATTERN.find(p => p.sid === b.sid)?.marks, rows: b.rows.map(r => ({ ...r, serial: r.no })) }))
  const title = `AISSEE ${year} · Class VI question paper`
  const sub = '150 minutes · four options · no negative marking'
  return (
    <>
      <PremiumCard title="Year papers" subtitle="The original AISSEE paper of each year — all 125 questions in the printed order. Use it as a full mock."
        right={<span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {canPrint && <button type="button" className="px-hbtn" onClick={() => printPaper({ title, sub, sections, withKey: false, institute, source: false })}>🖨 Print paper</button>}
          {canPrint && <button type="button" className="px-hbtn" onClick={() => printPaper({ title, sub, sections, withKey: true, institute, source: false })}>🖨 With key</button>}
          <button type="button" className="px-hbtn" onClick={() => onBoard(sections.flatMap(s => s.rows), title)}>🖥 Board mode</button>
        </span>}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {PYQ_YEARS.map(y => <button key={y} type="button" style={pill(y === year)} onClick={() => setYear(y)}>{y}</button>)}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 12, fontSize: 13, alignItems: 'center' }}>
          {blocks.map((b, i) => <span key={i} style={{ padding: '4px 10px', borderRadius: 99, background: PYQ_TONE[b.sid] + '14', color: PYQ_TONE[b.sid], fontWeight: 800 }}>{b.title}: Q{b.rows[0].no}–{b.rows[b.rows.length - 1].no}</span>)}
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer', marginLeft: 'auto', color: PX.ink2, fontSize: 13.5 }}><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show all answers</label>
        </div>
      </PremiumCard>
      {blocks.map((b, i) => (
        <PremiumCard key={year + '-' + i} title={b.title} subtitle={`AISSEE ${year} · Q${b.rows[0].no}–${b.rows[b.rows.length - 1].no}`}>
          {b.rows.map((r, k) => <div key={r.id}>{r.note && r.note !== b.rows[k - 1]?.note && <Passage note={r.note} tone={PYQ_TONE[b.sid]} />}
            <Question q={r.q} year={year} label={`Q${r.no}`} showAll={showAll} tone={PYQ_TONE[b.sid]} meta={meta} ctx={ctx} />
            <div style={{ fontSize: 11.5, color: PX.faint, margin: '-6px 0 4px 64px' }}>{r.chapter}</div></div>)}
        </PremiumCard>))}
    </>
  )
}

// ── Chapter map: heatmap (feature 7) + must-teach ranking (feature 8) ──────────────────────────────────────────
function ChapterMap({ data, isMobile, onOpen, institute, canPrint }) {
  const [sid, setSid] = useState('maths')
  const [order, setOrder] = useState('rank')
  const subj = data.subjects.find(s => s.id === sid)
  const ranked = useMemo(() => rankChapters(subj), [subj])
  const rows = order === 'rank' ? ranked : [...ranked].sort((a, b) => a.c.no - b.c.no)
  const max = Math.max(1, ...ranked.flatMap(r => PYQ_YEARS.map(y => r.per[y])))
  const tone = PYQ_TONE[sid]
  const heat = n => (n ? `color-mix(in srgb, ${tone} ${Math.round(18 + (n / max) * 72)}%, white)` : '#f6f7f9')
  const print = () => {
    const head = `<tr><th>#</th><th class="l">Chapter</th>${PYQ_YEARS.map(y => `<th>${String(y).slice(2)}</th>`).join('')}<th>All</th><th>Score</th><th>Priority</th></tr>`
    const body = ranked.map(r => `<tr><td>${r.rank}</td><td class="l">${esc(r.c.title)}</td>${PYQ_YEARS.map(y => `<td>${r.per[y] || '–'}</td>`).join('')}<td><b>${r.total}</b></td><td>${r.score}</td><td>${TIER[r.tier][0]}</td></tr>`).join('')
    printPremium(`<div class="title">${esc(subj.title)} · must-teach ranking</div><div class="sub">AISSEE Class VI · questions per chapter per year, 2018–2026 · the score counts recent years more (2026 = 2 × 2018)</div><table class="t"><thead>${head}</thead><tbody>${body}</tbody></table>`,
      { title: `${subj.title} chapter ranking`, institute: institute || undefined, docLabel: 'Sainik PYQ chapter ranking' })
  }
  const counts = { must: 0, important: 0, occasional: 0 }; ranked.forEach(r => counts[r.tier]++)
  return (
    <PremiumCard title="Chapter map" subtitle="How many questions each chapter had in each year, and which chapters to teach first. Click a number to open those questions."
      right={canPrint ? <button type="button" className="px-hbtn" onClick={print}>🖨 Print ranking</button> : null} bodyStyle={{ overflowX: 'auto' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        {data.subjects.map(s => <button key={s.id} type="button" style={pill(s.id === sid, PYQ_TONE[s.id])} onClick={() => setSid(s.id)}>{s.title}</button>)}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          {[['rank', 'Must-teach order'], ['no', 'Chapter order']].map(([k, l]) => <button key={k} type="button" style={{ ...pill(order === k), padding: '6px 12px', fontSize: 12.5 }} onClick={() => setOrder(k)}>{l}</button>)}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10, fontSize: 12.5, alignItems: 'center' }}>
        {Object.entries(TIER).map(([k, [l, c, bg]]) => <span key={k} style={{ padding: '3px 10px', borderRadius: 99, background: bg, color: c, fontWeight: 800 }}>{l}: {counts[k]}</span>)}
        <span style={{ color: PX.sub }}>Score = questions, with recent years counting more (2026 counts twice 2018).</span>
      </div>
      <table style={{ borderCollapse: 'separate', borderSpacing: 3, width: '100%', minWidth: isMobile ? 680 : 0, fontSize: 13 }}>
        <thead><tr style={{ color: PX.sub, fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '.05em' }}>
          <th style={{ textAlign: 'left', padding: 4 }}>#</th><th style={{ textAlign: 'left', padding: 4 }}>Chapter</th>
          {PYQ_YEARS.map(y => <th key={y} style={{ padding: 4 }}>{y}</th>)}<th style={{ padding: 4 }}>All</th><th style={{ padding: 4 }}>Score</th><th style={{ padding: 4 }}>Last</th><th style={{ padding: 4, textAlign: 'left' }}>Priority</th>
        </tr></thead>
        <tbody>{rows.map(r => {
          const [tl, tc, tb] = TIER[r.tier]
          return (
            <tr key={r.c.no}>
              <td style={{ padding: '4px 6px', fontWeight: 800, color: PX.sub }}>{order === 'rank' ? r.rank : r.c.no}</td>
              <td style={{ padding: '4px 6px', fontWeight: 700, color: PX.navy, minWidth: 180 }}><button type="button" style={{ ...linkBtn, color: PX.navy, textDecoration: 'none', textAlign: 'left' }} onClick={() => onOpen({ sid, ch: r.c.no })}>{r.c.title}</button></td>
              {PYQ_YEARS.map(y => (
                <td key={y} style={{ padding: 0, textAlign: 'center', background: heat(r.per[y]), borderRadius: 6, minWidth: 36 }}>
                  {r.per[y] ? <button type="button" onClick={() => onOpen({ sid, ch: r.c.no, year: y })} title={`${r.c.title} · ${y}: ${r.per[y]} question(s)`} style={{ border: 0, background: 'none', width: '100%', padding: '7px 0', fontWeight: 800, cursor: 'pointer', color: r.per[y] / max > .5 ? '#fff' : PX.ink, fontFamily: 'inherit' }}>{r.per[y]}</button> : <span style={{ color: '#c5cbd6' }}>·</span>}
                </td>))}
              <td style={{ textAlign: 'center', fontWeight: 800 }}>{r.total}</td>
              <td style={{ textAlign: 'center', color: PX.sub }}>{r.score}</td>
              <td style={{ textAlign: 'center', color: r.last >= 2025 ? PX.ok : PX.sub }}>{r.last || '–'}</td>
              <td><span style={{ padding: '2px 9px', borderRadius: 99, background: tb, color: tc, fontWeight: 800, fontSize: 11.5, whiteSpace: 'nowrap' }}>{tl}</span></td>
            </tr>)
        })}</tbody>
      </table>
    </PremiumCard>
  )
}

// ── Weak areas from Mock results + Syllabus plan (feature 14) ───────────────────────────────────────────────────
function WeakAreas({ data, syl, isMobile, onOpen, institute, canPrint }) {
  const [res, setRes] = useState(null)
  const [err, setErr] = useState('')
  const [cut, setCut] = useState(50)
  const [q, setQ] = useState('')
  const [batch, setBatch] = useState('')
  useEffect(() => { loadMockResults().then(r => setRes(r.rows || [])).catch(e => { setRes([]); setErr(e.message || String(e)) }) }, [])
  const batches = useMemo(() => [...new Set((res || []).map(r => r.batch).filter(Boolean))].sort(), [res])
  const rows = useMemo(() => (res || []).filter(r => !batch || r.batch === batch), [res, batch])
  const w = useMemo(() => (res ? weakAreas(data, rows, syl, cut) : null), [data, rows, syl, cut, res])
  if (!res) return <PremiumCard title="Weak areas"><div style={{ color: PX.sub }}>Loading Mock Test results…</div></PremiumCard>
  const needle = q.trim().toLowerCase()
  const list = w.students.filter(s => !needle || s.name.toLowerCase().includes(needle) || String(s.gcc).toLowerCase().includes(needle))
  const chip = c => (
    <button key={c.sid + c.no} type="button" onClick={() => onOpen({ sid: c.sid, ch: c.no })} title={c.general ? 'Mega Mock or no syllabus plan for that test: the subject’s must-teach chapter' : `From ${c.from.join(', ')} · lowest ${c.low}%`}
      style={{ padding: '3px 10px', borderRadius: 99, border: `1px ${c.general ? 'dashed' : 'solid'} ${PYQ_TONE[c.sid]}66`, background: c.general ? '#fff' : PYQ_TONE[c.sid] + '12', color: PYQ_TONE[c.sid], fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
      {c.title}{c.count > 1 ? ` ×${c.count}` : ''}
    </button>)
  const print = () => {
    const cls = w.classWide.slice(0, 15).map(c => `<tr><td class="l">${esc(c.title)}</td><td class="l">${esc(data.subjects.find(s => s.id === c.sid)?.title)}</td><td>${c.students}</td></tr>`).join('')
    const st = list.map(s => `<tr><td class="l"><b>${esc(s.name)}</b><br><small>${esc(s.gcc)} ${esc(s.batch)}</small></td><td class="l">${s.chapters.slice(0, 8).map(c => esc(c.title) + (c.general ? '*' : '')).join(', ')}</td></tr>`).join('')
    printPremium(`<div class="title">Weak areas → PYQ chapters to revise</div><div class="sub">From saved Pre / Mega Mock results below ${cut}% in a subject${batch ? ' · ' + esc(batch) : ''} · * = Mega Mock or no syllabus plan: the subject's must-teach chapter</div>
      <h3>Chapters most students need</h3><table class="t"><thead><tr><th class="l">Chapter</th><th class="l">Subject</th><th>Students</th></tr></thead><tbody>${cls}</tbody></table>
      <h3>Each student</h3><table class="t"><thead><tr><th class="l">Student</th><th class="l">Revise these PYQ chapters</th></tr></thead><tbody>${st}</tbody></table>`,
      { title: 'Weak areas', institute: institute || undefined, docLabel: 'Sainik PYQ weak-area report' })
  }
  return (
    <>
      <PremiumCard title="Weak areas → PYQs to revise" subtitle="From the saved Pre and Mega Mock results: where a student scored below the cut-off in a subject, the chapters of that test (from the Syllabus plan) are suggested for PYQ revision."
        right={canPrint ? <button type="button" className="px-hbtn" disabled={!list.length} onClick={print}>🖨 Print report</button> : null}>
        {err && <div style={{ color: PX.bad, marginBottom: 8 }}>Could not load the results: {err}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(140px,1fr) minmax(140px,1fr) minmax(200px,2fr)', gap: 8 }}>
          <select aria-label="Cut-off" style={field} value={cut} onChange={e => setCut(Number(e.target.value))}>{[40, 50, 60, 70].map(n => <option key={n} value={n}>Weak = below {n}%</option>)}</select>
          <select aria-label="Batch" style={field} value={batch} onChange={e => setBatch(e.target.value)}><option value="">All batches</option>{batches.map(b => <option key={b} value={b}>{b}</option>)}</select>
          <input type="search" aria-label="Find student" placeholder="Find student or GCC…" style={field} value={q} onChange={e => setQ(e.target.value)} />
        </div>
        <div style={{ fontSize: 12.5, color: PX.sub, marginTop: 8 }}>{rows.length} result row{rows.length === 1 ? '' : 's'} · {w.students.length} student{w.students.length === 1 ? '' : 's'} with weak areas. A dashed chip is a Mega Mock (whole syllabus) or a test without a syllabus plan: the subject’s must-teach chapter is shown instead.</div>
      </PremiumCard>
      {!res.length ? <PremiumCard><div style={{ color: PX.sub }}>No Mock Test results are saved yet. Enter them in Mock marks or the OMR tab.</div></PremiumCard> : <>
        <PremiumCard title="Chapters most students need" subtitle="Plan a revision class with these PYQ chapters first.">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {w.classWide.slice(0, 18).map(c => <span key={c.sid + c.no} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{chip({ ...c, from: [], count: 1 })}<b style={{ fontSize: 12, color: PX.sub }}>{c.students}</b></span>)}
            {!w.classWide.length && <span style={{ color: PX.ok }}>Nobody is below {cut}% in any subject. 🎉</span>}
          </div>
        </PremiumCard>
        <PremiumCard title="Each student" bodyStyle={{ padding: 0 }}>
          {list.slice(0, 200).map(s => (
            <div key={s.key} style={{ padding: '12px 16px', borderBottom: `1px solid ${PX.line}`, display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '220px 1fr', gap: 8 }}>
              <div><div style={{ fontWeight: 800, color: PX.navy }}>{s.name || s.gcc}</div><div style={{ fontSize: 12, color: PX.sub }}>{[s.gcc, s.batch, `${s.tests} result${s.tests === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>{Object.entries(s.subj).map(([k, p]) => <span key={k} style={{ fontSize: 11.5, fontWeight: 800, color: p < cut ? PX.bad : PX.ok }}>{({ maths: 'Maths', intelligence: 'Intelligence', language: 'English', gk: 'GK' })[k]} {p}%</span>)}</div></div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignContent: 'flex-start' }}>{s.chapters.slice(0, 12).map(chip)}</div>
            </div>))}
          {!list.length && <div style={{ padding: 20, color: PX.sub }}>No student matches.</div>}
        </PremiumCard>
      </>}
    </>
  )
}

// ── Error reports (feature 17) ─────────────────────────────────────────────────────────────────────────────────
function Reports({ data, reports, setReports, ctx, isAdmin, onOpen }) {
  const [status, setStatus] = useState('open')
  const [reply, setReply] = useState({})
  const byId = useMemo(() => Object.fromEntries(flatten(data).map(r => [r.id, r])), [data])
  const list = reports.filter(r => status === 'all' || r.status === status)
  const set = async (r, st) => {
    try { const row = await resolveReport(r.id, st, reply[r.id], ctx.who); setReports(l => l.map(x => (x.id === r.id ? row : x))); ctx.flash(st === 'open' ? '↩ Reopened' : '✅ Marked ' + st) } catch (e) { ctx.flash('❌ ' + e.message) }
  }
  const kind = k => REPORT_KINDS.find(x => x[0] === k)?.[1] || k
  return (
    <PremiumCard title="Error reports" subtitle={isAdmin ? 'Check each report against the paper, fix the booklet if needed, then mark it fixed or rejected.' : 'Reports sent by teachers. The admin marks them fixed or rejected.'} bodyStyle={{ padding: 0 }}>
      <div style={{ display: 'flex', gap: 8, padding: '12px 16px', borderBottom: `1px solid ${PX.line}`, flexWrap: 'wrap' }}>
        {[['open', 'Open'], ['fixed', 'Fixed'], ['rejected', 'Rejected'], ['all', 'All']].map(([k, l]) => <button key={k} type="button" style={{ ...pill(status === k), padding: '6px 12px', fontSize: 12.5 }} onClick={() => setStatus(k)}>{l} · {k === 'all' ? reports.length : reports.filter(r => r.status === k).length}</button>)}
      </div>
      {list.map(r => {
        const q = byId[r.qid]
        return (
          <div key={r.id} style={{ padding: '12px 16px', borderBottom: `1px solid ${PX.line}`, display: 'grid', gap: 6 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
              <b style={{ color: PX.bad }}>⚑ {kind(r.kind)}</b>
              <span style={{ color: PX.sub }}>AISSEE {r.qid.replace('-', ' · Q')}{q ? ` · ${q.subject} · ${q.chapter}` : ''}</span>
              <span style={{ marginLeft: 'auto', color: PX.faint, fontSize: 12 }}>{r.reported_by} · {new Date(r.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
            </div>
            {q && <div style={{ fontSize: 13.5, color: PX.ink2 }}>{q.q.t || '(picture question)'} <span style={{ color: PX.ok, fontWeight: 800 }}>· key {ansText(q.q.ans)}</span> <button type="button" style={linkBtn} onClick={() => onOpen({ sid: q.sid, ch: q.chNo, year: q.year })}>open</button></div>}
            <div style={{ fontSize: 14, padding: '6px 10px', background: '#fff8f7', borderRadius: 8 }}>{r.message}</div>
            {r.status !== 'open' && <div style={{ fontSize: 12.5, color: r.status === 'fixed' ? PX.ok : PX.sub }}>{r.status === 'fixed' ? '✓ Fixed' : '✕ Rejected'} by {r.resolved_by}{r.reply ? ` — ${r.reply}` : ''}</div>}
            {isAdmin && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {r.status === 'open' && <input style={{ ...field, flex: '1 1 220px', height: 34 }} placeholder="Reply (optional)" value={reply[r.id] || ''} onChange={e => setReply(x => ({ ...x, [r.id]: e.target.value }))} />}
                {r.status === 'open' ? <>
                  <button type="button" className="px-btn gold" onClick={() => set(r, 'fixed')}>✓ Fixed</button>
                  <button type="button" className="px-btn ghost" onClick={() => set(r, 'rejected')}>✕ Reject</button>
                </> : <button type="button" className="px-btn ghost" onClick={() => set(r, 'open')}>↩ Reopen</button>}
              </div>)}
          </div>)
      })}
      {!list.length && <div style={{ padding: 20, color: PX.sub }}>{status === 'open' ? 'No open reports. 🎉' : 'Nothing here.'}</div>}
    </PremiumCard>
  )
}

// ── The screen ──────────────────────────────────────────────────────────────────────────────────────────────────
export default function MissionSainikPyq({ isMobile, currentUser, isAdmin, institute, setMsg, syl, initial }) {
  const [data, setData] = useState(cachedPyq)
  const [err, setErr] = useState('')
  const [view, setView] = useState(initial?.view || 'browse')
  const [focus, setFocus] = useState({ ...(initial || {}), n: 0 })
  const [meta, setMeta] = useState({})
  const [reports, setReports] = useState([])
  const [store, setStore] = useState('loading')   // loading | ok | missing
  const [board, setBoard] = useState(null)

  useEffect(() => { if (!data) loadPyq().then(setData).catch(e => setErr('Could not load the PYQs: ' + e.message)) }, [data])
  useEffect(() => {
    let live = true
    Promise.all([loadMeta(), loadReports()]).then(([m, r]) => {
      if (!live) return
      setMeta(m.meta); setReports(r.rows); setStore(m.missing || r.missing ? 'missing' : 'ok')
      if (m.error || r.error) setMsg?.('❌ ' + (m.error || r.error))
    })
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const openReports = useMemo(() => { const m = {}; reports.forEach(r => { if (r.status === 'open') m[r.qid] = (m[r.qid] || 0) + 1 }); return m }, [reports])
  const ctx = {
    who: currentUser?.name || '', canNote: store === 'ok' && !!currentUser, openReports,
    flash: m => setMsg?.(m),
    onMeta: (id, row) => setMeta(x => { const y = { ...x }; if (!row.note && !row.difficulty) delete y[id]; else y[id] = row; return y }),
    onReport: row => setReports(l => [row, ...l]),
  }
  const open = f => { setFocus(x => ({ ...f, n: x.n + 1 })); setView('browse'); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }
  const onBoard = (rows, title) => { if (rows.length) setBoard({ rows, title }) }
  const closeBoard = useCallback(() => setBoard(null), [])

  if (err) return <PremiumCard title="Sainik PYQs"><div style={{ color: PX.bad }}>{err}</div></PremiumCard>
  if (!data) return <PremiumCard title="Sainik PYQs"><div style={{ color: PX.sub }}>Loading previous-year questions…</div></PremiumCard>
  const nOpen = reports.filter(r => r.status === 'open').length
  const tagged = Object.values(meta).filter(m => m.difficulty).length, noted = Object.values(meta).filter(m => m.note).length

  return (
    <>
      <PremiumCard title="Sainik PYQs · AISSEE Class VI 2018–2026" subtitle={`${data.total} previous-year questions · ${noted} teacher note${noted === 1 ? '' : 's'} · ${tagged} levelled · the questions are read only`}>
        <div className="px-tabs" role="tablist" aria-label="Sainik PYQs view" style={{ display: 'flex', gap: 4, flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', marginBottom: 0 }}>
          {VIEWS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} className={'px-tab' + (view === k ? ' on' : '')} onClick={() => setView(k)} style={{ whiteSpace: 'nowrap' }}>
              {l}{k === 'reports' && nOpen > 0 && <span style={{ marginLeft: 6, padding: '1px 7px', borderRadius: 99, background: PX.bad, color: '#fff', fontSize: 11 }}>{nOpen}</span>}
            </button>))}
        </div>
        {store === 'missing' && <div role="note" style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: PX.warnBg, color: PX.warn, fontSize: 12.5 }}>Teacher notes, levels and error reports need the migration <b>20261230_mission_sainik_pyq_notes.sql</b> — run it once in Supabase. Everything else works now.</div>}
      </PremiumCard>
      {view === 'browse' && <Browse key={focus.n} data={data} init={focus} meta={meta} ctx={ctx} isMobile={isMobile} onBoard={onBoard} />}
      {view === 'paper' && <PaperMaker data={data} meta={meta} ctx={ctx} isMobile={isMobile} onBoard={onBoard} institute={institute} canPrint={!!isAdmin} />}
      {view === 'year' && <YearPapers data={data} meta={meta} ctx={ctx} onBoard={onBoard} institute={institute} canPrint={!!isAdmin} />}
      {view === 'map' && <ChapterMap data={data} isMobile={isMobile} onOpen={open} institute={institute} canPrint={!!isAdmin} />}
      {view === 'weak' && <WeakAreas data={data} syl={syl} isMobile={isMobile} onOpen={open} institute={institute} canPrint={!!isAdmin} />}
      {view === 'reports' && <Reports data={data} reports={reports} setReports={setReports} ctx={ctx} isAdmin={isAdmin} onOpen={open} />}
      {board && <Board rows={board.rows} title={board.title} onClose={closeBoard} />}
    </>
  )
}
