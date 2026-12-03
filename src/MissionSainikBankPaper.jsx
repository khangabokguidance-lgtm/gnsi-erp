// MissionSainikBankPaper.jsx — what a teacher has uploaded, shown the way it prints: a question paper (A4 sheet on a grey desk), grouped by subject,
// numbered straight through, with the answers and explanations switched on or off. Opened from the Institute bank (admin only).
import { useEffect, useMemo, useState } from 'react'
import { PaperPreview, questionsToCards } from './MultiQuestionAdder'
import { PX } from './premiumUI'
import { Avatar } from './MissionSainikUI'

const CSS = `
.ibp{position:fixed;inset:0;z-index:90;display:flex;flex-direction:column;background:#d9dee8}
.ibp-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 16px;background:linear-gradient(135deg,#0b1c36,#14336a);color:#fff;box-shadow:0 8px 20px -10px rgba(11,28,54,.7)}
.ibp-bar b{font-size:15px}.ibp-bar small{color:#c9d6ee}
.ibp-bar label{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:#e6eefc;cursor:pointer}
.ibp-bar button{all:unset;box-sizing:border-box;cursor:pointer;padding:6px 12px;border-radius:10px;font-size:12.5px;font-weight:800;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.28);color:#fff}
.ibp-bar button:hover:not([disabled]){background:rgba(255,255,255,.22)}.ibp-bar button[disabled]{opacity:.4;cursor:not-allowed}.ibp-bar button:focus-visible{outline:2px solid #f1d98a}
.ibp-bar button.gold{background:linear-gradient(135deg,#c9a24a,#a8812b);border-color:#a8812b}
.ibp-desk{flex:1;overflow:auto;padding:22px 12px 40px}
.ibp-sheet{margin:0 auto;max-width:794px;background:#fff;padding:30px 36px 26px;box-shadow:0 14px 40px -12px rgba(11,28,54,.55);border-radius:3px;font-family:Arial,Helvetica,sans-serif;color:#111}
.ibp-sheet.wide{max-width:900px}.ibp-sheet.book{padding:22px 28px 20px}.ibp-sheet.book .ibp-head{padding-bottom:6px;margin-bottom:9px}.ibp-sheet.book .ibp-head h1{font-size:15px}.ibp-sheet.book .ibp-head h2{font-size:12.5px}.ibp-sheet.book .ibp-meta{font-size:10.5px;margin-top:5px}
.ibp-head{text-align:center;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:14px}
.ibp-head h1{margin:0;font-size:18px;letter-spacing:.04em;text-transform:uppercase}.ibp-head h2{margin:4px 0 0;font-size:14px;font-weight:700}
.ibp-meta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:8px;font-size:12px;color:#333}
.ibp-sec{margin-bottom:6px}
.ibp-sheet:has(.ibp-head.pro){background:#fffefb;font-family:'Source Serif 4','Noto Serif',Georgia,'Times New Roman',serif;border-top:5px solid #10305f;box-shadow:0 14px 40px -12px rgba(11,28,54,.55),inset 0 0 0 1px #efe6cc}
.ibp-head.pro{border-bottom:0;padding-bottom:12px;margin-bottom:12px;position:relative}
.ibp-head.pro::after{content:'';display:block;margin-top:10px;height:5px;border-top:2px solid #10305f;border-bottom:1px solid #b8923a}
.ibp-head.pro .kick{font-size:9.5px;font-weight:700;letter-spacing:.34em;text-transform:uppercase;color:#a8812b;margin-bottom:3px}
.ibp-head.pro h1{font-size:19px;font-weight:700;letter-spacing:.1em;color:#10305f;font-variant:small-caps;text-transform:none}
.ibp-head.pro h2{font-size:12.5px;font-weight:400;font-style:italic;color:#4a4a4a;margin-top:3px}.ibp-head.pro h2 em{font-weight:700;color:#10305f}
.ibp-head.pro .ibp-meta{justify-content:center;gap:22px;font-size:10.5px;letter-spacing:.04em;color:#6b6b6b}
.ibp-foot{display:flex;justify-content:space-between;gap:10px;margin-top:10px;padding-top:6px;border-top:1px solid #b8923a;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;color:#8a7a4a}
@media (max-width:760px){.ibp-sheet{padding:20px 14px}}
@media print{@page{size:A4;margin:10mm}body *{visibility:hidden!important}.ibp,.ibp *{visibility:visible!important}.ibp{position:absolute!important;inset:auto!important;left:0;top:0;width:100%;background:#fff!important}.ibp-bar{display:none!important}.ibp-desk{overflow:visible!important;padding:0!important}.ibp-sheet{box-shadow:none!important;max-width:none!important;padding:0!important}}
`
const COVER_CSS = `
.ibp-stage{margin:0 auto;perspective:2600px;position:relative;max-width:794px}.ibp-stage.wide{max-width:900px}
.ibp-stage.shut{display:flex;justify-content:center;align-items:flex-start;padding-top:6px}
.ibp-cover{all:unset;box-sizing:border-box;display:block;position:relative;cursor:pointer;transform-origin:left center;transform-style:preserve-3d;transition:transform 1.1s cubic-bezier(.5,.05,.2,1),width .9s ease,box-shadow .9s;
  width:min(100%,calc((100vh - 150px) * .74));height:min(1000px,calc(100vh - 150px));box-shadow:0 30px 60px -20px rgba(11,28,54,.75),0 0 0 1px rgba(0,0,0,.25),-10px 0 0 -4px #0a1730,-16px 0 0 -8px #0a1730;border-radius:4px 10px 10px 4px}
.ibp-cover:focus-visible{outline:3px solid #f1d98a;outline-offset:4px}
.ibp-cover.swing{position:absolute;left:0;top:0;width:100%;transform:rotateY(-178deg);box-shadow:0 30px 60px -20px rgba(11,28,54,.3);pointer-events:none}
.ibp-cover.gone{display:none}
.ibp-cover .face,.ibp-cover .back{position:absolute;inset:0;border-radius:inherit;backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}
.ibp-cover .back{transform:rotateY(180deg);background:linear-gradient(90deg,#e9dfc2,#f7f1e0 14%);box-shadow:inset 10px 0 18px -10px rgba(0,0,0,.35)}
.ibp-cover .face{display:flex;flex-direction:column;align-items:center;text-align:center;padding:9% 9% 7%;color:#f1d98a;font-family:'Source Serif 4','Noto Serif',Georgia,'Times New Roman',serif;
  background:radial-gradient(120% 90% at 30% 10%,#1d3f7a 0%,rgba(29,63,122,0) 60%),linear-gradient(160deg,#0f2650,#0a1a38 60%,#07122a)}
.ibp-cover .face::before{content:'';position:absolute;left:0;top:0;bottom:0;width:7%;background:linear-gradient(90deg,rgba(0,0,0,.55),rgba(255,255,255,.07) 55%,rgba(0,0,0,.25));border-right:1px solid rgba(0,0,0,.4)}
.ibp-cover .face::after{content:'';position:absolute;inset:3.2% 4% 3.2% 10%;border:1px solid #b8923a;box-shadow:inset 0 0 0 4px #0b1c36,inset 0 0 0 5px #b8923a;pointer-events:none}
.ibp-cover .mono{width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:700;letter-spacing:.04em;color:#f1d98a;border:2px solid #b8923a;box-shadow:0 0 0 4px #0b1c36,0 0 0 5px #b8923a;margin:2% 0 4%}
.ibp-cover .kick{font-size:11px;letter-spacing:.4em;text-transform:uppercase;color:#d5b45a}
.ibp-cover .inst{margin-top:6px;font-size:13px;letter-spacing:.14em;font-variant:small-caps;color:#e9d9a4}
.ibp-cover .rule{width:46%;height:5px;margin:4.5% 0;border-top:1px solid #b8923a;border-bottom:1px solid #b8923a}
.ibp-cover .photo{margin:0 0 5%;padding:5px;border-radius:50%;background:linear-gradient(135deg,#f1d98a,#a8812b)}
.ibp-cover .photo>*{display:block}
.ibp-cover h3{margin:0;font-size:clamp(22px,3.1vw,34px);line-height:1.15;font-weight:700;letter-spacing:.03em;color:#f6e6b0;text-shadow:0 2px 8px rgba(0,0,0,.5)}
.ibp-cover .sub{margin-top:8px;font-style:italic;font-size:13.5px;color:#c9d6ee}
.ibp-cover .stats{display:flex;gap:22px;justify-content:center;margin-top:auto;padding-top:6%}
.ibp-cover .stats b{display:block;font-size:26px;color:#f6e6b0;font-variant-numeric:tabular-nums}.ibp-cover .stats span{font-size:9.5px;letter-spacing:.22em;text-transform:uppercase;color:#a9b8d4}
.ibp-cover .when{margin-top:6%;font-size:10.5px;letter-spacing:.2em;text-transform:uppercase;color:#8fa3c6}
.ibp-cover .hint{margin-top:5%;font-size:11.5px;letter-spacing:.12em;color:#f1d98a;animation:ibp-pulse 2s ease-in-out infinite}
@keyframes ibp-pulse{50%{opacity:.45}}
.ibp-book{position:relative}
.ibp-book.shut .ibp-sheet{display:none}
.ibp-print-cover{display:none}
@media (prefers-reduced-motion:reduce){.ibp-cover{transition:none}.ibp-cover .hint{animation:none}}
@media print{.ibp-stage{perspective:none;max-width:none}.ibp-cover{display:none!important}.ibp-print-cover{display:block!important;page-break-after:always;height:270mm}.ibp-print-cover .ibp-cover.ibp-cover-static{position:relative!important;display:block!important;width:100%;height:100%;box-shadow:none}}
`
const LIMIT = 400
const initialsOf = name => String(name || 'GN').replace(/[^A-Za-z& ]/g, ' ').split(/\s+/).filter(w => w && w !== '&').map(w => w[0]).slice(0, 2).join('').toUpperCase() || 'GN'

// the cover of the book: the teacher's photo and name in gold on navy
function Cover({ who, institute, photoName, rows, dates, subjects, hint }) {
  return (
    <>
      <span className="mono" aria-hidden="true">{initialsOf(institute)}</span>
      <span className="kick">Question Book</span>
      <span className="inst">{institute || 'Question bank'}</span>
      <span className="rule" aria-hidden="true" />
      {who ? <span className="photo"><Avatar name={who} photoName={photoName} size={118} /></span> : <span style={{ fontSize: 64, margin: '2% 0 4%' }} aria-hidden="true">📚</span>}
      <h3>{who || 'Selected questions'}</h3>
      <span className="sub">{who ? 'Questions set for the Institute Question Bank' : 'A selection from the Institute Question Bank'}</span>
      <span className="stats"><span><b>{rows}</b>Questions</span><span><b>{subjects}</b>Subject{subjects === 1 ? '' : 's'}</span></span>
      {dates && <span className="when">{dates}</span>}
      {hint && <span className="hint">▸ Open the book</span>}
    </>
  )
}

export default function MissionSainikBankPaper({ rows, who = '', photoName = '', institute = '', onClose }) {
  const [cover, setCover] = useState(true), [open, setOpen] = useState(false), [gone, setGone] = useState(false)
  const [showAns, setShowAns] = useState(true), [showExp, setShowExp] = useState(true), [twoCol, setTwoCol] = useState(true), [book, setBook] = useState(true), [pro, setPro] = useState(true), [zoom, setZoom] = useState(1), [byMix, setByMix] = useState(false)
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  const shownRows = useMemo(() => rows.slice(0, LIMIT), [rows])
  // upload order (oldest first) inside each subject; subjects in A–Z order unless "mixed" is chosen
  const sections = useMemo(() => {
    const ord = [...shownRows].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || (a.id || 0) - (b.id || 0))
    if (byMix) return [{ title: 'All questions', rows: ord }]
    const m = new Map(); ord.forEach(r => m.set(r.subject || 'Other', [...(m.get(r.subject || 'Other') || []), r]))
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([title, list]) => ({ title, rows: list }))
  }, [shownRows, byMix])
  const dates = useMemo(() => { const d = rows.map(r => String(r.created_at || '').slice(0, 10)).filter(Boolean).sort(); return d.length ? (d[0] === d[d.length - 1] ? d[0] : `${d[0]} to ${d[d.length - 1]}`) : '' }, [rows])
  const answersNote = showAns ? ' · with answers' : ''
  let n = 1
  return (
    <div className="ibp" role="dialog" aria-modal="true" aria-label="Question paper preview">
      <style>{CSS + COVER_CSS}</style>
      <div className="ibp-bar">
        <b>📄 Question paper preview</b><small>{rows.length} question{rows.length === 1 ? '' : 's'}{who ? ` · ${who}` : ''}</small>
        <span style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap', marginLeft: 'auto', alignItems: 'center' }}>
          <label><input type="checkbox" checked={cover} onChange={e => { setCover(e.target.checked); setOpen(false); setGone(false) }} />Book cover</label>
          {cover && open && <button type="button" onClick={() => { setOpen(false); setGone(false) }}>📕 Close book</button>}
          <label><input type="checkbox" checked={showAns} onChange={e => setShowAns(e.target.checked)} />Answers</label>
          <label><input type="checkbox" checked={showExp} onChange={e => setShowExp(e.target.checked)} />Explanations</label>
          <label><input type="checkbox" checked={byMix} onChange={e => setByMix(e.target.checked)} />One list (no subject groups)</label>
          <label><input type="checkbox" checked={pro} onChange={e => setPro(e.target.checked)} />Designer style</label>
          <label><input type="checkbox" checked={book} onChange={e => setBook(e.target.checked)} />Book layout</label>
          <label><input type="checkbox" checked={twoCol} onChange={e => setTwoCol(e.target.checked)} />Two columns</label>
          <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            <button type="button" aria-label="Smaller text" disabled={zoom <= 0.8} onClick={() => setZoom(z => Math.max(0.8, +(z - 0.1).toFixed(1)))}>A−</button>
            <small style={{ minWidth: 34, textAlign: 'center' }}>{Math.round(zoom * 100)}%</small>
            <button type="button" aria-label="Larger text" disabled={zoom >= 1.6} onClick={() => setZoom(z => Math.min(1.6, +(z + 0.1).toFixed(1)))}>A+</button>
          </span>
          <button type="button" className="gold" onClick={() => window.print()}>🖨 Print / PDF</button>
          <button type="button" onClick={onClose} aria-label="Close the preview">✕ Close</button>
        </span>
      </div>
      <div className="ibp-desk">
        <div className={'ibp-stage' + (twoCol ? ' wide' : '') + (cover && !open ? ' shut' : '')}>
          {cover && <div className="ibp-print-cover" aria-hidden="true"><div className="ibp-cover ibp-cover-static"><div className="face"><Cover who={who} institute={institute} photoName={photoName} rows={rows.length} dates={dates} subjects={new Set(rows.map(r => r.subject)).size} /></div></div></div>}
          {cover && (
            <button type="button" className={'ibp-cover' + (open ? ' swing' : '') + (gone ? ' gone' : '')} aria-label={open ? 'Book cover' : `Open the book: ${who || 'selected questions'}`} aria-expanded={open} tabIndex={open ? -1 : 0}
              onClick={() => { if (open) return; setOpen(true); setTimeout(() => setGone(true), 1250) }}>
              <span className="face"><Cover who={who} institute={institute} photoName={photoName} rows={rows.length} dates={dates} subjects={new Set(rows.map(r => r.subject)).size} hint /></span>
              <span className="back" aria-hidden="true" />
            </button>)}
          <div className={'ibp-book' + (cover && !open ? ' shut' : '')}>
        <article className={'ibp-sheet' + (twoCol ? ' wide' : '') + (book ? ' book' : '')}>
            <header className={'ibp-head' + (pro ? ' pro' : '')}>
              {pro && <div className="kick">Question Bank</div>}
              <h1>{institute || 'Question bank'}</h1>
              <h2>{who ? (pro ? <>Questions set by <em>{who}</em></> : `Questions uploaded by ${who}`) : 'Selected questions'}</h2>
              <div className="ibp-meta"><span>Total questions: <b>{rows.length}</b></span><span>{sections.length > 1 || byMix ? `Subjects: ${[...new Set(rows.map(r => r.subject))].join(', ')}` : ''}</span><span>{dates ? `Uploaded: ${dates}` : ''}</span></div>
            </header>
            {sections.map(sec => {
              const start = n; n += sec.rows.length
              return (
                <section key={sec.title} className="ibp-sec" aria-label={sec.title}>
                  <PaperPreview cards={questionsToCards(sec.rows)} startNo={start} title={pro ? sec.title : `${sec.title} · Q${start}${sec.rows.length > 1 ? `–Q${start + sec.rows.length - 1}` : ''} · ${sec.rows.length} question${sec.rows.length === 1 ? '' : 's'}`} note={`Q${start}${sec.rows.length > 1 ? `–Q${start + sec.rows.length - 1}` : ''} · ${sec.rows.length} question${sec.rows.length === 1 ? '' : 's'}`} showAns={showAns} showExp={showExp} zoom={zoom} twoCol={twoCol} book={book} pro={pro} bare quiet />
                </section>)
            })}
            {pro && <footer className="ibp-foot"><span>{institute || 'Question bank'}</span><span>{rows.length} question{rows.length === 1 ? '' : 's'}{answersNote}</span></footer>}
            {rows.length > LIMIT && <div style={{ textAlign: 'center', color: PX.sub, fontSize: 12.5, padding: 10 }}>The first {LIMIT} of {rows.length} questions are shown. Narrow the filter to see the rest.</div>}
          </article>
          </div>
        </div>
      </div>
    </div>
  )
}
