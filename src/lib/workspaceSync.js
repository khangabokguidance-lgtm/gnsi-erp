// workspaceSync.js — keeps one Yjs document in step with Supabase and with this browser's own copy.
//  • offline: y-indexeddb keeps every edit in the browser; edits not yet sent are sent when the connection returns.
//  • live: each edit is inserted into workspace_doc_updates; other open copies get it through Realtime (postgres_changes, RLS applies).
import * as Y from 'yjs'
import { IndexeddbPersistence } from 'y-indexeddb'
import { toB64, fromB64 } from './workspaceDocs.js'

const REMOTE = 'remote'
const COMPACT_AFTER = 300     // rows; then the log is folded into one snapshot row

export class WorkspaceSync {
  constructor(supabase, docId, ydoc = new Y.Doc(), { compact = true } = {}) {
    this.canCompact = compact          // only an admin may delete old log rows
    this.sb = supabase; this.docId = docId; this.ydoc = ydoc
    this.clientId = Math.random().toString(36).slice(2) + Date.now().toString(36)
    this.server = new Y.Doc()          // what the server is known to hold
    this.maxId = 0
    this.pending = null                // merged local updates not yet inserted
    this.timer = null; this.retry = null; this.listeners = new Set()
    this.status = 'connecting'; this.destroyed = false
    this._onUpdate = (u, origin) => { if (origin === REMOTE) return; this.pending = this.pending ? Y.mergeUpdates([this.pending, u]) : u; this._schedule(300) }
    this._onOnline = () => { this._catchUp().then(() => this._flush()) }
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  _set(status) { if (status !== this.status) { this.status = status; this.listeners.forEach(f => f(status)) } }

  async start() {
    this.idb = new IndexeddbPersistence('gnsi-ws-' + this.docId, this.ydoc)
    await this.idb.whenSynced
    this.ydoc.on('update', this._onUpdate)
    if (typeof window !== 'undefined') window.addEventListener('online', this._onOnline)
    await this._catchUp()
    this._subscribe()
    await this._pushDiff()
    this.retry = setInterval(() => { this._catchUp().then(() => this._flush()) }, 8000)
  }

  _applyRows(rows) {
    for (const r of rows) {
      const u = fromB64(r.data)
      Y.applyUpdate(this.server, u, REMOTE)
      if (r.client_id !== this.clientId) Y.applyUpdate(this.ydoc, u, REMOTE)
      if (r.id > this.maxId) this.maxId = r.id
    }
  }

  async _catchUp() {
    try {
      let count = 0
      for (;;) {
        const { data, error } = await this.sb.from('workspace_doc_updates').select('id,client_id,data').eq('doc_id', this.docId).gt('id', this.maxId).order('id').limit(500)
        if (error) throw error
        if (!data.length) break
        this._applyRows(data); count += data.length
        if (data.length < 500) break
      }
      this._set('online')
      if (count > COMPACT_AFTER && this.canCompact) this._compact()
      return true
    } catch { this._set('offline'); return false }
  }

  _subscribe() {
    this.channel = this.sb.channel('ws-doc-' + this.docId + '-' + this.clientId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'workspace_doc_updates', filter: `doc_id=eq.${this.docId}` }, p => {
        const r = p.new
        if (r.id <= this.maxId) return
        this._applyRows([r])
      })
      .subscribe(s => { if (s === 'SUBSCRIBED') this._catchUp() })
  }

  // Whatever this browser holds that the server does not (edits made offline, or a first save).
  async _pushDiff() {
    const diff = Y.encodeStateAsUpdate(this.ydoc, Y.encodeStateVector(this.server))
    if (diff.length > 2) { this.pending = this.pending ? Y.mergeUpdates([this.pending, diff]) : diff; await this._flush() }
  }

  _schedule(ms) { clearTimeout(this.timer); this.timer = setTimeout(() => this._flush(), ms) }

  async _flush() {
    if (!this.pending || this.destroyed || this.flushing) return
    this.flushing = true
    const u = this.pending
    this.pending = null
    try {
      const { data, error } = await this.sb.from('workspace_doc_updates').insert({ doc_id: this.docId, client_id: this.clientId, data: toB64(u) }).select('id').single()
      if (error) throw error
      Y.applyUpdate(this.server, u, REMOTE)
      if (data.id > this.maxId) this.maxId = data.id
      this._set('online')
      this.onSaved?.()
    } catch {
      this.pending = this.pending ? Y.mergeUpdates([u, this.pending]) : u
      this._set('offline')
    } finally { this.flushing = false }
  }

  // Fold the log into one row. Only rows up to what we read are removed, so a newer update from someone else is never lost.
  async _compact() {
    try {
      const upTo = this.maxId
      const snap = Y.encodeStateAsUpdate(this.server)
      const { error } = await this.sb.from('workspace_doc_updates').insert({ doc_id: this.docId, client_id: 'snapshot', data: toB64(snap) })
      if (error) return
      await this.sb.from('workspace_doc_updates').delete().eq('doc_id', this.docId).lte('id', upTo)
    } catch { /* compaction is optional */ }
  }

  async destroy() {
    this.destroyed = true
    clearTimeout(this.timer); clearInterval(this.retry)
    if (typeof window !== 'undefined') window.removeEventListener('online', this._onOnline)
    this.ydoc.off('update', this._onUpdate)
    this.destroyed = false; await this._flush(); this.destroyed = true
    if (this.channel) this.sb.removeChannel(this.channel)
    try { await this.idb?.destroy() } catch { /* closes the browser store; the saved copy stays */ }
  }
}
