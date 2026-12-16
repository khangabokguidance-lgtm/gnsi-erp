// figClean.js — make a photographed or scanned figure look printed: white paper, black lines, no shadow, no wide border.
// Phone photos of a question book come in grey, with a shadow across one side and a strip of desk or page around them;
// printed as they are, the paper looks rough. Pure (works on a grey-level array), so it is unit-tested; figImage.js runs it
// on a canvas when a figure or option picture is added, and on saved pictures with "Clean up figures".

// lum: Uint8Array/Uint8ClampedArray of grey levels (0 black … 255 white), w × h. Returns { grey, box } where grey is the
// cleaned image and box the part that holds the drawing (with a small margin), or null box when the image is blank.
export function cleanGrey(lum, w, h, { trim = true, margin = 0.04 } = {}) {
  // 1. the paper's own brightness, block by block (the brightest pixels of each block are paper), smoothed between blocks
  const B = Math.max(8, Math.round(Math.min(w, h) / 10)), bw = Math.ceil(w / B), bh = Math.ceil(h / B)
  const bg = new Float32Array(bw * bh)
  const tmp = []
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    tmp.length = 0
    for (let y = by * B; y < Math.min(h, (by + 1) * B); y += 2) for (let x = bx * B; x < Math.min(w, (bx + 1) * B); x += 2) tmp.push(lum[y * w + x])
    tmp.sort((a, b) => a - b)
    bg[by * bw + bx] = Math.max(40, tmp[Math.floor(tmp.length * 0.9)] || 255)
  }
  // a block that is all ink (inside a thick shape) takes the paper level of its neighbours
  const med = [...bg].sort((a, b) => a - b)[Math.floor(bg.length / 2)]
  for (let i = 0; i < bg.length; i++) if (bg[i] < med * 0.6) bg[i] = med
  const bgAt = (x, y) => {
    const fx = Math.min(bw - 1, Math.max(0, x / B - 0.5)), fy = Math.min(bh - 1, Math.max(0, y / B - 0.5))
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1), ax = fx - x0, ay = fy - y0
    const t = bg[y0 * bw + x0] * (1 - ax) + bg[y0 * bw + x1] * ax, b = bg[y1 * bw + x0] * (1 - ax) + bg[y1 * bw + x1] * ax
    return t * (1 - ay) + b * ay
  }
  // 2. divide by the paper level (shadows go), then stretch: the darkest ink → black, near-paper → pure white
  const norm = new Float32Array(w * h)
  const hist = new Uint32Array(256)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.min(1, lum[y * w + x] / bgAt(x, y)); norm[y * w + x] = v; hist[Math.round(v * 255)]++
  }
  let acc = 0, ink = 0
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= w * h * 0.005) { ink = i / 255; break } }
  ink = Math.min(ink, 0.6)
  const paper = 0.86   // anything this close to the paper is paper (grain, faint print-through)
  const grey = new Uint8ClampedArray(w * h)
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = norm[y * w + x]
    let o = v >= paper ? 1 : Math.max(0, (v - ink) / (paper - ink))
    o = Math.pow(o, 1.6)   // lines a little darker and crisper
    const g = Math.round(o * 255); grey[y * w + x] = g
    if (g < 160) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  }
  if (x1 < 0) return { grey, box: null }
  if (!trim) return { grey, box: { x: 0, y: 0, w, h } }
  const m = Math.round(Math.max(w, h) * margin) + 2
  const bx = Math.max(0, x0 - m), by = Math.max(0, y0 - m)
  return { grey, box: { x: bx, y: by, w: Math.min(w, x1 + m + 1) - bx, h: Math.min(h, y1 + m + 1) - by } }
}

// RGBA (canvas ImageData.data) → grey levels
export function toGrey(rgba, w, h) {
  const out = new Uint8ClampedArray(w * h)
  for (let i = 0, j = 0; j < w * h; i += 4, j++) {
    const a = rgba[i + 3] / 255   // transparent → white
    out[j] = Math.round((0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) * a + 255 * (1 - a))
  }
  return out
}

// More than 3% of clearly coloured pixels: a chart or a coloured picture, not black-and-white line art.
export function isColourful(rgba) {
  let n = 0, all = 0
  for (let i = 0; i < rgba.length; i += 16) { all++; const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2]; if (Math.max(r, g, b) - Math.min(r, g, b) > 70) n++ }
  return n > all * 0.03
}
