// mockMarksExport.js — download the saved Mock marks with every student's details as an Excel sheet or a Word file.
// The libraries are loaded only when a button is pressed.
import { getInstitute } from '../systemSettings'
import { mockMarksTable } from './mockMarksTable.js'

const fileSafe = s => String(s || 'marks').replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(0, 70)
function save(name, blob) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 3000) }
const inst = () => getInstitute({ name: 'Guidance Navodaya & Sainik Institute', address: 'Khangabok, Thoubal, Manipur' })

// opt: { title: 'Pre Mock Test 3', date, series, scope: 'Lakshya A' | 'All classes', students, rows, sections }
export async function marksExcel(opt) {
  const { head, lines, summary } = mockMarksTable(opt)
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()
  const top = [[inst().name], [`${opt.title} — marks · ${opt.scope}`], [`${opt.series}${opt.date ? ' · ' + opt.date : ''} · ${summary.present} present, ${summary.absent} absent · average ${summary.average ?? '—'} / ${summary.maxTotal}`], []]
  const ws = XLSX.utils.aoa_to_sheet([...top, head, ...lines.map(l => l.cells)])
  ws['!cols'] = head.map(h => ({ wch: h === 'Name' ? 26 : /subject/i.test(h) ? 16 : Math.max(8, Math.min(18, h.length + 2)) }))
  ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: top.length, c: 0 }, e: { r: top.length + lines.length, c: head.length - 1 } }) }
  XLSX.utils.book_append_sheet(wb, ws, 'Marks')
  const sum = [
    ['Test', opt.title], ['Series', opt.series], ['Date', opt.date || ''], ['Classes', opt.scope], [],
    ['Students', summary.students], ['Present', summary.present], ['Absent', summary.absent], ['Out of', summary.maxTotal],
    ['Average', summary.average ?? ''], ['Highest', summary.highest ?? ''], ['Lowest', summary.lowest ?? ''], ['Topper', summary.topper], [],
    ['Subject', 'Out of', 'Average', 'Highest'], ...summary.subjects.map(s => [s.subject, s.max, s.average ?? '', s.highest ?? '']),
  ]
  const ws2 = XLSX.utils.aoa_to_sheet(sum); ws2['!cols'] = [{ wch: 22 }, { wch: 26 }, { wch: 12 }, { wch: 12 }]
  XLSX.utils.book_append_sheet(wb, ws2, 'Summary')
  XLSX.writeFile(wb, `${fileSafe(opt.title)}_marks_${fileSafe(opt.scope)}.xlsx`)
}

export async function marksWord(opt) {
  const { head, lines, summary } = mockMarksTable(opt)
  const d = await import('docx')
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, ShadingType, PageOrientation } = d
  const NAVY = '0B1E3D', GOLD = 'E2C57E'
  const cell = (t, o = {}) => new TableCell({
    shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
    margins: { top: 40, bottom: 40, left: 60, right: 60 },
    children: [new Paragraph({ alignment: o.left ? AlignmentType.LEFT : AlignmentType.CENTER, children: [new TextRun({ text: String(t ?? ''), bold: !!o.bold, size: o.size || 16, color: o.color })] })],
  })
  // the Word page is narrower than a sheet: leave out the phone and the per-subject % columns
  const keep = head.map((h, i) => i).filter(i => head[i] !== 'Phone' && !/ %$/.test(head[i]))
  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: keep.map(i => cell(head[i], { bold: true, fill: NAVY, color: GOLD })) }),
      ...lines.map((l, n) => new TableRow({ children: keep.map(i => cell(l.cells[i], { left: head[i] === 'Name', bold: head[i] === 'Name' || (l.present && n < 3), fill: !l.present ? 'FFF5E6' : n % 2 ? 'F5F7FB' : undefined, color: !l.present && head[i] === 'Status' ? 'B45309' : undefined })) })),
    ],
  })
  const P = (text, o = {}) => new Paragraph({ alignment: o.center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: o.after ?? 80 }, children: [new TextRun({ text, bold: !!o.bold, size: o.size || 20, color: o.color })] })
  const doc = new Document({
    sections: [{
      properties: { page: { size: { orientation: PageOrientation.LANDSCAPE }, margin: { top: 720, bottom: 720, left: 620, right: 620 } } },
      children: [
        P(inst().name.toUpperCase(), { bold: true, size: 30, color: NAVY, center: true, after: 40 }),
        P(inst().address || '', { center: true, size: 18, after: 160 }),
        P(`${opt.title} — Marks of every student`, { bold: true, size: 26, center: true }),
        P(`${opt.series}${opt.date ? ' · ' + opt.date : ''} · ${opt.scope}`, { center: true, size: 19, after: 120 }),
        P(`Present ${summary.present} · Absent ${summary.absent} · Out of ${summary.maxTotal} · Average ${summary.average ?? '—'} · Highest ${summary.highest ?? '—'}${summary.topper ? ` (${summary.topper})` : ''}`, { size: 19, after: 60 }),
        P(`Subject averages: ${summary.subjects.map(s => `${s.subject} ${s.average ?? '—'}/${s.max}`).join(' · ')}`, { size: 18, after: 160 }),
        table,
        P(`Grades: A+ 90%+ · A 75%+ · B 60%+ · C 45%+ · D 33%+ · E below 33%. Marks as checked in the OMR tab. Printed ${new Date().toLocaleDateString('en-GB')}.`, { size: 15, after: 0 }),
      ],
    }],
  })
  save(`${fileSafe(opt.title)}_marks_${fileSafe(opt.scope)}.docx`, await Packer.toBlob(doc))
}
