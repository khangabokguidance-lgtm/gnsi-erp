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
@media (max-width:760px){.ah-cols{grid-template-columns:1fr}}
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

// go(tab, flow?, search?) opens a screen, optionally pre-setting the Income/Expense switch and search text.
export default function AccountsHome({ entries = [], go, isAdmin, canWrite, canAddEntry, onAdd, alertCount = 0 }) {
  return (
    <div className="ac-home">
      <style>{CSS}</style>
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
