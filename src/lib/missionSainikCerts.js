// Merit certificates for Mission Sainik mock tests: one A4-landscape page per winner, in the GNSI Mock Test Analyzer's navy & gold design.
// The pages open in a print window (choose "Save as PDF" there for a file).
import { certificatePage, certificateDocument } from './missionSainikCertDesign'

export const ordinal = n => { const v = n % 100; return n + (['th', 'st', 'nd', 'rd'][(v - 20) % 10] || ['th', 'st', 'nd', 'rd'][v] || 'th') }

// items: [{ rank, name, gcc, batch, pct, total, max, count?, subjects?: [{ label, mark, max }] }]; label: what the merit is for, e.g. "Pre Mock Test 2027 · PMT-05".
// opts: { series, addr, signatures: [{ title, name }], sealYear }. Must be called straight from a click, so the print window is not blocked.
export async function downloadSainikCertificates(items, label, fileName, onProgress, opts = {}) {
  const w = window.open('', '_blank')
  if (!w) throw new Error('The print window was blocked — allow pop-ups for this site and try again.')
  w.document.write('<p style="font:16px sans-serif;padding:24px">Making certificates…</p>')
  try {
    const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    const sigs = opts.signatures || [{ title: 'Class Teacher' }, { title: 'Principal' }]
    const pages = []
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      onProgress?.(i + 1, items.length)
      pages.push(await certificatePage(it, {
        label, series: opts.series || label, addr: opts.addr || '', date, sigs, sealYear: opts.sealYear, base: window.location.origin,
        certNo: `GNSI/MS/${String(it.rank).padStart(2, '0')}/${it.gcc || String(it.name).replace(/\W+/g, '').slice(0, 8)}`.slice(0, 60),
      }))
    }
    w.document.open(); w.document.write(certificateDocument(pages, fileName.replace(/\.pdf$/i, '').replace(/_/g, ' '))); w.document.close()
    // wait for the fonts and the pictures, then open the print dialog
    const ready = async () => { try { await Promise.race([w.document.fonts.ready, new Promise(r => setTimeout(r, 4000))]); await Promise.all([...w.document.images].map(im => (im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r })))) } catch { /* print anyway */ } }
    w.addEventListener('load', async () => { await ready(); w.focus(); w.print() })
  } catch (e) { try { w.close() } catch { /* ignore */ } throw e }
}
