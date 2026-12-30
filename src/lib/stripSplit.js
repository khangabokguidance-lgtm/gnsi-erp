// Splits a "strip" figure picture — the question figure on the left, a thin vertical divider, then four
// option figures with their "(A) (B) (C) (D)" captions underneath — into a question picture plus four
// option pictures. All functions here are pure (they work on ink counts), so they are easy to test; the
// canvas work lives in StripSplit.jsx.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// colInk[x] / rowInk[y] = how many dark pixels sit in that column / row.
export function inkCounts(lum, w, h, dark = 150) {
  const colInk = new Array(w).fill(0), rowInk = new Array(h).fill(0)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (lum[y * w + x] < dark) { colInk[x]++; rowInk[y]++ }
    }
  }
  return { colInk, rowInk }
}

// The divider is a long thin vertical line. Returns its x, or null when there is none.
export function findDivider(colInk, h, { from = 0.1, to = 0.65, minRatio = 0.55 } = {}) {
  const w = colInk.length
  let best = -1, bestV = 0
  for (let x = Math.floor(w * from); x < Math.floor(w * to); x++) {
    const v = colInk[x] / h
    if (v > bestV) { bestV = v; best = x }
  }
  if (bestV < minRatio) return null
  // a line is a few pixels wide — report its middle
  let lo = best, hi = best
  while (lo > 0 && colInk[lo - 1] / h >= bestV * 0.6) lo--
  while (hi < w - 1 && colInk[hi + 1] / h >= bestV * 0.6) hi++
  return Math.round((lo + hi) / 2)
}

// Where the printed captions start: a thin band of ink at the very bottom, separated from the figures by blank rows.
// Returns the y to cut at (rows from there down are dropped); h when there is no separate caption band.
export function findCaptionCut(rowInk, { minGap = 0.015, maxBand = 0.2 } = {}) {
  const h = rowInk.length
  const blank = y => rowInk[y] <= 1
  let y = h - 1
  while (y > 0 && blank(y)) y--           // trailing blank rows
  const bandBottom = y
  while (y > 0 && !blank(y)) y--          // the band itself
  const bandTop = y + 1
  if (bandBottom <= bandTop || (bandBottom - bandTop) / h > maxBand) return h
  let gapEnd = y
  while (y > 0 && blank(y)) y--           // gap between figures and the band
  const gapStart = y + 1
  if ((gapEnd - gapStart + 1) / h < minGap) return h
  return gapStart                          // the figures end here
}

// Four equal option columns between x0 and x1.
export function optionColumns(x0, x1, n = 4) {
  const span = x1 - x0, cols = []
  for (let i = 0; i < n; i++) cols.push([Math.round(x0 + (span * i) / n), Math.round(x0 + (span * (i + 1)) / n)])
  return cols
}

// The four option figures themselves: runs of columns with ink, separated by blank gaps. Returns four [x0,x1)
// ranges, or null when the picture does not show exactly four clear figures (then equal columns are used).
export function findOptionRuns(lum, w, x0, y1, minGap) {
  const ink = x => { for (let y = 0; y < y1; y++) if (lum[y * w + x] < 150) return true; return false }
  const runs = []
  let start = -1, blankRun = 0
  for (let x = x0; x < w; x++) {
    if (ink(x)) { if (start < 0) start = x; blankRun = 0 }
    else if (start >= 0) { blankRun++; if (blankRun >= minGap) { runs.push([start, x - blankRun + 1]); start = -1; blankRun = 0 } }
  }
  if (start >= 0) runs.push([start, w])
  // specks next to the divider are not figures
  let found = runs.filter(([a, b]) => b - a >= Math.max(8, (w - x0) * 0.04))
  if (found.length === 4) return found
  // frames that touch each other come out as one wide run: split it into as many equal frames as it holds
  if (found.length > 0 && found.length < 4) {
    const unit = Math.min(...found.map(([a, b]) => b - a))
    const parts = found.map(([a, b]) => Math.max(1, Math.round((b - a) / unit)))
    if (parts.reduce((x, y) => x + y, 0) === 4) {
      found = found.flatMap(([a, b], i) => Array.from({ length: parts[i] }, (_, k) => [Math.round(a + ((b - a) * k) / parts[i]), Math.round(a + ((b - a) * (k + 1)) / parts[i])]))
      return found
    }
  }
  return null
}

// Smallest box holding all the ink inside [x0,x1)×[y0,y1), padded; null when empty.
export function inkBox(lum, w, x0, x1, y0, y1, pad = 4, dark = 150) {
  let minX = x1, maxX = x0 - 1, minY = y1, maxY = y0 - 1
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (lum[y * w + x] < dark) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y }
  }
  if (maxX < minX) return null
  return { x0: clamp(minX - pad, x0, x1), x1: clamp(maxX + 1 + pad, x0, x1), y0: clamp(minY - pad, y0, y1), y1: clamp(maxY + 1 + pad, y0, y1) }
}

// Framed figures (every Navodaya-style figure sits in a box): the rows where a long horizontal border runs across the column.
// Used to cut printed "(1) (2)" or "(A) (B)" captions that sit right under a frame, even with no blank gap to find.
export function frameSpan(lum, w, x0, x1, y0, y1, ratio = 0.55, dark = 150) {
  const need = (x1 - x0) * ratio; let top = -1, bottom = -1
  for (let y = y0; y < y1; y++) {
    let n = 0; for (let x = x0; x < x1; x++) if (lum[y * w + x] < dark) n++
    if (n >= need) { if (top < 0) top = y; bottom = y }
  }
  return top < 0 ? null : { y0: top, y1: bottom + 1 }
}
// One shared top/bottom for the four option boxes, tightened to their frames when every one has a frame (else unchanged).
export function tightFrames(lum, w, cols, top, bottom, pad = 3) {
  const spans = cols.map(([a, b]) => frameSpan(lum, w, a, b, top, bottom))
  if (spans.length && spans.every(Boolean)) return { top: Math.max(top, Math.min(...spans.map(v => v.y0)) - pad), bottom: Math.min(bottom, Math.max(...spans.map(v => v.y1)) + pad) }
  return { top, bottom }
}

// The whole plan from a grayscale picture: where to cut. dividerPct / captionPct override the detection.
export function planSplit(lum, w, h, { dividerX = null, cutY = null } = {}) {
  const { colInk, rowInk } = inkCounts(lum, w, h)
  const div = dividerX ?? findDivider(colInk, h) ?? Math.round(w * 0.25)
  // look for captions only in the options area so the question figure cannot hide the gap
  const optRows = new Array(h).fill(0)
  for (let y = 0; y < h; y++) { let n = 0; for (let x = div + 3; x < w; x++) if (lum[y * w + x] < 150) n++; optRows[y] = n }
  const cut = cutY ?? findCaptionCut(optRows)
  const divider = div
  const qBox = inkBox(lum, w, 0, Math.max(1, divider - 2), 0, cut, 6)
  const runs = findOptionRuns(lum, w, divider + 3, cut, Math.max(6, Math.round(w * 0.006)))
  let cols
  if (runs) {
    // same width for all four, each centred on its own figure, so the pictures print the same size
    const widest = Math.max(...runs.map(([a, b]) => b - a)) + 12
    cols = runs.map(([a, b]) => { const mid = (a + b) / 2; return [Math.max(0, Math.round(mid - widest / 2)), Math.min(w, Math.round(mid + widest / 2))] })
  } else cols = optionColumns(divider + 3, w, 4)
  const boxes = cols.map(([a, b]) => inkBox(lum, w, a, b, 0, cut, 6))
  // keep the four option pictures the same size: one shared top/bottom
  const ys = boxes.filter(Boolean)
  let top = ys.length ? Math.min(...ys.map(b => b.y0)) : 0, bottom = ys.length ? Math.max(...ys.map(b => b.y1)) : cut
  ;({ top, bottom } = tightFrames(lum, w, cols, top, bottom))   // printed captions right under a frame are cut off
  return { divider, cut, question: qBox, options: cols.map(([a, b]) => ({ x0: a, x1: b, y0: top, y1: bottom })), detected: { divider: dividerX == null && findDivider(colInk, h) != null, caption: cutY == null && cut < h, frames: !!runs } }
}

// ───────────────────────── A whole PAGE of figure questions ─────────────────────────
// Model papers print many rows on one page: a question number, four option figures, and the (A)–(D) captions under them, row after row.
// planPage() finds the rows (bands of ink separated by blank space; a thin band right under a row is its captions), then in each row the
// number and the four figures. Pure: works on grayscale pixels.
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0 }

export function findRows(rowInk, { blankMax = 1, minBand = 0.012 } = {}) {
  const h = rowInk.length, bands = []
  let start = -1
  for (let y = 0; y <= h; y++) {
    const ink = y < h && rowInk[y] > blankMax
    if (ink && start < 0) start = y
    else if (!ink && start >= 0) { if (y - start >= Math.max(3, h * minBand * 0.4)) bands.push({ y0: start, y1: y }); start = -1 }
  }
  if (!bands.length) return []
  const med = median(bands.filter(b => b.y1 - b.y0 >= h * 0.04).map(b => b.y1 - b.y0)) || median(bands.map(b => b.y1 - b.y0))
  const rows = []
  for (const b of bands) {
    const thin = (b.y1 - b.y0) < med * 0.3
    if (thin) { if (rows.length) rows[rows.length - 1].y1 = b.y1 }   // captions join the row above; a thin band at the very top is the previous page's captions
    else rows.push({ ...b })
  }
  return rows
}

// Runs of ink columns inside a box, separated by at least minGap blank columns.
export function columnRuns(lum, w, x0, x1, y0, y1, minGap, dark = 150) {
  const runs = []; let start = -1, blank = 0
  for (let x = x0; x < x1; x++) {
    let ink = false; for (let y = y0; y < y1; y++) if (lum[y * w + x] < dark) { ink = true; break }
    if (ink) { if (start < 0) start = x; blank = 0 } else if (start >= 0) { blank++; if (blank >= minGap) { runs.push([start, x - blank + 1]); start = -1; blank = 0 } }
  }
  if (start >= 0) runs.push([start, x1])
  return runs
}

// n = 4 frames out of the runs: drop a number run on the left, split frames that touch, or give up (null → equal columns).
export function fourFrames(runs, minW) {
  let found = runs.filter(([a, b]) => b - a >= minW)
  if (found.length === 5) found = found.slice(1)                       // the first run is the question number
  if (found.length === 4) return { frames: found, exact: true }
  if (found.length > 4 && found.length <= 6) { const w = found.map(([a, b]) => b - a); const cut = found.slice(found.length - 4); if (Math.min(...cut.map(([a, b]) => b - a)) >= Math.max(...w) * 0.4) return { frames: cut, exact: false } }
  if (found.length > 0 && found.length < 4) {
    const unit = Math.min(...found.map(([a, b]) => b - a)), parts = found.map(([a, b]) => Math.max(1, Math.round((b - a) / unit)))
    if (parts.reduce((x, y) => x + y, 0) === 4) return { frames: found.flatMap(([a, b], i) => Array.from({ length: parts[i] }, (_, k) => [Math.round(a + ((b - a) * k) / parts[i]), Math.round(a + ((b - a) * (k + 1)) / parts[i])])), exact: false }
  }
  return null
}

// → { rows: [{ y0, y1, options: [{x0,x1,y0,y1} ×4], exact }], found }  (options are same-size boxes, each centred on its figure)
export function planPage(lum, w, h) {
  const { rowInk } = inkCounts(lum, w, h), rows = findRows(rowInk), out = []
  for (const r of rows) {
    const slice = rowInk.slice(r.y0, r.y1), cutRel = findCaptionCut(slice), figY1 = r.y0 + cutRel   // captions are cut off: the labels are printed by the paper
    const runs = columnRuns(lum, w, 0, w, r.y0, figY1, Math.max(6, Math.round(w * 0.008)))
    const four = fourFrames(runs, Math.max(10, Math.round(w * 0.05)))
    let cols, exact = !!four?.exact
    if (four) { const widest = Math.max(...four.frames.map(([a, b]) => b - a)) + 12; cols = four.frames.map(([a, b]) => { const m = (a + b) / 2; return [Math.max(0, Math.round(m - widest / 2)), Math.min(w, Math.round(m + widest / 2))] }) }
    else { const from = runs.length > 1 ? runs[0][1] + 3 : 0; cols = optionColumns(from, w, 4) }
    const boxes = cols.map(([a, b]) => inkBox(lum, w, a, b, r.y0, figY1, 4)).filter(Boolean)
    let top = boxes.length ? Math.min(...boxes.map(b => b.y0)) : r.y0, bottom = boxes.length ? Math.max(...boxes.map(b => b.y1)) : figY1
    ;({ top, bottom } = tightFrames(lum, w, cols, top, bottom))
    out.push({ y0: r.y0, y1: r.y1, exact, options: cols.map(([a, b]) => ({ x0: a, x1: b, y0: top, y1: bottom })) })
  }
  return { rows: out, found: out.length }
}

// ───────────────────────── A whole SERIES PAGE (Navodaya-style) ─────────────────────────
// One page, two columns: on the left the question figures (a strip of boxes ending in "?"), a vertical divider, and on the right the
// four answer figures with (A)–(D) captions, row after row. Rows are found in the ANSWER column (the divider would otherwise join them),
// then each row yields the question strip (the widest run on the left; the printed number is dropped) and four same-size option boxes.
// → { divider, found, rows: [{ question: box|null, options: [box ×4], exact }] }
export function planSeriesPage(lum, w, h) {
  const { colInk } = inkCounts(lum, w, h)
  const line = findDivider(colInk, h, { from: 0.35, to: 0.65, minRatio: 0.5 })
  if (line != null) return { ...seriesRows(lum, w, h, line), divider: line }
  // No printed line (most scanned books): try every blank gutter between 0.15 and 0.65 of the width and
  // keep the one that gives the most rows with a question figure on the left and exactly four answer frames.
  const quiet = Math.max(2, Math.round(h * 0.004)), minGap = Math.max(4, Math.round(w * 0.006)), cands = []
  for (let x = Math.floor(w * 0.15), start = -1; x <= Math.floor(w * 0.65); x++) {
    const blank = x < Math.floor(w * 0.65) && colInk[x] <= quiet
    if (blank && start < 0) start = x
    else if (!blank && start >= 0) { if (x - start >= minGap) cands.push(Math.round((start + x) / 2)); start = -1 }
  }
  let best = { ...seriesRows(lum, w, h, Math.round(w * 0.5)), score: -1 }
  best.score = seriesScore(best.rows)
  for (const dx of cands) {
    const plan = seriesRows(lum, w, h, dx), score = seriesScore(plan.rows)
    if (score > best.score) best = { ...plan, score }
  }
  return { divider: null, found: best.found, rows: best.rows }
}
const seriesScore = rows => rows.reduce((n, r) => n + (r.exact ? 10 : 0) + (r.question ? 1 : 0), 0)

function seriesRows(lum, w, h, dx) {
  const rx0 = dx + Math.max(4, Math.round(w * 0.006)), rx1 = w - 2, lx1 = Math.max(3, dx - 3)
  // A long vertical rule (the scan's page border, a column line) is not part of any figure: left out, it would join every row into one.
  const rule = new Uint8Array(w)
  for (let x = rx0; x < rx1; x++) {
    let run = 0, best = 0, gap = 0   // the longest vertical stroke, bridging scan breaks (a box border is only as tall as the box)
    for (let y = 0; y < h; y++) { if (lum[y * w + x] < 150) { run++; gap = 0; if (run > best) best = run } else if (run && ++gap <= 14) run++; else { run = 0; gap = 0 } }
    if (best > h * 0.35) rule[x] = 1
  }
  const rowInk = new Array(h).fill(0)
  for (let y = 0; y < h; y++) { let n = 0; for (let x = rx0; x < rx1; x++) if (!rule[x] && lum[y * w + x] < 150) n++; rowInk[y] = n }
  // A "Question Figure / Answer Figures" heading can touch the top of the boxes below it, so it rides on the row. Look inside each row
  // with a looser "blank" (a few specks wide): a thin band at the top, then a gap, then a tall one is a heading above its figures.
  const loose = Math.max(1, Math.round(w * 0.014))
  const trimHeading = r0 => {
    let r = r0
    for (let pass = 0; pass < 3; pass++) { const n = trimOnce(r); if (n === r) break; r = n }
    return r
  }
  const trimOnce = r => {
    const subs = []; let s0 = -1
    for (let y = r.y0; y <= r.y1; y++) { const on = y < r.y1 && rowInk[y] > loose; if (on && s0 < 0) s0 = y; else if (!on && s0 >= 0) { subs.push({ y0: s0, y1: y }); s0 = -1 } }
    const tallH = r.y1 - r.y0
    // text has no long straight stroke; the top border of a box does (so a box's own top edge is never taken for a heading)
    const longRun = ({ y0, y1 }) => { let best = 0; for (let y = y0; y < y1; y++) { let run = 0; for (let x = rx0; x < rx1; x++) { if (!rule[x] && lum[y * w + x] < 150) { run++; if (run > best) best = run } else run = 0 } } return best }
    if (subs.length > 1 && subs[0].y1 - subs[0].y0 < tallH * 0.3 && subs[1].y1 - subs[1].y0 >= tallH * 0.4 && longRun(subs[0]) < w * 0.05) return { ...r, y0: subs[1].y0, trimmed: true }
    return r
  }
  const cand = findRows(rowInk).map(trimHeading).map(r => ({ ...r, figY1: r.y0 + findCaptionCut(rowInk.slice(r.y0, r.y1)) }))
  const med = median(cand.map(r => r.figY1 - r.y0).filter(v => v >= h * 0.025)) || median(cand.map(r => r.figY1 - r.y0))
  let rows = cand.filter(r => r.figY1 - r.y0 >= med * 0.6)                // banners, headings and the footer bar are shorter than a figure row
  for (let pass = 0; pass < 4; pass++) {
    const out = rows.map((r, i) => seriesRow(lum, w, h, dx, rx0, rx1, lx1, rows, i))
    // A stray band (captions run together with the scan's dark bottom edge, a smudge) has no question figure of its
    // own: it borrows the one above. Drop it and plan again, so the real row above keeps its full figure.
    const bad = out.findIndex((o, i) => i > 0 && !o.exact && (!o.question || (out[i - 1].question && o.question.y0 < out[i - 1].question.y1 - 4)))
    if (bad < 0) return { found: out.length, rows: out }
    rows = rows.filter((_, i) => i !== bad)
  }
  const out = rows.map((r, i) => seriesRow(lum, w, h, dx, rx0, rx1, lx1, rows, i))
  return { found: out.length, rows: out }
}

function seriesRow(lum, w, h, dx, rx0, rx1, lx1, rows, i) {
  const r = rows[i], figY1 = r.figY1
  const runs = columnRuns(lum, w, rx0, rx1, r.y0, figY1, Math.max(6, Math.round(w * 0.008)))
  let four = fourFrames(runs, Math.max(10, Math.round(w * 0.04)))
  if (!four) {
    // The guessed gutter can fall inside the first answer figure (a page with no printed divider): look again for four frames
    // from just right of the question figure instead of from the guess.
    const seed0 = columnRuns(lum, w, 2, lx1, r.y0, figY1, Math.max(10, Math.round(w * 0.012))).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0]
    const from = seed0 ? Math.min(seed0[1] + 3, rx0) : rx0
    if (from < rx0) four = fourFrames(columnRuns(lum, w, from, rx1, r.y0, figY1, Math.max(6, Math.round(w * 0.008))).filter(([a, b]) => a >= from), Math.max(10, Math.round(w * 0.04)))
  }
  let cols; const exact = !!four?.exact
  const colsLo = four ? 0 : rx0
  if (four) { const widest = Math.max(...four.frames.map(([a, b]) => b - a)) + 12; cols = four.frames.map(([a, b]) => { const m = (a + b) / 2; return [Math.max(colsLo, Math.round(m - widest / 2)), Math.min(rx1, Math.round(m + widest / 2))] }) }
  else cols = optionColumns(rx0, rx1, 4)
  const pad = r.trimmed ? 1 : 4   // a heading was cut off just above the boxes: do not pad back into its letters
  const boxes = cols.map(([a, b]) => inkBox(lum, w, a, b, r.y0, figY1, pad)).filter(Boolean)
  let top = boxes.length ? Math.min(...boxes.map(b => b.y0)) : r.y0, bottom = boxes.length ? Math.max(...boxes.map(b => b.y1)) : figY1
  ;({ top, bottom } = tightFrames(lum, w, cols, top, bottom))
  // The question figure: the widest ink run on the left beside the answer row (the printed number is narrower).
  const seed = columnRuns(lum, w, 2, lx1, r.y0, figY1, Math.max(10, Math.round(w * 0.012)))
  const wid = seed.slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]))[0]
  let question = null
  if (wid && wid[1] - wid[0] >= w * 0.08) {
    // It is often taller than the answer figures: grow its band up and down while its own columns keep their ink,
    // never into the neighbouring rows' answer figures.
    const a = wid[0], b = wid[1], ink = y => { for (let x = a; x < b; x++) if (lum[y * w + x] < 150) return true; return false }
    const lim0 = i > 0 ? rows[i - 1].figY1 : 0, lim1 = i < rows.length - 1 ? rows[i + 1].y0 : h, gapOk = Math.max(3, Math.round(h * 0.003))
    let qy0 = r.y0, qy1 = figY1
    if (!r.trimmed) for (let y = qy0 - 1, gap = 0; y > lim0; y--) { if (ink(y)) { qy0 = y; gap = 0 } else if (++gap > gapOk) break }   // (a row whose heading was cut off already starts at the figure)
    for (let y = qy1, gap = 0; y < lim1; y++) { if (ink(y)) { qy1 = y + 1; gap = 0 } else if (++gap > gapOk) break }
    // A heading ("Question Figure") or a stray mark just above or below can ride along: cut off thin bands at the ends
    // that are separated by a blank line and lie outside the answer row.
    const segs = []; for (let y = qy0, s0 = -1; y <= qy1; y++) { const on = y < qy1 && ink(y); if (on && s0 < 0) s0 = y; else if (!on && s0 >= 0) { segs.push([s0, y]); s0 = -1 } }
    const thin = ([p, q]) => q - p < (figY1 - r.y0) * 0.25
    while (segs.length > 1 && thin(segs[0]) && segs[0][1] <= r.y0) segs.shift()
    while (segs.length > 1 && thin(segs[segs.length - 1]) && segs[segs.length - 1][0] >= figY1) segs.pop()
    if (segs.length) { qy0 = segs[0][0]; qy1 = segs[segs.length - 1][1] }
    question = inkBox(lum, w, Math.max(0, a - 4), Math.min(dx - 2, b + 4), Math.max(0, qy0 - pad), Math.min(h, qy1 + 4), pad)
  }
  return { question, exact: exact && !!question, options: cols.map(([a, b]) => ({ x0: a, x1: b, y0: top, y1: bottom })) }
}

// ───────────────────────── A STACKED PAGE ("Question Figure" above, "Answer Figures" below) ─────────────────────────
// Some books print each question in a column: a "Question Figure" heading, one boxed figure, an "Answer Figures" heading, then a row of
// four boxed figures with (A)–(D) captions under them, question after question down the page. The headings and captions are thin bands;
// the boxed figures are the tall ones. A tall band with one figure is a question; one with four is its answers (a question can end a
// page and its answers start the next, so the caller carries a waiting question over). A page with a question figure AND four answers
// on the same row has five figures in a band: that is not a stacked page (→ { stacked: false }).
// → { stacked, items: [{ kind: 'q', box } | { kind: 'a', options: [box ×4], exact }] } in reading order.
export function planStackedPage(lum, w, h) {
  const { rowInk } = inkCounts(lum, w, h), bands = []
  for (let y = 0, s = -1; y <= h; y++) {
    const ink = y < h && rowInk[y] > 1
    if (ink && s < 0) s = y
    else if (!ink && s >= 0) { bands.push({ y0: s, y1: y }); s = -1 }
  }
  // A boxed figure is far taller than a heading or a caption, whatever the scan's size: compare with the tallest band on the page.
  const maxBand = Math.max(0, ...bands.map(b => b.y1 - b.y0)), tall = bands.filter(b => b.y1 - b.y0 >= Math.max(h * 0.02, maxBand * 0.45))
  const minW = Math.max(10, Math.round(w * 0.04)), minGap = Math.max(6, Math.round(w * 0.008))
  const items = []
  for (const b of tall) {
    const bh = b.y1 - b.y0
    const runs = columnRuns(lum, w, 0, w, b.y0, b.y1, minGap).filter(([a, c]) => c - a >= minW)
    if (!runs.length) continue
    if (runs.length >= 5) return { stacked: false, items: [] }
    const span = [runs[0][0], runs[runs.length - 1][1]]
    const four = fourFrames(runs, minW)
    if (four || (runs.length <= 3 && span[1] - span[0] > bh * 2.2)) {
      let cols
      if (four) { const widest = Math.max(...four.frames.map(([a, c]) => c - a)) + 12; cols = four.frames.map(([a, c]) => { const m = (a + c) / 2; return [Math.max(0, Math.round(m - widest / 2)), Math.min(w, Math.round(m + widest / 2))] }) }
      else cols = optionColumns(span[0], span[1], 4)
      const boxes = cols.map(([a, c]) => inkBox(lum, w, a, c, b.y0, b.y1, 4)).filter(Boolean)
      let top = boxes.length ? Math.min(...boxes.map(v => v.y0)) : b.y0, bottom = boxes.length ? Math.max(...boxes.map(v => v.y1)) : b.y1
      ;({ top, bottom } = tightFrames(lum, w, cols, top, bottom))
      items.push({ kind: 'a', exact: !!four?.exact, options: cols.map(([a, c]) => ({ x0: a, x1: c, y0: top, y1: bottom })) })
    } else if (runs.length === 1 || span[1] - span[0] <= bh * 2.2) {
      const q = inkBox(lum, w, span[0], span[1], b.y0, b.y1, 4); if (q) items.push({ kind: 'q', box: q })
    }
  }
  return { stacked: items.some(i => i.kind === 'a'), items }
}

// ───────────────────────── A BOXED SERIES PAGE (four question boxes, then four answer boxes) ─────────────────────────
// Figure-series books (Arihant, Navodaya guides) print every question as one row: four question boxes ending in "?", then four answer
// boxes (1)–(4). Either group may touch (one long ruled strip) or stand apart, and the answer boxes are often smaller than the question
// boxes, so there is no common box size to look for. Instead every drawn frame is taken as one connected shape: a long strip counts as
// as many boxes as it is times wider than tall. A row with exactly eight boxes is a question.
// → { rows: [{ question, options: [box ×4], exact: true }], found, odd } (odd = rows that have several boxes but not eight)
export function planBoxSeriesPage(lum, w, h, { dark = 170 } = {}) {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h), shapes = []
  const minH = h * 0.035, maxH = h * 0.2
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || lum[start] >= dark) continue
    let top = 0, x0 = w, x1 = 0, y0 = h, y1 = 0
    stack[top++] = start; seen[start] = 1
    while (top) {
      const i = stack[--top], x = i % w, y = (i - x) / w
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const j = ny * w + nx
        if (!seen[j] && lum[j] < dark) { seen[j] = 1; stack[top++] = j }
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1
    if (bh >= minH && bh <= maxH && bw >= bh * 0.8) shapes.push({ x0, x1: x1 + 1, y0, y1: y1 + 1 })
  }
  // a figure drawn inside a box is not a box of its own
  const inside = (a, b) => a !== b && a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1
  const frames = shapes.filter(a => !shapes.some(b => inside(a, b))).sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1))
  const lines = []
  for (const f of frames) {
    const mid = (f.y0 + f.y1) / 2, line = lines.find(l => mid > l.y0 && mid < l.y1)
    if (line) { line.list.push(f); line.y0 = Math.min(line.y0, f.y0); line.y1 = Math.max(line.y1, f.y1) } else lines.push({ y0: f.y0, y1: f.y1, list: [f] })
  }
  const pad = 2, grow = b => ({ x0: Math.max(0, b.x0 - pad), x1: Math.min(w, b.x1 + pad), y0: Math.max(0, b.y0 - pad), y1: Math.min(h, b.y1 + pad) })
  const rows = []; let odd = 0
  for (const line of lines) {
    const boxes = []
    for (const f of line.list.sort((a, b) => a.x0 - b.x0)) {
      const ratio = (f.x1 - f.x0) / (f.y1 - f.y0), n = Math.max(1, Math.round(ratio))
      if (Math.abs(ratio - n) > 0.25) continue                       // not a box or a strip of boxes
      for (let k = 0; k < n; k++) boxes.push({ x0: f.x0 + Math.round((k * (f.x1 - f.x0)) / n), x1: f.x0 + Math.round(((k + 1) * (f.x1 - f.x0)) / n), y0: f.y0, y1: f.y1 })
    }
    if (boxes.length !== 8) { if (boxes.length >= 5) odd++; continue }
    const q = boxes.slice(0, 4)
    rows.push({ question: grow({ x0: q[0].x0, x1: q[3].x1, y0: Math.min(...q.map(b => b.y0)), y1: Math.max(...q.map(b => b.y1)) }), options: boxes.slice(4).map(grow), exact: true })
  }
  return { rows, found: rows.length, odd }
}

// ───────────────────────── SMART DETECTOR: which layout is this page, and is every picture usable? ─────────────────────────
// detectFigurePage tries the layouts from the most exact to the loosest and says which one it used:
//   boxes    — every question is one row of eight printed boxes (four question figures + four answers)
//   frame    — every question is one row of five printed boxes (problem figure + four answers)
//   stacked  — "Question Figure" above, "Answer Figures" below (items in reading order: questions and answer rows, see planStackedPage)
//   series   — question figure(s) on the left, four answer figures on the right
// figureIssues then inspects a cut-out question + four options and reports what is wrong, in words a setter understands, so a blank or
// cut-off picture is never saved as if it were fine.
export function detectFigurePage(lum, w, h) {
  // asked first: the five-box reader below would otherwise take one question box and four answers out of a row of eight
  const boxed = planBoxSeriesPage(lum, w, h)
  if (boxed.found >= 2 && boxed.found > boxed.odd) return { layout: 'boxes', rows: boxed.rows, odd: boxed.odd }
  const framed = planFramePage(lum, w, h)
  if (framed.found >= 2) return { layout: 'frame', rows: framed.rows.map(r => ({ question: r.question, options: r.options, exact: true })) }
  const st = planStackedPage(lum, w, h)
  if (st.stacked) return { layout: 'stacked', items: st.items }
  const se = planSeriesPage(lum, w, h)
  return { layout: 'series', rows: se.rows.map(r => ({ question: r.question, options: r.options, exact: r.exact })) }
}

const inkIn = (lum, w, b, dark = 150) => { let n = 0; for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) if (lum[y * w + x] < dark) n++; return n }
// → { blank: [bool ×4], edge: [bool ×4], noQuestion: bool, issues: [text] }
export function figureIssues(lum, w, h, row) {
  const ink = row.options.map(o => inkIn(lum, w, o)), sorted = [...ink].sort((a, b) => a - b), median = (sorted[1] + sorted[2]) / 2
  // blank = almost no ink: next to nothing, or a small fraction of what the other options have
  const blank = ink.map(n => n < 40 || (median > 400 && n < median * 0.08))
  // cut off by the page edge: the box runs to the edge and has ink in its last columns, but no border closing it on that side
  const edge = row.options.map(o => {
    if (o.x1 < w - 3) return false
    let n = 0; for (let y = o.y0; y < o.y1; y++) for (let x = w - 4; x < w; x++) if (lum[y * w + x] < 150) n++
    return n > 0 && n < (o.y1 - o.y0) * 0.5
  })
  const issues = []
  row.options.forEach((_, i) => { const L = 'ABCD'[i]; if (blank[i]) issues.push(`option ${L} looks blank`); else if (edge[i]) issues.push(`option ${L} may be cut off by the page edge`) })
  const noQuestion = !row.question || inkIn(lum, w, row.question) < 40
  if (noQuestion) issues.push('the question figure was not found')
  return { blank, edge, noQuestion, issues }
}

// ───────────────────────── A FRAMED-GRID PAGE (model-paper "Problem Figure / Answer Figures") ─────────────────────────
// Some books (Radian, Navodaya model papers) print every question as ONE row of five boxes: the problem figure, then four answer
// figures (A)–(D), often two columns of such rows on a page. The boxes have long straight borders, so instead of guessing from blank
// gaps (planSeriesPage) this finds the borders themselves, row by row, which also copes with scans whose rows sit a few pixels
// off each other:
//   1. every long vertical dark run on the page (a box border), grouped into page columns by their x;
//   2. in a column, a row of boxes is a band of y where many such runs stand together (figure strokes and text never do);
//   3. in the band, the runs that span it are the box borders: boxes are border pairs about one band-height apart, and five
//      boxes in a line (touching or a small gap apart) make one question: the first is the problem figure, then four answers.
// Pure: works on grayscale pixels. → { rows: [{ question, options: [box ×4], exact: true }], found, columns }
// Reading order: left column top to bottom, then the next column. found = 0 when the page is not a framed grid (the caller then
// falls back to planSeriesPage).
export function planFramePage(lum, w, h, { dark = 170 } = {}) {
  const none = { rows: [], found: 0, columns: 0 }
  const minRun = Math.max(12, Math.round(h * 0.02))
  // 1. long vertical runs: { x, y0, y1 }
  const runs = [], start = new Int32Array(w).fill(-1)
  for (let y = 0; y <= h; y++) {
    for (let x = 0; x < w; x++) {
      const on = y < h && lum[y * w + x] < dark
      if (on) { if (start[x] < 0) start[x] = y }
      else if (start[x] >= 0) { if (y - start[x] >= minRun) runs.push({ x, y0: start[x], y1: y }); start[x] = -1 }
    }
  }
  if (runs.length < 30) return none
  // page columns: runs whose x are close together
  const modeLen = list => { let best = 0, cnt = 0; for (const d of list) { const c = list.filter(v => Math.abs(v - d) <= d * 0.06).length; if (c > cnt || (c === cnt && d > best)) { cnt = c; best = d } } return best }
  const boxH = modeLen(runs.map(r => r.y1 - r.y0))        // a box border is as long as the box is tall
  const xsAll = [...new Set(runs.map(r => r.x))].sort((a, b) => a - b), gutter = Math.max(20, Math.round(boxH * 1.5)), groups = []
  for (const x of xsAll) { const g = groups[groups.length - 1]; if (g && x - g.hi <= gutter) g.hi = x; else groups.push({ lo: x, hi: x }) }
  const out = []; let columns = 0
  for (const g of groups.filter(v => v.hi - v.lo >= w * 0.1)) {
    let mine = runs.filter(r => r.x >= g.lo && r.x <= g.hi)
    // a box border is as long as the box is tall, and every box has the same height: keep the most common long-run length
    const fh = modeLen(mine.map(r => r.y1 - r.y0))
    mine = mine.filter(r => (r.y1 - r.y0) >= fh * 0.75 && (r.y1 - r.y0) <= fh * 1.3)
    if (mine.length < 12) continue
    // 2. bands: how many border runs cross each y
    const diff = new Int32Array(h + 2)
    for (const r of mine) { diff[r.y0]++; diff[r.y1]-- }
    const M = new Int32Array(h); for (let y = 0, c = 0; y < h; y++) { c += diff[y]; M[y] = c }
    const top = Math.max(...M); if (top < 6) continue
    const bands = []; let s = -1, last = 0
    for (let y = 0; y <= h; y++) {
      if (y < h && M[y] >= top * 0.5) { if (s < 0) s = y; last = y }
      else if (s >= 0 && (y >= h || y - last > 4)) { bands.push([s, last + 1]); s = -1 }
    }
    let any = false; const colStart = out.length
    for (const [y0, y1] of bands) {
      const bh = y1 - y0
      if (bh < minRun * 1.5 || bh > h * 0.25) continue
      // 3. borders = runs spanning the band; group neighbouring x into one line
      const xs = [...new Set(mine.filter(r => Math.min(r.y1, y1) - Math.max(r.y0, y0) >= bh * 0.7).map(r => r.x))].sort((a, b) => a - b)
      const lines = []
      for (const x of xs) { const l = lines[lines.length - 1]; if (l && x - l.hi <= 3) l.hi = x; else lines.push({ lo: x, hi: x }) }
      for (const l of lines) l.x = Math.round((l.lo + l.hi) / 2)
      const boxes = []
      for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const d = lines[j].x - lines[i].x; if (d >= bh * 0.85 && d <= bh * 1.15) boxes.push([lines[i].x, lines[j].x]) }
      boxes.sort((a, b) => a[0] - b[0] || a[1] - b[1])
      const chains = []; let chain = []
      for (const b of boxes) {
        const prev = chain[chain.length - 1]
        if (!prev) chain.push(b)
        else if (b[0] >= prev[1] - 4 && b[0] - prev[1] <= bh * 0.6) chain.push(b)
        else if (b[0] < prev[1] - 4) continue                          // overlaps the box before: the same figure seen twice
        else { chains.push(chain); chain = [b] }
      }
      if (chain.length) chains.push(chain)
      const five = chains.find(c => c.length === 5)
      if (!five) continue
      const pad = 3, box = ([a, b]) => ({ x0: Math.max(0, a - pad), x1: Math.min(w, b + 1 + pad), y0: Math.max(0, y0 - pad), y1: Math.min(h, y1 + pad) })
      out.push({ question: box(five[0]), options: five.slice(1).map(box), exact: true }); any = true
    }
    // A worked EXAMPLE sits above the numbered questions, set apart by its answer / explanation / "PRACTICE" text, so the gap under it is
    // far wider than the gap between questions. It is not a question: leave it out.
    const colRows = out.slice(colStart)
    if (colRows.length >= 4) {
      const gaps = colRows.slice(1).map((r, i) => r.question.y0 - colRows[i].question.y1), rest = gaps.slice(1).sort((a, b) => a - b)
      if (gaps[0] > rest[Math.floor(rest.length / 2)] * 2.5 + 20) out.splice(colStart, 1)
    }
    if (any) columns++
  }
  return { rows: out, found: out.length, columns }
}

// ───────────────────────── A FOUR-BOX PAGE (odd one out: four boxed figures per question, no question figure) ─────────────────────────
// Odd-man-out chapters (Navodaya / Sainik guides) print every question as ONE row of four boxed figures with (1)–(4) captions under them,
// usually two columns of such rows on a page. The four boxes often touch (one long ruled strip), so blank gaps can't separate them.
// As in planBoxSeriesPage, every drawn frame is taken as one connected shape and a strip counts as as many boxes as it is times wider
// than tall. Boxes that stand side by side (touching or a small gap apart) make a run; a run of exactly four is a question.
// Pure: works on grayscale pixels. → { rows: [{ options: [box ×4], exact: true }], found, odd } in reading order (left column top to
// bottom, then the next column). odd = runs of several boxes that are not four (not read).
export function planFourBoxPage(lum, w, h, { dark = 170 } = {}) {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h), shapes = []
  const minH = h * 0.035, maxH = h * 0.2
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || lum[start] >= dark) continue
    let top = 0, x0 = w, x1 = 0, y0 = h, y1 = 0
    stack[top++] = start; seen[start] = 1
    while (top) {
      const i = stack[--top], x = i % w, y = (i - x) / w
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        const j = ny * w + nx
        if (!seen[j] && lum[j] < dark) { seen[j] = 1; stack[top++] = j }
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1
    if (bh >= minH && bh <= maxH && bw >= bh * 0.8) shapes.push({ x0, x1: x1 + 1, y0, y1: y1 + 1 })
  }
  const inside = (a, b) => a !== b && a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1
  const frames = shapes.filter(a => !shapes.some(b => inside(a, b)))
  // every frame → its boxes, cut at its full-height vertical borders (a strip of touching boxes has a border between every two boxes;
  // figure strokes never run the whole height). A shape with no border on both sides is not a frame.
  const boxes = []
  for (const f of frames) {
    const fh = f.y1 - f.y0, need = fh * 0.9, borders = []
    for (let x = f.x0; x < f.x1; x++) {
      let n = 0; for (let y = f.y0; y < f.y1; y++) if (lum[y * w + x] < dark) n++
      if (n >= need) { const last = borders[borders.length - 1]; if (last && x - last[1] <= 2) last[1] = x; else borders.push([x, x]) }
    }
    if (borders.length < 2) continue
    const parts = []
    for (let k = 0; k + 1 < borders.length; k++) { const a = borders[k][0], b = borders[k + 1][1] + 1; if (b - a >= fh * 0.5) parts.push({ x0: a, x1: b, y0: f.y0, y1: f.y1 }) }
    // a table (an answer key grid) has full-width rules across its cells; a figure box never does (its figure sits inside the border)
    const ruled = b => { for (let y = b.y0 + Math.round(fh * 0.08); y < b.y1 - Math.round(fh * 0.08); y++) { let n = 0; for (let x = b.x0; x < b.x1; x++) if (lum[y * w + x] < dark) n++; if (n >= (b.x1 - b.x0) * 0.9) return true } return false }
    if (parts.length && parts.length <= 4 && !parts.some(ruled)) boxes.push(...parts)
  }
  // runs: boxes on one line whose next box starts within a quarter of a box width of the last one's right edge
  boxes.sort((a, b) => a.x0 - b.x0)
  const used = new Uint8Array(boxes.length), runs = []
  for (let i = 0; i < boxes.length; i++) {
    if (used[i]) continue
    const run = [boxes[i]]; used[i] = 1
    for (let j = i + 1; j < boxes.length; j++) {
      if (used[j]) continue
      const last = run[run.length - 1], b = boxes[j], size = last.y1 - last.y0
      const mid = (b.y0 + b.y1) / 2, lastMid = (last.y0 + last.y1) / 2
      if (Math.abs(mid - lastMid) > size * 0.3 || Math.abs((b.y1 - b.y0) - size) > size * 0.3) continue
      if (b.x0 - last.x1 > size * 0.25) break
      if (b.x0 >= last.x1 - size * 0.2) { run.push(b); used[j] = 1 }
    }
    runs.push(run)
  }
  const pad = 2, grow = b => ({ x0: Math.max(0, b.x0 - pad), x1: Math.min(w, b.x1 + pad), y0: Math.max(0, b.y0 - pad), y1: Math.min(h, b.y1 + pad) })
  let odd = 0
  const rows = []
  // a run of 8 or 12 is two or three questions side by side with a narrow gutter
  const fours = runs.flatMap(run => (run.length > 4 && run.length % 4 === 0 ? Array.from({ length: run.length / 4 }, (_, k) => run.slice(k * 4, k * 4 + 4)) : [run]))
  for (const run of fours) {
    if (run.length !== 4) { if (run.length >= 2) odd++; continue }
    const y0 = Math.min(...run.map(b => b.y0)), y1 = Math.max(...run.map(b => b.y1))   // one shared top and bottom: the options print the same size
    rows.push({ x0: run[0].x0, x1: run[3].x1, y0, y1, options: run.map(b => grow({ ...b, y0, y1 })), exact: true })
  }
  // reading order: page columns (rows that overlap side to side), left to right; in each column top to bottom
  const cols = []
  for (const r of rows.sort((a, b) => a.x0 - b.x0)) {
    const col = cols.find(c => r.x0 < c.x1 && r.x1 > c.x0)
    if (col) { col.list.push(r); col.x0 = Math.min(col.x0, r.x0); col.x1 = Math.max(col.x1, r.x1) } else cols.push({ x0: r.x0, x1: r.x1, list: [r] })
  }
  const ordered = cols.sort((a, b) => a.x0 - b.x0).flatMap(c => c.list.sort((a, b) => a.y0 - b.y0)).map(r => ({ options: r.options, exact: true }))
  return { rows: ordered, found: ordered.length, odd }
}
