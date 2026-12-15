// uploadTypes.js — "What do you want to upload?": the question types a teacher can pick, and the blank cards each one opens.
export const PASSAGE_CARDS = 5

// `group` sorts the cards under a heading in the chooser; `icon` is the line icon's name in UploadTypeChooser.
export const UPLOAD_GROUPS = [
  { key: 'core',   label: 'Common' },
  { key: 'visual', label: 'Figures and data' },
  { key: 'format', label: 'Reasoning formats' },
  { key: 'words',  label: 'Language' },
  { key: 'bulk',   label: 'Bring many at once' },
]

export const UPLOAD_TYPES = [
  { key: 'normal',    group: 'core',   icon: 'normal',    label: 'Normal questions',    hint: 'Question, four options, answer' },
  { key: 'passage',   group: 'core',   icon: 'passage',   label: 'Passage',             hint: `One reading passage with ${PASSAGE_CARDS} questions` },
  { key: 'blank',     group: 'core',   icon: 'blank',     label: 'Fill in the blank',   hint: 'Choose the missing word' },
  { key: 'truefalse', group: 'core',   icon: 'truefalse', label: 'True / False',        hint: 'Judge one statement' },
  { key: 'figure',    group: 'visual', icon: 'figure',    label: 'Figure / diagram',    hint: 'A picture with a typed question' },
  { key: 'nonverbal', group: 'visual', icon: 'nonverbal', label: 'Non-verbal figure',   hint: 'Figure series, mirror image, picture options' },
  { key: 'venn',      group: 'visual', icon: 'venn',      label: 'Venn diagram',        hint: 'Draw or upload a Venn diagram' },
  { key: 'chart',     group: 'visual', icon: 'chart',     label: 'Graph / chart',       hint: 'Bar, line or pie chart drawn on the card' },
  { key: 'statement', group: 'format', icon: 'statement', label: 'Statements',          hint: '“Consider the following statements”' },
  { key: 'match',     group: 'format', icon: 'match',     label: 'Match the following', hint: 'Two lists and code options' },
  { key: 'assertion', group: 'format', icon: 'assertion', label: 'Assertion–Reason',    hint: 'Assertion (A) and Reason (R)' },
  { key: 'oddone',    group: 'format', icon: 'oddone',    label: 'Odd one out',         hint: 'Which one is different' },
  { key: 'synonym',   group: 'words',  icon: 'synonym',   label: 'Same meaning',        hint: 'Synonym of a word' },
  { key: 'antonym',   group: 'words',  icon: 'antonym',   label: 'Opposite word',       hint: 'Antonym of a word' },
  { key: 'paste',     group: 'bulk',   icon: 'paste',     label: 'Paste or file',       hint: 'Typed questions from Word, .txt or .csv' },
]

// Starting text for the types that have a fixed layout. The teacher fills the gaps and marks the answer.
export const TEMPLATES = {
  match:     { question: 'Match the following:\n1. ____  :  P. ____\n2. ____  :  Q. ____\n3. ____  :  R. ____\n4. ____  :  S. ____', a: '1-P, 2-Q, 3-R, 4-S', b: '1-Q, 2-P, 3-S, 4-R', c: '1-R, 2-S, 3-P, 4-Q', d: '1-S, 2-R, 3-Q, 4-P' },
  assertion: { question: 'Assertion (A): \nReason (R): ', a: 'Both A and R are true, and R explains A', b: 'Both A and R are true, but R does not explain A', c: 'A is true, but R is false', d: 'A is false, but R is true' },
  truefalse: { question: 'State whether the statement is true or false: ', a: 'True', b: 'False', c: 'Partly true', d: 'Cannot be decided' },
  blank:     { question: 'Fill in the blank: ____' },
  synonym:   { question: 'Choose the word closest in meaning to “____”.' },
  antonym:   { question: 'Choose the word opposite in meaning to “____”.' },
  oddone:    { question: 'Choose the odd one out.' },
}
const CARD_TYPE = { normal: 'normal', figure: 'figure', nonverbal: 'nonverbal', venn: 'venn', chart: 'figure' }
const TEXT = ['question', 'a', 'b', 'c', 'd', 'exp', 'topic', 'passage', 'image']
const textOf = c => JSON.stringify(TEXT.map(k => String(c[k] || '')))

// A card the teacher has put nothing into: blank, or still exactly the starting layout (`pristine`).
// A passage or a picture alone already counts as work.
const untouched = c => TEXT.every(k => !String(c[k] || '').trim()) || (!!c.pristine && c.pristine === textOf(c))

// The cards after picking a type: work already typed stays, unused blank cards give way to fresh ones of that type.
// `extra` fills type-specific starting text (the statements layout). The cards of one passage share `group`.
export function startCards(cards, type, blankCard, extra) {
  const kept = (cards || []).filter(c => !untouched(c))
  if (type === 'passage') {
    const group = blankCard().id
    return [...kept, ...Array.from({ length: PASSAGE_CARDS }, () => ({ ...blankCard(), type: 'passage', group, pick: type }))]
  }
  const card = { ...blankCard(), type: CARD_TYPE[type] || 'normal', pick: type }
  const filled = { ...card, ...(TEMPLATES[type] || {}), ...(extra ? extra(card) : {}) }
  return [...kept, textOf(filled) === textOf(card) ? filled : { ...filled, pristine: textOf(filled) }]
}

// Which "What do you want to upload?" card shows as chosen. Several types (Statements, Match, Assertion–Reason …) open a
// normal or figure card, so the card remembers the type that was picked (`pick`) and that is what lights up.
export function pickedType(addMode, cards) {
  if (addMode === 'paste') return 'paste'
  if (addMode !== 'cards') return null
  const last = (cards || [])[(cards || []).length - 1]
  return last ? last.pick || last.type : null
}

// Typing the passage in one card of a group writes it into all of that group.
export function setPassage(cards, id, passage) {
  const group = cards.find(c => c.id === id)?.group
  return cards.map(c => (c.id === id || (group && c.group === group && c.type === 'passage') ? { ...c, passage } : c))
}
