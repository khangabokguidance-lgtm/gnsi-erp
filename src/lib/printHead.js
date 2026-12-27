// printHead.js — the institute's details and the "11 Years of Legacy" seal in the heading of the report cards and feedback forms (pure).
const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export const OFFICE_PHONES = '+91 76309 44831 · +91 98562 69094'
export const sealSrc = () => `${typeof location !== 'undefined' ? location.origin : ''}/brand/gnsi-11-years-seal.webp`

// `base` (System Settings) with the details saved in the module over it; an empty detail does not hide a filled one.
export const fullInstitute = (base, own) => ({ ...base, ...Object.fromEntries(Object.entries(own || {}).filter(([, v]) => String(v ?? '').trim())) })

// Name, tagline, address and contact lines; a detail that is not known is left out.
export function detailsHtml(institute) {
  const line = parts => { const s = parts.filter(Boolean).join('  •  '); return s ? `<p>${esc(s)}</p>` : '' }
  return `<div class="mid"><h1>${esc(institute.name || 'Guidance Navodaya & Sainik Institute')}</h1>
${institute.tagline ? `<p class="tag">${esc(institute.tagline)}</p>` : ''}${line([institute.address, institute.established && `Estd. ${institute.established}`])}
${line([institute.phone && `Phone: ${institute.phone}`])}${line([institute.website, institute.email])}</div>`
}
export const sealHtml = seal => (seal ? `<img class="legacy" src="${esc(seal)}" alt="11 Years of Legacy">` : '')
