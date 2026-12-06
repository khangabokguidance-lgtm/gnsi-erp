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

// Self-hosted print fonts (public/design-studio/fonts): the paper looks the same on every machine that prints it.
// fontBase: absolute URL of that folder (left out → the system fallbacks below).
const PRINT_FONTS = [
  ['Source Serif 4', 400, 'normal', 'source-serif-4', true], ['Source Serif 4', 600, 'normal', 'source-serif-4', true], ['Source Serif 4', 700, 'normal', 'source-serif-4', true],
  ['Source Serif 4', 400, 'italic', 'source-serif-4', true],
  ['Inter', 400, 'normal', 'inter'], ['Inter', 500, 'normal', 'inter'], ['Inter', 600, 'normal', 'inter'], ['Inter', 700, 'normal', 'inter'],
  ['Cinzel', 600, 'normal', 'cinzel'], ['Cinzel', 700, 'normal', 'cinzel'],
  ['Playfair Display', 700, 'normal', 'playfair-display'],
]
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
const LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF'
export function printFontsCss(fontBase) {
  if (!fontBase) return ''
  const base = String(fontBase).replace(/\/?$/, '/')
  const face = (fam, w, st, file, range) => `@font-face{font-family:'${fam}';font-style:${st};font-weight:${w};font-display:block;src:url(${base}${file}.woff2) format('woff2')${range ? `;unicode-range:${range}` : ''}}`
  return PRINT_FONTS.map(([fam, w, st, id, ext]) => face(fam, w, st, `${id}-latin-${w}-${st}`, ext ? LATIN : '') + (ext ? face(fam, w, st, `${id}-latin-ext-${w}-${st}`, LATIN_EXT) : '')).join('')
    + [400, 700].map(w => face('Noto Sans Meetei Mayek', w, 'normal', `noto-sans-meetei-mayek-meetei-mayek-${w}-normal`, 'U+AAE0-AAFF,U+ABC0-ABFF')).join('')
}
const MM = "'Noto Sans Meetei Mayek'"   // Manipuri (Meetei Mayek) passages and questions
const SERIF = `'Source Serif 4',${MM},Cambria,Georgia,'Times New Roman',serif`
const SANS = `Inter,${MM},'Segoe UI',Arial,Helvetica,sans-serif`
const CREST_FONT = "Cinzel,'Trajan Pro',Georgia,serif"
const TITLE_FONT = "'Playfair Display',Georgia,serif"
const cssStr = s => '"' + String(s ?? '').replace(/[\\"]/g, '\\$&').replace(/[\r\n]+/g, ' ') + '"'

// The question booklet, set like an institute's official paper: letterhead, title, candidate box, instructions with the marks
// scheme, then the questions in one or two columns.
// o: { institute, inst: { address, phone, email, website, established }, crest (image URL), fontBase,
//      mission, testName, batch, note, title (used when testName is not given), subtitle, date, minutes,
//      columns (1|2), size (px), set, instructions, options ('auto'|'two'|'four'|'one'), autoPrint }
export function paperHtml(model, o = {}) {
  const cols = Number(o.columns) === 2 ? 2 : 1
  const size = Number(o.size) || 13
  const A = '#13284b', G = '#b08d3c', GL = '#8a6a24'
  const inst = o.inst || {}
  const instName = o.institute || 'Guidance Navodaya & Sainik Institute'
  const setTag = o.set && o.set !== 'A' ? o.set : ''
  const mainTitle = o.testName || o.title || 'Question paper'
  const runTitle = [o.mission, o.testName || o.title, o.batch].filter(Boolean).join(' · ')
  let lastPassage = ''
  const shown = model.sections.filter(s => s.items.length)
  const body = shown.map(s => {
    lastPassage = ''
    const qs = s.items.map((q, i) => {
      const p = q.passage && q.passage !== lastPassage ? `<div class="ps"><div class="pl">Read the passage and answer the questions that follow</div><div>${mathToHtml(q.passage)}</div></div>` : ''
      lastPassage = q.passage || ''
      return `${p}<div class="q"><div class="qt"><b>${s.start + i}.</b><span>${mathToHtml(q.question)}</span></div>${q.image_data && /^data:image\//.test(q.image_data) ? `<img class="oi" src="${esc(q.image_data)}" alt="Figure">` : ''}${optionsHtml(q.opts, { cols, style: o.options })}</div>`
    }).join('')
    return `<div class="sec"><div class="sh"><span class="sl">Section ${esc(s.letter)} · ${esc(s.subject)}</span><small>Q ${s.start}–${s.end} · ${s.items.length} × ${s.marksEach} = ${s.marks} marks</small></div>${qs}</div>`
  }).join('')
  const instructions = String(o.instructions || '').split(/\r?\n/).filter(x => x.trim())
  const contacts = [inst.phone ? `Ph: ${inst.phone}` : '', inst.email, inst.website].filter(Boolean).join('  ·  ')
  const addr = [inst.address, inst.established ? `Estd. ${inst.established}` : ''].filter(Boolean).join('  ·  ')
  const scheme = shown.length ? `<table class="sc"><thead><tr><th>Section</th><th>Subject</th><th>Q. Nos.</th><th>Marks</th></tr></thead><tbody>${shown.map(s => `<tr><td>${esc(s.letter)}</td><td>${esc(s.subject)}</td><td>${s.start}–${s.end}</td><td>${s.marks}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Total</td><td>${model.total}</td><td>${model.marks}</td></tr></tfoot></table>` : ''
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(runTitle || mainTitle)}${setTag ? ` · Set ${esc(setTag)}` : ''}</title><style>
${printFontsCss(o.fontBase)}
@page{size:A4;margin:15mm 13mm 15mm;
@top-left{content:${cssStr(instName)};font:600 7.5pt ${SANS};letter-spacing:.06em;color:${GL};vertical-align:bottom;padding-bottom:3mm}
@top-right{content:${cssStr(runTitle + (setTag ? ' · Set ' + setTag : ''))};font:500 7.5pt ${SANS};color:#5d6b82;vertical-align:bottom;padding-bottom:3mm}
@bottom-left{content:${cssStr(SOFTWARE_CREDIT)};font:italic 400 7pt ${SERIF};color:#9a8a66;vertical-align:top;padding-top:3mm}
@bottom-right{content:"Page " counter(page) " of " counter(pages);font:600 7.5pt ${SANS};letter-spacing:.04em;color:${A};vertical-align:top;padding-top:3mm}}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact;box-sizing:border-box}
@media screen{body{padding:16px 20px;max-width:210mm;margin:0 auto}}
body{font-family:${SERIF};font-variant-numeric:lining-nums;color:#151b26;font-size:${size}px;line-height:1.45;margin:0;-webkit-font-smoothing:antialiased}
.wmk{position:fixed;left:50%;top:50%;width:110mm;height:110mm;transform:translate(-50%,-50%);opacity:.035;z-index:-1;pointer-events:none}.wmk img{width:100%;height:100%;object-fit:contain}
.lh{display:flex;align-items:center;gap:12px;padding:0 2px 8px}.lh>img{width:62px;height:62px;object-fit:contain;flex:none}.lh .sp{width:62px;flex:none}
.lh .tx{flex:1;text-align:center;min-width:0}.lh .nm{font:700 ${size + 8}px ${CREST_FONT};letter-spacing:.05em;color:${A};line-height:1.15}
.lh .ad{font:600 8.5px ${SANS};letter-spacing:.24em;text-transform:uppercase;color:${GL};margin-top:5px}.lh .ct{font:400 9px ${SANS};color:#5d6b82;margin-top:3px;letter-spacing:.03em}
.lh .bk{width:62px;flex:none;border:1.5px solid ${A};border-radius:6px;text-align:center;padding:4px 0 5px;color:${A}}.lh .bk small{display:block;font:700 6.5px ${SANS};letter-spacing:.18em;color:${GL}}.lh .bk b{display:block;font:700 22px ${TITLE_FONT};line-height:1.05}
.rl{border-top:2.5px solid ${A}}.rl+.rl{border-top:.75px solid ${G};margin-top:2px}
.ti{text-align:center;margin:12px 0 10px}.ti .ey{font:600 8.5px ${SANS};letter-spacing:.34em;text-transform:uppercase;color:${GL}}
.ti h1{margin:5px 0 0;font:700 ${size + 13}px ${TITLE_FONT};color:${A};line-height:1.1;letter-spacing:.005em}
.ti .bt{display:inline-block;margin-top:7px;font:700 9px ${SANS};letter-spacing:.3em;text-transform:uppercase;color:#fff;background:${A};border-radius:99px;padding:3px 12px 3px 14px}
.ti .nt{font:italic 400 ${size - 1}px ${SERIF};color:#4a5568;margin-top:5px}
.mt{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid ${A};border-radius:6px;overflow:hidden;margin:0 0 8px}
.mt div{padding:5px 10px 6px;border-left:1px solid #d5dbe6}.mt div:first-child{border-left:0}
.mt small,.cb small{display:block;font:600 7px ${SANS};letter-spacing:.2em;text-transform:uppercase;color:${GL}}.mt b{display:block;font:600 ${size - 1}px ${SANS};color:${A};margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cb{display:grid;grid-template-columns:2fr 1fr 1fr;border:1px solid #9aa6ba;border-radius:6px;margin:0 0 10px}
.cb div{padding:4px 10px 0;min-height:36px;border-left:1px solid #d5dbe6;border-top:1px solid #d5dbe6}.cb .w{grid-column:span 2}
.cb div:nth-child(-n+2){border-top:0}.cb div:first-child,.cb div:nth-child(3){border-left:0}.cb span{display:block;font:600 ${size}px ${SANS};color:${A};margin-top:2px}
.ib{display:grid;grid-template-columns:${scheme ? '1.5fr 1fr' : '1fr'};gap:12px;margin:0 0 6px;align-items:start}
.in{font:400 ${size - 2}px/1.5 ${SANS};color:#2e3b52;border:1px solid #eadbb2;background:#fffdf7;border-radius:6px;padding:7px 12px 8px}
.in h3,.sc caption{margin:0 0 3px;font:700 8px ${SANS};letter-spacing:.24em;text-transform:uppercase;color:${A};text-align:left}.in ol{margin:0;padding-left:17px}.in li{padding-left:2px}
.sc{width:100%;border-collapse:collapse;font:400 ${size - 2.5}px ${SANS};color:#2e3b52}.sc th{font:600 7px ${SANS};letter-spacing:.14em;text-transform:uppercase;color:#fff;background:${A};padding:4px 6px;text-align:left}
.sc td{padding:2.5px 6px;border-bottom:1px solid #e3e7ee}.sc td:first-child{font-weight:700;color:${A}}.sc th:nth-child(n+3),.sc td:nth-child(n+3){text-align:right;font-variant-numeric:tabular-nums}
.sc tfoot td{font-weight:700;color:${A};border-top:1.5px solid ${A};border-bottom:0}
.dn{text-align:center;font:italic 600 ${size - 1.5}px ${SERIF};color:${A};margin:2px 0 8px}.dn:before,.dn:after{content:'';display:inline-block;width:40px;border-top:.75px solid ${G};vertical-align:middle;margin:0 10px}
.cols{column-count:${cols};column-gap:24px;${cols === 2 ? `column-rule:.75px solid #cbbf9f;` : ''}column-fill:balance}
.sec{margin-bottom:4px}
.sh{break-after:avoid;break-inside:avoid;display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;background:${A};color:#fff;border-left:4px solid ${G};padding:4px 9px 4px 8px;margin:6px 0 8px;border-radius:2px}
.sh .sl{font:700 ${size - 2.5}px ${SANS};letter-spacing:.08em;text-transform:uppercase}.sh small{font:500 ${size - 4}px ${SANS};color:#e9d9b0;letter-spacing:.02em;white-space:nowrap}
.q{break-inside:avoid;margin:0 0 9px}.qt{display:flex;gap:6px}.qt b{min-width:26px;flex:none;font:700 ${size - 1}px/1.6 ${SANS};color:${A};font-variant-numeric:tabular-nums}
.op{margin:3px 0 0 32px;display:grid;gap:2px 14px}.op.o4{grid-template-columns:repeat(4,auto);justify-content:start}.op.o2{grid-template-columns:1fr 1fr}.op.o1{grid-template-columns:1fr}
.op b{font:600 ${size - 2.5}px ${SANS};color:#3d4a60;margin-right:2px}
.ps{break-inside:avoid;border-left:3px solid ${G};background:#fbf8f0;padding:5px 10px 6px;margin:4px 0 8px;font-size:${size - 0.5}px}
.ps .pl{font:700 7.5px ${SANS};letter-spacing:.14em;text-transform:uppercase;color:${GL};margin-bottom:3px;text-align:left}
img.oi{max-width:100%;max-height:160px;display:block;margin:4px 0 4px 32px}
.end{display:flex;align-items:center;gap:12px;margin-top:12px;font:700 8.5px ${SANS};letter-spacing:.32em;color:${A};text-transform:uppercase;break-inside:avoid}.end:before,.end:after{content:'';flex:1;border-top:.75px solid ${G}}
${MATH_CSS}</style></head><body>
${o.crest ? `<div class="wmk"><img src="${esc(o.crest)}" alt=""></div>` : ''}
<div class="lh">${o.crest ? `<img src="${esc(o.crest)}" alt="">` : '<div class="sp"></div>'}<div class="tx"><div class="nm">${esc(instName)}</div>${addr ? `<div class="ad">${esc(addr)}</div>` : ''}${contacts ? `<div class="ct">${esc(contacts)}</div>` : ''}</div><div class="bk"><small>SET</small><b>${esc(o.set || 'A')}</b></div></div><div class="rl"></div><div class="rl"></div>
<div class="ti">${o.mission ? `<div class="ey">${esc(o.mission)}</div>` : ''}<h1>${esc(mainTitle)}</h1>${o.batch ? `<div class="bt">${esc(o.batch)}</div>` : ''}${o.note ? `<div class="nt">${esc(o.note)}</div>` : ''}</div>
<div class="mt"><div><small>Date</small><b>${esc(o.date || '—')}</b></div><div><small>Duration</small><b>${esc(o.minutes || '—')} minutes</b></div><div><small>Questions</small><b>${model.total}</b></div><div><small>Maximum marks</small><b>${model.marks}</b></div></div>
<div class="cb"><div class="w"><small>Candidate's name</small></div><div><small>GCC / Roll no.</small></div><div><small>Batch</small>${o.batch ? `<span>${esc(o.batch)}</span>` : ''}</div><div><small>Candidate's signature</small></div><div><small>Invigilator's signature</small></div></div>
${instructions.length || scheme ? `<div class="ib">${instructions.length ? `<div class="in"><h3>Instructions to candidates</h3><ol>${instructions.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>` : ''}${scheme}</div>` : ''}
<div class="dn">Do not turn over until you are told to do so</div>
<div class="cols">${body}</div><div class="end">End of question paper</div>
${o.autoPrint ? '<script>window.onload=()=>(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>setTimeout(()=>window.print(),300))<' + '/script>' : ''}</body></html>`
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
