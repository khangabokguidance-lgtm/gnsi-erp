// WorkspaceSaveDialog.jsx — "Save to folder": choose a folder (or create one) before a document is filed.
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PX } from './premiumUI'
import { breadcrumbs, cleanTitle } from './lib/workspaceDocs'

export default function WorkspaceSaveDialog({ doc, me, onDone, onCancel }) {
  const [folders, setFolders] = useState(null)
  const [sel, setSel] = useState(doc.folder_id || null)
  const [title, setTitle] = useState(doc.title || 'Untitled document')
  const [newName, setNewName] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const { data, error } = await supabase.from('workspace_folders').select('*').order('name')
    if (error) setMsg(error.message); else setFolders(data || [])
  }
  useEffect(() => { load() }, [])

  const rows = useMemo(() => (folders || []).map(f => ({ ...f, path: breadcrumbs(folders, f.id) })).sort((a, b) => a.path.map(x => x.name).join('/').localeCompare(b.path.map(x => x.name).join('/'))), [folders])

  const create = async () => {
    const name = newName.trim(); if (!name) return
    setBusy(true)
    const { data, error } = await supabase.from('workspace_folders').insert({ parent_id: sel, name: name.slice(0, 80), created_by: me }).select('*').single()
    setBusy(false)
    if (error) return setMsg(error.message)
    setNewName(''); setMsg(''); setFolders(f => [...(f || []), data]); setSel(data.id)
  }
  const save = async () => {
    if (!sel) return setMsg('Choose a folder, or create one.')
    setBusy(true)
    const t = cleanTitle(title)
    const { error } = await supabase.from('workspace_docs').update({ folder_id: sel, title: t, updated_by: me, updated_at: new Date().toISOString() }).eq('id', doc.id)
    setBusy(false)
    if (error) return setMsg(error.message)
    onDone(sel, t)
  }

  const inp = { width: '100%', boxSizing: 'border-box', border: `1px solid ${PX.line2}`, borderRadius: 8, padding: '8px 10px', font: 'inherit' }
  const btn = { border: `1px solid ${PX.line2}`, background: '#fff', borderRadius: 9, padding: '8px 14px', font: 'inherit', fontWeight: 700, cursor: 'pointer' }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <div style={{ background: '#fff', borderRadius: 14, padding: 18, width: 'min(480px,100%)', maxHeight: '90vh', overflow: 'auto', fontFamily: PX.sans, color: PX.ink }}>
        <h3 style={{ margin: '0 0 10px', color: PX.navy }}>💾 Save to a folder</h3>
        <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub }}>Document name</label>
        <input style={inp} value={title} onChange={e => setTitle(e.target.value)} />
        <div style={{ fontSize: 12, fontWeight: 700, color: PX.sub, margin: '12px 0 4px' }}>Folder</div>
        <div style={{ border: `1px solid ${PX.line2}`, borderRadius: 10, maxHeight: 200, overflow: 'auto' }}>
          {folders === null && <div style={{ padding: 12, color: PX.sub }}>Loading folders…</div>}
          {folders && !rows.length && <div style={{ padding: 12, color: PX.warn, fontWeight: 600 }}>There is no folder yet. Create one below to save your work.</div>}
          {rows.map(f => (
            <button key={f.id} type="button" onClick={() => setSel(f.id)} style={{ display: 'block', width: '100%', textAlign: 'left', border: 0, borderBottom: `1px solid ${PX.line}`, background: sel === f.id ? '#dbe7ff' : '#fff', padding: `8px 10px 8px ${10 + (f.path.length - 1) * 18}px`, font: 'inherit', cursor: 'pointer', fontWeight: sel === f.id ? 800 : 500 }}>
              📁 {f.name}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 12, fontWeight: 700, color: PX.sub, margin: '12px 0 4px' }}>New folder{sel && rows.length ? ' (inside the selected folder)' : ''}</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <input style={inp} value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === 'Enter' && create()} placeholder="Folder name, e.g. Class 6 Papers" />
          <button type="button" style={btn} disabled={busy || !newName.trim()} onClick={create}>Create</button>
        </div>
        {msg && <div style={{ color: PX.bad, fontSize: 13, marginTop: 10 }}>{msg}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button type="button" style={btn} onClick={onCancel}>Cancel</button>
          <button type="button" style={{ ...btn, background: PX.navy, color: '#fff', borderColor: PX.navy, opacity: sel ? 1 : .5 }} disabled={busy || !sel} onClick={save}>Save here</button>
        </div>
      </div>
    </div>
  )
}
