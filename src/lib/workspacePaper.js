// workspacePaper.js — question-paper mode for the Writer: read numbered questions from the document's lines,
// build sets A–C (shuffled), and an answer-key table. Pure, unit-tested.
import { prepareSource, buildModel, makeSet, answerKey, kindOf, answerIndex, LETTERS, SET_NAMES } from '../mayekPaper.js'

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/** Lines (document paragraphs) → { model, problems[] }. */
export function readPaper(lines) {
  const model = buildModel(prepareSource((lines || []).map(l => String(l || '').trim()).filter(Boolean)))
  const problems = []
  let no = 0
  for (const b of model.blocks) {
    if (b.type !== 'question') continue
    no++
    const opts = b.body.filter(x => x.kind === 'option')
    if (opts.length < 2) problems.push(`Q${no}: fewer than 2 options`)
    else if (answerIndex(b) < 0) problems.push(`Q${no}: no “Ans:” line`)
  }
  return { model, problems, count: no }
}

const qHtml = (q, no) => {
  const text = q.mm || q.en
  const lines = q.body.filter(b => b.kind === 'line').map(b => `<p>${esc(b.mm || b.en)}</p>`).join('')
  const opts = q.body.filter(b => b.kind === 'option')
  return `<p><strong>${no}.</strong> ${esc(text)}</p>${lines}${opts.map((o, i) => `<p>(${LETTERS[i]}) ${esc(o.mm || o.en)}</p>`).join('')}`
}

/** HTML to insert: Set A… with page breaks, then an answer-key table. */
export function setsHtml(model, { sets = 3, options = true, key = true, seed = 1, title = '' } = {}) {
  const parts = []
  const keys = []
  for (let n = 0; n < sets; n++) {
    const m = makeSet(model, n, { options, seed })
    let no = 0
    const body = m.blocks.map(b => {
      if (b.type === 'question') return qHtml(b, ++no)
      if (b.type === 'section') return `<h3>${esc(b.mm || b.en)}</h3>`
      return `<p>${esc(b.mm || b.en)}</p>`
    }).join('')
    parts.push(`<h2 style="text-align:center">${esc(title)} — Set ${SET_NAMES[n]}</h2>${body}`)
    keys.push(answerKey(m))
  }
  let html = parts.join('<div data-page-break></div>')
  if (key && keys[0]?.length) {
    const head = `<tr><th>Q.</th>${keys.map((_, i) => `<th>Set ${SET_NAMES[i]}</th>`).join('')}</tr>`
    const rows = keys[0].map((r, i) => `<tr><td>${r.no}</td>${keys.map(k => `<td>${k[i]?.letter ? `(${k[i].letter})` : '—'}</td>`).join('')}</tr>`).join('')
    html += `<div data-page-break></div><h2 style="text-align:center">Answer key</h2><table><tbody>${head}${rows}</tbody></table>`
  }
  return html
}

/** [{ level, text }] for the table of contents, from the editor JSON. */
export function headingsOf(json) {
  const out = []
  const walk = n => {
    if (n.type === 'heading') out.push({ level: n.attrs?.level || 1, text: (n.content || []).map(c => c.text || '').join('') })
    else (n.content || []).forEach(walk)
  }
  walk(json || {})
  return out.filter(h => h.text.trim())
}

export { kindOf }
