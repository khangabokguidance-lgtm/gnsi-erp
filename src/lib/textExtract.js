// textExtract.js — read the text out of a PDF, a photo or a text file.
//   • PDF pages that carry real text are read straight from the PDF (free, exact).
//   • Pages that are only a picture (scans, CamScanner, Word-pasted pictures) are sent to the AI reader (/api/gemini with the
//     page image) and come back as text. The AI call is optional: without it those pages come back empty and are reported.
// groupItems / needsOcr / cleanOcr are pure and tested in node; the canvas and network work sits in the async functions.

// pdf.js text items → lines of text. Items on the same baseline (within `tol` units) join into one line, left to right,
// with a space where there is a visible gap; lines read top to bottom.
export function groupItems(items, tol = 3) {
  const rows = []
  for (const it of items || []) {
    const s = String(it?.str ?? '')
    if (!s.trim() || !Array.isArray(it.transform)) continue
    const x = it.transform[4], y = it.transform[5], w = it.width || 0
    const row = rows.find(r => Math.abs(r.y - y) <= tol)
    if (row) row.parts.push({ x, w, s }); else rows.push({ y, parts: [{ x, w, s }] })
  }
  return rows.sort((a, b) => b.y - a.y).map(r => {
    r.parts.sort((a, b) => a.x - b.x)
    let line = '', end = null
    for (const p of r.parts) {
      line += (end !== null && p.x - end > 1.5 && !/\s$/.test(line) && !/^\s/.test(p.s) ? ' ' : '') + p.s
      end = p.x + p.w
    }
    return line.replace(/\s+/g, ' ').trim()
  }).filter(Boolean).join('\n')
}

// A page with almost no text is a picture page.
export const needsOcr = (text, min = 25) => String(text || '').replace(/\s+/g, '').length < min

// AI replies sometimes wrap the text in a code fence or add a lead-in line.
export function cleanOcr(t) {
  return String(t || '').replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '')
    .replace(/^(?:here(?:'s| is)[^\n]*|the (?:text|transcription)[^\n]*):?\s*\n/i, '').trim()
}

export const OCR_PROMPT = 'Transcribe ALL the text on this exam page exactly as printed, in reading order, one line per printed line. '
  + 'Keep question numbers and option labels (A)-(D). Where a question has Venn-diagram options, write each option on its own line as '
  + '"(A) <short description>", e.g. "(A) Three concentric circles". Where a figure cannot be written as text put [figure]. '
  + 'Return only the transcription, no commentary.'

const MAX_W = 1500   // keeps a page JPEG well under the 3 MB the AI endpoint accepts
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob) })

// → text, via the AI reader. `authFetch` is passed in so this file stays free of app imports.
export async function ocrBlob(blob, authFetch) {
  const res = await authFetch('/api/gemini', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: OCR_PROMPT, images: [{ mimeType: 'image/jpeg', data: await b64(blob) }] }),
  })
  const data = await res.json()
  if (data.error) throw new Error(data.error)
  return cleanOcr(data.text)
}

const canvasJpeg = c => new Promise(r => c.toBlob(r, 'image/jpeg', 0.85))
function newCanvas(w, h) {
  const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h)
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  return [c, g]
}

// PDF → { pages: [{ n, text, source: 'text'|'ocr'|'empty', error? }], text, ocrPages, emptyPages }
export async function extractPdfText(file, { authFetch, onPage } = {}) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise, pages = []
  for (let n = 1; n <= pdf.numPages; n++) {
    onPage?.(n, pdf.numPages)
    const page = await pdf.getPage(n)
    let text = groupItems((await page.getTextContent()).items), source = 'text', error
    if (needsOcr(text)) {
      source = 'empty'; text = ''
      if (authFetch) {
        try {
          const base = page.getViewport({ scale: 1 }), k = Math.min(3, MAX_W / base.width), vp = page.getViewport({ scale: k })
          const [c, g] = newCanvas(vp.width, vp.height)
          await page.render({ canvasContext: g, viewport: vp }).promise
          text = await ocrBlob(await canvasJpeg(c), authFetch)
          source = text ? 'ocr' : 'empty'
        } catch (e) { error = e.message }
      }
    }
    pages.push({ n, text, source, ...(error ? { error } : {}) })
    page.cleanup()
  }
  await pdf.destroy()
  return summarise(pages)
}

export async function extractImageText(file, { authFetch } = {}) {
  if (!authFetch) return summarise([{ n: 1, text: '', source: 'empty', error: 'Reading a photo needs the AI reader' }])
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, MAX_W / bmp.width)
    const [c, g] = newCanvas(bmp.width * k, bmp.height * k)
    g.drawImage(bmp, 0, 0, c.width, c.height)
    const blob = await canvasJpeg(c)
    const text = await ocrBlob(blob, authFetch)
    return summarise([{ n: 1, text, source: text ? 'ocr' : 'empty' }])
  } catch (e) { return summarise([{ n: 1, text: '', source: 'empty', error: e.message }]) }
}

export function summarise(pages) {
  return {
    pages, text: pages.map(p => p.text).filter(Boolean).join('\n\n'),
    ocrPages: pages.filter(p => p.source === 'ocr').length, emptyPages: pages.filter(p => p.source === 'empty').length,
  }
}

// Any file: PDF, picture, or plain text/CSV.
export async function extractText(file, opts = {}) {
  const name = file?.name || '', type = file?.type || ''
  if (/\.pdf$/i.test(name) || type === 'application/pdf') return extractPdfText(file, opts)
  if (/^image\//.test(type) || /\.(jpe?g|png|webp)$/i.test(name)) return extractImageText(file, opts)
  if (/^text\//.test(type) || /\.(txt|md|csv)$/i.test(name)) return summarise([{ n: 1, text: String(await file.text()).trim(), source: 'text' }])
  throw new Error('Choose a PDF, a photo (JPG/PNG/WebP) or a text file')
}
