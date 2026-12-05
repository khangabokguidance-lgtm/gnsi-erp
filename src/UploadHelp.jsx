// UploadHelp.jsx — shown to every user: why an upload failed, what to do, and a list of the common reasons.
import { useState } from 'react'
import { PX } from './premiumUI'
import { UPLOAD_PROBLEMS, explainFailure, diagnoseText, whatsappLink } from './lib/uploadHelp.js'

const Whats = ({ label = '💬 WhatsApp this problem', ...info }) => <a href={whatsappLink(info)} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 6, padding: '5px 10px', borderRadius: 8, background: '#0b6b3a', color: '#fff', fontWeight: 700, fontSize: 12, textDecoration: 'none' }}>{label}</a>

const Steps = ({ list }) => <ol style={{ margin: '4px 0 0', paddingLeft: 18 }}>{list.map(x => <li key={x}>{x}</li>)}</ol>

function Body({ f, who, where }) {
  const [copied, setCopied] = useState('')
  const copy = () => navigator.clipboard?.writeText(`Upload problem: ${f.title}\n${f.message}\n${new Date().toLocaleString('en-IN')}`).then(() => setCopied('✅ Copied'), () => setCopied('Could not copy'))
  return <>
    <div style={{ fontWeight: 800, fontSize: 14 }}>❓ {f.title}</div>
    <div style={{ marginTop: 4 }}><b>Why:</b> {f.why}</div>
    <div style={{ marginTop: 4 }}><b>What to do:</b><Steps list={f.fix} /></div>
    <div style={{ marginTop: 6, fontSize: 11.5, color: '#6b3b35', wordBreak: 'break-word' }}>Message: {f.message}</div>
    <button type="button" onClick={copy} style={{ marginTop: 6, padding: '5px 10px', borderRadius: 8, border: '1px solid #e2b4ae', background: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: 12 }}>{copied || 'Copy details'}</button>{' '}
    <Whats who={who} where={where} title={f.title} details={[f.message]} />
  </>
}
const card = { background: '#fff5f3', border: '1.5px solid #e2b4ae', borderRadius: 12, padding: '10px 12px', fontSize: 13, color: '#4a1b15', lineHeight: 1.45 }

// Inline explanation under an error.
export const WhyFailed = ({ message, who, where }) => <div role="note" aria-label="Why it failed" style={{ ...card, margin: '0 0 10px' }}><Body key={message} f={explainFailure(message)} who={who} where={where} /></div>

// Stays on screen (unlike a passing message) until closed.
export function FailureCard({ message, onClose, who, where }) {
  if (!message) return null
  return (
    <div role="alert" aria-label="Why it failed" style={{ ...card, position: 'fixed', right: 12, bottom: 12, zIndex: 1300, width: 'min(420px, calc(100vw - 24px))', maxHeight: '60vh', overflow: 'auto', boxShadow: '0 16px 40px -12px rgba(0,0,0,.35)' }}>
      <button type="button" aria-label="Close" onClick={onClose} style={{ float: 'right', border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 18 }}>×</button>
      <Body key={message} f={explainFailure(message)} who={who} where={where} />
    </div>)
}

export function UploadHelpGuide({ who, where }) {
  return (
    <details style={{ margin: '0 0 12px', border: `1px solid ${PX.line}`, borderRadius: 12, background: '#fff', padding: '8px 12px', fontSize: 13 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 800, color: PX.navy }}>❓ Why does an upload fail? (help for everyone)</summary>
      <div style={{ marginBottom: 6 }}><Whats who={who} where={where} label="💬 Still failing? WhatsApp for help" /></div>
      {UPLOAD_PROBLEMS.map(p => <div key={p.id} style={{ borderTop: `1px solid ${PX.line}`, padding: '8px 0' }}><b>{p.title}.</b> {p.why}<Steps list={p.fix} /></div>)}
    </details>)
}

// Under the paste box: what is wrong with this text.
export function TextCheck({ text, parsed, who, where }) {
  const reasons = diagnoseText(text, parsed)
  if (!reasons.length) return null
  return <div role="note" aria-label="Why the text cannot be uploaded" style={{ ...card, margin: '8px 0' }}><b>❓ Why this cannot be uploaded yet</b><Steps list={reasons} /><Whats who={who} where={where} title="Pasted text cannot be uploaded" details={reasons} /></div>
}
