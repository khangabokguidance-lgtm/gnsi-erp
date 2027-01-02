// FormCollectionTools.jsx — the extra panels of Admissions → Form Collection:
//   FollowUpPanel   forms taken but not brought back: call notes, next call date, WhatsApp reminders
//   DailyReport     forms and fees per day, by cash / UPI / bank and by staff member (printable)
//   BulkBar         actions for the ticked forms
//   WaQueue         sends WhatsApp messages one by one (browsers allow only one new tab per click)
//   FormHistory     who changed what on one form, and its follow-up calls
// The data rules live in lib/formCollectionPlus.js; this file only draws them.
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from './supabase'
import { PX } from './premiumUI'
import { fmtDate } from './entranceCore'
import { openPrint, admitCardHtml, admitCardHalfHtml, admitCardsTwoUpHtml, wrapDoc } from './entrancePrint'
import { hallTicketNo } from './lib/entranceNumbers'
import { followUps, FOLLOW_OUTCOMES, dailyCollection, historyLines, BULK_ACTIONS, classSummary, admitChecks, examGaps, admitPrints, feeOnlyHold } from './lib/formCollectionPlus'
import { FORM_SALE, today, classOf, NO_CLASS } from './lib/formCollection'
import { SETUP_SQL } from './formCollectionToolsCss'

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

// ── Class-wise ─────────────────────────────────────────────────────────────────────────────────────────────
// stage(r) = step id, stepLabel(r) = its words, stepColor(r) = its colour, rollOf(r) = roll number or ''.
// onShow(cls) opens the Forms list filtered to that class.
const SEGS = [
  ['Not back', c => c.taken, '#C08A1E'], ['Back', c => c.back - c.checked, '#1D4F91'], ['Checked', c => c.checked - c.roll, '#15803D'],
  ['Roll no.', c => c.roll - c.admitted, '#6D28D9'], ['Admitted', c => c.admitted, '#0F766E'],
]
const clsNum = cls => (cls.match(/^Class (\d+)$/) || [])[1] || ''
const initials = n => String(n || '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase()
export function ClassPanel({ rows, stage, stepLabel, stepColor, rollOf, onShow, session }) {
  const classes = useMemo(() => classSummary(rows, { classOf, stage, noClass: NO_CLASS }), [rows, stage])
  const [pick, setPick] = useState(null)
  const cur = classes.find(c => c.cls === pick) || classes.find(c => c.total) || null
  const tot = classes.reduce((t, c) => { for (const k of ['total', 'taken', 'back', 'checked', 'roll', 'admitted', 'cancelled', 'fee', 'boys', 'girls']) t[k] += c[k]; return t },
    { total: 0, taken: 0, back: 0, checked: 0, roll: 0, admitted: 0, cancelled: 0, fee: 0, boys: 0, girls: 0 })
  const print = list => {
    const th = h => `<th style="border:1px solid #c9c2b1;padding:5px 7px;background:#f6efdc;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.05em">${h}</th>`
    const td = v => `<td style="border:1px solid #ddd5c4;padding:5px 7px">${esc(v)}</td>`
    const body = list.map(c => `<div class="page"><div style="background:#132a4f;color:#fff;padding:12px 16px;border-bottom:3px solid #b8923a;display:flex;justify-content:space-between;align-items:center">
      <div><div style="font:700 20px Georgia,serif">${esc(c.cls)}</div><div style="font-size:11px;opacity:.8">Form Collection ${esc(session)} · printed ${esc(fmtDate(today()))}</div></div>
      <div style="text-align:right;font-size:11px">${c.total} forms · ${c.checked} checked · ${c.roll} roll no.<br>Boys ${c.boys} · Girls ${c.girls} · Fee ${esc(inr(c.fee))}</div></div>
      <table style="width:100%;border-collapse:collapse;font-size:11px;margin-top:10px"><thead><tr>${['#', 'Form No', 'Student', 'Course', 'School', 'Father', 'Mobile', 'Step', 'Roll No'].map(th).join('')}</tr></thead>
      <tbody>${c.students.map((r, i) => `<tr>${[i + 1, r.form_no, r.student_name, r.course, r.school, r.details?.father_name || '', r.phone, stepLabel(r), rollOf(r) || '—'].map(td).join('')}</tr>`).join('')}</tbody></table></div>`).join('')
    openPrint(`Forms by class ${session}`, body)
  }
  if (!classes.length) return <div className="px-card"><div className="fc-empty"><div style={{ fontSize: 34 }}>🏫</div><b>No forms yet.</b><span>Classes appear here as forms are entered.</span></div></div>
  return (
    <div className="fcx">
      <div className="fcx-hero">
        <div className="fcx-hero-t">
          <div className="fcx-eye">Class by class · session {session}</div>
          <div className="fcx-title">Where every class stands</div>
          <div className="fcx-hsub">Class now studying, as written on the form.{tot.cancelled ? ` ${tot.cancelled} cancelled form${tot.cancelled === 1 ? '' : 's'} left out.` : ''}</div>
        </div>
        <div className="fcx-hstats">
          {[['Classes', classes.filter(c => c.total).length], ['Forms', tot.total], ['Checked', tot.checked], ['Roll no.', tot.roll], ['Fee', inr(tot.fee)]].map(([l, v]) => <div key={l}><small>{l}</small><b>{v}</b></div>)}
        </div>
        <button type="button" className="px-hbtn gold" onClick={() => print(classes.filter(c => c.total))} disabled={!tot.total}>🖨 Print every class</button>
      </div>

      <div className="fcx-grid">
        {classes.map(c => {
          const on = cur?.cls === c.cls, n = clsNum(c.cls)
          return (
            <button key={c.cls} type="button" className={'fcx-card' + (on ? ' on' : '') + (c.cls === NO_CLASS ? ' none' : '')} onClick={() => setPick(c.cls)} aria-pressed={on}>
              <div className="fcx-card-h">
                <span className="fcx-medal">{n || '?'}</span>
                <div className="fcx-card-n"><b>{c.cls}</b><span>{Object.entries(c.courses).map(([k, v]) => `${k} ${v}`).join(' · ') || '—'}</span></div>
                <div className="fcx-big"><strong>{c.total}</strong><small>forms</small></div>
              </div>
              <div className="fcx-bar" aria-hidden="true">
                {SEGS.map(([l, f, col]) => { const v = f(c); return v > 0 ? <i key={l} style={{ flex: v, background: col }} title={`${l}: ${v}`} /> : null })}
              </div>
              <div className="fcx-legend">
                {SEGS.map(([l, f, col]) => <span key={l}><em style={{ background: col }} />{l} <b>{f(c)}</b></span>)}
              </div>
              <div className="fcx-foot">
                <span>👦 {c.boys} · 👧 {c.girls}</span>
                {c.cancelled ? <span className="fcx-muted">{c.cancelled} cancelled</span> : null}
                <span className="fcx-fee">{inr(c.fee)}</span>
              </div>
            </button>
          )
        })}
      </div>

      {cur && (
        <div className="px-card fcx-detail">
          <div className="fcx-detail-h">
            <span className="fcx-medal lg">{clsNum(cur.cls) || '?'}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="px-eyebrow">Students</div>
              <div className="fcx-detail-t">{cur.cls}</div>
              <div className="fc-sub">{cur.total} form{cur.total === 1 ? '' : 's'} · A to Z{cur.online ? ` · ${cur.online} online` : ''}{cur.cls === NO_CLASS ? ' · fill the class in the form window (Student details → Class now studying)' : ''}</div>
            </div>
            <div className="fc-acts">
              <button type="button" className="px-btn ghost" onClick={() => print([cur])}>🖨 Print list</button>
              <button type="button" className="fc-act navy" style={{ height: 42 }} onClick={() => onShow(cur.cls)}>Open in Forms →</button>
            </div>
          </div>
          {!cur.students.length ? <div className="fc-empty"><b>Only cancelled forms in this class.</b></div> : (
            <div className="fcx-list">
              {cur.students.map((r, i) => {
                const col = stepColor(r) || PX.sub, roll = rollOf(r)
                return (
                  <div key={r.id} className="fcx-st">
                    <span className="fcx-i">{i + 1}</span>
                    <span className="fc-av" aria-hidden="true">{initials(r.student_name)}</span>
                    <div className="fcx-st-m">
                      <b>{r.student_name}</b>
                      <span>{r.form_no}{r.online ? ' · online' : ''} · {r.school || 'school not filled'}{r.phone ? ` · ${r.phone}` : ''}</span>
                    </div>
                    <span className="fcx-chip">{r.course || '—'}</span>
                    <span className="fc-pill" style={{ background: col + '16', color: col, borderColor: col + '40' }}>{stepLabel(r)}</span>
                    <span className="fcx-roll">{roll ? <>Roll <b>{roll}</b></> : <span className="fc-faint">no roll</span>}</span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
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
      supabase.from('admission_form_audit').select('*').eq('form_id', formId).order('at', { ascending: false }).limit(200),
      supabase.from('admission_form_followups').select('*').eq('form_id', formId).order('created_at', { ascending: false }).limit(200),
    ]).then(([h, f]) => {
      if (!live) return
      if (h.error) return setState({ error: h.error })
      setState({ lines: historyLines(h.data || []), calls: f.error ? [] : f.data || [] })
    })
    return () => { live = false }
  }, [formId])
  if (state.loading) return <div className="fc-sub">Loading history…</div>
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

// ── Admit card print desk ──────────────────────────────────────────────────────────────────────────────────
// targets: [{ r, c, ex }] (form, entrance candidate, its test); photos: { path → signed url } (null while loading).
// Checks every card before printing, shows a live preview, and prints the ticked cards in one window.
export function AdmitDesk({ targets, photos, photoOf, canWrite, canMessage, busy, onPrint, onWhatsApp, onClose, onOpenEntrance }) {
  const items = useMemo(() => targets.map(t => {
    const photo = photos ? photos[photoOf(t)] || '' : ''
    const checks = photos ? admitChecks(t.r, t.c, { photo }) : []
    return { ...t, photo, checks, blocked: checks.some(x => x.block), prints: admitPrints(t.c), cleared: t.c.status !== 'Registered' || (t.c.verified && (!(Number(t.ex?.application_fee) > 0) || ['Paid', 'Waived'].includes(t.c.fee_status))), unpaid: feeOnlyHold(t.c, t.ex) }
  }), [targets, photos, photoOf])
  const [feeOk, setFeeOk] = useState(false)   // admin: also print the cards held back only by an unpaid fee
  const unpaidN = canWrite ? items.filter(x => x.unpaid).length : 0
  const ok = x => x.cleared || (feeOk && canWrite && x.unpaid)
  const [sel, setSel] = useState(null)           // Set of candidate ids; null = the default (every card without a problem)
  const [stub, setStub] = useState(true)
  const [perPage, setPerPage] = useState(2)   // 2 = two students per A4 sheet (half-page cards, no counterfoil)
  const [sort, setSort] = useState('roll')
  const [show, setShow] = useState('all')
  const [peek, setPeek] = useState(null)
  const picked = sel || new Set(items.filter(x => !x.blocked && ok(x)).map(x => x.c.id))
  const toggle = id => setSel(() => { const n = new Set(picked); n.has(id) ? n.delete(id) : n.add(id); return n })
  const sorted = [...items].sort((a, b) => sort === 'name' ? String(a.r.student_name).localeCompare(String(b.r.student_name)) : (Number(a.c.roll_number) || 0) - (Number(b.c.roll_number) || 0))
  const list = sorted.filter(x => show === 'all' || (show === 'problems' ? x.checks.length || !ok(x) : show === 'reprint' ? x.prints.length : true))
  const chosen = sorted.filter(x => picked.has(x.c.id))
  const exams = [...new Map(items.map(x => [String(x.ex?.id), x.ex])).values()].filter(Boolean)
  const gaps = exams.map(e => [e, examGaps(e)]).filter(([, g]) => g.length)
  const n = { ready: items.filter(x => !x.checks.length && ok(x)).length, photo: items.filter(x => x.checks.some(c => c.key === 'photo')).length,
    dob: items.filter(x => x.checks.some(c => c.key === 'dob')).length, seat: items.filter(x => x.checks.some(c => c.key === 'seat')).length,
    noIssue: items.filter(x => !ok(x)).length, reprint: chosen.filter(x => x.prints.length).length }
  const prev = items.find(x => x.c.id === peek) || chosen[0] || items[0]
  const previewDoc = (() => {
    if (!prev) return ''
    const qr = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#fff"/><path d="M0 0h3v3H0zM7 0h3v3H7zM0 7h3v3H0z" fill="#0E3266"/><text x="5" y="6" font-size="1.6" text-anchor="middle" fill="#0E3266">QR</text></svg>`)
    const opts = { photo: prev.photo, qr, duplicate: prev.prints.length > 0, issuedOn: today(), issuedBy: 'office' }
    if (perPage === 2) {
      const next = chosen[chosen.indexOf(prev) + 1] || chosen.find(x => x !== prev)
      const other = next ? admitCardHalfHtml(next.c, next.ex, { photo: next.photo, qr, duplicate: next.prints.length > 0, issuedOn: today(), issuedBy: 'office' }) : null
      return wrapDoc('Preview', admitCardsTwoUpHtml([admitCardHalfHtml(prev.c, prev.ex, opts), ...(other ? [other] : [])]))
    }
    return wrapDoc('Preview', admitCardHtml(prev.c, prev.ex, { ...opts, stub }))
  })()
  const tick = (on, label) => <span style={{ color: on ? PX.ok : PX.bad, fontWeight: 800 }}>{on ? '✓' : '✕'} {label}</span>
  return createPortal(
    <div className="adk" onClick={onClose}>
      <style>{ADK_CSS}</style>
      <div className="adk-box" onClick={e => e.stopPropagation()} role="dialog" aria-label="Admit card print desk">
        <div className="adk-h">
          <div>
            <div className="adk-eye">Admit card desk</div>
            <div className="adk-t">{items.length} admit card{items.length === 1 ? '' : 's'}</div>
            <div className="adk-s">Check, preview and print in one go. Cards print {perPage === 2 ? 'two per A4 sheet' : 'one per page'}, in {sort === 'roll' ? 'roll-number' : 'name'} order.</div>
          </div>
          <button type="button" className="adk-x" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="adk-kpis">
          {[['Ready', n.ready, 'ok'], ['No photo', n.photo, n.photo ? 'bad' : ''], ['No date of birth', n.dob, n.dob ? 'bad' : ''], ['No room / seat', n.seat, n.seat ? 'warn' : ''], ['Not cleared to issue', n.noIssue, n.noIssue ? 'bad' : '']].map(([l, v, tone]) => (
            <div key={l} className={'adk-kpi ' + tone}><small>{l}</small><b>{photos ? v : '…'}</b></div>
          ))}
        </div>
        {gaps.map(([e, g]) => (
          <div key={e.id} className="adk-warn"><span>⚠ <b>{e.exam_name}</b>: {g.join(', ')} not set yet, so the card prints “To be announced”.</span>
            {onOpenEntrance && <button type="button" onClick={onOpenEntrance}>Set it in the Entrance Exam tab →</button>}</div>
        ))}
        {unpaidN > 0 && (
          <label className="adk-warn" style={{ cursor: 'pointer' }}>
            <span><input type="checkbox" checked={feeOk} onChange={e => { setFeeOk(e.target.checked); setSel(null) }} style={{ marginRight: 8, verticalAlign: 'middle' }} />
              <b>Admin: also print for {unpaidN} student{unpaidN === 1 ? '' : 's'} whose fee is unpaid.</b> Their card still says “Unpaid” and the fee record stays unpaid.</span>
          </label>
        )}
        <div className="adk-body">
          <div className="adk-left">
            <div className="adk-tools">
              <div className="adk-seg">{[['all', 'All'], ['problems', 'Needs attention'], ['reprint', 'Printed before']].map(([k, l]) => <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div>
              <select value={sort} onChange={e => setSort(e.target.value)} aria-label="Order"><option value="roll">Roll number order</option><option value="name">Name A to Z</option></select>
            </div>
            <div className="adk-list">
              <label className="adk-row adk-all"><input type="checkbox" checked={chosen.length === items.length} onChange={() => setSel(chosen.length === items.length ? new Set() : new Set(items.map(x => x.c.id)))} /> <b>Tick all</b> <span>{chosen.length} of {items.length} ticked</span></label>
              {list.map(x => (
                <div key={x.c.id} className={'adk-row' + (peek === x.c.id || (!peek && prev === x) ? ' on' : '')} onClick={() => setPeek(x.c.id)}>
                  <input type="checkbox" checked={picked.has(x.c.id)} onChange={() => toggle(x.c.id)} onClick={e => e.stopPropagation()} aria-label={`Print ${x.r.student_name}`} />
                  <span className="adk-ph">{x.photo ? <img src={x.photo} alt="" /> : '—'}</span>
                  <div className="adk-m">
                    <b>{x.r.student_name}</b>
                    <span>{hallTicketNo(x.c.exam_id, x.c.roll_number)} · {x.r.form_no}{x.c.room ? ` · ${x.c.room}${x.c.seat_no ? '/' + x.c.seat_no : ''}` : ''}</span>
                    <span className="adk-flags">
                      {!ok(x) && <em className="bad">{x.unpaid ? 'fee unpaid' : 'not cleared (check / fee)'}</em>}
                      {ok(x) && x.unpaid && <em className="warn">fee unpaid · printed by admin</em>}
                      {x.checks.map(c => <em key={c.key} className={c.block ? 'bad' : 'warn'}>{c.label}</em>)}
                      {x.prints.length > 0 && <em className="dup">printed {x.prints.length}× · reprint = DUPLICATE</em>}
                      {!x.checks.length && ok(x) && !x.unpaid && !x.prints.length && <em className="ok">ready</em>}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="adk-right">
            <div className="adk-prev-h"><b>Preview</b><span>{prev ? prev.r.student_name : ''}</span></div>
            <div className="adk-prev">{previewDoc ? <iframe title="Admit card preview" srcDoc={previewDoc} /> : null}</div>
            <div className="adk-seg" style={{ margin: '10px 0 0' }}>{[[2, '2 per A4 sheet'], [1, '1 per page']].map(([k, l]) => <button key={k} type="button" aria-pressed={perPage === k} onClick={() => setPerPage(k)}>{l}</button>)}</div>
            {perPage === 1
              ? <label className="adk-opt"><input type="checkbox" checked={stub} onChange={e => setStub(e.target.checked)} /> <span><b>Invigilator's counterfoil</b><br /><small>A cut-off slip at the bottom of each card, kept by the invigilator with the attendance.</small></span></label>
              : <div className="adk-s" style={{ marginTop: 8 }}>Two students per sheet with a cut line between them: {Math.ceil(chosen.length / 2)} sheet{Math.ceil(chosen.length / 2) === 1 ? '' : 's'} for {chosen.length} card{chosen.length === 1 ? '' : 's'}. No counterfoil in this layout.</div>}
            <div className="adk-checks">
              {tick(true, 'QR code to check at the gate')} {tick(true, perPage === 2 ? 'Two cards per A4 sheet' : 'One A4 page per card')} {n.reprint ? <span style={{ color: '#6d28d9', fontWeight: 800 }}>⧉ {n.reprint} reprint{n.reprint === 1 ? '' : 's'} stamped DUPLICATE</span> : tick(true, 'No reprints')}
            </div>
          </div>
        </div>
        <div className="adk-f">
          <span className="adk-s">{chosen.length} ticked{n.reprint ? ` · ${n.reprint} printed before` : ''}{chosen.some(x => !ok(x)) ? ' · cards not cleared are skipped' : ''}</span>
          <div style={{ flex: 1 }} />
          {canMessage && <button type="button" className="adk-b ghost" disabled={!chosen.length || !!busy} onClick={() => onWhatsApp(chosen)}>💬 Send download link on WhatsApp</button>}
          <button type="button" className="adk-b gold" disabled={!chosen.length || !!busy || !photos} onClick={() => onPrint(chosen, { stub: perPage === 1 && stub, perPage, feeOk: feeOk && canWrite })}>{busy === 'admit' ? 'Preparing…' : `🖨 Print ${chosen.length} card${chosen.length === 1 ? '' : 's'}`}</button>
        </div>
        {!canWrite && <div className="adk-s" style={{ padding: '0 22px 12px' }}>View only: cards not issued yet can be issued only by the Form Collection editors.</div>}
      </div>
    </div>,
    document.body
  )
}
const ADK_CSS = `
.adk{position:fixed;inset:0;z-index:420;background:rgba(8,20,45,.6);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:14px;font-family:${PX.sans}}
.adk *{box-sizing:border-box}
.adk-box{width:min(1180px,100%);max-height:95vh;display:flex;flex-direction:column;background:${PX.cream};border-radius:22px;overflow:hidden;box-shadow:0 30px 80px -20px rgba(8,20,45,.7)}
.adk-h{display:flex;justify-content:space-between;gap:12px;padding:18px 22px;color:#fff;border-bottom:2px solid ${PX.gold};background:radial-gradient(80% 160% at 100% 0%,rgba(184,146,58,.32),transparent 55%),linear-gradient(135deg,${PX.navyDeep},${PX.navy})}
.adk-eye{font-size:10.5px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:${PX.goldLt}}
.adk-t{font-family:${PX.serif};font-size:24px;font-weight:600;margin-top:2px}
.adk-h .adk-s{color:rgba(255,255,255,.72)}
.adk-s{font-size:12px;color:${PX.sub}}
.adk-x{width:38px;height:38px;border-radius:12px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.25);color:#fff;font-size:16px;cursor:pointer}
.adk-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;padding:14px 22px 0}
.adk-kpi{background:#fff;border:1px solid ${PX.line};border-radius:14px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
.adk-kpi small{font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:${PX.faint}}
.adk-kpi b{font-family:${PX.serif};font-size:22px;font-weight:600;color:${PX.navy}}
.adk-kpi.ok b{color:${PX.ok}}.adk-kpi.bad b{color:${PX.bad}}.adk-kpi.warn b{color:${PX.warn}}
.adk-warn{margin:10px 22px 0;padding:9px 14px;border-radius:12px;background:${PX.warnBg};border:1px solid #f3dcae;color:${PX.warn};font-size:12.5px;font-weight:600;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.adk-warn button{border:0;background:none;color:${PX.navy};font-weight:800;cursor:pointer;text-decoration:underline}
.adk-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:14px;padding:14px 22px}
.adk-left,.adk-right{min-height:0;display:flex;flex-direction:column;background:#fff;border:1px solid ${PX.line};border-radius:16px;overflow:hidden}
.adk-tools{display:flex;gap:8px;align-items:center;padding:10px;border-bottom:1px solid ${PX.line};flex-wrap:wrap}
.adk-tools select{height:34px;border:1px solid ${PX.line2};border-radius:10px;padding:0 10px;font:600 12.5px ${PX.sans};background:${PX.tint}}
.adk-seg{display:inline-flex;gap:2px;padding:3px;border-radius:11px;background:#f1ede3}
.adk-seg button{border:0;background:none;border-radius:8px;height:30px;padding:0 11px;font:700 12px ${PX.sans};color:${PX.sub};cursor:pointer}
.adk-seg button[aria-pressed=true]{background:#fff;color:${PX.navy};box-shadow:0 1px 4px rgba(19,42,79,.18)}
.adk-list{overflow-y:auto;flex:1}
.adk-row{display:flex;gap:10px;align-items:center;padding:9px 12px;border-bottom:1px solid ${PX.line};cursor:pointer}
.adk-row:hover{background:${PX.tint}}.adk-row.on{background:${PX.goldBg}}
.adk-row input{width:17px;height:17px;accent-color:${PX.navy};flex-shrink:0}
.adk-all{cursor:default;background:${PX.tint};font-size:12.5px}.adk-all span{margin-left:auto;color:${PX.sub}}
.adk-ph{width:34px;height:42px;flex-shrink:0;border-radius:6px;overflow:hidden;background:#eef2f9;display:flex;align-items:center;justify-content:center;color:${PX.faint};font-size:12px;border:1px solid ${PX.line2}}
.adk-ph img{width:100%;height:100%;object-fit:cover}
.adk-m{min-width:0;display:flex;flex-direction:column;gap:2px}
.adk-m b{font-size:13.5px;color:${PX.ink}}
.adk-m>span{font-size:11.5px;color:${PX.sub}}
.adk-flags{display:flex;gap:4px;flex-wrap:wrap}
.adk-flags em{font-style:normal;font-size:10.5px;font-weight:800;padding:2px 7px;border-radius:6px}
.adk-flags .bad{background:${PX.badBg};color:${PX.bad}}.adk-flags .warn{background:${PX.warnBg};color:${PX.warn}}
.adk-flags .ok{background:${PX.okBg};color:${PX.ok}}.adk-flags .dup{background:#f3e8ff;color:#6d28d9}
.adk-prev-h{display:flex;justify-content:space-between;padding:10px 14px;border-bottom:1px solid ${PX.line};font-size:12.5px;color:${PX.sub}}
.adk-prev-h b{color:${PX.ink}}
.adk-prev{flex:1;min-height:260px;overflow:hidden;background:#e9e5dc;display:flex;justify-content:center;padding:10px}
.adk-prev iframe{width:820px;height:1160px;border:0;background:#fff;transform:scale(.5);transform-origin:top center;margin-bottom:-580px;box-shadow:0 10px 30px -10px rgba(0,0,0,.35)}
.adk-opt{display:flex;gap:10px;align-items:flex-start;padding:10px 14px;border-top:1px solid ${PX.line};font-size:12.5px;cursor:pointer}
.adk-opt input{width:17px;height:17px;margin-top:2px;accent-color:${PX.navy}}
.adk-opt small{color:${PX.sub}}
.adk-checks{display:flex;gap:12px;flex-wrap:wrap;padding:0 14px 12px;font-size:11.5px}
.adk-f{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 22px;border-top:1px solid ${PX.line};background:#fff}
.adk-b{height:44px;padding:0 20px;border-radius:12px;font:800 13.5px ${PX.sans};cursor:pointer;border:0}
.adk-b:disabled{opacity:.55;cursor:not-allowed}
.adk-b.gold{background:linear-gradient(180deg,#d4ae58,${PX.gold});color:#1a1406;box-shadow:0 8px 18px -8px rgba(184,146,58,.9)}
.adk-b.ghost{background:#fff;color:${PX.navy};border:1px solid ${PX.line2}}
@media (max-width:860px){
  .adk{padding:0}
  .adk-box{max-height:100vh;height:100vh;border-radius:0;overflow-y:auto;display:block}
  .adk-kpis{grid-template-columns:repeat(3,minmax(0,1fr));padding:12px 14px 0}
  .adk-kpi{padding:8px 10px}.adk-kpi b{font-size:18px}.adk-kpi small{font-size:9px}
  .adk-warn{margin:10px 14px 0}
  .adk-body{display:flex;flex-direction:column;padding:12px 14px}
  .adk-left,.adk-right{min-height:auto;flex:none}.adk-list{max-height:none}
  .adk-f{position:sticky;bottom:0}
  .adk-prev{min-height:0;height:360px}
  .adk-prev iframe{transform:scale(.38);margin-bottom:-720px}
  .adk-f{padding:12px 14px}.adk-b{flex:1 1 100%}
}
`

// ---- TestPulse: the live strip under each test card at the top of Form Collection ----
// Countdown to the test (a clear warning once the date has passed), registered / paid / admit cards / seated against
// the seats, the rooms in use, shortcuts, and (for admins) a quick edit of date, times, venue and fee.
const TONE = { past: ['#FDECEC', '#9B1C1C', '⚠'], today: ['#E8F6EE', '#166534', '●'], soon: ['#FFF6E0', '#7A5A12', '⏳'], ok: ['#EEF3FB', '#1E3A6E', '📅'], none: ['#F3F4F6', '#4B5563', '📅'] }
export function TestPulse({ ex, pulse, countdown, withFee = false, canEdit = false, onSave, admitN = 0, onAdmit, onOpen, openLabel = 'Open' }) {
  const [edit, setEdit] = useState(null)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  if (!ex) return null
  const [bg, fg, ico] = TONE[countdown.tone] || TONE.none
  const pct = pulse.seats ? Math.min(100, Math.round(pulse.registered / pulse.seats * 100)) : 0
  const start = () => { setErr(''); setEdit({ exam_date: String(ex.exam_date || '').slice(0, 10), exam_time: String(ex.exam_time || '').slice(0, 5), reporting_time: String(ex.reporting_time || '').slice(0, 5), venue: ex.venue || '', application_fee: ex.application_fee ?? '' }) }
  const save = async () => {
    setSaving(true); const e = await onSave(edit); setSaving(false)
    if (e) setErr(e); else setEdit(null)
  }
  const set = k => ev => setEdit(x => ({ ...x, [k]: ev.target.value }))
  const stat = (k, v, sub, warn) => <div className={'fc-tp-stat' + (warn ? ' warn' : '')}><small>{k}</small><b>{v}</b>{sub && <em>{sub}</em>}</div>
  return (
    <div className="fc-tp">
      <div className="fc-tp-top">
        <span className="fc-tp-chip" style={{ background: bg, color: fg }}>{ico} {countdown.label}</span>
        {countdown.tone === 'past' && <span className="fc-tp-warn">Admit cards still print {fmtDate(ex.exam_date)}. {canEdit ? 'Set the new date before printing.' : 'Ask an admin to set the new date before printing.'}</span>}
        {countdown.tone === 'none' && <span className="fc-tp-warn">Admit cards print “To be announced” for the date.</span>}
      </div>
      <div className="fc-tp-stats">
        <div className="fc-tp-stat wide">
          <small>Registered</small><b>{pulse.registered}{pulse.seats ? <span className="fc-tp-of"> / {pulse.seats} seats</span> : null}</b>
          {pulse.seats > 0 && <div className="fc-tp-bar" role="img" aria-label={`${pct}% of seats`}><i style={{ width: pct + '%' }} /></div>}
        </div>
        {withFee && stat('Fee paid', pulse.paid, pulse.unpaid ? `${pulse.unpaid} unpaid` : 'all paid', pulse.unpaid > 0)}
        {stat('Admit cards', pulse.issued, `issued · ${pulse.printed} printed`)}
        {stat('Seated', pulse.seated, pulse.registered - pulse.seated > 0 ? `${pulse.registered - pulse.seated} without a seat` : pulse.registered ? 'everyone has a seat' : '', pulse.registered - pulse.seated > 0)}
        {pulse.rooms.length > 0 && <div className="fc-tp-stat rooms"><small>Rooms</small><div className="fc-tp-rooms">{pulse.rooms.map(r => <span key={r.name}>{r.name} <b>{r.n}</b></span>)}</div></div>}
      </div>
      <div className="fc-tp-acts">
        {onAdmit && <button type="button" className="fc-act navy" disabled={!admitN} onClick={onAdmit} title="Check, preview and print the admit cards of this test">🎫 Admit card desk{admitN ? ` (${admitN})` : ''}</button>}
        {canEdit && !edit && <button type="button" className="fc-act ghost" onClick={start}>✏️ Edit date, venue{withFee ? ', fee' : ''}</button>}
        {onOpen && <button type="button" className="px-btn ghost fc-tp-open" onClick={onOpen} title="Seating, OMR sheets, marks and results">{openLabel} →</button>}
      </div>
      {edit && (
        <div className="fc-tp-edit">
          <label>Date<input className="px-input" type="date" value={edit.exam_date} onChange={set('exam_date')} /></label>
          <label>Exam time<input className="px-input" type="time" value={edit.exam_time} onChange={set('exam_time')} /></label>
          <label>Reporting<input className="px-input" type="time" value={edit.reporting_time} onChange={set('reporting_time')} /></label>
          <label className="grow">Venue<input className="px-input" value={edit.venue} onChange={set('venue')} /></label>
          {withFee && <label>Form fee (₹)<input className="px-input" inputMode="numeric" value={edit.application_fee} onChange={set('application_fee')} /></label>}
          <div className="fc-tp-edit-acts">
            <button type="button" className="fc-act green" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
            <button type="button" className="fc-act ghost" onClick={() => setEdit(null)}>Cancel</button>
          </div>
          {err && <div className="fc-tp-err" role="alert">⚠ {err}</div>}
          <div className="fc-tp-note">Saved details show on every admit card printed after this, and in the Entrance Exam tab.</div>
        </div>
      )}
    </div>
  )
}
