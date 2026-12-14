// Word's own vector pictures (.wmf / .emf) cannot be opened by a browser.
export const WORD_PICTURE = /\.(wmf|emf)$/i
export const WORD_PICTURE_HELP = 'Word’s WMF/EMF pictures cannot be opened here. In Word: right-click the picture → Save as Picture → PNG, then upload that. (Or copy the picture and paste it into the card.)'

import { cleanGrey, toGrey, isColourful } from './figClean.js'
import { skewAngle, binarize, traceSvg, dropEdgeBlobs } from './figRedraw.js'

// Settings for question figures and option pictures: cleaned (white paper, black lines, trimmed) and sharp enough to print.
export const FIGURE_PIC = { maxW: 900, quality: 0.88, cap: 350000, label: 'Figure', clean: true }
export const OPTION_PIC = { maxW: 420, quality: 0.88, cap: 90000, label: 'Option picture', clean: true }

// A cleaned canvas → the smaller of PNG (sharp lines) and JPEG, within cap; null when neither fits.
function encode(c, quality, cap) {
  const png = c.toDataURL('image/png')
  if (png.length <= cap) return png
  for (const q of [quality, 0.8, 0.7]) { const j = c.toDataURL('image/jpeg', q); if (j.length <= cap) return j }
  return null
}
// Clean a drawn canvas in place: grey levels, paper → white, shadows out, cropped to the drawing. Returns the new canvas.
export function cleanCanvas(c) {
  const g = c.getContext('2d'), { width: w, height: h } = c
  const rgba = g.getImageData(0, 0, w, h).data
  if (isColourful(rgba)) return c   // a coloured chart or picture keeps its colours
  const { grey, box } = cleanGrey(toGrey(rgba, w, h), w, h)
  if (!box) return c
  const o = document.createElement('canvas'); o.width = box.w; o.height = box.h
  const og = o.getContext('2d'), id = og.createImageData(box.w, box.h)
  for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) { const v = grey[(y + box.y) * w + x + box.x], i = (y * box.w + x) * 4; id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255 }
  og.putImageData(id, 0, 0)
  return o
}
// Clean a saved picture (data: URL) the same way; resolves to the new data: URL (or the old one when nothing fits).
export function cleanFigureUrl(url, { maxW = 900, quality = 0.88, cap = 350000 } = {}) {
  return new Promise(resolve => {
    const img = new Image()
    img.onerror = () => resolve(url)
    img.onload = () => {
      const k = Math.min(1, maxW / img.width), c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
      resolve(encode(cleanCanvas(c), quality, cap) || url)
    }
    img.src = url
  })
}

// Resize a picked image to at most 640px wide and return a compact data: URL (figures are stored with the question).
// clean: true turns a photo or scan into a clean printed-looking figure (see figClean.js).
export function figFromFile(file, { maxW = 640, quality = 0.8, cap = 350000, label = 'Figure', clean = false } = {}) {
  return new Promise((resolve, reject) => {
    if (WORD_PICTURE.test(file.name || '') || /(wmf|emf)/.test(file.type || '')) return reject(new Error(WORD_PICTURE_HELP))
    if (!/^image\//.test(file.type)) return reject(new Error('Choose an image file.'))
    const fr = new FileReader()
    fr.onerror = () => reject(new Error('Could not read the image.'))
    fr.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Could not open the image. If it came from Word, save it as PNG first.'))
      img.onload = () => {
        const k = Math.min(1, maxW / img.width), c = document.createElement('canvas')
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
        const out = clean ? encode(cleanCanvas(c), quality, cap) : c.toDataURL('image/jpeg', quality)
        !out || out.length > cap ? reject(new Error(label + ' is too large — use a smaller or simpler image.')) : resolve(out)
      }
      img.src = fr.result
    }
    fr.readAsDataURL(file)
  })
}

// Draw an SVG string onto a white JPEG data URL (used for generated Venn diagrams and option pictures).
export function svgToJpeg(svg, w, h, { scale = 2, quality = 0.85 } = {}) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    const img = new Image()
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not draw the diagram.')) }
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale)
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', quality))
    }
    img.src = url
  })
}

const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not open the picture.')); i.src = src })
// ✏️ Redraw a saved figure: clean it, straighten it, trace it into sharp vector lines and draw it fresh (PNG).
// outW: width of the new picture (900 for a question figure, 420 for an option picture). Coloured pictures are left as they are.
export async function redrawFigureUrl(url, { outW = 900, cap = 350000 } = {}) {
  const img = await loadImg(url)
  const k = Math.min(3, Math.max(1, 1000 / img.width)), c = document.createElement('canvas')   // small pictures are traced at a larger size
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height)
  if (isColourful(g.getImageData(0, 0, c.width, c.height).data)) return url
  let clean = cleanCanvas(c)
  // straighten a tilted photo, then clean again (the turn leaves white corners)
  const cg = clean.getContext('2d'), w0 = clean.width, h0 = clean.height
  const deg = skewAngle(toGrey(cg.getImageData(0, 0, w0, h0).data, w0, h0), w0, h0)
  if (deg) {
    const r = document.createElement('canvas'); r.width = w0; r.height = h0
    const rg = r.getContext('2d'); rg.fillStyle = '#fff'; rg.fillRect(0, 0, w0, h0); rg.translate(w0 / 2, h0 / 2); rg.rotate((-deg * Math.PI) / 180); rg.drawImage(clean, -w0 / 2, -h0 / 2)
    clean = cleanCanvas(r)
  }
  const w = clean.width, h = clean.height
  const { grey } = cleanGrey(toGrey(clean.getContext('2d').getImageData(0, 0, w, h).data, w, h), w, h, { trim: false })
  const svg = traceSvg(binarize(dropEdgeBlobs(grey, w, h), w, h))
  const pic = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))
  const ow = Math.min(outW, Math.round(w * 2)), oh = Math.round((h * ow) / w), o = document.createElement('canvas')
  o.width = ow; o.height = oh
  const og = o.getContext('2d'); og.fillStyle = '#fff'; og.fillRect(0, 0, ow, oh); og.drawImage(pic, 0, 0, ow, oh)
  return encode(o, 0.9, cap) || url
}
