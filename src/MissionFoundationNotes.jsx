// Mission Foundation — study material written in the portal. Teachers type notes in a simple markup
// (headings, lists, tables, callouts, maths, figures), watch them as a printed page, and save them with the
// subject and test they are for. Saved notes are printable and editable; files and links are still possible
// from the "Attach a file or link" side of the Study material screen.
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { MATH_TOOLS } from './MultiQuestionAdder'
import { figFromFile } from './lib/figImage'
import { figureLine } from './lib/materialMarkup'
import { renderMaterial, MATERIAL_CSS, wordCount, materialDocHtml, FONTS } from './lib/materialMarkup'
import { MATH_CSS } from './lib/mathText'
import { printPremium, logoSrc } from './lib/printPremium'
import { fitToPages } from './lib/materialFit'
import { getInstitute } from './systemSettings'
import { MISSION_NAME, SUBJECTS } from './missionFoundationData'
import ScanFigure from './ScanFigure'
import { useSmartNotes } from './SmartNotes'

const T_MAT = 'mission_foundation_materials'
const DRAFT = 'mfm-draft:v1'
export const blankNote = { id: null, title: '', subject: '', test_id: '', body: '' }

const TEMPLATES = {
  'Chapter notes': '# Chapter title\n\n## Key ideas\n- Idea one\n- Idea two\n\n> Formula: area = \\frac{1}{2} \\times b \\times h\n\n## Worked example\n> Example: Find the area of a triangle with base 6 cm and height 4 cm.\n\nArea = \\frac{1}{2} \\times 6 \\times 4 = 12 cm^2\n\n## Remember\n- Write the unit in the answer.\n',
  'Formula sheet': '# Formula sheet\n\n| Shape | Area | Perimeter |\n|---|---|---|\n| Square | a^2 | 4a |\n| Rectangle | l \\times b | 2(l + b) |\n| Triangle | \\frac{1}{2} b h | a + b + c |\n',
  'Worksheet': '# Practice worksheet\n\nName: ____________   Date: ________\n\n## Section A — Short answers\n1. ______________________________\n2. ______________________________\n3. ______________________________\n\n## Section B — Solve\n1. ______________________________\n',
}

const load = () => { try { return JSON.parse(localStorage.getItem(DRAFT)) } catch { return null } }
const store = v => { try { v ? localStorage.setItem(DRAFT, JSON.stringify(v)) : localStorage.removeItem(DRAFT) } catch { /* private mode */ } }
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

// The page a note prints on: title block, then the rendered notes.
export function noteHtml(n, tests, by) {
  const test = (tests || []).find(t => t.id === n.test_id)
  const meta = [n.subject || 'All subjects', test ? (test.title || 'Test ' + test.test_no) : '', by].filter(Boolean).join(' · ')
  return `<style>${MATH_CSS}${MATERIAL_CSS}</style><div class="title">${esc(n.title || 'Study material')}</div><div class="sub">${esc(meta)}</div><div class="md">${renderMaterial(n.body || '')}</div>`
}
// Page layout the teacher chose (kept on this device): columns, space saver and font. The default keeps the usual letterhead print.
const LAYOUT = 'mfn-layout:v1'
const DEFAULT_LAYOUT = { columns: 1, saver: false, font: 'serif' }
export const loadLayout = () => { try { return { ...DEFAULT_LAYOUT, ...JSON.parse(localStorage.getItem(LAYOUT)) } } catch { return DEFAULT_LAYOUT } }
const saveLayout = l => { try { localStorage.setItem(LAYOUT, JSON.stringify(l)) } catch { /* private mode */ } }
const isDefaultLayout = l => l.columns === 1 && !l.saver && l.font === 'serif' && !l.size
export const printNote = (n, tests, by, layout = loadLayout()) => {
  if (isDefaultLayout(layout)) return printPremium(noteHtml(n, tests, by), { title: n.title || 'Study material', institute: getInstitute(), docLabel: `${MISSION_NAME} · Study material`, official: true })
  // 2 columns / space saver / another font: an A4 sheet with narrow margins, built like the Sainik study-material print
  const test = (tests || []).find(t => t.id === n.test_id)
  const w = window.open('', '_blank'); if (!w) return alert('Allow pop-ups to print.')
  const doc = materialDocHtml({ title: n.title || 'Study material', body: n.body || '', subject: n.subject || '', test_no: test?.test_no || 0, uploaded_by: by || '' },
    { institute: getInstitute()?.name, logo: logoSrc(getInstitute()), tagline: `${MISSION_NAME} · Study material`, paper: 'a4', columns: layout.columns, compact: layout.saver, size: layout.size || (layout.saver ? 11 : 13), margin: layout.margin || (layout.saver ? 'narrow' : 'normal'), header: layout.header || (layout.saver ? 'compact' : 'full'), smallFigs: !!layout.smallFigs, font: layout.font, auto: true }, MATH_CSS + MATERIAL_CSS)
  w.document.write(doc); w.document.close()
}

export default function NotesStudio({ tests, me, editing, onSaved, flash }) {
  const [d, setD] = useState(() => editing ? { ...blankNote, ...editing } : (load() || blankNote))
  const [busy, setBusy] = useState(false)
  const [scan, setScan] = useState(false)
  const [view, setView] = useState('write')   // phones show one pane at a time: write | page
  const [layout, setLayoutState] = useState(loadLayout)
  const setLayout = f => setLayoutState(l => { const n = typeof f === 'function' ? f(l) : f; saveLayout(n); return n })
  const ta = useRef(null)
  const set = patch => setD(x => ({ ...x, ...patch }))

  // keep an unsaved draft on this device (new notes only)
  useEffect(() => {
    if (editing) return undefined
    const t = setTimeout(() => store(d.title || d.body ? d : null), 600)
    return () => clearTimeout(t)
  }, [d, editing])

  // "Fit in N pages": try layouts from the roomiest to the tightest (A4) until the printed notes take at most N pages
  const [fitting, setFitting] = useState(false)
  const fitIn = async n => {
    if (!d.body.trim()) return flash('Write something first.', true)
    setFitting(true)
    const test = (tests || []).find(t => t.id === d.test_id)
    const m = { title: d.title || 'Study material', body: d.body, subject: d.subject || '', test_no: test?.test_no || 0, uploaded_by: me || '' }
    const r = await fitToPages(m, { institute: getInstitute()?.name, tagline: `${MISSION_NAME} · Study material`, paper: 'a4', font: layout.font }, n, MATH_CSS + MATERIAL_CSS)
    setFitting(false)
    if (!r) return flash('Could not measure the pages. Try again.', true)
    setLayout(l => ({ ...l, columns: r.step.columns, saver: r.step.compact, size: r.step.size, margin: r.step.margin, header: r.step.header, smallFigs: !!r.step.smallFigs }))
    if (r.fits) flash(`Fits in ${r.pages} page${r.pages === 1 ? '' : 's'}.`)
    else flash(`Even the tightest layout needs ${r.pages} pages. Shorten the text or remove pictures to reach ${n}.`, true)
  }
  const html = useMemo(() => renderMaterial(d.body || ''), [d.body])
  const smart = useSmartNotes({ body: d.body, setBody: t => set({ body: t }), flash })

  const edit = fn => {
    const el = ta.current, v = d.body, a = el?.selectionStart ?? v.length, b = el?.selectionEnd ?? a
    const r = fn(v, a, b)
    set({ body: r.text })
    setTimeout(() => { try { el?.focus(); el?.setSelectionRange(r.start, r.start) } catch { /* gone */ } }, 0)
  }
  const insertAt = (txt, caret) => edit((v, a, b) => ({ text: v.slice(0, a) + txt + v.slice(b), start: a + (caret ?? txt.length) }))
  const insertBlock = txt => edit((v, a) => { const pre = a > 0 && v[a - 1] !== '\n' ? '\n' : ''; return { text: v.slice(0, a) + pre + txt + '\n' + v.slice(a), start: a + pre.length + txt.length + 1 } })
  const applyTemplate = name => { if (d.body.trim() && !window.confirm('Replace what you have typed with this template?')) return; set({ body: TEMPLATES[name] }) }
  const addFigure = async file => { try { insertBlock(figureLine(await figFromFile(file, { maxW: 640, quality: 0.8 }), '')) } catch (e) { flash(e.message, true) } }

  const save = async () => {
    if (!d.title.trim()) return flash('Give the notes a title.', true)
    if (!d.body.trim()) return flash('Write something first.', true)
    setBusy(true)
    const row = { title: d.title.trim(), subject: d.subject || null, test_id: d.test_id || null, body: d.body }
    const { error } = d.id
      ? await supabase.from(T_MAT).update({ ...row, updated_at: new Date().toISOString() }).eq('id', d.id)
      : await supabase.from(T_MAT).insert({ ...row, uploaded_by: me || 'Staff' })
    setBusy(false)
    if (error) return flash(/body|updated_at|column/i.test(error.message) ? 'Run migration 20261221 (study notes) in Supabase first. ' + error.message : 'Not saved: ' + error.message, true)
    store(null); flash(d.id ? 'Notes updated.' : 'Notes saved.'); setD(blankNote); onSaved?.()
  }

  const tb = { padding: '6px 10px', borderRadius: 8, border: `1px solid ${PX.line}`, background: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }
  const field = { width: '100%', boxSizing: 'border-box' }
  return (
    <PremiumCard title={d.id ? 'Edit notes' : 'Write study material'} subtitle="Type the notes here — headings, lists, tables, formulas and pictures — and see the printed page beside them. Nothing to upload."
      right={<div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {d.id && <button type="button" className="px-btn ghost" onClick={() => { setD(blankNote); onSaved?.(true) }}>Cancel</button>}
        <button type="button" className="px-btn ghost" disabled={!d.body.trim()} onClick={() => printNote(d, tests, me, layout)}>🖨 Print</button>
      </div>}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10, marginBottom: 12 }}>
        <label>Title<input className="px-input" style={field} value={d.title} onChange={e => set({ title: e.target.value })} placeholder="e.g. Fractions — chapter notes" /></label>
        <label>Subject<select className="px-input" style={field} value={d.subject} onChange={e => set({ subject: e.target.value })}><option value="">All subjects</option>{SUBJECTS.map(s => <option key={s.key}>{s.label}</option>)}</select></label>
        <label>For test<select className="px-input" style={field} value={d.test_id} onChange={e => set({ test_id: e.target.value })}><option value="">Any test</option>{tests.map(t => <option key={t.id} value={t.id}>{t.title || 'Test ' + t.test_no}</option>)}</select></label>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }} className="mfn-tools" role="toolbar" aria-label="Formatting">
        {Object.keys(TEMPLATES).map(n => <button key={n} type="button" style={{ ...tb, background: '#fffaf0', borderColor: '#e8d9aa' }} onClick={() => applyTemplate(n)}>{n}</button>)}
        <span style={{ width: 1, height: 22, background: PX.line }} aria-hidden="true" />
        <button type="button" style={tb} onClick={() => insertBlock('## Heading')}>H</button>
        <button type="button" style={tb} onClick={() => insertBlock('- Point')}>• List</button>
        <button type="button" style={tb} onClick={() => insertBlock('| Name | Value |\n|---|---|\n| One | 1 |\n| Two | 2 |')}>▦ Table</button>
        <button type="button" style={tb} onClick={() => insertBlock('> Note: ')}>💡 Box</button>
        <button type="button" style={tb} onClick={() => insertAt('**bold**', 2)}><b>B</b></button>
        <label style={{ ...tb, display: 'inline-flex', alignItems: 'center' }}>🖼 Picture<input type="file" accept="image/*" aria-label="Add a picture" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) addFigure(f) }} /></label>
        <button type="button" style={tb} onClick={() => setScan(true)}>📷 Scan</button>
      </div>
      <div style={{ display: 'flex', gap: 4, overflowX: 'auto', marginBottom: 8 }} className="mfn-tools" role="toolbar" aria-label="Maths symbols">
        {MATH_TOOLS.map(([l, t, c, title]) => <button key={title} type="button" title={title} aria-label={title} onMouseDown={e => e.preventDefault()} onClick={() => insertAt(t, c)} style={{ ...tb, minWidth: 34, flexShrink: 0, fontFamily: 'Georgia,serif', fontSize: 15 }}>{l}</button>)}
      </div>

      {smart.bar}
      <style>{`@media (max-width:760px){.mfn-tools button,.mfn-tools label{min-height:42px}.mfn-tools select{min-height:42px!important;font-size:16px!important}.mfn-seg button{min-height:42px!important}}.mfn-panes{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}.mfn-seg{display:none}@media (max-width:760px){.mfn-panes{grid-template-columns:minmax(0,1fr)}.mfn-seg{display:flex}.mfn-panes[data-view="write"] .mfn-page{display:none}.mfn-panes[data-view="page"] .mfn-write{display:none}}${MATH_CSS}${MATERIAL_CSS}`}</style>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }} className="mfn-tools" role="toolbar" aria-label="Page layout" data-ti-skip>
        <b style={{ fontSize: 12.5 }}>A4 page</b>
        <select aria-label="Columns" className="px-input" style={{ width: 'auto', padding: '5px 8px', fontSize: 12.5 }} value={layout.columns} onChange={e => setLayout(l => ({ ...l, columns: Number(e.target.value) }))}><option value={1}>1 column</option><option value={2}>2 columns</option></select>
        <select aria-label="Font" className="px-input" style={{ width: 'auto', padding: '5px 8px', fontSize: 12.5 }} value={layout.font} onChange={e => setLayout(l => ({ ...l, font: e.target.value }))}><option value="serif">Georgia</option><option value="times">Times</option><option value="sans">Arial</option><option value="narrow">Arial Narrow</option></select>
        <button type="button" aria-pressed={layout.saver} style={{ ...tb, background: layout.saver ? '#f6efdc' : '#fff', borderColor: layout.saver ? '#b8923a' : PX.line }} title="Tighter spacing and smaller text so more fits on a page" onClick={() => setLayout(l => ({ ...l, saver: !l.saver, size: undefined, margin: undefined, header: undefined, smallFigs: undefined }))}>{layout.saver ? '✓ ' : ''}Save space</button>
        <button type="button" style={{ ...tb, background: '#fffaf0', borderColor: '#e8d9aa' }} title="A4, 2 columns, Arial, save space" onClick={() => setLayout({ columns: 2, saver: true, font: 'sans' })}>⚡ 2 columns · save space</button>
        {[2, 3].map(n => <button key={n} type="button" disabled={fitting} style={{ ...tb, background: '#fff6dc', borderColor: '#e7d194' }} title={`Pick the roomiest A4 layout that prints in ${n} pages`} onClick={() => fitIn(n)}>{fitting ? 'Fitting…' : `🎯 Fit in ${n} pages`}</button>)}
      </div>
      <div className="mfn-seg" role="tablist" aria-label="Notes view" data-ti-skip style={{ gap: 6, marginBottom: 8 }}>
        {[['write', '✍ Write'], ['page', '📄 Printed page']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} style={{ ...tb, flex: 1, background: view === k ? '#e4ebf6' : '#fff', borderColor: view === k ? PX.navy : PX.line }}>{l}</button>)}
      </div>
      <div className="mfn-panes" data-view={view}>
        <div className="mfn-write">
          <textarea ref={ta} value={d.body} onChange={e => set({ body: e.target.value })} onPaste={smart.onPaste} aria-label="Notes" placeholder={'# Title\n\n## Heading\n- a point\n\n> Formula: area = \\frac{1}{2} \\times b \\times h'} spellCheck
            style={{ ...field, minHeight: 360, border: `1.5px solid ${PX.line}`, borderRadius: 12, padding: 12, fontSize: 15, lineHeight: 1.55, fontFamily: "'IBM Plex Mono',ui-monospace,Menlo,monospace", resize: 'vertical' }} />
          <div style={{ fontSize: 12, color: PX.sub, marginTop: 4 }}>{wordCount(d.body)} words · # heading · - list · | table | · &gt; note · **bold** · \frac{'{1}{2}'} fraction</div>
        </div>
        <div className="mfn-page" style={{ border: `1px solid ${PX.line}`, borderRadius: 12, background: '#fff', padding: 16, minHeight: 200, maxHeight: 520, overflow: 'auto' }}>
          {d.title && <div style={{ fontFamily: 'Georgia,serif', fontWeight: 700, fontSize: 18, color: '#132a4f', marginBottom: 2 }}>{d.title}</div>}
          <div style={{ fontSize: 12, color: PX.sub, marginBottom: 10 }}>{[d.subject || 'All subjects', MISSION_NAME].join(' · ')}</div>
          {d.body.trim() ? <div className={'md' + (layout.saver ? ' compact' : '')} style={{ fontFamily: FONTS[layout.font] || FONTS.serif, fontSize: layout.size || (layout.saver ? 12 : undefined), columnCount: layout.columns, columnGap: layout.columns > 1 ? 22 : undefined, columnRule: layout.columns > 1 ? '1px solid #dde1ea' : undefined }} dangerouslySetInnerHTML={{ __html: html }} /> : <div style={{ color: PX.sub, fontSize: 13.5 }}>The page appears here as you type.</div>}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <button type="button" className="px-btn gold" disabled={busy} style={{ minHeight: 46 }} onClick={save}>{busy ? 'Saving…' : d.id ? 'Update notes' : 'Save notes'}</button>
        {!d.id && (d.title || d.body) && <button type="button" className="px-btn ghost" onClick={() => { if (window.confirm('Clear everything you have typed?')) { setD(blankNote); store(null) } }}>Clear</button>}
        {!d.id && (d.title || d.body) && <span style={{ alignSelf: 'center', fontSize: 12, color: PX.sub }}>Draft kept on this device until you save.</span>}
      </div>
      {scan && <ScanFigure onDone={url => { setScan(false); insertBlock(figureLine(url, '')) }} onClose={() => setScan(false)} />}
    </PremiumCard>
  )
}
