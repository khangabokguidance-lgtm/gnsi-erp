// docxWatermark.js — a faint diagonal watermark picture for a Word file (browser only: it draws the text on a canvas).
// Word has no simple watermark API in the `docx` package, so the picture is placed behind the text in the page header, centred on every page.
export function watermarkImage(text, { color = '19,42,79', alpha = 0.1, font = "bold 170px Arial,Helvetica,sans-serif" } = {}) {
  const t = String(text || '').trim().slice(0, 30); if (!t || typeof document === 'undefined') return ''
  const c = document.createElement('canvas'); c.width = 1400; c.height = 1000
  const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height)
  g.translate(c.width / 2, c.height / 2); g.rotate(-28 * Math.PI / 180)
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'
  const w = g.measureText(t).width, k = Math.min(1, 1250 / Math.max(1, w)); g.scale(k, k)   // a long text shrinks to fit
  g.fillStyle = `rgba(${color},${alpha})`; g.fillText(t, 0, 0)
  return c.toDataURL('image/png')
}
