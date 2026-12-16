// workspaceMerge.js — mail-merge: a letter with {{field}} placeholders and a table of people (pasted from Excel or a CSV file).
// One filled copy per row, each on its own page. Pure functions, so they are easy to test.

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/** Split one CSV line, with "quoted, values". */
function csvLine(line, sep) {
  const out = []; let cur = '', q = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') q = false; else cur += c }
    else if (c === '"') q = true
    else if (c === sep) { out.push(cur); cur = '' }
    else cur += c
  }
  out.push(cur)
  return out.map(x => x.trim())
}

/** Text pasted from Excel (tabs) or a CSV file (commas/semicolons): first row = field names. */
export function parseTable(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').filter(l => l.trim())
  if (lines.length < 2) return { fields: [], rows: [] }
  const head = lines[0]
  const sep = head.includes('\t') ? '\t' : (head.split(';').length > head.split(',').length ? ';' : ',')
  const fields = csvLine(head, sep).map(f => f.trim()).filter(Boolean)
  const rows = lines.slice(1).map(l => { const c = csvLine(l, sep); return Object.fromEntries(fields.map((f, i) => [f, c[i] ?? ''])) })
  return { fields, rows: rows.filter(r => Object.values(r).some(v => v)) }
}

// {{name}} even when the editor split it into styled pieces: {{<span>name</span>}}
const PLACE = /\{\{((?:<[^>]+>|[^{}<])+?)\}\}/g
const keyOf = inner => inner.replace(/<[^>]+>/g, '').trim()

/** The distinct field names used in the letter. */
export function fieldsIn(html) {
  const out = new Set(); String(html || '').replace(PLACE, (_m, inner) => { const k = keyOf(inner); if (k) out.add(k); return '' }); return [...out]
}

/** One filled copy of the letter for a row (values are escaped; a missing field stays as {{name}} so it is noticed). */
export function fillOne(html, row) {
  return String(html || '').replace(PLACE, (m, inner) => { const k = keyOf(inner); return k in row ? esc(row[k]) : m })
}

/** All copies, each starting on a new page. */
export function mergeHtml(html, rows) {
  return rows.map(r => fillOne(html, r)).join('<div data-page-break class="pgbrk"></div>')
}

/** Names in the letter that the table has no column for. */
export const missingFields = (html, fields) => fieldsIn(html).filter(f => !fields.includes(f))
