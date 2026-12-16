// missionSainikPaperCss.js — the "exam book" print styles of a Mission Sainik paper (two columns, section ribbons, bold numbers,
// options 4-up / 2-up / stacked) and the on-screen A4 preview. Shared by the Paper Builder and the Study Material Bank, so both print alike.
export const cssStr = v => String(v ?? '').replace(/[\\"]/g, m => '\\' + m).replace(/[\r\n]+/g, ' ')

// pc: the paper config (mergePaperConfig); F: the font stack; runHead: the running header text.
export function bookCss(pc, F, runHead) {
  const rule = '.5pt solid #b9c0cf'
  return `@page{size:A4;margin:13mm 10mm 12mm 10mm;marks:none;
@top-left{content:"";border-bottom:${rule}}@top-center{content:"${cssStr(runHead)}";font:700 7.2pt ${F};letter-spacing:.16em;color:#4a5366;white-space:nowrap;border-bottom:${rule};vertical-align:bottom;padding-bottom:2mm}@top-right{content:"";border-bottom:${rule}}
@bottom-left{content:"${cssStr(pc.brand?.footer?.trim() || '')}";font:600 7.6pt ${F};color:#4a5366;border-top:${rule};vertical-align:top;padding-top:2.2mm;text-align:left}@bottom-center{content:"";border-top:${rule}}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:700 7.8pt ${F};color:var(--ac,#132a4f);border-top:${rule};vertical-align:top;padding-top:2.2mm;text-align:right;white-space:nowrap}}
@page :first{@top-left{content:none;border:none}@top-center{content:none;border:none}@top-right{content:none;border:none}}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{font-family:${F};color:#111;font-size:${pc.size}pt;line-height:${pc.line};margin:0;text-rendering:optimizeLegibility;font-variant-numeric:lining-nums}
.banner{background:none;border-radius:0;border-bottom:2.2pt solid var(--ac,#132a4f);padding:0 0 2mm;display:flex;align-items:center;gap:5mm;margin:0 0 2.5mm}
.badge{width:15mm;height:15mm;border:2.2pt solid var(--ac,#132a4f);box-shadow:0 0 0 1pt #fff,0 0 0 1.8pt var(--ac,#132a4f);border-radius:50%;background:#fff;color:var(--ac,#132a4f);display:flex;flex-direction:column;align-items:center;justify-content:center;flex:none}
.badge b{font:800 18pt ${F};line-height:1}.badge i{font:700 5.5pt ${F};font-style:normal;letter-spacing:.06em;margin-top:1pt}
.banner h1{margin:0;font:800 23pt ${F};letter-spacing:.005em;line-height:1.12;color:var(--ac,#132a4f)}.banner h1::first-line{font:700 10pt ${F};color:#4a5366;letter-spacing:.16em;text-transform:uppercase}.banner div.s{font:600 10.5pt ${F};margin-top:2mm;color:#333}
.cols{column-count:${pc.columns};column-gap:7mm;column-rule:${pc.rule && pc.columns > 1 ? '.5pt solid #c5ccdb' : 'none'}}
/* Print: fill each page's columns in turn. The default (balance) makes Chrome shorten both columns to even them out across the pages, which left gaps at the bottom and pushed questions into an extra column off the edge of the page. */
@media print{.cols{column-fill:auto}}
.sec{break-inside:avoid;break-after:avoid;border:none;border-bottom:1.2pt solid var(--ac,#132a4f);background:none;color:var(--ac,#132a4f);text-align:left;font-weight:800;font-size:10.2pt;letter-spacing:.1em;text-transform:uppercase;width:auto;max-width:100%;margin:3mm 0 2mm;padding:0 0 .8mm}
.q{break-inside:avoid;margin:0 0 1.7mm;padding-left:8.6mm;text-indent:-8.6mm;hyphens:none}
.q>b{display:inline-block;min-width:8.6mm;padding-right:1.2mm;box-sizing:border-box;text-indent:0;color:var(--ac,#132a4f)}.q .t{display:inline}.o{display:block;margin:.3mm 0 0 0;text-indent:0;padding-left:8.6mm;font-style:normal}.o>span{padding-left:5.5mm;text-indent:-5.5mm}.o>span i{font-style:normal;font-weight:700;color:var(--ac,#132a4f)}
.o.pic{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1.5mm 2.5mm;padding-left:8.6mm}.o.pic>span{display:flex;flex-direction:column-reverse;align-items:center;gap:.8mm;text-align:center;padding-left:0;text-indent:0}.o.pic>span i{text-transform:uppercase;font-size:.85em}.o.pic img.oi{width:100%;height:auto;max-height:30mm;object-fit:contain;border:.6pt solid #333;background:#fff}.o.four{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.4mm 2mm}.o.four>span{white-space:nowrap}.o.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.4mm 3mm}.o>span{display:block}.o.one>span{display:block}
.key{width:100%;border-collapse:collapse;font-size:9.5pt}.key td,.key th{border:.6pt solid #666;padding:.8pt 3pt;text-align:left;vertical-align:top}.key th{background:#e4e5e9}
.pass{text-align:justify;margin:0 0 2mm;text-indent:4mm}.fig{text-align:center;margin:1.5mm 0 1mm;text-indent:0;padding-left:0}.fig img{max-width:100%;max-height:48mm}
.sol{padding-left:8.6mm;text-indent:-8.6mm;margin:0 0 .9mm;break-inside:avoid}.sol>b:first-child{display:inline-block;width:8.6mm;text-indent:0}.sol .m{font-size:8.5pt;color:#555;font-style:italic}
.conf{margin-top:3mm;font-size:8.5pt;color:#a00;text-align:center;break-inside:avoid}.meta{font-weight:700;font-size:9.5pt;display:flex;justify-content:space-between;margin:0 0 2mm}
.note,.ins{position:relative;font-size:9pt;font-style:normal;font-weight:400;margin:2mm 0 2mm;padding:1.6mm 3.2mm 1.5mm 4mm;border:.6pt solid #cfd6e3;border-left:2.4pt solid var(--ac,#132a4f);border-radius:1.5pt;background:#f8f9fc;break-inside:avoid;line-height:1.45}.note:before,.ins:before{content:"Directions";display:block;position:static;background:none;color:var(--ac,#132a4f);font:800 7pt ${F};letter-spacing:.16em;text-transform:uppercase;margin:0 0 .8mm;padding:0;border-radius:0}
.cand{display:flex;gap:6mm;align-items:flex-end;margin:0 0 3.5mm;font:700 8.6pt ${F};color:#2b3550}.cand span{display:flex;align-items:flex-end;gap:1.6mm;flex:1}.cand span.w{flex:2.2}.cand i{flex:1;border-bottom:.7pt solid #8a93a8;height:4.2mm;min-width:14mm}
/* ── Publisher polish: tinted masthead, section ribbons, refined numbering ── */
.banner{border-top:3.2pt solid var(--ac,#132a4f);border-bottom:.7pt solid var(--ac,#132a4f);padding:2mm 3mm 2mm;background:linear-gradient(90deg,color-mix(in srgb,var(--ac,#132a4f) 9%,#fff),#fff 78%)}
.sec{border:none;border-left:3pt solid var(--ac,#132a4f);background:color-mix(in srgb,var(--ac,#132a4f) 8%,#fff);padding:.9mm 3mm .8mm;border-radius:0 2pt 2pt 0;letter-spacing:.14em}
.q>b{font-weight:800}.o>span i{font-weight:800}
.q{border-bottom:.3pt dotted #c9cfdb;padding-bottom:.9mm}.q:last-child{border-bottom:none}`
}

export function previewCss(F) {
  return `.by{font-weight:800;font-size:.86em;letter-spacing:.03em;color:#132a4f;border-bottom:.6pt solid #c9d1de;margin:2.5mm 0 1.5mm;padding-bottom:.6mm;break-after:avoid}.empty.miss{color:#b91c1c;border-color:#f3c4bf}@media print{.draft,.emptysec,.empty{display:none!important}}.draft{border:1.5pt solid #b91c1c;color:#b91c1c;font-weight:800;text-align:center;padding:2mm 3mm;margin:0 0 3mm;font-size:9.5pt;break-inside:avoid}.empty{display:block;text-align:center;font-style:italic;color:#555;border:1pt dashed #999;padding:4pt;margin:0 0 2.5mm;font-size:9.5pt}@media screen{html{background:#cfd4dc}body{margin:0;padding:18px 10px}.sheet{box-sizing:border-box;width:210mm;max-width:100%;min-height:297mm;margin:0 auto 18px;background:#fff;box-shadow:0 4px 22px rgba(15,27,46,.28);padding:16mm 12mm 14mm}
.run{font:700 8.5pt ${F};text-align:center;letter-spacing:.04em;color:#222;border-bottom:.7pt solid #bbb;padding-bottom:2mm;margin-bottom:4mm}.pgno{font:800 9.5pt ${F};text-align:center;margin-top:6mm;color:#111}
.empty{display:block;text-align:center;font-style:italic;color:#8a93a6;border:1pt dashed #c9cfda;border-radius:3pt;padding:5pt;margin:0 0 2.5mm;font-size:9.5pt}}@media print{.run,.pgno{display:none}}`
}
