// omrClassKeys.js — one answer-key text that can also carry a key for each class (Foundation: Udaan and Pragati sit different papers).
//   "1B 2C 3A …"            ← the common key (also used for any student whose class has no key of its own)
//   "#UDAAN\n1A 2D …"       ← Udaan's own key
//   "#PRAGATI\n1C 2B …"     ← Pragati's own key
// Everything that saves the key (draft, test folder, private key table) keeps storing this one text, so nothing else has to change.
const HEAD = /^\s*#\s*([A-Za-z][A-Za-z0-9 ]*?)\s*$/

export function splitKeys(text) {
  const common = [], classes = {}
  let cur = null
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = HEAD.exec(line)
    if (m) { cur = m[1].trim().toLowerCase(); if (!(cur in classes)) classes[cur] = []; continue }
    ;(cur ? classes[cur] : common).push(line)
  }
  return { common: common.join('\n').replace(/\s+$/, ''), classes: Object.fromEntries(Object.entries(classes).map(([c, l]) => [c, l.join('\n').replace(/\s+$/, '')])) }
}

export function packKeys(common, classes = {}) {
  const parts = [String(common || '').replace(/\s+$/, '')]
  for (const [c, t] of Object.entries(classes)) if (String(t || '').trim()) parts.push('#' + c.toUpperCase() + '\n' + String(t).replace(/\s+$/, ''))
  return parts.filter((p, i) => i === 0 || p).join('\n')
}
