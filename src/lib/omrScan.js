// omrScan.js — read a scanned (or photographed) OMR sheet. Pure functions on pixel arrays, so they can be tested without a browser.
//
//   1. find the black timing marks down both edges of the sheet (omrSheet.js prints 46 on each side)
//   2. fit an affine map from sheet millimetres to image pixels (this undoes tilt, scale, shift and stretch)
//   3. sample the inside of every bubble, using the layout measured from the sheet itself (omrLayout.js)
//   4. a bubble is marked when it is clearly darker than the blank paper → roll number, name, test, section and the answers
//
// Colour scans: the sheet is printed in pink, and pink is almost white in the RED channel while a blue / black pen is dark there, so the
// printed circles and letters disappear and only the candidate's marks remain. Black-and-white scans use the grey level instead.

export const MARK = { w: 3.2, h: 3.1, pitch: 6.2, y0: 6, count: 46, xl: 4.8, xr: 205.2, page: [210, 297] }
export const markY = i => MARK.y0 + MARK.h / 2 + MARK.pitch * i          // centre of timing mark i (mm from the top of the sheet)

const median = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] }

// ── pixels ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function grayOf(rgba, w, h) {
  const g = new Uint8Array(w * h)
  for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = (rgba[p] * 299 + rgba[p + 1] * 587 + rgba[p + 2] * 114) / 1000
  return g
}
export function redOf(rgba, w, h) { const r = new Uint8Array(w * h); for (let i = 0, p = 0; i < r.length; i++, p += 4) r[i] = rgba[p]; return r }
// 'r' when the scan has the pink print (colour scan), else 'gray'
export function chooseChannel(rgba, w, h) {
  let pink = 0, n = 0
  for (let i = 0; i < w * h; i += 7) { const p = i * 4; n++; if (rgba[p] - rgba[p + 1] > 90 && rgba[p] > 150) pink++ }
  return pink / Math.max(1, n) > 0.0015 ? 'r' : 'gray'
}

// ── 1. timing marks ──────────────────────────────────────────────────────────────────────────────────────────────────────
// Dark, roughly square blobs in the left and right strips of the image. → { left: [{x,y}], right: [{x,y}] } top to bottom.
export function findMarks(gray, w, h, dark = 120) {
  const s0 = w / MARK.page[0]                                         // pixels per mm if the whole page fills the image
  const minS = 0.5 * MARK.h * s0, maxS = 1.8 * MARK.w * s0
  const side = (x0, x1) => {
    const seen = new Uint8Array((x1 - x0) * h), out = [], stack = new Int32Array((x1 - x0) * h)
    for (let y = 0; y < h; y++) for (let x = x0; x < x1; x++) {
      const k = y * (x1 - x0) + (x - x0)
      if (seen[k] || gray[y * w + x] >= dark) continue
      let sp = 0, minX = x, maxX = x, minY = y, maxY = y, area = 0
      stack[sp++] = k; seen[k] = 1
      while (sp) {
        const c = stack[--sp], cy = (c / (x1 - x0)) | 0, cx = c % (x1 - x0) + x0; area++
        if (cx < minX) minX = cx; if (cx > maxX) maxX = cx; if (cy < minY) minY = cy; if (cy > maxY) maxY = cy
        const nb = [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]
        for (const [nx, ny] of nb) {
          if (nx < x0 || nx >= x1 || ny < 0 || ny >= h) continue
          const nk = ny * (x1 - x0) + (nx - x0)
          if (!seen[nk] && gray[ny * w + nx] < dark) { seen[nk] = 1; stack[sp++] = nk }
        }
      }
      const bw = maxX - minX + 1, bh = maxY - minY + 1
      if (bw >= minS && bw <= maxS && bh >= minS && bh <= maxS && bw / bh > 0.6 && bw / bh < 1.7 && area / (bw * bh) > 0.7) out.push({ x: (minX + maxX) / 2, y: (minY + maxY) / 2 })
    }
    return lineUp(out, w)
  }
  const band = Math.round(w * 0.14)
  return { left: side(0, band), right: side(w - band, w) }
}


// The marks of one edge lie on a (possibly tilted) straight line: keep the blobs near the best line x = a + b·y, top to bottom.
function lineUp(blobs, w) {
  if (blobs.length < 3) return blobs.sort((p, q) => p.y - q.y)
  let best = { n: 0, slope: 0, x0: 0 }
  const bin = 0.006 * w
  for (let slope = -0.12; slope <= 0.1201; slope += 0.002) {
    const hist = new Map()
    for (const p of blobs) { const k = Math.round((p.x - slope * p.y) / bin); hist.set(k, (hist.get(k) || 0) + 1) }
    for (const [k, c] of hist) { const n = c + (hist.get(k - 1) || 0) + (hist.get(k + 1) || 0); if (n > best.n) best = { n, slope, x0: k * bin } }
  }
  let near = blobs.filter(p => Math.abs(p.x - best.slope * p.y - best.x0) < 1.6 * bin)
  if (near.length >= 3) {                                              // refit the line on those, then keep what is close to it
    const n = near.length, my = near.reduce((a, p) => a + p.y, 0) / n, mx = near.reduce((a, p) => a + p.x, 0) / n
    let sxy = 0, syy = 0; for (const p of near) { sxy += (p.y - my) * (p.x - mx); syy += (p.y - my) ** 2 }
    const b = syy ? sxy / syy : 0, a = mx - b * my
    near = blobs.filter(p => Math.abs(p.x - (a + b * p.y)) < 1.2 * bin)
  }
  return near.sort((p, q) => p.y - q.y)
}

// ── 2. affine fit: sheet mm → image px ───────────────────────────────────────────────────────────────────────────────────
function solve3(M, v) {                                               // 3×3 linear system (Cramer)
  const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  const D = det(M); if (Math.abs(D) < 1e-9) return null
  return [0, 1, 2].map(c => det(M.map((r, i) => r.map((x, j) => (j === c ? v[i] : x)))) / D)
}
export function fitAffine(pairs) {                                    // pairs: [{ mm: [x, y], px: [u, v] }] → { a, b, c, d, e, f }: u = a·x + b·y + c, v = d·x + e·y + f
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bu = [0, 0, 0], bv = [0, 0, 0]
  for (const { mm: [x, y], px: [u, v] } of pairs) {
    const r = [x, y, 1]
    for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[i][j] += r[i] * r[j]; bu[i] += r[i] * u; bv[i] += r[i] * v }
  }
  const U = solve3(M, bu), V = solve3(M, bv); if (!U || !V) return null
  return { a: U[0], b: U[1], c: U[2], d: V[0], e: V[1], f: V[2] }
}
export function apply(T, x, y) {
  const u = T.a * x + T.b * y + T.c, v = T.d * x + T.e * y + T.f
  if (!T.bend) return [u, v]
  const l = offsetAt(T.bend.left, y), r = offsetAt(T.bend.right, y), k = (x - MARK.xl) / (MARK.xr - MARK.xl)
  return [u + l[0] + k * (r[0] - l[0]), v + l[1] + k * (r[1] - l[1])]
}
// A sheet-fed scanner does not pull the paper at an even speed, so one band of the page can sit a few millimetres off the straight-line map.
// The edge marks show by how much: each edge keeps [mm down the sheet, pixels across, pixels down] for its marks, and points between are blended.
function offsetAt(list, y) {
  if (!list.length) return [0, 0]
  let i = 0; while (i < list.length && list[i][0] < y) i++
  const p = list[Math.max(0, i - 1)], q = list[Math.min(i, list.length - 1)], k = q[0] === p[0] ? 0 : (y - p[0]) / (q[0] - p[0])
  return [p[1] + k * (q[1] - p[1]), p[2] + k * (q[2] - p[2])]
}
function bendOf(T, pairs) {
  const edge = x => {
    const raw = pairs.filter(p => p.mm[0] === x).map(({ mm, px }) => { const [u, v] = apply(T, mm[0], mm[1]); return [mm[1], px[0] - u, px[1] - v] }).sort((a, b) => a[0] - b[0])
    // the middle of three neighbours, so one smudged mark cannot drag its band away
    return raw.map((p, i) => (i && i < raw.length - 1 ? [p[0], median([raw[i - 1][1], p[1], raw[i + 1][1]]), median([raw[i - 1][2], p[2], raw[i + 1][2]])] : p))
  }
  return { left: edge(MARK.xl), right: edge(MARK.xr) }
}
export const scaleOf = T => Math.sqrt(Math.abs(T.a * T.e - T.b * T.d))      // pixels per mm
function residual(T, pairs) { let s = 0; for (const { mm, px } of pairs) { const [u, v] = apply(T, mm[0], mm[1]); s += Math.hypot(u - px[0], v - px[1]) } return s / Math.max(1, pairs.length) }

// Which mark is which. `flip` = the sheet was scanned upside down (left ↔ right, top ↔ bottom).
function pairMarks(marks, flip, spacingPx, offL = 0, offR = 0) {   // offL / offR: shift every mark of that image edge by whole rows (used to repair a mis-numbered edge)
  const pairs = []
  const side = (list, xmm, rev, off) => {
    const n = list.length; if (!n) return
    // a mark lost in the middle (smudge, fold, shadow) must not shift every mark after it: number each mark by its distance from the run's anchor end
    const anchor = rev ? list[n - 1].y : list[0].y
    const steps = list.map(p => Math.round(Math.abs(p.y - anchor) / spacingPx))
    const span = Math.max(...steps) + 1
    let first = 0
    if (n !== MARK.count || span !== n) {                                // some marks missing / cropped: place the run by its first mark's distance from the top (or bottom)
      const s = spacingPx / MARK.pitch
      if (!rev) first = Math.max(0, Math.min(MARK.count - span, Math.round((list[0].y / s - (MARK.y0 + MARK.h / 2)) / MARK.pitch)))
      else first = Math.max(0, Math.min(MARK.count - span, Math.round(((marks.h - list[n - 1].y) / s - (MARK.y0 + MARK.h / 2)) / MARK.pitch)))
    }
    list.forEach((p, j) => { const idx = first + steps[j] + off; if (idx >= 0 && idx < MARK.count) pairs.push({ mm: [xmm, markY(idx)], px: [p.x, p.y] }) })
  }
  if (!flip) { side(marks.left, MARK.xl, false, offL); side(marks.right, MARK.xr, false, offR) }
  else { side(marks.left, MARK.xr, true, offL); side(marks.right, MARK.xl, true, offR) }       // upside down: the image's left column is the sheet's right column
  return pairs
}

// → { T, flipped, scale, error, marks: n } or { error: '…' }
export function alignSheet(gray, w, h, layout, dark) {
  // a dim or washed-out scan needs a different cut-off to see the black marks: try the usual one first, then others, keeping the one that finds most
  let m = null
  for (const d of dark ? [dark] : [120, 90, 150, 70, 180]) {
    const c = findMarks(gray, w, h, d); c.h = h
    if (!m || Math.min(c.left.length, c.right.length) > Math.min(m.left.length, m.right.length)) { m = c; dark = d }
    if (c.left.length >= 40 && c.right.length >= 40) break
  }
  if (m.left.length < 12 || m.right.length < 12) return { error: `Could not find the black edge marks (${m.left.length} left, ${m.right.length} right). Scan the whole page, straight, at 150–300 dpi.` }
  const gaps = []; for (const l of [m.left, m.right]) for (let i = 1; i < l.length; i++) gaps.push(l[i].y - l[i - 1].y)
  const spacing = median(gaps)
  // Which mark is which can go wrong by a row or two on ONE edge when marks are missing there (smudge, fold, crop). The affine fit cannot tell — it
  // just tilts the sheet — but every answer on the far side is then read one row off. So also try shifting each edge by up to ±2 rows and keep the
  // numbering where the printed rings fall under the bubble positions; a shift is only taken when it clearly beats the plain numbering.
  const SH = [0, -1, 1, -2, 2], cand = []
  for (const flip of [false, true]) {
    let unshifted = 0                                                 // how many marks the plain numbering places on the sheet (SH tries it first)
    for (const oL of SH) for (const oR of SH) {
      const pairs = pairMarks(m, flip, spacing, oL, oR), T = fitAffine(pairs)
      if (!oL && !oR) unshifted = pairs.length
      else if (pairs.length < unshifted) continue                     // a shift that pushes a mark we can see off the sheet cannot be right
      if (!T) continue
      const err = residual(T, pairs); T.bend = bendOf(T, pairs)
      cand.push({ flip, T, err, shift: Math.abs(oL) + Math.abs(oR), ring: ringScore(gray, w, h, T, layout) })
    }
  }
  if (!cand.length) return { error: 'The edge marks could not be matched.' }
  const byRing = (a, b) => (b.ring - a.ring) || (a.shift - b.shift) || (a.err - b.err)
  const plain = cand.filter(t => !t.shift).sort(byRing)[0]                      // the original numbering (best way up)
  const top = [...cand].sort(byRing)[0]
  const tries = [top.shift && top.ring > plain.ring + Math.max(5, 0.25 * Math.abs(plain.ring)) ? top : plain]
  const best = tries[0], s = scaleOf(best.T)
  if (best.err > 0.8 * s) return { error: 'The edge marks do not line up (the page may be folded, cropped or curved). Scan it flat.' }
  return { T: best.T, flipped: best.flip, scale: s, error: null, fitError: best.err / s, marks: m.left.length + m.right.length }
}

// ── 3. sampling ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// How much darker the ring of an answer bubble is than the paper just outside it, averaged over many bubbles (printed pink counts as dark here).
export function ringScore(gray, w, h, T, layout) {
  const list = (layout.bubbles || []).filter(b => b.k === 'a'), s = scaleOf(T); if (!list.length || !s) return 0
  let sum = 0, n = 0
  for (let i = 0; i < list.length; i += 4) {
    const b = list[i]; let ring = 0, out = 0, rn = 0
    for (let k = 0; k < 8; k++) {
      const t = (k / 8) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t)
      const [u1, v1] = apply(T, b.x + 1.4 * c, b.y + 1.4 * sn), [u2, v2] = apply(T, b.x + 2.3 * c, b.y + 2.3 * sn)
      const x1 = Math.round(u1), y1 = Math.round(v1), x2 = Math.round(u2), y2 = Math.round(v2)
      if (x1 < 0 || y1 < 0 || x1 >= w || y1 >= h || x2 < 0 || y2 < 0 || x2 >= w || y2 >= h) continue
      ring += gray[y1 * w + x1]; out += gray[y2 * w + x2]; rn++
    }
    if (rn) { sum += out / rn - ring / rn; n++ }
  }
  return n ? sum / n : 0
}

// mean of the channel inside a disc (radius in mm) around a bubble
export function discMean(chan, w, h, T, x, y, rmm = 0.9) {
  const [cu, cv] = apply(T, x, y), r = Math.max(2, rmm * scaleOf(T)), r2 = r * r
  let sum = 0, n = 0
  for (let yy = Math.floor(cv - r); yy <= Math.ceil(cv + r); yy++) for (let xx = Math.floor(cu - r); xx <= Math.ceil(cu + r); xx++) {
    if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
    const dx = xx - cu, dy = yy - cv; if (dx * dx + dy * dy > r2) continue
    sum += chan[yy * w + xx]; n++
  }
  return n ? sum / n : 255
}

// A crease, a curl or a small stretch can leave one part of the page a millimetre or two off the straight-line map. Each box of answers (5 rows)
// is therefore nudged to where its own printed rings are: try small shifts and keep the one that puts the rings under the bubbles. A shift is
// only taken when it clearly beats staying put. Shifts stay under half a row so a box can never slide onto its neighbour's row.
function boxesOf(bubbles) {
  const rows = new Map()                                              // question → its bubbles
  for (const b of bubbles) if (b.k === 'a') { const a = rows.get(b.q) || []; a.push(b); rows.set(b.q, a) }
  const qs = [...rows.entries()].sort((p, q) => p[0] - q[0]).map(([q, l]) => ({ q, l, x: Math.min(...l.map(b => b.x)), y: l[0].y }))
  const boxes = []; let cur = null
  for (const r of qs) {
    if (cur && Math.abs(r.x - cur.x) < 1 && r.y - cur.lastY > 0 && r.y - cur.lastY < 5) { cur.bubbles.push(...r.l); cur.lastY = r.y }
    else { cur = { x: r.x, lastY: r.y, bubbles: [...r.l] }; boxes.push(cur) }
  }
  return boxes
}
function boxRingScore(gray, w, h, T, bubbles, dx, dy) {
  let sum = 0, n = 0
  for (const b of bubbles) {
    let ring = 0, out = 0, rn = 0
    for (let k = 0; k < 8; k++) {
      const t = (k / 8) * Math.PI * 2, c = Math.cos(t), sn = Math.sin(t)
      const [u1, v1] = apply(T, b.x + dx + 1.4 * c, b.y + dy + 1.4 * sn), [u2, v2] = apply(T, b.x + dx + 2.3 * c, b.y + dy + 2.3 * sn)
      const x1 = Math.round(u1), y1 = Math.round(v1), x2 = Math.round(u2), y2 = Math.round(v2)
      if (x1 < 0 || y1 < 0 || x1 >= w || y1 >= h || x2 < 0 || y2 < 0 || x2 >= w || y2 >= h) continue
      ring += gray[y1 * w + x1]; out += gray[y2 * w + x2]; rn++
    }
    if (rn) { sum += out / rn - ring / rn; n++ }
  }
  return n ? sum / n : 0
}
export function refineBoxes(gray, w, h, T, layout, reach = 1.6, step = 0.4) {
  const shifts = new Map()                                            // bubble → [dx, dy] in mm
  for (const box of boxesOf(layout.bubbles || [])) {
    const base = boxRingScore(gray, w, h, T, box.bubbles, 0, 0); let best = { s: base, dx: 0, dy: 0 }
    for (let dy = -reach; dy <= reach + 1e-9; dy += step) for (let dx = -reach; dx <= reach + 1e-9; dx += step) {
      const sc = boxRingScore(gray, w, h, T, box.bubbles, dx, dy); if (sc > best.s) best = { s: sc, dx, dy }
    }
    if ((best.dx || best.dy) && best.s > base + Math.max(8, 0.25 * Math.abs(base))) for (const b of box.bubbles) shifts.set(b, [best.dx, best.dy])
  }
  return shifts
}

// ── 4. reading ───────────────────────────────────────────────────────────────────────────────────────────────────────────
// layout: { bubbles: [{ k, v, q?, c?, x, y }] } in sheet mm (see omrLayout.js). → everything the sheet says.
export function readSheet(chan, w, h, T, layout, { mark = 0.7, gray } = {}) {
  const shifts = gray ? refineBoxes(gray, w, h, T, layout) : new Map()
  const means = layout.bubbles.map(b => { const [dx, dy] = shifts.get(b) || [0, 0]; return { ...b, m: discMean(chan, w, h, T, b.x + dx, b.y + dy) } })
  const paper = median(means.map(b => b.m)) || 255                         // most bubbles are empty: their median is the paper level
  const dark = b => b.m < paper * mark
  const group = (k, by) => { const g = new Map(); means.filter(b => b.k === k).forEach(b => { const id = by(b), a = g.get(id) || []; a.push(b); g.set(id, a) }); return g }
  // one choice out of a group: '' = none marked, '*' = more than one, else its value
  const pick = list => { const on = list.filter(dark); if (!on.length) return { v: '', m: Math.min(...list.map(b => b.m)) }; return on.length > 1 ? { v: '*', m: Math.min(...on.map(b => b.m)) } : { v: on[0].v, m: on[0].m } }
  const faint = []
  const answers = []
  for (const [q, list] of [...group('a', b => b.q)].sort((a, b) => a[0] - b[0])) {
    const p = pick(list); answers[q - 1] = p.v
    const best = list.reduce((a, b) => (b.m < a.m ? b : a))
    if (p.v === '' && best.m < paper * 0.82) faint.push(Number(q))           // a light mark: not counted, but worth a look
    if (p.v && p.v !== '*' && p.m > paper * 0.5) faint.push(Number(q))
  }
  const cols = k => [...group(k, b => b.c)].sort((a, b) => a[0] - b[0]).map(([, l]) => pick(l).v)
  const rollCells = cols('r'), nameCells = cols('n')
  const test = pick(means.filter(b => b.k === 't')).v, section = pick(means.filter(b => b.k === 's')).v
  const name = nameCells.map(c => (c === '' ? ' ' : c === '*' ? '?' : c)).join('').replace(/\s+/g, ' ').trim()
  return {
    roll: rollCells.map(c => (c === '' ? '?' : c === '*' ? '?' : c)).join(''), rollCells,
    name, test: test === '*' ? '' : test, section: section === '*' ? '' : section,
    answers: Array.from({ length: answers.length }, (_, i) => answers[i] ?? ''), faint: [...new Set(faint)].sort((a, b) => a - b), paper: Math.round(paper),
  }
}

// One call for one page of pixels (RGBA). → { ok, error?, flipped, ...readSheet }
export function scanPage(rgba, w, h, layout, opts = {}) {
  const gray = grayOf(rgba, w, h)
  const al = alignSheet(gray, w, h, layout, opts.dark)
  if (al.error) return { ok: false, error: al.error }
  const ch = chooseChannel(rgba, w, h)
  const chan = ch === 'r' ? redOf(rgba, w, h) : gray
  const r = readSheet(chan, w, h, al.T, layout, { ...opts, gray })
  return { ok: true, channel: ch, flipped: al.flipped, scale: al.scale, fitError: al.fitError, T: al.T, ...r }
}
