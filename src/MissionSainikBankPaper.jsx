// MissionSainikBankPaper.jsx — what a teacher has uploaded, shown the way it prints: a question paper (A4 sheet on a grey desk), grouped by subject,
// numbered straight through, with the answers and explanations switched on or off. Opened from the Institute bank (admin only).
import { useEffect, useMemo, useState } from 'react'
import { PaperPreview, questionsToCards } from './MultiQuestionAdder'
import { PX } from './premiumUI'
import { useStaffPhotos, findStaffPhoto } from './staffPhotos'

// The preview's z-index (1500) sits above the app top bar (z 200), so its own title row is never hidden under it on phones.
const CSS = `
.ibp{position:fixed;inset:0;z-index:1500;display:flex;flex-direction:column;background:#d9dee8}
.ibp-opt{display:none}@media (max-width:760px){.ibp-opt{display:inline-flex}.ibp-bar{padding:8px 12px;gap:6px}}
.ibp-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 16px;background:linear-gradient(135deg,#0b1c36,#14336a);color:#fff;box-shadow:0 8px 20px -10px rgba(11,28,54,.7)}
.ibp-bar b{font-size:15px}.ibp-bar small{color:#c9d6ee}
.ibp-bar label{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:#e6eefc;cursor:pointer}
.ibp-bar button{all:unset;box-sizing:border-box;cursor:pointer;padding:6px 12px;border-radius:10px;font-size:12.5px;font-weight:800;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.28);color:#fff}
.ibp-bar button:hover:not([disabled]){background:rgba(255,255,255,.22)}.ibp-bar button[disabled]{opacity:.4;cursor:not-allowed}.ibp-bar button:focus-visible{outline:2px solid #f1d98a}
.ibp-bar button.gold{background:linear-gradient(135deg,#c9a24a,#a8812b);border-color:#a8812b}
.ibp-desk{flex:1;overflow:auto;padding:22px 12px 40px}
.ibp-sheet{margin:0 auto;max-width:794px;background:#fff;padding:30px 36px 26px;box-shadow:0 14px 40px -12px rgba(11,28,54,.55);border-radius:3px;font-family:Arial,Helvetica,sans-serif;color:#111}
.ibp-sheet.wide{max-width:900px}.ibp-sheet.book{padding:22px 28px 20px}.ibp-sheet.book .ibp-head{padding-bottom:6px;margin-bottom:9px}.ibp-sheet.book .ibp-head h1{font-size:15px}.ibp-sheet.book .ibp-head h2{font-size:12.5px}.ibp-sheet.book .ibp-meta{font-size:10.5px;margin-top:5px}
.ibp-head{text-align:center;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:14px}
.ibp-head h1{margin:0;font-size:18px;letter-spacing:.04em;text-transform:uppercase}.ibp-head h2{margin:4px 0 0;font-size:14px;font-weight:700}
.ibp-meta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:8px;font-size:12px;color:#333}
.ibp-sec{margin-bottom:6px}
.ibp-sheet:has(.ibp-head.pro){background:#fffefb;font-family:'Source Serif 4','Noto Serif',Georgia,'Times New Roman',serif;border-top:5px solid #10305f;box-shadow:0 14px 40px -12px rgba(11,28,54,.55),inset 0 0 0 1px #efe6cc}
.ibp-head.pro{border-bottom:0;padding-bottom:12px;margin-bottom:12px;position:relative}
.ibp-head.pro::after{content:'';display:block;margin-top:10px;height:5px;border-top:2px solid #10305f;border-bottom:1px solid #b8923a}
.ibp-head.pro .kick{font-size:9.5px;font-weight:700;letter-spacing:.34em;text-transform:uppercase;color:#a8812b;margin-bottom:3px}
.ibp-head.pro h1{font-size:19px;font-weight:700;letter-spacing:.1em;color:#10305f;font-variant:small-caps;text-transform:none}
.ibp-head.pro h2{font-size:12.5px;font-weight:400;font-style:italic;color:#4a4a4a;margin-top:3px}.ibp-head.pro h2 em{font-weight:700;color:#10305f}
.ibp-head.pro .ibp-meta{justify-content:center;gap:22px;font-size:10.5px;letter-spacing:.04em;color:#6b6b6b}
.ibp-foot{display:flex;justify-content:space-between;gap:10px;margin-top:10px;padding-top:6px;border-top:1px solid #b8923a;font-size:9.5px;letter-spacing:.12em;text-transform:uppercase;color:#8a7a4a}
@media (max-width:760px){.ibp-sheet{padding:20px 14px}}
@media print{@page{size:A4;margin:10mm}body *{visibility:hidden!important}.ibp,.ibp *{visibility:visible!important}.ibp{position:absolute!important;inset:auto!important;left:0;top:0;width:100%;background:#fff!important}.ibp-bar{display:none!important}.ibp-desk{overflow:visible!important;padding:0!important}.ibp-sheet{box-shadow:none!important;max-width:none!important;padding:0!important}}
`
const COVER_CSS = `
.ibp-stage{margin:0 auto;perspective:2600px;position:relative;max-width:794px}.ibp-stage.wide{max-width:900px}
.ibp-stage.shut{display:flex;justify-content:center;align-items:flex-start;padding-top:6px}
.ibp-cover{all:unset;box-sizing:border-box;display:block;position:relative;cursor:pointer;transform-origin:left center;transform-style:preserve-3d;transition:transform 1.1s cubic-bezier(.5,.05,.2,1),width .9s ease,box-shadow .9s;
  width:min(100%,calc((100vh - 150px) * .72));height:min(1000px,calc(100vh - 150px));box-shadow:0 30px 60px -20px rgba(11,28,54,.75),0 0 0 1px rgba(0,0,0,.25),-10px 0 0 -4px #0a1730,-16px 0 0 -8px #0a1730;border-radius:4px 10px 10px 4px}
.ibp-cover:focus-visible{outline:3px solid #f1d98a;outline-offset:4px}
.ibp-cover.swing{position:absolute;left:0;top:0;width:100%;transform:rotateY(-178deg);box-shadow:0 30px 60px -20px rgba(11,28,54,.3);pointer-events:none}
.ibp-cover.gone{display:none}
.ibp-cover .face,.ibp-cover .back{position:absolute;inset:0;border-radius:inherit;backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}
.ibp-cover .back{transform:rotateY(180deg);background:linear-gradient(90deg,#e9dfc2,#f7f1e0 14%);box-shadow:inset 10px 0 18px -10px rgba(0,0,0,.35)}
.ibp-cover{container-type:size}
.ibp-cover .face{--u:min(1cqw,.72cqh);display:block;-webkit-print-color-adjust:exact;print-color-adjust:exact;color:#fff;font-family:Impact,'Arial Narrow','Helvetica Neue',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;background:#1747b8}
.ibp-cover .face>*{position:absolute}
.ibp-cover .face::before{content:'';position:absolute;left:0;top:0;bottom:0;width:calc(var(--u)*5.5);z-index:5;background:linear-gradient(90deg,rgba(0,0,0,.55),rgba(255,255,255,.1) 55%,rgba(0,0,0,.25));border-right:1px solid rgba(0,0,0,.35)}
.ibp-cover .geo{inset:0;width:100%;height:100%}
.ibp-cover .brand{left:calc(var(--u)*9);top:calc(var(--u)*5);display:flex;align-items:center;gap:calc(var(--u)*2.2);text-align:left;z-index:2}
.ibp-cover .logo{width:calc(var(--u)*13);height:calc(var(--u)*13);border-radius:50%;background:#fff;padding:calc(var(--u)*.8);box-shadow:0 0 0 calc(var(--u)*.6) #ffd400,0 6px 14px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;overflow:hidden;flex:none}
.ibp-cover .logo img{width:100%;height:100%;object-fit:contain}
.ibp-cover .bn{font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;line-height:1.1;text-shadow:0 1px 4px rgba(0,0,0,.4)}
.ibp-cover .bn b{display:block;font-size:calc(var(--u)*4.4);font-weight:900;letter-spacing:.01em;text-transform:uppercase}
.ibp-cover .bn span{display:block;margin-top:calc(var(--u)*.7);font-size:calc(var(--u)*2.3);font-weight:600;letter-spacing:.04em;color:#cfe0ff;text-transform:uppercase}
.ibp-cover .kick{left:calc(var(--u)*8);right:calc(var(--u)*3);top:calc(var(--u)*23.5);text-align:center;white-space:nowrap;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;font-weight:800;font-size:calc(var(--u)*3.1);text-shadow:0 1px 4px rgba(0,0,0,.45);z-index:2}
.ibp-cover .title{left:calc(var(--u)*7);right:calc(var(--u)*2);top:calc(var(--u)*27);height:calc(var(--u)*26);z-index:2}
.ibp-cover .title svg{display:block;width:100%;height:100%;overflow:visible}
.ibp-cover .portrait{left:calc(var(--u)*27);top:calc(var(--u)*59);width:calc(var(--u)*50);height:calc(var(--u)*52);padding:calc(var(--u)*.9);border-radius:calc(var(--u)*3.4);background:#fff;box-shadow:0 calc(var(--u)*1.6) calc(var(--u)*3.2) calc(var(--u)*-.4) rgba(0,10,50,.7);z-index:2}
.ibp-cover .portrait .ph{position:absolute;inset:calc(var(--u)*.9);border-radius:calc(var(--u)*2.6);overflow:hidden;background:linear-gradient(160deg,#3a7ae0,#0f3a9a);display:flex;align-items:center;justify-content:center;font-size:calc(var(--u)*16);font-weight:900;color:#ffd400}
.ibp-cover .portrait img{width:100%;height:100%;object-fit:cover;object-position:center top;display:block}
.ibp-cover .plate{left:calc(var(--u)*27);top:calc(var(--u)*99.5);width:calc(var(--u)*50);padding:calc(var(--u)*1.6) calc(var(--u)*2);box-sizing:border-box;text-align:center;border-radius:0 0 calc(var(--u)*2.6) calc(var(--u)*2.6);background:linear-gradient(180deg,rgba(7,28,92,.55),rgba(7,28,92,.95) 40%);z-index:3;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif}
.ibp-cover .plate h3{margin:0;font-size:calc(var(--u)*4.6);line-height:1.1;font-weight:900;color:#fff;letter-spacing:.01em}
.ibp-cover .plate span{display:block;margin-top:calc(var(--u)*.6);font-size:calc(var(--u)*2.4);font-weight:700;color:#ffd400;letter-spacing:.03em}
.ibp-cover .badge{left:calc(var(--u)*68);top:calc(var(--u)*62);width:calc(var(--u)*26);height:calc(var(--u)*26);z-index:4;transform:rotate(-9deg);filter:drop-shadow(0 4px 6px rgba(0,0,0,.4))}
.ibp-cover .badge .ring{position:absolute;inset:calc(var(--u)*.4);border:calc(var(--u)*1.1) solid #f0b92a;border-radius:calc(var(--u)*6);transform:rotate(22deg);background:transparent}
.ibp-cover .badge .red{position:absolute;inset:calc(var(--u)*2.4);border-radius:calc(var(--u)*5.2);background:linear-gradient(145deg,#f03a3a,#c8121b);display:flex;align-items:center;justify-content:center;text-align:center;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;font-weight:900;font-size:calc(var(--u)*4.7);line-height:1.02;color:#fff}
.ibp-cover .syl{left:calc(var(--u)*9);top:calc(var(--u)*113);width:calc(var(--u)*38);background:#fff;border-radius:calc(var(--u)*2.2);box-shadow:0 calc(var(--u)*1) calc(var(--u)*2) rgba(0,10,50,.45);overflow:hidden;z-index:4;color:#0b2260;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif}
.ibp-cover .syl h4{margin:0;padding:calc(var(--u)*.8) calc(var(--u)*2);background:#0e2a78;color:#fff;font-size:calc(var(--u)*2.7);font-style:italic;font-weight:800}
.ibp-cover .syl ul{margin:0;padding:calc(var(--u)*.8) calc(var(--u)*2);list-style:none}
.ibp-cover .syl li{font-size:calc(var(--u)*2.5);font-weight:800;line-height:1.3}
.ibp-cover .syl li::before{content:'›';color:#d81b25;font-weight:900;margin-right:calc(var(--u)*1.2)}
.ibp-cover .pts{left:calc(var(--u)*9);top:calc(var(--u)*125);width:calc(var(--u)*50);z-index:4;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;font-weight:800;font-size:calc(var(--u)*2.6);line-height:1.5;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.45)}
.ibp-cover .pts div::before{content:'';display:inline-block;width:calc(var(--u)*1.2);height:calc(var(--u)*1.2);border-radius:50%;background:#4cc3ff;margin-right:calc(var(--u)*1.2);vertical-align:middle}
.ibp-cover .hex{left:calc(var(--u)*74);top:calc(var(--u)*111);width:calc(var(--u)*21);height:calc(var(--u)*24);z-index:4;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;text-align:center}
.ibp-cover .hex svg{position:absolute;inset:0;width:100%;height:100%}
.ibp-cover .hex div{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;line-height:1}
.ibp-cover .hex b{font-size:calc(var(--u)*9.5);font-weight:900}.ibp-cover .hex span{font-size:calc(var(--u)*2.6);font-weight:800;letter-spacing:.08em;text-transform:uppercase;margin-top:calc(var(--u)*.4)}
.ibp-cover .place{left:calc(var(--u)*9);right:calc(var(--u)*3);top:calc(var(--u)*134);text-align:center;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;font-size:calc(var(--u)*2.1);letter-spacing:.16em;text-transform:uppercase;color:#cfe0ff;z-index:4}
.ibp-cover .hint{left:calc(var(--u)*27);top:calc(var(--u)*54.5);width:calc(var(--u)*50);text-align:center;z-index:4;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;font-size:calc(var(--u)*2.3);font-weight:800;letter-spacing:.14em;color:#ffd400;animation:ibp-pulse 2s ease-in-out infinite}
/* theme B: the navy "complete study book" cover */
.ibp-cover .face.b{background:#0a1230}
.ibp-cover .face.b .gb{inset:0;width:100%;height:100%}
.ibp-cover .b-all{left:calc(var(--u)*9);top:calc(var(--u)*19);z-index:2;font-size:calc(var(--u)*5.4);line-height:1;white-space:nowrap;font-weight:400;letter-spacing:.04em;color:#ffd400}
.ibp-cover .b-title{left:calc(var(--u)*8);top:calc(var(--u)*29.5);width:calc(var(--u)*54);height:calc(var(--u)*30);z-index:3}.ibp-cover .b-title svg{display:block;width:100%;height:100%;overflow:visible}
.ibp-cover .b-class{left:calc(var(--u)*9);top:calc(var(--u)*62);z-index:3;font-size:calc(var(--u)*7.4);font-weight:400;color:#ffd400;line-height:1}
.ibp-cover .b-class small{font-size:calc(var(--u)*5.2);font-weight:400;color:#fff;margin-left:calc(var(--u)*1)}
.ibp-cover .b-exam{letter-spacing:.03em;left:calc(var(--u)*9);top:calc(var(--u)*71.5);z-index:3;font-size:calc(var(--u)*4.4);font-weight:400;color:#fff;line-height:1;white-space:nowrap}
.ibp-cover .b-banner{left:calc(var(--u)*5.5);top:calc(var(--u)*82);width:calc(var(--u)*62);height:calc(var(--u)*19);z-index:3;background:linear-gradient(180deg,#ffe14a,#ffc400);clip-path:polygon(0 0,100% 0,93% 100%,0 100%);padding:calc(var(--u)*2.6) 0 0 calc(var(--u)*4);box-sizing:border-box;color:#0a1230}
.ibp-cover .b-banner small{display:block;font-size:calc(var(--u)*3.8);font-weight:400;letter-spacing:.08em;line-height:1}
.ibp-cover .b-banner b{letter-spacing:.03em;display:block;margin-top:calc(var(--u)*.6);font-size:calc(var(--u)*6.6);font-weight:400;line-height:.95;letter-spacing:.01em;white-space:nowrap}
.ibp-cover .b-based{left:calc(var(--u)*9);top:calc(var(--u)*103.5);width:calc(var(--u)*54);z-index:3;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;font-weight:800;font-size:calc(var(--u)*2.7);line-height:1.2}
.ibp-cover .b-based span{display:block;margin-top:calc(var(--u)*.7);font-weight:600;font-size:calc(var(--u)*2.4);color:#b9c6e8;letter-spacing:.02em}
.ibp-cover .b-photo{left:calc(var(--u)*64);top:calc(var(--u)*36);width:calc(var(--u)*32);height:calc(var(--u)*46);padding:calc(var(--u)*.8);border-radius:calc(var(--u)*3);background:linear-gradient(145deg,#ffe14a,#c99700);box-shadow:0 calc(var(--u)*1.4) calc(var(--u)*3) rgba(0,0,0,.6);z-index:2}
.ibp-cover .b-photo .ph{position:absolute;inset:calc(var(--u)*.8);border-radius:calc(var(--u)*2.3);overflow:hidden;background:linear-gradient(160deg,#2a4fa8,#0d1f55);display:flex;align-items:center;justify-content:center;font-size:calc(var(--u)*14);font-weight:900;color:#ffd400}
.ibp-cover .b-photo img{width:100%;height:100%;object-fit:cover;object-position:center top;display:block}
.ibp-cover .b-name{left:calc(var(--u)*64);top:calc(var(--u)*79);width:calc(var(--u)*32);box-sizing:border-box;padding:calc(var(--u)*1.2) calc(var(--u)*1.2);text-align:center;border-radius:0 0 calc(var(--u)*2.4) calc(var(--u)*2.4);background:linear-gradient(180deg,rgba(10,18,48,.4),rgba(10,18,48,.96) 45%);z-index:3;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;margin-top:calc(var(--u)*-6)}
.ibp-cover .b-name h3{margin:0;font-size:calc(var(--u)*3.9);font-weight:900;line-height:1.1;color:#fff}
.ibp-cover .b-name span{display:block;margin-top:calc(var(--u)*.5);font-size:calc(var(--u)*2.1);font-weight:700;color:#ffd400}
.ibp-cover .b-trust{left:calc(var(--u)*67);top:calc(var(--u)*92);width:calc(var(--u)*29);box-sizing:border-box;padding:calc(var(--u)*1.4) calc(var(--u)*1.6);text-align:center;border-radius:calc(var(--u)*2.2);background:#0d1c57;border:calc(var(--u)*.7) solid #ffd400;z-index:3;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;transform:rotate(-2.5deg);box-shadow:0 calc(var(--u)*1) calc(var(--u)*2) rgba(0,0,0,.55)}
.ibp-cover .b-trust small{display:block;font-size:calc(var(--u)*2.1);font-weight:800;letter-spacing:.06em;color:#ffd400}.ibp-cover .b-trust b{display:block;font-size:calc(var(--u)*5.2);font-weight:900;line-height:1.05;color:#fff}.ibp-cover .b-trust span{display:block;font-size:calc(var(--u)*2.1);font-weight:700;color:#cfe0ff}
.ibp-cover .b-strip{left:0;right:0;top:calc(var(--u)*118);height:calc(var(--u)*21);background:#04081a;border-top:calc(var(--u)*.7) solid #ffd400;z-index:3;display:flex;padding:calc(var(--u)*1.4) calc(var(--u)*2) 0 calc(var(--u)*7.5);gap:calc(var(--u)*1.2);box-sizing:border-box}
.ibp-cover .b-strip>div{flex:1;min-width:0;display:flex;gap:calc(var(--u)*.8);align-items:flex-start;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif}
.ibp-cover .b-strip i{font-family:Impact,'Arial Narrow',Arial,sans-serif;font-style:normal;font-weight:400;font-size:calc(var(--u)*13);line-height:.9}
.ibp-cover .b-strip b{display:block;font-size:calc(var(--u)*2.7);font-weight:900;line-height:1.1;color:#fff;margin-top:calc(var(--u)*1)}
.ibp-cover .b-strip span{display:block;margin-top:calc(var(--u)*.5);font-size:calc(var(--u)*1.9);font-weight:600;line-height:1.25;color:#aab6d6}
.ibp-cover .b-hint{left:calc(var(--u)*9);top:calc(var(--u)*112.5);z-index:4;font-family:'Segoe UI',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif;font-size:calc(var(--u)*2.2);font-weight:800;letter-spacing:.14em;color:#ffd400;animation:ibp-pulse 2s ease-in-out infinite}
.ibp-edit{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:flex-end;padding:10px 14px;background:#fff;border-bottom:1px solid #d8dde8;position:relative;z-index:2}
.ibp-edit label{display:flex;flex-direction:column;gap:2px;font-size:11px;font-weight:700;color:#445;min-width:140px;flex:1 1 140px;max-width:220px}.ibp-edit label.w{flex-basis:300px;max-width:420px}
.ibp-edit input{padding:5px 8px;border:1px solid #c5cbd9;border-radius:8px;font:inherit;font-weight:600;color:#111;background:#fff}
.ibp-edit button{padding:6px 12px;border-radius:8px;border:1px solid #c5cbd9;background:#f4f6fb;font-weight:700;cursor:pointer}
@media print{.ibp-edit{display:none!important}}
@keyframes ibp-pulse{50%{opacity:.45}}
.ibp-book{position:relative}
.ibp-book.shut .ibp-sheet{display:none}
.ibp-print-cover{display:none}
@media (prefers-reduced-motion:reduce){.ibp-cover{transition:none}.ibp-cover .hint{animation:none}}
@media print{.ibp-stage{perspective:none;max-width:none}.ibp-cover{display:none!important}.ibp-print-cover{display:block!important;page-break-after:always;height:270mm}.ibp-print-cover .ibp-cover.ibp-cover-static{position:relative!important;display:block!important;width:100%;height:100%;box-shadow:none}}
`
const LIMIT = 400
const initialsOf = name => String(name || 'GN').replace(/[^A-Za-z& ]/g, ' ').split(/\s+/).filter(w => w && w !== '&').map(w => w[0]).slice(0, 2).join('').toUpperCase() || 'GN'

// the lines of the cover the user can change, per cover style: [key, label, wide?]
const COMMON_FIELDS = [['brandName', 'Institute name'], ['brandTag', 'Institute tagline'], ['name', 'Name under the photo'], ['role', 'Designation']]
const FIELDS = {
  book: [['top', 'Small top line'], ['t1', 'Big title – line 1'], ['t2', 'Big title – line 2'], ['cls', 'Class (yellow)'], ['cls2', 'Class (white)'], ['exam', 'Exam line'], ['banS', 'Banner – small'], ['banB', 'Banner – big'], ['based', 'Line under banner'], ['subs', 'Subjects line', 1], ['trust', 'Count label']],
  blue: [['kicker', 'Top line', 1], ['t1', 'Big title'], ['t2', 'Yellow title'], ['badge', 'Red badge'], ['sylHead', 'Syllabus heading'], ['syl', 'Syllabus (comma separated)', 1], ['hexLabel', 'Count label']],
}
const coverDefaults = (theme, { who, institute, role, stat }) => {
  const nm = institute || 'Guidance Navodaya & Sainik Institute', long = nm.length > 22
  const base = { brandName: long ? 'GNSI' : nm, brandTag: long ? nm : 'Success begins here', name: who || 'Selected questions', role: who ? (role || 'Question setter') : 'A selection from the Question Bank' }
  const subs = (stat.subjectNames || []).slice(0, 4)
  return theme === 'book'
    ? { ...base, top: 'ALL INDIA', t1: 'SAINIK', t2: 'SCHOOL', cls: 'CLASS VI', cls2: '& IX', exam: 'Entrance Exam 2027', banS: 'COMPLETE', banB: 'QUESTION BOOK', based: 'Questions set by the teacher', subs: subs.length ? subs.join(' | ') : 'Mathematics | Intelligence | English | General Knowledge', trust: "TEACHER'S SET" }
    : { ...base, kicker: 'All India Sainik School Entrance Exam (AISSEE) & JNVST', t1: 'SAINIK SCHOOL', t2: 'ENTRANCE EXAM 2027', badge: 'Question Bank', sylHead: 'As per New Syllabus', syl: subs.length ? subs.join(', ') : 'Mathematics, Intelligence, English, General Knowledge', hexLabel: 'Questions' }
}

// the cover of the book: a bright "study guide" cover — big title, the staff member's portrait, a Question Bank badge, a syllabus box and the question count
function Cover({ who, photoName, rows, subjects, hint, theme = 'book', stat = {}, c, photo = '' }) {
  useStaffPhotos()
  const url = who ? (photo || findStaffPhoto(photoName || who)) : null
  if (theme === 'book') {
        return (
      <>
        <svg className="gb" viewBox="0 0 100 139" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="gbb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0f1b4a" /><stop offset=".6" stopColor="#0a1230" /><stop offset="1" stopColor="#070d24" /></linearGradient><radialGradient id="gbr" cx=".78" cy=".3" r=".6"><stop offset="0" stopColor="#2a4fb8" stopOpacity=".55" /><stop offset="1" stopColor="#2a4fb8" stopOpacity="0" /></radialGradient></defs>
          <rect width="100" height="139" fill="url(#gbb)" /><rect width="100" height="139" fill="url(#gbr)" />
          <polygon points="46,0 70,0 38,60 24,60" fill="#1b3a94" opacity=".35" /><polygon points="78,0 100,0 100,34 62,52" fill="#162f7d" opacity=".5" /><polygon points="0,30 18,0 30,0 0,58" fill="#22479f" opacity=".3" />
        </svg>
        <span className="brand" style={{ top: 'calc(var(--u)*5)' }}><span className="logo"><img src="/gnsi-logo-top.webp" alt="" onError={e => { e.currentTarget.style.display = 'none' }} /></span><span className="bn"><b>{c.brandName}</b><span>{c.brandTag}</span></span></span>
        <span className="b-all">{c.top}</span>
        <span className="b-title" aria-label={c.t1 + ' ' + c.t2}><svg viewBox="0 0 62 36" preserveAspectRatio="xMinYMid meet" aria-hidden="true">
          {[[c.t1, 16], [c.t2, 34]].map(([t, y]) => { const L = Math.min(61, Math.max(1, String(t).length) * 10.3); return (<g key={y}>
            <text x="0" y={y} textLength={L} lengthAdjust="spacingAndGlyphs" fontSize="18.5" fontWeight="400" fontFamily="Impact,'Arial Narrow',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif" fill="#000" opacity=".45" transform="translate(.6 .9)">{t}</text>
            <text x="0" y={y} textLength={L} lengthAdjust="spacingAndGlyphs" fontSize="18.5" fontWeight="400" fontFamily="Impact,'Arial Narrow',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif" fill="#fff">{t}</text></g>) })}
        </svg></span>
        <span className="b-class">{c.cls}{c.cls2 && <small>{c.cls2}</small>}</span>
        <span className="b-exam">{c.exam}</span>
        <span className="b-banner"><small>{c.banS}</small><b>{c.banB}</b></span>
        <span className="b-based">{c.based}<span>{c.subs}</span></span>
        {who
          ? <><span className="b-photo"><span className="ph">{url ? <img src={url} alt={who} /> : <span aria-hidden="true">{initialsOf(who)}</span>}</span></span>
            <span className="b-name"><h3>{c.name}</h3><span>{c.role}</span></span></>
          : <span className="b-name" style={{ top: 'calc(var(--u)*60)' }}><h3>{c.name}</h3><span>{c.role}</span></span>}
        <span className="b-trust"><small>{c.trust}</small><b>{rows}</b><span>QUESTIONS</span></span>
        <span className="b-strip">
          <div><i style={{ color: '#ffd400' }}>1</i><span><b>Questions</b><span>{rows} set by {who ? 'the teacher' : 'the selection'}</span></span></div>
          <div><i style={{ color: '#3aa0ff' }}>2</i><span><b>{subjects} Subject{subjects === 1 ? '' : 's'}</b><span>{(stat.subjectNames || []).slice(0, 3).join(', ') || 'All subjects'}</span></span></div>
          <div><i style={{ color: '#ff4d4d' }}>3</i><span><b>Answers</b><span>{stat.answered ?? rows} with answer key</span></span></div>
          <div><i style={{ color: '#3ddc84' }}>4</i><span><b>Solutions</b><span>{stat.explained ?? 0} explained</span></span></div>
        </span>
        {hint && <span className="b-hint">▸ Open the book</span>}
      </>
    )
  }
  return (
    <>
      <svg className="geo" viewBox="0 0 100 139" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="gb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1d5be0" /><stop offset=".55" stopColor="#1442ad" /><stop offset="1" stopColor="#0c2f86" /></linearGradient></defs>
        <rect width="100" height="139" fill="url(#gb)" />
        <polygon points="0,0 46,0 0,48" fill="#2b6fe8" opacity=".55" /><polygon points="46,0 100,0 100,38 70,30" fill="#0f378f" opacity=".7" />
        <polygon points="64,2 88,36 40,36" fill="#3f93e2" opacity=".95" /><polygon points="52,2 62,2 57,12" fill="#fff" />
        <polygon points="0,52 30,40 36,70 0,86" fill="#2a63d6" opacity=".6" /><polygon points="100,44 100,92 72,70" fill="#2458c9" opacity=".6" />
        <polygon points="0,92 22,78 38,139 0,139" fill="#fff" opacity=".96" /><polygon points="10,139 30,98 52,139" fill="#2d6ee6" opacity=".55" />
        <polygon points="100,98 100,139 60,139" fill="#fff" opacity=".96" /><polygon points="100,108 86,139 70,139" fill="#1b4fc0" opacity=".5" />
        <polygon points="68,86 100,70 100,100" fill="#fff" opacity=".9" />
      </svg>
      <span className="brand"><span className="logo"><img src="/gnsi-logo-top.webp" alt="" onError={e => { e.currentTarget.style.display = 'none' }} /></span><span className="bn"><b>{c.brandName}</b><span>{c.brandTag}</span></span></span>
      <span className="kick">{c.kicker}</span>
      <span className="title" aria-label={c.t1 + ' ' + c.t2}>
        <svg viewBox="0 0 100 27" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
          <text x="50" y="16" textAnchor="middle" textLength={Math.min(92, c.t1.length * 7.1)} lengthAdjust="spacingAndGlyphs" fontSize="17" fontWeight="400" fontFamily="Impact,'Arial Narrow',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif" fill="#06226e" transform="translate(.7 .9)">{c.t1}</text>
          <text x="50" y="16" textAnchor="middle" textLength={Math.min(92, c.t1.length * 7.1)} lengthAdjust="spacingAndGlyphs" fontSize="17" fontWeight="400" fontFamily="Impact,'Arial Narrow',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif" fill="#fff">{c.t1}</text>
          <text x="50" y="26" textAnchor="middle" textLength={Math.min(78, c.t2.length * 4.4)} lengthAdjust="spacingAndGlyphs" fontSize="8.6" fontWeight="400" fontFamily="Impact,'Arial Narrow',Arial,'Nirmala UI','Noto Sans Devanagari',Mukta,sans-serif" fill="#ffd400">{c.t2}</text>
        </svg>
      </span>
      {who
        ? <><span className="portrait"><span className="ph">{url ? <img src={url} alt={who} /> : <span aria-hidden="true">{initialsOf(who)}</span>}</span></span>
          <span className="plate"><h3>{c.name}</h3><span>{c.role}</span></span></>
        : <span className="plate" style={{ top: 'calc(var(--u)*92)' }}><h3>{c.name}</h3><span>{c.role}</span></span>}
      <span className="badge" aria-hidden="true"><span className="ring" /><span className="red"><span>{String(c.badge).split(' ').map((w, i) => <span key={i}>{i ? <br /> : null}{w}</span>)}</span></span></span>
      <span className="syl"><h4>{c.sylHead}</h4><ul>{c.syl.split(/[,|\n]/).map(x => x.trim()).filter(Boolean).slice(0, 6).map(x => <li key={x}>{x}</li>)}</ul></span>
      <span className="hex"><svg viewBox="0 0 100 115" aria-hidden="true"><polygon points="50,3 96,29 96,86 50,112 4,86 4,29" fill="#0e47b8" stroke="#fff" strokeWidth="5" strokeLinejoin="round" /><polygon points="50,12 88,34 88,81 50,103 12,81 12,34" fill="none" stroke="#7bb4ff" strokeWidth="2" /></svg><div><span>{c.hexLabel}</span><b>{rows}</b></div></span>
      {hint && <span className="hint">▸ Open the book</span>}
    </>
  )
}

export default function MissionSainikBankPaper({ rows, who = '', photoName = '', role = '', institute = '', onClose }) {
  const [cover, setCover] = useState(true), [theme, setTheme] = useState('book'), [open, setOpen] = useState(false), [gone, setGone] = useState(false)
  const storeKey = 'ibp_cover_v2_' + (who || 'selection')
  const [edits, setEdits] = useState(() => { try { return JSON.parse(localStorage.getItem(storeKey)) || {} } catch { return {} } })
  const [editing, setEditing] = useState(false), [photo, setPhoto] = useState('')
  const [showAns, setShowAns] = useState(true), [showExp, setShowExp] = useState(true), [twoCol, setTwoCol] = useState(true), [book, setBook] = useState(true), [pro, setPro] = useState(true), [zoom, setZoom] = useState(1), [byMix, setByMix] = useState(false)
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k) }, [onClose])
  const shownRows = useMemo(() => rows.slice(0, LIMIT), [rows])
  // upload order (oldest first) inside each subject; subjects in A–Z order unless "mixed" is chosen
  const sections = useMemo(() => {
    const ord = [...shownRows].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || (a.id || 0) - (b.id || 0))
    if (byMix) return [{ title: 'All questions', rows: ord }]
    const m = new Map(); ord.forEach(r => m.set(r.subject || 'Other', [...(m.get(r.subject || 'Other') || []), r]))
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([title, list]) => ({ title, rows: list }))
  }, [shownRows, byMix])
  const dates = useMemo(() => { const d = rows.map(r => String(r.created_at || '').slice(0, 10)).filter(Boolean).sort(); return d.length ? (d[0] === d[d.length - 1] ? d[0] : `${d[0]} to ${d[d.length - 1]}`) : '' }, [rows])
  const answersNote = showAns ? ' · with answers' : ''
  const stat = useMemo(() => ({ answered: rows.filter(r => /^[ABCD]$/.test(r.answer || '')).length, explained: rows.filter(r => String(r.explanation || '').trim()).length, subjectNames: [...new Set(rows.map(r => r.subject).filter(Boolean))] }), [rows])
  const dflt = useMemo(() => coverDefaults(theme, { who, institute, role, stat }), [theme, who, institute, role, stat])
  const cv = { ...dflt, ...(edits[theme] || {}) }
  const setField = (k, v) => setEdits(o => { const nx = { ...o, [theme]: { ...(o[theme] || {}), [k]: v } }; try { localStorage.setItem(storeKey, JSON.stringify(nx)) } catch { /* storage blocked */ } return nx })
  const resetCover = () => { setEdits(o => { const nx = { ...o, [theme]: {} }; try { localStorage.setItem(storeKey, JSON.stringify(nx)) } catch { /* storage blocked */ } return nx }); setPhoto('') }
  const pickPhoto = f => { if (!f) return; const r = new FileReader(); r.onload = () => setPhoto(String(r.result)); r.readAsDataURL(f) }
  const [showOpts, setShowOpts] = useState(() => typeof window === 'undefined' || window.innerWidth > 760)   // phones: the options fold away so the book gets the screen
  let n = 1
  return (
    <div className="ibp" role="dialog" aria-modal="true" aria-label="Question paper preview">
      <style>{CSS + COVER_CSS}</style>
      <div className="ibp-bar">
        <b>📄 Question paper preview</b><small>{rows.length} question{rows.length === 1 ? '' : 's'}{who ? ` · ${who}` : ''}</small>
        <span style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap', marginLeft: 'auto', alignItems: 'center' }}>
          <button type="button" className="ibp-opt" aria-expanded={showOpts} onClick={() => setShowOpts(v => !v)}>⚙ {showOpts ? 'Hide options' : 'Options'}</button>
          {showOpts && <>
          <label><input type="checkbox" checked={cover} onChange={e => { setCover(e.target.checked); setOpen(false); setGone(false) }} />Book cover</label>
          {cover && <label>Cover<select value={theme} onChange={e => { setTheme(e.target.value); setOpen(false); setGone(false) }} style={{ marginLeft: 6, padding: '3px 6px', borderRadius: 8, fontWeight: 700 }}><option value="book">Study book (navy)</option><option value="blue">Study guide (blue)</option></select></label>}
          {cover && <button type="button" onClick={() => { setEditing(v => !v); setOpen(false); setGone(false) }}>{editing ? '✔ Done editing' : '✏ Edit cover'}</button>}
          {cover && open && <button type="button" onClick={() => { setOpen(false); setGone(false) }}>📕 Close book</button>}
          <label><input type="checkbox" checked={showAns} onChange={e => setShowAns(e.target.checked)} />Answers</label>
          <label><input type="checkbox" checked={showExp} onChange={e => setShowExp(e.target.checked)} />Explanations</label>
          <label><input type="checkbox" checked={byMix} onChange={e => setByMix(e.target.checked)} />One list (no subject groups)</label>
          <label><input type="checkbox" checked={pro} onChange={e => setPro(e.target.checked)} />Designer style</label>
          <label><input type="checkbox" checked={book} onChange={e => setBook(e.target.checked)} />Book layout</label>
          <label><input type="checkbox" checked={twoCol} onChange={e => setTwoCol(e.target.checked)} />Two columns</label>
          <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            <button type="button" aria-label="Smaller text" disabled={zoom <= 0.8} onClick={() => setZoom(z => Math.max(0.8, +(z - 0.1).toFixed(1)))}>A−</button>
            <small style={{ minWidth: 34, textAlign: 'center' }}>{Math.round(zoom * 100)}%</small>
            <button type="button" aria-label="Larger text" disabled={zoom >= 1.6} onClick={() => setZoom(z => Math.min(1.6, +(z + 0.1).toFixed(1)))}>A+</button>
          </span>
          </>}
          <button type="button" className="gold" onClick={() => window.print()}>🖨 Print / PDF</button>
          <button type="button" onClick={onClose} aria-label="Close the preview">✕ Close</button>
        </span>
      </div>
      {cover && editing && (
        <div className="ibp-edit" role="group" aria-label="Edit the book cover">
          {[...FIELDS[theme], ...COMMON_FIELDS].map(([k, label, wide]) => (
            <label key={k} className={wide ? 'w' : ''}><span>{label}</span><input value={cv[k] ?? ''} onChange={e => setField(k, e.target.value)} /></label>))}
          <label><span>Photo</span><input type="file" accept="image/*" onChange={e => pickPhoto(e.target.files?.[0])} /></label>
          <button type="button" onClick={resetCover}>↺ Reset cover</button>
        </div>)}
      <div className="ibp-desk">
        <div className={'ibp-stage' + (twoCol ? ' wide' : '') + (cover && !open ? ' shut' : '')}>
          {cover && <div className="ibp-print-cover" aria-hidden="true"><div className="ibp-cover ibp-cover-static"><div className={"face" + (theme === "book" ? " b" : "")}><Cover theme={theme} stat={stat} who={who} photoName={photoName} c={cv} photo={photo} rows={rows.length} subjects={new Set(rows.map(r => r.subject)).size} /></div></div></div>}
          {cover && (
            <button type="button" className={'ibp-cover' + (open ? ' swing' : '') + (gone ? ' gone' : '')} aria-label={open ? 'Book cover' : `Open the book: ${who || 'selected questions'}`} aria-expanded={open} tabIndex={open ? -1 : 0}
              onClick={() => { if (open) return; setOpen(true); setTimeout(() => setGone(true), 1250) }}>
              <span className={"face" + (theme === "book" ? " b" : "")}><Cover theme={theme} stat={stat} who={who} photoName={photoName} c={cv} photo={photo} rows={rows.length} subjects={new Set(rows.map(r => r.subject)).size} hint /></span>
              <span className="back" aria-hidden="true" />
            </button>)}
          <div className={'ibp-book' + (cover && !open ? ' shut' : '')}>
        <article className={'ibp-sheet' + (twoCol ? ' wide' : '') + (book ? ' book' : '')}>
            <header className={'ibp-head' + (pro ? ' pro' : '')}>
              {pro && <div className="kick">Question Bank</div>}
              <h1>{institute || 'Question bank'}</h1>
              <h2>{who ? (pro ? <>Questions set by <em>{who}</em></> : `Questions uploaded by ${who}`) : 'Selected questions'}</h2>
              <div className="ibp-meta"><span>Total questions: <b>{rows.length}</b></span><span>{sections.length > 1 || byMix ? `Subjects: ${[...new Set(rows.map(r => r.subject))].join(', ')}` : ''}</span><span>{dates ? `Uploaded: ${dates}` : ''}</span></div>
            </header>
            {sections.map(sec => {
              const start = n; n += sec.rows.length
              return (
                <section key={sec.title} className="ibp-sec" aria-label={sec.title}>
                  <PaperPreview cards={questionsToCards(sec.rows)} startNo={start} title={pro ? sec.title : `${sec.title} · Q${start}${sec.rows.length > 1 ? `–Q${start + sec.rows.length - 1}` : ''} · ${sec.rows.length} question${sec.rows.length === 1 ? '' : 's'}`} note={`Q${start}${sec.rows.length > 1 ? `–Q${start + sec.rows.length - 1}` : ''} · ${sec.rows.length} question${sec.rows.length === 1 ? '' : 's'}`} showAns={showAns} showExp={showExp} zoom={zoom} twoCol={twoCol} book={book} pro={pro} bare quiet />
                </section>)
            })}
            {pro && <footer className="ibp-foot"><span>{institute || 'Question bank'}</span><span>{rows.length} question{rows.length === 1 ? '' : 's'}{answersNote}</span></footer>}
            {rows.length > LIMIT && <div style={{ textAlign: 'center', color: PX.sub, fontSize: 12.5, padding: 10 }}>The first {LIMIT} of {rows.length} questions are shown. Narrow the filter to see the rest.</div>}
          </article>
          </div>
        </div>
      </div>
    </div>
  )
}
