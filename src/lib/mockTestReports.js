// ─── mockTestReports.js ──────────────────────────────────────────────────────
// Print-ready (A4) HTML for the Mock Test Analyzer: individual student report,
// batch/test report and subject report.  Opened in a new window with a
// "Print / Save as PDF" button.
import { strengthLabel } from './mockTestEngine';
import { qualifyBand, groupOfRank, adviceFor, normalizeCuts, groupByCuts, cutLabel } from './mockTestExam';
import { denyPrint } from './printGuard.js';
import { lineChart, barChart, radarChart, hBars, subjColor } from './mockTestCharts';
import { FONT_LINKS, FONT_STACK, SERIF_STACK, PRINT_NOW, DESIGN_CREDIT, logoSrc } from './printPremium';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// short subject names for table headings, so a table with every subject fits the A4 page (full name on hover)
const SHORT_SUB = { 'mathematics': 'Maths', 'general knowledge': 'GK', 'english grammar': 'Grammar', 'english language': 'English', 'vocabulary': 'Vocab', 'reasoning': 'Reasoning', 'mental ability': 'Mental Ab.', 'intelligence': 'Intellig.', 'social science': 'Soc. Sci.' };
const shortSub = (s) => SHORT_SUB[String(s || '').trim().toLowerCase()] || String(s || '');
const fx = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : (Math.round(n * 10 ** d) / 10 ** d).toString());
const sgn = (n, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? '—' : `${n > 0 ? '+' : ''}${fx(n, d)}`);
const ord = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const tone = (v, good = 0) => (v > good ? '#047857' : v < -good ? '#b91c1c' : '#475569');
const pctColor = (p, pm) => strengthLabel(p, pm).color;

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
:root{--ink:#0f172a;--mut:#475569;--line:#cbd5e1;--soft:#f1f5f9;--navy:#0f2d5e;--gold:#b8860b}
body{font-family:${FONT_STACK};color:var(--ink);background:#e2e8f0;font-size:11.5px;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;z-index:5;background:#0f2d5e;color:#fff;padding:10px 16px;display:flex;gap:10px;align-items:center;justify-content:center}
.bar button{padding:8px 20px;border:0;border-radius:6px;background:#fff;color:#0f2d5e;font-weight:700;cursor:pointer;font-size:13px}
.page{width:210mm;min-height:297mm;margin:14px auto;background:#fff;padding:12mm 12mm 14mm;box-shadow:0 2px 14px rgba(0,0,0,.18);position:relative}
.lh{display:flex;align-items:center;gap:14px;border-bottom:3px double var(--navy);padding-bottom:10px;margin-bottom:10px}
.lgx{flex:0 0 auto;width:62px;height:86px;border-radius:10px;background:linear-gradient(160deg,#0a1d42,#173a6d);border:1px solid #c7a24a;display:flex;align-items:center;justify-content:center;box-shadow:0 5px 12px -4px rgba(15,45,94,.55)}
.lgx img{width:50px;height:auto;max-height:78px;object-fit:contain}
.dcredit{margin-top:14px;padding-top:6px;border-top:1px solid #d6dde8;display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:8.5px;color:#5b6678}
.dcredit .mini{display:inline-flex;width:14px;height:20px;border-radius:3px;background:linear-gradient(160deg,#0b1f45,#163768);align-items:center;justify-content:center;margin-right:6px;vertical-align:middle}
.dcredit .mini img{width:11px;height:auto;max-height:17px}
.dcredit i{font-family:${SERIF_STACK};font-weight:600;color:#b8860b;font-size:9.2px}
.lh .t{flex:1;text-align:center}
.lh .n{font-family:${SERIF_STACK};font-size:19px;font-weight:700;color:var(--navy);letter-spacing:.3px}
.lh .a{font-size:10.5px;color:var(--mut)}
.lh .g{font-size:10px;color:var(--gold);font-style:italic}
.title{background:var(--navy);color:#fff;text-align:center;padding:7px;border-radius:4px;font-weight:700;letter-spacing:2px;font-size:12.5px;text-transform:uppercase}
.sub{text-align:center;color:var(--mut);margin:5px 0 10px;font-size:11px}
.info{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid var(--line);border-radius:5px;margin-bottom:10px}
.info div{padding:6px 9px;border-right:1px solid var(--line);border-bottom:1px solid var(--line)}
.info div:nth-child(4n){border-right:0}.info div:nth-last-child(-n+4){border-bottom:0}
.info small{display:block;font-size:8.5px;text-transform:uppercase;letter-spacing:1.2px;color:var(--mut);font-weight:700}
.info b{font-size:12px}
.kpis{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;margin-bottom:11px}
.kpi{border:1px solid var(--line);border-top:3px solid var(--navy);border-radius:5px;padding:7px 8px;text-align:center}
.kpi small{display:block;font-size:8.5px;text-transform:uppercase;letter-spacing:1px;color:var(--mut);font-weight:700}
.kpi b{display:block;font-size:17px;margin-top:2px;line-height:1.15}
.kpi i{display:block;font-style:normal;font-size:9.5px;color:var(--mut)}
h3{font-size:11.5px;text-transform:uppercase;letter-spacing:1.4px;color:var(--navy);border-bottom:1.5px solid var(--navy);padding-bottom:3px;margin:12px 0 7px}
table{width:100%;border-collapse:collapse;font-size:10.5px;margin-bottom:6px}
th{background:var(--navy);color:#fff;padding:5px 4px;font-size:8.5px;text-transform:uppercase;letter-spacing:.3px;text-align:center;line-height:1.15;white-space:normal}
td{padding:4px 4px;border-bottom:1px solid var(--line);text-align:center}td.l{font-size:.95em}
td.l,th.l{text-align:left}
tbody tr:nth-child(even){background:#f8fafc}
tr.tot td{background:#e0e7ff;font-weight:700}
.pill{display:inline-block;padding:1px 7px;border-radius:9px;font-size:9.5px;font-weight:700;color:#fff}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.box{border:1px solid var(--line);border-radius:5px;padding:7px 9px}
.ins li{margin:0 0 4px 16px}
.avoid{break-inside:avoid;page-break-inside:avoid}
.sig{display:flex;justify-content:space-between;margin-top:34px}
.sig div{width:30%;text-align:center;border-top:1.3px solid var(--ink);padding-top:4px;font-size:10px;color:var(--mut);text-transform:uppercase;letter-spacing:1px;font-weight:600}
.foot{margin-top:10px;font-size:9px;color:var(--mut);text-align:center;border-top:1px dashed var(--line);padding-top:5px}
.heat td{font-weight:700}
@media print{body{background:#fff}.bar{display:none}.page{margin:0;box-shadow:none;width:auto;min-height:auto;padding:0}@page{size:A4;margin:11mm}.page+.page{break-before:page}}
`;

export function printDocument(bodyHTML, title = 'Report', institute = null) {
  if (denyPrint()) return;
  const w = window.open('', '_blank');
  if (!w) { alert('Pop-up blocked — allow pop-ups for this site to print the report.'); return; }
  // the web fonts are loaded in the print window too (it is a blank page), and printing waits for them
  // the institute logo as a faint watermark, and the credit line at the foot of every page
  const logo = logoSrc(institute || {});
  const credit = `<div class="dcredit"><span><span class="mini"><img src="${esc(logo)}" alt=""></span><b>${esc((institute && institute.name) || 'Guidance Navodaya & Sainik Institute')}</b></span><i>${esc(DESIGN_CREDIT)}</i></div>`;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>${FONT_LINKS}<style>${CSS}
body::before{content:"";position:fixed;inset:0;background:url("${esc(logo)}") center/92mm no-repeat;opacity:.06;pointer-events:none;z-index:0}
.page{z-index:1}@media print{.page{background:transparent}}</style></head><body>
  <div class="bar"><button onclick="${PRINT_NOW}">🖨️ Print / Save as PDF</button><span>${esc(title)}</span></div>${bodyHTML}
  <script>document.querySelectorAll('.page').forEach(function(p){p.insertAdjacentHTML('beforeend',${JSON.stringify(credit).replace(/</g, '\\u003c')})})</script></body></html>`);
  w.document.close();
}

export function letterhead(inst = {}) {
  const logo = `<div class="lgx"><img src="${esc(logoSrc(inst))}" alt="Logo" onerror="this.parentNode.style.display='none'"/></div>`;
  return `<div class="lh">${logo}<div class="t"><div class="n">${esc(inst.name || 'Guidance Navodaya & Sainik Institute')}</div>
  <div class="a">${esc(inst.address || '')}</div>${inst.tagline ? `<div class="g">${esc(inst.tagline)}</div>` : ''}</div><div style="width:62px"></div></div>`;
}
const stamp = (inst) => `<div class="foot">Generated on ${new Date().toLocaleString('en-IN')} · ${esc(inst?.name || 'GNSI')} · This analysis is computer generated from recorded mock-test results.</div>`;
const sigs = (inst) => `<div class="sig"><div>${esc(inst?.teacher || 'Class Teacher')}</div><div>Parent / Guardian</div><div>${esc(inst?.principal || 'Principal')}</div></div>`;
const pill = (txt, color) => `<span class="pill" style="background:${color}">${esc(txt)}</span>`;
const kpi = (label, value, note = '', color = '#0f172a') => `<div class="kpi"><small>${esc(label)}</small><b style="color:${color}">${value}</b><i>${note}</i></div>`;

// ─── STUDENT ─────────────────────────────────────────────────────────────────
// a: studentAnalysis(); ctx: {institute, series, batchAnalysis (for the student's batch)}
export function studentReportHTML(a, ctx = {}) {
  const { institute: inst, series } = ctx;
  const S = a.summary, subs = a.subjects;
  const labels = a.tests.map((t) => `T${t.test_no}`);
  const cohortLine = a.tests.map((t) => (t.cohortAvg / t.max) * 100);

  const scoreChart = lineChart({
    labels, yMax: 100, unit: '%', title: 'Overall score % vs batch average',
    series: [
      { name: a.name.slice(0, 22), color: '#0f2d5e', values: a.tests.map((t) => t.pct), thick: true },
      { name: 'Batch average', color: '#94a3b8', values: cohortLine, dashed: true },
    ],
  });
  const subjChart = lineChart({
    labels, yMax: 100, unit: '%', title: 'Subject-wise trend (%)',
    series: subs.map((s) => ({ name: s, color: subjColor(subs, s), values: a.tests.map((t) => t.subj[s]?.pct ?? null) })),
  });
  const radar = radarChart({
    title: 'Subject profile (avg %)', axes: a.subjSummary.map((s) => ({ label: s.subject })),
    series: [
      { name: 'Student', color: '#0f2d5e', values: a.subjSummary.map((s) => s.avgPct), fill: 0.22 },
      { name: 'Batch avg', color: '#d97706', values: a.subjSummary.map((s) => s.cohortAvgPct), fill: 0.05, dashed: true },
    ],
  });
  const rankChart = lineChart({
    labels, yMin: 0, yMax: Math.max(5, ...a.tests.map((t) => t.n)), title: 'Class rank by test (lower is better)',
    series: [{ name: 'Rank', color: '#be123c', values: a.tests.map((t) => t.rank), thick: true }],
  });

  const testRows = a.tests.map((t) => `<tr><td><b>T${t.test_no}</b></td><td class="l">${esc(t.batch)}</td>
    ${subs.map((s) => `<td>${t.subj[s] ? fx(t.subj[s].marks, 2) : '—'}</td>`).join('')}
    <td><b>${fx(t.total, 2)}</b>/${t.max}</td><td style="color:${pctColor(t.pct, t.passPct)};font-weight:700">${fx(t.pct)}%</td>
    <td><b>${t.rank}</b>/${t.n}</td><td>${fx(t.percentile, 0)}</td><td>${fx(t.cohortAvg)}</td>
    <td style="color:${tone(t.diff)};font-weight:700">${sgn(t.diff)}</td></tr>`).join('');
  const avgRow = `<tr class="tot"><td colspan="2" class="l">Average</td>${a.subjSummary.map((s) => `<td>${fx(s.avg, 2)}</td>`).join('')}
    <td>${fx(S.avgTotal, 2)}</td><td>${fx(S.avgPct)}%</td><td>${fx(S.avgRank)}</td><td>${fx(S.avgPercentile, 0)}</td><td colspan="2"></td></tr>`;

  const subjRows = a.subjSummary.map((s) => `<tr><td class="l"><b style="color:${subjColor(subs, s.subject)}">■</b> <b>${esc(s.subject)}</b> <small>(/${s.max})</small></td>
    <td>${fx(s.avg, 2)}</td><td style="font-weight:700;color:${s.label.color}">${fx(s.avgPct)}%</td>
    <td>${fx(s.best.marks, 2)} <small>T${s.best.test_no}</small></td><td>${fx(s.worst.marks, 2)} <small>T${s.worst.test_no}</small></td>
    <td>${fx(s.latest.marks, 2)}</td><td>${fx(s.cohortAvgPct)}%</td>
    <td style="color:${tone(s.gapPct, 1)};font-weight:700">${sgn(s.gapPct)}</td>
    <td style="color:${tone(s.trend, 1.5)}">${s.trendLabel} <small>(${sgn(s.trend, 2)})</small></td>
    <td>${fx(s.consistency)}</td><td>${s.batchRank ?? '—'}/${s.batchSize}</td><td>${pill(s.label.label, s.label.color)}</td></tr>`).join('');

  const focusRows = a.focus.map((s, i) => `<tr><td>${i + 1}</td><td class="l"><b>${esc(s.subject)}</b></td><td>${fx(s.avg, 2)} / ${s.max}</td>
    <td>${fx(s.lost, 2)}</td><td>${fx(s.max - s.best.marks, 2)}</td><td>${i === 0 ? pill('Priority', '#b91c1c') : i === 1 ? pill('Next', '#b45309') : pill('Maintain', '#047857')}</td></tr>`).join('');

  return `<div class="page">${letterhead(inst)}
  <div class="title">Student Performance Analysis</div>
  <div class="sub">${esc(series || '')} · Tests T${a.tests[0].test_no}–T${a.tests[a.tests.length - 1].test_no}</div>
  <div class="info"><div><small>Student</small><b>${esc(a.name)}</b></div><div><small>GCC No.</small><b>${esc(a.gcc || '—')}</b></div>
  <div><small>Batch</small><b>${esc(a.batch)}${a.batches.length > 1 ? ` <small>(also ${esc(a.batches.filter((b) => b !== a.batch).join(', '))})</small>` : ''}</b></div>
  <div><small>Tests Attended</small><b>${S.testsAttended} of ${S.testsHeld}</b></div></div>
  <div class="kpis">
    ${kpi('Average Score', `${fx(S.avgTotal)}<small>/${a.maxTotal}</small>`, `${fx(S.avgPct)}%`, S.band.color)}
    ${kpi('Overall Band', `<span style="font-size:12px">${esc(S.band.label)}</span>`, `Percentile ${fx(S.avgPercentile, 0)}`, S.band.color)}
    ${kpi('Pass Mark', `${S.passPct}%`, `Passed ${S.testsPassed} of ${S.testsAttended} tests`, S.avgPct >= S.passPct ? '#047857' : '#b91c1c')}
    ${kpi('Best Rank', ord(S.bestRank), `Latest ${ord(S.latest.rank)} of ${S.latest.n}`)}
    ${kpi('Best Score', fx(S.best.total, 2), `Test ${S.best.test_no}`, '#047857')}
    ${kpi('Trend', `<span style="font-size:13px">${S.trendLabel}</span>`, `${sgn(S.trend, 2)} pts / test`, tone(S.trend, 1.5))}
    ${kpi('Next Test (proj.)', S.predictedTotal === null ? '—' : fx(S.predictedTotal), S.predictedPct === null ? '' : `${fx(S.predictedPct)}%`)}
  </div>
  <h3>1 · Test-wise performance</h3>
  <table><thead><tr><th>Test</th><th class="l">Batch</th>${subs.map((s) => `<th title="${esc(s)}">${esc(shortSub(s))}</th>`).join('')}<th>Total</th><th>%</th><th>Rank</th><th>Pctile</th><th>Batch Avg</th><th>± Avg</th></tr></thead>
  <tbody>${testRows}${avgRow}</tbody></table>
  <div class="grid2 avoid"><div class="box">${scoreChart}</div><div class="box">${rankChart}</div></div>
  <h3>2 · Where the marks are being lost</h3>
  <table><thead><tr><th>#</th><th class="l">Subject</th><th>Average</th><th>Marks lost / test</th><th>Gap to own best</th><th>Action</th></tr></thead><tbody>${focusRows}</tbody></table>
  </div>

  <div class="page">${letterhead(inst)}
  <h3 style="margin-top:0">3 · Subject-wise analysis</h3>
  <table><thead><tr><th class="l">Subject</th><th>Avg</th><th>Avg %</th><th>Best</th><th>Lowest</th><th>Latest</th><th>Batch %</th><th>± Batch</th><th>Trend</th><th>SD</th><th>Batch Rank</th><th>Status</th></tr></thead><tbody>${subjRows}</tbody></table>
  <div class="grid2 avoid" style="margin-top:8px"><div class="box">${subjChart}</div><div class="box" style="display:flex;justify-content:center">${radar}</div></div>
  <h3>4 · Insights &amp; recommendations</h3>
  <div class="box ins avoid"><ul>${a.insights.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>
  <div class="box avoid" style="margin-top:8px"><b>Consistency:</b> ${esc(S.consistencyLabel)} (SD ${fx(S.consistency)} points) ·
    <b>Strongest:</b> ${esc(a.strongest?.subject || '—')} ·
    <b>Weakest:</b> ${esc(a.weakest?.subject || '—')} ·
    <b>Attendance in tests:</b> ${fx(S.attendancePct, 0)}%</div>
  ${sigs(inst)}${stamp(inst)}</div>`;
}

// ─── BATCH / TEST ────────────────────────────────────────────────────────────
// b: batchAnalysis().  ctx: {institute, series}
export function batchReportHTML(b, ctx = {}) {
  const { institute: inst, series } = ctx;
  const subs = b.meta.subjects;
  const scope = `${b.batch || 'All batches'} · ${b.testNo ? `Test ${b.testNo}` : `All tests (${b.meta.tests.map((t) => 'T' + t).join(', ')})`}`;
  const trendChart = b.perTest.length > 1 ? lineChart({
    labels: b.perTest.map((t) => `T${t.test_no}`), yMax: 100, unit: '%', title: 'Average % by test',
    series: [{ name: 'Overall', color: '#0f2d5e', values: b.perTest.map((t) => t.avgPct), thick: true },
      ...subs.map((s) => ({ name: s, color: subjColor(subs, s), values: b.perTest.map((t) => t.subj[s]?.avgPct ?? null) }))],
  }) : '';
  const subjBars = barChart({
    title: 'Subject averages (%)', yMax: 100, unit: '%',
    groups: b.perSubject.map((s) => ({ label: s.subject, bars: [{ name: 'Average %', value: s.avgPct, color: subjColor(subs, s.subject) }] })),
  });

  const testRows = b.perTest.map((t) => `<tr><td><b>T${t.test_no}</b></td><td>${t.n}</td><td>${fx(t.avg, 2)}</td><td style="font-weight:700">${fx(t.avgPct)}%</td><td>${fx(t.median, 2)}</td>
    <td>${fx(t.high, 2)}</td><td>${fx(t.low, 2)}</td><td>${fx(t.sd)}</td><td>${fx(t.pass, 0)}%</td>
    ${subs.map((s) => `<td>${t.subj[s] ? fx(t.subj[s].avgPct) + '%' : '—'}</td>`).join('')}<td class="l">${esc(t.topper.student_name)}</td></tr>`).join('');

  const subjRows = b.perSubject.map((s) => `<tr><td class="l"><b style="color:${subjColor(subs, s.subject)}">■</b> <b>${esc(s.subject)}</b> <small>(/${s.max})</small></td><td>${fx(s.avg, 2)}</td>
    <td style="font-weight:700;color:${s.label.color}">${fx(s.avgPct)}%</td><td>${fx(s.median, 2)}</td><td>${fx(s.high, 2)}<br/><small>${esc(s.highWho)}</small></td><td>${fx(s.low, 2)}<br/><small>${esc(s.lowWho)}</small></td>
    <td>${fx(s.sd)}</td><td>${fx(s.pass, 0)}%</td><td>${s.full}</td><td style="color:${tone(s.trend, 1)}">${sgn(s.trend, 2)}</td><td>${pill(s.label.label, s.label.color)}</td></tr>`).join('');

  const heatColor = (p) => (p === null ? '#fff' : p >= 75 ? '#bbf7d0' : p >= 60 ? '#dbeafe' : p >= 45 ? '#fef3c7' : '#fecaca');
  const heat = `<table class="heat"><thead><tr><th class="l">Subject \\ Test</th>${b.meta.tests.map((t) => `<th>T${t}</th>`).join('')}</tr></thead><tbody>
    ${b.heat.map((h) => `<tr><td class="l">${esc(h.subject)}</td>${h.cells.map((c) => `<td style="background:${heatColor(c.avgPct)}">${c.avgPct === null ? '—' : fx(c.avgPct) + '%'}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

  const stuRows = b.students.map((s) => `<tr><td><b>${s.rank}</b></td><td class="l">${esc(s.name)}</td><td>${esc(s.gcc || '—')}</td>${b.batch ? '' : `<td class="l">${esc(s.batch)}</td>`}<td>${s.tests}</td>
    <td>${fx(s.avgTotal, 2)}</td><td style="font-weight:700;color:${pctColor(s.avgPct, b.passOf ? b.passOf(s.batch) : b.passPct)}">${fx(s.avgPct)}%</td><td>${fx(s.best, 2)}</td>
    ${subs.map((x) => `<td>${s.sub[x] === undefined ? '—' : fx(s.sub[x], 0) + '%'}</td>`).join('')}
    <td style="color:${tone(s.trend, 1.5)}">${s.tests >= 3 ? sgn(s.trend, 1) : '—'}</td></tr>`).join('');

  const miniList = (arr, f) => arr.length ? `<table><tbody>${arr.map((s) => `<tr><td class="l">${esc(s.name)}</td><td>${f(s)}</td></tr>`).join('')}</tbody></table>` : '<i>None</i>';
  const subjTop = b.perSubject.map((s) => `<div class="box avoid"><b style="color:${subjColor(subs, s.subject)}">${esc(s.subject)}</b> — toppers
    ${miniList(s.toppers.slice(0, 3), (x) => fx(x.pct) + '%')}<b style="color:#b91c1c">Needs support</b>${miniList(s.weakest.slice(0, 3), (x) => fx(x.pct) + '%')}</div>`).join('');

  const sameMax = new Set(b.students.map((s) => s.max)).size <= 1;
  const cuts = normalizeCuts(ctx.groupCuts);   // manual groups from total marks (null = equal split)
  const lb = [...b.students].sort(cuts
    ? (x, y) => y.avgTotal - x.avgTotal || y.avgPct - x.avgPct || x.name.localeCompare(y.name)
    : (x, y) => (sameMax ? y.avgTotal - x.avgTotal : 0) || y.avgPct - x.avgPct || y.avgTotal - x.avgTotal || x.name.localeCompare(y.name));
  const GROUPS = 6, GBG = ['#dcfce7', '#ecfccb', '#fef9c3', '#ffedd5', '#fee2e2', '#fecdd3'];
  const gBase = Math.floor(lb.length / GROUPS), gExtra = lb.length % GROUPS;
  const sizes = cuts ? Array.from({ length: GROUPS }, (_, g) => lb.filter((s) => groupByCuts(s.avgTotal, cuts) === g).length) : Array.from({ length: GROUPS }, (_, g) => gBase + (g < gExtra ? 1 : 0));
  let gPos = 0;
  const groupRows = sizes.map((size, g) => {
    const part = lb.slice(gPos, gPos + size);
    const head = `<tr><td colspan="8" class="l" style="background:${GBG[g]};font-weight:800">Group ${g + 1} of ${GROUPS}${cuts ? ` · ${cutLabel(g, cuts)} marks` : ''} · ${size} students · ${g === 0 ? 'top' : g === GROUPS - 1 ? 'lowest' : 'middle'}</td></tr>`;
    const body = part.map((s, k) => `<tr><td><b>${gPos + k + 1}</b></td><td class="l">${esc(s.name)}</td><td>${esc(s.gcc || '—')}</td><td class="l">${esc(s.batch)}</td><td>${s.tests}</td>
      <td style="font-weight:700">${fx(s.avgTotal, 2)}${s.max ? `/${s.max}` : ''}</td><td style="font-weight:700;color:${pctColor(s.avgPct, b.passOf ? b.passOf(s.batch) : b.passPct)}">${fx(s.avgPct)}%</td><td>${fx(s.best, 2)}</td></tr>`).join('');
    gPos += size;
    return (size || cuts) ? head + body : '';
  }).join('');

  return `<div class="page">${letterhead(inst)}
  <div class="title">${b.testNo ? 'Test Result Analysis' : 'Batch Performance Analysis'}</div>
  <div class="sub">${esc(series || '')} · ${esc(scope)}</div>
  <div class="kpis">
    ${kpi('Students', b.studentCount, `${b.rowsCount} results`)}
    ${kpi('Average %', fx(b.avgPct) + '%', '', pctColor(b.avgPct, b.passPct))}
    ${kpi((b.passMixed ? 'Pass (per-batch mark)' : `Pass ≥ ${b.passPct}%`), fx(b.pass, 0) + '%', '', b.pass >= 75 ? '#047857' : '#b45309')}
    ${kpi('Top Performer', `<span style="font-size:11px">${esc(b.topper?.name || '—')}</span>`, b.topper ? fx(b.topper.avgPct) + '%' : '')}
    ${kpi('Strongest', `<span style="font-size:12px">${esc(b.easiest?.subject || '—')}</span>`, b.easiest ? fx(b.easiest.avgPct) + '%' : '', '#047857')}
    ${kpi('Weakest', `<span style="font-size:12px">${esc(b.toughest?.subject || '—')}</span>`, b.toughest ? fx(b.toughest.avgPct) + '%' : '', '#b91c1c')}
  </div>
  <h3>1 · Test-wise summary</h3>
  <table><thead><tr><th>Test</th><th>N</th><th>Avg</th><th>Avg %</th><th>Median</th><th>High</th><th>Low</th><th>SD</th><th>Pass</th>${subs.map((s) => `<th title="${esc(s)}">${esc(shortSub(s))}</th>`).join('')}<th class="l">Topper</th></tr></thead><tbody>${testRows}</tbody></table>
  <div class="grid2 avoid">${trendChart ? `<div class="box">${trendChart}</div>` : ''}<div class="box">${subjBars}</div></div>
  <h3>2 · Subject-wise analysis</h3>
  <table><thead><tr><th class="l">Subject</th><th>Avg</th><th>Avg %</th><th>Median</th><th>Highest</th><th>Lowest</th><th>SD</th><th>Pass</th><th>Full</th><th>Trend</th><th>Status</th></tr></thead><tbody>${subjRows}</tbody></table>
  <h3>3 · Subject × test heat-map (average %)</h3>${heat}
  ${stamp(inst)}</div>

  <div class="page">${letterhead(inst)}
  <h3 style="margin-top:0">4 · Student ranking (by average ${b.testNo ? 'in this test' : 'across tests'})</h3>
  <table><thead><tr><th>Rank</th><th class="l">Student</th><th>GCC</th>${b.batch ? '' : '<th class="l">Batch</th>'}<th>Tests</th><th>Avg</th><th>Avg %</th><th>Best</th>${subs.map((s) => `<th title="${esc(s)}">${esc(shortSub(s))}</th>`).join('')}<th>Trend</th></tr></thead><tbody>${stuRows}</tbody></table>
  ${stamp(inst)}</div>

  <div class="page">${letterhead(inst)}
  <h3 style="margin-top:0">5 · Toppers → lowest by ${cuts || sameMax ? 'total marks of all subjects' : 'average % (batches have different maximum totals)'} (${GROUPS} ${cuts ? 'manual mark-range' : 'equal'} groups)</h3>
  <table><thead><tr><th>#</th><th class="l">Student</th><th>GCC</th><th class="l">Batch</th><th>Tests</th><th>Avg total</th><th>Avg %</th><th>Best total</th></tr></thead><tbody>${groupRows}</tbody></table>
  ${stamp(inst)}</div>

  <div class="page">${letterhead(inst)}
  <h3 style="margin-top:0">6 · Subject toppers &amp; students needing support</h3><div class="grid2">${subjTop}</div>
  <div class="grid2" style="margin-top:6px">
    <div><h3>Most improved</h3>${miniList(b.improvers, (s) => `${sgn(s.trend, 2)} pts/test · now ${fx(s.latestPct)}%`)}</div>
    <div><h3>Needs attention (declining)</h3>${miniList(b.decliners, (s) => `${sgn(s.trend, 2)} pts/test · now ${fx(s.latestPct)}%`)}</div>
    <div><h3>Most consistent</h3>${miniList(b.consistent, (s) => `SD ${fx(s.consistency)} · avg ${fx(s.avgPct)}%`)}</div>
    <div><h3>At risk (&lt; ${b.passMixed ? 'batch pass mark' : b.passPct + '%'} avg or sharp decline)</h3>${miniList(b.atRisk.slice(0, 8), (s) => `avg ${fx(s.avgPct)}% · latest ${fx(s.latestPct)}%`)}</div>
  </div>
  ${sigs(inst)}${stamp(inst)}</div>`;
}

// ─── SUBJECT ─────────────────────────────────────────────────────────────────
export function subjectReportHTML(b, subject, ctx = {}) {
  const { institute: inst, series } = ctx;
  const ps = b.perSubject.find((s) => s.subject === subject);
  if (!ps) return '';
  const subs = b.meta.subjects;
  const col = subjColor(subs, subject);
  const tests = b.meta.tests;
  const ranked = b.students.filter((s) => s.sub[subject] !== undefined).sort((a, c) => c.sub[subject] - a.sub[subject]);
  const trendChart = tests.length > 1 ? lineChart({
    labels: tests.map((t) => `T${t}`), yMax: 100, unit: '%', title: `${subject} — batch average % by test`,
    series: [{ name: subject, color: col, values: ps.byTest.map((x) => x.avgPct), thick: true }],
  }) : '';
  const dist = hBars({ items: ps.dist.map((d) => ({ label: `${d.label}%`, value: d.count, color: col })), max: Math.max(1, ...ps.dist.map((d) => d.count)), unit: '', labelW: 70, width: 340 });
  // 6 equal rank groups (students ÷ 6, leftovers to the top groups)
  const GROUPS = 6, GBG = ['#dcfce7', '#ecfccb', '#fef9c3', '#ffedd5', '#fee2e2', '#fecdd3'];
  const gBase = Math.floor(ranked.length / GROUPS), gExtra = ranked.length % GROUPS;
  const gHead = {};
  let gPos = 0;
  for (let g = 0; g < GROUPS; g++) {
    const size = gBase + (g < gExtra ? 1 : 0);
    if (size) gHead[gPos] = `<tr><td colspan="${tests.length + 6}" class="l" style="background:${GBG[g]};font-weight:800">Group ${g + 1} of ${GROUPS} · ${size} students · ${g === 0 ? 'top' : g === GROUPS - 1 ? 'lowest' : 'middle'}</td></tr>`;
    gPos += size;
  }
  const rows = ranked.map((s, i) => {
    const pm = b.passOf ? b.passOf(s.batch) : b.passPct;
    const cell = (t) => {
      const v = s.subTests?.[subject]?.[t];
      if (v === undefined || v === null) return '<td>—</td>';
      const low = ps.max && (v / ps.max) * 100 < pm;
      return `<td${low ? ' style="color:#b91c1c;font-weight:700"' : ''}>${fx(v, 2)}</td>`;
    };
    const ok = s.sub[subject] >= pm;
    return `${gHead[i] || ''}<tr><td><b>${i + 1}</b></td><td class="l">${esc(s.name)}</td><td>${esc(s.gcc || '—')}</td>
    ${tests.map(cell).join('')}
    <td style="font-weight:700;color:${pctColor(s.sub[subject], pm)}">${fx(s.sub[subject])}%</td><td>${pill(ok ? 'Pass' : 'Fail', ok ? '#047857' : '#b91c1c')}</td><td>${pill(strengthLabel(s.sub[subject], pm).label, strengthLabel(s.sub[subject], pm).color)}</td></tr>`;
  }).join('');
  return `<div class="page">${letterhead(inst)}
  <div class="title">Subject Analysis — ${esc(subject)}</div>
  <div class="sub">${esc(series || '')} · ${esc(b.batch || 'All batches')} · ${b.testNo ? `Test ${b.testNo}` : 'All tests'}</div>
  <div class="kpis">
    ${kpi('Average', `${fx(ps.avg, 2)}<small>/${ps.max}</small>`, fx(ps.avgPct) + '%', ps.label.color)}
    ${kpi('Highest', fx(ps.high, 2), esc(ps.highWho), '#047857')}
    ${kpi('Lowest', fx(ps.low, 2), esc(ps.lowWho), '#b91c1c')}
    ${kpi('Median', fx(ps.median, 2), `SD ${fx(ps.sd)}`)}
    ${kpi((b.passMixed ? 'Pass (per-batch mark)' : `Pass ≥ ${b.passPct}%`), fx(ps.pass, 0) + '%')}
    ${kpi('Full marks', ps.full, 'scores')}
  </div>
  <div class="grid2 avoid"><div class="box">${trendChart || '<i>Only one test — no trend yet.</i>'}</div><div class="box"><b>Score distribution</b> (no. of results)${dist}</div></div>
  <h3>Student-wise marks in ${esc(subject)} — toppers → lowest (${GROUPS} groups)</h3>
  <div style="font-size:11px;color:#5d6b82;margin:-4px 0 6px">Result = subject average against the ${b.passMixed ? 'pass mark of the student\'s batch' : `${b.passPct}% pass mark`}; marks in red are below it.</div>
  <table><thead><tr><th>#</th><th class="l">Student</th><th>GCC</th>${tests.map((t) => `<th>T${t}</th>`).join('')}<th>Avg %</th><th>Result</th><th>Band</th></tr></thead><tbody>${rows}</tbody></table>
  ${stamp(inst)}</div>`;
}



// Navodaya / Sainik insights: qualify chance, seat prediction, sections, Pre vs Mega.
export function examInsightsHTML({ exam, cfg, series, institute: inst, pool, sp, secs, probOf, cmp, preLabel, megaLabel }) {
  const selIds = new Set(sp.selected.map((s) => s.sid));
  const safe = pool.filter((s) => qualifyBand(probOf.get(s.sid), s.tests).label === 'Safe').length;
  const risk = pool.filter((s) => qualifyBand(probOf.get(s.sid), s.tests).label === 'At risk').length;
  const stuRows = sp.sorted.map((s, i) => {
    const p = probOf.get(s.sid), band = qualifyBand(p, s.tests);
    const seat = selIds.has(s.sid) ? ['Selected', '#047857'] : sp.waiting.includes(s) ? ['Waiting', '#b45309'] : ['Below cut-off', '#b91c1c'];
    return `<tr${sp.bubble.includes(s) ? ' style="background:#fffbeb"' : ''}><td><b>${i + 1}</b></td><td class="l">${esc(s.name)}</td><td>${esc(s.gcc || '—')}</td><td class="l">${esc(s.batch)}</td><td>${s.tests}</td>
      <td>${fx(s.avgPct)}%</td><td><b>${fx(s.projected)}%</b></td><td style="color:${tone(s.trend, 1)}">${s.tests >= 2 ? sgn(s.trend) : '—'}</td>
      <td style="font-weight:700;color:${band.color}">${fx(p * 100, 0)}%</td><td>${pill(band.label, band.color)}</td><td>${pill(seat[0], seat[1])}</td></tr>`;
  }).join('');
  const secRows = secs.map((x) => `<tr><td class="l"><b>${esc(x.subject)}</b></td><td>${esc(x.section || '—')}</td><td>${fx(x.avg)}%</td><td>${fx(x.selAvg)}%</td><td>${fx(x.restAvg)}%</td>
    <td style="font-weight:700">${x.gap === null ? '—' : sgn(x.gap)}</td><td>${x.weakFor}</td>${cfg.sectionMin ? `<td class="l" style="color:${x.belowMin.length ? '#b91c1c' : '#047857'}">${x.belowMin.length ? esc(x.belowMin.join(', ')) : 'None'}</td>` : ''}</tr>`).join('');
  const cmpRows = cmp ? cmp.pairs.map((x) => `<tr><td class="l">${esc(x.name)}</td><td class="l">${esc(x.batch)}</td><td>${fx(x.pre)}%</td><td>${fx(x.mega)}%</td>
    <td style="font-weight:700;color:${tone(x.delta, 1)}">${sgn(x.delta)}</td><td>${x.rankPre}</td><td>${x.rankMega}</td><td style="color:${tone(x.move)}">${x.move > 0 ? '▲ ' + x.move : x.move < 0 ? '▼ ' + -x.move : '='}</td></tr>`).join('') : '';
  return `<div class="page">${letterhead(inst)}
  <div class="title">${esc(exam.label)} — Mock Test Insights</div>
  <div class="sub">${esc(series || '')} · cut-off ${Number(cfg.cutoff) || 0}% · ${Number(cfg.seats) || 0} target selections${Number(cfg.sectionMin) ? ` · sectional minimum ${Number(cfg.sectionMin)}%` : ''}</div>
  <div class="kpis">
    ${kpi('Students', pool.length)}
    ${kpi('Above cut-off', pool.length - sp.below.length, `${sp.below.length} below`, '#047857')}
    ${kpi('Projected selections', `${sp.selected.length}/${Number(cfg.seats) || 0}`, sp.waiting.length ? `${sp.waiting.length} waiting` : '')}
    ${kpi('Safe', safe, '', '#047857')}
    ${kpi('At risk', risk, '', '#b91c1c')}
    ${kpi('Seat-line margin', sp.margin === null ? '—' : fx(sp.margin) + ' pts', sp.lastIn ? esc(sp.lastIn.name) : '')}
  </div>
  <h3>1 · Qualify probability &amp; seat prediction</h3>
  <div style="font-size:10px;color:#5d6b82;margin:-4px 0 5px">Projection = recent 3-test average plus half the trend. Shaded rows are within 5 points of the seat line.</div>
  <table><thead><tr><th>#</th><th class="l">Student</th><th>GCC</th><th class="l">Batch</th><th>Tests</th><th>Avg</th><th>Projected</th><th>Trend</th><th>Chance</th><th>Status</th><th>Seat</th></tr></thead><tbody>${stuRows}</tbody></table>
  ${stamp(inst)}</div>

  <div class="page">${letterhead(inst)}
  <h3 style="margin-top:0">2 · Section-wise analysis</h3>
  <table><thead><tr><th class="l">Subject</th><th>Section</th><th>Avg</th><th>Selected group</th><th>Rest</th><th>Gap</th><th>Weakest for</th>${cfg.sectionMin ? `<th class="l">Below ${cfg.sectionMin}%</th>` : ''}</tr></thead><tbody>${secRows}</tbody></table>
  ${cmp ? `<h3>3 · Pre Mock vs Mega Mock</h3>
  <div style="font-size:10px;color:#5d6b82;margin-bottom:5px">${esc(preLabel)} → ${esc(megaLabel)} · ${cmp.matched} matched · average change ${sgn(cmp.avgDelta)} pts · ${cmp.improved} improved · ${cmp.declined} declined</div>
  <table><thead><tr><th class="l">Student</th><th class="l">Batch</th><th>Pre</th><th>Mega</th><th>Change</th><th>Pre rank</th><th>Mega rank</th><th>Move</th></tr></thead><tbody>${cmpRows}</tbody></table>` : ''}
  ${stamp(inst)}</div>`;
}


// One-page personal report per student, written for parents.
export function parentReportsHTML({ exam, cfg, series, institute: inst, sp, probOf, students }) {
  const total = sp.sorted.length;
  const selIds = new Set(sp.selected.map((x) => x.sid));
  return students.map((s) => {
    const i = sp.sorted.findIndex((x) => x.sid === s.sid);
    const p = probOf.get(s.sid), band = qualifyBand(p, s.tests);
    const status = selIds.has(s.sid) ? 'Selected' : sp.waiting.some((x) => x.sid === s.sid) ? 'Waiting' : 'Below cut-off';
    const g = groupOfRank(i, total, 6);
    const subs = Object.entries(s.sub).sort((a, b) => b[1] - a[1]);
    const advice = adviceFor(s, { cutoff: Number(cfg.cutoff) || 0, status });
    return `<div class="page">${letterhead(inst)}
    <div class="title">Mock Test Progress Report — ${esc(exam.short)}</div>
    <div class="sub">${esc(series || '')} · ${esc(s.name)}${s.gcc ? ` · GCC ${esc(s.gcc)}` : ''} · ${esc(s.batch)}</div>
    <div class="kpis">
      ${kpi('Average', fx(s.avgPct) + '%', `${s.tests} tests`)}
      ${kpi('Projected', fx(s.projected) + '%', `target ${Number(cfg.cutoff) || 0}%`)}
      ${kpi('Class position', `${i + 1}/${total}`, `Group ${g} of 6`)}
      ${kpi('Chance of selection', fx(p * 100, 0) + '%', esc(band.label), band.color)}
      ${kpi('Status', `<span style="font-size:12px">${esc(status)}</span>`, '', status === 'Selected' ? '#047857' : status === 'Waiting' ? '#b45309' : '#b91c1c')}
      ${kpi('Trend', s.tests >= 2 ? sgn(s.trend) + ' /test' : '—', '', tone(s.trend, 1))}
    </div>
    <h3>Test-wise score (%)</h3>
    <table><thead><tr>${s.testNos.map((t) => `<th>T${t}</th>`).join('')}</tr></thead><tbody><tr>${s.pcts.map((v) => `<td style="font-weight:700">${fx(v)}%</td>`).join('')}</tr></tbody></table>
    <h3>Subject-wise average</h3>
    <table><thead><tr><th class="l">Subject</th><th>Average</th><th class="l" style="width:55%"></th></tr></thead><tbody>${subs.map(([k, v]) => `<tr><td class="l">${esc(k)}</td><td><b>${fx(v)}%</b></td><td class="l"><div style="background:#e5e7eb;border-radius:4px;height:9px"><div style="width:${Math.max(0, Math.min(100, v))}%;background:${pctColor(v, 40)};height:9px;border-radius:4px"></div></div></td></tr>`).join('')}</tbody></table>
    <h3>Mentor's advice</h3>
    <ul class="ins">${advice.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
    <div class="sig"><div>Parent / Guardian</div><div>Class Mentor</div><div>Principal</div></div>
    ${stamp(inst)}</div>`;
  }).join('');
}

// Printable watch-list for mentors.
export function watchListHTML({ exam, series, institute: inst, items }) {
  const sevColor = (n) => (n >= 3 ? '#b91c1c' : n === 2 ? '#b45309' : '#64748b');
  const rows = items.map((w, i) => `<tr><td><b>${i + 1}</b></td><td class="l"><b>${esc(w.student.name)}</b></td><td>${esc(w.student.gcc || '—')}</td><td class="l">${esc(w.student.batch)}</td><td>${fx(w.student.avgPct)}%</td>
    <td class="l">${w.flags.map((f) => `<div style="color:${sevColor(f.severity)}">• ${esc(f.text)}</div>`).join('')}</td></tr>`).join('');
  return `<div class="page">${letterhead(inst)}
  <div class="title">${esc(exam.label)} — Mentor Watch-list</div>
  <div class="sub">${esc(series || '')} · ${items.length} students need attention</div>
  <table><thead><tr><th>#</th><th class="l">Student</th><th>GCC</th><th class="l">Batch</th><th>Avg</th><th class="l">Why</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No students flagged.</td></tr>'}</tbody></table>
  ${stamp(inst)}</div>`;
}
