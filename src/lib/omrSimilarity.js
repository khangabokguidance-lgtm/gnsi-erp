// omrSimilarity.js — answer-pattern similarity between students (pure). Two students who give the SAME WRONG answer on many questions are
// unlikely to have worked independently. For every pair we count the questions where both chose the same wrong option and compare that with
// what chance would give, using how the whole class answered each question. It is an indicator for a human to look at, never proof.

// rows: [{ id, name, resp: ['A','',…] }] · key: from omrCheck.parseKey ('' = unkeyed, '*' = bonus, 'AB' = either)
// seatOf(id) → { room, seat } or null · opts: { minCommon (default 6), minZ (default 3), top (default 30) }
export function similarPairs(rows, key, seatOf = null, { minCommon = 6, minZ = 3, top = 30 } = {}) {
  const n = rows.length, nq = key.length
  const keyed = i => key[i] && key[i] !== '*'
  const wrongOf = (r, i) => { const x = r.resp[i]; return keyed(i) && x && x !== '*' && !key[i].includes(x) ? x : '' }
  // how the class spread over the wrong options of each question: expected agreement under independence
  const E = new Array(nq).fill(0), V = new Array(nq).fill(0)
  for (let i = 0; i < nq; i++) {
    if (!keyed(i)) continue
    const f = {}; for (const r of rows) { const w = wrongOf(r, i); if (w) f[w] = (f[w] || 0) + 1 }
    // p = chance that two students both pick the same wrong option on this question
    const p = Object.values(f).reduce((a, c) => a + (c / n) ** 2, 0)
    E[i] = p; V[i] = p * (1 - p)
  }
  const out = []
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
    let common = 0, run = 0, best = 0, exp = 0, vr = 0, bothWrong = 0
    for (let i = 0; i < nq; i++) {
      if (!keyed(i)) continue
      const x = wrongOf(rows[a], i), y = wrongOf(rows[b], i)
      exp += E[i]; vr += V[i]
      if (x && y) bothWrong++
      if (x && x === y) { common++; run++; if (run > best) best = run } else run = 0
    }
    if (common < minCommon) continue
    const z = vr > 0 ? (common - exp) / Math.sqrt(vr) : 0
    if (z < minZ) continue
    out.push({ a: rows[a], b: rows[b], common, bothWrong, expected: Math.round(exp * 10) / 10, z: Math.round(z * 10) / 10, run: best })
  }
  out.sort((p, q) => q.z - p.z || q.common - p.common)
  const pairs = out.slice(0, top)
  if (seatOf) for (const p of pairs) { const s1 = seatOf(p.a.id), s2 = seatOf(p.b.id); p.seats = s1 && s2 ? [s1, s2] : null; p.near = !!(s1 && s2 && seatsNear(s1, s2)) }
  return { pairs, total: out.length, students: n }
}

// "C4" → { row: 2, col: 3 }
const pos = s => { const m = /^([A-Z]+)(\d+)$/.exec(String(s || '').toUpperCase()); if (!m) return null; let r = 0; for (const ch of m[1]) r = r * 26 + (ch.charCodeAt(0) - 64); return { row: r - 1, col: Number(m[2]) - 1 } }
// the same room, and within one seat across or one row front / back
export function seatsNear(s1, s2) {
  if (!s1 || !s2 || s1.room !== s2.room) return false
  const p = pos(s1.seat), q = pos(s2.seat); if (!p || !q) return false
  return Math.abs(p.row - q.row) <= 1 && Math.abs(p.col - q.col) <= 1 && !(p.row === q.row && p.col === q.col)
}

export function similarityMatrix(res) {
  return [['Student 1', 'Student 2', 'Same wrong answers', 'Expected by chance', 'Strength (z)', 'Longest run', 'Both wrong', 'Seats', 'Seated together'],
    ...res.pairs.map(p => [p.a.name, p.b.name, p.common, p.expected, p.z, p.run, p.bothWrong, p.seats ? `${p.seats[0].room} ${p.seats[0].seat} / ${p.seats[1].room} ${p.seats[1].seat}` : '', p.near ? 'yes' : (p.seats ? 'no' : '')])]
}

const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
export function similarityHtml(res, o = {}, { autoPrint = true } = {}) {
  const rows = res.pairs.map(p => `<tr><td>${esc(p.a.name)}</td><td>${esc(p.b.name)}</td><td><b>${p.common}</b></td><td>${p.expected}</td><td><b>${p.z}</b></td><td>${p.run}</td><td>${p.near ? '<b style="color:#b91c1c">seated together</b>' : p.seats ? 'apart' : ''}</td></tr>`).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Answer similarity</title><style>@page{size:A4;margin:12mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:Arial,sans-serif;font-size:10pt;color:#111}h1{font-size:15pt;margin:0}table{border-collapse:collapse;width:100%;margin-top:8px}th,td{border:1px solid #bbb;padding:4px 6px;text-align:center}td:first-child,td:nth-child(2),th:first-child,th:nth-child(2){text-align:left}th{background:#eef2f8}.n{margin-top:10px;font-size:8.5pt;color:#555}</style></head><body>
<h1>${esc(o.title || 'Answer similarity')}</h1><div>${esc(o.institute || '')} · ${res.students} sheets compared · ${res.total} pair${res.total === 1 ? '' : 's'} above the threshold</div>
<table><thead><tr><th>Student</th><th>Student</th><th>Same wrong answers</th><th>Expected by chance</th><th>Strength (z)</th><th>Longest run</th><th>Seating</th></tr></thead><tbody>${rows || '<tr><td colspan="7">No pair stands out.</td></tr>'}</tbody></table>
<div class="n">An indicator for a human to look at, not proof. It counts questions where two students chose the same <b>wrong</b> option and compares that with what chance would give from how the whole class answered. Weak or very small groups give weak signals.</div>
${autoPrint ? '<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>' : ''}</body></html>`
}
