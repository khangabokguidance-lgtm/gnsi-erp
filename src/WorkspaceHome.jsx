// WorkspaceHome.jsx — the file area: folders and documents, all kept in the database.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PX } from './premiumUI'
import { TEMPLATES } from './lib/workspaceTemplates'
import { BMEI04_BASE64 } from './bmei04_font_base64'
import { NotoSansMeeteiMayek } from './NotoSansMeeteiMayek-normal.js'
import { logAudit } from './workspaceGuard'
import { breadcrumbs, childFolders, cleanTitle, descendantIds, filterDocs } from './lib/workspaceDocs'

const S = {
  card: { background: '#fff', border: `1px solid ${PX.line}`, borderRadius: 14, padding: 14, marginBottom: 12 },
  btn: { border: 0, borderRadius: 10, padding: '8px 14px', fontWeight: 800, background: PX.navy, color: '#fff', cursor: 'pointer', font: 'inherit' },
  ghost: { border: `1px solid ${PX.line2}`, borderRadius: 10, padding: '7px 12px', fontWeight: 700, background: '#fff', color: PX.navy, cursor: 'pointer', font: 'inherit' },
  row: { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 6px', borderTop: `1px solid ${PX.line}` },
}
const when = t => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

// A miniature of the first page: plain-text blocks drawn small (never raw HTML).
function Thumb({ thumb }) {
  const b = thumb?.b
  return (
    <div className="th">
      {b?.length ? b.map((x, i) => x.k === 'pb' ? <hr key={i} /> : (
        <div key={i} className={'tb ' + x.k + (x.m ? ' bm' : '')} style={{ textAlign: x.a || undefined, fontSize: x.k === 'h' ? (x.l === 1 ? 10 : 8.5) : undefined }}>
          {x.k === 'li' ? '• ' : ''}{x.s}
        </div>
      )) : <div className="thx"><span /><span /><span /><span /></div>}
      <div className="fade" />
    </div>
  )
}

export default function WorkspaceHome({ me, isAdmin, onOpen, rev = 0 }) {
  const [folders, setFolders] = useState([])
  const [docs, setDocs] = useState([])
  const [cwd, setCwd] = useState(null)
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(true)
  const [binned, setBinned] = useState([])     // recycle bin (admins only see these)
  const [panel, setPanel] = useState('')         // '' | 'bin' | 'log'
  const [log, setLog] = useState([])

  const load = useCallback(async () => {
    const cols = 'id,folder_id,title,kind,template,thumb,updated_by,updated_at,created_by,body_text'
    const [f, d0] = await Promise.all([
      supabase.from('workspace_folders').select('*').order('name'),
      supabase.from('workspace_docs').select(cols + ',deleted_at,deleted_by,locked').order('updated_at', { ascending: false }).limit(2000),
    ])
    let d = d0   // before migration 20270128 the extra columns do not exist: read without them
    if (d.error && /deleted_at|locked/.test(d.error.message)) d = await supabase.from('workspace_docs').select(cols).order('updated_at', { ascending: false }).limit(2000)
    if (f.error || d.error) setMsg((f.error || d.error).message + ' — the Workspace tables may not be set up yet (run migration 20270123_workspace.sql).')
    else setMsg('')
    const all = d.data || []
    setFolders(f.data || []); setDocs(all.filter(x => !x.deleted_at)); setBinned(all.filter(x => x.deleted_at)); setBusy(false)
  }, [])
  useEffect(() => { load() }, [load, rev])

  const crumbs = useMemo(() => breadcrumbs(folders, cwd), [folders, cwd])
  const subs = childFolders(folders, cwd)
  const here = useMemo(() => {
    const base = q.trim() ? docs : docs.filter(d => (d.folder_id || null) === (cwd || null))
    return filterDocs(base, q)
  }, [docs, cwd, q])

  const newDoc = async () => {
    const { data, error } = await supabase.from('workspace_docs').insert({ folder_id: cwd, title: 'Untitled document', created_by: me, updated_by: me }).select('*').single()
    if (error) return setMsg(error.message)
    onOpen(data)
  }
  const [tplOpen, setTplOpen] = useState(false)
  const newFromTemplate = async t => {
    setTplOpen(false)
    const { data, error } = await supabase.from('workspace_docs').insert({ folder_id: cwd, title: t.title, template: t.id, created_by: me, updated_by: me }).select('*').single()
    if (error) return setMsg(error.message + (/template/.test(error.message) ? ' — run migration 20270124_workspace_template.sql.' : ''))
    onOpen(data)
  }
  const upload = async files => {
    const list = [...files].filter(f => /\.docx$/i.test(f.name)).slice(0, 5)
    if (!list.length) { setMsg('Choose Word files (.docx).'); return }
    if (files.length > 5) setMsg('Only the first 5 files were opened; upload the rest again.')
    for (const f of list) {
      const { data, error } = await supabase.from('workspace_docs').insert({ folder_id: cwd, title: cleanTitle(f.name.replace(/\.docx$/i, '')), created_by: me, updated_by: me }).select('*').single()
      if (error) { setMsg(error.message); return }
      onOpen(data, { importFile: f })
    }
  }
  const newFolder = async () => {
    const name = window.prompt('Folder name'); if (!name?.trim()) return
    const { error } = await supabase.from('workspace_folders').insert({ parent_id: cwd, name: name.trim().slice(0, 80), created_by: me })
    if (error) setMsg(error.message); else load()
  }
  const renameDoc = async d => {
    const t = window.prompt('Rename document', d.title); if (t == null) return
    const { error } = await supabase.from('workspace_docs').update({ title: cleanTitle(t) }).eq('id', d.id)
    if (error) setMsg(error.message); else load()
  }
  const renameFolder = async f => {
    const t = window.prompt('Rename folder', f.name); if (!t?.trim()) return
    const { error } = await supabase.from('workspace_folders').update({ name: t.trim().slice(0, 80) }).eq('id', f.id)
    if (error) setMsg(error.message); else load()
  }
  const moveDoc = async d => {
    const list = [{ id: null, name: 'Top level' }, ...folders.map(f => ({ id: f.id, name: breadcrumbs(folders, f.id).map(c => c.name).join(' / ') }))]
    const pick = window.prompt('Move to which folder? Type its number:\n' + list.map((x, i) => `${i}. ${x.name}`).join('\n'))
    if (pick == null) return
    const t = list[+pick]; if (!t) return
    const { error } = await supabase.from('workspace_docs').update({ folder_id: t.id }).eq('id', d.id)
    if (error) setMsg(error.message); else load()
  }
  const delDoc = async d => {
    if (!window.confirm(`Move "${d.title}" to the recycle bin? You can restore it from there.`)) return
    const { error } = await supabase.from('workspace_docs').update({ deleted_at: new Date().toISOString(), deleted_by: me, updated_by: me }).eq('id', d.id)
    if (error) setMsg(/deleted_at|column/.test(error.message) ? 'Run migration 20270128_workspace_hardening.sql in Supabase to use the recycle bin.' : error.message); else load()
  }
  const restoreDoc = async d => {
    const { error } = await supabase.from('workspace_docs').update({ deleted_at: null, deleted_by: null, updated_by: me }).eq('id', d.id)
    if (error) setMsg(error.message); else load()
  }
  const purgeDoc = async d => {
    if (!window.confirm(`Delete "${d.title}" forever, with all its versions? This cannot be undone.`)) return
    const { error } = await supabase.from('workspace_docs').delete().eq('id', d.id)
    if (error) setMsg(error.message); else load()
  }
  const dupDoc = async d => {
    setMsg('Copying…')
    const { data: nd, error } = await supabase.from('workspace_docs').insert({ folder_id: d.folder_id, title: cleanTitle('Copy of ' + d.title), body_text: d.body_text || '', thumb: d.thumb || null, created_by: me, updated_by: me }).select('*').single()
    if (error) return setMsg(error.message)
    const { data: rows, error: e2 } = await supabase.from('workspace_doc_updates').select('client_id,data').eq('doc_id', d.id).order('id')
    if (e2) return setMsg(e2.message)
    for (let i = 0; i < (rows || []).length; i += 100) {
      const { error: e3 } = await supabase.from('workspace_doc_updates').insert(rows.slice(i, i + 100).map(x => ({ doc_id: nd.id, client_id: x.client_id, data: x.data })))
      if (e3) return setMsg(e3.message)
    }
    logAudit('duplicate', d, me, 'copy: ' + nd.id)
    setMsg(''); load()
  }
  const showLog = async () => {
    setPanel(p => (p === 'log' ? '' : 'log'))
    const { data, error } = await supabase.from('workspace_audit').select('*').order('id', { ascending: false }).limit(200)
    if (error) setMsg(/workspace_audit|relation/.test(error.message) ? 'Run migration 20270128_workspace_hardening.sql in Supabase to see the activity log.' : error.message)
    else setLog(data || [])
  }
  const delFolder = async f => {
    const n = descendantIds(folders, f.id).size - 1
    if (!window.confirm(`Delete folder "${f.name}"${n ? ` and its ${n} sub-folder(s)` : ''}? Documents inside move to the top level.`)) return
    const { error } = await supabase.from('workspace_folders').delete().eq('id', f.id)
    if (error) setMsg(error.message); else { if (cwd === f.id) setCwd(null); load() }
  }

  const countIn = id => docs.filter(d => d.folder_id === id).length + folders.filter(f => f.parent_id === id).length
  const Btn = ({ children, onClick, primary, danger, small }) => (
    <button type="button" onClick={onClick} className={'wh-btn' + (primary ? ' pri' : '') + (danger ? ' dng' : '') + (small ? ' sm' : '')}>{children}</button>
  )

  return (
    <div className="wh" style={{ fontFamily: PX.sans, color: PX.ink }}>
      <style>{`
@font-face{font-family:'Bmei04';src:url(data:font/ttf;base64,${BMEI04_BASE64}) format('truetype')}
@font-face{font-family:'Noto Sans Meetei Mayek';src:url(data:font/ttf;base64,${NotoSansMeeteiMayek}) format('truetype')}
.wh .th{user-select:none;position:relative;height:128px;background:#fff;border:1px solid ${PX.line};border-radius:6px;padding:8px 9px;overflow:hidden;margin-bottom:8px;box-shadow:inset 0 0 0 1px #fff;font-family:Calibri,Carlito,'Segoe UI','Noto Sans Meetei Mayek',sans-serif}
.wh .th .tb{font-size:6.6px;line-height:1.35;color:#222;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.wh .th .tb.h{font-weight:700;color:#111;margin-bottom:2px}.wh .th .tb.bm{font-family:'Bmei04'}.wh .th .tb.tr{border-bottom:1px solid #ccc}
.wh .th hr{border:0;border-top:1px dashed #94a3b8;margin:4px 0}
.wh .th .fade{position:absolute;left:0;right:0;bottom:0;height:34px;background:linear-gradient(transparent,#fff)}
.wh .th .thx{display:flex;flex-direction:column;gap:7px;padding-top:6px}.wh .th .thx span{height:5px;border-radius:3px;background:#e8edf4}.wh .th .thx span:nth-child(1){width:55%;height:8px}.wh .th .thx span:nth-child(3){width:80%}.wh .th .thx span:nth-child(4){width:65%}
.wh .hero{background:linear-gradient(135deg,${PX.navy} 0%,#274b78 60%,#3b6aa3 100%);color:#fff;border-radius:18px;padding:20px 22px;display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin-bottom:14px;box-shadow:0 8px 24px rgba(30,58,95,.25)}
.wh .hero h2{margin:0;font-size:22px;letter-spacing:.2px}.wh .hero p{margin:2px 0 0;opacity:.8;font-size:13px}
.wh .hero .acts{display:flex;gap:8px;flex-wrap:wrap;margin-left:auto}
.wh-btn{border:1px solid ${PX.line2};background:#fff;color:${PX.navy};border-radius:11px;padding:8px 14px;font:inherit;font-weight:700;cursor:pointer;transition:all .15s;display:inline-flex;align-items:center;gap:6px}
.wh-btn:hover{background:#eef3fb;transform:translateY(-1px)}.wh-btn.pri{background:${PX.gold};border-color:${PX.gold};color:#1b2433;box-shadow:0 3px 10px rgba(0,0,0,.18)}.wh-btn.pri:hover{filter:brightness(1.05)}
.wh-btn.dng{color:${PX.bad};border-color:#f3c4bf}.wh-btn.sm{padding:5px 10px;font-size:12.5px;border-radius:8px}
.wh .search{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid ${PX.line2};border-radius:12px;padding:0 12px;margin-bottom:12px;box-shadow:0 1px 3px rgba(15,23,42,.06)}
.wh .search input{flex:1;border:0;outline:0;padding:11px 0;font:inherit;background:transparent}
.wh .crumbs{display:flex;gap:4px;align-items:center;flex-wrap:wrap;margin:0 0 12px;font-size:13.5px}.wh .crumbs button{border:0;background:#eef3fb;color:${PX.navy};border-radius:8px;padding:4px 10px;font:inherit;font-weight:700;cursor:pointer}.wh .crumbs i{color:${PX.sub};font-style:normal}
.wh h4{margin:14px 0 8px;font-size:12px;letter-spacing:.8px;text-transform:uppercase;color:${PX.sub}}
.wh .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.wh .card{background:#fff;border:1px solid ${PX.line};border-radius:14px;padding:14px;cursor:pointer;transition:all .15s;position:relative;text-align:left;font:inherit;color:inherit;display:block;width:100%}
.wh .card:hover{border-color:#9db8dd;box-shadow:0 6px 18px rgba(30,58,95,.12);transform:translateY(-2px)}
.wh .card .ic{font-size:30px;line-height:1}.wh .card .nm{font-weight:800;margin-top:8px;word-break:break-word}.wh .card .meta{font-size:12px;color:${PX.sub};margin-top:2px}
.wh .card .tools{display:flex;gap:6px;margin-top:10px;flex-wrap:wrap}
.wh .doc{border-top:4px solid ${PX.gold}}.wh .folder{background:linear-gradient(180deg,#fffaf0,#fff);border-top:4px solid #e2b04a}
.wh .empty{text-align:center;color:${PX.sub};padding:34px 10px;border:2px dashed ${PX.line2};border-radius:14px;background:#fff}.wh .empty b{display:block;color:${PX.navy};font-size:16px;margin-bottom:4px}
.wh .alert{background:#fff5f4;border:1px solid #f3c4bf;color:${PX.bad};border-radius:12px;padding:10px 14px;margin-bottom:12px}
`}</style>
      <div className="hero">
        <span style={{ fontSize: 36 }}>🪷</span>
        <div><h2>Navodaya Mayek Workspace</h2><p>Write, save and edit in Bmei04 or Unicode Meetei Mayek — everything stays in the ERP.</p></div>
        <div className="acts">
          <Btn primary onClick={newDoc}>＋ New document</Btn>
          <span style={{ position: 'relative' }}>
            <Btn onClick={() => setTplOpen(o => !o)}>＋ From template ▾</Btn>
            {tplOpen && (
              <div style={{ position: 'absolute', right: 0, top: 44, zIndex: 5, background: '#fff', border: `1px solid ${PX.line2}`, borderRadius: 12, boxShadow: '0 10px 28px rgba(15,23,42,.22)', padding: 6, minWidth: 240 }}>
                {TEMPLATES.map(t => <button key={t.id} type="button" className="wh-btn" style={{ border: 0, display: 'flex', width: '100%' }} onClick={() => newFromTemplate(t)}>{t.icon} {t.label}</button>)}
              </div>
            )}
          </span>
          <label className="wh-btn" style={{ cursor: 'pointer' }}>⬆ Upload Word file(s)<input type="file" accept=".docx" multiple hidden onChange={e => { upload(e.target.files); e.target.value = '' }} /></label>
          <Btn onClick={newFolder}>📁 New folder</Btn>
          {isAdmin && <Btn onClick={() => setPanel(p => (p === 'bin' ? '' : 'bin'))}>🗑 Recycle bin{binned.length ? ` (${binned.length})` : ''}</Btn>}
          {isAdmin && <Btn onClick={showLog}>📜 Activity</Btn>}
        </div>
      </div>
      {msg && <div className="alert">{msg}</div>}
      {isAdmin && panel === 'bin' && (
        <div className="card" style={{ cursor: 'default' }}>
          <b>🗑 Recycle bin</b>
          {!binned.length && <div className="meta" style={{ marginTop: 6 }}>Nothing here.</div>}
          {binned.map(d => (
            <div key={d.id} style={S.row}><span style={{ flex: 1 }}>📄 <b>{d.title}</b> <span className="meta">deleted by {d.deleted_by || '?'} · {when(d.deleted_at)}</span></span>
              <Btn small onClick={() => restoreDoc(d)}>Restore</Btn><Btn small danger onClick={() => purgeDoc(d)}>Delete forever</Btn></div>
          ))}
        </div>
      )}
      {isAdmin && panel === 'log' && (
        <div className="card" style={{ cursor: 'default', maxHeight: 340, overflow: 'auto' }}>
          <b>📜 Activity (latest 200)</b>
          {!log.length && <div className="meta" style={{ marginTop: 6 }}>No activity recorded yet.</div>}
          {log.map(l => (
            <div key={l.id} style={{ ...S.row, padding: '6px 4px', fontSize: 13 }}><span style={{ width: 120, color: PX.sub }}>{when(l.at)}</span><b style={{ width: 130 }}>{l.action}</b><span style={{ width: 130 }}>{l.actor || '—'}</span><span style={{ flex: 1 }}>{l.doc_title}{l.detail ? ` — ${l.detail}` : ''}</span></div>
          ))}
        </div>
      )}
      <div className="search"><span>🔎</span><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search every document by name or text…" /></div>
      {!q.trim() && (
        <div className="crumbs">
          <button type="button" onClick={() => setCwd(null)}>🏠 Workspace</button>
          {crumbs.map(c => <span key={c.id}><i> › </i><button type="button" onClick={() => setCwd(c.id)}>{c.name}</button></span>)}
        </div>
      )}
      {!q.trim() && subs.length > 0 && <>
        <h4>Folders</h4>
        <div className="grid">
          {subs.map(f => (
            <div key={f.id} className="card folder" role="button" tabIndex={0} onClick={() => setCwd(f.id)} onKeyDown={e => e.key === 'Enter' && setCwd(f.id)}>
              <div className="ic">📁</div><div className="nm">{f.name}</div><div className="meta">{countIn(f.id)} item{countIn(f.id) === 1 ? '' : 's'}</div>
              {isAdmin && <div className="tools" onClick={e => e.stopPropagation()}><Btn small onClick={() => renameFolder(f)}>Rename</Btn><Btn small danger onClick={() => delFolder(f)}>Delete</Btn></div>}
            </div>
          ))}
        </div>
      </>}
      {here.length > 0 && <>
        <h4>{q.trim() ? 'Search results' : 'Documents'}</h4>
        <div className="grid">
          {here.map(d => (
            <div key={d.id} className="card doc" role="button" tabIndex={0} onClick={() => onOpen(d)} onKeyDown={e => e.key === 'Enter' && onOpen(d)}>
              <Thumb thumb={d.thumb} /><div className="nm">📄 {d.title}</div>
              <div className="meta">{d.updated_by ? `${d.updated_by} · ` : ''}{when(d.updated_at)}</div>
              <div className="tools" onClick={e => e.stopPropagation()}>
                <Btn small onClick={() => onOpen(d)}>Open</Btn>
                <Btn small onClick={() => renameDoc(d)}>Rename</Btn>
                <Btn small onClick={() => dupDoc(d)}>Duplicate</Btn>
                {d.locked && <span title="Locked by an admin" style={{ fontSize: 15 }}>🔒</span>}
                {isAdmin && <Btn small onClick={() => moveDoc(d)}>Move</Btn>}
                {isAdmin && <Btn small danger onClick={() => delDoc(d)}>Delete</Btn>}
              </div>
            </div>
          ))}
        </div>
      </>}
      {!busy && !here.length && !(subs.length && !q.trim()) && (
        <div className="empty"><b>{q.trim() ? 'No document matches' : 'This folder is empty'}</b>{q.trim() ? 'Try another word.' : 'Create a document, upload a Word file, or make a folder to organise your work.'}</div>
      )}
    </div>
  )
}
