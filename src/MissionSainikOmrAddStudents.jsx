// MissionSainikOmrAddStudents.jsx — sheets in an OMR scan whose student is not in the list: add them as new students.
// Each one gets a class guessed from the other sheets (same section first, then the whole scan) that the person can change;
// the GCC number is checked against Students first so nobody is added twice. Admin only.
import { announceStudentsUpdated } from './studentsSync'
import { useEffect, useMemo, useState } from 'react'
import { PX } from './premiumUI'
import { supabase } from './supabase'
import { classesOf, suggestClass, newStudentRow, tidyName } from './lib/omrNewStudents'
import { suggestStudents } from './lib/omrFix'
import { sameName } from './lib/resultClasses'
import { guestRow, sainikRow } from './lib/missionSainikStudents'

export default function MissionSainikOmrAddStudents({ list, sheets, studentOf, roster, preferKey = '', onClose, onAdded, onMatch, setMsg, isMobile, saveGuests = null, onlyClasses = null }) {
  // Mission Sainik: results are given out in Achiever, Champion and Leader only, so a student can only be put in one of them
  const classes = useMemo(() => classesOf(roster).filter(c => c.raw && (!onlyClasses || onlyClasses.includes(c.key))), [roster, onlyClasses])
  const [form, setForm] = useState(() => Object.fromEntries(list.map(r => {
    const g = suggestClass(r, sheets, studentOf, classes, { preferKey })
    return [r.id, { on: true, own: !onlyClasses, name: tidyName(r.name), gcc: /^\d+$/.test(r.roll || '') ? r.roll : '', cls: g.key, why: g.why, err: '' }]
  })))
  const [busy, setBusy] = useState(false)
  // a GCC number that is already a student (e.g. a Navodaya student who sat this test): no new student is made —
  // the student is put in this list instead, in their own class (or the class chosen for the result)
  const [found, setFound] = useState({})     // gcc → student row from Students
  const gccKey = list.map(r => (form[r.id]?.gcc || '').replace(/^0+(?=\d)/, '')).join(',')
  useEffect(() => {
    const gccs = [...new Set(gccKey.split(',').filter(Boolean).flatMap(g => [Number(g), g, g.padStart(4, '0')]))]
    if (!gccs.length) return undefined
    let on = true
    const t = setTimeout(() => {
      supabase.from('students').select('id,name,gcc_no,admission_no,phone,course,batch,class_name,status').in('gcc_no', gccs)
        .then(({ data, error }) => { if (on) { if (error) setMsg?.('❌ Could not look up the GCC numbers: ' + error.message); setFound(Object.fromEntries((data || []).map(x => [String(x.gcc_no).replace(/^0+(?=\d)/, ''), x]))) } })
    }, 350)
    return () => { on = false; clearTimeout(t) }
  }, [gccKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const existingOf = r => { const v = form[r.id], g = String(v?.gcc || '').replace(/^0+(?=\d)/, ''); const x = g && found[g]; return x && sameName(v.name, x.name) ? x : null }
  const inList = x => (roster || []).some(s => s.id === x.id)
  const put = (id, p) => setForm(f => ({ ...f, [id]: { ...f[id], ...p, err: '' } }))
  const chosen = list.filter(r => form[r.id]?.on)
  const setAll = key => setForm(f => Object.fromEntries(Object.entries(f).map(([id, v]) => [id, { ...v, cls: key, own: false, why: 'chosen for all' }])))

  const save = async () => {
    // already students: into this list (no new student)
    const olds = chosen.map(r => ({ r, v: form[r.id], x: existingOf(r) })).filter(p => p.x)
    const fresh = chosen.filter(r => !existingOf(r))
    const plans = fresh.map(r => { const v = form[r.id]; return { r, v, ...newStudentRow({ name: v.name, gcc: v.gcc, cls: classes.find(c => c.key === v.cls) }) } })
    const bad = plans.filter(p => p.error)
    if (bad.length) { setForm(f => { const n = { ...f }; bad.forEach(p => { n[p.r.id] = { ...n[p.r.id], err: p.error } }); return n }); return }
    if (!plans.length && !olds.length) return
    setBusy(true)
    let done = []
    if (olds.length) {
      const keyFor = p => (p.v.own ? '' : p.v.cls)
      const movers = olds.filter(p => !p.v.own && p.v.move && classes.find(x => x.key === p.v.cls)?.raw)
      const entries = olds.map(p => { const k = keyFor(p), c = classes.find(x => x.key === k); return { sheetId: p.r.id, move: movers.includes(p), to: c, student: guestRow(p.x, k, c?.label) } })
      if (!window.confirm(`${olds.length} sheet${olds.length === 1 ? ' is' : 's are'} of student${olds.length === 1 ? '' : 's'} already in Students. Put ${olds.length === 1 ? 'this student' : 'them'} in the Mission Sainik list?\n\n${entries.slice(0, 12).map(e => `• ${e.student.name} · GCC ${e.student.gcc} (${e.student.ownClass}) → ${e.move ? `COURSE CHANGED to ${e.to.raw.course || ''} · ${e.to.label}` : `result in ${e.student.batch}`}`).join('\n')}`)) { setBusy(false); return }
      try {
        // 🔁 change course: the student moves to the chosen class in Students (course and batch), so they are in it everywhere
        for (const e of entries.filter(x => x.move)) {
          const p = olds.find(o => o.r.id === e.sheetId)
          const upd = { course: e.to.raw.course || null, batch: e.to.raw.batch || null, ...(e.to.raw.class_name ? { class_name: e.to.raw.class_name } : {}) }
          const { data: u, error } = await supabase.from('students').update(upd).eq('id', p.x.id).select('id,name,gcc_no,admission_no,phone,course,batch,class_name,status').single()
          if (error) throw error
          e.student = sainikRow(u) || guestRow(u)
        }
        if (entries.some(x => x.move)) announceStudentsUpdated({ type: 'course_batch_change' })
        const stay = entries.filter(x => !x.move).map(x => olds.find(o => o.r.id === x.sheetId))
        if (saveGuests && stay.length) await saveGuests(stay.map(p => ({ id: p.x.id, key: keyFor(p) })))
      } catch (e) { setMsg?.('❌ Could not keep them in the list: ' + (e.message || e)); setBusy(false); return }
      done = entries
      if (!plans.length) { onAdded(done); setMsg?.(`✅ ${done.length} student${done.length === 1 ? '' : 's'} put in the list (already in Students)${saveGuests ? '' : ' for this scan'}`); setBusy(false); onClose(); return }
    }
    try {
      // a GCC number already in Students (in any course, active or not) must not be used again
      const gccs = [...new Set(plans.map(p => p.row.gcc_no).filter(v => v != null))]
      const taken = new Map()
      if (gccs.length) {
        const { data, error } = await supabase.from('students').select('gcc_no,name,batch,course,status').in('gcc_no', gccs)
        if (error) throw error
        ;(data || []).forEach(s => taken.set(Number(s.gcc_no), s))
      }
      const twice = new Map(); plans.forEach(p => p.row.gcc_no != null && twice.set(p.row.gcc_no, (twice.get(p.row.gcc_no) || 0) + 1))
      const clash = plans.filter(p => p.row.gcc_no != null && (taken.has(p.row.gcc_no) || twice.get(p.row.gcc_no) > 1))
      if (clash.length) {
        setForm(f => { const n = { ...f }; clash.forEach(p => { const t = taken.get(p.row.gcc_no); n[p.r.id] = { ...n[p.r.id], err: t ? `GCC ${p.row.gcc_no} is already ${t.name} (${[t.course, t.batch, t.status].filter(Boolean).join(', ')}) — match the sheet to that student or change the GCC` : `GCC ${p.row.gcc_no} is typed twice` } }); return n })
        setBusy(false); return
      }
      if (!window.confirm(`Add ${plans.length} new student${plans.length === 1 ? '' : 's'} to Students?\n\n${plans.slice(0, 12).map(p => `• ${p.row.name}${p.row.gcc_no != null ? ' · GCC ' + p.row.gcc_no : ''} → ${classes.find(c => c.key === p.v.cls)?.label}`).join('\n')}${plans.length > 12 ? '\n…' : ''}`)) { setBusy(false); return }
      const { data, error } = await supabase.from('students').insert(plans.map(p => p.row)).select('id,name,gcc_no,phone,course,batch,class_name,status')
      if (error) throw error
      // as roster entries, so the scan matches them at once
      const added = (data || []).map((s, i) => {
        const p = plans.find(x => x.row.name === s.name && x.row.gcc_no === s.gcc_no) || plans[i]
        const c = classes.find(x => x.key === p.v.cls), sample = (roster || []).find(x => (x.batchKey || String(x.batch || '').toLowerCase()) === c.key) || {}
        return { sheetId: p.r.id, student: { ...sample, id: s.id, name: s.name, gcc: s.gcc_no != null ? String(s.gcc_no) : '', phone: '', status: 'Active', photo: '', photoPath: '', admissionNo: '', raw: c.raw } }
      })
      onAdded([...done, ...added])
      setMsg?.(`✅ ${added.length} new student${added.length === 1 ? '' : 's'} added to Students${done.length ? ` · ${done.length} already in Students put in the list` : ''}`)
      onClose()
    } catch (e) { setMsg?.('❌ Could not add: ' + (e.message || e)) }
    setBusy(false)
  }

  const cell = { padding: '6px 6px', verticalAlign: 'top' }
  return (
    <div role="dialog" aria-modal="true" aria-label="Add new students" style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(11,30,61,.45)', display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 20 }} onClick={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
      <div style={{ background: '#fff', borderRadius: isMobile ? '18px 18px 0 0' : 18, width: 'min(980px, 100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column', boxShadow: '0 20px 60px rgba(0,0,0,.25)' }}>
        <div style={{ padding: '14px 18px', borderBottom: `1px solid ${PX.line}` }}>
          <b style={{ fontSize: 17, color: PX.navy }}>➕ New students found in the OMR scan</b>
          <div style={{ fontSize: 12.5, color: PX.sub, marginTop: 3 }}>These sheets match no student in the list. Check the name and GCC number, choose the class (a class is suggested from the other sheets), then add them. A sheet that belongs to a student already in the list should be matched instead.</div>
          {classes.length > 1 && <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 12.5, fontWeight: 700, color: PX.sub, marginTop: 8 }}>Put all in
            <select className="px-input" style={{ width: 'auto' }} value="" onChange={e => e.target.value && setAll(e.target.value)}><option value="">— choose —</option>{classes.map(c => <option key={c.key} value={c.key}>{c.label} · {c.n}</option>)}</select></label>}
        </div>
        <div style={{ overflow: 'auto', padding: '6px 12px' }}>
          {!classes.length ? <div style={{ padding: 16, color: PX.warn }}>The class list is not loaded yet — try again in a moment.</div> : (
            <table className={'oas' + (isMobile ? ' m' : '')} style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              {isMobile && <style>{`.oas.m thead{display:none}.oas.m tr{display:grid;grid-template-columns:30px minmax(0,1fr);gap:6px 10px;padding:12px 2px}.oas.m td{display:block;padding:0!important;max-width:none!important}.oas.m td:first-child{grid-row:1/span 4;padding-top:4px!important}.oas.m td[data-l]::before{content:attr(data-l);display:block;font-size:11px;font-weight:800;color:#5d6b82;letter-spacing:.04em;margin-bottom:3px}.oas.m input.px-input,.oas.m select.px-input{width:100%!important;min-width:0!important;box-sizing:border-box}.oas.m img{width:100%!important;max-height:90px!important}`}</style>}
              <thead><tr style={{ textAlign: 'left', color: PX.sub, fontSize: 11.5 }}><th style={cell}>Add</th><th style={cell}>Sheet</th><th style={cell}>Name</th><th style={cell}>GCC no.</th><th style={cell}>Class</th></tr></thead>
              <tbody>
                {list.map(r => {
                  const v = form[r.id], sg = suggestStudents(roster || [], { roll: r.roll, name: r.name }, 1)[0]
                  return (
                    <tr key={r.id} style={{ borderTop: `1px solid ${PX.line}`, opacity: v.on ? 1 : .5 }}>
                      <td style={cell}><input type="checkbox" checked={v.on} onChange={e => put(r.id, { on: e.target.checked })} aria-label="Add this student" /></td>
                      <td style={{ ...cell, maxWidth: 170 }}>
                        {r.thumb && <img src={r.thumb} alt="" style={{ width: 120, maxHeight: 60, objectFit: 'cover', objectPosition: 'top', borderRadius: 6, border: `1px solid ${PX.line}`, display: 'block', marginBottom: 3 }} />}
                        <small style={{ color: PX.sub }}>{r.label} · roll {r.roll || '—'}{r.section ? ` · section ${r.section}` : ''}</small>
                        {sg?.name && <div style={{ marginTop: 4, fontSize: 11.5 }}>Maybe <b>{sg.name}</b> ({sg.gcc || 'no GCC'}, {sg.batch})? <button type="button" className="px-hbtn" style={{ fontSize: 11 }} onClick={() => { onMatch(r.id, sg); put(r.id, { on: false }) }}>Match</button></div>}
                      </td>
                      <td style={cell} data-l="Name"><input className="px-input" value={v.name} onChange={e => put(r.id, { name: e.target.value })} aria-label="Name" style={{ minWidth: 150 }} /></td>
                      <td style={cell} data-l="GCC no."><input className="px-input" value={v.gcc} inputMode="numeric" onChange={e => put(r.id, { gcc: e.target.value.replace(/\D/g, '') })} aria-label="GCC number" style={{ width: 90 }} /></td>
                      <td style={cell} data-l="Class">
                        {(() => { const x = existingOf(r); return x ? <>
                          <select className="px-input" value={v.own === false || onlyClasses ? v.cls : ''} onChange={e => put(r.id, e.target.value ? { own: false, cls: e.target.value } : { own: true })} aria-label="Class for the result">
                            {!onlyClasses && <option value="">Own class · {guestRow(x).ownClass}</option>}{classes.map(c => <option key={c.key} value={c.key}>Result in {c.label}</option>)}</select>
                          {v.own === false && classes.find(c => c.key === v.cls)?.raw && <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, fontWeight: 700, color: v.move ? '#8a5a00' : PX.sub, marginTop: 4 }}>
                            <input type="checkbox" checked={!!v.move} onChange={e => put(r.id, { move: e.target.checked })} />
                            🔁 Change course in Students to {classes.find(c => c.key === v.cls).raw.course || ''} · {classes.find(c => c.key === v.cls).label}</label>}
                          <div style={{ fontSize: 11.5, color: '#0f7a4c', fontWeight: 700, marginTop: 3 }}>✓ Already a student: {x.name} ({[x.course, x.batch].filter(Boolean).join(', ')}){v.move ? ' — will move to this course and class' : inList(x) ? '' : ' — will be put in this list, no new student is made'}</div>
                        </> : <>
                          <select className="px-input" value={v.cls} onChange={e => put(r.id, { cls: e.target.value, why: '' })} aria-label="Class">{classes.map(c => <option key={c.key} value={c.key}>{c.label} · {c.n}</option>)}</select>
                          {v.why && <div style={{ fontSize: 11, color: PX.sub, marginTop: 2 }}>💡 {v.why}</div>}
                          {(() => { const g = String(v.gcc || '').replace(/^0+(?=\d)/, ''), y = g && found[g]; return y ? <div style={{ fontSize: 11.5, color: '#b42318', fontWeight: 700, marginTop: 2 }}>GCC {g} is {y.name} — a different name. Check the GCC.</div> : null })()}
                        </> })()}
                        {v.err && <div style={{ fontSize: 11.5, color: '#b42318', fontWeight: 700, marginTop: 2 }}>{v.err}</div>}
                      </td>
                    </tr>)
                })}
              </tbody>
            </table>)}
        </div>
        <div style={{ padding: '12px 18px', borderTop: `1px solid ${PX.line}`, display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="px-hbtn" disabled={busy} onClick={onClose}>Cancel</button>
          <button type="button" className="px-btn gold" disabled={busy || !chosen.length || !classes.length} onClick={save}>{busy ? '⏳ Adding…' : (() => { const o = chosen.filter(r => existingOf(r)).length, n = chosen.length - o; return [n ? `➕ Add ${n} new` : '', o ? `✓ ${o} existing${chosen.some(r => existingOf(r) && form[r.id].move) ? ' (course change)' : ''}` : ''].filter(Boolean).join(' · ') || 'Add' })()}</button>
        </div>
      </div>
    </div>)
}
