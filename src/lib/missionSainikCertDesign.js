// missionSainikCertDesign.js — the merit certificate design of the GNSI Mock Test Analyzer (navy & gold, tiered 1st/2nd/3rd/merit seal, marks strip, QR),
// used by Mission Sainik Results → Certificates. Builds A4-landscape certificate pages as HTML; the caller prints them (Save as PDF in the print window).
import QRCode from 'qrcode'

export const CERT_CSS = `.cert{
  --paper:#fdfaf1; --ink:#2a2620;
  width:297mm;height:210mm;position:relative;overflow:hidden;background:var(--paper);color:var(--ink);
  font-family:var(--f-body);-webkit-print-color-adjust:exact;print-color-adjust:exact;transform-origin:0 0;
}
.cert.p{--navy:#0a1431;--navy2:#16235a;--ivory:#ffffff;--gA:#8a6414;--gB:#e9cf86;--gC:#c39a3c;--ink:#2b2a30;background:#070d24;font-family:"Cormorant Garamond",Georgia,serif;color:var(--ink)}
.cert.p.t1{--tA:#8a6414;--tB:#f3dc92;--tC:#c39a3c}
.cert.p.t2{--tA:#59616c;--tB:#eef1f5;--tC:#9aa4af}
.cert.p.t3{--tA:#6b3518;--tB:#efb98c;--tC:#b06e3f}
.cert.p.tr{--tA:#1c2c5e;--tB:#a9b9ec;--tC:#5870c0}
.cert.p>svg.bg{position:absolute;inset:0;width:100%;height:100%}
.cert.p .inner{position:absolute;inset:15mm 22mm 14mm;display:flex;flex-direction:column;justify-content:space-between}
.cert.p .ctop{display:grid;grid-template-columns:1fr;align-items:center;min-height:22mm}
.cert.p .logo{position:absolute;left:-4mm;top:-4mm;width:54mm;height:52mm;object-fit:contain}
.cert.p .logo2{position:absolute;right:-4mm;top:-4mm;width:54mm;height:52mm;object-fit:contain}
.cert.p .logo-ph{position:absolute;left:0;top:0;width:20mm;height:20mm;border-radius:50%;background:var(--navy);box-shadow:0 0 0 .5mm var(--gC),0 0 0 1.2mm var(--ivory),0 0 0 1.6mm var(--gC);display:flex;align-items:center;justify-content:center;font:700 9pt "Cinzel",serif;color:var(--gB);letter-spacing:.1em}
.cert.p .org{text-align:center}
.cert.p .org .n{font:800 18pt/1.1 "Cinzel",serif;color:var(--navy);letter-spacing:.05em;white-space:nowrap}
.cert.p .org .p{font:700 10.5pt "Cinzel",serif;color:var(--gA);letter-spacing:.2em;margin-top:1.8mm}
.cert.p .org .s{font:italic 600 11pt "Cormorant Garamond",serif;color:#55525c;margin-top:1.4mm;letter-spacing:.06em}
.cert.p .head{text-align:center}
.cert.p .head .c{font:700 40pt/1 "Cinzel",serif;letter-spacing:.2em;color:var(--navy);padding-left:.2em;text-shadow:.4mm .4mm 0 rgba(195,154,60,.55)}
.cert.p .head .o{display:flex;align-items:center;justify-content:center;gap:3mm;margin-top:2.6mm}
.cert.p .head .o::before,.cert.p .head .o::after{content:"";width:34mm;height:.3mm;background:linear-gradient(90deg,transparent,var(--gC))}
.cert.p .head .o::after{background:linear-gradient(90deg,var(--gC),transparent)}
.cert.p .head .o span{display:block;padding:1.7mm 15mm 1.5mm 16.2mm;background:linear-gradient(90deg,var(--tA),var(--tC) 22%,var(--tB) 50%,var(--tC) 78%,var(--tA));clip-path:polygon(0 0,100% 0,95% 50%,100% 100%,0 100%,5% 50%);font:700 11.5pt "Cinzel",serif;letter-spacing:.5em;color:#0a1431;white-space:nowrap}
.cert.p .head .no{font:600 7.6pt "Cinzel",serif;letter-spacing:.22em;color:#6b6a72;margin-top:2.2mm}
.cert.p .head .no b{color:var(--navy);font-weight:700}
.nop .cert.p .bodyrow{grid-template-columns:1fr 44mm}
.cert.p .bodyrow{display:grid;grid-template-columns:44mm 1fr 44mm;gap:6mm;align-items:center}
.cert.p .cph{width:35mm;height:44mm;padding:1.5mm;border-radius:.8mm;background:linear-gradient(135deg,#8a6414,#f4e2a0 30%,#c39a3c 55%,#f4e2a0 78%,#8a6414);justify-self:center;position:relative;cursor:pointer;box-shadow:0 0 0 .7mm #fff,0 0 0 1.15mm #c39a3c,0 1.2mm 3mm rgba(10,20,49,.3)}
.cert.p .cph .in{width:100%;height:100%;border-radius:0;overflow:hidden;background:#ece6d2;display:flex;align-items:center;justify-content:center;border:.55mm solid #fff;outline:.25mm solid #8a6414;outline-offset:-.9mm}
.cert.p .cph img{width:100%;height:100%;object-fit:cover;object-position:50% 12%;filter:none}
.cert.p .cph .in:has(img)::after{content:'';position:absolute;inset:0;pointer-events:none;background:linear-gradient(160deg,rgba(255,255,255,.14),rgba(255,255,255,0) 32%)}
.cert.p .cph .ini{font:700 18pt "Cinzel",serif;color:#a0a4b3}
.cert.p .cph .hint{position:absolute;left:-4mm;right:-4mm;bottom:-5mm;text-align:center;font:500 6.5pt "Inter",sans-serif;color:#8a867a}
.cert.p .pmid{text-align:center;min-width:0;display:block;width:auto;flex:none}
.cert.p .pre{font:italic 500 12.5pt "Cormorant Garamond",serif;color:#55525c;letter-spacing:.06em}
.cert.p .nm{font:400 39pt/1.12 "Great Vibes","Brush Script MT",cursive;color:var(--navy);white-space:nowrap;margin-top:.5mm;word-spacing:.18em}
.cert.p .rule{height:auto;display:flex;align-items:center;gap:2mm;margin:.5mm auto 3mm;width:88%}
.cert.p .rule i{flex:1;height:.3mm;background:linear-gradient(90deg,transparent,var(--gC))}
.cert.p .rule i:last-child{background:linear-gradient(90deg,var(--gC),transparent)}
.cert.p .rule b{width:2mm;height:2mm;background:var(--gC);transform:rotate(45deg)}
.cert.p .ach{font:500 13.4pt/1.5 "Cormorant Garamond",serif;color:#37353d;max-width:150mm;margin:0 auto;text-wrap:balance}
.cert.p .ach b{font-weight:700;color:var(--navy)}
.cert.p .ach .pos{font-weight:700;color:var(--gA)}
.cert.p .seal{width:43mm;height:46.6mm;justify-self:center}
.cert.p .marks{display:grid;grid-template-columns:repeat(4,1fr) 1.2fr 1fr;border-top:.3mm solid var(--gC);border-bottom:.3mm solid var(--gC)}
.cert.p .marks div{padding:1.7mm 1mm 1.5mm;text-align:center;border-right:.2mm solid rgba(195,154,60,.55)}
.cert.p .marks div:last-child{border-right:0}
.cert.p .marks .k{display:block;font:700 6.2pt "Cinzel",serif;letter-spacing:.18em;text-transform:uppercase;color:#7a7568}
.cert.p .marks .v{display:block;font:700 13pt "Cinzel",serif;color:var(--navy);font-variant-numeric:tabular-nums}
.cert.p .marks .v small{font:600 7pt "Cinzel",serif;color:#8a867a}
.cert.p .marks .cbar{display:block;height:1mm;margin:1.2mm 3mm 0;background:#ebe7da;border-radius:1mm;overflow:hidden}
.cert.p .marks .cbar b{display:block;height:100%;background:linear-gradient(90deg,var(--tA),var(--tB),var(--tC))}
.cert.p .marks em{display:block;font:italic 600 7.4pt "Cormorant Garamond",serif;color:#6b6a72;margin-top:.8mm}
.cert.p .marks .hl em{color:var(--gB)}
.cert.p .marks .hl{background:var(--navy);border-right-color:var(--navy)}
.cert.p .marks .hl .k{color:var(--gB)}.cert.p .marks .hl .v{color:#fff}.cert.p .marks .hl .v small{color:var(--gB)}
.cert.p .closing{display:flex;align-items:center;justify-content:center;gap:4mm;font:italic 500 10.2pt "Cormorant Garamond",serif;color:#55525c;letter-spacing:.04em}
.cert.p .closing i{width:2.2mm;height:2.2mm;background:var(--gC);transform:rotate(45deg);flex:none}
.cert.p .closing u{text-decoration:none;color:var(--gA);font-weight:700}
.cert.p .vf{font:700 5.8pt "Cinzel",serif;letter-spacing:.25em;color:var(--gA)}
.cert.p .cph .ctag{position:absolute;left:50%;bottom:-3.4mm;transform:translateX(-50%);white-space:nowrap;font:700 6.6pt "Cinzel",serif;letter-spacing:.16em;color:var(--tB);background:var(--navy);padding:1.1mm 3.4mm;border-radius:5mm;box-shadow:0 0 0 .35mm var(--tC),0 0 0 .9mm #fff}
.cert.p .cph .in{position:relative}
.cert.p.ink{background:#fff}
.cert.p.ink .marks .hl{background:#eaeefa;border-right-color:rgba(195,154,60,.55);border-left:.5mm solid var(--navy)}
.cert.p.ink .marks .hl .k,.cert.p.ink .marks .hl em,.cert.p.ink .marks .hl .v small{color:var(--gA)}
.cert.p.ink .marks .hl .v{color:var(--navy)}
.cert.p.ink .cph .ctag{background:#eaeefa;color:var(--navy);box-shadow:0 0 0 .35mm var(--gC)}
.cert.p.ink .logo-ph{background:#fff;color:var(--navy)}
.cert.p .cph .in .hint{position:absolute;left:50%;transform:translateX(-50%);bottom:5.5mm;top:auto;right:auto;white-space:nowrap;font:600 6.3pt 'Inter',sans-serif;letter-spacing:.06em;color:#0a1431;background:linear-gradient(90deg,#c39a3c,#f4e2a0,#c39a3c);padding:.7mm 2.6mm;border-radius:4mm}
.cert.p .foot{display:grid;grid-template-columns:1fr auto 1fr;align-items:end;gap:6mm}
.cert.p .s2{display:flex;flex-direction:column;align-items:center;width:60mm;text-align:center}
.cert.p .s2:last-child{justify-self:end}
.cert.p .s2 .img{height:12mm;display:flex;align-items:flex-end;justify-content:center}
.cert.p .s2 .img img{max-height:12mm;max-width:50mm}
.cert.p .s2 .ln{width:100%;height:.3mm;background:linear-gradient(90deg,transparent,var(--gC) 20%,var(--gC) 80%,transparent);margin:1mm 0 1.4mm}
.cert.p .s2 .nmx{font:700 8.4pt "Cinzel",serif;letter-spacing:.12em;color:var(--navy);text-transform:uppercase}
.cert.p .s2 .ttl{font:italic 600 9pt "Cormorant Garamond",serif;color:#55525c}
.cert.p .qr{display:flex;flex-direction:column;align-items:center;gap:1.2mm}
.cert.p .qr .box{padding:1.2mm;border:.35mm solid var(--gC);outline:.25mm solid var(--gC);outline-offset:.7mm;background:#fff}
.cert.p .qr svg{width:19mm;height:19mm;display:block}
.cert.p .qr .dt{font:600 7pt "Cinzel",serif;letter-spacing:.16em;color:#6b6a72;white-space:nowrap}
.cert.p .qr .dt b{color:var(--navy)}
.cert{--f-display:"Cinzel",Georgia,serif;--f-body:"Cormorant Garamond",Georgia,serif;--f-script:"Great Vibes",cursive;--f-ui:"Inter",sans-serif;line-height:1.2}
.cert.p>img.bg{position:absolute;inset:0;width:100%;height:100%;display:block}
.cert.p.nophoto .bodyrow{grid-template-columns:1fr 44mm}
`

const ORD = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]) }
const WORD = { 1: 'First', 2: 'Second', 3: 'Third' }
const TIER = { 1: { cls: 't1', w2: 'of Excellence' }, 2: { cls: 't2', w2: 'of Excellence' }, 3: { cls: 't3', w2: 'of Excellence' }, r: { cls: 'tr', w2: 'of Merit' } }
const COL = { t1: ['#13233f', '#7a5a12', '#f5df92', '#b98b2b', '#c99a33'], t2: ['#1e2836', '#4a525c', '#f6f8fa', '#98a2ad', '#8d97a3'], t3: ['#3a1c12', '#5e2c12', '#f3c196', '#a7653a', '#b06e3f'], tr: ['#103a2e', '#7a5a12', '#f5df92', '#b98b2b', '#c99a33'], tm: ['#0d3aa9', '#7a5a12', '#f5df92', '#b98b2b', '#c99a33'] }
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmt = v => (Math.round(v * 100) / 100).toString()
const titleCase = s => String(s || '').toLowerCase().replace(/\b([a-z])/g, m => m.toUpperCase())
const initials = n => String(n || '').split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('')

function grad(id, cls) { const [, m1, m2, m3] = COL[cls]; return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m1}"/><stop offset=".25" stop-color="${m3}"/><stop offset=".48" stop-color="${m2}"/><stop offset=".66" stop-color="${m3}"/><stop offset="1" stop-color="${m1}"/></linearGradient>` }
let uid = 0

// the page background (ivory panel, gold waves, rosette, corners, running text around the border)
export function buildBackground(SER, ink = false) {
  const G = '<linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a6414"/><stop offset=".3" stop-color="#e9cf86"/><stop offset=".55" stop-color="#c39a3c"/><stop offset=".8" stop-color="#f4e2a0"/><stop offset="1" stop-color="#8a6414"/></linearGradient>'
  const sin = Math.sin, PI = Math.PI; let waves = ''
  for (let k = 0; k < 3; k++) {
    const ph = k * 2 * PI / 3; let a = '', b = '', c = '', d = ''
    for (let x = 3.6, i = 0; x <= 293.4; x += .7, i++) { const o = 1.3 * sin(2 * PI * x / 9 + ph); a += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + (3.7 + o).toFixed(2); b += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + (206.3 + o).toFixed(2) }
    for (let y = 3.6, i = 0; y <= 206.4; y += .7, i++) { const o = 1.3 * sin(2 * PI * y / 9 + ph); c += (i ? 'L' : 'M') + (3.7 + o).toFixed(2) + ' ' + y.toFixed(1); d += (i ? 'L' : 'M') + (293.3 + o).toFixed(2) + ' ' + y.toFixed(1) }
    waves += `<path d="${a}"/><path d="${b}"/><path d="${c}"/><path d="${d}"/>`
  }
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const hypo = (R, r, dd, n, op) => { let s = ''; const T = PI * 2 * r / gcd(R, r); for (let i = 0; i <= n; i++) { const t = i / n * T; s += (i ? 'L' : 'M') + (148.5 + (R - r) * Math.cos(t) + dd * Math.cos((R - r) / r * t)).toFixed(1) + ' ' + (106 + (R - r) * Math.sin(t) - dd * Math.sin((R - r) / r * t)).toFixed(1) } return `<path d="${s}" opacity="${op}"/>` }
  const rose = hypo(60, 13, 34, 2600, .22) + hypo(48, 11, 26, 2200, .16) + hypo(36, 7, 20, 1600, .2)
  const corner = '<g id="pc" transform="translate(-4.8 -4.8)" fill="none" stroke="url(#pg)" stroke-width=".5"><path d="M15 15 h14 M15 15 v14" stroke-width="1.1"/><path d="M19 19 h7 q3 0 3 3 M19 19 v7 q0 3 3 3"/><path d="M15 15 l3.4 3.4 l-3.4 3.4 l-3.4 -3.4z" fill="url(#pg)" transform="translate(3 0)"/></g>'
  const fill = ink ? '<defs><linearGradient id="ib" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#dfe5f6"/><stop offset=".5" stop-color="#f1f4fb"/><stop offset="1" stop-color="#dfe5f6"/></linearGradient></defs><rect width="297" height="210" fill="url(#ib)"/>' : '<rect width="297" height="210" fill="url(#pn)"/>'
  const run = `${'GUIDANCE NAVODAYA &amp; SAINIK INSTITUTE · KHANGABOK · ' + esc(SER).toUpperCase() + ' · EXCELLENCE · DISCIPLINE · DEDICATION · '}`.repeat(8)
  return `<svg xmlns="http://www.w3.org/2000/svg" class="bg" viewBox="0 0 297 210" preserveAspectRatio="none"><defs>${G}<radialGradient id="pn" cx=".5" cy=".5" r=".75"><stop offset="0" stop-color="#1a2a6c"/><stop offset="1" stop-color="#070d24"/></radialGradient><radialGradient id="pglow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#e9cf86" stop-opacity=".28"/><stop offset="1" stop-color="#e9cf86" stop-opacity="0"/></radialGradient><path id="pmt" d="M11.3 11.35 H285.7 V198.65 H11.3 Z"/><radialGradient id="pi" cx=".5" cy=".45" r=".7"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#ffffff"/></radialGradient></defs>
  ${fill}
  <g fill="none" stroke="url(#pg)" stroke-width=".2" opacity=".75">${waves}</g>
  <rect x="1.2" y="1.2" width="294.6" height="207.6" fill="none" stroke="url(#pg)" stroke-width=".5"/>
  <rect x="6.8" y="6.8" width="283.4" height="196.4" fill="#ffffff" stroke="url(#pg)" stroke-width=".9"/>
  <ellipse cx="148.5" cy="98" rx="95" ry="20" fill="url(#pglow)"/><g fill="none" stroke="#c39a3c" stroke-width=".13">${rose}</g>
  <rect x="10.2" y="10.2" width="276.6" height="189.6" fill="none" stroke="url(#pg)" stroke-width=".55"/>
  <rect x="11.6" y="11.6" width="273.8" height="186.8" fill="none" stroke="#c39a3c" stroke-width=".2"/>
  <text font-family="Cinzel,serif" font-size="1.05" font-weight="600" letter-spacing=".32" fill="#a77f26"><textPath href="#pmt">${run}</textPath></text>
  ${corner}<use href="#pc" transform="translate(297 0) scale(-1 1)"/><use href="#pc" transform="translate(0 210) scale(1 -1)"/><use href="#pc" transform="translate(297 210) scale(-1 -1)"/>
  </svg>`
}

// the rosette seal: "1ST POSITION" for the top three, the rank number for the rest
function seal(cls, rank, isTop, sealTop, sealYear) {
  const id = 's2' + (uid++), rg = 'r2' + id, ta = 'ta' + id, tb = 'tb' + id; const [d, m1, m2, m3] = COL[cls]
  let pts = ''; const N = 44; for (let i = 0; i < N * 2; i++) { const a = i / (N * 2) * Math.PI * 2 - Math.PI / 2; const r = i % 2 ? 45.5 : 49.5; pts += (50 + r * Math.cos(a)).toFixed(2) + ',' + (50 + r * Math.sin(a)).toFixed(2) + ' ' }
  const big = isTop ? ORD(rank).toUpperCase() : String(rank)
  let leaves = ''; for (let i = 0; i < 9; i++) { const a = 30 + i * 12.5; const rad = a * Math.PI / 180; for (const sd of [1, -1]) { const cx = 50 + sd * 55 * Math.sin(rad), cy = 50 + 55 * Math.cos(rad); const rot = sd * (90 - a) + sd * -22; leaves += `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="2.3" ry="5.6" transform="rotate(${rot.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})" fill="url(#${id})" stroke="${m1}" stroke-width=".25"/>` } }
  return `<svg class="seal" viewBox="-9 -4 118 128"><defs>${grad(id, cls)}
   <radialGradient id="${rg}" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="${m2}"/><stop offset=".5" stop-color="${m3}"/><stop offset="1" stop-color="${m1}"/></radialGradient>
   <path id="${ta}" d="M13.5 50 a36.5 36.5 0 0 1 73 0"/><path id="${tb}" d="M11.5 50 a38.5 38.5 0 0 0 77 0"/></defs>
   ${leaves}
   <path d="M33 80 L24 120 L36 111 L44 121 L50 86Z" fill="#0a1431"/><path d="M67 80 L76 120 L64 111 L56 121 L50 86Z" fill="#0a1431"/>
   <path d="M33 80 L24 120 L36 111 L44 121 L50 86Z M67 80 L76 120 L64 111 L56 121 L50 86Z" fill="none" stroke="url(#${id})" stroke-width=".8"/>
   <polygon points="${pts}" fill="url(#${rg})" stroke="${m1}" stroke-width=".5"/>
   <circle cx="50" cy="50" r="41.2" fill="none" stroke="${m1}" stroke-width=".9" opacity=".7"/><circle cx="50" cy="50" r="40.2" fill="none" stroke="${m2}" stroke-width=".7"/>
   <circle cx="50" cy="50" r="32.8" fill="none" stroke="${m1}" stroke-width=".9" opacity=".7"/><circle cx="50" cy="50" r="33.8" fill="none" stroke="${m2}" stroke-width=".7"/>
   <circle cx="50" cy="50" r="32" fill="#0a1431"/><circle cx="50" cy="50" r="29.6" fill="none" stroke="url(#${id})" stroke-width=".6"/><circle cx="50" cy="50" r="27.8" fill="none" stroke="url(#${id})" stroke-width=".3" stroke-dasharray=".9 1.3"/>
   <text font-family="Cinzel,serif" font-size="4.6" font-weight="700" letter-spacing="1.3" fill="${d}"><textPath href="#${ta}" startOffset="50%" text-anchor="middle">${esc(sealTop)}</textPath></text>
   <text font-family="Cinzel,serif" font-size="4.6" font-weight="700" letter-spacing="1.6" fill="${d}"><textPath href="#${tb}" startOffset="50%" text-anchor="middle">★ ${esc(sealYear)} ★</textPath></text>
   <text x="50" y="${isTop ? 56 : 58.5}" text-anchor="middle" font-family="Cinzel,serif" font-weight="800" font-size="${isTop ? 17 : big.length > 1 ? 20 : 25}" fill="${m2}">${big}</text>
   <text x="50" y="${isTop ? 64.5 : 67}" text-anchor="middle" font-family="Cinzel,serif" font-weight="600" font-size="4.2" letter-spacing="1.6" fill="${m3}">${isTop ? 'POSITION' : 'RANK'}</text></svg>`
}

async function qrSvg(text) {
  try { return (await QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0a1a4d', light: '#0000' } })).replace(/<\?xml[^>]*>/, '') } catch { return '' }
}

const svgUrl = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)

// One certificate page.
// w: { rank, name, gcc, batch, pct, total, max, count, subjects: [{ label, mark, max }] }
// o: { label (the test), series, addr, date, certNo, sigs: [{ title, name }], ink, base }
export async function certificatePage(w, o) {
  const isTop = w.rank <= 3, tier = isTop ? TIER[w.rank] : TIER.r, cls = tier.cls
  const posText = isTop ? WORD[w.rank] + ' Position' : 'Rank ' + w.rank
  const disp = titleCase(w.name), nameSz = disp.length > 24 ? 28 : disp.length > 18 ? 33 : 39
  const base = o.base || '', date = o.date || ''
  const qr = await qrSvg(['GNSI CERTIFICATE ' + o.certNo, disp, w.batch, o.label, `${w.total}/${w.max} (${w.pct}%)`, posText + (w.count ? ' of ' + w.count : ''), 'Issued ' + date].filter(Boolean).join('\n'))
  const subs = w.subjects || []
  const sig = s => `<div class="s2"><div class="img"></div><div class="ln"></div>${s?.name ? `<div class="nmx">${esc(s.name)}</div>` : ''}<div class="ttl">${esc(s?.title || '')}</div></div>`
  const ach = `for ${isTop ? 'outstanding' : 'commendable'} performance and securing ${isTop ? 'the ' : ''}<b class="pos">${posText}</b>${w.count ? ` among ${w.count} students` : ''}${w.batch ? ` of the <b>${esc(w.batch)}</b> batch` : ''} in <b>${esc(o.label)}</b>, with a total score of <b>${fmt(w.total)} out of ${fmt(w.max)}</b>.`
  return `<div class="cert p ${cls}${o.ink ? ' ink' : ''} nophoto"><img class="bg" alt="" src="${svgUrl(buildBackground(o.series || o.label, o.ink))}">
<div class="inner">
 <div class="ctop"><img class="logo" src="${base}/cert/logo.webp" alt=""><img class="logo2" src="${base}/cert/logo2.webp" alt=""><div class="org"><div class="n">GUIDANCE NAVODAYA &amp; SAINIK INSTITUTE</div><div class="p">${esc(String(o.addr || '').toUpperCase())}</div><div class="s">${esc(o.series || o.label)}</div></div><div></div></div>
 <div class="head"><div class="c">CERTIFICATE</div><div class="o"><span>${tier.w2.toUpperCase()}</span></div><div class="no">CERTIFICATE NO. &nbsp;<b>${esc(o.certNo)}</b></div></div>
 <div class="bodyrow"><div class="pmid"><div class="pre">This certificate is proudly presented to</div><div class="nm" style="font-size:${nameSz}pt">${esc(disp)}</div><div class="rule"><i></i><b></b><i></i></div><div class="ach">${ach}</div></div>
 ${seal(isTop ? cls : 'tm', w.rank, isTop, o.sealTop || 'MISSION SAINIK', o.sealYear || '2027')}</div>
 <div class="marks" style="grid-template-columns:repeat(${Math.max(subs.length, 1)},1fr) 1.2fr 1fr">${subs.map(x => `<div><span class="k">${esc(x.label)}</span><span class="v">${fmt(x.mark)}<small> / ${fmt(x.max)}</small></span><i class="cbar"><b style="width:${x.max ? Math.min(100, Math.round(x.mark / x.max * 100)) : 0}%"></b></i></div>`).join('')}<div class="hl"><span class="k">Total Marks</span><span class="v">${fmt(w.total)}<small> / ${fmt(w.max)}</small></span><em>${w.pct}% scored</em></div><div class="hl"><span class="k">Rank</span><span class="v">${w.rank}<small>${w.count ? ' / ' + w.count : ''}</small></span><em>${isTop ? posText : w.count ? 'Top ' + Math.ceil(w.rank / w.count * 100) + '%' : 'Merit'}</em></div></div>
 <div class="closing"><i></i><span>Awarded in recognition of <u>dedication</u>, <u>discipline</u> and the pursuit of <u>excellence</u></span><i></i></div>
 <div class="foot">${sig(o.sigs?.[0])}<div class="qr"><div class="vf">SCAN TO VERIFY</div><div class="box">${qr}</div><div class="dt">ISSUED &nbsp;<b>${esc(date.toUpperCase())}</b></div></div>${sig(o.sigs?.[1])}</div>
</div></div>`
}

export const CERT_FONTS = 'https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800;900&family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=Great+Vibes&display=swap'

// A whole printable document: one A4-landscape page per certificate.
export function certificateDocument(pages, title) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><link href="${CERT_FONTS}" rel="stylesheet">
<style>@page{size:A4 landscape;margin:0}html,body{margin:0;padding:0;background:#fff}${CERT_CSS}
.cert{page-break-after:always;break-after:page}.cert:last-child{page-break-after:auto;break-after:auto}
@media screen{body{background:#555;padding:12px}.cert{margin:0 auto 12px;box-shadow:0 6px 24px rgba(0,0,0,.4)}}</style></head><body>${pages.join('')}</body></html>`
}
