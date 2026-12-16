// workspaceDocs.js — pure helpers for the Workspace module (access rule, folder tree, base64, search).
import { isAdminRole } from '../roles.js'

export const WORKSPACE_ROLES = ['Computer Staffs']
export const canUseWorkspace = user => !!user && (isAdminRole(user.role) || WORKSPACE_ROLES.includes(user.role))

export function toB64(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
export function fromB64(str) {
  const s = atob(str), out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

/** Children of `parentId` (null = top level), by name. */
export const childFolders = (folders, parentId = null) =>
  folders.filter(f => (f.parent_id || null) === (parentId || null)).sort((a, b) => a.name.localeCompare(b.name))

/** [{id,name}] from the top level down to `id` (empty for the top level). */
export function breadcrumbs(folders, id) {
  const byId = new Map(folders.map(f => [f.id, f]))
  const out = []
  const seen = new Set()
  let cur = id && byId.get(id)
  while (cur && !seen.has(cur.id)) { seen.add(cur.id); out.unshift({ id: cur.id, name: cur.name }); cur = cur.parent_id && byId.get(cur.parent_id) }
  return out
}

/** Ids of a folder and everything under it — a folder cannot be moved into itself. */
export function descendantIds(folders, id) {
  const out = new Set([id])
  let grew = true
  while (grew) {
    grew = false
    for (const f of folders) if (f.parent_id && out.has(f.parent_id) && !out.has(f.id)) { out.add(f.id); grew = true }
  }
  return out
}

export function filterDocs(docs, q) {
  const t = String(q || '').trim().toLowerCase()
  if (!t) return docs
  return docs.filter(d => `${d.title} ${d.body_text || ''}`.toLowerCase().includes(t))
}

export const cleanTitle = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled document'
