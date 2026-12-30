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
import { followUps, FOLLOW_OUTCOMES, dailyCollection, historyLines, BULK_ACTIONS, classSummary } from './lib/formCollectionPlus'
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
// stage(r) = step id, stepLabel(r) = its words, rollOf(r) = roll number or ''. onShow(cls) opens the Forms list for a class.
export function ClassPanel({ rows, stage, stepLabel, rollOf, onShow, session }) {
  const classes = useMemo(() => classSummary(rows, { classOf, stage, noClass: NO_CLASS }), [rows, stage])
  const [open, setOpen] = useState(null)
  const tot = classes.reduce((t, c) => { for (const k of ['total', 'taken', 'back', 'checked', 'roll', 'admitted', 'cancelled', 'fee', 'boys', 'girls']) t[k] += c[k]; return t },
    { total: 0, taken: 0, back: 0, checked: 0, roll: 0, admitted: 0, cancelled: 0, fee: 0, boys: 0, girls: 0 })
  const courses = c => Object.entries(c.courses).map(([k, n]) => `${k} ${n}`).join(' · ')
  const print = list => {
    const th = h => `<th style="border:1px solid #999;padding:4px 6px;background:#eee;text-align:left">${h}</th>`
    const td = v => `<td style="border:1px solid #bbb;padding:4px 6px">${esc(v)}</td>`
    const body = list.map(c => `<div class="page"><h2 style="margin:0 0 4px">${esc(c.cls)} · Form Collection ${esc(session)}</h2>
      <div style="margin-bottom:10px;color:#555">${c.total} form(s) · ${c.back} back · ${c.checked} checked · ${c.roll} roll no. · ${c.admitted} admitted · boys ${c.boys}, girls ${c.girls} · ${esc(courses(c))} · printed ${esc(fmtDate(today()))}</div>
      <table style="width:100%;border-collapse:collapse;font-size:11px"><thead><tr>${['#', 'Form No', 'Student', 'Course', 'School', 'Father', 'Mobile', 'Step', 'Roll No'].map(th).join('')}</tr></thead>
      <tbody>${c.students.map((r, i) => `<tr>${[i + 1, r.form_no, r.student_name, r.course, r.school, r.details?.father_name || '', r.phone, stepLabel(r), rollOf(r) || '—'].map(td).join('')}</tr>`).join('')}</tbody></table></div>`).join('')
    openPrint(`Forms by class ${session}`, body)
  }
  return (
    <div className="px-card">
      <div className="px-card-h"><div className="bar" /><div style={{ flex: 1 }}>
        <div className="px-card-t">By class · class now studying</div>
        <div className="px-card-s">{tot.total} forms in {classes.length} class{classes.length === 1 ? '' : 'es'}{tot.cancelled ? ` · ${tot.cancelled} cancelled not counted` : ''}. Tap a class to see its students.</div>
      </div></div>
      <div className="fc-row" style={{ padding: '0 16px 12px' }}>
        <div style={{ flex: 1 }} />
        <button type="button" className="px-btn ghost" onClick={() => print(classes.filter(c => c.total))} disabled={!tot.total}>🖨 Print every class</button>
      </div>
      {!classes.length ? <div className="fc-empty"><b>No forms yet.</b></div> : (
        <div style={{ overflowX: 'auto' }}>
          <table className="px-table fc-table">
            <thead><tr>{['Class', 'Forms', 'Not back', 'Back', 'Checked', 'Roll no.', 'Admitted', 'Boys / girls', 'Courses', 'Fee', ''].map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
              {classes.map(c => <ClassRows key={c.cls} c={c} open={open === c.cls} onToggle={() => setOpen(open === c.cls ? null : c.cls)} courses={courses(c)} stepLabel={stepLabel} rollOf={rollOf} onShow={onShow} onPrint={() => print([c])} />)}
              <tr style={{ fontWeight: 800 }}>
                <td>Total</td><td>{tot.total}</td><td>{tot.taken}</td><td>{tot.back}</td><td>{tot.checked}</td><td>{tot.roll}</td><td>{tot.admitted}</td><td>{tot.boys} / {tot.girls}</td><td /><td className="nw">{inr(tot.fee)}</td><td />
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <div className="fc-sub" style={{ padding: '10px 16px 14px' }}>“Not filled” = forms with no class typed in. Fix them in the form window (Student details → Class now studying).</div>
    </div>
  )
}
function ClassRows({ c, open, onToggle, courses, stepLabel, rollOf, onShow, onPrint }) {
  return <>
    <tr style={{ cursor: 'pointer', background: open ? PX.goldBg : undefined }} onClick={onToggle}>
      <td className="nw"><b>{open ? '▾' : '▸'} {c.cls}</b></td>
      <td><b>{c.total}</b>{c.cancelled ? <div className="fc-sub">{c.cancelled} cancelled</div> : null}</td>
      <td>{c.taken ? <span className="fc-wait">{c.taken}</span> : '—'}</td><td>{c.back}</td><td>{c.checked}</td><td>{c.roll}</td><td>{c.admitted || '—'}</td>
      <td className="nw">{c.boys} / {c.girls}</td><td className="fc-sub">{courses}</td><td className="nw">{inr(c.fee)}</td>
      <td className="nw" onClick={e => e.stopPropagation()}>
        <div className="fc-acts">
          <button type="button" className="fc-ico" title="Print this class" aria-label={`Print ${c.cls}`} onClick={onPrint}>🖨</button>
          <button type="button" className="fc-act navy" onClick={() => onShow(c.cls)}>Open in Forms</button>
        </div>
      </td>
    </tr>
    {open && (
      <tr><td colSpan={11} style={{ background: PX.tint }}>
        {!c.students.length ? <span className="fc-sub">Only cancelled forms in this class.</span> : (
          <table className="px-table" style={{ background: '#fff' }}>
            <thead><tr>{['#', 'Form', 'Student', 'Course', 'School', 'Mobile', 'Step', 'Roll no.'].map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{c.students.map((r, i) => (
              <tr key={r.id}><td>{i + 1}</td><td className="nw"><b>{r.form_no}</b>{r.online ? <div className="fc-online">ONLINE</div> : null}</td><td>{r.student_name}</td><td>{r.course}</td><td>{r.school || '—'}</td><td className="nw">{r.phone || '—'}</td><td>{stepLabel(r)}</td><td>{rollOf(r) || '—'}</td></tr>
            ))}</tbody>
          </table>
        )}
      </td></tr>
    )}
  </>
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
