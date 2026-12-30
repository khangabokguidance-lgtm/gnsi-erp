// "Strip → question + 4 options". The setter uploads one picture the way model papers are drawn (question figure,
// a divider, four option figures, printed (A)–(D) captions). We find the divider and the caption band, let the setter
// nudge them, and hand back one question picture plus four option pictures. The (A)–(D) labels are then printed as real
// text by the paper, so they line up and the options can be shuffled.
import { useEffect, useMemo, useRef, useState } from 'react'
import { PX } from './premiumUI'
import { planSplit, planPage, planFourBoxPage, planSeriesPage, planFramePage, planStackedPage, detectFigurePage, figureIssues } from './lib/stripSplit'
import { WORD_PICTURE, WORD_PICTURE_HELP } from './lib/figImage'
import { planVennPage } from './lib/vennPage'

const MAX_W = 2400
const LABELS = ['A', 'B', 'C', 'D']

function loadImage(file) {
  return new Promise((resolve, reject) => {
    if (WORD_PICTURE.test(file.name || '')) return reject(new Error(WORD_PICTURE_HELP))
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { resolve({ img, url }) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a picture we can read.')) }
    img.src = url
  })
}

// box is in the original picture's pixels; the result is shrunk to at most maxW wide.
function crop(img, box, maxW, quality) {
  const sw = box.x1 - box.x0, sh = box.y1 - box.y0
  const k = Math.min(1, maxW / sw)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k))
  const g = c.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  g.drawImage(img, box.x0, box.y0, sw, sh, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', quality)
}
// working-pixel box (the analysis is done on a possibly smaller copy) → original pixels
const toOriginal = (b, scale) => ({ x0: b.x0 / scale, x1: b.x1 / scale, y0: b.y0 / scale, y1: b.y1 / scale })

// Split a picture with no questions asked: detected divider and captions, four equal-size option pictures.
// Used when a whole section of strip pictures is added in one go.
export async function splitFileAuto(file) {
  const { img, url } = await loadImage(file)
  try {
    const scale = Math.min(1, MAX_W / img.naturalWidth)
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale)
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d', { willReadFrequently: true })
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h)
    const px = g.getImageData(0, 0, w, h).data, lum = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) lum[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000
    const plan = planSplit(lum, w, h)
    return {
      image: plan.question ? crop(img, toOriginal(plan.question, scale), 640, 0.82) : '',
      options: plan.options.map(b => crop(img, toOriginal(b, scale), 260, 0.74)),
      checked: plan.detected.divider && plan.detected.caption && plan.detected.frames,   // everything was found without guessing
    }
  } finally { URL.revokeObjectURL(url) }
}

// A whole PAGE of figure questions (rows of: number, four option figures, printed (A)–(D) captions) → one entry per row:
// { options: [4 pictures], checked }. The question number and the captions are not kept: the paper prints the letters itself.
export async function splitPageAuto(file) {
  const { img, url } = await loadImage(file)
  try {
    const scale = Math.min(1, MAX_W / img.naturalWidth)
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale)
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d', { willReadFrequently: true })
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h)
    const px = g.getImageData(0, 0, w, h).data, lum = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) lum[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000
    // Boxed rows of four (odd-one-out pages, often two columns of them) are read box by box; anything else row by row.
    const boxed = planFourBoxPage(lum, w, h)
    const rows = boxed.found >= 2 && boxed.found > boxed.odd ? boxed.rows : planPage(lum, w, h).rows
    return rows.map(r => ({ options: r.options.map(b => crop(img, toOriginal(b, scale), 260, 0.74)), checked: r.exact }))
  } finally { URL.revokeObjectURL(url) }
}

// A whole SERIES PAGE (question figures on the left, answer figures A-D on the right, one row per question) → one entry per row:
// { image, options: [4 pictures], checked }.
export async function splitSeriesPageAuto(file, carry = null) {
  const { img, url } = await loadImage(file)
  try {
    const scale = Math.min(1, MAX_W / img.naturalWidth)
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale)
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d', { willReadFrequently: true })
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h)
    const px = g.getImageData(0, 0, w, h).data, lum = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) lum[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000
    // The smart detector picks the layout (boxed rows, column page, or left/right series) and every cut-out is checked: a blank or cut-off
    // option is left empty (so the card says it is missing) and named in `issues`; the question that ends a page waits (rows.carry).
    const det = detectFigurePage(lum, w, h)
    const rows = []; let pending = carry
    const make = (question, options, exact) => {
      const iss = figureIssues(lum, w, h, { question: { x0: 0, y0: 0, x1: w, y1: h }, options })   // (the question is judged below: it may be a picture carried from the page before)
      const hasQ = !!question || !!pending
      const bad = iss.blank.some(Boolean) || iss.edge.some(Boolean) || !hasQ
      const issues = [...iss.issues]; if (!hasQ) issues.push('the question figure was not found')
      rows.push({ image: question ? crop(img, toOriginal(question, scale), 640, 0.82) : pending || '', options: options.map((b, k) => (iss.blank[k] ? '' : crop(img, toOriginal(b, scale), 260, 0.74))), checked: exact && !bad, issues, layout: det.layout })
      pending = null
    }
    if (det.layout === 'stacked') {
      for (const it of det.items) {
        if (it.kind === 'q') pending = crop(img, toOriginal(it.box, scale), 640, 0.82)
        else make(null, it.options, it.exact)
      }
    } else det.rows.forEach(r => make(r.question, r.options, r.exact))
    rows.carry = pending
    rows.skipped = det.odd || 0   // rows of boxes on the page that could not be read
    return rows
  } finally { URL.revokeObjectURL(url) }
}

// A page of VENN DIAGRAM questions (question text, then a ruled box of four diagrams (a)–(d)) → one entry per question:
// { image: the question's text as a picture, options: [4 pictures] }. `carry` is a question started at the foot of the previous
// page (its picture); the result's `carry` goes to the next page.
export async function splitVennPageAuto(file, carry = null) {
  const { img, url } = await loadImage(file)
  try {
    const scale = Math.min(1, MAX_W / img.naturalWidth)
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale)
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d', { willReadFrequently: true })
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h)
    const px = g.getImageData(0, 0, w, h).data, lum = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) lum[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000
    const plan = planVennPage(lum, w, h, carry ? { carried: carry } : null)
    const pic = q => (!q ? '' : q.carried || crop(img, toOriginal(q, scale), 700, 0.8))
    // A question of a "Directions" set: the directions, then its own line, as one picture.
    const withDir = (d, q) => {
      if (!d || d.carried) return pic(q)
      const a = toOriginal(d, scale), b = toOriginal(q, scale), x0 = Math.min(a.x0, b.x0), x1 = Math.max(a.x1, b.x1)
      const sw = x1 - x0, ha = a.y1 - a.y0, hb = b.y1 - b.y0, gap = 10, k = Math.min(1, 700 / sw)
      const cv = document.createElement('canvas'); cv.width = Math.round(sw * k); cv.height = Math.round((ha + gap + hb) * k)
      const g2 = cv.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, cv.width, cv.height)
      g2.drawImage(img, x0, a.y0, sw, ha, 0, 0, sw * k, ha * k); g2.drawImage(img, x0, b.y0, sw, hb, 0, (ha + gap) * k, sw * k, hb * k)
      return cv.toDataURL('image/jpeg', 0.8)
    }
    return {
      rows: plan.items.map(it => ({ image: it.directions ? withDir(it.directions, it.question) : pic(it.question), options: it.options.map(b => crop(img, toOriginal(b, scale), 260, 0.74)) })),
      carry: plan.pending ? pic(plan.pending) : null,
    }
  } finally { URL.revokeObjectURL(url) }
}

export default function StripSplit({ file, onDone, onClose }) {
  const [state, setState] = useState({ phase: 'loading' })   // loading | ready | error
  const [divider, setDivider] = useState(null)               // x in work pixels, null = detected
  const [cut, setCut] = useState(null)                       // y in work pixels, null = detected
  const raw = useRef(null)                                   // { img, scale, w, h, lum }

  useEffect(() => {
    let dead = false
    loadImage(file).then(({ img, url }) => {
      const scale = Math.min(1, MAX_W / img.naturalWidth)
      const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale)
      const c = document.createElement('canvas'); c.width = w; c.height = h
      const g = c.getContext('2d', { willReadFrequently: true })
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h)
      const px = g.getImageData(0, 0, w, h).data, lum = new Uint8Array(w * h)
      for (let i = 0; i < w * h; i++) lum[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000
      raw.current = { img, url, scale, w, h, lum }
      if (!dead) setState({ phase: 'ready' })
    }).catch(e => { if (!dead) setState({ phase: 'error', msg: e.message }) })
    return () => { dead = true; if (raw.current?.url) URL.revokeObjectURL(raw.current.url) }
  }, [file])

  const plan = useMemo(() => {
    if (state.phase !== 'ready') return null
    const { lum, w, h } = raw.current
    return planSplit(lum, w, h, { dividerX: divider, cutY: cut })
  }, [state.phase, divider, cut])

  // small previews of the five pieces
  const previews = useMemo(() => {
    if (!plan) return null
    const { img, scale } = raw.current
    try { return { q: plan.question ? crop(img, toOriginal(plan.question, scale), 360, 0.7) : null, o: plan.options.map(b => crop(img, toOriginal(b, scale), 160, 0.7)) } } catch { return null }
  }, [plan])

  const apply = () => {
    const { img, scale } = raw.current
    const q = plan.question ? crop(img, toOriginal(plan.question, scale), 640, 0.82) : ''
    const opts = plan.options.map(b => crop(img, toOriginal(b, scale), 260, 0.74))
    onDone({ image: q, options: opts })
  }

  const { w, h } = raw.current || { w: 1, h: 1 }
  const pct = (v, total) => Math.round((v / total) * 100)
  const slider = { width: '100%' }
  return (
    <div role="dialog" aria-label="Split a strip picture" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(15,27,46,.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div onClick={e => e.stopPropagation()} style={{ width: 'min(640px,100%)', maxHeight: '92vh', overflow: 'auto', background: '#fff', borderRadius: '20px 20px 0 0', padding: 16, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <b style={{ fontSize: 16, flex: 1 }}>✂ Split strip → question + 4 options</b>
          <button type="button" className="px-btn ghost" onClick={onClose}>Close</button>
        </div>
        {state.phase === 'loading' && <div style={{ padding: 20, color: PX.sub }}>Reading the picture…</div>}
        {state.phase === 'error' && <div role="alert" style={{ padding: 12, color: PX.bad, fontWeight: 700 }}>{state.msg}</div>}
        {state.phase === 'ready' && plan && (
          <>
            <p style={{ margin: '0 0 10px', fontSize: 12.5, color: PX.sub, lineHeight: 1.5 }}>
              We looked for the line between the question and the options{plan.detected.divider ? ' (found)' : ' (not found — set it below)'} and for the printed (A)–(D) captions under the options{plan.detected.caption ? ' (found and removed)' : ' (none found)'}. The A–D labels are printed as text by the paper.
            </p>
            {previews?.q && (
              <div style={{ border: `1px solid ${PX.line}`, borderRadius: 12, padding: 8, marginBottom: 8, background: '#fafafa' }}>
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: PX.sub, marginBottom: 4 }}>Question figure</div>
                <img src={previews.q} alt="Question figure" style={{ maxWidth: '100%', maxHeight: 120, display: 'block', margin: '0 auto' }} />
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr))', gap: 6, marginBottom: 12 }}>
              {(previews?.o || []).map((u, i) => (
                <div key={i} style={{ border: `1px solid ${PX.line}`, borderRadius: 10, padding: 6, textAlign: 'center', background: '#fafafa' }}>
                  <img src={u} alt={`Option ${LABELS[i]}`} style={{ maxWidth: '100%', maxHeight: 90, display: 'block', margin: '0 auto 4px' }} />
                  <b style={{ fontSize: 13 }}>({LABELS[i]})</b>
                </div>
              ))}
            </div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 8 }}>
              Line between question and options · {pct(plan.divider, w)}% across
              <input type="range" min={5} max={90} step={1} value={pct(plan.divider, w)} onChange={e => setDivider(Math.round((+e.target.value / 100) * w))} style={slider} />
            </label>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, marginBottom: 12 }}>
              Cut off the printed captions below · {pct(plan.cut, h)}% down {plan.cut >= h ? '(nothing removed)' : ''}
              <input type="range" min={30} max={100} step={1} value={pct(plan.cut, h)} onChange={e => setCut(Math.round((+e.target.value / 100) * h))} style={slider} />
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="px-btn gold" style={{ flex: 1, minHeight: 46 }} onClick={apply}>Use these 5 pictures</button>
              <button type="button" className="px-btn ghost" onClick={() => { setDivider(null); setCut(null) }}>Reset</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
