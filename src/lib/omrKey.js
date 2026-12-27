// omrKey.js — the OMR answer key from the question bank (pure). The key follows the printed paper exactly: the same questions
// (the admin's picks, else the first q uploaded), and the same shuffle seeds as the paper builder, so Set B's letters match Set B's booklet.
import { usedQuestions, flavourItems } from './missionSainikPick.js'
import { makeVersion } from './missionSainikPaper.js'

export const SET_LETTERS = ['A', 'B', 'C', 'D']

// sections: [{ label, q }] · questions: rows of mission_sainik_questions for ONE test · series: 'pre' | 'mega' | 'daily'
// → { key: ['B', 'C', …] (one entry per question number, '' when that question is not uploaded yet), short: [{ label, have, need }] }
export function answerKeyFromBank(sections, questions, { series = 'pre', testNo = 0, set = 'A', shuffleQ = false, shuffleOpts = false, byVersion = false } = {}) {
  const setIdx = Math.max(0, SET_LETTERS.indexOf(String(set).toUpperCase()))
  const by = new Map()
  for (const q of questions || []) { if (q.deleted_at) continue; const a = by.get(q.section) || []; a.push(q); by.set(q.section, a) }
  const key = [], short = []
  for (const sec of sections) {
    // several sets on: each set is one teacher's own questions, as the paper builder prints it
    const mine = by.get(sec.label) || []
    let items = byVersion ? flavourItems(mine, sec.q, setIdx) : usedQuestions(mine, sec.q)
    if (shuffleQ || shuffleOpts) items = makeVersion(items, { seed: `${series}|${testNo}|${sec.label}|${SET_LETTERS[setIdx]}`, shuffleQ, shuffleOpts })
    for (let i = 0; i < sec.q; i++) key.push(String(items[i]?.answer || '').toUpperCase().slice(0, 1))
    if (items.length < sec.q) short.push({ label: sec.label, have: items.length, need: sec.q })
  }
  return { key, short }
}

// "1B 2C 3A …" (numbers kept, so a question that has no answer yet stays blank instead of shifting the rest up)
export const keyToText = key => key.map((a, i) => (a ? `${i + 1}${a}` : '')).filter(Boolean).join(' ')
