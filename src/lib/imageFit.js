// imageFit.js — keep a picture small enough to live inside a saved setting or draft (pure logic; the drawing is passed in).
// draw(width, height) → a data URL. The picture is first scaled so its longest side is at most `max`, then made smaller step by step until the
// data URL is under `limit` characters (or the longest side reaches `floor`).
export function fitDataUrl(natW, natH, draw, { max = 300, limit = 60000, floor = 90 } = {}) {
  let k = Math.min(1, max / Math.max(natW, natH, 1)), out = ''
  for (let i = 0; i < 12; i++) {
    const w = Math.max(1, Math.round(natW * k)), h = Math.max(1, Math.round(natH * k))
    out = draw(w, h)
    if (out.length <= limit || Math.max(w, h) <= floor) return out
    k *= 0.8
  }
  return out
}
