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

const PAGE_CSS = `@font-face{font-family:'Noto Sans Meetei Mayek';src:url(data:font/ttf;base64,${NotoSansMeeteiMayek}) format('truetype')}
.wsw{display:flex;flex-direction:column;height:calc(100vh - 90px);min-height:480px;background:#eef1f6;border-radius:12px;overflow:hidden;border:1px solid #d9dee8}
.wsw .bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:6px 10px;background:#fff;border-bottom:1px solid #e3e7ef}
.wsw .bar button,.wsw .bar select,.wsw .bar input[type=color]{font:inherit;font-size:13px;min-width:30px;height:30px;border:1px solid #d3d9e4;background:#fff;border-radius:6px;cursor:pointer;padding:0 8px}
.wsw .bar button.on{background:#1e3a5f;color:#fff;border-color:#1e3a5f}.wsw .bar button:disabled{opacity:.4}.wsw .bar .sep{width:1px;height:22px;background:#e3e7ef;margin:0 2px}
.wsw .bar input[type=color]{padding:0 2px;width:32px}
.wsw .desk{flex:1;overflow:auto;padding:22px 10px 60px}
.wsw .paper{width:210mm;max-width:100%;min-height:297mm;margin:0 auto;background:#fff;box-shadow:0 2px 14px rgba(15,23,42,.14);padding:22mm 20mm;box-sizing:border-box}
.wsw .ProseMirror{outline:none;min-height:240mm;font-family:Calibri,Carlito,'Segoe UI','Noto Sans Meetei Mayek',sans-serif;font-size:12pt;line-height:1.5;color:#111}
.wsw .ProseMirror p.is-editor-empty:first-child::before{content:attr(data-placeholder);color:#9aa3b2;float:left;height:0;pointer-events:none}
.wsw .ProseMirror table{border-collapse:collapse;width:100%;margin:8px 0}.wsw .ProseMirror td,.wsw .ProseMirror th{border:1px solid #888;padding:4px 7px;vertical-align:top;min-width:40px}
.wsw .ProseMirror th{background:#f1f4f9}.wsw .ProseMirror .selectedCell{background:#dbe7ff}
.wsw .ProseMirror img{max-width:100%;height:auto}.wsw .ProseMirror a{color:#1d4ed8}
.wsw .ProseMirror ul[data-type=taskList]{list-style:none;padding-left:4px}.wsw .ProseMirror ul[data-type=taskList] li{display:flex;gap:6px}
.wsw .ProseMirror blockquote{border-left:3px solid #cbd5e1;margin:8px 0;padding-left:12px;color:#475569}
.wsw .ProseMirror pre{background:#f1f4f9;padding:8px 10px;border-radius:6px;font-family:Consolas,monospace;font-size:11pt}
.wsw .stat{font-size:12px;padding:4px 12px;background:#fff;border-top:1px solid #e3e7ef;display:flex;gap:14px;justify-content:space-between}
@media(max-width:700px){.wsw .paper{padding:14px 12px;min-height:0}}
@media print{body *{visibility:hidden}.wsw .paper,.wsw .paper *{visibility:visible}.wsw .paper{position:absolute;left:0;top:0;width:100%;box-shadow:none;padding:0}.wsw .desk{overflow:visible}}`

const FONTS = ['Calibri', 'Arial', 'Times New Roman', 'Georgia', 'Verdana', 'Courier New', 'Noto Sans Meetei Mayek']
const SIZES = ['9pt', '10pt', '11pt', '12pt', '14pt', '16pt', '18pt', '24pt', '32pt']

export default function WorkspaceWriter({ doc, me, onBack, onTitle }) {
  const ydoc = useMemo(() => new Y.Doc(), [doc.id])
  const [status, setStatus] = useState('connecting')
  const [title, setTitle] = useState(doc.title)
  const [ready, setReady] = useState(false)
  const [words, setWords] = useState(0)
  const { areaRef, kb } = useBmeiKeyboard()
  const bmeiOn = useRef(kb.on); bmeiOn.current = kb.on
  const syncRef = useRef(null)
  const saveText = useRef(null)
  const fileRef = useRef(null)
  const imgRef = useRef(null)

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
    onUpdate: ({ editor: ed }) => {
      setWords(ed.getText().trim().split(/\s+/).filter(Boolean).length)
      clearTimeout(saveText.current)
      saveText.current = setTimeout(() => {
        supabase.from('workspace_docs').update({ body_text: ed.getText().slice(0, 200000), updated_by: me, updated_at: new Date().toISOString() }).eq('id', doc.id).then(() => {})
      }, 2500)
    },
  }, [ydoc])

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

  const B = ({ on, cmd, children, t, disabled }) => (
    <button type="button" className={on ? 'on' : ''} title={t} disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={cmd}>{children}</button>
  )
  const e = editor
  const stLabel = { online: '● Saved & live', offline: '○ Offline — saved on this device', connecting: '… Connecting' }[status]

  return (
    <div ref={areaRef}>
      <style>{PAGE_CSS}</style>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={onBack} style={{ border: '1px solid #d3d9e4', background: '#fff', borderRadius: 8, padding: '6px 12px', fontWeight: 700, cursor: 'pointer' }}>← Files</button>
        <input value={title} onChange={ev => setTitle(ev.target.value)} onBlur={rename} onKeyDown={ev => ev.key === 'Enter' && ev.currentTarget.blur()}
          style={{ flex: 1, minWidth: 180, fontSize: 17, fontWeight: 800, border: '1px solid transparent', borderRadius: 8, padding: '6px 8px', background: 'transparent' }} />
        <span style={{ fontSize: 12, fontWeight: 700, color: status === 'online' ? '#15803d' : '#b45309' }}>{stLabel}</span>
        <BmeiKeyboardToggle kb={kb} />
      </div>
      <div className="wsw">
        {e && (
          <div className="bar">
            <B t="Undo" cmd={() => e.chain().focus().undo().run()} disabled={!e.can().undo?.()}>↶</B>
            <B t="Redo" cmd={() => e.chain().focus().redo().run()} disabled={!e.can().redo?.()}>↷</B>
            <span className="sep" />
            <select value={e.getAttributes('textStyle').fontFamily || ''} onChange={ev => ev.target.value ? e.chain().focus().setFontFamily(ev.target.value).run() : e.chain().focus().unsetFontFamily().run()} title="Font">
              <option value="">Font</option>{FONTS.map(f => <option key={f} value={f}>{f}</option>)}
            </select>
            <select value={e.getAttributes('textStyle').fontSize || ''} onChange={ev => ev.target.value ? e.chain().focus().setFontSize(ev.target.value).run() : e.chain().focus().unsetFontSize().run()} title="Size">
              <option value="">Size</option>{SIZES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={[1, 2, 3].find(l => e.isActive('heading', { level: l })) || 0} onChange={ev => { const l = +ev.target.value; l ? e.chain().focus().toggleHeading({ level: l }).run() : e.chain().focus().setParagraph().run() }} title="Style">
              <option value={0}>Normal</option><option value={1}>Heading 1</option><option value={2}>Heading 2</option><option value={3}>Heading 3</option>
            </select>
            <span className="sep" />
            <B t="Bold" on={e.isActive('bold')} cmd={() => e.chain().focus().toggleBold().run()}><b>B</b></B>
            <B t="Italic" on={e.isActive('italic')} cmd={() => e.chain().focus().toggleItalic().run()}><i>I</i></B>
            <B t="Underline" on={e.isActive('underline')} cmd={() => e.chain().focus().toggleUnderline().run()}><u>U</u></B>
            <B t="Strikethrough" on={e.isActive('strike')} cmd={() => e.chain().focus().toggleStrike().run()}><s>S</s></B>
            <B t="Subscript" on={e.isActive('subscript')} cmd={() => e.chain().focus().toggleSubscript().run()}>x₂</B>
            <B t="Superscript" on={e.isActive('superscript')} cmd={() => e.chain().focus().toggleSuperscript().run()}>x²</B>
            <input type="color" title="Text colour" onChange={ev => e.chain().focus().setColor(ev.target.value).run()} defaultValue="#111111" />
            <input type="color" title="Highlight" onChange={ev => e.chain().focus().toggleHighlight({ color: ev.target.value }).run()} defaultValue="#fff2a8" />
            <span className="sep" />
            {[['left', '⯇'], ['center', '≡'], ['right', '⯈'], ['justify', '☰']].map(([a, g]) => (
              <B key={a} t={'Align ' + a} on={e.isActive({ textAlign: a })} cmd={() => e.chain().focus().setTextAlign(a).run()}>{g}</B>
            ))}
            <span className="sep" />
            <B t="Bullets" on={e.isActive('bulletList')} cmd={() => e.chain().focus().toggleBulletList().run()}>• List</B>
            <B t="Numbering" on={e.isActive('orderedList')} cmd={() => e.chain().focus().toggleOrderedList().run()}>1. List</B>
            <B t="Checklist" on={e.isActive('taskList')} cmd={() => e.chain().focus().toggleTaskList().run()}>☑</B>
            <B t="Quote" on={e.isActive('blockquote')} cmd={() => e.chain().focus().toggleBlockquote().run()}>❝</B>
            <B t="Line" cmd={() => e.chain().focus().setHorizontalRule().run()}>―</B>
            <span className="sep" />
            <B t="Link" on={e.isActive('link')} cmd={setLink}>🔗</B>
            <B t="Picture" cmd={() => imgRef.current?.click()}>🖼</B>
            <B t="Table 3×3" cmd={() => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>▦ Table</B>
            {e.isActive('table') && <>
              <B t="Row below" cmd={() => e.chain().focus().addRowAfter().run()}>＋Row</B>
              <B t="Column right" cmd={() => e.chain().focus().addColumnAfter().run()}>＋Col</B>
              <B t="Delete row" cmd={() => e.chain().focus().deleteRow().run()}>−Row</B>
              <B t="Delete column" cmd={() => e.chain().focus().deleteColumn().run()}>−Col</B>
              <B t="Merge or split cells" cmd={() => e.chain().focus().mergeOrSplit().run()}>Merge</B>
              <B t="Delete table" cmd={() => e.chain().focus().deleteTable().run()}>✕Table</B>
            </>}
            <span className="sep" />
            <B t="Open a Word file (.docx) into this document" cmd={() => fileRef.current?.click()}>⬆ .docx</B>
            <B t="Download as Word" cmd={exportDocx}>⬇ Word</B>
            <B t="Print or save as PDF" cmd={() => window.print()}>🖨 PDF</B>
          </div>
        )}
        <div className="desk">
          <div className="paper">{ready ? <EditorContent editor={editor} /> : <div style={{ color: '#64748b' }}>Opening…</div>}</div>
        </div>
        <div className="stat"><span>{words} words</span><span>Edits save automatically; others who open this file see your changes live.</span></div>
      </div>
      <input ref={fileRef} type="file" accept=".docx" hidden onChange={ev => { importDocx(ev.target.files?.[0]); ev.target.value = '' }} />
      <input ref={imgRef} type="file" accept="image/*" hidden onChange={ev => { addImage(ev.target.files?.[0]); ev.target.value = '' }} />
    </div>
  )
}
