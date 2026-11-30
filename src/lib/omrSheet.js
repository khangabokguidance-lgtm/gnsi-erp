// omrSheet.js — the Mission Sainik OMR answer sheet, laid out like the printed Pre Mock Test (PMT) sheet:
//   title bar · student's name (26 letter boxes, A–Z bubbles) · roll number (4 digits) · test number (1–20) · Sainik section (A–E)
//   · ANSWER SHEET in subject boxes of 5 questions · signature boxes · scanner timing marks down both edges.
// Every size is in millimetres on one A4 page so it prints 1:1. Pure string output (no DOM), so it is easy to test.
// A sheet can be blank, or pre-printed for one student: roll number (from the GCC number), name and section written in the boxes and darkened.

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const A_Z = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const PER_COL = 25      // questions in one column of boxes (5 boxes of 5)
const PER_BOX = 5

// sections: [{ label, q }] in paper order → columns of up to 25 questions, numbered straight through.
export function omrColumns(sections) {
  const cols = []; let no = 1
  for (const s of sections || []) {
    const n = Math.max(0, Number(s.q) || 0)
    for (let off = 0; off < n; off += PER_COL) {
      const count = Math.min(PER_COL, n - off)
      cols.push({ label: off ? `${s.label} (contd.)` : s.label, from: no, count })
      no += count
    }
  }
  return cols
}

// ── Pre-printed identity ────────────────────────────────────────────────────────────────────────────────────────────────────
// Roll number = the digits of the GCC number, padded with zeros to 4 digits (809 → 0809). More than 4 digits: the last 4 are used (cut = true).
export function rollFromGcc(gcc, digits = 4) {
  const d = String(gcc ?? '').replace(/\D/g, '')
  if (!d) return { roll: '', ok: false, cut: false }
  return { roll: d.length > digits ? d.slice(-digits) : d.padStart(digits, '0'), ok: true, cut: d.length > digits }
}

// The name as it is written in the boxes: capital letters A–Z and single spaces, at most `max` boxes. A longer name is shortened the way
// people write it on a form: middle names to initials first (last middle name first), then the first name to its initial.
export function nameForBoxes(name, max = 26) {
  const clean = String(name ?? '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z ]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (clean.length <= max) return { text: clean, short: false }
  const w = clean.split(' ')
  for (let i = w.length - 2; i >= 1 && w.join(' ').length > max; i--) w[i] = w[i][0]
  if (w.join(' ').length > max && w.length > 1) w[0] = w[0][0]
  let text = w.join(' ')
  if (text.length > max) text = text.slice(0, max).trim()
  return { text, short: true }
}

// ── Code 39 barcode (roll number + test), so scanner software can tell whose sheet it is ──────────────────────────────────────
// Each character = 9 elements (bar, space, bar, space, …) narrow (n) or wide (w); characters are separated by one narrow space.
const C39 = { 0: 'nnnwwnwnn', 1: 'wnnwnnnnw', 2: 'nnwwnnnnw', 3: 'wnwwnnnnn', 4: 'nnnwwnnnw', 5: 'wnnwwnnnn', 6: 'nnwwwnnnn', 7: 'nnnwnnwnw', 8: 'wnnwnnwnn', 9: 'nnwwnnwnn',
  A: 'wnnnnwnnw', B: 'nnwnnwnnw', C: 'wnwnnwnnn', D: 'nnnnwwnnw', E: 'wnnnwwnnn', F: 'nnwnwwnnn', G: 'nnnnnwwnw', H: 'wnnnnwwnn', I: 'nnwnnwwnn', J: 'nnnnwwwnn',
  K: 'wnnnnnnww', L: 'nnwnnnnww', M: 'wnwnnnnwn', N: 'nnnnwnnww', O: 'wnnnwnnwn', P: 'nnwnwnnwn', Q: 'nnnnnnwww', R: 'wnnnnnwwn', S: 'nnwnnnwwn', T: 'nnnnwnwwn',
  U: 'wwnnnnnnw', V: 'nwwnnnnnw', W: 'wwwnnnnnn', X: 'nwnnwnnnw', Y: 'wwnnwnnnn', Z: 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '*': 'nwnnwnwnn' }
// The barcode as a string of modules: '1' = bar, '0' = space (narrow = 1 module, wide = 3).
export function code39Modules(text) {
  const t = '*' + String(text ?? '').toUpperCase().replace(/[^0-9A-Z\-. ]/g, '') + '*'
  return t.split('').map(ch => C39[ch].split('').map((e, i) => (i % 2 ? '0' : '1').repeat(e === 'w' ? 3 : 1)).join('')).join('0')
}
export function code39Svg(text, { height = '6mm', width = '36mm' } = {}) {
  const m = code39Modules(text); let x = 0, bars = ''
  while (x < m.length) { if (m[x] === '1') { let w = 1; while (m[x + w] === '1') w++; bars += `<rect x="${x}" y="0" width="${w}" height="10"/>`; x += w } else x++ }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${m.length} 10" preserveAspectRatio="none" style="width:${width};height:${height}" shape-rendering="crispEdges"><g fill="#000">${bars}</g></svg>`
}

// 46 black squares down each edge: the scanner's ruler (omrScan.js finds them). Real elements, not a gradient, so every PDF viewer draws them.
const TIMING = '<i></i>'.repeat(46)

const DEFAULTS = {
  headline: 'GUIDANCE PRE MOCK TEST SERIES OMR SHEET FOR SAINIK',
  title: '',                         // e.g. "PMT-01 · Mon, 30 Nov 2026" — printed small at the top, outside the scanned area
  institute: '',
  sections: [],                      // [{ label, q }]
  testLabel: 'PRE MOCK TEST NO.',
  testCount: 20,                     // bubbles 1 … testCount
  testNo: null,                      // the test this sheet is for
  prefill: true,                     // print the bubble of testNo already darkened
  groupLabel: 'SAINIK SECTION',
  groups: ['A', 'B', 'C', 'D', 'E'],
  accent: '#e6007e',
  setLabel: '',
  options: 4,
  autoPrint: true,
  bookletSets: false,                // a row of Set A / B / C / D bubbles for papers printed in several versions
  barcode: true,                     // Code 39 of roll number + test on every per-student sheet
  keyLabel: '',                      // 'MASTER KEY' — printed on an answer-key sheet
}

function sheetMarkup(o, student, key) {
  const { headline, title, institute, sections, testLabel, testCount, testNo, prefill, groupLabel, groups, setLabel, options, bookletSets, barcode, keyLabel } = o
  const cols = omrColumns(sections)
  const letters = A_Z.slice(0, Math.max(2, Math.min(6, options))).split('')
  // every bubble says what it is (data-k: n name · r roll · t test · s section · a answer), so a scanner can find it again
  const bub = (t, on = false, meta = '') => `<i class="b${on ? ' f' : ''}"${meta}>${t}</i>`
  const nm = student ? nameForBoxes(student.name).text : '', roll = student ? rollFromGcc(student.gcc).roll : ''
  const sec = student && student.section ? String(student.section).toUpperCase() : ''

  // name: 26 columns, each a box (holding its letter) above its A–Z bubbles
  const nameCols = Array.from({ length: 26 }, (_, i) => { const ch = nm[i] && nm[i] !== ' ' ? nm[i] : ''
    return `<div class="nc"><span class="bx">${ch}</span>${A_Z.split('').map(l => bub(l, !!ch && l === ch, ` data-k="n" data-c="${i}" data-v="${l}"`)).join('')}</div>` }).join('')
  // roll number: 4 digits
  const rollCols = Array.from({ length: 4 }, (_, i) => { const ch = roll[i] ?? ''
    return `<div class="nc"><span class="bx">${ch}</span>${'0123456789'.split('').map(d => bub(d, ch !== '' && d === ch, ` data-k="r" data-c="${i}" data-v="${d}"`)).join('')}</div>` }).join('')
  // test number 1 … testCount in two columns
  const half = Math.ceil(testCount / 2)
  const tcol = from => Array.from({ length: Math.max(0, Math.min(half, testCount - from + 1)) }, (_, i) => { const n = from + i; return `<div class="tr"><b>${n}</b>${bub('', prefill && Number(testNo) === n, ` data-k="t" data-v="${n}"`)}</div>` }).join('')
  const section = `<div class="gr">${groups.map(g => `<div class="gc"><b>${esc(g)}</b>${bub('', sec === String(g).toUpperCase(), ` data-k="s" data-v="${esc(g)}"`)}</div>`).join('')}</div>`
  // answers: one column per 25 questions, boxes of 5
  const colHtml = c => {
    const boxes = []
    for (let off = 0; off < c.count; off += PER_BOX) {
      const rows = Array.from({ length: Math.min(PER_BOX, c.count - off) }, (_, i) => { const n = c.from + off + i; return `<div class="q"><b>${n}</b>${letters.map(l => bub(l, !!key && !!key[n - 1] && key[n - 1] !== '*' && key[n - 1].includes(l), ` data-k="a" data-q="${n}" data-v="${l}"`)).join('')}</div>` }).join('')
      boxes.push(`<div class="qb">${rows}</div>`)
    }
    return `<div class="ac"><div class="sj">${esc(c.label)}</div>${boxes.join('')}</div>`
  }
  const total = cols.reduce((n, c) => n + c.count, 0)
  const who = student ? [esc(student.name), student.gcc ? 'GCC ' + esc(student.gcc) : '', student.room ? esc(student.room) + (student.seat ? ' · Seat ' + esc(student.seat) : '') : ''].filter(Boolean).join(' · ') : ''
  const bc = barcode && student && rollFromGcc(student.gcc).ok ? `<div class="bc">${code39Svg(rollFromGcc(student.gcc).roll + '-' + String(testNo ?? '').padStart(2, '0'))}<span>${rollFromGcc(student.gcc).roll}-${String(testNo ?? '').padStart(2, '0')}</span></div>` : ''
  const setRow = bookletSets ? `<div class="bk"><span>BOOKLET SET</span>${['A', 'B', 'C', 'D'].map(x => `<em>${x}</em>${bub('')}`).join('')}</div>` : ''
  return `<div class="sheet">
<div class="tm l">${TIMING}</div><div class="tm r">${TIMING}</div>
<div class="hl"><h1>${esc(headline)}</h1><small>${[esc(title), setLabel && 'Set ' + esc(setLabel), esc(institute)].filter(Boolean).join('  ·  ')}</small></div>
<div class="top">
 <div class="panel cap-in"><div class="cap">Student's Name (In Block Letters Only)</div><div class="names">${nameCols}</div></div>
 <div style="display:flex;flex-direction:column;gap:3mm">
  <div class="panel cap-in"><div class="cap">Roll Number</div><div class="roll">${rollCols}</div></div>
  <div class="panel cap-in"><div class="cap">${esc(testLabel)}</div><div class="tests"><div>${tcol(1)}</div><div>${tcol(half + 1)}</div></div></div>
  <div class="panel cap-in" style="padding-bottom:1.2mm"><div class="cap">${esc(groupLabel)}</div>${section}</div>
 </div>
</div>
<div class="bar${keyLabel ? ' key' : ''}">ANSWER SHEET${keyLabel ? ' · ' + esc(keyLabel) : ''}</div>
<div class="ans">${cols.map(colHtml).join('')}</div>
<div class="sg"><div><div class="bxs"></div><span>SIGNATURE OF CANDIDATE</span></div><div class="mid">${bc}${setRow}</div><div><div class="bxs"></div><span>SIGNATURE OF INVIGILATOR</span></div></div>
<div class="ft">${who ? `<b>${who}</b><br>` : ''}Invigilators are advised not to replace the OMR sheet without prior information of the Exam Controller.<br>Use a blue / black ball-point pen and darken the circle fully. This OMR sheet must not be folded. Do not make any scratch mark on it. · ${total} questions</div>
</div>`
}

function documentShell(o, nCols, body) {
  const { headline, title, accent, autoPrint } = o
  return `<!doctype html><html><head><meta charset="utf-8"><title>OMR – ${esc(title || headline)}</title><style>
@page{size:A4;margin:0}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{margin:0;background:#fff}
body{font-family:Arial,Helvetica,sans-serif;color:#111}
.sheet{position:relative;width:210mm;height:297mm;padding:5mm 10mm 0;overflow:hidden;page-break-after:always;break-after:page;--a:${accent};--p:3.42mm}
.sheet:last-child{page-break-after:auto;break-after:auto}
.tm{position:absolute;top:6mm;width:3.2mm;display:flex;flex-direction:column;gap:3.1mm}.tm i{display:block;width:3.2mm;height:3.1mm;background:#000;flex:none}
.tm.l{left:3.2mm}.tm.r{right:3.2mm}
.hl{height:11.5mm;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.6mm}
.hl h1{margin:0;font:800 14.5pt Arial,sans-serif;color:var(--a);letter-spacing:.3mm;text-align:center}
.hl small{font:600 6.4pt Arial;color:#555;letter-spacing:.2mm}
.bc{text-align:center;font:5.4pt Arial;color:#333;line-height:1}.bc span{display:block;margin-top:.4mm;letter-spacing:.3mm}
.bk{display:flex;align-items:center;gap:1mm;font:700 5.8pt Arial;color:#222}.bk span{margin-right:1mm;color:var(--a)}.bk em{font-style:normal;font-size:6.4pt}.bk .b{margin:0 1mm 0 .4mm}
.top{display:grid;grid-template-columns:1fr 50mm;gap:3mm;margin-top:1mm}
.panel{border:.35mm solid var(--a);position:relative;padding:2.6mm 1.6mm 1.6mm}
.panel>.cap{position:absolute;top:0;left:0;right:0;height:5mm;background:#fde5f1;border-bottom:.3mm solid var(--a);color:#222;font:700 7.4pt Arial;text-align:center;line-height:5mm;white-space:nowrap}
.panel.cap-in{padding-top:6.4mm}
.names{display:grid;grid-template-columns:repeat(26,1fr);gap:0;margin-top:0}
.nc{display:flex;flex-direction:column;align-items:center}
.bx{display:flex;align-items:center;justify-content:center;width:4.1mm;height:4.6mm;border:.3mm solid var(--a);margin-bottom:1.4mm;font:700 8.5pt Arial;color:#111}
.b{display:inline-flex;align-items:center;justify-content:center;width:3.1mm;height:3.1mm;margin:calc((var(--p) - 3.1mm)/2) 0;border:.28mm solid var(--a);border-radius:50%;font:normal 4.6pt/1 Arial;color:var(--a);font-style:normal;flex:none}
.b.f{background:#111;border-color:#111;color:#111}
.roll{display:grid;grid-template-columns:repeat(4,1fr);margin-top:0}
.tests{display:grid;grid-template-columns:1fr 1fr;gap:0 2mm;margin-top:.4mm}
.tr{display:flex;align-items:center;gap:1.6mm;font:7pt Arial;color:#222;height:var(--p)}.tr b{width:4.2mm;text-align:right;font-weight:400}
.tr .b{margin:0}
.gr{display:flex;justify-content:space-between;padding:1mm 1.5mm 0}
.gc{display:flex;flex-direction:column;align-items:center;font:7pt Arial;color:#222;gap:.6mm}.gc b{font-weight:400}
.gc .b{margin:0}
.bar{margin-top:2.4mm;border:.35mm solid var(--a);background:#fde5f1;text-align:center;font:700 10pt Arial;color:var(--a);letter-spacing:.4mm;height:6.4mm;line-height:6.4mm;width:40%;margin-left:auto;margin-right:auto}
.bar.key{width:72%;background:#111;border-color:#111;color:#fff;font-size:9pt}
.ans{display:grid;grid-template-columns:repeat(${nCols},1fr);gap:2.4mm;margin-top:2.2mm}
.ac{min-width:0}
.sj{height:5mm;border:.3mm solid var(--a);text-align:center;font:600 6.8pt/4.4mm Arial;color:#222;margin-bottom:1.3mm;white-space:nowrap;overflow:hidden}
.qb{border:.35mm solid var(--a);padding:.6mm 1.2mm;margin-bottom:1.3mm}
.q{display:flex;align-items:center;gap:1mm;height:3.7mm}.q b{width:5.2mm;text-align:right;font:6.6pt Arial;font-weight:400;color:#222;margin-right:.8mm}
.q .b{margin:0 .35mm}
.sg{display:flex;justify-content:space-between;margin:3.5mm 8mm 0}
.sg>div{width:62mm;text-align:center}.sg>div.mid{flex:1;width:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2mm;padding:0 3mm}.sg .bxs{height:12.5mm;border:.35mm solid #111;margin-bottom:1.2mm}.sg>div>span{font:6.8pt Arial;color:var(--a);letter-spacing:.2mm}
.ft{position:absolute;left:10mm;right:10mm;bottom:3mm;border-top:.35mm solid var(--a);padding-top:1.2mm;text-align:center;font:6.4pt Arial;color:var(--a);line-height:1.35}.ft b{color:#111;font-size:7.4pt}
@media screen{body{background:#e8e8e8}.sheet{margin:10px auto;box-shadow:0 2px 14px #0003;background:#fff}}
</style></head><body>${body}${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>' : ''}</body></html>`
}

// One page per student (name, roll number and section already written and darkened), or ONE blank page when `students` is empty.
// students: [{ name, gcc, section? }]
export function omrSheetsHtml(opts = {}, students = []) {
  const o = { ...DEFAULTS, ...opts }
  const list = students && students.length ? students : [null]
  const key = Array.isArray(o.key) ? o.key.map(x => String(x || '').toUpperCase()) : null       // an answer-key sheet: the correct bubbles are darkened
  return documentShell(o, Math.max(1, omrColumns(o.sections).length), list.map(st => sheetMarkup(o, st, key)).join(''))
}

export function omrSheetHtml(opts = {}) { return omrSheetsHtml(opts, []) }
