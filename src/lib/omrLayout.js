// omrLayout.js — where every bubble of the OMR sheet is, in millimetres from the top-left of the page. Browser only.
// The sheet is laid out by CSS (omrSheet.js), so instead of repeating its sums here the sheet is drawn once, invisibly, and each bubble is measured.
// Every bubble carries data-k (n name · r roll · t test · s section · a answer) and data-v / data-q / data-c.
import { omrSheetsHtml } from './omrSheet.js'

const cache = new Map()

export function measureOmrLayout(opts) {
  const key = JSON.stringify({ s: opts.sections, o: opts.options, t: opts.testCount, g: opts.groups })
  if (cache.has(key)) return Promise.resolve(cache.get(key))
  return new Promise((resolve, reject) => {
    const f = document.createElement('iframe')
    f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;left:-9999px;top:0;width:900px;height:1200px;border:0;visibility:hidden'
    f.srcdoc = omrSheetsHtml({ ...opts, prefill: false, autoPrint: false, bookletSets: false, barcode: false }, [])
    f.onload = () => {
      try {
        const d = f.contentDocument, sheet = d.querySelector('.sheet'), r0 = sheet.getBoundingClientRect(), pxmm = r0.width / 210
        const bubbles = [...d.querySelectorAll('.b[data-k]')].map(el => {
          const r = el.getBoundingClientRect(), o = { k: el.dataset.k, v: el.dataset.v, x: (r.left + r.width / 2 - r0.left) / pxmm, y: (r.top + r.height / 2 - r0.top) / pxmm }
          if (el.dataset.q) o.q = Number(el.dataset.q); if (el.dataset.c) o.c = Number(el.dataset.c)
          return o
        })
        f.remove(); const layout = { bubbles }; cache.set(key, layout); resolve(layout)
      } catch (e) { f.remove(); reject(e) }
    }
    document.body.appendChild(f)
  })
}
