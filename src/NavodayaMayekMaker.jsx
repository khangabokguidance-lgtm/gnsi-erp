// NavodayaMayekMaker.jsx — Navodaya (JNVST) question maker in Meetei Mayek, for admins and assigned Computer Staffs.
// Teachers type (BMEI04 keyboard) or paste Mayek questions section by section, check them against the 80-question pattern, then print the
// paper (sets A–C, answer key, OMR-ready numbering) with the same Mayek print page the Document Translator uses.
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { PX } from './premiumUI'
import { isAdminRole } from './roles'
import { getInstitute } from './systemSettings'
import { LOGO_BASE64 } from './logo'
import { NotoSansMeeteiMayek } from './NotoSansMeeteiMayek-normal.js'
import { paperHtml } from './mayekPaperHtml'
import { makeSet, SET_NAMES } from './mayekPaper'
import { BmeiKeyboardToggle, BmeiKeyPad } from './BmeiKeyboard'
import { useBmeiKeyboard } from './useBmeiKeyboard'
import BmeiDetectBar from './BmeiDetectBar'
import { SECTIONS, LETTERS, MAKER_STAFF_KEY, canUseMayekMaker, checkQuestion, emptyQuestion, parsePasted, parseStaff, serializeStaff, progress, toModel } from './lib/navodayaMayek'

const FONT = 'Noto Sans Meetei Mayek'
const CSS = `@font-face{font-family:'${FONT}';src:url(data:font/ttf;base64,${NotoSansMeeteiMayek}) format('truetype')}
.nmm{font-family:${PX.sans};color:${PX.ink}}.nmm .mm{font-family:Calibri,'Carlito','Segoe UI','${FONT}',sans-serif;font-size:16px}
.nmm .card{background:#fff;border:1px solid ${PX.line};border-radius:14px;padding:14px;margin:0 0 12px}
.nmm label{display:block;font-size:12px;font-weight:700;color:${PX.sub};margin:0 0 3px}
.nmm input,.nmm textarea,.nmm select{width:100%;box-sizing:border-box;border:1px solid ${PX.line2};border-radius:9px;padding:8px 10px;font:inherit;background:#fff}
.nmm textarea{resize:vertical}.nmm button{font:inherit;cursor:pointer}
.nmm .btn{border:0;border-radius:10px;padding:8px 14px;font-weight:800;background:${PX.navy};color:#fff}.nmm .btn.ghost{background:#fff;color:${PX.navy};border:1px solid ${PX.line2}}.nmm .btn.gold{background:${PX.gold}}.nmm .btn.bad{background:#fff;color:${PX.bad};border:1px solid #f3c4bf}
.nmm .btn:disabled{opacity:.5;cursor:default}.nmm .chip{display:inline-flex;gap:6px;align-items:center;border-radius:99px;padding:5px 12px;font-weight:800;font-size:13px;border:1px solid ${PX.line2};background:#fff;color:${PX.navy}}
.nmm .chip.on{background:${PX.navy};color:#fff;border-color:${PX.navy}}.nmm .grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media(max-width:640px){.nmm .grid2{grid-template-columns:1fr}}
.nmm .row{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px solid ${PX.line}}.nmm .row:first-child{border-top:0}.nmm .no{min-width:30px;font-weight:800;color:${PX.navy}}
.nmm .ok{color:${PX.ok}}.nmm .warn{color:${PX.warn}}.nmm .err{color:${PX.bad}}`

const DEFAULT_PAPER = { title: 'Navodaya Model Paper (Meetei Mayek)', titleMayek: '', klass: 'Class VI', subject: '', date: '', time: '2 hours', marks: '100' }
const LOGO_SRC = `data:image/jpeg;base64,${LOGO_BASE64}`
const today = () => new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

export default function NavodayaMayekMaker({ currentUser }) {
  const me = currentUser?.name || currentUser?.username || ''
  const [assigned, setAssigned] = useState(null)     // the names the admin ticked ("|" separated); null while loading
  const [staff, setStaff] = useState([])
  const [projects, setProjects] = useState([])
  const [pid, setPid] = useState(null)               // the open project's id
  const [newName, setNewName] = useState('')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [setup, setSetup] = useState(false)
  const [msg, setMsg] = useState('')
  const [sec, setSec] = useState(SECTIONS[0].key)
  const [form, setForm] = useState(null)       // the question being added or edited
  const [paste, setPaste] = useState('')
  const [showPaste, setShowPaste] = useState(false)
  const [paper, setPaper] = useState(DEFAULT_PAPER)
  const [setN, setSetN] = useState(0)
  const [keyEnd, setKeyEnd] = useState(true)
  const { areaRef, kb } = useBmeiKeyboard()
  const isAdmin = isAdminRole(currentUser?.role)
  const allowed = canUseMayekMaker(currentUser, assigned || '', me)
  const project = projects.find(x => x.id === pid) || null
  const flash = t => { setMsg(t); setTimeout(() => setMsg(m => (m === t ? '' : m)), 4000) }

  const isMissing = e => /relation|does not exist|42P01/i.test((e?.message || '') + (e?.code || ''))
  const loadAccess = async () => {
    const [a, st] = await Promise.all([
      supabase.from('mission_sainik_settings').select('value').eq('key', MAKER_STAFF_KEY).maybeSingle(),
      supabase.from('staff_profiles').select('name').order('name'),
    ])
    setAssigned(a.data?.value || ''); setStaff((st.data || []).map(x => x.name).filter(Boolean))
  }
  const loadProjects = async () => {
    const { data, error } = await supabase.from('navodaya_mayek_projects').select('*').order('updated_at', { ascending: false })
    if (error) { if (isMissing(error)) setSetup(true); else flash('❌ ' + error.message); return }
    setSetup(false); setProjects(data || [])
  }
  const load = async () => {
    if (pid == null) { setRows([]); setLoading(false); return }
    setLoading(true)
    const { data, error } = await supabase.from('navodaya_mayek_questions').select('*').eq('project_id', pid).order('section').order('position').order('id')
    if (error) { if (isMissing(error)) setSetup(true); else flash('❌ ' + error.message) } else setRows(data || [])
    setLoading(false)
  }
  useEffect(() => { loadAccess(); loadProjects() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (allowed) load() }, [allowed, pid]) // eslint-disable-line react-hooks/exhaustive-deps

  const openProject = x => { setPid(x.id); setForm(null); setShowPaste(false); setPaper({ ...DEFAULT_PAPER, ...(x.paper || {}) }) }
  const createProject = async () => {
    const name = newName.trim(); if (!name) return flash('❌ Give the project a name')
    const { data, error } = await supabase.from('navodaya_mayek_projects').insert({ name, paper: DEFAULT_PAPER, created_by: me }).select().single()
    if (error) return flash('❌ ' + (isMissing(error) ? 'Run the 20270122 migration first' : error.message))
    setNewName(''); await loadProjects(); openProject(data)
  }
  const saveProject = async (extra = {}) => {
    const { error } = await supabase.from('navodaya_mayek_projects').update({ paper, updated_at: new Date().toISOString(), ...extra }).eq('id', pid)
    if (error) return flash('❌ ' + error.message)
    flash('✅ Project saved'); loadProjects()
  }
  const renameProject = async () => { const n = window.prompt('Project name', project.name); if (n && n.trim()) saveProject({ name: n.trim() }) }
  const deleteProject = async x => {
    if (!window.confirm(`Delete the project “${x.name}” and all its questions? This cannot be undone.`)) return
    const { error } = await supabase.from('navodaya_mayek_projects').delete().eq('id', x.id)
    if (error) return flash('❌ ' + error.message)
    if (pid === x.id) setPid(null); loadProjects()
  }
  const toggleStaff = async (n, on) => {
    const next = serializeStaff(on ? [...parseStaff(assigned), n] : parseStaff(assigned).filter(x => x !== n))
    const { error } = next
      ? await supabase.from('mission_sainik_settings').upsert({ key: MAKER_STAFF_KEY, value: next, updated_by: me, updated_at: new Date().toISOString() }, { onConflict: 'key' })
      : await supabase.from('mission_sainik_settings').delete().eq('key', MAKER_STAFF_KEY)
    if (error) return flash('❌ ' + error.message + ' (admins only)')
    setAssigned(next)
  }

  const prog = useMemo(() => progress(rows), [rows])
  const list = useMemo(() => rows.filter(r => r.section === sec), [rows, sec])
  const model = useMemo(() => toModel(rows), [rows])
  const problems = form ? checkQuestion(form) : []

  const save = async () => {
    if (problems.length) return flash('❌ ' + problems.join(', '))
    const body = { section: form.section, question: form.question.trim(), option_a: form.option_a.trim(), option_b: form.option_b.trim(), option_c: form.option_c.trim(), option_d: form.option_d.trim(), answer: form.answer.toUpperCase(), note: form.note || null }
    const q = form.id
      ? supabase.from('navodaya_mayek_questions').update(body).eq('id', form.id)
      : supabase.from('navodaya_mayek_questions').insert({ ...body, project_id: pid, position: rows.filter(r => r.section === form.section).length + 1, created_by: me })
    const { error } = await q
    if (error) return flash('❌ ' + error.message)
    flash(form.id ? '✅ Question updated' : '✅ Question added'); setForm(form.id ? null : emptyQuestion(form.section)); load()
  }
  const del = async r => {
    if (!window.confirm('Delete this question?')) return
    const { error } = await supabase.from('navodaya_mayek_questions').delete().eq('id', r.id)
    if (error) return flash('❌ ' + error.message)
    flash('Deleted'); load()
  }
  const parsed = useMemo(() => (showPaste ? parsePasted(paste) : { good: [], bad: [] }), [paste, showPaste])
  const savePasted = async () => {
    if (!parsed.good.length) return flash('❌ Nothing to add')
    const base = rows.filter(r => r.section === sec).length
    const { error } = await supabase.from('navodaya_mayek_questions').insert(parsed.good.map((g, i) => ({ ...g, note: null, section: sec, project_id: pid, position: base + i + 1, created_by: me })))
    if (error) return flash('❌ ' + error.message)
    flash(`✅ ${parsed.good.length} question${parsed.good.length === 1 ? '' : 's'} added`); setPaste(''); setShowPaste(false); load()
  }

  const inst = useMemo(() => { const i = getInstitute(); return { name: i.name, short: i.short || 'GNSI', tagline: '', address: i.address, phone: i.phone, email: i.email, website: i.website } }, [])
  const html = (n, extra = {}) => paperHtml(n ? makeSet(model, n, { options: true, seed: 1 }) : model, { lang: 'mayek', columns: 1, institute: inst, paper: { ...paper, date: paper.date || today() }, instructions: [], logoSrc: LOGO_SRC, showLogo: true, setName: n ? SET_NAMES[n] : '', withKey: keyEnd, ...extra })
  const total = rows.length, wanted = SECTIONS.reduce((s, x) => s + x.q, 0)
  const print = () => {
    if (!total) return flash('❌ Add some questions first')
    const f = Object.assign(document.createElement('iframe'), { title: 'Print', srcdoc: html(setN, { print: true }) })
    Object.assign(f.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' })
    document.body.appendChild(f); setTimeout(() => f.remove(), 120000)
    flash('In the print window choose “Save as PDF”')
  }

  if (assigned === null) return <div className="nmm" style={{ padding: 24 }}>Loading…</div>
  if (!allowed) return <div className="nmm" style={{ padding: 24 }}>🔒 This page is for admins, Computer Staffs and the teachers an admin has allowed. Ask an admin to tick your name.</div>
  const Q = ({ f }) => (
    <div>
      <div className="grid2">
        <div><label>Section</label><select value={f.section} onChange={e => setForm({ ...f, section: e.target.value })}>{SECTIONS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select></div>
        <div><label>Right answer</label><select value={f.answer} onChange={e => setForm({ ...f, answer: e.target.value })}>{LETTERS.map(l => <option key={l}>{l}</option>)}</select></div>
      </div>
      <label style={{ marginTop: 8 }}>Question</label>
      <textarea data-bmei className="mm" rows={3} value={f.question} onChange={e => setForm({ ...f, question: e.target.value })} />
      <BmeiDetectBar text={f.question} onConvert={v => setForm({ ...f, question: v })} />
      <div className="grid2" style={{ marginTop: 8 }}>
        {LETTERS.map(L => <div key={L}><label>Option {L}{f.answer === L ? ' ✓' : ''}</label><input data-bmei className="mm" value={f['option_' + L.toLowerCase()]} onChange={e => setForm({ ...f, ['option_' + L.toLowerCase()]: e.target.value })} /></div>)}
      </div>
      <label style={{ marginTop: 8 }}>Note (not printed)</label>
      <input value={f.note || ''} onChange={e => setForm({ ...f, note: e.target.value })} />
      {problems.length > 0 && <div className="warn" style={{ marginTop: 6, fontSize: 13 }}>To do: {problems.join(', ')}</div>}
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button className="btn gold" onClick={save} disabled={!!problems.length}>{f.id ? 'Save changes' : 'Add question'}</button>
        <button className="btn ghost" onClick={() => setForm(null)}>Close</button>
      </div>
    </div>
  )

  if (pid == null) return (
    <div className="nmm" style={{ padding: 16, maxWidth: 1000, margin: '0 auto' }}>
      <style>{CSS}</style>
      <h2 style={{ margin: '0 0 4px', color: PX.navy }}>🪷 Navodaya Mayek Question Maker</h2>
      <div style={{ color: PX.sub, fontSize: 13, marginBottom: 12 }}>Each project is one question paper in Meetei Mayek. Open a project to type its questions with the BMEI04 keyboard.</div>
      {msg && <div role="status" className="card" style={{ background: msg.startsWith('❌') ? PX.badBg : PX.okBg }}>{msg}</div>}
      {setup && <div className="card" style={{ background: PX.warnBg }}>One step to switch this on: run <b>20270121_navodaya_mayek_questions.sql</b> and then <b>20270122_navodaya_mayek_projects.sql</b> (in supabase/migrations) once in the Supabase SQL Editor.</div>}
      <div className="card">
        <label>New project</label>
        <div style={{ display: 'flex', gap: 8 }}><input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Navodaya Mock Test 1" onKeyDown={e => e.key === 'Enter' && createProject()} /><button className="btn gold" onClick={createProject}>＋ Create</button></div>
      </div>
      <div className="card">
        {!projects.length ? <div style={{ color: PX.sub }}>No projects yet.</div> : projects.map(x => (
          <div className="row" key={x.id} style={{ alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 0 }}><b>{x.name}</b><div style={{ fontSize: 12, color: PX.sub }}>{x.created_by ? `by ${x.created_by} · ` : ''}updated {new Date(x.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div></div>
            <button className="btn" onClick={() => openProject(x)}>Open</button>
            {isAdmin && <button className="btn bad" onClick={() => deleteProject(x)}>✕</button>}
          </div>
        ))}
      </div>
      {isAdmin && (
        <div className="card">
          <b style={{ color: PX.navy }}>Who can use this page</b>
          <div style={{ fontSize: 12, color: PX.sub, margin: '2px 0 8px' }}>Admins and the role Computer Staffs always can. Tick teachers to give them access too.</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {[...new Set([...staff, ...parseStaff(assigned)])].sort((a, b) => a.localeCompare(b)).map(n => {
              const on = parseStaff(assigned).includes(n)
              return <label key={n} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, padding: '5px 10px', borderRadius: 99, border: `1px solid ${on ? '#9cc9a8' : PX.line}`, background: on ? PX.okBg : '#fff', width: 'auto' }}><input type="checkbox" style={{ width: 'auto' }} checked={on} onChange={e => toggleStaff(n, e.target.checked)} />{n}</label>
            })}
          </div>
        </div>
      )}
    </div>
  )

  return (
    <div className="nmm" style={{ padding: 16, maxWidth: 1000, margin: '0 auto' }} ref={areaRef}>
      <style>{CSS}</style>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
        <button className="btn ghost" onClick={() => setPid(null)}>← Projects</button>
        <h2 style={{ margin: 0, color: PX.navy, flex: 1 }}>🪷 {project?.name}</h2>
        <button className="btn ghost" onClick={renameProject}>Rename</button>
        <button className="btn gold" onClick={() => saveProject()}>💾 Save project</button>
      </div>
      <div style={{ color: PX.sub, fontSize: 13, marginBottom: 12 }}>Questions in Meetei Mayek for Navodaya (Class VI entrance) students · {total} of {wanted} questions</div>
      {msg && <div role="status" className="card" style={{ background: msg.startsWith('❌') ? PX.badBg : PX.okBg }}>{msg}</div>}
      {setup && <div className="card" style={{ background: PX.warnBg }}>One step to switch this on: run <b>supabase/migrations/20270121_navodaya_mayek_questions.sql</b> once in the Supabase SQL Editor.</div>}
      <div className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {prog.map(p => <button key={p.key} className={'chip' + (sec === p.key ? ' on' : '')} onClick={() => setSec(p.key)}>{p.label} <span className={p.have === p.q ? 'ok' : p.have > p.q ? 'err' : ''} style={sec === p.key ? { color: '#fff' } : undefined}>{p.have}/{p.q}</span></button>)}
        <span style={{ flex: 1 }} />
        <BmeiKeyboardToggle kb={kb} />
      </div>
      <BmeiKeyPad kb={kb} />
      <div className="card">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <button className="btn gold" onClick={() => setForm(emptyQuestion(sec))}>＋ Add a question</button>
          <button className="btn ghost" onClick={() => setShowPaste(v => !v)}>📋 Paste many</button>
        </div>
        {form && <div className="card" style={{ background: PX.tint }}>{Q({ f: form })}</div>}
        {showPaste && (
          <div className="card" style={{ background: PX.tint }}>
            <label>Paste questions for {SECTIONS.find(s => s.key === sec).label} — one question per block, a blank line between, then “Ans: B”</label>
            <textarea data-bmei className="mm" rows={8} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'1. Question\nA) …\nB) …\nC) …\nD) …\nAns: B'} />
            <BmeiDetectBar text={paste} onConvert={setPaste} />
            <div style={{ fontSize: 13, margin: '6px 0' }}><b className="ok">{parsed.good.length} ready</b>{parsed.bad.length > 0 && <> · <b className="err">{parsed.bad.length} to fix</b>: {parsed.bad.map(b => `#${b.block} (${b.problems.join(', ')})`).join('; ')}</>}</div>
            <button className="btn gold" onClick={savePasted} disabled={!parsed.good.length}>Add {parsed.good.length} question{parsed.good.length === 1 ? '' : 's'}</button>
          </div>
        )}
        {loading ? <div>Loading…</div> : !list.length ? <div style={{ color: PX.sub }}>No questions in this section yet.</div> : list.map((r, i) => {
          const bad = checkQuestion(r)
          return (
            <div className="row" key={r.id}>
              <span className="no">{i + 1}.</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="mm">{r.question}</div>
                <div className="mm" style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '2px 12px', fontSize: 14, marginTop: 3 }}>
                  {LETTERS.map(L => <span key={L} style={r.answer === L ? { fontWeight: 800, color: PX.ok } : undefined}>({L}) {r['option_' + L.toLowerCase()]}{r.answer === L ? ' ✓' : ''}</span>)}
                </div>
                {bad.length > 0 && <div className="warn" style={{ fontSize: 12 }}>{bad.join(', ')}</div>}
              </div>
              <button className="btn ghost" onClick={() => setForm({ ...r })}>Edit</button>
              <button className="btn bad" onClick={() => del(r)}>✕</button>
            </div>
          )
        })}
      </div>
      <div className="card">
        <b style={{ color: PX.navy }}>Print the paper</b>
        <div className="grid2" style={{ marginTop: 8 }}>
          <div><label>Paper title</label><input value={paper.title} onChange={e => setPaper({ ...paper, title: e.target.value })} /></div>
          <div><label>Mayek title (optional)</label><input data-bmei className="mm" value={paper.titleMayek || ''} onChange={e => setPaper({ ...paper, titleMayek: e.target.value })} /></div>
          <div><label>Class</label><input value={paper.klass} onChange={e => setPaper({ ...paper, klass: e.target.value })} /></div>
          <div><label>Date</label><input value={paper.date} onChange={e => setPaper({ ...paper, date: e.target.value })} /></div>
          <div><label>Time</label><input value={paper.time} onChange={e => setPaper({ ...paper, time: e.target.value })} /></div>
          <div><label>Full marks</label><input value={paper.marks} onChange={e => setPaper({ ...paper, marks: e.target.value })} /></div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
          <span style={{ fontWeight: 700, fontSize: 13 }}>Set</span>
          {[0, 1, 2].map(n => <button key={n} className={'chip' + (setN === n ? ' on' : '')} onClick={() => setSetN(n)}>{SET_NAMES[n]}</button>)}
          <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', margin: 0 }}><input type="checkbox" style={{ width: 'auto' }} checked={keyEnd} onChange={e => setKeyEnd(e.target.checked)} />Answer key at the end</label>
          <span style={{ flex: 1 }} />
          <button className="btn gold" onClick={print} disabled={!total}>🖨 Print / Save as PDF</button>
        </div>
        {total > 0 && total !== wanted && <div className="warn" style={{ fontSize: 13, marginTop: 8 }}>The Navodaya pattern has {wanted} questions; this paper has {total}.</div>}
      </div>
    </div>
  )
}
