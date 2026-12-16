// writerExt.js — Writer extras: line spacing and indent, change case, find & replace, table shading, picture size.
import { Extension, Mark, Node } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import TableCell from '@tiptap/extension-table-cell'
import TableHeader from '@tiptap/extension-table-header'
import Image from '@tiptap/extension-image'

const BLOCKS = ['paragraph', 'heading']

// ---- line spacing + indent (levels of 12.7 mm) ------------------------------------------------------------------------------
export const Spacing = Extension.create({
  name: 'spacing',
  addGlobalAttributes() {
    return [{ types: BLOCKS, attributes: {
      lineHeight: { default: null, parseHTML: el => el.style.lineHeight || null, renderHTML: a => (a.lineHeight ? { style: `line-height:${a.lineHeight}` } : {}) },
      spaceBefore: { default: null, parseHTML: el => (el.style.marginTop ? parseFloat(el.style.marginTop) : null), renderHTML: a => (a.spaceBefore != null ? { style: `margin-top:${a.spaceBefore}pt` } : {}) },
      spaceAfter: { default: null, parseHTML: el => (el.style.marginBottom ? parseFloat(el.style.marginBottom) : null), renderHTML: a => (a.spaceAfter != null ? { style: `margin-bottom:${a.spaceAfter}pt` } : {}) },
      indent: { default: 0, parseHTML: el => +el.getAttribute('data-indent') || 0, renderHTML: a => (a.indent ? { 'data-indent': a.indent, style: `margin-left:${a.indent * 12.7}mm` } : {}) },
    } }]
  },
  addCommands() {
    const each = fn => ({ state, dispatch }) => {
      const { from, to } = state.selection
      const tr = state.tr
      state.doc.nodesBetween(from, to, (n, pos) => { if (BLOCKS.includes(n.type.name)) tr.setNodeMarkup(pos, undefined, fn(n.attrs)) })
      dispatch?.(tr); return true
    }
    return {
      setSpace: (before, after) => each(a => ({ ...a, spaceBefore: before, spaceAfter: after })),
      setLineHeight: v => each(a => ({ ...a, lineHeight: v })),
      changeIndent: d => each(a => ({ ...a, indent: Math.max(0, Math.min(8, (a.indent || 0) + d)) })),
    }
  },
})

// ---- change case ---------------------------------------------------------------------------------------------------------------
const CASES = {
  upper: t => t.toUpperCase(), lower: t => t.toLowerCase(),
  title: t => t.toLowerCase().replace(/(^|[\s(\[“"'-])([a-z])/g, (_, a, b) => a + b.toUpperCase()),
  sentence: t => t.toLowerCase().replace(/(^|[.!?]\s+)([a-z])/g, (_, a, b) => a + b.toUpperCase()),
}
export function changeCase(editor, mode) {
  const { state, view } = editor
  const { from, to, empty } = state.selection
  if (empty) return
  const tr = state.tr
  const hits = []
  state.doc.nodesBetween(from, to, (n, pos) => { if (n.isText) hits.push({ a: Math.max(pos, from), b: Math.min(pos + n.nodeSize, to), marks: n.marks }) })
  for (const h of hits.reverse()) tr.replaceWith(h.a, h.b, state.schema.text(CASES[mode](state.doc.textBetween(h.a, h.b)), h.marks))
  view.dispatch(tr)
}

// ---- find & replace ----------------------------------------------------------------------------------------------------------------
export function findAll(doc, term, matchCase) {
  const out = []
  if (!term) return out
  const needle = matchCase ? term : term.toLowerCase()
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return
    const text0 = node.textBetween(0, node.content.size, undefined, '￼')
    const text = matchCase ? text0 : text0.toLowerCase()
    for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) out.push({ from: pos + 1 + i, to: pos + 1 + i + needle.length })
  })
  return out
}
export const findExt = ref => Extension.create({
  name: 'findReplace',
  addProseMirrorPlugins() {
    return [new Plugin({ key: new PluginKey('findReplace'), props: { decorations(state) {
      const { term, cs, cur } = ref.current
      if (!term) return DecorationSet.empty
      return DecorationSet.create(state.doc, findAll(state.doc, term, cs).map((m, i) => Decoration.inline(m.from, m.to, { class: i === cur ? 'find-cur' : 'find-hit' })))
    } } })]
  },
})

// ---- table cell shading, picture size ---------------------------------------------------------------------------------------------
const shade = { default: null, parseHTML: el => el.style.backgroundColor || null, renderHTML: a => (a.backgroundColor ? { style: `background-color:${a.backgroundColor}` } : {}) }
export const ShadedCell = TableCell.extend({ addAttributes() { return { ...this.parent?.(), backgroundColor: shade } } })
export const ShadedHeader = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), backgroundColor: shade } } })
export const SizedImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), width: { default: null, parseHTML: el => el.style.width || el.getAttribute('width') || null, renderHTML: a => (a.width ? { style: `width:${a.width};height:auto` } : {}) } }
  },
})

export const SYMBOLS = '© ® ™ ° ± × ÷ ≈ ≠ ≤ ≥ ∞ π √ ∑ ∆ Ω α β γ θ λ μ σ φ ω → ← ↑ ↓ ↔ ✓ ✗ ★ ☆ • … – — ‘ ’ “ ” ‹ › « » ₹ € £ $ ¢ ¹ ² ³ ½ ¼ ¾ ⅓ ⅔ ∴ ∵ ∠ ⊥ ∥ ∈ ∉ ⊂ ∪ ∩ ∅ ℕ ℤ ℚ ℝ № § ¶ † ‡'.split(' ')
export const PAGE_SIZES = { A4: [210, 297], A3: [297, 420], A5: [148, 210], Letter: [216, 279], Legal: [216, 356] }

// ---- Bilingual: English + Meetei Mayek, the font follows the script of what is typed ------------------------------------------------
export const MAYEK_FONT = 'Noto Sans Meetei Mayek'
const isMayekCh = c => { const n = c.codePointAt(0); return (n >= 0xABC0 && n <= 0xABFF) || (n >= 0xAAE0 && n <= 0xAAFF) }
const isLatinCh = c => /[A-Za-z0-9À-ɏ]/.test(c)
const legacyFont = m => /bmei04/i.test(m.attrs.fontFamily || '')

/** Give every Mayek letter in [from,to] the Mayek font and every English letter/digit the English font. Spaces and punctuation are left alone. */
export function applyScriptFonts(tr, from, to, englishFont) {
  const ts = tr.doc.type.schema.marks.textStyle
  if (!ts) return tr
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return
    const text = node.text
    const base = Math.max(from - pos, 0), end = Math.min(to - pos, text.length)
    if (node.marks.some(m => m.type === ts && legacyFont(m))) return
    const cur = node.marks.find(m => m.type === ts)
    let i = base
    while (i < end) {
      const ch = String.fromCodePoint(text.codePointAt(i)), len = ch.length
      const want = isMayekCh(ch) ? MAYEK_FONT : isLatinCh(ch) ? (englishFont || null) : undefined
      if (want !== undefined && (cur?.attrs.fontFamily || null) !== want) {
        const a = pos + i
        tr.addMark(a, a + len, ts.create({ ...(cur?.attrs || {}), fontFamily: want }))
      }
      i += len
    }
  })
  return tr
}

export const bilingualExt = (onRef, fontRef, keyRef) => Extension.create({
  name: 'bilingual',
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey('bilingual'),
      props: { handleKeyDown(view, ev) { if (onRef.current && ev.altKey && !ev.ctrlKey && !ev.metaKey && ev.key.toLowerCase() === 'm') { ev.preventDefault(); keyRef.current?.(); return true } return false } },
      appendTransaction(trs, _old, state) {
        if (!onRef.current || !trs.some(t => t.docChanged) || trs.some(t => t.getMeta('bilingual') || t.getMeta('y-sync$'))) return null
        let from = Infinity, to = -Infinity
        trs.forEach((t, i) => {
          t.mapping.maps.forEach((m, mi) => m.forEach((_a, _b, st, en) => {
            let lo = st, hi = en
            for (let k = i; k < trs.length; k++) { const mp = k === i ? t.mapping.slice(mi + 1) : trs[k].mapping; lo = mp.map(lo, -1); hi = mp.map(hi, 1) }
            from = Math.min(from, lo); to = Math.max(to, hi)
          }))
        })
        if (from > to) return null
        const tr = applyScriptFonts(state.tr, Math.max(from, 0), Math.min(to, state.doc.content.size), fontRef.current)
        if (!tr.steps.length) return null
        tr.setMeta('bilingual', true).setMeta('addToHistory', false)
        return tr
      },
    })]
  },
})

// ---- Comments: a highlight on the text; the comment itself (text, replies, resolved) lives in the document's synced "comments" map ---
export const CommentMark = Mark.create({
  name: 'comment', inclusive: false, excludes: '',
  addAttributes() { return { id: { default: null, parseHTML: el => el.getAttribute('data-comment'), renderHTML: a => (a.id ? { 'data-comment': a.id } : {}) } } },
  parseHTML() { return [{ tag: 'span[data-comment]' }] },
  renderHTML({ HTMLAttributes }) { return ['span', { ...HTMLAttributes, class: 'cmt' }, 0] },
})

/** Where a comment's text sits in the document: { from, to } or null. */
export function commentRange(doc, id) {
  let from = -1, to = -1
  doc.descendants((n, pos) => { if (n.isText && n.marks.some(m => m.type.name === 'comment' && m.attrs.id === id)) { if (from < 0) from = pos; to = pos + n.nodeSize } })
  return from < 0 ? null : { from, to }
}

// ---- Slash: typing "/" on an empty line opens the command search --------------------------------------------------------------------
export const slashExt = openRef => Extension.create({
  name: 'slashMenu',
  addProseMirrorPlugins() {
    return [new Plugin({ props: { handleKeyDown(view, ev) {
      if (ev.key !== '/' || ev.ctrlKey || ev.metaKey || ev.altKey || !view.editable) return false
      const { $from, empty } = view.state.selection
      if (!empty || $from.parent.type.name !== 'paragraph' || $from.parent.content.size !== 0) return false
      ev.preventDefault(); openRef.current?.(); return true
    } } })]
  },
})

// ---- Page borders: a frame on every page ---------------------------------------------------------------------------------------
export const PAGE_BORDERS = { thin: 'Thin line', double: 'Double line', thick: 'Thick line' }
export const borderBg = kind => {
  const rect = (i, w) => `<rect x='${i}' y='${i}' width='${210 - 2 * i}' height='${297 - 2 * i}' fill='none' stroke='%231e3a5f' stroke-width='${w}'/>`
  const body = kind === 'double' ? rect(6, 0.5) + rect(8, 0.25) : kind === 'thick' ? rect(7, 1.6) : rect(7, 0.5)
  return `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 210 297' preserveAspectRatio='none'>${body}</svg>")`
}

// ---- Footnotes: a small number in the text; the note itself is kept in the node and listed under the page, in print and in Word -----
export const Footnote = Node.create({
  name: 'footnote', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes() { return { text: { default: '', parseHTML: el => el.getAttribute('data-fn') || '', renderHTML: a => ({ 'data-fn': a.text }) } } },
  parseHTML() { return [{ tag: 'sup[data-fn]' }] },
  renderHTML({ HTMLAttributes }) { return ['sup', { ...HTMLAttributes, class: 'fn', title: HTMLAttributes['data-fn'] }] },
  addCommands() { return { insertFootnote: text => ({ chain }) => chain().insertContent({ type: 'footnote', attrs: { text: String(text).slice(0, 600) } }).run() } },
  addProseMirrorPlugins() {
    return [new Plugin({ props: { handleClickOn: (view, _pos, node, nodePos) => {
      if (node.type.name !== 'footnote' || !view.editable) return false
      const t = window.prompt('Footnote text (leave empty to remove it)', node.attrs.text)
      if (t == null) return true
      view.dispatch(t.trim() ? view.state.tr.setNodeMarkup(nodePos, undefined, { text: t.trim().slice(0, 600) }) : view.state.tr.delete(nodePos, nodePos + node.nodeSize))
      return true
    } } })]
  },
})
export const footnotesOf = doc => { const out = []; doc.descendants(n => { if (n.type.name === 'footnote') out.push(n.attrs.text) }); return out }

// ---- AutoCorrect: smart quotes, long dash, ellipsis, arrow (off while typing with the Mayek keyboard or the Bmei04 font) -------------
export const autoCorrectExt = (onRef, skipRef) => Extension.create({
  name: 'autoCorrect',
  addProseMirrorPlugins() {
    return [new Plugin({ props: { handleTextInput(view, from, to, text) {
      if (!onRef.current || skipRef.current || text.length !== 1) return false
      const { state } = view
      const marks = state.storedMarks || state.doc.resolve(from).marks()
      if (marks.some(m => m.type.name === 'textStyle' && /bmei04/i.test(m.attrs.fontFamily || ''))) return false
      const $f = state.doc.resolve(from)
      const before = $f.parent.textBetween(Math.max(0, $f.parentOffset - 2), $f.parentOffset, undefined, '\ufffc')
      const prev = before.slice(-1)
      const put = (back, str) => { view.dispatch(state.tr.insertText(str, from - back, to)); return true }
      const opening = !prev || /[\s(\[{\u2014\u2013-]/.test(prev)
      if (text === '"') return put(0, opening ? '\u201C' : '\u201D')
      if (text === "'") return put(0, opening ? '\u2018' : '\u2019')
      if (text === '-' && prev === '-') return put(1, '\u2014')
      if (text === '.' && before === '..') return put(2, '\u2026')
      if (text === '>' && prev === '-') return put(1, '\u2192')
      return false
    } } })]
  },
})

// ---- Style gallery: one click gives a paragraph a finished look -------------------------------------------------------------------
export const STYLE_PRESETS = [
  { id: 'normal', label: 'Normal', css: 'font-size:12px' },
  { id: 'title', label: 'Title', size: '26pt', color: '#1e3a5f', bold: true, align: 'center', css: 'font-size:17px;font-weight:800;color:#1e3a5f' },
  { id: 'subtitle', label: 'Subtitle', size: '15pt', color: '#475569', italic: true, align: 'center', css: 'font-size:13px;font-style:italic;color:#475569' },
  { id: 'h1', label: 'Heading 1', h: 1, css: 'font-size:15px;font-weight:700;color:#1e3a5f' },
  { id: 'h2', label: 'Heading 2', h: 2, css: 'font-size:13.5px;font-weight:700' },
  { id: 'h3', label: 'Heading 3', h: 3, css: 'font-size:12.5px;font-weight:700;color:#475569' },
  { id: 'caption', label: 'Caption', size: '9.5pt', color: '#475569', italic: true, align: 'center', css: 'font-size:11px;font-style:italic;color:#475569' },
]
export function applyPreset(editor, id) {
  const p = STYLE_PRESETS.find(x => x.id === id); if (!p) return
  const { $from } = editor.state.selection
  const from = $from.start(), to = $from.end()
  let c = editor.chain().focus().setTextSelection({ from, to }).unsetBold().unsetItalic().unsetColor().unsetFontSize()
  c = p.h ? c.setHeading({ level: p.h }) : c.setParagraph()
  c = c.setTextAlign(p.align || 'left')
  if (p.size) c = c.setFontSize(p.size)
  if (p.color) c = c.setColor(p.color)
  if (p.bold) c = c.setBold()
  if (p.italic) c = c.setItalic()
  c.setTextSelection(to).run()
}
