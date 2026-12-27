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

// One card per student who has at least one test to report (appeared, or absent from a test their batch sat).
export function reportCards(rows, students, series) {
  const mine = (rows || []).filter(r => r.series === series)
  return (students || []).map(student => ({ student, ...studentSheet(mine, student) })).filter(c => c.tests.length)
    .sort((a, b) => String(a.student.batch || '').localeCompare(String(b.student.batch || '')) || String(a.student.name || '').localeCompare(String(b.student.name || '')))
}

function cardHtml(c, { institute, programme, logo, credit }) {
  const { student: st, tests, summary: s } = c
  const labels = []; for (const t of tests) for (const x of t.subjects) if (!labels.includes(x.label)) labels.push(x.label)
  const maxOf = l => { const set = new Set(tests.flatMap(t => t.subjects.filter(x => x.label === l && x.max).map(x => x.max))); return set.size === 1 ? [...set][0] : null }
  const fixed = Object.fromEntries(labels.map(l => [l, maxOf(l)]))
  const body = tests.map(t => `<tr><td class="l">${esc(t.name)}</td><td>${day(t.date)}</td>${t.absent
    ? `<td class="ab" colspan="${labels.length + 3}">ABSENT</td>`
    : `${labels.map(l => { const x = t.subjects.find(y => y.label === l); return `<td>${x ? `${x.got}${!fixed[l] && x.max ? '/' + x.max : ''}` : '—'}</td>` }).join('')}<td><b>${t.total}</b>/${t.max}</td><td><b>${t.pct}</b></td><td>${t.rank}/${t.of}</td>`}</tr>`).join('')
  const contact = [institute.address, institute.phone && 'Phone: ' + institute.phone].filter(Boolean).join('  ·  ')
  const kpi = (k, v) => `<div><small>${k}</small><b>${v}</b></div>`
  return `<section class="card${tests.length > 14 ? ' tight' : ''}">
<header><img src="${esc(logo)}" alt=""><div><h1>${esc(institute.name || 'Guidance Navodaya & Sainik Institute')}</h1>${contact ? `<p>${esc(contact)}</p>` : ''}</div></header>
<h2>${esc(programme)} · PMT Report Card</h2>
<div class="who"><span>Name: <b>${esc(st.name)}</b></span><span>GCC No.: <b>${esc(st.gcc || '—')}</b></span><span>Batch: <b>${esc(st.batch || '—')}</b></span></div>
<div class="kpis">${kpi('Tests appeared', s.sat)}${kpi('Tests absent', s.absent)}${kpi('Average', s.avg == null ? '—' : r1(s.avg) + '%')}${kpi('Best', s.best ? s.best.pct + '%' : '—')}</div>
<table><thead><tr><th class="l">Test</th><th>Date</th>${labels.map(l => `<th>${esc(l)}${fixed[l] ? `<i>(${fixed[l]})</i>` : ''}</th>`).join('')}<th>Total</th><th>%</th><th>Rank</th></tr></thead><tbody>${body}</tbody></table>
${s.subjects.length ? `<h3>Subject-wise (all tests together)</h3><div class="subs">${s.subjects.map(x => `<div><span>${esc(x.label)}</span><i><u style="width:${Math.min(100, x.pct)}%"></u></i><b>${x.pct}%</b></div>`).join('')}</div>` : ''}
<div class="end">
<div class="rem"><h3>Teacher’s remarks</h3><p></p><p></p></div>
<div class="rem"><h3>Parent’s / Guardian’s comments</h3><p></p><p></p></div>
<div class="seen">I have seen my child’s PMT results.<span>Date: ____________</span></div>
<div class="sig"><span>Parent / Guardian</span><span>Class Teacher</span><span>Principal / Director</span></div>
<footer>${esc(credit)}</footer>
</div></section>`
}

// A whole print document: one A4 page for each card.
export function reportCardsHtml(cards, { institute = {}, programme = '', logo = '', credit = '', fonts = '', printNow = 'window.print()' } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>PMT report cards — ${esc(programme)}</title>${fonts}<style>
@page{size:A4;margin:10mm}
*{box-sizing:border-box}
body{margin:0;font-family:'Inter','Noto Sans Meetei Mayek',Arial,sans-serif;color:#101828;font-size:11px;background:#e9edf3;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;background:#0f2d5e;color:#fff;padding:10px;text-align:center}
.bar button{padding:8px 20px;border:0;border-radius:8px;font-weight:800;color:#0f2d5e;background:#fff;cursor:pointer;margin-right:10px}
.card{width:190mm;height:276mm;margin:10px auto;background:#fff;display:flex;flex-direction:column;overflow:hidden;break-after:page;page-break-after:always}
.card:last-child{break-after:auto;page-break-after:auto}
header{display:flex;align-items:center;gap:12px;border-bottom:3px double #0f2d5e;padding-bottom:7px}
header img{width:44px;height:58px;object-fit:contain;background:#0f2d5e;border-radius:6px;padding:4px}
header div{flex:1;text-align:center;padding-right:44px}
h1{margin:0;font-size:19px;color:#0f2d5e}
header p{margin:2px 0 0;font-size:10px;color:#475467}
h2{margin:8px 0;padding:6px;text-align:center;font-size:12.5px;letter-spacing:2px;text-transform:uppercase;color:#fff;background:#0f2d5e;border-radius:5px}
h3{margin:9px 0 4px;font-size:10.5px;text-transform:uppercase;letter-spacing:1px;color:#0f2d5e;border-bottom:1px solid #0f2d5e;padding-bottom:2px}
.who{display:flex;justify-content:space-between;gap:10px;font-size:12px;margin-bottom:7px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:7px}
.kpis div{border:1px solid #d0d5dd;border-radius:6px;text-align:center;padding:4px}
.kpis small{display:block;font-size:8.5px;text-transform:uppercase;letter-spacing:.6px;color:#667085}
.kpis b{font-size:15px;color:#0f2d5e}
table{width:100%;border-collapse:collapse;font-size:10px}
th,td{border:1px solid #c3ccd9;padding:3.5px 3px;text-align:center}
th{background:#eef1f6;color:#0f2d5e;font-size:9px}
th i{display:block;font-style:normal;font-weight:400;color:#667085}
.l{text-align:left;white-space:nowrap}
.ab{color:#b42318;font-weight:800;letter-spacing:3px}
.tight td{padding:1.5px 3px;font-size:9.5px}
.subs{display:grid;grid-template-columns:1fr 1fr;gap:3px 18px}
.subs div{display:flex;align-items:center;gap:6px}
.subs span{width:34mm}
.subs i{flex:1;height:6px;background:#eef1f6;border-radius:9px;overflow:hidden}
.subs u{display:block;height:6px;background:#0f2d5e}
.subs b{width:40px;text-align:right}
.end{margin-top:auto}
.rem p{margin:0;height:7mm;border-bottom:1px dotted #98a2b3}
.seen{display:flex;justify-content:space-between;margin-top:8px;font-size:11px}
.sig{display:flex;gap:22px;margin-top:15mm}
.sig span{flex:1;border-top:1.3px solid #101828;text-align:center;padding-top:3px;font-size:9.5px;text-transform:uppercase;letter-spacing:.8px;font-weight:600}
footer{margin-top:5px;text-align:center;font-size:8px;color:#98a2b3}
@media print{body{background:#fff}.bar{display:none}.card{margin:0 auto}}
</style></head><body>
<div class="bar"><button onclick="${printNow}">Print / Save as PDF</button>${cards.length} report card${cards.length === 1 ? '' : 's'} · one A4 page each</div>
${cards.map(c => cardHtml(c, { institute, programme, logo, credit })).join('\n')}
</body></html>`
}
