// MissionSainikResultClasses.jsx — "Old class division for results": the admin uploads the old class lists
// (Excel files with GCC No + Name of the Student, one per class) and switches them on; then the OMR, Mock marks and
// Student results screens put each listed student in that old class, even if the student has moved to a new class since.
import { mirrorStudentsToAdmissions } from './admissionMirror'
import { announceStudentsUpdated } from './studentsSync'
import { useEffect, useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { supabase } from './supabase'
import { useSainikRoster, CLASS_LABELS } from './useSainikRoster'
import { RESULT_CLASSES_KEY, guessClassKey, parseClassSheet, matchReport, parseSetting, oldClassFinder, placeStudents, splitByMarks, previousClasses, studentKey } from './lib/resultClasses'
import { loadAll } from './lib/mockTestStore'
import { withOnlyOmr, keyOf } from './lib/missionSainikExam'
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

  // ── Combined course students: each into Achiever, Champion or Leader for results ──
  const [cOpen, setCOpen] = useState(false), [picks, setPicks] = useState(null), [marks, setMarks] = useState(null), [testSel, setTestSel] = useState('')
  const combined = useMemo(() => (roster || []).filter(s => s.group === 'combined'), [roster])
  const findOld = useMemo(() => oldClassFinder(cur?.classes || {}), [cur])
  // students not placed yet start in their PREVIOUS class (the latest Achiever / Champion / Leader they were saved in)
  const fillPrevious = m => { const prev = previousClasses(m); setPicks(p => Object.fromEntries(Object.entries(p || {}).map(([id, v]) => { if (v) return [id, v]; const s = combined.find(x => String(x.id) === String(id)); return [id, (s && prev.get(studentKey(s.gcc, s.name))) || ''] }))) }
  const startCombined = () => {
    setPicks(Object.fromEntries(combined.map(s => [s.id, findOld(s)?.key || ''])))
    setCOpen(true)
    if (marks) fillPrevious(marks)
    else loadAll().then(r => { const m = withOnlyOmr(r).rows; setMarks(m); fillPrevious(m) }).catch(() => setMarks([]))
  }
  const testsWithMarks = useMemo(() => {
    if (!marks) return []
    const ck = new Set(combined.map(s => keyOf({ gcc_no: s.gcc, student_name: s.name })))
    const m = new Map()
    for (const r of marks) if (ck.has(keyOf(r))) { const k = `${r.series}|${r.test_no}`; m.set(k, { k, label: `${r.test_name || r.series + ' · Test ' + r.test_no}`, n: (m.get(k)?.n || 0) + 1, date: r.test_date || '' }) }
    return [...m.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.k.localeCompare(a.k))
  }, [marks, combined])
  const autoSplit = () => {
    const t = testSel || testsWithMarks[0]?.k
    if (!t) return setMsg?.('No OMR marks of the Combined students yet.')
    const [series, no] = t.split('|')
    const byKey = new Map(marks.filter(r => r.series === series && String(r.test_no) === no).map(r => [keyOf(r), Number(r.total) || 0]))
    const totals = new Map(combined.map(s => [s.id, byKey.get(keyOf({ gcc_no: s.gcc, student_name: s.name }))]).filter(x => x[1] != null))
    const res = splitByMarks(combined, totals, ['achiever', 'champion', 'leader'])
    setPicks(p => ({ ...p, ...Object.fromEntries(res.filter(x => x.key).map(x => [x.s.id, x.key])) }))
    setMsg?.(`Split by marks: ${totals.size} students — top third Achiever, middle Champion, rest Leader. Check and save.`)
  }
  // ⬆ the old class Excel files read right here: every Combined student found in them is set to that class at once,
  // and the whole lists are kept with the placements when saved
  const [panelLists, setPanelLists] = useState(null)
  const fillFromFiles = async files => {
    const XLSX = await import('xlsx')
    const lists = {}, bad = []
    for (const f of files) {
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' })
        const { list, error } = parseClassSheet(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }))
        const key = guessClassKey(f.name, CLASSES)
        if (error || !key) { bad.push(f.name.replace(/^[0-9a-f]{6,}-/i, '')); continue }
        lists[key] = [...(lists[key] || []), ...list]
      } catch { bad.push(f.name) }
    }
    const find = oldClassFinder(lists)
    setPicks(p => Object.fromEntries(Object.entries(p || {}).map(([id, v]) => { const st = combined.find(x => String(x.id) === String(id)); const k = st && find(st)?.key; return [id, k || v] })))
    setPanelLists(l => { const m = { ...(l || {}) }; for (const [k, v] of Object.entries(lists)) m[k] = [...(m[k] || []), ...v]; return m })
    setMsg?.(`⬆ ${Object.values(lists).reduce((a, l) => a + l.length, 0)} students read from ${files.length - bad.length} file${files.length - bad.length === 1 ? '' : 's'}${bad.length ? ` · ❌ class not recognised: ${bad.join(', ')} (name the file ACHIEVER / CHAMPION / LEADER)` : ''}. Check and save.`)
  }
  const mergeLists = (a, b) => { const m = Object.fromEntries(Object.entries(a || {}).map(([k, l]) => [k, [...l]])); for (const [k, l] of Object.entries(b || {})) { const have = new Set((m[k] || []).map(x => x.g || x.n)); m[k] = [...(m[k] || []), ...l.filter(x => !have.has(x.g || x.n))] } return m }
  const saveCombined = async () => {
    const list = combined.map(s => ({ s, key: picks[s.id] || '' }))
    const value = { on: true, at: new Date().toISOString(), by: who, ...(cur || {}), classes: placeStudents(mergeLists(cur?.classes || {}, panelLists), list) }
    value.on = true
    if (await write(value)) { setCOpen(false); setMsg?.(`✅ ${list.filter(x => x.key).length} Combined students placed for results`) }
  }
  const pickCount = k => Object.values(picks || {}).filter(v => v === k).length

  // ── 📝 write the placements into Students: Combined (and other non-Sainik) students placed in Achiever / Champion / Leader get
  // course Sainik and that batch. Their old course and batch are kept (mission_sainik_settings 'class_move_backup') so it can be undone.
  const BACKUP_KEY = 'class_move_backup'
  const [dbOpen, setDbOpen] = useState(false), [backup, setBackup] = useState(null)
  useEffect(() => { supabase.from('mission_sainik_settings').select('value').eq('key', BACKUP_KEY).maybeSingle().then(({ data }) => { try { setBackup(JSON.parse(data?.value || 'null')) } catch { setBackup(null) } }) }, [])
  const toMove = useMemo(() => (roster || []).filter(s => !['achiever', 'champion', 'leader'].includes(s.batchKey)).map(s => ({ s, key: findOld(s)?.key })).filter(x => ['achiever', 'champion', 'leader'].includes(x.key)), [roster, findOld])
  const writeDb = async () => {
    if (!toMove.length) return
    const n = k => toMove.filter(x => x.key === k).length
    if (!window.confirm(`Update ${toMove.length} students in the Students database?\n\nAchiever ${n('achiever')} · Champion ${n('champion')} · Leader ${n('leader')}\n\nTheir course becomes "Sainik" and their batch the class shown. They will no longer be in the Combined course (Navodaya lists, fees by course and every other module follow the new course).\n\nTheir old course and batch are kept, so this can be undone with "↶ Undo".`)) return
    setBusy(true)
    const prev = { at: new Date().toISOString(), by: who, rows: [...(backup?.rows || [])] }
    try {
      let done = 0
      for (const { s, key } of toMove) {
        if (!prev.rows.some(r => r.id === s.id)) prev.rows.push({ id: s.id, name: s.name, course: s.raw?.course ?? null, batch: s.raw?.batch ?? null, class_name: s.raw?.class_name ?? null })
        const saved = await supabase.from('mission_sainik_settings').upsert({ key: BACKUP_KEY, value: JSON.stringify(prev), updated_by: who, updated_at: new Date().toISOString() }, { onConflict: 'key' })
        if (saved.error) throw new Error(`The undo copy could not be saved (${saved.error.message})`)
        const { error } = await supabase.from('students').update({ course: 'Sainik', batch: CLASS_LABELS[key] || key }).eq('id', s.id)
        if (error) throw new Error(`${s.name}: ${error.message}`)
        await mirrorStudentsToAdmissions([s.id], { course: 'Sainik', batch: CLASS_LABELS[key] || key })
        done++
      }
      setBackup(prev); setDbOpen(false)
      setMsg?.(`✅ ${done} students updated in Students (course Sainik, batch Achiever / Champion / Leader)`)
      announceStudentsUpdated({ type: 'course_batch_change' })
      window.dispatchEvent(new CustomEvent('gnsi:refresh'))
    } catch (e) { setBackup(prev); setMsg?.('❌ Stopped: ' + (e.message || e) + ' — the students before this one were updated; press Update again to finish.') }
    setBusy(false)
  }
  const undoDb = async () => {
    if (!backup?.rows?.length || !window.confirm(`Put ${backup.rows.length} students back in their old course and batch?`)) return
    setBusy(true)
    try {
      for (const r of backup.rows) { const { error } = await supabase.from('students').update({ course: r.course, batch: r.batch, class_name: r.class_name }).eq('id', r.id); if (error) throw new Error(`${r.name}: ${error.message}`); await mirrorStudentsToAdmissions([r.id], { course: r.course, batch: r.batch, class_name: r.class_name }) }
      await supabase.from('mission_sainik_settings').delete().eq('key', BACKUP_KEY)
      setBackup(null); setMsg?.(`↶ ${backup.rows.length} students are back in their old course and batch`)
      announceStudentsUpdated({ type: 'course_batch_change' })
      window.dispatchEvent(new CustomEvent('gnsi:refresh'))
    } catch (e) { setMsg?.('❌ Undo stopped: ' + (e.message || e)) }
    setBusy(false)
  }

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
        {isAdmin && toMove.length > 0 && <button type="button" className="px-btn gold" disabled={busy} onClick={() => setDbOpen(o => !o)} title="Write these classes into the Students database">📝 Update Students database ({toMove.length})</button>}
        {isAdmin && backup?.rows?.length > 0 && <button type="button" className="px-hbtn" disabled={busy} onClick={undoDb} title={`Updated ${new Date(backup.at).toLocaleString('en-GB')}`}>↶ Undo database update ({backup.rows.length})</button>}
        {isAdmin && combined.length > 0 && <button type="button" className="px-btn ghost" onClick={() => (cOpen ? setCOpen(false) : startCombined())}>🔀 Combined students ({combined.length}) → Achiever / Champion / Leader</button>}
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

      {dbOpen && <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: '#fff8ec', border: '1px solid #f0c27a' }}>
        <b style={{ color: '#8a5a00', fontSize: 13.5 }}>📝 These {toMove.length} students will be changed in Students: course → Sainik, batch → the class shown</b>
        <div style={{ maxHeight: 260, overflow: 'auto', marginTop: 8, display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '2px 16px', fontSize: 12.5 }}>
          {toMove.map(({ s, key }) => <div key={s.id}>{s.name} <small style={{ color: PX.sub }}>({s.gcc || '—'}) {s.batch} → <b style={{ color: PX.navy }}>{CLASS_LABELS[key]}</b></small></div>)}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="px-btn gold" disabled={busy} onClick={writeDb}>{busy ? '⏳ Updating…' : `✅ Update ${toMove.length} students`}</button>
          <button type="button" className="px-hbtn" onClick={() => setDbOpen(false)}>Cancel</button>
          <span style={{ fontSize: 12, color: PX.sub }}>Their old course and batch are kept — “↶ Undo” puts them back.</span>
        </div>
      </div>}

      {cOpen && picks && <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: '#f6f8fc', border: `1px solid ${PX.line}` }}>
        <b style={{ color: PX.navy, fontSize: 13.5 }}>Combined course students — the class each gets the result in</b>
        {!cur?.classes && !panelLists && <div style={{ margin: '8px 0', padding: '9px 12px', borderRadius: 10, background: '#fff8d6', border: '1px solid #e6c84a', fontSize: 13, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          No old class list is saved yet, so no one is placed. Load the ACHIEVER, CHAMPION and LEADER Excel files and every Combined student in them is placed at once:
          <label className="px-btn gold" style={{ cursor: 'pointer' }}>⬆ Fill from the old class Excel files<input type="file" accept=".xls,.xlsx,.csv" multiple hidden onChange={e => { fillFromFiles([...e.target.files]); e.target.value = '' }} /></label>
        </div>}
        {(cur?.classes || panelLists) && <label className="px-hbtn" style={{ cursor: 'pointer', display: 'inline-block', margin: '6px 0' }}>⬆ Fill from Excel files<input type="file" accept=".xls,.xlsx,.csv" multiple hidden onChange={e => { fillFromFiles([...e.target.files]); e.target.value = '' }} /></label>}
        <div style={{ fontSize: 12, color: PX.sub, margin: '4px 0 8px' }}>Only for results (OMR, Mock marks, Student results): their course in Students does not change. Achiever {pickCount('achiever')} · Champion {pickCount('champion')} · Leader {pickCount('leader')} · not placed {combined.length - pickCount('achiever') - pickCount('champion') - pickCount('leader')}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10, fontSize: 12.5 }}>
          <span style={{ fontWeight: 700, color: PX.sub }}>Split by marks of</span>
          <select className="px-input" style={{ width: 'auto' }} value={testSel} onChange={e => setTestSel(e.target.value)} disabled={!marks}>{!marks ? <option>Loading marks…</option> : testsWithMarks.length ? testsWithMarks.map(t => <option key={t.k} value={t.k}>{t.label} · {t.n} students</option>) : <option value="">No marks yet</option>}</select>
          <button type="button" className="px-hbtn" disabled={!testsWithMarks.length} onClick={autoSplit}>⚡ Top third Achiever · middle Champion · rest Leader</button>
          <span style={{ color: PX.sub }}>Put all in</span>{CLASSES.map(c => <button key={c.key} type="button" className="px-hbtn" onClick={() => setPicks(Object.fromEntries(combined.map(s => [s.id, c.key])))}>{c.label}</button>)}
        </div>
        <div style={{ maxHeight: 360, overflow: 'auto', display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: '4px 16px' }}>
          {combined.map(s => <div key={s.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, padding: '3px 0', borderBottom: `1px dashed ${PX.line}` }}>
            <span style={{ flex: 1, minWidth: 0 }}><b>{s.name}</b> <small style={{ color: PX.sub }}>{s.gcc || '—'} · {s.batchNow || s.batch}</small></span>
            <div style={{ display: 'flex', gap: 3 }}>{CLASSES.map(c => <button key={c.key} type="button" onClick={() => setPicks(p => ({ ...p, [s.id]: p[s.id] === c.key ? '' : c.key }))} style={{ padding: '3px 9px', borderRadius: 99, fontSize: 11.5, fontWeight: 800, cursor: 'pointer', border: `1.5px solid ${picks[s.id] === c.key ? PX.navy : PX.line}`, background: picks[s.id] === c.key ? PX.navy : '#fff', color: picks[s.id] === c.key ? '#fff' : PX.navy }}>{c.label[0]}{isMobile ? '' : c.label.slice(1)}</button>)}</div>
          </div>)}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" className="px-btn gold" disabled={busy} onClick={saveCombined}>{busy ? 'Saving…' : '💾 Save and use for results'}</button>
          <button type="button" className="px-hbtn" onClick={() => setCOpen(false)}>Cancel</button>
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
