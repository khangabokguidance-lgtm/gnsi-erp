// feedbackForm.js — the printed parent's feedback form: one A4 page that goes home and comes back signed (pure, unit-tested).
const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export const FORM_GROUPS = [
  ['Studies', ['Quality of teaching', 'Doubt clearing and personal attention', 'Homework and daily practice', 'Tests and their results', 'My child’s progress']],
  ['Care', ['Discipline and behaviour', 'Safety of students', 'Cleanliness, toilets and drinking water', 'Hostel stay (hostellers only)', 'Food (hostellers only)']],
  ['Office', ['Information given to parents', 'Teachers and staff are easy to reach', 'Fee collection and office help', 'Transport (if used)']],
]
const SCALE = ['Very good', 'Good', 'Average', 'Poor']

const box = label => `<span class="tick"><i></i>${esc(label)}</span>`
const ask = (question, options) => `<div class="q"><b>${esc(question)}</b><div>${options.map(box).join('')}</div></div>`
const write = (question, lines = 2) => `<div class="w"><b>${esc(question)}</b>${'<p></p>'.repeat(lines)}</div>`

function sheet(student, { institute, programme, logo, qr }) {
  const st = student || {}
  const contact = [institute.address, institute.phone && 'Phone: ' + institute.phone].filter(Boolean).join('  •  ')
  return `<section class="card"><div class="inner">
<header>${logo ? `<img class="crest" src="${esc(logo)}" alt="">` : ''}<div class="mid"><h1>${esc(institute.name || 'Guidance Navodaya & Sainik Institute')}</h1>${contact ? `<p>${esc(contact)}</p>` : ''}</div>${qr ? `<div class="qr"><img src="${esc(qr)}" alt="QR code for online feedback"><span>or send online</span></div>` : '<div class="qr"></div>'}</header>
<div class="ribbon"><h2>Parent’s Feedback Form</h2><span>${esc(programme)}</span></div>
<table class="id"><tr><th>Student</th><td class="name">${esc(st.name)}</td><th>GCC No.</th><td>${esc(st.gcc)}</td><th>Batch</th><td>${esc(st.batch)}</td></tr>
<tr><th>Parent’s name</th><td></td><th>Relation</th><td></td><th>Phone</th><td></td></tr></table>
<p class="hint">Please tick (✓) one box in each line and return this form to the class teacher.</p>
<table class="rate"><thead><tr><th class="l">How do you find …</th>${SCALE.map(s => `<th>${s}</th>`).join('')}</tr></thead><tbody>
${FORM_GROUPS.map(([group, items]) => `<tr class="grp"><td colspan="${SCALE.length + 1}">${group}</td></tr>${items.map(i => `<tr><td class="l">${esc(i)}</td>${SCALE.map(() => '<td><i></i></td>').join('')}</tr>`).join('')}`).join('')}
</tbody></table>
${ask('How long does your child study at home each day?', ['Less than 1 hour', '1–2 hours', '2–3 hours', 'More than 3 hours'])}
${ask('Is your child happy to come to the institute?', ['Yes', 'Sometimes', 'No'])}
${ask('Which subjects need more help?', ['Maths', 'Reasoning', 'English', 'Science / EVS', 'GK', 'None'])}
${ask('Would you recommend us to other parents?', ['Yes', 'Not sure', 'No'])}
${write('What do you like most?')}
${write('What should we improve?')}
${write('Your question or problem', 4)}
<div class="end">
${ask('Do you want us to call you?', ['Yes — morning', 'Yes — afternoon', 'Yes — evening', 'No'])}
<div class="sig"><span>Signature of Parent / Guardian</span><span>Date</span><span>Received by (office)</span></div>
</div></div></section>`
}

// One page for each student; with no students, a single blank form.
export function feedbackFormsHtml(students, { institute = {}, programme = '', logo = '', qr = '', fonts = '', printNow = 'window.print()' } = {}) {
  const list = students?.length ? students : [null]
  return `<!doctype html><html><head><meta charset="utf-8"><title>Parent feedback form — ${esc(programme)}</title>${fonts}<style>
@page{size:A4;margin:8mm}
*{box-sizing:border-box}
body{margin:0;font-family:'Inter','Noto Sans Meetei Mayek',Arial,sans-serif;color:#101828;font-size:11px;background:#e9edf3;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;background:#0f2d5e;color:#fff;padding:10px;text-align:center;z-index:2}
.bar button{padding:8px 20px;border:0;border-radius:8px;font-weight:800;color:#0f2d5e;background:#fff;cursor:pointer;margin-right:10px}
.card{width:194mm;height:279mm;margin:10px auto;background:#fff;display:flex;flex-direction:column;overflow:hidden;break-after:page;page-break-after:always}
.card:last-child{break-after:auto;page-break-after:auto}
.inner{flex:1;min-height:0;border:2px solid #0f2d5e;padding:4mm 6mm;display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:10px}
.crest{width:15mm;height:19mm;object-fit:contain;background:#0f2d5e;border-radius:6px;padding:4px}
.mid{flex:1;text-align:center}
h1{margin:0;font-family:'Fraunces',Georgia,serif;font-size:20px;color:#0f2d5e}
header p{margin:2px 0 0;font-size:9.5px;color:#475467}
.qr{width:19mm;text-align:center;font-size:7px;color:#475467;font-weight:700}
.qr img{width:16mm;height:16mm;display:block;margin:0 auto}
.ribbon{margin:2mm 0;border-top:2px solid #0f2d5e;border-bottom:2px solid #0f2d5e;text-align:center;padding:3px 0}
.ribbon h2{margin:0;font-family:'Fraunces',Georgia,serif;font-size:14px;letter-spacing:3px;text-transform:uppercase;color:#0f2d5e}
.ribbon span{font-size:9.5px;color:#92711f;font-weight:700}
table{width:100%;border-collapse:collapse}
th,td{border:1px solid #bcc6d6;padding:3px 6px}
.id th{background:#f2f4f8;text-align:left;font-size:9px;color:#475467;white-space:nowrap}
.id td{height:7mm;font-weight:700}
.id .name{width:34%;text-transform:uppercase}
.hint{margin:2mm 0 1mm;font-size:10px;color:#475467}
.rate th{background:#0f2d5e;color:#fff;border-color:#0f2d5e;font-size:9px;width:20mm}
.rate th.l{width:auto}
.rate td{text-align:center;padding:3px 6px}
.l{text-align:left!important}
.grp td{background:#eef1f6;text-align:left;font-weight:800;font-size:9px;text-transform:uppercase;letter-spacing:1px;color:#0f2d5e;padding:1px 6px}
.rate i,.tick i{display:inline-block;width:3.4mm;height:3.4mm;border:1.2px solid #475467;border-radius:2px;vertical-align:-2px}
.q{display:flex;justify-content:space-between;gap:8px;margin-top:2.2mm;flex-wrap:wrap}
.tick{display:inline-block;margin-left:10px;white-space:nowrap}
.tick i{margin-right:4px}
.w{margin-top:2.2mm}
.w p{margin:0;height:7.5mm;border-bottom:1px dotted #98a2b3}
.end{margin-top:auto}
.sig{display:flex;gap:10mm;margin-top:10mm}
.sig span{flex:1;border-top:1.2px solid #101828;text-align:center;padding-top:3px;font-size:9px;text-transform:uppercase;font-weight:700}
@media print{body{background:#fff}.bar{display:none}.card{margin:0 auto}}
</style></head><body>
<div class="bar"><button onclick="${printNow}">Print / Save as PDF</button>${list.length} form${list.length === 1 ? '' : 's'} · one A4 page each</div>
${list.map(s => sheet(s, { institute, programme, logo, qr })).join('\n')}
</body></html>`
}
