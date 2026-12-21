// FeeDueSlips.jsx — "Dues till today": every student's total pending monthly fee up to the current
// month, biggest first. Prints (a) one list for the office and (b) a cut-out slip per student to hand
// over, each showing the months owed and a "pay by" date. Optionally adds a mock-test amount to the
// slips of students whose dues reach a threshold (the parent is then flagged to be called).
import { useEffect, useMemo, useState } from 'react'
import { getSessionYear } from './feeEngine'
import { instituteNow } from './lib/feeMath'
import { loadAllFeeRows, buildAllLedgers } from './feeLedgerBulk'
import { fmt, fmtDate, escH, shortSession } from './feeLedgerModel'
import { netRows } from './lib/monthwiseDues'
import { instNameHTML } from './systemSettings'
import { BOOKS_CSS } from './feeBooksCss'
import { LedgerLink } from './LedgerLinks'
import { canonicalBatch, courseOf } from './courseMap'

const crs = s => { const c = courseOf(s); return c === 'Unassigned' ? (s.course || '') : c }
const uniq = xs => [...new Set(xs.filter(Boolean))].sort()
const isActive = s => !s.deleted_at && (!s.status || s.status === 'Active')
const phoneOf = s => s.parent_phone || s.father_phone || s.mother_phone || s.guardian_phone || s.phone || ''
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const nextSunday = () => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return iso(d) }

// Months already chargeable that still owe money, net of concessions / write-offs.
function pendingOf(x) {
  const months = netRows(x.reg).filter(r => r.status !== 'upcoming' && r.status !== 'before' && r.due > 0)
  return { months, total: months.reduce((s, r) => s + r.due, 0) }
}

const PRINT_CSS = `body{font-family:Arial,sans-serif;color:#14213d;margin:0;padding:14px}h1{font-size:17px;margin:2px 0 10px}
table{width:100%;border-collapse:collapse;font-size:11.5px}th{background:#faf8f3;text-align:left}td,th{border:1px solid #d9d2c2;padding:5px 7px}.n{text-align:right}
.inst{font-weight:800;font-size:13px}.np{text-align:center;margin-bottom:10px}.np button{padding:8px 22px;font-weight:800;border-radius:999px;border:0;background:#0b1e3d;color:#e2c57e;cursor:pointer}
.slips{display:grid;grid-template-columns:1fr 1fr;gap:0}.slip{border:1px dashed #6b7690;padding:10px 12px;break-inside:avoid;font-size:12px;min-height:150px}
.slip h2{font-size:13px;margin:0 0 6px}.slip .big{font-size:18px;font-weight:800;color:#b42318}.slip .sm{color:#5d6b82;font-size:11px}
@media print{.np{display:none}}`

function openDoc(title, body, landscape) {
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${escH(title)}</title><style>${PRINT_CSS}@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:8mm}</style></head><body><div class="np"><button onclick="window.print()">🖨️ Print</button></div>${body}</body></html>`
  const w = window.open('', '_blank', 'width=1100,height=900')
  if (!w) { window.open(URL.createObjectURL(new Blob([html], { type: 'text/html' })), '_blank'); return }
  w.document.write(html); w.document.close()
}

export default function FeeDueSlips({ students }) {
  const current = getSessionYear()
  const [rows, setRows] = useState(null)
  const [built, setBuilt] = useState({ key: null, items: [] })
  const [progress, setProgress] = useState('Loading fee records…')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [course, setCourse] = useState('All')
  const [batch, setBatch] = useState('All')
  const [hostel, setHostel] = useState('All')
  const [q, setQ] = useState('')
  const [minDue, setMinDue] = useState('')         // hide students owing less than this
  const [highFrom, setHighFrom] = useState('')     // "high dues" threshold
  const [mockAmt, setMockAmt] = useState('')       // mock-test amount added for high-dues students
  const [payBy, setPayBy] = useState(nextSunday)

  const pool = useMemo(() => (students || []).filter(s => !s.deleted_at && s.gcc_no), [students])

  useEffect(() => {
    let live = true
    loadAllFeeRows().then(r => { if (live) { setRows(r); setError('') } }).catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [reload])

  const key = rows ? `${current}|${reload}|${pool.length}` : null
  useEffect(() => {
    if (!rows) return
    let live = true
    buildAllLedgers(pool, current, { rows, onProgress: m => live && setProgress(m) })
      .then(items => { if (live) setBuilt({ key: `${current}|${reload}|${pool.length}`, items }) })
      .catch(e => { if (live) setError(e.message) })
    return () => { live = false }
  }, [rows, pool, current, reload])
  const ready = built.key === key

  const courses = useMemo(() => uniq(pool.map(crs)), [pool])
  const batches = useMemo(() => uniq(pool.filter(s => course === 'All' || crs(s) === course).map(s => canonicalBatch(s.batch))), [pool, course])
  const hostels = useMemo(() => uniq(pool.map(s => s.hostel_type)), [pool])

  const high = Number(highFrom) > 0 ? Number(highFrom) : null
  const mock = Number(mockAmt) > 0 ? Number(mockAmt) : 0
  const list = useMemo(() => {
    if (!ready) return []
    const t = q.trim().toLowerCase(), min = Number(minDue) || 0
    return built.items
      .filter(x => isActive(x.student) && (course === 'All' || crs(x.student) === course) && (batch === 'All' || canonicalBatch(x.student.batch) === batch) && (hostel === 'All' || x.student.hostel_type === hostel))
      .filter(x => !t || [x.student.name, x.student.gcc_no, x.student.admission_no, x.student.father_name].some(v => String(v || '').toLowerCase().includes(t)))
      .map(x => { const p = pendingOf(x); return { x, ...p, isHigh: high !== null && p.total >= high } })
      .filter(r => r.total > 0 && r.total >= min)
      .map(r => ({ ...r, mock: r.isHigh ? mock : 0, payable: r.total + (r.isHigh ? mock : 0) }))
      .sort((a, b) => b.total - a.total)
  }, [built, ready, course, batch, hostel, q, minDue, high, mock])

  const grand = list.reduce((s, r) => s + r.total, 0)
  const highCount = list.filter(r => r.isHigh).length
  const scope = [course !== 'All' && course, batch !== 'All' && batch, hostel !== 'All' && hostel].filter(Boolean).join(' · ')
  const asOn = fmtDate(instituteNow())
  const head = `<div class="inst">${instNameHTML()}</div>`
  const monthsTxt = r => r.months.map(m => `${m.month.slice(0, 3)} ${String(m.year).slice(-2)}`).join(', ')

  const printList = () => openDoc('Fee dues till today', `${head}<h1>Pending fee dues as on ${escH(asOn)} — Session ${escH(shortSession(current))}${scope ? ' · ' + escH(scope) : ''}</h1>
    <table><thead><tr><th>#</th><th>Student</th><th>GCC</th><th>Course · Batch</th><th>Months due</th><th class="n">Pending ₹</th>${high ? '<th>Call parent</th>' : ''}<th>Parent phone</th><th>Promise by</th></tr></thead><tbody>
    ${list.map((r, i) => `<tr><td>${i + 1}</td><td>${escH(r.x.student.name)}</td><td>${escH(r.x.student.gcc_no)}</td><td>${escH([crs(r.x.student), r.x.student.batch].filter(Boolean).join(' · '))}</td><td>${escH(monthsTxt(r))}</td><td class="n">${fmt(r.total)}</td>${high ? `<td>${r.isHigh ? 'YES' : ''}</td>` : ''}<td>${escH(phoneOf(r.x.student))}</td><td></td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="5">Total — ${list.length} students</td><td class="n">${fmt(grand)}</td><td colspan="${high ? 3 : 2}"></td></tr></tfoot></table>`, true)

  const printSlips = () => openDoc('Fee due slips', `<div class="slips">${list.map(r => `<div class="slip">
    <div class="inst">${instNameHTML()}</div><h2>Fee Due Notice — Session ${escH(shortSession(current))}</h2>
    <div><b>${escH(r.x.student.name)}</b> &nbsp; <span class="sm">GCC-${escH(r.x.student.gcc_no)} · ${escH([crs(r.x.student), r.x.student.batch].filter(Boolean).join(' · '))}</span></div>
    <div class="sm" style="margin:4px 0">Months pending: ${escH(monthsTxt(r))}</div>
    <div>Pending fee: <b>₹${fmt(r.total)}</b></div>
    ${r.mock ? `<div>Mock test amount: <b>₹${fmt(r.mock)}</b></div><div class="big">Total to pay: ₹${fmt(r.payable)}</div>` : `<div class="big">Total to pay: ₹${fmt(r.total)}</div>`}
    <div style="margin-top:6px">Please pay by <b>${escH(fmtDate(payBy))}</b>.${r.isHigh ? ' Parent to meet the office.' : ''}</div>
    <div class="sm" style="margin-top:8px">Printed ${escH(asOn)} · Accounts Office</div></div>`).join('')}</div>`, false)

  const sel = (lbl, value, set, opts, extra) => (
    <label className="fbk-lbl">{lbl}<select className="fbk-in" value={value} onChange={e => { set(e.target.value); extra?.() }}>{opts.map(o => <option key={o} value={o}>{o}</option>)}</select></label>
  )
  const num = (lbl, value, set, ph) => (
    <label className="fbk-lbl">{lbl}<input className="fbk-in" type="number" min="0" inputMode="numeric" placeholder={ph} value={value} onChange={e => set(e.target.value)} style={{ width: 130 }} /></label>
  )

  return (
    <div className="fbk">
      <style>{BOOKS_CSS}</style>
      <div className="fbk-card">
        <div className="fbk-bar" style={{ alignItems: 'flex-end' }}>
          {sel('Course', course, setCourse, ['All', ...courses], () => setBatch('All'))}
          {sel('Batch', batch, setBatch, ['All', ...batches])}
          {sel('Hostel', hostel, setHostel, ['All', ...hostels])}
          <label className="fbk-lbl" style={{ flex: '1 1 170px' }}>Search<input className="fbk-in" placeholder="Name, GCC, adm. no…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search dues" /></label>
        </div>
        <div className="fbk-bar" style={{ marginTop: 12, alignItems: 'flex-end' }}>
          {num('Hide dues below ₹', minDue, setMinDue, '0')}
          {num('High dues from ₹', highFrom, setHighFrom, 'e.g. 10000')}
          {num('Add mock test amount ₹', mockAmt, setMockAmt, 'optional')}
          <label className="fbk-lbl">Pay by<input className="fbk-in" type="date" value={payBy} onChange={e => setPayBy(e.target.value)} /></label>
        </div>
        <div className="fbk-bar" style={{ marginTop: 12 }}>
          <button className="fbk-chip gold" disabled={!ready || !list.length} onClick={printList}>🖨️ Print list</button>
          <button className="fbk-chip gold" disabled={!ready || !list.length} onClick={printSlips}>✂️ Print slips (one per student)</button>
          <button className="fbk-chip" onClick={() => { setRows(null); setReload(n => n + 1) }}>↻ Refresh</button>
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Counts monthly fees up to the current month for active students, after concessions and write-offs. The mock test amount is added only to students at or above the “high dues” amount.</div>
      </div>

      {error && <div className="fbk-card" style={{ color: '#b42318' }}>{error}</div>}
      {!ready && !error && <div className="fbk-card fbk-empty">{progress}</div>}
      {ready && (
        <>
          <div className="fbk-kpis">
            <div className="fbk-kpi"><b>Total pending</b><span style={{ color: grand ? '#b42318' : '#146c3a' }}>₹{fmt(grand)}</span><small>as on {asOn}</small></div>
            <div className="fbk-kpi"><b>Students owing</b><span>{list.length}</span><small>{scope || 'all courses'}</small></div>
            <div className="fbk-kpi"><b>High dues</b><span>{high ? highCount : '—'}</span><small>{high ? `₹${fmt(high)} and above — call parent` : 'set an amount above'}</small></div>
          </div>
          <div className="fbk-card" style={{ padding: 0 }}>
            <div className="fbk-scroll" style={{ border: 'none', maxHeight: '70vh' }}>
              <table aria-label="Pending fee dues">
                <thead><tr><th>#</th><th>Student</th><th>Course · Batch</th><th>Months due</th><th className="num">Pending ₹</th>{mock > 0 && <th className="num">+ Mock ₹</th>}<th>Parent phone</th></tr></thead>
                <tbody>
                  {list.length === 0 && <tr><td colSpan={7} className="fbk-empty">No pending dues for this selection.</td></tr>}
                  {list.map((r, i) => (
                    <tr key={r.x.student.gcc_no}>
                      <td className="muted">{i + 1}</td>
                      <td><LedgerLink gcc={r.x.student.gcc_no} style={{ fontWeight: 700 }}>{r.x.student.name}</LedgerLink><div className="muted" style={{ fontSize: 11 }}>GCC-{r.x.student.gcc_no}{r.isHigh ? ' · 📞 call parent' : ''}</div></td>
                      <td>{[crs(r.x.student), r.x.student.batch].filter(Boolean).join(' · ') || '—'}</td>
                      <td>{monthsTxt(r)}</td>
                      <td className="num" style={{ color: '#b42318', fontWeight: 700 }}>{fmt(r.total)}</td>
                      {mock > 0 && <td className="num">{r.mock ? fmt(r.mock) : '—'}</td>}
                      <td>{phoneOf(r.x.student) || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
