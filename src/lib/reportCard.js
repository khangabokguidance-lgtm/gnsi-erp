// reportCard.js — the parents' report card: every PMT of one student on one A4 page, with space for signatures (pure, unit-tested).
import { studentSheet } from './missionSainikStudentResults.js'

const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const r1 = n => Math.round(n * 10) / 10
const day = iso => { const d = new Date(`${iso}T00:00:00`); return iso && !isNaN(d) ? d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—' }

// The Pre Mock series found in the saved results, the one tested most recently first.
export function preSeries(rows) {
  const last = new Map()
  for (const r of rows || []) if (!/mega/i.test(r.series || '')) { const d = String(r.test_date || ''); if (!last.has(r.series) || d > last.get(r.series)) last.set(r.series, d) }
  return [...last.entries()].sort((a, b) => b[1].localeCompare(a[1]) || String(b[0]).localeCompare(String(a[0]))).map(([s]) => s)
}

export const GRADES = [['A+', 90, 'Outstanding'], ['A', 80, 'Excellent'], ['B+', 70, 'Very good'], ['B', 60, 'Good'], ['C', 50, 'Fair'], ['D', 40, 'Needs work'], ['E', 0, 'Needs much work']]
export const gradeOf = pct => (pct == null ? '—' : GRADES.find(g => pct >= g[1])[0])

// Position in the batch by average percentage over the series (equal averages share a place).
function batchPositions(rows) {
  const by = new Map()
  for (const r of rows) {
    if (!Number(r.max_total)) continue
    const id = String(r.gcc_no || '').replace(/\D/g, '').replace(/^0+/, '') || String(r.student_name || '').toLowerCase().replace(/[^a-z]/g, '')
    const e = by.get(`${r.batch}|${id}`) || { batch: r.batch, id, sum: 0, n: 0 }
    e.sum += (Number(r.total) / Number(r.max_total)) * 100; e.n++; by.set(`${r.batch}|${id}`, e)
  }
  const list = [...by.values()].map(e => ({ ...e, avg: r1(e.sum / e.n) }))
  return student => {
    const gcc = String(student.gcc || '').replace(/\D/g, '').replace(/^0+/, ''), name = String(student.name || '').toLowerCase().replace(/[^a-z]/g, '')
    const me = list.find(e => e.id === gcc && gcc) || list.find(e => e.id === name)
    if (!me) return null
    const peers = list.filter(e => e.batch === me.batch)
    return { rank: peers.filter(e => e.avg > me.avg).length + 1, of: peers.length }
  }
}

// The printed remark: only what the marks show.
export function remarkFor(summary) {
  if (summary.avg == null) return 'No test has been attempted yet. Regular attendance in the tests is necessary.'
  const word = GRADES.find(g => summary.avg >= g[1])[2].toLowerCase()
  const out = [`Overall performance: ${word}.`]
  if (summary.weakest && summary.subjects.length > 1) out.push(`Strongest subject: ${summary.strongest.label}. More practice is needed in ${summary.weakest.label}.`)
  if (summary.trend != null && Math.abs(summary.trend) >= 3) out.push(summary.trend > 0 ? 'Marks are improving.' : 'Marks have fallen in the later tests.')
  if (summary.absent) out.push(`Absent in ${summary.absent} test${summary.absent === 1 ? '' : 's'}.`)
  return out.join(' ')
}

// One card per student who has at least one test to report (appeared, or absent from a test their batch sat).
export function reportCards(rows, students, series) {
  const mine = (rows || []).filter(r => r.series === series)
  const position = batchPositions(mine)
  return (students || []).map(student => ({ student, position: position(student), ...studentSheet(mine, student) })).filter(c => c.tests.length)
    .sort((a, b) => String(a.student.batch || '').localeCompare(String(b.student.batch || '')) || String(a.student.name || '').localeCompare(String(b.student.name || '')))
}

// A small line chart of the percentage in each test attempted.
function chart(tests) {
  const pts = tests.filter(t => !t.absent)
  if (pts.length < 2) return '<p class="none">A progress graph appears after two tests.</p>'
  const W = 320, H = 108, L = 22, B = 14, T = 10
  const x = i => L + (i * (W - L - 8)) / (pts.length - 1), y = p => T + (1 - Math.max(0, Math.min(100, p)) / 100) * (H - T - B)
  const every = Math.ceil(pts.length / 10)
  return `<svg viewBox="0 0 ${W} ${H}" width="100%">${[0, 50, 100].map(v => `<line x1="${L}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}" stroke="#dbe2ec"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${v}</text>`).join('')}
<polyline fill="none" stroke="#0f2d5e" stroke-width="1.8" points="${pts.map((t, i) => `${x(i)},${y(t.pct)}`).join(' ')}"/>
${pts.map((t, i) => `<circle cx="${x(i)}" cy="${y(t.pct)}" r="2.4" fill="#b8923a"/>${i % every === 0 ? `<text x="${x(i)}" y="${H - 3}" text-anchor="middle">${t.no}</text>` : ''}`).join('')}</svg>`
}

function cardHtml(c, { institute, programme, logo, credit, issued }) {
  const { student: st, tests, summary: s, position } = c
  const labels = []; for (const t of tests) for (const x of t.subjects) if (!labels.includes(x.label)) labels.push(x.label)
  const maxOf = l => { const set = new Set(tests.flatMap(t => t.subjects.filter(x => x.label === l && x.max).map(x => x.max))); return set.size === 1 ? [...set][0] : null }
  const fixed = Object.fromEntries(labels.map(l => [l, maxOf(l)]))
  const body = tests.map(t => `<tr><td class="l"><b>${esc(t.name)}</b></td><td>${day(t.date)}</td>${t.absent
    ? `<td class="ab" colspan="${labels.length + 4}">ABSENT</td>`
    : `${labels.map(l => { const x = t.subjects.find(y => y.label === l); return `<td>${x ? `${x.got}${!fixed[l] && x.max ? '/' + x.max : ''}` : '—'}</td>` }).join('')}<td><b>${t.total}</b><em>/${t.max}</em></td><td>${t.pct}</td><td><b>${gradeOf(t.pct)}</b></td><td>${t.rank}<em>/${t.of}</em></td>`}</tr>`).join('')
  const contact = [institute.address, institute.phone && 'Phone: ' + institute.phone, institute.email && 'Email: ' + institute.email].filter(Boolean).join('  •  ')
  const box = (k, v, small = '') => `<div><small>${k}</small><b>${v}</b><i>${small}</i></div>`
  const subjects = [...s.subjects].sort((a, b) => labels.indexOf(a.label) - labels.indexOf(b.label))
  return `<section class="card${tests.length > 12 ? ' tight' : ''}"><div class="inner">
<header><div class="crest"><img src="${esc(logo)}" alt=""></div><div class="mid"><h1>${esc(institute.name || 'Guidance Navodaya & Sainik Institute')}</h1>${institute.tagline ? `<p class="tag">${esc(institute.tagline)}</p>` : ''}${contact ? `<p>${esc(contact)}</p>` : ''}</div><div class="crest ghost"></div></header>
<div class="ribbon"><h2>Progress Report Card</h2><span>${esc(programme)} • Pre Mock Test (PMT) series</span></div>
<div class="id"><table>
<tr><th>Student’s name</th><td colspan="3" class="name">${esc(st.name)}</td></tr>
<tr><th>GCC No.</th><td>${esc(st.gcc || '—')}</td><th>Batch</th><td>${esc(st.batch || '—')}</td></tr>
<tr><th>Date of issue</th><td>${esc(issued)}</td><th>Tests appeared</th><td>${s.sat} of ${tests.length}</td></tr>
</table><div class="photo">${st.photo ? `<img src="${esc(st.photo)}" alt="">` : '<span>Affix<br>photograph</span>'}</div></div>
<h3>Test-wise marks</h3>
<table class="marks"><thead><tr><th class="l">Test</th><th>Date</th>${labels.map(l => `<th>${esc(l)}${fixed[l] ? `<i>Max ${fixed[l]}</i>` : ''}</th>`).join('')}<th>Total</th><th>%</th><th>Grade</th><th>Rank</th></tr></thead><tbody>${body}</tbody></table>
<div class="sum">${box('Average', s.avg == null ? '—' : r1(s.avg) + '%')}${box('Overall grade', gradeOf(s.avg))}${box('Position in batch', position ? position.rank : '—', position ? `out of ${position.of}` : '')}${box('Best test', s.best ? s.best.pct + '%' : '—', s.best ? esc(s.best.name) : '')}</div>
<div class="two">
<div><h3>Subject-wise performance</h3>${subjects.length ? `<table class="sub"><thead><tr><th class="l">Subject</th><th>Marks</th><th>%</th><th>Grade</th></tr></thead><tbody>${subjects.map(x => `<tr><td class="l">${esc(x.label)}</td><td>${x.got}<em>/${x.max}</em></td><td>${x.pct}</td><td><b>${gradeOf(x.pct)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="none">No subject marks.</p>'}</div>
<div><h3>Progress (% in each PMT)</h3>${chart(tests)}</div>
</div>
<p class="scale"><b>Grade scale:</b> ${GRADES.map((g, i) => `${g[0]} ${i === 0 ? '90 and above' : g[1] ? `${g[1]}–${GRADES[i - 1][1] - 1}` : 'below 40'}`).join('  •  ')}</p>
<div class="end">
<div class="rem"><h3>Remarks</h3><p class="auto">${esc(remarkFor(s))}</p><p></p></div>
<div class="rem"><h3>Parent’s / Guardian’s comments</h3><p></p><p></p></div>
<p class="seen">I have seen the above results of my ward.<span>Date: ______________</span></p>
<div class="sig"><span>Signature of Parent / Guardian</span><span>Class Teacher</span><span>Principal / Director<br><em>(with seal)</em></span></div>
</div></div>
<footer>${esc(credit)}</footer></section>`
}

// A whole print document: one A4 page for each card.
export function reportCardsHtml(cards, { institute = {}, programme = '', logo = '', credit = '', fonts = '', printNow = 'window.print()', issued = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>PMT report cards — ${esc(programme)}</title>${fonts}<style>
@page{size:A4;margin:8mm}
*{box-sizing:border-box}
body{margin:0;font-family:'Inter','Noto Sans Meetei Mayek',Arial,sans-serif;color:#101828;font-size:10.5px;background:#e9edf3;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-variant-numeric:tabular-nums}
.bar{position:sticky;top:0;background:#0f2d5e;color:#fff;padding:10px;text-align:center;z-index:2}
.bar button{padding:8px 20px;border:0;border-radius:8px;font-weight:800;color:#0f2d5e;background:#fff;cursor:pointer;margin-right:10px}
.card{width:194mm;height:279mm;margin:10px auto;background:#fff;display:flex;flex-direction:column;overflow:hidden;break-after:page;page-break-after:always}
.card:last-child{break-after:auto;page-break-after:auto}
.inner{flex:1;min-height:0;border:2px solid #0f2d5e;outline:1px solid #b8923a;outline-offset:-5px;padding:5mm 6mm 4mm;display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:10px}
.crest{width:17mm;height:21mm;border-radius:6px;background:#0f2d5e;border:1px solid #b8923a;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.crest img{width:13mm;max-height:18mm;object-fit:contain}
.crest.ghost{visibility:hidden}
.mid{flex:1;text-align:center}
h1{margin:0;font-family:'Fraunces',Georgia,serif;font-size:21px;color:#0f2d5e;letter-spacing:.3px}
header p{margin:2px 0 0;font-size:9.5px;color:#475467}
header p.tag{color:#92711f;font-style:italic;font-weight:600}
.ribbon{margin:3mm 0;border-top:2px solid #0f2d5e;border-bottom:2px solid #0f2d5e;text-align:center;padding:4px 0}
.ribbon h2{margin:0;font-family:'Fraunces',Georgia,serif;font-size:14px;letter-spacing:4px;text-transform:uppercase;color:#0f2d5e}
.ribbon span{font-size:9.5px;color:#92711f;font-weight:700;letter-spacing:.6px}
table{width:100%;border-collapse:collapse}
th,td{border:1px solid #bcc6d6;padding:3.5px 4px;text-align:center}
em{font-style:normal;color:#667085;font-size:.9em}
.l{text-align:left;white-space:nowrap}
.id{display:flex;gap:3mm}
.id table{flex:1}
.id th{background:#f2f4f8;text-align:left;font-size:9px;text-transform:uppercase;letter-spacing:.5px;color:#475467;width:25mm;font-weight:700}
.id td{text-align:left;font-weight:700;font-size:11px}
.id .name{font-size:14px;color:#0f2d5e;text-transform:uppercase;letter-spacing:.5px}
.photo{width:22mm;height:27mm;border:1px solid #bcc6d6;display:flex;align-items:center;justify-content:center;text-align:center;color:#98a2b3;font-size:8.5px;overflow:hidden;flex:0 0 auto}
.photo img{width:100%;height:100%;object-fit:cover}
h3{margin:2.6mm 0 1.2mm;font-size:9.5px;text-transform:uppercase;letter-spacing:1.4px;color:#0f2d5e;border-left:3px solid #b8923a;padding-left:6px}
.marks{font-size:10px}
.marks th,.sub th{background:#0f2d5e;color:#fff;border-color:#0f2d5e;font-size:8.8px;text-transform:uppercase;letter-spacing:.3px}
.marks th i{display:block;font-style:normal;font-weight:400;font-size:8px;opacity:.75;text-transform:none}
tbody tr:nth-child(even){background:#f6f8fb}
.ab{color:#b42318;font-weight:800;letter-spacing:4px}
.tight .marks td{padding:.5px 3px;font-size:9.2px;line-height:1.25}
.sum{display:grid;grid-template-columns:repeat(4,1fr);border:1.5px solid #0f2d5e;margin-top:2.5mm}
.sum div{text-align:center;padding:3px 2px;border-left:1px solid #bcc6d6}
.sum div:first-child{border-left:0}
.sum small{display:block;font-size:8px;text-transform:uppercase;letter-spacing:.8px;color:#475467;font-weight:700}
.sum b{font-family:'Fraunces',Georgia,serif;font-size:17px;color:#0f2d5e}
.sum i{display:block;font-style:normal;font-size:8px;color:#667085;min-height:10px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:5mm}
.sub{font-size:9.5px}
.sub td{padding:2px 4px}
svg text{font-size:7.5px;fill:#667085}
.none{color:#98a2b3;font-size:9.5px}
.scale{margin:2mm 0 0;font-size:8px;color:#667085;text-align:center}
.end{margin-top:auto}
.rem p{margin:0;min-height:6mm;border-bottom:1px dotted #98a2b3;line-height:6mm}
.rem p.auto{font-size:10px;line-height:1.45;padding-bottom:2px}
.seen{display:flex;justify-content:space-between;margin:2.5mm 0 0;font-size:10.5px}
.sig{display:flex;gap:10mm;margin-top:9mm;align-items:flex-start}
.sig span{flex:1;border-top:1.2px solid #101828;text-align:center;padding-top:3px;font-size:9px;text-transform:uppercase;letter-spacing:.6px;font-weight:700}
.sig em{text-transform:none;font-weight:400}
footer{margin-top:1.5mm;text-align:center;font-size:7.5px;color:#98a2b3}
@media print{body{background:#fff}.bar{display:none}.card{margin:0 auto}}
</style></head><body>
<div class="bar"><button onclick="${printNow}">Print / Save as PDF</button>${cards.length} report card${cards.length === 1 ? '' : 's'} · one A4 page each</div>
${cards.map(c => cardHtml(c, { institute, programme, logo, credit, issued })).join('\n')}
</body></html>`
}
