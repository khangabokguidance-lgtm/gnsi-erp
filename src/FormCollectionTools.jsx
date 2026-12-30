// FormCollectionTools.jsx — the extra panels of Admissions → Form Collection:
//   FollowUpPanel   forms taken but not brought back: call notes, next call date, WhatsApp reminders
//   DailyReport     forms and fees per day, by cash / UPI / bank and by staff member (printable)
//   BulkBar         actions for the ticked forms
//   WaQueue         sends WhatsApp messages one by one (browsers allow only one new tab per click)
//   FormHistory     who changed what on one form, and its follow-up calls
// The data rules live in lib/formCollectionPlus.js; this file only draws them.
import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { PX } from './premiumUI'
import { fmtDate } from './entranceCore'
import { openPrint } from './entrancePrint'
import { followUps, FOLLOW_OUTCOMES, dailyCollection, historyLines, BULK_ACTIONS } from './lib/formCollectionPlus'
import { FORM_SALE, today } from './lib/formCollection'
import { SETUP_SQL, isMissingTable } from './formCollectionToolsCss'

const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')
const esc = s => String(s ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]))
const telOf = p => { const d = String(p || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? d : '' }
const when = iso => { if (!iso) return ''; const d = new Date(iso); return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) }

// ── Follow-up list ─────────────────────────────────────────────────────────────────────────────────────────
export function FollowUpPanel({ rows, notes, notesMissing, canWrite, user, onSaved, onSubmitted, onRemind, onRemindAll, canRemind, isMobile }) {
  const [open, setOpen] = useState(null)      // form id with the "add a call note" box open
  const [show, setShow] = useState('due')     // due | all
  const items = useMemo(() => followUps(rows, notes, today()), [rows, notes])
  const due = items.filter(x => x.due && !x.gaveUp)
  const list = show === 'due' ? due : items
  const remindable = due.filter(x => canRemind(x.form))
  return (
    <div className="px-card">
      <div className="px-card-h"><div className="bar" /><div style={{ flex: 1 }}>
        <div className="px-card-t">Follow-up · forms not back yet</div>
        <div className="px-card-s">{items.length} form{items.length === 1 ? '' : 's'} taken and not returned · {due.length} to call today</div>
      </div></div>
      {notesMissing && <div className="fc-note warn" style={{ margin: '0 16px 12px' }}>Call notes need a one-time database step: an admin must run <code>{SETUP_SQL}</code> in the Supabase SQL editor. Reminders work already.</div>}
      <div className="fc-row" style={{ padding: '0 16px 12px' }}>
        <div className="fc-seg" role="group" aria-label="Which forms">
          <button type="button" aria-pressed={show === 'due'} onClick={() => setShow('due')}>To call ({due.length})</button>
          <button type="button" aria-pressed={show === 'all'} onClick={() => setShow('all')}>All not back ({items.length})</button>
        </div>
        <div style={{ flex: 1 }} />
        {remindable.length > 0 && <button type="button" className="px-btn fc-green" onClick={() => onRemindAll(remindable.map(x => x.form))}>💬 Remind all on WhatsApp ({remindable.length})</button>}
      </div>
      {!list.length ? (
        <div className="fc-empty"><div style={{ fontSize: 34 }}>✅</div><b>{items.length ? 'Nobody to call today.' : 'Every form taken has come back.'}</b>{items.length ? <span>“All not back” shows every form still out.</span> : null}</div>
      ) : (
        <div className="fc-fu">
          {list.map(x => {
            const r = x.form, tel = telOf(r.phone)
            return (
              <div key={r.id} className={'fc-fu-row' + (x.gaveUp ? ' off' : '')}>
                <div className="fc-fu-main">
                  <div><span className="fc-no">{r.form_no}</span> <b className="fc-name sm" style={{ display: 'inline' }}>{r.student_name}</b> <span className="fc-sub">· {r.course}</span></div>
                  <div className="fc-sub">Taken {fmtDate(r.taken_on)} · <b className={x.daysOut >= 7 ? 'fc-nopay' : 'fc-wait'}>{x.daysOut} day{x.daysOut === 1 ? '' : 's'} out</b>{tel ? <> · <a href={`tel:${tel}`}>{tel}</a></> : ' · no phone'}</div>
                  {x.last
                    ? <div className="fc-sub">📞 {x.calls.length} call{x.calls.length === 1 ? '' : 's'} · last {when(x.last.created_at)} by {x.last.by_name || '—'}: <b>{x.last.outcome || 'Note'}</b>{x.last.note ? ` — ${x.last.note}` : ''}{x.nextCall ? ` · call again ${fmtDate(x.nextCall)}` : ''}</div>
                    : <div className="fc-sub fc-faint">No call yet</div>}
                </div>
                <div className="fc-acts">
                  {tel && <a className="fc-ico" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }} href={`tel:${tel}`} title="Call" aria-label={`Call ${r.student_name}`}>📞</a>}
                  {canRemind(r) && <button type="button" className="fc-ico wa" title="WhatsApp: please bring the form back" aria-label={`WhatsApp reminder ${r.form_no}`} onClick={() => onRemind(r)}>💬</button>}
                  {canWrite && !notesMissing && <button type="button" className="fc-act navy" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Close' : '＋ Call note'}</button>}
                  {canWrite && <button type="button" className="fc-act green" onClick={() => onSubmitted(r)}>✓ Submitted</button>}
                </div>
                {open === r.id && <CallNote form={r} user={user} isMobile={isMobile} onDone={() => { setOpen(null); onSaved() }} />}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function CallNote({ form, user, onDone, isMobile }) {
  const [v, setV] = useState({ outcome: FOLLOW_OUTCOMES[0], note: '', next_call: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('')
    const { error } = await supabase.from('admission_form_followups').insert({ form_id: form.id, outcome: v.outcome, note: v.note.trim() || null, next_call: v.next_call || null, by_name: user })
    setBusy(false)
    if (error) setErr(error.message); else onDone()
  }
  return (
    <form onSubmit={submit} className="fc-fu-note" style={{ gridTemplateColumns: isMobile ? '1fr' : '1.2fr 2fr 1fr auto' }}>
      <label>Result of the call<select className="px-input" value={v.outcome} onChange={e => setV({ ...v, outcome: e.target.value })}>{FOLLOW_OUTCOMES.map(o => <option key={o}>{o}</option>)}</select></label>
      <label>Note<input className="px-input" value={v.note} onChange={e => setV({ ...v, note: e.target.value })} placeholder="e.g. Father will bring it on Monday" /></label>
      <label>Call again on<input type="date" className="px-input" min={today()} value={v.next_call} onChange={e => setV({ ...v, next_call: e.target.value })} /></label>
      <button type="submit" className="fc-act navy" disabled={busy} style={{ alignSelf: 'end', height: 42 }}>{busy ? 'Saving…' : 'Save note'}</button>
      {err && <div className="fc-note bad" style={{ gridColumn: '1 / -1', margin: 0 }}>⚠ {err}</div>}
    </form>
  )
}

// ── Daily collection report ────────────────────────────────────────────────────────────────────────────────
export function DailyReport({ rows, session }) {
  const ranges = [['Sale period', FORM_SALE.from, FORM_SALE.to], ['Today', today(), today()], ['All dates', '', '']]
  const [range, setRange] = useState(ranges[2])
  const rep = useMemo(() => dailyCollection(rows, { from: range[1], to: range[2] }), [rows, range])
  const t = rep.total
  const staff = Object.entries(t.staff).sort((a, b) => b[1].total - a[1].total)
  const print = () => {
    const th = h => `<th style="border:1px solid #999;padding:4px 6px;background:#eee;text-align:left">${h}</th>`
    const td = v => `<td style="border:1px solid #bbb;padding:4px 6px">${esc(v)}</td>`
    const body = `<h2 style="margin:0 0 4px">Form fee collection · Session ${esc(session)}</h2>
      <div style="margin-bottom:10px;color:#555">${esc(range[0])}${range[1] ? ` (${esc(fmtDate(range[1]))} – ${esc(fmtDate(range[2]))})` : ''} · printed ${esc(fmtDate(today()))}</div>
      <table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr>${['Date', 'Forms taken', 'Forms back', 'Cash', 'UPI', 'Bank', 'Free', 'No fee entered', 'Total', 'Online forms'].map(th).join('')}</tr></thead>
      <tbody>${rep.days.map(d => `<tr>${[fmtDate(d.date), d.forms, d.returned, inr(d.cash), inr(d.upi), inr(d.bank + d.other), d.free, d.unpaid, inr(d.total), d.online ? `${d.online} (${inr(d.onlineFee)})` : '—'].map(td).join('')}</tr>`).join('')}
      <tr style="font-weight:700">${['Total', t.forms, t.returned, inr(t.cash), inr(t.upi), inr(t.bank + t.other), t.free, t.unpaid, inr(t.total), t.online ? `${t.online} (${inr(t.onlineFee)})` : '—'].map(td).join('')}</tr></tbody></table>
      <h3 style="margin:16px 0 6px">By staff member</h3>
      <table style="border-collapse:collapse;font-size:11px"><thead><tr>${['Staff', 'Forms', 'Cash', 'Total'].map(th).join('')}</tr></thead>
      <tbody>${staff.map(([who, s]) => `<tr>${[who, s.forms, inr(s.cash), inr(s.total)].map(td).join('')}</tr>`).join('')}</tbody></table>
      <p style="margin-top:24px;font-size:11px">Counted by: ____________________ &nbsp;&nbsp; Cash handed over: ₹ __________ &nbsp;&nbsp; Signature: ____________________</p>`
    openPrint(`Form fee collection ${session}`, body)
  }
  return (
    <div className="px-card">
      <div className="px-card-h"><div className="bar" /><div style={{ flex: 1 }}>
        <div className="px-card-t">Daily collection · form fee</div>
        <div className="px-card-s">Paper forms by the day they were taken. Match the cash column with the cash book each evening.</div>
      </div></div>
      <div className="fc-row" style={{ padding: '0 16px 12px' }}>
        <div className="fc-seg" role="group" aria-label="Dates">
          {ranges.map(x => <button key={x[0]} type="button" aria-pressed={range[0] === x[0]} onClick={() => setRange(x)}>{x[0]}</button>)}
        </div>
        <div style={{ flex: 1 }} />
        <button type="button" className="px-btn ghost" onClick={print} disabled={!rep.days.length}>🖨 Print</button>
      </div>
      <div className="fc-kpis">
        {[['Forms taken', t.forms], ['Forms back', t.returned], ['Cash', inr(t.cash)], ['UPI', inr(t.upi)], ['Bank', inr(t.bank + t.other)], ['Total fee', inr(t.total)], ['Free forms', t.free], ['No fee entered', t.unpaid]].map(([l, v]) => (
          <div key={l} className={'fc-kpi' + (l === 'No fee entered' && t.unpaid ? ' bad' : '')}><small>{l}</small><b>{v}</b></div>
        ))}
      </div>
      {!rep.days.length ? <div className="fc-empty"><b>No forms in these dates.</b></div> : (
        <div style={{ overflowX: 'auto' }}>
          <table className="px-table fc-table">
            <thead><tr>{['Date', 'Taken', 'Back', 'Cash', 'UPI', 'Bank', 'Free', 'No fee', 'Total', 'Online', 'Taken by'].map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {rep.days.map(d => (
                <tr key={d.date}>
                  <td className="nw"><b>{fmtDate(d.date)}</b></td><td>{d.forms}</td><td>{d.returned}</td>
                  <td className="nw">{inr(d.cash)}</td><td className="nw">{inr(d.upi)}</td><td className="nw">{inr(d.bank + d.other)}</td>
                  <td>{d.free || '—'}</td><td>{d.unpaid ? <span className="fc-nopay">{d.unpaid}</span> : '—'}</td>
                  <td className="nw"><b>{inr(d.total)}</b></td><td className="nw">{d.online ? `${d.online} · ${inr(d.onlineFee)}` : '—'}</td>
                  <td className="fc-sub">{Object.entries(d.staff).map(([who, s]) => `${who} ${s.forms}`).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {staff.length > 0 && <div className="fc-sub" style={{ padding: '10px 16px 14px' }}><b>By staff member:</b> {staff.map(([who, s]) => `${who}: ${s.forms} forms, ${inr(s.total)} (cash ${inr(s.cash)})`).join(' · ')}</div>}
    </div>
  )
}

// ── Bulk actions ───────────────────────────────────────────────────────────────────────────────────────────
export function BulkBar({ count, canWrite, canExport, busy, onAction, onClear }) {
  if (!count) return null
  const acts = [
    canWrite && ['submitted', '✓'], canWrite && ['verified', '✓✓'], canWrite && ['roll', '#'],
    ['admit', '🎫'], ['remind', '💬'], canExport && ['csv', '⬇'], canWrite && ['cancel', '✕'],
  ].filter(Boolean)
  return (
    <div className="fc-bulk" role="region" aria-label="Ticked forms">
      <b>{count} ticked</b>
      {acts.map(([k, ico]) => <button key={k} type="button" disabled={!!busy} className={'fc-bulk-b' + (k === 'cancel' ? ' bad' : '')} onClick={() => onAction(k)}>{ico} {BULK_ACTIONS[k]}</button>)}
      <button type="button" className="fc-clear" onClick={onClear}>Untick all</button>
    </div>
  )
}

// ── WhatsApp one by one ────────────────────────────────────────────────────────────────────────────────────
export function WaQueue({ queue, onSend, onSkip, onStop }) {
  if (!queue) return null
  const cur = queue.items[queue.i]
  if (!cur) return (
    <div className="fc-note ok fc-wa-prompt" role="status"><span>💬 All {queue.items.length} WhatsApp messages opened.</span><button type="button" className="fc-act navy" onClick={onStop}>Done</button></div>
  )
  return (
    <div className="fc-note ok fc-wa-prompt" role="status">
      <span>💬 Message {queue.i + 1} of {queue.items.length}: <b>{cur.r.student_name}</b> ({cur.r.form_no}). Press send in WhatsApp, then come back for the next one.</span>
      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button type="button" className="fc-act green" onClick={onSend}>Open WhatsApp</button>
        <button type="button" className="fc-act" style={{ background: '#fff', color: PX.navy, border: `1px solid ${PX.line}` }} onClick={onSkip}>Skip</button>
        <button type="button" className="fc-act" style={{ background: '#fff', color: PX.bad, border: `1px solid ${PX.line}` }} onClick={onStop}>Stop</button>
      </span>
    </div>
  )
}

// ── Change history of one form ─────────────────────────────────────────────────────────────────────────────
export function FormHistory({ formId }) {
  const [state, setState] = useState({ loading: true })
  useEffect(() => {
    let live = true
    Promise.all([
      supabase.from('admission_form_history').select('*').eq('form_id', formId).order('changed_at', { ascending: false }).limit(200),
      supabase.from('admission_form_followups').select('*').eq('form_id', formId).order('created_at', { ascending: false }).limit(200),
    ]).then(([h, f]) => {
      if (!live) return
      if (h.error) return setState({ error: h.error, missing: isMissingTable(h.error) })
      setState({ lines: historyLines(h.data || []), calls: f.error ? [] : f.data || [] })
    })
    return () => { live = false }
  }, [formId])
  if (state.loading) return <div className="fc-sub">Loading history…</div>
  if (state.missing) return <div className="fc-sub">History starts once an admin runs <code>{SETUP_SQL}</code> in the Supabase SQL editor.</div>
  if (state.error) return <div className="fc-sub">Could not load the history: {state.error.message}</div>
  const items = [
    ...state.lines.map(l => ({ at: l.at, by: l.by, title: l.what || 'Changed', parts: l.parts })),
    ...state.calls.map(c => ({ at: c.created_at, by: c.by_name || '—', title: `📞 Call: ${c.outcome || 'note'}`, parts: [c.note, c.next_call && `call again ${fmtDate(c.next_call)}`].filter(Boolean) })),
  ].sort((a, b) => String(b.at).localeCompare(String(a.at)))
  if (!items.length) return <div className="fc-sub">No changes recorded yet. Changes made from now on show here.</div>
  return (
    <ol className="fc-hist">
      {items.map((x, i) => (
        <li key={i}>
          <div><b>{x.title}</b> <span className="fc-sub">· {when(x.at)} · {x.by}</span></div>
          {x.parts.length > 0 && <ul>{x.parts.map((p, j) => <li key={j}>{p}</li>)}</ul>}
        </li>
      ))}
    </ol>
  )
}
