// WriterPanels.jsx — Writer extras: who is here (presence), version history with restore, and the Ctrl+K command palette.
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { Ic } from './writerIcons'
import { logAudit } from './workspaceGuard'
import { paragraphsOf, diffParagraphs, wordCount, colorOf, initials } from './lib/workspaceVersions'

// ---- who is here -------------------------------------------------------------------------------------------------------------------
export function usePresence(docId, me) {
  const [people, setPeople] = useState([])
  useEffect(() => {
    let ch
    try {
      const key = Math.random().toString(36).slice(2)
      ch = supabase.channel('ws-here-' + docId, { config: { presence: { key } } })
      ch.on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState?.() || {}
        const seen = new Map()
        Object.entries(st).forEach(([k, arr]) => arr.forEach(p => { if (p.name) seen.set(p.name, { name: p.name, mine: k === key }) }))
        setPeople([...seen.values()])
      }).subscribe(async s => { if (s === 'SUBSCRIBED') { try { await ch.track({ name: me || 'Someone' }) } catch { /* presence is cosmetic */ } } })
    } catch { /* offline */ }
    return () => { try { ch && supabase.removeChannel(ch) } catch { /* ignore */ } }
  }, [docId, me])
  return people
}
export function PresenceBar({ people }) {
  if (people.length < 2) return null
  return (
    <span title={people.map(p => p.name).join(', ') + ' — editing this file now'} style={{ display: 'inline-flex', alignItems: 'center' }}>
      {people.slice(0, 5).map((p, i) => <span key={p.name} style={{ width: 28, height: 28, borderRadius: 99, background: colorOf(p.name), color: '#fff', fontSize: 11.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #fff', marginLeft: i ? -8 : 0, boxShadow: '0 1px 3px rgba(0,0,0,.25)' }}>{initials(p.name)}</span>)}
      <span style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginLeft: 6 }}>{people.length} here now</span>
    </span>
  )
}

// ---- version history ---------------------------------------------------------------------------------------------------------------
const when = t => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

export async function saveVersion(docId, editor, me, { label = '', auto = false } = {}) {
  const content = editor.getJSON()
  const { error } = await supabase.from('workspace_doc_versions').insert({ doc_id: docId, label, auto, author: me, words: wordCount(content), content })
  return !error
}

export function VersionsDialog({ doc, me, isAdmin, editor, onClose, onRestored }) {
  const [rows, setRows] = useState(null)
  const [sel, setSel] = useState(null)
  const [label, setLabel] = useState('')
  const [msg, setMsg] = useState('')
  const load = async () => {
    const { data, error } = await supabase.from('workspace_doc_versions').select('id,label,auto,author,words,created_at').eq('doc_id', doc.id).order('id', { ascending: false }).limit(80)
    if (error) setMsg(error.message + ' — run migration 20270127_workspace_versions.sql.'); else setRows(data || [])
  }
  useEffect(() => { load() }, [])
  const [full, setFull] = useState(null)
  useEffect(() => {
    setFull(null); if (!sel) return
    supabase.from('workspace_doc_versions').select('content').eq('id', sel).single().then(({ data }) => setFull(data?.content || null))
  }, [sel])
  const diff = useMemo(() => (full ? diffParagraphs(full, editor.getJSON()) : null), [full, editor])
  const create = async () => { const ok = await saveVersion(doc.id, editor, me, { label: label.trim() || 'Saved version' }); setLabel(''); setMsg(ok ? '' : 'Could not save the version.'); load() }
  const restore = async () => {
    if (!full || !window.confirm('Replace the document with this version? The current text is kept as a version first.')) return
    await saveVersion(doc.id, editor, me, { label: 'Before restore', auto: false })
    editor.commands.setContent(full); logAudit('restore version', doc, me, 'version #' + sel); onRestored?.(); onClose()
  }
  const del = async id => { if (!isAdmin || !window.confirm('Delete this version?')) return; await supabase.from('workspace_doc_versions').delete().eq('id', id); if (sel === id) setSel(null); load() }
  const paras = full ? paragraphsOf(full).slice(0, 60) : []
  return (
    <div className="dlgbg" onMouseDown={ev => ev.target === ev.currentTarget && onClose()}>
      <div className="dlg" style={{ width: 'min(820px,100%)' }}>
        <h3>🕘 Version history</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <input className="inp" value={label} onChange={e => setLabel(e.target.value)} placeholder="Name this version, e.g. “Final paper”" onKeyDown={e => e.key === 'Enter' && create()} />
          <button type="button" className="chipb" onClick={create}>Save version now</button>
        </div>
        {msg && <div style={{ color: '#b91c1c', fontSize: 13, marginBottom: 8 }}>{msg}</div>}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px,1fr) 1.4fr', gap: 12, minHeight: 260 }}>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'auto', maxHeight: 360 }}>
            {rows === null && <div style={{ padding: 12, color: '#64748b' }}>Loading…</div>}
            {rows && !rows.length && <div style={{ padding: 12, color: '#64748b' }}>No versions yet. They are also saved automatically every 10 minutes while you edit.</div>}
            {rows?.map(r => (
              <div key={r.id} onClick={() => setSel(r.id)} style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #eef1f6', background: sel === r.id ? '#dbe7ff' : '#fff' }}>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{r.label || (r.auto ? 'Automatic' : 'Version')} {r.auto && <span style={{ fontSize: 11, color: '#64748b', fontWeight: 500 }}>· auto</span>}</div>
                <div style={{ fontSize: 12, color: '#64748b' }}>{when(r.created_at)} · {r.author || '—'} · {r.words} words</div>
                {isAdmin && <button type="button" onClick={e => { e.stopPropagation(); del(r.id) }} style={{ border: 0, background: 'transparent', color: '#b91c1c', fontSize: 11.5, cursor: 'pointer', padding: 0 }}>Delete</button>}
              </div>
            ))}
          </div>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 10, overflow: 'auto', maxHeight: 360, fontSize: 13 }}>
            {!sel && <div style={{ color: '#64748b' }}>Choose a version to see what it contained and what changed since.</div>}
            {sel && !full && <div style={{ color: '#64748b' }}>Loading…</div>}
            {diff && <>
              <div style={{ marginBottom: 8 }}><b style={{ color: '#15803d' }}>+{diff.added.length}</b> paragraph(s) added since · <b style={{ color: '#b91c1c' }}>−{diff.removed.length}</b> removed · {diff.same} unchanged</div>
              {diff.removed.slice(0, 8).map((t, i) => <div key={'r' + i} style={{ background: '#fee2e2', borderRadius: 6, padding: '3px 7px', margin: '3px 0', textDecoration: 'line-through' }}>{t.slice(0, 160)}</div>)}
              {diff.added.slice(0, 8).map((t, i) => <div key={'a' + i} style={{ background: '#dcfce7', borderRadius: 6, padding: '3px 7px', margin: '3px 0' }}>{t.slice(0, 160)}</div>)}
              <div style={{ margin: '10px 0 4px', fontWeight: 700, color: '#475569' }}>This version (text)</div>
              {paras.map((t, i) => <div key={i} style={{ margin: '2px 0' }}>{t.slice(0, 200)}</div>)}
            </>}
          </div>
        </div>
        <div className="act"><button type="button" onClick={onClose}>Close</button><button type="button" className="pri" disabled={!full} onClick={restore}>Restore this version</button></div>
      </div>
    </div>
  )
}

// ---- command palette (Ctrl+K) ------------------------------------------------------------------------------------------------------
export function CommandPalette({ commands, onClose }) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const ref = useRef(null)
  useEffect(() => { ref.current?.focus() }, [])
  const list = useMemo(() => {
    const t = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return commands.filter(c => !t.length || t.every(w => (c.label + ' ' + (c.keys || '') + ' ' + c.group).toLowerCase().includes(w))).slice(0, 12)
  }, [q, commands])
  useEffect(() => setI(0), [q])
  const run = c => { onClose(); setTimeout(() => c.run(), 30) }
  return (
    <div className="dlgbg" style={{ alignItems: 'flex-start', paddingTop: '12vh' }} onMouseDown={ev => ev.target === ev.currentTarget && onClose()}>
      <div className="dlg" style={{ width: 'min(560px,100%)', padding: 0, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', borderBottom: '1px solid #e2e8f0' }}>
          <Ic n="find" size={18} />
          <input ref={ref} value={q} onChange={e => setQ(e.target.value)} placeholder="Type a command… (table, bold, landscape, find, version, translate)" style={{ flex: 1, border: 0, outline: 0, font: 'inherit', fontSize: 15 }}
            onKeyDown={e => {
              if (e.key === 'Escape') onClose()
              else if (e.key === 'ArrowDown') { e.preventDefault(); setI(x => Math.min(list.length - 1, x + 1)) }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setI(x => Math.max(0, x - 1)) }
              else if (e.key === 'Enter' && list[i]) run(list[i])
            }} />
          <span style={{ fontSize: 11, color: '#94a3b8' }}>Esc</span>
        </div>
        <div style={{ maxHeight: 360, overflow: 'auto' }}>
          {!list.length && <div style={{ padding: 16, color: '#64748b' }}>No command matches.</div>}
          {list.map((c, n) => (
            <div key={c.label} onMouseEnter={() => setI(n)} onClick={() => run(c)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px', cursor: 'pointer', background: n === i ? '#eaf1ff' : '#fff' }}>
              <span style={{ width: 20, display: 'inline-flex', justifyContent: 'center', color: '#475569' }}>{c.ic ? <Ic n={c.ic} size={16} /> : '›'}</span>
              <span style={{ flex: 1, fontWeight: 600 }}>{c.label}</span>
              <span style={{ fontSize: 11.5, color: '#94a3b8' }}>{c.group}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Icon guide: lists every icon of the open ribbon tab with its name and what it does. Read from the ribbon itself, so it never goes out of date. */
export function IconGuide({ tabs, tab, setTab, onClose }) {
  const [groups, setGroups] = useState([])
  const [q, setQ] = useState('')
  useEffect(() => {
    const id = setTimeout(() => {
      const out = []
      document.querySelectorAll('.wsw .ribbon .grp').forEach(g => {
        const items = []
        g.querySelectorAll('button, label.clrb, select').forEach(el => {
          const tip = (el.getAttribute('title') || el.getAttribute('aria-label') || '').trim()
          const text = el.tagName === 'SELECT' ? '' : (el.querySelector('span')?.textContent || '').trim()
          const svg = el.querySelector('svg')?.outerHTML || ''
          const gl = el.querySelector('.gl')?.textContent || ''
          const name = text || tip
          if (!name && !tip) return
          items.push({ svg, gl, name: name || tip, tip: tip && tip !== name ? tip : '', box: el.tagName === 'SELECT' })
        })
        if (items.length) out.push({ name: g.querySelector('.nm')?.textContent || '', items })
      })
      setGroups(out)
    }, 30)
    return () => clearTimeout(id)
  }, [tab])
  const t = q.trim().toLowerCase()
  const shown = groups.map(g => ({ ...g, items: g.items.filter(i => !t || (i.name + ' ' + i.tip + ' ' + g.name).toLowerCase().includes(t)) })).filter(g => g.items.length)
  return (
    <div className="dlgbg" onMouseDown={ev => ev.target === ev.currentTarget && onClose()}>
      <div className="dlg" style={{ width: 'min(680px, 94vw)', maxHeight: '86vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <h3 style={{ margin: 0, flex: 1 }}>Icon guide</h3>
          <button type="button" className="act" onClick={onClose}>Close</button>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {tabs.map(x => <button key={x} type="button" className="chipb" style={x === tab ? { background: '#1e3a5f', color: '#fff' } : undefined} onClick={() => setTab(x)}>{x}</button>)}
        </div>
        <input className="inp" placeholder="Search an icon or what it does…" value={q} onChange={ev => setQ(ev.target.value)} style={{ marginBottom: 8 }} />
        <div style={{ overflow: 'auto', flex: 1 }}>
          {shown.map((g, gi) => (
            <div key={gi} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: '#64748b', marginBottom: 4 }}>{g.name}</div>
              {g.items.map((i, k) => (
                <div key={k} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '5px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span style={{ width: 34, height: 30, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: '1px solid #d3d9e4', borderRadius: 7, background: '#f8fafc', color: '#1e3a5f', flex: 'none', fontSize: 15, fontWeight: 800 }}>
                    {i.svg ? <span style={{ display: 'inline-flex' }} dangerouslySetInnerHTML={{ __html: i.svg }} /> : (i.gl || (i.box ? '▾' : '•'))}
                  </span>
                  <span style={{ flex: 1, fontSize: 13.5 }}><b>{i.name}</b>{i.tip ? <span style={{ color: '#475569' }}> — {i.tip}</span> : null}{i.box ? <span style={{ color: '#475569' }}> (drop-down box)</span> : null}</span>
                </div>
              ))}
            </div>
          ))}
          {!shown.length && <div style={{ color: '#64748b', padding: 12 }}>No icon matches.</div>}
        </div>
        <div style={{ fontSize: 12, color: '#64748b', marginTop: 6 }}>Tip: hold the mouse over any icon to see this help on the spot. Ctrl+K searches every command.</div>
      </div>
    </div>
  )
}
