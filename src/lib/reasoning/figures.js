// figures.js — picture chapters of the Reasoning Builder. Drawings are lists of shapes on a 100×100 square, so
// mirroring, turning and folding are exact, and two options can be compared to make sure they really differ.
import { q, near, choose } from './core.js'

const L = (x1, y1, x2, y2, dash) => ({ t: 'l', pts: [[x1, y1], [x2, y2]], dash })
const C = (x, y, rad = 5, fill = true) => ({ t: 'c', pts: [[x, y]], rad, fill })
const P = (pts, fill = false) => ({ t: 'p', pts, fill })
const map = (shapes, f) => shapes.map(s => ({ ...s, pts: s.pts.map(([x, y]) => f(x, y)) }))
export const mirror = s => map(s, (x, y) => [100 - x, y])
export const water = s => map(s, (x, y) => [x, 100 - y])
export const turn = (s, k = 1) => { let out = s; for (let i = 0; i < ((k % 4) + 4) % 4; i++) out = map(out, (x, y) => [100 - y, x]); return out }
const n1 = v => Math.round(v * 10) / 10
export const keyOf = shapes => [...new Set(shapes.map(s => `${s.t}${s.fill ? 'f' : ''}${s.rad || ''}:${s.pts.map(p => p.map(n1).join(',')).sort().join(' ')}`))].sort().join(';')

const draw = s => s.t === 'l' ? `<line x1="${n1(s.pts[0][0])}" y1="${n1(s.pts[0][1])}" x2="${n1(s.pts[1][0])}" y2="${n1(s.pts[1][1])}" stroke="#111" stroke-width="${s.dash ? 1.2 : 2.2}" stroke-linecap="round"${s.dash ? ' stroke-dasharray="4 4"' : ''}/>`
  : s.t === 'c' ? `<circle cx="${n1(s.pts[0][0])}" cy="${n1(s.pts[0][1])}" r="${s.rad}" fill="${s.fill ? '#111' : 'none'}" stroke="#111" stroke-width="2"/>`
    : `<polygon points="${s.pts.map(p => p.map(n1).join(',')).join(' ')}" fill="${s.fill ? '#111' : 'none'}" stroke="#111" stroke-width="2.2" stroke-linejoin="round"/>`
const frame = '<rect x="1" y="1" width="98" height="98" fill="none" stroke="#111" stroke-width="1.4"/>'
const svg = (w, h, body) => ({ w, h, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#fff"/>${body}</svg>` })
export const box = (shapes, framed = true) => svg(100, 100, (framed ? frame : '') + shapes.map(draw).join(''))
const mark = (x, y, t, size = 40) => `<text x="${x}" y="${y}" font-family="Arial" font-size="${size}" font-weight="700" text-anchor="middle" fill="#111">${t}</text>`
// A row of panels; null is the "?" panel. `signs` go between panels (":" and "::" for analogy).
const strip = (panels, signs = []) => {
  const gap = 22, w = panels.length * 100 + (panels.length - 1) * gap
  return svg(w, 100, panels.map((p, i) => `<g transform="translate(${i * (100 + gap)},0)">${frame}${p ? p.map(draw).join('') : mark(50, 64, '?')}</g>${signs[i] ? mark(i * (100 + gap) + 111, 58, signs[i], 22) : ''}`).join(''))
}
// Four picture options, checked to be different drawings.
function pictures(r, right, wrong, question, explanation, figure, framed = true) {
  const c = choose(r, right, wrong, keyOf)
  return c && { question, answer: c.answer, options: ['', '', '', ''], optionFigures: c.options.map(s => box(s, framed)), optionShapes: c.options, figure, explanation }
}

// A random lopsided design: it never looks the same after being mirrored or turned.
function glyph(r) {
  const spots = r.sample([[26, 26], [50, 22], [74, 26], [24, 50], [76, 50], [26, 74], [50, 78], [74, 74]], 4)
  const s = [L(50, 50, ...spots[0]), L(50, 50, ...spots[1]), C(...spots[2], 6, r.next() < 0.5), P([[spots[3][0], spots[3][1] - 8], [spots[3][0] + 8, spots[3][1] + 7], [spots[3][0] - 8, spots[3][1] + 7]], r.next() < 0.5), L(...spots[0], spots[0][0] + 12, spots[0][1])]
  const variants = [0, 1, 2, 3].flatMap(k => [keyOf(turn(s, k)), keyOf(turn(mirror(s), k))])
  return new Set(variants).size === 8 ? s : null
}
const flip = s => s.map((x, i) => (i === 2 || i === 3 ? { ...x, fill: !x.fill } : x))

function mirrorImage(r) {
  if (r.next() < 0.2) {
    const h = r.int(1, 11), m = r.pick([5, 10, 20, 25, 35, 40, 50]), t = (720 - ((h % 12) * 60 + m)) % 720, f = v => `${Math.floor(((v + 720) % 720) / 60) || 12}:${String(((v % 60) + 60) % 60).padStart(2, '0')}`
    return q(r, `A clock shows ${h}:${String(m).padStart(2, '0')}. What time will it appear to show in a mirror?`, f(t), [f(t + 60), f(t - 60), f(t + 30), f(t + 5)], 'Subtract the time from 11:60.')
  }
  const g = glyph(r); if (!g) return null
  const w = r.next() < 0.4
  return pictures(r, w ? water(g) : mirror(g), [w ? mirror(g) : water(g), turn(g, 2), g, flip(w ? water(g) : mirror(g))], `Choose the ${w ? 'water' : 'mirror'} image of the question figure.`, w ? 'A water image turns the figure upside down.' : 'A mirror image swaps left and right.', box(g))
}
function figureAnalogy(r) {
  const [g, h] = [glyph(r), glyph(r)]; if (!g || !h) return null
  const [name, f] = r.pick([['turned 90° clockwise', s => turn(s, 1)], ['turned 90° anticlockwise', s => turn(s, 3)], ['turned 180°', s => turn(s, 2)], ['mirrored left to right', mirror]])
  return pictures(r, f(h), r.shuffle([h, turn(h, 1), turn(h, 2), turn(h, 3), mirror(h), water(h)]), 'The first figure is related to the second. Which figure is related to the third in the same way?', `The figure is ${name}.`, strip([g, f(g), h, null], [':', '::', ':']))
}
function figureClass(r) {
  const g = glyph(r); if (!g) return null
  const turns = r.sample([0, 1, 2, 3], 3).map(k => turn(g, k))
  return pictures(r, turn(mirror(g), r.int(0, 3)), turns, 'Three figures are alike in some way. Choose the one that is different.', 'The other three are the same figure turned round; this one is its mirror image.')
}
function matching(r) {
  const g = glyph(r); if (!g) return null
  const moved = g.map((s, i) => (i === 4 ? L(...s.pts[0], s.pts[0][0] - 12, s.pts[0][1]) : s))
  return pictures(r, g, [flip(g), moved, mirror(g), turn(g, 1)], 'Choose the answer figure that is exactly the same as the question figure.', 'Compare each small part: line ends, shading and position.', box(g))
}
function figureSeries(r) {
  if (r.next() < 0.5) {
    const g = glyph(r); if (!g) return null
    const step = r.pick([1, 3])
    return pictures(r, turn(g, 3 * step), [turn(g, 0), turn(g, step), turn(g, 2 * step), turn(mirror(g), 3 * step)], 'Which figure comes next in the series?', `The figure turns 90° ${step === 1 ? 'clockwise' : 'anticlockwise'} each time.`, strip([g, turn(g, step), turn(g, 2 * step), null]))
  }
  const poly = n => P([...Array(n)].map((_, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [50 + 34 * Math.cos(a), 50 + 34 * Math.sin(a)] }))
  const dots = n => [...Array(n)].map((_, i) => C(50 - (n - 1) * 5 + i * 10, 52, 3))
  const start = r.int(3, 4), at = i => [poly(start + i), ...dots(i + 1)]
  return pictures(r, at(3), [[poly(start + 3), ...dots(3)], [poly(start + 2), ...dots(4)], [poly(start + 4), ...dots(4)], [poly(start + 3), ...dots(5)]], 'Which figure comes next in the series?', 'Each step adds one side to the shape and one dot inside it.', strip([at(0), at(1), at(2), null]))
}
const OUTER = [() => P([[50, 14], [86, 82], [14, 82]]), () => P([[18, 18], [82, 18], [82, 82], [18, 82]]), () => C(50, 50, 34, false), () => P([[50, 12], [88, 50], [50, 88], [12, 50]])]
const INNER = [() => [C(50, 56, 8, true)], () => [L(38, 56, 62, 56), L(50, 44, 50, 68)], () => [L(41, 47, 59, 65), L(59, 47, 41, 65)], () => [C(50, 56, 9, false)]]
function matrix(r) {
  const [a, b] = r.sample([0, 1, 2, 3], 2), [x, y] = r.sample([0, 1, 2, 3], 2), cell = (o, i) => [OUTER[o](), ...INNER[i]()]
  const cells = [cell(a, x), cell(a, y), cell(b, x)]
  const fig = svg(200, 200, [...cells, null].map((p, i) => `<g transform="translate(${(i % 2) * 100},${Math.floor(i / 2) * 100})">${frame}${p ? p.map(draw).join('') : mark(50, 64, '?')}</g>`).join(''))
  const z = [0, 1, 2, 3].find(i => i !== x && i !== y)
  return pictures(r, cell(b, y), [cell(b, x), cell(a, y), cell(b, z), cell(a, x)], 'Which figure completes the figure matrix?', 'In each row the outer shape stays the same; in each column the inner mark stays the same.', fig)
}

// Unit lines on a 3×3 grid of points (with the diagonals of the four small squares).
const PT = [14, 50, 86]
const GRID = (() => { const out = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { out.push(L(PT[j], PT[i], PT[j + 1], PT[i]), L(PT[i], PT[j], PT[i], PT[j + 1])) } for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) out.push(L(PT[i], PT[j], PT[i + 1], PT[j + 1]), L(PT[i + 1], PT[j], PT[i], PT[j + 1])); return out })()
export const contains = (big, small) => { const have = new Set(big.map(s => keyOf([s]))); return small.every(s => have.has(keyOf([s]))) }
function embedded(r) {
  const part = r.sample(GRID, 5), xs = part.flatMap(s => s.pts.map(p => p[0])), ys = part.flatMap(s => s.pts.map(p => p[1]))
  if (Math.max(...xs) - Math.min(...xs) < 72 || Math.max(...ys) - Math.min(...ys) < 72) return null   // spans the square, so it cannot hide by sliding
  const rest = GRID.filter(s => !contains(part, [s]))
  const right = [...part, ...r.sample(rest, 6)]
  const wrong = [0, 1, 2, 3, 4].map(() => [...r.sample(part, 4), ...r.sample(rest, 7)]).filter(w => !contains(w, part))
  return pictures(r, right, wrong, 'In which answer figure is the question figure hidden (same size and same way up)?', 'Only this figure contains every line of the question figure.', box(part), false)
}

function counting(r) {
  if (r.next() < 0.5) {
    const rows = r.int(2, 3), cols = r.int(2, 4), size = 30
    let total = 0; for (let k = 1; k <= Math.min(rows, cols); k++) total += (rows - k + 1) * (cols - k + 1)
    const lines = []; for (let i = 0; i <= rows; i++) lines.push(L(5, 5 + i * size, 5 + cols * size, 5 + i * size)); for (let j = 0; j <= cols; j++) lines.push(L(5 + j * size, 5, 5 + j * size, 5 + rows * size))
    return q(r, 'How many squares are there in the figure?', total, [rows * cols, ...near(r, total, 1)], `Count squares of every size: ${total}.`, { figure: svg(cols * size + 10, rows * size + 10, lines.map(draw).join('')) })
  }
  const inner = r.int(1, 3), bars = r.int(0, 2), total = ((inner + 2) * (inner + 1) / 2) * (bars + 1)
  const lines = [L(80, 8, 10, 132), L(80, 8, 150, 132), L(10, 132, 150, 132)]
  for (let i = 1; i <= inner; i++) lines.push(L(80, 8, 10 + (140 * i) / (inner + 1), 132))
  for (let k = 1; k <= bars; k++) { const t = k / (bars + 1); lines.push(L(80 - 70 * t, 8 + 124 * t, 80 + 70 * t, 8 + 124 * t)) }
  return q(r, 'How many triangles are there in the figure?', total, [inner + 1, ...near(r, total, 1)], `Each level has ${(inner + 2) * (inner + 1) / 2} triangles and there are ${bars + 1} level(s).`, { figure: svg(160, 140, lines.map(draw).join('')) })
}

// A square cut in two along a zig-zag; the answer is the piece that completes it.
function joining(r) {
  const cut = () => [0, 1, 2, 3, 4].map(i => [r.pick([30, 42, 54, 66]), 8 + i * 21])
  const left = c => [P([[8, 8], ...c, [8, 92]])], rightPiece = c => [P([...c, [92, 92], [92, 8]])]
  const c = cut()
  if (new Set(c.map(p => p[0])).size < 3) return null
  const change = i => c.map((p, j) => (j === i ? [p[0] === 66 ? 42 : p[0] + 12, p[1]] : p))
  return pictures(r, rightPiece(c), [rightPiece(change(1)), rightPiece(change(3)), rightPiece(change(2)), rightPiece([...c].map((p, i) => [c[4 - i][0], p[1]]))], 'Which piece joins with the question piece to make a complete square?', 'The cut edge of the answer piece fits the cut edge of the question piece exactly.', box(left(c), false), false)
}

// Paper folded once or twice, then punched; unfolding reflects every hole across each fold line.
export const unfold = (holes, folds) => folds === 1 ? [...holes, ...mirror(holes)] : [...holes, ...mirror(holes), ...water(holes), ...water(mirror(holes))]
function paperCutting(r) {
  const folds = r.int(1, 2), spots = folds === 1 ? [[16, 20], [34, 24], [18, 50], [36, 56], [20, 78], [34, 82]] : [[15, 15], [35, 18], [18, 34], [36, 36]]
  const holes = r.sample(spots, r.int(1, 2)).map(([x, y]) => C(x, y, 5))
  const sheet = (w, h) => [P([[2, 2], [w, 2], [w, h], [2, h]])]
  const steps = [[...sheet(98, 98), L(50, 2, 50, 98, true)], folds === 2 ? [...sheet(50, 98), L(2, 50, 50, 50, true)] : [...sheet(50, 98), ...holes], ...(folds === 2 ? [[...sheet(50, 50), ...holes]] : [])]
  const shift = holes.flatMap(h => folds === 1 ? [h, ...map([h], (x, y) => [x + 50, y])] : [h, ...map([h], (x, y) => [x + 50, y]), ...map([h], (x, y) => [x, y + 50]), ...map([h], (x, y) => [x + 50, y + 50])])
  const right = unfold(holes, folds)
  return pictures(r, right, [shift, folds === 1 ? [...holes, ...turn(holes, 2)] : [...holes, ...mirror(holes)], mirror(holes).concat(water(holes)), folds === 1 ? [...right, ...water(right)] : [...holes, ...water(holes)], holes], `The paper is folded ${folds === 1 ? 'once (right half onto left)' : 'twice (right half onto left, then bottom half onto top)'} and punched. How will it look when opened?`, 'Opening each fold makes a mirror copy of the holes across the fold line.', strip(steps))
}
// A clear sheet folded right-to-left along the middle: the right half is seen mirrored on top of the left half.
function paperFolding(r) {
  const lines = side => { const x = side ? [58, 72, 90] : [10, 28, 42], y = [14, 38, 62, 86]; return [0, 1].map(() => { const [a, b] = r.sample(x.flatMap(i => y.map(j => [i, j])), 2); return L(...a, ...b) }) }
  const a = lines(0), b = lines(1), edge = [P([[2, 2], [50, 2], [50, 98], [2, 98]])], folded = [...a, ...mirror(b), ...edge]
  const slid = map(b, (x, y) => [x - 50, y])
  return pictures(r, folded, [[...a, ...slid, ...edge], [...a, ...water(mirror(b)), ...edge], [...a, ...edge], [...mirror(b), ...edge], [...water(a), ...mirror(b), ...edge]], 'The transparent sheet is folded along the dotted line (right half onto the left). How will it look?', 'The right half flips over, so its lines appear as a mirror image on the left half.', box([...a, ...b, L(50, 2, 50, 98, true)]), false)
}
function completion(r) {
  const pts = [6, 25, 44].flatMap(x => [6, 25, 44].map(y => [x, y]))
  const quarter = [0, 1, 2].map(() => { const [a, b] = r.sample(pts, 2); return L(...a, ...b) })
  const local = (s, ox, oy) => map(s, (x, y) => [(x - ox) * 2, (y - oy) * 2])   // one quarter of the pattern, enlarged to fill an option box
  const right = local(water(mirror(quarter)), 50, 50)
  const shown = [...quarter, ...mirror(quarter), ...water(quarter), L(50, 1, 50, 99, true), L(1, 50, 99, 50, true)]
  return pictures(r, right, [local(quarter, 0, 0), local(mirror(quarter), 50, 0), local(water(quarter), 0, 50)], 'Which piece fits in the blank quarter to complete the pattern?', 'The pattern is a mirror image across both the middle lines.', svg(100, 100, frame + shown.map(draw).join('') + mark(75, 86, '?', 30)))
}

function dice(r) {
  if (r.next() < 0.4) {
    const n = r.int(3, 6), faces = r.int(0, 3), count = [(n - 2) ** 3, 6 * (n - 2) ** 2, 12 * (n - 2), 8][faces]
    return q(r, `A cube is painted red on all faces and cut into ${n ** 3} equal small cubes. How many small cubes have ${['no face', 'exactly one face', 'exactly two faces', 'exactly three faces'][faces]} painted?`, count, [(n - 2) ** 3, 6 * (n - 2) ** 2, 12 * (n - 2), 8, ...near(r, count)], `With ${n} cubes along each edge, the count is ${count}.`)
  }
  const f = r.sample([1, 2, 3, 4, 5, 6], 6)   // cross-shaped net: a column of four faces, with one face on each side of the second
  const at = [[1, 0], [1, 1], [1, 2], [1, 3], [0, 1], [2, 1]], opp = { 0: 2, 2: 0, 1: 3, 3: 1, 4: 5, 5: 4 }, ask = r.int(0, 5)
  const net = svg(102, 134, at.map(([cx, cy], i) => `<rect x="${3 + cx * 32}" y="${3 + cy * 32}" width="32" height="32" fill="none" stroke="#111" stroke-width="1.8"/>${mark(19 + cx * 32, 26 + cy * 32, f[i], 18)}`).join(''))
  return q(r, `The net is folded into a cube. Which number is on the face opposite ${f[ask]}?`, f[opp[ask]], r.shuffle(f.filter((_, i) => i !== ask && i !== opp[ask])), 'In the column of four, faces two apart are opposite; the two side faces are opposite each other.', { figure: net })
}

function missing(r) {
  if (r.next() < 0.5) {
    const set = () => [r.int(2, 15), r.int(2, 15), r.int(2, 15)], a = set(), b = set(), sum = x => x[0] + x[1] + x[2]
    const tri = (x, c, dx) => `<g transform="translate(${dx},0)"><polygon points="70,18 18,105 122,105" fill="none" stroke="#111" stroke-width="2"/>${mark(70, 14, x[0], 15)}${mark(10, 120, x[1], 15)}${mark(130, 120, x[2], 15)}${mark(70, 82, c, 18)}</g>`
    return q(r, 'Find the missing number.', sum(b), near(r, sum(b), 1), `The middle number is the sum of the three corners: ${b.join(' + ')} = ${sum(b)}.`, { figure: svg(300, 128, tri(a, sum(a), 0) + tri(b, '?', 156)) })
  }
  const cols = [0, 1, 2].map(() => { const x = r.int(2, 9), y = r.int(2, 9); return [x, y, x * y] }), right = cols[2][2]
  const cells = cols.flatMap((c, i) => c.map((v, j) => `<rect x="${3 + i * 44}" y="${3 + j * 34}" width="44" height="34" fill="none" stroke="#111" stroke-width="1.6"/>${mark(25 + i * 44, 27 + j * 34, i === 2 && j === 2 ? '?' : v, 17)}`)).join('')
  return q(r, 'Find the missing number in the table.', right, [cols[2][0] + cols[2][1], ...near(r, right, 1)], `Bottom = top × middle: ${cols[2][0]} × ${cols[2][1]} = ${right}.`, { figure: svg(138, 108, cells) })
}

export const FIGURAL = { missing, dice, embedded, figureAnalogy, figureClass, counting, matching, matrix, figureSeries, joining, mirrorImage, paperCutting, paperFolding, completion }
