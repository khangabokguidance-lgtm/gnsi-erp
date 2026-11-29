// WordPreview.jsx — the question preview that works like Microsoft Word: real A4 pages on a grey desk (margins, running header, page numbers),
// click any text on a page to edit it in place, a ribbon for font / size / bold / italic / alignment / spacing / columns / margins / zoom,
// print, and "Open in Word" (a real .docx). Used by the cards editor and the full-screen question editor.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PX } from './premiumUI'
import { mathToHtml, mathPlain, MATH_CSS, pictureOf, withPictureRaw, withoutPictureRaw } from './lib/mathText'
import { FONTS, WP_DEFAULTS, readStyle, geometry, paginate, optionLayout, sheetCss, PAGE_MM, MM } from './lib/wordLayout'

const KEY = 'wp-style-v1'
const BANNER_H = 40, GAP = 24
const isFilled = c => String(c.question || '').trim() || ['a', 'b', 'c', 'd'].some(k => String(c[k] || '').trim())

// One piece of text on a page. Rendered as it prints; click it (when editable) and it opens as its source text in place — maths markup
// like \frac{3}{4} becomes visible and editable, and turns back into a fraction when you click away.
function Ed({ value, onChange, edit, placeholder, keep = '' }) {
  const [on, setOn] = useState(false), ta = useRef(null)
  const raw = keep ? withoutPictureRaw(value) : String(value || '')
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = '0px'; el.style.height = el.scrollHeight + 'px' } })
  if (!edit) return raw.trim() ? <span dangerouslySetInnerHTML={{ __html: mathToHtml(keep ? withPictureRaw(raw, pictureOf(value)) : raw.trim()) }} /> : (placeholder ? <i style={{ color: '#9aa4b5' }}>{placeholder}</i> : null)
  if (!on) return <span tabIndex={0} role="textbox" aria-label={placeholder || 'Edit'} className="wp-ed" onClick={() => setOn(true)} onFocus={() => setOn(true)}
    dangerouslySetInnerHTML={{ __html: (raw.trim() || keep && pictureOf(value)) ? mathToHtml(keep ? withPictureRaw(raw, pictureOf(value)) : raw.trim()) : `<i style="color:#9aa4b5">${placeholder || 'Type here'}</i>` }} />
  return <textarea ref={ta} autoFocus rows={1} value={raw} spellCheck={false} className="wp-ta" onBlur={() => setOn(false)}
    onChange={e => onChange(keep ? withPictureRaw(e.target.value, pictureOf(value)) : e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); setOn(false) } }}
    style={{ width: keep ? Math.max(6, raw.length + 2) + 'ch' : '100%', maxWidth: '100%' }} />
}

function Block({ c, no, edit, showAns, optMode, onEdit, lastPassage }) {
  const opts = ['a', 'b', 'c', 'd'].map(k => ({ k, v: String(c[k] || '') }))
  const layout = optionLayout(opts.map(o => mathPlain(withoutPictureRaw(o.v)).length), optMode)
  const ok = String(c.question || '').trim() && opts.every(o => o.v.trim()) && c.ans
  const p = String(c.passage || '').trim()
  return (
    <div className="wp-q" data-id={c.id}>
      {p && p !== lastPassage && <div style={{ margin: '0 0 4px' }}><i><b>Read the following passage and answer the questions:</b></i><div style={{ textAlign: 'justify' }}>{p}</div></div>}
      <div className="qt"><b className="qn">{no}.</b><span style={{ flex: 1 }}><Ed value={c.question} edit={edit} onChange={v => onEdit(c.id, { question: v })} placeholder="Type the question" /></span></div>
      {c.image ? <div style={{ textAlign: 'center', margin: '4px 0' }}><img src={c.image} alt="Figure" /></div> : null}
      <div className={'wp-o ' + layout}>
        {opts.map(o => { const right = showAns && String(c.ans || '').toUpperCase() === o.k.toUpperCase()
          return <span key={o.k} className={right ? 'wp-ok' : ''}>
            <span onClick={edit ? () => onEdit(c.id, { ans: right ? '' : o.k.toUpperCase() }) : undefined} title={edit ? 'Click to mark this as the correct answer' : undefined} style={{ cursor: edit ? 'pointer' : 'default' }}>({o.k}) </span>
            <Ed value={o.v} keep="pic" edit={edit} onChange={v => onEdit(c.id, { [o.k]: v })} placeholder={'Option ' + o.k.toUpperCase()} />
          </span> })}
      </div>
      {showAns && (c.exp || c.topic) ? <div style={{ margin: '3px 0 0 28px', fontSize: '.82em', fontFamily: 'system-ui,sans-serif', color: '#5d6b82' }}>{[c.topic, c.exp].filter(Boolean).join(' · ')}</div> : null}
      {!ok && <div className="wp-warn">⚠ Incomplete — won't upload until fixed</div>}
    </div>
  )
}

export default function WordPreview({ cards = [], startNo = 1, title = 'Questions', showAns = false, onShowAns, onEdit, institute = '', isMobile = false, fit = true }) {
  const [style, setStyle] = useState(() => { try { return readStyle(localStorage.getItem(KEY)) } catch { return WP_DEFAULTS } })
  const [autoFit, setAutoFit] = useState(fit)
  const [heights, setHeights] = useState([]), [pageNo, setPageNo] = useState(1), [msg, setMsg] = useState('')
  const wrap = useRef(null), meas = useRef(null), pagesRef = useRef(null)
  const list = useMemo(() => cards.filter(isFilled), [cards])
  const g = useMemo(() => geometry(style), [style])
  const edit = !!onEdit
  const setS = patch => { setAutoFit(false); setStyle(s => { const n = readStyle({ ...s, ...patch }); try { localStorage.setItem(KEY, JSON.stringify(n)) } catch { /* private mode */ } return n }) }

  // fit the page to the width of the panel
  useLayoutEffect(() => {
    if (!autoFit || !wrap.current) return
    const w = wrap.current.clientWidth - 24; if (w > 0) setStyle(s => ({ ...s, zoom: Math.max(40, Math.min(150, Math.floor(w / g.pageW * 100))) }))
  }, [autoFit, g.pageW])
  useEffect(() => { if (!autoFit || !wrap.current) return; const ro = new ResizeObserver(() => { const w = wrap.current.clientWidth - 24; if (w > 0) setStyle(s => ({ ...s, zoom: Math.max(40, Math.min(150, Math.floor(w / g.pageW * 100))) })) }); ro.observe(wrap.current); return () => ro.disconnect() }, [autoFit, g.pageW])

  // measure every block at the real column width, then cut the pages
  const sig = list.map(c => [c.question, c.a, c.b, c.c, c.d, c.exp, c.topic, c.passage, c.image ? c.image.length : 0, showAns ? c.ans : ''].join('\u0001')).join('\u0002') + style.font + style.size + style.line + style.cols + style.margin + style.opts + style.boldQ + style.italicOpts + style.align
  const measure = useCallback(() => {
    const el = meas.current; if (!el) return
    const hs = [...el.children].map(ch => { const cs = getComputedStyle(ch); return Math.ceil(ch.getBoundingClientRect().height + parseFloat(cs.marginBottom || 0)) })
    setHeights(old => (old.length === hs.length && old.every((x, i) => x === hs[i]) ? old : hs))
  }, [])
  useLayoutEffect(() => { measure() }, [sig, measure])
  useEffect(() => { const el = meas.current; if (!el) return; const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect() }, [measure])
  const pages = useMemo(() => paginate(heights.length === list.length ? heights : list.map(() => 60), g.bodyH, style.cols, BANNER_H), [heights, list, g.bodyH, style.cols])

  const scale = style.zoom / 100, total = pages.length
  const onScroll = e => { const el = e.currentTarget, per = (g.pageH + GAP) * scale; setPageNo(Math.max(1, Math.min(total, Math.floor((el.scrollTop + el.clientHeight / 2) / per) + 1))) }
  const emit = (id, patch) => onEdit?.(id, patch)

  const print = () => {
    document.activeElement?.blur?.()
    setTimeout(() => {
      const html = pagesRef.current?.innerHTML || ''
      const w = window.open('', '_blank'); if (!w) return setMsg('Allow pop-ups to print')
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/</g, '&lt;')}</title><style>${sheetCss(style)}${MATH_CSS}@page{size:A4;margin:0}html,body{margin:0;background:#fff}.wp-sheet{box-shadow:none!important;margin:0!important;page-break-after:always;break-after:page;overflow:hidden}.wp-sheet:last-child{page-break-after:auto}.wp-ok{background:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${html}<script>window.onload=function(){window.print()}</script></body></html>`)
      w.document.close()
    }, 50)
  }
  const word = async () => {
    setMsg('Making the Word file…')
    try {
      const [{ buildQuestionsDocx }, { downloadDocx }] = await Promise.all([import('./lib/questionsDocx'), import('./lib/missionSainikDocx')])
      downloadDocx(title.replace(/\s+/g, '_'), await buildQuestionsDocx({ title, cards: list, startNo, showAns, style, institute }))
      setMsg('✅ Word file downloaded — open it in Word.')
    } catch (e) { setMsg('❌ ' + (e?.message || 'Could not make the Word file.')) }
  }

  const btn = (on, wide) => ({ minWidth: wide ? 0 : 30, height: 30, padding: '0 9px', borderRadius: 7, border: `1px solid ${on ? '#2f5aa3' : '#c9d3e3'}`, background: on ? '#dbe7fb' : '#fff', fontSize: 13, cursor: 'pointer', color: '#13233f' })
  const sel = { height: 30, borderRadius: 7, border: '1px solid #c9d3e3', background: '#fff', fontSize: 13, padding: '0 6px', color: '#13233f' }
  const grp = (label, kids) => <div style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: '4px 10px', borderRight: '1px solid #d5ddeb' }}><div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>{kids}</div><div style={{ fontSize: 10, color: '#6b7a93', textAlign: 'center' }}>{label}</div></div>

  const renderBlocks = (idxs, startI) => { let last = ''; return idxs.map(i => { const c = list[i], el = <Block key={c.id} c={c} no={startNo + i} edit={edit} showAns={showAns} optMode={style.opts} onEdit={emit} lastPassage={last} />; last = String(c.passage || '').trim(); return el }) }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 360, background: '#e6e9ef', borderRadius: 10, overflow: 'hidden', border: '1px solid #cdd5e3' }}>
      <style>{sheetCss(style)}{MATH_CSS}{`.wp-ed{cursor:text;border-radius:3px;outline:1px dashed transparent;outline-offset:1px}.wp-ed:hover{outline-color:#b8923a;background:rgba(232,195,90,.14)}.wp-ta{font:inherit;line-height:inherit;color:inherit;border:1px solid #b8923a;border-radius:4px;background:#fffbea;padding:0 3px;resize:none;overflow:hidden;box-sizing:content-box;display:inline-block;vertical-align:top}`}</style>
      {/* ribbon */}
      <div role="toolbar" aria-label="Page formatting" style={{ background: '#f3f6fb', borderBottom: '1px solid #cdd5e3', display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' }}>
        {grp('Font', <>
          <select style={{ ...sel, minWidth: 120 }} aria-label="Font" value={style.font} onChange={e => setS({ font: e.target.value })}>{FONTS.map(f => <option key={f[0]}>{f[0]}</option>)}</select>
          <select style={sel} aria-label="Font size" value={style.size} onChange={e => setS({ size: Number(e.target.value) })}>{[9, 10, 11, 12, 13, 14, 16, 18].map(n => <option key={n} value={n}>{n}</option>)}</select>
          <button type="button" style={{ ...btn(style.boldQ), fontWeight: 800 }} aria-pressed={style.boldQ} title="Bold questions" onClick={() => setS({ boldQ: !style.boldQ })}>B</button>
          <button type="button" style={{ ...btn(style.italicOpts), fontStyle: 'italic' }} aria-pressed={style.italicOpts} title="Italic options" onClick={() => setS({ italicOpts: !style.italicOpts })}>I</button></>)}
        {grp('Paragraph', <>
          <button type="button" style={btn(style.align === 'left')} aria-pressed={style.align === 'left'} title="Align left" onClick={() => setS({ align: 'left' })}>☰</button>
          <button type="button" style={btn(style.align === 'justify')} aria-pressed={style.align === 'justify'} title="Justify" onClick={() => setS({ align: 'justify' })}>≣</button>
          <select style={sel} aria-label="Line spacing" value={style.line} onChange={e => setS({ line: Number(e.target.value) })}>{[1, 1.15, 1.3, 1.5, 2].map(n => <option key={n} value={n}>Line {n}</option>)}</select></>)}
        {grp('Page', <>
          <select style={sel} aria-label="Margins" value={style.margin} onChange={e => setS({ margin: e.target.value })}><option value="narrow">Narrow margins</option><option value="normal">Normal margins</option><option value="wide">Wide margins</option></select>
          <select style={sel} aria-label="Columns" value={style.cols} onChange={e => setS({ cols: Number(e.target.value) })}><option value={1}>1 column</option><option value={2}>2 columns</option></select>
          <select style={sel} aria-label="Option layout" value={style.opts} onChange={e => setS({ opts: e.target.value })}><option value="auto">Options: auto</option><option value="four">4 in a row</option><option value="two">2 × 2</option><option value="one">1 per line</option></select></>)}
        {grp('View', <>
          <button type="button" style={btn(false)} aria-label="Zoom out" onClick={() => setS({ zoom: style.zoom - 10 })}>−</button>
          <span style={{ minWidth: 40, textAlign: 'center', fontSize: 12.5 }}>{style.zoom}%</span>
          <button type="button" style={btn(false)} aria-label="Zoom in" onClick={() => setS({ zoom: style.zoom + 10 })}>＋</button>
          <button type="button" style={btn(autoFit, true)} aria-pressed={autoFit} title="Fit the page to the width" onClick={() => setAutoFit(true)}>Fit</button>
          {onShowAns && <label style={{ fontSize: 12.5, display: 'inline-flex', gap: 5, alignItems: 'center' }}><input type="checkbox" checked={showAns} onChange={e => onShowAns(e.target.checked)} />Answers</label>}</>)}
        {grp('Share', <>
          <button type="button" style={{ ...btn(false, true), borderColor: '#b8923a', background: '#fff6dc', fontWeight: 700 }} onClick={word}>W Open in Word</button>
          <button type="button" style={btn(false, true)} onClick={print}>🖨 Print</button></>)}
      </div>
      {/* desk */}
      <div ref={wrap} onScroll={onScroll} style={{ flex: 1, overflow: 'auto', padding: 12, position: 'relative' }}>
        <div style={{ width: g.pageW * scale, margin: '0 auto', height: total * (g.pageH + GAP) * scale - GAP * scale }}>
          <div ref={pagesRef} style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: g.pageW, display: 'grid', gap: GAP }}>
            {pages.map((pg, pi) => (
              <div className="wp-sheet" key={pi} data-page={pi + 1}>
                <div className="wp-run">{title}</div>
                {pi === 0 && <div className="wp-ban" style={{ position: 'absolute', left: g.margin, right: g.margin, top: g.margin + g.header, height: BANNER_H - 14, margin: 0 }}>{title}</div>}
                <div className="wp-body" style={pi === 0 ? { top: g.margin + g.header + BANNER_H, height: g.bodyH - BANNER_H } : undefined}>
                  {pg.cols.map((idxs, ci) => <div className="wp-col" key={ci}>{renderBlocks(idxs)}</div>)}
                </div>
                <div className="wp-no">Page {pi + 1} of {total}</div>
              </div>
            ))}
          </div>
        </div>
        {!list.length && <div style={{ position: 'absolute', left: 0, right: 0, top: 120, textAlign: 'center', color: '#6b7a93', fontSize: 13, pointerEvents: 'none' }}>Start typing a question — it appears here as a Word page.</div>}
      </div>
      {/* hidden: where the blocks are measured, at the real column width */}
      <div ref={meas} aria-hidden="true" style={{ position: 'absolute', left: -99999, top: 0, width: g.colW, visibility: 'hidden', pointerEvents: 'none' }}>
        {list.map((c, i) => <div key={c.id} style={{ fontFamily: FONTS.find(f => f[0] === style.font)?.[1], fontSize: style.size + 'pt', lineHeight: style.line, width: g.colW, display: 'flow-root' }}><Block c={c} no={startNo + i} edit={false} showAns={showAns} optMode={style.opts} onEdit={() => {}} lastPassage={i && String(list[i - 1].passage || '').trim()} /></div>)}
      </div>
      {/* status bar, like Word's */}
      <div style={{ background: '#2f5aa3', color: '#fff', fontSize: 12, padding: '4px 12px', display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        <span>Page {pageNo} of {total}</span><span>{list.length} question{list.length === 1 ? '' : 's'}</span><span>{PAGE_MM.w} × {PAGE_MM.h} mm</span>
        <span style={{ marginLeft: 'auto', opacity: .95 }}>{msg || (edit ? 'Click any text to edit it on the page' : 'Preview')}</span>
      </div>
    </div>
  )
}
