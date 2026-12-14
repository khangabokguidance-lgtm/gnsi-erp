// figRedraw.js — "Redraw": turn a rough figure (a phone photo or a blurry scan of a question book) into a fresh, sharp
// drawing. After figClean.js has made the paper white, the picture is straightened, turned into pure black and white,
// traced into vector outlines (imagetracerjs, public domain) and drawn again at twice the size, so every line prints crisp.
// Pure apart from the tracer, so it is unit-tested; figImage.js runs it on a canvas.
import ImageTracer from 'imagetracerjs'

// The tilt of a photographed figure, in degrees (-6…6, clockwise on screen is positive): the angle at which the ink lines up best in rows and columns.
export function skewAngle(grey, w, h, { max = 6, step = 0.5 } = {}) {
  const pts = []
  const st = Math.max(1, Math.round(Math.sqrt((w * h) / 60000)))   // sample big pictures
  for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) if (grey[y * w + x] < 128) pts.push(x - w / 2, y - h / 2)
  if (pts.length < 40) return 0
  const score = deg => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), rows = new Map(), cols = new Map()
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i], y = pts[i + 1], ry = Math.round((x * s + y * c) / st), rx = Math.round((x * c - y * s) / st)
      rows.set(ry, (rows.get(ry) || 0) + 1); cols.set(rx, (cols.get(rx) || 0) + 1)
    }
    let v = 0
    for (const n of rows.values()) v += n * n
    for (const n of cols.values()) v += n * n
    return v
  }
  let best = 0, bestScore = score(0)
  for (let d = -max; d <= max + 1e-9; d += step) { if (Math.abs(d) < 1e-9) continue; const sc = score(d); if (sc > bestScore * 1.02) { bestScore = sc; best = d } }
  return best ? -best : 0   // turning the ink by best lines it up, so the picture is tilted by -best (clockwise is positive)
}

// A solid dark patch touching the edge is the desk, a page edge or a finger, not the drawing: paint it white.
// Thin lines (a frame drawn to the edge) are kept: only patches that fill much of their own box go.
export function dropEdgeBlobs(grey, w, h, cut = 150) {
  const seen = new Uint8Array(w * h), stack = []
  const tryFrom = i => {
    if (seen[i] || grey[i] >= cut) return
    const comp = []; stack.push(i); seen[i] = 1
    let x0 = w, y0 = h, x1 = 0, y1 = 0
    while (stack.length) {
      const j = stack.pop(), x = j % w, y = (j - x) / w; comp.push(j)
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      for (const n of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, y > 0 ? j - w : -1, y < h - 1 ? j + w : -1]) if (n >= 0 && !seen[n] && grey[n] < cut) { seen[n] = 1; stack.push(n) }
    }
    const area = (x1 - x0 + 1) * (y1 - y0 + 1)
    if (comp.length > 60 && comp.length > area * 0.35) for (const j of comp) grey[j] = 255
  }
  for (let x = 0; x < w; x++) { tryFrom(x); tryFrom((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { tryFrom(y * w); tryFrom(y * w + w - 1) }
  return grey
}

// Grey levels → { width, height, data } RGBA in pure black and white, ready for the tracer.
export function binarize(grey, w, h, cut = 150) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) { const v = grey[i] < cut ? 0 : 255; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255 }
  return { width: w, height: h, data }
}

const OPTIONS = {
  numberofcolors: 2, colorquantcycles: 1, colorsampling: 0,
  pal: [{ r: 255, g: 255, b: 255, a: 255 }, { r: 0, g: 0, b: 0, a: 255 }],
  ltres: 0.6, qtres: 0.6, pathomit: 10, rightangleenhance: true, roundcoords: 1, strokewidth: 0, linefilter: true, viewbox: true, blurradius: 0,
}
// Black-and-white image data → an SVG string of the traced drawing (white background, black shapes).
export function traceSvg(img) {
  const svg = ImageTracer.imagedataToSVG(img, OPTIONS)
  return svg.replace(/<svg ([^>]*)>/, (m, a) => `<svg ${a}><rect width="100%" height="100%" fill="#fff"/>`)
}
