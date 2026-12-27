// printHead.js — the institute's details and the "11 Years of Legacy" logo in the heading of the report cards and feedback forms (pure).
const esc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export const OFFICE_PHONES = '+91 76309 44831 · +91 98562 69094'

// `base` (System Settings) with the details saved in the module over it; an empty detail does not hide a filled one.
export const fullInstitute = (base, own) => ({ ...base, ...Object.fromEntries(Object.entries(own || {}).filter(([, v]) => String(v ?? '').trim())) })

// Name, tagline, address and contact lines; a detail that is not known is left out.
export function detailsHtml(institute) {
  const line = parts => { const s = parts.filter(Boolean).join('  •  '); return s ? `<p>${esc(s)}</p>` : '' }
  return `<div class="mid"><h1>${esc(institute.name || 'Guidance Navodaya & Sainik Institute')}</h1>
${institute.tagline ? `<p class="tag">${esc(institute.tagline)}</p>` : ''}${line([institute.address, institute.established && `Estd. ${institute.established}`])}
${line([institute.phone && `Phone: ${institute.phone}`])}${line([institute.website, institute.email])}</div>`
}
// “11 Years of Legacy” in lines and coloured text, without solid areas, so that it prints sharp and uses little ink.
export const LEGACY_LOGO = `<svg class="legacy" viewBox="0 0 120 120" role="img" aria-label="11 Years of Legacy, 2016 to 2027"><path d="M60 2C74 9 90 12 108 12V58C108 88 88 107 60 118C32 107 12 88 12 58V12C30 12 46 9 60 2Z" fill="none" stroke="#0f2d5e" stroke-width="2.4"/><path d="M60 7.5C74 14 89 16.5 103.5 16.7V58C103.5 85 86 102.500 60 113C34 102.500 16.500 85 16.500 58V16.700C31 16.500 46 14 60 7.500Z" fill="none" stroke="#b8923a" stroke-width="1"/>
<path fill="#b8923a" d="M60.0 15.0L61.2 18.3L64.8 18.5L62.0 20.6L62.9 24.0L60.0 22.1L57.1 24.0L58.0 20.6L55.2 18.5L58.8 18.3Z"/><path fill="#b8923a" d="M46.0 19.0L46.7 21.0L48.9 21.1L47.2 22.4L47.8 24.4L46.0 23.3L44.2 24.4L44.8 22.4L43.1 21.1L45.3 21.0Z"/><path fill="#b8923a" d="M74.0 19.0L74.7 21.0L76.9 21.1L75.2 22.4L75.8 24.4L74.0 23.3L72.2 24.4L72.8 22.4L71.1 21.1L73.3 21.0Z"/>
<text x="60" y="64" text-anchor="middle" font-size="48" fill="#0f2d5e" font-family="Fraunces,Georgia,serif" font-weight="700">11</text>
<path d="M20 69H100M29 87H91" stroke="#b8923a" stroke-width="1.2"/><text x="60" y="81.500" text-anchor="middle" font-size="9.500" fill="#a61b1b" font-family="Inter,Arial,sans-serif" font-weight="800" textLength="72" lengthAdjust="spacingAndGlyphs">YEARS OF LEGACY</text>
<text x="60" y="97.500" text-anchor="middle" font-size="8" fill="#0f2d5e" font-family="Inter,Arial,sans-serif" font-weight="800">2016–2027</text></svg>`
