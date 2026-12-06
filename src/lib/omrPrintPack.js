// omrPrintPack.js — the other printouts after an OMR scan, in the same look as the report cards (lib/omrReport.js):
//   subject toppers · class comparison · grade distribution · absentees · result slips (4 a page) · mark register
//   and the RESULT PACK: several of them in one print (each on its own page).
// Every builder takes the reports of buildReports (already narrowed by the print filters) and returns a whole HTML page.
import { reportThSub as thSub, shortLabel, reportCss as CSS, reportHead as head, reportClassOrder as classOrder, reportEsc as esc, reportR1 as r1, reportR2 as r2 } from './omrReport.js'

const PRINT = '<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>'
const page = (title, body, extraCss = '', auto = true, accent = '#132a4f') => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS(accent)}table{font-size:9pt}th,td{padding:3px 4px}th{white-space:normal;line-height:1.15}tr{page-break-inside:avoid}thead{display:table-header-group}.sec{page-break-before:always;break-before:page}.sec:first-child{page-break-before:auto;break-before:auto}${extraCss}</style></head><body>${body}${auto ? PRINT : ''}</body></html>`
const avg = l => (l.length ? r2(l.reduce((a, b) => a + b, 0) / l.length) : 0)

// the classes of the cards, Achiever → Champion → Leader → others
export function classesOf(reports) {
  const m = new Map()
  for (const c of reports.cards) { const l = m.get(c.batch || '—') || []; l.push(c); m.set(c.batch || '—', l) }
  return [...m].sort((a, b) => classOrder(a[0]) - classOrder(b[0]) || a[0].localeCompare(b[0])).map(([batch, cards]) => ({ batch, cards }))
}

// ── 1. Subject toppers: the best N in every subject (overall, or each class) ──
export function subjectToppers(cards, n = 5) {
  const labels = cards[0]?.subjects.map(s => s.label) || []
  return labels.map(l => {
    const list = cards.map(c => ({ c, s: c.subjects.find(x => x.label === l) })).filter(x => x.s && x.s.q > 0).sort((a, b) => b.s.marks - a.s.marks || a.c.name.localeCompare(b.c.name))
    const out = []; let prev = 0
    list.forEach((x, i) => { const rank = i === 0 ? 1 : list[i - 1].s.marks === x.s.marks ? prev : prev + 1; prev = rank; if (rank <= n) out.push({ rank, name: x.c.name, batch: x.c.batch, gcc: x.c.gcc, marks: x.s.marks, max: x.s.max, pct: x.s.pct }) })
    return { label: l, top: out }
  })
}
function toppersBody(reports, o, byClass, n) {
  const block = (cards, sub) => `<h2>Subject toppers — top ${n}${sub ? ' · ' + esc(sub) : ''}</h2><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${subjectToppers(cards, n).map(t => `<div class="box"><h3>${esc(t.label)}</h3><table><thead><tr><th>#</th><th class="l">Name</th>${sub ? '' : '<th class="l">Class</th>'}<th>Marks</th><th>%</th></tr></thead><tbody>${t.top.map(x => `<tr><td><b>${x.rank}</b></td><td class="l">${esc(x.name)}</td>${sub ? '' : `<td class="l">${esc(x.batch)}</td>`}<td><b>${r2(x.marks)}</b>/${x.max}</td><td>${x.pct ?? ''}</td></tr>`).join('') || '<tr><td colspan="5">—</td></tr>'}</tbody></table></div>`).join('')}</div>`
  return byClass ? classesOf(reports).map(k => `<div class="sec">${head(o, ['TOPPERS', k.batch])}${block(k.cards, k.batch)}</div>`).join('') : `<div class="sec">${head(o, ['TOPPERS', String(reports.count)])}${block(reports.cards, '')}</div>`
}
export const subjectToppersHtml = (reports, o = {}, { byClass = false, n = 5, autoPrint = true } = {}) => page(`Subject toppers – ${o.title || ''}`, toppersBody(reports, o, byClass, n), '', autoPrint)

// ── 2. Class comparison: each class side by side ──
export function classComparison(reports) {
  const labels = reports.cards[0]?.subjects.map(s => s.label) || []
  return classesOf(reports).map(({ batch, cards }) => {
    const t = cards.map(c => c.total), p = cards.map(c => c.pct || 0)
    return {
      batch, n: cards.length, avg: avg(t), avgPct: r1(avg(p)), high: Math.max(...t), low: Math.min(...t), topper: [...cards].sort((a, b) => b.total - a.total)[0]?.name || '',
      qualified: cards.some(c => c.qualified) ? cards.filter(c => c.qualified?.ok).length : null,
      subjects: labels.map(l => ({ label: l, avg: avg(cards.map(c => c.subjects.find(s => s.label === l)?.marks ?? 0)), max: cards[0].subjects.find(s => s.label === l)?.max || 0 })),
    }
  })
}
function comparisonBody(reports, o) {
  const rows = classComparison(reports), labels = rows[0]?.subjects.map(s => s.label) || [], q = rows.some(r => r.qualified != null)
  const best = l => Math.max(...rows.map(r => r.subjects.find(s => s.label === l).avg))
  return `<div class="sec">${head(o, ['CLASSES', String(rows.length)])}<h2>Class comparison</h2>
<table><thead><tr><th class="l">Class</th><th>Students</th>${labels.map(l => `<th title="${esc(l)}">${esc(shortLabel(l))}<br><small>avg</small></th>`).join('')}<th>Avg total<br><small>/${reports.totalMax}</small></th><th>Avg %</th><th>High</th><th>Low</th>${q ? '<th>Qual.</th>' : ''}<th class="l" style="width:24%">Topper</th></tr></thead>
<tbody>${rows.map(r => `<tr><td class="l"><b>${esc(r.batch)}</b></td><td>${r.n}</td>${r.subjects.map(s => `<td style="${s.avg === best(s.label) && rows.length > 1 ? 'background:#dcfce7;font-weight:800' : ''}">${s.avg}</td>`).join('')}<td><b>${r.avg}</b></td><td>${r.avgPct}%</td><td>${r.high}</td><td>${r.low}</td>${q ? `<td>${r.qualified} / ${r.n}</td>` : ''}<td class="l" style="font-size:8pt">${esc(r.topper)}</td></tr>`).join('')}</tbody></table>
<div class="foot">Green = the best class average in that subject.</div></div>`
}
export const classComparisonHtml = (reports, o = {}, { autoPrint = true } = {}) => page(`Class comparison – ${o.title || ''}`, comparisonBody(reports, o), '', autoPrint)

// ── 3. Grade distribution: how many in each band, per class ──
export const BANDS = ['Outstanding', 'Very good', 'Good', 'Needs improvement', 'Needs urgent attention']
export function gradeDistribution(reports) {
  const labels = [...new Set(reports.cards.map(c => c.band?.label).filter(Boolean))]
  const order = [...BANDS.filter(b => labels.includes(b)), ...labels.filter(b => !BANDS.includes(b))]
  return { order, rows: classesOf(reports).map(({ batch, cards }) => ({ batch, n: cards.length, counts: order.map(b => cards.filter(c => c.band?.label === b).length) })) }
}
function gradesBody(reports, o) {
  const { order, rows } = gradeDistribution(reports), tot = order.map((_, i) => rows.reduce((a, r) => a + r.counts[i], 0))
  const color = b => reports.cards.find(c => c.band?.label === b)?.band || { bg: '#f1f5f9', color: '#334155' }
  return `<div class="sec">${head(o, ['GRADES', String(reports.count)])}<h2>Grade distribution (by total %)</h2>
<table><thead><tr><th class="l">Class</th><th>Students</th>${order.map(b => `<th style="background:${color(b).bg};color:${color(b).color}">${esc(b)}</th>`).join('')}</tr></thead>
<tbody>${rows.map(r => `<tr><td class="l"><b>${esc(r.batch)}</b></td><td>${r.n}</td>${r.counts.map(n => `<td>${n || ''}</td>`).join('')}</tr>`).join('')}<tr class="tot"><td class="l">All</td><td>${reports.count}</td>${tot.map(n => `<td>${n}</td>`).join('')}</tr></tbody></table>
${rows.map(r => `<div style="margin-top:6px;font-size:8.5pt"><b>${esc(r.batch)}</b><div style="display:flex;height:12px;border-radius:6px;overflow:hidden;margin-top:2px">${r.counts.map((n, i) => n ? `<i style="flex:${n};background:${color(order[i]).color}" title="${esc(order[i])} ${n}"></i>` : '').join('')}</div></div>`).join('')}</div>`
}
export const gradeDistributionHtml = (reports, o = {}, { autoPrint = true } = {}) => page(`Grade distribution – ${o.title || ''}`, gradesBody(reports, o), '', autoPrint)

// ── 4. Absentees: students of the list with no sheet ──
// absent: [{ name, gcc, batch, phone }]
function absentBody(absent, o) {
  const by = new Map(); absent.forEach(s => { const l = by.get(s.batch || '—') || []; l.push(s); by.set(s.batch || '—', l) })
  const groups = [...by].sort((a, b) => classOrder(a[0]) - classOrder(b[0]) || a[0].localeCompare(b[0]))
  return `<div class="sec">${head(o, ['ABSENT', String(absent.length)])}<h2>Absentees — no answer sheet</h2>
${groups.map(([b, l]) => `<h3 style="margin:8px 0 3px;color:#132a4f;font-size:10.5pt">${esc(b)} · ${l.length}</h3><table><thead><tr><th>#</th><th class="l">Name</th><th>GCC no.</th><th>Phone</th><th class="l">Reason / remark</th></tr></thead><tbody>${l.sort((x, y) => x.name.localeCompare(y.name)).map((s, i) => `<tr><td>${i + 1}</td><td class="l"><b>${esc(s.name)}</b></td><td>${esc(s.gcc || '')}</td><td>${esc(s.phone || '')}</td><td style="width:40%"></td></tr>`).join('')}</tbody></table>`).join('') || '<p>Every student has a sheet. 🎉</p>'}</div>`
}
export const absenteesHtml = (absent, o = {}, { autoPrint = true } = {}) => page(`Absentees – ${o.title || ''}`, absentBody(absent, o), '', autoPrint)

// ── 5. Result slips: 4 small slips on an A4 page, to cut and hand out ──
function slipsBody(reports, o) {
  const slip = c => `<div class="slip"><div class="sh"><b>${esc(o.institute || '')}</b><span>${esc(o.title || '')}${o.date ? ' · ' + esc(o.date) : ''}</span></div>
<div style="display:flex;gap:3mm">${c.photo ? `<img src="${esc(c.photo)}" alt="" style="width:15mm;height:18mm;object-fit:cover;border-radius:1mm;border:1px solid #132a4f">` : ''}<div class="sw" style="flex:1"><div><small>Name</small><b>${esc(c.name)}</b></div><div><small>Class</small><b>${esc(c.batch || '—')}</b></div><div><small>GCC</small><b>${esc(c.gcc || '—')}</b></div><div><small>Rank</small><b>${c.rank}/${c.of}${c.batchOf > 1 ? ` · class ${c.batchRank}/${c.batchOf}` : ''}</b></div></div></div>
<table><tr>${c.subjects.map(s => thSub(s.label)).join('')}<th>Total</th><th>%</th></tr><tr>${c.subjects.map(s => `<td>${r2(s.marks)}<small>/${s.max}</small></td>`).join('')}<td><b>${r2(c.total)}</b><small>/${c.max}</small></td><td><b>${c.pct ?? ''}</b></td></tr></table>
<div class="sf"><span>${c.qualified ? (c.qualified.ok ? '✅ Qualified' : '❌ Not qualified') : esc(c.band?.label || '')}</span><span>Parent's signature ____________</span></div></div>`
  const pages = []; for (let i = 0; i < reports.cards.length; i += 4) pages.push(reports.cards.slice(i, i + 4))
  return pages.map(p => `<div class="slips">${p.map(slip).join('')}</div>`).join('')
}
const SLIP_CSS = `.slips{display:grid;grid-template-rows:repeat(4,1fr);height:279mm;gap:0;page-break-after:always;break-after:page}.slips:last-child{page-break-after:auto}
.slip{border-bottom:1.2px dashed #94a3b8;padding:4mm 2mm;display:flex;flex-direction:column;gap:2mm}.sh{display:flex;justify-content:space-between;border-bottom:2px solid #132a4f;padding-bottom:1mm}.sh b{color:#132a4f;font-size:11pt}.sh span{font-size:8.5pt;color:#475569}
.sw{display:grid;grid-template-columns:2fr 1fr 1fr 1.4fr;gap:2mm}.sw small{display:block;font-size:6.5pt;color:#64748b;text-transform:uppercase;letter-spacing:.08em}.sw b{font-size:9.5pt}.slip table th,.slip table td{font-size:8.5pt;padding:2px 3px}.sf{display:flex;justify-content:space-between;font-size:8.5pt;margin-top:auto}`
export const resultSlipsHtml = (reports, o = {}, { autoPrint = true } = {}) => page(`Result slips – ${o.title || ''}`, slipsBody(reports, o), SLIP_CSS, autoPrint)

// ── 6. Mark register: class by class, every subject, rank and a signature column — for the notice board / file ──
function registerBody(reports, o) {
  const labels = reports.cards[0]?.subjects.map(s => s.label) || []
  return classesOf(reports).map(({ batch, cards }) => `<div class="sec">${head(o, ['REGISTER', batch])}<h2>Mark register — ${esc(batch)} (${cards.length})</h2>
<table><thead><tr><th>Class rank</th>${o.photos ? '<th>Photo</th>' : ''}<th class="l">Name</th><th>GCC no.</th>${labels.map(thSub).join('')}<th>Total</th><th>%</th><th>Overall rank</th><th style="width:22mm">Signature</th></tr></thead>
<tbody>${[...cards].sort((a, b) => a.batchRank - b.batchRank || a.name.localeCompare(b.name)).map(c => `<tr><td><b>${c.batchRank}</b></td>${o.photos ? `<td style="padding:1px">${c.photo ? `<img src="${esc(c.photo)}" alt="" style="width:9mm;height:11mm;object-fit:cover;border-radius:1mm;display:block;margin:auto">` : ''}</td>` : ''}<td class="l">${esc(c.name)}</td><td>${esc(c.gcc || '')}</td>${c.subjects.map(s => `<td>${r2(s.marks)}</td>`).join('')}<td><b>${r2(c.total)}</b></td><td>${c.pct ?? ''}</td><td>${c.rank}</td><td></td></tr>`).join('')}</tbody></table>
<div class="sig" style="position:static;margin-top:18mm"><div>Class teacher</div><div>Exam controller</div><div>Principal</div></div></div>`).join('')
}
export const markRegisterHtml = (reports, o = {}, { autoPrint = true } = {}) => page(`Mark register – ${o.title || ''}`, registerBody(reports, o), '', autoPrint)

// ── the RESULT PACK: several printouts in one print, each starting on a new page ──
// parts: any of 'comparison', 'grades', 'toppers', 'register', 'absent', 'slips'
export function resultPackHtml(reports, o = {}, { parts = ['comparison', 'grades', 'toppers', 'register', 'absent'], absent = [], byClass = true, n = 5, autoPrint = true } = {}) {
  const make = { comparison: () => comparisonBody(reports, o), grades: () => gradesBody(reports, o), toppers: () => toppersBody(reports, o, byClass, n), register: () => registerBody(reports, o), absent: () => absentBody(absent, o), slips: () => `<div class="sec">${slipsBody(reports, o)}</div>` }
  return page(`Result pack – ${o.title || ''}`, parts.filter(p => make[p]).map(p => make[p]()).join(''), SLIP_CSS, autoPrint)
}
