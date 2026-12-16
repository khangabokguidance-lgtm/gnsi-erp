// workspaceGuard.js — the rules the database enforces (lock, watermark) read live for one document, plus the audit log.
// The values live on the workspace_docs row, which only an admin can change (a trigger ignores staff changes), so the screen
// cannot be used to get round them. Before migration 20270128 is run the defaults apply: not locked, logo watermark on.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

const DEFAULT = { locked: false, wm_logo: true, wm_text: '' }

export function useDocGuard(docId) {
  const [g, setG] = useState(DEFAULT)
  useEffect(() => {
    let dead = false
    supabase.from('workspace_docs').select('locked,wm_logo,wm_text').eq('id', docId).single().then(({ data }) => { if (!dead && data) setG({ ...DEFAULT, ...data }) })
    const ch = supabase.channel('ws-guard-' + docId).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'workspace_docs', filter: 'id=eq.' + docId }, p => {
      const n = p.new || {}
      setG(old => ({ locked: n.locked ?? old.locked, wm_logo: n.wm_logo ?? old.wm_logo, wm_text: n.wm_text ?? old.wm_text }))
    }).subscribe()
    return () => { dead = true; supabase.removeChannel(ch) }
  }, [docId])
  /** Admin only (the database ignores anyone else). Returns an error message or ''. */
  const change = useCallback(async patch => {
    const { error } = await supabase.from('workspace_docs').update(patch).eq('id', docId)
    if (error) return /column|schema/i.test(error.message) ? 'Run migration 20270128_workspace_hardening.sql in Supabase first.' : error.message
    setG(old => ({ ...old, ...patch }))
    return ''
  }, [docId])
  return [g, change]
}

/** Write one line to the audit log (admins read it). Never throws; the log is a record, not a gate. */
export async function logAudit(action, doc, actor, detail = '') {
  try { await supabase.from('workspace_audit').insert({ doc_id: doc?.id || null, doc_title: doc?.title || '', action, actor: actor || '', detail }) } catch { /* the log table may not exist yet */ }
}

/** The text stamped faintly over a document a staff member has open (name and date), so a photo of the screen can be traced. */
export const stampText = (name, now = new Date()) => `${String(name || 'Staff').slice(0, 30)} · ${now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`
