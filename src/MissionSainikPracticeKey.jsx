// MissionSainikPracticeKey.jsx — Mission Sainik → Practice Maker → "Answer key": the answer key of every practice set, for ALL staff.
// Pick a set (PB-01 … PB-20) and a subject; each practice teacher's set is shown as a numbered key (1-B 2-D …), in the order
// the questions were added, with questions that still have no answer marked in red. Read only: answers are changed in the Practice Maker.
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { fetchAll } from './lib/missionSainikQuestions'
import { TESTS } from './missionSainikData'

const pb = n => 'PB-' + String(n).padStart(2, '0')
const COLS = 'id,test_no,section,uploaded_by,answer'
const field = { height: 40, padding: '0 12px', borderRadius: 10, border: `1px solid ${PX.line2}`, background: '#fff', fontSize: 14, fontFamily: 'inherit', color: PX.ink, minWidth: 0 }
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

// subjects: [{ key, label }]; optional: Set of subject keys whose answer key is optional (Panel → Practice panel → Answer key)
export default function MissionSainikPracticeKey({ subjects = [], optional = new Set(), syllabus = {}, institute, isMobile }) {
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [test, setTest] = useState(() => {
    const today = new Date().toLocaleDateString('en-CA')
    return TESTS.find(t => t.date && t.date >= today)?.no ?? TESTS[0]?.no ?? 1
  })
  const [subj, setSubj] = useState('')   // '' = every subject

  useEffect(() => {
    let live = true
    ;(async () => {
      let { data, error } = await fetchAll(() => supabase.from('mission_sainik_questions').select(COLS).eq('series', 'practice').is('deleted_at', null).order('id'))
      if (error && /deleted_at/.test(error.message || '')) ({ data, error } = await fetchAll(() => supabase.from('mission_sainik_questions').select(COLS).eq('series', 'practice').order('id')))
      if (!live) return
      if (error) setErr(error.message)
      setRows(data || [])
    })()
    return () => { live = false }
  }, [])

  const counts = useMemo(() => {   // questions per set, for the set chips
    const m = {}
    ;(rows || []).forEach(r => { m[r.test_no] = (m[r.test_no] || 0) + 1 })
    return m
  }, [rows])

  // [{ sub, sets: [{ by, keys: ['B','D',''…] }] }] for the chosen practice set
  const blocks = useMemo(() => subjects.filter(s => !subj || s.key === subj).map(sub => {
    const mine = (rows || []).filter(r => r.test_no === test && r.section === sub.label).sort((a, b) => a.id - b.id)
    const by = [...new Set(mine.map(r => r.uploaded_by || '—'))]
    return { sub, sets: by.map(name => ({ by: name, keys: mine.filter(r => (r.uploaded_by || '—') === name).map(r => String(r.answer || '').toUpperCase().trim()) })) }
  }), [rows, test, subj, subjects])

  const missing = blocks.reduce((n, b) => n + b.sets.reduce((m, s) => m + s.keys.filter(k => !'ABCD'.includes(k) || !k).length, 0), 0)

  const print = () => {
    const w = window.open('', '_blank'); if (!w) return
    const body = blocks.filter(b => b.sets.length).map(b => b.sets.map(s => `
      <h2>${esc(b.sub.label)} <small>· set by ${esc(s.by)} · ${s.keys.length} questions</small></h2>
      <table>${Array.from({ length: Math.ceil(s.keys.length / 10) }, (_, r) => `<tr>${s.keys.slice(r * 10, r * 10 + 10).map((k, i) => `<td><b>${r * 10 + i + 1}.</b> ${k || '<span class="no">–</span>'}</td>`).join('')}</tr>`).join('')}</table>`).join('')).join('')
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Answer key ${pb(test)}</title><style>
      body{font-family:Georgia,serif;margin:14mm;color:#111}h1{font-size:18pt;margin:0;color:#0B1E3D}.sub{font-size:11pt;color:#555;margin:2px 0 12px}
      h2{font-size:12.5pt;margin:14px 0 6px;color:#0B1E3D}h2 small{font-weight:400;color:#555;font-size:10.5pt}
      table{border-collapse:collapse;width:100%}td{border:1px solid #bbb;padding:4px 6px;font-size:12pt;width:10%}.no{color:#b91c1c}
    </style></head><body><h1>${esc(institute?.name || 'Guidance Navodaya & Sainik Institute')}</h1>
    <div class="sub">Mission Sainik 2027 · Practice Set ${pb(test)} · Answer key</div>${body || '<p>No questions in this set yet.</p>'}
    <script>window.onload=()=>window.print()</script></body></html>`)
    w.document.close()
  }

  if (err) return <PremiumCard title="Answer key"><div style={{ color: PX.bad }}>Could not load the practice questions: {err}</div></PremiumCard>
  if (!rows) return <PremiumCard title="Answer key"><div style={{ color: PX.sub }}>Loading the answer keys…</div></PremiumCard>

  return (
    <>
      <PremiumCard title="Answer key · Practice sets" subtitle="The answer key of every practice set, for all staff. Read only — answers are changed in the Practice Maker."
        right={<button type="button" className="px-hbtn" onClick={print}>🖨️ Print</button>}>
        <div style={{ display: 'flex', gap: 6, flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : 'visible', marginBottom: 10 }}>
          {TESTS.map(t => (
            <button key={t.no} type="button" onClick={() => setTest(t.no)} aria-pressed={test === t.no}
              style={{ flex: 'none', padding: '6px 10px', borderRadius: 99, border: `1px solid ${test === t.no ? PX.navy : PX.line2}`, background: test === t.no ? PX.navy : '#fff', color: test === t.no ? '#fff' : PX.ink, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>
              {pb(t.no)}{counts[t.no] ? <span style={{ opacity: 0.7, fontWeight: 600 }}> · {counts[t.no]}</span> : ''}
            </button>))}
        </div>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5 }}>Subject
          <select style={field} value={subj} onChange={e => setSubj(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
        {missing > 0 && <div role="status" style={{ marginTop: 10, padding: '8px 12px', borderRadius: 10, background: '#fdecea', color: PX.bad, fontSize: 13, fontWeight: 700 }}>{missing} question{missing === 1 ? ' has' : 's have'} no answer yet (shown as –).</div>}
      </PremiumCard>
      {blocks.map(({ sub, sets }) => (
        <PremiumCard key={sub.key} title={sub.label} subtitle={[syllabus[test + '|' + sub.label] && `Chapter: ${syllabus[test + '|' + sub.label]}`, optional.has(sub.key) && 'Answer key optional for this subject'].filter(Boolean).join(' · ') || undefined}>
          {!sets.length && <div style={{ color: PX.sub, fontSize: 13.5 }}>No questions in {pb(test)} yet.</div>}
          {sets.map(s => (
            <div key={s.by} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: PX.navy, marginBottom: 6 }}>Set by {s.by} <span style={{ fontWeight: 600, color: PX.sub }}>· {s.keys.length} questions</span></div>
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 5 : 10}, minmax(0,1fr))`, gap: 4 }}>
                {s.keys.map((k, i) => {
                  const bad = !k || !'ABCD'.includes(k)
                  return <div key={i} style={{ padding: '5px 4px', borderRadius: 8, textAlign: 'center', fontSize: 13.5, background: bad ? '#fdecea' : '#f4f6fb', color: bad ? PX.bad : PX.ink, fontVariantNumeric: 'tabular-nums' }}><b style={{ color: PX.sub, fontWeight: 600 }}>{i + 1}.</b> <b>{bad ? '–' : k}</b></div>
                })}
              </div>
            </div>))}
        </PremiumCard>))}
    </>
  )
}
