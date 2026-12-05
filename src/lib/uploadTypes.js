// uploadTypes.js — "What do you want to upload?": the question types a teacher can pick, and the blank cards each one opens.
export const PASSAGE_CARDS = 5

export const UPLOAD_TYPES = [
  { key: 'normal',    icon: '📝', label: 'Normal questions',   hint: 'Question, four options, answer' },
  { key: 'passage',   icon: '📖', label: 'Passage',            hint: `One reading passage with ${PASSAGE_CARDS} questions` },
  { key: 'figure',    icon: '🖼️', label: 'Figure / diagram',   hint: 'A picture with a typed question' },
  { key: 'nonverbal', icon: '🔷', label: 'Non-verbal figure',  hint: 'Figure series, mirror image, picture options' },
  { key: 'venn',      icon: '🔵', label: 'Venn diagram',       hint: 'Draw or upload a Venn diagram' },
  { key: 'statement', icon: '🧩', label: 'Statements',         hint: '“Consider the following statements”' },
  { key: 'paste',     icon: '📋', label: 'Paste or file',      hint: 'Many ready-typed questions at once' },
]

// A card the teacher has put nothing into. A passage or a picture alone already counts as work.
const untouched = c => ![c.question, c.a, c.b, c.c, c.d, c.exp, c.topic, c.passage, c.image].some(x => String(x || '').trim())

// The cards after picking a type: work already typed stays, unused blank cards give way to fresh ones of that type.
// `extra` fills type-specific starting text (the statements layout). The cards of one passage share `group`.
export function startCards(cards, type, blankCard, extra) {
  const kept = (cards || []).filter(c => !untouched(c))
  if (type === 'passage') {
    const group = blankCard().id
    return [...kept, ...Array.from({ length: PASSAGE_CARDS }, () => ({ ...blankCard(), type: 'passage', group }))]
  }
  const card = { ...blankCard(), type: type === 'statement' ? 'normal' : type }
  return [...kept, { ...card, ...(extra ? extra(card) : {}) }]
}

// Typing the passage in one card of a group writes it into all of that group.
export function setPassage(cards, id, passage) {
  const group = cards.find(c => c.id === id)?.group
  return cards.map(c => (c.id === id || (group && c.group === group && c.type === 'passage') ? { ...c, passage } : c))
}
