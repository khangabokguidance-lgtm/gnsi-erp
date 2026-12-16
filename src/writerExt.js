// writerExt.js — Writer extras: line spacing and indent, change case, find & replace, table shading, picture size.
import { Extension } from '@tiptap/core'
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
