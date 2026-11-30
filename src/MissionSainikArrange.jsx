// MissionSainikArrange.jsx — Exam arrangement for the Mission Sainik mock tests: rooms, automatic seat allocation (by roll, name, mixed batches or
// random), manual seat moves, invigilator duty, a checklist of problems, and printouts (seating plan, door list, attendance sheets, duty chart, CSV).
// The plan of each test is saved as one setting ("arrange:<kind>:<test>"), so it is shared with everyone who opens this screen.
import { Fragment, useEffect, useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { useSainikRoster } from './useSainikRoster'
import { filterRoster, rosterCounts } from './lib/missionSainikStudents'
import { EXAM_KINDS } from './lib/missionSainikExam'
import { MODES, readPlan, newRoom, capacityOf, totalCapacity, allocate, moveStudent, autoDuty, checkPlan, planToCsv, seatsOf, parseSeat, seatLabel, roomOfStudent, blockKey, attendanceSummary, copyPlan } from './lib/missionSainikSeating'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmtDay = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const short = n => String(n || '').split(/\s+/).map((w, i, a) => (i === 0 || i === a.length - 1 ? w : w[0] + '.')).join(' ')
const LEVEL = { ok: ['#e6f5ec', '#0f7a4c', '✅'], info: ['#eef4ff', '#1d4ed8', 'ℹ️'], warn: ['#fff6dc', '#8a5a00', '⚠️'], bad: ['#fdeaea', '#b42318', '⛔'] }

function printHtml(title, body) {
  const w = window.open('', '_blank'); if (!w) return false
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:18px}h1{font-size:18px;margin:0 0 2px}h2{font-size:15px;margin:0 0 6px}.sub{color:#555;font-size:12px;margin-bottom:10px}
    table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #444;padding:4px 6px;text-align:left}th{background:#eee}.pg{page-break-after:always}.pg:last-child{page-break-after:auto}
    .grid td{text-align:center;height:34px;font-size:11px}.grid td b{display:block;font-size:10px;color:#555}.sig{height:26px}.front{background:#222;color:#fff;text-align:center;padding:4px;margin:8px 0;font-size:11px;letter-spacing:3px}
    @media print{body{margin:8mm}}</style></head><body>${body}<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`)
  w.document.close(); return true
}

// A classroom bench seats a fixed number of desks per row (default 2). A row is a run of benches with an aisle between them.
const benchesOf = r => { const D = Math.max(1, Math.min(Number(r.cols) || 1, Number(r.desks) || 2)), groups = []; for (let c = 0; c < (Number(r.cols) || 0); c += D) groups.push(Math.min(D, r.cols - c)); return { D, groups } }
const benchName = (i, n) => (n === 2 ? (i ? 'Right bench ▶' : '◀ Left bench') : `Bench ${i + 1}`)

export default function MissionSainikArrange({ settings = {}, putSetting, staffNames = [], setMsg, isMobile, today = '', canEdit = false, institute = '' }) {
  const roster = useSainikRoster({ photos: false })
  const [kind, setKind] = useState('pre')
  const tests = useMemo(() => EXAM_KINDS[kind].tests(), [kind])
  const [testNo, setTestNo] = useState(() => (EXAM_KINDS.pre.tests().find(t => t.date >= today) || EXAM_KINDS.pre.tests()[0]).no)
  const test = tests.find(t => t.no === Number(testNo)) || tests[0]
  const key = `arrange:${kind}:${test.no}`
  const saved = settings[key]
  const [plan, setPlan] = useState(() => readPlan(saved))
  const [dirty, setDirty] = useState(false)
  const [batchKey, setBatchKey] = useState('')
  const [pick, setPick] = useState(null)                 // a seat chosen for a move: { room, seat }
  const [avail, setAvail] = useState(() => new Set(staffNames))
  useEffect(() => { setPlan(readPlan(settings[key])); setDirty(false); setPick(null); setHistory([]) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!dirty) setPlan(readPlan(settings[key])) }, [saved]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAvail(a => (a.size ? a : new Set(staffNames))) }, [staffNames.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const students = useMemo(() => filterRoster(roster || [], { batchKey }), [roster, batchKey])
  const everyone = roster || []
  const counts = useMemo(() => rosterCounts(everyone, 'all'), [everyone])
  const byId = useMemo(() => new Map(everyone.map(s => [String(s.id), s])), [everyone])
  const locked = !!plan.locked, editable = canEdit && !locked
  const [history, setHistory] = useState([])          // earlier versions of the plan, for Undo
  const [seatMode, setSeatMode] = useState('move')      // 'move' = click two seats to move / swap · 'block' = click an empty seat to block it
  const [find, setFind] = useState('')
  const [copyFrom, setCopyFrom] = useState('')
  const edit = patch => { setHistory(h => [...h.slice(-19), plan]); setPlan(p => ({ ...p, ...patch })); setDirty(true) }
  const undo = () => { if (!history.length) return; setPlan(history[history.length - 1]); setHistory(h => h.slice(0, -1)); setDirty(true); setPick(null) }
  const checks = useMemo(() => checkPlan(plan, everyone), [plan, everyone])
  const cap = totalCapacity(plan.rooms)

  const roomOf = id => plan.rooms.find(r => r.id === id)
  const setRoom = (id, patch) => edit({ rooms: plan.rooms.map(r => (r.id === id ? { ...r, ...patch } : r)) })
  const addRoom = () => edit({ rooms: [...plan.rooms, newRoom(plan.rooms.length + 1)] })
  const dropRoom = id => { if (!window.confirm('Remove this room? Its students become unseated.')) return; const a = { ...plan.assign }; Object.keys(a).forEach(k => { if (a[k].room === id) delete a[k] }); const d = { ...plan.duty }; delete d[id]; edit({ rooms: plan.rooms.filter(r => r.id !== id), assign: a, duty: d }) }

  const arrange = rest => {
    if (!plan.rooms.length) return setMsg?.('❌ Add a room first.')
    const list = rest ? everyone : students
    const pinned = new Set((plan.pinned || []).map(String))   // 📌 pinned students keep their seat when everyone is re-arranged
    const keep = rest ? plan.assign : Object.fromEntries(Object.entries(plan.assign).filter(([id]) => pinned.has(id) || !students.some(s => String(s.id) === id)))
    const { assign, unseated } = allocate(list, plan.rooms, { mode: plan.mode, seed: plan.seed, fill: plan.fill, keep, blocked: plan.blocked || [] })
    const stay = Object.fromEntries(Object.entries(plan.assign).filter(([id]) => !list.some(s => String(s.id) === id)))
    edit({ assign: { ...stay, ...assign } })
    setMsg?.(unseated.length ? `⚠️ ${unseated.length} student(s) did not fit — add rooms or seats.` : `✅ ${Object.keys(assign).length} students seated`)
  }
  const clearSeats = () => { if (window.confirm('Clear every seat of this test?')) edit({ assign: {} }) }
  const seatClick = (room, seat) => {
    if (!editable) return
    if (seatMode === 'block') {
      const k = blockKey(room, seat), has = (plan.blocked || []).includes(k)
      if (!has && Object.values(plan.assign).some(a => a.room === room && a.seat === seat)) return setMsg?.('❌ Move the student off this seat first.')
      return edit({ blocked: has ? plan.blocked.filter(x => x !== k) : [...(plan.blocked || []), k] })
    }
    if ((plan.blocked || []).includes(blockKey(room, seat))) return setMsg?.('❌ That seat is blocked.')
    const here = Object.entries(plan.assign).find(([, a]) => a.room === room && a.seat === seat)
    if (!pick) { if (here) setPick({ room, seat }); return }
    const mover = Object.entries(plan.assign).find(([, a]) => a.room === pick.room && a.seat === pick.seat)
    setPick(null); if (!mover || (pick.room === room && pick.seat === seat)) return
    edit({ assign: moveStudent(plan.assign, mover[0], room, seat) })
  }
  const togglePin = id => edit({ pinned: (plan.pinned || []).map(String).includes(String(id)) ? plan.pinned.filter(x => String(x) !== String(id)) : [...(plan.pinned || []), id] })
  const setAbsent = (id, off) => { const set = new Set((plan.absent || []).map(String)); off ? set.add(String(id)) : set.delete(String(id)); edit({ absent: [...set] }) }
  const copyIn = () => { const src = settings[copyFrom]; if (!src) return setMsg?.('❌ That test has no saved plan.'); if (!window.confirm('Replace this test’s arrangement with the copy?')) return; const c = copyPlan(readPlan(src), everyone); edit({ rooms: c.rooms, assign: c.assign, duty: c.duty, blocked: c.blocked, pinned: c.pinned, absent: [], mode: c.mode, fill: c.fill, perRoom: c.perRoom }); setMsg?.('✅ Copied — check the Checks list') }
  const duty = () => { const d = autoDuty(plan.rooms, [...avail], plan.perRoom || 2, { seed: plan.seed }); edit({ duty: d }); setMsg?.('✅ Invigilators assigned') }
  const setDuty = (rid, i, name) => { const cur = [...(plan.duty[rid] || [])]; cur[i] = name; edit({ duty: { ...plan.duty, [rid]: cur.filter((x, k) => x || k < i) } }) }

  const save = async () => { const ok = await putSetting?.(key, JSON.stringify(plan)); if (ok) { setDirty(false); setMsg?.('✅ Exam arrangement saved') } }

  // ── printouts ──
  const head = `<h1>${esc(institute || 'Mission Sainik 2027')} · ${esc(test.id)}</h1><div class="sub">${esc(fmtDay(test.date))}${plan.time ? ' · ' + esc(plan.time) : ''}</div>`
  const seated = r => everyone.filter(s => plan.assign[s.id]?.room === r.id).sort((a, b) => { const x = parseSeat(plan.assign[a.id].seat), y = parseSeat(plan.assign[b.id].seat); return (x.row - y.row) || (x.col - y.col) })
  const dutyOf = r => (plan.duty[r.id] || []).filter(Boolean).join(', ') || '—'
  const out = {
    plan: () => printHtml('Seating plan', plan.rooms.filter(r => seated(r).length).map(r => {
      const at = new Map(seated(r).map(s => [plan.assign[s.id].seat, s]))
      const { D, groups } = benchesOf(r), aisle = '<td style="width:12mm;border:0;background:none"></td>', blank = '<th style="border:0;background:none"></th>'
      const bench = r.cols > 1 ? `<tr>${groups.map((n, i) => (i ? blank : '') + `<th colspan="${n}">${benchName(i, groups.length).replace('◀ ', '').replace(' ▶', '').toUpperCase()}</th>`).join('')}</tr>` : ''
      const rows = bench + Array.from({ length: r.rows }, (_, i) => `<tr>${Array.from({ length: r.cols }, (_, j) => { const s = at.get(seatLabel(i, j)); return (j > 0 && j % D === 0 ? aisle : '') + `<td><b>${seatLabel(i, j)}</b>${s ? esc(short(s.name)) + '<br>' + esc(s.gcc) : ''}</td>` }).join('')}</tr>`).join('')
      return `<div class="pg">${head}<h2>${esc(r.name)} · ${seated(r).length} students</h2><div class="sub">Invigilators: ${esc(dutyOf(r))}</div><div class="front">FRONT / BOARD</div><table class="grid">${rows}</table></div>`
    }).join('') || '<p>No seats allotted yet.</p>'),
    door: () => printHtml('Door list', `<div>${head}<h2>Where to sit — all students (A–Z)</h2><table><tr><th>#</th><th>Name</th><th>GCC</th><th>Batch</th><th>Room</th><th>Seat</th></tr>${[...everyone].filter(s => plan.assign[s.id]).sort((a, b) => a.name.localeCompare(b.name)).map((s, i) => { const p = roomOfStudent(plan, s.id); return `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td>${esc(s.gcc)}</td><td>${esc(s.batch)}</td><td>${esc(p?.room)}</td><td>${esc(p?.seat)}</td></tr>` }).join('')}</table></div>`),
    attend: () => printHtml('Attendance sheets', plan.rooms.filter(r => seated(r).length).map(r => `<div class="pg">${head}<h2>${esc(r.name)} · attendance</h2><div class="sub">Invigilators: ${esc(dutyOf(r))}</div><table><tr><th>Seat</th><th>Name</th><th>GCC</th><th>Batch</th><th>Present</th><th>Signature</th></tr>${seated(r).map(s => `<tr class="sig"><td>${esc(plan.assign[s.id].seat)}</td><td>${esc(s.name)}</td><td>${esc(s.gcc)}</td><td>${esc(s.batch)}</td><td></td><td></td></tr>`).join('')}</table><p class="sub">Present ____ · Absent ____ · Malpractice cases ____ &nbsp;&nbsp; Invigilator signature: ______________________</p></div>`).join('') || '<p>No seats allotted yet.</p>'),
    slips: () => printHtml('Seat slips', `<div>${[...everyone].filter(s => plan.assign[s.id]).sort((a, b) => a.name.localeCompare(b.name)).map(s => { const p = roomOfStudent(plan, s.id); return `<div style="display:inline-block;width:46%;margin:1.5%;padding:8px 10px;border:1px dashed #444;vertical-align:top;font-size:12px;page-break-inside:avoid"><b>${esc(institute || 'Mission Sainik 2027')} · ${esc(test.id)}</b><br>${esc(fmtDay(test.date))}${plan.time ? ' · ' + esc(plan.time) : ''}<div style="font-size:15px;margin:6px 0"><b>${esc(s.name)}</b></div>GCC ${esc(s.gcc)} · ${esc(s.batch)}<div style="font-size:17px;margin-top:6px"><b>${esc(p?.room)} · Seat ${esc(p?.seat)}</b></div></div>` }).join('')}</div>`),
    duty: () => printHtml('Invigilator duty', `<div>${head}<h2>Invigilator duty chart</h2><table><tr><th>Room</th><th>Students</th><th>Invigilators</th><th>Signature</th></tr>${plan.rooms.map(r => `<tr class="sig"><td>${esc(r.name)}</td><td>${seated(r).length}</td><td>${esc(dutyOf(r))}</td><td></td></tr>`).join('')}</table></div>`),
    csv: () => { const url = URL.createObjectURL(new Blob([planToCsv(plan, everyone)], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = `Seating_${test.id}.csv`.replace(/\s+/g, '_'); a.click(); URL.revokeObjectURL(url) },
  }

  const chip = on => ({ padding: '6px 13px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 13, cursor: 'pointer' })
  const lab = { fontSize: 12, fontWeight: 700, color: PX.sub, display: 'block' }
  const seatedCount = everyone.filter(s => plan.assign[s.id]).length

  return (
    <>
      <PremiumCard title="Exam arrangement" subtitle="Rooms, seating, invigilators and printouts for a Pre Mock or Mega Mock test."
        right={canEdit ? <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="px-hbtn" onClick={() => edit({ locked: !locked })}>{locked ? '🔓 Unlock' : '🔒 Lock plan'}</button>
          <button type="button" className="px-btn gold" disabled={!dirty} onClick={save}>{dirty ? '💾 Save plan' : 'Saved'}</button></span> : null}>
        <div data-ti-skip role="tablist" aria-label="Test series" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {Object.entries(EXAM_KINDS).map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={kind === k} style={chip(kind === k)} onClick={() => { if (dirty && !window.confirm('Discard unsaved changes?')) return; setKind(k); const t = EXAM_KINDS[k].tests(); setTestNo((t.find(x => x.date >= today) || t[0]).no) }}>{v.label}</button>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '2fr 1fr 1fr', gap: 10 }}>
          <label style={lab}>Test<select className="px-input" value={test.no} onChange={e => { if (dirty && !window.confirm('Discard unsaved changes?')) return; setTestNo(Number(e.target.value)) }}>{tests.map(t => <option key={t.no} value={t.no}>{t.id} · {fmtDay(t.date)}</option>)}</select></label>
          <label style={lab}>Time<input className="px-input" disabled={!editable} value={plan.time || ''} onChange={e => edit({ time: e.target.value })} /></label>
          <div style={{ ...lab, alignSelf: 'end', paddingBottom: 8 }}>{locked ? '🔒 Locked' : canEdit ? (dirty ? '● Unsaved changes' : 'Saved') : 'View only'}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {[[everyone.length, 'students'], [cap, 'seats'], [seatedCount, 'seated'], [plan.rooms.length, 'rooms']].map(([n, l]) => <span key={l} style={{ padding: '6px 14px', borderRadius: 12, background: PX.tint, fontSize: 13 }}><b style={{ color: PX.navy }}>{n}</b> {l}</span>)}
        </div>
      </PremiumCard>

      <PremiumCard title="Checks" subtitle="Fix the red items before printing">
        <div style={{ display: 'grid', gap: 6 }}>{checks.map((c, i) => { const [bg, fg, ic] = LEVEL[c.level]; return <div key={i} role={c.level === 'bad' ? 'alert' : 'status'} style={{ padding: '8px 12px', borderRadius: 12, background: bg, color: fg, fontSize: 13, fontWeight: 700 }}>{ic} {c.text}</div> })}</div>
      </PremiumCard>

      <PremiumCard title="Rooms" subtitle="Each room is a grid of rows × seats per row"
        right={editable ? <button type="button" className="px-hbtn" onClick={addRoom}>＋ Add room</button> : null}>
        <div style={{ display: 'grid', gap: 8 }}>
          {plan.rooms.map(r => (
            <div key={r.id} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '2fr 1fr 1fr 1fr 1.4fr auto', gap: 8, alignItems: 'end' }}>
              <label style={lab}>Name<input className="px-input" disabled={!editable} value={r.name} onChange={e => setRoom(r.id, { name: e.target.value })} /></label>
              <label style={lab}>Rows<input className="px-input" type="number" min="1" max="40" disabled={!editable} value={r.rows} onChange={e => setRoom(r.id, { rows: Math.max(1, Math.min(40, Number(e.target.value) || 1)) })} /></label>
              <label style={lab}>Seats per row<input className="px-input" type="number" min="1" max="40" disabled={!editable} value={r.cols} onChange={e => setRoom(r.id, { cols: Math.max(1, Math.min(40, Number(e.target.value) || 1)) })} /></label>
              <label style={lab}>Desks per bench<input className="px-input" type="number" min="1" max="6" disabled={!editable} value={r.desks || 2} onChange={e => setRoom(r.id, { desks: Math.max(1, Math.min(6, Number(e.target.value) || 2)) })} /></label>
              <div style={{ ...lab, paddingBottom: 10 }}>{capacityOf(r)} seats · {benchesOf(r).groups.length} bench{benchesOf(r).groups.length > 1 ? 'es' : ''} per row</div>
              {editable && plan.rooms.length > 1 && <button type="button" className="px-hbtn" onClick={() => dropRoom(r.id)} aria-label={`Remove ${r.name}`}>🗑</button>}
            </div>))}
        </div>
      </PremiumCard>

      <PremiumCard title="Arrange students" subtitle={roster === null ? 'Loading students…' : `${students.length} students${batchKey ? ' in this batch' : ''}`}>
        {counts.batches.length > 1 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
            <button type="button" style={chip(!batchKey)} onClick={() => setBatchKey('')}>Every batch · {counts.all}</button>
            {counts.batches.map(b => <button key={b.key} type="button" style={chip(batchKey === b.key)} onClick={() => setBatchKey(batchKey === b.key ? '' : b.key)}>{b.label} · {b.n}</button>)}
          </div>)}
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '2fr 1fr 1fr', gap: 10 }}>
          <label style={lab}>Order<select className="px-input" disabled={!editable} value={plan.mode} onChange={e => edit({ mode: e.target.value })}>{MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label style={lab}>Rooms are filled<select className="px-input" disabled={!editable} value={plan.fill} onChange={e => edit({ fill: e.target.value })}><option value="spread">Evenly across rooms</option><option value="fill">One room after another</option></select></label>
          <label style={lab}>Shuffle number<span style={{ display: 'flex', gap: 6 }}><input className="px-input" type="number" disabled={!editable} value={plan.seed} onChange={e => edit({ seed: Number(e.target.value) || 1 })} /><button type="button" className="px-hbtn" disabled={!editable} onClick={() => edit({ seed: Math.floor(Math.random() * 9000) + 1 })} aria-label="New shuffle number">🎲</button></span></label>
        </div>
        {editable && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button type="button" className="px-btn gold" disabled={!everyone.length} onClick={() => arrange(false)}>🪑 Arrange {batchKey ? 'this batch' : 'everyone'}</button>
          <button type="button" className="px-btn ghost" disabled={!everyone.length} onClick={() => arrange(true)}>Seat only the unseated</button>
          <button type="button" className="px-btn ghost" style={{ color: PX.bad }} onClick={clearSeats}>Clear all seats</button>
          <button type="button" className="px-btn ghost" disabled={!pick} onClick={() => { const e = Object.entries(plan.assign).find(([, a]) => pick && a.room === pick.room && a.seat === pick.seat); if (e) togglePin(e[0]) }} title="Select a seat on the map first. A pinned student keeps the seat when you arrange again.">📌 Pin / unpin selected</button>
        </div>}
        {editable && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
          <label style={{ ...lab, display: 'inline-flex', gap: 6, alignItems: 'center' }}>Copy from
            <select className="px-input" style={{ width: 'auto' }} value={copyFrom} onChange={e => setCopyFrom(e.target.value)}><option value="">— another test —</option>{Object.keys(settings).filter(k => k.startsWith('arrange:') && k !== key).sort().map(k => { const [, kd, no] = k.split(':'); return <option key={k} value={k}>{EXAM_KINDS[kd]?.tests().find(t => String(t.no) === no)?.id || k}</option> })}</select></label>
          <button type="button" className="px-hbtn" disabled={!copyFrom} onClick={copyIn}>⧉ Copy arrangement</button>
          <button type="button" className="px-hbtn" disabled={!history.length} onClick={undo}>↩ Undo</button>
        </div>}
      </PremiumCard>

      <PremiumCard title="Invigilators" subtitle="Choose who is available; duty is shared evenly and nobody is in two rooms"
        right={editable ? <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><label style={{ ...lab, display: 'inline-flex', gap: 6, alignItems: 'center' }}>Per room<input className="px-input" type="number" min="1" max="6" style={{ width: 60 }} value={plan.perRoom || 2} onChange={e => edit({ perRoom: Math.max(1, Math.min(6, Number(e.target.value) || 1)) })} /></label><button type="button" className="px-btn gold" onClick={duty}>🎯 Auto-assign</button></span> : null}>
        {editable && <details style={{ marginBottom: 10 }}><summary style={{ cursor: 'pointer', fontWeight: 800, fontSize: 13 }}>Available staff · {avail.size} of {staffNames.length}</summary>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>{staffNames.map(n => <label key={n} style={{ ...chip(avail.has(n)), display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" style={{ display: 'none' }} checked={avail.has(n)} onChange={() => setAvail(a => { const x = new Set(a); x.has(n) ? x.delete(n) : x.add(n); return x })} />{n}</label>)}</div></details>}
        <div style={{ display: 'grid', gap: 8, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill,minmax(280px,1fr))' }}>
          {plan.rooms.map(r => (
            <div key={r.id} style={{ padding: 10, borderRadius: 14, border: `1px solid ${PX.line}` }}>
              <b style={{ fontSize: 13 }}>{r.name}</b>
              {Array.from({ length: plan.perRoom || 2 }, (_, i) => (
                <select key={i} className="px-input" style={{ marginTop: 6 }} disabled={!editable} aria-label={`${r.name} invigilator ${i + 1}`} value={(plan.duty[r.id] || [])[i] || ''} onChange={e => setDuty(r.id, i, e.target.value)}>
                  <option value="">— invigilator {i + 1} —</option>{staffNames.map(n => <option key={n}>{n}</option>)}
                </select>))}
            </div>))}
        </div>
      </PremiumCard>

      <PremiumCard title="Find a student" subtitle="Type a name or GCC number to see where they sit">
        <input className="px-input" type="search" aria-label="Find a student" placeholder="🔍 Name or GCC…" value={find} onChange={e => setFind(e.target.value)} />
        {find.trim().length > 1 && <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>{everyone.filter(s => (s.name + ' ' + s.gcc).toLowerCase().includes(find.trim().toLowerCase())).slice(0, 8).map(s => { const p = roomOfStudent(plan, s.id); return <div key={s.id} style={{ padding: '8px 12px', borderRadius: 12, background: PX.tint, fontSize: 13 }}><b>{s.name}</b> · GCC {s.gcc} · {s.batch} — {p ? <b style={{ color: PX.navy }}>{p.room}, seat {p.seat}</b> : <span style={{ color: PX.bad }}>not seated</span>}{(plan.pinned || []).map(String).includes(String(s.id)) ? ' 📌' : ''}</div> })}</div>}
      </PremiumCard>

      <PremiumCard title="Seat map" right={editable ? <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button type="button" style={chip(seatMode === 'move')} onClick={() => { setSeatMode('move'); setPick(null) }}>↔ Move / swap</button><button type="button" style={chip(seatMode === 'block')} onClick={() => { setSeatMode('block'); setPick(null) }}>🚫 Block seats</button><button type="button" className="px-hbtn" disabled={!history.length} onClick={undo}>↩ Undo</button></span> : null}
        subtitle={editable ? (seatMode === 'block' ? 'Click an empty seat to block it (broken desk, reserved) or to unblock it' : pick ? `Now click the seat to move ${short(byId.get(String(Object.entries(plan.assign).find(([, a]) => a.room === pick.room && a.seat === pick.seat)?.[0]))?.name)} to (an occupied seat swaps)` : 'Click a student’s seat, then another seat to move or swap') : 'Where everyone sits'}>
        {plan.rooms.map(r => {
          const at = new Map(everyone.filter(s => plan.assign[s.id]?.room === r.id).map(s => [plan.assign[s.id].seat, s]))
          return (
            <div key={r.id} style={{ marginBottom: 16 }}>
              <div style={{ fontWeight: 800, color: PX.navy, marginBottom: 6 }}>{r.name} · {at.size}/{capacityOf(r)}</div>
              <div style={{ overflowX: 'auto' }}>
                {(() => { const { groups } = benchesOf(r), tpl = groups.map(n => `repeat(${n}, minmax(78px, 1fr))`).join(' 34px '), bench = { padding: '4px 8px', borderRadius: 8, background: '#eaf0fb', color: PX.navy, fontWeight: 800, fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', textAlign: 'center' }, minW = Math.min(r.cols, 12) * 82 + (groups.length - 1) * 34
                  return <>
                    {r.cols > 1 && <div style={{ display: 'grid', gridTemplateColumns: tpl, gap: 4, marginBottom: 4, minWidth: minW }}>{groups.map((n, i) => <Fragment key={i}>{i > 0 && <div />}<div style={{ ...bench, gridColumn: `span ${n}` }}>{benchName(i, groups.length)}</div></Fragment>)}</div>}
                    <div style={{ display: 'grid', gridTemplateColumns: tpl, gap: 4, minWidth: minW }}>
                  {seatsOf(r).map((seat, idx) => { const s = at.get(seat), on = pick && pick.room === r.id && pick.seat === seat, bl = (plan.blocked || []).includes(blockKey(r.id, seat)), pin = s && (plan.pinned || []).map(String).includes(String(s.id)), hit = s && find.trim().length > 1 && (s.name + ' ' + s.gcc).toLowerCase().includes(find.trim().toLowerCase())
                    return <Fragment key={seat}>{r.cols > 1 && idx % r.cols > 0 && (idx % r.cols) % benchesOf(r).D === 0 && <div aria-hidden="true" style={{ borderLeft: '2px dashed #cdd6e6', margin: '0 15px' }} />}<button type="button" disabled={!editable} onClick={() => seatClick(r.id, seat)} title={bl ? 'Blocked' : s ? `${s.name} · ${s.batch}` : 'Empty'} style={{ textAlign: 'left', padding: '4px 6px', minHeight: 44, borderRadius: 8, border: `1.5px solid ${hit ? '#d97706' : on ? PX.gold || '#c8962a' : s ? '#bfe3cc' : PX.line}`, background: bl ? 'repeating-linear-gradient(45deg,#eee,#eee 4px,#ddd 4px,#ddd 8px)' : hit ? '#fff1d6' : on ? '#fff6dc' : s ? '#f3fbf6' : '#fafafa', cursor: editable ? 'pointer' : 'default', fontSize: 11 }}><small style={{ color: PX.sub }}>{seat}{pin ? ' 📌' : ''}{bl ? ' 🚫' : ''}</small><span style={{ display: 'block', fontWeight: 700, color: PX.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s ? short(s.name) : ''}</span></button></Fragment> })}
                    </div>
                  </> })()}
              </div>
            </div>)
        })}
      </PremiumCard>

      <PremiumCard title="Exam-day attendance" subtitle={(() => { const a = attendanceSummary(plan, everyone); return a.total ? `${a.present} present · ${a.absent} absent of ${a.total}` : 'Seat students first' })()}>
        {!canEdit && <div style={{ color: PX.sub, fontSize: 13 }}>Only the exam team can mark attendance.</div>}
        {plan.rooms.map(r => { const list = everyone.filter(s => plan.assign[s.id]?.room === r.id).sort((a, b) => { const x = parseSeat(plan.assign[a.id].seat), y = parseSeat(plan.assign[b.id].seat); return (x.row - y.row) || (x.col - y.col) }); if (!list.length) return null
          const ab = list.filter(s => (plan.absent || []).map(String).includes(String(s.id))).length
          return <details key={r.id} style={{ marginBottom: 8 }}><summary style={{ cursor: 'pointer', fontWeight: 800, fontSize: 13.5 }}>{r.name} · {list.length - ab} present · {ab} absent</summary>
            <div style={{ display: 'grid', gap: 4, marginTop: 6, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill,minmax(240px,1fr))' }}>{list.map(s => { const off = (plan.absent || []).map(String).includes(String(s.id)); return <label key={s.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 10px', borderRadius: 10, border: `1px solid ${off ? '#f1c9c4' : '#bfe3cc'}`, background: off ? '#fdeaea' : '#f3fbf6', fontSize: 13 }}><input type="checkbox" disabled={!canEdit} checked={!off} onChange={e => setAbsent(s.id, !e.target.checked)} /><small style={{ color: PX.sub, minWidth: 28 }}>{plan.assign[s.id].seat}</small>{s.name}</label> })}</div></details> })}
      </PremiumCard>

      <PremiumCard title="Print & export" subtitle={dirty ? 'Printouts use what is on screen. Save the plan so everyone sees the same one.' : 'Printouts use the saved plan.'}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="px-btn gold" disabled={!seatedCount} onClick={out.plan}>🗺️ Seating plan (per room)</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={out.door}>🚪 Door list (A–Z)</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={out.slips}>🎫 Seat slips</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={out.attend}>📋 Attendance sheets</button>
          <button type="button" className="px-btn ghost" onClick={out.duty}>🧑‍🏫 Duty chart</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={out.csv}>⬇ CSV</button>
        </div>
      </PremiumCard>
    </>
  )
}
