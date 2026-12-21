// Accounts landing page: Income | Expenditure side by side, each with a search box,
// an "Advance Search" link and big shortcut tiles; the Admin Panel sits underneath.
// Purely navigational — every tile just opens an existing Accounts screen.
import { useState } from 'react'

const C = { navy:'#132a4f', navy2:'#1e3a6e', gold:'#b8923a', line:'#e8e3d8', ink:'#0f1b2e', muted:'#5d6b82' }

const CSS = `
.ah-cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.ah-card{background:#fff;border:1px solid ${C.line};border-radius:18px;padding:18px;box-shadow:0 1px 2px rgba(19,42,79,.05)}
.ah-h{font-size:18px;font-weight:800;color:${C.ink};margin:0 0 12px;display:flex;align-items:center;gap:8px}
.ah-srch{display:flex;gap:8px;margin-bottom:6px}
.ah-srch input{flex:1;min-width:0;padding:11px 14px;border:1px solid #d9d2c2;border-radius:12px;font:500 14px inherit;font-family:inherit}
.ah-srch button{border:0;border-radius:12px;padding:0 18px;font-weight:700;cursor:pointer;color:#fff;background:linear-gradient(180deg,${C.navy2},${C.navy})}
.ah-today{margin-bottom:18px}
.ah-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}
.ah-stat{border-radius:14px;padding:14px;border:1px solid ${C.line};background:#faf8f3}
.ah-stat .l{font-size:11.5px;font-weight:700;color:${C.muted};text-transform:uppercase;letter-spacing:.06em}
.ah-stat .v{font-size:22px;font-weight:700;margin-top:4px;font-variant-numeric:tabular-nums}
.ah-stat .n{font-size:11.5px;color:${C.muted};margin-top:2px}
.ah-split{display:grid;grid-template-columns:1fr 1fr;gap:18px}
.ah-split h3{font-size:13px;margin:0 0 8px;color:${C.ink}}
.ah-row{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid #f3f0e8;font-size:13px}
.ah-row span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ah-bar{height:5px;border-radius:3px;margin-top:3px}
.ah-empty{font-size:12.5px;color:${C.muted};padding:6px 0}
.ah-adv{background:none;border:0;padding:2px 2px 14px;color:${C.navy2};font:600 12.5px inherit;font-family:inherit;cursor:pointer;text-decoration:underline}
.ah-advbox{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:12px;margin-bottom:14px;background:#faf8f3;border:1px solid ${C.line};border-radius:14px}
.ah-advbox label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:700;color:${C.muted}}
.ah-advbox input,.ah-advbox select{padding:9px 10px;border:1px solid #d9d2c2;border-radius:10px;font:500 13px inherit;font-family:inherit;background:#fff;min-width:0}
.ah-advact{grid-column:1/-1;display:flex;gap:8px}
.ah-advact button{border:1px solid #d9d2c2;background:#fff;border-radius:10px;padding:9px 14px;font-weight:700;cursor:pointer;color:${C.muted}}
.ah-advact .go{border:0;color:#fff;background:linear-gradient(180deg,${C.navy2},${C.navy})}
.ah-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px}
.ah-tile{display:flex;flex-direction:column;align-items:flex-start;gap:6px;text-align:left;padding:14px;border-radius:14px;border:1px solid ${C.line};background:#faf8f3;cursor:pointer;font-family:inherit;transition:transform .15s,box-shadow .15s,border-color .15s;min-height:84px;position:relative}
.ah-tile:hover{transform:translateY(-1px);border-color:${C.gold};box-shadow:0 10px 22px -16px rgba(19,42,79,.5)}
.ah-tile .i{font-size:22px;line-height:1}
.ah-tile .t{font-size:13.5px;font-weight:700;color:${C.ink}}
.ah-tile .s{font-size:11.5px;color:${C.muted}}
.ah-tile .b{position:absolute;top:8px;right:8px;background:#dc2626;color:#fff;border-radius:999px;font-size:11px;font-weight:700;padding:1px 7px}
.ah-admin{margin-top:18px}
@media (max-width:760px){.ah-cols,.ah-split{grid-template-columns:1fr}.ah-stats{grid-template-columns:1fr 1fr}}
`

function Tile({ icon, title, sub, onClick, badge }) {
  return (
    <button type="button" className="ah-tile" onClick={onClick}>
      <span className="i">{icon}</span>
      <span className="t">{title}</span>
      {sub && <span className="s">{sub}</span>}
      {badge > 0 && <span className="b">{badge}</span>}
    </button>
  )
}

const EMPTY = { q:'', dateFrom:'', dateTo:'', category:'All', mode:'All', status:'All', amountMin:'', amountMax:'' }

// Quick search box + collapsible "Advance Search" panel. onRun(preset) opens Transactions pre-filtered.
function SearchBox({ placeholder, type, entries, onRun }) {
  const [f, setF] = useState(EMPTY)
  const [open, setOpen] = useState(false)
  const set = (k, v) => setF(p => ({ ...p, [k]: v }))
  const uniq = key => ['All', ...Array.from(new Set(entries.filter(e => e.type === type).map(e => e[key]).filter(Boolean))).sort()]
  const cats = uniq('category'), modes = uniq('payment_mode'), statuses = uniq('status')
  const run = e => { e?.preventDefault(); onRun({ ...f, q: f.q.trim(), advanced: open }) }
  return (
    <form onSubmit={run}>
      <div className="ah-srch">
        <input value={f.q} onChange={e => set('q', e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        <button type="submit">Search</button>
      </div>
      <button type="button" className="ah-adv" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        Advance Search {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="ah-advbox">
          <label>From date<input type="date" value={f.dateFrom} onChange={e => set('dateFrom', e.target.value)} /></label>
          <label>To date<input type="date" value={f.dateTo} onChange={e => set('dateTo', e.target.value)} /></label>
          <label>Category<select value={f.category} onChange={e => set('category', e.target.value)}>{cats.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Payment mode<select value={f.mode} onChange={e => set('mode', e.target.value)}>{modes.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>Min amount<input type="number" min="0" inputMode="decimal" placeholder="0" value={f.amountMin} onChange={e => set('amountMin', e.target.value)} /></label>
          <label>Max amount<input type="number" min="0" inputMode="decimal" placeholder="Any" value={f.amountMax} onChange={e => set('amountMax', e.target.value)} /></label>
          <label>Status<select value={f.status} onChange={e => set('status', e.target.value)}>{statuses.map(c => <option key={c}>{c}</option>)}</select></label>
          <div className="ah-advact">
            <button type="submit" className="go">Search with filters</button>
            <button type="button" onClick={() => setF(EMPTY)}>Clear</button>
          </div>
        </div>
      )}
    </form>
  )
}

const inr = n => `₹${Number(n || 0).toLocaleString('en-IN')}`

function Breakdown({ title, rows, total, color, flow, go }) {
  return (
  <div>
    <h3>{title}</h3>
    {rows.length === 0 ? <div className="ah-empty">Nothing recorded today.</div> : rows.map(([k, v]) => (
      <div key={k} className="ah-row" style={{ display: 'block' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{k}</span><strong>{inr(v)}</strong></div>
        <div className="ah-bar" style={{ width: `${Math.max(4, (v / total) * 100)}%`, background: color }} />
      </div>
    ))}
    {rows.length > 0 && <button type="button" className="ah-adv" style={{ paddingTop: 8 }} onClick={() => go('daily', flow)}>Open today in Daily Book ›</button>}
  </div>
)
}

// Today's confirmed income / expenditure at a glance.
function TodayDashboard({ entries, today, isConfirmed, go }) {
  const day = entries.filter(e => e.entry_date === today && isConfirmed(e))
  const inc = day.filter(e => e.type === 'Income'), exp = day.filter(e => e.type === 'Expense')
  const sum = l => l.reduce((n, e) => n + Number(e.amount || 0), 0)
  const tInc = sum(inc), tExp = sum(exp), net = tInc - tExp
  const top = l => {
    const m = {}
    l.forEach(e => { const k = e.category || 'Other'; m[k] = (m[k] || 0) + Number(e.amount || 0) })
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 5)
  }
  const dateLabel = new Date(today + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <section className="ah-card ah-today" aria-label="Today">
      <h2 className="ah-h">📆 Today <span style={{ fontSize: 13, fontWeight: 600, color: C.muted }}>{dateLabel}</span></h2>
      <div className="ah-stats">
        <div className="ah-stat"><div className="l">Income</div><div className="v" style={{ color: '#16a34a' }}>{inr(tInc)}</div><div className="n">{inc.length} entries</div></div>
        <div className="ah-stat"><div className="l">Expenditure</div><div className="v" style={{ color: '#dc2626' }}>{inr(tExp)}</div><div className="n">{exp.length} entries</div></div>
        <div className="ah-stat"><div className="l">Net today</div><div className="v" style={{ color: net >= 0 ? '#16a34a' : '#dc2626' }}>{net < 0 ? '−' : ''}{inr(Math.abs(net))}</div><div className="n">{net >= 0 ? 'Surplus' : 'Deficit'}</div></div>
        <div className="ah-stat"><div className="l">Entries</div><div className="v">{day.length}</div><div className="n">confirmed today</div></div>
      </div>
      <div className="ah-split">
        <Breakdown title="Income by category" rows={top(inc)} total={tInc} color="#16a34a" flow="Income" go={go} />
        <Breakdown title="Expenditure by category" rows={top(exp)} total={tExp} color="#dc2626" flow="Expense" go={go} />
      </div>
    </section>
  )
}

// go(tab, flow?, search?) opens a screen, optionally pre-setting the Income/Expense switch and search text.
export default function AccountsHome({ entries = [], digestItems = [], today, isConfirmed = () => true, go, isAdmin, canWrite, canAddEntry, onAdd, alertCount = 0 }) {
  return (
    <div className="ac-home">
      <style>{CSS}</style>
      {today && <TodayDashboard entries={entries} today={today} isConfirmed={isConfirmed} go={go} />}
      {isAdmin && digestItems.length > 0 && (
        <section className="ah-card ah-today" aria-label="Needs attention">
          <h2 className="ah-h">📌 Needs your attention <span style={{ fontSize: 13, fontWeight: 600, color: C.muted }}>{digestItems.length} item{digestItems.length > 1 ? 's' : ''}</span></h2>
          {digestItems.slice(0, 4).map((it, i) => (
            <button key={i} type="button" className="ah-tile" style={{ width: '100%', flexDirection: 'row', alignItems: 'center', minHeight: 0, marginBottom: 8, borderLeft: `4px solid ${{ high: '#dc2626', medium: '#d97706' }[it.severity] || '#8a93a6'}` }} onClick={() => go(it.tab)}>
              <span className="i">{it.icon}</span>
              <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><span className="t">{it.title}</span><span className="s">{it.detail}</span></span>
            </button>
          ))}
          {digestItems.length > 4 && <button type="button" className="ah-adv" onClick={() => go('fraud')}>See all {digestItems.length} ›</button>}
        </section>
      )}
      <div className="ah-cols">
        <section className="ah-card" aria-label="Income">
          <h2 className="ah-h">💰 Income</h2>
          <SearchBox placeholder="Search income…" type="Income" entries={entries} onRun={p => go('transactions', 'Income', p)} />
          <div className="ah-tiles">
            <Tile icon="📒" title="Transactions" sub="All income entries" onClick={() => go('transactions', 'Income')} />
            <Tile icon="📅" title="Daily Book" sub="Day by day" onClick={() => go('daily', 'Income')} />
            <Tile icon="📈" title="Income Analysis" sub="By course & month" onClick={() => go('income', 'Income')} />
            <Tile icon="📊" title="Analytics" sub="Charts & totals" onClick={() => go('analytics', 'Income')} />
            <Tile icon="🧾" title="Reports" sub="PDF, Excel, Word" onClick={() => go('reports', 'Income')} />
          </div>
        </section>

        <section className="ah-card" aria-label="Expenditure">
          <h2 className="ah-h">💸 Expenditure</h2>
          <SearchBox placeholder="Search expenditure…" type="Expense" entries={entries} onRun={p => go('transactions', 'Expense', p)} />
          <div className="ah-tiles">
            {canAddEntry && <Tile icon="➕" title="Add Expenditure" sub="New entry" onClick={onAdd} />}
            <Tile icon="📒" title="Transactions" sub="All expense entries" onClick={() => go('transactions', 'Expense')} />
            <Tile icon="🗓️" title="Expenditure" sub="Vendor, category, date" onClick={() => go('expenditure', 'Expense')} />
            <Tile icon="📅" title="Daily Book" sub="Day by day" onClick={() => go('daily', 'Expense')} />
            <Tile icon="🎯" title="Budgets" sub="Limits & approvals" onClick={() => go('budgets')} />
            {canWrite && <Tile icon="🛠️" title="Accounting Controls" sub="Advances, bills, rules" onClick={() => go('controls')} />}
          </div>
        </section>
      </div>

      <section className="ah-card ah-admin" aria-label="Statements">
        <h2 className="ah-h">📑 Statements</h2>
        <div className="ah-tiles">
          <Tile icon="⚖️" title="Income & Expenditure" sub="Side by side" onClick={() => go('iereg', 'All')} />
          <Tile icon="🧮" title="Reports & Exports" sub="Download / print" onClick={() => go('reports', 'All')} />
        </div>
      </section>

      {isAdmin && (
        <section className="ah-card ah-admin" aria-label="Admin Panel">
          <h2 className="ah-h">🔐 Admin Panel</h2>
          <div className="ah-tiles">
            <Tile icon="🔔" title="Alerts for Admin" sub="Needs your review" badge={alertCount} onClick={() => go('fraud')} />
            <Tile icon="✅" title="Reconciliation" sub="Books vs records" onClick={() => go('reconciliation')} />
            <Tile icon="🏦" title="Balance Sheet" sub="Assets & liabilities" onClick={() => go('balancesheet')} />
            <Tile icon="🔮" title="Forecast" sub="Coming months" onClick={() => go('forecast')} />
            <Tile icon="👤" title="Staff Spend" sub="Per staff member" onClick={() => go('staffspend')} />
            <Tile icon="🔍" title="Audit Monitor" sub="Anomaly checks" onClick={() => go('audit')} />
            <Tile icon="🕘" title="Activity Log" sub="Who changed what" onClick={() => go('timeline')} />
          </div>
        </section>
      )}
    </div>
  )
}
