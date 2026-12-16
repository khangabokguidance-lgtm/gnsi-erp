// mayekCheck.js — letter-order check for Unicode Meetei Mayek, plus the teacher's own word list.
// Rules (a word = a run of Meetei Mayek characters):
//  • a vowel sign (ꯥ ꯤ ꯦ ꯧ ꯨ ꯩ ꯣ) cannot start a word, and cannot follow another sign, a word-final letter or Apun Iyek;
//  • NUNG (ꯪ) needs a letter or vowel sign before it;
//  • a word-final letter (lonsum ꯛ ꯜ ꯝ ꯞ ꯟ ꯠ ꯡ ꯢ) cannot be followed by a vowel sign or Apun Iyek;
//  • Apun Iyek (꯭) must sit between two letters ("ꯐ꯭ꯌ").
// Word list: one entry per line. "word" = accept as correct; "wrong=right" = always suggest the right spelling.
const VOWEL = /[ꯣ-ꯩ]/, NUNG = 'ꯪ', LONSUM = /[ꯛ-ꯢ]/, APUN = '꯭', LETTER = /[ꯀ-ꯚ]/, CHEIKHEI = '꯫'
export const MAYEK_RUN = /[ꯀ-꯿]+/g

export function parseWordList(text) {
  const ignore = new Set(), fixes = new Map()
  for (const raw of String(text || '').split('\n')) {
    const l = raw.trim(); if (!l) continue
    const i = l.indexOf('=')
    if (i > 0) fixes.set(l.slice(0, i).trim(), l.slice(i + 1).trim())
    else ignore.add(l)
  }
  return { ignore, fixes }
}

function wordIssue(w) {
  for (let i = 0; i < w.length; i++) {
    const c = w[i], p = w[i - 1], n = w[i + 1]
    if (VOWEL.test(c)) {
      if (!p) return [i, 'A vowel sign cannot start a word']
      if (VOWEL.test(p) || LONSUM.test(p) || p === APUN || p === NUNG) return [i, 'A vowel sign cannot follow this letter or sign']
    } else if (c === NUNG) {
      if (!p || LONSUM.test(p) || p === APUN || p === CHEIKHEI) return [i, 'NUNG needs a letter or vowel sign before it']
    } else if (LONSUM.test(c)) {
      if (n && (VOWEL.test(n) || n === APUN)) return [i + 1, 'A word-final letter cannot take a vowel sign']
    } else if (c === APUN) {
      if (!p || !LETTER.test(p) || !n || !LETTER.test(n)) return [i, 'Apun Iyek must join two letters']
    }
  }
  return null
}

/** [{ from, to, msg, fix? }] — offsets into `text`. */
export function checkMayek(text, list = { ignore: new Set(), fixes: new Map() }) {
  const out = []
  for (const m of String(text || '').matchAll(MAYEK_RUN)) {
    const w = m[0]
    if (list.ignore.has(w)) continue
    if (list.fixes.has(w)) { out.push({ from: m.index, to: m.index + w.length, msg: `Use “${list.fixes.get(w)}”`, fix: list.fixes.get(w) }); continue }
    if (/^[꯰-꯹]+$/.test(w)) continue            // numerals
    const r = wordIssue(w)
    if (r) out.push({ from: m.index + Math.min(r[0], w.length - 1), to: m.index + w.length, msg: r[1], word: w })
  }
  return out
}

export const MAYEK_DIGITS = '꯰꯱꯲꯳꯴꯵꯶꯷꯸꯹'
export const toMayekDigits = s => String(s).replace(/[0-9]/g, d => MAYEK_DIGITS[+d])
