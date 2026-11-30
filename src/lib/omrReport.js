// omrReport.js — subject-wise report cards from checked OMR sheets (pure; the printable HTML is built here too).
// Input: the checker's rows [{ who, result }] (result from omrCheck.scoreSheet) plus the roster, so each card knows the student's name, GCC and batch.

import { studentIndex } from './omrMarks.js'
import { rollFromGcc } from './omrSheet.js'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const r1 = n => Math.round(n * 10) / 10
const r2 = n => Math.round(n * 100) / 100

// How good is a percentage? (the same words on every card)
export function band(pct) {
  if (pct == null) return { label: '—', color: '#64748b', bg: '#f1f5f9' }
  if (pct >= 85) return { label: 'Outstanding', color: '#166534', bg: '#dcfce7' }
  if (pct >= 70) return { label: 'Very good', color: '#15803d', bg: '#ecfdf3' }
  if (pct >= 55) return { label: 'Good', color: '#a16207', bg: '#fef9c3' }
  if (pct >= 40) return { label: 'Needs improvement', color: '#c2410c', bg: '#ffedd5' }
  return { label: 'Needs urgent attention', color: '#b91c1c', bg: '#fee2e2' }
}

// Highest possible marks of each section: its questions × the marks of a right answer.
export function sectionMax(sections, marks) {
  const base = new Map()
  for (const s of sections || []) { const k = s.label; base.set(k, (base.get(k) || 0) + (Number(s.q) || 0) * (marks?.by?.[k]?.right ?? marks?.right ?? 1)) }
  return base
}

// rows: [{ who, result }] · roster: the student list · sections: [{ label, q }] · marks: { right, wrong, by? }
// → { cards: [...] best first, classAvg: {label: n}, top: {label: n}, count }
export function buildReports({ rows, roster, sections, marks }) {
  const find = studentIndex(roster || []), max = sectionMax(sections, marks), labels = [...max.keys()]
  const seen = new Set(), list = []
  for (const r of rows || []) {
    const st = find(r.who)
    if (st) { if (seen.has(st.id)) continue; seen.add(st.id) }
    list.push({ st, who: r.who, result: r.result })
  }
  const totalMax = [...max.values()].reduce((a, b) => a + b, 0)
  const avg = {}, top = {}
  for (const l of labels) { const v = list.map(x => x.result.sections.find(s => s.label === l)?.marks ?? 0); avg[l] = list.length ? r2(v.reduce((a, b) => a + b, 0) / list.length) : 0; top[l] = list.length ? Math.max(...v) : 0 }
  const cards = list.map(({ st, who, result }) => {
    const subs = labels.map(l => {
      const s = result.sections.find(x => x.label === l) || { right: 0, wrong: 0, blank: 0, marks: 0, q: 0 }, m = max.get(l) || 0
      const pct = m ? r1((Math.max(0, s.marks) / m) * 100) : null
      return { label: l, q: s.q, right: s.right, wrong: s.wrong, blank: s.blank, attempted: s.right + s.wrong, marks: s.marks, max: m, pct, avg: avg[l], top: top[l], band: band(pct) }
    })
    const total = r2(subs.reduce((a, s) => a + s.marks, 0)), pct = totalMax ? r1((Math.max(0, total) / totalMax) * 100) : null
    const ranked = subs.filter(s => s.pct != null && s.q > 0)
    const sorted = [...ranked].sort((a, b) => b.pct - a.pct)
    const strongest = ranked.length > 1 ? sorted.filter(s => s.pct === sorted[0].pct).map(s => s.label) : []
    const weakest = ranked.length > 1 ? sorted.filter(s => s.pct === sorted[sorted.length - 1].pct).map(s => s.label) : []
    return {
      name: st?.name || String(who || '').replace(/\s*\[\d+\]\s*$/, ''), gcc: st?.gcc || '', roll: st ? rollFromGcc(st.gcc).roll : (/^\d+$/.test(String(who)) ? String(who) : ''), batch: st?.batch || '', phone: st?.phone || '', matched: !!st,
      subjects: subs, total, max: totalMax, pct, band: band(pct), right: result.right, wrong: result.wrong, blank: result.blank, attempted: result.attempted,
      status: result.status, strongest: strongest.length === ranked.length ? [] : strongest, weakest: weakest.length === ranked.length ? [] : weakest,
    }
  })
  cards.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
  cards.forEach((c, i) => { c.rank = i && cards[i - 1].total === c.total ? cards[i - 1].rank : i + 1; c.of = cards.length })
  return { cards, classAvg: avg, top, count: cards.length, totalMax }
}

// ── printable HTML ────────────────────────────────────────────────────────────────────────────────────────────────────────
const CSS = accent => `
@page{size:A4;margin:10mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:0;font-size:10.5pt}
.pg{page-break-after:always;break-after:page;min-height:275mm;position:relative}.pg:last-child{page-break-after:auto;break-after:auto}
.hd{display:flex;align-items:center;gap:12px;border-top:5px solid ${accent};border-bottom:1.5px solid ${accent};padding:8px 2px;margin-bottom:10px}
.hd .ti{flex:1}.hd .in{font-size:17pt;font-weight:800;color:${accent};line-height:1.15}.hd .ex{font-size:10.5pt;font-weight:700;margin-top:2px}.hd .dt{font-size:9pt;color:#555;margin-top:1px}
.hd .badge{background:${accent};color:#fff;border-radius:10px;padding:7px 14px;text-align:center;font-weight:800;font-size:14pt;line-height:1.1}.hd .badge small{display:block;font-size:7.5pt;font-weight:600;letter-spacing:.12em;opacity:.85}
h2{margin:0 0 6px;font-size:12pt;color:${accent};letter-spacing:.02em}
.who{display:grid;grid-template-columns:1.6fr 1fr 1fr 1fr;gap:8px;margin-bottom:10px}.who div{border:1px solid #cfd6e3;border-radius:8px;padding:6px 10px;background:#f8fafc}.who small{display:block;font-size:7.5pt;letter-spacing:.1em;text-transform:uppercase;color:#64748b;font-weight:700}.who b{font-size:12.5pt;color:#0b1e3d}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #b8c1d1;padding:4px 6px;text-align:center;font-size:9.5pt}th{background:#eef2f8;color:${accent};font-size:8.5pt}td.l,th.l{text-align:left}
tr.tot td{background:#f1f5f9;font-weight:800}
.bar{height:9px;background:#e5e9f0;border-radius:99px;position:relative;overflow:hidden}.bar i{display:block;height:100%;border-radius:99px}.bar u{position:absolute;top:-1px;bottom:-1px;width:2px;background:#111;opacity:.6}
.pill{display:inline-block;border-radius:99px;padding:1px 8px;font-size:8pt;font-weight:700}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}.box{border:1px solid #cfd6e3;border-radius:8px;padding:8px 10px}.box h3{margin:0 0 4px;font-size:9.5pt;color:${accent}}
.grid{margin-top:10px}.grid .sj{font-size:8pt;font-weight:700;color:#475569;margin:5px 0 2px}.cells{display:flex;flex-wrap:wrap;gap:2px}.cells span{width:16px;height:16px;border-radius:3px;font-size:6.5pt;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700}
.r{background:#16a34a}.w{background:#dc2626}.b{background:#cbd5e1;color:#475569!important}.n{background:#fff;border:1px dashed #cbd5e1;color:#94a3b8!important}
.sig{display:flex;gap:30px;position:absolute;left:0;right:0;bottom:6mm}.sig div{flex:1;border-top:1.2px solid #222;padding-top:3px;text-align:center;font-size:8.5pt;color:#333}
.foot{font-size:8pt;color:#64748b;margin-top:8px}
.legend{font-size:8pt;color:#475569;margin-top:6px;display:flex;gap:12px;flex-wrap:wrap}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;vertical-align:-1px;margin-right:3px}`

const head = (o, badge) => `<div class="hd"><div class="ti"><div class="in">${esc(o.institute || 'Mission Sainik 2027')}</div><div class="ex">${esc(o.title || 'Test report')}</div><div class="dt">${esc(o.date || '')}</div></div>${badge ? `<div class="badge"><small>${esc(badge[0])}</small>${esc(badge[1])}</div>` : ''}</div>`

function cardHtml(c, o) {
  const rows = c.subjects.map(s => `<tr><td class="l"><b>${esc(s.label)}</b></td><td>${s.q}</td><td style="color:#15803d;font-weight:700">${s.right}</td><td style="color:#b91c1c;font-weight:700">${s.wrong}</td><td>${s.blank}</td><td><b>${r2(s.marks)}</b></td><td>${s.max}</td><td><b>${s.pct ?? '—'}${s.pct != null ? '%' : ''}</b></td>
    ${o.classAvg ? `<td>${s.avg}</td><td>${s.top}</td>` : ''}
    <td style="width:26mm"><div class="bar"><i style="width:${Math.max(0, Math.min(100, s.pct || 0))}%;background:${s.band.color}"></i>${o.classAvg && s.max ? `<u style="left:${Math.max(0, Math.min(100, (s.avg / s.max) * 100))}%" title="Class average"></u>` : ''}</div></td>
    <td><span class="pill" style="background:${s.band.bg};color:${s.band.color}">${esc(s.band.label)}</span></td></tr>`).join('')
  const grid = o.grid ? `<div class="grid"><h2>Question by question</h2>${(() => { let n = 0; return c.subjects.map(s => `<div class="sj">${esc(s.label)}</div><div class="cells">${Array.from({ length: s.q }, () => { n++; const st = c.status?.[n - 1]; return `<span class="${st === 'right' ? 'r' : st === 'wrong' ? 'w' : st === 'blank' ? 'b' : 'n'}">${n}</span>` }).join('')}</div>`).join('') })()}
    <div class="legend"><span><i class="r"></i>right</span><span><i class="w"></i>wrong</span><span><i class="b"></i>not attempted</span></div></div>` : ''
  return `<div class="pg">${head(o, ['RANK', `${c.rank} / ${c.of}`])}
<div class="who"><div><small>Student</small><b>${esc(c.name)}</b></div><div><small>GCC no.</small><b>${esc(c.gcc || '—')}</b></div><div><small>Batch</small><b>${esc(c.batch || '—')}</b></div><div><small>Total</small><b>${r2(c.total)} / ${c.max}</b> <span class="pill" style="background:${c.band.bg};color:${c.band.color}">${c.pct ?? '—'}%</span></div></div>
<h2>Subject-wise performance</h2>
<table><thead><tr><th class="l">Subject</th><th>Questions</th><th>Right</th><th>Wrong</th><th>Not attempted</th><th>Marks</th><th>Out of</th><th>%</th>${o.classAvg ? '<th>Class avg</th><th>Topper</th>' : ''}<th>Progress${o.classAvg ? ' <small>(| = class avg)</small>' : ''}</th><th>Remark</th></tr></thead>
<tbody>${rows}<tr class="tot"><td class="l">Total</td><td>${c.subjects.reduce((a, s) => a + s.q, 0)}</td><td>${c.right}</td><td>${c.wrong}</td><td>${c.blank}</td><td>${r2(c.total)}</td><td>${c.max}</td><td>${c.pct ?? '—'}%</td>${o.classAvg ? '<td></td><td></td>' : ''}<td></td><td><span class="pill" style="background:${c.band.bg};color:${c.band.color}">${esc(c.band.label)}</span></td></tr></tbody></table>
<div class="two">
 <div class="box"><h3>💪 Strongest</h3>${c.strongest.length ? esc(c.strongest.join(', ')) : 'Even across subjects'}</div>
 <div class="box"><h3>🎯 Needs the most work</h3>${c.weakest.length ? esc(c.weakest.join(', ')) : 'Even across subjects'}</div>
</div>
${grid}
<div class="foot">Marks: ${esc(o.marksNote || '')}. “Not attempted” = left blank. A question with two bubbles marked counts as wrong.${c.matched ? '' : ' · This sheet could not be matched to a student record.'}</div>
<div class="sig"><div>Class teacher</div><div>Principal</div><div>Parent / guardian</div></div></div>`
}

// o: { institute, title, date, marksNote, classAvg (bool), grid (bool) }
export function reportCardsHtml(reports, o = {}, { autoPrint = true, accent = '#132a4f' } = {}) {
  const opt = { ...o, classAvg: o.classAvg !== false && reports.count > 1, grid: o.grid !== false }
  return `<!doctype html><html><head><meta charset="utf-8"><title>Report cards – ${esc(o.title || '')}</title><style>${CSS(accent)}</style></head><body>${reports.cards.map(c => cardHtml(c, opt)).join('')}${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>' : ''}</body></html>`
}

// One page for the whole class: rank, name, each subject, total, % and the class average row.
export function classSummaryHtml(reports, o = {}, { autoPrint = true, accent = '#132a4f' } = {}) {
  const labels = reports.cards[0]?.subjects.map(s => s.label) || []
  const rows = reports.cards.map(c => `<tr><td>${c.rank}</td><td class="l"><b>${esc(c.name)}</b></td><td>${esc(c.roll || c.gcc || '')}</td><td class="l">${esc(c.batch)}</td>${c.subjects.map(s => `<td style="background:${s.band.bg}">${r2(s.marks)}</td>`).join('')}<td><b>${r2(c.total)}</b></td><td>${c.pct ?? '—'}%</td></tr>`).join('')
  const avg = `<tr class="tot"><td></td><td class="l">Class average</td><td></td><td></td>${labels.map(l => `<td>${reports.classAvg[l]}</td>`).join('')}<td>${r2(reports.cards.reduce((a, c) => a + c.total, 0) / Math.max(1, reports.count))}</td><td>${r1(reports.cards.reduce((a, c) => a + (c.pct || 0), 0) / Math.max(1, reports.count))}%</td></tr>
    <tr class="tot"><td></td><td class="l">Highest</td><td></td><td></td>${labels.map(l => `<td>${reports.top[l]}</td>`).join('')}<td>${reports.cards[0]?.total ?? ''}</td><td></td></tr>
    <tr class="tot"><td></td><td class="l">Maximum</td><td></td><td></td>${reports.cards[0]?.subjects.map(s => `<td>${s.max}</td>`).join('') || ''}<td>${reports.totalMax}</td><td></td></tr>`
  return `<!doctype html><html><head><meta charset="utf-8"><title>Class summary – ${esc(o.title || '')}</title><style>${CSS(accent)}table{font-size:9pt}th,td{padding:3px 5px}tr{page-break-inside:avoid}thead{display:table-header-group}</style></head><body>
${head(o, ['SHEETS', String(reports.count)])}<h2>Class summary — subject-wise marks</h2>
<table><thead><tr><th>Rank</th><th class="l">Student</th><th>Roll</th><th class="l">Batch</th>${labels.map(l => `<th>${esc(l)}</th>`).join('')}<th>Total</th><th>%</th></tr></thead><tbody>${rows}${avg}</tbody></table>
<div class="foot">${esc(o.marksNote || '')}</div>${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>' : ''}</body></html>`
}
