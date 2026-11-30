// omrAnalysis.js — question-by-question analysis of a checked batch (pure): how many got each question right, which wrong option was chosen most,
// which questions were skipped, and which look wrong (so the key, or the question itself, can be checked). Also the messages for parents.
import { keyAccepts } from './omrCheck.js'

const OPTS = ['A', 'B', 'C', 'D', 'E']
const r1 = n => Math.round(n * 10) / 10

// rows: [{ resp: ['A','',…] }] (the marked answers of each student) · key: from omrCheck.parseKey · sections: [{ label, q }]
export function analyseItems(rows, key, sections, { options = 4 } = {}) {
  const opts = OPTS.slice(0, options), n = rows.length, qs = []
  let no = 1
  const secOf = []
  for (const s of sections) for (let i = 0; i < s.q; i++) { secOf[no - 1] = s.label; no++ }
  const total = secOf.length
  // each student's score on the keyed questions → the top and bottom 27 % for the discrimination index
  const score = rows.map(r => r.resp.reduce((a, x, i) => a + (key[i] && (key[i] === '*' || keyAccepts(key[i], x)) ? 1 : 0), 0))
  const order = rows.map((_, i) => i).sort((a, b) => score[b] - score[a]), g = Math.max(1, Math.round(n * 0.27))
  const top = new Set(order.slice(0, g)), bottom = new Set(order.slice(-g))
  for (let i = 0; i < total; i++) {
    const k = key[i] || '', counts = Object.fromEntries(opts.map(o => [o, 0]))
    let right = 0, wrong = 0, blank = 0, multi = 0, tR = 0, bR = 0
    rows.forEach((r, j) => {
      const x = r.resp[i] || ''
      if (x === '*') multi++; else if (x && counts[x] != null) counts[x]++
      const ok = k && (k === '*' || keyAccepts(k, x))
      if (!k) return
      if (ok) { right++; if (top.has(j)) tR++; if (bottom.has(j)) bR++ } else if (!x) blank++; else wrong++
    })
    const asked = k ? n : 0, pct = v => (asked ? r1((v / asked) * 100) : null)
    const wrongOpts = opts.filter(o => !(k && k !== '*' && k.includes(o))).map(o => ({ opt: o, n: counts[o] })).sort((a, b) => b.n - a.n)
    const topWrong = k && k !== '*' && wrongOpts[0]?.n ? { opt: wrongOpts[0].opt, pct: pct(wrongOpts[0].n) } : null
    const pctRight = pct(right), pctBlank = pct(blank)
    const disc = k && k !== '*' && n >= 10 ? r1(((tR / g) - (bR / g)) * 100) / 100 : null
    const flags = []
    if (k === '*') flags.push('bonus')
    else if (k && n >= 5) {
      if (pctRight < 25) flags.push('hard')
      if (pctRight >= 90) flags.push('easy')
      if (pctBlank >= 50) flags.push('skipped')
      if (topWrong && topWrong.pct > pctRight && topWrong.pct >= 40) flags.push('check key')          // most students agree on a different answer
      if (disc != null && disc <= -0.2 && n >= 15) flags.push('weak')                                // clearly: better students did worse than weaker ones
    }
    qs.push({ no: i + 1, section: secOf[i], key: k, n: asked, right, wrong, blank, multi, counts, pctRight, pctBlank, topWrong, disc, flags })
  }
  const bySec = new Map()
  for (const q of qs) { if (q.pctRight == null || q.key === '*') continue; const e = bySec.get(q.section) || { label: q.section, q: 0, sum: 0 }; e.q++; e.sum += q.pctRight; bySec.set(q.section, e) }
  return { n, items: qs, sections: [...bySec.values()].map(e => ({ label: e.label, q: e.q, avgRight: r1(e.sum / e.q) })) }
}

export const FLAG_TEXT = { hard: 'Hard (under 25 % right)', easy: 'Easy (90 %+ right)', skipped: 'Skipped by half the class', 'check key': 'Most chose a different answer — check the key', weak: 'Better students did worse — check the question', bonus: 'Bonus (everyone gets the marks)' }

export function analysisMatrix(an) {
  return [['Q', 'Section', 'Key', 'Right %', 'Blank %', 'Top wrong option', 'Top wrong %', 'A', 'B', 'C', 'D', 'Double marks', 'Discrimination', 'Flags'],
    ...an.items.map(q => [q.no, q.section, q.key, q.pctRight ?? '', q.pctBlank ?? '', q.topWrong?.opt || '', q.topWrong?.pct ?? '', q.counts.A ?? 0, q.counts.B ?? 0, q.counts.C ?? 0, q.counts.D ?? 0, q.multi, q.disc ?? '', q.flags.map(f => FLAG_TEXT[f] || f).join('; ')])]
}

// ── messages for parents ────────────────────────────────────────────────────────────────────────────────────────────────────
// card: one report card (omrReport.buildReports) · o: { title, institute }
export function resultMessage(card, o = {}) {
  const lines = [`*${o.title || 'Test result'}*${o.institute ? ' — ' + o.institute : ''}`, `${card.name}${card.gcc ? ' (GCC ' + card.gcc + ')' : ''}`, '',
    `Total: ${card.total} / ${card.max} (${card.pct ?? '—'}%) · Rank ${card.rank} of ${card.of}`, '',
    ...card.subjects.map(s => `• ${s.label}: ${s.marks} / ${s.max}${s.pct != null ? ` (${s.pct}%)` : ''}`)]
  if (card.strongest.length) lines.push('', `Strong in: ${card.strongest.join(', ')}`)
  if (card.weakest.length) lines.push(`Needs more practice: ${card.weakest.join(', ')}`)
  lines.push('', `Right ${card.right} · Wrong ${card.wrong} · Not attempted ${card.blank}`)
  return lines.join('\n')
}
export const messagesOf = (cards, o) => cards.map(c => ({ name: c.name, gcc: c.gcc, phone: c.phone || '', text: resultMessage(c, o) }))

// ── printable analysis ─────────────────────────────────────────────────────────────────────────────────────────────────────
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
export function analysisHtml(an, o = {}, { autoPrint = true, accent = '#132a4f' } = {}) {
  const rows = an.items.map(q => `<tr class="${q.flags.length ? 'fl' : ''}"><td>${q.no}</td><td class="l">${esc(q.section)}</td><td><b>${esc(q.key || '—')}</b></td>
    <td><div class="bar"><i style="width:${q.pctRight ?? 0}%;background:${(q.pctRight ?? 0) < 25 ? '#dc2626' : (q.pctRight ?? 0) >= 75 ? '#16a34a' : '#f59e0b'}"></i></div></td><td>${q.pctRight ?? '—'}${q.pctRight != null ? '%' : ''}</td><td>${q.pctBlank ?? '—'}${q.pctBlank != null ? '%' : ''}</td>
    ${['A', 'B', 'C', 'D'].map(l => `<td${q.key.includes(l) && q.key !== '*' ? ' style="background:#dcfce7;font-weight:700"' : ''}>${q.counts[l] ?? 0}</td>`).join('')}<td>${q.multi}</td><td class="l" style="font-size:7.5pt;color:#b45309">${q.flags.map(f => esc(FLAG_TEXT[f] || f)).join('; ')}</td></tr>`).join('')
  const hard = an.items.filter(q => q.flags.includes('check key') || q.flags.includes('weak'))
  return `<!doctype html><html><head><meta charset="utf-8"><title>Question analysis</title><style>
@page{size:A4;margin:10mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Arial,sans-serif;font-size:9pt;color:#111}
h1{font-size:15pt;margin:0;color:${accent}}.sub{color:#555;margin:2px 0 8px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #c3cad8;padding:2px 4px;text-align:center}th{background:#eef2f8;color:${accent};font-size:8pt}td.l,th.l{text-align:left}
.bar{height:7px;background:#e5e9f0;border-radius:9px;overflow:hidden;width:60px;margin:auto}.bar i{display:block;height:100%}tr.fl td{background:#fffbeb}thead{display:table-header-group}tr{page-break-inside:avoid}
.box{border:1px solid #f1d98a;background:#fffbeb;border-radius:6px;padding:6px 10px;margin:0 0 8px}
</style></head><body><h1>${esc(o.title || 'Question analysis')}</h1><div class="sub">${esc(o.institute || '')} · ${an.n} answer sheets · green = the right option</div>
${hard.length ? `<div class="box"><b>Look at these questions:</b> ${hard.map(q => `Q${q.no} (${esc(q.flags.map(f => FLAG_TEXT[f]).join(' / '))})`).join(' · ')}</div>` : ''}
<table><thead><tr><th>Q</th><th class="l">Section</th><th>Key</th><th>Right</th><th>%</th><th>Blank %</th><th>A</th><th>B</th><th>C</th><th>D</th><th>Two</th><th class="l">Note</th></tr></thead><tbody>${rows}</tbody></table>
${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>' : ''}</body></html>`
}
