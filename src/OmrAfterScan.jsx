// OmrAfterScan.jsx — the presentational pieces of the OMR page AFTER the sheets are scanned:
// step 3 (answer key & checking) and step 4 (results & printouts). No data logic lives here; OmrDesk passes values and handlers in.
import { useMemo, useState } from 'react'
import { PX } from './premiumUI'

const CSS = `
.oas-root *{box-sizing:border-box}
.oas-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 14px}
.oas-tile{border:1px solid ${PX.line};border-radius:14px;background:#fff;padding:11px 14px;min-width:0}
.oas-tile small{display:block;font-size:11px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:${PX.sub}}
.oas-tile b{display:block;font-size:22px;line-height:1.2;color:${PX.navy};font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.oas-tile span{display:block;font-size:12px;color:${PX.sub};overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.oas-panel{border:1px solid ${PX.line};border-radius:16px;background:#fff;padding:14px 16px;margin-bottom:12px}
.oas-panel>header{display:flex;gap:10px;align-items:center;margin-bottom:10px}
.oas-panel>header i{flex:none;width:24px;height:24px;border-radius:99px;background:${PX.navy};color:#fff;font:800 12px/24px inherit;text-align:center;font-style:normal}
.oas-panel>header h3{margin:0;font-size:15px;color:${PX.navy}}
.oas-panel>header p{margin:0;font-size:12.5px;color:${PX.sub}}
.oas-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px}
.oas-field{display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:700;color:${PX.ink2};min-width:0}
.oas-field small{font-weight:500;color:${PX.sub};font-size:11.5px;line-height:1.35}
.oas-field .px-input{width:100%}
.oas-details{border:1px solid ${PX.line};border-radius:12px;background:${PX.tint};margin-top:10px}
.oas-details>summary{cursor:pointer;list-style:none;padding:10px 14px;font-size:13px;font-weight:800;color:${PX.navy};display:flex;gap:8px;align-items:center;user-select:none}
.oas-details>summary::-webkit-details-marker{display:none}
.oas-details>summary::before{content:'▸';font-size:11px;transition:transform .15s;color:${PX.gold}}
.oas-details[open]>summary::before{transform:rotate(90deg)}
.oas-details>summary small{font-weight:500;color:${PX.sub};font-size:12px}
.oas-details>div{padding:2px 14px 14px}
.oas-actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}
.oas-act{display:flex;gap:11px;align-items:flex-start;text-align:left;border:1.5px solid ${PX.line};background:#fff;border-radius:14px;padding:12px 14px;cursor:pointer;font-family:inherit;color:${PX.ink};transition:border-color .12s,box-shadow .12s,transform .12s}
.oas-act:hover:not(:disabled){border-color:${PX.gold};box-shadow:0 8px 18px -12px rgba(19,42,79,.5);transform:translateY(-1px)}
.oas-act:focus-visible{outline:3px solid rgba(184,146,58,.45);outline-offset:2px}
.oas-act:disabled{opacity:.5;cursor:not-allowed}
.oas-act.pri{background:${PX.navy};border-color:${PX.navy};color:#fff}
.oas-act.pri:hover:not(:disabled){border-color:${PX.gold}}
.oas-act .ic{flex:none;font-size:22px;line-height:1.1}
.oas-act b{display:block;font-size:14px}
.oas-act span{display:block;font-size:12px;line-height:1.35;opacity:.8;margin-top:2px}
.oas-tbl-wrap{overflow:auto;border:1px solid ${PX.line};border-radius:12px;background:#fff;max-height:560px}
.oas-tbl{width:100%;border-collapse:separate;border-spacing:0;font-size:13px}
.oas-tbl th{position:sticky;top:0;z-index:2;background:#f2f5fa;color:${PX.ink2};text-align:left;padding:9px 10px;font-size:12px;white-space:nowrap;border-bottom:1px solid ${PX.line};user-select:none}
.oas-tbl th.s{cursor:pointer}.oas-tbl th.s:hover{color:${PX.navy};background:#e9eef7}
.oas-tbl td{padding:7px 10px;border-bottom:1px solid #f0ece2;vertical-align:middle;white-space:nowrap}
.oas-tbl tbody tr.r{cursor:pointer}.oas-tbl tbody tr.r:hover td{background:#faf6ea}
.oas-tbl tbody tr.open td{background:#fff8e6}
.oas-tbl td.c,.oas-tbl th.c{text-align:center}
.oas-tbl td.n{font-variant-numeric:tabular-nums}
.oas-tbl th:first-child,.oas-tbl td:first-child{position:sticky;left:0;z-index:1}
.oas-tbl td:first-child{background:inherit}
.oas-tbl tbody tr td:first-child{background:#fff}
.oas-tbl tbody tr.r:hover td:first-child{background:#faf6ea}.oas-tbl tbody tr.open td:first-child{background:#fff8e6}
.oas-tbl th:first-child{z-index:3}
.oas-rank{display:inline-block;min-width:30px;padding:2px 8px;border-radius:99px;background:#eef2f8;color:${PX.navy};font-weight:800;font-size:12.5px;text-align:center}
.oas-rank.g1{background:#fdf1c8;color:#7a5a00}.oas-rank.g2{background:#e8ebf0;color:#3d4a5f}.oas-rank.g3{background:#f8e3d2;color:#8a4a1a}
.oas-pill{display:inline-block;padding:2px 9px;border-radius:99px;font-size:11.5px;font-weight:800}
.oas-mini{display:block;height:4px;border-radius:99px;background:#e9edf3;margin-top:3px;overflow:hidden;min-width:44px}
.oas-mini i{display:block;height:100%;border-radius:99px}
.oas-q{display:inline-flex;align-items:center;justify-content:center;width:27px;height:24px;border-radius:6px;font-size:11px;font-weight:800}
.oas-q.r{background:#dcfce7;color:#166534}.oas-q.w{background:#fde2e1;color:#b42318}.oas-q.b{background:#eef1f5;color:#64748b}
.oas-search{max-width:260px;flex:1 1 160px}
.oas-bar{height:8px;border-radius:99px;background:#e9edf3;overflow:hidden}.oas-bar i{display:block;height:100%;border-radius:99px;transition:width .25s}
.oas-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.oas-st{border:1.5px solid ${PX.line};border-radius:14px;background:#fff;padding:10px 12px;min-width:0}
.oas-st.ok{border-color:#bfe5cf;background:${PX.okBg}}.oas-st.todo{background:#fff}
.oas-st small{display:flex;gap:6px;align-items:center;font-size:11px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:${PX.sub}}
.oas-st b{display:block;font-size:14px;color:${PX.ink};margin-top:2px}
.oas-st span{display:block;font-size:12px;color:${PX.sub}}
@media(max-width:640px){.oas-tbl th:nth-child(3),.oas-tbl td:nth-child(3){display:none}.oas-steps{grid-template-columns:1fr}.oas-tbl{font-size:12.5px}.oas-act{padding:10px 12px}}
@media print{.oas-root{display:none}}
`
export const OasStyles = () => <style>{CSS}</style>

// ── small building blocks ──
export function Panel({ n, title, hint, children, right }) {
  return <section className="oas-panel"><header>{n != null && <i>{n}</i>}<div style={{ flex: 1, minWidth: 0 }}><h3>{title}</h3>{hint && <p>{hint}</p>}</div>{right}</header>{children}</section>
}
export const Field = ({ label, hint, children }) => <label className="oas-field">{label}{children}{hint && <small>{hint}</small>}</label>
export const Disclosure = ({ title, hint, children, open = false }) => <details className="oas-details" open={open}><summary>{title}{hint && <small>{hint}</small>}</summary><div>{children}</div></details>
export const ActionTile = ({ icon, title, desc, onClick, disabled, primary, label }) =>
  <button type="button" className={`oas-act${primary ? ' pri' : ''}`} disabled={disabled} onClick={onClick} title={desc} aria-label={label || title}><span className="ic" aria-hidden="true">{icon}</span><span style={{ opacity: 1, margin: 0 }}><b>{title}</b><span>{desc}</span></span></button>

// the three things that must be true before results are trustworthy, with the one next action
export function Readiness({ sheets, keyCount, total, checked, step, onGo }) {
  const keyOk = keyCount > 0 && keyCount === total, keyPart = keyCount > 0 && keyCount < total
  const next = !sheets ? ['scan', '📷 Scan the sheets'] : !keyCount ? ['check', '🔑 Add the answer key'] : checked && step === 'check' ? ['results', 'See results & print →'] : null
  return <div className="oas-root" style={{ marginBottom: 14 }}>
    <div className="oas-steps">
      <div className={`oas-st ${sheets ? 'ok' : 'todo'}`}><small>{sheets ? '✅' : '①'} Sheets</small><b>{sheets ? `${sheets} scanned` : 'None yet'}</b><span>{sheets ? 'Ready to be checked' : 'Scan or paste the marked answers'}</span></div>
      <div className={`oas-st ${keyOk ? 'ok' : 'todo'}`}><small>{keyOk ? '✅' : '②'} Answer key</small><b>{keyCount} of {total}</b>
        <div className="oas-bar" style={{ marginTop: 5 }}><i style={{ width: `${total ? Math.min(100, (keyCount / total) * 100) : 0}%`, background: keyOk ? PX.ok : PX.gold }} /></div>
        {keyPart && <span style={{ color: PX.warn, marginTop: 3 }}>{total - keyCount} answer{total - keyCount === 1 ? '' : 's'} still missing</span>}</div>
      <div className={`oas-st ${checked ? 'ok' : 'todo'}`}><small>{checked ? '✅' : '③'} Checked</small><b>{checked ? `${checked} scored` : 'Waiting'}</b><span>{checked ? 'Marks calculated per subject' : 'Needs sheets and the key'}</span></div>
    </div>
    {next && <div style={{ marginTop: 10 }}><button type="button" className="px-btn gold" onClick={() => onGo(next[0])}>{next[1]}</button></div>}
  </div>
}

export function StatTiles({ cards, hasCut }) {
  if (!cards.length) return null
  const n = cards.length, avg = Math.round((cards.reduce((a, c) => a + (c.pct || 0), 0) / n) * 10) / 10
  const top = cards.reduce((b, c) => (c.total > b.total ? c : b), cards[0]), unmatched = cards.filter(c => !c.matched).length
  const q = hasCut ? cards.filter(c => c.qualified?.ok).length : null
  return <div className="oas-root oas-tiles" role="list" aria-label="Result summary">
    <div className="oas-tile" role="listitem"><small>Sheets checked</small><b>{n}</b><span>{cards[0] ? `out of ${cards[0].max} marks` : ''}</span></div>
    <div className="oas-tile" role="listitem"><small>Class average</small><b>{avg}%</b><span>{Math.round(cards.reduce((a, c) => a + c.total, 0) / n * 10) / 10} marks on average</span></div>
    <div className="oas-tile" role="listitem"><small>Top score</small><b>{top.total}</b><span title={top.name}>{top.name}</span></div>
    {q != null && <div className="oas-tile" role="listitem"><small>Qualified</small><b style={{ color: PX.ok }}>{q}<span style={{ display: 'inline', fontSize: 14, color: PX.sub }}> / {n}</span></b><span>reached every cut-off</span></div>}
    {unmatched > 0 && <div className="oas-tile" role="listitem" style={{ borderColor: '#f0cf8a', background: PX.warnBg }}><small style={{ color: PX.warn }}>Not matched</small><b style={{ color: PX.warn }}>{unmatched}</b><span>roll no. not found</span></div>}
  </div>
}

const rankClass = r => (r === 1 ? ' g1' : r === 2 ? ' g2' : r === 3 ? ' g3' : '')
const cmp = (a, b) => (typeof a === 'string' || typeof b === 'string' ? String(a ?? '').localeCompare(String(b ?? '')) : (a ?? -1e9) - (b ?? -1e9))

// the checked sheets: rank, student, class, each subject, totals — search, sort by any column, click a row for the question grid
export function ResultsTable({ cards, sections, tone, keyArr = [], hasCut, limit = 0, onSeeAll, unmatchedHint }) {
  const [q, setQ] = useState(''), [sort, setSort] = useState({ k: 'rank', d: 1 }), [open, setOpen] = useState(null)
  const labels = cards[0]?.subjects.map(s => s.label) || sections.map(s => s.label)
  const keyOf = (c, i) => `${c.id ?? c.name}|${c.gcc}|${i}`
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    let list = cards.map((c, i) => ({ c, key: keyOf(c, i) })).filter(({ c }) => !t || c.name.toLowerCase().includes(t) || String(c.gcc).toLowerCase().includes(t) || String(c.roll).includes(t))
    const val = c => sort.k === 'rank' ? c.rank : sort.k === 'name' ? c.name : sort.k === 'total' ? c.total : sort.k === 'right' ? c.right : sort.k === 'wrong' ? c.wrong : sort.k === 'blank' ? c.blank : sort.k === 'batch' ? c.batch : c.subjects.find(s => s.label === sort.k)?.marks
    list.sort((a, b) => sort.d * cmp(val(a.c), val(b.c)) || a.c.rank - b.c.rank || a.c.name.localeCompare(b.c.name))
    return list
  }, [cards, q, sort])
  const shown = limit && !q ? rows.slice(0, limit) : rows
  const th = (k, label, cls = '') => <th key={k} className={`s ${cls}`} onClick={() => setSort(s => ({ k, d: s.k === k ? -s.d : (k === 'name' || k === 'batch' || k === 'rank' ? 1 : -1) }))} aria-sort={sort.k === k ? (sort.d > 0 ? 'ascending' : 'descending') : 'none'}>{label}{sort.k === k ? (sort.d > 0 ? ' ▲' : ' ▼') : ''}</th>
  if (!cards.length) return null
  const cols = 8 + labels.length + (hasCut ? 1 : 0)
  return <div className="oas-root">
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
      <input className="px-input oas-search" type="search" placeholder="🔍 Search name, GCC or roll" value={q} onChange={e => setQ(e.target.value)} aria-label="Search the results" />
      <span style={{ fontSize: 12.5, color: PX.sub }}>{q ? `${rows.length} of ${cards.length}` : `${cards.length} student${cards.length === 1 ? '' : 's'}`} · click a row to see every question · click a heading to sort</span>
    </div>
    <div className="oas-tbl-wrap"><table className="oas-tbl">
      <thead><tr>{th('rank', 'Rank', 'c')}{th('name', 'Student')}{th('batch', 'Class')}{th('total', 'Total', 'c')}<th className="c">%</th>{labels.map(l => th(l, l, 'c'))}{th('right', '✓', 'c')}{th('wrong', '✗', 'c')}{th('blank', '–', 'c')}{hasCut && <th className="c">Result</th>}</tr></thead>
      <tbody>
        {shown.map(({ c, key }) => { const on = open === key, t = tone(c.batch)
          return [
            <tr key={key} className={`r${on ? ' open' : ''}`} onClick={() => setOpen(on ? null : key)} tabIndex={0} aria-expanded={on} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(on ? null : key) } }}>
              <td className="c"><span className={`oas-rank${rankClass(c.rank)}`}>{c.rank}</span></td>
              <td><b style={{ color: PX.ink }}>{c.name}</b>{!c.matched && <span className="oas-pill" title="No student record has this roll number or name" style={{ background: PX.warnBg, color: PX.warn, marginLeft: 6 }}>not matched</span>}<div style={{ fontSize: 11.5, color: PX.sub }}>{c.gcc ? `GCC ${c.gcc}` : c.roll ? `Roll ${c.roll}` : '—'}</div></td>
              <td>{c.batch ? <span className="oas-pill" style={{ background: t.bg, color: t.fg }}>{c.batch}</span> : <span style={{ color: PX.faint }}>—</span>}</td>
              <td className="c n"><b style={{ color: PX.navy, fontSize: 14 }}>{c.total}</b><span style={{ color: PX.faint }}>/{c.max}</span></td>
              <td className="c"><span className="oas-pill" style={{ background: c.band.bg, color: c.band.color }}>{c.pct ?? '—'}%</span></td>
              {c.subjects.map(s => <td key={s.label} className="c n" title={`${s.label}: ${s.right} right of ${s.q}`}><b>{s.marks}</b><span style={{ color: PX.faint }}>/{s.max}</span><span className="oas-mini"><i style={{ width: `${Math.max(0, Math.min(100, s.pct || 0))}%`, background: s.band.color }} /></span></td>)}
              <td className="c n" style={{ color: PX.ok, fontWeight: 800 }}>{c.right}</td><td className="c n" style={{ color: PX.bad, fontWeight: 800 }}>{c.wrong}</td><td className="c n" style={{ color: PX.sub }}>{c.blank}</td>
              {hasCut && <td className="c">{c.qualified ? <span className="oas-pill" title={c.qualified.ok ? '' : c.qualified.reasons.join(' · ')} style={{ background: c.qualified.ok ? PX.okBg : PX.badBg, color: c.qualified.ok ? PX.ok : PX.bad }}>{c.qualified.ok ? 'Qualified' : 'Not qualified'}</span> : '—'}</td>}
            </tr>,
            on && <tr key={key + '-d'}><td colSpan={cols} style={{ background: '#fffdf6', whiteSpace: 'normal', padding: '10px 14px' }}>
              <QuestionGrid card={c} keyArr={keyArr} />
            </td></tr>]
        })}
        {!shown.length && <tr><td colSpan={cols} style={{ textAlign: 'center', padding: 22, color: PX.sub, whiteSpace: 'normal' }}>No student matches “{q}”.</td></tr>}
      </tbody>
    </table></div>
    {limit > 0 && !q && rows.length > limit && <div style={{ marginTop: 8, fontSize: 12.5, color: PX.sub }}>Showing {limit} of {rows.length}. {onSeeAll && <button type="button" className="px-hbtn" onClick={onSeeAll}>See all in Results & print →</button>}</div>}
    {unmatchedHint}
  </div>
}

export function QuestionGrid({ card, keyArr = [] }) {
  let n = 0
  return <div>
    <div style={{ display: 'flex', gap: 14, fontSize: 12, color: PX.sub, marginBottom: 6, flexWrap: 'wrap' }}>
      <b style={{ color: PX.navy }}>{card.name}</b><span><b style={{ color: PX.ok }}>{card.right}</b> right</span><span><b style={{ color: PX.bad }}>{card.wrong}</b> wrong</span><span><b>{card.blank}</b> not attempted</span>
      {card.strongest?.length > 0 && <span>💪 {card.strongest.join(', ')}</span>}{card.weakest?.length > 0 && <span>🎯 needs work: {card.weakest.join(', ')}</span>}
    </div>
    {card.subjects.map(s => <div key={s.label} style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '4px 0', flexWrap: 'wrap' }}>
      <span style={{ width: 110, fontSize: 12, fontWeight: 800, color: PX.ink2, flex: 'none' }}>{s.label}</span>
      <span style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>{Array.from({ length: s.q }, () => { n++; const st = card.status?.[n - 1], k = keyArr[n - 1]
        return <span key={n} className={`oas-q ${st === 'right' ? 'r' : st === 'wrong' ? 'w' : 'b'}`} title={`Q${n}: ${st || 'not attempted'}${k ? ` · key ${k}` : ''}`}>{n}</span> })}</span>
    </div>)}
    <div style={{ display: 'flex', gap: 12, fontSize: 11.5, color: PX.sub, marginTop: 6 }}><span><i className="oas-q r" style={{ width: 12, height: 12 }} /> right</span><span><i className="oas-q w" style={{ width: 12, height: 12 }} /> wrong</span><span><i className="oas-q b" style={{ width: 12, height: 12 }} /> not attempted</span></div>
  </div>
}

export const UnmatchedNotice = ({ count }) => count > 0 ? <div role="alert" style={{ marginTop: 10, padding: '10px 14px', borderRadius: 12, background: PX.warnBg, border: '1px solid #f0cf8a', color: PX.warn, fontSize: 13 }}>
  ⚠ <b>{count} sheet{count === 1 ? '' : 's'}</b> could not be matched to a student (roll number or name not found). They are still scored and ranked, but their report card has no photo or class, and their marks cannot be saved to a student record. Check the roll number bubbles on those sheets.</div> : null
