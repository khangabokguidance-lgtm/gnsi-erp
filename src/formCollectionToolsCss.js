// formCollectionToolsCss.js — styles and small helpers shared by FormCollectionTools.jsx and AdmissionFormCollection.jsx.
import { PX } from './premiumUI'

export const SETUP_SQL = 'supabase/migrations/20270602_admission_forms_followups_history.sql'
export const isMissingTable = e => /admission_form_(followups|history)|does not exist|schema cache/i.test(e?.message || '')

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
`
