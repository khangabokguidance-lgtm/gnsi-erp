// ReasoningBuilder.jsx — pick a reasoning chapter, make new questions with answers, check them, add them to the cards.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { PX, PremiumStyles } from './premiumUI'
import { CHAPTERS, makeSet } from './lib/reasoning/index.js'
import { svgToJpeg } from './lib/figImage'
import { withPicture } from './lib/mathText'

const src = f => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(f.svg)}`
const LETTERS = ['A', 'B', 'C', 'D']
const newSeed = () => Math.floor(Math.random() * 1e9)

// A generated question → the fields of a question card, with its drawings turned into pictures.
async function toCard(x, blankCard) {
  const image = x.figure ? await svgToJpeg(x.figure.svg, x.figure.w, x.figure.h, { scale: 1.6 }) : ''
  const opts = x.optionFigures ? await Promise.all(x.optionFigures.map(async f => withPicture('', await svgToJpeg(f.svg, f.w, f.h, { scale: 1.4 })))) : x.options
  return { ...blankCard(), type: x.optionFigures ? 'nonverbal' : x.figure ? 'figure' : 'normal', question: x.question, a: opts[0], b: opts[1], c: opts[2], d: opts[3], ans: LETTERS[x.answer], exp: x.explanation, topic: x.topic, image }
}

export default function ReasoningBuilder({ blankCard, onAdd, onClose }) {
  const [chapter, setChapter] = useState(null)
  const [count, setCount] = useState(5)
  const [made, setMade] = useState([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])

  const make = (id, keep = made) => {
    const set = makeSet(id, count, newSeed(), keep)
    setMade([...keep, ...set])
    setNote(set.length < count ? `Only ${set.length} new question${set.length === 1 ? '' : 's'} of this kind could be made.` : '')
  }
  const replace = x => {
    const [next] = makeSet(x.chapter, 1, newSeed(), made)
    if (next) setMade(m => m.map(y => (y.uid === x.uid ? next : y))); else setNote('No other question of this kind is left.')
  }
  const add = async () => {
    setBusy(true)
    try { onAdd(await Promise.all(made.map(x => toCard(x, blankCard)))) }
    catch (e) { setNote('❌ ' + e.message); setBusy(false) }
  }
  const current = CHAPTERS.find(c => c.id === chapter)

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 1210, background: 'rgba(14,32,63,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 8 }}>
      <PremiumStyles />
      <div role="dialog" aria-modal="true" aria-label="Reasoning builder" className="px-root" style={{ width: 'min(860px,100%)', minHeight: 0, maxHeight: '95vh', display: 'flex', flexDirection: 'column', background: '#fff', borderRadius: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: `1px solid ${PX.line}` }}>
          <b style={{ flex: 1, fontSize: 17, color: PX.navy }}>🧠 Reasoning builder{current ? ` · ${current.name}` : ''}</b>
          <button type="button" className="px-btn ghost" onClick={onClose}>Close</button>
        </div>
        <div style={{ overflow: 'auto', padding: 16 }}>
          <div role="group" aria-label="Chapter" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(160px,1fr))', gap: 6, marginBottom: 12 }}>
            {CHAPTERS.map(c => <button key={c.id} type="button" aria-pressed={c.id === chapter} onClick={() => { setChapter(c.id); setNote('') }}
              style={{ textAlign: 'left', padding: '8px 10px', borderRadius: 10, cursor: 'pointer', fontSize: 12.5, fontWeight: 700, border: `1.5px solid ${c.id === chapter ? PX.navy : PX.line}`, background: c.id === chapter ? PX.navy : '#fff', color: c.id === chapter ? '#fff' : PX.navy }}>
              {c.no}. {c.name}{c.figure ? ' 🖼️' : ''}</button>)}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, fontWeight: 700 }}>How many
              <select value={count} onChange={e => setCount(Number(e.target.value))} style={{ padding: 8, borderRadius: 8, border: `1px solid ${PX.line}` }}>{[1, 2, 3, 5, 10, 15, 25].map(n => <option key={n}>{n}</option>)}</select></label>
            <button type="button" className="px-btn gold" disabled={!chapter || busy} onClick={() => make(chapter)}>✨ Make questions</button>
            {made.length > 0 && <button type="button" className="px-btn ghost" disabled={busy} onClick={() => { setMade([]); setNote('') }}>Clear list</button>}
            {!chapter && <span style={{ fontSize: 13, color: PX.sub }}>Choose a chapter first. You can mix several chapters.</span>}
          </div>
          {note && <div role="status" style={{ fontSize: 13, color: PX.warn, marginBottom: 8 }}>{note}</div>}
          {made.map((x, i) => (
            <div key={x.uid} data-made style={{ border: `1px solid ${PX.line}`, borderRadius: 12, padding: 12, marginBottom: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <div style={{ flex: 1, fontSize: 14, whiteSpace: 'pre-line' }}><b>{i + 1}.</b> {x.question} <span style={{ fontSize: 11, color: PX.sub }}>({x.topic})</span></div>
                <button type="button" className="px-btn ghost" aria-label={`Change question ${i + 1}`} title="Make a different one" onClick={() => replace(x)}>🔄</button>
                <button type="button" className="px-btn ghost" aria-label={`Remove question ${i + 1}`} title="Remove" onClick={() => setMade(m => m.filter(y => y.uid !== x.uid))}>✕</button>
              </div>
              {x.figure && <img src={src(x.figure)} alt="Question figure" style={{ display: 'block', margin: '8px 0', maxWidth: '100%', width: Math.min(x.figure.w, 460) }} />}
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit,minmax(${x.optionFigures ? 90 : 150}px,1fr))`, gap: 6, marginTop: 8 }}>
                {[0, 1, 2, 3].map(k => <div key={k} style={{ padding: 6, borderRadius: 8, fontSize: 13, border: `1.5px solid ${k === x.answer ? '#0f6b3f' : PX.line}`, background: k === x.answer ? '#eef9f1' : '#fff' }}>
                  <b>{LETTERS[k]}){k === x.answer ? ' ✓' : ''}</b> {x.optionFigures ? <img src={src(x.optionFigures[k])} alt={`Option ${LETTERS[k]}`} style={{ display: 'block', width: '100%', maxWidth: 120, margin: '4px auto 0' }} /> : x.options[k]}</div>)}
              </div>
              <div style={{ fontSize: 12, color: PX.sub, marginTop: 6 }}>{x.explanation}</div>
            </div>))}
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', padding: '10px 16px', borderTop: `1px solid ${PX.line}` }}>
          <span style={{ flex: 1, fontSize: 12, color: PX.sub }}>Read each question before adding. Nothing is saved until you upload the cards.</span>
          <button type="button" className="px-btn gold" disabled={!made.length || busy} onClick={add}>{busy ? 'Adding…' : `Add ${made.length || ''} to my cards`}</button>
        </div>
      </div>
    </div>, document.body)
}
