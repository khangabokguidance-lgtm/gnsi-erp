// Mission Foundation combined question paper: all six subjects in one booklet, one sitting.
// Pure functions (unit-tested): the section model with continuous numbering, and the printable HTML.
import { mathToHtml, mathPlain, MATH_CSS, hasPicture } from './mathText.js'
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

// Figures in a paper model, for cleaning them just before printing: [{ url, opt }] (opt: an option picture), each once.
const PIC_RE = /\[\[img:(data:image\/[^\]]+)\]\]/g
export function figureUrls(model) {
  const seen = new Map()
  for (const s of model?.sections || []) for (const q of s.items || []) {
    if (/^data:image\//.test(q.image_data || '') && !seen.has(q.image_data)) seen.set(q.image_data, false)
    for (const o of q.opts || []) for (const m of String(o.text || '').matchAll(PIC_RE)) if (!seen.has(m[1])) seen.set(m[1], true)
  }
  return [...seen].map(([url, opt]) => ({ url, opt }))
}
// The same model with every figure swapped for its cleaned copy (map: url → new url); stored questions are not touched.
export function swapFigures(model, map) {
  if (!map?.size) return model
  const sw = u => map.get(u) || u
  return { ...model, sections: model.sections.map(s => ({ ...s, items: s.items.map(q => ({
    ...q,
    image_data: q.image_data ? sw(q.image_data) : q.image_data,
    opts: (q.opts || []).map(o => ({ ...o, text: String(o.text ?? '').replace(PIC_RE, (m, u) => `[[img:${sw(u)}]]`) })),
  })) })) }
}

// Automatic: options in 2 rows (A B / C D) wherever they fit in half the column; one per line only when an option is too long.
// style 'two' | 'four' | 'one' forces a layout.
export function optionsHtml(opts, { cols = 2, style = 'auto' } = {}) {
  // picture options (figure questions): four equal boxes in a row, the label under each, like the JNVST paper
  if (opts.length && opts.every(o => hasPicture(o.text))) return `<div class="op pic">${opts.map(o => `<span><b>(${o.k})</b>${mathToHtml(o.text)}</span>`).join('')}</div>`
  const len = Math.max(...opts.map(o => mathPlain(o.text).length))
  const cls = style === 'two' ? 'o2' : style === 'four' ? 'o4' : style === 'one' ? 'o1' : len <= (cols === 1 ? 55 : 28) ? 'o2' : 'o1'
  return `<div class="op ${cls}">${opts.map(o => `<span><b>(${o.k})</b> ${mathToHtml(o.text)}</span>`).join('')}</div>`
}

// Print fonts: the whole paper is set in Arial (on every Windows / Mac machine; Liberation Sans / Arimo match it on Linux and phones).
// Manipuri (Meetei Mayek) text keeps its own self-hosted font, which the browser picks per letter because Arial has no Meetei Mayek.
// fontBase: absolute URL of public/design-studio/fonts (left out → system fonts only).
export function printFontsCss(fontBase) {
  if (!fontBase) return ''
  const base = String(fontBase).replace(/\/?$/, '/')
  return [400, 700].map(w => `@font-face{font-family:'Noto Sans Meetei Mayek';font-style:normal;font-weight:${w};font-display:block;src:url(${base}noto-sans-meetei-mayek-meetei-mayek-${w}-normal.woff2) format('woff2');unicode-range:U+AAE0-AAFF,U+ABC0-ABFF}`).join('')
}
const MM = "'Noto Sans Meetei Mayek'"   // Manipuri (Meetei Mayek) passages and questions
const ARIAL = `Arial,${MM},Helvetica,'Liberation Sans',Arimo,sans-serif`
const SERIF = ARIAL, SANS = ARIAL, CREST_FONT = ARIAL, TITLE_FONT = ARIAL
const cssStr = s => '"' + String(s ?? '').replace(/[\\"]/g, '\\$&').replace(/[\r\n]+/g, ' ') + '"'

// A short paper code for the running footer and the answer key: MF-T05-A (mission initials, test number, set).
export function paperCode(o = {}) {
  if (o.code) return o.code
  const words = x => String(x || '').split(/[\s·\-–]+/).filter(Boolean)
  const ini = words(o.mission).filter(w => /^[a-z]/i.test(w)).map(w => w[0]).join('').toUpperCase()
  const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 }
  const tw = words(o.testName || o.title)
  const num = tw.map(w => /^\d+$/.test(w) ? String(Number(w)) : ROMAN[w.toLowerCase()] ? String(ROMAN[w.toLowerCase()]) : '').filter(Boolean).pop() || ''
  const test = /^test$/i.test(tw.filter(w => /^[a-z]/i.test(w) && !ROMAN[w.toLowerCase()]).join(' ')) || !tw.length
    ? (num ? 'T' + num.padStart(2, '0') : '')
    : tw.filter(w => /^[a-z]/i.test(w) && !ROMAN[w.toLowerCase()]).map(w => w[0]).join('').toUpperCase() + num
  const cls = String(o.batch || '').trim().slice(0, 1).toUpperCase()
  return [ini, test, cls, o.set || 'A'].filter(Boolean).join('-')
}

// The question booklet, set like a top coaching institute's paper: a navy letterhead band, the test title with the paper code,
// a facts strip, a candidate box with roll-number boxes, instructions beside the marks scheme, then each section under a
// full-width banner with its questions in one or two balanced columns. Running header and "Page n of N" footer on every page.
// o: { institute, inst: { address, phone, email, website, established }, crest (image URL), fontBase,
//      mission, testName, batch, note, title (used when testName is not given), subtitle, date, minutes,
//      columns (1|2), size (px), set, code, instructions, options ('auto'|'two'|'four'|'one'), autoPrint }
export function paperHtml(model, o = {}) {
  const cols = Number(o.columns) === 2 ? 2 : 1
  const size = Number(o.size) || 14
  const A = '#12264a', A2 = '#1d3a6e', G = '#b08d3c', GL = '#8a6a24', LINE = '#c9d1de'
  const inst = o.inst || {}
  const instName = o.institute || 'Guidance Navodaya & Sainik Institute'
  const setTag = o.set && o.set !== 'A' ? o.set : ''
  const mainTitle = o.testName || o.title || 'Question paper'
  const runTitle = [o.mission, o.testName || o.title, o.batch].filter(Boolean).join(' · ')
  const code = paperCode(o)
  let lastPassage = ''
  const shown = model.sections.filter(s => s.items.length)
  const body = shown.map(s => {
    lastPassage = ''
    const qs = s.items.map((q, i) => {
      const p = q.passage && q.passage !== lastPassage ? `<div class="ps"><div class="pl">Read the passage and answer the questions</div><div>${mathToHtml(q.passage)}</div></div>` : ''
      lastPassage = q.passage || ''
      return `${p}<div class="q"><div class="qt"><b>${s.start + i}.</b><span>${mathToHtml(q.question)}</span></div>${q.image_data && /^data:image\//.test(q.image_data) ? `<div class="qf"><img src="${esc(q.image_data)}" alt="Figure"></div>` : ''}${optionsHtml(q.opts, { cols, style: o.options })}</div>`
    }).join('')
    return `<div class="sec"><div class="sh"><span class="sl"><i>Section ${esc(s.letter)}</i>${esc(s.subject)}</span><small>Q. ${s.start}–${s.end} &nbsp;·&nbsp; ${s.items.length} × ${s.marksEach} = <b>${s.marks} marks</b></small></div><div class="cols">${qs}</div></div>`
  }).join('')
  const instructions = String(o.instructions || '').split(/\r?\n/).filter(x => x.trim())
  const contacts = [inst.phone ? `Ph: ${inst.phone}` : '', inst.email, inst.website].filter(Boolean).join('  ·  ')
  const addr = [inst.address, inst.established ? `Estd. ${inst.established}` : ''].filter(Boolean).join('  ·  ')
  const scheme = shown.length ? `<table class="sc"><caption>Marking scheme</caption><thead><tr><th>Sec.</th><th>Subject</th><th>Q. Nos.</th><th>Marks</th></tr></thead><tbody>${shown.map(s => `<tr><td>${esc(s.letter)}</td><td>${esc(s.subject)}</td><td>${s.start}–${s.end}</td><td>${s.marks}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Total</td><td>${model.total}</td><td>${model.marks}</td></tr></tfoot></table>` : ''
  const boxes = n => `<span class="rb">${'<i></i>'.repeat(n)}</span>`
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(runTitle || mainTitle)}${setTag ? ` · Set ${esc(setTag)}` : ''}</title><style>
${printFontsCss(o.fontBase)}
@page{size:A4;margin:16mm 12mm 15mm;
@top-left{content:${cssStr(instName)};font:700 7.5pt ${SANS};letter-spacing:.06em;color:${A};vertical-align:bottom;padding-bottom:2mm;border-bottom:.8pt solid ${A}}
@top-right{content:${cssStr(runTitle + (setTag ? ' · Set ' + setTag : ''))};font:500 7.5pt ${SANS};color:#4f5d75;vertical-align:bottom;padding-bottom:2mm;border-bottom:.8pt solid ${A}}
@bottom-left{content:${cssStr(SOFTWARE_CREDIT)};font:italic 400 6.5pt ${SERIF};color:#9a8a66;vertical-align:top;padding-top:2.5mm;border-top:.5pt solid ${LINE}}
@bottom-center{content:"Page " counter(page) " of " counter(pages);font:700 7.5pt ${SANS};letter-spacing:.04em;color:${A};vertical-align:top;padding-top:2.5mm;border-top:.5pt solid ${LINE}}
@bottom-right{content:${cssStr('Paper code: ' + code)};font:600 7pt ${SANS};letter-spacing:.06em;color:${GL};vertical-align:top;padding-top:2.5mm;border-top:.5pt solid ${LINE}}}
@page:first{@top-left{content:none;border:0}@top-right{content:none;border:0}}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
@media screen{body{padding:16px 20px;max-width:210mm;margin:0 auto}}
body{font-family:${SERIF};font-variant-numeric:lining-nums;color:#141a24;font-size:${size}px;line-height:1.45;margin:0;-webkit-font-smoothing:antialiased}
.wmk{position:fixed;left:50%;top:52%;width:105mm;height:105mm;transform:translate(-50%,-50%);opacity:.03;z-index:-1;pointer-events:none}.wmk img{width:100%;height:100%;object-fit:contain}
.lh{display:flex;align-items:center;gap:12px;padding:9px 14px;background:${A};background-image:linear-gradient(100deg,${A} 0%,${A2} 100%);border-bottom:3px solid ${G};border-radius:4px 4px 0 0;color:#fff}
.lh>img,.lh .sp{width:58px;height:58px;flex:none}.lh>img{object-fit:contain;background:#fff;border-radius:50%;padding:3px}
.lh .tx{flex:1;text-align:center;min-width:0}.lh .nm{font:800 ${size + 9}px ${CREST_FONT};letter-spacing:.04em;line-height:1.1;text-transform:uppercase}
.lh .ad{font:600 8.5px ${SANS};letter-spacing:.22em;text-transform:uppercase;color:#e8cf8f;margin-top:5px}.lh .ct{font:400 9px ${SANS};color:#d5deef;margin-top:3px;letter-spacing:.03em}
.lh .bk{width:62px;flex:none;background:#fff;border:2px solid ${G};border-radius:5px;text-align:center;padding:3px 0 4px;color:${A}}.lh .bk small{display:block;font:800 6.5px ${SANS};letter-spacing:.16em;color:${GL}}.lh .bk b{display:block;font:800 26px ${TITLE_FONT};line-height:1}
.ti{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;border:1px solid ${A};border-top:0;border-radius:0 0 4px 4px;padding:8px 14px 9px;margin:0 0 8px}
.ti .ey{font:700 8.5px ${SANS};letter-spacing:.3em;text-transform:uppercase;color:${GL}}
.ti h1{margin:2px 0 0;font:800 ${size + 12}px ${TITLE_FONT};color:${A};line-height:1.1}
.ti .bt{display:inline-block;margin-left:8px;vertical-align:middle;font:700 9px ${SANS};letter-spacing:.24em;text-transform:uppercase;color:#fff;background:${G};border-radius:3px;padding:3px 9px 3px 11px}
.ti .nt{font:italic 400 ${size - 1.5}px ${SERIF};color:#4a5568;margin-top:2px}
.ti .pc{text-align:right;flex:none}.ti .pc small{display:block;font:700 7px ${SANS};letter-spacing:.2em;text-transform:uppercase;color:${GL}}.ti .pc b{display:inline-block;margin-top:2px;font:800 ${size}px ${SANS};letter-spacing:.08em;color:${A};border:1.5px solid ${A};border-radius:3px;padding:2px 8px}
.mt{display:grid;grid-template-columns:1.4fr 1fr 1fr 1fr;border:1px solid ${A};border-radius:4px;overflow:hidden;margin:0 0 8px;background:#f4f6fa}
.mt div{padding:5px 10px 6px;border-left:1px solid ${LINE}}.mt div:first-child{border-left:0}
.mt small,.cb small{display:block;font:700 7px ${SANS};letter-spacing:.18em;text-transform:uppercase;color:${GL}}.mt b{display:block;font:700 ${size - 1}px ${SANS};color:${A};margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cb{display:grid;grid-template-columns:1.25fr 1fr;border:1px solid #8f9bb0;border-radius:4px;margin:0 0 9px}
.cb div{padding:4px 10px 5px;min-height:38px;border-left:1px solid ${LINE};border-top:1px solid ${LINE}}.cb div:nth-child(-n+2){border-top:0}.cb div:nth-child(odd){border-left:0}
.cb span{display:block;font:600 ${size}px ${SANS};color:${A};margin-top:2px}
.rb{display:flex!important;gap:0;margin-top:3px}.rb i{width:17px;height:19px;border:1px solid #6b7890;border-left-width:0}.rb i:first-child{border-left-width:1px}
.ib{display:grid;grid-template-columns:${scheme ? '1.55fr 1fr' : '1fr'};gap:10px;margin:0 0 8px;align-items:stretch}
.in{font:400 ${size - 2}px/1.5 ${SANS};color:#26324a;border:1px solid ${A};border-radius:4px;padding:0 0 7px;overflow:hidden}
.in h3{margin:0 0 5px;padding:4px 10px;background:${A};font:800 8px ${SANS};letter-spacing:.22em;text-transform:uppercase;color:#fff}.in ol{margin:0;padding:0 10px 0 28px}.in li{padding-left:2px;margin-bottom:1px}
.sc{width:100%;border-collapse:collapse;font:400 ${size - 2.5}px ${SANS};color:#26324a;border:1px solid ${A}}.sc caption{padding:4px 8px;background:${A};font:800 8px ${SANS};letter-spacing:.22em;text-transform:uppercase;color:#fff;text-align:left;border-radius:4px 4px 0 0}
.sc th{font:700 7px ${SANS};letter-spacing:.12em;text-transform:uppercase;color:${A};background:#e9edf4;padding:4px 6px;text-align:left;border-bottom:1px solid ${A}}
.sc td{padding:3px 6px;border-bottom:1px solid #e3e7ee}.sc td:first-child{font-weight:700;color:${A}}.sc th:nth-child(n+3),.sc td:nth-child(n+3){text-align:right;font-variant-numeric:tabular-nums}
.sc tfoot td{font-weight:800;color:${A};background:#f4f6fa;border-top:1.5px solid ${A};border-bottom:0}
.dn{text-align:center;font:800 ${size - 3}px ${SANS};letter-spacing:.2em;text-transform:uppercase;color:#fff;background:${A};padding:4px 0;margin:0 0 10px;border-radius:3px}
.cols{column-count:${cols};column-gap:22px;${cols === 2 ? `column-rule:.75px solid #b9c2d2;` : ''}column-fill:balance}@media print{.cols{column-fill:auto}}
.sec{margin:0 0 6px}
.sh{break-after:avoid;break-inside:avoid;display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:2px solid ${A};margin:8px 0 9px;padding:0 0 0 0}
.sh .sl{display:flex;align-items:center;font:800 ${size - 1}px ${SANS};letter-spacing:.08em;text-transform:uppercase;color:${A}}
.sh .sl i{font-style:normal;background:${A};color:#fff;padding:4px 10px 3px;margin-right:10px;border-radius:3px 3px 0 0;letter-spacing:.12em;font-size:${size - 3}px}
.sh small{font:500 ${size - 3.5}px ${SANS};color:#4f5d75;white-space:nowrap}.sh small b{color:${GL};font-weight:700}
.q{break-inside:avoid;margin:0 0 10px}.qt{display:flex;gap:6px}.qt b{min-width:26px;flex:none;font:800 ${size - 1}px/1.6 ${SANS};color:${A};font-variant-numeric:tabular-nums}
.op{margin:4px 0 0 32px;display:grid;gap:3px 14px}.op.o4{grid-template-columns:repeat(4,auto);justify-content:start}.op.o2{grid-template-columns:1fr 1fr}.op.o1{grid-template-columns:1fr}
.op b{font:700 ${size - 2.5}px ${SANS};color:${A2};margin-right:3px}
.ps{break-inside:avoid;border:1px solid #d9cba3;border-left:3px solid ${G};background:#fcfaf3;padding:6px 10px 7px;margin:4px 0 9px;font-size:${size - 0.5}px;text-align:justify;border-radius:0 3px 3px 0}
.ps .pl{font:800 7.5px ${SANS};letter-spacing:.14em;text-transform:uppercase;color:${GL};margin-bottom:3px;text-align:left}
img.oi{max-width:100%;max-height:30mm}
.qf{margin:6px 0 6px 32px;break-inside:avoid;border:1px solid ${LINE};border-radius:3px;padding:5px 8px;background:#fff;text-align:center}.qf img{display:inline-block;max-width:100%;max-height:28mm;object-fit:contain;vertical-align:middle}
.op.pic{grid-template-columns:repeat(4,minmax(0,1fr));gap:4px 8px;align-items:end;margin-top:5px}.op.pic>span{display:flex;flex-direction:column-reverse;align-items:center;gap:2px;text-align:center;min-width:0}
.op.pic img.oi{display:block;width:100%;height:19mm;max-height:none;object-fit:contain;background:#fff;margin:0}
.end{display:flex;align-items:center;gap:12px;margin-top:14px;font:800 8.5px ${SANS};letter-spacing:.3em;color:${A};text-transform:uppercase;break-inside:avoid}.end:before,.end:after{content:'';flex:1;border-top:1.5px double ${A};height:3px;border-bottom:.75px solid ${A}}
${MATH_CSS}</style></head><body>
${o.crest ? `<div class="wmk"><img src="${esc(o.crest)}" alt=""></div>` : ''}
<div class="lh">${o.crest ? `<img src="${esc(o.crest)}" alt="">` : '<div class="sp"></div>'}<div class="tx"><div class="nm">${esc(instName)}</div>${addr ? `<div class="ad">${esc(addr)}</div>` : ''}${contacts ? `<div class="ct">${esc(contacts)}</div>` : ''}</div><div class="bk"><small>SET</small><b>${esc(o.set || 'A')}</b></div></div>
<div class="ti"><div>${o.mission ? `<div class="ey">${esc(o.mission)}</div>` : ''}<h1>${esc(mainTitle)}${o.batch ? `<span class="bt">${esc(o.batch)}</span>` : ''}</h1>${o.note ? `<div class="nt">${esc(o.note)}</div>` : ''}</div><div class="pc"><small>Paper code</small><b>${esc(code)}</b></div></div>
<div class="mt"><div><small>Date</small><b>${esc(o.date || '—')}</b></div><div><small>Duration</small><b>${esc(o.minutes || '—')} minutes</b></div><div><small>Questions</small><b>${model.total}</b></div><div><small>Maximum marks</small><b>${model.marks}</b></div></div>
<div class="cb"><div><small>Candidate's name</small></div><div><small>Roll no.</small>${boxes(10)}</div><div><small>Candidate's signature</small></div><div><small>Invigilator's signature</small></div></div>
${instructions.length || scheme ? `<div class="ib">${instructions.length ? `<div class="in"><h3>Read these instructions carefully</h3><ol>${instructions.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>` : ''}${scheme}</div>` : ''}
<div class="dn">Do not open this booklet until you are told to do so</div>
${body}<div class="end">End of question paper</div>
${o.autoPrint ? '<script>window.onload=()=>(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>setTimeout(()=>window.print(),300))<' + '/script>' : ''}</body></html>`
}

// Answer key, OMR style: section by section, each question's four bubbles with the right one filled (and the explanations when asked).
export function answerKeyHtml(model, o = {}) {
  const A = '#12264a', G = '#b08d3c'
  const code = paperCode(o)
  const bub = ans => ['A', 'B', 'C', 'D'].map(k => `<i${String(ans || '').trim().toUpperCase() === k ? ' class="on"' : ''}>${k}</i>`).join('')
  const rows = model.sections.filter(s => s.items.length).map(s => `<h3><span>Section ${esc(s.letter)}</span>${esc(s.subject)}<small>Q. ${s.start}–${s.end}</small></h3><div class="g">${s.items.map((q, i) => `<div><b>${s.start + i}.</b> ${esc(q.answer)}<span>${bub(q.answer)}</span></div>`).join('')}</div>
    ${o.explanations ? `<ol start="${s.start}" class="ex">${s.items.map(q => `<li><b>${esc(q.answer)}</b>${q.explanation ? ' — ' + mathToHtml(q.explanation) : ''}</li>`).join('')}</ol>` : ''}`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Answer key</title><style>@page{size:A4;margin:12mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
body{font-family:Arial,'Noto Sans Meetei Mayek',sans-serif;color:#141a24;font-size:12px;margin:0}
.ak .hd{background:${A};color:#fff;border-bottom:3px solid ${G};border-radius:4px 4px 0 0;padding:8px 12px;display:flex;justify-content:space-between;align-items:center}
.ak .hd h1{font-size:16px;margin:0;letter-spacing:.04em;text-transform:uppercase}.ak .hd span{font-size:11px;color:#e8cf8f;letter-spacing:.08em}
.ak h2{font-size:13px;margin:0 0 10px;padding:6px 12px;border:1px solid ${A};border-top:0;border-radius:0 0 4px 4px;color:${A};display:flex;justify-content:space-between}
.ak h3{font-size:12px;margin:12px 0 6px;color:${A};text-transform:uppercase;letter-spacing:.06em;border-bottom:2px solid ${A};display:flex;align-items:center;gap:8px;break-after:avoid}
.ak h3 span{background:${A};color:#fff;padding:3px 8px 2px;border-radius:3px 3px 0 0;font-size:10px;letter-spacing:.12em}.ak h3 small{margin-left:auto;font-weight:400;color:#4f5d75;text-transform:none;letter-spacing:0}
.ak .g{display:grid;grid-template-columns:repeat(5,1fr);gap:4px 8px}.ak .g div{display:flex;align-items:center;gap:3px;border:1px solid #d5dbe6;border-radius:3px;padding:3px 5px;break-inside:avoid}
.ak .g div{font-weight:700;color:${A}}.ak .g b{min-width:22px;font-variant-numeric:tabular-nums}.ak .g span{display:flex;gap:2px;margin-left:auto}
.ak .g i{font-style:normal;width:15px;height:15px;border-radius:50%;border:1px solid #7b879c;font-size:8px;line-height:13px;text-align:center;color:#7b879c}.ak .g i.on{background:${A};border-color:${A};color:#fff;font-weight:700}
.ak .ex{font-size:11px;color:#333;padding-left:26px}.ak .ex li{margin:2px 0}${MATH_CSS}</style></head><body><div class="ak">
<div class="hd"><h1>${esc(o.institute || 'Guidance Navodaya & Sainik Institute')}</h1><span>ANSWER KEY</span></div><h2><span>${esc(o.title || '')}${o.set && o.set !== 'A' ? ` · Set ${esc(o.set)}` : ''}</span><span>Paper code: ${esc(code)}</span></h2>${rows}</div>
${o.autoPrint ? '<script>window.onload=()=>setTimeout(()=>window.print(),300)<' + '/script>' : ''}</body></html>`
}

export const PAPER_INSTRUCTIONS = 'This paper has all six subjects. Answer every section in the same sitting.\nEach question has four options. Choose the one correct answer.\nWrite or darken your answer on the OMR / answer sheet with a blue or black pen.\nThere is no negative marking.\nMobile phones and calculators are not allowed.'

// Next position for new questions in a subject (keeps typed order after deletes).
export const nextPosition = (questions, subject) => questions.filter(q => q.subject === subject).reduce((m, q) => Math.max(m, Number(q.position) || 0), 0) + 1

// What the combined paper really holds, section by section: questions made vs needed, questions without all four options or an answer,
// and repeats. Read from the questions themselves, so it always matches what will print.
// → { kind: 'empty' | 'incomplete' | 'complete', total, wanted, sections: [{ subject, have, wanted, state, noOptions, noAnswer, dups }], issues: [{ no, subject, problem }], ready, text }
// A paper-editor copy saved before copies were kept per class: it fits only the class whose badge it shows (none = the common
// paper), and never the practice set.
export function legacyEditFits(h, cls, practice) {
  if (practice) return false
  const m = String(h || '').match(/class="bt">([^<]*)</)
  const badge = (m?.[1] || '').trim().toLowerCase()
  return badge === String(cls || '').trim().toLowerCase()
}

// A repeat is the same question text AND the same figure AND the same four options (in any order): figure questions such as
// "Select the figure which completes the series" share their wording but differ in the pictures, so they are not repeats.
const hashStr = x => { let h = 2166136261; const t = String(x ?? ''); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36) + ':' + t.length }
const normQ = x => String(x ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
export function repeatKey(q) {
  const stem = normQ(q.question)
  const opts = (q.opts || ['a', 'b', 'c', 'd'].map(k => ({ text: q['option_' + k] }))).map(o => hashStr(normQ(o.text))).sort().join(',')
  const fig = /^data:image\//.test(q.image_data || '') ? hashStr(q.image_data) : ''
  return stem || fig ? `${stem}|${fig}|${opts}` : ''
}
// A pair the person marked "not a repeat": the same key in either order.
export const repeatPairKey = (a, b) => [String(a), String(b)].sort().join('|')

// opts: { keep: Set of repeatPairKey(id, id) the person said are not repeats }
export function auditPaper(model, { keep } = {}) {
  const seen = new Map(), issues = []
  const sections = model.sections.map(sec => {
    let noOptions = 0, noAnswer = 0, dups = 0
    sec.items.forEach((q, i) => {
      const no = sec.start + i
      if ((q.opts || []).filter(o => String(o.text ?? '').trim()).length < 4) { noOptions++; issues.push({ no, subject: sec.subject, problem: 'needs all four options' }) }
      if (!/^[A-D]$/.test(String(q.answer || ''))) { noAnswer++; issues.push({ no, subject: sec.subject, problem: 'has no answer' }) }
      const k = repeatKey(q), first = k && seen.get(k)
      if (first && !keep?.has(repeatPairKey(first.id, q.id))) { dups++; issues.push({ no, subject: sec.subject, problem: `repeats Q${first.no}`, repeat: { id: q.id, of: first.id, ofNo: first.no } }) }
      else if (k && !first) seen.set(k, { no, id: q.id })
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
