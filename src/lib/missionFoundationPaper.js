// Mission Foundation combined question paper: all six subjects in one booklet, one sitting.
// Pure functions (unit-tested): the section model with continuous numbering, and the printable HTML.
import { mathToHtml, mathPlain, MATH_CSS } from './mathText.js'
import { makeVersion } from './missionSainikPaper.js'
import { SOFTWARE_CREDIT } from './credit.js'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const LETTERS = 'ABCDEFGHIJ'

// papers: the test's subject papers in order; questions: rows of mission_foundation_questions for the test.
// set 'A' keeps the order as typed; 'B' / 'C' shuffle the questions inside each section and their options (same seed → same paper).
export function paperModel(papers, questions, { set = 'A', seed = '' } = {}) {
  let no = 1
  const sections = papers.map((p, i) => {
    const raw = questions.filter(q => q.subject === p.subject).sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }))
    const items = makeVersion(raw, { seed: `${seed}:${set}:${p.subject}`, shuffleQ: set !== 'A', shuffleOpts: set !== 'A' })
    const start = no
    no += items.length
    const marksEach = Number(p.marks_each) || 0
    return { letter: LETTERS[i] || String(i + 1), subject: p.subject, wanted: Number(p.questions) || 0, marksEach, items, start, end: no - 1, marks: items.length * marksEach }
  })
  return { sections, total: no - 1, marks: sections.reduce((n, s) => n + s.marks, 0), wanted: sections.reduce((n, s) => n + s.wanted, 0) }
}

// Automatic: options in 2 rows (A B / C D) wherever they fit in half the column; one per line only when an option is too long.
// style 'two' | 'four' | 'one' forces a layout.
export function optionsHtml(opts, { cols = 2, style = 'auto' } = {}) {
  const len = Math.max(...opts.map(o => mathPlain(o.text).length))
  const cls = style === 'two' ? 'o2' : style === 'four' ? 'o4' : style === 'one' ? 'o1' : len <= (cols === 1 ? 55 : 28) ? 'o2' : 'o1'
  return `<div class="op ${cls}">${opts.map(o => `<span><b>(${o.k})</b> ${mathToHtml(o.text)}</span>`).join('')}</div>`
}

// The question booklet. o: { institute, title, subtitle, date, minutes, columns (1|2), size (px), set, instructions, options ('auto'|'two'|'four'|'one') }
// Printed-paper identity chosen by an admin: logo, name, tagline, accent colour, cover page, watermark and footer line (all optional).
export const defaultBrand = () => ({ name: '', tagline: '', logo: '', accent: '#132a4f', watermark: '', footer: '', cover: false })
export const brandOf = (b = {}) => ({
  name: String(b.name || '').trim(), tagline: String(b.tagline || '').trim(), watermark: String(b.watermark || '').trim(), footer: String(b.footer || '').trim(),
  logo: /^data:image\//.test(b.logo || '') ? b.logo : '', accent: /^#[0-9a-f]{6}$/i.test(b.accent || '') ? b.accent : '#132a4f', cover: b.cover === true,
})
const BRAND_CSS = (ac) => `:root{--ac:${ac}}.logo{max-height:16mm;max-width:34mm;object-fit:contain}
.cover{display:flex;flex-direction:column;text-align:center;font-family:Arial,sans-serif;min-height:250mm;justify-content:center;gap:5mm}
.cover .logo{max-height:24mm;max-width:60mm;margin:0 auto}.cover .bn{font:800 24pt Georgia,serif;color:#141414;line-height:1.1}
.cover .tag{display:flex;align-items:center;gap:4mm;justify-content:center;font:600 11pt Arial,sans-serif;color:#333}.cover .tag i{flex:0 1 28mm;height:1.4pt;background:var(--ac)}
.cover .panel{margin:3mm 8mm 0;padding:7mm 8mm 11mm;border-radius:7mm;background:linear-gradient(160deg,#16243d,#0b1424);border-bottom:2.4mm solid var(--ac);color:#fff}.cover .panel b{display:block;font:800 26pt Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase}
.cover .pill{align-self:center;margin:-8mm auto 0;padding:2.4mm 14mm;border-radius:3.5mm;background:var(--ac);color:#fff;font:800 16pt Arial,sans-serif;border:1.2mm solid #fff}
.cover .tiles{display:flex;gap:3mm;margin:4mm 8mm 0}.cover .tile{flex:1;padding:2mm 3mm;border:.8pt solid #e1e5ee;border-left:2.2mm solid var(--ac);border-radius:3mm;text-align:left}.cover .tile b{display:block;font:800 15pt Arial,sans-serif}.cover .tile span{font:600 8.5pt Arial,sans-serif;color:#555}
.cover .rules{margin:2mm 8mm 0;text-align:left;font:9.5pt Arial,sans-serif;line-height:1.4}.cover .rules ol{margin:1mm 0 0;padding-left:6mm}
.cover .dn{margin:2mm 8mm 0;padding:2mm 4mm;background:#eef1f7;border-top:1.6pt solid var(--ac);font:800 10.5pt Arial,sans-serif;color:#8a1c1c;letter-spacing:.08em}
.pgbreak{break-after:page;height:0}
.wm{position:fixed;left:0;right:0;top:42%;text-align:center;font:800 64pt Arial,sans-serif;color:rgba(19,42,79,.07);transform:rotate(-28deg);z-index:0;pointer-events:none;white-space:nowrap}
.ftr{position:fixed;left:0;right:0;bottom:0;text-align:center;font:600 8pt Arial,sans-serif;color:#555;border-top:.5pt solid #bbb;padding-top:1mm}`
export function paperHtml(model, o = {}) {
  const br = brandOf(o.brand), instName = br.name || o.institute || 'Guidance Navodaya & Sainik Institute'
  const logoImg = br.logo ? `<img class="logo" src="${br.logo}" alt="">` : ''
  const cols = Number(o.columns) === 2 ? 2 : 1
  const size = Number(o.size) || 13
  let lastPassage = ''
  const body = model.sections.map(s => {
    if (!s.items.length) return ''
    lastPassage = ''
    const qs = s.items.map((q, i) => {
      const p = q.passage && q.passage !== lastPassage ? `<div class="ps"><i>Read the passage and answer the questions that follow:</i><div>${mathToHtml(q.passage)}</div></div>` : ''
      lastPassage = q.passage || ''
      return `${p}<div class="q"><div class="qt"><b>${s.start + i}.</b><span>${mathToHtml(q.question)}</span></div>${q.image_data && /^data:image\//.test(q.image_data) ? `<img class="oi" src="${esc(q.image_data)}" alt="Figure">` : ''}${optionsHtml(q.opts, { cols, style: o.options })}</div>`
    }).join('')
    return `<div class="sec"><div class="sh">Section ${esc(s.letter)} · ${esc(s.subject)} <small>(Q ${s.start}–${s.end} · ${s.items.length} × ${s.marksEach} = ${s.marks} marks)</small></div>${qs}</div>`
  }).join('')
  const instructions = String(o.instructions || '').split(/\r?\n/).filter(x => x.trim())
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(o.title || 'Question paper')}</title><style>
@page{size:A4;margin:12mm 12mm 14mm;@bottom-center{content:"Page " counter(page);font:600 8pt Arial,sans-serif;color:#333}}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media screen{body{padding:14px 18px}}
body{font-family:Georgia,'Times New Roman',serif;color:#111;font-size:${size}px;line-height:1.45;margin:0}
.hd{text-align:center;border-bottom:2px solid #132a4f;padding-bottom:6px;margin-bottom:8px}.hd h1{margin:0;font-size:${size + 6}px;color:#132a4f}.hd h2{margin:2px 0 0;font-size:${size + 2}px}
.mt{display:flex;justify-content:space-between;font-family:Arial,sans-serif;font-size:${size - 1}px;margin:6px 0}
.st{display:grid;grid-template-columns:2fr 1fr 1fr;gap:6px;font-family:Arial,sans-serif;font-size:${size - 1}px;margin:6px 0}.st div{border:1px solid #555;padding:5px 7px}
.in{font-family:Arial,sans-serif;font-size:${size - 2}px;border:1px solid #999;padding:6px 10px;margin:6px 0 10px}.in ol{margin:2px 0;padding-left:18px}
.cols{column-count:${cols};column-gap:22px;${cols === 2 ? 'column-rule:1px solid #bbb;' : ''}}
.sec{margin-bottom:6px}.sh{break-after:avoid;background:#e8ecf4;border:1px solid #132a4f;font-family:Arial,sans-serif;font-weight:700;padding:4px 8px;margin:6px 0;font-size:${size}px}.sh small{font-weight:400}
.q{break-inside:avoid;margin:0 0 8px}.qt{display:flex;gap:6px}.qt b{min-width:24px}
.op{margin:2px 0 0 30px;display:grid;gap:2px 12px}.op.o4{grid-template-columns:repeat(4,auto);justify-content:start}.op.o2{grid-template-columns:1fr 1fr}.op.o1{grid-template-columns:1fr}
.ps{break-inside:avoid;border-left:3px solid #132a4f;padding:2px 8px;margin:4px 0 6px;font-size:${size - 0.5}px}
img.oi{max-width:100%;max-height:160px;display:block;margin:4px 0}
.end{text-align:center;font-family:Arial,sans-serif;margin-top:10px;font-weight:700}.cr{text-align:center;font:italic 9px Georgia,serif;color:#8a6118;margin-top:4px}
${MATH_CSS}${BRAND_CSS(br.accent)}</style></head><body>
${br.watermark ? `<div class="wm">${esc(br.watermark)}</div>` : ''}${br.footer ? `<div class="ftr">${esc(br.footer)}</div>` : ''}
${br.cover ? coverPage(model, o, br, instName, logoImg, instructions) : ''}
<div class="hd">${logoImg}<h1>${esc(instName)}</h1><h2>${esc(o.title || '')}${o.set && o.set !== 'A' ? ` · Set ${esc(o.set)}` : ''}</h2>${o.subtitle ? `<div>${esc(o.subtitle)}</div>` : ''}</div>
<div class="mt"><span>Date: ${esc(o.date || '')}</span><span>Time: ${esc(o.minutes || '—')} minutes</span><span>Questions: ${model.total}</span><span>Full marks: ${model.marks}</span></div>
<div class="st"><div>Name:</div><div>Batch:</div><div>GCC / Roll no.:</div></div>
${instructions.length ? `<div class="in"><b>Instructions</b><ol>${instructions.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>` : ''}
<div class="cols">${body}</div><div class="end">— End of paper —</div><div class="cr">${esc(SOFTWARE_CREDIT)}</div>
${o.autoPrint ? '<script>window.onload=()=>setTimeout(()=>window.print(),300)<' + '/script>' : ''}</body></html>`
}

// The cover page: institute identity, what the paper is, the facts, the instructions and a "do not open" line; the paper starts on the next page.
function coverPage(model, o, br, instName, logoImg, instructions) {
  const facts = [[model.total, 'Questions'], [model.marks, 'Marks'], [o.minutes || '—', 'Minutes'], o.date ? [o.date, 'Date'] : null].filter(Boolean)
  return `<div class="cover">${logoImg}<div class="bn">${esc(instName)}</div><div class="tag"><i></i>${esc(br.tagline || 'Excellence in Guidance')}<i></i></div>
<div class="panel"><b>Question Paper</b></div><div class="pill">${esc(o.title || '')}${o.set && o.set !== 'A' ? ` · Set ${esc(o.set)}` : ''}</div>
<div class="tiles">${facts.map(([v, l]) => `<div class="tile"><b>${esc(String(v))}</b><span>${esc(l)}</span></div>`).join('')}</div>
${instructions.length ? `<div class="rules"><b>Instructions</b><ol>${instructions.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>` : ''}
<div class="dn">DO NOT OPEN THIS BOOKLET UNTIL YOU ARE TOLD TO DO SO</div></div><div class="pgbreak"></div>`
}

// Answer key: section by section, question number → letter (with the explanation when there is one).
export function answerKeyHtml(model, o = {}) {
  const rows = model.sections.filter(s => s.items.length).map(s => `<h3>Section ${esc(s.letter)} · ${esc(s.subject)}</h3><div class="g">${s.items.map((q, i) => `<div><b>${s.start + i}.</b> ${esc(q.answer)}</div>`).join('')}</div>
    ${o.explanations ? `<ol start="${s.start}" class="ex">${s.items.map(q => `<li>${esc(q.answer)}${q.explanation ? ' — ' + mathToHtml(q.explanation) : ''}</li>`).join('')}</ol>` : ''}`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Answer key</title><style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;color:#111;font-size:12px}
h1{font-size:16px;text-align:center;margin:0}h2{font-size:13px;text-align:center;margin:2px 0 10px;font-weight:600}h3{font-size:13px;margin:10px 0 4px;color:#132a4f}
.g{display:grid;grid-template-columns:repeat(10,1fr);gap:3px}.g div{border:1px solid #ccc;padding:3px 5px}.ex{font-size:11px;color:#333}${MATH_CSS}</style></head><body>
<h1>${esc(o.institute || 'Guidance Navodaya & Sainik Institute')}</h1><h2>Answer key · ${esc(o.title || '')}${o.set && o.set !== 'A' ? ` · Set ${esc(o.set)}` : ''}</h2>${rows}
${o.autoPrint ? '<script>window.onload=()=>setTimeout(()=>window.print(),300)<' + '/script>' : ''}</body></html>`
}

export const PAPER_INSTRUCTIONS = 'This paper has all six subjects. Answer every section in the same sitting.\nEach question has four options. Choose the one correct answer.\nWrite or darken your answer on the OMR / answer sheet with a blue or black pen.\nThere is no negative marking.\nMobile phones and calculators are not allowed.'

// Next position for new questions in a subject (keeps typed order after deletes).
export const nextPosition = (questions, subject) => questions.filter(q => q.subject === subject).reduce((m, q) => Math.max(m, Number(q.position) || 0), 0) + 1

// What the combined paper really holds, section by section: questions made vs needed, questions without all four options or an answer,
// and repeats. Read from the questions themselves, so it always matches what will print.
// → { kind: 'empty' | 'incomplete' | 'complete', total, wanted, sections: [{ subject, have, wanted, state, noOptions, noAnswer, dups }], issues: [{ no, subject, problem }], ready, text }
export function auditPaper(model) {
  const norm = x => String(x ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
  const seen = new Map(), issues = []
  const sections = model.sections.map(sec => {
    let noOptions = 0, noAnswer = 0, dups = 0
    sec.items.forEach((q, i) => {
      const no = sec.start + i
      if ((q.opts || []).filter(o => String(o.text ?? '').trim()).length < 4) { noOptions++; issues.push({ no, subject: sec.subject, problem: 'needs all four options' }) }
      if (!/^[A-D]$/.test(String(q.answer || ''))) { noAnswer++; issues.push({ no, subject: sec.subject, problem: 'has no answer' }) }
      const k = norm(q.question)
      if (k) { if (seen.has(k)) { dups++; issues.push({ no, subject: sec.subject, problem: `repeats Q${seen.get(k)}` }) } else seen.set(k, no) }
    })
    const have = sec.items.length
    const state = !have ? 'empty' : have < sec.wanted ? 'short' : have > sec.wanted && sec.wanted ? 'over' : 'full'
    return { subject: sec.subject, have, wanted: sec.wanted, state, noOptions, noAnswer, dups }
  })
  const total = model.total
  const bad = sections.filter(x => x.state === 'empty' || x.state === 'short' || x.state === 'over' || x.noOptions || x.noAnswer || x.dups)
  const kind = !total ? 'empty' : bad.length ? 'incomplete' : 'complete'
  const sum = f => sections.reduce((n, x) => n + x[f], 0)
  const parts = [
    `${total} of ${model.wanted} questions in ${sections.length} sections`,
    sections.filter(x => x.state === 'empty').length && `${sections.filter(x => x.state === 'empty').map(x => x.subject).join(', ')}: no questions yet`,
    sections.filter(x => x.state === 'short').length && `${sections.filter(x => x.state === 'short').map(x => `${x.subject} ${x.have}/${x.wanted}`).join(', ')} still short`,
    sections.filter(x => x.state === 'over').length && `${sections.filter(x => x.state === 'over').map(x => `${x.subject} ${x.have}/${x.wanted}`).join(', ')} has extra`,
    sum('noOptions') && `${sum('noOptions')} without all four options`,
    sum('noAnswer') && `${sum('noAnswer')} without an answer`,
    sum('dups') && `${sum('dups')} repeated`,
  ].filter(Boolean)
  const text = kind === 'empty' ? 'No questions found for this test yet.' : kind === 'complete' ? `${parts[0]}. Every question has four options and an answer, and none repeat.` : parts.join(' · ') + '.'
  return { kind, total, wanted: model.wanted, sections, issues, ready: kind === 'complete', text }
}
