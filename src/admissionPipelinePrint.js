// admissionPipelinePrint.js — printable admit cards, blank OMR sheets and merit lists for Admissions → Pipeline.
// Uses the entrance board's print window and style (entrancePrint.js). Every value is HTML-escaped.

import { openPrint } from './entrancePrint'
import { esc } from './entranceCore'
import { getInstitute } from './systemSettings'
import { courseOf, niceDate } from './lib/admissionPipeline'

const inst = () => getInstitute()
const head = (title, sub) => `
  <div style="display:flex;align-items:center;gap:14px;padding:10px 14px;border-bottom:3px double #132a4f;background:#f4f7fb">
    <div style="width:54px;height:54px;border-radius:50%;background:#132a4f;color:#fff;display:flex;align-items:center;justify-content:center;font:700 16px Georgia,serif">GNSI</div>
    <div style="flex:1;text-align:center">
      <div style="font:700 17px Georgia,serif;color:#132a4f;letter-spacing:.04em">${esc(inst().name)}</div>
      <div style="font-size:10.5px;color:#5d6b82">${esc(inst().address)}</div>
      <div style="margin-top:5px;display:inline-block;background:#132a4f;color:#fff;padding:3px 14px;font-weight:700;letter-spacing:.14em;font-size:12.5px">${esc(title)}</div>
      ${sub ? `<div style="font-weight:700;font-size:13px;margin-top:4px">${esc(sub)}</div>` : ''}
    </div>
    <div style="width:54px"></div>
  </div>`

const INSTRUCTIONS = [
  'Bring this admit card and one photo identity proof (school ID / Aadhaar). Entry is not allowed without them.',
  'Report at the centre by the reporting time. No candidate is allowed in after the test has started.',
  'Bring a blue/black ball-point pen and a pencil. Phones, calculators and smart watches are not allowed.',
  'Darken only one circle per question on the OMR sheet.',
  'Any unfair means leads to disqualification.',
]

function admitCard(r, settings, session) {
  const p = r.pipeline || {}, c = courseOf(settings, r.course_interest)
  const date = c.mode === 'oopt' ? settings.ooptDate : settings.testDate
  const cell = (k, v) => `<tr><td style="width:34%;color:#5d6b82;border:none;padding:3px 0">${k}</td><td style="border:none;padding:3px 0;font-weight:600">${esc(v || '—')}</td></tr>`
  return `<div class="page" style="padding:4mm 0"><div style="border:2px solid #132a4f">
    ${head('ADMIT CARD', `${c.mode === 'oopt' ? 'Counselling + OOPT' : 'Entrance Test'} · ${r.course_interest || ''} Course · Session ${session}`)}
    <div style="display:flex;gap:14px;padding:12px 14px">
      <table style="flex:1;border-collapse:collapse;font-size:12.5px">
        ${cell('Roll No.', p.roll_no)}${cell('Form No.', p.form_no)}${cell("Candidate's name", r.student_name)}
        ${cell('Parent / guardian', r.parent_name)}${cell('Date of birth', r.child_dob ? niceDate(r.child_dob) : '')}
        ${cell('Gender / Category', [r.child_gender, p.category].filter(Boolean).join(' / '))}
        ${cell('Class now studying', r.current_class)}${cell('Mobile', r.phone)}
      </table>
      <div style="width:118px;height:146px;border:1.5px solid #132a4f;display:flex;align-items:center;justify-content:center;background:#faf8f3;font-size:9.5px;color:#5d6b82;text-align:center;padding:6px">Paste recent passport photograph</div>
    </div>
    <table class="grid" style="margin:0 14px 10px;width:calc(100% - 28px)">
      <tr><th>Test date</th><th>Reporting time</th><th>Test time</th><th>Duration</th><th>Centre</th></tr>
      <tr><td>${esc(date ? niceDate(date) : 'To be announced')}</td><td>${esc(settings.reportingTime || '—')}</td><td>${esc(settings.testTime || '—')}</td>
      <td>${c.paper?.duration ? esc(c.paper.duration) + ' min' : '—'}</td><td>${esc(settings.venue || inst().address)}</td></tr>
    </table>
    <div style="margin:0 14px 10px;border:1px solid #c9d3e3;padding:8px 12px;font-size:10.5px;background:#fafcff">
      <div style="font-weight:700;margin-bottom:4px;letter-spacing:.06em">INSTRUCTIONS</div>
      <ol style="margin:0 0 0 16px;padding:0">${INSTRUCTIONS.map(i => `<li style="margin-bottom:2px">${esc(i)}</li>`).join('')}</ol>
    </div>
    <div style="display:flex;justify-content:space-between;padding:22px 14px 10px;font-size:10.5px">
      <div>Signature of the candidate<br><br>______________</div>
      <div style="text-align:center">Signature of the invigilator<br><br>______________</div>
      <div style="text-align:right">Controller of Examinations<br><br>______________</div>
    </div>
    <div style="text-align:center;font-size:9px;color:#5d6b82;padding:0 14px 8px">${esc([settings.links?.phone1, settings.links?.phone2, settings.links?.website].filter(Boolean).join(' · '))}</div>
  </div></div>`
}
export const printAdmitCards = (rows, settings, session) =>
  openPrint(rows.length === 1 ? `Admit card ${rows[0].pipeline?.roll_no || ''}` : `Admit cards (${rows.length})`, rows.map(r => admitCard(r, settings, session)).join(''))

function omrSheet(r, course, settings, session) {
  const n = Math.max(1, parseInt(course.paper?.questions, 10) || 100)
  const bubble = l => `<span style="display:inline-flex;width:14px;height:14px;border:1.3px solid #132a4f;border-radius:50%;align-items:center;justify-content:center;font-size:8px;margin:0 2px">${l}</span>`
  const cols = []
  for (let s = 0; s < n; s += 25) {
    const items = []
    for (let i = s; i < Math.min(n, s + 25); i++) items.push(`<div style="display:flex;align-items:center;height:20px"><span style="width:26px;text-align:right;margin-right:5px;font-weight:700;font-size:9.5px">${i + 1}</span>${['A', 'B', 'C', 'D'].map(bubble).join('')}</div>`)
    cols.push(`<div style="border:1px solid #d9d2c2;border-radius:6px;padding:5px 6px">${items.join('')}</div>`)
  }
  return `<div class="page">${head('OMR ANSWER SHEET', `${course.name} Course · Session ${session}`)}
    <table class="grid" style="margin:10px 0"><tr><th>Roll No.</th><td style="font-family:monospace;font-size:14px;font-weight:700">${esc(r?.pipeline?.roll_no || '')}</td><th>Form No.</th><td>${esc(r?.pipeline?.form_no || '')}</td></tr>
    <tr><th>Candidate</th><td>${esc(r?.student_name || '')}</td><th>Signature</th><td></td></tr></table>
    <div style="font-size:10.5px;color:#5d6b82;margin-bottom:6px">Darken ONE circle per question completely with a blue/black ball-point pen. More than one circle counts as wrong.</div>
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:5px">${cols.join('')}</div>
    <div style="display:flex;justify-content:space-between;margin-top:14px;font-size:11px"><div>Invigilator: ______________</div><div>Checked by: ______________</div></div></div>`
}
export const printOmrSheets = (rows, course, settings, session) =>
  openPrint(`OMR sheets · ${course.name}`, (rows.length ? rows : [null]).map(r => omrSheet(r, course, settings, session)).join(''))

export function printMeritList(rows, course, session, ranks) {
  const list = [...rows].filter(r => ranks.get(r.id)).sort((a, b) => ranks.get(a.id) - ranks.get(b.id))
  const tr = list.map(r => `<tr><td>${ranks.get(r.id)}</td><td style="font-family:monospace">${esc(r.pipeline?.roll_no || '')}</td><td><b>${esc(r.student_name)}</b><div style="color:#5d6b82">${esc(r.parent_name || '')}</div></td><td>${esc(r.pipeline?.score ?? '')}</td><td>${esc(r.pipeline?.result || '')}</td></tr>`).join('')
  openPrint(`Merit list · ${course.name}`, `<div>${head('MERIT LIST', `${course.name} Course · Session ${session}`)}
    <div style="margin:10px 0;color:#5d6b82">Published ${esc(niceDate(new Date().toISOString().slice(0, 10)))} · ${list.length} candidates</div>
    <table class="grid"><thead><tr><th>Rank</th><th>Roll No.</th><th>Candidate</th><th>Marks</th><th>Result</th></tr></thead><tbody>${tr}</tbody></table></div>`)
}
