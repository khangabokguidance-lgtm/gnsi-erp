// entrancePrint.js — GNSI Portal
// Printable documents for the entrance exam: hall tickets, attendance
// sheets, question booklets, answer keys, OMR sheets, merit lists,
// scorecards and admission offer letters. Every value is HTML-escaped —
// the print window shares the portal's origin, so an unescaped candidate
// name could run script with the staff session.

import { esc, fmtDate, hallTicketNo, sectionRanges, examSections } from './entranceCore'

import { getInstitute } from './systemSettings'
import { OFFICE_PHONES } from './lib/printHead'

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
  .ac{position:relative;font-family:Montserrat,'Segoe UI',Arial,sans-serif;color:#1A2340;border:.5mm solid #0E3266;background:#fff;overflow:hidden}
  .ac-wm{position:absolute;inset:0;pointer-events:none;z-index:0;opacity:.045;background-repeat:repeat;background-size:44mm 26mm;
    background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='176' height='104'%3E%3Ctext x='8' y='60' transform='rotate(-24 88 52)' font-family='Georgia' font-weight='700' font-size='30' fill='%230E3266'%3EGNSI%3C/text%3E%3C/svg%3E")}
  .ac>*{position:relative;z-index:1}
  .ac-micro{position:absolute;left:2.4mm;right:2.4mm;bottom:.35mm;font:700 4.6px/1 Montserrat,sans-serif;letter-spacing:.3em;color:rgba(242,193,78,.7);white-space:nowrap;overflow:hidden;text-align:center}
  .ac-dup{position:absolute;z-index:5;top:92mm;left:50%;transform:translateX(-50%) rotate(-18deg);border:1.2mm solid rgba(180,35,24,.55);color:rgba(180,35,24,.55);
    font:900 34px/1 Montserrat,sans-serif;letter-spacing:.3em;padding:2mm 6mm;border-radius:2mm;pointer-events:none}
  .ac-issued{display:flex;justify-content:space-between;gap:4mm;padding:1.2mm 3mm;font-size:7.6px;letter-spacing:.06em;color:#5B6480;border-left:.3mm solid #0E3266;border-right:.3mm solid #0E3266;background:#FBF7EC}
  .ac-stub{margin-top:1.5mm;border:.4mm solid #0E3266;position:relative;background:#fff}
  .ac-cut{position:relative;margin-top:3mm;border-top:.4mm dashed #5B6480;text-align:center}
  .ac-cut span{position:relative;top:-2.2mm;background:#fff;padding:0 3mm;font:700 7.6px Montserrat,sans-serif;letter-spacing:.18em;color:#5B6480;text-transform:uppercase}
  .ac-stub-h{display:flex;justify-content:space-between;align-items:center;background:#0E3266;color:#F2C14E;padding:1.6mm 3mm;font:800 8.4px Montserrat,sans-serif;letter-spacing:.16em;text-transform:uppercase}
  .ac-stub-b{display:grid;grid-template-columns:15mm 1fr 1fr 1.2fr;gap:3mm;padding:1.6mm 3mm;align-items:center;font-size:10px}
  .ac-stub-b .ph{width:15mm;height:19mm;border:.3mm solid #0E3266;background:#FBF7EC;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:7px;color:#8A93A8;text-align:center}
  .ac-stub-b .ph img{width:100%;height:100%;object-fit:cover}
  .ac-stub-b .l{display:block;font:800 7.2px Montserrat,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#5B6480;margin-bottom:.6mm}
  .ac-stub-b .v{font-weight:800;font-size:11px;color:#0E3266}
  .ac-stub-b .sg{height:7mm;border-bottom:.3mm solid #0E3266}
  .ac *{box-sizing:border-box}
  .ac-hero{position:relative;background:radial-gradient(120% 160% at 85% 0%,#1B4C93 0%,#0E3266 45%,#081F45 100%);color:#fff;padding:3.4mm 6mm 3mm;border-bottom:.9mm solid #F2C14E}
  .ac-hero:before{content:'';position:absolute;inset:1.6mm;border:.3mm solid rgba(242,193,78,.7);pointer-events:none}
  .ac-hd{position:relative;display:grid;grid-template-columns:20mm 1fr 23mm;align-items:center;gap:4mm}
  .ac-hd .lg{width:20mm;display:block}
  .ac-hd .sl{width:23mm;display:block}
  .ac-nm{text-align:center}
  .ac-nm .g{font:900 27px/1 Montserrat,sans-serif;letter-spacing:.06em}
  .ac-nm .s{display:flex;align-items:center;justify-content:center;gap:2.4mm;margin-top:1.2mm;font:800 10px Montserrat,sans-serif;letter-spacing:.24em;color:#F2C14E}
  .ac-nm .s:before,.ac-nm .s:after{content:'';width:8mm;height:.3mm;background:#F2C14E}
  .ac-nm .p{margin-top:1.2mm;font-size:8px;letter-spacing:.06em;color:rgba(255,255,255,.82)}
  .ac-nm .y{margin-top:.8mm;font:italic 600 11px 'Playfair Display',Georgia,serif;color:#F2C14E}
  .ac-title{text-align:center;padding:2mm 4mm;border-bottom:.4mm solid #0E3266;background:#FBF7EC}
  .ac-title .a{font:800 11px Montserrat,sans-serif;letter-spacing:.3em;color:#C9950C}
  .ac-title .b{font:800 14px Montserrat,sans-serif;color:#0E3266;text-transform:uppercase;letter-spacing:.03em;margin-top:.6mm}
  table.ag{width:100%;border-collapse:collapse;table-layout:fixed}
  table.ag td{border:.3mm solid #0E3266;padding:1.3mm 2.4mm;vertical-align:top;font-size:10.5px}
  .ag .l{display:block;font:800 7.6px Montserrat,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#5B6480;margin-bottom:.5mm}
  .ag .v{font-weight:700;font-size:11.5px}
  .ag .big{font:400 22px/1 'Bebas Neue',Oswald,'Arial Narrow',sans-serif;letter-spacing:.1em;color:#0E3266}
  .ag .nm{font:800 14px Montserrat,sans-serif;color:#0E3266;letter-spacing:.03em}
  .ag .hl{background:linear-gradient(135deg,#0E3266,#1B4C93);color:#fff}
  .ag .hl .l{color:#F2C14E}
  .ag .hl .big{color:#fff}
  .ac .tba{display:inline-block;white-space:nowrap;background:#F2C14E;color:#0E3266;font:800 9.2px Montserrat,sans-serif;letter-spacing:0;padding:.4mm 1.6mm;border-radius:.8mm}
  .ag td.ph{text-align:center;vertical-align:middle;padding:1.6mm}
  .ac-ph{width:31mm;height:38mm;margin:0 auto;border:.3mm solid #0E3266;outline:.5mm solid #C9950C;outline-offset:.6mm;background:#FBF7EC;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:8.5px;color:#8A93A8}
  .ac-ph img{width:100%;height:100%;object-fit:cover}
  .ac-sg{width:40mm;height:11mm;margin:0 auto;border:.3mm dashed #C9950C;display:flex;align-items:center;justify-content:center;overflow:hidden;font-size:8px;color:#8A93A8}
  .ac-sg img{max-width:100%;max-height:100%;object-fit:contain}
  .ag .cap{display:block;font:700 7.6px Montserrat,sans-serif;letter-spacing:.08em;color:#5B6480;margin-bottom:1mm;text-transform:uppercase}
  .ac-qr{display:flex;align-items:center;gap:2.4mm}
  .ac-qr img{width:19mm;height:19mm}
  .ac-qr span{font-size:8px;color:#5B6480;line-height:1.35}
  .ac-when{text-align:center}
  .ac-when .d{font:400 22px/1.1 'Bebas Neue',Oswald,sans-serif;letter-spacing:.06em;color:#0E3266}
  .ac-when .t{font-weight:800;font-size:12.5px;margin-top:.8mm}
  .ac-ins{padding:2mm 3mm;font-size:9.2px;line-height:1.42;border-left:.3mm solid #0E3266;border-right:.3mm solid #0E3266}
  .ac-ins ol{margin:0;padding-left:4.5mm;columns:2;column-gap:6mm}.ac-ins li{margin-bottom:1mm;break-inside:avoid}
  .ac-ins .h{font:800 8.6px Montserrat,sans-serif;letter-spacing:.2em;color:#C9950C;margin-bottom:1.2mm}
  table.as{width:100%;border-collapse:collapse;font-size:10.5px}
  table.as th{background:#0E3266;color:#F2C14E;font:800 8.4px Montserrat,sans-serif;letter-spacing:.12em;text-transform:uppercase;padding:1.8mm 2mm;border:.3mm solid #0E3266}
  table.as td{border:.3mm solid #0E3266;padding:1.2mm 2.4mm;font-weight:600}
  table.as td.c{text-align:center}
  table.as td.tier{text-align:center;font-weight:800;color:#0E3266;background:#FBF7EC}
  table.as tr.tot td{background:#FBF7EC;font-weight:800}
  .ac-sig{display:grid;grid-template-columns:repeat(3,1fr);gap:8mm;padding:8mm 7mm 1.6mm;font-size:9px;text-align:center;color:#5B6480;border-left:.3mm solid #0E3266;border-right:.3mm solid #0E3266}
  .ac-sig div{border-top:.3mm solid #0E3266;padding-top:1.2mm;font-weight:700}
  .ac-ft{background:linear-gradient(90deg,#C9950C,#F2C14E 30%,#F7D57E 50%,#F2C14E 70%,#C9950C);color:#081F45;padding:2.2mm 5mm;display:flex;justify-content:space-between;align-items:center;font:800 10px Montserrat,sans-serif}
  .ac-ft i{font:italic 700 11.5px 'Playfair Display',Georgia,serif}
  .ac-slip{padding:1.8mm 3mm;background:#FFF5E0;border-bottom:.3mm solid #0E3266;font-size:10px}
  @media print{.ac,.ac *{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`
export const ADMIT_FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Montserrat:wght@400;600;700;800;900&family=Playfair+Display:ital,wght@0,700;1,600;1,700&display=swap">'
// Layout follows the official (SSC / NTA) e-admit card grid: roll no., timings, photo + signature, venue, instructions,
// subject table with questions and marks. Blank exam values print as a yellow "To be announced".
// Options for staff printing: duplicate = a reprint (red DUPLICATE stamp), stub = add the invigilator's counterfoil
// (cut off on exam day, kept with the attendance), issuedOn / issuedBy = printed in the small issue line.
export function admitCardHtml(c, exam, { photo, signature, qr, slip = false, duplicate = false, stub = false, issuedOn = '', issuedBy = '' } = {}) {
  const rd = c.reg_details || {}
  const defaults = [
    'Bring this admit card (printed) and one original photo ID (school ID or Aadhaar) with the same date of birth. Entry is not allowed without them.',
    `Report at the centre by ${exam.reporting_time || 'the reporting time'}. No candidate is allowed in after the exam has started.`,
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
  const cell = (label, v, cls = 'v', extra = '') => `<td ${extra}><span class="l">${label}</span><span class="${cls}">${v}</span></td>`
  const secs = examSections(exam).filter(x => x && x.name)
  const qs = x => Number(x.questions) || 0
  const totQ = secs.reduce((t, x) => t + qs(x), 0), totM = secs.reduce((t, x) => t + qs(x) * (Number(x.marks_each) || 0), 0)
  const letters = 'ABCDEFGHIJ'
  const mark = asset('/gnsi-mark.webp'), seal = asset('/brand/gnsi-11-years-seal.webp')
  const when = exam.exam_date ? esc(fmtDate(exam.exam_date)) : TBA
  const micro = Array(14).fill(`GNSI · ${String(exam.exam_name || '').toUpperCase()} · ${c.application_no || ''}`).join(' · ')
  const stubHtml = !stub || slip ? '' : `<div class="ac-cut"><span>✂ Cut here · invigilator's copy</span></div>
    <div class="ac-stub"><div class="ac-stub-h"><span>Invigilator's counterfoil · ${esc(exam.exam_name)}</span><span>${when}</span></div>
      <div class="ac-stub-b">
        <div class="ph">${photo ? `<img src="${esc(photo)}" alt="">` : 'Photo'}</div>
        <div><span class="l">Roll No.</span><div class="v" style="font:400 20px/1 'Bebas Neue',Oswald,sans-serif;letter-spacing:.08em">${esc(hallTicketNo(exam.id, c.roll_number))}</div>
          <span class="l" style="margin-top:1.6mm">Room / Seat</span><div class="v">${esc([c.room, c.seat_no].filter(Boolean).join(' / ') || '—')}</div></div>
        <div><span class="l">Candidate</span><div class="v">${esc(String(c.student_name || '').toUpperCase())}</div>
          <span class="l" style="margin-top:1.6mm">Application No.</span><div class="v" style="font-size:10px">${esc(c.application_no || '—')}</div></div>
        <div><span class="l">Candidate's signature in the hall</span><div class="sg"></div><span class="l" style="margin-top:1.6mm">Invigilator's signature</span><div class="sg"></div></div>
      </div></div>`
  return `${ADMIT_FONTS}<style>${ADMIT_CSS}</style><div class="page"><div class="ac">
    <div class="ac-wm" aria-hidden="true"></div>
    ${duplicate && !slip ? '<div class="ac-dup">DUPLICATE</div>' : ''}
    <div class="ac-hero"><div class="ac-hd">
      <img class="lg" src="${mark}" alt="GNSI">
      <div class="ac-nm"><div class="g">GUIDANCE</div><div class="s">NAVODAYA &amp; SAINIK INSTITUTE</div>
        <div class="p">${esc(inst().address)} · ${BRAND_PHONES} · ${BRAND_WEB}</div>
        <div class="y">Celebrating 11 Years of Success</div></div>
      <img class="sl" src="${seal}" alt="11 Years of Legacy">
    </div><div class="ac-micro" aria-hidden="true">${esc(micro)}</div></div>
    <div class="ac-title"><div class="a">${slip ? 'REGISTRATION SLIP FOR' : 'e-ADMIT CARD FOR'}</div><div class="b">${esc(exam.exam_name)}</div></div>
    ${slip ? `<div class="ac-slip"><b>This is not the admit card yet.</b> Roll number, room and seat are printed on the admit card, which you can download from the same page once it is issued.</div>` : ''}
    <table class="ag">
      <colgroup><col style="width:33%"><col style="width:27%"><col style="width:40%"></colgroup>
      <tr>
        <td>${qr ? `<div class="ac-qr"><img src="${esc(qr)}" alt=""><span>Scan to verify<br>this ${slip ? 'slip' : 'admit card'}<br>at the gate</span></div>` : ''}</td>
        ${cell('Application No.', esc(c.application_no || '—'), 'big', 'colspan="2" style="vertical-align:middle"')}
      </tr>
      <tr>
        ${cell(slip ? 'Roll No.' : 'Roll No. (use at the gate)', slip ? 'Given on the admit card' : esc(hallTicketNo(exam.id, c.roll_number)), slip ? 'v' : 'big', 'class="hl"')}
        ${cell('Gender', esc(c.gender || '—'))}
        ${cell('Category', esc(c.category || '—'))}
      </tr>
      <tr>
        ${cell('Exam date', when)}
        ${cell('Reporting time', val(exam.reporting_time))}
        ${cell('Exam time', val(exam.exam_time))}
      </tr>
      <tr>
        <td colspan="2">
          <span class="l">Candidate's name</span><div class="nm" style="margin-bottom:1.6mm">${esc(String(c.student_name || '').toUpperCase())}</div>
          <span class="l">Father's name</span><div class="v" style="margin-bottom:1.4mm">${esc(c.father_name || '—')}</div>
          <span class="l">Mother's name</span><div class="v" style="margin-bottom:1.4mm">${esc(c.mother_name || '—')}</div>
          ${rd.course ? `<span class="l">Course</span><div class="v" style="margin-bottom:1.4mm">${esc(rd.course)}</div>` : ''}
          <span class="l">Class applied for · Medium</span><div class="v">${esc([c.class_studying || exam.class_target, rd.medium].filter(Boolean).join(' · ') || '—')}</div>
        </td>
        <td class="ph" rowspan="2"><span class="cap">Photograph of the candidate</span><div class="ac-ph">${photo ? `<img src="${esc(photo)}" alt="">` : 'Paste a recent<br>passport-size photo'}</div>
          <span class="cap" style="margin-top:2.4mm">Signature of the candidate</span><div class="ac-sg">${signature ? `<img src="${esc(signature)}" alt="">` : ''}</div></td>
      </tr>
      <tr>
        ${cell('Date of birth', esc(c.dob ? fmtDate(c.dob) : '—'))}
        ${cell('Application fee', fee > 0 ? `₹${fee.toLocaleString('en-IN')} · ${esc(c.fee_status || 'Unpaid')}` : 'No fee')}
      </tr>
      <tr>
        <td class="ac-when"><span class="l">Date &amp; time of examination</span>${exam.exam_date || exam.exam_time ? `<div class="d">${when}</div><div class="t">${val(exam.exam_time)}</div>` : `<div style="margin-top:1.6mm">${TBA}</div>`}${exam.duration_mins ? `<div class="l" style="margin-top:1mm">Duration ${esc(exam.duration_mins)} min</div>` : ''}</td>
        <td colspan="2"><span class="l">Examination venue</span><div class="v" style="font-size:12.5px;color:#0E3266">${esc(exam.venue || inst().name)}</div><div style="font-size:10px;margin-top:.6mm">${esc(exam.venue ? '' : inst().address)}</div>
          ${slip ? '' : `<div style="margin-top:1.6mm"><span class="l" style="display:inline">Room / Seat:</span> <b>${esc([c.room, c.seat_no].filter(Boolean).join(' / ') || '—')}</b></div>`}</td>
      </tr>
    </table>
    <div class="ac-ins"><div class="h">IMPORTANT INSTRUCTIONS</div><ol>${list.map(i => `<li>${esc(i)}</li>`).join('')}</ol></div>
    <table class="as">
      <tr><th style="width:18%">Test</th><th>Subject</th><th style="width:20%">No. of questions</th><th style="width:16%">Marks</th></tr>
      ${secs.map((x, i) => `<tr>${i === 0 ? `<td class="tier" rowspan="${secs.length + 1}">${esc(exam.exam_type === 'Common Entrance Test' ? 'Common Entrance Test' : (exam.exam_type || 'Written test'))}</td>` : ''}<td>${letters[i] || i + 1}. &nbsp;${esc(x.name)}</td><td class="c">${qs(x) ? qs(x) : TBA}</td><td class="c">${qs(x) && Number(x.marks_each) ? qs(x) * Number(x.marks_each) : TBA}</td></tr>`).join('')}
      <tr class="tot"><td>Total</td><td class="c">${totQ || TBA}</td><td class="c">${totQ && totM ? totM : TBA}</td></tr>
    </table>
    <div class="ac-sig"><div>Signature of the candidate</div><div>Signature of the invigilator</div><div>Controller of Examinations</div></div>
    ${issuedOn || issuedBy ? `<div class="ac-issued"><span>${duplicate ? 'Duplicate copy' : 'Original'} · issued ${esc(issuedOn ? fmtDate(issuedOn) : '')}${issuedBy ? ` by ${esc(issuedBy)}` : ''}</span><span>Verify: scan the QR code · ${BRAND_WEB}/admit-card</span></div>` : ''}
    <div class="ac-ft"><i>Your child's dream. Our guidance.</i><span>${BRAND_PHONES} · ${BRAND_WEB}</span></div>
  </div>${stubHtml}</div>`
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
export function paperHtml(exam, paper, set, sections) {
  const order = paper.order?.[set] || paper.order.A
  const key = order.map(i => ({ ...paper.questions[i] }))
  const ranges = sectionRanges(exam, key.map(q => ({ sec: q.sec, marks: q.marks })))
  const total = key.reduce((t, q) => t + q.marks, 0)
  let body = `<div class="page">${crest(`QUESTION BOOKLET · SET ${set}`, exam.exam_name)}
    <div style="display:flex;justify-content:space-between;margin:14px 0">
      <div style="font-size:13px"><b>Time:</b> ${esc(exam.duration_mins)} minutes &nbsp; <b>Maximum marks:</b> ${total}</div>
      <div style="border:2px solid #132a4f;padding:6px 18px;font-size:20px;font-weight:800;font-family:Georgia,serif">SET ${set}</div></div>
    <table class="grid" style="margin-bottom:12px"><tr><th>Roll number</th><td style="width:60%"></td></tr><tr><th>Candidate name</th><td></td></tr><tr><th>Invigilator signature</th><td></td></tr></table>
    <table class="grid"><thead><tr><th>Section</th><th>Questions</th><th>Q. numbers</th><th>Marks each</th><th>Marks</th></tr></thead><tbody>
      ${ranges.map(r => `<tr><td>${esc(r.name)}</td><td>${r.count}</td><td>${r.from}–${r.to}</td><td>${esc(r.marks_each)}</td><td>${r.max}</td></tr>`).join('')}</tbody></table>
    <div style="margin-top:14px;font-size:12px"><b>Instructions to candidates</b><ol>
      <li>Check that this booklet has ${key.length} questions and that the set code matches your OMR sheet.</li>
      <li>Each question has four options (A)–(D). Only one is correct. Darken that circle on the OMR sheet.</li>
      ${Number(exam.negative_marks) > 0 ? `<li>${esc(exam.negative_marks)} mark(s) will be deducted for every wrong answer.</li>` : '<li>There is no negative marking.</li>'}
      <li>Rough work may be done in this booklet only. Do not write on the OMR sheet except as instructed.</li>
    </ol></div>
    <div style="text-align:center;margin-top:30px;font-weight:700;letter-spacing:.1em">DO NOT OPEN THIS BOOKLET UNTIL TOLD TO DO SO</div></div>`
  body += '<div class="page" style="columns:2;column-gap:10mm;column-rule:1px solid #e8e3d8">'
  let curSec = -1
  key.forEach((q, i) => {
    if (q.sec !== curSec) {
      curSec = q.sec
      body += `<div style="break-inside:avoid;column-span:all;background:#132a4f;color:#fff;padding:6px 10px;margin:10px 0 8px;font-weight:700;letter-spacing:.05em;text-transform:uppercase">SECTION ${curSec + 1} · ${esc(sections[curSec]?.name || '')}</div>`
    }
    body += `<div style="break-inside:avoid;margin-bottom:10px;font-size:12px;line-height:1.45">
      <div><b>${i + 1}.</b> ${esc(q.q)}</div>
      ${q.img ? `<img src="${esc(q.img)}" style="max-width:100%;max-height:160px;margin:4px 0">` : ''}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 10px;margin-top:3px">
        <div>(A) ${esc(q.a)}</div><div>(B) ${esc(q.b)}</div>${q.c ? `<div>(C) ${esc(q.c)}</div>` : ''}${q.d ? `<div>(D) ${esc(q.d)}</div>` : ''}</div></div>`
  })
  body += '</div>'
  return body
}

export function answerKeyHtml(exam, keysBySet) {
  const pages = Object.entries(keysBySet).map(([set, key]) => {
    const cells = key.map((k, i) => `<td style="text-align:center"><div class="muted" style="font-size:9.5px">${i + 1}</div><b>${esc(k.correct || '?')}</b></td>`)
    const rows = []
    for (let i = 0; i < cells.length; i += 15) rows.push(`<tr>${cells.slice(i, i + 15).join('')}</tr>`)
    return `<div class="page">${crest(`ANSWER KEY · SET ${set}`, 'CONFIDENTIAL')}
      <h2 style="margin:14px 0 8px">${esc(exam.exam_name)}</h2><table class="grid">${rows.join('')}</table></div>`
  })
  return pages.join('')
}

// ── OMR answer sheet ──────────────────────────────────────────────────────────
export function omrSheetHtml(exam, n, cand) {
  const roll = cand ? hallTicketNo(exam.id, cand.roll_number) : ''
  const bubble = l => `<span style="display:inline-flex;width:15px;height:15px;border:1.3px solid #132a4f;border-radius:50%;align-items:center;justify-content:center;font-size:8.5px;margin:0 2px">${l}</span>`
  const perCol = 25
  const cols = []
  for (let s = 0; s < n; s += perCol) {
    const items = []
    for (let i = s; i < Math.min(n, s + perCol); i++) items.push(`<div style="display:flex;align-items:center;height:21px"><span style="width:28px;text-align:right;margin-right:6px;font-weight:700;font-size:10px">${i + 1}</span>${['A', 'B', 'C', 'D'].map(bubble).join('')}</div>`)
    cols.push(`<div style="border:1px solid #d9d2c2;border-radius:6px;padding:6px 8px">${items.join('')}</div>`)
  }
  return `<div class="page">${crest('OMR ANSWER SHEET', exam.exam_name)}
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
