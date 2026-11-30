// omrSheet.js — the Mission Sainik OMR answer sheet, laid out like the printed Pre Mock Test (PMT) sheet:
//   title bar · student's name (26 letter boxes, A–Z bubbles) · roll number (4 digits) · test number (1–20) · Sainik section (A–E)
//   · ANSWER SHEET in subject boxes of 5 questions · signature boxes · scanner timing marks down both edges.
// Every size is in millimetres on one A4 page so it prints 1:1. Pure string output (no DOM), so it is easy to test.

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

export function omrSheetHtml({
  headline = 'GUIDANCE PRE MOCK TEST SERIES OMR SHEET FOR SAINIK',
  title = '',                         // e.g. "PMT-01 · Mon 30 Nov 2026" — printed small at the top, outside the scanned area
  institute = '',
  sections = [],                      // [{ label, q }]
  testLabel = 'PRE MOCK TEST NO.',
  testCount = 20,                     // bubbles 1 … testCount
  testNo = null,                      // the test this sheet is for
  prefill = true,                     // print the bubble of testNo already darkened
  groupLabel = 'SAINIK SECTION',
  groups = ['A', 'B', 'C', 'D', 'E'],
  accent = '#e6007e',
  setLabel = '',
  options = 4,
  autoPrint = true,
} = {}) {
  const cols = omrColumns(sections), nCols = Math.max(1, cols.length)
  const letters = A_Z.slice(0, Math.max(2, Math.min(6, options))).split('')
  const bub = (t, on = false) => `<i class="b${on ? ' f' : ''}">${t}</i>`

  // ── student's name: 26 columns, each a write-in box above its A–Z bubbles
  const nameCols = Array.from({ length: 26 }, () => `<div class="nc"><span class="bx"></span>${A_Z.split('').map(l => bub(l)).join('')}</div>`).join('')
  // ── roll number: 4 digits
  const rollCols = Array.from({ length: 4 }, () => `<div class="nc"><span class="bx"></span>${'0123456789'.split('').map(d => bub(d)).join('')}</div>`).join('')
  // ── test number 1 … testCount in two columns
  const half = Math.ceil(testCount / 2)
  const tcol = from => Array.from({ length: Math.max(0, Math.min(half, testCount - from + 1)) }, (_, i) => { const n = from + i; return `<div class="tr"><b>${n}</b>${bub('', prefill && Number(testNo) === n)}</div>` }).join('')
  const section = `<div class="gr">${groups.map(g => `<div class="gc"><b>${esc(g)}</b>${bub('')}</div>`).join('')}</div>`

  // ── answers: one column per 25 questions, boxes of 5
  const colHtml = c => {
    const boxes = []
    for (let off = 0; off < c.count; off += PER_BOX) {
      const rows = Array.from({ length: Math.min(PER_BOX, c.count - off) }, (_, i) => { const n = c.from + off + i; return `<div class="q"><b>${n}</b>${letters.map(l => bub(l)).join('')}</div>` }).join('')
      boxes.push(`<div class="qb">${rows}</div>`)
    }
    return `<div class="ac"><div class="sj">${esc(c.label)}</div>${boxes.join('')}</div>`
  }
  const total = cols.reduce((n, c) => n + c.count, 0)

  return `<!doctype html><html><head><meta charset="utf-8"><title>OMR – ${esc(title || headline)}</title><style>
@page{size:A4;margin:0}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{margin:0;background:#fff}
body{font-family:Arial,Helvetica,sans-serif;color:#111}
.sheet{position:relative;width:210mm;height:297mm;padding:5mm 10mm 0;overflow:hidden;--a:${accent};--p:3.42mm}
.tm{position:absolute;top:6mm;width:3.2mm;height:285mm;background:repeating-linear-gradient(#000 0 3.1mm,#fff 3.1mm 6.2mm)}
.tm.l{left:3.2mm}.tm.r{right:3.2mm}
.hl{height:11.5mm;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.6mm}
.hl h1{margin:0;font:800 14.5pt Arial,sans-serif;color:var(--a);letter-spacing:.3mm;text-align:center}
.hl small{font:600 6.4pt Arial;color:#555;letter-spacing:.2mm}
.top{display:grid;grid-template-columns:1fr 50mm;gap:3mm;margin-top:1mm}
.panel{border:.35mm solid var(--a);position:relative;padding:2.6mm 1.6mm 1.6mm}
.panel>.cap{position:absolute;top:0;left:0;right:0;height:5mm;background:#fde5f1;border-bottom:.3mm solid var(--a);color:#222;font:700 7.4pt Arial;text-align:center;line-height:5mm;white-space:nowrap}
.panel.cap-in{padding-top:6.4mm}
.names{display:grid;grid-template-columns:repeat(26,1fr);gap:0;margin-top:0}
.nc{display:flex;flex-direction:column;align-items:center}
.bx{display:block;width:4.1mm;height:4.6mm;border:.3mm solid var(--a);margin-bottom:1.4mm}
.b{display:inline-flex;align-items:center;justify-content:center;width:3.1mm;height:3.1mm;margin:calc((var(--p) - 3.1mm)/2) 0;border:.28mm solid var(--a);border-radius:50%;font:normal 4.6pt/1 Arial;color:var(--a);font-style:normal;flex:none}
.b.f{background:#111;border-color:#111;color:#111}
.roll{display:grid;grid-template-columns:repeat(4,1fr);margin-top:0}
.tests{display:grid;grid-template-columns:1fr 1fr;gap:0 2mm;margin-top:.4mm}
.tr{display:flex;align-items:center;gap:1.6mm;font:7pt Arial;color:#222;height:var(--p)}.tr b{width:4.2mm;text-align:right;font-weight:400}
.tr .b{margin:0}
.gr{display:flex;justify-content:space-between;padding:1mm 1.5mm 0}
.gc{display:flex;flex-direction:column;align-items:center;font:7pt Arial;color:#222;gap:.6mm}.gc b{font-weight:400}
.gc .b{margin:0}
.gap{height:1.2mm}
.bar{margin-top:2.4mm;border:.35mm solid var(--a);background:#fde5f1;text-align:center;font:700 10pt Arial;color:var(--a);letter-spacing:.4mm;height:6.4mm;line-height:6.4mm;width:40%;margin-left:auto;margin-right:auto}
.ans{display:grid;grid-template-columns:repeat(${nCols},1fr);gap:2.4mm;margin-top:2.2mm}
.ac{min-width:0}
.sj{height:5mm;border:.3mm solid var(--a);text-align:center;font:600 6.8pt/4.4mm Arial;color:#222;margin-bottom:1.3mm;white-space:nowrap;overflow:hidden}
.qb{border:.35mm solid var(--a);padding:.6mm 1.2mm;margin-bottom:1.3mm}
.q{display:flex;align-items:center;gap:1mm;height:3.7mm}.q b{width:5.2mm;text-align:right;font:6.6pt Arial;font-weight:400;color:#222;margin-right:.8mm}
.q .b{margin:0 .35mm}
.sg{display:flex;justify-content:space-between;margin:3.5mm 8mm 0}
.sg div{width:62mm;text-align:center}.sg .bxs{height:12.5mm;border:.35mm solid #111;margin-bottom:1.2mm}.sg span{font:6.8pt Arial;color:var(--a);letter-spacing:.2mm}
.ft{position:absolute;left:10mm;right:10mm;bottom:3mm;border-top:.35mm solid var(--a);padding-top:1.2mm;text-align:center;font:6.4pt Arial;color:var(--a);line-height:1.35}
@media screen{body{background:#e8e8e8}.sheet{margin:10px auto;box-shadow:0 2px 14px #0003;background:#fff}}
</style></head><body><div class="sheet">
<div class="tm l"></div><div class="tm r"></div>
<div class="hl"><h1>${esc(headline)}</h1><small>${[esc(title), setLabel && 'Set ' + esc(setLabel), esc(institute)].filter(Boolean).join('  ·  ')}</small></div>
<div class="top">
 <div class="panel cap-in"><div class="cap">Student's Name (In Block Letters Only)</div><div class="names">${nameCols}</div></div>
 <div style="display:flex;flex-direction:column;gap:3mm">
  <div class="panel cap-in"><div class="cap">Roll Number</div><div class="roll">${rollCols}</div></div>
  <div class="panel cap-in"><div class="cap">${esc(testLabel)}</div><div class="tests"><div>${tcol(1)}</div><div>${tcol(half + 1)}</div></div></div>
  <div class="panel cap-in" style="padding-bottom:1.2mm"><div class="cap">${esc(groupLabel)}</div>${section}</div>
 </div>
</div>
<div class="bar">ANSWER SHEET</div>
<div class="ans">${cols.map(colHtml).join('')}</div>
<div class="sg"><div><div class="bxs"></div><span>SIGNATURE OF CANDIDATE</span></div><div><div class="bxs"></div><span>SIGNATURE OF INVIGILATOR</span></div></div>
<div class="ft">Invigilators are advised not to replace the OMR sheet without prior information of the Exam Controller.<br>Use a blue / black ball-point pen and darken the circle fully. This OMR sheet must not be folded. Do not make any scratch mark on it. · ${total} questions</div>
</div>${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>' : ''}</body></html>`
}
