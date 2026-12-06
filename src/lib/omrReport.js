// omrReport.js — subject-wise report cards from checked OMR sheets (pure; the printable HTML is built here too).
// Input: the checker's rows [{ who, result }] (result from omrCheck.scoreSheet) plus the roster, so each card knows the student's name, GCC and batch.

import { studentIndex } from './omrMarks.js'
import { rollFromGcc } from './omrSheet.js'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const r1 = n => Math.round(n * 10) / 10
const r2 = n => Math.round(n * 100) / 100
// short subject names for wide tables, so a table with every subject fits the A4 page (full name in the tooltip)
const SHORT = { 'mathematics': 'Maths', 'general knowledge': 'GK', 'english grammar': 'Grammar', 'english language': 'English', 'vocabulary': 'Vocab', 'mental ability': 'Mental Ab.', 'social science': 'Soc. Sci.' }
export const shortLabel = l => SHORT[String(l || '').trim().toLowerCase()] || String(l || '')
const thSub = l => `<th title="${esc(l)}">${esc(shortLabel(l))}</th>`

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

// Earlier results of each student from the saved Mock marks (rows of mock_test_results of this series), before the current test.
// → Map(student id → [{ no, label, pct }] oldest first)
export function historyFor(saved, roster, { series, testNo }) {
  const nk = s => String(s || '').toLowerCase().replace(/[^a-z]/g, ''), gk = s => String(s || '').replace(/\D/g, '').replace(/^0+/, '')
  const byG = new Map(), byN = new Map()
  for (const s of roster || []) { if (gk(s.gcc)) byG.set(gk(s.gcc), s); if (nk(s.name)) byN.set(nk(s.name), s) }
  const out = new Map()
  for (const r of saved || []) {
    if (r.series !== series || Number(r.test_no) >= Number(testNo) || !(Number(r.max_total) > 0)) continue
    const st = (gk(r.gcc_no) && byG.get(gk(r.gcc_no))) || byN.get(nk(r.student_name)); if (!st) continue
    const list = out.get(st.id) || []; list.push({ no: Number(r.test_no), label: r.test_name || `T${r.test_no}`, pct: r1((Number(r.total) / Number(r.max_total)) * 100) }); out.set(st.id, list)
  }
  for (const l of out.values()) l.sort((a, b) => a.no - b.no)
  return out
}

// rows: [{ who, result }] · roster: the student list · sections: [{ label, q }] · marks: { right, wrong, by? }
// cutoffs: { total: 40, section: 30 } (percent; blank = none) · history: from historyFor · test: { no, id } (for the progress line)
// → { cards: [...] best first, classAvg: {label: n}, top: {label: n}, count }
export function buildReports({ rows, roster, sections, marks, cutoffs = {}, history = null, test = null }) {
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
      id: st?.id ?? null, name: st?.name || String(who || '').replace(/\s*\[\d+\]\s*$/, ''), gcc: st?.gcc || '', roll: st ? rollFromGcc(st.gcc).roll : (/^\d+$/.test(String(who)) ? String(who) : ''), batch: st?.batch || '', phone: st?.phone || '', matched: !!st,
      subjects: subs, total, max: totalMax, pct, band: band(pct), right: result.right, wrong: result.wrong, blank: result.blank, attempted: result.attempted,
      status: result.status, strongest: strongest.length === ranked.length ? [] : strongest, weakest: weakest.length === ranked.length ? [] : weakest,
    }
  })
  cards.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))
  cards.forEach((c, i) => { c.rank = i === 0 ? 1 : cards[i - 1].total === c.total ? cards[i - 1].rank : cards[i - 1].rank + 1; c.of = cards.length })   // dense: ties share a rank and the next score gets the very next rank (1, 1, 2 — never 1, 1, 3)
  // percentile (share of the group scoring below, ties counted half) and the rank inside the batch
  cards.forEach(c => { const below = cards.filter(x => x.total < c.total).length, same = cards.filter(x => x.total === c.total).length; c.percentile = Math.round(((below + same / 2) / Math.max(1, cards.length)) * 1000) / 10 })
  const perBatch = new Map(); cards.forEach(c => { const l = perBatch.get(c.batch) || []; l.push(c); perBatch.set(c.batch, l) })
  for (const l of perBatch.values()) l.forEach((c, i) => { c.batchRank = i === 0 ? 1 : l[i - 1].total === c.total ? l[i - 1].batchRank : l[i - 1].batchRank + 1; c.batchOf = l.length })
  // qualifying: the overall percentage and (if set) every subject's percentage must reach the cut-off
  const ct = Number(cutoffs.total), cs = Number(cutoffs.section), haveCut = (cutoffs.total !== '' && cutoffs.total != null && !Number.isNaN(ct)) || (cutoffs.section !== '' && cutoffs.section != null && !Number.isNaN(cs))
  if (haveCut) for (const c of cards) {
    const why = []
    if (cutoffs.total !== '' && cutoffs.total != null && !Number.isNaN(ct) && (c.pct ?? 0) < ct) why.push(`Total ${c.pct ?? 0}% is below ${ct}%`)
    if (cutoffs.section !== '' && cutoffs.section != null && !Number.isNaN(cs)) for (const s of c.subjects) if (s.q > 0 && (s.pct ?? 0) < cs) why.push(`${s.label} ${s.pct ?? 0}% is below ${cs}%`)
    c.qualified = { ok: why.length === 0, reasons: why }
  }
  // progress across tests (needs the saved Mock marks of the earlier tests)
  if (history) for (const c of cards) {
    const prev = c.id != null ? history.get(c.id) : null
    if (prev?.length) { c.trend = { points: [...prev, { no: test?.no ?? 9999, label: test?.id || 'This test', pct: c.pct ?? 0 }], delta: r1((c.pct ?? 0) - prev[prev.length - 1].pct), last: prev[prev.length - 1].label } }
  }
  return { cards, classAvg: avg, top, count: cards.length, totalMax, cutoffs: haveCut }
}

// ── printable HTML ────────────────────────────────────────────────────────────────────────────────────────────────────────
const CSS = accent => `
@page{size:A4;margin:8mm}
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
.whorow{display:flex;gap:10px;align-items:stretch;margin-bottom:10px}.whorow .who{flex:1;margin-bottom:0}.ph{width:24mm;height:29mm;object-fit:cover;border-radius:2mm;border:1.5px solid ${accent};flex:none}.tph{width:9mm;height:11mm;object-fit:cover;border-radius:1mm;display:block;margin:auto}
.legend{font-size:8pt;color:#475569;margin-top:6px;display:flex;gap:12px;flex-wrap:wrap}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;vertical-align:-1px;margin-right:3px}`

const head = (o, badge) => `<div class="hd"><div class="ti"><div class="in">${esc(o.institute || 'Mission Sainik 2027')}</div><div class="ex">${esc(o.title || 'Test report')}</div><div class="dt">${esc(o.date || '')}</div></div>${badge ? `<div class="badge"><small>${esc(badge[0])}</small>${esc(badge[1])}</div>` : ''}</div>`

// a small line chart of the percentage in each test, oldest to this one
function trendHtml(t) {
  const pts = t.points, W = 360, H = 70, px = i => 14 + (pts.length === 1 ? 0 : (i * (W - 28)) / (pts.length - 1)), py = v => H - 12 - (Math.max(0, Math.min(100, v)) / 100) * (H - 26)
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${px(i).toFixed(1)},${py(p.pct).toFixed(1)}`).join(' ')
  const up = t.delta > 0, flat = t.delta === 0
  return `<div class="box" style="margin-top:10px"><h3>📈 Progress across tests <span class="pill" style="background:${flat ? '#f1f5f9' : up ? '#dcfce7' : '#fee2e2'};color:${flat ? '#475569' : up ? '#166534' : '#b91c1c'}">${flat ? '＝ same as' : up ? '▲ +' + t.delta + '% vs' : '▼ ' + t.delta + '% vs'} ${esc(t.last)}</span></h3>
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:${H}px"><line x1="14" x2="${W - 14}" y1="${py(40)}" y2="${py(40)}" stroke="#e2e8f0" stroke-dasharray="3 3"/><path d="${path}" fill="none" stroke="#132a4f" stroke-width="2"/>
    ${pts.map((p, i) => `<circle cx="${px(i)}" cy="${py(p.pct)}" r="3.4" fill="${i === pts.length - 1 ? '#c58b00' : '#132a4f'}"/><text x="${px(i)}" y="${py(p.pct) - 6}" font-size="8" text-anchor="middle" fill="#334155">${p.pct}</text><text x="${px(i)}" y="${H - 1}" font-size="7" text-anchor="middle" fill="#64748b">${esc(String(p.label).replace(/^PMT-?/i, 'T'))}</text>`).join('')}</svg></div>`
}

function cardHtml(c, o) {
  const rows = c.subjects.map(s => `<tr><td class="l"><b>${esc(s.label)}</b></td><td>${s.q}</td><td style="color:#15803d;font-weight:700">${s.right}</td><td style="color:#b91c1c;font-weight:700">${s.wrong}</td><td>${s.blank}</td><td><b>${r2(s.marks)}</b></td><td>${s.max}</td><td><b>${s.pct ?? '—'}${s.pct != null ? '%' : ''}</b></td>
    ${o.classAvg ? `<td>${s.avg}</td><td>${s.top}</td>` : ''}
    <td style="width:26mm"><div class="bar"><i style="width:${Math.max(0, Math.min(100, s.pct || 0))}%;background:${s.band.color}"></i>${o.classAvg && s.max ? `<u style="left:${Math.max(0, Math.min(100, (s.avg / s.max) * 100))}%" title="Class average"></u>` : ''}</div></td>
    <td><span class="pill" style="background:${s.band.bg};color:${s.band.color}">${esc(s.band.label)}</span></td></tr>`).join('')
  const grid = o.grid ? `<div class="grid"><h2>Question by question</h2>${(() => { let n = 0; return c.subjects.map(s => `<div class="sj">${esc(s.label)}</div><div class="cells">${Array.from({ length: s.q }, () => { n++; const st = c.status?.[n - 1]; return `<span class="${st === 'right' ? 'r' : st === 'wrong' ? 'w' : st === 'blank' ? 'b' : 'n'}">${n}</span>` }).join('')}</div>`).join('') })()}
    <div class="legend"><span><i class="r"></i>right</span><span><i class="w"></i>wrong</span><span><i class="b"></i>not attempted</span></div></div>` : ''
  return `<div class="pg">${head(o, ['RANK', `${c.rank} / ${c.of}`])}
${c.photo ? `<div class="whorow"><img class="ph" src="${esc(c.photo)}" alt="">` : ''}<div class="who"><div><small>Student</small><b>${esc(c.name)}</b></div><div><small>GCC no.</small><b>${esc(c.gcc || '—')}</b></div><div><small>Batch${c.batchOf > 1 ? ' rank' : ''}</small><b>${esc(c.batch || '—')}</b>${c.batchOf > 1 ? ` <span class="pill" style="background:#eef2f8;color:#132a4f">${c.batchRank} / ${c.batchOf}</span>` : ''}</div><div><small>Total</small><b>${r2(c.total)} / ${c.max}</b> <span class="pill" style="background:${c.band.bg};color:${c.band.color}">${c.pct ?? '—'}%</span></div></div>${c.photo ? '</div>' : ''}
<h2>Subject-wise performance</h2>
<table><thead><tr><th class="l">Subject</th><th>Questions</th><th>Right</th><th>Wrong</th><th>Not attempted</th><th>Marks</th><th>Out of</th><th>%</th>${o.classAvg ? '<th>Class avg</th><th>Topper</th>' : ''}<th>Progress${o.classAvg ? ' <small>(| = class avg)</small>' : ''}</th><th>Remark</th></tr></thead>
<tbody>${rows}<tr class="tot"><td class="l">Total</td><td>${c.subjects.reduce((a, s) => a + s.q, 0)}</td><td>${c.right}</td><td>${c.wrong}</td><td>${c.blank}</td><td>${r2(c.total)}</td><td>${c.max}</td><td>${c.pct ?? '—'}%</td>${o.classAvg ? '<td></td><td></td>' : ''}<td></td><td><span class="pill" style="background:${c.band.bg};color:${c.band.color}">${esc(c.band.label)}</span></td></tr></tbody></table>
${c.qualified ? `<div class="box" style="margin-top:10px;border-color:${c.qualified.ok ? '#86efac' : '#fca5a5'};background:${c.qualified.ok ? '#f0fdf4' : '#fef2f2'}"><h3 style="color:${c.qualified.ok ? '#166534' : '#b91c1c'}">${c.qualified.ok ? '✅ Qualified — reached every cut-off' : '❌ Not qualified'}</h3>${c.qualified.ok ? 'Total and every subject are at or above the cut-off.' : esc(c.qualified.reasons.join(' · '))}</div>` : ''}
<div class="two">
 <div class="box"><h3>💪 Strongest</h3>${c.strongest.length ? esc(c.strongest.join(', ')) : 'Even across subjects'}</div>
 <div class="box"><h3>🎯 Needs the most work</h3>${c.weakest.length ? esc(c.weakest.join(', ')) : 'Even across subjects'}</div>
</div>
${c.trend ? trendHtml(c.trend) : ''}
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
  const rows = reports.cards.map(c => `<tr><td>${c.rank}</td><td class="l"><b>${esc(c.name)}</b></td><td>${esc(c.roll || c.gcc || '')}</td><td class="l">${esc(c.batch)}</td>${c.subjects.map(s => `<td style="background:${s.band.bg}">${r2(s.marks)}</td>`).join('')}<td><b>${r2(c.total)}</b></td><td>${c.pct ?? '—'}%</td>${reports.cutoffs ? `<td style="font-weight:800;color:${c.qualified?.ok ? '#166534' : '#b91c1c'}">${c.qualified?.ok ? 'Qualified' : 'No'}</td>` : ''}${reports.cards.some(x => x.trend) ? `<td>${c.trend ? (c.trend.delta > 0 ? '▲ +' : c.trend.delta < 0 ? '▼ ' : '＝ ') + c.trend.delta : ''}</td>` : ''}</tr>`).join('')
  const avg = `<tr class="tot"><td></td><td class="l">Class average</td><td></td><td></td>${labels.map(l => `<td>${reports.classAvg[l]}</td>`).join('')}<td>${r2(reports.cards.reduce((a, c) => a + c.total, 0) / Math.max(1, reports.count))}</td><td>${r1(reports.cards.reduce((a, c) => a + (c.pct || 0), 0) / Math.max(1, reports.count))}%</td></tr>
    <tr class="tot"><td></td><td class="l">Highest</td><td></td><td></td>${labels.map(l => `<td>${reports.top[l]}</td>`).join('')}<td>${reports.cards[0]?.total ?? ''}</td><td></td></tr>
    <tr class="tot"><td></td><td class="l">Maximum</td><td></td><td></td>${reports.cards[0]?.subjects.map(s => `<td>${s.max}</td>`).join('') || ''}<td>${reports.totalMax}</td><td></td></tr>`
  return `<!doctype html><html><head><meta charset="utf-8"><title>Class summary – ${esc(o.title || '')}</title><style>${CSS(accent)}table{font-size:8.8pt}th,td{padding:3px 4px}th{white-space:normal;line-height:1.15}tr{page-break-inside:avoid}thead{display:table-header-group}</style></head><body>
${head(o, ['SHEETS', String(reports.count)])}<h2>Class summary — subject-wise marks</h2>
<table><thead><tr><th>Rank</th><th class="l">Student</th><th>Roll</th><th class="l">Batch</th>${labels.map(thSub).join('')}<th>Total</th><th>%</th>${reports.cutoffs ? '<th>Result</th>' : ''}${reports.cards.some(c => c.trend) ? '<th>vs last</th>' : ''}</tr></thead><tbody>${rows}${avg}</tbody></table>
<div class="foot">${esc(o.marksNote || '')}</div>${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>' : ''}</body></html>`
}

// The merit list: rank, name, roll, batch, total, percentage, percentile and (when cut-offs are set) whether the student qualified.
export function meritListHtml(reports, o = {}, { autoPrint = true, accent = '#132a4f' } = {}) {
  const cut = reports.cutoffs, qn = reports.cards.filter(c => c.qualified?.ok).length
  const rows = reports.cards.map(c => `<tr style="${c.qualified && !c.qualified.ok ? 'color:#7f1d1d' : ''}"><td><b>${c.rank}</b></td>${o.photos ? `<td style="padding:1px">${c.photo ? `<img class="tph" src="${esc(c.photo)}" alt="">` : ''}</td>` : ''}<td class="l"><b>${esc(c.name)}</b></td><td>${esc(c.roll || c.gcc || '')}</td><td class="l">${esc(c.batch)}</td><td>${c.batchOf > 1 ? c.batchRank + ' / ' + c.batchOf : ''}</td><td><b>${r2(c.total)}</b> / ${c.max}</td><td>${c.pct ?? '—'}%</td><td>${c.percentile}</td>${cut ? `<td style="font-weight:800;color:${c.qualified?.ok ? '#166534' : '#b91c1c'}">${c.qualified?.ok ? 'Qualified' : 'Not qualified'}</td>` : ''}</tr>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Merit list – ${esc(o.title || '')}</title><style>${CSS(accent)}table{font-size:9.5pt}th,td{padding:4px 6px}tr{page-break-inside:avoid}thead{display:table-header-group}</style></head><body>
${head(o, ['MERIT LIST', cut ? `${qn} / ${reports.count}` : String(reports.count)])}<h2>Merit list</h2>
<table><thead><tr><th>Rank</th>${o.photos ? '<th>Photo</th>' : ''}<th class="l">Name</th><th>Roll</th><th class="l">Batch</th><th>Batch rank</th><th>Marks</th><th>%</th><th>Percentile</th>${cut ? '<th>Result</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>
<div class="foot">${esc(o.marksNote || '')}${cut && o.cutText ? ' · ' + esc(o.cutText) : ''}. Percentile = share of the group that scored below the student (ties count half).</div>
<div class="sig" style="position:static;margin-top:30mm"><div>Exam controller</div><div>Principal</div></div>${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>' : ''}</body></html>`
}

// ── by class: one section per class (Achiever, Champion, Leader …), each with its class rank, class average and topper ──
const CLASS_ORDER = ['achiever', 'champion', 'leader']
const classOrder = b => { const i = CLASS_ORDER.findIndex(k => String(b || '').toLowerCase().startsWith(k)); return i < 0 ? 9 : i }
// the cards of one class as a report of their own: rank = class rank, overall rank kept as overall
export function reportsByClass(reports) {
  const by = new Map(); reports.cards.forEach(c => { const l = by.get(c.batch || '—') || []; l.push(c); by.set(c.batch || '—', l) })
  return [...by].sort((a, b) => classOrder(a[0]) - classOrder(b[0]) || a[0].localeCompare(b[0])).map(([batch, list]) => {
    const labels = list[0]?.subjects.map(x => x.label) || [], classAvg = {}, top = {}
    for (const l of labels) { const v = list.map(c => c.subjects.find(x => x.label === l)?.marks ?? 0); classAvg[l] = r2(v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)); top[l] = Math.max(...v) }
    const cards = list.map(c => ({ ...c, overall: c.rank, rank: c.batchRank, batchRank: c.rank, batchOf: reports.count }))   // the merit list's 2nd rank column shows the overall rank
    return { batch, report: { ...reports, cards, classAvg, top, count: cards.length } }
  })
}
const bodyOf = html => html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>')).replace(/<script>[\s\S]*?<\/script>/g, '')
const styleOf = html => html.slice(html.indexOf('<style>') + 7, html.indexOf('</style>'))
// class summary / merit list with every class on its own page(s)
export function byClassHtml(kind, reports, o = {}, { autoPrint = true, accent = '#132a4f' } = {}) {
  const make = kind === 'merit' ? meritListHtml : classSummaryHtml
  const parts = reportsByClass(reports).map(({ batch, report }, i) => {
    const html = make(report, { ...o, title: `${o.title || ''} · ${batch}` }, { autoPrint: false, accent })
    const body = bodyOf(html).replace('<th>Batch rank</th>', '<th>Overall rank</th>').replace(/<h2>([^<]*)<\/h2>/, `<h2>$1 — ${esc(batch)} (${report.count} students · class rank)</h2>`)
    return { style: styleOf(html), body: `<section style="${i ? 'page-break-before:always' : ''}">${body}</section>` }
  })
  return `<!doctype html><html><head><meta charset="utf-8"><title>${kind === 'merit' ? 'Merit list' : 'Class summary'} by class – ${esc(o.title || '')}</title><style>${parts[0]?.style || ''}</style></head><body>${parts.map(p => p.body).join('')}${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>' : ''}</body></html>`
}

// ── print filters: which students go into a printout ──
// f: { cls: '' | class name, result: '' | 'qualified' | 'not', top: number (0 = all), byClass } — ranks stay as computed for everyone
export function filterReports(reports, f = {}) {
  let cards = reports.cards
  if (f.cls) cards = cards.filter(c => (c.batch || '—') === f.cls)
  if (f.result === 'qualified') cards = cards.filter(c => c.qualified?.ok)
  if (f.result === 'not') cards = cards.filter(c => c.qualified && !c.qualified.ok)
  if (f.top > 0) cards = f.byClass || f.cls ? cards.filter(c => c.batchRank <= f.top) : cards.filter(c => c.rank <= f.top)
  if (f.byClass) cards = [...cards].sort((a, b) => classOrder(a.batch) - classOrder(b.batch) || String(a.batch).localeCompare(String(b.batch)) || a.batchRank - b.batchRank)
  return { ...reports, cards, count: cards.length }
}

// shared with lib/omrPrintPack.js (the other OMR printouts use the same look)
export { thSub as reportThSub, CSS as reportCss, head as reportHead, classOrder as reportClassOrder, esc as reportEsc, r1 as reportR1, r2 as reportR2 }
