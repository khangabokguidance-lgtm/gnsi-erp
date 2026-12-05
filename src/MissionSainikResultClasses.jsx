// MissionSainikResultClasses.jsx — "Old class division for results": the admin uploads the old class lists
// (Excel files with GCC No + Name of the Student, one per class) and switches them on; then the OMR, Mock marks and
// Student results screens put each listed student in that old class, even if the student has moved to a new class since.
import { useEffect, useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { supabase } from './supabase'
import { useSainikRoster, CLASS_LABELS } from './useSainikRoster'
import { RESULT_CLASSES_KEY, guessClassKey, parseClassSheet, matchReport, parseSetting } from './lib/resultClasses'
import { downloadCsv } from './lib/missionSainikExport'

const CLASSES = ['achiever', 'champion', 'leader'].map(key => ({ key, label: CLASS_LABELS[key] || key }))

export default function MissionSainikResultClasses({ isAdmin = false, setMsg, isMobile, who = '' }) {
  const roster = useSainikRoster({ photos: false })            // today's classes, to see who has moved
  const [cur, setCur] = useState(undefined)                     // the saved setting (undefined while loading)
  const [draft, setDraft] = useState(null)                      // files read, not saved yet: [{ file, key, list, error }]
  const [busy, setBusy] = useState(false), [open, setOpen] = useState(false)
  useEffect(() => { supabase.from('mission_sainik_settings').select('value').eq('key', RESULT_CLASSES_KEY).maybeSingle().then(({ data }) => setCur(parseSetting(data?.value))) }, [])

  const classesOfDraft = useMemo(() => {
    if (!draft) return null
    const c = {}; draft.filter(d => d.key && !d.error).forEach(d => { c[d.key] = [...(c[d.key] || []), ...d.list] }); return c
  }, [draft])
  const shown = classesOfDraft || cur?.classes || null
  const rep = useMemo(() => (shown && roster ? matchReport(roster, shown) : null), [shown, roster])

  const readFiles = async files => {
    const XLSX = await import('xlsx')
    const out = []
    for (const f of files) {
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' })
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' })
        const { list, error } = parseClassSheet(aoa)
        out.push({ file: f.name, key: guessClassKey(f.name, CLASSES), list, error: error || '' })
      } catch (e) { out.push({ file: f.name, key: '', list: [], error: e.message || String(e) }) }
    }
    setDraft(d => [...(d || []), ...out]); setOpen(true)
  }
  const write = async value => {
    setBusy(true)
    const { error } = await supabase.from('mission_sainik_settings').upsert({ key: RESULT_CLASSES_KEY, value: JSON.stringify(value), updated_by: who, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    setBusy(false)
    if (error) { setMsg?.('❌ ' + error.message); return false }
    setCur(value); window.dispatchEvent(new CustomEvent('gnsi:refresh'))   // the result screens load the classes again
    return true
  }
  const save = async () => {
    if (draft.some(d => !d.error && !d.key)) return setMsg?.('Choose the class of every file first.')
    if (await write({ on: true, at: new Date().toISOString(), by: who, classes: classesOfDraft })) { setDraft(null); setMsg?.('✅ Old class division saved and switched on for results') }
  }
  const toggle = async () => { if (await write({ ...cur, on: !cur.on })) setMsg?.(cur.on ? 'Results now use today’s classes' : '✅ Results now use the old class division') }
  const remove = async () => {
    if (!window.confirm('Remove the old class division? Results will use today’s classes.')) return
    const { error } = await supabase.from('mission_sainik_settings').delete().eq('key', RESULT_CLASSES_KEY)
    if (error) return setMsg?.('❌ ' + error.message)
    setCur(null); window.dispatchEvent(new CustomEvent('gnsi:refresh'))
  }
  const csv = () => downloadCsv('Old_class_division.csv', [['Old class', 'GCC No', 'Name'], ...Object.entries(shown || {}).flatMap(([k, l]) => l.map(x => [CLASS_LABELS[k] || k, x.g, x.n]))])

  const on = !!cur?.on
  const counts = shown ? Object.entries(shown).map(([k, l]) => `${CLASS_LABELS[k] || k} ${l.length}`).join(' · ') : ''
  return (
    <PremiumCard title="🗂 Old class division for results" subtitle="Students who moved to a new class still get their result in the class they were in. Upload the old class lists (Excel: GCC No + Name of the Student, one file per class).">
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
        {cur === undefined ? <span style={{ color: PX.sub }}>Loading…</span>
          : cur ? <span style={{ padding: '4px 12px', borderRadius: 99, fontWeight: 800, background: on ? '#e9f7ef' : '#f1f3f7', color: on ? '#0f7a4c' : PX.sub }}>{on ? '● In use for results' : '○ Off — results use today’s classes'} · {counts}</span>
            : <span style={{ color: PX.sub }}>Not set — results use today’s classes.</span>}
        {rep && !draft && <span style={{ color: PX.sub, fontSize: 12.5 }}>{rep.matched} of {rep.listed} found in the list · {rep.moved.length} in a different class today</span>}
        {cur && <button type="button" className="px-hbtn" onClick={() => setOpen(o => !o)}>{open ? 'Hide details' : 'Details'}</button>}
        {cur && <button type="button" className="px-hbtn" onClick={csv}>⬇ CSV</button>}
        {isAdmin && <label className="px-btn gold" style={{ cursor: 'pointer' }}>⬆ Upload class lists<input type="file" accept=".xls,.xlsx,.csv" multiple hidden onChange={e => { readFiles([...e.target.files]); e.target.value = '' }} /></label>}
        {isAdmin && cur && <button type="button" className="px-btn ghost" disabled={busy} onClick={toggle}>{on ? 'Switch off' : 'Switch on'}</button>}
        {isAdmin && cur && <button type="button" className="px-hbtn" disabled={busy} onClick={remove}>🗑 Remove</button>}
      </div>

      {draft && <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: '#f6f8fc', border: `1px solid ${PX.line}` }}>
        <b style={{ color: PX.navy, fontSize: 13.5 }}>Files read — check the class of each, then save</b>
        {draft.map((d, i) => <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8, fontSize: 13 }}>
          <span style={{ minWidth: isMobile ? 0 : 220, fontWeight: 700 }}>📄 {d.file.replace(/^[0-9a-f]{6,}-/i, '')}</span>
          {d.error ? <span style={{ color: '#b42318' }}>❌ {d.error}</span> : <>
            <span>{d.list.length} students →</span>
            <select className="px-input" style={{ width: 'auto' }} value={d.key} onChange={e => setDraft(x => x.map((y, j) => (j === i ? { ...y, key: e.target.value } : y)))}><option value="">Choose the class…</option>{CLASSES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select></>}
          <button type="button" className="px-hbtn" onClick={() => setDraft(x => { const n = x.filter((_, j) => j !== i); return n.length ? n : null })}>✕</button>
        </div>)}
        {rep && <div style={{ fontSize: 12.5, color: PX.sub, marginTop: 8 }}>{rep.matched} of {rep.listed} students found in the student list · {rep.moved.length} are in a different class today and will get their result in the old class{rep.notFound.length ? ` · ⚠ ${rep.notFound.length} not found` : ''}{rep.differs.length ? ` · ⚠ ${rep.differs.length} GCC with a different name` : ''}.</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" className="px-btn gold" disabled={busy || !classesOfDraft || !Object.keys(classesOfDraft).length} onClick={save}>{busy ? 'Saving…' : `💾 Save ${cur ? '(replaces the saved lists)' : 'and use for results'}`}</button>
          <button type="button" className="px-hbtn" onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </div>}

      {open && rep && <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, minmax(0, 1fr))', gap: 10, fontSize: 12.5 }}>
        <div><b style={{ color: PX.navy }}>In a different class today ({rep.moved.length})</b><div style={{ maxHeight: 200, overflow: 'auto', marginTop: 4, lineHeight: 1.6 }}>{rep.moved.map(s => <div key={s.id}>{s.name} <small style={{ color: PX.sub }}>({s.gcc || '—'}) {s.batch} → <b>{CLASS_LABELS[s.to] || s.to}</b></small></div>)}{!rep.moved.length && '—'}</div></div>
        <div><b style={{ color: '#8a5a00' }}>Not found in the student list ({rep.notFound.length})</b><div style={{ maxHeight: 200, overflow: 'auto', marginTop: 4, lineHeight: 1.6 }}>{rep.notFound.map((x, i) => <div key={i}>{x.n} <small style={{ color: PX.sub }}>({x.g || '—'}) · {CLASS_LABELS[x.key] || x.key}</small></div>)}{!rep.notFound.length && '—'}</div></div>
        <div><b style={{ color: '#b42318' }}>GCC with a different name ({rep.differs.length})</b><div style={{ maxHeight: 200, overflow: 'auto', marginTop: 4, lineHeight: 1.6 }}>{rep.differs.map(s => <div key={s.id}>{s.name} <small style={{ color: PX.sub }}>({s.gcc})</small></div>)}{!rep.differs.length && '—'}</div></div>
      </div>}
    </PremiumCard>
  )
}
