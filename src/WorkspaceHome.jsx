// WorkspaceHome.jsx — the file area: folders and documents, all kept in the database.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PX } from './premiumUI'
import { TEMPLATES } from './lib/workspaceTemplates'
import { breadcrumbs, childFolders, cleanTitle, descendantIds, filterDocs } from './lib/workspaceDocs'

const S = {
  card: { background: '#fff', border: `1px solid ${PX.line}`, borderRadius: 14, padding: 14, marginBottom: 12 },
  btn: { border: 0, borderRadius: 10, padding: '8px 14px', fontWeight: 800, background: PX.navy, color: '#fff', cursor: 'pointer', font: 'inherit' },
  ghost: { border: `1px solid ${PX.line2}`, borderRadius: 10, padding: '7px 12px', fontWeight: 700, background: '#fff', color: PX.navy, cursor: 'pointer', font: 'inherit' },
  row: { display: 'flex', alignItems: 'center', gap: 10, padding: '10px 6px', borderTop: `1px solid ${PX.line}` },
}
const when = t => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function WorkspaceHome({ me, isAdmin, onOpen, rev = 0 }) {
  const [folders, setFolders] = useState([])
  const [docs, setDocs] = useState([])
  const [cwd, setCwd] = useState(null)
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(true)

  const load = useCallback(async () => {
    const [f, d] = await Promise.all([
      supabase.from('workspace_folders').select('*').order('name'),
      supabase.from('workspace_docs').select('id,folder_id,title,kind,template,updated_by,updated_at,created_by,body_text').order('updated_at', { ascending: false }).limit(2000),
    ])
    if (f.error || d.error) setMsg((f.error || d.error).message + ' — the Workspace tables may not be set up yet (run migration 20270123_workspace.sql).')
    else setMsg('')
    setFolders(f.data || []); setDocs(d.data || []); setBusy(false)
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
    if (!window.confirm(`Delete "${d.title}"? This cannot be undone.`)) return
    const { error } = await supabase.from('workspace_docs').delete().eq('id', d.id)
    if (error) setMsg(error.message); else load()
  }
  const delFolder = async f => {
    const n = descendantIds(folders, f.id).size - 1
    if (!window.confirm(`Delete folder "${f.name}"${n ? ` and its ${n} sub-folder(s)` : ''}? Documents inside move to the top level.`)) return
    const { error } = await supabase.from('workspace_folders').delete().eq('id', f.id)
    if (error) setMsg(error.message); else { if (cwd === f.id) setCwd(null); load() }
  }

  return (
    <div style={{ fontFamily: PX.sans, color: PX.ink }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <h2 style={{ margin: 0, color: PX.navy, flex: 1 }}>🪷 Navodaya Mayek Workspace</h2>
        <button style={S.btn} onClick={newDoc}>＋ New document</button>
        <span style={{ position: 'relative' }}>
          <button style={S.ghost} onClick={() => setTplOpen(o => !o)}>＋ From template ▾</button>
          {tplOpen && (
            <div style={{ position: 'absolute', right: 0, top: 40, zIndex: 5, background: '#fff', border: `1px solid ${PX.line2}`, borderRadius: 12, boxShadow: '0 8px 24px rgba(15,23,42,.18)', padding: 6, minWidth: 230 }}>
              {TEMPLATES.map(t => <button key={t.id} style={{ ...S.ghost, border: 0, display: 'block', width: '100%', textAlign: 'left' }} onClick={() => newFromTemplate(t)}>{t.icon} {t.label}</button>)}
            </div>
          )}
        </span>
        <label style={{ ...S.ghost, cursor: 'pointer' }}>⬆ Upload Word file(s)<input type="file" accept=".docx" multiple hidden onChange={e => { upload(e.target.files); e.target.value = '' }} /></label>
        <button style={S.ghost} onClick={newFolder}>＋ New folder</button>
      </div>
      {msg && <div style={{ ...S.card, borderColor: '#f3c4bf', color: PX.bad }}>{msg}</div>}
      <div style={S.card}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search every document by name or text…" style={{ width: '100%', boxSizing: 'border-box', border: `1px solid ${PX.line2}`, borderRadius: 9, padding: '8px 10px', font: 'inherit', marginBottom: 10 }} />
        {!q.trim() && (
          <div style={{ fontSize: 13, marginBottom: 6 }}>
            <button style={{ ...S.ghost, padding: '3px 8px' }} onClick={() => setCwd(null)}>Workspace</button>
            {crumbs.map(c => <span key={c.id}> › <button style={{ ...S.ghost, padding: '3px 8px' }} onClick={() => setCwd(c.id)}>{c.name}</button></span>)}
          </div>
        )}
        {!q.trim() && subs.map(f => (
          <div key={f.id} style={S.row}>
            <span style={{ fontSize: 20 }}>📁</span>
            <button onClick={() => setCwd(f.id)} style={{ ...S.ghost, border: 0, padding: 0, flex: 1, textAlign: 'left', fontWeight: 800 }}>{f.name}</button>
            {isAdmin && <button style={S.ghost} onClick={() => renameFolder(f)}>Rename</button>}
            {isAdmin && <button style={{ ...S.ghost, color: PX.bad }} onClick={() => delFolder(f)}>Delete</button>}
          </div>
        ))}
        {here.map(d => (
          <div key={d.id} style={S.row}>
            <span style={{ fontSize: 20 }}>📄</span>
            <button onClick={() => onOpen(d)} style={{ ...S.ghost, border: 0, padding: 0, flex: 1, textAlign: 'left', fontWeight: 800 }}>
              {d.title}<div style={{ fontWeight: 500, fontSize: 12, color: PX.sub }}>{d.updated_by ? `${d.updated_by} · ` : ''}{when(d.updated_at)}</div>
            </button>
            <button style={S.ghost} onClick={() => renameDoc(d)}>Rename</button>
            {isAdmin && <button style={S.ghost} onClick={() => moveDoc(d)}>Move</button>}
            {isAdmin && <button style={{ ...S.ghost, color: PX.bad }} onClick={() => delDoc(d)}>Delete</button>}
          </div>
        ))}
        {!busy && !here.length && !(subs.length && !q.trim()) && <div style={{ color: PX.sub, padding: 16, textAlign: 'center' }}>{q.trim() ? 'No document matches.' : 'Empty. Create a document or a folder.'}</div>}
      </div>
    </div>
  )
}
