// vennPage.js — a page of Venn diagram questions (question text, then a ruled box of four diagrams marked (a)–(d), in a 2 × 2 grid
// or one row of four) → one entry per question: the question's text block and the four option boxes, as rectangles in page pixels.
// Works on a grey-scale page (lum, w, h) and is pure, so it is tested in node; the canvas work lives in StripSplit.jsx.
// Pages in two text columns are read left column first; a question whose text ends one column and whose box starts the next is joined.

const DARK = 160

// Long dark runs: horizontal (rows) and vertical (columns). A ruled box is made of these; letters and circles are not.
function lineMasks(lum, w, h) {
  const minH = Math.max(40, Math.round(w * 0.06)), minV = Math.max(30, Math.round(h * 0.025))
  const hm = new Uint8Array(w * h), vm = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    let s = -1
    for (let x = 0; x <= w; x++) {
      const d = x < w && lum[y * w + x] < DARK
      if (d && s < 0) s = x
      if (!d && s >= 0) { if (x - s >= minH) for (let i = s; i < x; i++) hm[y * w + i] = 1; s = -1 }
    }
  }
  for (let x = 0; x < w; x++) {
    let s = -1
    for (let y = 0; y <= h; y++) {
      const d = y < h && lum[y * w + x] < DARK
      if (d && s < 0) s = y
      if (!d && s >= 0) { if (y - s >= minV) for (let i = s; i < y; i++) vm[i * w + x] = 1; s = -1 }
    }
  }
  return { hm, vm }
}

// Connected groups of ruled lines → boxes that have both horizontal and vertical rules.
function ruledBoxes(hm, vm, w, h) {
  const seen = new Uint8Array(w * h), out = [], stack = []
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || !(hm[i] || vm[i])) continue
    let x0 = w, x1 = 0, y0 = h, y1 = 0, nh = 0, nv = 0
    stack.push(i); seen[i] = 1
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      if (hm[p]) nh++; if (vm[p]) nv++
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const q = ny * w + nx; if (!seen[q] && (hm[q] || vm[q])) { seen[q] = 1; stack.push(q) }
      }
    }
    if (x1 - x0 >= w * 0.15 && y1 - y0 >= h * 0.025 && nh > 0 && nv > 0) out.push({ x0, x1: x1 + 1, y0, y1: y1 + 1 })
  }
  return out
}

// Rule positions inside a box: rows (or columns) mostly covered by a rule, grouped into bands → their middles.
function splits(mask, w, box, horiz) {
  const a0 = horiz ? box.y0 : box.x0, a1 = horiz ? box.y1 : box.x1, b0 = horiz ? box.x0 : box.y0, b1 = horiz ? box.x1 : box.y1
  const need = (b1 - b0) * (horiz ? 0.4 : 0.5), hits = []
  for (let a = a0; a < a1; a++) {
    let n = 0
    for (let b = b0; b < b1; b++) n += horiz ? mask[a * w + b] : mask[b * w + a]
    if (n >= need) hits.push(a)
  }
  const bands = []
  for (const a of hits) { const l = bands[bands.length - 1]; if (l && a - l[1] <= 3) l[1] = a; else bands.push([a, a]) }
  return bands.map(([s, e]) => ({ s, e, m: Math.round((s + e) / 2) }))
}

// Ink box of a region (trimmed of white), or null when blank.
export function inkBox(lum, w, r, pad = 4) {
  let x0 = r.x1, x1 = r.x0, y0 = r.y1, y1 = r.y0, n = 0
  for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) if (lum[y * w + x] < DARK) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (n < 12) return null
  return { x0: Math.max(r.x0, x0 - pad), x1: Math.min(r.x1, x1 + 1 + pad), y0: Math.max(r.y0, y0 - pad), y1: Math.min(r.y1, y1 + 1 + pad) }
}

// The four option cells of a ruled box, in reading order, or null when the box is not a 4-diagram grid.
function cellsOf(box, hm, vm, w) {
  const hs = splits(hm, w, box, true), vs = splits(vm, w, box, false)
  const ys = [box.y0, ...hs.filter(b => b.m - box.y0 > 8 && box.y1 - b.m > 8).map(b => b.m), box.y1]
  const xs = [box.x0, ...vs.filter(b => b.m - box.x0 > 8 && box.x1 - b.m > 8).map(b => b.m), box.x1]
  const rows = [], cols = []
  for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] > 12) rows.push([ys[i - 1], ys[i]])
  for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > 12) cols.push([xs[i - 1], xs[i]])
  const t = 5   // keep clear of the rules
  const cell = (c, r) => ({ x0: c[0] + t, x1: c[1] - t, y0: r[0] + t, y1: r[1] - t })
  if (cols.length === 2 && rows.length === 2) return [cell(cols[0], rows[0]), cell(cols[1], rows[0]), cell(cols[0], rows[1]), cell(cols[1], rows[1])]
  if (cols.length === 4) return cols.map(c => cell(c, [box.y0, box.y1]))   // one row of four (a label row under it stays with each)
  if (rows.length === 4 && cols.length === 1) return rows.map(r => cell(cols[0], r))
  return null
}

// Two text columns? A blank vertical gutter near the middle of the page.
function gutter(lum, w, h) {
  const ink = new Array(w).fill(0)
  for (let y = Math.round(h * 0.05); y < Math.round(h * 0.95); y++) for (let x = 0; x < w; x++) if (lum[y * w + x] < DARK) ink[x]++
  let best = null, s = -1
  for (let x = Math.round(w * 0.35); x <= Math.round(w * 0.65); x++) {
    const blank = x < Math.round(w * 0.65) && ink[x] <= 2
    if (blank && s < 0) s = x
    if (!blank && s >= 0) { if (x - s >= w * 0.012 && (!best || x - s > best[1] - best[0])) best = [s, x]; s = -1 }
  }
  return best ? Math.round((best[0] + best[1]) / 2) : null
}

// Only the last paragraph above a box is its question: a page title or a heading above it, after a wide blank gap, is left out.
function lastBlock(lum, w, h, r) {
  if (!r) return r
  const gap = Math.max(18, Math.round(h * 0.016)); let blank = 0, cut = r.y0
  for (let y = r.y0; y < r.y1; y++) {
    let ink = false
    for (let x = r.x0; x < r.x1 && !ink; x++) ink = lum[y * w + x] < DARK
    if (ink) { if (blank >= gap) cut = y; blank = 0 } else blank++
  }
  if (cut <= r.y0) return r
  if (numberedEntries(lum, w, { ...r, y1: cut }).filter(e => e.num).length >= 2) return r   // a list of numbered questions above is kept
  return inkBox(lum, w, { ...r, y0: cut }) || r
}

// The numbered entries of a text block: a line whose number sits at the left margin, followed by a wide gap ("11.    Cabinet …"),
// starts an entry; lines under it without a number belong to it. Used for "Directions (Qs. 11–20)" sets, where a list of
// questions shares the box printed above them.
export function numberedEntries(lum, w, r) {
  if (!r) return []
  const lines = []; let s = -1
  for (let y = r.y0; y <= r.y1; y++) {
    let ink = false
    if (y < r.y1) for (let x = r.x0; x < r.x1 && !ink; x++) ink = lum[y * w + x] < DARK
    if (ink && s < 0) s = y
    if (!ink && s >= 0) { if (y - s >= 4) lines.push([s, y]); s = -1 }
  }
  const cw = r.x1 - r.x0, gapMin = Math.max(24, Math.round(w * 0.022)), zone = Math.round(cw * 0.16)
  const colInk = (y0, y1, x) => { for (let y = y0; y < y1; y++) if (lum[y * w + x] < DARK) return true; return false }
  const numbered = ([y0, y1]) => {
    let first = -1
    for (let x = r.x0; x < r.x0 + zone; x++) if (colInk(y0, y1, x)) { first = x; break }
    if (first < 0 || first > r.x0 + Math.max(8, cw * 0.02)) return false   // starts indented: a continuation line
    let gap = 0, seenInk = false
    for (let x = first; x < Math.min(r.x1, r.x0 + zone + gapMin); x++) {
      if (colInk(y0, y1, x)) { if (seenInk && gap >= gapMin) return true; seenInk = true; gap = 0 } else gap++
    }
    return false
  }
  const out = []
  for (const ln of lines) {
    if (numbered(ln) || !out.length) out.push({ x0: r.x0, x1: r.x1, y0: Math.max(r.y0, ln[0] - 3), y1: Math.min(r.y1, ln[1] + 3), num: numbered(ln) })
    else out[out.length - 1].y1 = Math.min(r.y1, ln[1] + 3)
  }
  return out
}

// pending: a question's text left at the end of the previous page or column (passed back in for the next page).
export function planVennPage(lum, w, h, pending = null) {
  const { hm, vm } = lineMasks(lum, w, h)
  // A box drawn as two pieces (a gap between its rows, or a box broken across a column) is joined back into one.
  const raw = ruledBoxes(hm, vm, w, h).sort((a, b) => a.y0 - b.y0), joined = []
  for (const b of raw) {
    const near = joined.find(a => Math.abs(a.x0 - b.x0) < w * 0.03 && Math.abs(a.x1 - b.x1) < w * 0.03 && b.y0 - a.y1 < 25 && b.y0 >= a.y0)
    if (near) { near.y1 = Math.max(near.y1, b.y1); near.x0 = Math.min(near.x0, b.x0); near.x1 = Math.max(near.x1, b.x1) } else joined.push({ ...b })
  }
  const boxes = joined.map(b => ({ ...b, cells: cellsOf(b, hm, vm, w) })).filter(b => b.cells)
  const g = gutter(lum, w, h)
  const columns = g ? [[0, g], [g, w]] : [[0, w]]
  const items = []
  let carry = pending
  for (const [cx0, cx1] of columns) {
    const mine = boxes.filter(b => (b.x0 + b.x1) / 2 >= cx0 && (b.x0 + b.x1) / 2 < cx1).sort((a, b) => a.y0 - b.y0)
    let top = 0
    for (const b of mine) {
      const text = lastBlock(lum, w, h, inkBox(lum, w, { x0: cx0, x1: cx1, y0: top, y1: Math.max(top, b.y0 - 2) }))
      items.push({ question: text || carry || null, cells: b.cells })
      carry = null; top = b.y1 + 2
    }
    let tail = inkBox(lum, w, { x0: cx0, x1: cx1, y0: top, y1: h })
    if (tail) { const first = numberedEntries(lum, w, tail).find(e => e.num); if (first && first.y0 > tail.y0) tail = inkBox(lum, w, { ...tail, y0: first.y0 }) }   // answer lines like "(a) 1 (b) 2" of the box above are not the next question
    if (tail && tail.y1 - tail.y0 < h * 0.4) carry = tail   // a question started at the bottom; its box is in the next column
    else if (!mine.length && tail) carry = null
  }
  // A "Directions (Qs. 11–20)" set: the text above a box holds several numbered questions. All but the last share the box before
  // (whose own text is the directions, kept with each of them); the last is the question of its own box.
  const out = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i], q = it.question
    const ents = q && !q.carried ? numberedEntries(lum, w, q).filter(e => e.num) : []
    const short = ents.slice(0, -1).every(e => e.y1 - e.y0 < h * 0.045)   // one-line entries ("11. Cabinet, Home Minister, Minister.")
    if (ents.length >= 2 && short && out.length) {
      const prev = out.pop(), dir = prev.question
      ents.slice(0, -1).forEach(e => out.push({ question: e, directions: dir, cells: prev.cells }))
      out.push({ question: { ...q, y0: ents[ents.length - 1].y0 }, cells: it.cells })
    } else out.push(it)
  }
  // Each option is trimmed to its drawing.
  return { items: out.map(it => ({ question: it.question, ...(it.directions ? { directions: it.directions } : {}), options: it.cells.map(c => inkBox(lum, w, c, 6) || c) })), pending: carry }
}
