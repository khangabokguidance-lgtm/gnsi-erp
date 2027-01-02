// entrancePrint.js — GNSI Portal
// Printable documents for the entrance exam: hall tickets, attendance
// sheets, question booklets, answer keys, OMR sheets, merit lists,
// scorecards and admission offer letters. Every value is HTML-escaped —
// the print window shares the portal's origin, so an unescaped candidate
// name could run script with the staff session.

import { esc, fmtDate, hallTicketNo, sectionRanges, examSections } from './entranceCore'

import { getInstitute } from './systemSettings'
import { OFFICE_PHONES } from './lib/printHead'
import { clock, examWindow, classLabel } from './lib/admitFormat'

// Follows System Settings → Basic Info.
const inst = () => getInstitute()

const BASE_CSS = `
  @page { size: A4; margin: 12mm }
  * { box-sizing: border-box }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f1b2e; margin: 0; font-size: 12px }
  .page { page-break-after: always }
  .page:last-child { page-break-after: auto }
  .crest { display:flex; align-items:center; justify-content:space-between; background:#132a4f; color:#fff; padding:12px 16px; border-bottom:3px solid #b8923a }
  .crest .n { font-family: Georgia, serif; font-size: 20px; font-weight: 700; letter-spacing: .06em }
  .crest .s { font-size: 10.5px; opacity: .8 }
  .crest .t { text-align:right; font-weight:700; font-size:14px; letter-spacing:.08em }
  h1,h2,h3 { font-family: Georgia, serif; margin: 0 }
  table.grid { width:100%; border-collapse:collapse }
  table.grid th, table.grid td { border:1px solid #c9c2b1; padding:6px 8px; text-align:left; font-size:11.5px }
  table.grid th { background:#f6efdc; font-size:10.5px; text-transform:uppercase; letter-spacing:.05em }
  .muted { color:#5d6b82 }
  .box { border:1.5px solid #132a4f; border-radius:10px; overflow:hidden }
  .foot { margin-top:10px; font-size:10px; color:#5d6b82; text-align:center }
`

// Open the print window synchronously (inside the click) so pop-up
// blockers allow it, then fill it once photos / QR codes are ready.
export function printWindow(title = 'Preparing…') {
  const win = window.open('', '_blank')
  if (!win) { alert('Allow pop-ups for this site to print.'); return null }
  win.document.write(`<!doctype html><title>${esc(title)}</title><p style="font:14px system-ui;padding:24px;color:#5d6b82">Preparing ${esc(title)}…</p>`)
  return win
}

export function openPrint(title, body, extraCss = '', win = null) {
  win = win || printWindow(title)
  if (!win) return
  win.document.open()
  win.document.write(wrapDoc(title, body, extraCss, true))
  win.document.close()
}

// Full HTML document (also used for on-screen previews in an iframe).
export function wrapDoc(title, body, extraCss = '', autoPrint = false) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${BASE_CSS}${extraCss}</style></head><body>${body}
    ${autoPrint ? "<script>window.addEventListener('load',function(){var go=function(){setTimeout(function(){window.print()},350)};(document.fonts&&document.fonts.ready?document.fonts.ready.then(go,go):go())})</script>" : ''}</body></html>`
}

const crest = (right, sub = 'Entrance Examination') => `
  <div class="crest"><div><div class="n">GNSI</div><div class="s">${esc(inst().name)}</div><div class="s">${esc(inst().address)}</div></div>
  <div class="t">${esc(right)}<div class="s" style="font-weight:400;letter-spacing:0">${esc(sub)}</div></div></div>`

// ── Hall ticket ───────────────────────────────────────────────────────────────
export function hallTicketHtml(c, exam, { photo, qr } = {}) {
  const row = (k, v) => `<tr><td style="width:36%;color:#5d6b82;border:none;padding:3px 0">${k}</td><td style="border:none;padding:3px 0;font-weight:600">${esc(v || '—')}</td></tr>`
  const instructions = String(exam.instructions || '').split(/\n+/).filter(Boolean)
  const defaults = [
    'Bring this hall ticket and one photo identity proof. Entry is not allowed without them.',
    `Report at the centre by ${exam.reporting_time || '30 minutes before the exam'}. Late entry is not permitted after the exam starts.`,
    'Use only a blue/black ball-point pen to darken the OMR circles. Calculators, phones and smart watches are not allowed.',
    'Do not leave the hall before the exam ends. Any unfair means leads to disqualification.',
  ]
  return `<div class="page" style="padding:6mm 0">
    <div class="box">${crest('HALL TICKET', exam.exam_name)}
      <div style="display:flex;gap:16px;padding:14px 16px">
        <table style="flex:1;border-collapse:collapse;font-size:12.5px">
          ${row('Roll number', hallTicketNo(exam.id, c.roll_number))}
          ${row('Application no.', c.application_no)}
          ${row('Candidate name', c.student_name)}
          ${row("Father's name", c.father_name)}
          ${row("Mother's name", c.mother_name)}
          ${row('Date of birth', c.dob ? fmtDate(c.dob) : '')}
          ${row('Gender / Category', [c.gender, c.category].filter(Boolean).join(' · '))}
          ${row('Class applied', exam.class_target)}
        </table>
        <div style="width:120px;text-align:center">
          <div style="width:120px;height:150px;border:1.5px dashed #b8923a;border-radius:6px;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#faf8f3">
            ${photo ? `<img src="${esc(photo)}" style="width:100%;height:100%;object-fit:cover">` : '<span class="muted" style="font-size:10px;padding:6px">Affix recent passport photo, attested</span>'}
          </div>
          ${qr ? `<img src="${esc(qr)}" style="width:92px;height:92px;margin-top:8px">` : ''}
        </div>
      </div>
      <table class="grid" style="margin:0 16px 12px;width:calc(100% - 32px)">
        <tr><th>Exam date</th><th>Reporting</th><th>Exam time</th><th>Duration</th><th>Centre</th><th>Room / Seat</th></tr>
        <tr><td>${esc(fmtDate(exam.exam_date))}</td><td>${esc(exam.reporting_time || '—')}</td><td>${esc(exam.exam_time || '—')}</td>
        <td>${esc(exam.duration_mins)} min</td><td>${esc(exam.venue || 'GNSI, Khangabok')}</td><td>${esc(c.room || '—')}${c.seat_no ? ` / ${esc(c.seat_no)}` : ''}</td></tr>
      </table>
      <div style="margin:0 16px 12px;background:#fff5e0;border:1px solid #eadbb2;border-radius:8px;padding:8px 12px;font-size:11px">
        <b>Instructions</b><ol style="margin:4px 0 0 16px;padding:0">${(instructions.length ? instructions : defaults).map(i => `<li>${esc(i)}</li>`).join('')}</ol>
      </div>
      <div style="display:flex;justify-content:space-between;padding:22px 16px 12px;font-size:11px">
        <div>Candidate's signature<br><br>________________</div>
        <div style="text-align:center">Parent's signature<br><br>________________</div>
        <div style="text-align:right">Invigilator's signature<br><br>________________</div>
        <div style="text-align:right">Controller of Examinations<br><br>________________</div>
      </div>
    </div></div>`
}

// ── Admit card / registration slip (NTA-style layout, GNSI premium look) ───────────────
// slip = true → "Registration confirmation": same page without roll number, room and seat, which are only printed
// once staff issue the hall ticket. Logo + "11 Years of Legacy" seal come from /cert/logo.webp and
// /brand/gnsi-11-years-seal.webp on the site itself.
const BRAND_PHONES = OFFICE_PHONES
const BRAND_WEB = 'www.guidancekhangabok.in'
const asset = path => (typeof location !== 'undefined' ? location.origin : '') + path
const ADMIT_CSS = `
  @page{size:A4;margin:10mm}
  .page:has(.ac){break-inside:avoid}
  .ac{font-family:'Source Sans 3','Segoe UI',Arial,sans-serif;color:#1A1F2B;background:#fff;border:.4mm solid #0E2A5C;border-radius:3.5mm;overflow:hidden}
  .ac-body{padding:0 6mm 4.5mm}
  .ac *{box-sizing:border-box}
  .ac-head{display:grid;grid-template-columns:16mm 1fr 16mm;align-items:center;gap:4mm;padding:2.6mm 6mm;background:linear-gradient(120deg,#0B2250 0%,#123572 60%,#0B2250 100%);border-bottom:1.1mm solid #C9A24A}
  .ac-head img{width:16mm;height:16mm;object-fit:contain;display:block;filter:drop-shadow(0 .4mm .8mm rgba(0,0,0,.35))}
  .ac-org{text-align:center}
  .ac-org .n{font:700 19px/1.15 'Source Serif 4',Georgia,serif;color:#fff;letter-spacing:.04em}
  .ac-org .a{font-size:12px;color:#E9D9A8;margin-top:1.2mm;letter-spacing:.04em}
  .ac-org .r{font-size:12px;color:#C6D0E4;margin-top:.5mm}
  .ac-title{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:4mm;margin:2.2mm 0 2mm}
  .ac-title .t{text-align:center}
  .ac-title .t b{display:block;font:700 18px/1 'Source Serif 4',Georgia,serif;letter-spacing:.32em;color:#0E2A5C;padding-left:.32em}
  .ac-title .t b:after{content:'';display:block;width:16mm;height:.7mm;background:#C9A24A;margin:1.4mm auto 0;border-radius:1mm}
  .ac-title .t span{display:block;font-size:12px;font-weight:700;margin-top:1.8mm;color:#1A1F2B}
  .ac-title .t small{display:block;font-size:12px;color:#5B6375;margin-top:.6mm}
  .ac-copy{justify-self:end;border:.3mm solid #0E2A5C;border-radius:2mm;background:#F3F6FB;padding:1.4mm 3mm;text-align:center;font:700 12px/1.25 'Source Sans 3',Arial,sans-serif;letter-spacing:.14em;color:#1A2B4C;text-transform:uppercase}
  .ac-copy.dup{border-color:#8E1B1B;color:#8E1B1B;background:#FBF1F1}
  .ac-copy small{display:block;font-weight:600;letter-spacing:.02em;text-transform:none;font-size:12px;color:#5B6375}
  .ac-main{display:grid;grid-template-columns:1fr 38mm;border:.3mm solid #0E2A5C;border-radius:2.5mm;overflow:hidden}
  table.ac-d{width:100%;border-collapse:collapse;table-layout:fixed}
  table.ac-d th,table.ac-d td{border-bottom:.25mm solid #CDD2DC;padding:1mm 2.4mm;text-align:left;vertical-align:middle;font-size:12px}
  table.ac-d tr:last-child th,table.ac-d tr:last-child td{border-bottom:0}
  table.ac-d th{width:20%;font-weight:600;color:#44506A;background:#EEF2F8;font-size:12px;border-right:.25mm solid #CDD2DC}
  table.ac-d td{width:30%;font-weight:700;border-right:.25mm solid #CDD2DC}
  table.ac-d td:last-child{border-right:0}
  table.ac-d td.roll{padding-top:.9mm;padding-bottom:.9mm}
  table.ac-d td.roll span{display:inline-block;font:700 14.5px/1 'Source Code Pro','Consolas',monospace;letter-spacing:.05em;color:#fff;background:#0E2A5C;border-radius:1.6mm;padding:1.4mm 2.6mm;border-bottom:.6mm solid #C9A24A}
  table.ac-d td.name{font-size:12.5px;letter-spacing:.03em}
  .ac-side{border-left:.3mm solid #0E2A5C;background:#FAFBFD;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.4mm;padding:2.4mm 2mm}
  .ac-ph{width:28mm;height:35mm;border:.3mm dashed #7A8296;border-radius:1.6mm;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:12px;line-height:1.35;color:#7A8296;text-align:center;padding:2.5mm}
  .ac-ph.has{padding:0;border:.3mm solid #0E2A5C}
  .ac-ph img{width:100%;height:100%;object-fit:cover}
  .ac-cap{font-size:12px;color:#5B6375;text-align:center}
  .ac-qr{width:19mm;height:19mm;display:block;margin-top:.6mm}
  .ac-h{font:700 12px/1 'Source Sans 3',Arial,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#0E2A5C;margin:2.8mm 0 1.3mm;padding-left:2.2mm;border-left:1mm solid #C9A24A}
  table.ac-g{width:100%;border-collapse:separate;border-spacing:0;font-size:12px;border:.3mm solid #0E2A5C;border-radius:2.5mm;overflow:hidden}
  table.ac-g th{background:#0E2A5C;color:#fff;font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase;padding:1.2mm 2.4mm;text-align:left}
  table.ac-g td{border-top:.25mm solid #D5DAE3;padding:.8mm 2.4mm;font-weight:600}
  table.ac-g tr:nth-child(odd) td{background:#F7F9FC}
  table.ac-g td.c,table.ac-g th.c{text-align:center}
  table.ac-g tr.tot td{font-weight:700;background:#EEF2F8;color:#0E2A5C}
  .ac-sched{display:grid;grid-template-columns:1.1fr 1fr 1.5fr .8fr 1fr;border:.3mm solid #0E2A5C;border-radius:2.5mm;overflow:hidden}
  .ac-sched>div{padding:1mm 2.6mm;border-right:.25mm solid #D5DAE3}
  .ac-sched>div:nth-child(5){border-right:0}
  .ac-sched .k{display:block;font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#A07F2E;margin-bottom:.8mm}
  .ac-sched .v{font-size:12px;font-weight:700;color:#0E2A5C}
  .ac-sched .ctr{grid-column:1/-1;border-right:0;border-top:.25mm solid #D5DAE3;background:#F7F9FC;font-size:12px}
  .ac.tight .ac-sched>div{padding-top:1mm;padding-bottom:1mm}
  .ac .tba{font-weight:600;color:#6B7280;font-style:italic}
  .ac-ins{font-size:12px;line-height:1.45;color:#2A3142}
  .ac-ins ol{margin:0;padding-left:4.4mm;columns:2;column-gap:7mm}
  .ac-ins li{margin-bottom:.9mm;break-inside:avoid}
  .ac-sig{display:grid;grid-template-columns:repeat(3,1fr);gap:9mm;margin-top:6mm;font-size:12px;text-align:center;color:#4B5468}
  .ac-sig div{border-top:.3mm solid #0E2A5C;padding-top:1.2mm;font-weight:600}
  .ac-sig small{display:block;font-weight:400;font-size:12px;color:#7A8296}
  .ac-foot{display:flex;justify-content:space-between;gap:4mm;margin:3.4mm -6mm -4.5mm;padding:1.8mm 6mm;background:#0E2A5C;border-top:.7mm solid #C9A24A;font-size:12px;color:#DCE3F0}
  .ac-slip{margin:0 0 2.6mm;padding:1.8mm 3mm;border:.25mm solid #AEB5C3;background:#F4F6F9;font-size:12px}
  .ac-cut{margin-top:4mm;border-top:.3mm dashed #5B6375;text-align:center}
  .ac-cut span{position:relative;top:-2mm;background:#fff;padding:0 3mm;font-size:12px;letter-spacing:.14em;color:#5B6375;text-transform:uppercase}
  .ac-stub{border:.3mm solid #0E2A5C;border-radius:2.5mm;margin-top:1mm;display:grid;grid-template-columns:16mm 1fr 1fr 1.25fr;gap:3mm;align-items:center;padding:2mm 3mm;font-size:12px}
  .ac-stub .ph{width:16mm;height:20mm;border:.25mm solid #1A2B4C;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:12px;color:#7A8296}
  .ac-stub .ph img{width:100%;height:100%;object-fit:cover}
  .ac-stub .l{display:block;font-size:12px;font-weight:600;color:#5B6375;letter-spacing:.06em;text-transform:uppercase;margin-bottom:.4mm}
  .ac-stub .v{font-weight:700}
  .ac-stub .sg{height:7mm;border-bottom:.25mm solid #1A2B4C;margin-bottom:1.2mm}
  .ac-stub-t{grid-column:1/-1;display:flex;justify-content:space-between;font:700 12px 'Source Sans 3',Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#1A2B4C;border-bottom:.25mm solid #CDD2DC;padding-bottom:1.2mm}
  .ac.tight table.ac-d th,.ac.tight table.ac-d td{padding-top:1mm;padding-bottom:1mm}
  .ac.tight table.ac-g td{padding-top:.75mm;padding-bottom:.75mm}
  .ac.tight .ac-h{margin:2.6mm 0 1.2mm}
  .ac.tight .ac-sig{margin-top:6.5mm}
  .ac.tight .ac-head{padding-top:2mm;padding-bottom:2mm}
  .ac.tight .ac-title{margin:2.2mm 0 2mm}
  .ac.tight .ac-ins{font-size:12px;line-height:1.38}
  .ac.tight .ac-ins li{margin-bottom:.5mm}
  .ac.tight .ac-foot{margin-top:2.4mm;padding-top:1.3mm;padding-bottom:1.3mm}
  .page:has(.ac.tight) .ac-cut{margin-top:3mm}
  .page:has(.ac.tight) .ac-stub{padding:1.5mm 3mm;grid-template-columns:13mm 1fr 1fr 1.25fr}
  .page:has(.ac.tight) .ac-stub .ph{width:13mm;height:16mm}
  .page:has(.ac.tight) .ac-stub .sg{height:5.5mm}
  .ac.tight .ac-ph{height:32mm;width:26mm}
  @media print{.ac,.ac *{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`
// Safety net for very long custom instructions: shrink a card that would spill past one A4 page (277mm inside 10mm margins).
const AC_FIT = `<script>if(!window.__acFit){window.__acFit=1;var f=function(){var mm=document.createElement('div');mm.style.height='100mm';document.body.appendChild(mm);var max=mm.offsetHeight*2.68;mm.remove();document.querySelectorAll('.page').forEach(function(p){if(!p.querySelector('.ac'))return;p.style.zoom='';var h=p.offsetHeight;if(h>max)p.style.zoom=(max/h).toFixed(3)})};addEventListener('load',f);addEventListener('beforeprint',f)}</script>`
export const ADMIT_FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700&family=Source+Serif+4:wght@600;700&family=Source+Code+Pro:wght@600;700&display=swap">'
// A formal admit card in the manner of national examinations (NTA / UPSC): letterhead, title with the copy type,
// candidate details beside the photo, signature and QR code, one schedule table, the paper pattern, instructions and
// signatures. Blank exam values print as "To be announced".
// Staff-print options: duplicate = a reprint ("Duplicate copy" box), stub = the invigilator's cut-off counterfoil,
// issuedOn / issuedBy = printed in the footer line.
export function admitCardHtml(c, exam, { photo, signature, qr, slip = false, duplicate = false, stub = false, issuedOn = '', issuedBy = '' } = {}) {
  const rd = c.reg_details || {}
  const report = clock(exam.reporting_time)
  const defaults = [
    'Bring this admit card (printed) and one original photo ID (school ID or Aadhaar) with the same date of birth. Entry is not allowed without them.',
    `Report at the centre by ${report || 'the reporting time'}. No candidate is allowed in after the exam has started.`,
    'Carry only a blue / black ball-point pen. Mobile phones, calculators, smart watches and any electronic device are not allowed.',
    'Sit only on the seat given to you. Do not leave the hall before the exam ends.',
    'Unfair means or impersonation will lead to disqualification. The decision of the Controller of Examinations is final.',
    'Check that the photograph and details on this card are correct. Report any mistake to the office before the exam.',
  ]
  const instructions = String(exam.instructions || '').split(/\n+/).filter(Boolean)
  const list = instructions.length ? instructions : defaults
  const fee = Number(exam.application_fee) || 0
  const TBA = '<span class="tba">To be announced</span>'
  const val = v => (v ? esc(v) : TBA)
  const secs = examSections(exam).filter(x => x && x.name)
  const qs = x => Number(x.questions) || 0
  const totQ = secs.reduce((t, x) => t + qs(x), 0), totM = secs.reduce((t, x) => t + qs(x) * (Number(x.marks_each) || 0), 0)
  const letters = 'ABCDEFGHIJ'
  const mark = asset('/gnsi-mark.webp'), seal = asset('/brand/gnsi-11-years-seal.webp')
  const when = exam.exam_date ? esc(fmtDate(exam.exam_date)) : TBA
  const roll = hallTicketNo(exam.id, c.roll_number)
  const seat = [c.room, c.seat_no].filter(Boolean).join(' / ')
  const name = esc(String(c.student_name || '').toUpperCase())
  // The exam type is shown only when the exam's name doesn't already say it.
  const examName = String(exam.exam_name || '')
  const type = exam.exam_type && !examName.toLowerCase().includes(String(exam.exam_type).toLowerCase()) ? exam.exam_type : ''
  // "Class 5→6" means Class 5 pupils sit for admission to Class 6.
  const goal = String(exam.class_target || '').split(/→|->/).pop().trim()
  const target = classLabel(goal)
  const sub = [type, target && `For admission to ${target}`].filter(Boolean).join(' · ')
  const copy = slip ? '<div class="ac-copy">Registration slip<small>not valid for entry</small></div>'
    : `<div class="ac-copy${duplicate ? ' dup' : ''}">${duplicate ? 'Duplicate copy' : "Candidate's copy"}${issuedOn ? `<small>issued ${esc(fmtDate(issuedOn))}</small>` : ''}</div>`
  const pair = (k1, v1, k2, v2, cls1 = '') => `<tr><th>${k1}</th><td${cls1 ? ` class="${cls1}"` : ''}>${v1}</td><th>${k2}</th><td>${v2}</td></tr>`
  const or = v => esc(v || '—')
  const stubHtml = !stub || slip ? '' : `<div class="ac-cut"><span>✂ cut here · invigilator's counterfoil</span></div>
    <div class="ac-stub">
      <div class="ac-stub-t"><span>${esc(examName)} · counterfoil</span><span>${when}</span></div>
      <div class="ph">${photo ? `<img src="${esc(photo)}" alt="">` : 'Photo'}</div>
      <div><span class="l">Roll No.</span><div class="v" style="font:700 13.5px 'Source Code Pro',monospace;color:#1A2B4C">${esc(roll)}</div>
        <span class="l" style="margin-top:1.4mm">Room / Seat</span><div class="v">${seat ? esc(seat) : TBA}</div></div>
      <div><span class="l">Candidate</span><div class="v">${name}</div>
        <span class="l" style="margin-top:1.4mm">Application No.</span><div class="v">${or(c.application_no)}</div></div>
      <div><span class="l">Candidate's signature in the hall</span><div class="sg"></div><span class="l">Invigilator's signature</span><div class="sg" style="margin-bottom:0"></div></div>
    </div>`
  return `${ADMIT_FONTS}<style>${ADMIT_CSS}</style><div class="page"><div class="ac${stubHtml ? ' tight' : ''}">
    <div class="ac-head">
      <img src="${mark}" alt="GNSI">
      <div class="ac-org"><div class="n">GUIDANCE NAVODAYA &amp; SAINIK INSTITUTE</div>
        <div class="a">${esc(inst().address)}</div><div class="r">${BRAND_PHONES} · ${BRAND_WEB}</div></div>
      <img src="${seal}" alt="11 Years">
    </div>
    <div class="ac-body">
    <div class="ac-title">
      <div></div>
      <div class="t"><b>${slip ? 'REGISTRATION SLIP' : 'ADMIT CARD'}</b><span>${esc(examName)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>
      ${copy}
    </div>
    ${slip ? `<div class="ac-slip"><b>This is not the admit card yet.</b> Roll number, room and seat are printed on the admit card, which you can download from the same page once it is issued.</div>` : ''}
    <div class="ac-main">
      <table class="ac-d">
        ${pair('Roll number', slip ? 'Given on the admit card' : `<span>${esc(roll)}</span>`, 'Application no.', or(c.application_no), slip ? '' : 'roll')}
        <tr><th>Candidate's name</th><td colspan="3" class="name">${name}</td></tr>
        <tr><th>Father's name</th><td colspan="3">${or(c.father_name)}</td></tr>
        <tr><th>Mother's name</th><td colspan="3">${or(c.mother_name)}</td></tr>
        ${pair('Date of birth', esc(c.dob ? fmtDate(c.dob) : '—'), 'Gender', or(c.gender))}
        ${pair('Category', or(c.category), 'Class studying', or(classLabel(c.class_studying || exam.class_target)))}
        ${pair('Course', or([rd.course, rd.medium && `${rd.medium} medium`].filter(Boolean).join(' · ')), 'Application fee', fee > 0 ? `₹${fee.toLocaleString('en-IN')} · ${esc(c.fee_status || 'Unpaid')}` : 'No fee')}
      </table>
      <div class="ac-side">
        <div class="ac-ph${photo ? ' has' : ''}">${photo ? `<img src="${esc(photo)}" alt="">` : 'Affix a recent passport-size colour photograph'}</div>
        ${signature ? `<img src="${esc(signature)}" alt="" style="max-width:32mm;max-height:9mm;object-fit:contain"><div class="ac-cap">Candidate's signature</div>` : ''}
        ${qr ? `<img class="ac-qr" src="${esc(qr)}" alt=""><div class="ac-cap">Scan to verify</div>` : ''}
      </div>
    </div>
    <div class="ac-h">Examination schedule and centre</div>
    <div class="ac-sched">
      <div><span class="k">Date</span><span class="v">${when}</span></div>
      <div><span class="k">Reporting</span><span class="v">${val(report)}</span></div>
      <div><span class="k">Exam time</span><span class="v">${val(examWindow(exam.exam_time, exam.duration_mins))}</span></div>
      <div><span class="k">Duration</span><span class="v">${exam.duration_mins ? esc(exam.duration_mins) + ' min' : TBA}</span></div>
      <div><span class="k">${slip ? 'Centre' : 'Room / Seat'}</span><span class="v">${slip ? '—' : seat ? esc(seat) : TBA}</span></div>
      <div class="ctr"><b>Centre:</b> ${esc(exam.venue || inst().name)}${exam.venue ? '' : ` · ${esc(inst().address)}`}</div>
    </div>
    ${stubHtml ? `<div class="ac-h">Paper pattern</div><div class="ac-ins">${secs.map((x, i) => `<b>${letters[i] || i + 1}.</b> ${esc(x.name)}${qs(x) ? ` (${qs(x)})` : ''}`).join(' · ')}${totQ ? ` · <b>Total ${totQ} questions${totM ? `, ${totM} marks` : ''}</b>` : ''}</div>` : `
    <div class="ac-h">Paper pattern</div>
    <table class="ac-g">
      <tr><th style="width:9%">Part</th><th>Subject</th><th class="c" style="width:20%">Questions</th><th class="c" style="width:16%">Marks</th></tr>
      ${secs.map((x, i) => `<tr><td>${letters[i] || i + 1}</td><td>${esc(x.name)}</td><td class="c">${qs(x) || TBA}</td><td class="c">${qs(x) && Number(x.marks_each) ? qs(x) * Number(x.marks_each) : TBA}</td></tr>`).join('')}
      <tr class="tot"><td></td><td>Total</td><td class="c">${totQ || TBA}</td><td class="c">${totQ && totM ? totM : TBA}</td></tr>
    </table>
    `}
    <div class="ac-h">Instructions to the candidate</div>
    <div class="ac-ins"><ol>${list.map(i => `<li>${esc(i)}</li>`).join('')}</ol></div>
    <div class="ac-sig"><div>Candidate's signature<small>to be signed in front of the invigilator</small></div><div>Invigilator's signature<small>with date</small></div><div>Controller of Examinations<small>GNSI, Khangabok</small></div></div>
    <div class="ac-foot"><span>${slip ? 'Registration slip' : duplicate ? 'Duplicate copy' : "Candidate's copy"}${issuedOn ? ` · issued ${esc(fmtDate(issuedOn))}` : ''}${issuedBy ? ` by ${esc(issuedBy)}` : ''}</span><span>Verify this card: scan the QR code or visit ${BRAND_WEB}/admit-card</span></div>
  </div></div>${stubHtml}</div>${AC_FIT}`
}

// ── Half-page admit card: two cards on one A4 sheet ─────────────────────────────────────────────────────────────
// The same card as admitCardHtml, laid out for half an A4 page (190 × 132mm inside 10mm margins), so the office
// can print two students per sheet and cut along the line. No counterfoil (there is no room for it).
const ADMIT_HALF_CSS = `
  @page{size:A4;margin:10mm}
  .ah-sheet{display:flex;flex-direction:column;height:276mm;break-inside:avoid}
  .ah-sheet .ah-cut{flex:0 0 6mm;display:flex;align-items:center;justify-content:center;position:relative}
  .ah-sheet .ah-cut:before{content:'';position:absolute;left:-10mm;right:-10mm;top:50%;border-top:.3mm dashed #7A8296}
  .ah-sheet .ah-cut span{position:relative;background:#fff;padding:0 3mm;font:600 9px 'Source Sans 3',Arial,sans-serif;letter-spacing:.16em;color:#7A8296;text-transform:uppercase}
  .ah{flex:0 0 135mm;height:135mm;overflow:hidden;font-family:'Source Sans 3','Segoe UI',Arial,sans-serif;font-size:12px;color:#1A1F2B;background:#fff;border:.35mm solid #0E2A5C;border-radius:3mm;display:flex;flex-direction:column}
  .ah.blank{border:.3mm dashed #CDD2DC;background:#fff}
  .ah *{box-sizing:border-box}
  .ah-in{display:flex;flex-direction:column;flex:1;min-height:0}
  .ah-head{display:grid;grid-template-columns:10mm 1fr 10mm;align-items:center;gap:3mm;padding:1.3mm 4mm;background:linear-gradient(120deg,#0B2250 0%,#123572 60%,#0B2250 100%);border-bottom:.8mm solid #C9A24A}
  .ah-head img{width:10mm;height:10mm;object-fit:contain;display:block}
  .ah-org{text-align:center;line-height:1.15}
  .ah-org .n{font:700 16px/1.1 'Source Serif 4',Georgia,serif;color:#fff;letter-spacing:.04em}
  .ah-org .a{font-size:12px;color:#E9D9A8;margin-top:.4mm}
  .ah-body{padding:1.6mm 4mm 0;display:flex;flex-direction:column;gap:1.4mm;flex:1 0 auto}
  .ah-body>*,.ah-in>*{flex-shrink:0}
  .ah-title{display:flex;align-items:center;justify-content:space-between;gap:3mm}
  .ah-title .t{font-size:12px;line-height:1.25}
  .ah-title .t b{font:700 15px/1 'Source Serif 4',Georgia,serif;letter-spacing:.22em;color:#0E2A5C;margin-right:2.4mm}
  .ah-title .t span{font-weight:700}
  .ah-title .t small{font-size:12px;color:#5B6375;margin-left:1.6mm}
  .ah-copy{border:.3mm solid #0E2A5C;border-radius:1.6mm;background:#F3F6FB;padding:.5mm 2.2mm;text-align:center;font:700 12px/1.2 'Source Sans 3',Arial,sans-serif;color:#0E2A5C;flex-shrink:0}
  .ah-copy.dup{border-color:#8E1B1B;color:#8E1B1B;background:#FBF1F1}
  .ah-copy small{display:block;font-weight:600;font-size:12px;color:#5B6375}
  .ah-main{display:grid;grid-template-columns:1fr 30mm;border:.3mm solid #0E2A5C;border-radius:2mm;overflow:hidden}
  table.ah-d{width:100%;border-collapse:collapse;table-layout:fixed}
  table.ah-d th,table.ah-d td{border-bottom:.25mm solid #D5DAE3;padding:1mm 1.8mm;text-align:left;vertical-align:middle;font-size:12px;line-height:1.2}
  table.ah-d tr:last-child th,table.ah-d tr:last-child td{border-bottom:0}
  table.ah-d th{width:18%;font-weight:600;color:#44506A;background:#EEF2F8;border-right:.25mm solid #D5DAE3}
  table.ah-d td{width:32%;font-weight:700;border-right:.25mm solid #D5DAE3}
  table.ah-d td:last-child{border-right:0}
  table.ah-d td.roll span{display:inline-block;font:700 13px/1 'Source Code Pro','Consolas',monospace;letter-spacing:.03em;color:#fff;background:#0E2A5C;border-radius:1.2mm;padding:.7mm 1.6mm;border-bottom:.5mm solid #C9A24A}
  table.ah-d td.name{font-size:13px;letter-spacing:.02em}
  .ah-side{border-left:.3mm solid #0E2A5C;background:#FAFBFD;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1mm;padding:1.2mm}
  .ah-ph{width:22mm;height:27mm;border:.3mm dashed #7A8296;border-radius:1.2mm;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:12px;line-height:1.2;color:#7A8296;text-align:center;padding:1mm}
  .ah-ph.has{padding:0;border:.3mm solid #0E2A5C}
  .ah-ph img{width:100%;height:100%;object-fit:cover}
  .ah-qr{width:15mm;height:15mm;display:block}
  .ah-cap{font-size:12px;color:#5B6375;line-height:1.1;text-align:center}
  .ah-sched{display:grid;grid-template-columns:1.05fr .95fr 1.55fr .8fr 1fr;border:.3mm solid #0E2A5C;border-radius:2mm;overflow:hidden}
  .ah-sched>div{padding:.6mm 1.8mm;border-right:.25mm solid #D5DAE3;font-size:12px;line-height:1.2}
  .ah-sched>div:nth-child(5){border-right:0}
  .ah-sched .k{display:block;font-size:12px;font-weight:600;color:#A07F2E}
  .ah-sched .v{font-size:12px;font-weight:700;color:#0E2A5C}
  .ah-sched .ctr{grid-column:1/-1;border-right:0;border-top:.25mm solid #D5DAE3;background:#F7F9FC}
  .ah-paper{font-size:12px;color:#2A3142;line-height:1.25}
  .ah-paper b{color:#0E2A5C}
  .ah-ins{font-size:12px;line-height:1.25;color:#2A3142}
  .ah-ins ol{margin:0;padding-left:4.4mm;columns:2;column-gap:5mm}
  .ah-ins li{break-inside:avoid;margin-bottom:.4mm}
  .ah-sig{display:grid;grid-template-columns:repeat(3,1fr);gap:6mm;margin-top:auto;padding-top:4.5mm;font-size:12px;text-align:center;color:#4B5468}
  .ah-sig div{border-top:.3mm solid #0E2A5C;padding-top:.5mm;font-weight:600}
  .ah-foot{display:flex;justify-content:space-between;gap:3mm;margin-top:1.2mm;padding:.5mm 4mm;background:#0E2A5C;border-top:.5mm solid #C9A24A;font-size:12px;color:#DCE3F0;white-space:nowrap}
  .ah .tba{font-weight:600;color:#6B7280;font-style:italic}
  @media print{.ah,.ah *{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`
// Shrinks a half card whose contents (e.g. long custom instructions) would spill past its box.
const AH_FIT = `<script>if(!window.__ahFit){window.__ahFit=1;var g=function(){document.querySelectorAll('.ah-in').forEach(function(e){e.style.zoom='';var box=e.parentNode.clientHeight,h=e.scrollHeight;if(h>box+1)e.style.zoom=(box/h).toFixed(3)})};addEventListener('load',g);addEventListener('beforeprint',g)}</script>`

export function admitCardHalfHtml(c, exam, { photo, qr, duplicate = false, issuedOn = '', issuedBy = '' } = {}) {
  const rd = c.reg_details || {}
  const report = clock(exam.reporting_time)
  const defaults = [
    'Bring this card and a photo ID (school ID or Aadhaar).',
    `Report by ${report || 'the reporting time'}. No entry after the exam starts.`,
    'Only a blue / black ball pen. No phones or calculators.',
    'Sit on your own seat. Stay until the exam ends.',
    'Unfair means lead to disqualification.',
    'Check your details; report any mistake to the office.',
  ]
  const custom = String(exam.instructions || '').split(/\n+/).filter(Boolean)
  const list = custom.length ? custom : defaults
  const fee = Number(exam.application_fee) || 0
  const TBA = '<span class="tba">To be announced</span>'
  const val = v => (v ? esc(v) : TBA)
  const secs = examSections(exam).filter(x => x && x.name)
  const qs = x => Number(x.questions) || 0
  const totQ = secs.reduce((t, x) => t + qs(x), 0), totM = secs.reduce((t, x) => t + qs(x) * (Number(x.marks_each) || 0), 0)
  const mark = asset('/gnsi-mark.webp'), seal = asset('/brand/gnsi-11-years-seal.webp')
  const when = exam.exam_date ? esc(fmtDate(exam.exam_date)) : TBA
  const roll = hallTicketNo(exam.id, c.roll_number)
  const seat = [c.room, c.seat_no].filter(Boolean).join(' / ')
  const name = esc(String(c.student_name || '').toUpperCase())
  const examName = String(exam.exam_name || '')
  const goal = String(exam.class_target || '').split(/→|->/).pop().trim()
  const target = classLabel(goal)
  const or = v => esc(v || '—')
  const pair = (k1, v1, k2, v2, cls1 = '') => `<tr><th>${k1}</th><td${cls1 ? ` class="${cls1}"` : ''}>${v1}</td><th>${k2}</th><td>${v2}</td></tr>`
  const paper = secs.length ? `<div class="ah-paper"><b>Paper:</b> ${secs.map(x => `${esc(x.name)}${qs(x) ? ` ${qs(x)}` : ''}`).join(' · ')}${totQ ? ` · <b>Total ${totQ} questions${totM ? `, ${totM} marks` : ''}</b>` : ''}</div>` : ''
  return `<div class="ah"><div class="ah-in">
    <div class="ah-head">
      <img src="${mark}" alt="GNSI">
      <div class="ah-org"><div class="n">GUIDANCE NAVODAYA &amp; SAINIK INSTITUTE</div><div class="a">${esc(inst().address)} · ${BRAND_PHONES}</div></div>
      <img src="${seal}" alt="11 Years">
    </div>
    <div class="ah-body">
      <div class="ah-title">
        <div class="t"><b>ADMIT CARD</b><span>${esc(examName)}</span>${target ? `<small>· for admission to ${esc(target)}</small>` : ''}</div>
        <div class="ah-copy${duplicate ? ' dup' : ''}">${duplicate ? 'Duplicate copy' : "Candidate's copy"}${issuedOn ? `<small>issued ${esc(fmtDate(issuedOn))}</small>` : ''}</div>
      </div>
      <div class="ah-main">
        <table class="ah-d">
          ${pair('Roll number', `<span>${esc(roll)}</span>`, 'Application no.', or(c.application_no), 'roll')}
          <tr><th>Candidate</th><td colspan="3" class="name">${name}</td></tr>
          ${pair("Father's name", or(c.father_name), "Mother's name", or(c.mother_name))}
          ${pair('Date of birth', esc(c.dob ? fmtDate(c.dob) : '—'), 'Gender', or(c.gender))}
          ${pair('Category', or(c.category), 'Class studying', or(classLabel(c.class_studying || exam.class_target)))}
          ${pair('Course', or([rd.course, rd.medium && `${rd.medium} medium`].filter(Boolean).join(' · ')), 'Fee', fee > 0 ? `₹${fee.toLocaleString('en-IN')} · ${esc(c.fee_status || 'Unpaid')}` : 'No fee')}
        </table>
        <div class="ah-side">
          <div class="ah-ph${photo ? ' has' : ''}">${photo ? `<img src="${esc(photo)}" alt="">` : 'Affix a recent passport-size photo'}</div>
          ${qr ? `<img class="ah-qr" src="${esc(qr)}" alt=""><div class="ah-cap">Scan to verify</div>` : ''}
        </div>
      </div>
      <div class="ah-sched">
        <div><span class="k">Date</span><span class="v">${when}</span></div>
        <div><span class="k">Reporting</span><span class="v">${val(report)}</span></div>
        <div><span class="k">Exam time</span><span class="v">${val(examWindow(exam.exam_time, exam.duration_mins))}</span></div>
        <div><span class="k">Duration</span><span class="v">${exam.duration_mins ? esc(exam.duration_mins) + ' min' : TBA}</span></div>
        <div><span class="k">Room / Seat</span><span class="v">${seat ? esc(seat) : TBA}</span></div>
        <div class="ctr"><b>Centre:</b> ${esc(exam.venue || inst().name)}${exam.venue ? '' : ` · ${esc(inst().address)}`}</div>
      </div>
      ${paper}
      <div class="ah-ins"><ol>${list.map(i => `<li>${esc(i)}</li>`).join('')}</ol></div>
      <div class="ah-sig"><div>Candidate's signature</div><div>Invigilator's signature</div><div>Controller of Examinations</div></div>
    </div>
    <div class="ah-foot"><span>${duplicate ? 'Duplicate copy' : "Candidate's copy"}${issuedOn ? ` · issued ${esc(fmtDate(issuedOn))}` : ''}${issuedBy ? ` by ${esc(issuedBy)}` : ''}</span><span>Verify: QR code or ${BRAND_WEB}/admit-card</span></div>
  </div></div>`
}
// Two half cards per A4 sheet, with a cut line between them. An odd last card gets an empty lower half.
export function admitCardsTwoUpHtml(halves) {
  const sheets = []
  for (let i = 0; i < halves.length; i += 2) {
    sheets.push(`<div class="page ah-sheet">${halves[i]}<div class="ah-cut"><span>✂ cut here</span></div>${halves[i + 1] || '<div class="ah blank"></div>'}</div>`)
  }
  return `${ADMIT_FONTS}<style>${ADMIT_HALF_CSS}</style>${sheets.join('')}${AH_FIT}`
}

// ── Attendance sheet (one page per room) ──────────────────────────────────────
export function attendanceSheetHtml(exam, room, cands, photos = {}) {
  const rows = cands.map(c => `<tr style="height:46px">
    <td>${esc(c.seat_no || '')}</td><td style="font-family:monospace">${esc(hallTicketNo(exam.id, c.roll_number))}</td>
    <td>${photos[c.id] ? `<img src="${esc(photos[c.id])}" style="width:34px;height:42px;object-fit:cover">` : ''}</td>
    <td><b>${esc(c.student_name)}</b><div class="muted">${esc(c.father_name || '')}</div></td>
    <td>${esc(c.paper_set || 'A')}</td><td></td><td></td><td></td></tr>`).join('')
  return `<div class="page">${crest('ATTENDANCE SHEET', exam.exam_name)}
    <div style="display:flex;justify-content:space-between;margin:10px 0;font-size:12px">
      <div><b>Room:</b> ${esc(room)} &nbsp; <b>Date:</b> ${esc(fmtDate(exam.exam_date))} &nbsp; <b>Time:</b> ${esc(exam.exam_time || '')}</div>
      <div><b>Candidates:</b> ${cands.length}</div></div>
    <table class="grid"><thead><tr><th>Seat</th><th>Roll no.</th><th>Photo</th><th>Candidate</th><th>Set</th><th>Booklet no.</th><th>OMR no.</th><th>Signature</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <div style="display:flex;justify-content:space-between;margin-top:18px;font-size:11px">
      <div>Present: ____ &nbsp; Absent: ____</div><div>Invigilator: ______________________</div></div></div>`
}

// Door notice: roll-number range per room.
export function seatingPlanHtml(exam, rooms) {
  const rows = rooms.map(r => `<tr><td><b>${esc(r.name)}</b></td><td style="font-family:monospace">${esc(r.from)} — ${esc(r.to)}</td><td>${r.count}</td></tr>`).join('')
  return `<div class="page">${crest('SEATING PLAN', exam.exam_name)}
    <h2 style="margin:16px 0 8px">${esc(fmtDate(exam.exam_date))} · ${esc(exam.exam_time || '')}</h2>
    <table class="grid" style="font-size:15px"><thead><tr><th>Room</th><th>Roll numbers</th><th>Candidates</th></tr></thead><tbody>${rows}</tbody></table></div>`
}

// ── Question booklet ──────────────────────────────────────────────────────────
// Letterhead with the logo and seal, navy lines and borders instead of solid
// fills for anything that carries text, so the booklet keeps its look when the
// browser's "Background graphics" is off and when it is photocopied in black.
const PAPER_CSS = `<style>
  .qp-lh{display:grid;grid-template-columns:22mm 1fr 22mm;align-items:center;gap:4mm;padding-bottom:2.4mm;border-bottom:1.2mm double #0E2A5C}
  .qp-lh img{width:22mm;height:22mm;object-fit:contain}
  .qp-lh .c{text-align:center}
  .qp-lh .n{font:700 21px/1.15 Georgia,'Times New Roman',serif;color:#0E2A5C}
  .qp-lh .a,.qp-lh .p{font-size:11.5px;color:#374151;margin-top:.8mm}
  .qp-gold{border-top:.9mm solid #C9A24A;margin-top:.8mm}
  .qp-title{display:flex;justify-content:space-between;align-items:center;margin:5mm 0 3mm}
  .qp-title b{display:block;font-size:12.5px;letter-spacing:.3em;color:#6b5312}
  .qp-title h1{font:700 20px/1.2 Georgia,serif;color:#0E2A5C;margin-top:1mm}
  .qp-set{border:.8mm solid #0E2A5C;border-radius:2mm;padding:1.6mm 6mm;text-align:center;color:#0E2A5C}
  .qp-set small{display:block;font-size:10px;letter-spacing:.2em;font-weight:700}
  .qp-set span{font:800 28px/1 Georgia,serif}
  .qp-t{width:100%;border-collapse:collapse}
  .qp-t th,.qp-t td{border:.3mm solid #0E2A5C;padding:2mm 3mm;text-align:left;font-size:12.5px}
  .qp-t th{color:#0E2A5C;font-weight:700;width:20%}
  .qp-t.boxes td{height:9mm}
  .qp-cells{display:flex;gap:1.5mm}.qp-cells i{display:block;width:7.5mm;height:7.5mm;border:.3mm solid #0E2A5C}
  .qp-t.secs th{width:auto;font-size:11px;letter-spacing:.06em;text-transform:uppercase;border-bottom:.8mm solid #0E2A5C}
  .qp-t.secs td{border-color:#9aa3b5}
  .qp-t.secs tr.tot td{font-weight:700;border-top:.6mm solid #0E2A5C}
  .qp-h{font-size:12.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#0E2A5C;margin:4mm 0 2mm;padding-left:2.5mm;border-left:1.2mm solid #C9A24A}
  .qp-ins ol{margin:0;padding-left:5mm;font-size:12.5px}.qp-ins li{margin-bottom:1.2mm;line-height:1.45}
  .qp-dno{margin-top:4mm;border:.6mm solid #0E2A5C;padding:3mm;text-align:center;font-weight:800;font-size:13.5px;letter-spacing:.18em;color:#0E2A5C}
  .qp-sig{display:grid;grid-template-columns:1fr 1fr;gap:20mm;margin-top:9mm;text-align:center;font-size:12px}
  .qp-sig div{border-top:.3mm solid #111;padding-top:1.5mm}
  .qp-run{display:flex;justify-content:space-between;align-items:center;border-bottom:.5mm solid #0E2A5C;padding-bottom:1.5mm;margin-bottom:3mm;font-size:11px;color:#0E2A5C;font-weight:700}
  .qp-run img{height:8mm;vertical-align:middle;margin-right:2mm}
  .qp-run .s{border:.4mm solid #0E2A5C;padding:.4mm 3mm;border-radius:1mm}
  .qp-cols{columns:2;column-gap:9mm;column-rule:.3mm solid #c9cfdb}
  .qp-band{column-span:all;break-after:avoid;display:flex;justify-content:space-between;border:.5mm solid #0E2A5C;border-left:3mm solid #0E2A5C;padding:2mm 3mm;margin:3mm 0;font-size:13px;font-weight:700;color:#0E2A5C;letter-spacing:.06em;text-transform:uppercase}
  .qp-band span{font-size:11.5px;letter-spacing:0;text-transform:none;font-weight:600}
  .qp-q{break-inside:avoid;margin-bottom:3.4mm;line-height:1.45;font-size:12.5px}
  .qp-q .t{display:flex;gap:1.5mm;font-weight:600}.qp-q .t b{min-width:7mm;color:#0E2A5C}
  .qp-q .o{display:grid;grid-template-columns:1fr 1fr;gap:.6mm 4mm;padding-left:8.5mm;margin-top:1mm}
  .qp-q img{max-width:100%;max-height:160px;margin:1mm 0 0 8.5mm}
  .qp-end{text-align:center;margin-top:5mm;font-weight:700;letter-spacing:.2em;color:#0E2A5C}
  .qp-rough{border:.3mm dashed #6b7280;height:235mm}
  .qp-key td{border:.3mm solid #9aa3b5;text-align:center;padding:1.4mm 0;font-size:13px}
  .qp-key td small{display:block;font-size:10px;color:#4b5563}
  .qp-key th{color:#0E2A5C;border:.3mm solid #0E2A5C;border-bottom:.6mm solid #0E2A5C;padding:1.6mm 2mm;text-align:left;font-size:12px}
  .qp-conf{float:right;border:.5mm solid #8E1B1B;color:#8E1B1B;font-weight:800;letter-spacing:.2em;padding:.8mm 3mm;font-size:12px}
  @media print{.qp-lh,.qp-lh *,.qp-gold{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style>`
const paperHead = (kicker, exam, set) => `
  <div class="qp-lh"><img src="${esc(asset('/cert/logo.webp'))}" alt=""><div class="c"><div class="n">${esc(inst().name)}</div>
    <div class="a">${esc(inst().address)}</div><div class="p">${esc(BRAND_PHONES)} · ${esc(BRAND_WEB)}</div></div>
    <img src="${esc(asset('/brand/gnsi-11-years-seal.webp'))}" alt=""></div><div class="qp-gold"></div>
  <div class="qp-title"><div><b>${esc(kicker)}</b><h1>${esc(exam.exam_name)}</h1></div><div class="qp-set"><small>SET</small><span>${esc(set)}</span></div></div>`
const longDate = d => (d ? new Date(d).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '—')
const paperWhen = exam => [longDate(exam.exam_date), exam.exam_time ? examWindow(exam.exam_time, exam.duration_mins) : ''].filter(Boolean).join(' · ')

export function paperHtml(exam, paper, set, sections) {
  const order = paper.order?.[set] || paper.order.A
  const key = order.map(i => ({ ...paper.questions[i] }))
  const ranges = sectionRanges(exam, key.map(q => ({ sec: q.sec, marks: q.marks })))
  const total = key.reduce((t, q) => t + q.marks, 0)
  const neg = Number(exam.negative_marks) > 0
  const mins = Number(exam.duration_mins) || 0
  const run = label => `<div class="qp-run"><div><img src="${esc(asset('/cert/logo.webp'))}" alt="">${esc(exam.exam_name)} · ${esc(label)}</div><div class="s">SET ${esc(set)}</div></div>`
  let body = `${PAPER_CSS}<div class="page">${paperHead('QUESTION BOOKLET', exam, set)}
    <table class="qp-t"><tr><th>Date</th><td>${esc(longDate(exam.exam_date))}</td><th>Time</th><td>${esc(exam.exam_time ? examWindow(exam.exam_time, mins) : '—')}</td></tr>
      <tr><th>Duration</th><td>${mins ? `${mins} minutes` : '—'}</td><th>Maximum marks</th><td>${total} (${key.length} questions)</td></tr>
      <tr><th>Venue</th><td>${esc(exam.venue || 'GNSI, Khangabok')}</td><th>Negative marking</th><td>${neg ? `${esc(exam.negative_marks)} per wrong answer` : 'None'}</td></tr></table>
    <table class="qp-t boxes" style="margin-top:3mm"><tr><th>Roll number</th><td><div class="qp-cells">${'<i></i>'.repeat(6)}</div></td></tr><tr><th>Candidate's name</th><td></td></tr><tr><th>Room / Seat no.</th><td></td></tr></table>
    <div class="qp-h">Sections</div>
    <table class="qp-t secs"><tr><th>Section</th><th>Question nos.</th><th>Questions</th><th>Marks each</th><th>Marks</th></tr>
      ${ranges.map((r, i) => `<tr><td>${i + 1}. ${esc(r.name)}</td><td>${r.from}–${r.to}</td><td>${r.count}</td><td>${esc(r.marks_each)}</td><td>${r.max}</td></tr>`).join('')}
      <tr class="tot"><td>Total</td><td>1–${key.length}</td><td>${key.length}</td><td></td><td>${total}</td></tr></table>
    <div class="qp-h">Instructions to candidates</div><div class="qp-ins"><ol>
      <li>Write your roll number and name in the boxes above and on the OMR sheet.</li>
      <li>Check that this booklet is <b>Set ${esc(set)}</b> and has all ${key.length} questions. Tell the invigilator at once if a page is missing or unclear.</li>
      <li>Each question has four options (A), (B), (C) and (D). Only one is correct. Darken that circle fully on the OMR sheet with a <b>blue or black ball pen</b>.</li>
      ${neg ? `<li>${esc(exam.negative_marks)} mark(s) will be deducted for every wrong answer.</li>` : '<li>There is no negative marking, so try every question.</li>'}
      <li>Do rough work only on the last page of this booklet. Do not write anything else on the OMR sheet.</li>
      <li>Calculators, mobile phones and watches that can store notes are not allowed.</li>
      <li>Do not leave the room before the exam ends. Hand over the OMR sheet to the invigilator before you leave.</li></ol></div>
    <div class="qp-dno">DO NOT OPEN THIS BOOKLET UNTIL YOU ARE TOLD TO DO SO</div>
    <div class="qp-sig"><div>Candidate's signature</div><div>Invigilator's signature</div></div></div>`
  body += `<div class="page">${run('Question booklet')}<div class="qp-cols">`
  let curSec = -1
  key.forEach((q, i) => {
    if (q.sec !== curSec) {
      curSec = q.sec
      const r = ranges.find(x => x.from <= i + 1 && x.to >= i + 1)
      body += `<div class="qp-band">Section ${curSec + 1} · ${esc(sections[curSec]?.name || '')}${r ? `<span>Questions ${r.from}–${r.to} · ${r.max} marks</span>` : ''}</div>`
    }
    body += `<div class="qp-q"><div class="t"><b>${i + 1}.</b><span>${esc(q.q)}</span></div>
      ${q.img ? `<img src="${esc(q.img)}" alt="">` : ''}
      <div class="o"><span>(A) ${esc(q.a)}</span><span>(B) ${esc(q.b)}</span>${q.c ? `<span>(C) ${esc(q.c)}</span>` : ''}${q.d ? `<span>(D) ${esc(q.d)}</span>` : ''}</div></div>`
  })
  body += `</div><div class="qp-end">— END OF QUESTION PAPER —</div></div>`
  body += `<div class="page">${run('Rough work')}<div class="qp-rough"></div></div>`
  return body
}

export function answerKeyHtml(exam, keysBySet) {
  const pages = Object.entries(keysBySet).map(([set, key]) => {
    const ranges = sectionRanges(exam, key.map(k => ({ sec: k.sec, marks: k.marks })))
    const rows = []
    const live = ranges.filter(r => r.count)
    const blocks = live.length ? live : [{ name: '', from: 1, to: key.length }]
    for (const r of blocks) {
      if (r.name) rows.push(`<tr><th colspan="10">${esc(r.name)} (Q${r.from}–${r.to})</th></tr>`)
      for (let i = r.from - 1; i < r.to; i += 10) {
        const cells = key.slice(i, Math.min(r.to, i + 10)).map((k, j) => `<td><small>Q${i + j + 1}</small><b>${esc(k.correct || '?')}</b></td>`)
        while (cells.length < 10) cells.push('<td></td>')
        rows.push(`<tr>${cells.join('')}</tr>`)
      }
    }
    return `<div class="page">${paperHead('ANSWER KEY', exam, set)}
      <div style="margin-bottom:3mm;font-size:12px"><span class="qp-conf">CONFIDENTIAL</span>${esc(paperWhen(exam))} · for evaluators only</div>
      <table class="qp-t qp-key">${rows.join('')}</table>
      <div class="qp-sig"><div>Prepared by</div><div>Controller of Examinations</div></div></div>`
  })
  return PAPER_CSS + pages.join('')
}

// ── OMR answer sheet ──────────────────────────────────────────────────────────
// serial: the sheet's own OMR serial number (written in the attendance sheet's "OMR no." column).
export function omrSheetHtml(exam, n, cand, { serial = '' } = {}) {
  const roll = cand ? hallTicketNo(exam.id, cand.roll_number) : ''
  const sl = serial === '' || serial == null ? '' : `<div style="display:flex;justify-content:flex-end;margin-top:8px"><div style="border:1.5px solid #132a4f;border-radius:6px;padding:4px 12px;text-align:center"><div style="font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:#5d6b82;font-weight:700">OMR Sl. No.</div><div style="font:800 20px/1.1 'Courier New',monospace;color:#132a4f;letter-spacing:.08em">${esc(serial)}</div></div></div>`
  const bubble = l => `<span style="display:inline-flex;width:15px;height:15px;border:1.3px solid #132a4f;border-radius:50%;align-items:center;justify-content:center;font-size:8.5px;margin:0 2px">${l}</span>`
  const perCol = 25
  const cols = []
  for (let s = 0; s < n; s += perCol) {
    const items = []
    for (let i = s; i < Math.min(n, s + perCol); i++) items.push(`<div style="display:flex;align-items:center;height:21px"><span style="width:28px;text-align:right;margin-right:6px;font-weight:700;font-size:10px">${i + 1}</span>${['A', 'B', 'C', 'D'].map(bubble).join('')}</div>`)
    cols.push(`<div style="border:1px solid #d9d2c2;border-radius:6px;padding:6px 8px">${items.join('')}</div>`)
  }
  return `<div class="page">${crest('OMR ANSWER SHEET', exam.exam_name)}${sl}
    <table class="grid" style="margin:10px 0"><tr><th>Roll number</th><td style="font-family:monospace;font-size:14px">${esc(roll)}</td><th>Set</th><td style="font-size:16px;font-weight:800">${esc(cand?.paper_set || '')}</td></tr>
    <tr><th>Candidate name</th><td>${esc(cand?.student_name || '')}</td><th>Signature</th><td></td></tr></table>
    <div class="muted" style="font-size:10.5px;margin-bottom:6px">Darken ONE circle per question completely with a blue/black ball-point pen. More than one circle counts as a wrong answer.</div>
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:6px">${cols.join('')}</div>
    <div style="display:flex;justify-content:space-between;margin-top:14px;font-size:11px"><div>Invigilator: ______________</div><div>Checked by: ______________</div></div></div>`
}

// ── Merit list ────────────────────────────────────────────────────────────────
export function meritListHtml(exam, rows, sections, { title = 'MERIT LIST', showCategory = true } = {}) {
  const tr = rows.map(r => `<tr><td>${r.rank}</td>${showCategory ? `<td>${esc(r.category || 'General')} · ${r.category_rank}</td>` : ''}
    <td style="font-family:monospace">${esc(hallTicketNo(exam.id, r.roll_number))}</td><td><b>${esc(r.student_name)}</b><div class="muted">${esc(r.father_name || '')}</div></td>
    ${sections.map(s => `<td>${esc(r.scores?.[s.name] ?? '')}</td>`).join('')}<td><b>${esc(r.total)}</b></td><td>${esc(r.statusLabel || '')}</td></tr>`).join('')
  return `<div>${crest(title, exam.exam_name)}
    <div style="margin:10px 0" class="muted">Exam date ${esc(fmtDate(exam.exam_date))} · Qualifying marks ${esc(exam.passing_marks)} · Published ${esc(fmtDate(new Date()))}</div>
    <table class="grid"><thead><tr><th>Rank</th>${showCategory ? '<th>Category rank</th>' : ''}<th>Roll no.</th><th>Candidate</th>${sections.map(s => `<th>${esc(s.name)}</th>`).join('')}<th>Total</th><th>Status</th></tr></thead>
    <tbody>${tr}</tbody></table>
    <div class="foot">Ties are broken by section marks in paper order, then by age (older first).</div></div>`
}

// ── Scorecard ─────────────────────────────────────────────────────────────────
export function scorecardHtml(exam, r, sections, { qr } = {}) {
  const max = s => (Number(s.questions) || 0) * (Number(s.marks_each) || 0)
  const totalMax = sections.reduce((t, s) => t + max(s), 0)
  return `<div class="page" style="padding:6mm 0"><div class="box">${crest('SCORECARD', exam.exam_name)}
    <div style="display:flex;gap:16px;padding:14px 16px">
      <table style="flex:1;font-size:12.5px">
        <tr><td class="muted">Roll number</td><td><b>${esc(hallTicketNo(exam.id, r.roll_number))}</b></td></tr>
        <tr><td class="muted">Candidate</td><td><b>${esc(r.student_name)}</b></td></tr>
        <tr><td class="muted">Father's name</td><td>${esc(r.father_name || '—')}</td></tr>
        <tr><td class="muted">Category</td><td>${esc(r.category || 'General')}</td></tr>
      </table>${qr ? `<img src="${esc(qr)}" style="width:90px;height:90px">` : ''}</div>
    <table class="grid" style="margin:0 16px;width:calc(100% - 32px)"><thead><tr><th>Section</th><th>Max marks</th><th>Marks obtained</th></tr></thead><tbody>
      ${sections.map(s => `<tr><td>${esc(s.name)}</td><td>${max(s) || '—'}</td><td><b>${esc(r.scores?.[s.name] ?? '—')}</b></td></tr>`).join('')}
      <tr><th>Total</th><th>${totalMax || esc(exam.total_marks)}</th><th>${esc(r.total)}</th></tr></tbody></table>
    <div style="display:flex;gap:10px;margin:14px 16px">
      ${[['Overall rank', r.rank], [`${r.category || 'General'} rank`, r.category_rank], ['Correct', r.correct ?? '—'], ['Wrong', r.wrong ?? '—'], ['Result', r.qualified ? 'QUALIFIED' : 'NOT QUALIFIED']]
        .map(([k, v]) => `<div style="flex:1;border:1px solid #eadbb2;border-radius:8px;padding:8px;text-align:center;background:#faf8f3"><div class="muted" style="font-size:10px;text-transform:uppercase;letter-spacing:.06em">${esc(k)}</div><div style="font-size:16px;font-weight:800;margin-top:3px">${esc(v)}</div></div>`).join('')}
    </div>
    <div style="display:flex;justify-content:space-between;padding:22px 16px 14px;font-size:11px"><div>Date: ${esc(fmtDate(new Date()))}</div><div>Controller of Examinations</div></div>
  </div></div>`
}

// ── Offer letter ──────────────────────────────────────────────────────────────
export function offerLetterHtml(exam, r, { reportBy = '', fee = '' } = {}) {
  return `<div class="page">${crest('PROVISIONAL ADMISSION OFFER', exam.exam_name)}
    <div style="padding:18px 6px;font-size:13px;line-height:1.7">
      <div style="text-align:right">Date: ${esc(fmtDate(new Date()))}</div>
      <p>To,<br><b>${esc(r.student_name)}</b><br>C/o ${esc(r.father_name || '—')}<br>${esc(r.address || '')}</p>
      <p><b>Subject: Provisional admission — ${esc(exam.class_target || '')}</b></p>
      <p>We are pleased to inform you that, on the basis of the ${esc(exam.exam_name)} held on ${esc(fmtDate(exam.exam_date))},
      you have been selected for provisional admission. Roll number <b>${esc(hallTicketNo(exam.id, r.roll_number))}</b>,
      overall rank <b>${esc(r.rank)}</b>, seat under <b>${esc(r.quota || 'Open')}</b> category.</p>
      <p>Please report to the GNSI office ${reportBy ? `by <b>${esc(fmtDate(reportBy))}</b>` : 'within 7 days'} with the original documents listed below
      ${fee ? `and the admission fee of <b>₹${esc(fee)}</b>` : ''}. If you do not report in time, the seat will be offered to the next candidate on the waitlist.</p>
      <ol><li>This offer letter and the hall ticket</li><li>Birth certificate and previous school's transfer certificate</li>
      <li>Category certificate (if applicable)</li><li>Aadhaar card of the candidate and parent</li><li>Four passport-size photographs</li></ol>
      <p>Admission is provisional, subject to verification of documents and a medical check.</p>
      <div style="display:flex;justify-content:space-between;margin-top:46px"><div>Parent's acceptance<br><br>________________</div><div style="text-align:right">Principal / Director<br>${esc(inst().name)}</div></div>
    </div></div>`
}
