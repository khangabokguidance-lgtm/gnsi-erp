// missionSainikPlanRule.js — the Pre Mock upload rule.
//  1. A question must be on a chapter that the Syllabus Plan lists for that test and section (when the plan has one).
//  2. A section holds only `q` questions (25). Questions beyond the room left go to the Practice bank, tagged with their chapter.
import { memo1 } from './memo.js'

const norm = memo1(x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim())

// The plan's own spelling of a chapter, or null when the topic is not one of the planned chapters.
// Figure chapters are written differently in different places ("Odd Figure Out" / "Odd Man Out", "Figure Series Completion" / "Series Completion",
// "Embedded Figures" / "Embedded Figure"), and one plan entry can name two chapters ("Pattern Completion and Geometrical figure completion").
// A topic matches a planned chapter when it is the same chapter by any of these, and the plan's own spelling is what gets saved.
const ALIAS = { 'odd figure out': 'odd man out', 'figure series completion': 'series completion', 'embedded figures': 'embedded figure', 'figure matching': 'figure matching' }
const canon = memo1(x => { const t = norm(x).replace(/\s*&\s*/g, ' and '); return ALIAS[t] || t })
const partsOf = memo1(c => { const t = norm(c).replace(/\s*&\s*/g, ' and '); const p = (t.includes(',') ? t.split(',') : t.split(/\s+and\s+|\s*\/\s*/)).map(x => x.trim()).filter(Boolean); return p.length > 1 ? p.map(canon) : [] })
// A topic inside a planned chapter also matches it: "Relative Pronoun" / "Personal Pronoun" are part of "Pronouns", "Present Perfect Tense"
// of "Tenses". Every word of the chapter (singular/plural ignored) must appear in the topic.
const STOP = new Set(['and', 'of', 'the', 'a', 'an', 'in', 'on', 'to', 'for', 'with'])
const stem = w => w.replace(/(ies)$/, 'y').replace(/(ches|shes|sses|xes)$/, m => m.slice(0, -2)).replace(/([^s])s$/, '$1')
const wordsOf = memo1(x => norm(x).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w && !STOP.has(w)).map(stem))
const within = (chapter, topic) => { const c = wordsOf(chapter), t = new Set(wordsOf(topic)); return c.length > 0 && c.every(w => t.has(w)) }
// Sub-topics that do not name their chapter: "Comparison of Degrees" is part of Adjectives, "Present Perfect Tense" of
// "Tense Forms", "Collective Nouns" of "Kinds of Nouns". [a word of the chapter, the sub-topics it covers]
const SUBTOPICS = [
  ['adjective', /\b(degrees? of comparison|comparison of (the )?degrees?|comparatives?|superlatives?|positive degree|order of adjectives?)\b/],
  ['noun', /\b(common|proper|collective|abstract|material|countable|uncountable|compound) nouns?\b|\b(gender|singular and plural|singular|plural|possessive case)\b/],
  ['pronoun', /\b(personal|reflexive|emphatic|relative|demonstrative|interrogative|indefinite|distributive|possessive) pronouns?\b/],
  ['verb', /\b(transitive|intransitive|auxiliary|helping|modal|main|phrasal|regular|irregular) verbs?\b|\bforms? of (the )?verbs?\b/],
  ['tense', /\b(present|past|future)( (simple|continuous|progressive|perfect|perfect continuous))? tenses?\b|\b(simple|continuous|progressive|perfect) tenses?\b/],
  ['article', /\b(a,? an,? (and )?the|definite articles?|indefinite articles?|use of articles?)\b/],
  ['preposition', /\bprepositions? of (time|place|direction|movement)\b/],
  ['conjunction', /\b(coordinating|subordinating|correlative) conjunctions?\b/],
  ['adverb', /\badverbs? of (manner|place|time|frequency|degree)\b/],
  ['fraction', /\b(proper|improper|mixed|like|unlike|equivalent|unit) fractions?\b/],
]
const bySubtopic = (list, topic) => { const t = norm(topic); return list.find(c => { const cw = wordsOf(c); return SUBTOPICS.some(([k, re]) => cw.includes(k) && re.test(t)) }) }

export const matchChapter = (chapters, topic) => {
  const list = chapters || [], want = canon(topic); if (!want) return null
  return list.find(c => norm(c) === norm(topic)) || list.find(c => canon(c) === want) || list.find(c => partsOf(c).includes(want))
    || list.find(c => within(c, topic)) || list.find(c => partsOf(c).some(p => within(p, topic))) || bySubtopic(list, topic) || null
}

// list: questions being uploaded · chapters: planned for this test+section · defTopic: chapter picked / the only planned chapter · room: places left in the paper.
// Returns { error: 'chapter', bad, planned } or { paper, extra } (every question carries its planned chapter in `topic`).
export function routePreMock({ list, chapters = [], defTopic = '', room = 0 }) {
  const tagged = list.map(q => ({ ...q, topic: q.topic || defTopic || q.topic }))
  let fixed = tagged
  if (chapters.length) {
    const bad = tagged.filter(q => !matchChapter(chapters, q.topic))
    if (bad.length) return { error: 'chapter', bad, planned: chapters }
    fixed = tagged.map(q => ({ ...q, topic: matchChapter(chapters, q.topic) }))
  }
  const r = Math.max(0, room)
  return { paper: fixed.slice(0, r), extra: fixed.slice(r) }
}

// Questions that are NOT on the chapter planned for their test and section (untagged ones count). No plan -> nothing is off.
export const offPlan = (list, chapters = []) => (chapters.length ? (list || []).filter(q => !matchChapter(chapters, q.topic)) : [])

// Each Pre Mock section has exactly ONE chapter, the same for every teacher: 'ok' | 'none' (not planned yet) | 'multi' (more than one listed).
export const planState = (chapters = []) => (!chapters.length ? 'none' : chapters.length > 1 ? 'multi' : 'ok')
