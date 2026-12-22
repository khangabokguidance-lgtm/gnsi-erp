// Transport.jsx — routes, vehicles and who rides which bus. Rules live in lib/transport.js; tables in
// supabase/migrations/20270130_transport_library.sql. The monthly fee is recorded here; collect it in Fees as usual.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { getActiveStudents } from './studentQueries'
import { useStudentsSync } from './shared/useStudentsSync'
import { PX } from './premiumUI'
import { Btn, Field, Card, Stat, Tabs, Table, useToast, StudentPicker, inputStyle } from './shared/modUI'
import { validateRoute, validateVehicle, routeLoad, canAssign, expiringDocs, monthlyIncome, ridersWhoLeft, gccKey } from './lib/transport'

const money = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')
const emptyRoute = { name: '', start_point: '', end_point: '', stops: '', monthly_fee: '' }
const emptyVeh = { reg_no: '', kind: 'Bus', capacity: '', driver_name: '', driver_phone: '', route_id: '', insurance_expiry: '', fitness_expiry: '' }

export default function Transport({ perms = {}, currentUser }) {
  const [tab, setTab] = useState('overview')
  const [routes, setRoutes] = useState([]), [vehicles, setVehicles] = useState([]), [assigns, setAssigns] = useState([]), [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true), [err, setErr] = useState('')
  const [toast, node] = useToast()
  const canAdd = !!perms.add, canEdit = !!perms.edit, canDel = !!perms.delete

  const load = useCallback(async () => {
    setErr('')
    const [r, v, a] = await Promise.all([
      supabase.from('transport_routes').select('*').order('name'),
      supabase.from('transport_vehicles').select('*').order('reg_no'),
      supabase.from('transport_assignments').select('*').order('created_at', { ascending: false }),
    ])
    const e = r.error || v.error || a.error
    if (e) { setErr(/does not exist|schema cache/i.test(e.message) ? 'The Transport tables are not set up yet. Ask an admin to run supabase/migrations/20270130_transport_library.sql in Supabase.' : e.message); setLoading(false); return }
    setRoutes(r.data || []); setVehicles(v.data || []); setAssigns(a.data || [])
    try { setStudents(await getActiveStudents('id,gcc_no,name,course,batch')) } catch (x) { setErr('Could not load students: ' + x.message) }
    setLoading(false)
  }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads on mount
  useEffect(() => { load() }, [load])
  useStudentsSync(load)

  const loads = useMemo(() => routeLoad(routes, vehicles, assigns), [routes, vehicles, assigns])
  const alerts = useMemo(() => expiringDocs(vehicles), [vehicles])
  const left = useMemo(() => ridersWhoLeft(assigns, students), [assigns, students])
  const active = assigns.filter(a => a.status === 'Active')
  const routeName = id => routes.find(r => String(r.id) === String(id))?.name || '—'

  if (loading) return <div style={{ padding: 40, textAlign: 'center', color: PX.sub }}>Loading Transport…</div>
  if (err && !routes.length && !vehicles.length) return <div style={{ padding: 24, color: PX.bad }}>{err}</div>

  return (
    <div style={{ padding: 18, fontFamily: PX.sans, maxWidth: 1100, margin: '0 auto' }}>
      <h2 style={{ margin: '0 0 4px', color: PX.navy }}>🚌 Transport</h2>
      <div style={{ color: PX.sub, fontSize: 13, marginBottom: 14 }}>Routes, vehicles and the students who ride them.</div>
      {err && <div style={{ color: PX.bad, marginBottom: 10 }}>{err}</div>}
      <Tabs value={tab} onChange={setTab} tabs={[['overview', 'Overview'], ['routes', `Routes (${routes.length})`], ['vehicles', `Vehicles (${vehicles.length})`], ['riders', `Riders (${active.length})`]]} />
      {tab === 'overview' && <Overview {...{ routes, vehicles, active, loads, alerts, left }} />}
      {tab === 'routes' && <Routes {...{ routes, loads, canAdd, canEdit, canDel, toast, reload: load }} />}
      {tab === 'vehicles' && <Vehicles {...{ vehicles, routes, canAdd, canEdit, canDel, toast, reload: load }} />}
      {tab === 'riders' && <Riders {...{ assigns, routes, loads, students, canAdd, canEdit, toast, reload: load, routeName, currentUser }} />}
      {node}
    </div>
  )
}

function Overview({ routes, vehicles, active, loads, alerts, left }) {
  return (<>
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
      <Stat label="Routes" value={routes.filter(r => r.active !== false).length} /><Stat label="Vehicles" value={vehicles.filter(v => v.active !== false).length} />
      <Stat label="Students riding" value={active.length} /><Stat label="Monthly transport fees" value={money(monthlyIncome(active))} />
      <Stat label="Documents due" value={alerts.length} tone={alerts.length ? 'warn' : undefined} />
    </div>
    {alerts.length > 0 && <Card title="⚠ Insurance / fitness expiring or expired" tone="warn">
      <Table head={['Vehicle', 'Document', 'Date', 'Status']} rows={alerts.map(a => ({ cells: [a.vehicle, a.what, a.date, <b style={{ color: a.expired ? PX.bad : PX.warn }}>{a.expired ? `Expired ${-a.daysLeft} day(s) ago` : `${a.daysLeft} day(s) left`}</b>] }))} /></Card>}
    {left.length > 0 && <Card title="Riders who are no longer active students" tone="warn">
      <div style={{ fontSize: 12, color: PX.sub, marginBottom: 6 }}>These students left or were made Inactive but still hold a seat. End their ride in the Riders tab.</div>
      <Table head={['GCC', 'Name', 'Route']} rows={left.map(a => ({ key: a.id, cells: [a.gcc_no, a.student_name, routes.find(r => r.id === a.route_id)?.name || '—'] }))} /></Card>}
    <Card title="Seats by route">
      <Table empty="Add a route and a vehicle to see seats." head={['Route', 'Seats', 'Riding', 'Free', '']} rows={loads.map(l => ({ key: l.route.id, cells: [l.route.name, l.seats, l.riders, l.noBus ? '—' : l.free, l.noBus ? <span style={{ color: PX.warn }}>No vehicle linked</span> : l.full ? <b style={{ color: PX.bad }}>Full</b> : ''] }))} /></Card>
  </>)
}

function Routes({ routes, loads, canAdd, canEdit, canDel, toast, reload }) {
  const [f, setF] = useState(null), [busy, setBusy] = useState(false)
  const save = async () => {
    const m = validateRoute(f, routes); if (m) return toast(m, true)
    setBusy(true)
    const row = { name: f.name.trim(), start_point: f.start_point.trim(), end_point: f.end_point.trim(), stops: f.stops.trim(), monthly_fee: Number(f.monthly_fee) }
    const { error } = f.id ? await supabase.from('transport_routes').update(row).eq('id', f.id) : await supabase.from('transport_routes').insert(row)
    setBusy(false)
    if (error) return toast('Not saved: ' + error.message, true)
    toast('Route saved'); setF(null); reload()
  }
  const toggle = async r => { const { error } = await supabase.from('transport_routes').update({ active: r.active === false }).eq('id', r.id); if (error) toast(error.message, true); else reload() }
  const del = async r => {
    if (!window.confirm(`Delete route "${r.name}"? Only possible if no student has ever used it.`)) return
    const { error } = await supabase.from('transport_routes').delete().eq('id', r.id)
    if (error) toast('Could not delete (a route with riders in its history cannot be removed — switch it off instead): ' + error.message, true); else { toast('Route deleted'); reload() }
  }
  return (<>
    {f && <Card title={f.id ? 'Edit route' : 'New route'}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 10 }}>
        <Field label="Route name *"><input style={inputStyle} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="From"><input style={inputStyle} value={f.start_point} onChange={e => setF({ ...f, start_point: e.target.value })} /></Field>
        <Field label="To"><input style={inputStyle} value={f.end_point} onChange={e => setF({ ...f, end_point: e.target.value })} /></Field>
        <Field label="Monthly fee (₹) *"><input style={inputStyle} type="number" min="0" value={f.monthly_fee} onChange={e => setF({ ...f, monthly_fee: e.target.value })} /></Field>
      </div>
      <Field label="Stops (one per line)"><textarea style={{ ...inputStyle, minHeight: 70 }} value={f.stops} onChange={e => setF({ ...f, stops: e.target.value })} /></Field>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}><Btn onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save route'}</Btn><Btn kind="ghost" onClick={() => setF(null)}>Cancel</Btn></div>
    </Card>}
    <Card title="Routes" right={canAdd && !f && <Btn onClick={() => setF({ ...emptyRoute })}>+ New route</Btn>}>
      <Table empty="No routes yet." head={['Route', 'From → To', 'Stops', 'Fee / month', 'Riding', '']} rows={routes.map(r => {
        const l = loads.find(x => x.route.id === r.id)
        return { key: r.id, cells: [<b>{r.name}{r.active === false && <span style={{ color: PX.faint }}> (off)</span>}</b>, `${r.start_point || '—'} → ${r.end_point || '—'}`, <span style={{ whiteSpace: 'pre-line', fontSize: 12 }}>{r.stops || '—'}</span>, money(r.monthly_fee), l ? `${l.riders}${l.seats ? '/' + l.seats : ''}` : 0,
          <span style={{ display: 'flex', gap: 6 }}>{canEdit && <Btn kind="ghost" onClick={() => setF({ ...r, monthly_fee: String(r.monthly_fee) })}>Edit</Btn>}{canEdit && <Btn kind="ghost" onClick={() => toggle(r)}>{r.active === false ? 'Turn on' : 'Turn off'}</Btn>}{canDel && <Btn kind="danger" onClick={() => del(r)}>Delete</Btn>}</span>] }
      })} /></Card>
  </>)
}

function Vehicles({ vehicles, routes, canAdd, canEdit, canDel, toast, reload }) {
  const [f, setF] = useState(null), [busy, setBusy] = useState(false)
  const save = async () => {
    const m = validateVehicle(f, vehicles); if (m) return toast(m, true)
    setBusy(true)
    const row = { reg_no: f.reg_no.trim().toUpperCase(), kind: f.kind || 'Bus', capacity: Number(f.capacity), driver_name: f.driver_name.trim(), driver_phone: f.driver_phone.trim(), route_id: f.route_id ? Number(f.route_id) : null, insurance_expiry: f.insurance_expiry || null, fitness_expiry: f.fitness_expiry || null }
    const { error } = f.id ? await supabase.from('transport_vehicles').update(row).eq('id', f.id) : await supabase.from('transport_vehicles').insert(row)
    setBusy(false)
    if (error) return toast('Not saved: ' + error.message, true)
    toast('Vehicle saved'); setF(null); reload()
  }
  const del = async v => { if (!window.confirm(`Delete vehicle ${v.reg_no}?`)) return; const { error } = await supabase.from('transport_vehicles').delete().eq('id', v.id); if (error) toast(error.message, true); else { toast('Vehicle deleted'); reload() } }
  const set = k => e => setF({ ...f, [k]: e.target.value })
  return (<>
    {f && <Card title={f.id ? 'Edit vehicle' : 'New vehicle'}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
        <Field label="Registration no. *"><input style={inputStyle} value={f.reg_no} onChange={set('reg_no')} /></Field>
        <Field label="Type"><select style={inputStyle} value={f.kind} onChange={set('kind')}>{['Bus', 'Van', 'Mini bus', 'Car'].map(k => <option key={k}>{k}</option>)}</select></Field>
        <Field label="Seats *"><input style={inputStyle} type="number" min="1" value={f.capacity} onChange={set('capacity')} /></Field>
        <Field label="Route"><select style={inputStyle} value={f.route_id || ''} onChange={set('route_id')}><option value="">— none —</option>{routes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
        <Field label="Driver"><input style={inputStyle} value={f.driver_name} onChange={set('driver_name')} /></Field>
        <Field label="Driver phone"><input style={inputStyle} value={f.driver_phone} onChange={set('driver_phone')} /></Field>
        <Field label="Insurance valid until"><input style={inputStyle} type="date" value={f.insurance_expiry || ''} onChange={set('insurance_expiry')} /></Field>
        <Field label="Fitness valid until"><input style={inputStyle} type="date" value={f.fitness_expiry || ''} onChange={set('fitness_expiry')} /></Field>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}><Btn onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save vehicle'}</Btn><Btn kind="ghost" onClick={() => setF(null)}>Cancel</Btn></div>
    </Card>}
    <Card title="Vehicles" right={canAdd && !f && <Btn onClick={() => setF({ ...emptyVeh })}>+ New vehicle</Btn>}>
      <Table empty="No vehicles yet." head={['Reg. no.', 'Type', 'Seats', 'Route', 'Driver', 'Insurance', 'Fitness', '']} rows={vehicles.map(v => ({ key: v.id, cells: [<b>{v.reg_no}</b>, v.kind, v.capacity, routes.find(r => r.id === v.route_id)?.name || '—', [v.driver_name, v.driver_phone].filter(Boolean).join(' · ') || '—', v.insurance_expiry || '—', v.fitness_expiry || '—',
        <span style={{ display: 'flex', gap: 6 }}>{canEdit && <Btn kind="ghost" onClick={() => setF({ ...v, capacity: String(v.capacity) })}>Edit</Btn>}{canDel && <Btn kind="danger" onClick={() => del(v)}>Delete</Btn>}</span>] }))} /></Card>
  </>)
}

function Riders({ assigns, routes, loads, students, canAdd, canEdit, toast, reload, routeName, currentUser }) {
  const [stu, setStu] = useState(null), [routeId, setRouteId] = useState(''), [stop, setStop] = useState(''), [busy, setBusy] = useState(false), [show, setShow] = useState('Active')
  const route = routes.find(r => String(r.id) === String(routeId))
  const existing = stu && assigns.find(a => a.status === 'Active' && gccKey(a.gcc_no) === gccKey(stu.gcc_no))
  const verdict = route ? canAssign(route, loads.find(l => l.route.id === route.id), existing) : { ok: !existing, reason: existing ? 'Already on a route — end that first.' : '' }
  const add = async () => {
    if (!stu) return toast('Pick the student.', true)
    if (!route) return toast('Pick the route.', true)
    if (!verdict.ok) return toast(verdict.reason, true)
    setBusy(true)
    const { error } = await supabase.from('transport_assignments').insert({ gcc_no: String(stu.gcc_no), student_name: stu.name, route_id: route.id, stop: stop.trim(), monthly_fee: Number(route.monthly_fee) || 0 })
    setBusy(false)
    if (error) return toast(/transport_assignments_one_active/.test(error.message) ? 'This student is already on a route.' : 'Not saved: ' + error.message, true)
    toast(`${stu.name} added to ${route.name}`); setStu(null); setStop(''); reload()
  }
  const end = async a => {
    if (!window.confirm(`End ${a.student_name}'s ride on ${routeName(a.route_id)}?`)) return
    const { error } = await supabase.from('transport_assignments').update({ status: 'Ended', end_date: new Date().toISOString().slice(0, 10) }).eq('id', a.id)
    if (error) toast(error.message, true); else { toast('Ride ended'); reload() }
  }
  const rows = assigns.filter(a => show === 'All' || a.status === show)
  void currentUser
  return (<>
    {canAdd && <Card title="Add a student to a route">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
        <Field label="Student"><StudentPicker students={students} value={stu} onPick={setStu} /></Field>
        <Field label="Route"><select style={inputStyle} value={routeId} onChange={e => setRouteId(e.target.value)}><option value="">— pick —</option>{routes.filter(r => r.active !== false).map(r => <option key={r.id} value={r.id}>{r.name} · {money(r.monthly_fee)}</option>)}</select></Field>
        <Field label="Pick-up stop"><input style={inputStyle} value={stop} onChange={e => setStop(e.target.value)} list="tp-stops" /></Field>
        <datalist id="tp-stops">{(route?.stops || '').split('\n').filter(Boolean).map(s => <option key={s} value={s} />)}</datalist>
      </div>
      {(stu || route) && verdict.reason && <div style={{ marginTop: 8, fontSize: 12, color: verdict.ok ? PX.warn : PX.bad, fontWeight: 700 }}>{verdict.reason}</div>}
      <div style={{ marginTop: 10 }}><Btn onClick={add} disabled={busy || !verdict.ok}>{busy ? 'Adding…' : 'Add to route'}</Btn></div>
    </Card>}
    <Card title="Riders" right={<select style={{ ...inputStyle, width: 'auto' }} value={show} onChange={e => setShow(e.target.value)}><option>Active</option><option>Ended</option><option>All</option></select>}>
      <Table empty="No riders." head={['GCC', 'Student', 'Route', 'Stop', 'Fee / month', 'Since', 'Status', '']} rows={rows.map(a => ({ key: a.id, cells: [a.gcc_no, <b>{a.student_name}</b>, routeName(a.route_id), a.stop || '—', money(a.monthly_fee), a.start_date, a.status === 'Active' ? 'Active' : `Ended ${a.end_date || ''}`, a.status === 'Active' && canEdit ? <Btn kind="ghost" onClick={() => end(a)}>End ride</Btn> : null] }))} /></Card>
  </>)
}
