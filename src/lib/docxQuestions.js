// docxQuestions.js — read questions out of a Word (.docx) file, with their pictures (pure apart from JSZip; unit-tested).
// The file is turned into the same plain text the paste box takes ("1. … / A) … / Ans: B"), with every picture marked ⟦IMG<n>⟧ where it sits.
// After the text is parsed, attachFigures() moves each picture to where it belongs: a picture in the question becomes its FIGURE, a picture
// in an option becomes that option's PICTURE. Questions that talk about a figure but have none are reported, so nothing is uploaded blind.
import JSZip from 'jszip'
import { ommlToMarkup } from './wordMath.js'
import { withPicture } from './mathText.js'
import { bmeiToUnicode } from '../mayekSegments.js'

export const IMG_MARK = /⟦IMG(\d+)⟧/g
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml' }
const decode = s => String(s).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
const attr = (tag, name) => { const m = new RegExp(name + '="([^"]*)"').exec(tag); return m ? m[1] : '' }

// ── numbering ("1.", "a)") that Word generates itself and does not store in the text ──
function numberingMap(xml) {
  const abs = new Map(), num = new Map()
  for (const m of String(xml || '').matchAll(/<w:abstractNum\b[\s\S]*?<\/w:abstractNum>/g)) {
    const id = attr(m[0], 'w:abstractNumId'), lv = {}
    for (const l of m[0].matchAll(/<w:lvl\b[\s\S]*?<\/w:lvl>/g)) lv[attr(l[0], 'w:ilvl')] = attr((/<w:numFmt\b[^>]*>/.exec(l[0]) || [''])[0], 'w:val')
    abs.set(id, lv)
  }
  for (const m of String(xml || '').matchAll(/<w:num\b[^>]*>[\s\S]*?<\/w:num>/g)) num.set(attr(m[0], 'w:numId'), attr((/<w:abstractNumId\b[^>]*>/.exec(m[0]) || [''])[0], 'w:val'))
  return (numId, ilvl) => (abs.get(num.get(numId)) || {})[ilvl] || ''
}
// ── text typed in the old BMEI04 font: its Meetei letters sit on Latin keys ("pesej Asigi"), so it is turned into Unicode
// Meetei Mayek here, or the paper, the CBT and every phone show Latin letters. Word often keeps the font only on a style.
const B0 = '\uE000', B1 = '\uE001'
const isBmei = f => /bmei/i.test(f || '')
const runFont = xml => { const m = /<w:rFonts\b[^>]*>/.exec(xml || ''); return m ? (attr(m[0], 'w:ascii') || attr(m[0], 'w:hAnsi') || attr(m[0], 'w:cs') || attr(m[0], 'w:eastAsia')) : '' }
function styleFontMap(xml) {
  const src = String(xml || ''), byId = new Map()
  const dd = /<w:docDefaults\b[\s\S]*?<\/w:docDefaults>/.exec(src), dflt = dd ? runFont(dd[0]) : ''
  for (const m of src.matchAll(/<w:style\b[^>]*>[\s\S]*?<\/w:style>/g)) {
    const rpr = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(m[0]), base = /<w:basedOn\b[^>]*>/.exec(m[0])
    byId.set(attr(m[0], 'w:styleId'), { font: rpr ? runFont(rpr[0]) : '', base: base ? attr(base[0], 'w:val') : '' })
  }
  const of = id => { for (let i = 0; id && i < 10; i++) { const st = byId.get(id); if (!st) break; if (st.font) return st.font; id = st.base } return '' }
  return (rStyle, pStyle) => of(rStyle) || of(pStyle) || dflt
}
// Mark the text of every BMEI04 run in a paragraph (B0 … B1) so it can be converted once the line is read.
function markBmei(para, fontFor) {
  const ps = /<w:pStyle\b[^>]*>/.exec((/<w:pPr>[\s\S]*?<\/w:pPr>/.exec(para) || [''])[0])
  const pStyle = ps ? attr(ps[0], 'w:val') : ''
  return para.replace(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g, r => {
    const rpr = (/<w:rPr>[\s\S]*?<\/w:rPr>/.exec(r) || [''])[0], rs = /<w:rStyle\b[^>]*>/.exec(rpr)
    if (!isBmei(runFont(rpr) || fontFor(rs ? attr(rs[0], 'w:val') : '', pStyle))) return r
    return r.replace(/(<w:t(?:\s[^>]*)?>)([\s\S]*?)(<\/w:t>)/g, (m, a, t, b) => (t ? a + B0 + t + B1 + b : m))
  })
}
export const convertBmeiMarks = s => String(s).replace(new RegExp(B1 + '([ \\t]*)' + B0, 'g'), '$1').replace(new RegExp(B0 + '([^' + B1 + ']*)' + B1, 'g'), (m, t) => bmeiToUnicode(t)).replace(/[\uE000\uE001]/g, '')

const letter = (n, upper) => { let s = '', k = n; while (k > 0) { s = String.fromCharCode(97 + ((k - 1) % 26)) + s; k = Math.floor((k - 1) / 26) } return upper ? s.toUpperCase() : s }

// → { lines: string[], images: [{ id, name, mime, bytes, supported }] , used: number } — images in order of first use.
export async function extractDocx(data) {
  const zip = await JSZip.loadAsync(data)
  const doc = zip.file('word/document.xml'); if (!doc) throw new Error('This is not a Word (.docx) file.')
  const xml = await doc.async('string')
  const relsXml = zip.file('word/_rels/document.xml.rels') ? await zip.file('word/_rels/document.xml.rels').async('string') : ''
  const fmtOf = numberingMap(zip.file('word/numbering.xml') ? await zip.file('word/numbering.xml').async('string') : '')
  const fontFor = styleFontMap(zip.file('word/styles.xml') ? await zip.file('word/styles.xml').async('string') : '')
  const rel = new Map(); for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) rel.set(attr(m[0], 'Id'), attr(m[0], 'Target'))
  const images = [], byRid = new Map(), counters = new Map(), lines = []
  const imageFor = async rid => {
    if (byRid.has(rid)) return byRid.get(rid)
    const target = rel.get(rid); if (!target) return 0
    const path = target.startsWith('/') ? target.slice(1) : 'word/' + target.replace(/^\.\//, '')
    const f = zip.file(path); if (!f) return 0
    const ext = (path.split('.').pop() || '').toLowerCase()
    images.push({ id: images.length + 1, name: path.split('/').pop(), mime: MIME[ext] || '', bytes: await f.async('uint8array'), supported: !!MIME[ext] })
    byRid.set(rid, images.length); return images.length
  }
  const body = xml.slice(xml.indexOf('<w:body'))
  for (const p of body.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    // Word equations: keep fractions, powers and roots as maths markup (a flat read turned "1/3 of 24" into "13 of 24")
    // superscript / subscript runs (a typed fraction 3¹⁄₂, a power x², “10th”) are marked so the fraction or power is kept, not flattened into “31⁄2”
    const marked = markBmei(p[0], fontFor).replace(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g, r => { const v = /<w:vertAlign\s+w:val="(superscript|subscript)"/.exec(r); if (!v) return r; const txt = [...r.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(m => m[1]).join(''); return txt ? `<w:t>⟪${v[1] === 'superscript' ? '^' : '_'}${txt}⟫</w:t>` : r })
    const para = marked.replace(/<m:oMathPara\b[\s\S]*?<\/m:oMathPara>|<m:oMath\b[\s\S]*?<\/m:oMath>/g, m => `<w:t>${ommlToMarkup(m).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</w:t>`); let out = ''
    const np = /<w:numPr>[\s\S]*?<\/w:numPr>/.exec(para)
    if (np) {
      const numId = attr((/<w:numId\b[^>]*>/.exec(np[0]) || [''])[0], 'w:val'), il = attr((/<w:ilvl\b[^>]*>/.exec(np[0]) || [''])[0], 'w:val') || '0', fmt = fmtOf(numId, il)
      if (numId && numId !== '0') {
        const k = numId + '|' + il, n = (counters.get(k) || 0) + 1; counters.set(k, n)
        for (const key of [...counters.keys()]) if (key.startsWith(numId + '|') && Number(key.split('|')[1]) > Number(il)) counters.delete(key)
        if (fmt === 'decimal') out += n + '. '; else if (fmt === 'lowerLetter') out += letter(n, false) + ') '; else if (fmt === 'upperLetter') out += letter(n, true) + ') '
      }
    }
    for (const t of para.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<m:t(?:\s[^>]*)?>([\s\S]*?)<\/m:t>|<w:tab\/>|<w:br\/>|<a:blip\b[^>]*>|<v:imagedata\b[^>]*>/g)) {
      const tag = t[0]
      if (t[1] !== undefined) out += decode(t[1]); else if (t[2] !== undefined) out += decode(t[2])
      else if (tag === '<w:tab/>' || tag === '<w:br/>') out += ' '
      else { const n = await imageFor(attr(tag, 'r:embed') || attr(tag, 'r:id')); if (n) out += ` ⟦IMG${n}⟧ ` }
    }
    out = convertBmeiMarks(out)
    out = out.replace(/⟪\^([^⟫]*)⟫\s*[⁄/]\s*⟪_([^⟫]*)⟫/g, '\\frac{$1}{$2}').replace(/⟪\^([^⟫]*)⟫/g, '^{$1}').replace(/⟪_([^⟫]*)⟫/g, '_{$1}')
    out = out.replace(/\s+/g, ' ').trim()
    if (out) lines.push(out)
  }
  return { lines, images }
}

// The question text the paste box and parser understand. A line holding only a picture stays on its own line (it belongs to the line before).
export const docxText = lines => lines.join('\n')

const CUE = /\b(figure|figures|diagram|shown|pattern|mirror image|water image|venn|embedded|paper fold|folded|dice|cube|series of figures|following (?:figure|figures|diagrams?)|given (?:figure|diagram)|pictorial|image)\b/i
export const needsFigureCue = q => CUE.test(String(q?.question || ''))

// Move the pictures into the parsed questions. urls = data URLs by marker number (1-based index = n-1; falsy = not usable).
export function attachFigures(questions, urls = []) {
  const report = { questions: questions.length, withFigure: 0, optionPictures: 0, needFigure: [], lost: 0, extraInStem: 0 }
  const grab = txt => { const nums = [...String(txt || '').matchAll(IMG_MARK)].map(m => Number(m[1])); return { nums, clean: String(txt || '').replace(IMG_MARK, ' ').replace(/\s+/g, ' ').trim() } }
  const out = questions.map((q, i) => {
    const r = { ...q }
    const st = grab(q.question); r.question = st.clean
    const usable = st.nums.map(n => urls[n - 1]).filter(Boolean); report.lost += st.nums.length - usable.length
    if (usable.length) { r.image_data = usable[0]; report.withFigure++; if (usable.length > 1) report.extraInStem += usable.length - 1 }
    let opics = 0
    for (const k of ['a', 'b', 'c', 'd']) {
      const o = grab(q['option_' + k]), url = o.nums.map(n => urls[n - 1]).find(Boolean); report.lost += o.nums.filter(n => !urls[n - 1]).length
      r['option_' + k] = url ? withPicture(o.clean, url) : o.clean; if (url) opics++
    }
    report.optionPictures += opics
    const ex = grab(q.explanation); r.explanation = ex.clean
    if (!r.image_data && opics < 4 && needsFigureCue(r)) report.needFigure.push(i + 1)
    return r
  })
  return { questions: out, report }
}

export function figureSummary(report) {
  const bits = [`${report.questions} question${report.questions === 1 ? '' : 's'}`]
  if (report.withFigure) bits.push(`${report.withFigure} with a figure`)
  if (report.optionPictures) bits.push(`${report.optionPictures} picture option${report.optionPictures === 1 ? '' : 's'}`)
  let s = bits.join(' · ')
  if (report.needFigure.length) s += ` — ⚠ Q${report.needFigure.slice(0, 8).join(', Q')}${report.needFigure.length > 8 ? '…' : ''} mention${report.needFigure.length === 1 ? 's' : ''} a figure but ${report.needFigure.length === 1 ? 'has' : 'have'} none`
  if (report.lost) s += ` — ⚠ ${report.lost} picture${report.lost === 1 ? '' : 's'} could not be used`
  if (report.extraInStem) s += ` — ${report.extraInStem} extra picture${report.extraInStem === 1 ? '' : 's'} in a question stem ignored (one figure per question)`
  return s
}
