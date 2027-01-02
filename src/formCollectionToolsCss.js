// formCollectionToolsCss.js — styles and small helpers shared by FormCollectionTools.jsx and AdmissionFormCollection.jsx.
import { PX } from './premiumUI'

export const SETUP_SQL = 'supabase/migrations/20270602_admission_form_followups.sql'
export const isMissingTable = e => /admission_form_followups|does not exist|schema cache/i.test(e?.message || '')

export const TOOLS_CSS = `
.fc .fc-views{display:flex;gap:4px;padding:4px;background:#fff;border:1px solid ${PX.line};border-radius:14px;margin-bottom:12px;overflow-x:auto}
.fc .fc-views button{flex:1 0 auto;border:0;background:none;border-radius:10px;height:40px;padding:0 14px;font:700 13px/1 ${PX.sans};color:${PX.sub};cursor:pointer;white-space:nowrap}
.fc .fc-views button[aria-pressed=true]{background:linear-gradient(180deg,${PX.navy2},${PX.navy});color:#fff}
.fc .fc-views em{font-style:normal;margin-left:6px;padding:1px 7px;border-radius:99px;background:${PX.goldBg};color:#7a5a12;font-size:11px}
.fc .fc-fu{display:flex;flex-direction:column}
.fc .fc-fu-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px 16px;border-top:1px solid ${PX.line}}
.fc .fc-fu-row.off{opacity:.55}
.fc .fc-fu-main{flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:3px}
.fc .fc-fu-note{flex:1 1 100%;display:grid;gap:10px;padding:12px;border-radius:12px;background:${PX.tint};border:1px solid ${PX.line}}
.fc .fc-fu-note label{display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:700;color:${PX.sub}}
.fc .fc-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;padding:0 16px 14px}
.fc .fc-kpi{border:1px solid ${PX.line};border-radius:12px;padding:10px 12px;background:${PX.tint};display:flex;flex-direction:column;gap:3px}
.fc .fc-kpi small{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:${PX.faint}}
.fc .fc-kpi b{font-family:${PX.serif};font-size:20px;color:${PX.navy}}
.fc .fc-kpi.bad b{color:${PX.bad}}
.fc .fc-bulk{position:sticky;top:8px;z-index:5;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:10px 12px;margin-bottom:12px;border-radius:14px;background:${PX.navy};color:#fff;box-shadow:0 14px 30px -16px rgba(19,42,79,.8)}
.fc .fc-bulk b{margin-right:6px}
.fc .fc-bulk-b{height:34px;padding:0 12px;border-radius:9px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:#fff;font:700 12.5px/1 ${PX.sans};cursor:pointer}
.fc .fc-bulk-b:hover{background:rgba(255,255,255,.18)}
.fc .fc-bulk-b.bad{border-color:#f5c2bd;color:#ffd8d3}
.fc .fc-bulk .fc-clear{color:${PX.goldLt}}
.fc .fc-tick{width:18px;height:18px;cursor:pointer;accent-color:${PX.navy}}
.fc .fc-dup{margin-top:5px;display:inline-block;padding:3px 9px;border-radius:8px;border:1px solid #f5c2bd;background:${PX.badBg};color:${PX.bad};font:700 11px/1.3 ${PX.sans}}
.fc .fc-dup.soft{border-color:#f3dcae;background:${PX.warnBg};color:${PX.warn}}
.fc-hist{margin:0;padding-left:18px;display:flex;flex-direction:column;gap:8px;font-size:12.5px;color:${PX.ink}}
.fc-hist ul{margin:3px 0 0;padding-left:16px;color:${PX.sub};font-size:12px}
.fc .fcx-hero{position:relative;overflow:hidden;display:flex;flex-wrap:wrap;align-items:center;gap:18px;padding:20px 24px;border-radius:20px;margin-bottom:14px;color:#fff;
  background:radial-gradient(80% 160% at 100% 0%,rgba(184,146,58,.32),transparent 55%),linear-gradient(135deg,${PX.navyDeep},${PX.navy} 55%,${PX.navy2});box-shadow:0 22px 44px -26px rgba(19,42,79,.7)}
.fc .fcx-hero::after{content:'';position:absolute;left:0;right:0;bottom:0;height:2px;background:linear-gradient(90deg,transparent,${PX.gold},transparent)}
.fc .fcx-hero-t{flex:1 1 260px;min-width:0}
.fc .fcx-eye{font-size:10.5px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:${PX.goldLt}}
.fc .fcx-title{font-family:${PX.serif};font-size:24px;font-weight:600;margin-top:3px}
.fc .fcx-hsub{font-size:12px;color:rgba(255,255,255,.7);margin-top:3px}
.fc .fcx-hstats{display:flex;gap:8px;flex-wrap:wrap}
.fc .fcx-hstats div{display:flex;flex-direction:column;gap:2px;min-width:78px;padding:9px 13px;border-radius:13px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14)}
.fc .fcx-hstats small{font-size:9.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.6)}
.fc .fcx-hstats b{font-family:${PX.serif};font-size:20px;font-weight:600;color:#fff}
.fc .fcx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;margin-bottom:14px}
.fc .fcx-card{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:11px;padding:16px 18px;border-radius:18px;background:#fff;border:1px solid ${PX.line};
  box-shadow:0 14px 30px -26px rgba(19,42,79,.5);transition:transform .12s,border-color .12s,box-shadow .12s;font-family:${PX.sans};color:${PX.ink}}
.fc .fcx-card:hover{transform:translateY(-2px);border-color:${PX.goldLine}}
.fc .fcx-card.on{border-color:${PX.gold};box-shadow:0 0 0 3px rgba(184,146,58,.2),0 18px 34px -24px rgba(19,42,79,.6);background:linear-gradient(180deg,${PX.goldBg},#fff 45%)}
.fc .fcx-card:focus-visible{outline:2px solid ${PX.gold};outline-offset:2px}
.fc .fcx-card.none .fcx-medal{background:#f1ede3;color:${PX.faint};border-color:${PX.line2}}
.fc .fcx-card-h{display:flex;align-items:center;gap:12px}
.fc .fcx-medal{flex-shrink:0;width:44px;height:44px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:600 20px/1 ${PX.serif};color:${PX.goldLt};
  background:linear-gradient(160deg,${PX.navy2},${PX.navyDeep});border:2px solid ${PX.gold};box-shadow:0 6px 14px -6px rgba(19,42,79,.7)}
.fc .fcx-medal.lg{width:54px;height:54px;font-size:24px}
.fc .fcx-card-n{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.fc .fcx-card-n b{font-size:15px;font-weight:800}
.fc .fcx-card-n span{font-size:11.5px;color:${PX.sub};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc .fcx-big{display:flex;flex-direction:column;align-items:flex-end}
.fc .fcx-big strong{font-family:${PX.serif};font-size:30px;font-weight:600;line-height:1;color:${PX.navy}}
.fc .fcx-big small{font-size:10.5px;color:${PX.faint};font-weight:700;text-transform:uppercase;letter-spacing:.08em}
.fc .fcx-bar{display:flex;gap:2px;height:9px;border-radius:99px;overflow:hidden;background:#efeae0}
.fc .fcx-bar i{display:block;height:100%;min-width:6px}
.fc .fcx-legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;color:${PX.sub}}
.fc .fcx-legend span{display:inline-flex;align-items:center;gap:5px}
.fc .fcx-legend em{width:8px;height:8px;border-radius:50%;display:inline-block}
.fc .fcx-legend b{color:${PX.ink}}
.fc .fcx-foot{display:flex;align-items:center;gap:10px;padding-top:10px;border-top:1px dashed ${PX.line};font-size:12px;color:${PX.ink2};font-weight:600}
.fc .fcx-muted{color:${PX.faint};font-weight:600}
.fc .fcx-fee{margin-left:auto;font-family:${PX.serif};font-size:16px;color:${PX.gold};font-weight:600}
.fc .fcx-detail-h{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:16px 18px;border-bottom:1px solid ${PX.line};background:linear-gradient(90deg,${PX.goldBg},#fff 50%)}
.fc .fcx-detail-t{font-family:${PX.serif};font-size:22px;font-weight:600;color:${PX.ink}}
.fc .fcx-list{display:flex;flex-direction:column}
.fc .fcx-st{display:flex;align-items:center;gap:12px;padding:11px 18px;border-top:1px solid ${PX.line};flex-wrap:wrap}
.fc .fcx-st:first-child{border-top:0}
.fc .fcx-st:hover{background:${PX.tint}}
.fc .fcx-i{width:22px;text-align:right;font-size:11.5px;color:${PX.faint};font-weight:700;font-variant-numeric:tabular-nums}
.fc .fcx-st-m{flex:1 1 240px;min-width:0;display:flex;flex-direction:column;gap:2px}
.fc .fcx-st-m b{font-size:13.5px;color:${PX.ink}}
.fc .fcx-st-m span{font-size:11.5px;color:${PX.sub};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fc .fcx-chip{padding:3px 10px;border-radius:99px;background:#eef2f9;color:${PX.navy};font-size:11.5px;font-weight:700;white-space:nowrap}
.fc .fcx-roll{min-width:84px;text-align:right;font-size:12px;color:${PX.ink2};white-space:nowrap}
@media (max-width:640px){
  .fc .fcx-hero{padding:16px}
  .fc .fcx-hero .px-hbtn{flex:1 1 100%}
  .fc .fcx-grid{grid-template-columns:1fr}
  .fc .fcx-roll{text-align:left;min-width:0}
}
`

export const PULSE_CSS = `
.fc .fc-link{flex-wrap:wrap}
.fc .fc-tp{flex:1 1 100%;border-top:1px dashed ${PX.goldLine};padding-top:12px;margin-top:2px;display:flex;flex-direction:column;gap:10px}
.fc .fc-tp-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.fc .fc-tp-chip{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:99px;font:800 12.5px/1 ${PX.sans}}
.fc .fc-tp-warn{font-size:12.5px;color:#9B1C1C;font-weight:600}
.fc .fc-tp-stats{display:flex;gap:10px;flex-wrap:wrap}
.fc .fc-tp-stat{display:flex;flex-direction:column;gap:2px;background:#fff;border:1px solid ${PX.line};border-radius:12px;padding:8px 12px;min-width:112px}
.fc .fc-tp-stat.wide{min-width:190px}
.fc .fc-tp-stat.warn{border-color:#F3C7C7;background:#FFF8F8}
.fc .fc-tp-stat small{font-size:10.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${PX.faint}}
.fc .fc-tp-stat b{font-size:18px;color:${PX.ink};font-variant-numeric:tabular-nums}
.fc .fc-tp-of{font-size:12px;font-weight:600;color:${PX.sub}}
.fc .fc-tp-stat em{font-style:normal;font-size:11.5px;color:${PX.sub}}
.fc .fc-tp-stat.warn em{color:#9B1C1C;font-weight:600}
.fc .fc-tp-bar{height:6px;border-radius:99px;background:#EEF1F6;overflow:hidden;margin-top:4px}
.fc .fc-tp-bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,${PX.navy2},#C9A24A)}
.fc .fc-tp-stat.rooms{flex:1 1 220px}
.fc .fc-tp-rooms{display:flex;gap:6px;flex-wrap:wrap;margin-top:3px}
.fc .fc-tp-rooms span{font-size:12px;padding:3px 9px;border-radius:99px;background:${PX.goldBg};border:1px solid ${PX.goldLine};color:#5f4710;font-weight:600}
.fc .fc-tp-acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.fc .fc-tp-acts .fc-act.ghost,.fc .fc-tp-edit .fc-act.ghost{background:#fff;color:${PX.navy};border:1px solid ${PX.line}}
.fc .fc-tp-acts .fc-act:disabled{opacity:.5;cursor:not-allowed}
.fc .fc-tp-open{margin-left:auto}
.fc .fc-tp-edit{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;background:#FBFAF6;border:1px solid ${PX.goldLine};border-radius:12px;padding:12px}
.fc .fc-tp-edit label{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:${PX.faint};min-width:120px}
.fc .fc-tp-edit label.grow{flex:1 1 200px}
.fc .fc-tp-edit .px-input{height:38px;text-transform:none;letter-spacing:0}
.fc .fc-tp-edit-acts{display:flex;gap:8px}
.fc .fc-tp-err{flex:1 1 100%;color:#9B1C1C;font-size:12.5px;font-weight:600}
.fc .fc-tp-note{flex:1 1 100%;font-size:11.5px;color:${PX.sub}}
`
