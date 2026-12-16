// Workspace.jsx — Workspace module (WPS-style, Writer first). Admins and Computer Staffs only.
import { lazy, Suspense, useState } from 'react'
import { canUseWorkspace } from './lib/workspaceDocs'
import { isAdminRole } from './roles'
import WorkspaceHome from './WorkspaceHome'
const WorkspaceWriter = lazy(() => import('./WorkspaceWriter'))

export default function Workspace({ currentUser }) {
  const [doc, setDoc] = useState(null)
  const me = currentUser?.name || currentUser?.username || ''
  if (!canUseWorkspace(currentUser)) return <div style={{ padding: 24, color: '#64748b' }}>The Workspace is for admins and Computer Staffs.</div>
  if (doc) return <Suspense fallback={<div style={{ padding: 24 }}>Opening…</div>}><WorkspaceWriter key={doc.id} doc={doc} me={me} onBack={() => setDoc(null)} onTitle={t => setDoc(d => ({ ...d, title: t }))} /></Suspense>
  return <WorkspaceHome me={me} isAdmin={isAdminRole(currentUser?.role)} onOpen={setDoc} />
}
