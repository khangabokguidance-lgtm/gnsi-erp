// workspaceTemplates.js — starting documents with the institute letterhead (header/footer settings are applied with them).
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const today = () => new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })

export const TEMPLATES = [
  { id: 'paper', label: 'Question paper', icon: '📝', title: 'Question paper',
    html: () => `<h1 style="text-align:center">Question Paper</h1><p style="text-align:center">Class: ______ &nbsp; Subject: ______ &nbsp; Time: ______ &nbsp; Marks: ______</p><h3>General instructions</h3><ul><li><p>All questions are compulsory.</p></li><li><p>Each question carries equal marks.</p></li></ul><h3>Section A</h3><p>1. First question?</p><p>(a) Option one</p><p>(b) Option two</p><p>(c) Option three</p><p>(d) Option four</p><p>Ans: a</p><p>2. Second question?</p><p>(a) Option one</p><p>(b) Option two</p><p>(c) Option three</p><p>(d) Option four</p><p>Ans: b</p>` },
  { id: 'notice', label: 'Notice', icon: '📢', title: 'Notice',
    html: () => `<p>Ref. No.: ________ &nbsp;&nbsp;&nbsp;&nbsp; Date: ${today()}</p><h1 style="text-align:center"><u>NOTICE</u></h1><p>This is to inform all students and parents that …</p><p></p><p style="text-align:right">Principal</p>` },
  { id: 'result', label: 'Result sheet', icon: '📊', title: 'Result sheet',
    html: () => `<h1 style="text-align:center">Result Sheet</h1><p style="text-align:center">Class: ______ &nbsp; Test: ______ &nbsp; Date: ${today()}</p><table><tbody><tr><th>Sl.</th><th>Roll No.</th><th>Name</th><th>Marks</th><th>Rank</th></tr>${[1, 2, 3, 4, 5].map(i => `<tr><td>${i}</td><td></td><td></td><td></td><td></td></tr>`).join('')}</tbody></table>` },
  { id: 'letter', label: 'Letter', icon: '✉️', title: 'Letter',
    html: () => `<p>Date: ${today()}</p><p>To,<br>The ________<br>________</p><p><strong>Subject: ________</strong></p><p>Sir/Madam,</p><p>With due respect, …</p><p>Yours faithfully,<br>________</p>` },
  { id: 'blank', label: 'Blank (with letterhead)', icon: '📄', title: 'Untitled document', html: () => '<p></p>' },
]
export const templateById = id => TEMPLATES.find(t => t.id === id)
export const templateHtml = id => (templateById(id) || TEMPLATES[TEMPLATES.length - 1]).html()
export const LETTERHEAD = { headerOn: true, logo: true, inst: true, footerOn: true, pageNums: true }
export { esc }
