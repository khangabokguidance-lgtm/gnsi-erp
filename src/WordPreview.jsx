// WordPreview.jsx — the question preview that works like WPS / Microsoft Word: real pages on a grey desk, a ribbon with Home / Insert / Layout /
// Review / View tabs, click any text on a page to edit it (maths shows its source while you edit), bold / italic / underline / superscript /
// subscript on the selected words, undo / redo, find & replace, equations and symbols, page breaks, header / footer / watermark / page numbers,
// paper size and orientation, margins, columns, ruler, zoom, two-page view, eye-care colour, word count, spell check, print / PDF and "Open in Word".
// Used by the cards editor and the full-screen question editor. The question bank keeps plain text: formatting is saved as small markup
// (\textbf{…} \textit{…} \underline{…} ^{…} _{…}) that the paper, the preview and the Word file all understand.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import EquationEditor from './EquationEditor'
import { mathToHtml, mathPlain, MATH_CSS, pictureOf, withPictureRaw, withoutPictureRaw } from './lib/mathText'
import { FONTS, WP_DEFAULTS, readStyle, geometry, paginate, optionLayout, sheetCss, pageMm, MM, countWords, findHits, replaceInCard, cardsToPlain, PAPERS } from './lib/wordLayout'

const KEY = 'wp-style-v2'
const BANNER_H = 40, GAP = 24
const SYMBOLS = ['×', '÷', '±', '≤', '≥', '≠', '≈', '√', 'π', '°', '∠', '△', '⊥', '∥', '∴', '→', '½', '¼', '¾', '₹', '∞', 'α', 'β', 'θ', 'μ', 'Δ', 'Σ', '∈', '∪', '∩', '⊂', '∅']
const isFilled = c => String(c.question || '').trim() || ['a', 'b', 'c', 'd'].some(k => String(c[k] || '').trim())

// One piece of text on a page. Shown as it prints; click it (when editable) and it opens as its source text in place — maths markup like \frac{3}{4}
// is visible and editable, and turns back into a fraction when you click away.
function Ed({ value, onChange, edit, placeholder, keep = '', reg, spell, hit, cur }) {
  const [on, setOn] = useState(false), ta = useRef(null)
  const raw = keep ? withoutPictureRaw(value) : String(value || '')
  const push = v => onChange(keep ? withPictureRaw(v, pictureOf(value)) : v)
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = '0px'; el.style.height = el.scrollHeight + 'px' } })
  useEffect(() => { if (on && ta.current) reg?.({ el: ta.current, push }) })   // the ribbon always talks to the box being edited, with its latest value
  const html = (raw.trim() || (keep && pictureOf(value))) ? mathToHtml(keep ? withPictureRaw(raw, pictureOf(value)) : raw.trim()) : (placeholder ? `<i style="color:#9aa4b5">${placeholder}</i>` : '')
  if (!edit) return <span className={hit ? 'wp-hitx' : ''} dangerouslySetInnerHTML={{ __html: html }} />
  if (!on) return <span tabIndex={0} role="textbox" aria-label={placeholder || 'Edit'} className={'wp-ed' + (hit ? ' wp-hitx' : '') + (cur ? ' wp-curx' : '')} onClick={() => setOn(true)} onFocus={() => setOn(true)} dangerouslySetInnerHTML={{ __html: html || '<i style="color:#9aa4b5">Type here</i>' }} />
  return <textarea ref={ta} autoFocus rows={1} value={raw} spellCheck={!!spell} className="wp-ta" onBlur={() => setOn(false)} onFocus={() => reg?.({ el: ta.current, push })}
    onChange={e => push(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); setOn(false) } }}
    style={{ width: keep ? Math.max(6, raw.length + 2) + 'ch' : '100%', maxWidth: '100%' }} />
}

function Block({ c, no, edit, showAns, optMode, onEdit, lastPassage, reg, spell, hits, cur, onPick }) {
  const opts = ['a', 'b', 'c', 'd'].map(k => ({ k, v: String(c[k] || '') }))
  const layout = optionLayout(opts.map(o => mathPlain(withoutPictureRaw(o.v)).length), optMode, opts.some(o => pictureOf(o.v)))
  const ok = String(c.question || '').trim() && opts.every(o => o.v.trim()) && c.ans
  const p = String(c.passage || '').trim()
  const hf = f => hits?.some(h => h.id === c.id && h.field === f), cf = f => cur && cur.id === c.id && cur.field === f
  return (
    <div className="wp-q" data-id={c.id} onMouseDown={onPick ? () => onPick(c.id) : undefined}>
      {p && p !== lastPassage && <div style={{ margin: '0 0 4px' }}><i><b>Read the following passage and answer the questions:</b></i><div style={{ textAlign: 'justify' }}>{p}</div></div>}
      <div className="qt"><b className="qn">{no}.</b><span style={{ flex: 1 }}><Ed value={c.question} edit={edit} reg={reg} spell={spell} hit={hf('question')} cur={cf('question')} onChange={v => onEdit(c.id, { question: v })} placeholder="Type the question" /></span></div>
      {c.image && layout === 'pic' ? null : c.image ? <div style={{ textAlign: 'center', margin: '4px 0' }}><img src={c.image} alt="Figure" /></div> : null}
      <div className={c.image && layout === 'pic' ? 'wp-fr' : undefined}>
      {c.image && layout === 'pic' ? <div className="wp-fq"><img src={c.image} alt="Question figure" /></div> : null}
      <div className={'wp-o ' + layout}>
        {opts.map(o => { const right = showAns && String(c.ans || '').toUpperCase() === o.k.toUpperCase()
          return <span key={o.k} className={right ? 'wp-ok' : ''}>
            <span onClick={edit ? () => onEdit(c.id, { ans: right ? '' : o.k.toUpperCase() }) : undefined} title={edit ? 'Click to mark this as the correct answer' : undefined} style={{ cursor: edit ? 'pointer' : 'default' }}>({o.k}) </span>
            <Ed value={o.v} keep="pic" edit={edit} reg={reg} spell={spell} hit={hf(o.k)} cur={cf(o.k)} onChange={v => onEdit(c.id, { [o.k]: v })} placeholder={'Option ' + o.k.toUpperCase()} />
          </span> })}
      </div>
      </div>
      {showAns && (c.exp || c.topic) ? <div style={{ margin: '3px 0 0 28px', fontSize: '.82em', fontFamily: 'system-ui,sans-serif', color: '#5d6b82' }}>{c.topic}{c.topic && c.exp ? ' · ' : ''}{c.exp ? <span dangerouslySetInnerHTML={{ __html: mathToHtml(c.exp) }} /> : null}</div> : null}
      {!ok && <div className="wp-warn">⚠ Incomplete — won't upload until fixed</div>}
    </div>
  )
}

export default function WordPreview({ cards = [], startNo = 1, title = 'Questions', showAns = false, onShowAns, onEdit, institute = '', isMobile = false, fit = true }) {
  const [style, setStyle] = useState(() => { try { return readStyle(localStorage.getItem(KEY)) } catch { return WP_DEFAULTS } })
  const [tab, setTab] = useState('home'), [autoFit, setAutoFit] = useState(fit)
  const [heights, setHeights] = useState([]), [pageNo, setPageNo] = useState(1), [msg, setMsg] = useState('')
  const [breaks, setBreaks] = useState(() => new Set()), [picked, setPicked] = useState(null)
  const [findOpen, setFindOpen] = useState(false), [find, setFind] = useState(''), [repl, setRepl] = useState(''), [cs, setCs] = useState(false), [ww, setWw] = useState(false), [hitIdx, setHitIdx] = useState(0)
  const [eqOpen, setEqOpen] = useState(false), [, bump] = useState(0), eqTarget = useRef(null)
  const root = useRef(null), wrap = useRef(null), meas = useRef(null), pagesRef = useRef(null), active = useRef(null)
  const undoS = useRef([]), redoS = useRef([])
  const list = useMemo(() => cards.filter(isFilled), [cards])
  const g = useMemo(() => geometry(style), [style])
  const pm = pageMm(style), edit = !!onEdit
  const cols = style.spread

  const setS = patch => { if ('zoom' in patch) setAutoFit(false); setStyle(s => { const n = readStyle({ ...s, ...patch }); try { localStorage.setItem(KEY, JSON.stringify(n)) } catch { /* private mode */ } return n }) }
  const flash = t => { setMsg(t); setTimeout(() => setMsg(m => (m === t ? '' : m)), 4000) }

  // ── fit the page(s) to the width of the panel ──
  const fitZoom = useCallback(() => { const w = (wrap.current?.clientWidth || 0) - 24; if (w > 0) setStyle(s => { const gg = geometry(s), need = gg.pageW * s.spread + GAP * (s.spread - 1); return { ...s, zoom: Math.max(40, Math.min(150, Math.floor(w / need * 100))) } }) }, [])
  useLayoutEffect(() => { if (autoFit) fitZoom() }, [autoFit, fitZoom, style.paper, style.orient, style.spread])
  useEffect(() => { if (!autoFit || !wrap.current) return; const ro = new ResizeObserver(fitZoom); ro.observe(wrap.current); return () => ro.disconnect() }, [autoFit, fitZoom])

  // ── measure every block at the real column width, then cut the pages ──
  const sig = list.map(c => [c.question, c.a, c.b, c.c, c.d, c.exp, c.topic, c.passage, c.image ? c.image.length : 0, showAns ? c.ans : ''].join('\u0001')).join('\u0002') + [style.font, style.size, style.line, style.cols, style.margin, style.opts, style.boldQ, style.italicOpts, style.align, style.paper, style.orient, style.fig].join('|')
  const measure = useCallback(() => {
    const el = meas.current; if (!el) return
    const hs = [...el.children].map(ch => { const cs2 = getComputedStyle(ch); return Math.ceil(ch.getBoundingClientRect().height + parseFloat(cs2.marginBottom || 0)) })
    setHeights(old => (old.length === hs.length && old.every((x, i) => x === hs[i]) ? old : hs))
  }, [])
  useLayoutEffect(() => { measure() }, [sig, measure])
  useEffect(() => { const el = meas.current; if (!el) return; const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect() }, [measure])
  const breakIdx = useMemo(() => new Set(list.map((c, i) => (breaks.has(c.id) ? i : -1)).filter(i => i >= 0)), [list, breaks])
  const pages = useMemo(() => paginate(heights.length === list.length ? heights : list.map(() => 60), g.bodyH, style.cols, BANNER_H, breakIdx), [heights, list, g.bodyH, style.cols, breakIdx])
  const total = pages.length, scale = style.zoom / 100, rows = Math.ceil(total / cols)
  const onScroll = e => { const el = e.currentTarget, per = (g.pageH + GAP) * scale; setPageNo(Math.max(1, Math.min(total, (Math.floor((el.scrollTop + el.clientHeight / 2) / per)) * cols + 1))) }

  // ── history (undo / redo of the text edits) ──
  const emit = (id, patch) => {
    if (!onEdit) return
    const c = cards.find(x => x.id === id); if (!c) return
    const prev = {}; Object.keys(patch).forEach(k => { prev[k] = c[k] })
    const last = undoS.current[undoS.current.length - 1], now = Date.now()
    if (last && last.id === id && Object.keys(last.prev).join() === Object.keys(patch).join() && now - last.t < 900) { last.next = patch; last.t = now }   // typing is one step, not one per letter
    else { undoS.current.push({ id, prev, next: patch, t: now }); if (undoS.current.length > 200) undoS.current.shift() }
    redoS.current = []; onEdit(id, patch); bump(n => n + 1)
  }
  const undo = () => { const h = undoS.current.pop(); if (!h) return flash('Nothing to undo'); redoS.current.push(h); onEdit?.(h.id, h.prev); bump(n => n + 1) }
  const redo = () => { const h = redoS.current.pop(); if (!h) return flash('Nothing to redo'); undoS.current.push({ ...h, t: 0 }); onEdit?.(h.id, h.next); bump(n => n + 1) }

  // ── formatting the selected words (saved in the question as small markup) ──
  const reg = a => { active.current = a }
  const needBox = () => { const a = active.current; if (!a || !document.contains(a.el)) { flash('Click a question or an option on the page first, then use this.'); return null } return a }
  const wrapSel = (open, close, sample = 'text') => {
    const a = needBox(); if (!a) return
    const el = a.el, s = el.selectionStart ?? 0, e = el.selectionEnd ?? s, v = el.value, mid = v.slice(s, e) || sample
    a.push(v.slice(0, s) + open + mid + close + v.slice(e))
    setTimeout(() => { try { el.focus(); el.setSelectionRange(s + open.length, s + open.length + mid.length) } catch { /* box replaced */ } }, 20)
  }
  const insertSel = text => {
    const a = needBox(); if (!a) return
    const el = a.el, s = el.selectionStart ?? el.value.length, e = el.selectionEnd ?? s
    a.push(el.value.slice(0, s) + text + el.value.slice(e))
    setTimeout(() => { try { el.focus(); el.setSelectionRange(s + text.length, s + text.length) } catch { /* box replaced */ } }, 20)
  }
  // the equation window takes the cursor, so remember where the equation goes
  const openEq = () => { const a = needBox(); if (!a) return; eqTarget.current = { push: a.push, v: a.el.value, s: a.el.selectionStart ?? a.el.value.length, e: a.el.selectionEnd ?? a.el.selectionStart ?? a.el.value.length }; setEqOpen(true) }
  const clearFmt = () => { const a = needBox(); if (!a) return; a.push(a.el.value.replace(/\\(?:textbf|textit|underline|emph)\{([^{}]*)\}/g, '$1')) }

  // ── find & replace ──
  const hits = useMemo(() => (findOpen ? findHits(list, find, { cs, ww }) : []), [findOpen, list, find, cs, ww])
  const cur = hits.length ? hits[((hitIdx % hits.length) + hits.length) % hits.length] : null
  const totalHits = hits.reduce((n, h) => n + h.n, 0)
  useEffect(() => { if (!cur) return; const el = pagesRef.current?.querySelector(`[data-id="${CSS.escape(String(cur.id))}"]`); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }) }, [cur?.id, cur?.field, hitIdx]) // eslint-disable-line react-hooks/exhaustive-deps
  const doReplace = all => {
    if (!onEdit || !find.trim()) return
    const todo = all ? hits : cur ? [cur] : []
    todo.forEach(h => { const c = list.find(x => x.id === h.id); if (c) emit(h.id, { [h.field]: replaceInCard(c, h.field, find, repl, { cs, ww }) }) })
    flash(todo.length ? `Replaced in ${todo.length} place${todo.length === 1 ? '' : 's'}` : 'Nothing to replace')
  }

  // ── share ──
  const print = () => {
    document.activeElement?.blur?.()
    setTimeout(() => {
      const html = pagesRef.current?.innerHTML || ''
      const w = window.open('', '_blank'); if (!w) return flash('Allow pop-ups to print')
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/</g, '&lt;')}</title><style>${sheetCss(style)}${MATH_CSS}@page{size:${pm.w}mm ${pm.h}mm;margin:0}html,body{margin:0;background:#fff}.wp-sheet{background:#fff!important;box-shadow:none!important;margin:0!important;page-break-after:always;break-after:page;overflow:hidden}.wp-sheet:last-child{page-break-after:auto}.wp-ok{background:none}.wp-hitx,.wp-curx{background:none!important}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${html}<script>window.onload=function(){window.print()}</script></body></html>`)
      w.document.close()
    }, 50)
  }
  const word = async () => {
    flash('Making the Word file…')
    try {
      const [{ buildQuestionsDocx }, { downloadDocx }, { watermarkImage }] = await Promise.all([import('./lib/questionsDocx'), import('./lib/missionSainikDocx'), import('./lib/docxWatermark')])
      downloadDocx(title.replace(/\s+/g, '_'), await buildQuestionsDocx({ title, cards: list, startNo, showAns, style, institute, watermarkPng: style.watermark ? watermarkImage(style.watermark) : '' }))
      flash('✅ Word file downloaded — open it in Word.')
    } catch (e) { flash('❌ ' + (e?.message || 'Could not make the Word file.')) }
  }
  const copyAll = async () => { try { await navigator.clipboard.writeText(cardsToPlain(list, startNo, showAns)); flash('✅ Copied all questions as text') } catch { flash('❌ Copy failed — use Save as text') } }
  const saveTxt = () => { const url = URL.createObjectURL(new Blob([cardsToPlain(list, startNo, showAns)], { type: 'text/plain' })); const a = document.createElement('a'); a.href = url; a.download = title.replace(/\s+/g, '_') + '.txt'; a.click(); URL.revokeObjectURL(url) }
  const fullscreen = () => { const el = root.current; if (!el) return; if (document.fullscreenElement) document.exitFullscreen?.(); else el.requestFullscreen?.().catch(() => flash('Full screen is not allowed here')) }
  const togglePB = () => { if (!picked) return flash('Click a question on the page first, then insert the page break.'); setBreaks(b => { const n = new Set(b); n.has(picked) ? n.delete(picked) : n.add(picked); return n }) }

  const onKey = e => {
    const m = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
    if (m && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo() } else if (m && k === 'y') { e.preventDefault(); redo() }
    else if (m && k === 'f') { e.preventDefault(); setFindOpen(true) } else if (m && k === 'p') { e.preventDefault(); print() }
    else if (m && ['b', 'i', 'u'].includes(k) && active.current && document.contains(active.current.el)) { e.preventDefault(); k === 'b' ? wrapSel('\\textbf{', '}') : k === 'i' ? wrapSel('\\textit{', '}') : wrapSel('\\underline{', '}') }
  }

  const wc = useMemo(() => countWords(list), [list])
  const eye = style.night
  // ── ribbon bits ──
  const btn = (on, wide) => ({ minWidth: wide ? 0 : 30, height: 30, padding: '0 9px', borderRadius: 7, border: `1px solid ${on ? '#2f5aa3' : '#c9d3e3'}`, background: on ? '#dbe7fb' : '#fff', fontSize: 13, cursor: 'pointer', color: '#13233f', whiteSpace: 'nowrap' })
  const sel = { height: 30, borderRadius: 7, border: '1px solid #c9d3e3', background: '#fff', fontSize: 13, padding: '0 6px', color: '#13233f' }
  const inp = { ...sel, padding: '0 8px', minWidth: 120 }
  const grp = (label, kids) => <div style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '4px 10px', borderRight: '1px solid #d5ddeb' }}><div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap', flex: 1 }}>{kids}</div><div style={{ fontSize: 10, color: '#6b7a93', textAlign: 'center' }}>{label}</div></div>
  const keepFocus = { onMouseDown: e => e.preventDefault() }   // a ribbon button must not take the cursor out of the box being edited
  const B = (label, title, fn, on, extra) => <button type="button" title={title} aria-label={title} aria-pressed={on || undefined} style={{ ...btn(on), ...extra }} {...keepFocus} onClick={fn}>{label}</button>
  const tabs = [['home', 'Home'], ['insert', 'Insert'], ['layout', 'Layout'], ['review', 'Review'], ['view', 'View']]

  const renderBlocks = idxs => { let last = ''; return idxs.map(i => { const c = list[i], el = <Block key={c.id} c={c} no={startNo + i} edit={edit} showAns={showAns} optMode={style.opts} onEdit={emit} lastPassage={last} reg={reg} spell={style.spell} hits={findOpen ? hits : null} cur={findOpen ? cur : null} onPick={setPicked} />; last = String(c.passage || '').trim(); return el }) }
  const pageText = pi => (style.pageNum === 'none' ? '' : style.pageNum === 'num' ? String(pi + 1) : `Page ${pi + 1} of ${total}`)
  const rulerW = g.pageW * scale

  return (
    <div ref={root} onKeyDown={onKey} style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 360, background: eye ? '#1f2a24' : '#e6e9ef', borderRadius: 10, overflow: 'hidden', border: '1px solid #cdd5e3', position: 'relative' }}>
      <style>{sheetCss(style)}{MATH_CSS}{`.wp-ed{cursor:text;border-radius:3px;outline:1px dashed transparent;outline-offset:1px}.wp-ed:hover{outline-color:#b8923a;background:rgba(232,195,90,.14)}.wp-ta{font:inherit;line-height:inherit;color:inherit;border:1px solid #b8923a;border-radius:4px;background:#fffbea;padding:0 3px;resize:none;overflow:hidden;box-sizing:content-box;display:inline-block;vertical-align:top}.wp-hitx{background:#fff3a3}.wp-curx{background:#ffb347!important;outline:2px solid #e07b00}.wp-q b,.wp-q i,.wp-q u{font-synthesis:weight style}${eye ? '.wp-sheet{background:#d8ecd2!important}' : ''}`}</style>
      {/* tabs */}
      <div role="tablist" aria-label="Ribbon" style={{ display: 'flex', alignItems: 'flex-end', gap: 2, background: '#2f5aa3', padding: '5px 8px 0', flexWrap: 'wrap' }}>
        {tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} style={{ padding: '6px 16px', border: 'none', borderRadius: '8px 8px 0 0', background: tab === k ? '#f3f6fb' : 'transparent', color: tab === k ? '#13233f' : '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>{l}</button>)}
        <span style={{ flex: 1 }} />
        <div style={{ display: 'flex', gap: 5, padding: '0 0 5px', flexWrap: 'wrap' }}>
          <button type="button" style={{ ...btn(false, true), borderColor: '#b8923a', background: '#fff6dc', fontWeight: 800 }} onClick={word}>W Open in Word</button>
          <button type="button" style={btn(false, true)} onClick={print} title="Print, or choose Save as PDF in the print window">🖨 Print / PDF</button>
          <button type="button" style={btn(false, true)} onClick={copyAll}>Copy text</button>
          <button type="button" style={btn(false, true)} onClick={saveTxt}>Save .txt</button>
        </div>
      </div>
      <div role="toolbar" aria-label={tabs.find(t => t[0] === tab)[1] + ' tools'} style={{ background: '#f3f6fb', borderBottom: '1px solid #cdd5e3', display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' }}>
        {tab === 'home' && <>
          {grp('Undo', <>{B('↶', 'Undo (Ctrl+Z)', undo, false)}{B('↷', 'Redo (Ctrl+Y)', redo, false)}</>)}
          {grp('Font', <>
            <select style={{ ...sel, minWidth: 120 }} aria-label="Font" value={style.font} onChange={e => setS({ font: e.target.value })}>{FONTS.map(f => <option key={f[0]}>{f[0]}</option>)}</select>
            <select style={sel} aria-label="Font size" value={style.size} onChange={e => setS({ size: Number(e.target.value) })}>{[8, 9, 10, 11, 12, 13, 14, 16, 18, 20].map(n => <option key={n} value={n}>{n}</option>)}</select></>)}
          {grp('Selected words', <>
            {B('B', 'Bold the selected words (Ctrl+B)', () => wrapSel('\\textbf{', '}'), false, { fontWeight: 800 })}{B('I', 'Italic the selected words (Ctrl+I)', () => wrapSel('\\textit{', '}'), false, { fontStyle: 'italic' })}{B('U', 'Underline the selected words (Ctrl+U)', () => wrapSel('\\underline{', '}'), false, { textDecoration: 'underline' })}
            {B('x²', 'Superscript', () => wrapSel('^{', '}', '2'))}{B('x₂', 'Subscript', () => wrapSel('_{', '}', '2'))}{B('Tx', 'Clear bold / italic / underline', clearFmt)}</>)}
          {grp('Paragraph', <>
            {[['left', '☰', 'Align left'], ['center', '≡', 'Centre'], ['right', '☷', 'Align right'], ['justify', '≣', 'Justify']].map(([k, l, t]) => <span key={k}>{B(l, t, () => setS({ align: k }), style.align === k)}</span>)}
            <select style={sel} aria-label="Line spacing" value={style.line} onChange={e => setS({ line: Number(e.target.value) })}>{[1, 1.15, 1.3, 1.5, 2].map(n => <option key={n} value={n}>Line {n}</option>)}</select></>)}
          {grp('Whole paper', <>{B('B', 'All questions in bold', () => setS({ boldQ: !style.boldQ }), style.boldQ, { fontWeight: 800 })}{B('I', 'All options in italic', () => setS({ italicOpts: !style.italicOpts }), style.italicOpts, { fontStyle: 'italic' })}</>)}
          {grp('Figure size', <>{[['s', 'S', 'Small figures — most questions per page'], ['m', 'M', 'Medium figures'], ['l', 'L', 'Large figures']].map(([k, l, t]) => <span key={k}>{B(l, t, () => setS({ fig: k }), style.fig === k, { minWidth: 30 })}</span>)}</>)}
          {grp('Editing', <>{B('🔍 Find & replace', 'Find and replace (Ctrl+F)', () => setFindOpen(v => !v), findOpen)}</>)}
        </>}
        {tab === 'insert' && <>
          {grp('Equation', <>{B('∑ Equation', 'Equation editor: fractions, roots, powers, sets, geometry, formulas', openEq)}</>)}
          {grp('Symbols', <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', maxWidth: 520 }}>{SYMBOLS.map(sy => <button key={sy} type="button" title={sy} aria-label={'Insert ' + sy} {...keepFocus} onClick={() => insertSel(sy)} style={{ ...btn(false), minWidth: 28, padding: '0 5px', fontFamily: 'Georgia,serif' }}>{sy}</button>)}</div>)}
          {grp('Page', <>{B(picked && breaks.has(picked) ? 'Remove page break' : 'Page break', 'Start a new page before the selected question (click a question first)', togglePB, !!(picked && breaks.has(picked)))}
            {breaks.size > 0 && B('Clear all breaks', 'Remove every page break', () => setBreaks(new Set()))}</>)}
          {grp('Header & footer', <>
            <input style={inp} aria-label="Header text" placeholder={`Header (${title})`} value={style.header} onChange={e => setS({ header: e.target.value })} />
            <input style={inp} aria-label="Footer text" placeholder="Footer text" value={style.footer} onChange={e => setS({ footer: e.target.value })} />
            <select style={sel} aria-label="Page numbers" value={style.pageNum} onChange={e => setS({ pageNum: e.target.value })}><option value="full">Page 1 of N</option><option value="num">1</option><option value="none">No page numbers</option></select></>)}
          {grp('Watermark', <input style={inp} aria-label="Watermark" placeholder="e.g. DRAFT" value={style.watermark} onChange={e => setS({ watermark: e.target.value })} />)}
        </>}
        {tab === 'layout' && <>
          {grp('Paper', <>
            <select style={sel} aria-label="Paper size" value={style.paper} onChange={e => setS({ paper: e.target.value })}>{Object.keys(PAPERS).map(k => <option key={k} value={k}>{k}</option>)}</select>
            <select style={sel} aria-label="Orientation" value={style.orient} onChange={e => setS({ orient: e.target.value })}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></>)}
          {grp('Margins', <select style={sel} aria-label="Margins" value={style.margin} onChange={e => setS({ margin: e.target.value })}><option value="narrow">Narrow (12 mm)</option><option value="normal">Normal (18 mm)</option><option value="wide">Wide (25 mm)</option></select>)}
          {grp('Columns', <select style={sel} aria-label="Columns" value={style.cols} onChange={e => setS({ cols: Number(e.target.value) })}><option value={1}>1 column</option><option value={2}>2 columns</option></select>)}
          {grp('Options', <select style={sel} aria-label="Option layout" value={style.opts} onChange={e => setS({ opts: e.target.value })}><option value="auto">Auto</option><option value="four">4 in a row</option><option value="two">2 × 2</option><option value="one">1 per line</option></select>)}
          {grp('Page border', B('▭ Border', 'Draw a border round every page', () => setS({ border: !style.border }), style.border))}
        </>}
        {tab === 'review' && <>
          {grp('Word count', <div style={{ fontSize: 13, color: '#13233f', display: 'flex', gap: 14 }}><span><b>{wc.words}</b> words</span><span><b>{wc.chars}</b> characters</span><span><b>{wc.questions}</b> questions</span><span><b>{total}</b> page{total === 1 ? '' : 's'}</span></div>)}
          {grp('Spelling', B('abc ✓ Spell check', 'Underline misspelt words while you edit', () => setS({ spell: !style.spell }), style.spell))}
          {grp('Find', B('🔍 Find & replace', 'Find and replace (Ctrl+F)', () => setFindOpen(v => !v), findOpen))}
        </>}
        {tab === 'view' && <>
          {grp('Zoom', <>{B('−', 'Zoom out', () => setS({ zoom: style.zoom - 10 }))}<span style={{ minWidth: 40, textAlign: 'center', fontSize: 12.5 }}>{style.zoom}%</span>{B('＋', 'Zoom in', () => setS({ zoom: style.zoom + 10 }))}{B('Fit', 'Fit the page to the width', () => setAutoFit(true), autoFit, { minWidth: 0 })}
            <select style={sel} aria-label="Zoom level" value="" onChange={e => e.target.value && setS({ zoom: Number(e.target.value) })}><option value="">Zoom…</option>{[50, 75, 100, 125, 150, 200].map(z => <option key={z} value={z}>{z}%</option>)}</select></>)}
          {grp('Show', <>{B('Ruler', 'Show the ruler', () => setS({ ruler: !style.ruler }), style.ruler)}
            {onShowAns && <label style={{ fontSize: 12.5, display: 'inline-flex', gap: 5, alignItems: 'center' }}><input type="checkbox" checked={showAns} onChange={e => onShowAns(e.target.checked)} />Answers</label>}</>)}
          {grp('Pages', <>{B('1 page', 'One page across', () => setS({ spread: 1 }), style.spread === 1)}{B('2 pages', 'Two pages side by side', () => setS({ spread: 2 }), style.spread === 2)}</>)}
          {grp('Eye care', B('🌿 Eye protection', 'Soft green paper colour for reading', () => setS({ night: !style.night }), style.night))}
          {grp('Window', B('⛶ Full screen', 'Full screen', fullscreen))}
        </>}
      </div>
      {findOpen && (
        <div role="search" style={{ background: '#fffaf0', borderBottom: '1px solid #ead9a8', padding: '6px 10px', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <input autoFocus style={inp} aria-label="Find" placeholder="Find…" value={find} onChange={e => { setFind(e.target.value); setHitIdx(0) }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setHitIdx(i => i + (e.shiftKey ? -1 : 1)) } }} />
          <input style={inp} aria-label="Replace with" placeholder="Replace with…" value={repl} onChange={e => setRepl(e.target.value)} />
          <label style={{ fontSize: 12.5 }}><input type="checkbox" checked={cs} onChange={e => setCs(e.target.checked)} /> Match case</label>
          <label style={{ fontSize: 12.5 }}><input type="checkbox" checked={ww} onChange={e => setWw(e.target.checked)} /> Whole word</label>
          <span style={{ fontSize: 12.5, color: '#5c4510', minWidth: 90 }}>{find.trim() ? `${totalHits} match${totalHits === 1 ? '' : 'es'}${hits.length ? ` · ${(((hitIdx % hits.length) + hits.length) % hits.length) + 1}/${hits.length} boxes` : ''}` : ''}</span>
          <button type="button" style={btn(false, true)} onClick={() => setHitIdx(i => i - 1)} disabled={!hits.length}>↑</button>
          <button type="button" style={btn(false, true)} onClick={() => setHitIdx(i => i + 1)} disabled={!hits.length}>↓ Next</button>
          {edit && <><button type="button" style={btn(false, true)} onClick={() => doReplace(false)} disabled={!cur}>Replace</button><button type="button" style={{ ...btn(false, true), background: '#fff6dc', borderColor: '#b8923a' }} onClick={() => doReplace(true)} disabled={!hits.length}>Replace all</button></>}
          <button type="button" style={btn(false, true)} onClick={() => setFindOpen(false)} aria-label="Close find">✕</button>
        </div>
      )}
      {/* ruler */}
      {style.ruler && (
        <div aria-hidden="true" style={{ height: 20, background: eye ? '#16201b' : '#f1f3f7', borderBottom: '1px solid #cdd5e3', overflow: 'hidden', position: 'relative', flex: 'none' }}>
          <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', width: rulerW, height: 20, background: `repeating-linear-gradient(90deg,#6b7a93 0 1px,transparent 1px ${10 * MM * scale}px)`, backgroundSize: `${10 * MM * scale}px 8px`, backgroundRepeat: 'repeat-x', backgroundPosition: 'bottom left' }}>
            <div style={{ position: 'absolute', left: 0, width: g.margin * scale, top: 0, bottom: 0, background: 'rgba(107,122,147,.25)' }} /><div style={{ position: 'absolute', right: 0, width: g.margin * scale, top: 0, bottom: 0, background: 'rgba(107,122,147,.25)' }} />
            {Array.from({ length: Math.floor(pm.w / 20) + 1 }, (_, i) => <span key={i} style={{ position: 'absolute', left: i * 20 * MM * scale + 2, top: 0, fontSize: 9, color: '#445' }}>{i * 2}</span>)}
          </div>
        </div>
      )}
      {/* desk */}
      <div ref={wrap} onScroll={onScroll} style={{ flex: 1, overflow: 'auto', padding: 12, position: 'relative' }}>
        <div style={{ width: (g.pageW * cols + GAP * (cols - 1)) * scale, margin: '0 auto', height: Math.max(1, rows * (g.pageH + GAP) * scale - GAP * scale) }}>
          <div ref={pagesRef} style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: g.pageW * cols + GAP * (cols - 1), display: 'grid', gridTemplateColumns: `repeat(${cols}, ${g.pageW}px)`, gap: GAP }}>
            {pages.map((pg, pi) => (
              <div className="wp-sheet" key={pi} data-page={pi + 1}>
                {style.border && <div style={{ position: 'absolute', inset: g.margin * 0.4, border: '1.2px solid #333', pointerEvents: 'none' }} />}
                {style.watermark && <div className="wp-wm">{style.watermark}</div>}
                <div className="wp-run">{style.header || title}</div>
                {pi === 0 && <div className="wp-ban" style={{ position: 'absolute', left: g.margin, right: g.margin, top: g.margin + g.header, height: BANNER_H - 14, margin: 0 }}>{title}</div>}
                <div className="wp-body" style={pi === 0 ? { top: g.margin + g.header + BANNER_H, height: g.bodyH - BANNER_H } : undefined}>
                  {pg.cols.map((idxs, ci) => <div className="wp-col" key={ci}>{renderBlocks(idxs)}</div>)}
                </div>
                <div className="wp-no">{[style.footer, pageText(pi)].filter(Boolean).join('   ·   ')}</div>
              </div>
            ))}
          </div>
        </div>
        {!list.length && <div style={{ position: 'absolute', left: 0, right: 0, top: 120, textAlign: 'center', color: '#6b7a93', fontSize: 13, pointerEvents: 'none' }}>Start typing a question — it appears here as a page.</div>}
      </div>
      {/* hidden: where the blocks are measured, at the real column width */}
      <div ref={meas} aria-hidden="true" style={{ position: 'absolute', left: -99999, top: 0, width: g.colW, visibility: 'hidden', pointerEvents: 'none' }}>
        {list.map((c, i) => <div key={c.id} style={{ fontFamily: FONTS.find(f => f[0] === style.font)?.[1], fontSize: style.size + 'pt', lineHeight: style.line, width: g.colW, display: 'flow-root' }}><Block c={c} no={startNo + i} edit={false} showAns={showAns} optMode={style.opts} onEdit={() => {}} lastPassage={i && String(list[i - 1].passage || '').trim()} /></div>)}
      </div>
      {/* status bar, like Word's */}
      <div style={{ background: '#2f5aa3', color: '#fff', fontSize: 12, padding: '4px 12px', display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <span>Page {pageNo} of {total}</span><span>{wc.questions} question{wc.questions === 1 ? '' : 's'}</span><span>{wc.words} words</span><span>{style.paper} · {style.orient === 'landscape' ? 'Landscape' : 'Portrait'}</span><span>{style.zoom}%</span>
        <span style={{ marginLeft: 'auto', opacity: .95 }}>{msg || (edit ? 'Click any text to edit it on the page' : 'Preview')}</span>
      </div>
      {eqOpen && <EquationEditor initial="" isMobile={isMobile} onClose={() => setEqOpen(false)} onInsert={t => { setEqOpen(false); const x = eqTarget.current; if (x) x.push(x.v.slice(0, x.s) + t + x.v.slice(x.e)) }} />}
    </div>
  )
}
