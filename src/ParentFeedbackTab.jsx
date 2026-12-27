// Parents Portal → Feedback: ratings, a message to the institute and, if wanted, a request for a call.
import { useState } from 'react'
import { parentSupabase as supabase } from './parentSupabase'
import { RATINGS, RATING_WORDS, TOPICS, feedbackError, feedbackRow } from './lib/parentFeedback'

const NAVY = '#0B1E3D'
const field = { width: '100%', boxSizing: 'border-box', borderRadius: 12, border: '1px solid #cbd5e1', background: '#f8fafc', padding: '12px 14px', fontSize: 14, color: '#1e293b', fontFamily: 'inherit' }
const label = { display: 'block', fontSize: 12, fontWeight: 700, color: '#475569', margin: '14px 0 6px' }

export default function ParentFeedbackTab({ studentId, studentName }) {
  const [ratings, setRatings] = useState({}), [topics, setTopics] = useState([]), [message, setMessage] = useState(''), [name, setName] = useState(''), [contact, setContact] = useState('')
  const [callBack, setCallBack] = useState(false)
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [sent, setSent] = useState(false)

  const submit = async e => {
    e.preventDefault()
    const form = { studentId, ratings, topics, message, name, contact, callBack }
    const problem = feedbackError(form)
    if (problem) return setError(problem)
    setBusy(true); setError('')
    const { error: failed } = await supabase.from('grievances').insert(feedbackRow(form))
    setBusy(false)
    if (failed) { console.error('Parent feedback:', failed); return setError('Could not send. Please try again or contact the office.') }
    setSent(true)
  }

  const box = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 16, padding: 18, maxWidth: 560 }
  if (sent) return <div style={{ ...box, textAlign: 'center' }}><div style={{ fontSize: 34 }}>✓</div><h3 style={{ color: NAVY, margin: '8px 0 4px' }}>Thank you for your feedback</h3><p style={{ color: '#64748b', fontSize: 13, margin: 0 }}>{callBack ? 'We will call you.' : 'The institute has received it.'}</p></div>
  return (
    <form onSubmit={submit} style={box} noValidate>
      <h3 style={{ color: NAVY, margin: 0 }}>Parent’s Feedback</h3>
      <p style={{ color: '#64748b', fontSize: 13, margin: '4px 0 0' }}>{studentName ? `About ${studentName}. ` : ''}It takes one minute.</p>
      {RATINGS.map(r => (
        <fieldset key={r.key} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={label}>How are we doing?{ratings[r.key] ? ` · ${RATING_WORDS[ratings[r.key] - 1]}` : ''}</legend>
          <div style={{ display: 'flex', gap: 6 }}>
            {[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-label={`${r.label}: ${n} of 5`} aria-pressed={ratings[r.key] === n} onClick={() => setRatings(x => ({ ...x, [r.key]: n }))}
              style={{ flex: 1, minHeight: 44, borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', fontSize: 22, cursor: 'pointer', color: n <= (ratings[r.key] || 0) ? '#d9a21b' : '#cbd5e1' }}>★</button>)}
          </div>
        </fieldset>
      ))}
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend style={label}>What is your question about?</legend>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {TOPICS.map(t => { const on = topics.includes(t); return <button key={t} type="button" aria-pressed={on} onClick={() => setTopics(x => (on ? x.filter(v => v !== t) : TOPICS.filter(v => v === t || x.includes(v))))}
            style={{ minHeight: 40, padding: '8px 14px', borderRadius: 99, border: `1.5px solid ${on ? NAVY : '#cbd5e1'}`, background: on ? NAVY : '#fff', color: on ? '#fff' : NAVY, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{t}</button> })}
        </div>
      </fieldset>
      <label style={label} htmlFor="fb-msg">Write your question (optional)</label>
      <textarea id="fb-msg" rows={4} value={message} onChange={e => setMessage(e.target.value)} style={{ ...field, resize: 'vertical' }} />
      <label style={label} htmlFor="fb-name">Your name</label>
      <input id="fb-name" value={name} onChange={e => setName(e.target.value)} style={field} />
      <label style={label} htmlFor="fb-phone">Phone number</label>
      <input id="fb-phone" type="tel" inputMode="tel" value={contact} onChange={e => setContact(e.target.value)} style={field} />
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 14, fontSize: 14, color: '#1e293b' }}>
        <input type="checkbox" checked={callBack} onChange={e => setCallBack(e.target.checked)} /> Please call me
      </label>
      {error && <p role="alert" style={{ color: '#b91c1c', fontSize: 13, margin: '12px 0 0' }}>{error}</p>}
      <button type="submit" disabled={busy} style={{ width: '100%', marginTop: 16, minHeight: 48, border: 0, borderRadius: 12, background: NAVY, color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>{busy ? 'Sending…' : 'Send feedback'}</button>
    </form>
  )
}
