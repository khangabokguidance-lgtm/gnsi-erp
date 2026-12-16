// navodayaMayek.js — Navodaya (JNVST) question maker in Meetei Mayek: who may use it, the paper sections, checks on a question,
// pasting questions in bulk, and turning the saved questions into the paper model the Mayek print page already understands
// (mayekPaper.js / mayekPaperHtml.js). Pure functions, unit-tested.
import { hasMsAdminRole } from '../missionSainikData.js'
import { isAdminRole } from '../roles.js'

// Who may use the maker: admins, the role "Computer Staffs", and teachers the admin ticked by name (one setting, names split by "|").
export const MAKER_STAFF_KEY = 'navodaya_mayek_staff'
export const parseStaff = value => [...new Set(String(value || '').split('|').map(x => x.trim()).filter(Boolean))]
export const serializeStaff = names => parseStaff((names || []).join('|')).sort((a, b) => a.localeCompare(b)).join('|')
export const isRoleAllowed = user => !!user && (isAdminRole(user.role) || hasMsAdminRole(user.role))
export const canUseMayekMaker = (user, assigned = '', me = '') => {
  if (isRoleAllowed(user)) return true
  const low = x => String(x || '').trim().toLowerCase(), who = [me, user?.name].map(low).filter(Boolean)
  return parseStaff(assigned).some(n => who.includes(low(n)))
}

// Class 6 entrance (JNVST) pattern: 80 questions, 100 marks, 2 hours.
export const SECTIONS = [
  { key: 'mental', label: 'Mental Ability', q: 40, marks: 50 },
  { key: 'arithmetic', label: 'Arithmetic', q: 20, marks: 25 },
  { key: 'language', label: 'Language', q: 20, marks: 25 },
]
export const sectionOf = key => SECTIONS.find(s => s.key === key)
export const LETTERS = ['A', 'B', 'C', 'D']

export const emptyQuestion = (section = 'mental') => ({ section, question: '', option_a: '', option_b: '', option_c: '', option_d: '', answer: 'A', note: '' })

// Problems with one question (empty list = fine).
export function checkQuestion(q) {
  const out = []
  if (!String(q.question || '').trim()) out.push('write the question')
  const opts = LETTERS.map(l => String(q['option_' + l.toLowerCase()] || '').trim())
  opts.forEach((o, i) => { if (!o) out.push(`option ${LETTERS[i]} is empty`) })
  const filled = opts.filter(Boolean)
  if (new Set(filled).size < filled.length) out.push('two options are the same')
  if (!LETTERS.includes(String(q.answer || '').toUpperCase())) out.push('choose the right answer')
  else if (!opts[LETTERS.indexOf(String(q.answer).toUpperCase())]) out.push('the right answer is an empty option')
  return out
}

// Bulk paste. One question per block, blocks separated by an empty line:
//   1. question text
//   A) ... B) ... C) ... D) ...   (one per line, or all four on one line)
//   Ans: B
export function parsePasted(text) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean)
  const good = [], bad = []
  blocks.forEach((b, i) => {
    const lines = b.split('\n').map(l => l.trim()).filter(Boolean)
    const q = { question: [], A: '', B: '', C: '', D: '', answer: '' }
    let cur = null
    for (const raw of lines) {
      const ans = /^(?:ans(?:wer)?|उत्तर)\s*[:.\-–=]?\s*\(?([A-Da-d])\)?\s*$/i.exec(raw)
      if (ans) { q.answer = ans[1].toUpperCase(); cur = null; continue }
      // all options on one line: "(A) x (B) y (C) z (D) w"
      const parts = raw.split(/\(?\b([A-Da-d])[).]\s+/).filter(x => x !== '')
      const optLine = /^\(?[Aa][).]\s/.test(raw) && /\s\(?[Bb][).]\s/.test(raw)
      if (optLine) { for (let k = 0; k + 1 < parts.length; k += 2) q[parts[k].toUpperCase()] = parts[k + 1].trim(); cur = null; continue }
      const one = /^\(?([A-Da-d])[).]\s*(.*)$/.exec(raw)
      if (one && q.question.length) { cur = one[1].toUpperCase(); q[cur] = one[2].trim(); continue }
      if (cur) { q[cur] += ' ' + raw; continue }
      q.question.push(raw.replace(/^\d+\s*[.)]\s*/, ''))
    }
    const row = { question: q.question.join(' ').trim(), option_a: q.A, option_b: q.B, option_c: q.C, option_d: q.D, answer: q.answer || 'A', note: '' }
    const problems = checkQuestion(row)
    if (!q.answer) problems.push('no "Ans:" line')
    ;(problems.length ? bad : good).push(problems.length ? { block: i + 1, problems, text: b.slice(0, 60) } : row)
  })
  return { good, bad }
}

// Saved questions → the paper model of mayekPaper.js. Sections come in the order of SECTIONS; a section with no questions is left out.
export function toModel(questions, { sections = SECTIONS } = {}) {
  const blocks = []
  for (const s of sections) {
    const list = (questions || []).filter(q => q.section === s.key)
    if (!list.length) continue
    blocks.push({ type: 'section', en: s.label, mm: s.mayek || '' })
    for (const q of list) {
      blocks.push({
        type: 'question', en: '', mm: String(q.question || '').trim(), marks: '', answer: String(q.answer || '').toLowerCase(),
        body: LETTERS.map(L => ({ kind: 'option', letter: L.toLowerCase(), en: '', mm: String(q['option_' + L.toLowerCase()] || '').trim() })),
      })
    }
  }
  return { blocks }
}

// How many questions each section has against the pattern.
export const progress = questions => SECTIONS.map(s => ({ ...s, have: (questions || []).filter(q => q.section === s.key).length }))
