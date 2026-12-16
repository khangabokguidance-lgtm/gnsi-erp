// Workspace.jsx — Navodaya Mayek workspace (WPS-style). A "Files" tab holds the folders; each opened document gets its own tab.
// Admins and Computer Staffs only.
import { lazy, Suspense, useState } from 'react'
import { canUseWorkspace } from './lib/workspaceDocs'
import { isAdminRole } from './roles'
import WorkspaceHome from './WorkspaceHome'
import WorkspaceSaveDialog from './WorkspaceSaveDialog'
const WorkspaceWriter = lazy(() => import('./WorkspaceWriter'))

const TAB = { padding: '8px 14px', border: '1px solid #d3d9e4', borderBottom: 0, borderRadius: '10px 10px 0 0', background: '#f3f5f9', cursor: 'pointer', font: 'inherit', fontSize: 13.5, display: 'inline-flex', gap: 8, alignItems: 'center', maxWidth: 220 }

export default function Workspace({ currentUser }) {
  const [tabs, setTabs] = useState([])        // open documents
  const [active, setActive] = useState('files')
  const [saving, setSaving] = useState(null)   // { doc, then } — the Save-to-folder dialog
  const [rev, setRev] = useState(0)
  const me = currentUser?.name || currentUser?.username || ''
  if (!canUseWorkspace(currentUser)) return <div style={{ padding: 24, color: '#64748b' }}>This workspace is for admins and Computer Staffs.</div>

  const open = (d, extra) => { setTabs(t => (t.some(x => x.id === d.id) ? t : [...t, { ...d, ...extra }])); setActive(d.id) }
  const reallyClose = id => { setTabs(t => t.filter(x => x.id !== id)); setActive(a => (a === id ? 'files' : a)) }
  // A document that is not in a folder yet must be saved to one before it is closed.
  const close = id => {
    const d = tabs.find(x => x.id === id)
    if (d && !d.folder_id) { setActive(id); setSaving({ doc: d, then: 'close' }); return }
    reallyClose(id)
  }
  const saved = (d, folderId, title) => {
    setTabs(t => t.map(x => (x.id === d.id ? { ...x, folder_id: folderId, title } : x)))
    setRev(r => r + 1)
    const then = saving?.then
    setSaving(null)
    if (then === 'close') reallyClose(d.id)
    else if (then === 'files') setActive('files')
  }
  const retitle = (id, title) => setTabs(t => t.map(x => (x.id === id ? { ...x, title } : x)))

  return (
    <div data-ti-skip data-rt-skip>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: '1px solid #d3d9e4', marginBottom: 10 }}>
        <button type="button" onClick={() => setActive('files')} style={{ ...TAB, background: active === 'files' ? '#fff' : '#f3f5f9', fontWeight: 800, color: '#1e3a5f' }}>🗂 Files</button>
        {tabs.map(d => (
          <span key={d.id} style={{ ...TAB, background: active === d.id ? '#fff' : '#f3f5f9', fontWeight: active === d.id ? 800 : 500 }}>
            <button type="button" onClick={() => setActive(d.id)} style={{ border: 0, background: 'transparent', font: 'inherit', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160, padding: 0 }}>📄 {d.title}</button>
            <button type="button" onClick={() => close(d.id)} title="Close" aria-label={`Close ${d.title}`} style={{ border: 0, background: 'transparent', cursor: 'pointer', color: '#64748b', padding: 0 }}>✕</button>
          </span>
        ))}
      </div>
      <div style={{ display: active === 'files' ? 'block' : 'none' }}>
        <WorkspaceHome rev={rev} me={me} isAdmin={isAdminRole(currentUser?.role)} onOpen={open} />
      </div>
      {tabs.map(d => (
        <div key={d.id} style={{ display: active === d.id ? 'block' : 'none' }}>
          <Suspense fallback={<div style={{ padding: 24 }}>Opening…</div>}>
            <WorkspaceWriter doc={d} me={me} isAdmin={isAdminRole(currentUser?.role)} importFile={d.importFile} visible={active === d.id} onMeta={() => setRev(r => r + 1)} onBack={() => (d.folder_id ? setActive('files') : setSaving({ doc: d, then: 'files' }))} onSave={() => setSaving({ doc: d })} onTitle={t => retitle(d.id, t)} />
          </Suspense>
        </div>
      ))}
      {saving && <WorkspaceSaveDialog doc={saving.doc} me={me} onCancel={() => setSaving(null)} onDone={(f, t) => saved(saving.doc, f, t)} />}
    </div>
  )
}
