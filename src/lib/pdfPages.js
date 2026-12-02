// Turn PDF files into one picture per page, so a scanned PDF (CamScanner etc.) can go
// through the same figure-page readers as a photo. Pictures pass through unchanged.
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export const isPdf = f => /\.pdf$/i.test(f?.name || '') || f?.type === 'application/pdf'

export async function pdfToPageFiles(file, { maxWidth = 1700, onPage } = {}) {
  const pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerSrc
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise, out = []
  const stem = (file.name || 'page').replace(/\.pdf$/i, '')
  for (let n = 1; n <= pdf.numPages; n++) {
    onPage?.(n, pdf.numPages)
    const page = await pdf.getPage(n), base = page.getViewport({ scale: 1 })
    const vp = page.getViewport({ scale: Math.min(3, maxWidth / base.width) })
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height)
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
    await page.render({ canvasContext: g, viewport: vp }).promise
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9))
    out.push(new File([blob], `${stem}-p${String(n).padStart(3, '0')}.jpg`, { type: 'image/jpeg' }))
    page.cleanup()
  }
  await pdf.destroy()
  return out
}

// Files from an <input>: every PDF becomes its pages, in order; pictures stay as they are.
export async function expandPdfs(files, onPage) {
  const out = []
  for (const f of files) { if (isPdf(f)) out.push(...await pdfToPageFiles(f, { onPage })); else out.push(f) }
  return out
}
