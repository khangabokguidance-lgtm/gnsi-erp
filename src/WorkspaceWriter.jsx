// WorkspaceWriter.jsx — the word processor: TipTap editor on a Yjs document (offline copy + live co-editing through workspaceSync).
import { useEffect, useMemo, useRef, useState } from 'react'
import * as Y from 'yjs'
import { useEditor, EditorContent } from '@tiptap/react'
import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import Collaboration from '@tiptap/extension-collaboration'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import FontFamily from '@tiptap/extension-font-family'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { supabase } from './supabase'
import { WorkspaceSync } from './lib/workspaceSync'
import { cleanTitle } from './lib/workspaceDocs'
import { typeBmeiKey } from './meetei_mayek'
import { BmeiKeyboardToggle } from './BmeiKeyboard'
import { useBmeiKeyboard } from './useBmeiKeyboard'
import { NotoSansMeeteiMayek } from './NotoSansMeeteiMayek-normal.js'
import { BMEI04_BASE64 } from './bmei04_font_base64'
import { convertBmeiLine } from './lib/bmeiDetect'

// FontSize as a TextStyle attribute.
const FontSize = Extension.create({
  name: 'fontSize',
  addOptions() { return { types: ['textStyle'] } },
  addGlobalAttributes() {
    return [{ types: this.options.types, attributes: { fontSize: {
      default: null,
      parseHTML: el => el.style.fontSize || null,
      renderHTML: a => (a.fontSize ? { style: `font-size:${a.fontSize}` } : {}),
    } } }]
  },
  addCommands() {
    return { setFontSize: size => ({ chain }) => chain().setMark('textStyle', { fontSize: size }).run(),
             unsetFontSize: () => ({ chain }) => chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run() }
  },
})

// BMEI04 typing: while the keyboard switch is on, each key becomes its Meetei Mayek letter.
const bmeiExt = onRef => Extension.create({
  name: 'bmeiTyping',
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleTextInput(view, from, to, text) {
          if (!onRef.current || text.length !== 1) return false
          const { state } = view
          const marks = state.storedMarks || state.doc.resolve(from).marks()
          if (marks.some(m => m.type.name === 'textStyle' && /bmei04/i.test(m.attrs.fontFamily || ''))) return false   // legacy font: keep the letters, the font shows Mayek
          const $from = state.doc.resolve(from)
          const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼')
          const next = typeBmeiKey(before, text)
          if (next == null) return false
          let k = 0
          while (k < before.length && k < next.length && before[k] === next[k]) k++
          const start = from - (before.length - k)
          view.dispatch(state.tr.insertText(next.slice(k), start, to))
          return true
        },
      },
    })]
  },
})

const PAGE_H = 1122.5   // A4 height in CSS px
const PAGE_CSS = `@font-face{font-family:'Noto Sans Meetei Mayek';src:url(data:font/ttf;base64,${NotoSansMeeteiMayek}) format('truetype')}
@font-face{font-family:'Bmei04';src:url(data:font/ttf;base64,${BMEI04_BASE64}) format('truetype')}
.wsw{display:flex;flex-direction:column;height:calc(100vh - 80px);min-height:520px;background:#e9edf3;border-radius:10px;overflow:hidden;border:1px solid #d3d9e4;font-family:'Segoe UI',Calibri,sans-serif}
.wsw .tabs{display:flex;align-items:center;gap:2px;background:#f3f5f9;padding:4px 10px 0;border-bottom:1px solid #dfe4ec;flex-wrap:wrap}
.wsw .tabs .tab{border:0;background:transparent;font:inherit;font-size:14px;padding:7px 14px;cursor:pointer;color:#334155;border-bottom:3px solid transparent}
.wsw .tabs .tab.on{color:#2563eb;font-weight:700;border-bottom-color:#2563eb}
.wsw .tabs .file{font-weight:700;color:#1e3a5f}
.wsw .ribbon{display:flex;gap:0;align-items:stretch;background:#fff;margin:6px 8px;border-radius:10px;box-shadow:0 1px 5px rgba(15,23,42,.12);overflow-x:auto;min-height:86px}
.wsw .grp{display:flex;flex-direction:column;padding:6px 10px 2px;border-right:1px solid #e6eaf1;flex:none}.wsw .grp:last-child{border-right:0}
.wsw .grp .body{display:flex;flex-wrap:wrap;gap:4px;align-items:center;align-content:center;flex:1;max-width:340px}
.wsw .grp .nm{text-align:center;font-size:11.5px;color:#64748b;padding-top:2px}
.wsw .ribbon button,.wsw .ribbon select,.wsw .ribbon input[type=color]{font:inherit;font-size:13px;min-width:30px;height:30px;border:1px solid transparent;background:transparent;border-radius:6px;cursor:pointer;padding:0 7px;color:#1f2937}
.wsw .ribbon select{border-color:#d3d9e4;background:#fff}
.wsw .ribbon button:hover{background:#eef3fb}.wsw .ribbon button.on{background:#dbe7ff;color:#1d4ed8}.wsw .ribbon button:disabled{opacity:.4}
.wsw .ribbon button.big{height:62px;min-width:54px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:12px;line-height:1.15}.wsw .ribbon button.big i{font-style:normal;font-size:24px}
.wsw .ribbon input[type=color]{padding:0 2px;width:32px;border-color:#d3d9e4}
.wsw .ruler{height:20px;margin:0 auto;position:relative;background:#f7f9fc;border-bottom:1px solid #dfe4ec;flex:none;width:100%;overflow:hidden}
.wsw .ruler .in{position:absolute;top:3px;bottom:3px;left:50%;transform:translateX(-50%);background:#fff;border:1px solid #cbd5e1;background-image:repeating-linear-gradient(90deg,#94a3b8 0 1px,transparent 1px 37.8px)}
.wsw .desk{flex:1;overflow:auto;padding:18px 10px 60px;position:relative}
.wsw .paper{width:var(--pw);max-width:none;min-height:var(--ph);margin:0 auto;background:#fff;box-shadow:0 2px 14px rgba(15,23,42,.18);padding:var(--pm);box-sizing:border-box;zoom:var(--z);background-image:repeating-linear-gradient(to bottom,transparent 0 calc(var(--ph) - 2px),#c8d0dc calc(var(--ph) - 2px) var(--ph))}
.wsw .ProseMirror{outline:none;min-height:200mm;font-family:Calibri,Carlito,'Segoe UI','Noto Sans Meetei Mayek',sans-serif;font-size:12pt;line-height:1.5;color:#111}
.wsw .ProseMirror p.is-editor-empty:first-child::before{content:attr(data-placeholder);color:#9aa3b2;float:left;height:0;pointer-events:none}
.wsw .ProseMirror table{border-collapse:collapse;width:100%;margin:8px 0}.wsw .ProseMirror td,.wsw .ProseMirror th{border:1px solid #888;padding:4px 7px;vertical-align:top;min-width:40px}
.wsw .ProseMirror th{background:#f1f4f9}.wsw .ProseMirror .selectedCell{background:#dbe7ff}
.wsw .ProseMirror img{max-width:100%;height:auto}.wsw .ProseMirror a{color:#1d4ed8}
.wsw .ProseMirror ul[data-type=taskList]{list-style:none;padding-left:4px}.wsw .ProseMirror ul[data-type=taskList] li{display:flex;gap:6px}
.wsw .ProseMirror blockquote{border-left:3px solid #cbd5e1;margin:8px 0;padding-left:12px;color:#475569}
.wsw .ProseMirror pre{background:#f1f4f9;padding:8px 10px;border-radius:6px;font-family:Consolas,monospace;font-size:11pt}
.wsw .stat{font-size:12.5px;padding:5px 14px;background:#f3f5f9;border-top:1px solid #dfe4ec;display:flex;gap:16px;align-items:center;color:#334155;flex-wrap:wrap}
.wsw .stat input[type=range]{width:130px}
.wsw .fmenu{position:absolute;z-index:5;background:#fff;border:1px solid #d3d9e4;border-radius:10px;box-shadow:0 6px 22px rgba(15,23,42,.18);padding:6px;display:flex;flex-direction:column;min-width:230px}
.wsw .fmenu button{text-align:left;border:0;background:transparent;font:inherit;padding:9px 12px;border-radius:7px;cursor:pointer}.wsw .fmenu button:hover{background:#eef3fb}
@media(max-width:700px){.wsw .paper{padding:14px 12px!important;width:100%!important;min-height:0}}
@media print{@page{size:var(--pagesize);margin:0}body *{visibility:hidden}.wsw .paper,.wsw .paper *{visibility:visible}.wsw .paper{position:absolute;left:0;top:0;width:100%!important;box-shadow:none;zoom:1;background-image:none;min-height:0}.wsw .desk{overflow:visible}}`

const FONTS = ['Bmei04', 'Calibri', 'Arial', 'Times New Roman', 'Georgia', 'Verdana', 'Courier New', 'Noto Sans Meetei Mayek']
const SIZES = ['9pt', '10pt', '11pt', '12pt', '14pt', '16pt', '18pt', '24pt', '32pt']
const MARGINS = { Normal: 20, Narrow: 12, Wide: 30 }

export default function WorkspaceWriter({ doc, me, onBack, onTitle }) {
  const ydoc = useMemo(() => new Y.Doc(), [doc.id])
  const [status, setStatus] = useState('connecting')
  const [title, setTitle] = useState(doc.title)
  const [ready, setReady] = useState(false)
  const [words, setWords] = useState(0)
  const [tab, setTab] = useState('Home')
  const [menu, setMenu] = useState(false)
  const [landscape, setLandscape] = useState(false)
  const [margin, setMargin] = useState('Normal')
  const [zoom, setZoom] = useState(100)
  const [pages, setPages] = useState(1)
  const [rev, setRev] = useState(0)
  const { areaRef, kb } = useBmeiKeyboard()
  const bmeiOn = useRef(kb.on); bmeiOn.current = kb.on
  const syncRef = useRef(null)
  const saveText = useRef(null)
  const fileRef = useRef(null)
  const imgRef = useRef(null)
  const paperRef = useRef(null)

  useEffect(() => {
    const sync = new WorkspaceSync(supabase, doc.id, ydoc)
    syncRef.current = sync
    const off = sync.on(setStatus)
    sync.start().then(() => setReady(true))
    return () => { off(); sync.destroy() }
  }, [ydoc])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ history: false }),
      Collaboration.configure({ document: ydoc }),
      Underline, TextStyle, Color, Highlight.configure({ multicolor: true }), FontFamily, FontSize, Subscript, Superscript,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({ resizable: true }), TableRow, TableHeader, TableCell,
      Image.configure({ inline: false }), Link.configure({ openOnClick: false, autolink: true }),
      TaskList, TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: 'Start typing…' }),
      bmeiExt(bmeiOn),
    ],
    onTransaction: () => setRev(r => r + 1),
    onUpdate: ({ editor: ed }) => {
      setWords(ed.getText().trim().split(/\s+/).filter(Boolean).length)
      clearTimeout(saveText.current)
      saveText.current = setTimeout(() => {
        supabase.from('workspace_docs').update({ body_text: ed.getText().slice(0, 200000), updated_by: me, updated_at: new Date().toISOString() }).eq('id', doc.id).then(() => {})
      }, 2500)
    },
  }, [ydoc])

  const pw = landscape ? 297 : 210, ph = landscape ? 210 : 297
  const phPx = landscape ? 793.7 : PAGE_H
  useEffect(() => {
    const el = paperRef.current; if (!el) return
    const calc = () => setPages(Math.max(1, Math.ceil((el.scrollHeight - 2) / phPx)))
    calc()
    const ro = new ResizeObserver(calc); ro.observe(el)
    return () => ro.disconnect()
  }, [ready, phPx])

  const rename = async () => {
    const t = cleanTitle(title); setTitle(t)
    if (t === doc.title) return
    await supabase.from('workspace_docs').update({ title: t, updated_by: me, updated_at: new Date().toISOString() }).eq('id', doc.id)
    onTitle?.(t)
  }
  const importDocx = async f => {
    if (!f || !editor) return
    const mammoth = await import('mammoth/mammoth.browser')
    const { value } = await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() })
    editor.chain().focus().insertContent(value).run()
  }
  const addImage = f => {
    if (!f || !editor) return
    if (f.size > 3 * 1024 * 1024) { alert('Pick an image under 3 MB.'); return }
    const r = new FileReader()
    r.onload = () => editor.chain().focus().setImage({ src: r.result }).run()
    r.readAsDataURL(f)
  }
  const exportDocx = async () => {
    const { exportDocx: run } = await import('./lib/workspaceDocx')
    await run(editor.getJSON(), cleanTitle(title))
  }
  const setLink = () => {
    const prev = editor.getAttributes('link').href || ''
    const url = window.prompt('Link address (empty removes the link)', prev)
    if (url === null) return
    if (url === '') editor.chain().focus().extendMarkRange('link').unsetLink().run()
    else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  }
  // Text typed in the legacy Bmei04 font → real Unicode Meetei Mayek (selection, or the whole document when nothing is selected).
  const toUnicode = () => {
    if (!editor) return
    const { state, view } = editor
    const sel = state.selection
    const from = sel.empty ? 0 : sel.from, to = sel.empty ? state.doc.content.size : sel.to
    const hits = []
    state.doc.nodesBetween(from, to, (n, pos) => {
      if (!n.isText) return
      const m = n.marks.find(x => x.type.name === 'textStyle' && /bmei04/i.test(x.attrs.fontFamily || ''))
      if (!m) return
      const a = Math.max(pos, from), b = Math.min(pos + n.nodeSize, to)
      hits.push({ a, b, m })
    })
    if (!hits.length) { alert('No text in the Bmei04 font to convert.'); return }
    let tr = state.tr
    for (const h of hits.reverse()) {
      const txt = state.doc.textBetween(h.a, h.b)
      const rest = h.m.type.create({ ...h.m.attrs, fontFamily: null })
      tr = tr.replaceWith(h.a, h.b, state.schema.text(convertBmeiLine(txt), [rest]))
    }
    view.dispatch(tr)
  }

  const B = ({ on, cmd, children, t, disabled, big }) => (
    <button type="button" className={(on ? 'on ' : '') + (big ? 'big' : '')} title={t} disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={cmd}>{children}</button>
  )
  const G = ({ name, children }) => <div className="grp"><div className="body">{children}</div><div className="nm">{name}</div></div>
  const e = editor
  const ts = e?.getAttributes('textStyle') || {}
  const stLabel = { online: '● Saved & live', offline: '○ Offline — saved on this device', connecting: '… Connecting' }[status]
  const vars = { '--pw': pw + 'mm', '--ph': ph + 'mm', '--pm': MARGINS[margin] + 'mm', '--z': zoom / 100, '--pagesize': `A4 ${landscape ? 'landscape' : 'portrait'}` }
  const curPage = 1
  void rev, void curPage

  return (
    <div ref={areaRef} style={{ position: 'relative' }}>
      <style>{PAGE_CSS}</style>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={onBack} style={{ border: '1px solid #d3d9e4', background: '#fff', borderRadius: 8, padding: '6px 12px', fontWeight: 700, cursor: 'pointer' }}>← Files</button>
        <input value={title} onChange={ev => setTitle(ev.target.value)} onBlur={rename} onKeyDown={ev => ev.key === 'Enter' && ev.currentTarget.blur()}
          style={{ flex: 1, minWidth: 180, fontSize: 17, fontWeight: 800, border: '1px solid transparent', borderRadius: 8, padding: '6px 8px', background: 'transparent' }} />
        <span style={{ fontSize: 12, fontWeight: 700, color: status === 'online' ? '#15803d' : '#b45309' }}>{stLabel}</span>
        <BmeiKeyboardToggle kb={kb} />
      </div>
      <div className="wsw" style={vars}>
        <div className="tabs">
          <button type="button" className="tab file" onClick={() => setMenu(m => !m)}>☰ File</button>
          {['Home', 'Insert', 'Page Layout', 'View'].map(t => <button key={t} type="button" className={'tab' + (tab === t ? ' on' : '')} onClick={() => { setTab(t); setMenu(false) }}>{t}</button>)}
        </div>
        {menu && (
          <div className="fmenu" style={{ left: 10, top: 40 }} onMouseLeave={() => setMenu(false)}>
            <button type="button" onClick={() => { setMenu(false); fileRef.current?.click() }}>⬆ Open a Word file (.docx) into this document</button>
            <button type="button" onClick={() => { setMenu(false); exportDocx() }}>⬇ Download as Word (.docx)</button>
            <button type="button" onClick={() => { setMenu(false); window.print() }}>🖨 Print / Save as PDF</button>
            <button type="button" onClick={onBack}>📁 Close — back to files</button>
          </div>
        )}
        {e && (
          <div className="ribbon">
            {tab === 'Home' && <>
              <G name="History">
                <B big t="Undo" cmd={() => e.chain().focus().undo().run()} disabled={!e.can().undo?.()}><i>↶</i>Undo</B>
                <B big t="Redo" cmd={() => e.chain().focus().redo().run()} disabled={!e.can().redo?.()}><i>↷</i>Redo</B>
              </G>
              <G name="Font">
                <select value={ts.fontFamily || ''} style={{ width: 150, fontFamily: ts.fontFamily || 'inherit' }} onChange={ev => ev.target.value ? e.chain().focus().setFontFamily(ev.target.value).run() : e.chain().focus().unsetFontFamily().run()} title="Font">
                  <option value="">Font</option>{FONTS.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
                <select value={ts.fontSize || ''} onChange={ev => ev.target.value ? e.chain().focus().setFontSize(ev.target.value).run() : e.chain().focus().unsetFontSize().run()} title="Size">
                  <option value="">Size</option>{SIZES.map(z => <option key={z} value={z}>{z}</option>)}
                </select>
                <B t="Bold" on={e.isActive('bold')} cmd={() => e.chain().focus().toggleBold().run()}><b>B</b></B>
                <B t="Italic" on={e.isActive('italic')} cmd={() => e.chain().focus().toggleItalic().run()}><i>I</i></B>
                <B t="Underline" on={e.isActive('underline')} cmd={() => e.chain().focus().toggleUnderline().run()}><u>U</u></B>
                <B t="Strikethrough" on={e.isActive('strike')} cmd={() => e.chain().focus().toggleStrike().run()}><s>S</s></B>
                <B t="Subscript" on={e.isActive('subscript')} cmd={() => e.chain().focus().toggleSubscript().run()}>x₂</B>
                <B t="Superscript" on={e.isActive('superscript')} cmd={() => e.chain().focus().toggleSuperscript().run()}>x²</B>
                <input type="color" title="Text colour" onChange={ev => e.chain().focus().setColor(ev.target.value).run()} defaultValue="#111111" />
                <input type="color" title="Highlight" onChange={ev => e.chain().focus().toggleHighlight({ color: ev.target.value }).run()} defaultValue="#fff2a8" />
              </G>
              <G name="Paragraph">
                <B t="Bullets" on={e.isActive('bulletList')} cmd={() => e.chain().focus().toggleBulletList().run()}>• List</B>
                <B t="Numbering" on={e.isActive('orderedList')} cmd={() => e.chain().focus().toggleOrderedList().run()}>1. List</B>
                <B t="Checklist" on={e.isActive('taskList')} cmd={() => e.chain().focus().toggleTaskList().run()}>☑</B>
                {[['left', '⯇'], ['center', '≡'], ['right', '⯈'], ['justify', '☰']].map(([a, g]) => (
                  <B key={a} t={'Align ' + a} on={e.isActive({ textAlign: a })} cmd={() => e.chain().focus().setTextAlign(a).run()}>{g}</B>
                ))}
              </G>
              <G name="Styles">
                <select value={[1, 2, 3].find(l => e.isActive('heading', { level: l })) || 0} onChange={ev => { const l = +ev.target.value; l ? e.chain().focus().toggleHeading({ level: l }).run() : e.chain().focus().setParagraph().run() }} title="Style">
                  <option value={0}>Normal</option><option value={1}>Heading 1</option><option value={2}>Heading 2</option><option value={3}>Heading 3</option>
                </select>
                <B t="Quote" on={e.isActive('blockquote')} cmd={() => e.chain().focus().toggleBlockquote().run()}>❝ Quote</B>
              </G>
              <G name="Meetei Mayek">
                <B big t="Turn text typed in the Bmei04 font into real Unicode Meetei Mayek (selection, or everything)" cmd={toUnicode}><i>ꯃ</i>Bmei04 → Unicode</B>
              </G>
            </>}
            {tab === 'Insert' && <>
              <G name="Table">
                <B big t="Table 3×3" cmd={() => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><i>▦</i>Table</B>
                {e.isActive('table') && <>
                  <B t="Row below" cmd={() => e.chain().focus().addRowAfter().run()}>＋Row</B>
                  <B t="Column right" cmd={() => e.chain().focus().addColumnAfter().run()}>＋Col</B>
                  <B t="Delete row" cmd={() => e.chain().focus().deleteRow().run()}>−Row</B>
                  <B t="Delete column" cmd={() => e.chain().focus().deleteColumn().run()}>−Col</B>
                  <B t="Merge or split cells" cmd={() => e.chain().focus().mergeOrSplit().run()}>Merge</B>
                  <B t="Delete table" cmd={() => e.chain().focus().deleteTable().run()}>✕Table</B>
                </>}
              </G>
              <G name="Illustrations"><B big t="Picture" cmd={() => imgRef.current?.click()}><i>🖼</i>Picture</B></G>
              <G name="Links"><B big t="Link" on={e.isActive('link')} cmd={setLink}><i>🔗</i>Link</B></G>
              <G name="Symbols"><B big t="Horizontal line" cmd={() => e.chain().focus().setHorizontalRule().run()}><i>―</i>Line</B>
                <B big t="Code block" on={e.isActive('codeBlock')} cmd={() => e.chain().focus().toggleCodeBlock().run()}><i>{'</>'}</i>Code</B></G>
            </>}
            {tab === 'Page Layout' && <>
              <G name="Margins">{Object.keys(MARGINS).map(k => <B key={k} on={margin === k} cmd={() => setMargin(k)}>{k}</B>)}</G>
              <G name="Orientation">
                <B on={!landscape} cmd={() => setLandscape(false)}>Portrait</B>
                <B on={landscape} cmd={() => setLandscape(true)}>Landscape</B>
              </G>
              <G name="Paper"><span style={{ fontSize: 13, padding: '0 8px' }}>A4 (210 × 297 mm)</span></G>
            </>}
            {tab === 'View' && <>
              <G name="Zoom">{[75, 100, 125, 150].map(z => <B key={z} on={zoom === z} cmd={() => setZoom(z)}>{z}%</B>)}</G>
              <G name="Output"><B big t="Print or save as PDF" cmd={() => window.print()}><i>🖨</i>Print / PDF</B><B big t="Download as Word" cmd={exportDocx}><i>⬇</i>Word</B></G>
            </>}
          </div>
        )}
        <div className="ruler"><div className="in" style={{ width: `calc(${pw}mm * ${zoom / 100})`, maxWidth: '100%' }} /></div>
        <div className="desk">
          <div className="paper" ref={paperRef}>{ready ? <EditorContent editor={editor} /> : <div style={{ color: '#64748b' }}>Opening…</div>}</div>
        </div>
        <div className="stat">
          <span>Page: {pages === 1 ? '1/1' : `${pages} pages`}</span><span>Words: {words}</span>
          <span style={{ flex: 1 }} />
          <span>Edits save automatically; others who open this file see your changes live.</span>
          <span>🔍 {zoom}%</span><input type="range" min={50} max={200} step={5} value={zoom} onChange={ev => setZoom(+ev.target.value)} />
        </div>
      </div>
      <input ref={fileRef} type="file" accept=".docx" hidden onChange={ev => { importDocx(ev.target.files?.[0]); ev.target.value = '' }} />
      <input ref={imgRef} type="file" accept="image/*" hidden onChange={ev => { addImage(ev.target.files?.[0]); ev.target.value = '' }} />
    </div>
  )
}
