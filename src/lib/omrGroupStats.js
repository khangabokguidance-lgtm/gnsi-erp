// omrGroupStats.js — compare groups of checked sheets (the section on the sheet, the batch) (pure, unit-tested).
// rows: [{ who, result: { score, sections: [{ label, marks }] } }]
export const rollOfWho = who => { const m = /\[(\d{1,4})\]\s*$/.exec(String(who || '')) || /^\s*(\d{1,4})\s*$/.exec(String(who || '')); return m ? m[1].padStart(4, '0') : '' }
export const cleanWho = who => String(who || '').replace(/\s*\[\d{1,4}\]\s*$/, '').trim() || String(who || '')

const r2 = x => Math.round(x * 100) / 100

// → [{ key, n, avg, avgPct, best, worst, top, subjects: [{ label, avg, pct }] }] — the group with the highest average first
export function groupStats(rows, { groupOf, maxBy = {} } = {}) {
  const by = new Map()
  for (const r of rows || []) { if (!r?.result) continue; const g = groupOf?.(r) || 'Not marked'; if (!by.has(g)) by.set(g, []); by.get(g).push(r) }
  const maxTotal = Object.values(maxBy).reduce((a, b) => a + b, 0)
  return [...by].map(([key, list]) => {
    const sorted = [...list].sort((a, b) => b.result.score - a.result.score || cleanWho(a.who).localeCompare(cleanWho(b.who)))
    const avg = r2(list.reduce((a, r) => a + r.result.score, 0) / list.length)
    const labels = [...new Set(list.flatMap(r => r.result.sections.map(s => s.label)))]
    const subjects = labels.map(label => {
      const v = list.map(r => r.result.sections.find(s => s.label === label)).filter(Boolean).map(s => s.marks)
      const a = v.length ? r2(v.reduce((x, y) => x + y, 0) / v.length) : 0
      return { label, avg: a, pct: maxBy[label] ? Math.round((Math.max(0, a) / maxBy[label]) * 1000) / 10 : null }
    })
    const pick = r => ({ name: cleanWho(r.who), score: r.result.score })
    return { key, n: list.length, avg, avgPct: maxTotal ? Math.round((Math.max(0, avg) / maxTotal) * 1000) / 10 : null, best: pick(sorted[0]), worst: pick(sorted[sorted.length - 1]), top: sorted.slice(0, 3).map(pick), subjects }
  }).sort((a, b) => b.avg - a.avg || String(a.key).localeCompare(String(b.key)))
}

export function groupCsv(stats) {
  const labels = [...new Set(stats.flatMap(g => g.subjects.map(s => s.label)))]
  return [['Group', 'Sheets', 'Average', 'Average %', 'Highest', 'Highest name', 'Lowest', 'Lowest name', ...labels.map(l => l + ' avg')],
    ...stats.map(g => [g.key, g.n, g.avg, g.avgPct ?? '', g.best.score, g.best.name, g.worst.score, g.worst.name, ...labels.map(l => g.subjects.find(s => s.label === l)?.avg ?? '')])]
}
