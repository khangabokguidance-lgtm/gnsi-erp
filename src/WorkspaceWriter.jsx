// WorkspaceWriter.jsx — the word processor: TipTap editor on a Yjs document (offline copy + live co-editing through workspaceSync).
import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as Y from 'yjs'
import { useEditor, EditorContent, ReactNodeViewRenderer, NodeViewWrapper } from '@tiptap/react'
import { Extension, Node } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { Fragment, Slice } from '@tiptap/pm/model'
import StarterKit from '@tiptap/starter-kit'
import OrderedList from '@tiptap/extension-ordered-list'
import Collaboration from '@tiptap/extension-collaboration'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import FontFamily from '@tiptap/extension-font-family'
import Table from '@tiptap/extension-table'
import TableRow from '@tiptap/extension-table-row'
import { Spacing, changeCase, findAll, findExt, ShadedCell, ShadedHeader, SizedImage, SYMBOLS, PAGE_SIZES, bilingualExt, applyScriptFonts, MAYEK_FONT, CommentMark, slashExt, PAGE_BORDERS, borderBg, Footnote, footnotesOf, autoCorrectExt, STYLE_PRESETS, applyPreset } from './writerExt'
import Link from '@tiptap/extension-link'
import Placeholder from '@tiptap/extension-placeholder'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { supabase } from './supabase'
import { WorkspaceSync } from './lib/workspaceSync'
import { cleanTitle, thumbOf } from './lib/workspaceDocs'
import { typeBmeiKey } from './meetei_mayek'
import { BmeiKeyboardToggle } from './BmeiKeyboard'
import { useBmeiKeyboard } from './useBmeiKeyboard'
import { NotoSansMeeteiMayek } from './NotoSansMeeteiMayek-normal.js'
import { BMEI04_BASE64 } from './bmei04_font_base64'
import { convertBmeiLine, isBmeiText } from './lib/bmeiDetect'
import { getAllCharacters } from './meetei_mayek'
import { checkMayek, parseWordList } from './lib/mayekCheck'
import { readPaper, setsHtml } from './lib/workspacePaper'
import { printDocument } from './lib/workspacePrint'
import { templateHtml, LETTERHEAD } from './lib/workspaceTemplates'
import { getInstitute } from './systemSettings'
import { LOGO_BASE64 } from './logo'
import { useDocGuard, logAudit, stampText } from './workspaceGuard'
import { translate } from './mayekTranslate'
import { Ic } from './writerIcons'
import { usePresence, PresenceBar, VersionsDialog, CommandPalette, saveVersion, IconGuide, CommentsPanel, MergeDialog } from './WriterPanels'
import { AUTO_EVERY_MS } from './lib/workspaceVersions'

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
const bmeiExt = (onRef, numRef, fontRef) => Extension.create({
  name: 'bmeiTyping',
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleTextInput(view, from, to, text) {
          if (numRef.current && /^[0-9]$/.test(text)) { view.dispatch(view.state.tr.insertText(String.fromCharCode(0xABF0 + +text), from, to)); return true }
          if (!onRef.current || text.length !== 1) return false
          const { state } = view
          const marks = state.storedMarks || state.doc.resolve(from).marks()
          if (marks.some(m => m.type.name === 'textStyle' && /bmei04/i.test(m.attrs.fontFamily || ''))) return false   // legacy font: keep the letters, the font shows Mayek
          const $from = state.doc.resolve(from)
          const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '￼')
          const next = typeBmeiKey(before, text)
          if (next == null) return false
          if (fontRef.current === 'bmei04') {   // keep the plain letters and show them in the Bmei04 font, exactly as in Word
            const ts = state.schema.marks.textStyle
            const cur = marks.find(m => m.type === ts)
            const tr = state.tr.insertText(text, from, to)
            tr.addMark(from, from + text.length, ts.create({ ...(cur?.attrs || {}), fontFamily: 'Bmei04' }))
            view.dispatch(tr)
            return true
          }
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

// Staff cannot copy text out of the ERP: Copy and Cut keep the text inside the editor only (the system clipboard gets a placeholder), and
// pasting that placeholder puts the held text back. Text from other places can still be pasted in. Dragging text out is blocked too.
let heldSlice = null
const CLIP_TOKEN = '⟦copied inside the ERP⟧'
const staffClipExt = on => Extension.create({
  name: 'staffClipboard',
  addProseMirrorPlugins() {
    const keep = (view, ev, cut) => {
      if (!on || ev.clipboardData == null) return false
      const sel = view.state.selection
      if (sel.empty) return false
      ev.preventDefault()
      heldSlice = sel.content()
      ev.clipboardData.setData('text/plain', CLIP_TOKEN)
      if (cut) view.dispatch(view.state.tr.deleteSelection().scrollIntoView())
      return true
    }
    return [new Plugin({ props: {
      handleDOMEvents: {
        copy: (view, ev) => keep(view, ev, false),
        cut: (view, ev) => keep(view, ev, true),
        dragstart: (_v, ev) => { if (!on) return false; ev.preventDefault(); return true },
      },
      handlePaste(view, ev) {
        if (!on || !heldSlice) return false
        if ((ev.clipboardData?.getData('text/plain') || '').trim() !== CLIP_TOKEN) return false
        view.dispatch(view.state.tr.replaceSelection(heldSlice).scrollIntoView())
        return true
      },
    } })]
  },
})

// ---- Page break, table of contents -------------------------------------------------------------------------------------------------
const PageBreak = Node.create({
  name: 'pageBreak', group: 'block', atom: true, selectable: true,
  parseHTML() { return [{ tag: 'div[data-page-break]' }] },
  renderHTML() { return ['div', { 'data-page-break': '', class: 'pgbrk' }] },
  addCommands() { return { setPageBreak: () => ({ chain }) => chain().insertContent({ type: 'pageBreak' }).run() } },
  addKeyboardShortcuts() { return { 'Mod-Enter': () => this.editor.commands.setPageBreak() } },
})

function TocView({ editor }) {
  const [, tick] = useState(0)
  useEffect(() => { const f = () => tick(n => n + 1); editor.on('update', f); return () => editor.off('update', f) }, [editor])
  const hs = []
  editor.state.doc.descendants((n, pos) => { if (n.type.name === 'heading' && n.textContent.trim()) hs.push({ level: n.attrs.level, text: n.textContent, pos }) })
  return (
    <NodeViewWrapper contentEditable={false} style={{ border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 12px', margin: '8px 0', background: '#f8fafc', fontSize: '11pt' }}>
      <b>Contents</b>
      {hs.length ? hs.map((h, i) => <div key={i} style={{ marginLeft: (h.level - 1) * 14, cursor: 'pointer', color: '#1d4ed8' }} onClick={() => editor.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run()}>{h.text}</div>) : <div style={{ color: '#64748b' }}>Add headings (Home → Styles) and they appear here.</div>}
    </NodeViewWrapper>
  )
}
const Toc = Node.create({
  name: 'toc', group: 'block', atom: true,
  parseHTML() { return [{ tag: 'div[data-toc]' }] },
  renderHTML() { return ['div', { 'data-toc': '' }] },
  addNodeView() { return ReactNodeViewRenderer(TocView) },
  addCommands() { return { insertToc: () => ({ chain }) => chain().insertContent({ type: 'toc' }).run() } },
})

// ---- Pasting from old Word/WPS files: text in the Bmei04 font → Unicode (or keep it, tagged with the Bmei04 font) --------------------------------
const isBmeiFont = m => m.type.name === 'textStyle' && /bmei04/i.test(m.attrs.fontFamily || '')
function fixPasted(fragment, mode) {
  const nodes = []
  fragment.forEach(n => {
    if (!n.isText) { nodes.push(n.copy(fixPasted(n.content, mode))); return }
    const tagged = n.marks.find(isBmeiFont)
    if (tagged) {
      if (mode === 'convert') {
        const marks = n.marks.map(m => (m === tagged ? m.type.create({ ...m.attrs, fontFamily: null }) : m))
        nodes.push(n.type.schema.text(convertBmeiLine(n.text), marks))
      } else nodes.push(n)
    } else if (isBmeiText(n.text)) {
      if (mode === 'convert') nodes.push(n.type.schema.text(convertBmeiLine(n.text), n.marks))
      else { const ts = n.type.schema.marks.textStyle; nodes.push(n.mark(n.marks.concat(ts.create({ fontFamily: 'Bmei04' })))) }
    } else nodes.push(n)
  })
  return Fragment.fromArray(nodes)
}
const pasteExt = modeRef => Extension.create({
  name: 'bmeiPaste',
  addProseMirrorPlugins() {
    return [new Plugin({ props: { transformPasted(slice) {
      const mode = modeRef.current
      if (mode === 'off') return slice
      return new Slice(fixPasted(slice.content, mode), slice.openStart, slice.openEnd)
    } } })]
  },
})

// ---- Mayek letter-order check: wavy underline, and a list of the problems -----------------------------------------------------------------
export function collectIssues(doc, list) {
  const out = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return
    const text = node.textBetween(0, node.content.size, undefined, '￼')
    if (!/[\uABC0-\uABFF]/.test(text)) return
    for (const r of checkMayek(text, list)) out.push({ ...r, from: pos + 1 + r.from, to: pos + 1 + r.to })
  })
  return out
}
const checkKey = new PluginKey('mayekCheck')
const checkExt = ref => Extension.create({
  name: 'mayekCheck',
  addProseMirrorPlugins() {
    return [new Plugin({ key: checkKey, props: { decorations(state) {
      if (!ref.current.on) return DecorationSet.empty
      return DecorationSet.create(state.doc, collectIssues(state.doc, ref.current.list).map(i => Decoration.inline(i.from, i.to, { class: 'mm-err', title: i.msg })))
    } } })]
  },
})

const PAGE_CSS = `@font-face{font-family:'Noto Sans Meetei Mayek';src:url(data:font/ttf;base64,${NotoSansMeeteiMayek}) format('truetype')}
@font-face{font-family:'Bmei04';src:url(data:font/ttf;base64,${BMEI04_BASE64}) format('truetype')}
.wsw{display:flex;flex-direction:column;height:calc(100vh - 80px);min-height:300px;background:#e9edf3;border-radius:10px;overflow:hidden;border:1px solid #d3d9e4;font-family:'Segoe UI',Calibri,sans-serif}
.wtop button,.wtop select{padding:4px 9px!important;font-size:12.5px!important;border-radius:7px!important;line-height:1.2!important}.wtop input{font-size:15px!important;padding:3px 8px!important}
.wsw .tabs{display:flex;align-items:center;gap:2px;background:#f3f5f9;padding:2px 10px 0;border-bottom:1px solid #dfe4ec;flex-wrap:nowrap;overflow-x:auto}
.wsw .tabs .tab{border:0;background:transparent;font:inherit;font-size:13.5px;padding:5px 12px;cursor:pointer;color:#334155;white-space:nowrap;border-bottom:3px solid transparent}
.wsw .tabs .tab.on{color:#2563eb;font-weight:700;border-bottom-color:#2563eb}
.wsw .tabs .file{font-weight:700;color:#1e3a5f}
.wsw .ribbon{display:flex;flex-wrap:nowrap;overflow-x:auto;flex:none;gap:0;align-items:stretch;background:#fff;margin:4px 8px;border-radius:10px;box-shadow:0 1px 5px rgba(15,23,42,.12)}
.wsw .grp{display:flex;flex-direction:column;padding:4px 8px 1px;border-right:1px solid #e6eaf1}.wsw .grp:last-child{border-right:0}
.wsw .grp .body{display:flex;flex-wrap:wrap;gap:2px;align-items:center;align-content:center;flex:1;min-height:56px}
.wsw .grp .nm{text-align:center;font-size:10.5px;color:#7b8798;padding:1px 0 2px;letter-spacing:.3px}
.wsw .ribbon .row{display:flex;gap:2px;align-items:center;flex-wrap:nowrap}.wsw .ribbon .col{display:flex;flex-direction:column;gap:1px}
.wsw .ribbon button,.wsw .ribbon select{font:inherit;font-size:12.5px;min-width:27px;height:27px;border:1px solid transparent;background:transparent;border-radius:6px;cursor:pointer;padding:0 6px;color:#1f2937;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap}
.wsw .ribbon button.ico{padding:0;width:27px}
.wsw .ribbon select{border-color:#d3d9e4;background:#fff;padding:0 4px}
.wsw .ribbon button:hover{background:#eef3fb}.wsw .ribbon button.on{background:#dbe7ff;color:#1d4ed8}.wsw .ribbon button:disabled{opacity:.35;cursor:default}
.wsw .ribbon button.big{height:54px;min-width:52px;flex-direction:column;gap:3px;font-size:11px;line-height:1.1;padding:2px 5px;text-align:center}
@media(max-height:780px){.wsw .grp .nm{display:none}.wsw .grp .body{min-height:40px}.wsw .ribbon button.big{height:40px}.wsw .ribbon{margin:2px 6px}}
.wsw .ribbon .gl{font-size:20px;line-height:22px;font-family:'Noto Sans Meetei Mayek','Segoe UI',sans-serif}
.wsw .ribbon .clrb{position:relative;width:27px;height:27px;display:inline-flex;align-items:center;justify-content:center;border-radius:6px;cursor:pointer;color:#1f2937}.wsw .ribbon .clrb:hover{background:#eef3fb}
.wsw .ribbon .clrb i{position:absolute;left:5px;right:5px;bottom:2px;height:3px;border-radius:2px;border:1px solid rgba(0,0,0,.15)}
.wsw .ribbon .clrb input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;padding:0;border:0}
.wsw .ruler{height:20px;margin:0 auto;position:relative;background:#f7f9fc;border-bottom:1px solid #dfe4ec;flex:none;width:100%;overflow:hidden}
.wsw .ruler .in{position:absolute;top:3px;bottom:3px;left:50%;transform:translateX(-50%);background:#fff;border:1px solid #cbd5e1;background-image:repeating-linear-gradient(90deg,#94a3b8 0 1px,transparent 1px 37.8px)}
.wsw .mainrow{flex:1;display:flex;min-height:0}
.wsw .desk{flex:1;overflow:auto;padding:18px 10px 60px;position:relative}
.wsw .dock{width:270px;flex:none;overflow:auto;background:#fff;border-left:1px solid #dfe4ec;padding:10px}
.wsw .dock .keys{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
.wsw .dock .keys button,.wsw .dock .kbtn{border:1px solid #cbd5e1;background:#fff;border-radius:7px;cursor:pointer;padding:3px 2px;display:flex;flex-direction:column;align-items:center;font:inherit}
.wsw .dock .ch{font-size:20px;font-family:'Noto Sans Meetei Mayek',sans-serif}.wsw .dock .kc{font-size:10.5px;color:#0f766e;font-weight:700;font-family:monospace}
.wsw .dock .keys button:hover,.wsw .dock .kbtn:hover{background:#eef3fb}
.wsw .ProseMirror{column-count:var(--cols,1);column-gap:10mm}
.wsw .ProseMirror table,.wsw .ProseMirror .pgbrk,.wsw .ProseMirror [data-page-break]{column-span:all}
.find-hit{background:#fde68a;border-radius:2px}.find-cur{background:#fb923c;border-radius:2px}
.wsroot:fullscreen{background:#eef1f6;padding:8px 12px;overflow:auto;box-sizing:border-box}.wsroot:fullscreen .wsw{height:calc(100vh - 64px)}
.wsw .findbar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:6px 12px;background:#fffbea;border-bottom:1px solid #f1e3a6;font-size:13px}
.wsw .findbar input[type=text],.wsw .findbar input:not([type]){border:1px solid #d3d9e4;border-radius:6px;padding:5px 8px;font:inherit;width:170px}
.wsw .findbar button{border:1px solid #d3d9e4;background:#fff;border-radius:6px;padding:4px 10px;font:inherit;cursor:pointer}.wsw .findbar button:disabled{opacity:.45}.wsw .findbar .cnt{min-width:64px;color:#64748b}
.wsw .navp{width:210px;flex:none;overflow:auto;background:#fff;border-right:1px solid #dfe4ec;padding:10px;font-size:13px}.wsw .navp div{padding:4px 6px;border-radius:6px;cursor:pointer}.wsw .navp div:hover{background:#eef3fb}
.wsw .ProseMirror{counter-reset:fn}.wsw .ProseMirror sup.fn{counter-increment:fn;cursor:pointer}.wsw .ProseMirror sup.fn::after{content:counter(fn);font-size:.72em;color:#1d4ed8;font-weight:700}
.wsw .fnlist{border-top:1px solid #94a3b8;margin-top:24px;padding-top:6px;font-size:10pt;color:#334155}.wsw .fnlist ol{margin:2px 0 0;padding-left:20px}
.wsw .gal{display:flex;gap:4px;flex-wrap:nowrap}.wsw .ribbon .gal button{height:34px;border:1px solid #e2e8f0;background:#fff;padding:0 10px;font-family:inherit;white-space:nowrap}.wsw .ribbon .gal button:hover{background:#eef3fb;border-color:#9db8dd}
.wsw .cmt{background:#fef08a;border-bottom:2px solid #f59e0b;cursor:pointer}
.wsw .pgb{position:absolute;inset:0;pointer-events:none;background-repeat:repeat-y;background-size:100% var(--ph);z-index:2}
.wsw .stamp{position:absolute;inset:0;pointer-events:none;z-index:2}
.wsw .wml{position:absolute;inset:0;pointer-events:none;background-repeat:repeat-y;background-size:100% var(--ph);background-position:center top}
.wsw .wm{position:absolute;left:0;right:0;top:40%;text-align:center;font-size:90px;font-weight:800;color:rgba(100,116,139,.13);transform:rotate(-30deg);pointer-events:none;user-select:none;z-index:0;white-space:nowrap;overflow:hidden}
.wsw .paper{position:relative}.wsw .ProseMirror{position:relative;z-index:1}
.symgrid{display:grid;grid-template-columns:repeat(10,1fr);gap:4px}.symgrid button{border:1px solid #d3d9e4;background:#fff;border-radius:6px;height:34px;font-size:17px;cursor:pointer}.symgrid button:hover{background:#eef3fb}
.chipb{border:1px solid #cbd5e1;background:#fff;border-radius:99px;padding:5px 12px;cursor:pointer;font:inherit;font-weight:700}
.mm-err{text-decoration:underline wavy #dc2626;text-underline-offset:3px;background:rgba(220,38,38,.07)}
.pgbrk{border-top:2px dashed #94a3b8;margin:16px 0;height:0;position:relative}.pgbrk::after{content:'Page break';position:absolute;right:0;top:-9px;font-size:10px;color:#64748b;background:#fff;padding:0 6px}
.wsw .hdprev{display:flex;gap:10px;align-items:center;border-bottom:1.5px solid #1e3a5f;padding-bottom:6px;margin-bottom:12px}.wsw .hdprev img{height:46px}.wsw .hdprev .sm{font-size:11px;color:#475569}
.wsw .ftprev{border-top:1px solid #cbd5e1;margin-top:14px;padding-top:6px;font-size:11px;color:#64748b}
.dlgbg{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:50;display:flex;align-items:center;justify-content:center;padding:14px}
.dlg{background:#fff;border-radius:14px;padding:18px;width:min(460px,100%);max-height:90vh;overflow:auto;font-family:'Segoe UI',Calibri,sans-serif}
.dlg h3{margin:0 0 10px;color:#1e3a5f}.dlg .chk{display:flex;gap:8px;align-items:center;margin:6px 0;font-size:14px}.dlg .lb{display:block;font-size:12px;font-weight:700;color:#64748b;margin:10px 0 3px}
.dlg .inp{width:100%;box-sizing:border-box;border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;font:inherit}
.dlg .act{display:flex;justify-content:flex-end;gap:8px;margin-top:14px}.dlg .act button{border:1px solid #cbd5e1;background:#fff;border-radius:9px;padding:8px 16px;font:inherit;font-weight:700;cursor:pointer}.dlg .act .pri{background:#1e3a5f;color:#fff;border-color:#1e3a5f}
@media(max-width:800px){.wsw .dock{display:none}}
.wsw .paper{width:var(--pw);max-width:none;min-height:var(--ph);margin:0 auto;background:#fff;box-shadow:0 2px 14px rgba(15,23,42,.18);padding:var(--pm);box-sizing:border-box;zoom:var(--z);background-image:repeating-linear-gradient(to bottom,transparent 0 calc(var(--ph) - 2px),#c8d0dc calc(var(--ph) - 2px) var(--ph))}
.wsw .ProseMirror{outline:none;min-height:200mm;font-family:Calibri,Carlito,'Segoe UI','Noto Sans Meetei Mayek',sans-serif;font-size:12pt;line-height:1.5;color:#111}
.wsw .ProseMirror p.is-editor-empty:first-child::before{content:attr(data-placeholder);color:#9aa3b2;float:left;height:0;pointer-events:none}
.wsw .ProseMirror table{border-collapse:collapse;width:100%;margin:8px 0}.wsw .ProseMirror td,.wsw .ProseMirror th{border:1px solid #888;padding:4px 7px;vertical-align:top;min-width:40px}
.wsw .ProseMirror th{background:#f1f4f9}.wsw .ProseMirror .selectedCell{background:#dbe7ff}
.wsw .ProseMirror img{max-width:100%;height:auto}.wsw .ProseMirror a{color:#1d4ed8}
.wsw .ProseMirror ul[data-type=taskList]{list-style:none;padding-left:4px}.wsw .ProseMirror ul[data-type=taskList] li{display:flex;gap:6px}
.wsw .ProseMirror blockquote{border-left:3px solid #cbd5e1;margin:8px 0;padding-left:12px;color:#475569}
.wsw .ProseMirror pre{background:#f1f4f9;padding:8px 10px;border-radius:6px;font-family:Consolas,monospace;font-size:11pt}
.wsw .ProseMirror [data-page-break]{border-top:2px dashed #94a3b8;margin:16px 0}
.wsw .stat{font-size:12.5px;padding:5px 14px;background:#f3f5f9;border-top:1px solid #dfe4ec;display:flex;gap:16px;align-items:center;color:#334155;flex-wrap:wrap}
.wsw .stat input[type=range]{width:130px}
.wsw .fmenu{position:absolute;z-index:5;background:#fff;border:1px solid #d3d9e4;border-radius:10px;box-shadow:0 6px 22px rgba(15,23,42,.18);padding:6px;display:flex;flex-direction:column;min-width:230px}
.wsw .fmenu button{text-align:left;border:0;background:transparent;font:inherit;padding:9px 12px;border-radius:7px;cursor:pointer}.wsw .fmenu button:hover{background:#eef3fb}
@media(max-width:700px){.wsw .paper{padding:14px 12px!important;width:100%!important;min-height:0}}
@media print{@page{size:var(--pagesize);margin:0}body *{visibility:hidden}.wsw .paper,.wsw .paper *{visibility:visible}.wsw .paper{position:absolute;left:0;top:0;width:100%!important;box-shadow:none;zoom:1;background-image:none;min-height:0}.wsw .desk{overflow:visible}}`

// The logo, faint and centred, as one page-sized picture that repeats down the sheet: one watermark on every page.
const WML_BG = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 210 297'><image href='data:image/jpeg;base64,${LOGO_BASE64}' x='45' y='93' width='120' height='120' opacity='.08'/></svg>`)}")`
// For staff: their name and the date, faint and repeated across the page, so a photo or screenshot can be traced back.
const stampBg = text => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='260' height='170'><text x='130' y='85' text-anchor='middle' transform='rotate(-28 130 85)' font-family='Arial' font-size='15' fill='rgba(30,58,95,0.09)'>${text.replace(/[<>&'"]/g, '')}</text></svg>`)}")`
// Ribbon pieces (module level, so they are not rebuilt on every keystroke)
const B = ({ ic, gl, on, cmd, children, t, disabled, big }) => (
  <button type="button" className={(on ? 'on ' : '') + (big ? 'big' : '') + (ic && !children ? ' ico' : '')} title={t} aria-label={t} disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={cmd}>
    {ic && <Ic n={ic} size={big ? 22 : 17} />}{gl && <b className="gl">{gl}</b>}{children != null && children !== false && <span>{children}</span>}
  </button>
)
const CB = ({ ic, t, value, onChange }) => (
  <label className="clrb" title={t}><Ic n={ic} size={16} /><i style={{ background: value }} /><input type="color" value={value} onChange={ev => onChange(ev.target.value)} aria-label={t} /></label>
)
const G = ({ name, children }) => <div className="grp"><div className="body">{children}</div><div className="nm">{name}</div></div>

const TABS = ['Home', 'Insert', 'Page Layout', 'Review', 'Mayek', 'Paper', 'View']
const FONTS = ['Bmei04', 'Calibri', 'Arial', 'Times New Roman', 'Georgia', 'Verdana', 'Courier New', 'Noto Sans Meetei Mayek']
const SIZES = ['9pt', '10pt', '11pt', '12pt', '14pt', '16pt', '18pt', '24pt', '32pt']
const MARGINS = { Normal: 20, Narrow: 12, Wide: 30 }

export default function WorkspaceWriter({ doc, me, isAdmin = false, importFile = null, visible = true, onMeta, onBack, onSave, onTitle }) {
  const ydoc = useMemo(() => new Y.Doc(), [doc.id])
  const [status, setStatus] = useState('connecting')
  const [title, setTitle] = useState(doc.title)
  const [ready, setReady] = useState(false)
  const [words, setWords] = useState(0)
  const [tab, setTab] = useState('Home')
  const [menu, setMenu] = useState(false)
  const [cfg, setCfg] = useState({})                 // page settings, shared through the document itself (Yjs map)
  const [pasteMode, setPasteMode] = useState(() => { try { return localStorage.getItem('gnsi.ws.pasteMode') || 'tag' } catch { return 'tag' } })
  const [numOn, setNumOn] = useState(false)
  const [checkOn, setCheckOn] = useState(false)
  const [wordsText, setWordsText] = useState(() => { try { return localStorage.getItem('gnsi.ws.mayekWords') || '' } catch { return '' } })
  const [keysOpen, setKeysOpen] = useState(false)
  const [dlg, setDlg] = useState(null)
  const [paperOpts, setPaperOpts] = useState({ sets: 3, options: true, key: true })
  const [tr, setTr] = useState('toMayek')
  const [busy, setBusy] = useState('')
  const pasteRef = useRef(pasteMode); pasteRef.current = pasteMode
  const numRef = useRef(false); numRef.current = numOn
  const chkRef = useRef({ on: false, list: parseWordList('') })
  chkRef.current = { on: checkOn, list: parseWordList(wordsText) }
  const margin = cfg.margin || 'Normal', landscape = !!cfg.landscape
  const [guard, changeGuard] = useDocGuard(doc.id)           // lock + watermark: stored on the document row, enforced by the database
  const setCfgKey = (k, v) => ydoc.getMap('settings').set(k, v)
  const setGuard = async patch => {                            // admin only; the database ignores anyone else
    if (!isAdmin) return
    const err = await changeGuard({ ...patch, updated_by: me })
    if (err) alert(err)
  }
  useEffect(() => {
    const m = ydoc.getMap('comments'); const f = () => setDoneIds(Object.values(m.toJSON()).filter(c => c.resolved).map(c => c.id))
    m.observe(f); f(); return () => m.unobserve(f)
  }, [ydoc])
  useEffect(() => {
    const m = ydoc.getMap('settings'); const f = () => setCfg(m.toJSON()); m.observe(f); f()
    return () => m.unobserve(f)
  }, [ydoc])
  const [zoom, setZoom] = useState(100)
  const [pages, setPages] = useState(1)
  const [rev, setRev] = useState(0)
  const [savedAt, setSavedAt] = useState('')
  const [notice, setNotice] = useState('')
  const [find, setFind] = useState({ open: false, term: '', repl: '', cs: false, cur: 0 })
  const findRef = useRef(find); findRef.current = find
  const [readMode, setReadMode] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [spell, setSpell] = useState(false)
  const [painter, setPainter] = useState(null)
  const painterRef = useRef(null); painterRef.current = painter
  const [fs, setFs] = useState(false)
  const [palette, setPalette] = useState(false)
  useEffect(() => {   // Esc closes whichever box is open
    const f = ev => { if (ev.key === 'Escape') setDlg(d => (d ? null : d)) }
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f)
  }, [])
  const slashRef = useRef(null); slashRef.current = () => setPalette(true)
  const [cmtOpen, setCmtOpen] = useState(false)
  const [autoCorrect, setAutoCorrect] = useState(() => { try { return localStorage.getItem('ws_autocorrect') !== '0' } catch { return true } })
  const acRef = useRef(autoCorrect); acRef.current = autoCorrect
  const toggleAutoCorrect = () => setAutoCorrect(v => { try { localStorage.setItem('ws_autocorrect', v ? '0' : '1') } catch { /* private mode */ } return !v })
  const [doneIds, setDoneIds] = useState([])
  // The ribbon can be folded away to give the page the room: remembered, and folded by default on short screens.
  const [ribbonOpen, setRibbonOpen] = useState(() => { try { const v = localStorage.getItem('ws_ribbon'); return v == null ? window.innerHeight >= 780 : v === '1' } catch { return true } })
  const [ribbonPop, setRibbonPop] = useState(false)
  const foldRibbon = v => { setRibbonOpen(v); setRibbonPop(false); try { localStorage.setItem('ws_ribbon', v ? '1' : '0') } catch { /* private mode */ } }
  const dirtyRef = useRef(false)
  const people = usePresence(doc.id, me)
  const wswRef = useRef(null)
  const rootRef = useRef(null)
  const importedRef = useRef(false)
  const { areaRef, kb } = useBmeiKeyboard()
  const bmeiOn = useRef(kb.on); bmeiOn.current = kb.on
  // How Mayek is shown while you work: the Bmei04 font (plain letters, like Word) or Unicode Mayek (Noto Sans).
  const [mayekFont, setMayekFont] = useState(() => { try { return localStorage.getItem('ws_mayek_font') || 'bmei04' } catch { return 'bmei04' } })
  const mayekFontRef = useRef(mayekFont); mayekFontRef.current = mayekFont
  const pickMayekFont = v => { setMayekFont(v); try { localStorage.setItem('ws_mayek_font', v) } catch { /* private mode */ } }
  const [bi, setBi] = useState(() => { try { return localStorage.getItem('ws_bilingual') === '1' } catch { return false } })
  const [enFont, setEnFont] = useState(() => { try { return localStorage.getItem('ws_en_font') || 'Calibri' } catch { return 'Calibri' } })
  const biRef = useRef(bi); biRef.current = bi
  // While bilingual: switching the Mayek keyboard on starts the Bmei04 font at the cursor; switching it off goes back to the English font.
  const kbPrev = useRef(kb.on)
  useEffect(() => {
    if (kbPrev.current === kb.on) return
    kbPrev.current = kb.on
    if (!biRef.current || !editor || !editor.isFocused) return
    if (kb.on && mayekFontRef.current === 'bmei04') editor.commands.setFontFamily('Bmei04')
    else if (!kb.on) editor.commands.unsetFontFamily()
  }, [kb.on]) // eslint-disable-line
  const enRef = useRef(enFont); enRef.current = enFont
  const kbFlipRef = useRef(null); kbFlipRef.current = () => kb.setOn(!kb.on)
  const setBilingual = v => { setBi(v); try { localStorage.setItem('ws_bilingual', v ? '1' : '0') } catch { /* private mode */ } }
  const pickEnFont = f => { setEnFont(f); try { localStorage.setItem('ws_en_font', f) } catch { /* private mode */ } }
  const syncRef = useRef(null)
  const saveText = useRef(null)
  const fileRef = useRef(null)
  const imgRef = useRef(null)
  const paperRef = useRef(null)

  useEffect(() => {
    if (isAdmin) return
    const stop = ev => {
      if (!(ev.ctrlKey || ev.metaKey)) return
      const k = ev.key.toLowerCase()
      if (k === 'p') ev.preventDefault()
      if (k === 's') { ev.preventDefault(); saveRef.current?.() }
    }
    window.addEventListener('keydown', stop)
    return () => window.removeEventListener('keydown', stop)
  }, [isAdmin])
  useEffect(() => {
    const sync = new WorkspaceSync(supabase, doc.id, ydoc, { compact: isAdmin })
    syncRef.current = sync
    const off = sync.on(setStatus)
    sync.start().then(() => setReady(true))
    return () => { off(); sync.destroy() }
  }, [ydoc])

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ history: false, orderedList: false }),
      OrderedList.extend({ addInputRules() { return [] } }),   // typing "1. " must stay text: question papers are written as numbered lines
      Collaboration.configure({ document: ydoc }),
      Underline, TextStyle, Color, Highlight.configure({ multicolor: true }), FontFamily, FontSize, Subscript, Superscript,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Table.configure({ resizable: true, HTMLAttributes: { 'data-rt-skip': '' } }), TableRow, ShadedHeader, ShadedCell,
      SizedImage.configure({ inline: false }), Link.configure({ openOnClick: false, autolink: true }),
      TaskList, TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: 'Start typing…' }),
      Spacing, findExt(findRef), bmeiExt(bmeiOn, numRef, mayekFontRef), bilingualExt(biRef, enRef, kbFlipRef), PageBreak, Toc, pasteExt(pasteRef), staffClipExt(!isAdmin), CommentMark, slashExt(slashRef), Footnote, autoCorrectExt(acRef, bmeiOn), checkExt(chkRef),
    ],
    editorProps: { attributes: { spellcheck: 'false' } },
    onTransaction: () => setRev(r => r + 1),
    onSelectionUpdate: ({ editor: ed }) => {
      const m = painterRef.current
      if (!m || ed.state.selection.empty) return
      const { from, to } = ed.state.selection
      let tr = ed.state.tr
      ed.state.doc.nodesBetween(from, to, n => { if (n.isText) n.marks.forEach(x => { tr = tr.removeMark(from, to, x.type) }) })
      m.forEach(x => { tr = tr.addMark(from, to, x) })
      ed.view.dispatch(tr); setPainter(null)
    },
    onUpdate: ({ editor: ed }) => {
      dirtyRef.current = true
      setWords(ed.getText().trim().split(/\s+/).filter(Boolean).length)
      clearTimeout(saveText.current)
      saveText.current = setTimeout(() => {
        supabase.from('workspace_docs').update({ body_text: ed.getText().slice(0, 200000), thumb: thumbOf(ed.getJSON()), updated_by: me, updated_at: new Date().toISOString() }).eq('id', doc.id).then(() => {})
      }, 2500)
    },
  }, [ydoc])

  const [sw, sh] = PAGE_SIZES[cfg.size] || PAGE_SIZES.A4
  const pw = landscape ? sh : sw, ph = landscape ? sw : sh
  const phPx = ph * 3.7795
  const cols = cfg.columns || 1
  useEffect(() => {
    const el = paperRef.current; if (!el) return
    const calc = () => setPages(Math.max(1, Math.ceil((el.scrollHeight - 2) / phPx)))
    calc()
    const ro = new ResizeObserver(calc); ro.observe(el)
    return () => ro.disconnect()
  }, [ready, phPx])

  useEffect(() => { if (editor) editor.view.dispatch(editor.state.tr) }, [checkOn, wordsText, editor])
  // A document made from a template: fill it in once, then forget the template.
  useEffect(() => {
    if (!ready || !editor || !doc.template) return
    const m = ydoc.getMap('settings')
    if (m.get('tplDone')) return
    m.set('tplDone', true)
    if (editor.isEmpty) { editor.commands.setContent(templateHtml(doc.template)); setTimeout(writeMeta, 400) }
    Object.entries(LETTERHEAD).forEach(([k, v]) => m.set(k, v))
    supabase.from('workspace_docs').update({ template: null }).eq('id', doc.id).then(() => {})
  }, [ready, editor])

  // Save: send everything now. A document with no folder (or an admin who wants to move it) gets the folder dialog.
  const saveRef = useRef(null)
  const saveNow = async () => {
    await syncRef.current?._flush?.()
    if (editor) await supabase.from('workspace_docs').update({ thumb: thumbOf(editor.getJSON()), updated_at: new Date().toISOString() }).eq('id', doc.id)
    if (!doc.folder_id || isAdmin) { onSave?.(); return }
    setSavedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }))
  }

  saveRef.current = saveNow

  // Keep the Files-page preview current: write it right after a template/upload is filled in, and the moment this tab is left.
  const writeMeta = async () => {
    if (!editor || editor.isEmpty) return
    await supabase.from('workspace_docs').update({ body_text: editor.getText().slice(0, 200000), thumb: thumbOf(editor.getJSON()), updated_at: new Date().toISOString() }).eq('id', doc.id)
    onMeta?.()
  }
  useEffect(() => { if (!visible) writeMeta() }, [visible]) // eslint-disable-line
  useEffect(() => { logAudit('open', { id: doc.id, title: doc.title }, me) }, [])   // eslint-disable-line
  const metaRef = useRef(null); metaRef.current = writeMeta
  useEffect(() => () => { metaRef.current?.() }, [])   // closing the tab writes the preview straight away
  useEffect(() => {
    if (!ready || !editor || doc.thumb || editor.isEmpty) return
    supabase.from('workspace_docs').update({ thumb: thumbOf(editor.getJSON()) }).eq('id', doc.id).then(() => {})
  }, [ready, editor]) // eslint-disable-line

  const rename = async () => {
    const t = cleanTitle(title); setTitle(t)
    if (t === doc.title) return
    await supabase.from('workspace_docs').update({ title: t, updated_by: me, updated_at: new Date().toISOString() }).eq('id', doc.id)
    onTitle?.(t)
  }
  // Upload a Word file: Bmei04 text is found by its font (or its letters) and turned into Unicode, or kept tagged, as the Paste setting says.
  const importDocx = async f => {
    if (!f || !editor) return
    setNotice('Reading ' + f.name + '…')
    try {
      const mode = pasteRef.current === 'convert' ? 'convert' : 'tag'
      const { docxToHtml, importSummary } = await import('./lib/workspaceDocxImport')
      const { html, stats } = await docxToHtml(await f.arrayBuffer(), { mode })
      editor.chain().focus().insertContent(html).run()
      setNotice(importSummary(f.name, stats, mode)); setTimeout(writeMeta, 400)
    } catch (err) { setNotice('Could not open this file: ' + err.message) }
  }
  useEffect(() => {
    if (!ready || !editor || !importFile || importedRef.current) return
    importedRef.current = true
    importDocx(importFile)
  }, [ready, editor])
  const addImage = f => {
    if (!f || !editor) return
    if (f.size > 3 * 1024 * 1024) { alert('Pick an image under 3 MB.'); return }
    const r = new FileReader()
    r.onload = () => {
      // Pictures are stored inside the document, so big ones are shrunk first (max 1400 px wide, JPEG) to keep documents light.
      const put = src => editor.chain().focus().setImage({ src }).run()
      if (f.size < 250 * 1024 || /gif|svg/i.test(f.type)) return put(r.result)
      const im = new Image()
      im.onload = () => {
        const k = Math.min(1, 1400 / im.width), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k)
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height)
        put(c.toDataURL('image/jpeg', 0.82))
      }
      im.onerror = () => put(r.result)
      im.src = r.result
    }
    r.readAsDataURL(f)
  }
  const exportDocx = async () => {
    if (!isAdmin) return
    const { exportDocx: run } = await import('./lib/workspaceDocx')
    let wmLogoPng = ''
    if (guard.wm_logo) {
      try {   // the logo drawn faintly on a square transparent picture, so Word shows it behind the text on every page
        const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `data:image/jpeg;base64,${LOGO_BASE64}` })
        const c = document.createElement('canvas'); c.width = c.height = 800; const g = c.getContext('2d')
        g.globalAlpha = 0.09; const k = Math.min(800 / img.width, 800 / img.height); g.drawImage(img, (800 - img.width * k) / 2, (800 - img.height * k) / 2, img.width * k, img.height * k)
        wmLogoPng = c.toDataURL('image/png').split(',')[1]
      } catch { wmLogoPng = '' }
    }
    await run(editor.getJSON(), cleanTitle(title), { settings: { ...cfg, watermark: guard.wm_text, wmLogo: guard.wm_logo }, inst: getInstitute(), logo: LOGO_BASE64, wmLogoPng, fonts: { bmei: BMEI04_BASE64, mayek: NotoSansMeeteiMayek } })
    logAudit('export word', { id: doc.id, title }, me)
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

  const printMerged = (html, n) => { if (!isAdmin) return; logAudit('print merged', { id: doc.id, title }, me, `${n} letters`); printDocument({ ...printArgs(), bodyHtml: html }) }
  const printNow = () => { if (!isAdmin) return; logAudit('print', { id: doc.id, title }, me); printDocument(printArgs()) }
  const printArgs = () => ({
    title: cleanTitle(title), bodyHtml: editor.getHTML(), json: editor.getJSON(), settings: { ...cfg, watermark: guard.wm_text, wmLogo: guard.wm_logo }, inst: getInstitute(),
    logoSrc: `data:image/jpeg;base64,${LOGO_BASE64}`, margin: MARGINS[margin], landscape, size: PAGE_SIZES[cfg.size] || PAGE_SIZES.A4, columns: cfg.columns || 1, fonts: { mayek: NotoSansMeeteiMayek, bmei: BMEI04_BASE64 },
  })
  const issues = useMemo(() => (checkOn && editor ? collectIssues(editor.state.doc, chkRef.current.list) : []), [checkOn, rev, wordsText, editor]) // eslint-disable-line
  const gotoIssue = () => {
    if (!issues.length) return
    const sel = editor.state.selection.to
    const i = issues.find(x => x.from >= sel) || issues[0]
    editor.chain().focus().setTextSelection({ from: i.from, to: i.to }).scrollIntoView().run()
  }
  const fixIssue = () => {
    const sel = editor.state.selection
    const i = issues.find(x => x.fix && x.from === sel.from && x.to === sel.to)
    if (i) editor.chain().focus().insertContentAt({ from: i.from, to: i.to }, i.fix).run()
  }
  const saveWords = t => { setWordsText(t); try { localStorage.setItem('gnsi.ws.mayekWords', t) } catch { /* this device only */ } }
  const setPaste = v => { setPasteMode(v); try { localStorage.setItem('gnsi.ws.pasteMode', v) } catch { /* ignore */ } }
  const docLines = () => { const out = []; editor.state.doc.descendants(n => { if (n.isTextblock) { out.push(n.textContent); return false } }); return out }
  const paperInfo = () => readPaper(docLines())
  const buildSets = () => {
    const r = paperInfo()
    if (!r.count) { alert('No numbered questions found. Write them as:\n1. Question\n(a) … (b) … (c) … (d) …\nAns: b'); return }
    editor.chain().focus('end').insertContent(setsHtml(r.model, { ...paperOpts, title: cleanTitle(title) })).run()
    setDlg(null)
  }
  const translateSel = async () => {
    const { from, to, empty } = editor.state.selection
    if (empty) { alert('Select the text to translate first.'); return }
    const src = editor.state.doc.textBetween(from, to, '\n')
    setBusy('Translating…')
    try {
      const r = await translate(src, tr === 'toMayek' ? 'en' : 'mni-Mtei', tr === 'toMayek' ? 'mni-Mtei' : 'en', null, { eachLine: true })
      if (r.text) editor.chain().focus().insertContentAt({ from, to }, r.text).run()
    } catch (err) { alert('Could not translate: ' + err.message) }
    setBusy('')
  }
  const dockKey = c => {
    if (mayekFont === 'bmei04' || /bmei04/i.test(ts.fontFamily || '')) editor.chain().focus().insertContent({ type: 'text', text: c.key, marks: [{ type: 'textStyle', attrs: { fontFamily: 'Bmei04' } }] }).run()
    else editor.chain().focus().insertContent(c.char).run()
  }
  const allChars = useMemo(() => getAllCharacters(), [])

  // --- find & replace, painter, case, sizes, symbols, counts, view modes
  useEffect(() => { if (editor) editor.view.dispatch(editor.state.tr) }, [find.term, find.cs, find.cur, editor])
  const locked = guard.locked && !isAdmin
  useEffect(() => { editor?.setEditable(!readMode && !locked) }, [readMode, locked, editor])
  // An automatic snapshot every 10 minutes while the document is being changed.
  useEffect(() => {
    const t = setInterval(() => { if (dirtyRef.current && editor && !editor.isEmpty) { dirtyRef.current = false; saveVersion(doc.id, editor, me, { label: 'Automatic', auto: true }) } }, AUTO_EVERY_MS)
    return () => clearInterval(t)
  }, [editor]) // eslint-disable-line
  useEffect(() => { editor?.setOptions({ editorProps: { attributes: { spellcheck: spell ? 'true' : 'false' } } }) }, [spell, editor])
  useEffect(() => {
    const onKey = ev => {
      if (!(ev.ctrlKey || ev.metaKey) || !rootRef.current?.contains(document.activeElement)) return
      const k = ev.key.toLowerCase()
      if (k === 'f' || k === 'h') { ev.preventDefault(); setFind(f => ({ ...f, open: true })) }
      if (k === 'k') { ev.preventDefault(); setPalette(true) }
      if (k === '/') { ev.preventDefault(); setDlg('shortcuts') }
    }
    const onFs = () => setFs(!!document.fullscreenElement)
    window.addEventListener('keydown', onKey); document.addEventListener('fullscreenchange', onFs)
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFs) }
  }, [])
  const matches = useMemo(() => (editor && find.term ? findAll(editor.state.doc, find.term, find.cs) : []), [editor, find.term, find.cs, rev]) // eslint-disable-line
  const goMatch = d => {
    if (!matches.length) return
    const n = (find.cur + d + matches.length) % matches.length
    setFind(f => ({ ...f, cur: n }))
    editor.chain().setTextSelection({ from: matches[n].from, to: matches[n].to }).scrollIntoView().run()
  }
  const replaceOne = () => {
    const m = matches[Math.min(find.cur, matches.length - 1)]; if (!m) return
    editor.chain().insertContentAt({ from: m.from, to: m.to }, find.repl).run()
  }
  const replaceAll = () => {
    if (!matches.length) return
    let tr = editor.state.tr
    for (const m of [...matches].reverse()) tr = find.repl ? tr.insertText(find.repl, m.from, m.to) : tr.delete(m.from, m.to)
    editor.view.dispatch(tr); setNotice(`Replaced ${matches.length} place${matches.length > 1 ? 's' : ''}.`)
  }
  const STEPS = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72]
  const bump = d => {
    const cur = parseFloat(ts.fontSize) || 12
    const next = d > 0 ? STEPS.find(x => x > cur) || cur : [...STEPS].reverse().find(x => x < cur) || cur
    editor.chain().focus().setFontSize(next + 'pt').run()
  }
  const addFootnote = () => { const t = window.prompt('Footnote text'); if (t && t.trim()) editor.chain().focus().insertFootnote(t.trim()).run() }
  const copyFmt = () => { const st = editor.state; setPainter(st.storedMarks || st.selection.$from.marks()) }
  const doClip = async kind => {
    editor.commands.focus()
    if (kind === 'paste') {
      try { const t = await navigator.clipboard.readText(); if (t.trim() === CLIP_TOKEN && heldSlice) { editor.view.dispatch(editor.state.tr.replaceSelection(heldSlice)); return } if (t) editor.chain().focus().insertContent(t.replace(/\r?\n/g, '<br>')).run() } catch { alert('Allow clipboard access, or press Ctrl+V.') }
    } else document.execCommand(kind)
  }
  const stats = () => {
    const sel = editor.state.selection
    const txt = sel.empty ? editor.getText() : editor.state.doc.textBetween(sel.from, sel.to, ' ')
    let paras = 0; editor.state.doc.descendants(n => { if (n.isTextblock && n.textContent.trim()) paras++ })
    return { scope: sel.empty ? 'Whole document' : 'Selection', words: txt.trim().split(/\s+/).filter(Boolean).length, chars: txt.replace(/\n/g, '').length, charsNoSp: txt.replace(/\s/g, '').length, paras, pages }
  }
  const toggleFs = () => { if (document.fullscreenElement) document.exitFullscreen(); else rootRef.current?.requestFullscreen?.() }
  const navHeads = []
  if (navOpen && editor) editor.state.doc.descendants((n, pos) => { if (n.type.name === 'heading' && n.textContent.trim()) navHeads.push({ level: n.attrs.level, text: n.textContent, pos }) })

  const commands = editor ? [
    { group: 'Format', label: 'Bold', ic: null, run: () => editor.chain().focus().toggleBold().run() },
    { group: 'Format', label: 'Italic', run: () => editor.chain().focus().toggleItalic().run() },
    { group: 'Format', label: 'Underline', run: () => editor.chain().focus().toggleUnderline().run() },
    { group: 'Format', label: 'Heading 1', run: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
    { group: 'Format', label: 'Heading 2', run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { group: 'Format', label: 'Align left', ic: 'left', run: () => editor.chain().focus().setTextAlign('left').run() },
    { group: 'Format', label: 'Align centre', ic: 'center', run: () => editor.chain().focus().setTextAlign('center').run() },
    { group: 'Format', label: 'Justify', ic: 'justify', run: () => editor.chain().focus().setTextAlign('justify').run() },
    { group: 'Format', label: 'Bulleted list', ic: 'bullets', run: () => editor.chain().focus().toggleBulletList().run() },
    { group: 'Format', label: 'Numbered list', ic: 'numbers', run: () => editor.chain().focus().toggleOrderedList().run() },
    { group: 'Format', label: 'Line spacing 1.5', ic: 'spacing', run: () => editor.chain().focus().setLineHeight('1.5').run() },
    { group: 'Format', label: 'Line spacing 2', ic: 'spacing', run: () => editor.chain().focus().setLineHeight('2').run() },
    { group: 'Format', label: 'UPPERCASE selection', keys: 'case capital', run: () => changeCase(editor, 'upper') },
    { group: 'Format', label: 'lowercase selection', keys: 'case small', run: () => changeCase(editor, 'lower') },
    { group: 'Format', label: 'Clear formatting', ic: 'eraser', run: () => editor.chain().focus().unsetAllMarks().unsetTextAlign().run() },
    { group: 'Insert', label: 'Table', ic: 'table', run: () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { group: 'Insert', label: 'Page break', ic: 'pagebreak', run: () => editor.chain().focus().setPageBreak().run() },
    { group: 'Insert', label: 'Contents list', ic: 'toc', keys: 'table of contents', run: () => editor.chain().focus().insertToc().run() },
    { group: 'Insert', label: 'Picture', ic: 'image', keys: 'image photo', run: () => imgRef.current?.click() },
    { group: 'Insert', label: 'Symbol', keys: 'special character', run: () => setDlg('sym') },
    { group: 'Insert', label: 'Today’s date', ic: 'calendar', run: () => editor.chain().focus().insertContent(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })).run() },
    { group: 'Insert', label: 'Link', ic: 'link', run: setLink },
    { group: 'Page', label: 'Landscape', keys: 'orientation', run: () => setCfgKey('landscape', true) },
    { group: 'Page', label: 'Portrait', keys: 'orientation', run: () => setCfgKey('landscape', false) },
    { group: 'Page', label: 'Two columns', keys: 'columns', run: () => setCfgKey('columns', 2) },
    { group: 'Page', label: 'One column', keys: 'columns', run: () => setCfgKey('columns', 1) },
    { group: 'Page', label: 'Header, footer and page numbers', ic: 'header', keys: 'letterhead logo', run: () => setDlg('hf') },
    { group: 'Page', label: 'Watermark', ic: 'drop', keys: 'draft confidential', run: () => setDlg('wm') },
    { group: 'Mayek', label: bi ? 'Bilingual typing off' : 'Bilingual typing on (English + Mayek fonts switch by themselves)', ic: 'globe', keys: 'english meitei font auto', run: () => setBilingual(!bi) },
    { group: 'Mayek', label: 'Fix fonts of the whole document (English / Mayek)', ic: 'globe', keys: 'bilingual apply', run: () => { const { state, view } = editor; view.dispatch(applyScriptFonts(state.tr, 0, state.doc.content.size, enFont).setMeta('bilingual', true)) } },
    { group: 'Mayek', label: 'Convert Bmei04 text to Unicode', ic: 'hash', run: toUnicode },
    { group: 'Mayek', label: 'Mayek check on/off', ic: 'ok', keys: 'spelling letter order', run: () => setCheckOn(o => !o) },
    { group: 'Mayek', label: 'Mayek numerals on/off', keys: 'digits', run: () => setNumOn(o => !o) },
    { group: 'Mayek', label: 'Mayek keys panel', ic: 'keyboard', run: () => setKeysOpen(o => !o) },
    { group: 'Mayek', label: 'Translate selection', ic: 'globe', run: translateSel },
    { group: 'Paper', label: 'Make question-paper sets', ic: 'shuffle', keys: 'set A B C answer key', run: () => setDlg('paper') },
    { group: 'Paper', label: 'Check questions', ic: 'ok', run: () => { const r = paperInfo(); alert(`${r.count} question(s) found.` + (r.problems.length ? '\n\n' + r.problems.slice(0, 15).join('\n') : '\nAll have options and an answer.')) } },
    { group: 'Tools', label: 'Find and replace', ic: 'find', run: () => setFind(f => ({ ...f, open: true })) },
    { group: 'Tools', label: 'Word count', ic: 'words', run: () => setDlg('count') },
    { group: 'Insert', label: 'Footnote', ic: null, keys: 'note reference', run: addFootnote },
    { group: 'Tools', label: autoCorrect ? 'AutoCorrect off' : 'AutoCorrect on', keys: 'smart quotes dash', run: toggleAutoCorrect },
    { group: 'Tools', label: 'Keyboard shortcuts', ic: 'keyboard', keys: 'help keys', run: () => setDlg('shortcuts') },
    ...STYLE_PRESETS.map(p => ({ group: 'Format', label: 'Style: ' + p.label, keys: 'heading title caption', run: () => applyPreset(editor, p.id) })),
    { group: 'Tools', label: 'Comments panel', ic: 'words', keys: 'review note reply', run: () => setCmtOpen(o => !o) },
    { group: 'Tools', label: 'Mail-merge letters', ic: 'table', keys: 'fields excel names', run: () => setDlg('merge') },
    { group: 'Page', label: 'Page border: thin', run: () => setCfgKey('border', 'thin') },
    { group: 'Page', label: 'Page border: double', run: () => setCfgKey('border', 'double') },
    { group: 'Page', label: 'Page border: none', run: () => setCfgKey('border', '') },
    { group: 'Tools', label: 'Icon guide: what every icon does', ic: 'help', keys: 'help instructions', run: () => setDlg('guide') },
    { group: 'Tools', label: 'Version history', ic: 'history', keys: 'restore undo old', run: () => setDlg('ver') },
    { group: 'Tools', label: 'English spell-check on/off', ic: 'abc', run: () => setSpell(x => !x) },
    { group: 'View', label: 'Full screen', ic: 'full', run: toggleFs },
    { group: 'View', label: 'Read mode', ic: 'book', run: () => setReadMode(r => !r) },
    { group: 'View', label: 'Navigation pane', ic: 'nav', keys: 'headings', run: () => setNavOpen(o => !o) },
    { group: 'View', label: 'Zoom 150%', run: () => setZoom(150) },
    { group: 'View', label: 'Zoom 100%', run: () => setZoom(100) },
    { group: 'File', label: 'Save to a folder', ic: 'save', run: saveNow },
    { group: 'File', label: 'Upload a Word file (.docx)', ic: 'upload', run: () => fileRef.current?.click() },
    ...(isAdmin ? [
      { group: 'File', label: 'Print / Save as PDF', ic: 'print', run: () => printNow() },
      { group: 'File', label: 'Download as Word', ic: 'download', run: exportDocx },
      { group: 'Admin', label: guard.locked ? 'Unlock this document for staff' : 'Lock this document for staff', ic: 'lock', run: () => setGuard({ locked: !guard.locked }) },
    ] : []),
  ] : []

  const e = editor
  const ts = e?.getAttributes('textStyle') || {}
  const stLabel = { online: '● Saved & live', offline: '○ Offline — saved on this device', connecting: '… Connecting' }[status]
  const vars = { '--pw': pw + 'mm', '--ph': ph + 'mm', '--pm': MARGINS[margin] + 'mm', '--z': zoom / 100, '--pagesize': `${pw}mm ${ph}mm`, '--cols': cols }
  const curPage = 1
  void rev, void curPage

  return (
    <div ref={el => { areaRef.current = el; rootRef.current = el }} className="wsroot" style={{ position: 'relative' }}>
      <style>{PAGE_CSS}{isAdmin ? '' : '@media print{body *{display:none!important}}'}</style>
      <div className="wtop" style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' }}>
        <button type="button" onClick={onBack} style={{ border: '1px solid #d3d9e4', background: '#fff', borderRadius: 8, padding: '6px 12px', fontWeight: 700, cursor: 'pointer' }}>← Files</button>
        <input value={title} onChange={ev => setTitle(ev.target.value)} onBlur={rename} onKeyDown={ev => ev.key === 'Enter' && ev.currentTarget.blur()}
          style={{ flex: 1, minWidth: 180, fontSize: 17, fontWeight: 800, border: '1px solid transparent', borderRadius: 8, padding: '6px 8px', background: 'transparent' }} />
        <span style={{ fontSize: 12, fontWeight: 700, color: status === 'online' ? '#15803d' : '#b45309' }}>{stLabel}</span>
        <button type="button" onClick={saveNow} style={{ border: 0, background: '#1e3a5f', color: '#fff', borderRadius: 8, padding: '7px 16px', fontWeight: 800, cursor: 'pointer' }}>💾 Save</button>
        <span style={{ fontSize: 12, fontWeight: 700, color: doc.folder_id ? '#15803d' : '#b45309' }}>{doc.folder_id ? (savedAt ? `📁 Saved ${savedAt}` : '📁 In a folder') : '⚠ Not in a folder yet — press Save'}</span>
        <PresenceBar people={people} />
        <button type="button" onClick={toggleFs} title={fs ? 'Leave full screen (Esc)' : 'Work in full screen'} style={{ border: '1px solid #d3d9e4', background: '#fff', borderRadius: 8, padding: '6px 10px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}><Ic n={fs ? 'exitfull' : 'full'} size={16} />{fs ? 'Exit full screen' : 'Full screen'}</button>
        <BmeiKeyboardToggle kb={kb} />
        <select value={mayekFont} onChange={ev => pickMayekFont(ev.target.value)} title="How Meetei Mayek is shown while you type: Bmei04 font (plain letters, like Word) or Unicode (Noto Sans)" style={{ border: '1px solid #d3d9e4', borderRadius: 8, padding: '6px 8px', fontWeight: 600 }}>
          <option value="bmei04">Mayek: Bmei04 font</option><option value="unicode">Mayek: Unicode (Noto)</option>
        </select>
        <button type="button" onClick={() => setDlg('guide')} title="Icon guide: what every icon does" style={{ border: '1px solid #d3d9e4', background: '#fff', borderRadius: 8, padding: '6px 12px', fontWeight: 700, cursor: 'pointer' }}>❓ Guide</button>
        <button type="button" onClick={() => setBilingual(!bi)} aria-pressed={bi} title="Bilingual: English and Meetei Mayek. The font changes by itself for each language as you type. Alt+M switches the Mayek keyboard on and off."
          style={{ border: '1px solid ' + (bi ? '#1d4ed8' : '#d3d9e4'), background: bi ? '#1d4ed8' : '#fff', color: bi ? '#fff' : '#334155', borderRadius: 8, padding: '6px 12px', fontWeight: 700, cursor: 'pointer' }}>🌐 Bilingual {bi ? 'on' : 'off'}</button>
        {bi && <select value={enFont} onChange={ev => pickEnFont(ev.target.value)} title="Font used for English text" style={{ border: '1px solid #d3d9e4', borderRadius: 8, padding: '6px 8px', fontWeight: 600 }}>
          {FONTS.filter(f => f !== 'Bmei04' && f !== MAYEK_FONT).map(f => <option key={f} value={f}>English: {f}</option>)}</select>}
      </div>
      {locked && <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', color: '#9a3412', borderRadius: 10, padding: '8px 12px', margin: '0 0 8px', fontSize: 13.5 }}>🔒 An admin has locked this document. You can read it but not edit it.</div>}
      {notice && <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', borderRadius: 10, padding: '8px 12px', margin: '0 0 8px', fontSize: 13.5, display: 'flex', gap: 10, alignItems: 'flex-start' }}><span style={{ flex: 1 }}>{notice}</span><button type="button" onClick={() => setNotice('')} style={{ border: 0, background: 'transparent', cursor: 'pointer' }}>✕</button></div>}
      <div className="wsw" style={vars} ref={wswRef}>
        <div className="tabs">
          <button type="button" className="tab file" onClick={() => setMenu(m => !m)}>☰ File</button>
          {TABS.map(t => <button key={t} type="button" className={'tab' + (tab === t && (ribbonOpen || ribbonPop) ? ' on' : '')} onClick={() => { setTab(t); setMenu(false); if (!ribbonOpen) setRibbonPop(true) }}>{t}</button>)}
          <span style={{ flex: 1 }} />
          <button type="button" className="tab" onClick={() => foldRibbon(!ribbonOpen)} title={ribbonOpen ? 'Fold the ribbon away for more room' : 'Keep the ribbon open'}>{ribbonOpen ? '▲ Fold' : '▼ Ribbon'}</button>
        </div>
        {menu && (
          <div className="fmenu" style={{ left: 10, top: 40 }} onMouseLeave={() => setMenu(false)}>
            <button type="button" onClick={() => { setMenu(false); saveNow() }}>💾 Save to a folder</button>
            <button type="button" onClick={() => { setMenu(false); setDlg('guide') }}>❓ Icon guide</button>
            <button type="button" onClick={() => { setMenu(false); setDlg('ver') }}>🕘 Version history</button>
            <button type="button" onClick={() => { setMenu(false); setPalette(true) }}>⌘ Command search (Ctrl+K)</button>
            <button type="button" onClick={() => { setMenu(false); fileRef.current?.click() }}>⬆ Upload a Word file (.docx) into this document</button>
            {isAdmin && <>
              <button type="button" onClick={() => { setMenu(false); exportDocx() }}>⬇ Download as Word (.docx)</button>
              <button type="button" onClick={() => { setMenu(false); printNow() }}>🖨 Print / Save as PDF</button>
            </>}
            {!isAdmin && <div style={{ padding: '8px 12px', fontSize: 12.5, color: '#64748b', maxWidth: 260 }}>This document is saved in the ERP only. Export and print are for admins.</div>}
            <button type="button" onClick={onBack}>📁 Close — back to files</button>
          </div>
        )}
        {e && (ribbonOpen || ribbonPop) && (
          <div className="ribbon">
            {tab === 'Home' && <>
              <G name="Undo">
                <B ic="undo" t="Undo (Ctrl+Z)" cmd={() => e.chain().focus().undo().run()} disabled={!e.can().undo?.()} />
                <B ic="redo" t="Redo (Ctrl+Y)" cmd={() => e.chain().focus().redo().run()} disabled={!e.can().redo?.()} />
              </G>
              <G name="Clipboard">
                <B big ic="paste" t="Paste text from the clipboard" cmd={() => doClip('paste')}>Paste</B>
                <div className="col"><B ic="cut" t="Cut" cmd={() => doClip('cut')}>Cut</B><B ic="copy" t="Copy" cmd={() => doClip('copy')}>Copy</B></div>
                <B ic="painter" t="Format painter: copy the look of the text, then select other text to paint it" on={!!painter} cmd={copyFmt}>Painter</B>
              </G>
              <G name="Font">
                <div className="row">
                  <select value={ts.fontFamily || ''} style={{ width: 128, fontFamily: ts.fontFamily || 'inherit' }} onChange={ev => ev.target.value ? e.chain().focus().setFontFamily(ev.target.value).run() : e.chain().focus().unsetFontFamily().run()} title="Font">
                    <option value="">Font</option>{FONTS.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                  <select value={ts.fontSize || ''} style={{ width: 66 }} onChange={ev => ev.target.value ? e.chain().focus().setFontSize(ev.target.value).run() : e.chain().focus().unsetFontSize().run()} title="Size">
                    <option value="">Size</option>{SIZES.map(z => <option key={z} value={z}>{z}</option>)}
                  </select>
                  <B ic="grow" t="Bigger text" cmd={() => bump(1)} />
                  <B ic="shrink" t="Smaller text" cmd={() => bump(-1)} />
                  <select value="" style={{ width: 62 }} onChange={ev => { if (ev.target.value) changeCase(e, ev.target.value) }} title="Change case of the selected text">
                    <option value="">Aa</option><option value="upper">UPPERCASE</option><option value="lower">lowercase</option><option value="title">Title Case</option><option value="sentence">Sentence case</option>
                  </select>
                </div>
                <div className="row">
                  <B t="Bold (Ctrl+B)" on={e.isActive('bold')} cmd={() => e.chain().focus().toggleBold().run()}><b>B</b></B>
                  <B t="Italic (Ctrl+I)" on={e.isActive('italic')} cmd={() => e.chain().focus().toggleItalic().run()}><i>I</i></B>
                  <B t="Underline (Ctrl+U)" on={e.isActive('underline')} cmd={() => e.chain().focus().toggleUnderline().run()}><u>U</u></B>
                  <B t="Strikethrough" on={e.isActive('strike')} cmd={() => e.chain().focus().toggleStrike().run()}><s>S</s></B>
                  <B t="Subscript (x₂)" on={e.isActive('subscript')} cmd={() => e.chain().focus().toggleSubscript().run()}>x<sub>2</sub></B>
                  <B t="Superscript (x²)" on={e.isActive('superscript')} cmd={() => e.chain().focus().toggleSuperscript().run()}>x<sup>2</sup></B>
                  <CB ic="grow" t="Text colour" value={ts.color || '#111111'} onChange={v => e.chain().focus().setColor(v).run()} />
                  <CB ic="drop" t="Highlight colour" value="#fff2a8" onChange={v => e.chain().focus().toggleHighlight({ color: v }).run()} />
                  <B ic="eraser" t="Clear formatting" cmd={() => e.chain().focus().unsetAllMarks().unsetTextAlign().run()} />
                </div>
              </G>
              <G name="Paragraph">
                <div className="row">
                  <B ic="bullets" t="Bulleted list" on={e.isActive('bulletList')} cmd={() => e.chain().focus().toggleBulletList().run()} />
                  <B ic="numbers" t="Numbered list" on={e.isActive('orderedList')} cmd={() => e.chain().focus().toggleOrderedList().run()} />
                  <B ic="check" t="Checklist" on={e.isActive('taskList')} cmd={() => e.chain().focus().toggleTaskList().run()} />
                  <B ic="outdent" t="Decrease indent" cmd={() => (e.isActive('listItem') ? e.chain().focus().liftListItem('listItem').run() : e.chain().focus().changeIndent(-1).run())} />
                  <B ic="indent" t="Increase indent" cmd={() => (e.isActive('listItem') ? e.chain().focus().sinkListItem('listItem').run() : e.chain().focus().changeIndent(1).run())} />
                </div>
                <div className="row">
                  {[['left', 'Align left'], ['center', 'Centre'], ['right', 'Align right'], ['justify', 'Justify']].map(([a, l]) => (
                    <B key={a} ic={a} t={l} on={e.isActive({ textAlign: a })} cmd={() => e.chain().focus().setTextAlign(a).run()} />
                  ))}
                  <select value={e.getAttributes('paragraph').lineHeight || ''} style={{ width: 88 }} onChange={ev => e.chain().focus().setLineHeight(ev.target.value || null).run()} title="Line spacing">
                    <option value="">Spacing</option>{['1', '1.15', '1.5', '2', '2.5', '3'].map(v => <option key={v} value={v}>{v}</option>)}
                  </select>
                  <select value="" style={{ width: 84 }} title="Space before and after the paragraph" onChange={ev => { const [b, a] = ev.target.value.split('/'); if (ev.target.value) e.chain().focus().setSpace(b === '' ? null : +b, a === '' ? null : +a).run() }}>
                    <option value="">Para gap</option><option value="/">Default</option><option value="0/0">None</option><option value="0/6">6 pt after</option><option value="0/12">12 pt after</option><option value="6/6">6 before + after</option><option value="12/12">12 before + after</option>
                  </select>
                </div>
              </G>
              <G name="Style gallery"><div className="gal">{STYLE_PRESETS.map(p => <button key={p.id} type="button" style={{ ...Object.fromEntries(p.css.split(';').map(x => x.split(':')).map(([k, v]) => [k.replace(/-(\w)/g, (_m, c) => c.toUpperCase()), v])) }} title={`Make this paragraph a ${p.label}`} onMouseDown={ev => ev.preventDefault()} onClick={() => applyPreset(e, p.id)}>{p.label}</button>)}</div></G>
              <G name="Styles">
                <div className="row">
                  <select value={[1, 2, 3, 4].find(l => e.isActive('heading', { level: l })) || 0} onChange={ev => { const l = +ev.target.value; l ? e.chain().focus().toggleHeading({ level: l }).run() : e.chain().focus().setParagraph().run() }} title="Paragraph style">
                    <option value={0}>Normal</option><option value={1}>Heading 1</option><option value={2}>Heading 2</option><option value={3}>Heading 3</option><option value={4}>Heading 4</option>
                  </select>
                  <B ic="quote" t="Quote" on={e.isActive('blockquote')} cmd={() => e.chain().focus().toggleBlockquote().run()} />
                </div>
              </G>
              <G name="Editing">
                <B big ic="find" t="Find and replace (Ctrl+F)" on={find.open} cmd={() => setFind(f => ({ ...f, open: !f.open }))}>Find</B>
                <B ic="select" t="Select all (Ctrl+A)" cmd={() => e.chain().focus().selectAll().run()} />
              </G>
              <G name="Mayek">
                <B big ic="hash" t="Turn text typed in the Bmei04 font into real Unicode Meetei Mayek (selection, or everything)" cmd={toUnicode}>Bmei04→Unicode</B>
              </G>
            </>}
            {tab === 'Insert' && <>
              <G name="Pages">
                <B big ic="pagebreak" t="Start a new page (Ctrl+Enter)" cmd={() => e.chain().focus().setPageBreak().run()}>Page break</B>
                <B big ic="blank" t="Blank page" cmd={() => e.chain().focus().setPageBreak().insertContent('<p></p>').setPageBreak().run()}>Blank page</B>
                <B big ic="toc" t="Contents list from the headings" cmd={() => e.chain().focus().insertToc().run()}>Contents</B>
                <B big ic="header" t="Header, footer and page numbers" cmd={() => setDlg('hf')}>Header/Footer</B>
              </G>
              <G name="Table">
                <B big ic="table" t="Insert a 3×3 table" cmd={() => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>Table</B>
                {e.isActive('table') && <div className="col">
                  <div className="row">
                    <B t="Row above" cmd={() => e.chain().focus().addRowBefore().run()}>＋Row↑</B><B t="Row below" cmd={() => e.chain().focus().addRowAfter().run()}>＋Row↓</B>
                    <B t="Column left" cmd={() => e.chain().focus().addColumnBefore().run()}>＋Col←</B><B t="Column right" cmd={() => e.chain().focus().addColumnAfter().run()}>＋Col→</B>
                  </div>
                  <div className="row">
                    <B t="Delete row" cmd={() => e.chain().focus().deleteRow().run()}>−Row</B><B t="Delete column" cmd={() => e.chain().focus().deleteColumn().run()}>−Col</B>
                    <B t="Merge or split cells" cmd={() => e.chain().focus().mergeOrSplit().run()}>Merge</B><B t="Turn the first row into a heading row" cmd={() => e.chain().focus().toggleHeaderRow().run()}>Heading row</B>
                    <CB ic="drop" t="Cell shading" value="#dbe7ff" onChange={v => e.chain().focus().setCellAttribute('backgroundColor', v).run()} />
                    <B t="Delete table" cmd={() => e.chain().focus().deleteTable().run()}>✕ Table</B>
                  </div>
                </div>}
              </G>
              <G name="Picture">
                <B big ic="image" t="Insert a picture" cmd={() => imgRef.current?.click()}>Picture</B>
                {e.isActive('image') && <div className="col">{['25%', '50%', '75%', '100%'].map(w => <B key={w} t={'Picture width ' + w} on={e.getAttributes('image').width === w} cmd={() => e.chain().focus().updateAttributes('image', { width: w }).run()}>{w}</B>)}</div>}
              </G>
              <G name="Notes"><B big gl="¹" t="Footnote: a small number in the text and the note listed under the page (Ctrl+Alt+F)" cmd={addFootnote}>Footnote</B></G>
              <G name="Text">
                <B big ic="calendar" t="Insert today's date" cmd={() => e.chain().focus().insertContent(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })).run()}>Date</B>
                <B big ic="clock" t="Insert the time" cmd={() => e.chain().focus().insertContent(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })).run()}>Time</B>
                <B big gl="Ω" t="Symbols and special characters" cmd={() => setDlg('sym')}>Symbol</B>
                <B big ic="link" t="Link" on={e.isActive('link')} cmd={setLink}>Link</B>
                <B big ic="line" t="Horizontal line" cmd={() => e.chain().focus().setHorizontalRule().run()}>Line</B>
                <B big ic="code" t="Code block" on={e.isActive('codeBlock')} cmd={() => e.chain().focus().toggleCodeBlock().run()}>Code</B>
              </G>
              <G name="Word file"><B big ic="upload" t="Upload a .docx — Bmei04 text is found and converted" cmd={() => fileRef.current?.click()}>Upload .docx</B></G>
            </>}
            {tab === 'Page Layout' && <>
              <G name="Margins"><div className="row">{Object.keys(MARGINS).map(k => <B key={k} on={margin === k} cmd={() => setCfgKey('margin', k)}>{k}</B>)}</div></G>
              <G name="Orientation"><div className="row">
                <B on={!landscape} cmd={() => setCfgKey('landscape', false)}>Portrait</B>
                <B on={landscape} cmd={() => setCfgKey('landscape', true)}>Landscape</B>
              </div></G>
              <G name="Paper size">
                <select value={cfg.size || 'A4'} onChange={ev => setCfgKey('size', ev.target.value)}>{Object.entries(PAGE_SIZES).map(([k, [w, h]]) => <option key={k} value={k}>{k} ({w}×{h} mm)</option>)}</select>
              </G>
              <G name="Columns"><div className="row">{[1, 2, 3].map(n => <B key={n} on={cols === n} cmd={() => setCfgKey('columns', n)}>{n}</B>)}</div></G>
              <G name="Page">
                <B big ic="drop" t="Watermark text on every page" on={!!guard.wm_text || guard.wm_logo} cmd={() => setDlg('wm')}>Watermark</B>
                <B big ic="header" t="Letterhead, footer and page numbers" cmd={() => setDlg('hf')}>Header/Footer</B>
              </G>
              <G name="Page border">
                <select value={cfg.border || ''} title="A frame around every page" onChange={ev => setCfgKey('border', ev.target.value)}><option value="">No border</option>{Object.entries(PAGE_BORDERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
              </G>
            </>}
            {tab === 'Review' && <>
              <G name="Proofing">
                <B big ic="ok" gl="“ ”" t="AutoCorrect: smart quotes, long dash (--), ellipsis (...), arrow (->)" on={autoCorrect} cmd={toggleAutoCorrect}>AutoCorrect</B>
                <B big ic="words" t="Words, characters, paragraphs, pages" cmd={() => setDlg('count')}>Word count</B>
                <B big ic="abc" t="English spell-check (red underline in the page)" on={spell} cmd={() => setSpell(x => !x)}>Spelling {spell ? 'on' : 'off'}</B>
                <B big ic="ok" t="Mayek letter-order check" on={checkOn} cmd={() => { setCheckOn(o => !o); setTab('Mayek') }}>Mayek check</B>
              </G>
              <G name="Comments"><B big gl="💬" t="Comments beside the page: add, reply, resolve" on={cmtOpen} cmd={() => setCmtOpen(o => !o)}>Comments</B></G>
              <G name="Merge"><B big ic="table" t="Mail-merge: one filled page for every row of a list ({{name}} fields)" cmd={() => setDlg('merge')}>Mail-merge</B></G>
              <G name="Find"><B big ic="find" t="Find and replace (Ctrl+F)" cmd={() => setFind(f => ({ ...f, open: true }))}>Find</B></G>
              <G name="History">
                <B big ic="history" t="Saved versions: see what changed and restore" cmd={() => setDlg('ver')}>Versions</B>
                {isAdmin && <B big ic="lock" t="Lock: staff can read but not edit" on={guard.locked} cmd={() => setGuard({ locked: !guard.locked })}>{guard.locked ? 'Locked' : 'Lock'}</B>}
              </G>
              <G name="Commands"><B big ic="find" t="Search every command (Ctrl+K)" cmd={() => setPalette(true)}>Ctrl+K</B><B big ic="keyboard" t="Keyboard shortcuts (Ctrl+/)" cmd={() => setDlg('shortcuts')}>Shortcuts</B></G>
            </>}
            {tab === 'Mayek' && <>
              <G name="Pasting">
                <select value={pasteMode} onChange={ev => setPaste(ev.target.value)} title="What to do with Bmei04 text pasted from Word/WPS/Notepad">
                  <option value="convert">Paste: convert Bmei04 → Unicode</option>
                  <option value="tag">Paste: keep, tag as Bmei04 font</option>
                  <option value="off">Paste: leave as it is</option>
                </select>
                <B big ic="hash" t="Turn text in the Bmei04 font into Unicode (selection, or everything)" cmd={toUnicode}>Bmei04→Unicode</B>
              </G>
              <G name="Typing">
                <B big ic="keyboard" t="Show the Mayek keys beside the page" on={keysOpen} cmd={() => setKeysOpen(o => !o)}>Keys panel</B>
                <B big gl="꯱" t="Type digits as Mayek numerals ꯱꯲꯳" on={numOn} cmd={() => setNumOn(o => !o)}>Numerals {numOn ? 'on' : 'off'}</B>
              </G>
              <G name="Check">
                <B big ic="ok" t="Underline wrong letter order" on={checkOn} cmd={() => setCheckOn(o => !o)}>Mayek check {checkOn ? 'on' : 'off'}</B>
                <B t="Next problem" disabled={!checkOn || !issues.length} cmd={gotoIssue}>Next ▸ ({issues.length})</B>
                <B t="Apply the suggested spelling to the selected word" disabled={!checkOn} cmd={fixIssue}>Fix</B>
                <B t="Words you accept, and wrong=right pairs" cmd={() => setDlg('words')}>Word list</B>
              </G>
              <G name="Translate selection">
                <select value={tr} onChange={ev => setTr(ev.target.value)}><option value="toMayek">English → Mayek</option><option value="toEnglish">Mayek → English</option></select>
                <B big ic="globe" t="Translate the selected text" disabled={!!busy} cmd={translateSel}>{busy || 'Translate'}</B>
              </G>
            </>}
            {tab === 'Paper' && <>
              <G name="Questions">
                <B big ic="ok" t="Check the numbered questions in this document" cmd={() => { const r = paperInfo(); alert(`${r.count} question(s) found.` + (r.problems.length ? '\n\n' + r.problems.slice(0, 15).join('\n') : '\nAll have options and an answer.')) }}>Check</B>
                <B big ic="shuffle" t="Make sets A–C and the answer key" cmd={() => setDlg('paper')}>Make sets</B>
              </G>
              <G name="Write like this"><span style={{ fontSize: 12.5, color: '#475569', maxWidth: 300 }}>1. Question<br />(a) … (b) … (c) … (d) …<br />Ans: b</span></G>
            </>}
            {tab === 'View' && <>
              <G name="Views">
                <B big ic="book" t="Read mode: no typing, just reading" on={readMode} cmd={() => setReadMode(r => !r)}>Read mode</B>
                <B big ic="nav" t="Headings of this document" on={navOpen} cmd={() => setNavOpen(o => !o)}>Navigation</B>
                <B big ic={fs ? 'exitfull' : 'full'} t="Full screen (Esc to leave)" on={fs} cmd={toggleFs}>Full screen</B>
              </G>
              <G name="Zoom"><div className="row">{[75, 100, 125, 150].map(z => <B key={z} on={zoom === z} cmd={() => setZoom(z)}>{z}%</B>)}</div></G>
              {isAdmin && <G name="Output"><B big ic="print" t="Print or save as PDF" cmd={() => printNow()}>Print/PDF</B><B big ic="download" t="Download as Word" cmd={exportDocx}>Word</B></G>}
              {!isAdmin && <G name="Saving"><span style={{ fontSize: 12.5, color: '#475569', maxWidth: 260 }}>Saved automatically in the ERP. Export and print are for admins only.</span></G>}
            </>}
          </div>
        )}
        <div className="ruler"><div className="in" style={{ width: `calc(${pw}mm * ${zoom / 100})`, maxWidth: '100%' }} /></div>
        {find.open && (
          <div className="findbar">
            <input autoFocus placeholder="Find" value={find.term} onChange={ev => setFind(f => ({ ...f, term: ev.target.value, cur: 0 }))} onKeyDown={ev => ev.key === 'Enter' && goMatch(ev.shiftKey ? -1 : 1)} />
            <input placeholder="Replace with" value={find.repl} onChange={ev => setFind(f => ({ ...f, repl: ev.target.value }))} />
            <span className="cnt">{find.term ? (matches.length ? `${Math.min(find.cur, matches.length - 1) + 1} of ${matches.length}` : 'No match') : ''}</span>
            <button type="button" onClick={() => goMatch(-1)} title="Previous">▲</button>
            <button type="button" onClick={() => goMatch(1)} title="Next (Enter)">▼</button>
            <button type="button" onClick={replaceOne} disabled={!matches.length || readMode}>Replace</button>
            <button type="button" onClick={replaceAll} disabled={!matches.length || readMode}>Replace all</button>
            <label><input type="checkbox" checked={find.cs} onChange={ev => setFind(f => ({ ...f, cs: ev.target.checked, cur: 0 }))} /> Match case</label>
            <button type="button" onClick={() => setFind(f => ({ ...f, open: false, term: '' }))} title="Close">✕</button>
          </div>
        )}
        <div className="mainrow">
        {navOpen && (
          <div className="navp">
            <b>Navigation</b>
            {navHeads.length ? navHeads.map((h, i) => <div key={i} style={{ paddingLeft: (h.level - 1) * 12 }} onClick={() => e?.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run()}>{h.text}</div>) : <div style={{ color: '#64748b', fontSize: 12 }}>Headings (Home → Styles) appear here.</div>}
          </div>
        )}
        <div className="desk">
          <div className="paper" ref={paperRef} onClick={ev => { if (ev.target.closest?.('.cmt')) setCmtOpen(true) }}>
            {cfg.headerOn && (
              <div className="hdprev">{cfg.logo && <img src={`data:image/jpeg;base64,${LOGO_BASE64}`} alt="" />}<div><b>{cfg.inst ? getInstitute().name : ''}</b>{cfg.inst && <div className="sm">{getInstitute().address}</div>}{cfg.headerText && <div className="sm">{cfg.headerText}</div>}</div></div>
            )}
            {cfg.border && <div className="pgb" style={{ backgroundImage: borderBg(cfg.border) }} />}
            {doneIds.length > 0 && <style>{doneIds.map(i => `.wsw .cmt[data-comment="${i}"]{background:transparent;border-bottom-color:#86efac}`).join('')}</style>}
            {guard.wm_logo && <div className="wml" style={{ backgroundImage: WML_BG }} />}
            {!isAdmin && <div className="stamp" style={{ backgroundImage: stampBg(stampText(me)) }} />}
            {guard.wm_text && <div className="wm">{guard.wm_text}</div>}
            {ready ? <div onFocusCapture={() => setRibbonPop(false)}><EditorContent editor={editor} /></div> : <div style={{ color: '#64748b' }}>Opening…</div>}
            {e && footnotesOf(e.state.doc).length > 0 && <div className="fnlist"><b>Notes</b><ol>{footnotesOf(e.state.doc).map((t, i) => <li key={i}>{t}</li>)}</ol></div>}
            {(cfg.footerOn || cfg.pageNums) && <div className="ftprev">{cfg.footerOn ? (cfg.footerText || [getInstitute().address, getInstitute().phone].filter(Boolean).join(' · ')) : ''}{cfg.pageNums ? '  ·  page numbers print on every page' : ''}</div>}
          </div>
        </div>
        {cmtOpen && e && <CommentsPanel editor={e} map={ydoc.getMap('comments')} me={me} isAdmin={isAdmin} canAdd={!locked} onClose={() => setCmtOpen(false)} />}
        {keysOpen && e && (
          <div className="dock">
            <div style={{ fontSize: 11.5, color: '#475569', marginBottom: 6 }}>Click a key to type it at the cursor{/bmei04/i.test(ts.fontFamily || '') ? ' (Bmei04 letters, because the font is Bmei04)' : ''}.</div>
            <div className="keys">{allChars.map(c => <button key={c.key} type="button" onMouseDown={ev => ev.preventDefault()} onClick={() => dockKey(c)} title={`${c.name} — key ${c.key}`}><span className="ch">{c.char}</span><span className="kc">{c.key}</span></button>)}</div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>{['꯫', '꯭', '।'].map(x => <button key={x} type="button" className="kbtn" onMouseDown={ev => ev.preventDefault()} onClick={() => e.chain().focus().insertContent(x).run()}>{x}</button>)}</div>
          </div>
        )}
        </div>
        <div className="stat">
          <span>Page: {pages === 1 ? '1/1' : `${pages} pages`}</span><span>Words: {words}</span><span title="At about 200 words a minute">≈ {Math.max(1, Math.ceil(words / 200))} min read</span>{checkOn && <span style={{ color: issues.length ? '#b45309' : '#15803d' }}>Mayek check: {issues.length ? `${issues.length} to look at` : 'no problems'}</span>}
          <span style={{ flex: 1 }} />
          <span>Edits save automatically; others who open this file see your changes live.</span>
          <span>🔍 {zoom}%</span><input type="range" min={50} max={200} step={5} value={zoom} onChange={ev => setZoom(+ev.target.value)} />
        </div>
      </div>
      {dlg === 'ver' && editor && <VersionsDialog doc={doc} me={me} isAdmin={isAdmin} editor={editor} onClose={() => setDlg(null)} onRestored={() => setNotice('Version restored.')} />}
      {dlg === 'guide' && <IconGuide tabs={TABS} tab={tab} setTab={setTab} onClose={() => setDlg(null)} />}
      {palette && <CommandPalette commands={commands} onClose={() => setPalette(false)} />}
      {dlg && dlg !== 'ver' && dlg !== 'guide' && (
        <div className="dlgbg" onMouseDown={ev => ev.target === ev.currentTarget && setDlg(null)}>
          <div className="dlg">
            {dlg === 'hf' && <>
              <h3>Header, footer and page numbers</h3>
              {[['headerOn', 'Header on every printed page'], ['logo', 'Institute logo in the header'], ['inst', 'Institute name and address'], ['footerOn', 'Footer text'], ['pageNums', 'Page numbers (Page 1 of N)']].map(([k, l]) => (
                <label key={k} className="chk"><input type="checkbox" checked={!!cfg[k]} onChange={ev => setCfgKey(k, ev.target.checked)} /> {l}</label>
              ))}
              <label className="lb">Extra header line</label><input className="inp" defaultValue={cfg.headerText || ''} onBlur={ev => setCfgKey('headerText', ev.target.value)} placeholder="e.g. Mission Foundation — Annual Exam" />
              <label className="lb">Footer text (blank = address and phone)</label><input className="inp" defaultValue={cfg.footerText || ''} onBlur={ev => setCfgKey('footerText', ev.target.value)} />
              <div className="act"><button type="button" onClick={() => setDlg(null)}>Done</button></div>
            </>}
            {dlg === 'sym' && <>
              <h3>Symbols</h3>
              <div className="symgrid">{SYMBOLS.map(x => <button key={x} type="button" onMouseDown={ev => ev.preventDefault()} onClick={() => e.chain().focus().insertContent(x).run()}>{x}</button>)}</div>
              <div className="act"><button type="button" onClick={() => setDlg(null)}>Close</button></div>
            </>}
            {dlg === 'shortcuts' && <>
              <h3>Keyboard shortcuts</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 14px', fontSize: 13.5, maxHeight: '55vh', overflow: 'auto' }}>
                {[['Ctrl+K', 'Search every command'], ['/', 'Command search on an empty line'], ['Ctrl+S', 'Save to a folder'], ['Ctrl+F / Ctrl+H', 'Find and replace'], ['Ctrl+B / I / U', 'Bold, italic, underline'], ['Ctrl+Z / Ctrl+Y', 'Undo, redo'], ['Ctrl+Enter', 'Page break'], ['Ctrl+A', 'Select all'], ['Alt+M', 'Mayek keyboard on / off (Bilingual)'], ['Ctrl+/', 'This list'], ['Esc', 'Leave full screen or close a box']].map(([k, d]) => <React.Fragment key={k}><b style={{ fontFamily: 'monospace', color: '#1e3a5f' }}>{k}</b><span>{d}</span></React.Fragment>)}
              </div>
              <div className="act"><button type="button" className="pri" onClick={() => setDlg(null)}>Close</button></div>
            </>}
            {dlg === 'merge' && editor && <MergeDialog editor={editor} isAdmin={isAdmin} onClose={() => setDlg(null)} onPrint={(h, n) => { printMerged(h, n); setDlg(null) }} />}
            {dlg === 'wm' && !isAdmin && <>
              <h3>Watermark</h3>
              <p style={{ margin: '4px 0 12px', color: '#475569' }}>The Guidance logo watermark is on every page. Only an admin can change or remove it.</p>
              <div className="act"><button type="button" className="pri" onClick={() => setDlg(null)}>OK</button></div>
            </>}
            {dlg === 'wm' && isAdmin && <>
              <h3>Watermark</h3>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>{['DRAFT', 'CONFIDENTIAL', 'COPY', 'SAMPLE'].map(w => <button key={w} type="button" className="chipb" onClick={() => setGuard({ wm_text: w })}>{w}</button>)}</div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700, marginBottom: 10 }}><input type="checkbox" checked={guard.wm_logo} onChange={ev => setGuard({ wm_logo: ev.target.checked })} /> Guidance logo on every page</label>
              <label className="lb">Watermark text (any language)</label>
              <input className="inp" defaultValue={guard.wm_text || ''} onBlur={ev => setGuard({ wm_text: ev.target.value.slice(0, 40) })} />
              <div className="act"><button type="button" onClick={() => { setGuard({ wm_text: '' }); setDlg(null) }}>Remove</button><button type="button" className="pri" onClick={() => setDlg(null)}>Done</button></div>
            </>}
            {dlg === 'count' && (() => { const c = stats(); return <>
              <h3>Word count — {c.scope}</h3>
              {[['Words', c.words], ['Characters (with spaces)', c.chars], ['Characters (no spaces)', c.charsNoSp], ['Paragraphs', c.paras], ['Pages', c.pages]].map(([k, v]) => <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #eef1f6' }}><span>{k}</span><b>{v}</b></div>)}
              <div className="act"><button type="button" onClick={() => setDlg(null)}>Close</button></div>
            </> })()}
            {dlg === 'words' && <>
              <h3>Mayek word list</h3>
              <div style={{ fontSize: 12.5, color: '#475569', marginBottom: 6 }}>One per line. A word on its own is accepted as correct. <code>wrong=right</code> always suggests the right spelling. Saved on this device.</div>
              <textarea className="inp" rows={10} value={wordsText} onChange={ev => saveWords(ev.target.value)} style={{ fontFamily: "'Noto Sans Meetei Mayek',sans-serif" }} />
              <div className="act"><button type="button" onClick={() => setDlg(null)}>Done</button></div>
            </>}
            {dlg === 'paper' && <>
              <h3>Make question-paper sets</h3>
              <div style={{ fontSize: 12.5, color: '#475569', marginBottom: 6 }}>Reads the numbered questions in this document and adds the sets (and the answer key) at the end. Set A is as written; the others shuffle questions within each section{paperOpts.options ? ' and the options' : ''}.</div>
              <label className="lb">Sets</label>
              <select className="inp" value={paperOpts.sets} onChange={ev => setPaperOpts(o => ({ ...o, sets: +ev.target.value }))}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n} (A{n > 1 ? '–' + 'ABCD'[n - 1] : ''})</option>)}</select>
              <label className="chk"><input type="checkbox" checked={paperOpts.options} onChange={ev => setPaperOpts(o => ({ ...o, options: ev.target.checked }))} /> Shuffle the options too</label>
              <label className="chk"><input type="checkbox" checked={paperOpts.key} onChange={ev => setPaperOpts(o => ({ ...o, key: ev.target.checked }))} /> Answer key table at the end</label>
              <div className="act"><button type="button" onClick={() => setDlg(null)}>Cancel</button><button type="button" className="pri" onClick={buildSets}>Add sets to the document</button></div>
            </>}
          </div>
        </div>
      )}
      <input ref={fileRef} type="file" accept=".docx" hidden onChange={ev => { importDocx(ev.target.files?.[0]); ev.target.value = '' }} />
      <input ref={imgRef} type="file" accept="image/*" hidden onChange={ev => { addImage(ev.target.files?.[0]); ev.target.value = '' }} />
    </div>
  )
}
