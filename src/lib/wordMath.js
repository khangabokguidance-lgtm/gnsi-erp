// Word equations → the portal's maths markup (\frac{a}{b}, x^{2}, \sqrt{x} …), so fractions typed with Word's
// equation editor are not flattened ("1/3 of 24" used to arrive as "13 of 24").
//  · ommlToMarkup(xml)      — Office Math (OMML) from a .docx or from Word's clipboard HTML
//  · mathmlToMarkup(node)   — MathML (Word online, browsers, other editors)
//  · wordHtmlToText(html)   — the text of pasted HTML with every equation converted and every run typed in the old
//                             BMEI04 font turned into Unicode Meetei Mayek; null when it has neither
import { bmeiToUnicode } from '../mayekSegments.js'

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', minus: '−', times: '×', divide: '÷' }
const decode = s => String(s).replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m))

// a tiny XML reader: enough for OMML (no CDATA, comments are skipped)
function tree(xml) {
  const root = { name: '#root', attrs: '', kids: [] }, stack = [root]
  for (const m of String(xml).replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([\w:.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g)) {
    const top = stack[stack.length - 1]
    if (m[5] !== undefined) { top.kids.push({ text: decode(m[5]) }); continue }
    if (m[1]) { for (let i = stack.length - 1; i > 0; i--) if (stack[i].name === m[2]) { stack.length = i; break } continue }
    const node = { name: m[2], attrs: m[3] || '', kids: [] }
    top.kids.push(node); if (!m[4]) stack.push(node)
  }
  return root
}
const local = n => (n.name || '').replace(/^.*:/, '')
const kid = (n, name) => n.kids?.find(k => local(k) === name)
const attrVal = (n, name) => { const m = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}\\s*=\\s*"([^"]*)"`).exec(n?.attrs || ''); return m ? decode(m[1]) : null }
const prop = (n, pr, name) => attrVal(kid(kid(n, pr) || {}, name) || {}, 'val')

function conv(n) {
  if (n.text !== undefined) return n.text
  const l = local(n), all = () => n.kids.map(conv).join(''), part = name => { const k = kid(n, name); return k ? conv(k).trim() : '' }
  if (/Pr$/.test(l) || l === 'rPr' || l === 'ctrlPr' || l === 'instrText') return ''
  switch (l) {
    case 'f': { const t = prop(n, 'fPr', 'type'); return t === 'lin' || t === 'skw' ? `${part('num')}/${part('den')}` : `\\frac{${part('num')}}{${part('den')}}` }
    case 'sSup': return `${part('e')}^{${part('sup')}}`
    case 'sSub': return `${part('e')}_{${part('sub')}}`
    case 'sSubSup': return `${part('e')}_{${part('sub')}}^{${part('sup')}}`
    case 'sPre': return `{}_{${part('sub')}}^{${part('sup')}}${part('e')}`
    case 'rad': { const deg = part('deg'), hide = prop(n, 'radPr', 'degHide'); return deg && hide !== '1' && hide !== 'on' ? `\\sqrt[${deg}]{${part('e')}}` : `\\sqrt{${part('e')}}` }
    case 'd': {
      const b = prop(n, 'dPr', 'begChr'), e = prop(n, 'dPr', 'endChr'), sep = prop(n, 'dPr', 'sepChr') ?? ','
      return `${b ?? '('}${n.kids.filter(k => local(k) === 'e').map(k => conv(k).trim()).join(sep)}${e ?? ')'}`
    }
    case 'bar': return `\\overline{${part('e')}}`
    case 'acc': return part('e')
    case 'nary': { const c = prop(n, 'naryPr', 'chr') || '∫', sub = part('sub'), sup = part('sup'); return `${c}${sub ? `_{${sub}}` : ''}${sup ? `^{${sup}}` : ''}${part('e')}` }
    case 'func': return `${part('fName')} ${part('e')}`
    case 'tab': case 'br': return ' '
    default: return all()
  }
}
export const ommlToMarkup = xml => conv(tree(xml)).replace(/\s+/g, ' ').trim()

// ── MathML ──
export function mathmlToMarkup(node) {
  if (!node) return ''
  if (node.nodeType === 3) return node.nodeValue
  if (node.nodeType !== 1) return ''
  const t = node.localName, k = [...node.children], c = i => (k[i] ? mathmlToMarkup(k[i]).trim() : ''), all = () => [...node.childNodes].map(mathmlToMarkup).join('')
  switch (t) {
    case 'mfrac': return node.getAttribute('bevelled') === 'true' ? `${c(0)}/${c(1)}` : `\\frac{${c(0)}}{${c(1)}}`
    case 'msup': return `${c(0)}^{${c(1)}}`
    case 'msub': return `${c(0)}_{${c(1)}}`
    case 'msubsup': return `${c(0)}_{${c(1)}}^{${c(2)}}`
    case 'msqrt': return `\\sqrt{${k.map(x => mathmlToMarkup(x)).join('').trim()}}`
    case 'mroot': return `\\sqrt[${c(1)}]{${c(0)}}`
    case 'mfenced': return `${node.getAttribute('open') ?? '('}${k.map(x => mathmlToMarkup(x).trim()).join(node.getAttribute('separators') || ',')}${node.getAttribute('close') ?? ')'}`
    case 'mover': return /^[¯‾_]$/.test(c(1)) ? `\\overline{${c(0)}}` : c(0)
    case 'semantics': return c(0)
    case 'annotation': case 'annotation-xml': return ''
    case 'mspace': return ' '
    default: return all()
  }
}

// ── pasted HTML (Word, Google Docs, web pages) ──
const BLOCK = /^(p|div|li|tr|h[1-6]|table|ul|ol|section|article|blockquote|pre)$/
// BMEI04 is a legacy font: its Meetei letters sit on plain Latin keys, so text copied from Word in that font arrives as
// "pesej Asigi" and shows as Latin everywhere the font is missing (every phone, the paper, the CBT). Word's clipboard HTML
// keeps the font name (inline, or on a class in its <style>), so only the BMEI04 runs are converted and English stays English.
const BMEI = /bmei/i, B0 = '\uE000', B1 = '\uE001'
export const hasBmeiFont = html => BMEI.test(String(html || '')) && /font-family|face=/i.test(String(html || ''))
function classFonts(doc) {
  const map = new Map()
  for (const st of doc.querySelectorAll('style')) {
    for (const m of (st.textContent || '').matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const f = /font-family\s*:\s*([^;]+)/i.exec(m[2]); if (!f) continue
      for (const sel of m[1].split(',')) { const c = /\.([\w-]+)\s*$/.exec(sel.trim()); if (c) map.set(c[1], f[1]) }
    }
  }
  return map
}
function fontOfEl(el, cf) {
  for (let n = el; n && n.nodeType === 1; n = n.parentNode) {
    const st = n.getAttribute('style') || ''
    const f = /(?:^|;)\s*font-family\s*:\s*([^;]+)/i.exec(st)
    if (f) return f[1]
    const face = n.getAttribute('face'); if (face) return face
    for (const c of (n.getAttribute('class') || '').split(/\s+/)) if (c && cf.has(c)) return cf.get(c)
  }
  return ''
}

export function wordHtmlToText(html) {
  const src = String(html || '')
  const math = /msEquation|<m:oMath|<math[\s>]/i.test(src), bmei = hasBmeiFont(src)
  if (!math && !bmei) return null
  if (typeof DOMParser === 'undefined') return null
  const MARK = []
  // Word desktop: the equation is OMML inside a conditional comment, followed by a fallback (picture or flat text) to drop
  let h = src.replace(/<!--\[if gte msEquation 12\]>([\s\S]*?)<!\[endif\]-->/gi, (m, inner) => {
    const omml = inner.replace(/<(\/?)(?!m:)[\w:]+[^>]*>/g, '')      // keep only the m: tags (spans, i, b … go)
    MARK.push(ommlToMarkup(omml)); return `⟦M${MARK.length - 1}⟧`
  }).replace(/<!\[if !msEquation\]>[\s\S]*?<!\[endif\]>/gi, '')
  const doc = new DOMParser().parseFromString(h, 'text/html')
  const cf = bmei ? classFonts(doc) : null
  doc.querySelectorAll('style,script,title,meta,link,xml').forEach(x => x.remove())
  let out = ''
  const walk = n => {
    if (n.nodeType === 3) {
      const t = n.nodeValue.replace(/\s+/g, ' ')
      out += bmei && /\S/.test(t) && BMEI.test(fontOfEl(n.parentNode, cf)) ? B0 + t + B1 : t
      return
    }
    if (n.nodeType !== 1) return
    const t = n.localName
    if (t === 'math') { out += mathmlToMarkup(n).replace(/\s+/g, ' ').trim(); return }
    if (t === 'br') { out += '\n'; return }
    if (t === 'td' || t === 'th') out += ' '
    const block = BLOCK.test(t); if (block && out && !out.endsWith('\n')) out += '\n'
    n.childNodes.forEach(walk)
    if (block && !out.endsWith('\n')) out += '\n'
  }
  walk(doc.body)
  // neighbouring BMEI04 runs are one piece of Mayek (Word splits words into runs); convert each piece as a whole
  out = out.replace(new RegExp(B1 + '([ \\t]*)' + B0, 'g'), '$1').replace(new RegExp(B0 + '([^' + B1 + ']*)' + B1, 'g'), (m, t) => bmeiToUnicode(t))
  return out.replace(/⟦M(\d+)⟧/g, (m, i) => MARK[+i] || '').replace(/\u00a0/g, ' ').split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n')
}

// A paste handler helper: the converted text when the clipboard holds Word / MathML equations or BMEI04 text, else null (let the browser paste)
export function mathPasteText(e) {
  try { const html = e?.clipboardData?.getData('text/html'); return html ? wordHtmlToText(html) : null } catch { return null }
}
