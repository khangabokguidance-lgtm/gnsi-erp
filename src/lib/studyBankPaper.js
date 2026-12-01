// studyBankPaper.js — prints a selection of the Study Material Bank exactly like a Practice Maker paper: the same "exam book"
// page (bookCss), banner, two columns, section ribbons, option layout and answer key, with the practice paper's branding.
import { bookCss, previewCss } from './missionSainikPaperCss'
import { mergePaperConfig, FONT_STACKS } from './missionSainikPaper'
import { mathToHtml, mathPlain, MATH_CSS } from './mathText'
import { splitStatementLines } from './statementQuestions'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const IMG = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/

// rows: full question rows, already in order (subject, then chapter). savedCfg: the Practice Maker's saved paper config (or null).
export function studyBankPaperHtml({ rows, sections, savedCfg, institute, title, sub, chapterOf, fullName = n => n, showAns = true, byTeacher = false }) {
  const pc = mergePaperConfig(sections, savedCfg)
  const F = FONT_STACKS[pc.font][1]
  const brand = pc.brand || {}
  const instName = brand.name?.trim() || institute?.name || 'Guidance Navodaya & Sainik Institute'
  const accent = /^#[0-9a-f]{6}$/i.test(brand.accent || '') ? brand.accent : '#ef5a2b'
  const logoImg = brand.logo && /^data:image\//.test(brand.logo) ? `<img class="logo" src="${brand.logo}" alt="">` : ''
  const runHead = `STUDY MATERIAL  ●●  MISSION SAINIK 2027`
  const brandCss = `:root{--ac:${accent};--tint:color-mix(in srgb,${accent} 30%,#fff)}${MATH_CSS}.logo{max-height:18mm;max-width:34mm;object-fit:contain;flex:none}.bn-t{font:600 8.5pt ${F};color:#444;margin-top:1mm}
.chap{break-after:avoid;font:800 9pt ${F};color:#4a5366;letter-spacing:.06em;text-transform:uppercase;border-bottom:.6pt solid #c9d1de;margin:2.5mm 0 1.8mm;padding-bottom:.6mm}
.tag{font-size:.78em;color:#6b7385;font-style:italic;text-indent:0}.pb{break-after:page;page-break-after:always}
.pgb{position:fixed;inset:4mm;border:${pc.border === 'double' ? '3pt double' : '1pt solid'} #222;pointer-events:none;z-index:2}
.wm{position:fixed;left:0;right:0;top:42%;text-align:center;font:800 64pt ${F};color:rgba(19,42,79,.07);transform:rotate(-28deg);z-index:0;pointer-events:none;white-space:nowrap;-webkit-print-color-adjust:exact;print-color-adjust:exact}`
  const optLayout = q => {
    const o = ['A', 'B', 'C', 'D'].map(k => ({ k: k.toLowerCase(), text: String(q['option_' + k.toLowerCase()] ?? '') }))
    const len = Math.max(...o.map(x => mathPlain(x.text).length))
    const wide = pc.columns === 1
    const hasPic = o.some(x => /\[\[img:/.test(x.text))
    const cls = hasPic ? 'pic' : ['two', 'one', 'four'].includes(pc.optStyle) ? pc.optStyle : len <= (wide ? 50 : 24) ? 'two' : 'one'
    return `<div class="o ${cls}">${o.map(x => `<span><i>(${x.k})</i> ${mathToHtml(x.text)}</span>`).join('')}</div>`
  }
  const fig = q => (IMG.test(String(q.image_data || '')) ? `<div class="fig"><img src="${esc(q.image_data)}" alt="Figure"></div>` : '')
  const pb = n => 'PB-' + String(n).padStart(2, '0')

  let no = 0, lastS = '', lastC = '', lastP = ''
  const numbered = rows.map(q => ({ ...q, no: ++no }))
  const paper = numbered.map(q => {
    let head = ''
    if (q.section !== lastS) { head += `<div class="sec">${esc(q.section)}</div>`; lastS = q.section; lastC = ''; lastP = '' }
    if (chapterOf(q) !== lastC) { head += `<div class="chap">${esc(chapterOf(q))}</div>`; lastC = chapterOf(q) }
    let pass = ''
    if (q.passage && q.passage !== lastP) pass = `<div class="ins">Read the following passage and answer the questions:</div><div class="pass">${esc(q.passage)}</div>`
    lastP = q.passage || ''
    const tag = `<span class="tag"> — ${pb(q.test_no)}${byTeacher && q.uploaded_by ? ' · ' + esc(fullName(q.uploaded_by)) : ''}</span>`
    return `${head}${pass}<div class="q"><b>${q.no}.</b><span class="t">${mathToHtml(splitStatementLines(q.question || ''))}${tag}</span>${fig(q)}${optLayout(q)}</div>`
  }).join('')
  const key = showAns ? (() => {
    let s = '', out = ''
    numbered.forEach(q => {
      if (q.section !== s) { out += `<div class="sec">${esc(q.section)} · Answer Key</div>`; s = q.section }
      out += `<div class="sol"><b>${q.no}.</b><span><b>(${q.answer ? String(q.answer).toLowerCase() : '—'})</b> ${mathToHtml(q.explanation || '')}${q.topic ? ` <span class="m">[${esc(q.topic)}]</span>` : ''}</span></div>`
    })
    return out
  })() : ''

  const banner = `<div class="banner">${logoImg}<div class="badge"><b>${rows.length}</b><i>STUDY</i></div><div><h1>${esc(instName)}<br>${esc(title)}</h1>${brand.tagline ? `<div class="bn-t">${esc(brand.tagline)}</div>` : ''}<div class="s">Mission Sainik 2027 · ${esc(sub)}</div></div></div>`
  const bodies = [`${banner}<div class="cols">${paper}</div>`]
  if (key) bodies.push(`<div class="banner"><div class="badge"><b>✓</b><i>KEY</i></div><div><h1>${esc(instName)}<br>${esc(title)} · Answer Key</h1><div class="s">Answers and explanations</div></div></div><div class="cols">${key}</div>`)
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${bookCss(pc, F, runHead)}${brandCss}${previewCss(F)}</style></head><body>${pc.border && pc.border !== 'none' ? '<div class="pgb"></div>' : ''}${brand.watermark?.trim() ? `<div class="wm">${esc(brand.watermark.trim())}</div>` : ''}${bodies.map((b, i) => `<div class="sheet"><div class="run">${esc(runHead)}</div><div class="${i < bodies.length - 1 ? 'pb' : ''}">${b}</div><div class="pgno">${brand.footer?.trim() ? esc(brand.footer.trim()) + ' · ' : ''}P-${i + 1}</div></div>`).join('')}</body></html>`
  return html
}
