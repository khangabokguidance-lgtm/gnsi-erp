// bmeiDetect.js — find text typed in the old BMEI04 font that arrived WITHOUT its font (pasted from Notepad, a web
// page, WhatsApp, or already saved as Latin letters: "pesej Asigi mtuZ INn …") and turn it into Unicode Meetei Mayek.
// Pure and unit-tested. Labels (49. / (a) / B) / Ans: C / Passage:) and English lines are left as typed.
import { bmeiToUnicode } from '../mayekSegments.js'

// Function words that are common in Manipuri questions and are not English words.
const MM_WORDS = new Set('asi adu amd amsuz ad aduga krino krigi kri kridi krMbno mhak mhakki mhakna mhakpu hairibsi haibgi haIbgi hayRibsi sizg sizgi fagi lEb lEbni lEbra wahE wahEgi mtuZ mtuZd yaMn ymd yamna masi masigi'.toLowerCase().split(' '))
// Short English words that would never appear in a BMEI04 line.
const EN_WORDS = new Set('the is are was were of and to in on at for with which what who whom whose how many much why when where this that these those it its be by from as an or not true false following given find choose correct statement statements none all above below both only number numbers figure answer if then than more less same will has have had does do did'.split(' '))

const words = s => String(s || '').split(/\s+/).map(w => w.replace(/^[^A-Za-z_|]+|[^A-Za-z_|]+$/g, '')).filter(w => /[A-Za-z]/.test(w))
// A single word that can only be BMEI04 keystrokes: a capital inside a lowercase word (mtuZ, krMbno, haTp), two capitals
// then lowercase (INn), an apun between letters (tr_Kn), a cheikhei on the end (sani|), or a common Manipuri word.
export const bmeiWord = w => /[a-z][A-Z]/.test(w) || /^[A-Z]{2,}[a-z]/.test(w) || /[A-Za-z]_[A-Za-z]/.test(w) || /[A-Za-z]\|$/.test(w) || MM_WORDS.has(w.replace(/\|$/, '').toLowerCase())
const ROMAN = /^M{0,4}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/
const englishWord = w => EN_WORDS.has(w.toLowerCase())

// Does this piece of text read as BMEI04 keystrokes? (Unicode Meetei Mayek or plain English → false)
export function isBmeiText(s) {
  const ws = words(s).filter(w => !(w.length > 1 && w === w.toUpperCase() && ROMAN.test(w)))
  if (!ws.length) return false
  const b = ws.filter(bmeiWord).length, en = ws.filter(englishWord).length
  if (en && en >= b) return false
  return b >= 2 ? b / ws.length >= 0.25 : b === 1 && ws.length <= 3 && en === 0
}
// A field with Latin letters and no English words: in a BMEI04 question, a short option such as "tab" is BMEI04 too.
const maybeBmei = s => /[A-Za-z]/.test(s || '') && !words(s).some(englishWord) && !/^[\d\s.,/%:+\-×÷=()]*$/.test(s)

// Labels and markers that stay in Latin letters inside a converted line.
const LABEL = /(^\s*(?:Q\.?\s*)?\d+\s*[.)]\s*|\(\s*(?:[A-Da-d]|[1-4]|i{1,3}|iv)\s*\)|(?:^|\s)[A-Da-d]\s*[).:]\s|Ans(?:wer)?\s*[:.-]?\s*\(?[A-Da-d1-4]?\)?\s*$|^\s*Passage\s*:|^\s*End passage\s*$|\\(?:frac|sqrt)\{[^}]*\}(?:\{[^}]*\})?|⟦IMG\d+⟧|\[\[img:[^\]]*\]\])/g
export function convertBmeiLine(line) {
  return String(line).split(LABEL).map((part, i) => (i % 2 ? part : part && /[A-Za-z|_]/.test(part) ? bmeiToUnicode(part) : part)).join('')
}

const QSTART = /^\s*(?:Q\.?\s*)?\d+\s*[.)]/
const OPTLINE = /^\s*(?:\(?[A-Da-d]\s*[).:]|\(\s*[1-4]\s*\))/
// Lines of pasted question text that are BMEI04: { count, lines: [index] }. An option line under a BMEI04 question
// counts when it has no English word ("(c) tab").
export function findBmeiLines(text) {
  const lines = String(text || '').split('\n'), hit = []
  let ctx = false
  lines.forEach((l, i) => {
    const own = isBmeiText(l.replace(LABEL, ' '))
    if (QSTART.test(l) || /^\s*Passage\s*:/i.test(l)) ctx = own
    else if (own) ctx = true
    if (own || (ctx && OPTLINE.test(l) && maybeBmei(l.replace(LABEL, ' ')))) hit.push(i)
  })
  return { count: hit.length, lines: hit }
}
export function convertBmeiText(text) {
  const { lines } = findBmeiLines(text)
  if (!lines.length) return String(text || '')
  const set = new Set(lines)
  return String(text).split('\n').map((l, i) => (set.has(i) ? convertBmeiLine(l) : l)).join('\n')
}

// A saved question row → the fields to update, or null when nothing in it is BMEI04.
const FIELDS = ['question', 'option_a', 'option_b', 'option_c', 'option_d', 'passage', 'explanation']
export function bmeiRowFix(row) {
  if (!row) return null
  const stem = isBmeiText(row.question) || isBmeiText(row.passage)
  const patch = {}
  for (const f of FIELDS) {
    const v = row[f]
    if (typeof v !== 'string' || !v.trim()) continue
    const conv = isBmeiText(v) || (stem && f.startsWith('option_') && maybeBmei(v))
    if (!conv) continue
    const out = v.split('\n').map(convertBmeiLine).join('\n')
    if (out !== v) patch[f] = out
  }
  return Object.keys(patch).length ? patch : null
}
