// verbal.js — word and number chapters of the Reasoning Builder.
import { q, near, choose } from './core.js'

const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const pos = c => AZ.indexOf(c) + 1
const shift = (w, k) => [...w].map(c => AZ[(AZ.indexOf(c) + k + 26) % 26]).join('')
const opposite = w => [...w].map(c => AZ[25 - AZ.indexOf(c)]).join('')
const rev = w => [...w].reverse().join('')
const WORDS = ['TIGER', 'RIVER', 'PLANT', 'CHAIR', 'BRUSH', 'CLOUD', 'MANGO', 'HOUSE', 'LIGHT', 'STONE', 'BREAD', 'HORSE', 'TRAIN', 'SMILE', 'GRAPE', 'NORTH', 'WATER', 'PENCIL', 'GARDEN', 'FLOWER', 'MARKET', 'SCHOOL', 'FRIEND', 'ORANGE']

function coding(r) {
  const [w, x] = r.sample(WORDS, 2), kind = r.int(0, 3)
  if (kind === 0) { const k = r.pick([1, 2, 3, -1, -2]); return q(r, `In a certain code, ${w} is written as ${shift(w, k)}. How is ${x} written in that code?`, shift(x, k), [shift(x, -k), shift(x, k + 1), rev(shift(x, k)), shift(x, k - 1), rev(x)], `Each letter moves ${Math.abs(k)} place(s) ${k > 0 ? 'forward' : 'back'} in the alphabet.`) }
  if (kind === 1) return q(r, `In a certain code, ${w} is written as ${opposite(w)}. How is ${x} written in that code?`, opposite(x), [rev(opposite(x)), shift(opposite(x), 1), shift(opposite(x), -1), rev(x)], 'Each letter is replaced by its opposite letter (A↔Z, B↔Y, …).')
  if (kind === 2) { const s = t => [...t].reduce((n, c) => n + pos(c), 0); return q(r, `If each letter is given its position in the alphabet and CAT = ${s('CAT')}, then ${x} = ?`, s(x), near(r, s(x), 1), `Add the positions: ${[...x].map(pos).join(' + ')} = ${s(x)}.`) }
  const letters = [...new Set(w)], digits = r.sample([1, 2, 3, 4, 5, 6, 7, 8, 9], letters.length), map = Object.fromEntries(letters.map((c, i) => [c, digits[i]]))
  const target = r.shuffle([...w]).join(''), code = t => [...t].map(c => map[c]).join('')
  if (target === w) return null
  return q(r, `In a certain code, ${w} is written as ${code(w)}. How is ${target} written in that code?`, code(target), [rev(code(target)), r.shuffle([...code(target)]).join(''), r.shuffle([...code(target)]).join(''), r.shuffle([...code(target)]).join(''), code(w)], `Each letter keeps its digit: ${letters.map(c => `${c}=${map[c]}`).join(', ')}.`)
}

const canMake = (word, from) => { const left = [...from]; return [...word].every(c => { const i = left.indexOf(c); if (i < 0) return false; left.splice(i, 1); return true }) }
const SOURCES = [['EXAMINATION', ['NATION', 'MINE', 'EXAM', 'ANIMAL', 'NOTE', 'MAIN', 'NAME'], ['ROAD', 'MANTLE', 'EXTRA', 'NOISY', 'MONTH', 'TIMBER']], ['INTELLIGENCE', ['GENTLE', 'TILE', 'NICE', 'LINE', 'CELL'], ['GIANT', 'LEMON', 'GENIUS', 'CABLE', 'TIGER']], ['CONSTITUTION', ['STATION', 'NOTION', 'UNIT', 'SUIT', 'COIN'], ['TRAIN', 'CAUTION', 'STONE', 'COUNTRY', 'NATION']], ['TEACHERS', ['REACH', 'CHEAT', 'HEART', 'SEAT', 'CASE'], ['CHAIR', 'STREAM', 'SCHOOL', 'THREAD']]]
function alphabet(r) {
  if (r.next() < 0.5) {
    const [src, yes, no] = r.pick(SOURCES), wrong = r.shuffle(yes.filter(w => canMake(w, src))), right = r.pick(no.filter(w => !canMake(w, src)))
    return q(r, `Which word cannot be formed using the letters of the word ${src}?`, right, wrong, `${right} needs a letter that ${src} does not have often enough.`)
  }
  const words = r.sample(WORDS, 4), sorted = [...words].sort(), at = r.int(0, 3)
  return q(r, `If the words ${words.join(', ')} are arranged in dictionary order, which word comes ${['first', 'second', 'third', 'last'][at]}?`, sorted[at], words, `Dictionary order: ${sorted.join(', ')}.`)
}

const ORDERS = [['Seed', 'Sprout', 'Sapling', 'Plant', 'Tree'], ['Egg', 'Larva', 'Pupa', 'Butterfly'], ['Letter', 'Word', 'Sentence', 'Paragraph', 'Chapter'], ['Village', 'District', 'State', 'Country', 'Continent'], ['Second', 'Minute', 'Hour', 'Day', 'Week'], ['Birth', 'School', 'College', 'Job', 'Retirement'], ['Cotton', 'Thread', 'Cloth', 'Shirt'], ['Ten', 'Hundred', 'Thousand', 'Lakh', 'Crore'], ['Foundation', 'Walls', 'Roof', 'Painting'], ['Infant', 'Child', 'Teenager', 'Adult']]
function logicalOrder(r) {
  const chain = r.pick(ORDERS).slice(0, 5), shown = r.shuffle(chain)
  if (shown.join() === chain.join()) return null
  const right = chain.map(w => shown.indexOf(w) + 1), fmt = a => a.join(', ')
  const swap = (i, j) => { const x = [...right]; [x[i], x[j]] = [x[j], x[i]]; return x }
  return q(r, `Arrange in a meaningful order: ${shown.map((w, i) => `(${i + 1}) ${w}`).join(' ')}`, fmt(right), [fmt([...right].reverse()), fmt(swap(0, 1)), fmt(swap(1, 2)), fmt(swap(2, 3))], `Order: ${chain.join(' → ')}.`)
}

function symbols(r) {
  const a = r.int(2, 9), d = r.int(2, 6), c = d * r.int(2, 6), e = r.int(2, 9), f = r.int(1, 9)
  if (r.next() < 0.6) {
    const val = e * a + c / d - f
    if (val < 0) return null
    return q(r, `If P means ×, Q means ÷, R means + and S means −, then ${e} P ${a} R ${c} Q ${d} S ${f} = ?`, val, near(r, val), `${e} × ${a} + ${c} ÷ ${d} − ${f} = ${val} (BODMAS).`)
  }
  const val = a + e * c - f
  return q(r, `If + means ×, × means −, − means + , then ${e} + ${c} − ${a} × ${f} = ?`, val, [...near(r, val), e + c - a * f], `After changing the signs: ${e} × ${c} + ${a} − ${f} = ${val}.`)
}

function series(r) {
  const kind = r.int(0, 4)
  if (kind === 4) {
    const start = r.int(0, 6), step = r.int(2, 4), t = [0, 1, 2, 3, 4].map(i => AZ[start + i * step])
    if (t.some(x => !x)) return null
    return q(r, `Find the next term: ${t.slice(0, 4).join(', ')}, ?`, t[4], [shift(t[4], 1), shift(t[4], -1), shift(t[4], 2), shift(t[4], -2)], `The letters jump ${step} places each time.`)
  }
  let t, why
  if (kind === 0) { const a = r.int(2, 30), d = r.int(3, 12); t = [0, 1, 2, 3, 4, 5].map(i => a + i * d); why = `Add ${d} each time.` }
  else if (kind === 1) { const a = r.int(2, 5), m = r.int(2, 3); t = [0, 1, 2, 3, 4, 5].map(i => a * m ** i); why = `Multiply by ${m} each time.` }
  else if (kind === 2) { const a = r.int(2, 8); t = [0, 1, 2, 3, 4, 5].map(i => (a + i) ** 2); why = `Squares of ${a}, ${a + 1}, ${a + 2}, …` }
  else { const a = r.int(2, 20), d = r.int(1, 5); t = [a]; for (let i = 0; i < 5; i++) t.push(t[i] + d + i); why = `The difference grows by 1 each time, starting at ${d}.` }
  return q(r, `Find the next number: ${t.slice(0, 5).join(', ')}, ?`, t[5], near(r, t[5], 1), why)
}

const PAIRS = [['Bird', 'Nest', 'Bee', 'Hive', ['Honey', 'Flower', 'Wax']], ['Doctor', 'Hospital', 'Teacher', 'School', ['Book', 'Student', 'Chalk']], ['Pen', 'Write', 'Knife', 'Cut', ['Sharp', 'Steel', 'Kitchen']], ['Cow', 'Calf', 'Dog', 'Puppy', ['Kitten', 'Kennel', 'Bark']], ['Eye', 'See', 'Ear', 'Hear', ['Sound', 'Smell', 'Head']], ['India', 'New Delhi', 'Japan', 'Tokyo', ['Beijing', 'Seoul', 'Osaka']], ['Fish', 'Water', 'Bird', 'Air', ['Wing', 'Egg', 'Feather']], ['Cloth', 'Tailor', 'Furniture', 'Carpenter', ['Wood', 'Blacksmith', 'Chair']]]
function analogy(r) {
  if (r.next() < 0.45) { const [a, b, c, d, w] = r.pick(PAIRS); return q(r, `${a} : ${b} :: ${c} : ?`, d, w, `${b} goes with ${a} in the same way that ${d} goes with ${c}.`) }
  const [f, why] = r.pick([[n => n * n, 'the square'], [n => n * n * n, 'the cube'], [n => n * n + 1, 'the square plus 1'], [n => n * (n + 1), 'the number times the next number']])
  const [a, c] = r.sample([2, 3, 4, 5, 6, 7, 8, 9], 2)
  return q(r, `${a} : ${f(a)} :: ${c} : ?`, f(c), near(r, f(c), 1), `The second number is ${why} of the first.`)
}

const GROUPS = { fruits: ['Mango', 'Banana', 'Guava', 'Papaya', 'Apple'], vegetables: ['Potato', 'Cabbage', 'Brinjal', 'Spinach'], birds: ['Crow', 'Parrot', 'Sparrow', 'Pigeon'], 'wild animals': ['Tiger', 'Lion', 'Wolf', 'Leopard'], metals: ['Iron', 'Copper', 'Silver', 'Gold'], rivers: ['Ganga', 'Yamuna', 'Barak', 'Godavari'], planets: ['Mars', 'Venus', 'Jupiter', 'Saturn'], tools: ['Hammer', 'Saw', 'Spanner', 'Chisel'] }
const isPrime = n => n > 1 && ![...Array(Math.floor(Math.sqrt(n)) - 1)].some((_, i) => n % (i + 2) === 0)
function classification(r) {
  if (r.next() < 0.55) { const [g, h] = r.sample(Object.keys(GROUPS), 2), same = r.sample(GROUPS[g], 3), odd = r.pick(GROUPS[h]); return q(r, 'Choose the odd one out.', odd, same, `${same.join(', ')} are ${g}; ${odd} is not.`) }
  if (r.next() < 0.5) { const s = r.sample([4, 5, 6, 7, 8, 9, 11, 12, 13], 3).map(n => n * n), odd = r.pick([50, 63, 80, 99, 120, 143]); return q(r, 'Choose the number that is different from the others.', odd, s, `${s.join(', ')} are perfect squares; ${odd} is not.`) }
  const s = r.sample([11, 13, 17, 19, 23, 29, 31, 37, 41, 43], 3), odd = r.pick([21, 27, 33, 39, 49, 51, 57]).valueOf()
  return isPrime(odd) ? null : q(r, 'Choose the number that is different from the others.', odd, s, `${s.join(', ')} are prime; ${odd} is not.`)
}

const NAMES = ['Anu', 'Bobby', 'Chaoba', 'Devi', 'Ibemcha', 'Johny', 'Kiran', 'Leima', 'Mani', 'Nungshi', 'Premi', 'Roshan', 'Sana', 'Tomba']
const DIRS = ['North', 'East', 'South', 'West']
function direction(r) {
  const who = r.pick(NAMES), start = r.int(0, 3)
  if (r.next() < 0.5) {
    const [a, b, h] = r.pick([[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15], [8, 15, 17]]), turn = r.pick(['left', 'right'])
    return q(r, `${who} walks ${a} km towards ${DIRS[start]}, turns ${turn} and walks ${b} km. How far is ${who} from the starting point?`, `${h} km`, [a + b, Math.abs(b - a), h + 2, h - 1, h + 1].map(x => `${x} km`), `The two walks are at right angles: √(${a}² + ${b}²) = ${h} km.`)
  }
  let f = start; const turns = [...Array(r.int(3, 4))].map(() => r.pick(['right', 'left']))
  turns.forEach(t => { f = (f + (t === 'right' ? 1 : 3)) % 4 })
  return q(r, `${who} is facing ${DIRS[start]}. ${who} turns ${turns.join(', then ')}. Which direction is ${who} facing now?`, DIRS[f], DIRS.filter((_, i) => i !== f), 'A right turn is 90° clockwise; a left turn is 90° anticlockwise.')
}

const MALE = ['Chaoba', 'Johny', 'Mani', 'Roshan', 'Tomba', 'Sanjoy'], FEMALE = ['Anu', 'Devi', 'Ibemcha', 'Leima', 'Nungshi', 'Premi']
// The last entry of each row gives the sex of {a}, {b}, {c}.
const RELATIONS = [
  ['Pointing to a boy, {a} said, “He is the son of my father’s only son.” {a} is a man. How is the boy related to {a}?', 'Son', ['Nephew', 'Brother', 'Cousin'], 'MMM'],
  ['{b} is the brother of {a}. {c} is the mother of {a}. How is {b} related to {c}?', 'Son', ['Brother', 'Husband', 'Father'], 'FMF'],
  ['{a} is the father of {b}. {b} is the sister of {c}. How is {a} related to {c}?', 'Father', ['Uncle', 'Brother', 'Grandfather'], 'MFM'],
  ['{a} is the mother of {b}. {b} is the father of {c}. How is {a} related to {c}?', 'Grandmother', ['Mother', 'Aunt', 'Sister'], 'FMF'],
  ['{a} is the brother of {b}’s mother. How is {a} related to {b}?', 'Maternal uncle', ['Paternal uncle', 'Father', 'Grandfather'], 'MFM'],
  ['{a} is the sister of {b}’s father. How is {a} related to {b}?', 'Paternal aunt', ['Maternal aunt', 'Mother', 'Sister'], 'FMF'],
  ['{a} and {b} are children of the brother of {c}’s father. How are {a} and {b} related to {c}?', 'Cousins', ['Brothers', 'Nephews', 'Uncles'], 'MFM'],
  ['{a}’s husband is the only son of {b}. How is {a} related to {b}?', 'Daughter-in-law', ['Daughter', 'Sister', 'Niece'], 'FMF'],
]
function blood(r) {
  const [text, right, wrong, sex] = r.pick(RELATIONS), m = r.shuffle(MALE), f = r.shuffle(FEMALE)
  const [a, b, c] = [...sex].map(x => (x === 'M' ? m : f).pop())
  return q(r, text.replaceAll('{a}', a).replaceAll('{b}', b).replaceAll('{c}', c), right, wrong, 'Draw the family tree one step at a time.')
}

function ranking(r) {
  const who = r.pick(NAMES)
  if (r.next() < 0.5) { const top = r.int(5, 25), bottom = r.int(5, 25), total = top + bottom - 1; return q(r, `${who} ranks ${top}th from the top and ${bottom}th from the bottom in a class. How many students are in the class?`.replace(/\b(\d*?)(1|2|3)th\b/g, (m, p, d) => p.endsWith('1') ? m : p + d + { 1: 'st', 2: 'nd', 3: 'rd' }[d]), total, [total + 1, total - 1, top + bottom + 2, total + 3], `Total = ${top} + ${bottom} − 1 = ${total}.`) }
  const n = r.sample(NAMES, 4), top = r.next() < 0.5
  return q(r, `${n[0]} is taller than ${n[1]}. ${n[1]} is taller than ${n[2]}. ${n[2]} is taller than ${n[3]}. Who is the ${top ? 'tallest' : 'shortest'}?`, top ? n[0] : n[3], n, `Tallest to shortest: ${n.join(' > ')}.`)
}

function sitting(r) {
  const row = r.sample(NAMES, 5)
  const clues = r.shuffle([0, 1, 2, 3].map(i => `${row[i + 1]} sits immediately to the right of ${row[i]}`))
  const [text, i] = r.pick([['Who sits in the middle?', 2], ['Who sits at the left end?', 0], ['Who sits at the right end?', 4], [`Who sits second from the left?`, 1]])
  return q(r, `Five friends sit in a row facing North. ${clues.join('. ')}. ${text}`, row[i], r.shuffle(row.filter((_, j) => j !== i)), `Left to right: ${row.join(', ')}.`)
}

export const teamsFor = (people, size, rules) => {
  const out = []
  for (let m = 0; m < 1 << people.length; m++) { const t = people.filter((_, i) => m & (1 << i)); if (t.length === size && rules.every(x => x.ok(t))) out.push(t) }
  return out
}
function grouping(r) {
  const p = r.sample(NAMES, 6), [A, B, C, D, E, F] = p, has = (t, x) => t.includes(x)
  const rules = [
    { text: `${A} and ${B} cannot be in the same team`, ok: t => !(has(t, A) && has(t, B)) },
    { text: `if ${C} is selected, ${D} must be selected`, ok: t => !has(t, C) || has(t, D) },
    { text: `either ${E} or ${F} must be selected, but not both`, ok: t => has(t, E) !== has(t, F) },
  ]
  const all = teamsFor(p, 3, []), good = all.filter(t => rules.every(x => x.ok(t))), bad = all.filter(t => !good.includes(t))
  const c = choose(r, r.pick(good).join(', '), r.shuffle(bad).map(t => t.join(', ')))
  return c && { question: `A team of 3 is to be chosen from ${p.join(', ')}. Conditions: ${rules.map(x => x.text).join('; ')}. Which team is possible?`, ...c, explanation: 'Check every team against all three conditions; only this one satisfies them.' }
}

const FACTS = [['Ice floats on water.', 'Ice is less dense than water.', 0], ['We see lightning before we hear thunder.', 'Light travels faster than sound.', 0], ['Plants are green.', 'Their leaves contain chlorophyll.', 0], ['The Sun rises in the east.', 'The Earth rotates from west to east.', 0], ['Iron nails rust in moist air.', 'Iron is a metal found in the ground.', 1], ['A whale is a mammal.', 'A whale lives in the sea.', 1], ['India celebrates Republic Day on 26 January.', 'The Ganga is a long river of India.', 1], ['The Moon shines at night.', 'The Moon reflects sunlight.', 0], ['Water boils at 100 °C at sea level.', 'Water freezes at 50 °C.', 2], ['A spider has eight legs.', 'A spider is an insect.', 2], ['The Sun goes round the Earth.', 'The Earth takes about 365 days to go round the Sun.', 3], ['A square has five sides.', 'A square has four right angles.', 3]]
export const AR_OPTIONS = ['Both A and R are true, and R explains A', 'Both A and R are true, but R does not explain A', 'A is true, but R is false', 'A is false, but R is true']
function assertion(r) {
  const [a, why, k] = r.pick(FACTS)
  return { question: `Assertion (A): ${a}\nReason (R): ${why}`, options: [...AR_OPTIONS], answer: k, explanation: AR_OPTIONS[k] + '.' }
}

// A syllogism is checked against every possible arrangement of three non-empty sets, so the key cannot be wrong.
const FORMS = { all: (x, y) => `All ${x} are ${y}`, no: (x, y) => `No ${x} are ${y}`, some: (x, y) => `Some ${x} are ${y}`, not: (x, y) => `Some ${x} are not ${y}` }
const holds = (m, [f, x, y]) => { const both = m.some(g => g & (1 << x) && g & (1 << y)), only = m.some(g => g & (1 << x) && !(g & (1 << y))); return f === 'all' ? !only : f === 'no' ? !both : f === 'some' ? both : only }
export function follows(premises, conclusion) {
  for (let bits = 0; bits < 256; bits++) {
    const m = [0, 1, 2, 3, 4, 5, 6, 7].filter(g => bits & (1 << g))
    if (![0, 1, 2].every(s => m.some(g => g & (1 << s)))) continue
    if (premises.every(p => holds(m, p)) && !holds(m, conclusion)) return false
  }
  return true
}
export const CONCLUSION_OPTIONS = ['Only conclusion I follows', 'Only conclusion II follows', 'Both I and II follow', 'Neither I nor II follows']
function conclusions(r) {
  const n = r.pick([['pens', 'books', 'bags'], ['cats', 'dogs', 'goats'], ['roses', 'flowers', 'plants'], ['cups', 'plates', 'spoons'], ['boys', 'players', 'singers'], ['chairs', 'tables', 'desks']])
  const want = r.int(0, 3)
  const p = [[r.pick(['all', 'all', 'some', 'no']), 0, 1], [r.pick(['all', 'all', 'some', 'no']), 1, 2]]
  const make = () => { const [x, y] = r.sample([0, 1, 2], 2); return [r.pick(['all', 'some', 'no', 'not']), x, y] }
  const c1 = make(), c2 = make()
  if (c1.join() === c2.join()) return null
  const got = follows(p, c1) ? (follows(p, c2) ? 2 : 0) : (follows(p, c2) ? 1 : 3)
  if (got !== want) return null
  const say = ([f, x, y]) => FORMS[f](n[x], n[y])
  return { question: `Statement 1: ${say(p[0])}.\nStatement 2: ${say(p[1])}.\nStatement 3: Conclusion I is “${say(c1)}” and Conclusion II is “${say(c2)}”. Taking statements 1 and 2 as true, which conclusion follows?`, options: [...CONCLUSION_OPTIONS], answer: got, explanation: 'Draw circles for the two statements and test each conclusion in every possible drawing.', premises: p, tested: [c1, c2] }
}

export const VERBAL = { coding, alphabet, order: logicalOrder, symbols, series, analogy, classification, direction, blood, ranking, sitting, grouping, assertion, conclusions }
