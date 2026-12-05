// index.js — the Reasoning Builder's chapter list (JNV / Sainik School reasoning syllabus) and question maker.
import { rng, choose } from './core.js'
import { VERBAL } from './verbal.js'
import { FIGURAL } from './figures.js'
import { vennPresetSvg } from '../vennSvg.js'

const VENNS = {
  sep3: ['Crows, Cows, Tables', 'Pencils, Rivers, Dogs', 'Shoes, Mangoes, Clouds'],
  nest3: ['Villages, Districts, States', 'Seconds, Minutes, Hours', 'Sparrows, Birds, Animals'],
  two_in_one: ['Fruits, Mangoes, Bananas', 'Animals, Cows, Dogs', 'Furniture, Chairs, Tables'],
  ov3: ['Doctors, Women, Singers', 'Farmers, Fathers, Players', 'Teachers, Poets, Men'],
  ov_in: ['Human beings, Teachers, Athletes', 'Animals, Pet animals, Black animals', 'Numbers, Even numbers, Multiples of 3'],
  in_sep: ['Roses, Flowers, Chairs', 'Parrots, Birds, Stones', 'Carrots, Vegetables, Pens'],
}
function venn(r) {
  const ids = Object.keys(VENNS), right = r.pick(ids), group = r.pick(VENNS[right])
  const c = choose(r, right, r.shuffle(ids))
  return c && { question: `Which diagram best shows the relationship among: ${group}?`, answer: c.answer, options: ['', '', '', ''], optionFigures: c.options.map(id => ({ svg: vennPresetSvg(id), w: 200, h: 120 })), presets: c.options, explanation: 'Think which groups are wholly inside, partly shared or completely separate.' }
}

const G = { ...VERBAL, ...FIGURAL, venn }
// In book order. `figure` chapters make pictures.
export const CHAPTERS = [
  ['coding', 'Coding and Decoding'], ['alphabet', 'Alphabet Test'], ['order', 'Logical Order of Words'], ['missing', 'Missing Characters'], ['symbols', 'Symbols and Notations'], ['series', 'Series'], ['analogy', 'Analogy'], ['classification', 'Classification'],
  ['direction', 'Direction and Distance'], ['blood', 'Blood Relation'], ['ranking', 'Order and Ranking'], ['sitting', 'Sitting Arrangement'], ['grouping', 'Grouping and Selection'], ['venn', 'Logical Venn Diagram'], ['assertion', 'Assertion and Reason'], ['dice', 'Cube and Dice'],
  ['embedded', 'Embedded Figure'], ['figureAnalogy', 'Figure Analogy'], ['figureClass', 'Figure Classification'], ['counting', 'Figure Counting'], ['matching', 'Figure Matching'], ['matrix', 'Figure Matrix'], ['figureSeries', 'Figure Series'], ['joining', 'Joining of Figures'],
  ['mirrorImage', 'Mirror and Water Images'], ['paperCutting', 'Paper Cutting'], ['paperFolding', 'Paper Folding'], ['completion', 'Pattern Completion'], ['conclusions', 'Statement and Conclusions'],
].map(([id, name], i) => ({ id, name, no: i + 1, figure: id in FIGURAL || id === 'venn' }))

export const makeOne = (id, seed) => {
  const r = rng(seed)
  for (let i = 0; i < 400; i++) { const out = G[id](r); if (out) return { ...out, chapter: id, topic: CHAPTERS.find(c => c.id === id).name } }
  return null
}
// `count` different questions of a chapter. A small chapter may run out of different ones; then fewer are returned.
export function makeSet(id, count, seed, avoid = []) {
  const sign = x => `${x.question}|${x.figure?.svg || ''}|${x.optionFigures ? x.optionFigures[x.answer].svg : x.options[x.answer]}`
  const seen = new Set(avoid.map(sign)), out = []
  for (let i = 0; i < count * 30 && out.length < count; i++) {
    const x = makeOne(id, seed + i * 7919)
    if (x && !seen.has(sign(x))) { seen.add(sign(x)); out.push({ ...x, uid: `${id}-${seed + i * 7919}` }) }
  }
  return out
}
