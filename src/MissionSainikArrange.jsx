// MissionSainikArrange.jsx — Exam arrangement for the Mission Sainik mock tests: rooms, automatic seat allocation (by roll, name, mixed batches or
// random), manual seat moves, invigilator duty, a checklist of problems, and printouts (seating plan, door list, attendance sheets, duty chart, CSV).
// The plan of each test is saved as one setting ("arrange:<kind>:<test>"), so it is shared with everyone who opens this screen.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { useSainikRoster } from './useSainikRoster'
import { fitDataUrl } from './lib/imageFit'
import gnsiCrest from './gnsi-crest.png'
import defaultSeal from './assets/gnsi-office-seal.png'
import defaultSig from './assets/exam-coordinator-signature.png'
import { useStaffPhotos } from './staffPhotos'
import { filterRoster, rosterCounts } from './lib/missionSainikStudents'
import { EXAM_KINDS } from './lib/missionSainikExam'
import { MODES, readPlan, newRoom, capacityOf, totalCapacity, allocate, moveStudent, autoDuty, checkPlan, planToCsv, seatsOf, parseSeat, seatPos, seatLabel, roomOfStudent, blockKey, attendanceSummary, copyPlan } from './lib/missionSainikSeating'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmtDay = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '—')
const short = n => String(n || '').split(/\s+/).map((w, i, a) => (i === 0 || i === a.length - 1 ? w : w[0] + '.')).join(' ')
const LEVEL = { ok: ['#e6f5ec', '#0f7a4c', '✅'], info: ['#eef4ff', '#1d4ed8', 'ℹ️'], warn: ['#fff6dc', '#8a5a00', '⚠️'], bad: ['#fdeaea', '#b42318', '⛔'] }

// Header / footer / signature settings for every printout (saved with the plan)
const PRINT_DEFAULTS = { title: '', subtitle: '', headerNote: '', footerText: '', accent: '#132a4f', logo: '', pageNo: true, stamp: true, sigOn: true, sigs: 'Invigilator, Centre Superintendent', coordinator: '', coordSig: '', coordSeal: '', dutyRef: '', dutyNote: '', watermark: '', instructions: '', showGcc: true, showBatch: true, big: true, orient: 'portrait', paper: 'A4' }
const BATCH_PAL = [['#e8f1ff', '#a9c6f5'], ['#fff1e0', '#f3c58f'], ['#e8f7ec', '#a5d9b5'], ['#fdeaf3', '#efb3d1'], ['#f1ecff', '#c6b5f2'], ['#e6f8f8', '#9bd8d8'], ['#fff8d6', '#e6d27a'], ['#eeeeee', '#c4c4c4']]
const headerCss = pr => `.hd{display:flex;align-items:center;gap:14px;border-top:5px solid ${pr.accent};border-bottom:1.5px solid ${pr.accent};padding:8px 4px 8px;margin-bottom:8px}.hd .logo{height:52px;max-width:90px;object-fit:contain}.hd .ti{flex:1;min-width:0}.hd .in{font-size:19px;font-weight:800;color:${pr.accent};line-height:1.15}.hd .ex{font-size:13px;font-weight:700;color:#222;margin-top:2px}.hd .dt{font-size:11.5px;color:#555;margin-top:1px}.hd .rb{background:${pr.accent};color:#fff;border-radius:10px;padding:7px 14px;text-align:center;font-weight:800;font-size:16px;line-height:1.1}.hd .rb small{display:block;font-size:9.5px;font-weight:600;letter-spacing:.1em;opacity:.85}.hn{font-size:11.5px;color:#444;background:#f5f7fb;border-left:3px solid ${pr.accent};padding:5px 9px;margin:0 0 8px}`
function docHtml(title, body, pr = PRINT_DEFAULTS, stampText = '', { preview = false } = {}) {
  const cs = v => String(v ?? '').replace(/[\\"]/g, m => '\\' + m).replace(/[\r\n]+/g, ' ')
  const foot = [pr.footerText && `content:"${cs(pr.footerText)}"`].filter(Boolean)[0] || 'content:""'
  return (`<!doctype html><html><head><meta charset="utf-8"><title>${esc(pr.title || title)}</title><style>
    @page{size:${pr.paper || 'A4'} ${pr.orient || 'portrait'};margin:8mm 9mm 12mm;
      @bottom-left{${foot};font:600 8pt Arial;color:#555}
      @bottom-center{content:"${pr.stamp ? cs(stampText) : ''}";font:8pt Arial;color:#777}
      @bottom-right{content:"${pr.pageNo ? 'Page " counter(page) " of " counter(pages) "' : ''}";font:700 8pt Arial;color:${pr.accent}}}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0}h2{font-size:15px;margin:2px 0 6px;color:${pr.accent}}.sub{color:#555;font-size:12px;margin-bottom:8px}
    table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #444;padding:2px 5px;text-align:left}th{background:#eef1f6;color:${pr.accent}}thead{display:table-header-group}tr{break-inside:avoid}
    .pg{page-break-after:always;position:relative}.pg:last-child{page-break-after:auto}
    .grid td{text-align:center;height:30px;font-size:11px;border-color:#777}.grid td b{display:block;font-size:9.5px;color:#666}.grid th{font-size:10px;letter-spacing:.14em}.sig{height:26px}
    .board{background:${pr.accent};color:#fff;text-align:center;padding:5px;margin:8px 0 6px;font-size:11px;letter-spacing:4px;border-radius:4px}
    .doorrow{display:flex;justify-content:space-between;font-size:10px;color:#666;margin:0 0 4px}
    .stats{display:flex;gap:6px;margin:0 0 5px;flex-wrap:wrap}.stats span{border:1px solid #cfd6e3;border-radius:6px;padding:3px 9px;font-size:11px;background:#f8fafc}.stats b{color:${pr.accent}}
    .legend{display:flex;gap:10px;flex-wrap:wrap;font-size:10.5px;margin:6px 0}.legend i{display:inline-block;width:11px;height:11px;border-radius:3px;border:1px solid #888;vertical-align:-1px;margin-right:4px}
    .ins{font-size:10.5px;color:#333;border:1px dashed #999;padding:5px 9px;margin:8px 0;white-space:pre-line}
    .grid.big td{height:50px;font-size:13px;padding:3px 5px}.grid.big td b{font-size:13px;color:#111;text-align:left}.grid.big th{font-size:12px}
    .sign{text-align:center;padding:6mm 0 0}.sign .big{font-size:150px;font-weight:900;line-height:1;color:${pr.accent};letter-spacing:2px}.sign .lbl{font-size:26px;letter-spacing:.3em;color:#444;font-weight:700}.sign .org{font-size:26px;font-weight:800;color:${pr.accent};line-height:1.2}.sign .exm{font-size:19px;font-weight:700;color:#222;margin-top:3px}.sign .when{font-size:15px;color:#555;margin-top:2px}.sign .cnt{font-size:22px;margin:6px 0 14px;color:#333}
    .sign table{font-size:16px;text-align:left}.sign td,.sign th{padding:6px 10px}.sign td.sn{font-size:20px;font-weight:900;text-align:center;width:70px}
    .dl{display:inline-block;width:48%;margin:.8%;border:2px solid ${pr.accent};border-radius:10px;vertical-align:top;page-break-inside:avoid;text-align:center;padding:6px 8px;box-sizing:border-box}.dl .sno{font-size:64px;font-weight:900;line-height:1;color:${pr.accent}}.dl .nm{font-size:20px;font-weight:800;margin-top:2px}.dl .mt{font-size:13px;color:#444}.dl .rm{font-size:12px;letter-spacing:.2em;color:#fff;background:${pr.accent};border-radius:4px;padding:2px 8px;display:inline-block;margin-bottom:3px}
    .sigs{display:flex;gap:26px;margin-top:22px}.sigs div{flex:1;border-top:1.3px solid #222;padding-top:3px;font-size:10.5px;text-align:center;color:#333}
    .wm{position:fixed;left:0;right:0;top:42%;text-align:center;font:800 90px Arial;color:rgba(120,120,120,.09);transform:rotate(-28deg);pointer-events:none;z-index:0}
    ${headerCss(pr)}
    @media print{body{margin:0}}
    ${preview ? '@media screen{body{background:#e6eaf2;padding:18px 0}.paper{position:relative;width:210mm;max-width:100%;margin:0 auto;background:#fff;padding:12mm 11mm 15mm;box-shadow:0 2px 6px rgba(15,30,60,.18),0 18px 40px -18px rgba(15,30,60,.35);box-sizing:border-box;min-height:290mm}}@media screen and (max-width:820px){.paper{padding:6mm 5mm;min-height:0}}' : ''}</style></head><body>${preview ? '<div class="paper">' : ''}${pr.watermark ? `<div class="wm">${esc(pr.watermark)}</div>` : ''}${body}${preview ? '</div>' : '<script>window.onload=function(){setTimeout(function(){window.print()},350)}</script>'}</body></html>`)
}
function printHtml(title, body, pr = PRINT_DEFAULTS, stampText = '') {
  const w = window.open('', '_blank'); if (!w) return false
  w.document.write(docHtml(title, body, pr, stampText)); w.document.close(); return true
}

// A classroom bench seats a fixed number of desks per row (default 2). A row is a run of benches with an aisle between them.
const benchesOf = r => { const D = Math.max(1, Math.min(Number(r.cols) || 1, Number(r.desks) || 2)), groups = []; for (let c = 0; c < (Number(r.cols) || 0); c += D) groups.push(Math.min(D, r.cols - c)); return { D, groups } }
const benchName = (i, n) => (n === 2 ? (i ? 'Right bench ▶' : '◀ Left bench') : `Bench ${i + 1}`)

// Mission Foundation uses the same screen: `kinds` replaces the exam kinds (its weekly tests), `students` the roster and
// `lastKey` keeps its own "last opened test".
export default function MissionSainikArrange({ settings = {}, putSetting, staffNames = [], staffInfo = [], setMsg, isMobile, today = '', canEdit = false, institute = '', kinds = null, students: studentsIn = null, lastKey = 'gnsi_arrange_last' }) {
  const photoFor = useStaffPhotos()   // staff photos for the invigilator duty chart
  const sainikRoster = useSainikRoster({ photos: false, skip: !!studentsIn })
  const roster = studentsIn || sainikRoster
  const KINDS = kinds || EXAM_KINDS, firstKind = Object.keys(KINDS)[0]
  // the exam and test last worked on open again when you come back (they used to reset to the next Pre Mock, so a saved
  // arrangement of another test looked lost)
  const [last] = useState(() => { try { return JSON.parse(localStorage.getItem(lastKey) || 'null') || {} } catch { return {} } })
  const [kind, setKind] = useState(() => (KINDS[last.kind] ? last.kind : firstKind))
  const tests = useMemo(() => KINDS[kind].tests(), [kind, KINDS])
  const [testNo, setTestNo] = useState(() => { const k = KINDS[last.kind] ? last.kind : firstKind, ts = KINDS[k].tests(); return (ts.find(t => t.no === Number(last.testNo)) || ts.find(t => t.date >= today) || ts[0]).no })
  useEffect(() => { try { localStorage.setItem(lastKey, JSON.stringify({ kind, testNo })) } catch { /* storage blocked */ } }, [kind, testNo, lastKey])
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
  const everyone = useMemo(() => roster || [], [roster])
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
  // ── advanced tools ──
  const [showConf, setShowConf] = useState(false)       // outline seats that sit next to a classmate of the same batch
  const dragRef = useRef(null)
  const batchOf = id => byId.get(String(id))?.batch || ''
  // cost of an arrangement: same-batch neighbours (left/right weigh 2, front/back weigh 1); also returns the seats involved
  const adjacency = assign => {
    let cost = 0; const bad = new Set(); const byRoom = new Map()
    Object.entries(assign).forEach(([id, a]) => { if (!byRoom.has(a.room)) byRoom.set(a.room, new Map()); byRoom.get(a.room).set(a.seat, batchOf(id)) })
    byRoom.forEach((m, room) => m.forEach((b, seat) => {
      const q = parseSeat(seat); if (!q || !b) return
      const right = m.get(seatLabel(q.row, q.col + 1)), down = m.get(seatLabel(q.row + 1, q.col))
      if (right && right === b) { cost += 2; bad.add(room + '|' + seat); bad.add(room + '|' + seatLabel(q.row, q.col + 1)) }
      if (down && down === b) { cost += 1; bad.add(room + '|' + seat); bad.add(room + '|' + seatLabel(q.row + 1, q.col)) }
    }))
    return { cost, bad }
  }
  const conflicts = useMemo(() => adjacency(plan.assign), [plan.assign, everyone]) // eslint-disable-line react-hooks/exhaustive-deps
  const optimise = () => {
    const pinned = new Set((plan.pinned || []).map(String)), before = adjacency(plan.assign).cost
    const byRoom = {}; Object.entries(plan.assign).forEach(([id, a]) => { if (!pinned.has(String(id))) (byRoom[a.room] ||= []).push(id) })
    let assign = { ...plan.assign }, best = before; const rooms = Object.values(byRoom).filter(l => l.length > 1)
    if (!rooms.length || !best) return setMsg?.(best ? 'Nothing to move.' : '✅ No same-batch neighbours — already ideal.')
    for (let i = 0; i < 5000 && best > 0; i++) {
      const l = rooms[(Math.random() * rooms.length) | 0], a = l[(Math.random() * l.length) | 0], b = l[(Math.random() * l.length) | 0]
      if (a === b || batchOf(a) === batchOf(b)) continue
      const next = { ...assign, [a]: assign[b], [b]: assign[a] }, c = adjacency(next).cost
      if (c < best) { assign = next; best = c }
    }
    edit({ assign }); setMsg?.(`✅ Same-batch neighbour score ${before} → ${best}`)
  }
  const applyFront = () => {
    const ids = (plan.front || []).map(String).filter(id => plan.assign[id]); if (!ids.length) return setMsg?.('Add students to the front-row list first.')
    let assign = { ...plan.assign }; const taken = new Set()
    ids.forEach(id => {
      const room = roomOf(assign[id].room); if (!room) return
      const seat = seatsOf(room).find(st => parseSeat(st).row === 0 && !taken.has(room.id + '|' + st) && !(plan.blocked || []).includes(blockKey(room.id, st)))
      if (seat) { assign = moveStudent(assign, id, room.id, seat); taken.add(room.id + '|' + seat) }
    })
    edit({ assign, pinned: [...new Set([...(plan.pinned || []).map(String), ...ids])] }); setMsg?.('✅ Front-row students moved to row A and pinned')
  }
  const fitRooms = () => {
    const need = everyone.length - cap; if (need <= 0) return
    const t = plan.rooms[plan.rooms.length - 1] || { rows: 6, cols: 4, desks: 2 }, per = Math.max(1, t.rows * t.cols), n = Math.ceil(need / per)
    edit({ rooms: [...plan.rooms, ...Array.from({ length: n }, (_, i) => ({ ...newRoom(plan.rooms.length + i + 1), rows: t.rows, cols: t.cols, desks: t.desks || 2 }))] }); setMsg?.(`✅ Added ${n} room(s) like the last one`)
  }
  const dropOn = (room, seat) => {
    const d = dragRef.current; dragRef.current = null; if (!d || !editable || seatMode !== 'move') return
    if ((plan.blocked || []).includes(blockKey(room, seat))) return setMsg?.('❌ That seat is blocked.')
    if (d.room === room && d.seat === seat) return
    const mover = Object.entries(plan.assign).find(([, a]) => a.room === d.room && a.seat === d.seat); if (!mover) return
    edit({ assign: moveStudent(plan.assign, mover[0], room, seat) })
  }
  const copyMessage = async () => {
    const lines = [`*${instName} · ${pr.title || test.id}*`, `${fmtDay(test.date)}${plan.time ? ' · ' + plan.time : ''}`, '']
    plan.rooms.filter(r => seated(r).length).forEach(r => { lines.push(`*${r.name}* — Invigilators: ${dutyOf(r)}`); seated(r).forEach(s => lines.push(`${plan.assign[s.id].seat}  ${s.name}${s.gcc ? ' (' + s.gcc + ')' : ''}`)); lines.push('') })
    try { await navigator.clipboard.writeText(lines.join('\n')); setMsg?.('✅ Copied — paste it into WhatsApp') } catch { setMsg?.('❌ The browser blocked copying') }
  }
  const seatClick = (room, seat) => {
    if (seatMode === 'attend' && canEdit) { const here = Object.entries(plan.assign).find(([, a]) => a.room === room && a.seat === seat); if (here) setAbsent(here[0], !(plan.absent || []).map(String).includes(String(here[0]))); return }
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

  const save = async () => { const p = plan, ok = await putSetting?.(key, JSON.stringify(p)); if (ok) { if (planRef.current === p) setDirty(false); setMsg?.('✅ Exam arrangement saved') } }
  // Every change is saved by itself a moment later, and anything not yet saved is saved when you leave the screen,
  // so going back no longer loses the settings, rooms, duty or print options.
  const planRef = useRef(plan), dirtyRef = useRef(false), keyRef = useRef(key), putRef = useRef(putSetting)
  useEffect(() => { planRef.current = plan; dirtyRef.current = dirty; keyRef.current = key; putRef.current = putSetting })
  const [autoState, setAutoState] = useState('')
  useEffect(() => {
    if (!dirty || !canEdit) return undefined
    const t = setTimeout(async () => {
      const p = plan; setAutoState('saving')
      const ok = await putSetting?.(key, JSON.stringify(p))
      if (ok && planRef.current === p) setDirty(false)
      setAutoState(ok ? 'saved' : 'failed')
    }, 1500)
    return () => clearTimeout(t)
  }, [plan, dirty, canEdit, key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (dirtyRef.current && canEdit) putRef.current?.(keyRef.current, JSON.stringify(planRef.current)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const warn = e => { if (dirtyRef.current) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn)
  }, [])

  // ── printouts (every one carries the same header, footer and signature block) ──
  const instName = (typeof institute === 'string' ? institute : institute?.name) || 'Mission Sainik 2027'
  const instAddr = typeof institute === 'object' ? institute?.address || '' : ''
  // Smart header / footer: built from the institute, exam, date, time and rooms; any field left blank falls back to these
  const smart = useMemo(() => {
    const kindLbl = KINDS[kind]?.label || ''
    const title = /mock/i.test(test.id) ? test.id : `${kindLbl}${kindLbl ? ' — ' : ''}${test.id}`
    let report = ''
    const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(String(plan.time || '').trim())
    if (m) { let h = Number(m[1]) % 12 + (/pm/i.test(m[3] || '') ? 12 : 0), mm = Number(m[2]) - 30; if (mm < 0) { mm += 60; h = (h + 23) % 24 } report = `${((h + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}` }
    return {
      title, subtitle: 'Seating Arrangement',
      headerNote: `${report ? `Report at the exam hall by ${report}. ` : ''}Carry your admit card and a valid ID. Mobile phones and electronic devices are not allowed.`,
      footerText: [instName, instAddr].filter(Boolean).join(' · '),
      instructions: ['Find your room and seat number before entering the hall.', 'Sit only on the seat allotted to you.', 'Do not exchange pens, calculators or any material.', 'Follow the invigilator’s instructions at all times.', 'Any malpractice will lead to disqualification.'].join('\n'),
    }
  }, [kind, test.id, plan.time, instName, instAddr, KINDS])
  const own = plan.print || {}
  // The office seal, the Exam Coordinator's signature and name are saved ONCE for every test of this screen (one setting,
  // `arrange:<first kind>:brand`), so each test's duty chart prints with them. A test's own old value still wins.
  const brandKey = `arrange:${firstKind}:brand`, brandRaw = settings[brandKey]
  const brand = useMemo(() => { try { return JSON.parse(brandRaw || '{}') || {} } catch { return {} } }, [brandRaw])
  const BRAND = ['coordSig', 'coordSeal', 'coordinator']
  // the institute's own seal and Exam Coordinator signature are built in; an uploaded picture replaces them, Remove hides them
  const abs = u => new URL(u, window.location.href).href
  const builtIn = { coordSeal: abs(defaultSeal), coordSig: abs(defaultSig) }
  const pr = { ...PRINT_DEFAULTS, ...Object.fromEntries(BRAND.map(k => [k, brand[k] ?? builtIn[k] ?? ''])), ...own, ...Object.fromEntries(['title', 'subtitle', 'headerNote', 'footerText', 'instructions'].map(k => [k, own[k] ? own[k] : smart[k]])) }
  const setPrint = patch => edit({ print: { ...(plan.print || {}), ...patch } })
  const setBrand = async patch => {        // saved at once for every test; the test's own copy is dropped so the shared one shows
    const ok = await putSetting?.(brandKey, JSON.stringify({ ...brand, ...patch }))
    if (Object.keys(patch).some(k => k in own)) { const np = { ...own }; Object.keys(patch).forEach(k => delete np[k]); edit({ print: np }) }
    setMsg?.(ok ? '✅ Saved for every test’s duty chart' : '❌ Not saved')
  }
  const autoPrint = () => { edit({ print: { ...(plan.print || {}), ...smart, sigs: 'Invigilator, Centre Superintendent, Principal', sigOn: true, pageNo: true, stamp: true, big: true } }); setMsg?.('✅ Header, footer, instructions and signatures filled in from the exam details') }
  const [printSel, setPrintSel] = useState(() => new Set())          // rooms chosen for printing (none chosen = all)
  const onlyRoom = useRef(null)                                      // one-off room choice for the "Print this room" button
  const [hiBatch, setHiBatch] = useState('')                          // batch highlighted on the seat map
  const [dense, setDense] = useState(false)
  const [prev, setPrev] = useState(null)                               // the premium preview of a printout: { title, html }
  const prevFrame = useRef(null)
  const seatedAll = everyone.filter(s => plan.assign[s.id])
  const batchColor = useMemo(() => { const m = new Map(); [...new Set(seatedAll.map(s => s.batch).filter(Boolean))].sort().forEach((b, i) => m.set(b, BATCH_PAL[i % BATCH_PAL.length])); return m }, [seatedAll.length, everyone]) // eslint-disable-line react-hooks/exhaustive-deps
  const kindName = KINDS[kind]?.label || KINDS[kind]?.name || ''
  const stampText = () => `Printed ${new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`
  const hdr = (right = '') => `<div class="hd">${pr.logo ? `<img class="logo" src="${esc(pr.logo)}" alt="">` : ''}<div class="ti"><div class="in">${esc(instName)}</div><div class="ex">${esc(pr.title || `${kindName ? kindName + ' · ' : ''}${test.id}`)}${pr.subtitle ? ' — ' + esc(pr.subtitle) : ''}</div><div class="dt">${esc(fmtDay(test.date))}${plan.time ? ' · ' + esc(plan.time) : ''}</div></div>${right ? `<div class="rb">${right}</div>` : ''}</div>${pr.headerNote ? `<div class="hn">${esc(pr.headerNote)}</div>` : ''}`
  const sigsHtml = () => (pr.sigOn ? `<div class="sigs">${String(pr.sigs || '').split(',').map(x => x.trim()).filter(Boolean).map(x => `<div>${esc(x)}</div>`).join('')}</div>` : '')
  const seated = r => everyone.filter(s => plan.assign[s.id]?.room === r.id).sort((a, b) => { const x = seatPos(plan.assign[a.id].seat), y = seatPos(plan.assign[b.id].seat); return (x.row - y.row) || (x.col - y.col) })
  const dutyOf = r => (plan.duty[r.id] || []).filter(Boolean).join(', ') || '—'
  const roomsOut = () => { const sel = onlyRoom.current || printSel; return plan.rooms.filter(r => seated(r).length && (!sel.size || sel.has(r.id))) }
  const go = (title, body) => { if (!printHtml(title, body, pr, stampText())) setMsg?.('❌ Allow pop-ups to print') }
  const legendHtml = list => { const bs = [...new Set(list.map(s => s.batch).filter(Boolean))].sort(); return bs.length > 1 ? `<div class="legend">${bs.map(b => `<span><i style="background:${(batchColor.get(b) || BATCH_PAL[0])[0]}"></i>${esc(b)}</span>`).join('')}</div>` : '' }
  // The invigilator duty chart: a premium roster page — each room a card with its invigilators' photos, designation and a
  // signature box — and ONE signature at the foot, the Exam Coordinator's. signed=false is the clean notice-board version:
  // the same page without the TIME IN / SIGNATURE boxes on the room cards.
  const dutyBody = (signed = true) => {
    const A = pr.accent, G = '#b8923a', rooms = plan.rooms
    const people = new Set(rooms.flatMap(r => (plan.duty[r.id] || []).filter(Boolean)))
    // invigilators report 15 minutes before the exam time
    let report = ''
    const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(String(plan.time || '').trim())
    if (m) { let h = Number(m[1]) % 12 + (/pm/i.test(m[3] || '') ? 12 : 0), mm = Number(m[2]) - 15; if (mm < 0) { mm += 60; h = (h + 23) % 24 } report = `${((h + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}` }
    const desig = n => (staffInfo.find(x => x.name === n) || {}).designation || ''
    const initials = n => String(n || '?').replace(/^(Sir|Madam|Miss|Mr\.?|Mrs\.?|Ms\.?|Dr\.?)\s+/i, '').split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase() || '?'
    const face = n => { const u = photoFor(n); return u ? `<img src="${esc(u)}" alt="">` : `<span class="ini">${esc(initials(n))}</span>` }
    // self-hosted fonts (public/design-studio/fonts), so the print never depends on the fonts of the viewer's machine
    const fu = f => new URL(`${import.meta.env.BASE_URL || './'}design-studio/fonts/${f}.woff2`, window.location.href).href
    const ff = (fam, w, f, st = 'normal') => `@font-face{font-family:'${fam}';font-style:${st};font-weight:${w};font-display:block;src:url(${fu(f)}) format('woff2')}`
    const fonts = [ff('Cinzel', 600, 'cinzel-latin-600-normal'), ff('Cinzel', 700, 'cinzel-latin-700-normal'), ff('Playfair Display', 400, 'playfair-display-latin-400-normal'), ff('Playfair Display', 700, 'playfair-display-latin-700-normal'), ff('Playfair Display', 400, 'playfair-display-latin-400-italic', 'italic'), ff('Inter', 400, 'inter-latin-400-normal'), ff('Inter', 500, 'inter-latin-500-normal'), ff('Inter', 600, 'inter-latin-600-normal'), ff('Inter', 700, 'inter-latin-700-normal')].join('')
    const CZ = "'Cinzel','Trajan Pro',Georgia,serif", PF = "'Playfair Display',Georgia,'Times New Roman',serif", IN = "'Inter','Segoe UI',Arial,sans-serif"
    const crest = pr.logo || (typeof institute === 'object' && institute?.logoUrl) || new URL(gnsiCrest, window.location.href).href
    const css = `<style>${fonts}
.doc{position:relative;font-family:${IN};color:#1b2333;-webkit-font-smoothing:antialiased}
.doc .wmk{position:absolute;left:50%;top:50%;width:330px;height:330px;margin:-150px 0 0 -165px;background:url("${esc(crest)}") center/contain no-repeat;opacity:.045;pointer-events:none;z-index:0}
.doc>*{position:relative;z-index:1}
.lh{display:flex;align-items:center;gap:14px;padding:0 2px 10px}.lh img{width:70px;height:70px;object-fit:contain;flex:none}.lh .sp{width:70px;flex:none}
.lh .tx{flex:1;text-align:center}.lh .nm{font:700 21px ${CZ};letter-spacing:.05em;color:${A};line-height:1.15}
.lh .ad{font:600 9px ${IN};letter-spacing:.26em;text-transform:uppercase;color:#8a6a24;margin-top:6px}.lh .ct{font:400 9.5px ${IN};color:#5d6b82;margin-top:3px;letter-spacing:.03em}
.lh-rl{border-top:2.5px solid ${A};margin:0}.lh-rl+.lh-rl{border-top:.75px solid ${G};margin:2px 0 8px}
.lh-rf{display:flex;justify-content:space-between;align-items:baseline;font:400 10px ${IN};color:#3d4a60;margin:0 2px}.lh-rf b{font-weight:600;color:${A};letter-spacing:.04em}.lh-rf u{display:inline-block;width:130px;border-bottom:.75px solid #b9a77a;text-decoration:none;margin-left:4px}
.dt-t{text-align:center;margin:14px 0 14px}.dt-t .ey{font:600 8.5px ${IN};letter-spacing:.34em;color:#8a6a24;text-transform:uppercase}
.dt-t h1{margin:6px 0 0;font:700 31px ${PF};letter-spacing:.01em;color:${A};line-height:1.05}
.dt-t .orn{display:flex;align-items:center;justify-content:center;gap:8px;margin:8px 0 6px}.dt-t .orn i{height:.75px;width:110px;background:linear-gradient(90deg,transparent,${G})}.dt-t .orn i:last-child{background:linear-gradient(90deg,${G},transparent)}
.dt-t .orn b{width:6px;height:6px;border:1px solid ${G};transform:rotate(45deg)}.dt-t .orn s{width:3px;height:3px;background:${G};transform:rotate(45deg)}
.dt-t .wh{font:italic 400 13px ${PF};color:#4a5568}
.dt-st{display:flex;border:.75px solid #cdbb8a;border-radius:10px;overflow:hidden;margin:0 0 14px;background:#fff}
.dt-st div{flex:1;padding:9px 14px 8px;text-align:center;position:relative}.dt-st div+div{border-left:.75px solid #e6dcc2}
.dt-st b{display:block;font:700 21px ${CZ};color:${A};line-height:1.1}.dt-st span{display:block;margin-top:3px;font:600 7.5px ${IN};letter-spacing:.28em;text-transform:uppercase;color:#7a869a}
.dt-st .rp{background:${A};border-left:0}.dt-st .rp b{color:#f1dfae}.dt-st .rp span{color:#cdb77f}
.dt-rm{display:flex;align-items:stretch;border:.75px solid #d9cfb5;border-radius:10px;margin:0 0 9px;overflow:hidden;break-inside:avoid;background:rgba(255,255,255,.92)}
.dt-rm .bd{width:92px;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;background:${A};color:#fff;border-right:2.5px solid ${G};padding:10px 0}
.dt-rm .bd small{font:600 7.5px ${IN};letter-spacing:.32em;color:#cdb77f;padding-left:.32em}.dt-rm .bd b{font:700 30px ${CZ};line-height:1;color:#f1dfae;margin-top:3px}
.dt-rm .pp{flex:1;display:flex;flex-wrap:wrap;gap:10px 26px;align-items:center;padding:12px 20px}.dt-rm .pp .no{color:#98a2b3;font:italic 12px ${PF}}
.dt-p{display:flex;align-items:center;gap:13px}.dt-p .ph{width:50px;height:50px;border-radius:50%;padding:2px;background:linear-gradient(135deg,#d9bf7a,#8a6a24);flex:none}
.dt-p .ph img,.dt-p .ph .ini{width:100%;height:100%;border-radius:50%;object-fit:cover;display:flex;align-items:center;justify-content:center;background:#fbf7ec;color:${A};font:700 16px ${PF};border:2px solid #fff;box-sizing:border-box}
.dt-p .rl2{font:600 7.5px ${IN};letter-spacing:.28em;color:#8a6a24;text-transform:uppercase}.dt-p .nm{font:700 15.5px ${PF};color:#121a2b;margin-top:2px}.dt-p .ds{font:italic 400 11px ${PF};color:#5d6b82;margin-top:1px}
.dt-rm .sg{width:180px;flex:none;border-left:.75px solid #e6dcc2;padding:10px 18px 10px;display:flex;flex-direction:column;justify-content:flex-end;gap:16px;background:#fdfbf6}
.dt-rm .sg div{border-top:.75px solid #9a8a62;padding-top:3px;font:600 7px ${IN};letter-spacing:.28em;color:#8a6a24;text-transform:uppercase}
.dt-nt{margin:14px 0 0;padding:9px 14px 9px 16px;border-left:2.5px solid ${G};background:#faf6ec;border-radius:0 8px 8px 0;font:400 10.5px/1.6 ${IN};color:#2e3b52;white-space:pre-line}.dt-nt b{display:block;font:600 7.5px ${IN};letter-spacing:.3em;color:#8a6a24;text-transform:uppercase;margin-bottom:2px}
.dt-sig{display:flex;justify-content:space-between;align-items:flex-end;margin-top:22px;break-inside:avoid}
.dt-seal{width:96px;height:96px;border-radius:50%;border:1px dashed #b8923a;display:flex;align-items:center;justify-content:center;text-align:center;font:600 7.5px ${IN};letter-spacing:.24em;color:#8a6a24;margin-left:18px}
.dt-seal.im{border:0;width:auto;height:auto}.dt-sig .dt-seal img{display:block;width:112px;height:112px;object-fit:contain;transform:rotate(-9deg);mix-blend-mode:multiply;opacity:.9;max-width:none;max-height:none;margin:0}
.dt-sig>div:last-child{width:240px;text-align:center}.dt-sig img{display:block;max-height:66px;max-width:200px;margin:0 auto 2px;object-fit:contain}.dt-sig .sp{height:44px}
.dt-sig .ln{border-top:.75px solid ${A};padding-top:6px;font:700 12px ${CZ};letter-spacing:.1em;color:${A}}.dt-sig .nm{font:600 11px ${IN};color:#1b2333;margin-top:3px}.dt-sig .or{font:500 8px ${IN};letter-spacing:.18em;text-transform:uppercase;color:#7a869a;margin-top:3px}
.dt-ft{margin-top:18px;padding-top:6px;border-top:.75px solid #e6dcc2;text-align:center;font:400 8.5px ${IN};letter-spacing:.08em;color:#98a2b3}</style>`
    const cards = rooms.map(r => {
      const names = (plan.duty[r.id] || []).filter(Boolean), num = String(r.name).replace(/^room\s*/i, '') || r.name
      const ppl = names.length ? names.map((n, k) => `<div class="dt-p"><div class="ph">${face(n)}</div><div><div class="rl2">${names.length > 1 ? `Invigilator ${k + 1}` : 'Invigilator'}</div><div class="nm">${esc(n)}</div>${desig(n) ? `<div class="ds">${esc(desig(n))}</div>` : ''}</div></div>`).join('') : '<span class="no">Not assigned yet</span>'
      return `<div class="dt-rm"><div class="bd"><small>${/^room/i.test(r.name) ? 'ROOM' : 'HALL'}</small><b>${esc(num)}</b></div><div class="pp">${ppl}</div>${signed ? '<div class="sg"><div>Time in</div><div>Signature</div></div>' : ''}</div>`
    }).join('')
    const note = pr.dutyNote || 'All invigilators are requested to report 15 minutes prior to the scheduled examination time. Collect the question papers and OMR sheets from the Exam Coordinator.'
    // official letterhead: crest, institute name, address and contacts, a double rule, then Ref. No. and Date
    const inst = typeof institute === 'object' && institute ? institute : {}
    const contacts = [inst.phone ? `Ph: ${inst.phone}` : '', inst.email, inst.website].filter(Boolean).join('  ·  ')
    const head = `<div class="lh"><img src="${esc(crest)}" alt=""><div class="tx"><div class="nm">${esc(instName)}</div>${instAddr || inst.established ? `<div class="ad">${esc([instAddr, inst.established ? `Estd. ${inst.established}` : ''].filter(Boolean).join('  ·  '))}</div>` : ''}${contacts ? `<div class="ct">${esc(contacts)}</div>` : ''}</div><div class="sp"></div></div><div class="lh-rl"></div><div class="lh-rl"></div>
<div class="lh-rf"><span><b>Ref. No.</b> ${pr.dutyRef ? esc(pr.dutyRef) : '<u></u>'}</span><span><b>Date</b>&nbsp; ${esc(fmtDay(test.date))}</span></div>`
    const seal = pr.coordSeal ? `<div class="dt-seal im"><img src="${esc(pr.coordSeal)}" alt="Office seal"></div>` : '<div class="dt-seal">OFFICE<br>SEAL</div>'
    const longWhen = `${test.date ? new Date(test.date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '—'}${plan.time ? ' · ' + plan.time : ''}`
    return `${css}<div class="doc"><div class="wmk"></div>${head}<div class="dt-t"><div class="ey">${esc(pr.title || test.id)} · Duty roster</div><h1>Invigilators’ Duty</h1><div class="orn"><i></i><s></s><b></b><s></s><i></i></div><div class="wh">${esc(longWhen)}</div></div>
<div class="dt-st"><div><b>${rooms.length}</b><span>Room${rooms.length === 1 ? '' : 's'}</span></div><div><b>${people.size}</b><span>Invigilator${people.size === 1 ? '' : 's'}</span></div>${report ? `<div class="rp"><b>${esc(report)}</b><span>Report by</span></div>` : ''}</div>
${cards}
<div class="dt-nt"><b>Instructions</b>${esc(note)}</div>
<div class="dt-sig">${seal}<div>${pr.coordSig ? `<img src="${esc(pr.coordSig)}" alt="Signature">` : '<div class="sp"></div>'}<div class="ln">Exam Coordinator</div>${pr.coordinator ? `<div class="nm">${esc(pr.coordinator)}</div>` : ''}<div class="or">${esc(instName)}</div></div></div>
<div class="dt-ft">${esc([instName, instAddr, inst.website].filter(Boolean).join('  ·  '))}</div></div>`
  }
  const out = {
    plan: () => go('Seating plan', roomsOut().map(r => {
      const list = seated(r), at = new Map(list.map(s => [plan.assign[s.id].seat, s]))
      const { D, groups } = benchesOf(r), aisle = '<td style="width:12mm;border:0;background:none"></td>', blank = '<th style="border:0;background:none"></th>'
      const bench = r.cols > 1 ? `<tr>${groups.map((n, i) => (i ? blank : '') + `<th colspan="${n}">${benchName(i, groups.length).replace('◀ ', '').replace(' ▶', '').toUpperCase()}</th>`).join('')}</tr>` : ''
      const cell = (i, j) => { const seat = seatLabel(i, j), s = at.get(seat), bl = (plan.blocked || []).includes(blockKey(r.id, seat)), c = s && batchColor.get(s.batch)
        return (j > 0 && j % D === 0 ? aisle : '') + `<td style="${bl ? 'background:repeating-linear-gradient(45deg,#eee,#eee 4px,#ddd 4px,#ddd 8px)' : c ? `background:${c[0]}` : ''}"><b>${seat}${bl ? ' ✕' : ''}</b>${s ? `<span style="font-weight:700">${esc(pr.big ? s.name : short(s.name))}</span>${pr.showGcc ? '<br>' + esc(s.gcc) : ''}${pr.showBatch && s.batch ? '<br><span style="color:#555;font-size:9px">' + esc(s.batch) + '</span>' : ''}` : ''}</td>` }
      const rows = bench + Array.from({ length: r.rows }, (_, i) => `<tr>${Array.from({ length: r.cols }, (_, j) => cell(i, j)).join('')}</tr>`).join('')
      const blocked = (plan.blocked || []).filter(k => k.startsWith(r.id + '|')).length
      return `<div class="pg">${hdr(`<small>ROOM</small>${esc(r.name)}`)}<div class="stats"><span><b>${list.length}</b> students</span><span><b>${capacityOf(r)}</b> seats</span>${blocked ? `<span><b>${blocked}</b> blocked</span>` : ''}<span>Invigilators: <b>${esc(dutyOf(r))}</b></span></div><div class="doorrow"><span>🚪 Door</span><span>Teacher's desk</span></div><div class="board">FRONT / BOARD</div><table class="grid${pr.big ? ' big' : ''}">${rows}</table>${legendHtml(list)}${pr.instructions.trim() ? `<div class="ins">${esc(pr.instructions)}</div>` : ''}${sigsHtml()}</div>`
    }).join('') || '<p>No seats allotted yet.</p>'),
    sign: () => go('Room door signs', roomsOut().map(r => `<div class="pg"><div class="sign"><div class="org">${esc(instName)}</div><div class="exm">${esc(pr.title || test.id)}</div><div class="when">${esc(fmtDay(test.date))}${plan.time ? ' · ' + esc(plan.time) : ''}</div><div class="big">${esc(r.name.replace(/^room\s*/i, '') || r.name)}</div><div class="lbl">${/^room/i.test(r.name) ? 'ROOM' : ''}</div><div class="cnt">${seated(r).length} students · Invigilators: <b>${esc(dutyOf(r))}</b></div><table><thead><tr><th>Seat</th><th>Name</th><th>GCC</th><th>Batch</th></tr></thead><tbody>${seated(r).map(s => `<tr><td class="sn">${esc(plan.assign[s.id].seat)}</td><td><b>${esc(s.name)}</b></td><td>${esc(s.gcc)}</td><td>${esc(s.batch)}</td></tr>`).join('')}</tbody></table></div></div>`).join('') || '<p>No seats allotted yet.</p>'),
    desk: () => go('Desk labels', `<div>${roomsOut().flatMap(r => seated(r).map(s => `<div class="dl"><div class="rm">${esc(r.name)}</div><div class="sno">${esc(plan.assign[s.id].seat)}</div><div class="nm">${esc(s.name)}</div><div class="mt">GCC ${esc(s.gcc)}${s.batch ? ' · ' + esc(s.batch) : ''}</div></div>`)).join('') || '<p>No seats allotted yet.</p>'}</div>`),
    door: () => go('Door list', `<div>${hdr('<small>NOTICE</small>Where to sit')}<h2>All students (A–Z)</h2><table><thead><tr><th>#</th><th>Name</th><th>GCC</th><th>Batch</th><th>Room</th><th>Seat</th></tr></thead><tbody>${[...seatedAll].sort((a, b) => a.name.localeCompare(b.name)).map((s, i) => { const q = roomOfStudent(plan, s.id); return `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td>${esc(s.gcc)}</td><td>${esc(s.batch)}</td><td><b>${esc(q?.room)}</b></td><td><b>${esc(q?.seat)}</b></td></tr>` }).join('')}</tbody></table>${pr.instructions.trim() ? `<div class="ins">${esc(pr.instructions)}</div>` : ''}${sigsHtml()}</div>`),
    attend: () => go('Attendance sheets', roomsOut().map(r => `<div class="pg">${hdr(`<small>ATTENDANCE</small>${esc(r.name)}`)}<div class="sub">Invigilators: <b>${esc(dutyOf(r))}</b></div><table><thead><tr><th>Seat</th><th>Name</th><th>GCC</th><th>Batch</th><th>Present</th><th>Signature</th></tr></thead><tbody>${seated(r).map(s => `<tr class="sig"><td>${esc(plan.assign[s.id].seat)}</td><td>${esc(s.name)}</td><td>${esc(s.gcc)}</td><td>${esc(s.batch)}</td><td></td><td></td></tr>`).join('')}</tbody></table><p class="sub" style="margin-top:10px">Present ____ · Absent ____ · Malpractice cases ____ · Answer sheets collected ____</p>${sigsHtml()}</div>`).join('') || '<p>No seats allotted yet.</p>'),
    slips: () => go('Seat slips', `<div>${[...seatedAll].sort((a, b) => a.name.localeCompare(b.name)).map(s => { const q = roomOfStudent(plan, s.id), c = batchColor.get(s.batch)
      return `<div style="display:inline-block;width:47%;margin:1%;border:1.2px dashed #444;border-radius:8px;vertical-align:top;font-size:12px;page-break-inside:avoid;overflow:hidden"><div style="background:${pr.accent};color:#fff;padding:6px 10px;display:flex;align-items:center;gap:8px">${pr.logo ? `<img src="${esc(pr.logo)}" style="height:26px;max-width:46px;object-fit:contain;background:#fff;border-radius:4px;padding:2px" alt="">` : ''}<div style="flex:1"><b>${esc(instName)}</b><div style="font-size:10px;opacity:.9">${esc(pr.title || test.id)} · ${esc(fmtDay(test.date))}${plan.time ? ' · ' + esc(plan.time) : ''}</div></div></div><div style="padding:8px 10px"><div style="font-size:15px"><b>${esc(s.name)}</b></div><div style="color:#444">GCC ${esc(s.gcc)}${s.batch ? ' · ' + esc(s.batch) : ''}</div><div style="margin-top:6px;padding:5px 8px;border-radius:6px;font-size:17px;background:${c ? c[0] : '#f1f5f9'}"><b>${esc(q?.room)} · Seat ${esc(q?.seat)}</b></div>${pr.footerText ? `<div style="font-size:9.5px;color:#666;margin-top:5px">${esc(pr.footerText)}</div>` : ''}</div></div>` }).join('')}</div>`),
    duty: (signed = true) => setPrev({ title: `Invigilator duty chart · ${signed ? 'with' : 'without'} signature`, duty: true, signed, html: docHtml('Invigilator duty', dutyBody(signed), pr, stampText(), { preview: true }) }),
    csv: () => { const url = URL.createObjectURL(new Blob([planToCsv(plan, everyone)], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = `Seating_${test.id}.csv`.replace(/\s+/g, '_'); a.click(); URL.revokeObjectURL(url) },
  }
  const pickImage = (file, field, max = 220, put = url => setPrint({ [field]: url })) => {        // a logo, seal or signature: kept small (under about 60 KB) because it is saved inside a setting
    if (!file) return; const fr = new FileReader()
    fr.onload = () => { const im = new Image(); im.onload = () => { const url = fitDataUrl(im.width, im.height, (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h); return c.toDataURL('image/png') }, { max }); put(url) }; im.src = fr.result }
    fr.readAsDataURL(file)
  }
  const pickLogo = file => pickImage(file, 'logo', 220)
  // hand the duty list to the Notice Maker (Notices → Notice maker), where it becomes the formal “Invigilators’ Duty” notice
  // the Notice Maker keeps only data: pictures, so a built-in seal / signature (a file URL) is read in first
  const asDataUrl = async u => { if (!u || /^data:/.test(u)) return u || ''; try { const b = await (await fetch(u)).blob(); return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = () => res(''); fr.readAsDataURL(b) }) } catch { return '' } }
  const makeDutyNotice = async () => {
    try {
      const [{ PRESETS, setInstitute }, { getInstitute }] = await Promise.all([import('./noticeMaker.js'), import('./systemSettings')])
      setInstitute(getInstitute())
      const n = PRESETS['Invigilators’ Duty'](), rooms = plan.rooms
      n.duty = { ...n.duty, series: String(pr.title || `${kindName ? kindName + ' — ' : ''}${test.id}`).toUpperCase(), dateLine: `Date: ${fmtDay(test.date)}`, shift: plan.time ? `Time: ${plan.time}` : '',
        rows: rooms.map(r => ({ room: String(r.name).replace(/^room\s*/i, ''), name: (plan.duty[r.id] || []).filter(Boolean).join(', ') })), stamp: await asDataUrl(pr.coordSeal), sign: await asDataUrl(pr.coordSig) }
      localStorage.setItem('gnsi:notice-maker-current', JSON.stringify(n))
      setMsg?.('✅ Duty notice prepared — open Notices → Notice maker to check, print or download it')
    } catch { setMsg?.('❌ Could not prepare the notice') }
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
          {Object.entries(KINDS).length > 1 && Object.entries(KINDS).map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={kind === k} style={chip(kind === k)} onClick={() => { if (dirty && canEdit) putSetting?.(key, JSON.stringify(plan)); setKind(k); const t = EXAM_KINDS[k].tests(); setTestNo((t.find(x => x.date >= today) || t[0]).no) }}>{v.label}</button>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '2fr 1fr 1fr', gap: 10 }}>
          <label style={lab}>Test<select className="px-input" value={test.no} onChange={e => { if (dirty && canEdit) putSetting?.(key, JSON.stringify(plan)); setTestNo(Number(e.target.value)) }}>{tests.map(t => <option key={t.no} value={t.no}>{t.id} · {fmtDay(t.date)}</option>)}</select></label>
          <label style={lab}>Time<input className="px-input" disabled={!editable} value={plan.time || ''} onChange={e => edit({ time: e.target.value })} /></label>
          <div style={{ ...lab, alignSelf: 'end', paddingBottom: 8 }}>{locked ? '🔒 Locked' : canEdit ? (autoState === 'failed' && dirty ? '⚠ Not saved — press Save' : dirty ? (autoState === 'saving' ? 'Saving…' : '● Saving in a moment…') : '✓ Saved') : 'View only'}</div>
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
            <select className="px-input" style={{ width: 'auto' }} value={copyFrom} onChange={e => setCopyFrom(e.target.value)}><option value="">— another test —</option>{Object.keys(settings).filter(k => k.startsWith('arrange:') && !k.endsWith(':brand') && k !== key).sort().map(k => { const [, kd, no] = k.split(':'); return <option key={k} value={k}>{EXAM_KINDS[kd]?.tests().find(t => String(t.no) === no)?.id || k}</option> })}</select></label>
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

      <PremiumCard title="Overview" subtitle="Seating at a glance — tap a batch to highlight it on the seat map">
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(5, 1fr)', gap: 8, marginBottom: 10 }}>
          {[['Seated', seatedAll.length + ' / ' + everyone.length, '#0f7a4c'], ['Unseated', Math.max(0, everyone.length - seatedAll.length), everyone.length - seatedAll.length ? '#b42318' : '#0f7a4c'], ['Capacity', cap, PX.navy], ['Free seats', Math.max(0, cap - (plan.blocked || []).length - seatedAll.length), PX.navy], ['Blocked', (plan.blocked || []).length, '#8a5a00']].map(([l, v, c]) => <div key={l} style={{ padding: '10px 12px', borderRadius: 12, background: '#f7f9fc', border: `1px solid ${PX.line}` }}><div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub }}>{l}</div><div style={{ fontSize: 22, fontWeight: 900, color: c }}>{v}</div></div>)}
        </div>
        {seatedAll.length > 0 && (() => { const a = attendanceSummary(plan, everyone); return a.total ? <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '0 0 10px', fontSize: 13, fontWeight: 700 }}><span style={{ color: '#0f7a4c' }}>✔ {a.present} present</span><span style={{ color: '#b42318' }}>✖ {a.absent} absent</span><span style={{ color: PX.sub }}>Same-batch neighbour score: <b style={{ color: conflicts.cost ? '#b42318' : '#0f7a4c' }}>{conflicts.cost}</b>{conflicts.cost ? '' : ' (ideal)'}</span></div> : <div style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 700, color: PX.sub }}>Same-batch neighbour score: <b style={{ color: conflicts.cost ? '#b42318' : '#0f7a4c' }}>{conflicts.cost}</b>{conflicts.cost ? ' — use ✨ Optimise on the seat map' : ' (ideal)'}</div> })()}
        {batchColor.size > 0 && plan.rooms.length > 0 && <div style={{ overflowX: 'auto', marginBottom: 10 }}><table style={{ borderCollapse: 'collapse', fontSize: 12.5, minWidth: 320 }}><thead><tr><th style={{ textAlign: 'left', padding: '4px 10px', color: PX.sub }}>Room</th>{[...batchColor.keys()].map(b => <th key={b} style={{ padding: '4px 10px', color: PX.sub }}>{b}</th>)}<th style={{ padding: '4px 10px', color: PX.sub }}>Total</th></tr></thead><tbody>{plan.rooms.map(r => { const l = seated(r); return <tr key={r.id} style={{ borderTop: `1px solid ${PX.line}` }}><td style={{ padding: '4px 10px', fontWeight: 800, color: PX.navy }}>{r.name}</td>{[...batchColor.keys()].map(b => <td key={b} style={{ textAlign: 'center', padding: '4px 10px' }}>{l.filter(x => x.batch === b).length || '–'}</td>)}<td style={{ textAlign: 'center', padding: '4px 10px', fontWeight: 800 }}>{l.length}/{capacityOf(r)}</td></tr> })}</tbody></table></div>}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {[...batchColor.entries()].map(([b, c]) => <button key={b} type="button" onClick={() => setHiBatch(h => (h === b ? '' : b))} style={{ padding: '4px 11px', borderRadius: 99, border: `1.5px solid ${hiBatch === b ? PX.navy : c[1]}`, background: c[0], fontWeight: 700, fontSize: 12.5, cursor: 'pointer', color: '#222' }}>{b} · {seatedAll.filter(s => s.batch === b).length}</button>)}
          {hiBatch && <button type="button" className="px-hbtn" onClick={() => setHiBatch('')}>Clear highlight</button>}
          {everyone.length > cap && editable && <button type="button" className="px-btn gold" onClick={fitRooms}>＋ Add rooms to fit everyone ({everyone.length - cap} short)</button>}
          <label style={{ marginLeft: 'auto', fontSize: 12.5, fontWeight: 700, color: PX.sub, display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={dense} onChange={e => setDense(e.target.checked)} /> Compact seats</label>
        </div>
      </PremiumCard>

      <PremiumCard title="Priority seating" subtitle="Students who must sit in the front row (eyesight, hearing, other needs). They are moved to row A of their room and pinned.">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {(plan.front || []).map(id => { const st = byId.get(String(id)); return st ? <span key={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 99, background: '#fff6dc', border: '1px solid #e6c97a', fontWeight: 700, fontSize: 12.5 }}>{short(st.name)}<button type="button" disabled={!editable} onClick={() => edit({ front: (plan.front || []).filter(x => String(x) !== String(id)) })} aria-label={`Remove ${st.name}`} style={{ border: 0, background: 'none', cursor: 'pointer' }}>✕</button></span> : null })}
          <select className="px-input" style={{ width: 240 }} disabled={!editable} value="" aria-label="Add a student" onChange={e => { if (e.target.value) edit({ front: [...new Set([...(plan.front || []).map(String), e.target.value])] }) }}>
            <option value="">＋ Add a student…</option>
            {[...everyone].sort((a, b) => a.name.localeCompare(b.name)).filter(st => !(plan.front || []).map(String).includes(String(st.id))).map(st => <option key={st.id} value={st.id}>{st.name} · {st.gcc}</option>)}
          </select>
          <button type="button" className="px-btn gold" disabled={!editable || !(plan.front || []).length} onClick={applyFront}>Move to front row</button>
        </div>
      </PremiumCard>

      <PremiumCard title="Seat map" right={canEdit ? <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button type="button" disabled={!editable} style={chip(seatMode === 'move')} onClick={() => { setSeatMode('move'); setPick(null) }}>↔ Move / swap</button><button type="button" disabled={!editable} style={chip(seatMode === 'block')} onClick={() => { setSeatMode('block'); setPick(null) }}>🚫 Block seats</button><button type="button" style={chip(seatMode === 'attend')} onClick={() => { setSeatMode('attend'); setPick(null) }}>✔ Attendance</button><button type="button" style={chip(showConf)} onClick={() => setShowConf(v => !v)} title="Outline seats next to a classmate of the same batch">⚠ Neighbours {conflicts.bad.size ? `(${conflicts.bad.size})` : ''}</button><button type="button" className="px-hbtn" disabled={!editable || !conflicts.cost} onClick={optimise} title="Swaps students inside each room to reduce same-batch neighbours (pinned students stay)">✨ Optimise</button><button type="button" className="px-hbtn" disabled={!editable || !history.length} onClick={undo}>↩ Undo</button></span> : null}
        subtitle={seatMode === 'attend' ? 'Attendance mode: tap a seat to mark that student absent (red) or present again' : editable ? (seatMode === 'block' ? 'Click an empty seat to block it (broken desk, reserved) or to unblock it' : pick ? `Now click the seat to move ${short(byId.get(String(Object.entries(plan.assign).find(([, a]) => a.room === pick.room && a.seat === pick.seat)?.[0]))?.name)} to (an occupied seat swaps)` : 'Click a student’s seat, then another seat to move or swap') : 'Where everyone sits'}>
        {plan.rooms.map(r => {
          const at = new Map(everyone.filter(s => plan.assign[s.id]?.room === r.id).map(s => [plan.assign[s.id].seat, s]))
          return (
            <div key={r.id} style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
                <div style={{ fontWeight: 800, color: PX.navy }}>{r.name} · {at.size}/{capacityOf(r)}</div>
                <div style={{ flex: '1 1 120px', maxWidth: 220, height: 8, borderRadius: 99, background: '#e8edf5', overflow: 'hidden' }}><div style={{ width: `${Math.min(100, Math.round(at.size / Math.max(1, capacityOf(r)) * 100))}%`, height: '100%', background: at.size > capacityOf(r) ? '#b42318' : at.size === capacityOf(r) ? '#0f7a4c' : PX.gold || '#c8962a' }} /></div>
                <span style={{ fontSize: 11.5, color: PX.sub }}>{Math.round(at.size / Math.max(1, capacityOf(r)) * 100)}% full</span>
                {at.size > 0 && <button type="button" className="px-hbtn" onClick={() => { onlyRoom.current = new Set([r.id]); out.plan(); onlyRoom.current = null }}>🖨 Print this room</button>}
              </div>
              <div style={{ overflowX: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: PX.sub, marginBottom: 4, minWidth: 320 }}><span>🚪 Door</span><span style={{ background: PX.navy, color: '#fff', borderRadius: 6, padding: '3px 40px', letterSpacing: '.3em', fontWeight: 800, fontSize: 10.5 }}>FRONT · BOARD</span><span>🧑‍🏫 Teacher</span></div>
                {(() => { const { groups } = benchesOf(r), tpl = groups.map(n => `repeat(${n}, minmax(78px, 1fr))`).join(' 34px '), bench = { padding: '4px 8px', borderRadius: 8, background: '#eaf0fb', color: PX.navy, fontWeight: 800, fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', textAlign: 'center' }, minW = Math.min(r.cols, 12) * 82 + (groups.length - 1) * 34
                  return <>
                    {r.cols > 1 && <div style={{ display: 'grid', gridTemplateColumns: tpl, gap: 4, marginBottom: 4, minWidth: minW }}>{groups.map((n, i) => <Fragment key={i}>{i > 0 && <div />}<div style={{ ...bench, gridColumn: `span ${n}` }}>{benchName(i, groups.length)}</div></Fragment>)}</div>}
                    <div style={{ display: 'grid', gridTemplateColumns: tpl, gap: 4, minWidth: minW }}>
                  {seatsOf(r).map((seat, idx) => { const s = at.get(seat), on = pick && pick.room === r.id && pick.seat === seat, bl = (plan.blocked || []).includes(blockKey(r.id, seat)), pin = s && (plan.pinned || []).map(String).includes(String(s.id)), hit = s && find.trim().length > 1 && (s.name + ' ' + s.gcc).toLowerCase().includes(find.trim().toLowerCase())
                    return <Fragment key={seat}>{r.cols > 1 && idx % r.cols > 0 && (idx % r.cols) % benchesOf(r).D === 0 && <div aria-hidden="true" style={{ borderLeft: '2px dashed #cdd6e6', margin: '0 15px' }} />}<button type="button" disabled={!(editable || (canEdit && seatMode === 'attend'))} draggable={editable && seatMode === 'move' && !!s} onDragStart={() => { dragRef.current = { room: r.id, seat } }} onDragOver={e => { if (editable && seatMode === 'move') e.preventDefault() }} onDrop={e => { e.preventDefault(); dropOn(r.id, seat) }} onClick={() => seatClick(r.id, seat)} title={bl ? 'Blocked' : s ? `${s.name} · ${s.batch}` : 'Empty'} style={{ textAlign: 'left', padding: '4px 6px', minHeight: dense ? 34 : 46, borderRadius: 8, border: showConf && conflicts.bad.has(r.id + '|' + seat) ? '3px dashed #dc2626' : `1.5px solid ${hit ? '#d97706' : on ? PX.gold || '#c8962a' : s ? (batchColor.get(s.batch)?.[1] || '#bfe3cc') : PX.line}`, background: bl ? 'repeating-linear-gradient(45deg,#eee,#eee 4px,#ddd 4px,#ddd 8px)' : hit ? '#fff1d6' : on ? '#fff6dc' : s ? (batchColor.get(s.batch)?.[0] || '#f3fbf6') : '#fafafa', cursor: editable ? 'pointer' : 'default', fontSize: 11, opacity: hiBatch && (!s || s.batch !== hiBatch) ? 0.28 : 1, ...(s && (plan.absent || []).map(String).includes(String(s.id)) ? { background: '#fde8e8', textDecoration: 'line-through' } : {}) }}><small style={{ color: PX.sub }}>{seat}{pin ? ' 📌' : ''}{bl ? ' 🚫' : ''}</small><span style={{ display: 'block', fontWeight: 700, color: PX.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s ? short(s.name) : ''}</span></button></Fragment> })}
                    </div>
                  </> })()}
              </div>
            </div>)
        })}
      </PremiumCard>

      <PremiumCard title="Exam-day attendance" subtitle={(() => { const a = attendanceSummary(plan, everyone); return a.total ? `${a.present} present · ${a.absent} absent of ${a.total}` : 'Seat students first' })()}>
        {!canEdit && <div style={{ color: PX.sub, fontSize: 13 }}>Only the exam team can mark attendance.</div>}
        {plan.rooms.map(r => { const list = everyone.filter(s => plan.assign[s.id]?.room === r.id).sort((a, b) => { const x = seatPos(plan.assign[a.id].seat), y = seatPos(plan.assign[b.id].seat); return (x.row - y.row) || (x.col - y.col) }); if (!list.length) return null
          const ab = list.filter(s => (plan.absent || []).map(String).includes(String(s.id))).length
          return <details key={r.id} style={{ marginBottom: 8 }}><summary style={{ cursor: 'pointer', fontWeight: 800, fontSize: 13.5 }}>{r.name} · {list.length - ab} present · {ab} absent</summary>
            <div style={{ display: 'grid', gap: 4, marginTop: 6, gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill,minmax(240px,1fr))' }}>{list.map(s => { const off = (plan.absent || []).map(String).includes(String(s.id)); return <label key={s.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 10px', borderRadius: 10, border: `1px solid ${off ? '#f1c9c4' : '#bfe3cc'}`, background: off ? '#fdeaea' : '#f3fbf6', fontSize: 13 }}><input type="checkbox" disabled={!canEdit} checked={!off} onChange={e => setAbsent(s.id, !e.target.checked)} /><small style={{ color: PX.sub, minWidth: 28 }}>{plan.assign[s.id].seat}</small>{s.name}</label> })}</div></details> })}
      </PremiumCard>

      <PremiumCard title="Print header & footer" subtitle="Appears on every printout — seating plan, door list, attendance, duty chart and seat slips. Blank fields are filled in automatically from the exam details."
        right={<span style={{ display: 'flex', gap: 6 }}><button type="button" className="px-btn gold" disabled={!editable} onClick={autoPrint}>✨ Auto-create</button><button type="button" className="px-hbtn" disabled={!editable || !plan.print} onClick={() => edit({ print: undefined })}>Reset</button></span>}>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr 1fr', gap: 10 }}>
          <label style={lab}>Exam title (header)<input className="px-input" disabled={!editable} placeholder={smart.title} value={own.title || ''} onChange={e => setPrint({ title: e.target.value })} /></label>
          <label style={lab}>Sub-title<input className="px-input" disabled={!editable} placeholder={smart.subtitle} value={own.subtitle || ''} onChange={e => setPrint({ subtitle: e.target.value })} /></label>
          <label style={lab}>Footer text (every page)<input className="px-input" disabled={!editable} placeholder={smart.footerText} value={own.footerText || ''} onChange={e => setPrint({ footerText: e.target.value })} /></label>
          <label style={{ ...lab, gridColumn: isMobile ? undefined : 'span 2' }}>Header note<input className="px-input" disabled={!editable} placeholder={smart.headerNote} value={own.headerNote || ''} onChange={e => setPrint({ headerNote: e.target.value })} /></label>
          <label style={lab}>Watermark<input className="px-input" disabled={!editable} placeholder="e.g. CONFIDENTIAL" value={pr.watermark} onChange={e => setPrint({ watermark: e.target.value })} /></label>
          <label style={{ ...lab, gridColumn: isMobile ? undefined : 'span 2' }}>Instructions to candidates (printed under the seating plan and door list)<textarea className="px-input" rows={2} disabled={!editable} placeholder={smart.instructions} value={own.instructions || ''} onChange={e => setPrint({ instructions: e.target.value })} /></label>
          <label style={lab}>Signature lines (comma separated)<input className="px-input" disabled={!editable} value={pr.sigs} onChange={e => setPrint({ sigs: e.target.value })} /></label>
          <label style={lab}>Exam Coordinator (name on the duty chart, every test)<input className="px-input" disabled={!editable} placeholder="e.g. Sir ____" defaultValue={pr.coordinator} key={'co' + pr.coordinator} onBlur={e => { if (e.target.value !== pr.coordinator) setBrand({ coordinator: e.target.value.trim() }) }} /></label>
          <label style={lab}>Coordinator signature picture (every test)<span style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 3 }}><input type="file" accept="image/*" disabled={!editable} onChange={e => { pickImage(e.target.files?.[0], 'coordSig', 420, url => setBrand({ coordSig: url })); e.target.value = '' }} />{pr.coordSig && <><img src={pr.coordSig} alt="Signature" style={{ height: 30 }} /><button type="button" className="px-hbtn" disabled={!editable} onClick={() => setBrand({ coordSig: '' })}>Remove</button></>}</span></label>
          <label style={lab}>Office seal picture (every test; a PNG with a clear background prints best)<span style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 3 }}><input type="file" accept="image/*" disabled={!editable} onChange={e => { pickImage(e.target.files?.[0], 'coordSeal', 360, url => setBrand({ coordSeal: url })); e.target.value = '' }} />{pr.coordSeal && <><img src={pr.coordSeal} alt="Office seal" style={{ height: 34 }} /><button type="button" className="px-hbtn" disabled={!editable} onClick={() => setBrand({ coordSeal: '' })}>Remove</button></>}</span></label>
          <label style={lab}>Ref. No. on the duty chart<input className="px-input" disabled={!editable} placeholder="blank = a line to write it by hand" value={pr.dutyRef} onChange={e => setPrint({ dutyRef: e.target.value })} /></label>
          <label style={{ ...lab, gridColumn: isMobile ? undefined : 'span 2' }}>Note on the duty chart<textarea className="px-input" rows={2} disabled={!editable} placeholder="All invigilators are requested to report 15 minutes prior to the scheduled examination time." value={pr.dutyNote} onChange={e => setPrint({ dutyNote: e.target.value })} /></label>
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginTop: 10, fontSize: 13, fontWeight: 700 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Colour <input type="color" disabled={!editable} value={pr.accent} onChange={e => setPrint({ accent: e.target.value })} /></label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Logo <input type="file" accept="image/*" disabled={!editable} onChange={e => { pickLogo(e.target.files?.[0]); e.target.value = '' }} /></label>
          {pr.logo && <><img src={pr.logo} alt="Logo" style={{ height: 30 }} /><button type="button" className="px-hbtn" disabled={!editable} onClick={() => setPrint({ logo: '' })}>Remove logo</button></>}
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Paper <select className="px-input" style={{ width: 90 }} disabled={!editable} value={pr.paper} onChange={e => setPrint({ paper: e.target.value })}><option>A4</option><option>A3</option><option>Letter</option><option>Legal</option></select></label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>Orientation <select className="px-input" style={{ width: 110 }} disabled={!editable} value={pr.orient} onChange={e => setPrint({ orient: e.target.value })}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
          {[['pageNo', 'Page numbers'], ['stamp', 'Printed date & time'], ['sigOn', 'Signature lines'], ['big', 'Large, easy-to-read print'], ['showGcc', 'Show GCC'], ['showBatch', 'Show batch']].map(([k, l]) => <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" disabled={!editable} checked={!!pr[k]} onChange={e => setPrint({ [k]: e.target.checked })} />{l}</label>)}
        </div>
        <div style={{ marginTop: 12, border: `1px dashed ${PX.line}`, borderRadius: 12, padding: 10, background: '#fff' }}>
          <style>{headerCss(pr)}</style>
          <div style={{ fontSize: 11, fontWeight: 800, color: PX.sub, letterSpacing: '.08em', textTransform: 'uppercase', marginBottom: 4 }}>Header preview</div>
          <div dangerouslySetInnerHTML={{ __html: hdr('<small>ROOM</small>Room 1') }} />
          <div style={{ fontSize: 11, color: PX.sub, display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${PX.line}`, paddingTop: 4 }}><span>{pr.footerText || 'Footer text'}</span><span>{pr.stamp ? 'Printed …' : ''}</span><span style={{ color: pr.accent, fontWeight: 800 }}>{pr.pageNo ? 'Page 1 of 1' : ''}</span></div>
        </div>
      </PremiumCard>

      <PremiumCard title="Print & export" subtitle={dirty ? 'Printouts use what is on screen. Save the plan so everyone sees the same one.' : 'Printouts use the saved plan.'}>
        <div style={{ margin: '0 0 10px', padding: '8px 12px', borderRadius: 10, background: '#eef4ff', color: '#1d4ed8', fontSize: 12.5, fontWeight: 600 }}>💡 In the print window, untick <b>Headers and footers</b> (the browser’s own date and title) and tick <b>Background graphics</b>, so only this header, footer and the batch colours print.</div>
        {plan.rooms.length > 1 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10, fontSize: 12.5, fontWeight: 700, color: PX.sub }}>Print only:
          {plan.rooms.map(r => <label key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 4, color: PX.navy }}><input type="checkbox" checked={printSel.has(r.id)} onChange={e => setPrintSel(sel => { const n = new Set(sel); e.target.checked ? n.add(r.id) : n.delete(r.id); return n })} />{r.name}</label>)}
          <span style={{ fontWeight: 600 }}>{printSel.size ? '' : '(none ticked = all rooms)'}</span></div>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="px-btn gold" disabled={!seatedCount} onClick={out.plan}>🗺️ Seating plan (per room)</button>
          <button type="button" className="px-btn gold" disabled={!seatedCount} onClick={out.sign}>🚪 Room door signs (big)</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={out.desk}>🏷️ Desk labels</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={out.door}>🚪 Door list (A–Z)</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={out.slips}>🎫 Seat slips</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={out.attend}>📋 Attendance sheets</button>
          <button type="button" className="px-btn gold" onClick={() => out.duty(true)} title="Room cards with TIME IN and SIGNATURE boxes, for invigilators to sign">🧑‍🏫 Duty chart · with signature</button>
          <button type="button" className="px-btn ghost" onClick={() => out.duty(false)} title="The same chart without the TIME IN and SIGNATURE boxes, for the notice board">🧑‍🏫 Duty chart · without signature</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={out.csv}>⬇ CSV</button>
          <button type="button" className="px-btn ghost" disabled={!seatedCount} onClick={copyMessage}>📱 Copy as message</button>
        </div>
      </PremiumCard>
      {prev && (
        <div role="dialog" aria-modal="true" aria-label={prev.title} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(14,32,63,.62)', display: 'flex', alignItems: 'stretch', justifyContent: 'center', padding: isMobile ? 0 : 14 }} onClick={() => setPrev(null)}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 1000, background: '#fff', borderRadius: isMobile ? 0 : 14, display: 'flex', flexDirection: 'column', overflow: 'hidden', maxHeight: '100dvh', height: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '10px 14px', borderBottom: `1px solid ${PX.line}`, background: '#f2f5fa' }}>
              <b style={{ color: PX.navy, fontSize: 14 }}>👁 Preview · {prev.title}</b>
              <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {prev.duty && <span role="group" aria-label="Duty chart version" style={{ display: 'inline-flex', gap: 4 }}>
                  <button type="button" className={`px-btn ${prev.signed ? 'gold' : 'ghost'}`} aria-pressed={prev.signed} onClick={() => out.duty(true)}>✍ With signature</button>
                  <button type="button" className={`px-btn ${prev.signed ? 'ghost' : 'gold'}`} aria-pressed={!prev.signed} onClick={() => out.duty(false)}>Without signature</button>
                </span>}
                <button type="button" className="px-btn ghost" onClick={makeDutyNotice} title="Open this duty list as a formal notice on the letterhead (Notice Maker)">📄 Make a notice</button>
                <button type="button" className="px-btn gold" onClick={() => { try { prevFrame.current?.contentWindow?.focus(); prevFrame.current?.contentWindow?.print() } catch { setMsg?.('❌ Could not open the print dialog') } }}>🖨 Print / Save PDF</button>
                <button type="button" className="px-hbtn" onClick={() => setPrev(null)}>Close ✕</button>
              </span>
            </div>
            <iframe ref={prevFrame} title={prev.title} srcDoc={prev.html} style={{ flex: 1, minHeight: 0, width: '100%', border: 0, background: '#e6eaf2' }} />
          </div>
        </div>)}
    </>
  )
}
