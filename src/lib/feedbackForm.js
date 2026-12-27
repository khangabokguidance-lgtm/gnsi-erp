// feedbackForm.js — the printed parent's feedback form: one A4 page that goes home and comes back signed (pure, unit-tested).
const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

// Kept to what matters, in large print, so that parents fill it in.
export const FORM_POINTS = ['Teaching', 'My child’s progress', 'Discipline and safety', 'Hostel and food (hostellers only)', 'Communication with parents']
const SCALE = ['Very good', 'Good', 'Average', 'Poor']

const box = label => `<span class="tick"><i></i>${esc(label)}</span>`
const ask = (question, options) => `<div class="q"><b>${esc(question)}</b><div>${options.map(box).join('')}</div></div>`
const write = (question, lines = 2) => `<div class="w"><b>${esc(question)}</b>${'<p></p>'.repeat(lines)}</div>`

function sheet(student, { institute, programme, logo, qr }) {
  const st = student || {}
  const contact = [institute.address, institute.phone && 'Phone: ' + institute.phone, institute.email && 'Email: ' + institute.email].filter(Boolean).join('  •  ')
  return `<section class="card"><div class="inner">
<header>
<div class="seal">${logo ? `<img src="${esc(logo)}" alt="">` : ''}</div>
<div class="mid"><h1>${esc(institute.name || 'Guidance Navodaya & Sainik Institute')}</h1>${institute.tagline ? `<p class="tag">${esc(institute.tagline)}</p>` : ''}${contact ? `<p>${esc(contact)}</p>` : ''}</div>
${qr ? `<div class="qr"><img src="${esc(qr)}" alt="QR code for online feedback"><span>SEND ONLINE</span></div>` : '<div class="qr ghost"></div>'}
</header>
<div class="gold"></div>
<div class="ribbon"><h2>Parent’s Feedback Form</h2><span>${esc(programme)}${institute.academicYear ? `  •  Session ${esc(institute.academicYear)}` : ''}</span></div>
<div class="who"><table class="id"><tr><th>Student</th><td class="name">${esc(st.name)}</td><th>GCC No.</th><td>${esc(st.gcc)}</td><th>Batch</th><td>${esc(st.batch)}</td></tr>
<tr><th>Parent’s name</th><td colspan="3"></td><th>Phone</th><td></td></tr></table><div class="photo">${st.photo ? `<img src="${esc(st.photo)}" alt="Photo of ${esc(st.name)}" onerror="this.outerHTML='<span>Affix<br>photograph</span>'">` : '<span>Affix<br>photograph</span>'}</div></div>
<p class="hint">Please tick (✓) one box in each line and return this form to the class teacher.</p>
<table class="rate"><thead><tr><th class="l">How do you find …</th>${SCALE.map(s => `<th>${s}</th>`).join('')}</tr></thead><tbody>
${FORM_POINTS.map(i => `<tr><td class="l">${esc(i)}</td>${SCALE.map(() => '<td><i></i></td>').join('')}</tr>`).join('')}
</tbody></table>
${ask('Which subject needs more help?', ['Maths', 'Reasoning', 'English', 'Science / EVS', 'GK'])}
${write('Your suggestion', 7)}
<div class="end">
${ask('Do you want us to call you?', ['Yes', 'No'])}
<div class="sig"><span>Signature of Parent / Guardian</span><span>Date</span></div>
</div></div></section>`
}

// One page for each student; with no students, a single blank form.
export function feedbackFormsHtml(students, { institute = {}, programme = '', logo = '', qr = '', fonts = '', printNow = 'window.print()' } = {}) {
  const list = students?.length ? students : [null]
  return `<!doctype html><html><head><meta charset="utf-8"><title>Parent feedback form — ${esc(programme)}</title>${fonts}<style>
@page{size:A4;margin:8mm}
*{box-sizing:border-box}
body{margin:0;font-family:'Inter','Noto Sans Meetei Mayek',Arial,sans-serif;color:#101828;font-size:14px;background:#e9edf3;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;background:#0f2d5e;color:#fff;padding:10px;text-align:center;z-index:2}
.bar button{padding:8px 20px;border:0;border-radius:8px;font-weight:800;color:#0f2d5e;background:#fff;cursor:pointer;margin-right:10px}
.card{width:194mm;height:279mm;margin:10px auto;background:#fff;display:flex;flex-direction:column;overflow:hidden;break-after:page;page-break-after:always}
.card:last-child{break-after:auto;page-break-after:auto}
.inner{flex:1;min-height:0;border:2px solid #0f2d5e;padding:4mm 6mm;display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:4mm;margin:-4mm -6mm 0;padding:5mm 6mm;background:linear-gradient(135deg,#0a1d42,#173a6d);color:#fff}
.seal{width:23mm;height:23mm;flex:0 0 auto;border-radius:50%;background:#0a1d42;border:2px solid #c9a44a;outline:1px solid #c9a44a;outline-offset:2px;display:flex;align-items:center;justify-content:center}
.seal img{width:17mm;height:19mm;object-fit:contain}
.mid{flex:1;text-align:center;min-width:0}
h1{margin:0;font-family:'Fraunces',Georgia,serif;font-size:18px;line-height:1.25;letter-spacing:.3px;text-transform:uppercase}
header p{margin:3px 0 0;font-size:10px;color:#dbe4f5}
header p.tag{color:#f0d58a;font-style:italic;font-weight:600}
.qr{width:23mm;flex:0 0 auto;text-align:center;font-size:7px;font-weight:800;letter-spacing:.8px;color:#f0d58a}
.qr img{width:18mm;height:18mm;display:block;margin:0 auto 1mm;background:#fff;padding:1.2mm;border-radius:4px;box-sizing:content-box}
.gold{height:1.4mm;margin:0 -6mm;background:linear-gradient(90deg,#b8923a,#ecd38a,#b8923a)}
.ribbon{text-align:center;margin:3mm 0 4mm}
.ribbon h2{display:inline-block;margin:0;font-family:'Fraunces',Georgia,serif;font-size:17px;letter-spacing:3.5px;text-transform:uppercase;color:#0f2d5e;border-bottom:2.5px solid #b8923a;padding:0 6mm 1.5mm}
.ribbon span{display:block;margin-top:1.5mm;font-size:10px;color:#475467;font-weight:700;letter-spacing:.6px}
table{width:100%;border-collapse:collapse}
th,td{border:1px solid #bcc6d6;padding:3px 6px}
.id th{background:#f2f4f8;text-align:left;font-size:11px;color:#475467;white-space:nowrap}
.id td{height:11mm;font-weight:700}
.id .name{width:34%;text-transform:uppercase}
.who{display:flex;gap:3mm}
.who .id{flex:1}
.photo{width:24mm;height:30mm;flex:0 0 auto;border:1px solid #bcc6d6;display:flex;align-items:center;justify-content:center;text-align:center;color:#98a2b3;font-size:9px;overflow:hidden}
.photo img{width:100%;height:100%;object-fit:cover}
.hint{margin:6mm 0 2mm;font-size:12px;color:#475467}
.rate th{background:#0f2d5e;color:#fff;border-color:#0f2d5e;font-size:11px;width:20mm}
.rate th.l{width:auto}
.rate td{text-align:center;padding:9px 8px}
.l{text-align:left!important}
.rate i,.tick i{display:inline-block;width:5mm;height:5mm;border:1.2px solid #475467;border-radius:2px;vertical-align:-2px}
.q{display:flex;justify-content:space-between;gap:8px;margin-top:7mm;flex-wrap:wrap}
.tick{display:inline-block;margin-left:10px;white-space:nowrap}
.tick i{margin-right:4px}
.w{margin-top:7mm}
.w p{margin:0;height:9mm;border-bottom:1px dotted #98a2b3}
.end{margin-top:auto}
.sig{display:flex;gap:10mm;margin-top:10mm}
.sig span{flex:1;border-top:1.2px solid #101828;text-align:center;padding-top:3px;font-size:11px;text-transform:uppercase;font-weight:700}
@media print{body{background:#fff}.bar{display:none}.card{margin:0 auto}}
</style></head><body>
<div class="bar"><button onclick="Promise.all([].map.call(document.images,function(i){return i.complete?1:new Promise(function(r){i.addEventListener('load',r);i.addEventListener('error',r)})})).then(function(){${printNow}})">Print / Save as PDF</button>${list.length} form${list.length === 1 ? '' : 's'} · one A4 page each</div>
${list.map(s => sheet(s, { institute, programme, logo, qr })).join('\n')}
</body></html>`
}
