// msbCss.js — the look of the paper builders (Mission Sainik builder and Mission Foundation's paper and practice makers):
// the navy hero with the progress ring, the section tiles and the question rows. Wrap the screen in className="msb".
export const MSB_CSS = `.msb-tile .faces{display:flex;align-items:center;gap:4px}.msb-tile .faces>img,.msb-tile .faces>div{margin-right:-6px;border-width:1.5px!important}.msb-tile .faces>span{margin-left:10px;overflow:hidden;text-overflow:ellipsis}.msb-tile .face{display:inline-flex;align-items:center;gap:5px;min-width:0}
.msb-prog .chipsrow{display:flex;flex-wrap:wrap;gap:7px}.msb-prog .chipsrow span{display:inline-flex;align-items:center;gap:7px;padding:4px 12px 4px 5px;border-radius:99px;background:#fff;border:1px solid #f1c9c4;font-size:12.5px;font-weight:700;color:#8a3a2f}
.msb-prog .chipsrow span.ok{border-color:#bfe3cc;color:#0f7a4c}.msb-prog .chipsrow i{width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:var(--c);color:#fff;font:800 11px/1 inherit;font-style:normal}
.msb-prog{margin:0 0 16px;padding:16px 18px;border-radius:16px;border:1px solid color-mix(in srgb,var(--c) 28%,#fff);background:linear-gradient(135deg,color-mix(in srgb,var(--c) 9%,#fff),#fff 70%)}
.msb-prog .hd{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:10px}.msb-prog .ttl{font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:var(--c)}
.msb-prog .cnt{white-space:nowrap;font-size:14px;color:#5d6b82;font-weight:700}.msb-prog .cnt b{font-family:'Fraunces',Georgia,serif;font-size:28px;color:var(--c);margin-right:2px}
.msb-prog .dots{display:flex;flex-wrap:wrap;gap:5px}.msb-prog .dots i{width:14px;height:14px;border-radius:50%;background:#e3e8f1;transition:background .3s,transform .3s}
.msb-prog .dots i.on{background:var(--c);box-shadow:0 0 0 2px color-mix(in srgb,var(--c) 25%,transparent)}.msb-prog .dots i.next{background:#fff;box-shadow:inset 0 0 0 2px var(--c);animation:msb-pulse 1.6s ease-in-out infinite}
@keyframes msb-pulse{50%{transform:scale(1.25)}}
.msb-prog .msg{display:flex;align-items:center;gap:7px;margin-top:11px;font-size:14px;font-weight:600;color:#26354f;line-height:1.45}.msb-prog .msg svg{color:#0f7a4c;flex:none}
.msb-meth{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 10px}
.msb-meth button{all:unset;box-sizing:border-box;cursor:pointer;position:relative;display:flex;flex-direction:column;gap:3px;padding:14px;border-radius:12px;border:1px solid #dfe5ef;background:#fff;transition:transform .18s,box-shadow .18s,border-color .18s}
.msb-meth button:hover{border-color:#9fb4d6;box-shadow:0 12px 22px -16px rgba(19,42,79,.5)}.msb-meth button:focus-visible{outline:3px solid #f2c94c;outline-offset:2px}
.msb-meth button.on{border-color:#132a4f;background:linear-gradient(180deg,#eef3fc,#fff);box-shadow:0 0 0 3px rgba(19,42,79,.12)}
.msb-meth .ic{width:38px;height:38px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:#e6edf9;color:#132a4f;margin-bottom:4px}.msb-meth button.on .ic{background:#132a4f;color:#fff}
.msb-meth b{font-size:15px;color:#0e2a55}.msb-meth small{font-size:12.5px;color:#5d6b82;line-height:1.35}
.msb-meth em{position:absolute;top:10px;right:10px;font-style:normal;font-size:10px;font-weight:800;letter-spacing:.04em;padding:2px 8px;border-radius:99px;background:#fff3d6;color:#8a5500}
.msb-how{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;margin:0 0 14px;padding:10px 14px;border-radius:12px;background:#f6f8fc;border:1px solid #e3e9f3;font-size:13px;color:#26354f;font-weight:600}.msb-how span+span::before{content:'';width:18px;height:1.5px;background:#c3cfe2;margin-right:2px}
.msb-how span{display:inline-flex;align-items:center;gap:8px}.msb-how i{width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;background:#132a4f;color:#fff;font:800 12px/1 inherit;font-style:normal}
.msb-off{font-size:11px;font-weight:800;padding:2px 8px;border-radius:99px;background:#fdecea;color:#b42318;border:1px solid #f5c2bd;white-space:nowrap}
.msb-rule{display:flex;gap:11px;align-items:flex-start;margin:0 0 14px;padding:11px 14px;border-radius:12px;background:#f6f1ff;border:1px solid #d9ccf5;color:#2d1b69;font-size:13px;line-height:1.5}.msb-rule svg{flex:none;margin-top:2px;color:#6d28d9}.msb-rule.warn{background:#fff7e6;border-color:#f0d9a0;color:#6b4300}.msb-rule.warn svg{color:#b45309}
.msb-more{margin-top:16px;border:1px solid #e3e8f1;border-radius:14px;background:#fbfcfe}.msb-more>summary{cursor:pointer;padding:13px 16px;font-weight:800;font-size:14px;color:#0e2a55;list-style:none}.msb-more>summary::-webkit-details-marker{display:none}
.msb-more>summary::before{content:'▸';display:inline-block;margin-right:9px;transition:transform .2s;color:#8a6a1f}.msb-more[open]>summary::before{transform:rotate(90deg)}.msb-more>summary small{font-weight:500;color:#5d6b82}
.msb-more .in{padding:0 16px 14px}
@media (max-width:640px){.msb-how span+span::before{display:none}}
@media (max-width:899px){.msb-meth{gap:8px}.msb-meth button{padding:12px 6px;align-items:center;text-align:center}.msb-meth small,.msb-meth em{display:none}.msb-meth b{font-size:13.5px}.msb-prog{padding:13px 14px}.msb-prog .dots i{width:12px;height:12px}}
.msb-wrap{background:#fff;border:1px solid #e3e8f1;border-radius:20px;box-shadow:0 1px 2px rgba(19,42,79,.06),0 18px 40px -24px rgba(19,42,79,.4);overflow:hidden;overflow:clip;margin-bottom:18px}
.msb-hero{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px;align-items:center;padding:20px 28px 22px;color:#fff;background:radial-gradient(70% 140% at 100% 0%,rgba(230,195,94,.24),transparent 60%),linear-gradient(135deg,#081a38,#14336a 70%,#1b4388);isolation:isolate;overflow:hidden}
.msb-hero::before{content:'';position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.09) 1px,transparent 1px);background-size:16px 16px;-webkit-mask-image:linear-gradient(90deg,transparent,#000);mask-image:linear-gradient(90deg,transparent,#000);z-index:-1}
.msb-hero::after{content:'';position:absolute;left:0;right:0;bottom:0;height:3px;background:linear-gradient(90deg,#8a6a1f,#e6c35e 50%,#8a6a1f)}
.msb-hero.ready::after{height:5px;box-shadow:0 0 18px rgba(230,195,94,.9)}
.msb-hero .k{display:inline-flex;align-items:center;gap:10px;font-size:11.5px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:#f1dca0}.msb-hero .k::before{content:'';width:26px;height:2px;background:#e6c35e}
.msb-hero h2{color:#fff;display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:6px 0 10px;font-family:'Fraunces','Playfair Display',Georgia,serif;font-size:38px;line-height:1.05;font-weight:700;letter-spacing:-.01em;text-shadow:0 2px 14px rgba(0,0,0,.3)}
.msb-hero .rd{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:99px;background:#16a34a;color:#fff;font:800 12px/1 'Plus Jakarta Sans',system-ui,sans-serif;letter-spacing:.04em;text-shadow:none;box-shadow:0 6px 16px -6px rgba(22,163,74,.9)}
.msb-hero .chips{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.msb-hero .ch{display:inline-flex;align-items:center;gap:7px;padding:6px 13px;border:1px solid rgba(233,217,176,.4);border-radius:99px;background:rgba(255,255,255,.08);font-size:13px;font-weight:600;backdrop-filter:blur(4px)}
.msb-hero .ch.hot{background:rgba(252,165,165,.18);border-color:rgba(252,165,165,.7);color:#ffe3e0}
.msb-hero .acts{display:flex;gap:8px;flex-wrap:wrap}
.msb-hero .acts button{display:inline-flex;align-items:center;gap:8px;height:40px;padding:0 16px;border-radius:10px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.1);color:#fff;font-weight:700;font-size:13.5px;cursor:pointer;transition:background .15s,transform .15s}
.msb-hero .acts button:hover{background:rgba(255,255,255,.2);transform:translateY(-1px)}
.msb-hero .acts button.gold{background:linear-gradient(180deg,#d9b657,#b8923a);border-color:#9c7a2b;color:#2b1f03;box-shadow:0 8px 18px -8px rgba(184,146,58,.9)}.msb-hero .acts button.gold:hover{background:linear-gradient(180deg,#e2c068,#c49d42)}
.msb-hero .r{text-align:center}.msb-hero .ring{position:relative;width:118px;height:118px;margin:0 auto}.msb-hero .ring svg{width:118px;height:118px}
.msb-hero .ring .c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}
.msb-hero .ring b{font-family:'Fraunces',Georgia,serif;font-size:36px;line-height:1;background:linear-gradient(180deg,#fff,#f1dca0);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}.msb-hero .ring span{font-size:12px;color:#cfdbf2;font-weight:600;margin-top:2px}
.msb-hero .cap{margin-top:6px;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#e9d9b0;font-weight:700}
.msb-tiles{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:12px}
.msb-tile{all:unset;box-sizing:border-box;cursor:pointer;position:relative;display:flex;flex-direction:column;gap:7px;padding:14px 14px 12px;border-radius:16px;background:#fff;border:1.5px solid #e3e8f1;border-top:5px solid var(--c);box-shadow:0 1px 2px rgba(19,42,79,.05);transition:transform .2s,box-shadow .2s,border-color .2s}
.msb-tile:hover{transform:translateY(-3px);box-shadow:0 16px 28px -16px color-mix(in srgb,var(--c) 60%,#0b1c36)}
.msb-tile:focus-visible{outline:3px solid #f2c94c;outline-offset:2px}
.msb-tile.on{border-color:var(--c);background:linear-gradient(180deg,color-mix(in srgb,var(--c) 9%,#fff),#fff 60%);box-shadow:0 0 0 3px color-mix(in srgb,var(--c) 24%,transparent),0 16px 28px -18px color-mix(in srgb,var(--c) 70%,#0b1c36)}
.msb-tile .top{display:flex;align-items:center;gap:10px}
.msb-tile .mk{width:34px;height:34px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:linear-gradient(135deg,var(--c),color-mix(in srgb,var(--c) 65%,#fff));color:#fff;font-weight:800;font-size:13px;box-shadow:0 6px 12px -6px var(--c)}
.msb-tile .rg{font-weight:800;font-size:14px;color:#0e2a55;line-height:1.15;min-width:0}.msb-tile .rg small{display:block;font-weight:600;font-size:11.5px;color:#5d6b82}
.msb-tile .num{font-family:'Fraunces',Georgia,serif;font-size:30px;font-weight:700;line-height:1;color:var(--c)}
.msb-tile .tr{height:7px;border-radius:99px;background:#eceff5;overflow:hidden}.msb-tile .tr i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,var(--c),color-mix(in srgb,var(--c) 60%,#fff));transition:width .8s ease}
.msb-tile .st{display:flex;gap:5px;flex-wrap:wrap;min-height:22px}
.msb-tile .p{display:inline-flex;align-items:center;gap:4px;padding:2px 9px;border-radius:99px;font-size:11px;font-weight:800;white-space:nowrap}
.msb-tile .p.ok{background:#e6f5ec;color:#0f7a4c}.msb-tile .p.warn{background:#fff3d6;color:#8a5500}.msb-tile .p.info{background:#e8f0fe;color:#1d4ed8}.msb-tile .p.mute{background:#f0f2f7;color:#6b778c}
.msb-tile .split{display:grid;gap:2px;font-size:11.5px;color:#5d6b82;font-weight:600}.msb-tile .split span{display:flex;justify-content:space-between;gap:6px;min-width:0}.msb-tile .split span.zero{opacity:.6}.msb-tile .split b{color:#14284a;font-variant-numeric:tabular-nums}
.msb-tile .split em{font-style:normal;margin-top:3px;padding:3px 8px;border-radius:8px;background:#eef2f8;color:#14284a;font-weight:800;text-align:center}.msb-tile .split em.ok{background:#e6f5ec;color:#0f7a4c}
.msb-tile .who{font-size:11.5px;color:#5d6b82;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.msb .msb-q{border-radius:10px;padding-left:6px!important;padding-right:6px!important;transition:background .15s}.msb .msb-q:hover{background:#f6f9fe}
.msb .msb-q>div>button b:first-child{display:inline-flex;align-items:center;justify-content:center;min-width:38px;margin-right:8px;padding:2px 8px;border-radius:7px;background:#e6edf9;color:#10305f;font-size:12px;font-weight:800}
@media (max-width:899px){.msb-hero{grid-template-columns:1fr;padding:16px 16px 18px;text-align:left}.msb-hero h2{font-size:30px;margin:4px 0 8px;padding-right:84px}.msb-hero .r{position:absolute;top:14px;right:14px;z-index:1}.msb-hero .cap{display:none}.msb-hero .ring,.msb-hero .ring svg{width:78px;height:78px}.msb-hero .ring b{font-size:22px}.msb-hero .ring span{font-size:10px}.msb-hero .k{font-size:10.5px;padding-right:84px;letter-spacing:.14em}.msb-hero .ch{padding:5px 11px;font-size:12.5px}.msb-hero .acts button{flex:1 1 140px;justify-content:center}.msb-tile .num{font-size:26px}.msb-wrap{border-radius:16px}}
.msb .msb-q .px-hbtn{height:32px!important;min-height:32px!important;padding:0 10px!important}.msb .msb-q input[type=checkbox]{margin-top:6px!important}.msb img.oi{max-height:70px}.msb .msb-strip{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 8px;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}
.msb .msb-strip::-webkit-scrollbar{display:none}.msb .msb-chip{scroll-snap-align:center;flex:0 0 auto;min-width:92px;text-align:left;padding:9px 12px;border-radius:14px;border:2px solid #e8e3d8;background:#fff;cursor:pointer;font-family:inherit}
.msb .msb-chip.on{border-color:#b8923a;background:#faf1d9}.msb .msb-fab{position:fixed;right:14px;bottom:calc(92px + env(safe-area-inset-bottom));z-index:34;border:none;border-radius:16px;background:#b8923a;color:#fff;font:800 14px inherit;font-family:inherit;padding:14px 18px;box-shadow:0 10px 24px rgba(184,146,58,.5)}
@media (max-width:640px){.msb input:not([type=checkbox]):not([type=file]),.msb select,.msb textarea{font-size:16px!important}.msb .px-hbtn,.msb .px-btn{min-height:42px}.msb .px-card{border-radius:16px}}`
