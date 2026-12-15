// MultiQuestionAdder.jsx — add many questions at once as cards (no text format to remember).
// Cards are turned into the same "Q1. … A) … Ans: B" text the paste box uses, so the builder's
// existing parser, duplicate check and upload path validate and save them.
import { useRef, useState, useEffect, useMemo } from 'react'
import { PX } from './premiumUI'
import { parseQuestions, dupKey } from './lib/missionSainikQuestions'
import { statementReport, splitStatementLines } from './lib/statementQuestions'
import { detectQuestions } from './lib/detectQuestions'
import { figFromFile, svgToJpeg, FIGURE_PIC, OPTION_PIC } from './lib/figImage'
import { vennSvg, vennPresetSvg, VENN_PRESETS } from './lib/vennSvg'
import ScanFigure from './ScanFigure'
import { WhyFailed } from './UploadHelp'
import StripSplit, { splitFileAuto, splitPageAuto, splitSeriesPageAuto, splitVennPageAuto } from './StripSplit'
import EquationEditor from './EquationEditor'
import { expandPdfs, isPdf } from './lib/pdfPages'
import { solveFractionQuestion, answerNote } from './lib/fractionSolver'
import { mathPasteText } from './lib/wordMath'
import BmeiDetectBar from './BmeiDetectBar'
import { buildItems, previewStats, filterItems, answerKeyLine, nextProblem, plainText, MODES } from './lib/previewTools'
const spliceAt = (el, ins) => { const v = el.value || '', st = el.selectionStart ?? v.length, en = el.selectionEnd ?? st; return v.slice(0, st) + ins + v.slice(en) }
import WordPreview from './WordPreview'
import ChartMaker from './ChartMaker'
import { startCards, setPassage, untouched } from './lib/uploadTypes'
import ReasoningBuilder from './ReasoningBuilder'
import { splitPastedQuestion, countQuestionStarts, applyAnswerKey } from './lib/questionPaste'
import { csvToQuestionText } from './lib/missionSainikPaper'
import { MATH_CSS, mathToHtml, mathPlain, hasPicture, pictureOf, withPicture, withoutPicture, withPictureRaw, withoutPictureRaw } from './lib/mathText'

export const blankCard = () => ({ id: Math.random().toString(36).slice(2), question: '', a: '', b: '', c: '', d: '', ans: '', exp: '', topic: '', level: '', passage: '', type: 'normal', image: '', showMore: false, collapsed: false })
const clean = s => String(s || '').replace(/\s*\n\s*/g, ' ').trim()
// A picture question (figure / non-verbal / Venn) may carry its question in the picture: with no typed text it gets this standard line.
export const FIGURE_PROMPT = 'Choose the correct option from the figure.'
const picOnly = c => ['figure', 'nonverbal', 'venn'].includes(c.type) && !!(c.image || ['a', 'b', 'c', 'd'].every(k => hasPicture(c[k])))
const questionOf = c => String(c.question || '').trim() || (picOnly(c) ? FIGURE_PROMPT : '')
export const isEmptyCard = c => !(c.question.trim() || c.a.trim() || c.b.trim() || c.c.trim() || c.d.trim() || c.exp.trim() || c.topic.trim())

export function cardsToText(cards) {
  let lastPassage = ''
  return cards.filter(c => !isEmptyCard(c)).map((c, i) => {
    const p = c.type === 'passage' ? clean(c.passage) : ''
    let head = ''
    if (p !== lastPassage) { head = (lastPassage ? 'End passage\n' : '') + (p ? `Passage: ${p}\n` : ''); lastPassage = p }
    return `${head}Q${i + 1}. ${questionOf(c).split(/\r?\n/).map(x => x.trim()).filter(Boolean).join('\n')}\nA) ${clean(c.a)}\nB) ${clean(c.b)}\nC) ${clean(c.c)}\nD) ${clean(c.d)}${c.ans ? `\nAns: ${c.ans}` : ''}${c.exp.trim() ? `\nExp: ${c.exp.trim().split(/\r?\n/).map(clean).filter(Boolean).join(' ⏎ ')}` : ''}${c.topic.trim() ? `\nTopic: ${clean(c.topic)}` : ''}${c.level ? `\nLevel: ${c.level}` : ''}`
  }).join('\n')
}

const missingOf = (c, needAnswer = true) => {
  if (isEmptyCard(c)) return null
  const m = []
  if (!questionOf(c)) m.push('question')
  ;['a', 'b', 'c', 'd'].forEach(k => { if (!c[k].trim()) m.push('option ' + k.toUpperCase()) })
  if (!c.ans && needAnswer) m.push('correct answer')
  if ((c.type === 'figure' || c.type === 'venn') && !c.image) m.push(c.type === 'venn' ? 'Venn diagram' : 'figure picture')
  if (c.type === 'nonverbal' && !c.image && !allOptionPictures(c)) m.push('figure or picture options')
  if (c.type === 'passage' && !c.passage.trim() && !c.image) m.push('passage text or picture')
  return m
}

export const cardsProblems = (cards, { needAnswer = true } = {}) => cards.filter(c => { const m = missingOf(c, needAnswer); return m && m.length }).length
// Insert buttons for the maths toolbar: [label, text, caret offset from the start of the insert, title]
export const MATH_TOOLS = [
  ['a⁄b', '\\frac{}{}', 6, 'Fraction (type the top, then the bottom)'], ['½', '½', 1, 'One half'], ['¼', '¼', 1, 'One quarter'], ['¾', '¾', 1, 'Three quarters'],
  ['x²', '^{2}', 4, 'Power / square'], ['xⁿ', '^{}', 2, 'Power'], ['x₂', '_{}', 2, 'Subscript'], ['√', '\\sqrt{}', 6, 'Square root'],
  ['×', '×', 1, 'Multiply'], ['÷', '÷', 1, 'Divide'], ['±', '±', 1, 'Plus or minus'], ['≤', '≤', 1, 'Less than or equal'], ['≥', '≥', 1, 'Greater than or equal'], ['≠', '≠', 1, 'Not equal'],
  ['π', 'π', 1, 'Pi'], ['°', '°', 1, 'Degree'], ['∠', '∠', 1, 'Angle'], ['△', '△', 1, 'Triangle'], ['∴', '∴', 1, 'Therefore'], ['→', '→', 1, 'Arrow'], ['₹', '₹', 1, 'Rupee'],
]
// "🧩 Statements": fills only what is still empty, so nothing already typed is lost.
const STATEMENT_CARD = c => ({
  ...(c.question.trim() ? {} : { question: 'Consider the following statements:\n1. \n2. \n3. \nWhich of the statements given above is/are correct?' }),
  ...(c.a.trim() ? {} : { a: '1 only' }), ...(c.b.trim() ? {} : { b: '1 and 2' }), ...(c.c.trim() ? {} : { c: '1 and 3' }), ...(c.d.trim() ? {} : { d: '1, 2 and 3' }),
})
const TYPES = [['normal', '📝 Normal'], ['figure', '🖼️ Figure'], ['venn', '🔵 Venn diagram'], ['nonverbal', '🔷 Non-verbal figure'], ['passage', '📖 Passage']]
// Intelligence "picture" chapters (names match the official syllabus) — tapping one sets the question's topic.
const PICTURE_CHAPTERS = ['Figure Series', 'Odd Figure Out', 'Mirror Image', 'Water Image', 'Paper Folding', 'Embedded Figure', 'Figure Matching', 'Pattern Completion', 'Figure Series Completion', 'Geometrical Figure Completion', 'Space Visualisation', 'Counting Figures']
const allOptionPictures = c => ['a', 'b', 'c', 'd'].every(k => hasPicture(c[k]))
const TONES = { A: '#2563eb', B: '#7c3aed', C: '#d97706', D: '#db2777' }
const field = { width: '100%', boxSizing: 'border-box', border: `1px solid ${PX.line}`, borderRadius: 10, padding: '9px 11px', fontSize: 14, fontFamily: 'inherit', background: '#fff', color: PX.ink, outline: 'none' }
const norm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim()
const readDraft = key => { try { const d = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(d) && d.length ? d.map(c => ({ ...blankCard(), ...c, type: c.type || (c.passage ? 'passage' : 'normal'), image: c.image || '' })) : null } catch { return null } }
const writeDraft = (key, cards) => {
  try { if (cards.every(c => isEmptyCard(c) && !c.passage && !c.image)) { localStorage.removeItem(key); return }; localStorage.setItem(key, JSON.stringify(cards)) }
  catch { try { localStorage.setItem(key, JSON.stringify(cards.map(c => ({ ...c, image: '' })))) } catch { /* storage unavailable */ } }   // pictures are large: keep the text if they do not fit
}

// Questions read from pasted text → the card shape the paper preview draws.
export const questionsToCards = qs => (qs || []).map(q => ({ ...blankCard(), question: q.question || '', a: q.option_a || '', b: q.option_b || '', c: q.option_c || '', d: q.option_d || '', ans: q.answer || '', exp: q.explanation || '', topic: q.topic || '', level: q.difficulty || '', type: q.passage ? 'passage' : (q.image_data ? 'figure' : 'normal'), passage: q.passage || '', image: q.image_data || '' }))

// What pasted text will look like once uploaded: the printed paper layout, numbered where the questions will land,
// with the same warnings the cards give (missing option / answer / duplicate answer letter).
export function PastePreview({ questions, startNo = 1, title = 'Section', errors = [], needAnswer = true }) {
  const [showAns, setShowAns] = useState(true), [showExp, setShowExp] = useState(true), [mode, setMode] = useState('all'), [find, setFind] = useState(''), [zoom, setZoom] = useState(1)
  const [twoCol, setTwoCol] = useState(false), [full, setFull] = useState(false), [jump, setJump] = useState(''), [note, setNote] = useState('')
  const cards = useMemo(() => questionsToCards(questions), [questions])
  const items = useMemo(() => buildItems(cards, startNo, c => missingOf(c, needAnswer)), [cards, startNo, needAnswer])
  const flagged = useMemo(() => items.filter(x => x.why && x.why.length).map(x => ({ n: x.n, why: x.why })), [items])
  const stm = useMemo(() => statementReport(questions), [questions])
  const stats = useMemo(() => previewStats(items), [items])
  const shownItems = useMemo(() => filterItems(items, { mode, q: find }), [items, mode, find])
  useEffect(() => { if (!full) return undefined; const k = e => { if (e.key === 'Escape') setFull(false) }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [full])
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(''), 2500); return () => clearTimeout(t) }, [note])
  if (!cards.length && !errors.length) return null
  const goTo = n => { const el = document.getElementById('pq-' + n); if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.style.outline = '3px solid #b8923a'; setTimeout(() => { el.style.outline = '' }, 1600) } else setNote(`Q${n} is not in the list shown`) }
  const copy = text => navigator.clipboard?.writeText(text).then(() => setNote('✅ Copied'), () => setNote('❌ Copy failed'))
  const download = () => { const url = URL.createObjectURL(new Blob([plainText(shownItems, { showAns })], { type: 'text/plain' })); const a = document.createElement('a'); a.href = url; a.download = 'preview_questions.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000) }
  const pill = on => ({ padding: '4px 11px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12, cursor: 'pointer' })
  const nBad = stats.problems + stats.dups
  const wrap = full ? { position: 'fixed', inset: 0, zIndex: 90, background: '#eef1f6', padding: 14, overflow: 'auto' } : { marginTop: 10 }
  return (
    <div style={wrap} role={full ? 'dialog' : undefined} aria-label={full ? 'Preview, full screen' : undefined}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
        <b style={{ fontSize: 13 }}>Preview</b><span style={{ fontSize: 12, color: PX.sub }}>as it will print · Q{startNo}{cards.length > 1 ? `–Q${startNo + cards.length - 1}` : ''}</span>
        <label style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, fontWeight: 700 }}><input type="checkbox" checked={showAns} onChange={e => setShowAns(e.target.checked)} /> Show answers</label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, fontWeight: 700 }}><input type="checkbox" checked={showExp} onChange={e => setShowExp(e.target.checked)} /> Explanations</label>
      </div>
      {cards.length > 0 && (
        <div role="group" aria-label="Preview tools" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 12, color: PX.sub }} title="From the file">{stats.total} questions · {stats.answered} with answer{stats.noAnswer ? ` · ${stats.noAnswer} without` : ''}{stats.figures ? ` · ${stats.figures} figure${stats.figures === 1 ? '' : 's'}` : ''}{stats.passages ? ` · ${stats.passages} passage${stats.passages === 1 ? '' : 's'}` : ''}{stats.withExp ? ` · ${stats.withExp} explained` : ''}{(stats.levels.Easy || stats.levels.Medium || stats.levels.Hard) ? ` · E${stats.levels.Easy} M${stats.levels.Medium} H${stats.levels.Hard}` : ''}</span>
          {MODES.map(([k, l]) => <button key={k} type="button" style={pill(mode === k)} onClick={() => setMode(k)} aria-pressed={mode === k}>{l}{k === 'problems' && stats.problems ? ` ${stats.problems}` : k === 'dup' && stats.dups ? ` ${stats.dups}` : k === 'noans' && stats.noAnswer ? ` ${stats.noAnswer}` : ''}</button>)}
          <input className="px-input" style={{ width: 170 }} placeholder="Search these questions…" aria-label="Search the preview" value={find} onChange={e => setFind(e.target.value)} />
          <input className="px-input" style={{ width: 84 }} inputMode="numeric" placeholder="Go to Q…" aria-label="Go to question number" value={jump} onChange={e => setJump(e.target.value.replace(/\D/g, ''))} onKeyDown={e => { if (e.key === 'Enter' && jump) goTo(Number(jump)) }} />
          <button type="button" className="px-hbtn" disabled={!nBad} onClick={() => { const x = nextProblem(items, Number(jump) || 0); if (x) { setMode('all'); setFind(''); setJump(String(x.n)); setTimeout(() => goTo(x.n), 60) } }} title="Jump to the next question that needs a fix">{nBad ? `⚠ Next problem (${nBad})` : '✓ No problems'}</button>
          <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            <button type="button" className="px-hbtn" aria-label="Smaller text" disabled={zoom <= 0.8} onClick={() => setZoom(z => Math.max(0.8, +(z - 0.1).toFixed(1)))}>A−</button>
            <span style={{ fontSize: 12, color: PX.sub, minWidth: 34, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
            <button type="button" className="px-hbtn" aria-label="Larger text" disabled={zoom >= 1.6} onClick={() => setZoom(z => Math.min(1.6, +(z + 0.1).toFixed(1)))}>A+</button>
          </span>
          <button type="button" className="px-hbtn" aria-pressed={twoCol} onClick={() => setTwoCol(v => !v)} title="Two columns, like a printed page">{twoCol ? '▮ One column' : '▮▮ Two columns'}</button>
          <button type="button" className="px-hbtn" onClick={() => setFull(v => !v)}>{full ? '✕ Close full screen' : '⛶ Full screen'}</button>
          <button type="button" className="px-hbtn" onClick={() => copy(plainText(shownItems, { showAns }))} title="Copy the shown questions as plain text">⧉ Copy text</button>
          <button type="button" className="px-hbtn" onClick={download} title="Save the shown questions as a .txt file">⬇ .txt</button>
          {note && <span role="status" style={{ fontSize: 12, fontWeight: 700, color: PX.sub }}>{note}</span>}
        </div>)}
      {cards.length > 0 && showAns && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '6px 10px', marginBottom: 8, borderRadius: 10, background: '#f3f8ff', border: '1px solid #c9dcf7', fontSize: 12, color: '#26354f' }}>
          <span style={{ flex: 1, lineHeight: 1.6, wordBreak: 'break-word' }}><b>Answer key:</b> {answerKeyLine(items)}</span>
          <button type="button" className="px-hbtn" onClick={() => copy(answerKeyLine(items))}>⧉ Copy key</button>
        </div>)}
      {stm.total > 0 && <div role="status" aria-label="Statement questions" style={{ padding: '8px 12px', borderRadius: 10, background: stm.problems.length ? '#fff7e6' : '#eef7f1', border: `1px solid ${stm.problems.length ? '#f1d9a8' : '#bfe0cb'}`, fontSize: 12.5, fontWeight: 700, color: stm.problems.length ? '#92400e' : '#0f7a4c', marginBottom: 8 }}>🧩 {stm.total} statement question{stm.total === 1 ? '' : 's'} detected{[['numbered', 'numbered'], ['labelled', 'Statement I/II'], ['assertion', 'Assertion–Reason']].filter(([k]) => stm.byKind[k]).map(([k, l]) => ` · ${stm.byKind[k]} ${l}`).join('')}{stm.problems.length > 0 && <span> — check: {stm.problems.slice(0, 4).map(x => `Q${startNo + x.no - 1} ${x.why}`).join(' · ')}{stm.problems.length > 4 ? ` · and ${stm.problems.length - 4} more` : ''}</span>}</div>}
      {stats.dups > 0 && <div role="status" style={{ padding: '8px 12px', borderRadius: 10, background: '#fff7e6', border: '1px solid #f1d9a8', fontSize: 12.5, fontWeight: 700, color: '#92400e', marginBottom: 8 }}>Same question twice in this file: {items.filter(x => x.dup).slice(0, 8).map(x => `Q${x.n} = Q${x.dup}`).join(', ')}{stats.dups > 8 ? ` and ${stats.dups - 8} more` : ''}</div>}
      {flagged.length > 0 && <div role="status" style={{ padding: '8px 12px', borderRadius: 10, background: '#fff7e6', border: '1px solid #f1d9a8', fontSize: 12.5, fontWeight: 700, color: '#92400e', marginBottom: 8 }}>Check before uploading: {flagged.slice(0, 6).map(x => `Q${x.n} — ${x.why.join(', ')} missing`).join(' · ')}{flagged.length > 6 ? ` · and ${flagged.length - 6} more` : ''}</div>}
      {errors.length > 0 && <div role="alert" style={{ padding: '8px 12px', borderRadius: 10, background: '#fdecea', fontSize: 12.5, fontWeight: 700, color: PX.bad, marginBottom: 8 }}>Not in the preview until fixed: {errors.slice(0, 4).join(' · ')}{errors.length > 4 ? ` · and ${errors.length - 4} more` : ''}</div>}
      {cards.length > 0 && (shownItems.length
        ? <div style={{ maxHeight: full ? 'none' : 520, overflow: full ? 'visible' : 'auto', borderRadius: 8 }}><PaperPreview cards={shownItems.map(x => x.c)} numbers={shownItems.map(x => x.n)} startNo={startNo} title={title} showAns={showAns} showExp={showExp} zoom={zoom} twoCol={twoCol} /></div>
        : <div style={{ padding: 16, color: PX.sub, fontSize: 13, textAlign: 'center' }}>No question matches this filter.</div>)}
    </div>
  )
}

// Paper-style rendering of the cards (same option layout rule as the printed paper).
export function PaperPreview({ cards, startNo, title, showAns, numbers, zoom = 1, showExp = true, twoCol = false, bare = false, quiet = false, book = false, pro = false, note = '' }) {
  // book: the printed-book look — small type, justified text, tight spacing, and a hanging indent (the number sits in its own narrow column, the question and the options line up under the text)
  const NW = book ? 22 : 26, IND = book ? NW + 5 : 26
  const list = cards.filter(c => !isEmptyCard(c))
  let last = ''
  const serif = pro ? "'Source Serif 4','Noto Serif',Georgia,'Times New Roman',serif" : "Arial,Helvetica,sans-serif"
  return (
    <div style={{ background: '#fff', ...(bare ? {} : { border: `1px solid ${PX.line}`, borderRadius: 6, padding: '22px 24px' }), fontFamily: serif, color: '#111', fontSize: book ? (pro ? 11.4 : 11) : 12, fontStyle: 'normal', fontWeight: 400, lineHeight: book ? (pro ? 1.4 : 1.32) : 1.5, ...(book ? { textAlign: 'justify', hyphens: 'auto' } : {}), boxShadow: bare ? 'none' : '0 4px 18px rgba(15,27,46,.12)', zoom: zoom !== 1 ? zoom : undefined }}>
      <style>{`.pq-pic{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:6px 10px!important}.pq-pic>span{display:flex;flex-direction:column-reverse;align-items:center;gap:3px;text-align:center}.pq-pic img.oi{width:100%;height:auto;max-height:90px;object-fit:contain;border:1px solid #333;background:#fff}`}</style>
      {pro
        ? <div role="heading" aria-level={3} style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '6px 0 10px', breakInside: 'avoid' }}>
          <span style={{ flex: 1, height: 0, borderTop: '1px solid #10305f', borderBottom: '1px solid #10305f', paddingTop: 2 }} />
          <span style={{ fontVariant: 'small-caps', fontWeight: 700, letterSpacing: '.16em', color: '#10305f', fontSize: 13, whiteSpace: 'nowrap' }}>{title}</span>
          {note && <span style={{ fontSize: 10, letterSpacing: '.08em', color: '#7a6a3a', fontStyle: 'italic', whiteSpace: 'nowrap' }}>{note}</span>}
          <span style={{ flex: 1, height: 0, borderTop: '1px solid #10305f', borderBottom: '1px solid #10305f', paddingTop: 2 }} />
        </div>
        : <div style={{ border: '1px solid #111', background: '#e4e5e9', textAlign: 'center', fontVariant: 'small-caps', fontWeight: 800, letterSpacing: '.03em', padding: book ? '2px 6px' : '3px 6px', marginBottom: book ? 6 : 10, fontSize: book ? 11 : undefined }}>{title}</div>}
      {list.length === 0 && <div style={{ textAlign: 'center', color: '#8a93a6', fontStyle: 'italic', padding: '24px 0' }}>Start typing a question — it appears here exactly as it will print.</div>}
      <div style={twoCol ? { columnCount: 2, columnGap: book ? 22 : 28, columnFill: 'balance', columnRule: pro ? '1px solid #cdb67a' : '1px solid #d9dee8' } : undefined}>
      {list.map((c, i) => {
        const no = numbers ? numbers[i] : startNo + i
        const p = c.passage.trim(); const showP = p && p !== last; last = p
        const opts = ['a', 'b', 'c', 'd'].map(k => ({ k, text: c[k].trim() }))
        const len = Math.max(...opts.map(o => mathPlain(o.text).length))
        const hasPic = opts.some(o => /\[\[img:/.test(o.text))
        const cls = hasPic ? 'pic' : book ? (len <= 9 ? 'four' : len <= 22 ? 'two' : 'one') : (len <= 11 ? 'four' : len <= 27 ? 'two' : 'one')
        const ok = questionOf(c) && opts.every(o => o.text) && c.ans
        return (
          <div key={c.id} id={'pq-' + no} style={{ marginBottom: book ? 7 : 12, breakInside: 'avoid', scrollMarginTop: 8 }}>
            {(showP || (c.type === 'passage' && c.image && !p)) && <><div style={{ fontStyle: 'italic', fontWeight: 700 }}>Read the following passage and answer the questions:</div>{p && <div style={{ textAlign: 'justify', margin: book ? '1px 0 3px' : '2px 0 6px', textIndent: book ? 12 : 18 }} dangerouslySetInnerHTML={{ __html: mathToHtml(p) }} />}</>}
            <div style={{ display: 'flex', gap: book ? 5 : 8 }}><b style={{ minWidth: NW, width: book ? NW : undefined, flex: 'none', textAlign: book ? 'right' : undefined, ...(pro ? { color: '#10305f', fontVariantNumeric: 'tabular-nums' } : {}) }}>{no}.</b>{c.question.trim() ? <span dangerouslySetInnerHTML={{ __html: mathToHtml(splitStatementLines(c.question.trim())) }} /> : <i style={{ color: '#b45309' }}>(question missing)</i>}</div>
            {c.type !== 'normal' && (c.image ? <div style={{ textAlign: 'center', margin: '3px 0' }}><img src={c.image} alt={c.type === 'passage' ? 'Passage' : 'Figure'} style={{ maxWidth: '100%', maxHeight: book ? 130 : 190 }} /></div> : <div style={{ margin: '3px 0 0 26px', fontSize: 11.5, color: '#b45309', fontFamily: 'system-ui,sans-serif' }}>⚠ {c.type === 'venn' ? 'Venn diagram not added yet' : c.type === 'nonverbal' ? (allOptionPictures(c) ? '' : 'Figure not added yet') : c.type === 'figure' ? 'Figure picture not added yet' : ''}</div>)}
            <div className={cls === 'pic' ? 'pq-pic' : undefined} style={{ margin: book ? `2px 0 0 ${IND}px` : '3px 0 0 26px', display: cls === 'two' ? 'grid' : 'flex', gridTemplateColumns: '1fr 1fr', flexDirection: cls === 'one' ? 'column' : undefined, gap: cls === 'four' ? (book ? 10 : 14) : (book ? '1px 10px' : '2px 14px'), flexWrap: 'wrap', textAlign: 'left' }}>
              {opts.map(o => {
                const right = showAns && c.ans === o.k.toUpperCase()
                return <span key={o.k} style={pro ? { fontWeight: right ? 700 : 400, color: right ? '#0f6b3f' : undefined, textDecoration: right ? 'underline' : undefined, textDecorationColor: '#0f6b3f', textUnderlineOffset: 2 } : { fontWeight: right ? 800 : 400, color: right ? '#15803d' : undefined, background: right ? '#dcfce7' : undefined, borderRadius: 4, padding: right ? '0 4px' : 0 }}>{pro ? <b style={{ color: right ? '#0f6b3f' : '#10305f', fontWeight: 700 }}>({o.k})</b> : `(${o.k})`} {o.text ? <span dangerouslySetInnerHTML={{ __html: mathToHtml(o.text) }} /> : <i style={{ color: '#b45309' }}>(missing)</i>}{right ? ' ✓' : ''}</span>
              })}
            </div>
            {showAns && showExp && (c.exp.trim() || c.topic.trim() || c.level) && <div style={{ margin: book ? `2px 0 0 ${IND}px` : '4px 0 0 26px', fontSize: book ? 10.5 : 12, lineHeight: book ? 1.3 : undefined, fontFamily: pro ? serif : 'system-ui,sans-serif', fontStyle: pro ? 'italic' : undefined, color: '#5d6b82', ...(pro ? { borderLeft: '2px solid #cdb67a', paddingLeft: 7, marginTop: 3 } : {}) }}>{[c.level, c.topic.trim()].filter(Boolean).join(' · ')}{c.exp.trim() ? <span> — <span dangerouslySetInnerHTML={{ __html: mathToHtml(c.exp.trim()) }} /></span> : null}</div>}
            {!ok && !quiet && <div style={{ margin: '3px 0 0 26px', fontSize: 11.5, color: '#b45309', fontFamily: 'system-ui,sans-serif' }}>⚠ Incomplete — won't upload until fixed</div>}
          </div>
        )
      })}
      </div>
    </div>
  )
}

export const ADDER_CSS = ''
export default function MultiQuestionAdder({ start = null, onStarted, cards, setCards, remaining, startNo = 1, title = 'Section', existing = [], draftKey, isMobile, chapters = [], noExplanation = false, needAnswer = true, atLeast = false, who, where }) {
  const refs = useRef({})
  const [view, setView] = useState(isMobile ? 'edit' : 'split')   // edit | split | preview
  const [showAns, setShowAns] = useState(true)
  const [restored, setRestored] = useState(false)
  const [bulk, setBulk] = useState({ level: '', topic: '' })
  const loaded = useRef(false)
  // ── undo / redo for the whole set of cards, and find & replace across them ──
  const hist = useRef({ stack: [cards], i: 0, skip: false, timer: null })
  const [, bump] = useState(0)
  useEffect(() => {
    const h = hist.current
    if (h.skip) { h.skip = false; return }
    if (h.stack[h.i] === cards) return
    clearTimeout(h.timer)
    h.timer = setTimeout(() => { if (h.stack[h.i] !== cards) { h.stack = [...h.stack.slice(0, h.i + 1), cards].slice(-60); h.i = h.stack.length - 1; bump(n => n + 1) } }, 500)
    return () => clearTimeout(h.timer)
  }, [cards])
  const flushHist = () => { const h = hist.current; clearTimeout(h.timer); if (h.stack[h.i] !== cards) { h.stack = [...h.stack.slice(0, h.i + 1), cards].slice(-60); h.i = h.stack.length - 1 } }
  const canUndo = hist.current.i > 0 || hist.current.stack[hist.current.i] !== cards, canRedo = hist.current.i < hist.current.stack.length - 1
  const undoAll = () => { flushHist(); const h = hist.current; if (h.i > 0) { h.i--; h.skip = true; setCards(h.stack[h.i]); bump(n => n + 1) } }
  const redoAll = () => { const h = hist.current; if (h.i < h.stack.length - 1) { h.i++; h.skip = true; setCards(h.stack[h.i]); bump(n => n + 1) } }
  const [fr, setFr] = useState({ open: false, find: '', repl: '', cs: false })
  const TEXT_FIELDS = ['question', 'a', 'b', 'c', 'd', 'exp', 'topic', 'passage']
  const reFor = f => new RegExp(f.find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), f.cs ? 'g' : 'gi')
  const frHits = useMemo(() => {
    if (!fr.open || !fr.find) return []
    const re = reFor(fr)
    return cards.map((c, i) => ({ id: c.id, i, n: TEXT_FIELDS.reduce((t, k) => t + ((withoutPicture(c[k] || '').match(re) || []).length), 0) })).filter(x => x.n)
  }, [fr, cards]) // eslint-disable-line react-hooks/exhaustive-deps
  const frTotal = frHits.reduce((t, x) => t + x.n, 0)
  const replaceEverywhere = () => {
    if (!frTotal) return
    const re = reFor(fr)
    setCards(cs => cs.map(c => { const o = { ...c }; TEXT_FIELDS.forEach(k => { const t = c[k] || ''; if (!t) return; const pic = pictureOf(t); const txt = withoutPicture(t); if (re.test(txt)) { re.lastIndex = 0; o[k] = withPicture(txt.replace(re, () => fr.repl), pic) } re.lastIndex = 0 }); return o }))
  }
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkText, setBulkText] = useState('')
  const bulkClean = useMemo(() => applyAnswerKey(bulkText), [bulkText])
  const bulk2 = useMemo(() => parseQuestions(bulkClean, { needAnswer }), [bulkClean, needAnswer])
  const bulkDet = useMemo(() => detectQuestions(bulkClean), [bulkClean])   // does the pasted / loaded text hold questions at all?
  const loadBulkFile = e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const r = new FileReader(); r.onload = () => setBulkText(/\.csv$/i.test(f.name) ? csvToQuestionText(String(r.result || '')) : String(r.result || '')); r.readAsText(f) }
  const addBulk = () => {
    if (!bulk2.questions.length) return
    const made = bulk2.questions.map(q => ({ ...blankCard(), question: q.question, a: q.option_a, b: q.option_b, c: q.option_c, d: q.option_d, ans: q.answer, exp: q.explanation || '', topic: q.topic || '', level: q.difficulty || '', type: q.passage ? 'passage' : 'normal', passage: q.passage || '' }))
    setCards(cs => [...(cs.every(isEmptyCard) ? [] : cs), ...made])
    setBulkText(''); setBulkOpen(false)
  }
  // Paste a whole question (with its options) into the question box → it fills the card. Several questions → bulk paste.
  const onQuestionPaste = (e, id) => {
    const mt = mathPasteText(e), text = mt ?? (e.clipboardData?.getData('text') || '')
    if (!/\n/.test(text)) { if (mt != null) { e.preventDefault(); upd(id, { question: spliceAt(e.target, mt) }) } return }
    if (countQuestionStarts(text) >= 2) { e.preventDefault(); setBulkText(text); setBulkOpen(true); return }
    const f = splitPastedQuestion(text)
    if (f) { e.preventDefault(); upd(id, f) } else if (mt != null) { e.preventDefault(); upd(id, { question: spliceAt(e.target, mt) }) }
  }
  const onCardPaste = (e, c) => {
    if (e.defaultPrevented) return
    const mt = mathPasteText(e)
    if (mt != null) {                                // Word equations into an option / explanation box keep their fractions
      const lab = e.target?.getAttribute?.('aria-label') || '', m = /^Option ([A-D])$/.exec(lab), key = m ? m[1].toLowerCase() : lab === 'Explanation' ? 'exp' : lab === 'Topic' ? 'topic' : ''
      if (key) { e.preventDefault(); upd(c.id, { [key]: spliceAt(e.target, key === 'exp' ? mt : mt.replace(/\n+/g, ' ')) }); return }
      if (lab === 'Passage') { e.preventDefault(); const v = spliceAt(e.target, mt); setCards(cs => setPassage(cs, c.id, v)); return }
    }
    const file = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type))
    if (!file) return
    e.preventDefault(); setImgErr('')
    const m = /^Option ([A-D])$/.exec(e.target?.getAttribute?.('aria-label') || '')   // pasted while in an option box → that option's picture
    if (m) return pickOptionImage(c.id, m[1].toLowerCase(), file)
    upd(c.id, { type: c.type === 'normal' ? 'figure' : c.type }); pickImage(c.id, file)
  }
  const onCardDrop = (e, c) => {
    const file = [...(e.dataTransfer?.files || [])].find(x => /^image\//.test(x.type))
    if (file) { e.preventDefault(); setImgErr(''); upd(c.id, { type: c.type === 'normal' ? 'figure' : c.type }); pickImage(c.id, file) }
  }
  const onCardKey = (e, c) => {
    if (e.altKey && /^[a-d]$/i.test(e.key)) { e.preventDefault(); upd(c.id, { ans: e.key.toUpperCase() }) }   // Alt+A…D marks the answer
    else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); addAfter(c.id, 1, c) }      // Ctrl+Enter: next question
  }
  const pickOptionImage = async (id, k, file) => {
    try { const u = await figFromFile(file, OPTION_PIC); setCards(cs => cs.map(c => (c.id === id ? { ...c, [k]: withPicture(c[k], u) } : c))) } catch (er) { setImgErr(er.message) }
  }
  const pickImage = async (id, file) => { try { upd(id, { image: await figFromFile(file, FIGURE_PIC) }) } catch (er) { setImgErr(er.message) } }
  const [imgErr, setImgErr] = useState('')

  // Each section has its own draft: load it when this section opens, autosave as you type.
  useEffect(() => {
    loaded.current = false
    const d = draftKey ? readDraft(draftKey) : null
    setCards(d || [blankCard()]); setRestored(!!d)
    const t = setTimeout(() => { loaded.current = true }, 0)
    return () => clearTimeout(t)
  }, [draftKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!draftKey || !loaded.current) return
    const t = setTimeout(() => writeDraft(draftKey, cards), 400)
    return () => clearTimeout(t)
  }, [cards, draftKey])

  const upd = (id, patch) => setCards(cs => cs.map(c => (c.id === id ? { ...c, ...patch } : c)))
  // The type picked in "What do you want to upload?". Declared after the draft loader, so it adds to a restored draft.
  const [builder, setBuilder] = useState(false)   // the Reasoning builder window
  useEffect(() => {
    if (!start || start.type === 'reasoning') return
    setCards(cs => startCards(cs, start.type, blankCard, start.type === 'statement' ? STATEMENT_CARD : null))
    onStarted?.()
  }, [start]) // eslint-disable-line react-hooks/exhaustive-deps
  // ✨ Smart solution: works out fraction / decimal questions and writes the steps into the explanation.
  const [solNote, setSolNote] = useState({}), [solAll, setSolAll] = useState('')
  const looksMaths = c => /\\frac|\d\s*[/÷×+\-*]\s*\d|\d\.\d|[½¼¾⅓⅔]|reciprocal|fraction|decimal/i.test(`${c.question} ${c.a} ${c.b} ${c.c} ${c.d}`)
  const smartSolve = c => {
    let sol; try { sol = solveFractionQuestion(c.question, [c.a, c.b, c.c, c.d]) } catch { sol = null }
    if (!sol) { setSolNote(n => ({ ...n, [c.id]: { bad: true, t: 'Could not work this one out automatically. It solves fraction & decimal questions: + − × ÷, mixed numbers, decimal ↔ fraction, order, greatest / smallest, reciprocal, lowest terms, proper / improper, find x.' } })); return false }
    const warn = answerNote(sol, c.ans)
    upd(c.id, { exp: sol.explanation, ...(noExplanation ? {} : { showMore: true }), ...(!c.ans && sol.answer ? { ans: sol.answer } : {}) })
    setSolNote(n => ({ ...n, [c.id]: { bad: !!warn || !sol.answer, t: warn || (sol.answer ? `✅ Worked out: (${sol.answer})${c.ans ? ' — matches your answer' : ' — answer marked'}. Steps added to the explanation.` : '⚠ None of the options matches the worked answer — check the options. Steps added to the explanation.') } }))
    return true
  }
  const smartSolveAll = () => {
    const todo = cards.filter(c => !isEmptyCard(c) && !String(c.exp || '').trim() && looksMaths(c))
    let ok = 0, clash = 0
    todo.forEach(c => { let sol; try { sol = solveFractionQuestion(c.question, [c.a, c.b, c.c, c.d]) } catch { sol = null } if (!sol) return; ok++; if (answerNote(sol, c.ans)) clash++; smartSolve(c) })
    setSolAll(todo.length ? `✨ ${ok} of ${todo.length} question${todo.length === 1 ? '' : 's'} worked out${clash ? ` · ⚠ ${clash} marked answer${clash === 1 ? '' : 's'} differ — see the cards` : ''}${ok < todo.length ? ` · ${todo.length - ok} could not be worked out automatically` : ''}.` : 'No maths questions without an explanation to work out.')
  }
  const closeBuilder = () => { setBuilder(false); if (start?.type === 'reasoning') onStarted?.() }
  const addMade = made => { setCards(cs => [...cs.filter(c => !untouched(c)), ...made]); closeBuilder() }
  const addAfter = (id, n = 1, copyFrom) => setCards(cs => {
    const i = id ? cs.findIndex(c => c.id === id) : cs.length - 1
    const fresh = Array.from({ length: n }, () => ({ ...blankCard(), ...(copyFrom ? { topic: copyFrom.topic, level: copyFrom.level, type: copyFrom.type === 'passage' ? 'passage' : 'normal', passage: copyFrom.type === 'passage' ? copyFrom.passage : '', group: copyFrom.type === 'passage' ? copyFrom.group : undefined, showMore: copyFrom.showMore } : {}) }))
    const next = [...cs.slice(0, i + 1), ...fresh, ...cs.slice(i + 1)]
    setTimeout(() => refs.current[fresh[0].id]?.focus(), 30)
    return next
  })
  const activeField = useRef(null)   // { id, field, el } — the box the maths toolbar types into
  const track = (id, field) => e => { activeField.current = { id, field, el: e.currentTarget } }
  const insertMath = (text, caret) => {
    const a = activeField.current
    if (!a || !a.el || !document.contains(a.el)) { setImgErr('Click inside a question, option or explanation box first, then tap a symbol.'); return }
    setImgErr('')
    const el = a.el, start = el.selectionStart ?? el.value.length, end = el.selectionEnd ?? start
    const next = el.value.slice(0, start) + text + el.value.slice(end)
    upd(a.id, { [a.field]: next })
    setTimeout(() => { try { el.focus(); el.setSelectionRange(start + caret, start + caret) } catch { /* element replaced */ } }, 20)
  }
  const [eqOpen, setEqOpen] = useState(null)   // { text } — the Equation editor, opened with whatever is selected in the active box
  const openEquation = () => {
    const a = activeField.current
    if (!a || !a.el || !document.contains(a.el)) { setImgErr('Click inside a question, option or explanation box first, then open the equation editor.'); return }
    setImgErr(''); const s = a.el.selectionStart ?? 0, e = a.el.selectionEnd ?? s
    setEqOpen({ text: s !== e ? a.el.value.slice(s, e) : '' })
  }
  const [scan, setScan] = useState(null)   // { id, k? } — scanning a figure (k = option letter for an option picture)
  const onScanned = url => {
    const t = scan; setScan(null); if (!t) return
    if (t.k) setCards(cs => cs.map(c => (c.id === t.id ? { ...c, [t.k]: withPicture(c[t.k], url) } : c)))
    else setCards(cs => cs.map(c => (c.id === t.id ? { ...c, image: url, type: c.type === 'normal' ? 'figure' : c.type } : c)))
  }
  const [strip, setStrip] = useState(null)   // { id, file } — a model-style strip picture being split into question + 4 options
  const onStripped = r => {
    const t = strip; setStrip(null); if (!t) return
    setCards(cs => cs.map(c => (c.id === t.id ? { ...c, type: 'nonverbal', image: r.image, a: withPicture('', r.options[0]), b: withPicture('', r.options[1]), c: withPicture('', r.options[2]), d: withPicture('', r.options[3]) } : c)))
  }
  // Many strip pictures at once → one figure question per picture, in file-name order (1.png, 2.png, … 10.png).
  const [bulkMsg, setBulkMsg] = useState('')
  const addStrips = async files => {
    const list = [...files].sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }))
    setBulkMsg(`Reading ${list.length} picture${list.length === 1 ? '' : 's'}…`)
    const made = []; let guessed = 0
    for (const f of list) {
      try { const r = await splitFileAuto(f); if (!r.checked) guessed++; made.push({ ...blankCard(), type: 'nonverbal', topic: chapters.length === 1 ? chapters[0] : '', image: r.image, a: withPicture('', r.options[0]), b: withPicture('', r.options[1]), c: withPicture('', r.options[2]), d: withPicture('', r.options[3]) }) } catch (er) { setBulkMsg(`${f.name}: ${er.message}`); return }
    }
    setCards(cs => [...cs.filter(c => !isEmptyCard(c)), ...made])
    setBulkMsg(`${made.length} figure question${made.length === 1 ? '' : 's'} added. Type each question, tap its correct letter${guessed ? ` · ${guessed} picture${guessed === 1 ? '' : 's'} could not be split exactly — open ✂ Strip on those to adjust` : ''}.`)
  }
  // A whole PAGE of figure questions (rows of: number, four option figures, captions) → one non-verbal question per row, options already in place.
  const addPages = async rawFiles => {
    const files = await withPdfPages(rawFiles); if (!files.length) return
    const list = files[0] && /-p\d{3}\.jpg$/.test(files[0].name) ? files : [...files].sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }))
    const stem = window.prompt('Question text for these figure questions (you can change each one later):', 'Choose the figure that is different from the others.')
    if (stem === null) return
    setBulkMsg(`Reading ${list.length} page${list.length === 1 ? '' : 's'}…`)
    const made = []; let guessed = 0
    for (const f of list) {
      try { const rows = await splitPageAuto(f); rows.forEach(r => { if (!r.checked) guessed++; if (r.issues?.length) problems.push(`#${made.length + 1} (${f.name.replace(/\.[^.]+$/, '')}): ${r.issues.join(', ')}`); made.push({ ...blankCard(), type: 'nonverbal', question: stem, topic: chapters.length === 1 ? chapters[0] : '', a: withPicture('', r.options[0]), b: withPicture('', r.options[1]), c: withPicture('', r.options[2]), d: withPicture('', r.options[3]) }) }) }
      catch (er) { setImgErr(f.name + ': ' + er.message) }
    }
    if (!made.length) return setBulkMsg('No rows of figures were found on that picture. Use ✂ Add figure strips for a picture with ONE question.')
    setCards(cs => [...cs.filter(c => !isEmptyCard(c)), ...made])
    setBulkMsg(`${made.length} figure question${made.length === 1 ? '' : 's'} found on ${list.length} page${list.length === 1 ? '' : 's'}. Tap each correct letter${guessed ? ` · ${guessed} row${guessed === 1 ? '' : 's'} could not be split exactly — check those options` : ''}.`)
  }
  // A SERIES PAGE (Navodaya style): question figures on the left, answer figures A-D on the right → one question per row, then the answer key in one go.
  const [keyIds, setKeyIds] = useState([]), [keyText, setKeyText] = useState('')
  // A PDF (e.g. a CamScanner scan) is opened page by page first; pictures go straight in.
  const withPdfPages = async files => {
    if (![...files].some(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf')) return [...files]
    try { return await expandPdfs([...files], (n, t) => setBulkMsg(`Opening the PDF… page ${n} of ${t}`)) }
    catch (er) { setImgErr('Could not open the PDF: ' + (er?.message || er)); return [] }
  }
  const addSeriesPages = async rawFiles => {
    const files = await withPdfPages(rawFiles); if (!files.length) return
    const list = files[0] && /-p\d{3}\.jpg$/.test(files[0].name) ? files : [...files].sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }))
    const stem = window.prompt('Question text for these series questions (you can change each one later):', 'Choose the figure that completes the series.')
    if (stem === null) return
    setBulkMsg(`Reading ${list.length} page${list.length === 1 ? '' : 's'}…`)
    const made = [], problems = []; let guessed = 0, carry = null
    for (const f of list) {
      try { const rows = await splitSeriesPageAuto(f, carry); carry = rows.carry || null; rows.forEach(r => { if (!r.checked) guessed++; if (r.issues?.length) problems.push(`#${made.length + 1} (${f.name.replace(/\.[^.]+$/, '')}): ${r.issues.join(', ')}`); made.push({ ...blankCard(), type: 'nonverbal', question: stem, topic: chapters.length === 1 ? chapters[0] : '', image: r.image, a: withPicture('', r.options[0]), b: withPicture('', r.options[1]), c: withPicture('', r.options[2]), d: withPicture('', r.options[3]) }) }) }
      catch (er) { setImgErr(f.name + ': ' + er.message) }
    }
    if (!made.length) return setBulkMsg('No rows were found. Use a straight, well-lit picture of ONE page: question figures on the left, answer figures on the right.')
    setCards(cs => [...cs.filter(c => !isEmptyCard(c)), ...made]); setKeyIds(made.map(c => c.id)); setKeyText('')
    setBulkMsg(`${made.length} series question${made.length === 1 ? '' : 's'} found on ${list.length} page${list.length === 1 ? '' : 's'}. Type the answer key below (or tap each correct letter)${guessed ? ` · ${guessed} row${guessed === 1 ? '' : 's'} could not be cut exactly — check those pictures` : ''}.${problems.length ? ` ⚠ Smart check — ${problems.slice(0, 6).join(' · ')}${problems.length > 6 ? ` · and ${problems.length - 6} more` : ''}. Fix those cards with the 🖼 / 📷 icons.` : ' ✓ Smart check: every question has its figure and all four options.'}`)
  }
  // VENN DIAGRAM pages (a PDF or pictures): each question's text and its box of four diagrams (a)–(d) are found by themselves →
  // one Venn question per box, the question text as a picture and the four diagrams as the options, then the answer key in one go.
  const addVennPages = async rawFiles => {
    const files = await withPdfPages(rawFiles); if (!files.length) return
    const list = files[0] && /-p\d{3}\.jpg$/.test(files[0].name) ? files : [...files].sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }))
    const stem = window.prompt('Question line for these Venn questions (the question itself is kept as a picture; you can change each one later):', 'Choose the Venn diagram that best represents the relationship.')
    if (stem === null) return
    const line = stem.trim() || 'Choose the Venn diagram that best represents the relationship.'
    const made = []; let carry = null
    for (let i = 0; i < list.length; i++) {
      setBulkMsg(`Finding Venn diagrams… page ${i + 1} of ${list.length}`)
      try {
        const r = await splitVennPageAuto(list[i], carry); carry = r.carry
        r.rows.forEach(x => made.push({ ...blankCard(), type: 'venn', question: line, topic: chapters.length === 1 ? chapters[0] : 'Venn Diagram', image: x.image, a: withPicture('', x.options[0]), b: withPicture('', x.options[1]), c: withPicture('', x.options[2]), d: withPicture('', x.options[3]) }))
      } catch (er) { setImgErr(list[i].name + ': ' + er.message) }
    }
    // A last question with no box of diagrams (e.g. one figure and answers (a) 4 (b) 3 …) comes in as a figure question to finish by hand.
    let open = 0
    if (carry) { open = 1; made.push({ ...blankCard(), type: 'figure', question: 'Answer the question in the figure.', topic: chapters.length === 1 ? chapters[0] : 'Venn Diagram', image: carry }) }
    if (!made.length) return setBulkMsg('No Venn diagram boxes were found. The four diagrams need to sit in a ruled box marked (a)–(d). Add them one by one with each option\'s 🖼 instead.')
    setCards(cs => [...cs.filter(c => !isEmptyCard(c)), ...made]); setKeyIds(made.map(c => c.id)); setKeyText('')
    setBulkMsg(`${made.length} Venn question${made.length === 1 ? '' : 's'} found on ${list.length} page${list.length === 1 ? '' : 's'}. Check each one, then type the answer key below (or tap each correct letter)${open ? ' · the last one has no diagram box: type its four options' : ''}.`)
  }
  const parseKey = (t, n) => {
    const up = String(t).toUpperCase(), pairs = [...up.matchAll(/(\d+)\s*[-:.)=]?\s*([A-D])/g)]
    if (pairs.length) { const m = new Map(pairs.map(p => [Number(p[1]), p[2]])); return Array.from({ length: n }, (_, i) => m.get(i + 1) || '') }
    const letters = up.replace(/[^A-D]/g, '').split(''); return Array.from({ length: n }, (_, i) => letters[i] || '')
  }
  const applyKey = () => {
    const keys = parseKey(keyText, keyIds.length), got = keys.filter(Boolean).length
    if (!got) return setBulkMsg('Type the answers like  1B 2C 3A 4D …  or just  BCAD…')
    setCards(cs => cs.map(c => { const i = keyIds.indexOf(c.id); return i >= 0 && keys[i] ? { ...c, ans: keys[i] } : c }))
    setBulkMsg(`✅ ${got} of ${keyIds.length} answers set${got < keyIds.length ? ' — the rest still need a letter' : ''}.`); if (got === keyIds.length) setKeyIds([])
  }
  const [chartFor, setChartFor] = useState(null)   // { id, spec } — drawing a bar / line / pie chart for a Maths figure question
  const onCharted = r => {
    const t = chartFor; setChartFor(null); if (!t) return
    setCards(cs => cs.map(c => (c.id === t.id ? { ...c, image: r.image, chart: r.spec, type: c.type === 'normal' ? 'figure' : c.type } : c)))
  }
  const [vennFor, setVennFor] = useState(null)
  const [vennDraft, setVennDraft] = useState({ sets: 2, labels: ['', '', ''], v: {}, universe: true })
  const [presetFor, setPresetFor] = useState(null)   // { id, k } — picking a relationship diagram for an option
  const pickPreset = async presetId => {
    const t = presetFor; setPresetFor(null); if (!t) return
    try { const u = await svgToJpeg(vennPresetSvg(presetId), 200, 120, { scale: 1.2, quality: 0.8 }); setCards(cs => cs.map(c => (c.id === t.id ? { ...c, [t.k]: withPicture(c[t.k], u) } : c))) } catch (er) { setImgErr(er.message) }
  }
  const [undo, setUndo] = useState(null)   // { card, index } of the last removed question
  const undoTimer = useRef(null)
  const remove = id => {
    const i = cards.findIndex(c => c.id === id)
    if (i >= 0 && !isEmptyCard(cards[i])) { setUndo({ card: cards[i], index: i }); clearTimeout(undoTimer.current); undoTimer.current = setTimeout(() => setUndo(null), 8000) }
    setCards(cs => (cs.length > 1 ? cs.filter(c => c.id !== id) : [blankCard()]))
  }
  const doUndo = () => { if (!undo) return; setCards(cs => { const base = cs.length === 1 && isEmptyCard(cs[0]) ? [] : cs; const n = [...base]; n.splice(Math.min(undo.index, n.length), 0, undo.card); return n }); setUndo(null) }
  const dup = c => setCards(cs => { const i = cs.findIndex(x => x.id === c.id); return [...cs.slice(0, i + 1), { ...c, id: blankCard().id }, ...cs.slice(i + 1)] })
  const move = (id, d) => setCards(cs => { const i = cs.findIndex(c => c.id === id), j = i + d; if (j < 0 || j >= cs.length) return cs; const n = [...cs]; [n[i], n[j]] = [n[j], n[i]]; return n })
  const filled = cards.filter(c => !isEmptyCard(c))
  const ready = filled.filter(c => missingOf(c, needAnswer).length === 0).length
  const existingSet = useMemo(() => new Set(existing.map(norm)), [existing])
  const seenAt = useMemo(() => { const m = {}; const out = {}; filled.forEach((c, i) => { if (!norm(c.question)) return; const k = dupKey({ question: c.question, option_a: c.a, option_b: c.b, option_c: c.c, option_d: c.d, image_data: c.image }); if (m[k] != null) out[c.id] = `Same as question ${startNo + m[k]} above`; else m[k] = i; if (existingSet.has(k)) out[c.id] = 'Already in this section' }); return out }, [cards, existingSet, startNo]) // eslint-disable-line react-hooks/exhaustive-deps
  const dupCount = Object.keys(seenAt).length
  const numOf = id => { const i = filled.findIndex(c => c.id === id); return i < 0 ? null : startNo + i }
  const applyBulk = () => setCards(cs => cs.map(c => (isEmptyCard(c) ? c : { ...c, ...(bulk.level ? { level: bulk.level } : {}), ...(bulk.topic.trim() ? { topic: bulk.topic.trim() } : {}) })))
  const showEdit = view !== 'preview', showPrev = view !== 'edit'
  const seg = on => ({ padding: '7px 12px', borderRadius: 9, border: 'none', background: on ? '#fff' : 'transparent', boxShadow: on ? '0 1px 4px rgba(15,27,46,.15)' : 'none', color: on ? PX.ink : PX.sub, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' })
  const gbtn = { padding: '7px 12px', fontSize: 12.5 }

  return (
    <div>
      {restored && (
        <div role="status" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '8px 12px', marginBottom: 10, borderRadius: 12, background: '#eef6ff', border: '1px solid #c9ddf5', fontSize: 13, color: '#1e3a6e' }}>
          <span style={{ flex: 1 }}>📝 Your unsent draft for this section was restored.</span>
          <button type="button" className="px-btn ghost" style={gbtn} onClick={() => { setCards([blankCard()]); setRestored(false) }}>Discard draft</button>
          <button type="button" onClick={() => setRestored(false)} aria-label="Dismiss" style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 16 }}>×</button>
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ flex: '1 1 200px', fontSize: 13, color: PX.sub }}>
          <b style={{ color: PX.ink }}>{ready} ready</b>{filled.length > ready ? <span style={{ color: '#b45309' }}> · {filled.length - ready} incomplete</span> : null}{dupCount ? <span style={{ color: PX.bad }}> · {dupCount} duplicate</span> : null}
          {typeof remaining === 'number' && <span> · {remaining > 0 ? `${remaining} more needed` : atLeast ? 'minimum reached — add more only if they are quality questions' : 'section is full'}</span>}
          {draftKey && <span style={{ color: PX.faint }}> · draft auto-saved</span>}
        </div>
        <div role="tablist" aria-label="View" style={{ display: 'inline-flex', padding: 3, background: '#f4f1e8', borderRadius: 12, gap: 2 }}>
          <button type="button" role="tab" aria-selected={view === 'edit'} style={seg(view === 'edit')} onClick={() => setView('edit')}>✏️ Edit</button>
          {!isMobile && <button type="button" role="tab" aria-selected={view === 'split'} style={seg(view === 'split')} onClick={() => setView('split')}>◫ Side by side</button>}
          <button type="button" role="tab" aria-selected={view === 'preview'} style={seg(view === 'preview')} onClick={() => setView('preview')}>👁 Preview</button>
        </div>
      </div>
      {showEdit && (
        <div style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="px-btn ghost" style={gbtn} disabled={!canUndo} onClick={undoAll} title="Undo the last change to the cards">↶ Undo</button>
            <button type="button" className="px-btn ghost" style={gbtn} disabled={!canRedo} onClick={redoAll} title="Redo">↷ Redo</button>
            <button type="button" className="px-btn ghost" style={{ ...gbtn, background: fr.open ? PX.goldBg : undefined }} aria-pressed={fr.open} onClick={() => setFr(f => ({ ...f, open: !f.open }))}>🔎 Find &amp; replace</button>
          </div>
          {fr.open && (
            <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 12, background: '#fffaf0', border: '1px solid #ead9a8', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <input style={{ ...field, width: 150, padding: '6px 10px', fontSize: isMobile ? 16 : 13 }} aria-label="Find" placeholder="Find…" value={fr.find} onChange={e => setFr(f => ({ ...f, find: e.target.value }))} autoFocus />
              <input style={{ ...field, width: 150, padding: '6px 10px', fontSize: isMobile ? 16 : 13 }} aria-label="Replace with" placeholder="Replace with…" value={fr.repl} onChange={e => setFr(f => ({ ...f, repl: e.target.value }))} />
              <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 12 }}><input type="checkbox" checked={fr.cs} onChange={e => setFr(f => ({ ...f, cs: e.target.checked }))} />Aa</label>
              <button type="button" className="px-btn gold" style={gbtn} disabled={!frTotal} onClick={replaceEverywhere}>Replace all ({frTotal})</button>
              <span style={{ fontSize: 12, color: PX.sub }}>{fr.find ? (frTotal ? `in question${frHits.length === 1 ? '' : 's'}: ` : 'No matches') : 'Searches questions, options, explanations and topics'}</span>
              {frHits.map(h => <button key={h.id} type="button" onClick={() => document.getElementById('qc-' + h.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })} style={{ padding: '2px 9px', borderRadius: 99, border: `1px solid ${PX.line}`, background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>#{h.i + 1} ×{h.n}</button>)}
            </div>
          )}
        </div>
      )}
      {showEdit && (
        <div style={{ marginBottom: 10 }}>
          <button type="button" className="px-btn ghost" style={{ ...gbtn, width: '100%', borderStyle: 'dashed' }} aria-expanded={bulkOpen} onClick={() => setBulkOpen(v => !v)}>{bulkOpen ? '▾' : '▸'} 📋 Bulk paste — add many questions at once</button>
          {bulkOpen && (
            <div style={{ marginTop: 8, padding: 12, borderRadius: 14, background: '#faf8f3', border: `1px solid ${PX.line}` }}>
              <div style={{ fontSize: 12.5, color: PX.sub, marginBottom: 6 }}>Paste from Word, Excel or a text file. Each question: the question, options A–D, <b>Ans: B</b> (optional <b>Exp:</b>, <b>Topic:</b>, <b>Level:</b>). Have the answers at the end instead? Add a line like <b>Answer key: 1-B 2-C 3-A</b>. For a reading passage put a <b>Passage: …</b> line before its questions. They become cards you can check, then add pictures to the figure and passage questions.</div>
              <pre style={{ background: '#fff', border: `1px solid ${PX.line}`, padding: 8, borderRadius: 8, fontSize: 12, margin: '0 0 8px', whiteSpace: 'pre-wrap' }}>{'Q1. What is 3/4 + 1/4?\nA) 1/2\nB) 1\nC) 3/4\nD) 2\nAns: B'}</pre>
              <textarea rows={8} style={{ ...field, fontFamily: 'monospace', fontSize: isMobile ? 16 : 12, resize: 'vertical' }} placeholder="Paste questions here…" aria-label="Bulk paste questions" value={bulkText} onChange={e => setBulkText(e.target.value)} onPaste={e => { const mt = mathPasteText(e); if (mt != null) { e.preventDefault(); setBulkText(spliceAt(e.target, mt)) } }} />
              <BmeiDetectBar text={bulkText} onConvert={setBulkText} />
              {bulkDet.kind !== 'empty' && <div role="status" aria-label="Question detection" style={{ marginTop: 6, fontSize: 12.5, color: bulkDet.questions ? '#0f7a4c' : '#92400e' }}><b>🔎 Detected:</b> {bulkDet.text}</div>}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                <label className="px-btn ghost" style={{ ...gbtn, cursor: 'pointer' }}>📂 Load .txt / .csv<input type="file" accept=".txt,.csv,text/plain,text/csv" aria-label="Load questions from a file" style={{ display: 'none' }} onChange={loadBulkFile} /></label>
                <span style={{ fontSize: 12.5, color: bulk2.errors.length ? PX.bad : PX.sub }}>{bulkText.trim() ? (bulk2.errors.length ? bulk2.errors.slice(0, 2).join(' · ') : `${bulk2.questions.length} question(s) found`) : ''}{bulkText.trim() && bulk2.errors.length && bulk2.questions.length ? ` · ${bulk2.questions.length} OK` : ''}</span>
                <button type="button" className="px-btn ghost" style={{ ...gbtn, marginLeft: 'auto' }} onClick={() => { setBulkText(''); setBulkOpen(false) }}>Cancel</button>
                <button type="button" className="px-btn gold" style={gbtn} disabled={!bulk2.questions.length} onClick={addBulk}>Add {bulk2.questions.length || ''} to cards</button>
              </div>
              <PastePreview questions={bulk2.questions} errors={bulk2.errors} startNo={startNo + filled.length} title={title} />
            </div>
          )}
        </div>
      )}
      {showEdit && (
        <div style={{ position: 'sticky', top: 0, zIndex: 5, marginBottom: 10, padding: '6px 8px', borderRadius: 12, background: '#fffaf0', border: '1px solid #ead9a8', boxShadow: '0 2px 8px rgba(19,42,79,.06)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }} role="toolbar" aria-label="Maths symbols">
            <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: '#8a6118', flexShrink: 0, marginRight: 4 }}>Maths</span>
            <button type="button" title="Equation editor: fractions, roots, powers, sets, geometry, formulas" onMouseDown={e => e.preventDefault()} onClick={openEquation} style={{ flexShrink: 0, height: 34, padding: '0 12px', borderRadius: 9, border: '1.5px solid #b8923a', background: '#fff6dc', fontSize: 13, fontWeight: 800, cursor: 'pointer', color: '#5c4510' }}>∑ Equation editor</button>
            {MATH_TOOLS.map(([label, text, caret, title]) => (
              <button key={title} type="button" title={title} aria-label={title} onMouseDown={e => e.preventDefault()} onClick={() => insertMath(text, caret)}
                style={{ flexShrink: 0, minWidth: 36, height: 34, padding: '0 8px', borderRadius: 9, border: `1px solid ${PX.line}`, background: '#fff', fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: "Georgia,'Times New Roman',serif", color: PX.ink }}>{label}</button>))}
          </div>
          <div style={{ fontSize: 11, color: PX.sub, margin: '4px 2px 0' }}>Click a box, then a symbol. <b>a⁄b</b> makes a stacked fraction: type the top and bottom inside the braces, e.g. <code>\frac{'{3}{4}'}</code>. Powers: <code>x^2</code> · roots: <code>\sqrt{'{16}'}</code>. The preview shows exactly how it prints.</div>
        </div>
      )}
      <datalist id="mqa-chapters">{chapters.map(ch => <option key={ch} value={ch} />)}</datalist>
      {showEdit && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '8px 10px', marginBottom: 10, borderRadius: 12, background: '#faf8f3', border: `1px solid ${PX.line}` }}>
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub }}>Apply to all</span>
          {['Easy', 'Medium', 'Hard'].map(l => <button key={l} type="button" aria-pressed={bulk.level === l} onClick={() => setBulk(b => ({ ...b, level: b.level === l ? '' : l }))} style={{ padding: '5px 11px', borderRadius: 99, border: `1.5px solid ${bulk.level === l ? PX.gold : PX.line}`, background: bulk.level === l ? PX.goldBg : '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>)}
          {chapters.length > 0 && <span style={{ display: 'inline-flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub }}>Chapter</span>
            {chapters.map(ch => <button key={ch} type="button" title="Tag every question below with this syllabus chapter" onClick={() => setCards(cs => cs.map(c => (isEmptyCard(c) ? c : { ...c, topic: ch })))} style={{ padding: '5px 11px', borderRadius: 99, border: `1.5px solid ${PX.line}`, background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', color: PX.navy }}>{ch}</button>)}
          </span>}
          <input style={{ ...field, width: 150, padding: '6px 10px', fontSize: 13 }} list="mqa-chapters" placeholder="Topic for all…" aria-label="Topic for all" value={bulk.topic} onChange={e => setBulk(b => ({ ...b, topic: e.target.value }))} />
          <button type="button" className="px-btn ghost" style={gbtn} disabled={!bulk.level && !bulk.topic.trim()} onClick={applyBulk}>Apply</button>
          {cards.some(c => !isEmptyCard(c) && looksMaths(c)) && <button type="button" className="px-btn ghost" style={{ ...gbtn, borderColor: '#b8923a', color: '#7a5a00' }} title="Work out every fraction / decimal question that has no explanation yet: the answer is marked and the steps are written into the explanation" onClick={smartSolveAll}>✨ Smart solutions</button>}
          {solAll && <span role="status" style={{ flexBasis: '100%', fontSize: 12.5, fontWeight: 700, color: PX.ink }}>{solAll}</span>}
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            <button type="button" className="px-btn ghost" style={gbtn} onClick={() => setCards(cs => cs.map(c => ({ ...c, collapsed: true })))}>Collapse all</button>
            <button type="button" className="px-btn ghost" style={gbtn} onClick={() => setCards(cs => cs.map(c => ({ ...c, collapsed: false })))}>Expand all</button>
          </span>
        </div>
      )}
      {undo && <div role="status" style={{ position: 'sticky', top: 8, zIndex: 6, display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 10px', padding: '9px 14px', borderRadius: 12, background: '#243049', color: '#fff', fontSize: 13.5 }}><span style={{ flex: 1 }}>Question removed.</span><button type="button" onClick={doUndo} style={{ border: 'none', background: '#e9d9b0', color: '#132a4f', borderRadius: 8, padding: '6px 12px', fontWeight: 800, cursor: 'pointer' }}>Undo</button><button type="button" aria-label="Dismiss" onClick={() => setUndo(null)} style={{ border: 'none', background: 'transparent', color: '#fff', cursor: 'pointer', fontSize: 16 }}>×</button></div>}
      {(builder || start?.type === 'reasoning') && <ReasoningBuilder blankCard={blankCard} onAdd={addMade} onClose={closeBuilder} />}
      {chartFor && <ChartMaker initial={chartFor.spec} onDone={onCharted} onClose={() => setChartFor(null)} />}
      {eqOpen && <EquationEditor initial={eqOpen.text} isMobile={isMobile} onClose={() => setEqOpen(null)} onInsert={t => { setEqOpen(null); insertMath(t, t.length) }} />}
      {strip && <StripSplit file={strip.file} onDone={onStripped} onClose={() => setStrip(null)} />}
      {scan && <ScanFigure file={scan.file || null} title={scan.k ? `${scan.file ? 'Crop' : 'Scan'} a picture for option ${scan.k.toUpperCase()}` : scan.file ? 'Crop the figure' : 'Scan a figure'} onDone={onScanned} onClose={() => setScan(null)} {...(scan.k ? OPTION_PIC : {})} />}
      {presetFor && (
        <div onClick={() => setPresetFor(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(14,32,63,.55)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
          <div role="dialog" aria-label="Venn relationship diagrams" onClick={e => e.stopPropagation()} style={{ width: 'min(520px,100%)', maxHeight: '86vh', overflow: 'auto', background: '#fff', borderRadius: 18, padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}><b style={{ flex: 1, fontSize: 16 }}>Pick a diagram for option {presetFor.k.toUpperCase()}</b><button type="button" aria-label="Close" onClick={() => setPresetFor(null)} style={{ border: 'none', background: '#f1ede3', width: 30, height: 30, borderRadius: '50%', cursor: 'pointer', fontSize: 16 }}>×</button></div>
            <div style={{ fontSize: 12.5, color: PX.sub, marginBottom: 10 }}>Relationship diagrams, e.g. "Which diagram shows Doctors, Men and Teachers?". Pick one for each option.</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))', gap: 8 }}>
              {VENN_PRESETS.map(p => (
                <button key={p.id} type="button" onClick={() => pickPreset(p.id)} style={{ border: `1.5px solid ${PX.line}`, borderRadius: 12, background: '#fff', padding: 6, cursor: 'pointer', fontFamily: 'inherit' }}>
                  <span style={{ display: 'block' }} dangerouslySetInnerHTML={{ __html: vennPresetSvg(p.id).replace(/ width="\d+" height="\d+"/, ' style="width:100%;height:auto"') }} />
                  <span style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: PX.ink2, marginTop: 2 }}>{p.name}</span>
                </button>))}
            </div>
          </div>
        </div>
      )}
      {imgErr && <div role="alert" style={{ margin: '0 0 10px', padding: '8px 12px', borderRadius: 10, background: '#fdecea', color: '#8f1d14', fontSize: 13 }}>❌ {imgErr} <button type="button" onClick={() => setImgErr('')} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>×</button></div>}
      {imgErr && <WhyFailed who={who} where={where} message={imgErr} />}
      <div style={{ display: 'grid', gridTemplateColumns: view === 'split' ? 'minmax(0,1fr) minmax(0,1fr)' : 'minmax(0,1fr)', gap: 16, alignItems: 'start' }}>
        {showEdit && (
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 12 }}>
              {cards.map((c, i) => {
                const miss = missingOf(c, needAnswer)
                const ok = miss && miss.length === 0
                const dupMsg = seenAt[c.id]
                const n = numOf(c.id)
                return (
                  <div key={c.id} id={'qc-' + c.id} onPaste={e => onCardPaste(e, c)} onDragOver={e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault() }} onDrop={e => onCardDrop(e, c)} onKeyDown={e => onCardKey(e, c)} style={{ border: `1.5px solid ${dupMsg ? '#f5b5b0' : ok ? '#bfe3cc' : miss ? '#f1d9a8' : PX.line}`, borderRadius: 16, background: ok && !dupMsg ? '#f7fcf9' : '#fff', overflow: 'hidden', minWidth: 0, maxWidth: '100%' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px', borderBottom: c.collapsed ? 'none' : `1px solid ${PX.line}`, background: '#fcfbf7' }}>
                      <button type="button" onClick={() => upd(c.id, { collapsed: !c.collapsed })} aria-expanded={!c.collapsed} aria-label={c.collapsed ? 'Expand question' : 'Collapse question'} style={{ width: 28, height: 28, borderRadius: '50%', border: 'none', background: PX.navy, color: '#fff', fontWeight: 800, fontSize: 12, cursor: 'pointer', flexShrink: 0 }}>{n ?? i + 1}</button>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: dupMsg ? PX.bad : ok ? PX.ok : miss ? '#b45309' : PX.faint, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.collapsed && c.question.trim() ? c.question.trim() : dupMsg ? '⚠ ' + dupMsg : ok ? '✓ Ready' : miss ? 'Missing: ' + miss.join(', ') : 'Empty'}
                      </span>
                      <button type="button" aria-label="Move up" title="Move up" disabled={i === 0} onClick={() => move(c.id, -1)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, opacity: i === 0 ? .3 : 1 }}>▲</button>
                      <button type="button" aria-label="Move down" title="Move down" disabled={i === cards.length - 1} onClick={() => move(c.id, 1)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 14, opacity: i === cards.length - 1 ? .3 : 1 }}>▼</button>
                      <button type="button" aria-label="Duplicate question" title="Duplicate" onClick={() => dup(c)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 15 }}>⧉</button>
                      <button type="button" aria-label="Remove question" title="Remove" onClick={() => remove(c.id)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 15 }}>🗑</button>
                    </div>
                    {!c.collapsed && (
                      <div style={{ padding: 12, display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 10 }}>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }} role="group" aria-label="Question type">
                          {TYPES.map(([k, l]) => <button key={k} type="button" aria-pressed={c.type === k} onClick={() => upd(c.id, { type: k, ...(k === 'normal' ? { image: '' } : {}), ...(k === 'venn' && !c.topic ? { topic: chapters.length === 1 ? chapters[0] : 'Venn Diagram' } : {}) })}
                            style={{ padding: '5px 11px', borderRadius: 99, border: `1.5px solid ${c.type === k ? PX.navy : PX.line}`, background: c.type === k ? '#e4ebf6' : '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>)}
                          <button type="button" title="Make reasoning questions with answers, chapter by chapter" onClick={() => setBuilder(true)} style={{ padding: '5px 11px', borderRadius: 99, border: `1.5px dashed ${PX.navy}`, background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', color: PX.navy }}>🧠 Reasoning builder</button>
                          <button type="button" title="Start a 'Consider the following statements' question: statement lines, the question line and the usual options" onClick={() => upd(c.id, STATEMENT_CARD(c))} style={{ padding: '5px 11px', borderRadius: 99, border: `1.5px dashed ${PX.navy}`, background: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', color: PX.navy }}>🧩 Statements</button>
                        </div>
                        {c.type === 'passage' && <textarea rows={3} style={{ ...field, resize: 'vertical', fontSize: isMobile ? 16 : 14 }} placeholder="Reading passage text — typed once for the questions that share it (or upload the passage as a picture below)" aria-label="Passage" value={c.passage} onChange={e => { const v = e.target.value; setCards(cs => setPassage(cs, c.id, v)) }} onFocus={track(c.id, 'passage')} />}
                        {c.type !== 'normal' && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 10px', borderRadius: 12, border: `1.5px dashed ${c.image ? '#bfe3cc' : '#d9c28a'}`, background: c.image ? '#f7fcf9' : '#fffaf0' }}>
                            {c.image ? <img src={c.image} alt="Attached" style={{ maxHeight: 64, maxWidth: 110, objectFit: 'contain', borderRadius: 6, border: `1px solid ${PX.line}`, background: '#fff' }} /> : <span style={{ fontSize: 22 }}>{c.type === 'passage' ? '📖' : c.type === 'venn' ? '🔵' : c.type === 'nonverbal' ? '🔷' : '🖼️'}</span>}
                            <span style={{ flex: 1, minWidth: 130, fontSize: 12.5, color: PX.sub }}>{c.image ? 'Picture attached' : c.type === 'venn' ? 'Draw the Venn diagram below, or upload a picture or PDF' : c.type === 'nonverbal' ? 'Add the question figure (or give all four options as pictures)' : c.type === 'figure' ? 'Add the figure / diagram for this question' : 'Optional: upload the passage as a picture'}</span>
                            <button type="button" className="px-btn ghost" style={gbtn} onClick={() => setScan({ id: c.id })}>📷 Scan</button>
                            {c.type === 'figure' && <button type="button" className="px-btn ghost" style={gbtn} onClick={() => setChartFor({ id: c.id, spec: c.chart || null })} title="Draw a bar graph, line graph or pie chart from numbers — labels can be in Meetei Mayek">{c.chart ? '📊 Edit chart' : '📊 Chart'}</button>}
                            {(c.type === 'figure' || c.type === 'nonverbal') && <label className="px-btn ghost" style={{ ...gbtn, cursor: 'pointer' }} title="One picture with the question figure, a divider and four option figures">✂ Strip → 4 options<input type="file" accept="image/*" aria-label="Upload a strip picture to split into question and four options" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setStrip({ id: c.id, file: f }) }} /></label>}
                            <label className="px-btn ghost" style={{ ...gbtn, cursor: 'pointer' }}>{c.image ? 'Replace' : '⬆ Upload'}<input type="file" accept="image/*,application/pdf,.pdf" aria-label="Upload a picture or PDF" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setImgErr(''); if (isPdf(f)) setScan({ id: c.id, file: f }); else pickImage(c.id, f) } }} /></label>
                            {c.image && <button type="button" className="px-btn ghost" style={gbtn} onClick={() => upd(c.id, { image: '' })}>Remove</button>}
                          </div>
                        )}
                        {(c.type === 'nonverbal' || c.type === 'figure') && (
                          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub }}>Chapter</span>
                            {(chapters.length ? chapters : PICTURE_CHAPTERS).map(ch => <button key={ch} type="button" aria-pressed={c.topic === ch} onClick={() => upd(c.id, { topic: c.topic === ch ? '' : ch })} style={{ padding: '3px 9px', borderRadius: 99, border: `1.5px solid ${c.topic === ch ? PX.gold : PX.line}`, background: c.topic === ch ? PX.goldBg : '#fff', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{ch}</button>)}
                          </div>
                        )}
                        {c.type === 'venn' && (
                          <div>
                            <button type="button" className="px-btn ghost" style={gbtn} aria-expanded={vennFor === c.id} onClick={() => setVennFor(v => (v === c.id ? null : c.id))}>{vennFor === c.id ? '▾' : '▸'} 🎨 Draw a Venn diagram</button>
                            {vennFor === c.id && (
                              <div style={{ marginTop: 8, padding: 10, borderRadius: 12, background: '#f4f8ff', border: '1px solid #cfe0f7' }}>
                                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                                  {[2, 3].map(n => <button key={n} type="button" aria-pressed={vennDraft.sets === n} onClick={() => setVennDraft(d => ({ ...d, sets: n }))} style={{ padding: '4px 11px', borderRadius: 99, border: `1.5px solid ${vennDraft.sets === n ? PX.navy : PX.line}`, background: vennDraft.sets === n ? '#e4ebf6' : '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{n} sets</button>)}
                                  <label style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 12.5 }}><input type="checkbox" checked={vennDraft.universe} onChange={e => setVennDraft(d => ({ ...d, universe: e.target.checked }))} />Outer box</label>
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 6 }}>
                                  {Array.from({ length: vennDraft.sets }, (_, i) => <input key={'l' + i} style={{ ...field, padding: '6px 9px', fontSize: 13 }} placeholder={`Name of set ${'ABC'[i]}`} aria-label={`Name of set ${'ABC'[i]}`} value={vennDraft.labels[i] || ''} onChange={e => setVennDraft(d => ({ ...d, labels: Object.assign([...d.labels], { [i]: e.target.value }) }))} />)}
                                </div>
                                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub, margin: '8px 0 4px' }}>Numbers or words in each part (optional)</div>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(84px,1fr))', gap: 6 }}>
                                  {(vennDraft.sets === 3 ? [['a', 'Only A'], ['b', 'Only B'], ['c', 'Only C'], ['ab', 'A and B'], ['ac', 'A and C'], ['bc', 'B and C'], ['abc', 'All three'], ['out', 'Outside']] : [['a', 'Only A'], ['b', 'Only B'], ['ab', 'A and B'], ['out', 'Outside']]).map(([k, l]) => (
                                    <input key={k} style={{ ...field, padding: '6px 9px', fontSize: 13 }} placeholder={l} aria-label={l} value={vennDraft.v[k] || ''} onChange={e => setVennDraft(d => ({ ...d, v: { ...d.v, [k]: e.target.value } }))} />))}
                                </div>
                                <div style={{ margin: '10px 0', textAlign: 'center', background: '#fff', borderRadius: 8, border: `1px solid ${PX.line}`, padding: 6 }} dangerouslySetInnerHTML={{ __html: vennSvg(vennDraft).replace(/ width="\d+" height="\d+"/, ' style="max-width:100%;height:auto;max-height:210px"') }} />
                                <button type="button" className="px-btn gold" style={gbtn} onClick={async () => { try { const big = vennDraft.sets === 3; upd(c.id, { image: await svgToJpeg(vennSvg(vennDraft), 320, big ? 290 : 210, { scale: 1.6 }) }); setVennFor(null) } catch (er) { setImgErr(er.message) } }}>Use this diagram as the question figure</button>
                              </div>
                            )}
                          </div>
                        )}
                        <textarea ref={el => { refs.current[c.id] = el }} rows={2} style={{ ...field, resize: 'vertical', fontSize: isMobile ? 16 : 15 }} placeholder="Type the question — or paste a whole question with its options (A–D) and I'll split it" aria-label={`Question ${i + 1}`} value={c.question} onChange={e => upd(c.id, { question: e.target.value })} onPaste={e => onQuestionPaste(e, c.id)} onFocus={track(c.id, 'question')} />
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: c.ans ? PX.ok : '#b45309' }}>{c.ans ? `✓ Correct answer: ${c.ans}` : !needAnswer ? 'Answer optional — tap the letter if you know it' : '👇 Tap the letter of the correct answer'}</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,230px),1fr))', gap: 8 }}>
                          {['A', 'B', 'C', 'D'].map(k => {
                            const on = c.ans === k
                            return (
                              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, border: `1.5px solid ${on ? TONES[k] : PX.line}`, background: on ? TONES[k] + '14' : '#fff', borderRadius: 12, padding: '4px 6px 4px 4px' }}>
                                <button type="button" aria-pressed={on} aria-label={`Mark ${k} as the correct answer`} title="Tap to mark correct" onClick={() => upd(c.id, { ans: on ? '' : k })}
                                  style={{ width: 34, height: 34, borderRadius: 9, border: 'none', background: on ? TONES[k] : '#f1ede3', color: on ? '#fff' : PX.ink2, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}>{on ? '✓' : k}</button>
                                {hasPicture(c[k.toLowerCase()]) && <img src={pictureOf(c[k.toLowerCase()])} alt={`Option ${k} picture`} style={{ height: 34, maxWidth: 70, objectFit: 'contain', borderRadius: 6, border: `1px solid ${PX.line}`, background: '#fff', flexShrink: 0 }} />}
                                <input style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', fontSize: isMobile ? 16 : 14, fontFamily: 'inherit', background: 'transparent', padding: '6px 2px' }} placeholder={hasPicture(c[k.toLowerCase()]) ? 'Optional caption' : `Option ${k}`} aria-label={`Question ${i + 1} option ${k}`} value={withoutPictureRaw(c[k.toLowerCase()])}
                                  onFocus={track(c.id, k.toLowerCase())}
                                  onChange={e => upd(c.id, { [k.toLowerCase()]: withPictureRaw(e.target.value, pictureOf(c[k.toLowerCase()])) })}
                                  onKeyDown={e => { if (k === 'D' && e.key === 'Enter') { e.preventDefault(); addAfter(c.id, 1, c) } }} />
                                {c.type === 'venn' && <button type="button" title="Pick a Venn relationship diagram" aria-label={`Pick a Venn diagram for option ${k}`} onClick={() => setPresetFor({ id: c.id, k: k.toLowerCase() })} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 16, padding: '0 2px', flexShrink: 0 }}>🔵</button>}
                                <button type="button" title="Scan a picture for this option" aria-label={`Scan a picture for option ${k}`} onClick={() => setScan({ id: c.id, k: k.toLowerCase() })} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 15, padding: '0 2px', flexShrink: 0, opacity: .6 }}>📷</button>
                                <label title={hasPicture(c[k.toLowerCase()]) ? 'Replace picture' : 'Upload a picture for this option'} style={{ cursor: 'pointer', fontSize: 16, padding: '0 3px', flexShrink: 0, opacity: hasPicture(c[k.toLowerCase()]) ? 1 : .55 }}>🖼<input type="file" accept="image/*,application/pdf,.pdf" aria-label={`Picture or PDF for option ${k}`} style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setImgErr(''); if (isPdf(f)) setScan({ id: c.id, k: k.toLowerCase(), file: f }); else pickOptionImage(c.id, k.toLowerCase(), f) } }} /></label>
                                {hasPicture(c[k.toLowerCase()]) && <button type="button" aria-label={`Remove picture from option ${k}`} onClick={() => upd(c.id, { [k.toLowerCase()]: withoutPicture(c[k.toLowerCase()]) })} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 13, color: PX.sub, flexShrink: 0 }}>×</button>}
                              </div>
                            )
                          })}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub }}>Level</span>
                          {['Easy', 'Medium', 'Hard'].map(l => <button key={l} type="button" aria-pressed={c.level === l} onClick={() => upd(c.id, { level: c.level === l ? '' : l })}
                            style={{ padding: '5px 11px', borderRadius: 99, border: `1.5px solid ${c.level === l ? PX.gold : PX.line}`, background: c.level === l ? PX.goldBg : '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{l}</button>)}
                          {looksMaths(c) && <button type="button" title="Smart solution: work out this fraction / decimal question, mark the answer and write the steps" onClick={() => smartSolve(c)} style={{ marginLeft: 'auto', padding: '5px 11px', borderRadius: 99, border: '1.5px solid #b8923a', background: '#fffaf0', color: '#7a5a00', fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>✨ Smart solution</button>}
                          <button type="button" onClick={() => upd(c.id, { showMore: !c.showMore })} style={{ marginLeft: looksMaths(c) ? 0 : 'auto', border: 'none', background: 'transparent', color: PX.navy, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>{c.showMore ? '− Less' : noExplanation ? '＋ Topic' : '＋ Explanation, topic'}</button>
                        </div>
                        {solNote[c.id] && <div role="status" style={{ fontSize: 12, fontWeight: 700, padding: '6px 10px', borderRadius: 9, background: solNote[c.id].bad ? '#fff4e5' : '#ecfdf3', color: solNote[c.id].bad ? '#8a4b00' : '#166534' }}>{solNote[c.id].t}</div>}
                        {noExplanation && /\\frac|\^\{|∴/.test(c.exp || '') && <div style={{ display: 'grid', gap: 4 }}><div aria-label="Solution steps" style={{ fontSize: 13, lineHeight: 1.6, padding: '8px 12px', borderRadius: 10, background: '#fbfaf6', border: `1px dashed ${PX.line}`, fontFamily: "Georgia,'Times New Roman',serif" }}><style>{MATH_CSS}</style><span dangerouslySetInnerHTML={{ __html: mathToHtml(c.exp) }} /></div><button type="button" onClick={() => { upd(c.id, { exp: '' }); setSolNote(n => ({ ...n, [c.id]: null })) }} style={{ justifySelf: 'start', border: 'none', background: 'none', color: PX.sub, fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', padding: 0 }}>Remove the solution</button></div>}
                        {c.showMore && (
                          <div style={{ display: 'grid', gap: 8 }}>
                            <input style={field} list="mqa-chapters" placeholder="Topic (e.g. Fractions)" aria-label="Topic" value={c.topic} onChange={e => upd(c.id, { topic: e.target.value })} />
                            {!noExplanation && <textarea rows={c.exp && c.exp.includes('\n') ? Math.min(8, c.exp.split('\n').length + 1) : 2} style={{ ...field, resize: 'vertical' }} placeholder="Explanation (shown in the answer key)" aria-label="Explanation" value={c.exp} onChange={e => upd(c.id, { exp: e.target.value })} onFocus={track(c.id, 'exp')} />}
                            {!noExplanation && /\\frac|\^\{/.test(c.exp || '') && <div aria-label="Explanation preview" style={{ fontSize: 13, lineHeight: 1.6, padding: '8px 12px', borderRadius: 10, background: '#fbfaf6', border: `1px dashed ${PX.line}`, fontFamily: "Georgia,'Times New Roman',serif" }} ><style>{MATH_CSS}</style><span dangerouslySetInnerHTML={{ __html: mathToHtml(c.exp) }} /></div>}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <button type="button" className="px-btn ghost" style={{ flex: 1, borderStyle: 'dashed' }} onClick={() => addAfter(null, 1, cards[cards.length - 1])}>＋ Add question</button>
              <button type="button" className="px-btn ghost" style={{ borderStyle: 'dashed' }} onClick={() => addAfter(null, 5, cards[cards.length - 1])}>＋ Add 5</button>
              <label className="px-btn ghost" style={{ borderStyle: 'dashed', cursor: 'pointer' }} title="Pick many strip pictures (question figure + four options in one picture); each becomes a question">✂ Add figure strips<input type="file" multiple accept="image/*" aria-label="Add many strip pictures" style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; if (fs.length) addStrips(fs); e.target.value = '' }} /></label>
              <label className="px-btn ghost" style={{ borderStyle: 'dashed', cursor: 'pointer' }} title="One picture of a whole page: rows of four option figures with (A)–(D) captions. Every row becomes a question.">🗂 Add a page of figure questions<input type="file" multiple accept="image/*,.pdf,application/pdf" aria-label="Add a page of figure questions" style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; if (fs.length) addPages(fs); e.target.value = '' }} /></label>
              <label className="px-btn ghost" style={{ borderStyle: 'dashed', cursor: 'pointer' }} title="A picture or a scanned PDF of Navodaya / Sainik-style pages: question figures on the left, answer figures A–D on the right. Every row becomes a question with the question figure and four options in place.">📄 Add series pages — picture or PDF (question + answer figures)<input type="file" multiple accept="image/*,.pdf,application/pdf" aria-label="Add a series page" style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; if (fs.length) addSeriesPages(fs); e.target.value = '' }} /></label>
              <label className="px-btn ghost" style={{ borderStyle: 'dashed', cursor: 'pointer' }} title="A PDF or pictures of Venn diagram questions: each question with a box of four diagrams (a)–(d). Every box becomes a Venn question with its four options in place.">🔵 Add Venn pages — PDF or picture (auto-detect)<input type="file" multiple accept="image/*,.pdf,application/pdf" aria-label="Add Venn diagram pages" style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; if (fs.length) addVennPages(fs); e.target.value = '' }} /></label>
              <label className="px-btn ghost" style={{ borderStyle: 'dashed', cursor: 'pointer' }} title="Take a photo of the page with the camera">📷 Photo of a page<input type="file" accept="image/*" capture="environment" aria-label="Take a photo of a series page" style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; if (fs.length) addSeriesPages(fs); e.target.value = '' }} /></label>
            </div>
            {keyIds.length > 0 && <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input className="px-input" style={{ flex: '1 1 260px' }} aria-label="Answer key" placeholder={`Answer key for the ${keyIds.length} new questions, e.g.  1B 2C 3A 4D …  or  BCAD…`} value={keyText} onChange={e => setKeyText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') applyKey() }} />
              <button type="button" className="px-btn gold" onClick={applyKey}>Apply answers</button><button type="button" className="px-hbtn" onClick={() => setKeyIds([])}>Skip</button>
            </div>}
            {bulkMsg && <div role="status" style={{ marginTop: 8, padding: '8px 12px', borderRadius: 10, background: PX.goldBg, fontSize: 12.5, fontWeight: 700 }}>{bulkMsg}</div>}
            {/^No rows|: |^Could not/.test(bulkMsg) && !/added|found on|answers set/.test(bulkMsg) && <WhyFailed who={who} where={where} message={bulkMsg} />}
            <div style={{ fontSize: 11.5, color: PX.faint, marginTop: 6 }}>Tips: tap a letter (or Alt+A–D) to mark the answer · Enter in option D or Ctrl+Enter starts the next question · paste a whole question into the box and it splits itself · paste or drop a picture onto a card for figures · ▲▼ reorder.</div>
          </div>
        )}
        {showPrev && (
          <div style={{ position: view === 'split' ? 'sticky' : undefined, top: 8, height: view === 'split' ? '84vh' : '80vh', minHeight: 420 }}>
            <WordPreview cards={cards} startNo={startNo} title={title} showAns={showAns} onShowAns={setShowAns} onEdit={upd} isMobile={isMobile} />
          </div>
        )}
      </div>
    </div>
  )
}
