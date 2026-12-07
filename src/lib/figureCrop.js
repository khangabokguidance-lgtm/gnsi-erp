// figureCrop.js — trim the blank margin round a figure, and crop it by edges (for the paper editor's Picture tools).
// trimBox is pure (unit-tested): it finds the content box in RGBA pixel data. The canvas helpers turn an <img> into a new PNG data URL.

// pixels: RGBA Uint8ClampedArray of w × h. A pixel is "blank" when it is near-white or almost transparent.
// Returns { x, y, w, h } of everything that is not blank, grown by pad pixels, or null when the whole picture is blank.
export function trimBox(pixels, w, h, { threshold = 235, pad = 4 } = {}) {
  let top = h, left = w, right = -1, bottom = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      if (pixels[i + 3] < 16) continue
      if (pixels[i] >= threshold && pixels[i + 1] >= threshold && pixels[i + 2] >= threshold) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  if (right < 0) return null
  const x0 = Math.max(0, left - pad), y0 = Math.max(0, top - pad)
  return { x: x0, y: y0, w: Math.min(w - 1, right + pad) - x0 + 1, h: Math.min(h - 1, bottom + pad) - y0 + 1 }
}

// Crop box from edge percentages { t, r, b, l } (0–95 each; at least 2% of each side is always kept).
export function edgeBox(w, h, { t = 0, r = 0, b = 0, l = 0 } = {}) {
  const c = v => Math.min(95, Math.max(0, Number(v) || 0)) / 100
  const L = c(l), T = c(t), R = Math.min(c(r), 0.98 - L), B = Math.min(c(b), 0.98 - T)
  return { x: Math.round(w * L), y: Math.round(h * T), w: Math.max(1, Math.round(w * (1 - L - R))), h: Math.max(1, Math.round(h * (1 - T - B))) }
}

const loaded = img => (img.complete && img.naturalWidth ? Promise.resolve(img) : new Promise((ok, no) => { img.onload = () => ok(img); img.onerror = no }))
const canvasOf = (doc, w, h) => { const c = (doc || document).createElement('canvas'); c.width = w; c.height = h; return c }

function cut(img, box) {
  const c = canvasOf(img.ownerDocument, box.w, box.h)
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, box.w, box.h)
  g.drawImage(img, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h)
  return c.toDataURL('image/png')
}

// New data URL with the blank margin removed, or '' when there is nothing to trim (or the picture can't be read).
export async function trimmedSrc(img, opts) {
  await loaded(img)
  const w = img.naturalWidth, h = img.naturalHeight
  const c = canvasOf(img.ownerDocument, w, h), g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(img, 0, 0)
  const box = trimBox(g.getImageData(0, 0, w, h).data, w, h, opts)
  if (!box || (box.w >= w - 1 && box.h >= h - 1)) return ''
  return cut(img, box)
}

export async function croppedSrc(img, edges) {
  await loaded(img)
  return cut(img, edgeBox(img.naturalWidth, img.naturalHeight, edges))
}
