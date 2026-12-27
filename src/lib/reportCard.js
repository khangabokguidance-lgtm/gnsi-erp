// reportCard.js — the parents' report card: every PMT of one student on one A4 page, with space for signatures (pure, unit-tested).
import { detailsHtml, LEGACY_LOGO } from './printHead.js'
import { studentSheet, presentBatch } from './missionSainikStudentResults.js'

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

// Position in the batch by average percentage over the series (equal averages share a place). A student is one entry, with every test of
// the series, even when the marks are saved under two classes; each is placed in their present class (roster: the whole student list).
function batchPositions(rows, roster) {
  const digits = v => String(v || '').replace(/\D/g, '').replace(/^0+/, ''), letters = v => String(v || '').toLowerCase().replace(/[^a-z]/g, '')
  const by = new Map()
  for (const r of rows) {
    if (!Number(r.max_total)) continue
    const id = digits(r.gcc_no) || letters(r.student_name)
    const e = by.get(id) || { id, st: { gcc: r.gcc_no, name: r.student_name }, sum: 0, n: 0 }
    e.sum += (Number(r.total) / Number(r.max_total)) * 100; e.n++; by.set(id, e)
  }
  const listed = new Map()
  for (const s of roster || []) listed.set(digits(s.gcc) || letters(s.name), s)
  const list = [...by.values()].map(e => ({ id: e.id, avg: r1(e.sum / e.n), batch: presentBatch(rows, listed.get(e.id) || e.st) }))
  return student => {
    const gcc = digits(student.gcc), name = letters(student.name)
    const me = list.find(e => e.id === gcc && gcc) || list.find(e => e.id === name)
    if (!me) return null
    const batch = presentBatch(rows, student)
    const peers = list.filter(e => e !== me && e.batch === batch)
    return { rank: peers.filter(e => e.avg > me.avg).length + 1, of: peers.length + 1 }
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

export const TARGET = 250
const HABITS = [[/math/i, 'revise tables and formulae, then solve 20 sums daily against the clock'], [/reason|intellig/i, 'solve 20 figure and series questions daily'],
  [/gram/i, 'learn one grammar rule daily and do 15 questions on it'], [/vocab|language|english/i, 'learn 10 new words daily and revise them on Sunday'],
  [/scien/i, 'read one science chapter and write its key points daily'], [/gk|general/i, 'note 10 facts and current events daily'], [/hindi/i, 'read one passage and practise grammar daily'], [/passage/i, 'read one passage daily and answer its questions'], [/evs/i, 'revise one EVS topic daily and ask about what you see around you']]
const habitFor = label => (HABITS.find(([re]) => re.test(label)) || [null, 'practise 20 questions daily'])[1]

// How to reach 250 of 300: where the student is now (average of the last three tests) and a mark to aim for in each subject.
// The marks still needed are shared out by the room each subject has left, so no target is above full marks. null when the
// papers are not out of 300.
export function planFor(tests, target = TARGET) {
  const sat = tests.filter(t => !t.absent)
  if (!sat.length || sat[sat.length - 1].max !== 300) return null
  const recent = sat.slice(-3), labels = [...new Set(recent.flatMap(t => t.subjects.map(x => x.label)))]
  const subs = labels.map(label => {
    const xs = recent.map(t => t.subjects.find(y => y.label === label)).filter(x => x && x.max)
    return xs.length ? { label, max: xs[xs.length - 1].max, now: Math.round(xs.reduce((a, x) => a + x.got, 0) / xs.length) } : null
  }).filter(Boolean)
  if (subs.reduce((a, x) => a + x.max, 0) !== 300) return null
  const now = subs.reduce((a, x) => a + x.now, 0), need = Math.max(0, target - now), room = 300 - now
  const exact = subs.map(x => (need ? (need * (x.max - x.now)) / room : 0)), gain = exact.map(Math.floor)
  // hand out the marks lost in rounding down, biggest fraction first, so the targets add up to exactly 250
  exact.map((v, i) => [v - gain[i], i]).sort((a, b) => b[0] - a[0]).slice(0, need - gain.reduce((a, v) => a + v, 0)).forEach(([, i]) => gain[i]++)
  return { now, need, target, subjects: subs.map((x, i) => ({ ...x, gain: gain[i], target: x.now + gain[i] })) }
}

// Where to improve: each subject's share of full marks over all tests and over the last three, weakest first where it matters now.
export function areasFor(tests) {
  const sat = tests.filter(t => !t.absent)
  const pct = (list, label) => {
    let got = 0, max = 0
    for (const t of list) for (const x of t.subjects) if (x.label === label && x.max) { got += x.got; max += x.max }
    return max ? r1((got / max) * 100) : null
  }
  return [...new Set(sat.flatMap(t => t.subjects.map(x => x.label)))].map(label => {
    const all = pct(sat, label), recent = pct(sat.slice(-3), label) ?? all
    return all == null ? null : { label, all, recent, change: r1(recent - all), level: recent < 40 ? 'Urgent' : recent < 60 ? 'Improve' : recent < 75 ? 'Fair' : 'Good' }
  }).filter(Boolean)
}

// A teacher's name and number in a table cell.
const person = c => (c ? `<b>${esc(c.name)}</b>${c.phone ? `<br>${esc(c.phone)}` : ''}` : '—')
const contactRow = (labels, contacts, extra = '') => (labels.some(l => contacts?.subjects?.[l]) ? `<tr class="who-row"><td class="l"><b>Teacher to contact</b></td>${labels.map(l => `<td>${person(contacts.subjects[l])}</td>`).join('')}${extra}</tr>` : '')

function areasHtml(areas, contacts, one) {
  if (!areas.length) return ''
  const weak = [...areas].sort((a, b) => a.recent - b.recent).filter(x => x.level !== 'Good').slice(0, 3)
  const steps = weak.map(x => `<b>${esc(x.label)}:</b> ${habitFor(x.label)}.`)
  steps.push(weak.length ? 'Redo every wrong question within two days, and ask the teacher about any that are still not clear.' : 'Every subject is going well. Keep revising so it stays that way.')
  return `<div class="plan"><h3>Areas of improvement</h3>
<table class="sub"><thead><tr><th class="l">Subject</th>${areas.map(x => `<th>${esc(x.label)}</th>`).join('')}</tr></thead><tbody>
<tr><td class="l">${one ? 'This test' : 'All tests'}: % and grade</td>${areas.map(x => `<td>${x.all} <b>${gradeOf(x.all)}</b></td>`).join('')}</tr>
${one ? '' : `<tr><td class="l">Last 3 tests: %</td>${areas.map(x => `<td>${x.recent}${Math.abs(x.change) >= 3 ? ` <em>${x.change > 0 ? '▲' : '▼'}${Math.abs(x.change)}</em>` : ''}</td>`).join('')}</tr>`}
<tr><td class="l"><b>Status</b></td>${areas.map(x => `<td class="lv ${x.level}">${x.level}</td>`).join('')}</tr>${contactRow(areas.map(x => x.label), contacts)}</tbody></table>
<ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol></div>`
}

function strategyHtml(plan, overall, noNegative, contacts, one) {
  if (!plan) return ''
  const focus = [...plan.subjects].sort((a, b) => b.gain - a.gain || a.now / a.max - b.now / b.max).slice(0, 2)
  const steps = plan.need
    ? [`Gain the most in ${focus.map(f => `<b>${esc(f.label)}</b> (+${f.gain} marks, about ${Math.ceil(f.gain / 2)} more correct answers)`).join(' and ')}.`,
      focus.map(f => `<b>${esc(f.label)}:</b> ${habitFor(f.label)}.`).join(' ')]
    : [`The target is already reached. Hold it in every test and aim higher in <b>${esc(focus[0].label)}</b>.`]
  steps.push(`${noNegative ? 'Attempt every question: there is no negative marking.' : 'Attempt every question and check the answers before handing in.'} Do the sure ones first, then return to the rest.`, 'Redo every wrong question within two days, and practise one full timed paper each week.')
  return `<div class="plan"><h3>How to score ${plan.target} out of 300</h3>
<table class="sub"><thead><tr><th class="l">Marks</th>${plan.subjects.map(x => `<th>${esc(x.label)}</th>`).join('')}<th>Total</th></tr></thead><tbody>
<tr><td class="l">${one ? 'This test' : 'All tests'}: % and grade</td>${plan.subjects.map(x => { const o = overall.find(y => y.label === x.label); return `<td>${o ? `${o.pct} <b>${gradeOf(o.pct)}</b>` : '—'}</td>` }).join('')}<td></td></tr>
<tr><td class="l">${one ? 'Marks scored' : 'Now (last 3 tests)'}</td>${plan.subjects.map(x => `<td>${x.now}<em>/${x.max}</em></td>`).join('')}<td><b>${plan.now}</b></td></tr>
<tr><td class="l"><b>Target</b></td>${plan.subjects.map(x => `<td><b>${x.target}</b></td>`).join('')}<td><b>${Math.max(plan.now, plan.target)}</b></td></tr>
<tr><td class="l">To gain</td>${plan.subjects.map(x => `<td>${x.gain ? '+' + x.gain : '—'}</td>`).join('')}<td>${plan.need ? '+' + plan.need : '—'}</td></tr>${contactRow(plan.subjects.map(x => x.label), contacts, '<td></td>')}</tbody></table>
<ol>${steps.map(x => `<li>${x}</li>`).join('')}</ol></div>`
}

// One card per student who has at least one test to report (appeared, or absent from a test their batch sat).
export function reportCards(rows, students, series, roster = students) {
  const mine = (rows || []).filter(r => r.series === series)
  const position = batchPositions(mine, roster)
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

function cardHtml(c, { institute, programme, logo, credit, issued, test, seriesName, noNegative, guidance, feedbackQr, contacts }) {
  const { student: st, tests, summary: s, position } = c
  const labels = []; for (const t of tests) for (const x of t.subjects) if (!labels.includes(x.label)) labels.push(x.label)
  const maxOf = l => { const set = new Set(tests.flatMap(t => t.subjects.filter(x => x.label === l && x.max).map(x => x.max))); return set.size === 1 ? [...set][0] : null }
  const fixed = Object.fromEntries(labels.map(l => [l, maxOf(l)]))
  const body = tests.map(t => `<tr><td class="l"><b>${esc(t.name)}</b></td><td>${day(t.date)}</td>${t.absent
    ? `<td class="ab" colspan="${labels.length + 4}">ABSENT</td>`
    : `${labels.map(l => { const x = t.subjects.find(y => y.label === l); return `<td>${x ? `${x.got}${!fixed[l] && x.max ? '/' + x.max : ''}` : '—'}</td>` }).join('')}<td><b>${t.total}</b><em>/${t.max}</em></td><td>${t.pct}</td><td><b>${gradeOf(t.pct)}</b></td><td>${t.rank}<em>/${t.of}</em></td>`}</tr>`).join('')
  const box = (k, v, small = '') => `<div><small>${k}</small><b>${v}</b><i>${small}</i></div>`
  const subjects = [...s.subjects].sort((a, b) => labels.indexOf(a.label) - labels.indexOf(b.label))
  const plan = guidance === 'areas' ? null : planFor(tests), areas = guidance === 'areas' ? areasFor(tests) : []
  const guided = !!plan || areas.length > 0
  const one = tests.length === 1                       // a card for a single test: no averages over tests and no progress graph
  return `<section class="card${tests.length > 12 ? ' tight' : ''}${guidance === 'areas' || planFor(tests) ? ' planned' : ''}${contacts?.main || Object.keys(contacts?.subjects || {}).length ? ' with-contacts' : ''}"><div class="inner">
<header><div class="crest"><img src="${esc(logo)}" alt=""></div>${detailsHtml(institute)}${LEGACY_LOGO}${feedbackQr ? `<div class="qr"><img src="${esc(feedbackQr)}" alt="QR code for parent feedback"><span>Parents: scan to<br>send feedback</span></div>` : '<div class="crest ghost"></div>'}</header>
<div class="ribbon"><h2>Progress Report Card</h2><span>${esc(programme)} • ${esc(seriesName)}</span></div>
<div class="id"><table>
<tr><th>Student’s name</th><td colspan="3" class="name">${esc(st.name)}</td></tr>
<tr><th>GCC No.</th><td>${esc(st.gcc || '—')}</td><th>Batch</th><td>${esc(st.batch || '—')}</td></tr>
<tr><th>Date of issue</th><td>${esc(issued)}</td><th>Tests appeared</th><td>${s.sat} of ${tests.length}</td></tr>
</table><div class="photo">${st.photo ? `<img src="${esc(st.photo)}" alt="Photo of ${esc(st.name)}" onerror="this.outerHTML='<span>Affix<br>photograph</span>'">` : '<span>Affix<br>photograph</span>'}</div></div>
<h3>Test-wise marks</h3>
<table class="marks"><thead><tr><th class="l">Test</th><th>Date</th>${labels.map(l => `<th>${esc(l)}${fixed[l] ? `<i>Max ${fixed[l]}</i>` : ''}</th>`).join('')}<th>Total</th><th>%</th><th>Grade</th><th>Rank</th></tr></thead><tbody>${body}</tbody></table>
<div class="sum">${box(one ? 'Score' : 'Average', s.avg == null ? '—' : r1(s.avg) + '%')}${box('Overall grade', gradeOf(s.avg))}${box('Position in batch', position ? position.rank : '—', position ? `out of ${position.of}` : '')}${one ? box('Marks', tests[0].absent ? '—' : tests[0].total, tests[0].absent ? '' : `out of ${tests[0].max}`) : box('Best test', s.best ? s.best.pct + '%' : '—', s.best ? esc(s.best.name) : '')}</div>
${guided ? '' : `<div class="two">
<div><h3>Subject-wise performance</h3>${subjects.length ? `<table class="sub"><thead><tr><th class="l">Subject</th><th>Marks</th><th>%</th><th>Grade</th></tr></thead><tbody>${subjects.map(x => `<tr><td class="l">${esc(x.label)}</td><td>${x.got}<em>/${x.max}</em></td><td>${x.pct}</td><td><b>${gradeOf(x.pct)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="none">No subject marks.</p>'}</div>
${one ? '' : `<div><h3>Progress (% in each ${esc(test)})</h3>${chart(tests)}</div>`}
</div>`}
${guidance === 'areas' ? areasHtml(areas, contacts, one) : strategyHtml(plan, subjects, noNegative, contacts, one)}${guided && !one && tests.length <= 9 ? `<div class="wide"><h3>Progress (% in each ${esc(test)})</h3>${chart(tests)}</div>` : ''}
${!guided && Object.keys(contacts?.subjects || {}).length ? `<p class="call"><b>Subject teachers:</b> ${Object.entries(contacts.subjects).map(([l, c]) => `${esc(l)} — ${esc(c.name)}${c.phone ? ` (${esc(c.phone)})` : ''}`).join('  •  ')}</p>` : ''}
${contacts?.main ? `<p class="call"><b>For improvement, please contact:</b> ${esc(contacts.main.name)}${contacts.main.phone ? ` — ${esc(contacts.main.phone)}` : ''}</p>` : ''}
<p class="scale"><b>Grade scale:</b> ${GRADES.map((g, i) => `${g[0]} ${i === 0 ? '90 and above' : g[1] ? `${g[1]}–${GRADES[i - 1][1] - 1}` : 'below 40'}`).join('  •  ')}</p>
<div class="end">
<div class="rem"><h3>Remarks</h3><p class="auto">${esc(one && tests[0].absent ? 'Absent in this test. Regular attendance in the tests is necessary.' : remarkFor(guidance === 'areas' ? { ...s, weakest: null } : s))}</p><p></p></div>
<div class="rem"><h3>Parent’s / Guardian’s comments</h3>${guided ? '<p></p>' : '<p></p><p></p>'}</div>
<p class="seen">I have seen the above results of my ward.<span>Date: ______________</span></p>
<div class="sig"><span>Signature of Parent / Guardian</span><span>Class Teacher</span><span>Principal / Director<br><em>(with seal)</em></span></div>
</div></div>
<footer>${esc(credit)}</footer></section>`
}

// A whole print document: one A4 page for each card.
export function reportCardsHtml(cards, { institute = {}, programme = '', logo = '', credit = '', fonts = '', printNow = 'window.print()', test = 'PMT', seriesName = 'Pre Mock Test (PMT) series', noNegative = true, guidance = 'target', feedbackQr = '', contacts = null, issued = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(test)} report cards — ${esc(programme)}</title>${fonts}<style>
@page{size:A4;margin:8mm}
*{box-sizing:border-box}
body{margin:0;font-family:'Inter','Noto Sans Meetei Mayek',Arial,sans-serif;color:#101828;font-size:10.5px;background:#e9edf3;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-variant-numeric:tabular-nums}
.bar{position:sticky;top:0;background:#0f2d5e;color:#fff;padding:10px;text-align:center;z-index:2}
.bar button{padding:8px 20px;border:0;border-radius:8px;font-weight:800;color:#0f2d5e;background:#fff;cursor:pointer;margin-right:10px}
.card{width:194mm;height:279mm;margin:10px auto;background:#fff;display:flex;flex-direction:column;overflow:hidden;break-after:page;page-break-after:always}
.card:last-child{break-after:auto;page-break-after:auto}
.inner{flex:1;min-height:0;border:2px solid #0f2d5e;outline:1px solid #b8923a;outline-offset:-5px;padding:5mm 6mm 4mm;display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:3mm}
.crest{width:17mm;height:21mm;border-radius:6px;border:1px solid #b8923a;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.crest img{width:13mm;max-height:18mm;object-fit:contain;filter:drop-shadow(.5px 0 0 #0f2d5e) drop-shadow(-.5px 0 0 #0f2d5e) drop-shadow(0 .5px 0 #0f2d5e) drop-shadow(0 -.5px 0 #0f2d5e)}
.legacy{width:20mm;flex:0 0 auto}
.crest.ghost{visibility:hidden}
.qr{width:21mm;flex:0 0 auto;text-align:center;font-size:7px;line-height:1.2;color:#475467;font-weight:700}
.qr img{width:17mm;height:17mm;display:block;margin:0 auto}
.mid{flex:1;min-width:0;text-align:center}
h1{margin:0;font-family:'Fraunces',Georgia,serif;font-size:20px;line-height:1.15;color:#0f2d5e}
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
.marks td{white-space:nowrap}
.marks th,.sub th{color:#0f2d5e;border-color:#0f2d5e;font-size:8.8px;text-transform:uppercase;letter-spacing:.3px}
.marks th i{display:block;font-style:normal;font-weight:400;font-size:8px;color:#475467;text-transform:none}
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
svg:not(.legacy) text{font-size:7.5px;fill:#667085}
.none{color:#98a2b3;font-size:9.5px}
.scale{margin:2mm 0 0;font-size:8px;color:#667085;text-align:center}
.end{margin-top:auto}
.plan ol{margin:1.5mm 0 0;padding-left:5mm;font-size:9.5px;line-height:1.4}
.plan .sub th,.plan .sub td{font-size:9px}
.planned h3{margin:2mm 0 1mm}
.with-contacts.tight .rem p:not(.auto){min-height:4mm;line-height:4mm}
.with-contacts.tight .sig{margin-top:5mm}
.with-contacts.tight .ribbon{margin:1.5mm 0}
.who-row td{font-size:8.5px!important;line-height:1.25;padding:1px 3px!important}
.call{margin:1.5mm 0 0;font-size:10px;border:1px solid #b8923a;background:#fffbeb;border-radius:5px;padding:3px 8px}
.lv{font-weight:800;font-size:9px}
.lv.Urgent{color:#b42318;background:#fdecea}
.lv.Improve{color:#8a5a00;background:#fff4d6}
.lv.Fair{color:#0f2d5e}
.lv.Good{color:#0f7a4c;background:#e8f6ee}
.wide{flex:1 1 0;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.wide h3{flex:0 0 auto}
.wide svg{flex:1 1 0;min-height:0;max-height:34mm;width:100%}
.planned .rem p{min-height:5mm;line-height:5mm}
.planned .rem p.auto{line-height:1.35}
.planned .sig{margin-top:8mm}
.planned .sum b{font-size:14px}
.planned .two svg{max-height:27mm}
.planned .two .sub td{padding:.5px 4px}
.planned .id th,.planned .id td{padding:2px 4px}
.planned.tight .marks td{padding:0 3px;font-size:9px;line-height:1.3}
.rem p{margin:0;min-height:6mm;border-bottom:1px dotted #98a2b3;line-height:6mm}
.rem p.auto{font-size:10px;line-height:1.45;padding-bottom:2px}
.seen{display:flex;justify-content:space-between;margin:2.5mm 0 0;font-size:10.5px}
.sig{display:flex;gap:10mm;margin-top:9mm;align-items:flex-start}
.sig span{flex:1;border-top:1.2px solid #101828;text-align:center;padding-top:3px;font-size:9px;text-transform:uppercase;letter-spacing:.6px;font-weight:700}
.sig em{text-transform:none;font-weight:400}
footer{margin-top:1.5mm;text-align:center;font-size:7.5px;color:#98a2b3}
@media print{body{background:#fff}.bar{display:none}.card{margin:0 auto}}
</style></head><body>
<div class="bar"><button onclick="Promise.all([].map.call(document.images,function(i){return i.complete?1:new Promise(function(r){i.addEventListener('load',r);i.addEventListener('error',r)})})).then(function(){${printNow}})">Print / Save as PDF</button>${cards.length} report card${cards.length === 1 ? '' : 's'} · one A4 page each</div>
${cards.map(c => cardHtml(c, { institute, programme, logo, credit, issued, test, seriesName, noNegative, guidance, feedbackQr, contacts })).join('\n')}
</body></html>`
}
