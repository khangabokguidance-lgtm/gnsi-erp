import { useState, useEffect, useCallback, useRef, useMemo } from "react"
import { createPortal } from "react-dom"
import { NavIcon } from "./navIcons"
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend,
  ResponsiveContainer, Cell, PieChart, Pie,
  LineChart, Line, AreaChart, Area, RadarChart,
  Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ScatterChart, Scatter, ComposedChart, ReferenceLine,
  FunnelChart, Funnel, LabelList,
} from "recharts"
import { supabase } from "./supabase"
import AdminIntelligence from "./AdminIntelligencePage"
import AdminCentre from './AdminCentre'
import JarvisHUD from './JarvisHUD'
import { getDuesSnapshot } from './duesStore'

// ─── PROFESSIONAL INSTITUTE THEME TOKENS ────────────────────────────────────
const T = {
  // Premium "Ledger & Crest" palette — navy + brass gold on warm ivory,
  // matching the website, Parents Portal and login.
  bg:       "#F4F1EA",
  bgCard:   "#ffffff",
  bgCardAlt:"#FBF9F4",
  bgInset:  "#F1ECE0",
  border:   "#E8E1D0",
  borderMd: "#D9CFB8",
  ink:      "#0B1E3D",
  inkMid:   "#3E4A63",
  inkSub:   "#7A8398",
  gold:     "#A87A1F",
  goldLt:   "#C9A24B",
  emerald:  "#0f7a52",
  rose:     "#b3273f",
  sky:      "#1F4E8C",
  violet:   "#5b4bb8",
  amber:    "#9a6a08",
  teal:     "#0e7c72",
  pink:     "#a8336c",
  indigo:   "#4747a8",
  orange:   "#b0530f",
  lime:     "#5a7d1e",
  slate:    "#7A8398",
  slateL:   "#B3B9C6",
  navy:     "#0B1E3D",
  navyLt:   "#132B52",
  navyCard: "#ffffff",
  white:    "#ffffff",
  accent:     "#0B1E3D",
  accentSoft: "#F3EEE1",
}
const SERIF = "'Playfair Display','Source Serif 4',Georgia,serif"
const SHADOW = "0 1px 2px rgba(11,30,61,.05), 0 10px 28px rgba(11,30,61,.07)"
const SHADOW_HI = "0 2px 4px rgba(11,30,61,.08), 0 18px 40px rgba(11,30,61,.14)"

const fmt = n => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN")
const pct = (a, b) => b > 0 ? Math.round((a / b) * 100) : 0
const todayStr = () => new Date().toISOString().slice(0, 10)

const MONTHS_LIST = ["April","May","June","July","August","September","October","November","December","January","February","March"]
const MONTH_NUMS  = [4,5,6,7,8,9,10,11,12,1,2,3]
const COURSE_COLORS = [T.sky,T.violet,T.amber,T.emerald,T.rose,T.teal,T.pink,T.indigo]
const HOUSE_COLORS  = [T.amber,T.sky,T.emerald,T.violet]

const CURRENT_YEAR = (() => {
  const m = new Date().getMonth() + 1
  const y = new Date().getFullYear()
  return m >= 4 ? y : y - 1
})()

const ACADEMIC_MONTHS = MONTHS_LIST.map((month, i) => {
  const year  = i <= 8 ? CURRENT_YEAR : CURRENT_YEAR + 1
  const moNum = MONTH_NUMS[i]
  return { label: month.slice(0, 3), key: `${year}-${String(moNum).padStart(2,"0")}` }
})

// Section tab list — id must match the string passed to setSectionRef()
// for that section (see the grep of every <div ref={setSectionRef('id')}>
// below). Order here is the order tabs render in the nav bar and follows
// the order sections actually appear on the page.
const SEC_ICON = { centre:'dashboard', overview:'overview', security:'shield', intel:'intel', finance:'fees', students:'students', dropout:'dropout', admissions:'admissions', staff:'staff', attendance:'attendance', academic:'courses', tests:'exams', enquiry:'search', hostel:'hostel', houses:'awards', operations:'feesetup', batches:'batches', doubts:'doubts', parents:'parents', material:'studymaterial', results:'awards', teaching:'teaching', feesetup:'card', feeledger:'studentfeeledger', entrance:'entrance', lockers:'studylockers', syllabus:'syllabus', qbank:'questionbank', social:'social', connect:'connect', expenses:'expenses' }
const SecIcon = ({ id, fallback, size = 20 }) => SEC_ICON[id] ? <NavIcon id={SEC_ICON[id]} size={size} /> : fallback

const SECTION_TABS = [
  { id: 'centre',     icon: '🧭', label: 'J.A.R.V.I.S.' },
  { id: 'intel',      icon: '🧠', label: 'Intelligence' },
  { id: 'finance',    icon: '💰', label: 'Finance' },
  { id: 'students',   icon: '🎓', label: 'Students' },
  { id: 'dropout',    icon: '📉', label: 'Dropout' },
  { id: 'staff',      icon: '👨‍💼', label: 'Staff & HR' },
  { id: 'attendance', icon: '✅', label: 'Attendance' },
  { id: 'academic',   icon: '📚', label: 'Academic' },
  { id: 'tests',      icon: '📝', label: 'Tests' },
  { id: 'enquiry',    icon: '🔍', label: 'Enquiry' },
  { id: 'hostel',     icon: '🛏️', label: 'Hostel' },
  { id: 'operations', icon: '⚙️', label: 'Operations' },
  { id: 'batches',    icon: '🗂️', label: 'Batches' },
  { id: 'doubts',     icon: '💬', label: 'Doubts' },
  { id: 'teaching',   icon: '🖊️', label: 'Teaching' },
  { id: 'feesetup',   icon: '💳', label: 'Fee Setup' },
  { id: 'feeledger',  icon: '📒', label: 'Fee Ledger' },
  { id: 'entrance',   icon: '🏆', label: 'Entrance Exam' },
  { id: 'lockers',    icon: '🗃️', label: 'Study Lockers' },
  { id: 'syllabus',   icon: '📐', label: 'Syllabus' },
  { id: 'qbank',      icon: '❓', label: 'Question Bank' },
  { id: 'social',     icon: '📣', label: 'Social' },
  { id: 'connect',    icon: '🔗', label: 'Connect' },
  { id: 'expenses',   icon: '📉', label: 'Expenses' },
]

const statusColor = s => ({
  Enrolled:T.emerald, Admitted:T.sky, "Under Review":T.amber, Applied:T.violet,
  Overdue:T.rose, Partial:T.amber, Pending:T.slate, Done:T.emerald, Active:T.emerald,
  Inactive:T.rose, Selected:T.emerald, Shortlisted:T.sky, Rejected:T.rose,
  Open:T.sky, Closed:T.slate, Resolved:T.emerald, Unresolved:T.rose,
  Sent:T.emerald, Failed:T.rose, Delivered:T.sky, Unpaid:T.rose, Paid:T.emerald,
}[s] || T.slateL)

// Maps each KPI card to the GNSI Portal module its data actually lives in,
// so clicking it can call onNavigate(module) — same module-key convention
// used elsewhere in the portal (Student360.jsx's moduleLink buttons, e.g.
// onNavigate("students"), onNavigate("fees"), onNavigate("hostel")).
// Most KPIs in a section share that section's own module, so this is keyed
// by section with a DEFAULT fallback — only cards whose data belongs to a
// DIFFERENT module than their section (e.g. "Fee Pending" inside the
// students-heavy Overview section) need an explicit override below;
// everything else falls through to the section default.
const SECTION_MODULE_DEFAULT = {
  overview:    'students',
  finance:     'fees',
  students:    'students',
  dropout:     'students',
  admissions:  'admissions',
  staff:       'staff',
  attendance:  'attendance',
  academic:    'exams',
  tests:       'exams',
  enquiry:     'admissions',
  hostel:      'hostel',
  houses:      'hostel',
  operations:  'staff',
  batches:     'courses',
  doubts:      'teaching',
  parents:     'reception',
  material:    'learninghub',
  results:     'exams',
  teaching:    'teaching',
  feesetup:    'feesetup',
  feeledger:   'fees',
  entrance:    'learninghub',
  lockers:     'studylockers',
  syllabus:    'teaching',
  qbank:       'learninghub',
  social:      'social',
  connect:     'connect',
  expenses:    'accounts',
  intel:       'reports',
  centre:      'reports',
}

// Per-KPI overrides — only where the card's data doesn't belong to its
// own section's default module. Keyed by "<section>:<label>" exactly as
// each <KPI label="..."/> is written below.
const KPI_MODULE_OVERRIDE = {
  'overview:Exam Entries':  'exams',
  'overview:Applications':  'admissions',
  'overview:Present Today': 'attendance',
  'overview:Selections':    'exams',
  'overview:Fee Pending':   'fees',
  'overview:Net P&L':       'accounts',
  'finance:Admission Fee':  'fees',
  'finance:Flat Fee':       'fees',
  'finance:Course Fee':     'fees',
  'finance:Waivers Given':  'fees',
  'staff:Salary Bill':      'accounts',
  'expenses:Total Income':  'fees',
}

// Resolves the target module for one KPI card: explicit override first,
// else the section's own default. Returns null (no click behaviour) if
// the section has no mapped module at all.
function resolveKpiModule(section, label) {
  return KPI_MODULE_OVERRIDE[`${section}:${label}`] || SECTION_MODULE_DEFAULT[section] || null
}

async function safeFetch(queryFn) {
  try {
    const res = await queryFn()
    if (res.error) { console.warn("Supabase query warning:", res.error.message); return [] }
    return res.data || []
  } catch (e) {
    console.warn("Supabase fetch failed:", e.message)
    return []
  }
}

// FIX: Supabase/PostgREST caps a plain .select() at 1000 rows. Page through with
// .range() so tables like accounts / adm_flat_fees / adm_course_fees aren't silently
// truncated for a multi-year institute. Mirrors the pagination pattern already used
// in Accounts.jsx ("PHASE 5 FIX" there). `filterFn`, if given, receives the query
// builder so callers can chain .eq()/.in()/etc before pagination is applied.
//
// HARDENING: unlike a naive pager, this does NOT silently swallow a mid-pagination
// error and return a partial page (that would reintroduce the exact silent-truncation
// bug we're fixing). On any page error it THROWS, so loadAllData surfaces it instead of
// quietly under-counting. Returns { rows, pages, complete } so callers can assert
// completeness. MAX_PAGES is a safety bound against an infinite loop.
// Set while the dashboard is closed: the paging loops below stop asking for more pages. Without this, leaving the dashboard
// (e.g. opening Mission Sainik right after login) left ~50 table downloads running and starved the screen the user had just opened.
const dashboardStop = { stop: false }
const DASHBOARD_CLOSED = 'Dashboard closed'
async function fetchAllRows(table, selectCols, { orderCol = "created_at", filterFn } = {}) {
  const PAGE_SIZE = 1000
  const MAX_PAGES = 50 // 50k rows ceiling — raise if a single table ever exceeds this
  let all = [], from = 0, pages = 0, complete = false
  while (pages < MAX_PAGES) {
    if (dashboardStop.stop) throw new Error(DASHBOARD_CLOSED)
    let q = supabase.from(table).select(selectCols)
    if (filterFn) q = filterFn(q)
    q = q.order(orderCol, { ascending: false })
    if (orderCol !== "id") q = q.order("id", { ascending: false })   // id breaks ties so pages never skip or repeat rows
    q = q.range(from, from + PAGE_SIZE - 1)
    const { data, error } = await q
    if (error) {
      // Throw rather than break — a partial total is worse than a visible failure.
      throw new Error(`fetchAllRows(${table}) failed on page ${pages}: ${error.message}`)
    }
    all = all.concat(data || [])
    pages++
    if (!data || data.length < PAGE_SIZE) { complete = true; break }
    from += PAGE_SIZE
  }
  if (!complete) {
    console.warn(`fetchAllRows(${table}) hit MAX_PAGES (${MAX_PAGES}) — result may be truncated. Raise MAX_PAGES.`)
  }
  return { rows: all, pages, complete }
}

// ─── REUSABLE UI COMPONENTS ──────────────────────────────────────────────────

function Counter({ value, duration=1200 }) {
  const [d,setD] = useState(0)
  const s = useRef(null)
  useEffect(()=>{
    s.current=null
    const step=ts=>{
      if(!s.current) s.current=ts
      const p=Math.min((ts-s.current)/duration,1)
      setD(Math.round((1-Math.pow(1-p,3))*value))
      if(p<1) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  },[value])
  return <span>{d.toLocaleString("en-IN")}</span>
}

function ProgressBar({ value, max, color, height=6 }) {
  const w = Math.min(100, pct(value, max))
  return (
    <div style={{background:T.bgInset,borderRadius:99,height,overflow:"hidden"}}>
      <div style={{height:"100%",width:`${w}%`,borderRadius:99,background:color,transition:"width .9s cubic-bezier(.4,0,.2,1)"}}/>
    </div>
  )
}

function Panel({ children, style={}, accent, title, sub }) {
  return (
    <div style={{
      background:T.bgCard,
      border:`1px solid ${T.border}`,
      borderRadius:16,
      padding:"20px 22px",
      boxShadow:SHADOW,
      position:"relative",
      overflow:"hidden",
      ...style
    }}>
      {accent && <div style={{position:"absolute",left:0,right:0,top:0,height:3,background:`linear-gradient(90deg, ${accent}, ${accent}66)`}}/>}
      {title && (
        <div style={{marginBottom:14}}>
          <div style={{fontSize:15,fontWeight:700,color:T.ink,fontFamily:SERIF,display:"flex",alignItems:"center",gap:8}}>
            <span style={{width:4,height:15,borderRadius:3,background:T.goldLt,display:"inline-block"}}/>{title}
          </div>
          {sub && <div style={{fontSize:11.5,color:T.inkSub,marginTop:2}}>{sub}</div>}
        </div>
      )}
      {children}
    </div>
  )
}

function Badge({ label, color }) {
  return (
    <span style={{
      fontSize:10,fontWeight:700,color,textTransform:"uppercase",letterSpacing:".06em",
      background:`${color}12`,padding:"3px 9px",borderRadius:999,
      border:`1px solid ${color}2e`,
    }}>{label}</span>
  )
}

function Tip({ active, payload, label }) {
  if (!active||!payload?.length) return null
  return (
    <div style={{
      background:T.bgCard,
      border:`1px solid ${T.borderMd}`,
      borderRadius:8,padding:"10px 14px",fontSize:12,
      boxShadow:"0 4px 16px rgba(19,26,43,.12)"
    }}>
      <div style={{color:T.inkSub,marginBottom:4}}>{label}</div>
      {payload.map((p,i)=>(<div key={i} style={{color:p.color,fontWeight:700}}>{p.name}: {p.value>999?fmt(p.value):p.value}</div>))}
    </div>
  )
}

function KPI({ icon, label, value, sub, color, progress, progressMax, isMoney, trend, onClick }) {
  const [hover, setHover] = useState(false)
  const live = !!onClick
  return (
    <div
      onClick={onClick}
      role={live ? "button" : undefined}
      tabIndex={live ? 0 : undefined}
      onKeyDown={live ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } } : undefined}
      onMouseEnter={() => live && setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => live && setHover(true)}
      onBlur={() => setHover(false)}
      style={{
      background:`linear-gradient(160deg, ${T.bgCard} 55%, ${color}0f)`,
      border:`1px solid ${hover ? color+'66' : T.border}`,
      borderRadius:18,padding:"18px 18px 16px",
      display:"flex",flexDirection:"column",gap:8,
      position:"relative",overflow:"hidden",outline:"none",
      boxShadow: hover ? `0 14px 32px ${color}26, 0 2px 6px rgba(19,26,43,.06)` : SHADOW,
      transform: hover ? "translateY(-4px)" : "none",
      cursor: live ? "pointer" : "default",
      transition: "box-shadow .2s ease, border-color .2s ease, transform .2s ease",
    }}>
      <div style={{position:"absolute",left:0,right:0,top:0,height:3,background:`linear-gradient(90deg, ${color}, ${color}33)`}}/>
      <div style={{position:"absolute",right:-28,top:-28,width:100,height:100,borderRadius:"50%",background:`${color}12`,transform:hover?"scale(1.25)":"none",transition:"transform .3s ease"}}/>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",position:"relative"}}>
        <span style={{width:38,height:38,borderRadius:12,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:18,background:`${color}1a`,border:`1px solid ${color}38`}}>{icon}</span>
        <Badge label={label} color={color}/>
      </div>
      <div style={{fontSize:28,fontWeight:700,color:T.ink,letterSpacing:"-.01em",lineHeight:1,fontFamily:SERIF,position:"relative"}}>
        {isMoney ? fmt(value) : <Counter value={value}/>}
      </div>
      {sub && <div style={{fontSize:11.5,color:T.inkSub}}>{sub}</div>}
      {trend!==undefined && <div style={{fontSize:11,fontWeight:700,color:trend>=0?T.emerald:T.rose}}>{trend>=0?"▲":"▼"} {Math.abs(trend)}% vs last month</div>}
      {progress!==undefined && <ProgressBar value={progress} max={progressMax} color={color}/>}
      {live && <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",fontSize:10.5,fontWeight:700,color,marginTop:-2,letterSpacing:".04em",textTransform:"uppercase"}}>
        <span style={{opacity:hover?1:.7}}>Open module</span>
        <span style={{width:20,height:20,borderRadius:"50%",display:"inline-flex",alignItems:"center",justifyContent:"center",background:hover?color:`${color}1a`,color:hover?"#fff":color,transition:"all .2s ease",transform:hover?"translateX(2px)":"none"}}>→</span>
      </div>}
    </div>
  )
}

function Gauge({ value, max=100, color, size=90 }) {
  const r=36, cx=size/2, cy=size/2
  const circumference=2*Math.PI*r
  const arc=circumference*0.75
  const filled=arc-(arc*(1-Math.min(value,max)/max))
  return (
    <svg width={size} height={size} style={{overflow:"visible"}}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={T.bgInset} strokeWidth={8} strokeDasharray={`${arc} ${circumference-arc}`} strokeDashoffset={-circumference*0.125} strokeLinecap="round"/>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={8} strokeDasharray={`${filled} ${circumference-filled}`} strokeDashoffset={-circumference*0.125} strokeLinecap="round"/>
      <text x={cx} y={cy+6} textAnchor="middle" fill={T.ink} fontSize={16} fontWeight={700} style={{fontFamily:SERIF}}>{Math.round(value)}%</text>
    </svg>
  )
}

function Skeleton({ h=20, w="100%", r=8 }) {
  return <div style={{height:h,width:w,borderRadius:r,background:T.bgInset,animation:"shimmer 1.5s infinite"}}/>
}

function EmptyState({ msg }) {
  return <div style={{color:T.inkSub,fontSize:12,padding:"12px 0",textAlign:"center"}}>{msg}</div>
}

function SectionHeader({ icon, title, sectionId, collapsed, onToggle }) {
  const clickable = !!onToggle
  return (
    <div
      onClick={clickable ? () => onToggle(sectionId) : undefined}
      style={{
        display:"flex",alignItems:"center",gap:11,margin:"0 0 18px",paddingBottom:14,
        borderBottom:`1px solid ${T.border}`,
        cursor: clickable ? "pointer" : "default",
        userSelect: clickable ? "none" : "auto",
      }}
    >
      <span style={{width:34,height:34,borderRadius:10,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:16,background:T.navy,boxShadow:`inset 0 0 0 1px ${T.goldLt}55`}}>{icon}</span>
      <h2 style={{fontSize:20,fontWeight:700,margin:0,color:T.ink,fontFamily:SERIF,flex:1}}>{title}</h2>
      {clickable && (
        <span style={{
          fontSize:11,color:T.inkSub,transform: collapsed ? "rotate(-90deg)" : "rotate(0deg)",
          transition:"transform .15s ease", display:"inline-block",
        }}>▾</span>
      )}
    </div>
  )
}

function TableWrap({ children }) {
  return <div style={{overflowX:"auto",WebkitOverflowScrolling:"touch"}}>{children}</div>
}

// Sticky section navigation bar — one tab per dashboard section, using the
// SAME sectionRefs map setSectionRef() already populates, so clicking a
// tab scrolls exactly where the existing scrollToSection prop effect
// already knows how to scroll (no second scroll mechanism introduced).
// activeId is tracked by the parent via a scroll-spy IntersectionObserver
// so the current section highlights as the admin scrolls, not just on
// click.

// Phone: payments-app style bottom navigation (four key sections + an "All" sheet
// with a searchable icon grid of every section) replaces the scrolling pill row.
const BOTTOM_MAIN = [
  { id: 'centre', label: 'Home', icon: 'dashboard' },
  { id: 'finance', label: 'Finance', icon: 'accounts' },
  { id: 'students', label: 'Students', icon: 'students' },
  { id: 'intel', label: 'Insights', icon: 'radar' },
]
const PHONE_CSS = `.dh-bottom{position:fixed;left:0;right:0;bottom:0;z-index:120;display:grid;grid-template-columns:repeat(5,1fr);background:#132a4f;box-shadow:0 -8px 24px rgba(11,30,61,.4);padding:6px 4px calc(6px + env(safe-area-inset-bottom))}
body:has(.dh-bottom){padding-bottom:76px}
.dh-nb{background:none;border:0;display:flex;flex-direction:column;align-items:center;gap:3px;padding:3px 0;font:600 10.5px 'Plus Jakarta Sans',system-ui,sans-serif;color:#b9c3d6;cursor:pointer}
.dh-nb .dh-bi{display:flex;align-items:center;justify-content:center;width:42px;height:27px;border-radius:10px}
.dh-nb.on{color:#fff;font-weight:800}
.dh-nb.on .dh-bi{background:linear-gradient(180deg,#d4ae58,#b8923a);color:#1a1406;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 4px 10px -4px rgba(184,146,58,.8)}
.dh-nb:focus-visible,.dh-tile:focus-visible{outline:2px solid #e9d9b0;outline-offset:-2px;border-radius:10px}
.dh-scrim{position:fixed;inset:0;z-index:998;background:rgba(10,18,32,.45)}
.dh-sheet{position:fixed;left:0;right:0;bottom:0;z-index:999;max-height:82vh;display:flex;flex-direction:column;background:#faf8f3;border-radius:22px 22px 0 0;box-shadow:0 -12px 40px rgba(10,18,32,.4);animation:dhUp .2s ease both}
@keyframes dhUp{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}
.dh-grab{width:36px;height:4px;border-radius:2px;background:#d9d2c2;margin:8px auto 4px}
.dh-sh{display:flex;align-items:center;justify-content:space-between;padding:6px 18px 8px}
.dh-sh b{font-family:'Fraunces',Georgia,serif;font-size:20px;color:#0f1b2e}
.dh-x{width:34px;height:34px;border-radius:50%;border:1px solid #e8e3d8;background:#fff;font-size:16px;cursor:pointer;color:#2e3b52}
.dh-find{margin:0 16px 8px;display:flex;align-items:center;gap:8px;background:#fff;border:1px solid #e8e3d8;border-radius:12px;padding:0 12px;height:42px}
.dh-find input{flex:1;min-width:0;border:0;outline:0;background:none;font:500 14px 'Plus Jakarta Sans',system-ui,sans-serif;color:#0f1b2e}
.dh-grid{overflow-y:auto;padding:4px 10px calc(18px + env(safe-area-inset-bottom));display:grid;grid-template-columns:repeat(4,1fr);gap:4px 2px}
.dh-tile{background:none;border:0;padding:8px 2px 10px;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;font:700 11px/1.2 'Plus Jakarta Sans',system-ui,sans-serif;color:#0f1b2e;text-align:center;border-radius:12px}
.dh-tile:active{background:#f3f0e8}
.dh-tile .dh-ic{width:48px;height:48px;border-radius:15px;display:flex;align-items:center;justify-content:center;font-size:22px;color:#fff;background:linear-gradient(160deg,#1f4e8c,#0b1e3d);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 0 0 2px #fff,0 0 0 3.5px #c9a24b,0 8px 14px -8px rgba(11,30,61,.7)}
.dh-tile.on .dh-ic{background:linear-gradient(160deg,#1f4e8c,#0b1e3d);box-shadow:0 0 0 3px #fff,0 0 0 6px #c9a24b}
.dh-empty{grid-column:1/-1;text-align:center;color:#5d6b82;font-size:13px;padding:22px 0}`

function useIsPhone() {
  const [p, setP] = useState(typeof window !== "undefined" && window.innerWidth < 768)
  useEffect(() => {
    const fn = () => setP(window.innerWidth < 768)
    window.addEventListener("resize", fn)
    return () => window.removeEventListener("resize", fn)
  }, [])
  return p
}

function PhoneSectionNav({ activeId, onSelect }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const needle = q.trim().toLowerCase()
  const list = needle ? SECTION_TABS.filter(t => t.label.toLowerCase().includes(needle)) : SECTION_TABS
  const inMain = BOTTOM_MAIN.some(m => m.id === activeId)
  const pick = id => { onSelect(id); setOpen(false); setQ("") }
  return createPortal(
    <>
      <style>{PHONE_CSS}</style>
      <nav className="dh-bottom" aria-label="Dashboard sections">
        {BOTTOM_MAIN.map(m => (
          <button key={m.id} type="button" className={"dh-nb" + (activeId === m.id ? " on" : "")} onClick={() => pick(m.id)} aria-current={activeId === m.id ? "page" : undefined}>
            <span className="dh-bi"><NavIcon id={m.icon} size={20} /></span><span>{m.label}</span>
          </button>
        ))}
        <button type="button" className={"dh-nb" + (open || !inMain ? " on" : "")} onClick={() => setOpen(true)} aria-label="All dashboard sections">
          <span className="dh-bi"><NavIcon id="grid" size={20} /></span><span>All</span>
        </button>
      </nav>
      {open && (
        <>
          <div className="dh-scrim" onClick={() => setOpen(false)} />
          <div className="dh-sheet" role="dialog" aria-label="All sections">
            <div className="dh-grab" />
            <div className="dh-sh"><b>All sections</b><button type="button" className="dh-x" onClick={() => setOpen(false)} aria-label="Close">✕</button></div>
            <label className="dh-find">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#5d6b82" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></svg>
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find a section…" />
            </label>
            <div className="dh-grid">
              {list.map(t => (
                <button key={t.id} type="button" className={"dh-tile" + (t.id === activeId ? " on" : "")} onClick={() => pick(t.id)}>
                  <span className="dh-ic"><SecIcon id={t.id} fallback={t.icon} size={24} /></span>{t.label}
                </button>
              ))}
              {!list.length && <div className="dh-empty">No section matches “{q}”.</div>}
            </div>
          </div>
        </>
      )}
    </>,
    document.body
  )
}

function SectionNav({ activeId, onSelect }) {
  const isPhone = useIsPhone()
  const activeRef = useRef(null)
  useEffect(() => {
    activeRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" })
  }, [activeId])

  if (isPhone) return <PhoneSectionNav activeId={activeId} onSelect={onSelect} />
  return (
    <div style={{
      position: "sticky", top: 0, zIndex: 20,
      background: "rgba(255,255,255,.92)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
      borderBottom: `1px solid ${T.border}`, boxShadow: "0 6px 18px rgba(11,30,61,.05)",
      marginBottom: 20,
    }}>
      <div style={{
        display: "flex", gap: 6, overflowX: "auto", WebkitOverflowScrolling: "touch",
        padding: "10px 16px", scrollbarWidth: "none",
      }} className="section-nav-scroll">
        {SECTION_TABS.map(t => {
          const active = t.id === activeId
          return (
            <button
              key={t.id}
              ref={active ? activeRef : null}
              onClick={() => onSelect(t.id)}
              style={{
                display: "flex", alignItems: "center", gap: 6,
                padding: "8px 14px", whiteSpace: "nowrap", borderRadius: 999,
                background: active ? T.navy : "transparent",
                border: `1px solid ${active ? T.navy : "transparent"}`, cursor: "pointer",
                fontFamily: "inherit", fontSize: 12.5, fontWeight: active ? 700 : 600,
                color: active ? "#E2C57E" : T.inkMid,
                boxShadow: active ? "0 6px 16px rgba(11,30,61,.22)" : "none",
                transition: "background .15s ease, color .15s ease",
              }}
            >
              <span style={{display:"inline-flex",alignItems:"center",fontSize:13,opacity:active?1:.7}}><SecIcon id={t.id} fallback={t.icon} size={15} /></span>
              {t.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// AI Insight panel — dropped into each section, reading that section's
// slice of getModuleInsights(data)'s output. Renders nothing when the
// section has no insights (a quiet module is not itself worth a card).
const INSIGHT_STYLE = {
  critical: { color: "#b3273f", label: "Critical" },
  warning:  { color: "#9a6a08", label: "Watch" },
  good:     { color: "#0f7a52", label: "Nominal" },
  info:     { color: "#1e5fa8", label: "Note" },
}
function InsightPanel({ insights }) {
  if (!insights || insights.length === 0) return null
  return (
    <div style={{
      background:T.bgCardAlt,
      border:`1px solid ${T.border}`,
      borderLeft:`3px solid ${T.accent}`,
      borderRadius:8, padding:"13px 16px", marginBottom:14,
    }}>
      <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:9}}>
        <span style={{fontSize:10.5,fontWeight:700,color:T.accent,textTransform:"uppercase",letterSpacing:".07em"}}>Analysis</span>
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:7}}>
        {insights.map((ins, i) => {
          const s = INSIGHT_STYLE[ins.level] || INSIGHT_STYLE.info
          return (
            <div key={i} style={{display:"flex",gap:9,alignItems:"flex-start",fontSize:12.5,lineHeight:1.5}}>
              <span style={{
                fontSize:9,fontWeight:700,color:s.color,flexShrink:0,marginTop:2,
                padding:"1px 6px",borderRadius:3,background:`${s.color}12`,
                textTransform:"uppercase",letterSpacing:".04em",whiteSpace:"nowrap",
              }}>{s.label}</span>
              <span style={{color:T.inkMid}}>{ins.text}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── DROPOUT TRACKING ─────────────────────────────────────────────────────────
// Single function computing everything the Dropout Tracking section needs:
// counts, rate, monthly trend, breakdown by course/batch/house, and the
// detailed list itself — one pass over the students table rather than
// several scattered filters (the pattern the rest of loadAllData already
// uses per-section, e.g. courseCounts/courseBreakdown above).
//
// "Dropout" here means students.status === "Dropout" (same status value
// studentQueries.js's activeStudentFilter() excludes elsewhere in the
// portal) — this function is the one place that explicitly SURFACES that
// excluded population instead of filtering it out.
//
// Dropout rate uses ALL students ever recorded (dropouts + everyone else
// currently in the table) as the denominator, since a rate against only
// "active" students would be circular — dropouts are by definition not
// active. Takes the already-fetched student array rather than querying
// itself, so loadAllData controls the single Promise.all this participates
// in (same pagination-safety discipline as fetchAllRows elsewhere in this
// file — 1000+ students would silently truncate a second unpaginated
// fetch here otherwise).
function getDropoutData(students) {
  const all = students || []
  const dropouts = all.filter(s => s.status === "Dropout")
  const totalEver = all.length
  const dropoutRate = totalEver > 0 ? Math.round((dropouts.length / totalEver) * 1000) / 10 : 0

  // Monthly trend — by left_date if present, falling back to nothing
  // (rather than admission_date) since a student's LEAVING month is what
  // "dropout trend" means; left_date not being populated for older rows
  // just means those rows don't appear on the trend line, not that they're
  // miscounted as leaving in some other month.
  const byMonth = {}
  dropouts.forEach(s => {
    if (!s.left_date) return
    const d = new Date(s.left_date)
    if (isNaN(d)) return
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
    byMonth[key] = (byMonth[key] || 0) + 1
  })
  const trend = Object.entries(byMonth)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, count]) => {
      const [y, m] = key.split("-")
      return { month: `${MONTHS_LIST[(Number(m) + 8) % 12].slice(0, 3)} ${y}`, key, count }
    })

  const byCourse = {}
  dropouts.forEach(s => { const c = s.course || "Unassigned"; byCourse[c] = (byCourse[c] || 0) + 1 })
  const byCourseBreakdown = Object.entries(byCourse).sort((a, b) => b[1] - a[1]).map(([name, count], i) => ({ name, count, color: COURSE_COLORS[i % COURSE_COLORS.length] }))

  const byBatch = {}
  dropouts.forEach(s => { const b = s.batch || "Unassigned"; byBatch[b] = (byBatch[b] || 0) + 1 })
  const byBatchBreakdown = Object.entries(byBatch).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }))

  const byHouse = {}
  dropouts.filter(s => s.house).forEach(s => { byHouse[s.house] = (byHouse[s.house] || 0) + 1 })
  const byHouseBreakdown = Object.entries(byHouse).sort((a, b) => b[1] - a[1]).map(([name, count], i) => ({ name, count, color: HOUSE_COLORS[i % HOUSE_COLORS.length] }))

  // Recent list, most recent leave first (undated rows last) — this is
  // the "who and when" the section's table renders.
  const recentDropouts = [...dropouts].sort((a, b) => {
    if (!a.left_date && !b.left_date) return 0
    if (!a.left_date) return 1
    if (!b.left_date) return -1
    return new Date(b.left_date) - new Date(a.left_date)
  })

  return {
    totalDropouts: dropouts.length,
    totalEver,
    dropoutRate,
    trend,
    byCourse: byCourseBreakdown,
    byBatch: byBatchBreakdown,
    byHouse: byHouseBreakdown,
    recentDropouts,
    undatedCount: dropouts.filter(s => !s.left_date).length,
  }
}

// ─── AI INSIGHT ENGINE (rule-based, deterministic — no external API call) ──
// Reads the SAME `data` object every section already renders from and
// derives a short list of plain-language observations per module. Each
// insight is { level: 'critical'|'warning'|'good'|'info', text }. Nothing
// here is a network call or an LLM prompt — every sentence is a threshold
// check against numbers loadAllData() already computed, so it's instant,
// free, and never wrong in a way the underlying data isn't already wrong.
// Called once per render from the already-loaded `data` (see
// getModuleInsights(data) usage in the component body) — not during
// loadAllData itself, so a future insight rule can never block or slow
// down the actual data fetch.
function getModuleInsights(data) {
  const insights = {}
  const push = (section, level, text) => {
    insights[section] ??= []
    insights[section].push({ level, text })
  }

  // ── Overview / Finance ──
  if (data.feePending > 0) {
    push('overview', 'warning', `₹${fmt(data.feePending)} in fees is still pending collection.`)
    push('finance', 'warning', `Outstanding balance of ₹${fmt(data.feePending)} across the roster.`)
  } else if (data.totalStudents > 0) {
    push('finance', 'good', `No outstanding fee balance is currently tracked.`)
  }
  if (data.netPL < 0) {
    push('overview', 'critical', `Running at a loss this session — expenses (₹${fmt(data.totalExpenses)}) exceed income.`)
    push('expenses', 'critical', `Net P&L is negative: ₹${fmt(data.netPL)}.`)
  } else if (data.totalExpenses > 0 && data.netPL > 0) {
    push('expenses', 'good', `Profitable — ₹${fmt(data.netPL)} net after ₹${fmt(data.totalExpenses)} in expenses.`)
  }
  if (data.totalWaivers > 0) {
    push('finance', 'info', `₹${fmt(data.totalWaivers)} waived across the session so far.`)
  }

  // ── Students / Dropout ──
  if (data.dropoutData && data.totalStudents > 0) {
    const dd = data.dropoutData
    if (dd.dropoutRate > 10) push('dropout', 'critical', `Dropout rate is ${dd.dropoutRate}% — above the 10% concern threshold.`)
    else if (dd.dropoutRate > 5) push('dropout', 'warning', `Dropout rate is ${dd.dropoutRate}% — worth monitoring.`)
    else push('dropout', 'good', `Dropout rate is ${dd.dropoutRate}% — within a healthy range.`)
    if (dd.undatedCount > 0) push('dropout', 'info', `${dd.undatedCount} dropout record(s) have no left_date — trend chart is likely undercounting recent exits.`)
    if (dd.byCourse[0] && dd.totalDropouts > 0) push('dropout', 'info', `${dd.byCourse[0].name} accounts for the most dropouts (${dd.byCourse[0].count}).`)
  }
  if (data.totalStudents > 0 && data.maleStudents === 0 && data.femaleStudents === 0) {
    push('students', 'warning', `Gender is not being recorded or matched for any of the ${data.totalStudents} students on file.`)
  }
  if (data.totalStudents > 0 && data.activeStudentCount !== data.totalStudents) {
    push('students', 'info', `"${data.totalStudents}" is every student on file, including ${data.totalStudents - data.activeStudentCount} inactive/dropout. ${data.activeStudentCount} are currently active — other modules (Student360, Admin Intelligence) report the active count.`)
  }

  // ── Attendance ──
  if (data.totalToday > 0) {
    const rate = pct(data.presentToday, data.totalToday)
    if (rate < 75) push('attendance', 'critical', `Today's attendance is ${rate}% — below the 75% healthy threshold.`)
    else if (rate < 85) push('attendance', 'warning', `Today's attendance is ${rate}%, trailing the 85% target.`)
    else push('attendance', 'good', `Today's attendance is ${rate}%, meeting target.`)
    if (data.lateToday > 0) push('attendance', 'info', `${data.lateToday} student(s) marked late today.`)
  } else {
    push('attendance', 'info', `No attendance marked yet today.`)
  }

  // ── Academic / Tests ──
  if (data.atRisk > 0) push('academic', 'warning', `${data.atRisk} student(s) are scoring below 35% and need attention.`)
  if (data.passRate != null && data.passRate < 60) push('academic', 'critical', `Pass rate is ${data.passRate}% — below 60%.`)
  else if (data.passRate != null && data.passRate >= 90) push('academic', 'good', `Pass rate is strong at ${data.passRate}%.`)

  // ── Staff / Operations ──
  if (data.taskOverdue > 0) push('staff', 'warning', `${data.taskOverdue} staff task(s) are overdue.`)
  if (data.taskOverdue > 0) push('operations', 'warning', `${data.taskOverdue} overdue task(s) across departments.`)
  if (data.taskPending > 0 && data.taskDone === 0) push('operations', 'critical', `No tasks completed yet against ${data.taskPending} pending.`)

  // ── Hostel ──
  if (data.hostelTotalRooms > 0) {
    const occ = pct(data.hostelOccupied, data.hostelTotalRooms)
    if (occ >= 95) push('hostel', 'warning', `Hostel occupancy at ${occ}% — near capacity.`)
    else push('hostel', 'info', `Hostel occupancy at ${occ}% (${data.hostelOccupied}/${data.hostelTotalRooms} rooms).`)
  }

  // ── Enquiry / Admissions ──
  if (data.totalEnquiries > 0 && data.conversionRate < 20) push('enquiry', 'warning', `Lead-to-enrollment conversion is ${data.conversionRate}%, on the low side.`)
  if (data.admissionFunnel?.length && data.admApplied === 0 && data.totalAdmissions > 0) {
    push('admissions', 'info', `${data.totalAdmissions} admission record(s) on file but the status pipeline shows 0 in every stage — check whether admission status values still match what this dashboard filters on.`)
  }

  // ── Doubts ──
  if (data.unresolvedDoubts > 0 && data.totalDoubts > 0) {
    const unresolvedPct = pct(data.unresolvedDoubts, data.totalDoubts)
    if (unresolvedPct > 50) push('doubts', 'critical', `${unresolvedPct}% of student doubts remain unresolved.`)
    else if (unresolvedPct > 20) push('doubts', 'warning', `${data.unresolvedDoubts} doubt(s) still open.`)
  }

  // ── Social / Connect ──
  if (data.overdueFollowUps > 0) push('social', 'warning', `${data.overdueFollowUps} lead follow-up(s) are overdue.`)
  if (data.openGrievances > 0) push('connect', 'warning', `${data.openGrievances} grievance(s) still open.`)
  if (data.unreadReplies > 0) push('connect', 'info', `${data.unreadReplies} unread parent repl${data.unreadReplies===1?'y':'ies'}.`)

  // ── Syllabus / Teaching ──
  if (data.syllabusOverallPct != null && data.totalSyllabusTopics > 0) {
    if (data.syllabusOverallPct < 40) push('syllabus', 'critical', `Syllabus completion is only ${data.syllabusOverallPct}%.`)
    else if (data.syllabusOverallPct < 70) push('syllabus', 'warning', `Syllabus completion at ${data.syllabusOverallPct}%, behind pace.`)
  }
  if (data.overallCoverage != null && data.totalTopics > 0 && data.overallCoverage < 50) {
    push('teaching', 'warning', `Teaching log coverage is ${data.overallCoverage}% of planned topics.`)
  }

  return insights
}

// Flattens getModuleInsights() output into the handful of sentences most
// worth a daily glance — for the header briefing panel, not any one
// section. Priority: critical > warning > good/info, capped small so the
// briefing stays a briefing.
function getDailyBriefing(data, max = 5) {
  const all = getModuleInsights(data)
  const flat = Object.values(all).flat()
  const order = { critical: 0, warning: 1, good: 2, info: 3 }
  return flat.sort((a, b) => order[a.level] - order[b.level]).slice(0, max)
}

// ─── DATA LOADING ─────────────────────────────────────────────────────────────
// The last loaded dashboard, reused for a few minutes (see load() below).
const DASHBOARD_CACHE_MS = 5 * 60 * 1000
let dashboardCache = null
let duesCache = null   // { at, snap } — school-wide dues from the fee engine

// The dashboard only needs the flat / course fee tables as sums. fee_dashboard_summary (a database function, see
// supabase/migrations/20270106_fee_dashboard_summary.sql) returns them in one small answer instead of every payment row.
// Returns null when it is not installed or fails, and the caller downloads the rows as before.
let feeSummaryMissing = false
async function loadFeeSummary() {
  if (feeSummaryMissing) return null
  try {
    const { data, error } = await supabase.rpc("fee_dashboard_summary")
    if (error) { if (error.code === "PGRST202" || /fee_dashboard_summary/i.test(error.message || "")) feeSummaryMissing = true; return null }
    if (!data || !Array.isArray(data.flat) || data.course_total == null) return null
    return {
      flat: { rows: data.flat.map(r => ({ amount: Number(r.amount) || 0, status: r.status, month: r.month, year: r.year })), complete: true },
      course: { rows: [{ amount_paid: Number(data.course_total) || 0 }], complete: true },
    }
  } catch (e) { console.error("fee_dashboard_summary failed, using payment rows", e); return null }
}

async function loadAllData() {
  const today = todayStr(), nowD = new Date()

  // FIX #4: removed duplicate teaching_logs fetch (was last item in Promise.all)
  // FIX: removed expensesData (was a second, 200-row-capped query against the SAME
  // accounts table already covered by accountsData/accountsExpense — it was being
  // summed alongside accountsExpense and silently doubling totalExpenses & plTrend).
  const feeSummary = loadFeeSummary()
  const [
    studentsCountRes, studentsRes, admissionsRes, recentAdmRes,
    accountsResult, recentFeeRes, staffRes, staffTasksRes, staffScoresRes,
    attendanceTodayRes, attendanceAllRes, housesRawRes, defaultersRes,
    hostelRoomsData, hostelIncidentsData, messData, housePointsData,
    clubsData, examMarksData, sportsData,
    serviceHoursData, achievementsData, waiverData,
    batchesData, timetableData, doubtSessionsData,
    smsLogsData, studyMaterialData, selectionsData, syllabusCoverageData,
    teachingLogsRaw,
    feeStructuresData, feeOverridesData, admFlatFeesResult, admCourseFeesResult,
    entranceExamsData, entranceCandidatesData, entranceResultsData,
    studyLockersData, lockerMaterialsData, socialCampaignsData,
    socialLeadsData, socialPostsData, connectBroadcastsData,
    connectGrievancesData, connectRepliesData, qbankData, syllabusTopicsData,
    dropoutStudentsData,
  ] = await Promise.all([
    supabase.from("students").select("*", {count:"exact", head:true}),
supabase.from("students").select("gender, state, date_of_birth, created_at, hostel_type, course, batch"),
// FIX: added .order() — this query fed recentEnquiries via allAdm.slice(-6), which
    // relied on Postgres returning rows in insertion order with no ORDER BY (not guaranteed).
    Promise.resolve({ data: [] }),   // adm_applications: no screen in the portal fills this table
    Promise.resolve({ data: [] }),
    // FIX: this was a plain .select() with no .range() pagination — Supabase/PostgREST
    // silently caps that at 1000 rows. With 1534+ transactions (per Accounts.jsx's own
    // counter), this query was missing 500+ rows, which is the actual reason the
    // dashboard's "Live Fee Collection" total didn't match Accounts.jsx's "Total Income".
    // Now paginated, with the same is_soft_deleted filter Accounts.jsx uses.
    fetchAllRows("accounts","id,amount,category,entry_date,type,payment_mode,note",{
      orderCol:"id", filterFn:q=>q.eq("is_soft_deleted",false),
    }),
    supabase.from("adm_fee_collections").select("amount_paid,fee_type,adm_app_id,student_name,pay_date,pay_mode,description").eq("reverted",false).order("pay_date",{ascending:false}).limit(6),
    safeFetch(()=>supabase.from("staff_profiles").select("id,name,department,status,designation")),
    Promise.resolve([]),   // management_checklist: no screen in the portal fills this table
    safeFetch(()=>supabase.from("staff_monthly_scores").select("staff_id,month,total_score,level").order("month",{ascending:false}).limit(50)),
    safeFetch(()=>supabase.from("attendance_logs").select("status,date").eq("date",today)),
safeFetch(()=>supabase.from("attendance_logs").select("status,date").order("date",{ascending:false}).limit(1500)),
    supabase.from("houses").select("*"),
    safeFetch(()=>supabase.from("fee_invoices").select("gcc_no,student_name,course,amount_due,status,invoice_month").in("status",["Overdue","Pending","Partial"]).gt("amount_due",0).order("amount_due",{ascending:false}).limit(5)),
    safeFetch(()=>supabase.from("hostel_rooms").select("block,total_beds,occupied_beds")),
    Promise.resolve([]),   // hostel_incidents: no screen in the portal fills this table
    Promise.resolve([]),   // mess_consumption: no screen in the portal fills this table
    Promise.resolve([]),   // house_points: no screen in the portal fills this table
    Promise.resolve([]),   // clubs: no screen in the portal fills this table
    // FIX: removed dead fetches for leave_requests and staff_recruitment — their
    // results (leavesData, recruitmentData) were never used anywhere; leaveBreakdown
    // and recruitmentFunnel are hardcoded to [] below regardless.
    safeFetch(()=>supabase.from("student_scores").select("student_id,student_name,subject_name,score,max_score,test_date").order("test_date",{ascending:false}).limit(500)),
    Promise.resolve([]),   // sports_participation: no screen in the portal fills this table
    Promise.resolve([]),   // house_service_hours: no screen in the portal fills this table
    Promise.resolve([]),   // achievements: no screen in the portal fills this table
    Promise.resolve([]),   // fee_waivers: no screen in the portal fills this table
    // FIX: removed dead fetch for scholarships — result was never used (no
    // scholarshipData reference anywhere downstream).
    safeFetch(()=>supabase.from("course_batches").select("id,batch_name,course,subtype,class_name,hostel_type,session_year")),
safeFetch(()=>supabase.from("timetable_entries").select("id,class_name,subject_name,teacher_name,day_name,period_name")),
    // FIX: removed dead fetch for the "enquiries" table — the Enquiry & Lead
    // Management section actually derives everything (totalEnquiries, openEnquiries,
    // enqBySource, etc.) from admissionsRes/allAdm, so enquiriesData was never read.
    safeFetch(()=>supabase.from("doubt_sessions").select("id,student_name,batch_name,subject,topic,raised_date,resolved_date,staff_name,status")),
    Promise.resolve([]),   // sms_logs: no screen in the portal fills this table
    Promise.resolve([]),   // study_material: no screen in the portal fills this table
    Promise.resolve([]),   // selections: no screen in the portal fills this table
    safeFetch(()=>supabase.from("monthly_syllabus").select("teacher_name,subject,batch_name,total_topics,covered_topics,month")),
    // FIX #4: single fetch with all needed columns (removed duplicate)
    safeFetch(()=>supabase.from("teaching_logs").select("teacher_name,teaching_date,late_submission,submitted_at,topic_taught,classwork,remarks")),
    safeFetch(()=>supabase.from("fee_structures").select("session_year,course,batch,hostel_type,flat_fee,course_fee,admission_fee")),
    safeFetch(()=>supabase.from("student_fee_overrides").select("gcc_no,flat_fee_override,reason,created_at")),
    // FIX: removed .limit(200) — was silently dropping older flat/course fee records
    // for a 10-year-old institute; now pages through the full table via fetchAllRows.
    feeSummary.then(a=>a?a.flat:fetchAllRows("adm_flat_fees","adm_app_id,amount,status,month,year",{orderCol:"id",filterFn:q=>q.eq("paid",true).eq("reverted",false)})),
    feeSummary.then(a=>a?a.course:fetchAllRows("adm_course_fees","adm_app_id,amount_paid,status,for_month,year",{orderCol:"id",filterFn:q=>q.eq("reverted",false)})),
    safeFetch(()=>supabase.from("entrance_exams").select("id,exam_type,exam_date,status,total_seats,venue").order("exam_date",{ascending:false})),
    safeFetch(()=>supabase.from("entrance_candidates").select("id,exam_id,status,roll_number").order("created_at",{ascending:false})),
    safeFetch(()=>supabase.from("entrance_results").select("id,exam_id,total_marks,marks_obtained,result_status").order("created_at",{ascending:false})),
    safeFetch(()=>supabase.from("study_lockers").select("id,teacher_name,course,locker_name,created_at")),
    safeFetch(()=>supabase.from("study_materials").select("id,locker_id,material_type,subject,created_at").order("created_at",{ascending:false}).limit(200)),
    safeFetch(()=>supabase.from("social_campaigns").select("id,campaign_name,platform,status,budget,start_date,end_date")),
    safeFetch(()=>supabase.from("social_leads").select("id,status,source,follow_up_date,created_at").order("created_at",{ascending:false})),
    safeFetch(()=>supabase.from("social_posts").select("id,platform,status,post_date,content_type").order("post_date",{ascending:false})),
    safeFetch(()=>supabase.from("connect_broadcasts").select("id,title,channel,status,priority,created_at,recipient_count").order("created_at",{ascending:false}).limit(100)),
    safeFetch(()=>supabase.from("connect_grievances").select("id,status,created_at").order("created_at",{ascending:false})),
    safeFetch(()=>supabase.from("connect_replies").select("id,is_read,created_at").order("created_at",{ascending:false}).limit(100)),
    safeFetch(()=>supabase.from("qbank_questions").select("id,course,subject,difficulty,question_type,created_at").order("created_at",{ascending:false})),
    safeFetch(()=>supabase.from("syllabus_topics").select("id,subject_name,course,completed,completed_at,chapter_name,expected_date,display_order").order("display_order",{ascending:true})),
    // Dropout Tracking section: a dedicated students query rather than
    // widening the existing narrow-column students fetch above (line
    // ~347), which several other sections rely on staying lean. Selects
    // every column getDropoutData() actually reads (status, left_date,
    // name, gcc_no, course, batch, house, admission_date) — not '*', so
    // this doesn't inherit the same "accidentally selects a column that
    // doesn't exist" risk flagged elsewhere in this codebase.
    safeFetch(()=>supabase.from("students").select("id,name,gcc_no,status,left_date,admission_date,course,batch,house")),
  ])

  // HARDENING: unwrap the paginated {rows,pages,complete} results into plain arrays the
  // downstream code expects. Capture accounts diagnostics so we can both (a) assert the
  // fetch was complete and (b) surface the row count on-screen for deploy verification.
  const accountsData     = accountsResult.rows
  const admFlatFeesData  = admFlatFeesResult.rows
  const admCourseFeesData= admCourseFeesResult.rows
  const __accountsDiag = {
    rowCount: accountsData.length,
    pages:    accountsResult.pages,
    complete: accountsResult.complete,
  }

  // ── Finance ──
  const allIncome = accountsData.filter(r => r.type === "Income")
  // FIX #5: also track expense rows in accounts table so P&L is accurate
  const accountsExpense = accountsData.filter(r => r.type === "Expense")
  const totalFeeCollected = allIncome.reduce((s,r)=>s+(Number(r.amount)||0),0)
  const admFeeTotal    = allIncome.filter(r=>r.category==="Admission").reduce((s,r)=>s+(Number(r.amount)||0),0)
  // FIX: flatFeeTotal/courseFeeTotal now derive from the SAME accounts rows as admFeeTotal
  // (matching the categories FeeCollectionModal's upsertAccount() writes: 'Hostel' for flat
  // fees, 'Fees' for course fees) instead of separately summing adm_flat_fees/adm_course_fees.
  // This breakdown previously came from a different source than totalFeeCollected, so
  // Admission + Flat + Course never reconciled with "Total Income" shown elsewhere on this
  // dashboard or in Accounts.jsx. It now does, by construction.
  const flatFeeTotal   = allIncome.filter(r=>r.category==="Hostel").reduce((s,r)=>s+(Number(r.amount)||0),0)
  const courseFeeTotal = allIncome.filter(r=>r.category==="Fees").reduce((s,r)=>s+(Number(r.amount)||0),0)
  const feePending = 0 // fee_invoices not in use — pending calc requires fee structure setup
  const monthlyFees = ACADEMIC_MONTHS.map(m=>({month:m.label,collected:allIncome.filter(r=>r.entry_date?.startsWith(m.key)).reduce((s,r)=>s+(Number(r.amount)||0),0),target:500000}))
  const feeAging=[{bucket:"0-30 days",amount:0,count:0,color:T.amber},{bucket:"31-60 days",amount:0,count:0,color:T.orange},{bucket:"60+ days",amount:0,count:0,color:T.rose}]
  ;(defaultersRes.data||[]).forEach(d=>{if(!d.invoice_month)return;const diff=Math.floor((nowD-new Date(d.invoice_month+"-01"))/86400000);const idx=diff<=30?0:diff<=60?1:2;feeAging[idx].amount+=Number(d.amount_due)||0;feeAging[idx].count++})
  const feeWaivers=(waiverData||[]).map((w,i)=>({category:w.category,amount:Number(w.total_amount)||0,students:Number(w.student_count)||0,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const totalWaivers=feeWaivers.reduce((s,w)=>s+w.amount,0)
  const recentFeeActivity=recentFeeRes.data||[]

  // ── Admissions ──
  const allAdm=admissionsRes.data||[]
  const admApplied=allAdm.filter(a=>a.status==="Applied").length
  const admUnderReview=allAdm.filter(a=>a.status==="Under Review").length
  const admAdmitted=allAdm.filter(a=>a.status==="Admitted").length
  const admEnrolled=allAdm.filter(a=>a.status==="Enrolled").length
  const admRejected=allAdm.filter(a=>a.status==="Rejected").length
  const admWaitlisted=allAdm.filter(a=>a.status==="Waitlisted").length
  const sourceCounts={}
  allAdm.forEach(a=>{const s=a.referral_source||"Unknown";sourceCounts[s]=(sourceCounts[s]||0)+1})
  const applicationSource=Object.entries(sourceCounts).map(([name,value],i)=>({name,value,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const batchCounts={}
  allAdm.forEach(a=>{if(a.batch)batchCounts[a.batch]=(batchCounts[a.batch]||0)+1})
  const yoyAdmissions=Object.entries(batchCounts).sort((a,b)=>a[0].localeCompare(b[0])).map(([year,count])=>({year,count}))

  // FIX #2: admissionFunnel — each stage is its own exact status count, not cumulative
  const admissionFunnel=[
    {stage:"Applied",     count:admApplied,      color:T.sky},
    {stage:"Under Review",count:admUnderReview,  color:T.violet},
    {stage:"Admitted",    count:admAdmitted,      color:T.amber},
    {stage:"Enrolled",    count:admEnrolled,      color:T.emerald},
  ]

  // FIX #3: enquiryFunnel — removed hardcoded ×0.85 estimate; use real counts only
  const enquiryFunnel=[
    {stage:"Total Applications", count:allAdm.length,                                       color:T.sky},
    {stage:"Under Review",       count:admUnderReview+admAdmitted+admEnrolled,              color:T.violet},
    {stage:"Admitted",           count:admAdmitted+admEnrolled,                             color:T.amber},
    {stage:"Enrolled",           count:admEnrolled,                                          color:T.emerald},
  ]

  // ── Students ──
  const allStudents=studentsRes.data||[]
  const totalStudentsCount = studentsCountRes.count || allStudents.length
  const maleStudents=allStudents.filter(s=>s.gender==="Male"||s.gender==="male").length
  const femaleStudents=allStudents.filter(s=>s.gender==="Female"||s.gender==="female").length
  const boarders=allStudents.filter(s=>s.hostel_type==="Boarder").length

  // ── Dropout Tracking — single function, own dedicated fetch (see
  // dropoutStudentsData query above) since it needs status/left_date/name
  // columns the lean allStudents query above doesn't select. ──
  const dropoutData = getDropoutData(dropoutStudentsData)

  // Active-student count, using the SAME definition studentQueries.js's
  // activeStudentFilter() applies everywhere else in the portal (status
  // not Dropout/Inactive) — computed here from dropoutStudentsData since
  // that's the one query in this file that actually selects `status`.
  // Exists specifically so the Students KPI can show BOTH numbers side by
  // side instead of presenting the unfiltered table count as if it were
  // the same "how many students do we have" answer Student360/Admin
  // Intelligence give — those two counts are structurally different
  // (this dashboard's raw table count includes dropouts; theirs doesn't)
  // and showing only one without the other is what caused the mismatch.
  const activeStudentCount = dropoutStudentsData.filter(
    s => s.status !== 'Dropout' && s.status !== 'Inactive'
  ).length
  const dayBoarders=allStudents.filter(s=>s.hostel_type==="Day Boarder").length
  const dayScholars=allStudents.filter(s=>s.hostel_type==="Day Scholar").length
  const courseCounts={}
  allStudents.forEach(a=>{if(a.course)courseCounts[a.course]=(courseCounts[a.course]||0)+1})
  const courseBreakdown=Object.entries(courseCounts).sort((a,b)=>b[1]-a[1]).map(([name,students],i)=>({name,students,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const stateCounts={}
  allStudents.forEach(s=>{if(s.state)stateCounts[s.state]=(stateCounts[s.state]||0)+1})
  const stateData=Object.entries(stateCounts).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([state,count])=>({state,count}))
  const ageData={}
  allStudents.forEach(s=>{if(!s.date_of_birth)return;const age=Math.floor((nowD-new Date(s.date_of_birth))/31536000000);const bucket=age<16?"14-15":age<18?"16-17":age<20?"18-19":age<22?"20-21":age<24?"22-23":"24+";ageData[bucket]=(ageData[bucket]||0)+1})
  const ageDistribution=["14-15","16-17","18-19","20-21","22-23","24+"].map(age=>({age,count:ageData[age]||0}))

  // ── Staff ──
  const allStaff=staffRes||[]
  const totalStaff=allStaff.length
  const activeStaffCnt=allStaff.filter(s=>s.status==="Active").length
  const totalSalaryBill=0
  const allTasks=staffTasksRes||[]
  const taskPending=allTasks.filter(t=>t.status==="Pending").length
  const taskDone=allTasks.filter(t=>t.status==="Done").length
  // FIX #6: taskOverdue — compare against start of today, not right now
  const startOfToday = new Date(today)
  const taskOverdue=allTasks.filter(t=>t.status==="Pending"&&t.created_at&&new Date(t.created_at)<startOfToday).length
  const taskDeptMap={}
  allTasks.forEach(t=>{const d=(t.section||"Other").slice(0,8);if(!taskDeptMap[d])taskDeptMap[d]={dept:d,pending:0,done:0,overdue:0};if(t.status==="Done")taskDeptMap[d].done++;else taskDeptMap[d].pending++})
  const taskByDept=Object.values(taskDeptMap).slice(0,6)
  const slaMap={}
  allTasks.forEach(t=>{const d=(t.section||"Other").slice(0,8);if(!slaMap[d])slaMap[d]={dept:d,breaches:0,total:0};slaMap[d].total++;if(t.status==="Pending")slaMap[d].breaches++})
  const slaBreach=Object.values(slaMap).slice(0,5).map(s=>({...s,color:s.breaches>0?T.rose:T.emerald}))
  const allScores=staffScoresRes||[]
  const latestMonth=allScores[0]?.month||null
  const topStaff=[],staffRadar=[],leaveBreakdown=[],recruitmentFunnel=[],trainingHours=[]
  // FIX — salaryTrend: removed Math.random() fake variation; flat real bill per month
  const salaryTrend=ACADEMIC_MONTHS.slice(0,9).map(m=>({month:m.label,bill:totalSalaryBill}))

  // ── Attendance ──
  const todayAtt=attendanceTodayRes||[]
  const presentToday=todayAtt.filter(a=>a.status==="Present").length
  const absentToday=todayAtt.filter(a=>a.status==="Absent").length
  const lateToday=todayAtt.filter(a=>a.status==="Late").length
  const totalToday=todayAtt.length
  const weekMap={}
  ;(attendanceAllRes||[]).forEach(a=>{if(!weekMap[a.date])weekMap[a.date]={present:0,absent:0,late:0};if(a.status==="Present")weekMap[a.date].present++;else if(a.status==="Late")weekMap[a.date].late++;else weekMap[a.date].absent++})
  const attendanceWeek=Object.entries(weekMap).sort((a,b)=>a[0].localeCompare(b[0])).slice(-7).map(([date,c])=>({day:new Date(date).toLocaleDateString("en-IN",{weekday:"short"}),...c}))
  const monthlyAttTrend=ACADEMIC_MONTHS.map(m=>{const entries=(attendanceAllRes||[]).filter(a=>a.date?.startsWith(m.key));const total=entries.length;const present=entries.filter(a=>a.status==="Present").length;return{month:m.label,rate:total>0?pct(present,total):0}})

  // ── Academic ──
  const subjectMap={}
  examMarksData.forEach(e=>{if(!e.subject_name)return;if(!subjectMap[e.subject_name])subjectMap[e.subject_name]={total:0,max:0,pass:0,count:0};const pctScore=pct(Number(e.score),Number(e.max_score));subjectMap[e.subject_name].total+=Number(e.score)||0;subjectMap[e.subject_name].max+=Number(e.max_score)||0;subjectMap[e.subject_name].count++;if(pctScore>=40)subjectMap[e.subject_name].pass++})
  const subjectScores=Object.entries(subjectMap).map(([subject,v])=>({subject:subject.slice(0,10),avg:v.max>0?Math.round(v.total/v.max*100):0,pass:v.count>0?pct(v.pass,v.count):0}))
  const gradeMap={"A+":0,"A":0,"B+":0,"B":0,"C":0,"D":0}
  examMarksData.forEach(e=>{const p=pct(Number(e.score),Number(e.max_score));if(p>=95)gradeMap["A+"]++;else if(p>=80)gradeMap["A"]++;else if(p>=65)gradeMap["B+"]++;else if(p>=50)gradeMap["B"]++;else if(p>=35)gradeMap["C"]++;else gradeMap["D"]++})
  const gradeCols=[T.emerald,T.sky,T.violet,T.amber,T.orange,T.rose]
  const gradeDistribution=Object.entries(gradeMap).map(([grade,count],i)=>({grade,count,color:gradeCols[i]}))
  const avgScore_all=examMarksData.length>0?pct(examMarksData.reduce((s,e)=>s+(Number(e.score)||0),0),examMarksData.reduce((s,e)=>s+(Number(e.max_score)||0),0)):0
  const passCount=examMarksData.filter(e=>pct(Number(e.score),Number(e.max_score))>=40).length
  const passRate=examMarksData.length>0?pct(passCount,examMarksData.length):null   // null = no marks yet (not 0% pass)
  const aPlusCount=gradeMap["A+"]
  const atRisk=gradeMap["D"]

  // ── Tests ──
  const totalTests=[...new Set(examMarksData.map(t=>t.test_date))].length
  const totalTestEntries=examMarksData.length
  const avgTestScore=avgScore_all
  // FIX: removed testTypeMap/testByType and batchScoreMap/batchScores — both grouped
  // by t.gcc_no, but the student_scores query doesn't select gcc_no (this table has no
  // batch/class column at all), so every row silently fell into a single "Unknown"
  // bucket. testByType was dead code anyway (never rendered). The "By Class" panel now
  // shows testSubjectScores (by Subject) instead — real data that was already being
  // computed but never displayed.
  const studentScoreMap={}
  examMarksData.forEach(t=>{const id=t.student_id;if(!studentScoreMap[id])studentScoreMap[id]={name:t.student_name||String(id),batch:"Unknown",total:0,max:0,count:0};studentScoreMap[id].total+=Number(t.score)||0;studentScoreMap[id].max+=Number(t.max_score)||0;studentScoreMap[id].count++})
  const topPerformers=Object.values(studentScoreMap).map(s=>({...s,avg:s.max>0?pct(s.total,s.max):0})).sort((a,b)=>b.avg-a.avg).slice(0,8)
  const atRiskStudents=Object.values(studentScoreMap).filter(s=>s.max>0&&pct(s.total,s.max)<40)
  const testSubjectScores=subjectScores.map((s,i)=>({...s,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const testMonthMap={}
  examMarksData.forEach(t=>{const mo=t.test_date?.slice(0,7);if(!mo)return;if(!testMonthMap[mo])testMonthMap[mo]={total:0,max:0};testMonthMap[mo].total+=Number(t.score)||0;testMonthMap[mo].max+=Number(t.max_score)||0})
  const testTrend=ACADEMIC_MONTHS.map(m=>({month:m.label,avg:testMonthMap[m.key]?.max>0?pct(testMonthMap[m.key].total,testMonthMap[m.key].max):0}))

  // ── Hostel ──
  const hostelRooms=hostelRoomsData.map((r,i)=>({block:r.block||`Block ${String.fromCharCode(65+i)}`,total:Number(r.total_beds)||0,occupied:Number(r.occupied_beds)||0,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const hostelTotalRooms=hostelRooms.reduce((s,r)=>s+r.total,0)
  const hostelOccupied=hostelRooms.reduce((s,r)=>s+r.occupied,0)
  const hostelVacant=hostelTotalRooms-hostelOccupied
  const messMonthMap={}
  messData.forEach(m=>{const mo=m.meal_date?.slice(0,7);if(!mo)return;if(!messMonthMap[mo])messMonthMap[mo]={breakfast:0,lunch:0,dinner:0};messMonthMap[mo].breakfast+=Number(m.breakfast)||0;messMonthMap[mo].lunch+=Number(m.lunch)||0;messMonthMap[mo].dinner+=Number(m.dinner)||0})
  // FIX: was ACADEMIC_MONTHS.slice(0,8), which only covers Apr-Nov and silently
  // drops any Dec/Jan/Feb/Mar data that messMonthMap/incidentMonthMap actually has.
  const messChartData=ACADEMIC_MONTHS.map(m=>({month:m.label,...(messMonthMap[m.key]||{breakfast:0,lunch:0,dinner:0})}))
  const incidentMonthMap={}
  hostelIncidentsData.forEach(inc=>{const mo=inc.incident_date?.slice(0,7);if(!mo)return;incidentMonthMap[mo]=(incidentMonthMap[mo]||0)+1})
  const hostelIncidentChart=ACADEMIC_MONTHS.map(m=>({month:m.label,count:incidentMonthMap[m.key]||0}))

  // ── Houses ──
  const rawHouses=housesRawRes.data||[]
  const houseNames=rawHouses.length>0?rawHouses.map(h=>h.name||h.house_name):(housePointsData.length>0?[...new Set(housePointsData.map(h=>h.house_name))]:["Phoenix","Falcon","Eagle","Titan"])
  const houseAggMap={}
  housePointsData.forEach(h=>{const name=h.house_name;if(!houseAggMap[name])houseAggMap[name]={name,academic:0,sports:0,cultural:0,discipline:0};houseAggMap[name].academic+=Number(h.academic)||0;houseAggMap[name].sports+=Number(h.sports)||0;houseAggMap[name].cultural+=Number(h.cultural)||0;houseAggMap[name].discipline+=Number(h.discipline)||0})
  const housePoints=houseNames.map((name,i)=>{const agg=houseAggMap[name]||{academic:0,sports:0,cultural:0,discipline:0};const total=agg.academic+agg.sports+agg.cultural+agg.discipline;return{...agg,name,points:total,color:HOUSE_COLORS[i%HOUSE_COLORS.length]}}).sort((a,b)=>b.points-a.points)
  const serviceHours=serviceHoursData.length>0?serviceHoursData.map((h,i)=>({house:h.house_name,hours:Number(h.hours)||0,color:HOUSE_COLORS[i%HOUSE_COLORS.length]})):houseNames.map((h,i)=>({house:h,hours:0,color:HOUSE_COLORS[i%HOUSE_COLORS.length]}))
  const clubsFormatted=clubsData.map((c,i)=>({name:c.name,members:Number(c.member_count)||0,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const sportsFormatted=sportsData.map(s=>({sport:s.sport,count:Number(s.student_count)||0}))
  const achievementsFormatted=achievementsData.map(a=>({title:a.title,house:a.house_name||"—",date:a.achieved_date?.slice(0,7)||"—"}))

  // ── Batches ──
  const totalBatches=batchesData.length
const activeBatches=batchesData.length
// NOTE: course_batches isn't queried for a capacity column, so this is genuinely
// untracked (not zero) — see the "Cap: —" / "N/A" fallback in the Batches section JSX.
const totalCapacity=0
const totalStrength=admEnrolled
const batchFillRate=0
const batchTypeMap={}
batchesData.forEach(b=>{const t=b.course||"Regular";batchTypeMap[t]=(batchTypeMap[t]||0)+1})
  const batchByType=Object.entries(batchTypeMap).map(([name,count],i)=>({name,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const DAY_ABBR={"Monday":"Mon","Tuesday":"Tue","Wednesday":"Wed","Thursday":"Thu","Friday":"Fri","Saturday":"Sat","Sunday":"Sun"}
  const timetableByDay={}
  timetableData.forEach(t=>{const d=DAY_ABBR[t.day_name]||t.day_name||"Mon";if(!timetableByDay[d])timetableByDay[d]=0;timetableByDay[d]++})
  const timetableChart=["Mon","Tue","Wed","Thu","Fri","Sat"].map(d=>({day:d,classes:timetableByDay[d]||0}))

  // ── Enquiry ──
  const totalEnquiries=allAdm.length
  const openEnquiries=allAdm.filter(a=>a.status==="Applied"||a.status==="Under Review").length
  const convertedEnq=admEnrolled
  const conversionRate=pct(convertedEnq,totalEnquiries)
  const followUpDue=openEnquiries
  const enqSourceMap={}
  allAdm.forEach(a=>{const s=a.referral_source||"Unknown";enqSourceMap[s]=(enqSourceMap[s]||0)+1})
  const enqBySource=Object.entries(enqSourceMap).map(([name,count],i)=>({name,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const enqCourseMap={}
  allAdm.forEach(a=>{const c=a.course||"Unknown";enqCourseMap[c]=(enqCourseMap[c]||0)+1})
  const enqByCourse=Object.entries(enqCourseMap).sort((a,b)=>b[1]-a[1]).map(([name,count],i)=>({name,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const enqMonthMap={}
  allAdm.forEach(a=>{const mo=a.created_at?.slice(0,7);if(!mo)return;if(!enqMonthMap[mo])enqMonthMap[mo]={enquiries:0,converted:0};enqMonthMap[mo].enquiries++;if(a.status==="Enrolled")enqMonthMap[mo].converted++})
  const enqTrend=ACADEMIC_MONTHS.map(m=>({month:m.label,enquiries:enqMonthMap[m.key]?.enquiries||0,converted:enqMonthMap[m.key]?.converted||0}))
  const recentEnquiries=allAdm.slice(-6).reverse().map(a=>({name:a.applicant_name,course_interest:a.course,source:a.referral_source||"—",status:a.status,follow_up_date:a.created_at?.slice(0,10)}))

  // ── Doubts / SMS / Material ──
  // FIX: these were all hardcoded to 0/[] even though doubtSessionsData, smsLogsData,
  // and studyMaterialData were being fetched in full — the JSX unconditionally showed
  // "no data yet" regardless of what was actually in the tables. Now computed for real.
  const totalDoubts=doubtSessionsData.length
  const resolvedDoubts=doubtSessionsData.filter(d=>d.status==="Resolved"||!!d.resolved_date).length
  const unresolvedDoubts=totalDoubts-resolvedDoubts
  const resolutionHrsList=doubtSessionsData.filter(d=>d.raised_date&&d.resolved_date).map(d=>(new Date(d.resolved_date)-new Date(d.raised_date))/3600000).filter(h=>h>=0)
  const avgResolutionHrs=resolutionHrsList.length>0?Math.round(resolutionHrsList.reduce((s,h)=>s+h,0)/resolutionHrsList.length):0
  const doubtSubjectMap={}
  doubtSessionsData.forEach(d=>{const s=d.subject||"Other";doubtSubjectMap[s]=(doubtSubjectMap[s]||0)+1})
  const doubtsBySubject=Object.entries(doubtSubjectMap).sort((a,b)=>b[1]-a[1]).map(([subject,count],i)=>({subject,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const doubtBatchMap={}
  doubtSessionsData.forEach(d=>{const b=d.batch_name||"Unknown";doubtBatchMap[b]=(doubtBatchMap[b]||0)+1})
  const doubtsByBatch=Object.entries(doubtBatchMap).sort((a,b)=>b[1]-a[1]).map(([batch,count],i)=>({batch,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const doubtStaffMap={}
  doubtSessionsData.forEach(d=>{const t=d.staff_name||"Unassigned";if(!doubtStaffMap[t])doubtStaffMap[t]={name:t,total:0,resolved:0};doubtStaffMap[t].total++;if(d.status==="Resolved"||d.resolved_date)doubtStaffMap[t].resolved++})
  const doubtStaffLeaderboard=Object.values(doubtStaffMap).sort((a,b)=>b.resolved-a.resolved).slice(0,8)
  const doubtRaisedMonthMap={},doubtResolvedMonthMap={}
  doubtSessionsData.forEach(d=>{const mo=d.raised_date?.slice(0,7);if(mo)doubtRaisedMonthMap[mo]=(doubtRaisedMonthMap[mo]||0)+1;const rmo=d.resolved_date?.slice(0,7);if(rmo)doubtResolvedMonthMap[rmo]=(doubtResolvedMonthMap[rmo]||0)+1})
  const doubtTrend=ACADEMIC_MONTHS.map(m=>({month:m.label,raised:doubtRaisedMonthMap[m.key]||0,resolved:doubtResolvedMonthMap[m.key]||0}))

  const totalSMSSent=smsLogsData.reduce((s,l)=>s+(Number(l.count)||1),0)
  const smsSent=smsLogsData.filter(l=>l.status==="Sent"||l.status==="Delivered").reduce((s,l)=>s+(Number(l.count)||1),0)
  const smsFailed=smsLogsData.filter(l=>l.status==="Failed").reduce((s,l)=>s+(Number(l.count)||1),0)
  const smsDeliveryRate=totalSMSSent>0?pct(smsSent,totalSMSSent):0
  const smsTypeMap={}
  smsLogsData.forEach(l=>{const t=l.message_type||"Other";smsTypeMap[t]=(smsTypeMap[t]||0)+(Number(l.count)||1)})
  const smsByType=Object.entries(smsTypeMap).sort((a,b)=>b[1]-a[1]).map(([type,count],i)=>({type,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const smsMonthMap={}
  smsLogsData.forEach(l=>{const mo=l.sent_at?.slice(0,7);if(!mo)return;smsMonthMap[mo]=(smsMonthMap[mo]||0)+(Number(l.count)||1)})
  const smsTrend=ACADEMIC_MONTHS.map(m=>({month:m.label,count:smsMonthMap[m.key]||0}))

  const totalMaterials=studyMaterialData.length
  const distributedMat=studyMaterialData.filter(m=>m.distributed_date||(Number(m.distributed_copies)||0)>0).length
  const pendingDistribution=totalMaterials-distributedMat
  const totalCopies=studyMaterialData.reduce((s,m)=>s+(Number(m.total_copies)||0),0)
  const distributedCopies=studyMaterialData.reduce((s,m)=>s+(Number(m.distributed_copies)||0),0)
  const materialTypeMap={}
  studyMaterialData.forEach(m=>{const t=m.material_type||"Other";materialTypeMap[t]=(materialTypeMap[t]||0)+1})
  const materialByType=Object.entries(materialTypeMap).sort((a,b)=>b[1]-a[1]).map(([type,count],i)=>({type,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const materialSubjectMap={}
  studyMaterialData.forEach(m=>{const s=m.subject||"Other";materialSubjectMap[s]=(materialSubjectMap[s]||0)+1})
  const materialBySubject=Object.entries(materialSubjectMap).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([subject,count],i)=>({subject,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))

  // ── Selections ──
  const totalSelections=selectionsData.length
  const jnvSelections=selectionsData.filter(s=>s.exam_name?.toLowerCase().includes("jnv")||s.exam_name?.toLowerCase().includes("navodaya")).length
  const sainikSelections=selectionsData.filter(s=>s.exam_name?.toLowerCase().includes("sainik")).length
  const otherSelections=totalSelections-jnvSelections-sainikSelections
  const selectionByYear={}
  selectionsData.forEach(s=>{const y=s.year||"Unknown";selectionByYear[y]=(selectionByYear[y]||0)+1})
  const selectionTrend=Object.entries(selectionByYear).sort((a,b)=>a[0].localeCompare(b[0])).map(([year,count])=>({year,count}))
  const selectionByExam={}
  selectionsData.forEach(s=>{const e=s.exam_name||"Other";selectionByExam[e]=(selectionByExam[e]||0)+1})
  const selByExam=Object.entries(selectionByExam).map(([name,count],i)=>({name,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const selectionByBatch={}
  selectionsData.forEach(s=>{const b=s.batch_name||"Unknown";selectionByBatch[b]=(selectionByBatch[b]||0)+1})
  const selByBatch=Object.entries(selectionByBatch).map(([batch,count],i)=>({batch,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const recentSelections=selectionsData.slice(-8).reverse()

  // ── Teaching ──
  const totalTopics=syllabusCoverageData.reduce((s,r)=>s+(Number(r.total_topics)||0),0)
  const coveredTopics=syllabusCoverageData.reduce((s,r)=>s+(Number(r.covered_topics)||0),0)
  const overallCoverage=pct(coveredTopics,totalTopics)
  const teacherCoverageMap={}
  syllabusCoverageData.forEach(r=>{const t=r.teacher_name||"Unknown";if(!teacherCoverageMap[t])teacherCoverageMap[t]={name:t,total:0,covered:0,subjects:new Set()};teacherCoverageMap[t].total+=Number(r.total_topics)||0;teacherCoverageMap[t].covered+=Number(r.covered_topics)||0;if(r.subject)teacherCoverageMap[t].subjects.add(r.subject)})
  const teacherCoverage=Object.values(teacherCoverageMap).map(t=>({name:t.name,total:t.total,covered:t.covered,pct:t.total>0?pct(t.covered,t.total):0,subjects:t.subjects.size})).sort((a,b)=>b.pct-a.pct)
  const subjectCoverageMap={}
  syllabusCoverageData.forEach(r=>{const s=r.subject||"Other";if(!subjectCoverageMap[s])subjectCoverageMap[s]={total:0,covered:0};subjectCoverageMap[s].total+=Number(r.total_topics)||0;subjectCoverageMap[s].covered+=Number(r.covered_topics)||0})
  const subjectCoverage=Object.entries(subjectCoverageMap).map(([subject,v],i)=>({subject:subject.slice(0,10),total:v.total,covered:v.covered,pct:v.total>0?pct(v.covered,v.total):0,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const coverageMonthMap={}
  syllabusCoverageData.forEach(r=>{const mo=r.month||"";if(!mo)return;if(!coverageMonthMap[mo])coverageMonthMap[mo]={total:0,covered:0};coverageMonthMap[mo].total+=Number(r.total_topics)||0;coverageMonthMap[mo].covered+=Number(r.covered_topics)||0})
  const coverageTrend=ACADEMIC_MONTHS.map(m=>({month:m.label,pct:coverageMonthMap[m.key]?.total>0?pct(coverageMonthMap[m.key].covered,coverageMonthMap[m.key].total):0}))
  const wc=str=>str?.trim().split(/\s+/).filter(Boolean).length||0
  const teacherLogMap={}
  teachingLogsRaw.forEach(l=>{const name=l.teacher_name||"Unknown";if(!teacherLogMap[name])teacherLogMap[name]=[];teacherLogMap[name].push(l)})

  // FIX #8: teacherStreaks — fixed off-by-one; now counts consecutive dates ending at/before today
  const teacherStreaks=Object.entries(teacherLogMap).map(([name,logs])=>{
    const dates=[...new Set(logs.map(l=>l.teaching_date).filter(Boolean))].sort()
    let streak=0
    if(dates.length>0){
      // Walk backwards from most-recent date, counting consecutive calendar days
      const todayMs=new Date(today).getTime()
      let expectedMs=null
      for(let i=dates.length-1;i>=0;i--){
        const dMs=new Date(dates[i]).getTime()
        if(expectedMs===null){
          // Allow the streak to start from today OR yesterday (today may not be logged yet)
          if(todayMs-dMs<=86400000){expectedMs=dMs-86400000;streak++}
          else break
        } else {
          if(dMs===expectedMs){expectedMs=dMs-86400000;streak++}
          else break
        }
      }
    }
    const monthKey=today.slice(0,7)
    const loggedDays=new Set(logs.filter(l=>l.teaching_date?.startsWith(monthKey)).map(l=>l.teaching_date)).size
    const missingDays=Math.max(0,new Date().getDate()-loggedDays)
    const lateCount=logs.filter(l=>l.late_submission).length
    const avgWc=logs.length>0?Math.round(logs.reduce((s,l)=>s+wc(l.topic_taught)+wc(l.classwork)+wc(l.remarks),0)/logs.length):0
    return{name,streak,totalLogs:logs.length,missingDays,lateCount,avgWc}
  }).sort((a,b)=>b.streak-a.streak)

  // ── Expenses ──
  // FIX: gnsiExpTotal previously summed expensesData (a separately-fetched, 200-row-capped
  // query against the SAME accounts table as accountsExpense), then ADDED it to acctExpTotal.
  // That double-counted every expense row, inflating totalExpenses (and deflating netPL) by
  // up to 2x. accountsExpense (from the paginated accountsData fetch) is the single correct
  // source — same one Accounts.jsx uses — so it's now used alone, with no second source to merge.
  const acctExpTotal = accountsExpense.reduce((s,r)=>s+(Number(r.amount)||0),0)
  const totalExpenses = acctExpTotal
  const netPL=totalFeeCollected-totalExpenses

  const expenseCategoryMap={}
  accountsExpense.forEach(r=>{const c=r.category||"Other";expenseCategoryMap[c]=(expenseCategoryMap[c]||0)+(Number(r.amount)||0)})
  const expenseByCategory=Object.entries(expenseCategoryMap).sort((a,b)=>b[1]-a[1]).map(([name,amount],i)=>({name,amount,color:COURSE_COLORS[i%COURSE_COLORS.length]}))

  const expenseMonthMap={}
  accountsExpense.forEach(r=>{const mo=r.entry_date?.slice(0,7);if(!mo)return;expenseMonthMap[mo]=(expenseMonthMap[mo]||0)+(Number(r.amount)||0)})
  const plTrend=ACADEMIC_MONTHS.map(m=>({month:m.label,income:allIncome.filter(r=>r.entry_date?.startsWith(m.key)).reduce((s,r)=>s+(Number(r.amount)||0),0),expense:expenseMonthMap[m.key]||0})).map(m=>({...m,pl:m.income-m.expense}))
  const recentExpenses=[...accountsExpense].sort((a,b)=>(b.entry_date||"").localeCompare(a.entry_date||"")).slice(0,6)

  // ── Notifications ──
  const notifications=[]
  if(taskOverdue>0)notifications.push({type:"warning",msg:`${taskOverdue} checklist tasks overdue`,time:"Just now"})
  if(defaultersRes.data?.length>0)notifications.push({type:"error",msg:`${defaultersRes.data.length} students have outstanding fees`,time:"Today"})
  if(recentFeeActivity.length>0){const last=recentFeeActivity[0];notifications.push({type:"success",msg:`${fmt(last.amount_paid||0)} collected — ${last.description||last.fee_type||"fee"}`,time:last.pay_date||"Today"})}
  if(openEnquiries>0)notifications.push({type:"info",msg:`${openEnquiries} applications pending review`,time:"This week"})

  // ── Fee Setup ──
  const totalFeeStructures=feeStructuresData.length
  const activeSessionStructures=feeStructuresData.filter(f=>f.session_year===`${CURRENT_YEAR}-${CURRENT_YEAR+1}`)
  const uniqueCourses_fs=[...new Set(feeStructuresData.map(f=>f.course).filter(Boolean))]
  const feeStructureByCourse=uniqueCourses_fs.map((course,i)=>{const rows=activeSessionStructures.filter(f=>f.course===course);const avgFlat=rows.length>0?Math.round(rows.reduce((s,r)=>s+(Number(r.flat_fee)||0),0)/rows.length):0;const avgCourse=rows.length>0?Math.round(rows.reduce((s,r)=>s+(Number(r.course_fee)||0),0)/rows.length):0;return{course,avgFlat,avgCourse,count:rows.length,color:COURSE_COLORS[i%COURSE_COLORS.length]}})
  const totalOverrides=feeOverridesData.length
  const hostelBreakdown_fs=["Boarder","Day Boarder","Day Scholar"].map((ht,i)=>{const rows=activeSessionStructures.filter(f=>f.hostel_type===ht);const avgFlat=rows.length>0?Math.round(rows.reduce((s,r)=>s+(Number(r.flat_fee)||0),0)/rows.length):0;return{hostel:ht,avgFlat,count:rows.length,color:COURSE_COLORS[i%COURSE_COLORS.length]}})
  const flatFeeTotal_fs=admFlatFeesData.reduce((s,r)=>s+(Number(r.amount)||0),0)
  const flatFeePaid_fs=admFlatFeesData.filter(r=>r.status==="Paid").reduce((s,r)=>s+(Number(r.amount)||0),0)
  const courseFeeTotal_fs=admCourseFeesData.reduce((s,r)=>s+(Number(r.amount_paid)||0),0)

  // FIX #9: flatFeeMonthMap — robust month→number conversion; handles name strings, numeric strings, integers
  const MONTH_NAME_TO_NUM={"January":"01","February":"02","March":"03","April":"04","May":"05","June":"06","July":"07","August":"08","September":"09","October":"10","November":"11","December":"12"}
  const flatFeeMonthMap={}
  admFlatFeesData.forEach(r=>{
    const raw = r.month
    let mo = MONTH_NAME_TO_NUM[raw]          // "April" → "04"
    if(!mo){
      const n = parseInt(raw, 10)
      if(!isNaN(n) && n>=1 && n<=12) mo = String(n).padStart(2,"0")  // 4 or "4" → "04"
    }
    if(!mo) return  // unrecognisable value — skip silently
    const k=`${r.year||"?"}-${mo}`
    flatFeeMonthMap[k]=(flatFeeMonthMap[k]||0)+(Number(r.amount)||0)
  })
  const flatFeeTrend=ACADEMIC_MONTHS.map(m=>({month:m.label,amount:flatFeeMonthMap[m.key]||0}))

  // ── Entrance ──
  const totalEntranceExams=entranceExamsData.length
  const completedExams=entranceExamsData.filter(e=>e.status==="Completed").length
  const scheduledExams=entranceExamsData.filter(e=>e.status==="Scheduled").length
  const totalEntranceCandidates=entranceCandidatesData.length
  const appearedCandidates=entranceCandidatesData.filter(c=>c.status==="Appeared").length
  const passedCandidates=entranceResultsData.filter(r=>r.result_status==="Pass").length
  const admittedFromEntrance=entranceResultsData.filter(r=>r.result_status==="Admitted").length
  const entrancePassRate=appearedCandidates>0?pct(passedCandidates,appearedCandidates):0
  const entranceTypeMap={}
  entranceExamsData.forEach(e=>{const t=e.exam_type||"Other";if(!entranceTypeMap[t])entranceTypeMap[t]={type:t,total:0,completed:0};entranceTypeMap[t].total++;if(e.status==="Completed")entranceTypeMap[t].completed++})
  const entranceByType=Object.values(entranceTypeMap).map((t,i)=>({...t,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const candidateStatusMap={}
  entranceCandidatesData.forEach(c=>{const s=c.status||"Registered";candidateStatusMap[s]=(candidateStatusMap[s]||0)+1})
  const candidatesByStatus=Object.entries(candidateStatusMap).map(([status,count],i)=>({status,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const recentEntranceExams=entranceExamsData.slice(0,6)

  // ── Study Lockers ──
  const totalLockers=studyLockersData.length
  const lockerCourseMap={}
  studyLockersData.forEach(l=>{const c=l.course||"Other";lockerCourseMap[c]=(lockerCourseMap[c]||0)+1})
  const lockersByCourse=Object.entries(lockerCourseMap).map(([course,count],i)=>({course,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const totalLockerMaterials=lockerMaterialsData.length
  const lockerMatTypeMap={}
  lockerMaterialsData.forEach(m=>{const t=m.material_type||"notes";lockerMatTypeMap[t]=(lockerMatTypeMap[t]||0)+1})
  const lockerMatByType=Object.entries(lockerMatTypeMap).sort((a,b)=>b[1]-a[1]).map(([type,count],i)=>({type,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const lockerTeacherMap={}
  studyLockersData.forEach(l=>{const t=l.teacher_name||"Unknown";if(!lockerTeacherMap[t])lockerTeacherMap[t]=0;lockerTeacherMap[t]++})
  const lockersByTeacher=Object.entries(lockerTeacherMap).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([name,count],i)=>({name,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))

  // ── Social ──
  const totalCampaigns=socialCampaignsData.length
  const activeCampaigns=socialCampaignsData.filter(c=>c.status==="Active").length
  const totalSocialLeads=socialLeadsData.length
  const convertedLeads=socialLeadsData.filter(l=>l.status==="Converted").length
  const newLeads=socialLeadsData.filter(l=>l.status==="New").length
  const overdueFollowUps=socialLeadsData.filter(l=>l.follow_up_date&&l.follow_up_date<todayStr()&&!["Converted","Closed"].includes(l.status)).length
  const socialConvRate=totalSocialLeads>0?pct(convertedLeads,totalSocialLeads):0
  const platformMap={}
  socialCampaignsData.forEach(c=>{const p=c.platform||"Other";platformMap[p]=(platformMap[p]||0)+1})
  const campaignsByPlatform=Object.entries(platformMap).map(([platform,count],i)=>({platform,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const totalBudget=socialCampaignsData.reduce((s,c)=>s+(Number(c.budget)||0),0)
  const totalPosts=socialPostsData.length
  const postedCount=socialPostsData.filter(p=>p.status==="Posted").length
  const plannedPosts_count=socialPostsData.filter(p=>p.status==="Planned").length
  const leadSourceMap={}
  socialLeadsData.forEach(l=>{const s=l.source||"Unknown";leadSourceMap[s]=(leadSourceMap[s]||0)+1})
  const leadsBySource=Object.entries(leadSourceMap).sort((a,b)=>b[1]-a[1]).map(([source,count],i)=>({source,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const socialMonthMap={}
  socialLeadsData.forEach(l=>{const mo=l.created_at?.slice(0,7);if(!mo)return;if(!socialMonthMap[mo])socialMonthMap[mo]={leads:0,converted:0};socialMonthMap[mo].leads++;if(l.status==="Converted")socialMonthMap[mo].converted++})
  const socialTrend=ACADEMIC_MONTHS.map(m=>({month:m.label,leads:socialMonthMap[m.key]?.leads||0,converted:socialMonthMap[m.key]?.converted||0}))

  // ── Connect ──
  const totalBroadcasts=connectBroadcastsData.length
  const sentBroadcasts=connectBroadcastsData.filter(b=>b.status==="Sent").length
  const totalRecipients=connectBroadcastsData.reduce((s,b)=>s+(Number(b.recipient_count)||0),0)
  const totalGrievances=connectGrievancesData.length
  const openGrievances=connectGrievancesData.filter(g=>g.status==="Open"||g.status==="Pending").length
  const resolvedGrievances=connectGrievancesData.filter(g=>g.status==="Resolved").length
  const unreadReplies=connectRepliesData.filter(r=>!r.is_read).length
  const broadcastChannelMap={}
  connectBroadcastsData.forEach(b=>{const c=b.channel||"SMS";broadcastChannelMap[c]=(broadcastChannelMap[c]||0)+1})
  const broadcastsByChannel=Object.entries(broadcastChannelMap).map(([channel,count],i)=>({channel,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const recentBroadcasts=connectBroadcastsData.slice(0,6)

  // ── Question Bank ──
  const totalQBankQuestions=qbankData.length
  const qbankCourseMap={}
  qbankData.forEach(q=>{const c=q.course||"Other";qbankCourseMap[c]=(qbankCourseMap[c]||0)+1})
  const qbankByCourse=Object.entries(qbankCourseMap).sort((a,b)=>b[1]-a[1]).map(([course,count],i)=>({course,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const qbankSubjectMap={}
  qbankData.forEach(q=>{const s=q.subject||"Other";qbankSubjectMap[s]=(qbankSubjectMap[s]||0)+1})
  const qbankBySubject=Object.entries(qbankSubjectMap).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([subject,count],i)=>({subject,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const qbankDiffMap={}
  qbankData.forEach(q=>{const d=q.difficulty||"Medium";qbankDiffMap[d]=(qbankDiffMap[d]||0)+1})
  const qbankByDifficulty=[{difficulty:"Easy",count:qbankDiffMap["Easy"]||0,color:T.emerald},{difficulty:"Medium",count:qbankDiffMap["Medium"]||0,color:T.amber},{difficulty:"Hard",count:qbankDiffMap["Hard"]||0,color:T.rose}]
  const qbankTypeMap={}
  qbankData.forEach(q=>{const t=q.question_type||"MCQ";qbankTypeMap[t]=(qbankTypeMap[t]||0)+1})
  const qbankByType=Object.entries(qbankTypeMap).map(([type,count],i)=>({type,count,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  const qbankMonthMap={}
  qbankData.forEach(q=>{const mo=q.created_at?.slice(0,7);if(!mo)return;qbankMonthMap[mo]=(qbankMonthMap[mo]||0)+1})
  const qbankTrend=ACADEMIC_MONTHS.map(m=>({month:m.label,count:qbankMonthMap[m.key]||0}))

  // ── Syllabus Topics ──
  const totalSyllabusTopics=syllabusTopicsData.length
  const completedTopics_st=syllabusTopicsData.filter(t=>t.completed===true).length
  // FIX: previously pendingTopics_st (!completed && !completed_at) and inProgressTopics
  // (!completed && expected_date in the past) overlapped — a not-yet-completed topic
  // whose expected date had passed counted in BOTH buckets, so Completed+InProgress+Pending
  // never summed to Total. Also "In Progress" was really measuring overdue topics, not
  // topics actively being worked on (there's no "started" signal in this table). Made the
  // three buckets mutually exclusive and renamed to what they actually measure.
  const overdueTopics_st=syllabusTopicsData.filter(t=>!t.completed&&t.expected_date&&new Date(t.expected_date)<new Date()).length
  const pendingTopics_st=syllabusTopicsData.filter(t=>!t.completed&&!(t.expected_date&&new Date(t.expected_date)<new Date())).length
  const syllabusOverallPct=totalSyllabusTopics>0?pct(completedTopics_st,totalSyllabusTopics):0
  const syllabusCourseMap={}
  syllabusTopicsData.forEach(t=>{const c=t.course||"Other";if(!syllabusCourseMap[c])syllabusCourseMap[c]={total:0,completed:0};syllabusCourseMap[c].total++;if(t.completed)syllabusCourseMap[c].completed++})
  const syllabusByCourse=Object.entries(syllabusCourseMap).map(([course,v],i)=>({course,total:v.total,completed:v.completed,pct:v.total>0?pct(v.completed,v.total):0,color:COURSE_COLORS[i%COURSE_COLORS.length]}))
  // FIX #7: renamed syllabusTopicsBySubject (was syllabusByTeacher) — grouped by subject_name, not teacher
  const syllabusSubjectDetailMap={}
  syllabusTopicsData.forEach(t=>{const name=t.subject_name||"Other";if(!syllabusSubjectDetailMap[name])syllabusSubjectDetailMap[name]={name,total:0,completed:0};syllabusSubjectDetailMap[name].total++;if(t.completed)syllabusSubjectDetailMap[name].completed++})
  const syllabusTopicsBySubject=Object.values(syllabusSubjectDetailMap).map(t=>({...t,pct:t.total>0?pct(t.completed,t.total):0})).sort((a,b)=>b.pct-a.pct).slice(0,8)
  const syllabusSubjectMap={}
  syllabusTopicsData.forEach(t=>{const s=t.subject_name||"Other";if(!syllabusSubjectMap[s])syllabusSubjectMap[s]={total:0,completed:0};syllabusSubjectMap[s].total++;if(t.completed)syllabusSubjectMap[s].completed++})
  const syllabusBySubject=Object.entries(syllabusSubjectMap).sort((a,b)=>b[1].total-a[1].total).slice(0,8).map(([subject,v],i)=>({subject,total:v.total,completed:v.completed,pct:v.total>0?pct(v.completed,v.total):0,color:COURSE_COLORS[i%COURSE_COLORS.length]}))

  return {
    // HARDENING: accounts fetch diagnostics for on-screen deploy verification.
    __accountsDiag,
    // FIX #1: expose both counts separately
    totalStudents: totalStudentsCount,
    enrolledStudents: admEnrolled,
    maleStudents, femaleStudents,
    boarders, dayBoarders, dayScholars, stateData, ageDistribution,
    dropoutData, activeStudentCount,
    totalAdmissions:allAdm.length, admApplied, admUnderReview, admAdmitted, admEnrolled, admRejected, admWaitlisted,
    courseBreakdown, applicationSource, yoyAdmissions, recentAdmissions:recentAdmRes.data||[], admissionFunnel,
    totalFeeCollected, feePending, admFeeTotal, flatFeeTotal, courseFeeTotal,
    totalWaivers, monthlyFees, feeAging, feeWaivers, recentFeeActivity,
    defaulters:(defaultersRes.data||[]).map(d=>({name:d.student_name||"—",gcc:`GCC-${d.gcc_no}`,due:Number(d.amount_due)||0,course:d.course||"—",status:d.status})),
    totalStaff, activeStaffCnt, totalSalaryBill, taskPending, taskDone, taskOverdue,
    taskByDept, topStaff, latestMonth, allTasks,
    salaryTrend, leaveBreakdown, recruitmentFunnel, trainingHours, staffRadar, slaBreach,
    presentToday, absentToday, lateToday, totalToday, attendanceWeek, monthlyAttTrend, scatterData:[],
    avgScore:avgScore_all, passRate, aPlusCount, atRisk, gradeDistribution, subjectScores, scoreByCourseFallback:[],
    hostelRooms, hostelTotalRooms, hostelOccupied, hostelVacant, messChartData, hostelIncidentChart,
    housePoints, serviceHours, clubsFormatted, sportsFormatted, achievementsFormatted, notifications,
    totalBatches, activeBatches, totalCapacity, totalStrength, batchFillRate, batchesData, batchByType, timetableChart,
    totalTests, totalTestEntries, avgTestScore, topPerformers, testSubjectScores, testTrend, atRiskStudents,
    totalEnquiries, openEnquiries, convertedEnq, conversionRate, followUpDue, enqBySource, enqByCourse, enqTrend, enquiryFunnel, recentEnquiries,
    totalDoubts, resolvedDoubts, unresolvedDoubts, avgResolutionHrs, doubtsBySubject, doubtsByBatch, doubtStaffLeaderboard, doubtTrend,
    totalSMSSent, smsSent, smsFailed, smsDeliveryRate, smsByType, smsTrend,
    totalMaterials, distributedMat, pendingDistribution, totalCopies, distributedCopies, materialByType, materialBySubject,
    totalSelections, jnvSelections, sainikSelections, otherSelections, selectionTrend, selByExam, selByBatch, recentSelections,
    overallCoverage, teacherCoverage, subjectCoverage, coverageTrend, teacherStreaks,
    totalTopics, coveredTopics,
    totalExpenses, netPL, expenseByCategory, plTrend, recentExpenses,
    totalFeeStructures, activeSessionStructures, feeStructureByCourse, totalOverrides, hostelBreakdown_fs, flatFeeTrend, flatFeeTotal_fs, flatFeePaid_fs, courseFeeTotal_fs,
    totalEntranceExams, completedExams, scheduledExams, totalEntranceCandidates, appearedCandidates, passedCandidates, admittedFromEntrance, entrancePassRate, entranceByType, candidatesByStatus, recentEntranceExams,
    totalLockers, lockersByCourse, totalLockerMaterials, lockerMatByType, lockersByTeacher,
    totalCampaigns, activeCampaigns, totalSocialLeads, convertedLeads, newLeads, overdueFollowUps, socialConvRate, campaignsByPlatform, totalBudget, totalPosts, postedCount, plannedPosts_count, leadsBySource, socialTrend,
    totalBroadcasts, sentBroadcasts, totalRecipients, totalGrievances, openGrievances, resolvedGrievances, unreadReplies, broadcastsByChannel, recentBroadcasts,
    totalQBankQuestions, qbankByCourse, qbankBySubject, qbankByDifficulty, qbankByType, qbankTrend,
    totalSyllabusTopics, completedTopics_st, pendingTopics_st, overdueTopics_st, syllabusOverallPct, syllabusByCourse,
    // FIX #7: renamed export
    syllabusTopicsBySubject, syllabusBySubject,
  }
}

// ─── MOBILE-RESPONSIVE GRID HELPERS ─────────────────────────────────────────
const G = {
  kpi:    "grid-kpi",
  cols2:  "grid-cols2",
  cols3:  "grid-cols3",
  split:  "grid-split",
}


// ─── SECURITY CENTER ─────────────────────────────────────────────────────────
// Runs public.security_audit() (security_audit.sql — read-only, admin-only)
// plus a few checks only the browser can see, and shows every finding by
// module with severity, what it means and how to fix it.
const SEV = {
  critical: { label: "Critical", color: "#b3273f", bg: "#FDF2F3", w: 25 },
  high:     { label: "High",     color: "#c2410c", bg: "#FFF4ED", w: 12 },
  medium:   { label: "Medium",   color: "#9a6a08", bg: "#FFFBEB", w: 5 },
  low:      { label: "Low",      color: "#1F4E8C", bg: "#EEF4FB", w: 1 },
}
const SEV_ORDER = ["critical","high","medium","low"]

// Where to jump for issues that need a human decision (module keys from App).
const HC_ROUTE = {
  dup_gcc:"students", no_gcc:"students", boarder_no_house:"hostel", staff_link:"staff",
  face_pending:"faceattendance", gp_overdue:"reception", vis_open:"reception", pi_stale:"hostel",
  pi_link:"reception", vis_link:"reception", enq_old:"admissions", ranker_session:"website",
  fac_photo:"website", notice_old:"notice",
}

// Inline "fix it here" tools for findings that have no one-click server fix.
function InlineFix({ f, onDone, log }) {
  const [busy, setBusy] = useState(false)
  const [pw, setPw] = useState({ cur:"", n1:"", n2:"" })
  const [msg, setMsg] = useState(null)
  const box = {background:"#fff",border:`1px solid ${T.border}`,borderRadius:10,padding:"10px 12px",marginTop:8}
  const btn = (bg) => ({padding:"8px 14px",borderRadius:999,border:"none",background:bg,color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:busy?.6:1})
  const inp = {padding:"8px 10px",borderRadius:8,border:`1px solid ${T.border}`,fontSize:12.5,fontFamily:"inherit",flex:"1 1 150px",minWidth:0}

  if (f.id === "admin_default_pw" || f.id === "env_admin_pw") {
    const save = async () => {
      setMsg(null)
      if (pw.n1.length < 8) return setMsg({ok:false,t:"New password must be at least 8 characters."})
      if (pw.n1 !== pw.n2) return setMsg({ok:false,t:"New passwords do not match."})
      setBusy(true)
      const { error } = await supabase.rpc("admin_change_password", { p_current: pw.cur, p_new: pw.n1 })
      setBusy(false)
      if (error) return setMsg({ok:false,t:error.message})
      setPw({cur:"",n1:"",n2:""}); setMsg({ok:true,t:"Admin password changed. The default password no longer works."})
      log(f, "Admin password changed", true); onDone()
    }
    return (
      <div style={box}>
        <div style={{fontWeight:800,color:T.ink,marginBottom:8,fontSize:12.5}}>🔑 Change admin password here</div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <input type="password" placeholder="Current password" value={pw.cur} onChange={e=>setPw({...pw,cur:e.target.value})} style={inp}/>
          <input type="password" placeholder="New (min 8)" value={pw.n1} onChange={e=>setPw({...pw,n1:e.target.value})} style={inp}/>
          <input type="password" placeholder="Repeat new" value={pw.n2} onChange={e=>setPw({...pw,n2:e.target.value})} style={inp}/>
          <button onClick={save} disabled={busy} style={btn("#0f7a52")}>{busy?"Saving…":"Save"}</button>
        </div>
        {msg && <div style={{fontSize:12,marginTop:6,color:msg.ok?T.emerald:T.rose,fontWeight:700}}>{msg.t}</div>}
      </div>
    )
  }

  if (f.id === "face_pending") {
    const decide = async (status) => {
      if (!window.confirm(`${status === "approved" ? "Approve" : "Reject"} ALL pending face enrollments?`)) return
      setBusy(true); setMsg(null)
      const { data: rows, error: e1 } = await supabase.from("staff_face_descriptors").select("id").eq("status","pending")
      const ids = (rows || []).map(r => r.id)
      const { error } = e1 ? { error: e1 } : await supabase.rpc("review_face_enrollments", { p_ids: ids, p_status: status })
      setBusy(false)
      const t = error ? error.message : `${ids.length} enrollment(s) ${status}.`
      setMsg({ok:!error,t}); log(f, t, !error); if (!error) onDone()
    }
    return (
      <div style={{...box,display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
        <span style={{flex:"1 1 200px",fontSize:12.5}}>Review in bulk from here (check photos in Face Attendance first if unsure).</span>
        <button onClick={()=>decide("approved")} disabled={busy} style={btn("#0f7a52")}>✓ Approve all</button>
        <button onClick={()=>decide("rejected")} disabled={busy} style={btn("#b3273f")}>✗ Reject all</button>
        {msg && <div style={{width:"100%",fontSize:12,color:msg.ok?T.emerald:T.rose,fontWeight:700}}>{msg.t}</div>}
      </div>
    )
  }

  if (f.id === "rls_off") return <RlsLockTool onDone={onDone} log={(m,ok)=>log(f,m,ok)}/>
  if (f.id === "sensitive_read") return <PrivateLockTool onDone={onDone} log={(m,ok)=>log(f,m,ok)}/>
  if (f.id === "anon_write") return <WriteLockTool onDone={onDone} log={(m,ok)=>log(f,m,ok)}/>
  if (f.id === "boarder_no_house") return <HouseAssignTool onDone={onDone} log={(m,ok)=>log(f,m,ok)}/>
  if (f.id === "gp_overdue") return <GatePassReturnTool onDone={onDone} log={(m,ok)=>log(f,m,ok)}/>
  if (f.id === "pin_missing") return <BulkPinTool onDone={onDone} log={(m,ok)=>log(f,m,ok)}/>
  if (f.id === "staff_unlinked" || f.id === "weak_hash") return <StaffAccountTool f={f} onDone={onDone} log={(m,ok)=>log(f,m,ok)}/>

  if (f.id === "no_session") {
    return (
      <div style={{...box,display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
        <span style={{flex:"1 1 200px",fontSize:12.5}}>Sign out, then log in again to switch to secure login.</span>
        <button onClick={async()=>{ try{ await supabase.auth.signOut() }catch(_){} ; try{ localStorage.clear(); sessionStorage.clear() }catch(_){} ; location.reload() }} style={btn(T.navy)}>↻ Sign out now</button>
      </div>
    )
  }

  if (f.id === "no_https" && typeof location !== "undefined") {
    return (
      <div style={{...box}}>
        <button onClick={()=>{ location.href = "https://" + location.host + location.pathname + location.search }} style={btn(T.navy)}>🔒 Reopen with HTTPS</button>
      </div>
    )
  }
  return null
}

// ── RLS lock tool: pick tables, lock them, undo any time ──────────────────
function RlsLockTool({ onDone, log }) {
  const [c, setC] = useState(null)       // { lockable:[{t,student}], kept_open:[] }
  const [sel, setSel] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("rls_candidates")
    if (error) { setErr(/rls_candidates|does not exist/i.test(error.message) ? "Run rls_lockdown.sql in Supabase first." : error.message); return }
    setC(data); setSel({})
  }, [])
  useEffect(() => { load() }, [load])
  const lock = async (tables) => {
    if (!tables.length) return
    if (!window.confirm(`Lock ${tables.length} table(s)?\n\nAfter this only signed-in staff (and parents, for their own child) can use them. Anyone not on secure login will see empty screens there.\n\nYou can Undo below at any time.`)) return
    setBusy(true)
    const { data, error } = await supabase.rpc("rls_lock", { p_tables: tables })
    setBusy(false); log(error ? error.message : data, !error)
    if (!error) { load(); onDone() }
  }
  const box = {background:"#fff",border:`1px solid ${T.border}`,borderRadius:10,padding:"10px 12px",marginTop:8}
  if (err) return <div style={{...box,color:T.rose,fontWeight:700}}>{err}</div>
  if (!c) return <div style={box}>Loading tables…</div>
  const picked = Object.keys(sel).filter(k => sel[k])
  return (
    <div style={box}>
      <div style={{fontWeight:800,color:T.ink,marginBottom:6,fontSize:12.5}}>🔐 Lock tables ({c.lockable.length} can be locked safely)</div>
      <div style={{fontSize:11.5,color:T.inkSub,marginBottom:8}}>Tip: lock a few, use the ERP for a while, then lock the rest. 👪 = parents will still see their own child's rows.</div>
      <div style={{display:"flex",flexWrap:"wrap",gap:6,maxHeight:220,overflowY:"auto",marginBottom:10}}>
        {c.lockable.map(x => (
          <label key={x.t} style={{fontSize:11.5,display:"flex",alignItems:"center",gap:5,border:`1px solid ${sel[x.t]?T.navy:T.border}`,borderRadius:8,padding:"3px 8px",cursor:"pointer",background:sel[x.t]?"#EEF3FB":"#fff"}}>
            <input type="checkbox" checked={!!sel[x.t]} onChange={e=>setSel(s=>({...s,[x.t]:e.target.checked}))}/>
            <code>{x.t}</code>{x.student && <span title="parents keep read access to their child">👪</span>}
          </label>
        ))}
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button disabled={busy} onClick={()=>setSel(Object.fromEntries(c.lockable.map(x=>[x.t,true])))} style={{padding:"7px 12px",borderRadius:999,border:`1px solid ${T.border}`,background:"#fff",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>Select all</button>
        <button disabled={busy||!picked.length} onClick={()=>lock(picked)} style={{padding:"7px 14px",borderRadius:999,border:"none",background:"#0f7a52",color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:(busy||!picked.length)?.5:1}}>{busy?"Locking…":`🔐 Lock selected (${picked.length})`}</button>
      </div>
      {c.kept_open.length > 0 && (
        <div style={{fontSize:11.5,color:T.inkSub,marginTop:10}}>
          <b>Kept open on purpose</b> (the public website or login screen reads them before sign-in): {c.kept_open.join(", ")}
        </div>
      )}
    </div>
  )
}

// ── Fix history (stored in the database) with Undo ─────────────────────
function FixHistoryPanel({ refreshKey, onChange }) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(null)
  const [openId, setOpenId] = useState(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("system_fix_history", { p_limit: 30 })
    setRows(error ? null : (data || []))
  }, [])
  useEffect(() => { load() }, [load, refreshKey])
  if (!rows || !rows.length) return null
  const undo = async (r) => {
    if (!window.confirm(`Undo this fix?\n\n${r.message}`)) return
    setBusy(r.id)
    const { data, error } = await supabase.rpc("system_fix_undo", { p_log_id: r.id })
    setBusy(null)
    alert(error ? "Undo failed: " + error.message : "↶ " + data)
    load(); onChange?.()
  }
  return (
    <Panel title={`🕘 Fix history · last ${rows.length}`} style={{marginTop:14}}>
      <div style={{display:"flex",flexDirection:"column",gap:8}}>
        {rows.map(r => (
          <div key={r.id} style={{border:`1px solid ${T.border}`,borderRadius:10,padding:"8px 12px",background:r.undone_at?"#F7F7F7":"#fff"}}>
            <div style={{display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
              <span style={{fontSize:12.5,flex:"1 1 240px",color:T.inkMid,textDecoration:r.undone_at?"line-through":"none"}}>
                <b style={{color:T.ink}}>{r.message}</b>
                <span style={{color:T.inkSub}}> · {new Date(r.at).toLocaleString("en-IN",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})}{r.by ? " · " + r.by : ""}</span>
              </span>
              {r.items?.length > 0 && <button onClick={() => setOpenId(openId === r.id ? null : r.id)} style={{border:"none",background:"transparent",color:T.navy,fontWeight:700,fontSize:12,cursor:"pointer"}}>{openId === r.id ? "Hide" : "Details"}</button>}
              {r.undone_at
                ? <span style={{fontSize:11,fontWeight:800,color:T.inkSub}}>↶ {r.undo_msg}</span>
                : r.undoable && <button disabled={busy===r.id} onClick={() => undo(r)} style={{border:"1px solid #b3273f",background:"#fff",color:"#b3273f",borderRadius:999,padding:"4px 12px",fontSize:11.5,fontWeight:800,cursor:"pointer"}}>{busy===r.id ? "Undoing…" : "↶ Undo"}</button>}
            </div>
            {openId === r.id && (
              <div style={{display:"flex",flexWrap:"wrap",gap:6,marginTop:8}}>
                {r.items.map((it,i) => <code key={i} style={{fontSize:11,background:"#F6F8FC",border:`1px solid ${T.border}`,borderRadius:6,padding:"2px 7px"}}>{String(it)}</code>)}
              </div>
            )}
          </div>
        ))}
      </div>
    </Panel>
  )
}

// ── Private tables: lock with backup + undo ───────────────────────────────
function PrivateLockTool({ onDone, log }) {
  const [rows, setRows] = useState(null)
  const [sel, setSel] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("private_candidates")
    if (error) { setErr(/private_candidates|does not exist/i.test(error.message) ? "Run private_lockdown.sql in Supabase first." : error.message); return }
    setRows(data || []); setSel({})
  }, [])
  useEffect(() => { load() }, [load])
  const act = async (fn, tables, q) => {
    if (!tables.length || !window.confirm(q)) return
    setBusy(true)
    const { data, error } = await supabase.rpc(fn, { p_tables: tables })
    setBusy(false); log(error ? error.message : data, !error)
    if (!error) { load(); onDone() }
  }
  const box = {background:"#fff",border:`1px solid ${T.border}`,borderRadius:10,padding:"10px 12px",marginTop:8}
  if (err) return <div style={{...box,color:T.rose,fontWeight:700}}>{err}</div>
  if (!rows) return <div style={box}>Loading…</div>
  const open = rows.filter(r => !r.locked), locked = rows.filter(r => r.locked)
  const picked = Object.keys(sel).filter(k => sel[k])
  const chip = (on) => ({fontSize:11.5,display:"flex",alignItems:"center",gap:5,border:`1px solid ${on?T.navy:T.border}`,borderRadius:8,padding:"3px 8px",cursor:"pointer",background:on?"#EEF3FB":"#fff"})
  return (
    <div style={box}>
      <div style={{fontWeight:800,color:T.ink,marginBottom:6,fontSize:12.5}}>🔏 Make tables private</div>
      <div style={{fontSize:11.5,color:T.inkSub,marginBottom:8}}>
        Old open rules are backed up, then only signed-in staff get access (👪 parents keep their own child's rows).
        Enquiries can still be submitted from the website. Lock 2–3, check Reception / Hostel / Parents Portal, then the rest.
      </div>
      {open.length === 0 ? <div style={{fontSize:12.5,color:T.emerald,fontWeight:700}}>All offered tables are private.</div> : (<>
        <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:10}}>
          {open.map(r => (
            <label key={r.t} style={chip(!!sel[r.t])}>
              <input type="checkbox" checked={!!sel[r.t]} onChange={e=>setSel(s=>({...s,[r.t]:e.target.checked}))}/>
              <code>{r.t}</code>{r.student && <span title="parents keep read access to their child">👪</span>}
              {r.open > 0 && <span style={{color:"#b3273f",fontWeight:800}}>· {r.open} open</span>}
            </label>
          ))}
        </div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <button disabled={busy} onClick={()=>setSel(Object.fromEntries(open.map(r=>[r.t,true])))} style={{padding:"7px 12px",borderRadius:999,border:`1px solid ${T.border}`,background:"#fff",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>Select all</button>
          <button disabled={busy||!picked.length} onClick={()=>act("private_lock", picked, `Make ${picked.length} table(s) private?\n\nStaff who are not on secure login will see empty screens there. Undo is available.`)}
            style={{padding:"7px 14px",borderRadius:999,border:"none",background:"#0f7a52",color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:(busy||!picked.length)?.5:1}}>
            {busy ? "Working…" : `🔏 Make private (${picked.length})`}
          </button>
        </div>
      </>)}
      {locked.length > 0 && (
        <div style={{marginTop:12,borderTop:`1px solid ${T.border}`,paddingTop:10}}>
          <div style={{fontSize:12,fontWeight:800,color:T.ink,marginBottom:6}}>Private now · {locked.length}</div>
          <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
            {locked.map(r => (
              <span key={r.t} style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:11.5,border:`1px solid ${T.border}`,borderRadius:8,padding:"3px 4px 3px 8px"}}>
                <code>{r.t}</code>
                <button disabled={busy} onClick={()=>act("private_unlock", [r.t], `Restore the old (open) rules on ${r.t}?`)} style={{border:"none",background:"#FDECEE",color:"#b3273f",borderRadius:6,padding:"2px 7px",fontSize:11,fontWeight:800,cursor:"pointer"}}>Undo</button>
              </span>
            ))}
          </div>
        </div>
      )}
      {!rows.some(r => r.t === "students") && <div style={{fontSize:11.5,color:T.inkSub,marginTop:10}}><b>students + adm_* fee tables</b> appear here after you run private_lockdown_fees.sql.</div>}
      {rows.some(r => r.t === "students" && !r.locked) && <div style={{fontSize:11.5,color:"#9a6a08",marginTop:10,fontWeight:700}}>⚠️ Before making <code>students</code> private: every parent needs a PIN (Website → Parent PINs). The old "GCC + student name" parent login stops working once it is private.</div>}
    </div>
  )
}

// ── Open write rules: staff-only changes, reading unchanged, with undo ───
function WriteLockTool({ onDone, log }) {
  const [d, setD] = useState(null)
  const [sel, setSel] = useState({})
  const [q, setQ] = useState("")
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("write_candidates")
    if (error) { setErr(/write_candidates|does not exist/i.test(error.message) ? "Run write_lockdown.sql in Supabase first." : error.message); return }
    setD(data); setSel({})
  }, [])
  useEffect(() => { load() }, [load])
  const act = async (fn, tables, msg) => {
    if (!tables.length || !window.confirm(msg)) return
    setBusy(true)
    const { data, error } = await supabase.rpc(fn, { p_tables: tables })
    setBusy(false); log(error ? error.message : data, !error)
    if (!error) { load(); onDone() }
  }
  const act2 = async (t, keepRead) => {
    if (!window.confirm(`${t}: public can only ADD rows${keepRead ? " (and still read)" : " (no public reading)"}.\n\nStaff keep full access. Undo is available under Protected.`)) return
    setBusy(true)
    const { data, error } = await supabase.rpc("write_narrow", { p_tables: [t], p_keep_read: keepRead })
    setBusy(false); log(error ? (/write_narrow|does not exist/i.test(error.message) ? "Run the latest write_lockdown.sql first." : error.message) : data, !error)
    if (!error) { load(); onDone() }
  }
  const box = {background:"#fff",border:`1px solid ${T.border}`,borderRadius:10,padding:"10px 12px",marginTop:8}
  if (err) return <div style={{...box,color:T.rose,fontWeight:700}}>{err}</div>
  if (!d) return <div style={box}>Loading…</div>
  const rows = d.rows || []
  const open = rows.filter(r => !r.locked && r.open > 0 && r.t.includes(q.trim().toLowerCase()))
  const locked = rows.filter(r => r.locked)
  const picked = Object.keys(sel).filter(k => sel[k])
  return (
    <div style={box}>
      <div style={{fontWeight:800,color:T.ink,marginBottom:6,fontSize:12.5}}>✍️ Stop anonymous changes ({rows.filter(r=>!r.locked).length} tables)</div>
      <div style={{fontSize:11.5,color:T.inkSub,marginBottom:8}}>
        Reading stays exactly as today (website and screens keep working). Only adding / editing / deleting will need a signed-in staff login.
        Old rules are backed up — Undo restores them.
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:8}}>
        <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Filter tables…" style={{padding:"7px 10px",borderRadius:8,border:`1px solid ${T.border}`,fontSize:12.5,flex:"1 1 180px",fontFamily:"inherit"}}/>
        <button disabled={busy} onClick={()=>setSel(s=>({...s,...Object.fromEntries(open.map(r=>[r.t,true]))}))} style={{padding:"7px 12px",borderRadius:999,border:`1px solid ${T.border}`,background:"#fff",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>Select all{q ? " shown" : ""} ({open.length})</button>
        <button disabled={busy||!picked.length} onClick={()=>setSel({})} style={{padding:"7px 12px",borderRadius:999,border:`1px solid ${T.border}`,background:"#fff",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:picked.length?1:.5}}>Clear</button>
        <button disabled={busy||!picked.length} onClick={()=>act("write_lock", picked, `Require staff login to change ${picked.length} table(s)?\n\nReading stays the same. Staff not on secure login won't be able to save there. Undo is available.`)}
          style={{padding:"7px 14px",borderRadius:999,border:"none",background:"#0f7a52",color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:(busy||!picked.length)?.5:1}}>
          {busy ? "Working…" : `✍️ Protect (${picked.length})`}
        </button>
      </div>
      <div style={{display:"flex",flexWrap:"wrap",gap:6,maxHeight:240,overflowY:"auto"}}>
        {open.map(r => (
          <label key={r.t} style={{fontSize:11.5,display:"flex",alignItems:"center",gap:5,border:`1px solid ${sel[r.t]?T.navy:T.border}`,borderRadius:8,padding:"3px 8px",cursor:"pointer",background:sel[r.t]?"#EEF3FB":"#fff"}}>
            <input type="checkbox" checked={!!sel[r.t]} onChange={e=>setSel(s=>({...s,[r.t]:e.target.checked}))}/>
            <code>{r.t}</code><span style={{color:"#b3273f",fontWeight:800}}>· {r.open}</span>
          </label>
        ))}
        {open.length === 0 && <span style={{fontSize:12.5,color:T.emerald,fontWeight:700}}>{q ? "No match." : "All offered tables are protected."}</span>}
      </div>
      {locked.length > 0 && (
        <div style={{marginTop:12,borderTop:`1px solid ${T.border}`,paddingTop:10}}>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
            <span style={{fontSize:12,fontWeight:800,color:T.ink,flex:1}}>Protected · {locked.length}</span>
            <button disabled={busy} onClick={()=>act("write_unlock", locked.map(r=>r.t), `Undo protection on ALL ${locked.length} tables?`)} style={{border:"1px solid #b3273f",background:"#fff",color:"#b3273f",borderRadius:999,padding:"3px 10px",fontSize:11.5,fontWeight:800,cursor:"pointer"}}>↶ Undo all</button>
          </div>
          <div style={{display:"flex",flexWrap:"wrap",gap:6,maxHeight:160,overflowY:"auto"}}>
            {locked.map(r => (
              <span key={r.t} style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:11.5,border:`1px solid ${T.border}`,borderRadius:8,padding:"3px 4px 3px 8px"}}>
                <code>{r.t}</code>
                <button disabled={busy} onClick={()=>act("write_unlock", [r.t], `Undo protection on ${r.t}?`)} style={{border:"none",background:"#FDECEE",color:"#b3273f",borderRadius:6,padding:"2px 7px",fontSize:11,fontWeight:800,cursor:"pointer"}}>Undo</button>
              </span>
            ))}
          </div>
        </div>
      )}
      {(d.kept || []).length > 0 && (
        <div style={{marginTop:12,borderTop:`1px solid ${T.border}`,paddingTop:10}}>
          <div style={{fontSize:12,fontWeight:800,color:T.ink,marginBottom:4}}>Public forms · {d.kept.length}</div>
          <div style={{fontSize:11.5,color:T.inkSub,marginBottom:8}}>The website or parents add rows here without a staff login. Make them <b>add-only</b>: the public can still submit, but can no longer edit, delete or (optionally) read.</div>
          <div style={{display:"flex",flexDirection:"column",gap:6}}>
            {d.kept.map(t => (
              <div key={t} style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                <code style={{flex:"1 1 160px",fontSize:11.5}}>{t}</code>
                <button disabled={busy} onClick={() => act2(t, false)} style={{border:"none",background:"#0f7a52",color:"#fff",borderRadius:999,padding:"4px 11px",fontSize:11.5,fontWeight:800,cursor:"pointer"}}>➕ Add-only</button>
                <button disabled={busy} onClick={() => act2(t, true)} style={{border:`1px solid ${T.navy}`,background:"#fff",color:T.navy,borderRadius:999,padding:"4px 11px",fontSize:11.5,fontWeight:800,cursor:"pointer"}}>➕ Add-only, keep reading</button>
              </div>
            ))}
          </div>
          <div style={{fontSize:11,color:T.inkSub,marginTop:6}}>Use "keep reading" for things the website shows (e.g. approved reviews). Private data like applications → plain Add-only.</div>
        </div>
      )}
    </div>
  )
}

// ── Assign houses to boarders right from the dashboard ─────────────────────
function HouseAssignTool({ onDone, log }) {
  const [list, setList] = useState(null)      // boarders without a house
  const [houses, setHouses] = useState([])    // [{ name, count }]
  const [pick, setPick] = useState({})        // student id -> house
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const isActive = s => !/inactive|dropout/i.test(s.status || "")
  const isBoarder = s => /boarder/i.test(s.hostel_type || "") && !/day/i.test(s.hostel_type || "")
  const load = useCallback(async () => {
    setErr(null)
    const { data, error } = await supabase.from("students").select("id, name, house, hostel_type, status, class_name, course").limit(5000)
    if (error) { setErr(error.message); return }
    const rows = (data || []).filter(s => isActive(s) && isBoarder(s))
    const counts = {}
    rows.forEach(s => { const h = (s.house || "").trim(); if (h) counts[h] = (counts[h] || 0) + 1 })
    let names = Object.keys(counts)
    try {
      const { data: hs } = await supabase.from("houses").select("name")
      ;(hs || []).forEach(h => { if (h?.name && !names.includes(h.name)) { names.push(h.name); counts[h.name] = 0 } })
    } catch (_) {}
    setHouses(names.sort().map(n => ({ name: n, count: counts[n] || 0 })))
    setList(rows.filter(s => !(s.house || "").trim()).sort((a, b) => a.name.localeCompare(b.name)))
    setPick({})
  }, [])
  useEffect(() => { load() }, [load])

  const autoBalance = () => {
    const c = Object.fromEntries(houses.map(h => [h.name, h.count]))
    const p = {}
    list.forEach(s => {
      const h = Object.keys(c).sort((a, b) => c[a] - c[b] || a.localeCompare(b))[0]
      if (h) { p[s.id] = h; c[h]++ }
    })
    setPick(p)
  }
  const save = async () => {
    const todo = Object.entries(pick).filter(([, h]) => h)
    if (!todo.length) return
    if (!window.confirm(`Assign houses to ${todo.length} boarder(s)?`)) return
    setBusy(true)
    let ok = 0, fail = 0
    for (const [id, h] of todo) {
      const { error } = await supabase.from("students").update({ house: h }).eq("id", id)
      error ? fail++ : ok++
    }
    setBusy(false)
    log(`${ok} boarder(s) assigned to a house${fail ? `, ${fail} failed` : ""}.`, !fail)
    load(); onDone()
  }

  const box = {background:"#fff",border:`1px solid ${T.border}`,borderRadius:10,padding:"10px 12px",marginTop:8}
  if (err) return <div style={{...box,color:T.rose,fontWeight:700}}>{err}</div>
  if (!list) return <div style={box}>Loading boarders…</div>
  if (!list.length) return <div style={{...box,color:T.emerald,fontWeight:700}}>✓ Every boarder has a house.</div>
  const nPicked = Object.values(pick).filter(Boolean).length
  const sel = {padding:"6px 8px",borderRadius:8,border:`1px solid ${T.border}`,fontSize:12.5,fontFamily:"inherit",background:"#fff",minWidth:140}
  return (
    <div style={box}>
      <div style={{fontWeight:800,color:T.ink,marginBottom:6,fontSize:12.5}}>🏠 Assign houses here</div>
      <div style={{display:"flex",gap:6,flexWrap:"wrap",marginBottom:10,fontSize:11.5,color:T.inkSub}}>
        {houses.map(h => <span key={h.name} style={{border:`1px solid ${T.border}`,borderRadius:999,padding:"2px 9px"}}>{h.name}: <b>{h.count}</b></span>)}
        {!houses.length && <span>No houses found yet — type them in Hostel → Houses first.</span>}
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:6,marginBottom:10}}>
        {list.map(s => (
          <div key={s.id} style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
            <span style={{flex:"1 1 220px",fontSize:12.5,fontWeight:700,color:T.ink}}>{s.name}
              <span style={{fontWeight:500,color:T.inkSub}}> {[s.class_name, s.course].filter(Boolean).join(" · ")}</span></span>
            <select value={pick[s.id] || ""} onChange={e => setPick(p => ({ ...p, [s.id]: e.target.value }))} style={sel}>
              <option value="">— choose house —</option>
              {houses.map(h => <option key={h.name} value={h.name}>{h.name}</option>)}
            </select>
          </div>
        ))}
      </div>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
        <select onChange={e => { const v = e.target.value; if (v) setPick(Object.fromEntries(list.map(s => [s.id, v]))); e.target.value = "" }} style={sel} defaultValue="">
          <option value="">Put all in…</option>
          {houses.map(h => <option key={h.name} value={h.name}>{h.name}</option>)}
        </select>
        <button disabled={busy || !houses.length} onClick={autoBalance} style={{padding:"7px 12px",borderRadius:999,border:`1px solid ${T.navy}`,background:"#fff",color:T.navy,fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>⚖️ Auto-balance</button>
        <button disabled={busy || !nPicked} onClick={save} style={{padding:"7px 14px",borderRadius:999,border:"none",background:"#0f7a52",color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:(busy||!nPicked)?.5:1}}>
          {busy ? "Saving…" : `💾 Save (${nPicked})`}
        </button>
      </div>
    </div>
  )
}

// ── Overdue gate passes: call guardian / mark returned ────────────────────
function GatePassReturnTool({ onDone, log }) {
  const [rows, setRows] = useState(null)
  const [sel, setSel] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const today = new Date().toISOString().slice(0, 10)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from("reception_gatepasses").select("*")
      .is("deleted_at", null).in("status", ["Exited", "Out"]).limit(1000)
    if (error) { setErr(error.message); return }
    const due = (data || []).filter(r => String(r.return_date || r.exit_date || "").slice(0, 10) < today && (r.return_date || r.exit_date))
      .sort((a, b) => String(a.return_date || a.exit_date).localeCompare(String(b.return_date || b.exit_date)))
    setRows(due); setSel({})
  }, [today])
  useEffect(() => { load() }, [load])
  const phoneOf = r => r.guardian_phone || r.parent_phone || r.phone || r.contact || r.mobile || r.guardian_contact || ""
  const daysLate = r => Math.max(0, Math.round((Date.parse(today) - Date.parse(String(r.return_date || r.exit_date).slice(0, 10))) / 86400000))
  const markReturned = async (ids) => {
    if (!ids.length || !window.confirm(`Mark ${ids.length} student(s) as RETURNED to campus?\n\nOnly do this once you have confirmed they are back.`)) return
    setBusy(true)
    const { error } = await supabase.from("reception_gatepasses").update({ status: "Returned" }).in("id", ids)
    setBusy(false)
    log(error ? error.message : `${ids.length} gate pass(es) marked Returned.`, !error)
    if (!error) { load(); onDone() }
  }
  const box = {background:"#fff",border:`1px solid ${T.border}`,borderRadius:10,padding:"10px 12px",marginTop:8}
  if (err) return <div style={{...box,color:T.rose,fontWeight:700}}>{err}</div>
  if (!rows) return <div style={box}>Loading gate passes…</div>
  if (!rows.length) return <div style={{...box,color:T.emerald,fontWeight:700}}>✓ No overdue gate passes.</div>
  const picked = Object.keys(sel).filter(k => sel[k])
  const all = picked.length === rows.length
  return (
    <div style={box}>
      <div style={{fontWeight:800,color:T.ink,marginBottom:4,fontSize:12.5}}>🚪 Overdue gate passes · {rows.length}</div>
      <div style={{fontSize:11.5,color:T.inkSub,marginBottom:8}}>Call the guardian if unsure. Mark returned only for children confirmed back on campus.</div>
      <label style={{display:"flex",alignItems:"center",gap:6,fontSize:12,fontWeight:700,color:T.inkMid,marginBottom:6,cursor:"pointer"}}>
        <input type="checkbox" checked={all} ref={el => { if (el) el.indeterminate = picked.length > 0 && !all }}
          onChange={() => setSel(all ? {} : Object.fromEntries(rows.map(r => [r.id, true])))}/> Select all
      </label>
      <div style={{display:"flex",flexDirection:"column",gap:5,maxHeight:320,overflowY:"auto",marginBottom:10}}>
        {rows.map(r => {
          const late = daysLate(r), ph = phoneOf(r)
          return (
            <div key={r.id} style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",border:`1px solid ${sel[r.id]?T.navy:T.border}`,borderRadius:8,padding:"5px 8px",background:sel[r.id]?"#EEF3FB":"#fff"}}>
              <input type="checkbox" checked={!!sel[r.id]} onChange={e => setSel(s => ({ ...s, [r.id]: e.target.checked }))}/>
              <span style={{flex:"1 1 200px",fontSize:12.5,fontWeight:700,color:T.ink}}>{r.student_name}
                <span style={{fontWeight:500,color:T.inkSub}}> · due {String(r.return_date || r.exit_date).slice(0,10)}{r.reason ? " · " + r.reason : ""}</span></span>
              <span style={{fontSize:11,fontWeight:800,color:late>30?"#b3273f":late>7?"#c2410c":"#9a6a08"}}>{late} day{late===1?"":"s"} late</span>
              {ph && <a href={`tel:${ph}`} style={{fontSize:11.5,fontWeight:800,color:T.navy,textDecoration:"none",border:`1px solid ${T.border}`,borderRadius:999,padding:"2px 9px"}}>📞 {ph}</a>}
              <button disabled={busy} onClick={() => markReturned([r.id])} style={{border:"none",background:"#dcfce7",color:"#166534",borderRadius:999,padding:"3px 10px",fontSize:11.5,fontWeight:800,cursor:"pointer"}}>↩ In</button>
            </div>
          )
        })}
      </div>
      <button disabled={busy || !picked.length} onClick={() => markReturned(picked)} style={{padding:"7px 14px",borderRadius:999,border:"none",background:"#0f7a52",color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:(busy||!picked.length)?.5:1}}>
        {busy ? "Saving…" : `↩ Mark returned (${picked.length})`}
      </button>
    </div>
  )
}

// ── Slip store: survives re-scans (the issue card disappears once fixed) ──
const slipStore = { pins: [], staff: [], subs: new Set() }
const slipSet = (k, v) => { slipStore[k] = v; slipStore.subs.forEach(f => f()) }
function useSlips() {
  const [, force] = useState(0)
  useEffect(() => { const f = () => force(x => x + 1); slipStore.subs.add(f); return () => slipStore.subs.delete(f) }, [])
  return slipStore
}
const escSlip = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]))
function printPinSlips(rows) {
  const w = window.open("", "_blank"); if (!w) { alert("Allow pop-ups for this site to print."); return }
  w.document.write(`<html><head><title>Parent Portal PINs</title><style>
    body{font-family:Arial,sans-serif;margin:12mm}.g{display:grid;grid-template-columns:1fr 1fr;gap:8mm}
    .s{border:1.5px dashed #0B1E3D;border-radius:6px;padding:5mm;page-break-inside:avoid}
    .h{font-weight:700;color:#0B1E3D;font-size:13px}.p{font-size:26px;letter-spacing:6px;font-weight:800;margin:3mm 0}
    .m{font-size:11px;color:#444}</style></head><body><div class="g">` +
    rows.map(r => `<div class="s"><div class="h">GNSI Parents Portal</div><div class="m">${escSlip(r.name)} · ${escSlip(r.class_name || r.course)}</div>
      <div class="m">GCC No: <b>${escSlip(r.gcc_no)}</b></div><div class="p">${escSlip(r.pin)}</div>
      <div class="m">Log in at guidancekhangabok.in → Parents Portal with the GCC No. and this PIN.<br><b>Please save this PIN for future use.</b> If you forget it, please contact the institute office.</div></div>`).join("") +
    `</div><script>window.onload=()=>window.print()<\/script></body></html>`)
  w.document.close()
}
function printStaffSlips(rows) {
  const w = window.open("", "_blank"); if (!w) { alert("Allow pop-ups for this site to print."); return }
  w.document.write(`<html><head><title>Staff logins</title><style>body{font-family:Arial,sans-serif;margin:12mm}
    .g{display:grid;grid-template-columns:1fr 1fr;gap:8mm}.s{border:1.5px dashed #0B1E3D;border-radius:6px;padding:5mm;page-break-inside:avoid}
    .h{font-weight:700;color:#0B1E3D;font-size:13px}.p{font-family:monospace;font-size:20px;font-weight:800;margin:3mm 0;letter-spacing:1px}.m{font-size:11px;color:#444}</style></head><body><div class="g">` +
    rows.map(r => `<div class="s"><div class="h">GNSI ERP login</div><div class="m">${escSlip(r.name)} · ${escSlip(r.role)}</div>
      <div class="m">Username: <b>${escSlip(r.username)}</b></div><div class="p">${escSlip(r.password)}</div>
      <div class="m">Keep private. Log in with this password; you can change it later.</div></div>`).join("") +
    `</div><script>window.onload=()=>window.print()<\/script></body></html>`)
  w.document.close()
}
function downloadPinCsv(rows) {
  const cell = v => '"' + String(v ?? "").replace(/"/g, '""') + '"'
  const csv = "﻿" + [["Name","Class","GCC No","PIN"], ...rows.map(r => [r.name, r.class_name || r.course, r.gcc_no, r.pin])].map(r => r.map(cell).join(",")).join("\n")
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
  a.download = `parent-pins-${new Date().toISOString().slice(0,10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

// Always-visible panel: slips from this session + the PIN generator
function SlipsAndToolsPanel({ onChange }) {
  const s = useSlips()
  const [openPins, setOpenPins] = useState(false)
  const btn = (bg) => ({padding:"7px 14px",borderRadius:999,border:"none",background:bg,color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit"})
  return (
    <Panel title="🧰 Tools & slips" style={{marginTop:14}}>
      {s.pins.length > 0 && (
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginBottom:10,padding:"10px 12px",borderRadius:10,background:"#FFFBEB",border:"1px solid #FDE68A"}}>
          <span style={{flex:"1 1 240px",fontSize:12.5,fontWeight:700,color:"#92400e"}}>🔐 {s.pins.length} new parent PIN(s) ready — print or save before closing this page.</span>
          <button onClick={() => printPinSlips(s.pins)} style={btn(T.navy)}>🖨 Print slips</button>
          <button onClick={() => downloadPinCsv(s.pins)} style={btn("#0f7a52")}>⬇ Save list (CSV)</button>
          <button onClick={() => { if (window.confirm("Clear the PIN list from this page? Make sure you printed or saved it.")) slipSet("pins", []) }} style={{...btn("#fff"),color:"#b3273f",border:"1px solid #b3273f"}}>Clear</button>
        </div>
      )}
      {s.staff.length > 0 && (
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginBottom:10,padding:"10px 12px",borderRadius:10,background:"#EEF3FB",border:"1px solid #C9D6EA"}}>
          <span style={{flex:"1 1 240px",fontSize:12.5,fontWeight:700,color:T.navy}}>👥 {s.staff.length} new staff password(s) ready — print before closing this page.</span>
          <button onClick={() => printStaffSlips(s.staff)} style={btn(T.navy)}>🖨 Print staff slips</button>
          <button onClick={() => { if (window.confirm("Clear the staff password list from this page? Make sure you printed it.")) slipSet("staff", []) }} style={{...btn("#fff"),color:"#b3273f",border:"1px solid #b3273f"}}>Clear</button>
        </div>
      )}
      <button onClick={() => setOpenPins(o => !o)} style={{padding:"8px 14px",borderRadius:999,border:`1px solid ${T.navy}`,background:"#fff",color:T.navy,fontWeight:800,fontSize:12.5,cursor:"pointer",fontFamily:"inherit"}}>
        {openPins ? "▴ Hide" : "▾ Parent PIN generator"}
      </button>
      {openPins && <BulkPinTool onDone={onChange} log={() => {}} alwaysRedo/>}
    </Panel>
  )
}

// ── Bulk parent PINs: issue for every student without one + print slips ──
function BulkPinTool({ onDone, log, alwaysRedo }) {
  const [todo, setTodo] = useState(null)
  const issued = useSlips().pins
  const [prog, setProg] = useState(null)
  const [err, setErr] = useState(null)
  const [all, setAll] = useState([])          // every active student with a GCC No.
  const [redo, setRedo] = useState(false)     // also re-generate for students who already have a PIN
  const load = useCallback(async () => {
    const [st, ps] = await Promise.all([
      supabase.from("students").select("id,name,gcc_no,course,batch,class_name,status").order("name").limit(5000),
      supabase.rpc("parent_pin_status"),
    ])
    if (st.error || ps.error) { setErr((st.error || ps.error).message); return }
    const has = new Set((ps.data || []).map(r => String(r.student_id)))
    setAll((st.data || []).filter(s => !/inactive|dropout/i.test(s.status || "") && s.gcc_no))
    setTodo((st.data || []).filter(s => !/inactive|dropout/i.test(s.status || "") && s.gcc_no && !has.has(String(s.id))))
  }, [])
  useEffect(() => { load() }, [load])
  const newPin = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return String(a[0] % 1000000).padStart(6, "0") }
  const run = async () => {
    const list = redo ? all : todo
    if (!list.length || !window.confirm(`${redo ? "RE-GENERATE" : "Issue"} 6-digit PINs for ${list.length} student(s)?${redo ? "\n\nEvery existing PIN stops working — parents need the new slips." : ""}\n\nPrint the slips straight after — PINs are shown only once and cannot be read back.`)) return
    const out = []; let fail = 0
    for (let i = 0; i < list.length; i++) {
      const s = list[i], pin = newPin()
      setProg({ done: i, total: list.length })
      const { error } = await supabase.rpc("set_parent_pin", { p_student_id: String(s.id), p_pin: pin })
      if (error) fail++; else out.push({ name: s.name, gcc_no: s.gcc_no, class_name: s.class_name || "", course: s.course || "", pin })
    }
    setProg(null); slipSet("pins", out)
    log(`${out.length} parent PIN(s) issued${fail ? `, ${fail} failed` : ""}. Print the slips now.`, !fail)
    load(); onDone()
  }
  const printSlips = () => printPinSlips(issued)
  const box = {background:"#fff",border:`1px solid ${T.border}`,borderRadius:10,padding:"10px 12px",marginTop:8}
  const btn = (bg, dis) => ({padding:"7px 14px",borderRadius:999,border:"none",background:bg,color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:dis?.5:1})
  if (err) return <div style={{...box,color:T.rose,fontWeight:700}}>{err}</div>
  if (!todo) return <div style={box}>Loading…</div>
  return (
    <div style={box}>
      <div style={{fontWeight:800,color:T.ink,marginBottom:6,fontSize:12.5}}>🔐 Issue parent PINs in bulk</div>
      {prog ? (
        <div>
          <div style={{fontSize:12.5,marginBottom:6}}>Issuing… {prog.done} / {prog.total}</div>
          <div style={{height:8,background:"#EEF1F6",borderRadius:99,overflow:"hidden"}}><div style={{height:"100%",width:`${(prog.done/prog.total)*100}%`,background:"#0f7a52",transition:"width .2s"}}/></div>
        </div>
      ) : (
        <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
          <span style={{flex:"1 1 220px",fontSize:12.5}}>{todo.length} active student(s) have no PIN yet · {all.length - todo.length} have one.</span>
          <label style={{display:"flex",alignItems:"center",gap:5,fontSize:12,fontWeight:700,color:T.inkMid,cursor:"pointer"}}>
            <input type="checkbox" checked={redo} onChange={e => setRedo(e.target.checked)}/> Re-generate for everyone
          </label>
          <button disabled={!(redo ? all : todo).length} onClick={run} style={btn(redo ? "#c2410c" : "#0f7a52", !(redo ? all : todo).length)}>🎲 {redo ? "Re-generate" : "Generate"} {(redo ? all : todo).length} PINs</button>
          {issued.length > 0 && <button onClick={printSlips} style={btn(T.navy)}>🖨 Print {issued.length} slips</button>}
          {issued.length > 0 && <button onClick={() => downloadPinCsv(issued)} style={btn("#0f7a52")}>⬇ CSV</button>}
        </div>
      )}
      {issued.length > 0 && <div style={{fontSize:11.5,color:"#9a6a08",marginTop:8,fontWeight:700}}>⚠️ Print or save now — the PINs are also kept in "🧰 Tools & slips" below until you leave this page.</div>}
      <div style={{fontSize:11.5,color:T.inkSub,marginTop:8}}>Once a child has a PIN, the old "GCC No. + name" login stops working for that child.</div>
    </div>
  )
}

// ── Staff accounts: see who is behind, disable old/test logins, reset passwords ──
function StaffAccountTool({ f, onDone, log }) {
  const [users, setUsers] = useState(null)
  const [busy, setBusy] = useState(null)
  const [pw, setPw] = useState({})
  const [sel, setSel] = useState({})
  const made = useSlips().staff
  const setMade = (fn) => slipSet("staff", typeof fn === "function" ? fn(slipStore.staff) : fn)
  const names = new Set((f.items || []).map(x => String(x).toLowerCase()))
  // Readable strong password: no look-alike characters (0/O, 1/l/I)
  const genPw = () => {
    const A = "ABCDEFGHJKMNPQRSTUVWXYZ", a = "abcdefghjkmnpqrstuvwxyz", d = "23456789", s = "@#$%&*"
    const r = (set) => { const x = new Uint32Array(1); crypto.getRandomValues(x); return set[x[0] % set.length] }
    const chars = [r(A), r(A), r(a), r(a), r(a), r(a), r(d), r(d), r(d), r(s)]
    for (let i = chars.length - 1; i > 0; i--) { const x = new Uint32Array(1); crypto.getRandomValues(x); const j = x[0] % (i + 1); [chars[i], chars[j]] = [chars[j], chars[i]] }
    return chars.join("")
  }
  const bulk = async (targets) => {
    if (!targets.length || !window.confirm(`Generate and set NEW passwords for ${targets.length} staff?\n\nTheir old passwords stop working. Print the slips straight after — passwords are shown only once.`)) return
    setBusy("bulk")
    const out = []; let fail = 0
    for (const u of targets) {
      const p = genPw()
      const { error } = await supabase.rpc("admin_set_staff_password", { p_user_id: String(u.id), p_password: p })
      if (error) fail++; else out.push({ name: u.name, username: u.username, role: u.role, password: p })
    }
    setBusy(null); setSel({}); setMade(out)
    log(`${out.length} new staff password(s) generated${fail ? `, ${fail} failed` : ""}. Print the slips now.`, !fail)
    onDone()
  }
  const escS = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]))
  const printPw = () => {
    const w = window.open("", "_blank"); if (!w) return
    w.document.write(`<html><head><title>Staff logins</title><style>body{font-family:Arial,sans-serif;margin:12mm}
      .g{display:grid;grid-template-columns:1fr 1fr;gap:8mm}.s{border:1.5px dashed #0B1E3D;border-radius:6px;padding:5mm;page-break-inside:avoid}
      .h{font-weight:700;color:#0B1E3D;font-size:13px}.p{font-family:monospace;font-size:20px;font-weight:800;margin:3mm 0;letter-spacing:1px}.m{font-size:11px;color:#444}</style></head><body><div class="g">` +
      made.map(r => `<div class="s"><div class="h">GNSI ERP login</div><div class="m">${escS(r.name)} · ${escS(r.role)}</div>
        <div class="m">Username: <b>${escS(r.username)}</b></div><div class="p">${escS(r.password)}</div>
        <div class="m">Keep private. You will be asked to log in once more after the update.</div></div>`).join("") +
      `</div><script>window.onload=()=>window.print()<\/script></body></html>`)
    w.document.close()
  }
  const load = useCallback(async () => {
    const { data } = await supabase.from("portal_users").select("id,name,username,role,active").eq("active", true).order("name")
    setUsers(data || [])
  }, [])
  useEffect(() => { load() }, [load])
  const disable = async (u) => {
    if (!window.confirm(`Disable ${u.username} (${u.name})? They will not be able to log in. You can re-enable in Admin → Users.`)) return
    setBusy(u.id)
    const { error } = await supabase.from("portal_users").update({ active: false }).eq("id", u.id)
    setBusy(null); log(error ? error.message : `${u.username} disabled.`, !error); if (!error) { load(); onDone() }
  }
  const reset = async (u) => {
    const p = (pw[u.id] || "").trim()
    if (p.length < 8) { alert("Password must be at least 8 characters."); return }
    setBusy(u.id)
    const { error } = await supabase.rpc("admin_set_staff_password", { p_user_id: String(u.id), p_password: p })
    setBusy(null); log(error ? error.message : `${u.username}: new password set (bcrypt). Tell them to log in with it.`, !error)
    if (!error) { setMade(m => [...m.filter(x => x.username !== u.username), { name: u.name, username: u.username, role: u.role, password: p }]); setPw(s => ({ ...s, [u.id]: "" })); onDone() }
  }
  const box = {background:"#fff",border:`1px solid ${T.border}`,borderRadius:10,padding:"10px 12px",marginTop:8}
  if (!users) return <div style={box}>Loading staff…</div>
  const list = f.id === "staff_unlinked" ? users.filter(u => names.has(String(u.username).toLowerCase())) : users
  return (
    <div style={box}>
      <div style={{fontWeight:800,color:T.ink,marginBottom:4,fontSize:12.5}}>👥 Staff accounts</div>
      <div style={{fontSize:11.5,color:T.inkSub,marginBottom:8}}>
        {f.id === "staff_unlinked"
          ? "These clear by themselves as each person logs in again (the ERP asks them once). Or give someone a new password (🎲 or type one → Set) and hand them the slip. Disable old or test logins."
          : "Passwords upgrade to bcrypt automatically at each person's next login. Or set a new one here (8+ characters) and tell them."}
      </div>
      {(f.id === "weak_hash" || f.id === "staff_unlinked") && (() => {
        const picked = list.filter(u => sel[u.id])
        return (
          <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginBottom:8}}>
            <button disabled={!!busy} onClick={() => setSel(picked.length === list.length ? {} : Object.fromEntries(list.map(u => [u.id, true])))}
              style={{padding:"6px 12px",borderRadius:999,border:`1px solid ${T.border}`,background:"#fff",fontWeight:700,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>
              {picked.length === list.length ? "Clear" : "Select all"} ({list.length})</button>
            <button disabled={!!busy || !picked.length} onClick={() => bulk(picked)}
              style={{padding:"6px 14px",borderRadius:999,border:"none",background:"#0f7a52",color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:(busy||!picked.length)?.5:1}}>
              {busy === "bulk" ? "Generating…" : `🎲 Generate & set (${picked.length})`}</button>
            {made.length > 0 && <button onClick={printPw} style={{padding:"6px 14px",borderRadius:999,border:"none",background:T.navy,color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>🖨 Print {made.length} login slip(s)</button>}
          </div>
        )
      })()}
      {made.length > 0 && <div style={{fontSize:11.5,color:"#9a6a08",fontWeight:700,marginBottom:8}}>⚠️ Print now — generated passwords disappear when you leave this page.</div>}
      <div style={{display:"flex",flexDirection:"column",gap:5,maxHeight:320,overflowY:"auto"}}>
        {list.map(u => (
          <div key={u.id} style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",border:`1px solid ${T.border}`,borderRadius:8,padding:"5px 8px"}}>
            <span style={{flex:"1 1 180px",fontSize:12.5}}><b>{u.name}</b> <span style={{color:T.inkSub}}>· {u.username} · {u.role}</span></span>
            {(f.id === "weak_hash" || f.id === "staff_unlinked") && (<>
              <input type="checkbox" checked={!!sel[u.id]} onChange={e => setSel(s => ({ ...s, [u.id]: e.target.checked }))} title="Select for bulk generate"/>
              <input type="text" placeholder="new password" value={pw[u.id] || ""} onChange={e => setPw(s => ({ ...s, [u.id]: e.target.value }))}
                style={{padding:"5px 8px",borderRadius:7,border:`1px solid ${T.border}`,fontSize:12,width:140,fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace"}}/>
              <button disabled={busy === u.id} onClick={() => setPw(s => ({ ...s, [u.id]: genPw() }))} title="Generate a new password"
                style={{border:`1px solid ${T.navy}`,background:"#fff",color:T.navy,borderRadius:999,padding:"4px 9px",fontSize:11.5,fontWeight:800,cursor:"pointer"}}>🎲</button>
              <button disabled={busy === u.id} onClick={() => reset(u)} style={{border:"none",background:"#0f7a52",color:"#fff",borderRadius:999,padding:"4px 10px",fontSize:11.5,fontWeight:800,cursor:"pointer"}}>Set</button>
            </>)}
            <button disabled={busy === u.id} onClick={() => disable(u)} style={{border:"1px solid #b3273f",background:"#fff",color:"#b3273f",borderRadius:999,padding:"4px 10px",fontSize:11.5,fontWeight:800,cursor:"pointer"}}>Disable</button>
          </div>
        ))}
      </div>
    </div>
  )
}

function RlsLockedPanel({ refreshKey, onChange }) {
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("rls_locked")
    setRows(error ? [] : (data || []))
  }, [])
  useEffect(() => { load() }, [load, refreshKey])
  if (!rows.length) return null
  const undo = async (tables) => {
    if (!window.confirm(tables ? `Undo lock on ${tables.join(", ")}?` : `Undo ALL ${rows.length} locked tables?`)) return
    setBusy(true)
    await supabase.rpc("rls_unlock", { p_tables: tables })
    setBusy(false); load(); onChange?.()
  }
  return (
    <Panel title={`🔐 Locked tables · ${rows.length}`} style={{marginTop:14}}>
      <div style={{fontSize:12,color:T.inkSub,marginBottom:10}}>If any screen shows empty data since locking, press Undo for that table.</div>
      <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:10}}>
        {rows.map(r => (
          <span key={r.t} style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:11.5,border:`1px solid ${T.border}`,borderRadius:8,padding:"3px 4px 3px 8px",background:"#fff"}}>
            <code>{r.t}</code>
            <button disabled={busy} onClick={()=>undo([r.t])} style={{border:"none",background:"#FDECEE",color:"#b3273f",borderRadius:6,padding:"2px 7px",fontSize:11,fontWeight:800,cursor:"pointer"}}>Undo</button>
          </span>
        ))}
      </div>
      <button disabled={busy} onClick={()=>undo(null)} style={{padding:"7px 14px",borderRadius:999,border:"1px solid #b3273f",background:"#fff",color:"#b3273f",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>↶ Undo all</button>
    </Panel>
  )
}

export function SecurityCenter({ onNavigate } = {}) {
  const [state, setState] = useState({ status: "loading", findings: [], checkedAt: null, error: null })
  const [open, setOpen] = useState({})
  const [filter, setFilter] = useState("all")
  const [kind, setKind] = useState("all")      // all | security | data
  const [fixing, setFixing] = useState(null)   // finding id being fixed, or "all"
  const [log, setLog] = useState([])           // [{ id, title, msg, ok }]
  const [lockKey, setLockKey] = useState(0)
  const [picked, setPicked] = useState({})     // id -> true (manual fix selection)
  const [preview, setPreview] = useState({})   // id -> { loading } | { n, msg, items } | { error }
  const doPreview = async (f) => {
    setPreview(p => ({ ...p, [f.id]: { loading: true } }))
    const { data, error } = await supabase.rpc("system_fix_preview", { p_id: f.id })
    setPreview(p => ({ ...p, [f.id]: error ? { error: /system_fix_preview|does not exist/i.test(error.message) ? "Run the latest system_health.sql to enable preview." : error.message } : data }))
  }
  const exportReport = () => {
    const cell = v => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"' }
    const rows = [["Severity","Module","Type","Issue","Details","How to fix","Auto-fix","Records"]]
    state.findings.forEach(f => rows.push([f.severity, f.module, f.kind || "security", f.title, f.detail, f.fix, f.fixable ? "yes" : "no", (f.items || []).join(" | ")]))
    const blob = new Blob(["\ufeff" + rows.map(r => r.map(cell).join(",")).join("\n")], { type: "text/csv" })
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob)
    a.download = `gnsi-health-${new Date().toISOString().slice(0,10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  const run = useCallback(async () => {
    setState(s => ({ ...s, status: "loading", error: null }))
    const local = []
    // Browser-only checks
    // (Admin password is no longer read from the website code, so there is
    //  nothing to check here — the database check "admin_default_pw" covers it.)
    if (typeof location !== "undefined" && location.protocol !== "https:" && !/localhost|127\.0\.0\.1/.test(location.hostname)) local.push({ id:"no_https", module:"Website", severity:"critical",
      title:"Site opened without HTTPS", detail:"Logins and data travel unencrypted.", fix:"Always use https:// (force HTTPS in hosting).", items:[] })
    let sessionOk = false
    try { const { data } = await supabase.auth.getSession(); sessionOk = !!data?.session } catch (_) {}
    if (!sessionOk) local.push({ id:"no_session", module:"Login", severity:"medium",
      title:"You are not on secure login yet", detail:"This admin session is using the public key, so the full audit cannot run.",
      fix:"Log out and log back in once (Phase 1 secure login).", items:[] })

    // 360° scan: security + data health in every module (system_health.sql).
    // Falls back to the security-only audit if the health function isn't installed.
    let { data, error } = await supabase.rpc("system_health_check")
    if (error && /system_health_check|does not exist/i.test(error.message)) {
      ({ data, error } = await supabase.rpc("security_audit"))
      if (!error) error = { message: "Run system_health.sql to add data checks and Fix buttons.", soft: true }
    }
    if (error && !data) {
      setState({ status: "partial", findings: local, checkedAt: new Date().toISOString(),
        error: /function .*security_audit|does not exist/i.test(error.message)
          ? "Run security_audit.sql and system_health.sql in Supabase to enable the full scan."
          : error.message })
      return
    }
    if (error?.soft) {
      setState({ status: "ready", findings: [...local, ...((data && data.findings) || [])], checkedAt: data?.checked_at || new Date().toISOString(), error: error.message })
      return
    }
    setState({ status: "ready", findings: [...local, ...((data && data.findings) || [])], checkedAt: data?.checked_at || new Date().toISOString(), error: null })
    setLockKey(k => k + 1)
  }, [])
  useEffect(() => { run() }, [run])

  const applyFix = async (f, silent = false) => {
    if (!silent && !window.confirm(`Apply the automatic fix?\n\n${f.title}\n\n${f.fix}`)) return false
    setFixing(f.id)
    let who = null
    try { const u = JSON.parse(localStorage.getItem("gnsi_session") || "null")?.user; who = u?.name || u?.username || null } catch (_) {}
    let { data, error } = await supabase.rpc("system_fix", { p_id: f.id, p_by: who })
    if (error && /system_fix\(p_by|p_by|function .*system_fix/i.test(error.message)) ({ data, error } = await supabase.rpc("system_fix", { p_id: f.id }))
    setLog(l => [{ id: f.id, title: f.title, msg: error ? error.message : data, ok: !error, at: new Date() }, ...l].slice(0, 20))
    setFixing(null)
    return !error
  }
  const logLine = (f, msg, ok) => setLog(l => [{ id: f.id, title: f.title, msg, ok, at: new Date() }, ...l].slice(0, 20))
  const canFix = (f) => f.fixable && f.id !== "rls_off"
  const fixAll = async (onlyPicked = false) => {
    const list = state.findings.filter(f => canFix(f) && (!onlyPicked || picked[f.id]))
    if (!list.length) return
    if (!window.confirm(`Apply ${list.length} automatic fix(es)?\n\n` + list.map(f => "• " + f.title).join("\n"))) return
    setPicked({})
    setFixing("all")
    for (const f of list) await applyFix(f, true)
    setFixing(null)
    run()
  }

  const findings = state.findings
  // Smooth score: every issue lowers it, but it only reaches 0 when things are
  // truly out of control — so fixing one issue always moves the needle.
  const penalty = findings.reduce((a, f) => a + (SEV[f.severity]?.w || 0), 0)
  const score = Math.round(100 * Math.exp(-penalty / 120))
  const grade = score >= 90 ? { t:"Strong", c:"#0f7a52" } : score >= 70 ? { t:"Fair", c:"#9a6a08" } : score >= 40 ? { t:"At risk", c:"#c2410c" } : { t:"Critical", c:"#b3273f" }
  const counts = SEV_ORDER.reduce((m, k) => ({ ...m, [k]: findings.filter(f => f.severity === k).length }), {})
  const byModule = {}
  findings.filter(f => (filter === "all" || f.severity === filter) && (kind === "all" || (f.kind || "security") === kind))
    .sort((a, b) => SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity))
    .forEach(f => { (byModule[f.module] = byModule[f.module] || []).push(f) })

  return (
    <div>
      <SectionHeader icon="🛡️" title="360° Health Center"/>
      <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr)",gap:14,marginBottom:18}} className="sec-top">
        <div style={{position:"relative",overflow:"hidden",borderRadius:20,padding:"22px 24px",
          background:"radial-gradient(120% 140% at 100% 0%, #1F4E8C 0%, #132B52 40%, #0B1E3D 78%)",
          boxShadow:"0 22px 50px rgba(11,30,61,.28), inset 0 0 0 1px rgba(226,197,126,.22)",display:"flex",alignItems:"center",gap:22,flexWrap:"wrap"}}>
          <div style={{position:"absolute",left:0,right:0,top:0,height:3,background:"linear-gradient(90deg,#B8913F,#E2C57E,#B8913F)"}}/>
          <div style={{position:"relative",width:118,height:118,flexShrink:0}}>
            <svg width="118" height="118" viewBox="0 0 118 118">
              <circle cx="59" cy="59" r="50" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="10"/>
              <circle cx="59" cy="59" r="50" fill="none" stroke={grade.c === "#0f7a52" ? "#4ADE80" : grade.c === "#9a6a08" ? "#FACC15" : grade.c === "#c2410c" ? "#FB923C" : "#F87171"} strokeWidth="10" strokeLinecap="round"
                strokeDasharray={`${Math.max(score, 0.001)/100*314} 314`} transform="rotate(-90 59 59)" style={{transition:"stroke-dasharray .9s ease"}}/>
            </svg>
            <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}>
              <div style={{fontSize:32,fontWeight:700,color:"#fff",fontFamily:SERIF,lineHeight:1}}>{state.status==="loading"?"…":score}</div>
              <div style={{fontSize:10,color:"#E2C57E",fontWeight:800,letterSpacing:".12em"}}>/ 100</div>
            </div>
          </div>
          <div style={{position:"relative",flex:"1 1 260px",minWidth:0}}>
            <div style={{fontSize:10.5,fontWeight:800,color:"#E2C57E",letterSpacing:".18em",textTransform:"uppercase"}}>360° health score · security + data, all modules</div>
            <div style={{fontSize:26,fontWeight:700,color:"#fff",fontFamily:SERIF,margin:"4px 0"}}>{state.status==="loading"?"Scanning all modules…":grade.t}</div>
            <div style={{fontSize:12.5,color:"rgba(255,255,255,.72)"}}>
              {findings.length === 0 && state.status === "ready" ? "No issues found across modules." : `${findings.length} issue${findings.length===1?"":"s"} across ${Object.keys(findings.reduce((m,f)=>({...m,[f.module]:1}),{})).length} area(s)`}
              {state.checkedAt && ` · checked ${new Date(state.checkedAt).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})}`}
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}>
              {SEV_ORDER.map(k => (
                <button key={k} onClick={() => setFilter(filter === k ? "all" : k)}
                  style={{padding:"6px 12px",borderRadius:999,cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:800,
                    border:`1px solid ${filter===k?"#E2C57E":"rgba(255,255,255,.2)"}`,
                    background: filter===k ? "rgba(226,197,126,.18)" : "rgba(255,255,255,.06)", color:"#fff"}}>
                  <span style={{display:"inline-block",width:8,height:8,borderRadius:"50%",background:SEV[k].color,marginRight:6,boxShadow:"0 0 0 2px rgba(255,255,255,.25)"}}/>
                  {counts[k]} {SEV[k].label}
                </button>
              ))}
            </div>
          </div>
          <button onClick={run} disabled={state.status==="loading"} style={{position:"relative",padding:"10px 18px",borderRadius:999,border:"1px solid #E2C57E",
            background:"linear-gradient(180deg,#D9B566,#C9A24B)",color:"#0B1E3D",fontWeight:800,fontSize:12.5,cursor:"pointer",fontFamily:"inherit",
            boxShadow:"0 10px 24px rgba(201,162,75,.35)",opacity:state.status==="loading"?.6:1}}>
            {state.status==="loading" ? "Scanning…" : "↻ Re-scan"}
          </button>
          <button onClick={exportReport} disabled={!findings.length} style={{position:"relative",padding:"10px 16px",borderRadius:999,border:"1px solid rgba(226,197,126,.6)",
            background:"rgba(255,255,255,.08)",color:"#fff",fontWeight:800,fontSize:12.5,cursor:"pointer",fontFamily:"inherit",opacity:findings.length?1:.5}}>
            ⬇ Export report
          </button>
        </div>
      </div>

      {state.error && (
        <div style={{background:"#FFFBEB",border:"1px solid #FDE68A",borderRadius:14,padding:"12px 16px",marginBottom:14,fontSize:12.5,color:"#92400e"}}>
          ⚠️ {state.error}
        </div>
      )}

      <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginBottom:14}}>
        {[["all","All checks"],["security","🔒 Security"],["data","🗂️ Data health"]].map(([k,l]) => (
          <button key={k} onClick={() => setKind(k)} style={{padding:"8px 14px",borderRadius:999,cursor:"pointer",fontFamily:"inherit",fontSize:12.5,fontWeight:700,
            border:`1px solid ${kind===k?T.navy:T.border}`,background:kind===k?T.navy:"#fff",color:kind===k?"#E2C57E":T.inkMid,
            boxShadow:kind===k?"0 6px 16px rgba(11,30,61,.2)":"none"}}>
            {l} ({findings.filter(f => k==="all" || (f.kind||"security")===k).length})
          </button>
        ))}
        <div style={{flex:1}}/>
        {findings.some(canFix) && (() => {
          const fx = findings.filter(canFix)
          const nPicked = fx.filter(f => picked[f.id]).length
          const all = nPicked === fx.length
          return (
            <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
              <label style={{display:"flex",alignItems:"center",gap:6,fontSize:12.5,fontWeight:700,color:T.inkMid,cursor:"pointer",padding:"7px 12px",borderRadius:999,border:`1px solid ${T.border}`,background:"#fff"}}>
                <input type="checkbox" checked={all} ref={el => { if (el) el.indeterminate = nPicked > 0 && !all }}
                  onChange={() => setPicked(all ? {} : Object.fromEntries(fx.map(f => [f.id, true])))}/>
                Select all ({fx.length})
              </label>
              <button onClick={() => fixAll(true)} disabled={!!fixing || !nPicked} style={{padding:"9px 16px",borderRadius:999,border:"none",cursor:"pointer",fontFamily:"inherit",
                fontSize:12.5,fontWeight:800,background:"#0f7a52",color:"#fff",boxShadow:"0 8px 20px rgba(15,122,82,.3)",opacity:(fixing||!nPicked)?.5:1}}>
                {fixing==="all" ? "Fixing…" : `🔧 Fix selected (${nPicked})`}
              </button>
            </div>
          )
        })()}
      </div>

      {log.length > 0 && (
        <Panel title="Fix log" style={{marginBottom:14}}>
          <div style={{display:"flex",flexDirection:"column",gap:6}}>
            {log.map((l,i) => (
              <div key={i} style={{fontSize:12.5,display:"flex",gap:8,alignItems:"flex-start"}}>
                <span style={{color:l.ok?T.emerald:T.rose,fontWeight:800}}>{l.ok?"✓":"✗"}</span>
                <span style={{color:T.inkMid}}><b style={{color:T.ink}}>{l.title}</b> — {l.msg} <span style={{color:T.inkSub}}>· {l.at.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})}</span></span>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {state.status !== "loading" && Object.keys(byModule).length === 0 && (
        <Panel><div style={{textAlign:"center",padding:"18px 0",color:T.emerald,fontWeight:700}}>✓ {filter==="all" ? "All checks passed." : `No ${SEV[filter].label.toLowerCase()} issues.`}</div></Panel>
      )}

      <div style={{display:"flex",flexDirection:"column",gap:14}}>
        {Object.entries(byModule).map(([mod, list]) => (
          <Panel key={mod} title={`${mod} · ${list.length} issue${list.length===1?"":"s"}`}>
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              {list.map(f => {
                const sv = SEV[f.severity] || SEV.low
                const isOpen = !!open[f.id]
                return (
                  <div key={f.id} style={{border:`1px solid ${sv.color}30`,borderLeft:`4px solid ${sv.color}`,background:sv.bg,borderRadius:12,overflow:"hidden"}}>
                    <div role="button" tabIndex={0} onKeyDown={e => { if (e.key === "Enter") setOpen(o => ({...o,[f.id]:!o[f.id]})) }} onClick={() => setOpen(o => ({...o,[f.id]:!o[f.id]}))}
                      style={{width:"100%",display:"flex",alignItems:"center",gap:10,padding:"12px 14px",background:"transparent",border:"none",cursor:"pointer",textAlign:"left",fontFamily:"inherit"}}>
                      {canFix(f) && (
                        <input type="checkbox" checked={!!picked[f.id]} title="Select for Fix selected"
                          onClick={e => e.stopPropagation()}
                          onChange={e => setPicked(p => ({ ...p, [f.id]: e.target.checked }))}
                          style={{width:16,height:16,flexShrink:0,cursor:"pointer",accentColor:"#0f7a52"}}/>
                      )}
                      <span style={{fontSize:10,fontWeight:800,color:"#fff",background:sv.color,borderRadius:999,padding:"3px 9px",letterSpacing:".06em",textTransform:"uppercase",flexShrink:0}}>{sv.label}</span>
                      <span style={{flex:1,fontSize:13.5,fontWeight:700,color:T.ink,minWidth:0}}>{f.title}</span>
                      <span style={{fontSize:10,fontWeight:700,color:T.inkSub,border:`1px solid ${T.border}`,background:"#fff",borderRadius:999,padding:"2px 8px",flexShrink:0}}>{(f.kind||"security")==="data"?"Data":"Security"}</span>
                      {f.fixable && <span style={{fontSize:10,fontWeight:800,color:"#0f7a52",background:"#E7F6EF",borderRadius:999,padding:"2px 8px",flexShrink:0}}>Auto-fix</span>}
                      <span style={{fontSize:11,color:T.inkSub,transform:isOpen?"rotate(180deg)":"none",transition:"transform .15s"}}>▾</span>
                    </div>
                    {isOpen && (
                      <div style={{padding:"0 14px 14px 14px",fontSize:12.5,lineHeight:1.6,color:T.inkMid}}>
                        <div style={{marginBottom:8}}>{f.detail}</div>
                        {Array.isArray(f.items) && f.items.length > 0 && (
                          <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:10}}>
                            {f.items.slice(0,60).map((it,i) => (
                              <code key={i} style={{fontSize:11,background:"#fff",border:`1px solid ${T.border}`,borderRadius:6,padding:"2px 7px",color:T.ink}}>{String(it)}</code>
                            ))}
                            {f.items.length > 60 && <span style={{fontSize:11,color:T.inkSub}}>+{f.items.length-60} more</span>}
                          </div>
                        )}
                        <div style={{background:"#fff",border:`1px solid ${T.border}`,borderRadius:10,padding:"9px 12px",display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
                          <span style={{flex:"1 1 240px"}}><span style={{fontWeight:800,color:T.emerald}}>How to fix: </span>{f.fix}</span>
                          {f.fixable && f.id !== "rls_off" && (
                            <button onClick={() => doPreview(f)} disabled={!!fixing || preview[f.id]?.loading}
                              style={{padding:"8px 14px",borderRadius:999,border:`1px solid ${T.navy}`,background:"#fff",color:T.navy,fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>
                              {preview[f.id]?.loading ? "Checking…" : "👁 Preview"}
                            </button>
                          )}
                          {f.fixable && f.id !== "rls_off" && (
                            <button onClick={async () => { if (await applyFix(f)) { setPreview(p => ({ ...p, [f.id]: undefined })); run() } }} disabled={!!fixing}
                              style={{padding:"8px 14px",borderRadius:999,border:"none",background:"#0f7a52",color:"#fff",fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit",opacity:fixing?.6:1}}>
                              {fixing===f.id ? "Fixing…" : `🔧 ${f.fix_label || "Fix now"}`}
                            </button>
                          )}
                          {!f.fixable && HC_ROUTE[f.id] && onNavigate && (
                            <button onClick={() => onNavigate(HC_ROUTE[f.id])}
                              style={{padding:"8px 14px",borderRadius:999,border:`1px solid ${T.navy}`,background:"#fff",color:T.navy,fontWeight:800,fontSize:12,cursor:"pointer",fontFamily:"inherit"}}>
                              Open & fix →
                            </button>
                          )}
                        </div>
                        {preview[f.id] && !preview[f.id].loading && (
                          <div style={{marginTop:8,background:"#F6F8FC",border:`1px dashed ${T.navy}55`,borderRadius:10,padding:"10px 12px"}}>
                            {preview[f.id].error ? <span style={{color:T.rose,fontWeight:700}}>{preview[f.id].error}</span> : (<>
                              <div style={{fontWeight:800,color:T.ink,marginBottom:6}}>Dry run — nothing changed yet: {preview[f.id].n} record(s) would change.</div>
                              <div style={{fontSize:12,color:T.inkSub,marginBottom:6}}>{preview[f.id].msg}</div>
                              {(preview[f.id].items || []).length > 0 && (
                                <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
                                  {preview[f.id].items.slice(0,40).map((it,i) => <code key={i} style={{fontSize:11,background:"#fff",border:`1px solid ${T.border}`,borderRadius:6,padding:"2px 7px"}}>{String(it)}</code>)}
                                  {preview[f.id].items.length > 40 && <span style={{fontSize:11,color:T.inkSub}}>+{preview[f.id].items.length-40} more</span>}
                                </div>
                              )}
                            </>)}
                          </div>
                        )}
                        <InlineFix f={f} onDone={run} log={logLine}/>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </Panel>
        ))}
      </div>
      <SlipsAndToolsPanel onChange={run}/>
      <FixHistoryPanel refreshKey={lockKey} onChange={run}/>
      <RlsLockedPanel refreshKey={lockKey} onChange={run}/>
    </div>
  )
}

// ─── MAIN COMPONENT ──────────────────────────────────────────────────────────
export default function GNSIDashboard({ scrollToSection, onNavigate, currentUser }) {
  const [rawData, setData] = useState(null)
  const [dues, setDues] = useState(() => duesCache?.snap || null)
  const [duesBusy, setDuesBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [now, setNow] = useState(new Date())
  const [liveTotal, setLiveTotal] = useState(0)

  // Fee Pending / Defaulters / Aging come from the fee engine (rates × months owed − payments) — the same
  // numbers the Fees module shows — instead of the old, unused fee_invoices table.
  const data = useMemo(() => {
    if (!rawData || !dues) return rawData
    const a = dues.aging
    return {
      ...rawData,
      feePending: dues.total,
      feeAging: [
        { bucket: '1 month behind', amount: a.one.amount, count: a.one.count, color: T.amber },
        { bucket: '2 months behind', amount: a.two.amount, count: a.two.count, color: T.orange },
        { bucket: '3+ months behind', amount: a.three.amount, count: a.three.count, color: T.rose },
      ],
      defaulters: dues.top.map(d => ({ name: d.name, gcc: `GCC-${d.gcc}`, due: d.due, course: d.course, status: `${d.months} mo overdue` })),
      duesMeta: { count: dues.count, of: dues.of, partial: dues.partial },
    }
  }, [rawData, dues])
  useEffect(() => {
    if (!rawData || duesBusy) return
    if (duesCache && Date.now() - duesCache.at < DASHBOARD_CACHE_MS) { setDues(duesCache.snap); return }
    let live = true
    setDuesBusy(true)
    getDuesSnapshot().then(snap => { duesCache = { at: Date.now(), snap }; if (live) setDues(snap) })
      .catch(e => console.warn('Dues snapshot failed:', e.message))
      .finally(() => live && setDuesBusy(false))
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawData])
  // "Recalculate": work the dues out again now instead of showing the figure kept from the last few hours.
  const recalcDues = () => {
    if (duesBusy) return
    setDuesBusy(true)
    getDuesSnapshot({ force: true }).then(snap => { duesCache = { at: Date.now(), snap }; setDues(snap) })
      .catch(e => console.warn('Dues recalculation failed:', e.message))
      .finally(() => setDuesBusy(false))
  }

  const sectionRefs = useRef({})
  const setSectionRef = (id) => (el) => { if (el) sectionRefs.current[id] = el }
  const [activeSection, setActiveSection] = useState('centre')
  const [classicCentre, setClassicCentre] = useState(false)   // Command centre's checks & reports, opened from J.A.R.V.I.S.

  // Collapsible sections — every section except Overview (the landing
  // summary, always shown open) starts collapsed so the page loads
  // compact; clicking a SectionHeader drops it open. Independent of tab
  // switching below — a section can be the active tab and still be
  // collapsed/expanded within its own view. Lazy initializer so this
  // only runs once, not on every render.
  const [collapsedSections, setCollapsedSections] = useState(() => {
    const initial = {}
    SECTION_TABS.forEach(t => { if (t.id !== 'overview' && t.id !== 'centre') initial[t.id] = true })
    return initial
  })
  const toggleSection = useCallback(id => {
    setCollapsedSections(prev => ({ ...prev, [id]: !prev[id] }))
  }, [])

  // True tab switching — only the active section's DOM is shown
  // (display:none on the rest, see the style prop on each section's
  // outer div below); no scrolling between sections, no scroll-spy
  // needed. Switching tabs also force-expands that section if it was
  // collapsed, and scrolls the page itself back to the top of the
  // content area so a long previous section doesn't leave the new tab
  // opening mid-scroll.
  const goToSection = useCallback(id => {
    setActiveSection(id)
    setCollapsedSections(prev => (prev[id] ? { ...prev, [id]: false } : prev))
    window.scrollTo({ top: 0, behavior: "auto" })
  }, [])

  // Click handler for every KPI card in the dashboard: resolves the
  // card's module via SECTION_MODULE_DEFAULT/KPI_MODULE_OVERRIDE and
  // hands off to the portal's own navigation, same as Student360.jsx's
  // moduleLink buttons (onNavigate("students"), onNavigate("fees"), etc).
  // Returns undefined (no onClick prop, so KPI renders non-interactive)
  // when either onNavigate isn't wired in by the parent, or the section
  // has no mapped module — never silently no-ops on click.
  const kpiClick = (section, label) => {
    if (!onNavigate) return undefined
    const module = resolveKpiModule(section, label)
    if (!module) return undefined
    return () => onNavigate(module)
  }


  useEffect(() => {
    if (!loading && scrollToSection) {
      goToSection(scrollToSection)
    }
  }, [loading, scrollToSection, goToSection])

  useEffect(()=>{ const t=setInterval(()=>setNow(new Date()),60000); return()=>clearInterval(t) },[])

  // loadAllData() downloads ~50 tables, so its result is kept for
  // DASHBOARD_CACHE_MS and reused when the dashboard is reopened. Calling
  // load() with no argument (Retry, the live-update reload) always refetches.
  const load = useCallback(async(opts)=>{
    if (opts?.useCache && dashboardCache && Date.now() - dashboardCache.at < DASHBOARD_CACHE_MS) {
      setData(dashboardCache.data); setLiveTotal(dashboardCache.data.totalFeeCollected); setLoading(false); setError(null)
      return
    }
    setLoading(true); setError(null)
    try { const d=await loadAllData(); dashboardCache = { at: Date.now(), data: d }; setData(d); setLiveTotal(d.totalFeeCollected) }
    catch(e) { if (e?.message === DASHBOARD_CLOSED) return; console.error(e); setError(e.message) }
    finally { setLoading(false) }
  },[])

  useEffect(()=>{
    // HARDENING: the old handler incremented liveTotal on every Income INSERT. That
    // drifts from the true total whenever a row is soft-deleted, edited, or upsert-
    // overwritten (upsertAccount uses onConflict→UPDATE, which never fires INSERT).
    // Instead, on ANY accounts change we debounce a full reload so every total
    // reconverges to the authoritative paginated figure rather than guessing deltas.
    // A reload is ~50 requests, so it waits for a quiet minute, runs only in a
    // visible tab, and at most once per DASHBOARD_CACHE_MS however many fee or
    // expense entries are made in between.
    let debounce
    const channel=supabase.channel("gnsi-live")
      .on("postgres_changes",{event:"*",schema:"public",table:"accounts"},
        ()=>{ clearTimeout(debounce); debounce=setTimeout(()=>{
          if (document.visibilityState !== 'visible') return
          if (dashboardCache && Date.now() - dashboardCache.at < DASHBOARD_CACHE_MS) return
          load()
        }, 60000) })
      .subscribe()
    return()=>{ clearTimeout(debounce); channel.unsubscribe() }
  },[load])

  useEffect(()=>{ dashboardStop.stop = false; return ()=>{ dashboardStop.stop = true } },[])
  useEffect(()=>{ load({ useCache: true }) },[load])

  if(error) return (
    <div style={{minHeight:"100vh",background:T.bg,display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:12}}>
      <div style={{color:T.rose,fontSize:14,fontWeight:700}}>Unable to load dashboard — {error}</div>
      <button onClick={load} style={{padding:"8px 20px",borderRadius:8,border:"none",background:T.accent,color:"#fff",fontWeight:700,cursor:"pointer"}}>Retry</button>
    </div>
  )

  if(loading||!data) return (
    <div style={{minHeight:"100vh",background:T.bg,padding:24,display:"flex",gap:20}}>
      <style>{`@keyframes shimmer{0%{opacity:.4}50%{opacity:.7}100%{opacity:.4}}`}</style>
      <div style={{flex:1,display:"flex",flexDirection:"column",gap:16}}>
        <div style={{fontSize:11.5,fontWeight:600,color:T.inkSub}}>Loading dashboard…</div>
        <Skeleton h={48} w={280} r={10}/>
        <div className={G.kpi} style={{display:"grid",gap:12}}>
          {[...Array(6)].map((_,i)=><Skeleton key={i} h={120} r={14}/>)}
        </div>
        <Skeleton h={240} r={14}/>
      </div>
    </div>
  )

  // FIX #5: feeProgress — clamp feePending to ≥0 so ratio never exceeds 100%
  const feeProgress = Math.min(100, pct(liveTotal, liveTotal + Math.max(0, data.feePending)))
  const attProgress=pct(data.presentToday,data.totalToday)
  // Computed once per render pass, not inside loadAllData — insights are
  // a pure function of already-loaded data, so recomputing here is cheap
  // and keeps the rule engine decoupled from the fetch/cache lifecycle.
  const insightsBySection = getModuleInsights(data)
  const dailyBriefing = getDailyBriefing(data)

  const td = (extra={}) => ({fontSize:13,color:T.inkMid,padding:"9px 12px",background:T.bgInset,...extra})
  const tdFirst = {fontSize:13,fontWeight:700,color:T.ink,padding:"9px 12px",background:T.bgInset,borderRadius:"10px 0 0 10px"}
  const tdLast  = {padding:"9px 12px",background:T.bgInset,borderRadius:"0 10px 10px 0"}
  const th = {textAlign:"left",fontSize:10,color:T.inkSub,fontWeight:700,padding:"5px 12px",textTransform:"uppercase",letterSpacing:".07em",whiteSpace:"nowrap"}

  return (
    <div style={{
      minHeight:"100vh",
      background:T.bg,
      fontFamily:"'DM Sans','Segoe UI',system-ui,sans-serif",color:T.ink,
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&display=swap');
        @keyframes shimmer{0%{opacity:.4}50%{opacity:.7}100%{opacity:.4}}
        @keyframes slideIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
        *{box-sizing:border-box;scrollbar-width:thin;scrollbar-color:#c7ccd6 transparent}
        ::-webkit-scrollbar{width:5px;height:5px}
        ::-webkit-scrollbar-thumb{background:#c7ccd6;border-radius:3px}
        ::-webkit-scrollbar-thumb:hover{background:#a7aeba}
        html{scroll-behavior:smooth}
        .section-nav-scroll::-webkit-scrollbar{display:none}
        .grid-kpi{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
        .grid-cols2{display:grid;grid-template-columns:1fr;gap:12px}
        .grid-cols3{display:grid;grid-template-columns:1fr;gap:12px}
        .grid-split{display:grid;grid-template-columns:1fr;gap:12px}
        @media(min-width:600px){
          .grid-kpi{grid-template-columns:repeat(3,1fr);gap:12px}
          .grid-cols2{grid-template-columns:repeat(2,1fr)}
          .grid-split{grid-template-columns:2fr 1fr}
        }
        @media(min-width:900px){
          .grid-kpi{grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:13px}
          .grid-cols3{grid-template-columns:repeat(3,1fr)}
        }
        @media(min-width:1024px){
          .grid-cols2{grid-template-columns:repeat(2,1fr)}
          .grid-split{grid-template-columns:2fr 1fr}
        }
        .dash-section{margin-bottom:32px;animation:slideIn .35s ease both}
        .fee-banner{
          background:${T.bgCard};
          border:1px solid ${T.border};
          border-top:3px solid ${T.goldLt};
          box-shadow:${SHADOW};
          border-radius:16px;
          padding:16px 20px;
          margin-bottom:18px;
          display:flex;
          flex-wrap:wrap;
          align-items:center;
          justify-content:space-between;
          gap:14px;
        }
        .fee-banner-meta{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;text-align:center;width:100%}
        @media(min-width:700px){.fee-banner-meta{width:auto}}
        .funnel-row{display:flex;flex-wrap:wrap;gap:8px}
        .funnel-row > div{flex:1;min-width:120px}
      `}</style>

      <SectionNav activeId={activeSection} onSelect={goToSection}/>

      <div style={{padding:"20px clamp(12px,2.2vw,28px)",maxWidth:1500,margin:"0 auto"}}>

        {/* ═══ OVERVIEW ════════════════════════════════════════ */}
        <div ref={setSectionRef('centre')} className="dash-section" style={{display: activeSection === 'centre' ? 'block' : 'none'}}>
          {activeSection === 'centre' && (classicCentre
            ? <><button type="button" className="px-btn ghost" style={{marginBottom:12}} onClick={()=>setClassicCentre(false)}>◂ Back to J.A.R.V.I.S.</button><AdminCentre data={data} briefing={dailyBriefing} currentUser={currentUser} onNavigate={onNavigate} onOpenSection={goToSection}/></>
            : <JarvisHUD data={data} briefing={dailyBriefing} currentUser={currentUser} onNavigate={onNavigate} onOpenSection={goToSection} onClassic={()=>setClassicCentre(true)}/>)}
        </div>

        <div ref={setSectionRef('overview')} className="dash-section" style={{display: activeSection === 'overview' ? 'block' : 'none'}}>
          <div style={{
            display:"flex",justifyContent:"space-between",alignItems:"flex-end",flexWrap:"wrap",gap:16,
            marginBottom:20,padding:"26px 26px 24px",borderRadius:20,position:"relative",overflow:"hidden",
            background:"radial-gradient(120% 140% at 100% 0%, #1F4E8C 0%, #132B52 40%, #0B1E3D 78%)",
            boxShadow:"0 22px 50px rgba(11,30,61,.28), inset 0 0 0 1px rgba(226,197,126,.22)",
          }}>
            <div style={{position:"absolute",left:0,right:0,top:0,height:3,background:"linear-gradient(90deg,#B8913F,#E2C57E,#B8913F)"}}/>
            <div style={{position:"absolute",right:-80,top:-80,width:260,height:260,borderRadius:"50%",background:"radial-gradient(circle, rgba(226,197,126,.22), transparent 70%)"}}/>
            <div style={{position:"relative"}}>
              <div style={{fontSize:10.5,fontWeight:800,color:"#E2C57E",textTransform:"uppercase",letterSpacing:".18em",marginBottom:8}}>Administrator Dashboard · GNSI</div>
              <h1 style={{fontSize:"clamp(24px,4vw,34px)",fontWeight:700,margin:0,color:"#fff",fontFamily:SERIF,lineHeight:1.15}}>
                Good {now.getHours()<12?"Morning":now.getHours()<17?"Afternoon":"Evening"}
              </h1>
              <p style={{color:"rgba(255,255,255,.72)",fontSize:13,margin:"6px 0 0"}}>
                {now.toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long",year:"numeric"})} · {now.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"})} · Academic Year {CURRENT_YEAR}–{CURRENT_YEAR+1}
              </p>
            </div>
            <button onClick={async()=>{
              try{
                const reg=await navigator.serviceWorker.ready
                const existing=await reg.pushManager.getSubscription()
                if(existing){alert("✅ Already subscribed to notifications!");return}
                const sub=await reg.pushManager.subscribe({
                  userVisibleOnly:true,
                  applicationServerKey:import.meta.env.VITE_VAPID_PUBLIC_KEY
                })
                const {error}=await supabase.from("push_subscriptions").insert({
                  subscription:JSON.stringify(sub),
                  user_agent:navigator.userAgent,
                  created_at:new Date().toISOString()
                })
                if(error)throw new Error(error.message)
                alert("✅ Push notifications enabled! You'll get alerts for payments, students, and tasks.")
              }catch(e){alert("❌ Failed: "+e.message)}
            }} style={{
              padding:"10px 18px",borderRadius:999,position:"relative",
              border:"1px solid #E2C57E",background:"linear-gradient(180deg,#D9B566,#C9A24B)",
              color:"#0B1E3D",fontSize:12.5,fontWeight:800,
              cursor:"pointer",fontFamily:"inherit",boxShadow:"0 10px 24px rgba(201,162,75,.35)",
            }}>🔔 Enable Notifications</button>
          </div>

          {/* Daily Briefing — rule-based summary (getDailyBriefing →
              getModuleInsights), sorted worst-first so anything critical
              is never buried under routine info lines. */}
          <div style={{
            background:T.bgCard,
            border:`1px solid ${T.border}`,
            borderLeft:`4px solid ${T.goldLt}`,
            borderRadius:16, padding:"20px 24px", marginBottom:20, boxShadow:SHADOW,
          }}>
            <div style={{display:"flex",alignItems:"center",gap:9,marginBottom:14}}>
              <span style={{fontSize:16,fontWeight:700,color:T.ink,fontFamily:SERIF}}>☀️ Daily Briefing</span>
              <span style={{fontSize:10.5,color:T.inkSub}}>· {dailyBriefing.length} item{dailyBriefing.length!==1?"s":""} requiring review</span>
            </div>
            {dailyBriefing.length===0 ? (
              <div style={{fontSize:12.5,color:T.inkSub,display:"flex",alignItems:"center",gap:8}}>
                <span style={{color:T.emerald,fontWeight:700}}>✓</span> No items require attention today.
              </div>
            ) : (
              <div style={{display:"flex",flexDirection:"column",gap:9}}>
                {dailyBriefing.map((ins, i) => {
                  const s = INSIGHT_STYLE[ins.level] || INSIGHT_STYLE.info
                  return (
                    <div key={i} style={{display:"flex",gap:10,alignItems:"flex-start",fontSize:13,lineHeight:1.5}}>
                      <span style={{
                        color:s.color,fontSize:9,fontWeight:700,flexShrink:0,marginTop:3,
                        padding:"2px 6px",borderRadius:3,background:`${s.color}12`,
                        textTransform:"uppercase",letterSpacing:".05em",whiteSpace:"nowrap",
                      }}>{s.label}</span>
                      <span style={{color:T.inkMid}}>{ins.text}</span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <div className="fee-banner">
            <div style={{display:"flex",alignItems:"center",gap:12}}>
              <span style={{fontSize:24}}>💰</span>
              <div>
                <div style={{fontSize:10,color:T.gold,fontWeight:700,textTransform:"uppercase",letterSpacing:".1em"}}>Live Fee Collection · AY {CURRENT_YEAR}–{CURRENT_YEAR+1}</div>
                <div style={{fontSize:26,fontWeight:900,color:T.ink,letterSpacing:"-.02em",marginTop:1}}>{fmt(liveTotal)}</div>
                {data.__accountsDiag && (
                  <div style={{fontSize:9,color:data.__accountsDiag.complete?T.inkSub:T.rose,marginTop:2,fontWeight:600}}>
                    {data.__accountsDiag.complete
                      ? `✓ ${data.__accountsDiag.rowCount.toLocaleString("en-IN")} ledger rows · ${data.__accountsDiag.pages} page${data.__accountsDiag.pages>1?"s":""}`
                      : `⚠ Incomplete fetch — ${data.__accountsDiag.rowCount.toLocaleString("en-IN")} rows loaded, totals may be understated`}
                  </div>
                )}
              </div>
            </div>
            <div style={{flex:1,minWidth:200,maxWidth:300}}>
              {data.feePending>0 ? (
                <>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:4,fontSize:11,color:T.inkSub}}>
                    <span>Progress</span>
                    <span style={{color:T.gold,fontWeight:700}}>{feeProgress}% · {fmt(data.feePending)} pending</span>
                  </div>
                  <ProgressBar value={liveTotal} max={liveTotal+data.feePending} color={T.gold} height={9}/>
                </>
              ) : (
                // FIX: feePending is hardcoded to 0 (fee_invoices pending-calc isn't wired
                // up yet — see feePending definition). A 0-max progress bar always rendered
                // as a misleading "100% collected" bar. Show an honest note instead.
                <div style={{fontSize:11,color:T.inkSub}}>{dues?"No fees pending":"Working out pending dues…"}</div>
              )}
              {dues?.asOf&&<div style={{fontSize:10.5,color:T.inkSub,marginTop:6}}>Pending dues as of {new Date(dues.asOf).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}{dues.stale?' (older figure)':''} · <button type="button" data-ti-skip onClick={recalcDues} disabled={duesBusy} style={{background:'none',border:'none',padding:0,color:T.gold,fontWeight:700,fontSize:10.5,cursor:duesBusy?'default':'pointer',textDecoration:'underline'}}>{duesBusy?'Working…':'Recalculate'}</button></div>}
            </div>
            <div className="fee-banner-meta">
              {[{label:"Admission",val:data.admFeeTotal,color:T.violet},{label:"Flat Fee",val:data.flatFeeTotal,color:T.sky},{label:"Course",val:data.courseFeeTotal,color:T.emerald}].map(x=>(
                <div key={x.label}>
                  <div style={{fontSize:10,color:x.color,fontWeight:700,textTransform:"uppercase"}}>{x.label}</div>
                  <div style={{fontSize:13,fontWeight:800,color:T.ink,marginTop:1}}>{fmt(x.val)}</div>
                </div>
              ))}
            </div>
          </div>

          {/* FIX #1: Students KPI — show DB total; sub shows enrolled count separately */}
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('overview', "Students")} icon="🎓" label="Students" value={data.totalStudents} color={T.sky} sub={`${data.activeStudentCount} active · ${data.totalStudents - data.activeStudentCount} inactive/dropout`}/>
            <KPI onClick={kpiClick('overview', "Batches")} icon="🗂️" label="Batches" value={data.activeBatches} color={T.indigo} sub={`${data.totalBatches} total`}/>
            <KPI onClick={kpiClick('overview', "Exam Entries")} icon="📝" label="Exam Entries" value={data.totalTestEntries} color={T.violet} sub={`Avg ${data.avgTestScore}%`}/>
            <KPI onClick={kpiClick('overview', "Applications")} icon="🔍" label="Applications" value={data.totalEnquiries} color={T.amber} sub={`${data.convertedEnq} enrolled · ${data.conversionRate}%`}/>
            <KPI onClick={kpiClick('overview', "Present Today")} icon="✅" label="Present Today" value={data.presentToday} color={T.emerald} progress={data.presentToday} progressMax={data.totalToday}/>
            <KPI onClick={kpiClick('overview', "Selections")} icon="🏅" label="Selections" value={data.totalSelections} color={T.gold} sub={`JNV: ${data.jnvSelections} · Sainik: ${data.sainikSelections}`}/>
            <KPI onClick={kpiClick('overview', "Fee Pending")} icon="💸" label="Fee Pending" value={data.feePending} color={T.rose} isMoney/>
            <KPI onClick={kpiClick('overview', "Net P&L")} icon="📉" label="Net P&L" value={data.netPL} color={data.netPL>=0?T.emerald:T.rose} isMoney sub={`Exp: ${fmt(data.totalExpenses)}`}/>
          </div>

          <div className="grid-split" style={{marginBottom:14}}>
            <Panel title="Monthly Fee Collection vs Target">
              <ResponsiveContainer width="100%" height={190}>
                <ComposedChart data={data.monthlyFees}>
                  <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                  <YAxis hide/><Tooltip content={<Tip/>} cursor={{fill:"rgba(0,0,0,.03)"}}/>
                  <Bar dataKey="collected" name="Collected" radius={[5,5,0,0]} barSize={22}>
                    {data.monthlyFees.map((m,i)=><Cell key={i} fill={m.collected>0?T.gold:`${T.slate}22`}/>)}
                  </Bar>
                  <Line dataKey="target" name="Target" stroke={T.rose} strokeWidth={2} strokeDasharray="4 3" dot={false}/>
                </ComposedChart>
              </ResponsiveContainer>
            </Panel>
            <Panel title="Admission Pipeline" sub="Lead to enrolment">
              <div style={{display:"flex",flexDirection:"column",gap:9}}>
                {data.enquiryFunnel.map((s,i,arr)=>{const prev=arr[i-1];return(
                  <div key={s.stage}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                      <span style={{fontSize:11,color:T.inkSub}}>{s.stage}</span>
                      <div><span style={{fontSize:13,fontWeight:800,color:s.color}}>{s.count}</span>{prev&&<span style={{fontSize:10,color:T.inkSub}}> ({pct(s.count,prev.count)}%)</span>}</div>
                    </div>
                    <ProgressBar value={s.count} max={data.enquiryFunnel[0].count||1} color={s.color} height={8}/>
                  </div>
                )})}
              </div>
            </Panel>
          </div>

          <div className="grid-cols3" style={{marginBottom:14}}>
            <Panel title="Recent Fee Activity">
              {data.recentFeeActivity.length===0?<EmptyState msg="No payments yet"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {data.recentFeeActivity.map((a,i)=>(
                    <div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"7px 9px",borderRadius:9,background:T.bgInset,border:`1px solid ${T.border}`}}>
                      <div style={{width:26,height:26,borderRadius:7,flexShrink:0,background:`${T.gold}18`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:800,color:T.gold}}>{(a.description||a.fee_type||"?")[0].toUpperCase()}</div>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:12,fontWeight:700,color:T.ink,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.description||a.fee_type||"—"}</div>
                        <div style={{fontSize:10,color:T.inkSub}}>{a.pay_date||"—"} · {a.pay_mode||"—"}</div>
                      </div>
                      <div style={{fontSize:12,fontWeight:800,color:T.emerald,flexShrink:0}}>{fmt(a.amount_paid)}</div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="⚠️ Defaulters" accent={T.rose}>
              {data.defaulters.length===0?<div style={{color:dues?T.emerald:T.inkSub,fontSize:13,fontWeight:600}}>{dues?"✅ No outstanding fees!":"Working out dues…"}</div>:(
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {data.defaulters.map((d,i)=>(
                    <div key={i} style={{padding:"8px 10px",borderRadius:9,background:`${T.rose}08`,border:`1px solid ${T.rose}20`}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:1}}>
                        <div style={{fontSize:12,fontWeight:700,color:T.ink}}>{d.name}</div>
                        <div style={{fontSize:12,fontWeight:800,color:T.rose}}>{fmt(d.due)}</div>
                      </div>
                      <div style={{fontSize:10,color:T.inkSub}}>{d.gcc} · {d.course}</div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="🔔 Notifications">
              {data.notifications.length===0?<EmptyState msg="All clear!"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {data.notifications.map((n,i)=>{const c={warning:T.amber,error:T.rose,success:T.emerald,info:T.sky}[n.type];const ic={warning:"⚠️",error:"🔴",success:"✅",info:"ℹ️"}[n.type];return(
                    <div key={i} style={{display:"flex",gap:8,padding:"8px 10px",borderRadius:9,background:`${c}08`,border:`1px solid ${c}20`}}>
                      <span style={{fontSize:13}}>{ic}</span>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:11,color:T.ink,lineHeight:1.4}}>{n.msg}</div>
                        <div style={{fontSize:10,color:T.inkSub,marginTop:1}}>{n.time}</div>
                      </div>
                    </div>
                  )})}
                </div>
              )}
            </Panel>
          </div>

          {/* FIX #2: admissionFunnel now uses exact-status counts — conversions will be meaningful */}
          <Panel title="Admission Pipeline" sub="Live conversion rates">
            <div className="funnel-row">
              {data.admissionFunnel.map((s,i,arr)=>{const prev=arr[i-1];const conv=prev&&prev.count>0?pct(s.count,prev.count):null;return(
                <div key={s.stage} style={{flex:1,minWidth:100,position:"relative"}}>
                  <div style={{background:`${s.color}10`,border:`1px solid ${s.color}25`,borderRadius:12,padding:"12px 8px",textAlign:"center"}}>
                    <div style={{fontSize:20,fontWeight:900,color:s.color}}><Counter value={s.count}/></div>
                    <div style={{fontSize:10,color:T.inkSub,marginTop:3,fontWeight:600}}>{s.stage}</div>
                    {conv!==null&&<div style={{fontSize:10,fontWeight:700,marginTop:3,color:conv>=80?T.emerald:conv>=60?T.amber:T.rose}}>{conv}% conv.</div>}
                  </div>
                  {i<3&&<div style={{position:"absolute",right:-6,top:"50%",transform:"translateY(-50%)",color:T.inkSub,fontSize:16,zIndex:2}}>›</div>}
                </div>
              )})}
            </div>
          </Panel>
        </div>

        {/* ═══ FINANCE ═══════════════════════════════════════ */}
        {/* ═══ ADMIN INTELLIGENCE ═════════════════════════════ */}
        <div ref={setSectionRef('intel')} className="dash-section" style={{display: activeSection === 'intel' ? 'block' : 'none'}}>
          {activeSection === 'intel' && <AdminIntelligence onOpenStudent={() => onNavigate?.('students')}/>}
        </div>

        <div ref={setSectionRef('finance')} className="dash-section" style={{display: activeSection === 'finance' ? 'block' : 'none'}}>
          <SectionHeader sectionId="finance" collapsed={collapsedSections['finance']} onToggle={toggleSection} icon="💰" title="Finance & Fee Analytics"/>
          <InsightPanel insights={insightsBySection['finance']}/>
        {!collapsedSections['finance'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('finance', "Total Collected")} icon="💰" label="Total Collected" value={liveTotal} isMoney color={T.gold}/>
            <KPI onClick={kpiClick('finance', "Fee Pending")} icon="📌" label="Fee Pending" value={data.feePending} isMoney color={data.feePending>0?T.rose:T.slateL} sub={data.duesMeta?`${data.duesMeta.count} of ${data.duesMeta.of} students owe${data.duesMeta.partial?" · lower bound (some data failed)":""}`:"Working out…"}/>
            <KPI onClick={kpiClick('finance', "Admission Fee")} icon="🎓" label="Admission Fee" value={data.admFeeTotal} isMoney color={T.violet}/>
            <KPI onClick={kpiClick('finance', "Flat Fee")} icon="📄" label="Flat Fee" value={data.flatFeeTotal} isMoney color={T.sky}/>
            <KPI onClick={kpiClick('finance', "Course Fee")} icon="📚" label="Course Fee" value={data.courseFeeTotal} isMoney color={T.emerald}/>
            <KPI onClick={kpiClick('finance', "Waivers Given")} icon="🎁" label="Waivers Given" value={data.totalWaivers} isMoney color={T.amber}/>
          </div>
          <div className="grid-split" style={{marginBottom:14}}>
            <Panel title="Monthly Collection vs Target">
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={data.monthlyFees}>
                  <defs><linearGradient id="feeGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={T.gold} stopOpacity={0.2}/><stop offset="95%" stopColor={T.gold} stopOpacity={0}/></linearGradient></defs>
                  <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                  <YAxis hide/><Tooltip content={<Tip/>}/>
                  <Area dataKey="collected" name="Collected" stroke={T.gold} strokeWidth={2.5} fill="url(#feeGrad)"/>
                  <Line dataKey="target" name="Target" stroke={T.rose} strokeWidth={2} strokeDasharray="4 3" dot={false}/>
                </AreaChart>
              </ResponsiveContainer>
            </Panel>
            <Panel title="Fee Aging Buckets">
              {data.feeAging.every(f=>f.amount===0)?<EmptyState msg={dues?"No outstanding fees":"Working out dues…"}/>:data.feeAging.map(f=>(
                <div key={f.bucket} style={{marginBottom:13}}>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}><span style={{fontSize:12,color:T.inkSub}}>{f.bucket}</span><span style={{fontSize:13,fontWeight:800,color:f.color}}>{fmt(f.amount)}</span></div>
                  <ProgressBar value={f.amount} max={data.feePending||1} color={f.color} height={7}/>
                </div>
              ))}
            </Panel>
          </div>
          <Panel title="Fee Defaulters">
            {data.defaulters.length===0?<div style={{color:dues?T.emerald:T.inkSub,fontWeight:600,fontSize:13}}>{dues?"✅ No outstanding fees!":"Working out dues…"}</div>:(
              <TableWrap>
                <table style={{width:"100%",borderCollapse:"separate",borderSpacing:"0 5px",minWidth:480}}>
                  <thead><tr>{["Student","GCC","Course","Due","Status"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>{data.defaulters.map((d,i)=>(
                    <tr key={i}>
                      <td style={tdFirst}>{d.name}</td>
                      <td style={td()}>{d.gcc}</td>
                      <td style={td()}>{d.course}</td>
                      <td style={td({color:T.rose,fontWeight:800})}>{fmt(d.due)}</td>
                      <td style={tdLast}><Badge label={d.status} color={statusColor(d.status)}/></td>
                    </tr>
                  ))}</tbody>
                </table>
              </TableWrap>
            )}
          </Panel>
        </>
        )}
        </div>

        {/* ═══ STUDENTS ══════════════════════════════════════ */}
        <div ref={setSectionRef('students')} className="dash-section" style={{display: activeSection === 'students' ? 'block' : 'none'}}>
          <SectionHeader sectionId="students" collapsed={collapsedSections['students']} onToggle={toggleSection} icon="🎓" title="Student Analytics"/>
          <InsightPanel insights={insightsBySection['students']}/>
        {!collapsedSections['students'] && (
        <>
          {/* FIX #1: main value = DB total; sub = enrolled count */}
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('students', "Total")} icon="👥" label="Total" value={data.totalStudents} color={T.sky} sub={`${data.activeStudentCount} active · ${data.totalStudents - data.activeStudentCount} inactive/dropout`}/>
            <KPI onClick={kpiClick('students', "Male")} icon="👦" label="Male" value={data.maleStudents} color={T.sky} progress={data.maleStudents} progressMax={data.totalStudents}/>
            <KPI onClick={kpiClick('students', "Female")} icon="👧" label="Female" value={data.femaleStudents} color={T.pink} progress={data.femaleStudents} progressMax={data.totalStudents}/>
            <KPI onClick={kpiClick('students', "Boarders")} icon="🏠" label="Boarders" value={data.boarders} color={T.violet}/>
            <KPI onClick={kpiClick('students', "Day Boarders")} icon="🚌" label="Day Boarders" value={data.dayBoarders} color={T.amber}/>
            <KPI onClick={kpiClick('students', "Day Scholars")} icon="🏡" label="Day Scholars" value={data.dayScholars} color={T.emerald}/>
          </div>
          <div className="grid-cols3" style={{marginBottom:14}}>
            <Panel title="Gender Split">
              <div style={{display:"flex",alignItems:"center",gap:14}}>
                <Gauge value={data.totalStudents>0?pct(data.maleStudents,data.totalStudents):0} color={T.sky} size={84}/>
                <div style={{flex:1}}>
                  {[{l:"Male",v:data.maleStudents,c:T.sky},{l:"Female",v:data.femaleStudents,c:T.pink}].map(x=>(
                    <div key={x.l} style={{marginBottom:9}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{x.l}</span><span style={{fontSize:12,fontWeight:800,color:x.c}}>{x.v}</span></div>
                      <ProgressBar value={x.v} max={data.totalStudents||1} color={x.c}/>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
            <Panel title="Course Distribution">
              {data.courseBreakdown.length===0?<EmptyState msg="No course data"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {data.courseBreakdown.map(s=>(
                    <div key={s.name}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:11,color:T.inkSub}}>{s.name}</span><span style={{fontSize:11,fontWeight:700,color:s.color}}>{s.students}</span></div>
                      <ProgressBar value={s.students} max={data.courseBreakdown[0]?.students||1} color={s.color} height={4}/>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="Hostel Type">
              <ResponsiveContainer width="100%" height={160}>
                <PieChart>
                  <Pie data={[{name:"Boarder",value:data.boarders,color:T.violet},{name:"Day Boarder",value:data.dayBoarders,color:T.amber},{name:"Day Scholar",value:data.dayScholars,color:T.emerald}].filter(x=>x.value>0)} dataKey="value" cx="50%" cy="50%" innerRadius={38} outerRadius={60} paddingAngle={4}>
                    {[T.violet,T.amber,T.emerald].map((c,i)=><Cell key={i} fill={c}/>)}
                  </Pie>
                  <Tooltip content={<Tip/>}/><Legend formatter={v=><span style={{color:T.inkSub,fontSize:11}}>{v}</span>}/>
                </PieChart>
              </ResponsiveContainer>
            </Panel>
          </div>
          <Panel title="Recent Admissions">
            {data.recentAdmissions.length===0?<EmptyState msg="No admissions"/>:(
              <TableWrap>
                <table style={{width:"100%",borderCollapse:"separate",borderSpacing:"0 5px",minWidth:400}}>
                  <thead><tr>{["Name","Batch","Status","Date"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>{data.recentAdmissions.map((a,i)=>(
                    <tr key={i}>
                      <td style={tdFirst}>{a.applicant_name||"—"}</td>
                      <td style={td()}>{a.batch||"—"}</td>
                      <td style={td()}><Badge label={a.status||"—"} color={statusColor(a.status)}/></td>
                      <td style={{...tdLast,fontSize:12,color:T.inkSub}}>{a.created_at?.slice(0,10)||"—"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </TableWrap>
            )}
          </Panel>
        </>
        )}
        </div>

        {/* ═══ DROPOUT TRACKING ══════════════════════════════ */}
        <div ref={setSectionRef('dropout')} className="dash-section" style={{display: activeSection === 'dropout' ? 'block' : 'none'}}>
          <SectionHeader sectionId="dropout" collapsed={collapsedSections['dropout']} onToggle={toggleSection} icon="📉" title="Dropout Tracking"/>
          <InsightPanel insights={insightsBySection['dropout']}/>
        {!collapsedSections['dropout'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('dropout', "Total Dropouts")} icon="📉" label="Total Dropouts" value={data.dropoutData.totalDropouts} color={T.rose} sub={`of ${data.dropoutData.totalEver} ever enrolled`}/>
            <KPI onClick={kpiClick('dropout', "Dropout Rate")} icon="📊" label="Dropout Rate" value={data.dropoutData.dropoutRate} color={data.dropoutData.dropoutRate>10?T.rose:data.dropoutData.dropoutRate>5?T.amber:T.emerald} sub={`${data.dropoutData.dropoutRate}%`}/>
            <KPI onClick={kpiClick('dropout', "Retention Rate")} icon="✅" label="Retention Rate" value={data.dropoutData.totalEver>0?Math.round((1-data.dropoutData.totalDropouts/data.dropoutData.totalEver)*1000)/10:0} color={T.emerald} sub={`${data.dropoutData.totalEver>0?Math.round((1-data.dropoutData.totalDropouts/data.dropoutData.totalEver)*1000)/10:0}%`}/>
            <KPI onClick={kpiClick('dropout', "Undated Records")} icon="❓" label="Undated Records" value={data.dropoutData.undatedCount} color={T.slateL} sub="No left_date on file"/>
          </div>

          {data.dropoutData.totalDropouts===0 ? (
            <Panel><EmptyState msg="No dropout records — every student on file is currently active or another non-dropout status."/></Panel>
          ) : (
            <>
              <div className="grid-split" style={{marginBottom:14}}>
                <Panel title="Dropout Trend by Month">
                  {data.dropoutData.trend.length===0 ? <EmptyState msg="No dated dropouts to trend (left_date not recorded on these rows)."/> : (
                    <ResponsiveContainer width="100%" height={200}>
                      <AreaChart data={data.dropoutData.trend}>
                        <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                        <YAxis hide/><Tooltip content={<Tip/>}/>
                        <Area dataKey="count" name="Dropouts" stroke={T.rose} fill={`${T.rose}22`} strokeWidth={2.5}/>
                      </AreaChart>
                    </ResponsiveContainer>
                  )}
                </Panel>
                <Panel title="By Course">
                  {data.dropoutData.byCourse.length===0?<EmptyState msg="No course data"/>:(
                    <div style={{display:"flex",flexDirection:"column",gap:8}}>
                      {data.dropoutData.byCourse.map(c=>(
                        <div key={c.name}>
                          <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{c.name}</span><span style={{fontSize:12,fontWeight:700,color:c.color}}>{c.count}</span></div>
                          <ProgressBar value={c.count} max={data.dropoutData.byCourse[0]?.count||1} color={c.color} height={5}/>
                        </div>
                      ))}
                    </div>
                  )}
                </Panel>
              </div>

              <div className="grid-cols2" style={{marginBottom:14}}>
                <Panel title="By Batch">
                  {data.dropoutData.byBatch.length===0?<EmptyState msg="No batch data"/>:(
                    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(160px,1fr))",gap:8}}>
                      {data.dropoutData.byBatch.map(b=>(
                        <div key={b.name} style={{padding:"10px 12px",borderRadius:10,background:T.bgInset,border:`1px solid ${T.border}`}}>
                          <div style={{fontSize:11,color:T.inkSub}}>{b.name}</div>
                          <div style={{fontSize:18,fontWeight:900,color:T.rose,marginTop:2}}>{b.count}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </Panel>
                <Panel title="By House (Boarders)">
                  {data.dropoutData.byHouse.length===0?<EmptyState msg="No boarder dropouts, or house not recorded."/>:(
                    <div style={{display:"flex",flexDirection:"column",gap:8}}>
                      {data.dropoutData.byHouse.map(h=>(
                        <div key={h.name}>
                          <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{h.name}</span><span style={{fontSize:12,fontWeight:700,color:h.color}}>{h.count}</span></div>
                          <ProgressBar value={h.count} max={data.dropoutData.byHouse[0]?.count||1} color={h.color} height={5}/>
                        </div>
                      ))}
                    </div>
                  )}
                </Panel>
              </div>

              <Panel title="Dropout List" accent={T.rose}>
                <TableWrap>
                  <table style={{width:"100%",borderCollapse:"separate",borderSpacing:"0 5px",minWidth:500}}>
                    <thead><tr>{["Name","GCC","Course","Batch","House","Left Date"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
                    <tbody>{data.dropoutData.recentDropouts.slice(0,100).map((s,i)=>(
                      <tr key={s.id||i}>
                        <td style={tdFirst}>{s.name||"—"}</td>
                        <td style={td()}>{s.gcc_no?`GCC-${s.gcc_no}`:"—"}</td>
                        <td style={td()}>{s.course||"—"}</td>
                        <td style={td()}>{s.batch||"—"}</td>
                        <td style={td()}>{s.house||"—"}</td>
                        <td style={{...tdLast,fontSize:12,color:T.inkSub}}>{s.left_date?.slice(0,10)||"Not recorded"}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </TableWrap>
                {data.dropoutData.recentDropouts.length>100 && (
                  <div style={{fontSize:11,color:T.inkSub,marginTop:8,textAlign:"center"}}>+{data.dropoutData.recentDropouts.length-100} more — open Students to see the full list.</div>
                )}
              </Panel>
            </>
          )}
        </>
        )}
        </div>

        {/* ═══ ADMISSIONS ════════════════════════════════════ */}
        <div ref={setSectionRef('admissions')} className="dash-section" style={{display: activeSection === 'admissions' ? 'block' : 'none'}}>
          <SectionHeader sectionId="admissions" collapsed={collapsedSections['admissions']} onToggle={toggleSection} icon="📋" title="Admissions Deep Dive"/>
          <InsightPanel insights={insightsBySection['admissions']}/>
        {!collapsedSections['admissions'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('admissions', "Applied")} icon="📩" label="Applied" value={data.admApplied} color={T.sky}/>
            <KPI onClick={kpiClick('admissions', "Under Review")} icon="🔍" label="Under Review" value={data.admUnderReview} color={T.violet}/>
            <KPI onClick={kpiClick('admissions', "Admitted")} icon="✅" label="Admitted" value={data.admAdmitted} color={T.amber}/>
            <KPI onClick={kpiClick('admissions', "Enrolled")} icon="🎓" label="Enrolled" value={data.admEnrolled} color={T.emerald}/>
            <KPI onClick={kpiClick('admissions', "Rejected")} icon="❌" label="Rejected" value={data.admRejected} color={T.rose}/>
            <KPI onClick={kpiClick('admissions', "Waitlisted")} icon="⏳" label="Waitlisted" value={data.admWaitlisted} color={T.slateL}/>
          </div>
          <div className="grid-cols2" style={{marginBottom:14}}>
            {/* FIX #2: funnel now shows per-stage counts with accurate conversion rates */}
            <Panel title="Admission Funnel">
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                {data.admissionFunnel.map((s,i,arr)=>{const prev=arr[i-1];return(
                  <div key={s.stage}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                      <span style={{fontSize:12,color:T.inkSub}}>{s.stage}</span>
                      <div><span style={{fontSize:14,fontWeight:800,color:s.color}}>{s.count}</span>{prev&&prev.count>0&&<span style={{fontSize:11,color:T.inkSub}}> ({pct(s.count,prev.count)}%)</span>}</div>
                    </div>
                    <ProgressBar value={s.count} max={data.admissionFunnel[0].count||1} color={s.color} height={11}/>
                  </div>
                )})}
              </div>
            </Panel>
            <Panel title="Referral Source">
              {data.applicationSource.length===0?<EmptyState msg="No referral_source data"/>:(
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={data.applicationSource} dataKey="value" cx="50%" cy="50%" innerRadius={48} outerRadius={72} paddingAngle={4}>
                      {data.applicationSource.map((p,i)=><Cell key={i} fill={p.color}/>)}
                    </Pie>
                    <Tooltip content={<Tip/>}/><Legend formatter={v=><span style={{color:T.inkSub,fontSize:11}}>{v}</span>}/>
                  </PieChart>
                </ResponsiveContainer>
              )}
            </Panel>
          </div>
          <div className="grid-cols2">
            <Panel title="Course Breakdown">
              {data.courseBreakdown.length===0?<EmptyState msg="No data"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:9}}>
                  {data.courseBreakdown.map(c=>(
                    <div key={c.name}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{c.name}</span><span style={{fontSize:12,fontWeight:700,color:c.color}}>{c.students}</span></div>
                      <ProgressBar value={c.students} max={data.totalAdmissions||1} color={c.color}/>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="YoY Batch Growth">
              {data.yoyAdmissions.length===0?<EmptyState msg="No batch data"/>:(
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={data.yoyAdmissions}>
                    <XAxis dataKey="year" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                    <YAxis hide/><Tooltip content={<Tip/>}/>
                    <Bar dataKey="count" name="Admissions" radius={[6,6,0,0]} barSize={32}>
                      {data.yoyAdmissions.map((y,i)=><Cell key={i} fill={i===data.yoyAdmissions.length-1?T.gold:`${T.gold}55`}/>)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Panel>
          </div>
        </>
        )}
        </div>

        {/* ═══ STAFF ════════════════════════════════════════ */}
        <div ref={setSectionRef('staff')} className="dash-section" style={{display: activeSection === 'staff' ? 'block' : 'none'}}>
          <SectionHeader sectionId="staff" collapsed={collapsedSections['staff']} onToggle={toggleSection} icon="👨‍💼" title="Staff & HR"/>
          <InsightPanel insights={insightsBySection['staff']}/>
        {!collapsedSections['staff'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('staff', "Total Staff")} icon="👥" label="Total Staff" value={data.totalStaff} color={T.sky} sub={`${data.activeStaffCnt} active`}/>
            <KPI onClick={kpiClick('staff', "Active")} icon="✅" label="Active" value={data.activeStaffCnt} color={T.emerald}/>
            <KPI onClick={kpiClick('staff', "Salary Bill")} icon="💵" label="Salary Bill" value={data.totalSalaryBill} color={T.gold} isMoney/>
            <KPI onClick={kpiClick('staff', "Tasks Pending")} icon="📋" label="Tasks Pending" value={data.taskPending} color={T.amber}/>
            <KPI onClick={kpiClick('staff', "Tasks Done")} icon="✔️" label="Tasks Done" value={data.taskDone} color={T.emerald}/>
            <KPI onClick={kpiClick('staff', "Overdue")} icon="⚠️" label="Overdue" value={data.taskOverdue} color={T.rose}/>
          </div>
          <div className="grid-cols2" style={{marginBottom:14}}>
            <Panel title="Management Checklist" sub="From management_checklist table">
              {data.allTasks?.length===0?<EmptyState msg="No checklist data"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {data.allTasks?.map((t,i)=>(
                    <div key={i} style={{padding:"8px 11px",borderRadius:10,background:t.status==="Done"?`${T.emerald}08`:`${T.amber}08`,border:`1px solid ${t.status==="Done"?T.emerald:T.amber}20`}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:1}}>
                        <span style={{fontSize:12,fontWeight:700,color:T.ink}}>{t.task||"—"}</span>
                        <Badge label={t.status||"Pending"} color={statusColor(t.status||"Pending")}/>
                      </div>
                      <div style={{fontSize:10,color:T.inkSub}}>{t.section} · {t.assigned_to} · {t.priority}</div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="Task Status">
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:14}}>
                <Gauge value={data.taskPending+data.taskDone>0?pct(data.taskDone,data.taskPending+data.taskDone):0} color={T.emerald} size={84}/>
                <div style={{width:"100%"}}>
                  {[{l:"Done",v:data.taskDone,c:T.emerald},{l:"Pending",v:data.taskPending,c:T.amber},{l:"Overdue",v:data.taskOverdue,c:T.rose}].map(x=>(
                    <div key={x.l} style={{marginBottom:8}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{x.l}</span><span style={{fontSize:12,fontWeight:700,color:x.c}}>{x.v}</span></div>
                      <ProgressBar value={x.v} max={(data.taskPending+data.taskDone+data.taskOverdue)||1} color={x.c} height={5}/>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
          </div>
          <Panel accent={T.slate}><EmptyState msg="Add staff records to gnsi_staff_biodata to see salary trends, performance leaderboard, and recruitment pipeline"/></Panel>
        </>
        )}
        </div>

        {/* ═══ ATTENDANCE ════════════════════════════════════ */}
        <div ref={setSectionRef('attendance')} className="dash-section" style={{display: activeSection === 'attendance' ? 'block' : 'none'}}>
          <SectionHeader sectionId="attendance" collapsed={collapsedSections['attendance']} onToggle={toggleSection} icon="✅" title="Attendance Analytics"/>
          <InsightPanel insights={insightsBySection['attendance']}/>
        {!collapsedSections['attendance'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('attendance', "Present")} icon="✅" label="Present" value={data.presentToday} color={T.emerald} progress={data.presentToday} progressMax={data.totalToday}/>
            <KPI onClick={kpiClick('attendance', "Absent")} icon="❌" label="Absent" value={data.absentToday} color={T.rose}/>
            <KPI onClick={kpiClick('attendance', "Late")} icon="⏰" label="Late" value={data.lateToday} color={T.amber}/>
            <KPI onClick={kpiClick('attendance', "Rate")} icon="📊" label="Rate" value={attProgress} color={T.sky} sub={`${attProgress}% today`}/>
          </div>
          {data.attendanceWeek.length===0?(
            <Panel><EmptyState msg="No attendance records yet."/></Panel>
          ):(
            <>
              <div className="grid-split" style={{marginBottom:14}}>
                <Panel title="Last 7 Days">
                  <ResponsiveContainer width="100%" height={200}>
                    <BarChart data={data.attendanceWeek}>
                      <XAxis dataKey="day" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/><YAxis hide/><Tooltip content={<Tip/>}/>
                      <Bar dataKey="present" name="Present" fill={T.emerald} radius={[3,3,0,0]} barSize={22} stackId="a"/>
                      <Bar dataKey="late" name="Late" fill={T.amber} barSize={22} stackId="a"/>
                      <Bar dataKey="absent" name="Absent" fill={T.rose} radius={[3,3,0,0]} barSize={22} stackId="a"/>
                    </BarChart>
                  </ResponsiveContainer>
                </Panel>
                <Panel title="Today">
                  <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:14,paddingTop:6}}>
                    <Gauge value={attProgress} max={100} color={T.emerald} size={94}/>
                    <div style={{width:"100%",display:"flex",flexDirection:"column",gap:7}}>
                      {[{label:"Present",val:data.presentToday,color:T.emerald},{label:"Absent",val:data.absentToday,color:T.rose},{label:"Late",val:data.lateToday,color:T.amber}].map(x=>(
                        <div key={x.label}>
                          <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{x.label}</span><span style={{fontSize:12,fontWeight:700,color:x.color}}>{x.val}</span></div>
                          <ProgressBar value={x.val} max={data.totalToday||1} color={x.color} height={5}/>
                        </div>
                      ))}
                    </div>
                  </div>
                </Panel>
              </div>
              <Panel title="Monthly Attendance Rate">
                <ResponsiveContainer width="100%" height={180}>
                  <AreaChart data={data.monthlyAttTrend}>
                    <defs><linearGradient id="attGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={T.emerald} stopOpacity={0.2}/><stop offset="95%" stopColor={T.emerald} stopOpacity={0}/></linearGradient></defs>
                    <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                    <YAxis domain={[0,100]} hide/><Tooltip content={<Tip/>}/>
                    <ReferenceLine y={85} stroke={T.amber} strokeDasharray="4 3" label={{value:"85% target",fill:T.amber,fontSize:10}}/>
                    <Area dataKey="rate" name="Attendance %" stroke={T.emerald} strokeWidth={2.5} fill="url(#attGrad)"/>
                  </AreaChart>
                </ResponsiveContainer>
              </Panel>
            </>
          )}
        </>
        )}
        </div>

        {/* ═══ ACADEMIC ══════════════════════════════════════ */}
        <div ref={setSectionRef('academic')} className="dash-section" style={{display: activeSection === 'academic' ? 'block' : 'none'}}>
          <SectionHeader sectionId="academic" collapsed={collapsedSections['academic']} onToggle={toggleSection} icon="📚" title="Academic Performance"/>
          <InsightPanel insights={insightsBySection['academic']}/>
        {!collapsedSections['academic'] && (
        <>
          {/* FIX — avg score sub now shows % clearly */}
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('academic', "Avg Score")} icon="📊" label="Avg Score" value={data.avgScore} color={T.sky} sub={`Class average: ${data.avgScore}%`}/>
            <KPI onClick={kpiClick('academic', "Pass Rate")} icon="✅" label="Pass Rate" value={data.passRate ?? '—'} color={T.emerald} sub={data.passRate == null ? 'no marks yet' : `${data.passRate}% passed`}/>
            <KPI onClick={kpiClick('academic', "A+ Students")} icon="🏆" label="A+ Students" value={data.aPlusCount} color={T.gold}/>
            <KPI onClick={kpiClick('academic', "At Risk")} icon="📉" label="At Risk" value={data.atRisk} color={T.rose} sub="Below 35%"/>
          </div>
          <div className="grid-cols2">
            <Panel title="Grade Distribution">
              {data.gradeDistribution.every(g=>g.count===0)?<EmptyState msg="No student_scores data"/>:(
                <ResponsiveContainer width="100%" height={190}>
                  <BarChart data={data.gradeDistribution}>
                    <XAxis dataKey="grade" tick={{fill:T.inkSub,fontSize:12}} axisLine={false} tickLine={false}/>
                    <YAxis hide/><Tooltip content={<Tip/>}/>
                    <Bar dataKey="count" name="Students" radius={[5,5,0,0]} barSize={32}>{data.gradeDistribution.map((g,i)=><Cell key={i} fill={g.color}/>)}</Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Panel>
            <Panel title="Subject Performance">
              {data.subjectScores.length===0?<EmptyState msg="No subject data"/>:(
                <ResponsiveContainer width="100%" height={190}>
                  <ComposedChart data={data.subjectScores}>
                    <XAxis dataKey="subject" tick={{fill:T.inkSub,fontSize:10}} axisLine={false} tickLine={false}/>
                    <YAxis hide domain={[0,100]}/><Tooltip content={<Tip/>}/>
                    <Bar dataKey="avg" name="Avg Score" fill={T.sky} radius={[4,4,0,0]} barSize={14}/>
                    <Line dataKey="pass" name="Pass Rate" stroke={T.emerald} strokeWidth={2.5} dot={{fill:T.emerald,r:3}}/>
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </Panel>
          </div>
        </>
        )}
        </div>

        {/* ═══ TESTS ════════════════════════════════════════ */}
        <div ref={setSectionRef('tests')} className="dash-section" style={{display: activeSection === 'tests' ? 'block' : 'none'}}>
          <SectionHeader sectionId="tests" collapsed={collapsedSections['tests']} onToggle={toggleSection} icon="📝" title="Test & Performance Analytics"/>
          <InsightPanel insights={insightsBySection['tests']}/>
        {!collapsedSections['tests'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('tests', "Exam Dates")} icon="📝" label="Exam Dates" value={data.totalTests} color={T.violet}/>
            <KPI onClick={kpiClick('tests', "Total Entries")} icon="👥" label="Total Entries" value={data.totalTestEntries} color={T.sky}/>
            <KPI onClick={kpiClick('tests', "Avg Score")} icon="📊" label="Avg Score" value={data.avgTestScore} color={T.emerald} sub={`${data.avgTestScore}%`}/>
            <KPI onClick={kpiClick('tests', "At Risk")} icon="📉" label="At Risk" value={data.atRiskStudents.length} color={T.rose} sub="Below 40%"/>
          </div>
          <div className="grid-split" style={{marginBottom:14}}>
            <Panel title="Monthly Avg Score Trend">
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={data.testTrend}>
                  <defs><linearGradient id="testGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={T.violet} stopOpacity={0.2}/><stop offset="95%" stopColor={T.violet} stopOpacity={0}/></linearGradient></defs>
                  <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                  <YAxis domain={[0,100]} hide/><Tooltip content={<Tip/>}/>
                  <ReferenceLine y={40} stroke={T.rose} strokeDasharray="4 3" label={{value:"Pass line",fill:T.rose,fontSize:10}}/>
                  <Area dataKey="avg" name="Avg Score" stroke={T.violet} strokeWidth={2.5} fill="url(#testGrad)"/>
                </AreaChart>
              </ResponsiveContainer>
            </Panel>
            <Panel title="By Subject">
              {data.testSubjectScores.length===0?<EmptyState msg="No subject data"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:7}}>
                  {data.testSubjectScores.map(s=>(
                    <div key={s.subject}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:11,color:T.inkSub}}>{s.subject}</span><span style={{fontSize:11,fontWeight:700,color:s.color}}>{s.avg}%</span></div>
                      <ProgressBar value={s.avg} max={100} color={s.color} height={5}/>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
          <div className="grid-cols2">
            <Panel title="🏆 Top Performers">
              <div style={{display:"flex",flexDirection:"column",gap:6}}>
                {data.topPerformers.map((s,i)=>(
                  <div key={s.name+i} style={{padding:"9px 12px",borderRadius:10,background:i===0?`${T.gold}10`:T.bgInset,border:`1px solid ${i===0?T.gold+"30":T.border}`}}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                      <span style={{fontSize:12,fontWeight:800,color:[T.gold,T.inkSub,T.amber,T.sky,T.sky,T.inkSub,T.inkSub,T.inkSub][i]}}>#{i+1} {s.name}</span>
                      <span style={{fontSize:13,fontWeight:900,color:s.avg>=80?T.emerald:s.avg>=60?T.amber:T.rose}}>{s.avg}%</span>
                    </div>
                    <ProgressBar value={s.avg} max={100} color={s.avg>=80?T.emerald:s.avg>=60?T.amber:T.rose} height={4}/>
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="⚠️ At-Risk Students" accent={T.rose}>
              {data.atRiskStudents.length===0?<div style={{color:T.emerald,fontSize:13,fontWeight:600,marginTop:8}}>✅ No at-risk students!</div>:(
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {data.atRiskStudents.slice(0,8).map((s,i)=>(
                    <div key={s.name+i} style={{padding:"8px 11px",borderRadius:10,background:`${T.rose}07`,border:`1px solid ${T.rose}18`}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}>
                        <span style={{fontSize:12,fontWeight:700,color:T.ink}}>{s.name}</span>
                        <span style={{fontSize:12,fontWeight:900,color:T.rose}}>{s.max>0?pct(s.total,s.max):0}%</span>
                      </div>
                      {s.batch&&<Badge label={s.batch} color={T.slate}/>}
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
        </>
        )}
        </div>

        {/* ═══ ENQUIRY ══════════════════════════════════════ */}
        <div ref={setSectionRef('enquiry')} className="dash-section" style={{display: activeSection === 'enquiry' ? 'block' : 'none'}}>
          <SectionHeader sectionId="enquiry" collapsed={collapsedSections['enquiry']} onToggle={toggleSection} icon="🔍" title="Enquiry & Lead Management"/>
          <InsightPanel insights={insightsBySection['enquiry']}/>
        {!collapsedSections['enquiry'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('enquiry', "Total")} icon="📞" label="Total" value={data.totalEnquiries} color={T.sky} sub="From admissions"/>
            <KPI onClick={kpiClick('enquiry', "Open")} icon="🔓" label="Open" value={data.openEnquiries} color={T.amber}/>
            <KPI onClick={kpiClick('enquiry', "Enrolled")} icon="✅" label="Enrolled" value={data.convertedEnq} color={T.emerald}/>
            <KPI onClick={kpiClick('enquiry', "Conv. Rate")} icon="📊" label="Conv. Rate" value={data.conversionRate} color={T.violet} sub={`${data.conversionRate}%`}/>
          </div>
          <div className="grid-split" style={{marginBottom:14}}>
            <Panel title="Monthly Applications vs Enrollments">
              <ResponsiveContainer width="100%" height={200}>
                <ComposedChart data={data.enqTrend}>
                  <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                  <YAxis hide/><Tooltip content={<Tip/>}/>
                  <Bar dataKey="enquiries" name="Applications" fill={T.sky} radius={[4,4,0,0]} barSize={16}/>
                  <Bar dataKey="converted" name="Enrolled" fill={T.emerald} radius={[4,4,0,0]} barSize={16}/>
                </ComposedChart>
              </ResponsiveContainer>
            </Panel>
            <Panel title="Course Interest">
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {data.enqByCourse.slice(0,7).map(c=>(
                  <div key={c.name}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{c.name}</span><span style={{fontSize:12,fontWeight:700,color:c.color}}>{c.count}</span></div>
                    <ProgressBar value={c.count} max={data.enqByCourse[0]?.count||1} color={c.color} height={5}/>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
          <Panel title="Recent Applications">
            <TableWrap>
              <table style={{width:"100%",borderCollapse:"separate",borderSpacing:"0 5px",minWidth:480}}>
                <thead><tr>{["Name","Course","Source","Status","Date"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>{data.recentEnquiries.map((e,i)=>(
                  <tr key={i}>
                    <td style={tdFirst}>{e.name||"—"}</td>
                    <td style={td()}>{e.course_interest||"—"}</td>
                    <td style={td()}>{e.source||"—"}</td>
                    <td style={td()}><Badge label={e.status||"—"} color={statusColor(e.status)}/></td>
                    <td style={{...tdLast,fontSize:12,color:T.inkSub}}>{e.follow_up_date||"—"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </TableWrap>
          </Panel>
        </>
        )}
        </div>

        {/* ═══ HOSTEL ════════════════════════════════════════ */}
        <div ref={setSectionRef('hostel')} className="dash-section" style={{display: activeSection === 'hostel' ? 'block' : 'none'}}>
          <SectionHeader sectionId="hostel" collapsed={collapsedSections['hostel']} onToggle={toggleSection} icon="🛏️" title="Hostel & Boarding"/>
          <InsightPanel insights={insightsBySection['hostel']}/>
        {!collapsedSections['hostel'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('hostel', "Boarders")} icon="🏠" label="Boarders" value={data.boarders} color={T.sky}/>
            <KPI onClick={kpiClick('hostel', "Rooms Total")} icon="🛏️" label="Rooms Total" value={data.hostelTotalRooms} color={T.amber}/>
            <KPI onClick={kpiClick('hostel', "Occupied")} icon="✅" label="Occupied" value={data.hostelOccupied} color={T.emerald} progress={data.hostelOccupied} progressMax={data.hostelTotalRooms}/>
            <KPI onClick={kpiClick('hostel', "Incidents")} icon="📋" label="Incidents" value={data.hostelIncidentChart.reduce((s,m)=>s+m.count,0)} color={T.rose}/>
          </div>
          <div className="grid-cols2">
            <Panel title="Block Occupancy">
              {data.hostelRooms.length===0?<EmptyState msg="No hostel_rooms data"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:11}}>
                  {data.hostelRooms.map(b=>(
                    <div key={b.block}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:13,fontWeight:700,color:T.ink}}>{b.block}</span><span style={{fontSize:13,fontWeight:800,color:b.color}}>{b.occupied}/{b.total}</span></div>
                      <ProgressBar value={b.occupied} max={b.total||1} color={b.color} height={8}/>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="Mess Consumption">
              {data.messChartData.every(m=>m.breakfast===0)?<EmptyState msg="No mess_consumption data"/>:(
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={data.messChartData}>
                    <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:10}} axisLine={false} tickLine={false}/>
                    <YAxis hide/><Tooltip content={<Tip/>}/><Legend formatter={v=><span style={{color:T.inkSub,fontSize:10}}>{v}</span>}/>
                    <Bar dataKey="breakfast" name="Breakfast" fill={T.amber} radius={[3,3,0,0]} barSize={8}/>
                    <Bar dataKey="lunch" name="Lunch" fill={T.emerald} radius={[3,3,0,0]} barSize={8}/>
                    <Bar dataKey="dinner" name="Dinner" fill={T.violet} radius={[3,3,0,0]} barSize={8}/>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Panel>
          </div>
        </>
        )}
        </div>

        {/* ═══ HOUSES ════════════════════════════════════════ */}
        <div ref={setSectionRef('houses')} className="dash-section" style={{display: activeSection === 'houses' ? 'block' : 'none'}}>
          <SectionHeader sectionId="houses" collapsed={collapsedSections['houses']} onToggle={toggleSection} icon="🏆" title="Houses & Co-curricular"/>
          <InsightPanel insights={insightsBySection['houses']}/>
        {!collapsedSections['houses'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            {data.housePoints.map((h,i)=>(
              <div key={h.name} style={{background:`${h.color}08`,border:`1px solid ${h.color}25`,borderRadius:14,padding:"14px 16px"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:7}}><span style={{fontSize:17,fontWeight:900,color:h.color}}>#{i+1}</span><Badge label={h.name} color={h.color}/></div>
                <div style={{fontSize:22,fontWeight:900,color:T.ink,marginBottom:3}}><Counter value={h.points}/></div>
                <div style={{fontSize:10,color:T.inkSub,marginBottom:7}}>Total points</div>
                <ProgressBar value={h.points} max={data.housePoints[0]?.points||1} color={h.color} height={5}/>
              </div>
            ))}
          </div>
          {data.housePoints.every(h=>h.points===0)&&<Panel><EmptyState msg="No house_points data yet."/></Panel>}
        </>
        )}
        </div>

        {/* ═══ OPERATIONS ════════════════════════════════════ */}
        <div ref={setSectionRef('operations')} className="dash-section" style={{display: activeSection === 'operations' ? 'block' : 'none'}}>
          <SectionHeader sectionId="operations" collapsed={collapsedSections['operations']} onToggle={toggleSection} icon="⚙️" title="Operations & Admin"/>
          <InsightPanel insights={insightsBySection['operations']}/>
        {!collapsedSections['operations'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('operations', "Total Tasks")} icon="📋" label="Total Tasks" value={data.taskPending+data.taskDone+data.taskOverdue} color={T.sky}/>
            <KPI onClick={kpiClick('operations', "Completed")} icon="✅" label="Completed" value={data.taskDone} color={T.emerald} progress={data.taskDone} progressMax={data.taskPending+data.taskDone+data.taskOverdue}/>
            <KPI onClick={kpiClick('operations', "Pending")} icon="⏳" label="Pending" value={data.taskPending} color={T.amber}/>
            <KPI onClick={kpiClick('operations', "Overdue")} icon="🚨" label="Overdue" value={data.taskOverdue} color={T.rose}/>
          </div>
          <div className="grid-cols3">
            <Panel title="Task Status">
              <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:14}}>
                <Gauge value={data.taskPending+data.taskDone>0?pct(data.taskDone,data.taskPending+data.taskDone):0} color={T.emerald} size={84}/>
                <div style={{width:"100%"}}>
                  {[{l:"Done",v:data.taskDone,c:T.emerald},{l:"Pending",v:data.taskPending,c:T.amber},{l:"Overdue",v:data.taskOverdue,c:T.rose}].map(x=>(
                    <div key={x.l} style={{marginBottom:7}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{x.l}</span><span style={{fontSize:12,fontWeight:700,color:x.c}}>{x.v}</span></div>
                      <ProgressBar value={x.v} max={(data.taskPending+data.taskDone+data.taskOverdue)||1} color={x.c} height={5}/>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
            <Panel title="SLA by Section">
              {data.slaBreach.length===0?<EmptyState msg="No checklist data"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:9}}>
                  {data.slaBreach.map(s=>(
                    <div key={s.dept}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{s.dept}</span><span style={{fontSize:12,fontWeight:700,color:s.breaches>0?T.rose:T.emerald}}>{s.breaches}/{s.total}</span></div>
                      <ProgressBar value={s.breaches} max={s.total||1} color={s.breaches>0?T.rose:T.emerald} height={6}/>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="⚡ Quick Actions">
              <div style={{display:"flex",flexDirection:"column",gap:6}}>
                {[{l:"➕ Add Student",c:T.sky},{l:"💰 Record Payment",c:T.gold},{l:"📋 New Admission",c:T.violet},{l:"✅ Mark Attendance",c:T.emerald},{l:"📤 Export Reports",c:T.amber},{l:"📧 Send Reminders",c:T.rose}].map(a=>(
                  <button key={a.l} style={{width:"100%",padding:"8px 12px",borderRadius:9,border:`1px solid ${a.c}25`,background:`${a.c}08`,color:a.c,fontSize:12,fontWeight:700,cursor:"pointer",textAlign:"left",fontFamily:"inherit"}}>{a.l}</button>
                ))}
              </div>
            </Panel>
          </div>
        </>
        )}
        </div>

        {/* ═══ BATCHES ════════════════════════════════════════ */}
        <div ref={setSectionRef('batches')} className="dash-section" style={{display: activeSection === 'batches' ? 'block' : 'none'}}>
          <SectionHeader sectionId="batches" collapsed={collapsedSections['batches']} onToggle={toggleSection} icon="🗂️" title="Batches & Timetable"/>
          <InsightPanel insights={insightsBySection['batches']}/>
        {!collapsedSections['batches'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('batches', "Total Batches")} icon="🗂️" label="Total Batches" value={data.totalBatches} color={T.indigo}/>
            <KPI onClick={kpiClick('batches', "Active")} icon="✅" label="Active" value={data.activeBatches} color={T.emerald}/>
            <KPI onClick={kpiClick('batches', "Total Strength")} icon="👥" label="Total Strength" value={data.totalStrength} color={T.sky} sub={data.totalCapacity>0?`Cap: ${data.totalCapacity}`:"Capacity not tracked"}/>
            <KPI onClick={kpiClick('batches', "Fill Rate")} icon="📊" label="Fill Rate" value={data.totalCapacity>0?data.batchFillRate:0} color={T.slateL} sub={data.totalCapacity>0?`${data.batchFillRate}%`:"N/A"}/>
          </div>
          {data.batchesData.length===0?(
            <Panel><EmptyState msg="No data in batches table yet."/></Panel>
          ):(
            <Panel title="All Batches">
              <TableWrap>
                <table style={{width:"100%",borderCollapse:"separate",borderSpacing:"0 5px",minWidth:480}}>
                <thead><tr>{["Batch","Course","Subtype","Class","Hostel"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
<tbody>{data.batchesData.map((b,i)=>(
  <tr key={i}>
    <td style={tdFirst}>{b.batch_name||"—"}</td>
    <td style={td()}>{b.course||"—"}</td>
    <td style={td()}>{b.subtype||"—"}</td>
    <td style={td()}>{b.class_name||"—"}</td>
    <td style={tdLast}>{b.hostel_type||"—"}</td>
  </tr>
))}</tbody>
                </table>
              </TableWrap>
            </Panel>
          )}
        </>
        )}
        </div>

        {/* ═══ DOUBTS ════════════════════════════════════════ */}
        <div ref={setSectionRef('doubts')} className="dash-section" style={{display: activeSection === 'doubts' ? 'block' : 'none'}}>
          <SectionHeader sectionId="doubts" collapsed={collapsedSections['doubts']} onToggle={toggleSection} icon="💬" title="Doubt & Query Management"/>
          <InsightPanel insights={insightsBySection['doubts']}/>
        {!collapsedSections['doubts'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('doubts', "Total Doubts")} icon="💬" label="Total Doubts" value={data.totalDoubts} color={T.sky}/>
            <KPI onClick={kpiClick('doubts', "Resolved")} icon="✅" label="Resolved" value={data.resolvedDoubts} color={T.emerald} progress={data.resolvedDoubts} progressMax={data.totalDoubts}/>
            <KPI onClick={kpiClick('doubts', "Unresolved")} icon="⏳" label="Unresolved" value={data.unresolvedDoubts} color={T.rose}/>
            <KPI onClick={kpiClick('doubts', "Avg Resolution")} icon="⏱️" label="Avg Resolution" value={data.avgResolutionHrs} color={T.amber} sub={`${data.avgResolutionHrs}h avg`}/>
          </div>
          {data.totalDoubts===0?<Panel><EmptyState msg="No data in doubt_sessions table yet."/></Panel>:(
            <>
              <div className="grid-split" style={{marginBottom:14}}>
                <Panel title="Monthly Raised vs Resolved">
                  <ResponsiveContainer width="100%" height={200}>
                    <ComposedChart data={data.doubtTrend}>
                      <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                      <YAxis hide/><Tooltip content={<Tip/>}/>
                      <Bar dataKey="raised" name="Raised" fill={T.sky} radius={[4,4,0,0]} barSize={16}/>
                      <Bar dataKey="resolved" name="Resolved" fill={T.emerald} radius={[4,4,0,0]} barSize={16}/>
                    </ComposedChart>
                  </ResponsiveContainer>
                </Panel>
                <Panel title="By Subject">
                  {data.doubtsBySubject.length===0?<EmptyState msg="No subject data"/>:(
                    <div style={{display:"flex",flexDirection:"column",gap:7}}>
                      {data.doubtsBySubject.slice(0,8).map(s=>(<div key={s.subject}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{s.subject}</span><span style={{fontSize:12,fontWeight:700,color:s.color}}>{s.count}</span></div><ProgressBar value={s.count} max={data.doubtsBySubject[0]?.count||1} color={s.color} height={5}/></div>))}
                    </div>
                  )}
                </Panel>
              </div>
              <div className="grid-cols2">
                <Panel title="By Batch">
                  {data.doubtsByBatch.length===0?<EmptyState msg="No batch data"/>:(
                    <div style={{display:"flex",flexDirection:"column",gap:7}}>
                      {data.doubtsByBatch.slice(0,8).map(b=>(<div key={b.batch}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{b.batch}</span><span style={{fontSize:12,fontWeight:700,color:b.color}}>{b.count}</span></div><ProgressBar value={b.count} max={data.doubtsByBatch[0]?.count||1} color={b.color} height={5}/></div>))}
                    </div>
                  )}
                </Panel>
                <Panel title="Staff Leaderboard" sub="By doubts resolved">
                  {data.doubtStaffLeaderboard.length===0?<EmptyState msg="No staff data"/>:(
                    <div style={{display:"flex",flexDirection:"column",gap:6}}>
                      {data.doubtStaffLeaderboard.map((t,i)=>(
                        <div key={t.name} style={{display:"flex",alignItems:"center",gap:9,padding:"6px 0",borderBottom:`1px solid ${T.border}`}}>
                          <span style={{fontSize:12,fontWeight:900,color:i===0?T.gold:T.inkSub}}>#{i+1}</span>
                          <span style={{flex:1,fontSize:12,fontWeight:700,color:T.ink}}>{t.name}</span>
                          <span style={{fontSize:12,fontWeight:800,color:T.emerald}}>{t.resolved}/{t.total}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Panel>
              </div>
            </>
          )}
        </>
        )}
        </div>

        {/* ═══ PARENT COMMUNICATION ═══════════════════════════ */}
        <div ref={setSectionRef('parents')} className="dash-section" style={{display: activeSection === 'parents' ? 'block' : 'none'}}>
          <SectionHeader sectionId="parents" collapsed={collapsedSections['parents']} onToggle={toggleSection} icon="👨‍👩‍👧" title="Parent Communication"/>
          <InsightPanel insights={insightsBySection['parents']}/>
        {!collapsedSections['parents'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('parents', "Total Sent")} icon="📨" label="Total Sent" value={data.totalSMSSent} color={T.sky}/>
            <KPI onClick={kpiClick('parents', "Delivered")} icon="✅" label="Delivered" value={data.smsSent} color={T.emerald}/>
            <KPI onClick={kpiClick('parents', "Failed")} icon="⚠️" label="Failed" value={data.smsFailed} color={T.rose}/>
            <KPI onClick={kpiClick('parents', "Delivery Rate")} icon="📊" label="Delivery Rate" value={data.smsDeliveryRate} color={data.smsDeliveryRate>=90?T.emerald:T.amber} sub={`${data.smsDeliveryRate}%`}/>
          </div>
          {data.totalSMSSent===0?<Panel><EmptyState msg="No data in sms_logs table yet."/></Panel>:(
            <div className="grid-split">
              <Panel title="Monthly SMS Volume">
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={data.smsTrend}>
                    <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                    <YAxis hide/><Tooltip content={<Tip/>}/>
                    <Bar dataKey="count" name="Sent" fill={T.sky} radius={[4,4,0,0]} barSize={18}/>
                  </BarChart>
                </ResponsiveContainer>
              </Panel>
              <Panel title="By Message Type">
                {data.smsByType.length===0?<EmptyState msg="No type data"/>:(
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {data.smsByType.map(t=>(<div key={t.type}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{t.type}</span><span style={{fontSize:12,fontWeight:700,color:t.color}}>{t.count}</span></div><ProgressBar value={t.count} max={data.smsByType[0]?.count||1} color={t.color} height={5}/></div>))}
                  </div>
                )}
              </Panel>
            </div>
          )}
        </>
        )}
        </div>

        {/* ═══ STUDY MATERIAL ══════════════════════════════════ */}
        <div ref={setSectionRef('material')} className="dash-section" style={{display: activeSection === 'material' ? 'block' : 'none'}}>
          <SectionHeader sectionId="material" collapsed={collapsedSections['material']} onToggle={toggleSection} icon="📦" title="Study Material Management"/>
          <InsightPanel insights={insightsBySection['material']}/>
        {!collapsedSections['material'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('material', "Total Materials")} icon="📦" label="Total Materials" value={data.totalMaterials} color={T.sky}/>
            <KPI onClick={kpiClick('material', "Distributed")} icon="✅" label="Distributed" value={data.distributedMat} color={T.emerald} progress={data.distributedMat} progressMax={data.totalMaterials}/>
            <KPI onClick={kpiClick('material', "Pending")} icon="⏳" label="Pending" value={data.pendingDistribution} color={T.amber}/>
            <KPI onClick={kpiClick('material', "Copies")} icon="📄" label="Copies" value={data.distributedCopies} color={T.violet} sub={`of ${data.totalCopies} total`}/>
          </div>
          {data.totalMaterials===0?<Panel><EmptyState msg="No data in study_material table yet."/></Panel>:(
            <div className="grid-split">
              <Panel title="By Material Type">
                {data.materialByType.length===0?<EmptyState msg="No type data"/>:(
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {data.materialByType.map(t=>(<div key={t.type}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{t.type}</span><span style={{fontSize:12,fontWeight:700,color:t.color}}>{t.count}</span></div><ProgressBar value={t.count} max={data.materialByType[0]?.count||1} color={t.color} height={5}/></div>))}
                  </div>
                )}
              </Panel>
              <Panel title="By Subject">
                {data.materialBySubject.length===0?<EmptyState msg="No subject data"/>:(
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {data.materialBySubject.map(s=>(<div key={s.subject}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{s.subject}</span><span style={{fontSize:12,fontWeight:700,color:s.color}}>{s.count}</span></div><ProgressBar value={s.count} max={data.materialBySubject[0]?.count||1} color={s.color} height={5}/></div>))}
                  </div>
                )}
              </Panel>
            </div>
          )}
        </>
        )}
        </div>

        {/* ═══ RESULTS ════════════════════════════════════════ */}
        <div ref={setSectionRef('results')} className="dash-section" style={{display: activeSection === 'results' ? 'block' : 'none'}}>
          <SectionHeader sectionId="results" collapsed={collapsedSections['results']} onToggle={toggleSection} icon="🏅" title="Results & Selections"/>
          <InsightPanel insights={insightsBySection['results']}/>
        {!collapsedSections['results'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('results', "Total")} icon="🏅" label="Total" value={data.totalSelections} color={T.gold}/>
            <KPI onClick={kpiClick('results', "JNV Navodaya")} icon="🏫" label="JNV Navodaya" value={data.jnvSelections} color={T.emerald}/>
            <KPI onClick={kpiClick('results', "Sainik School")} icon="⚔️" label="Sainik School" value={data.sainikSelections} color={T.sky}/>
            <KPI onClick={kpiClick('results', "Other")} icon="🎓" label="Other" value={data.otherSelections} color={T.violet}/>
          </div>
          {data.totalSelections===0?<Panel><EmptyState msg="No data in selections table yet."/></Panel>:(
            <Panel title="Recent Selections">
              <div style={{display:"flex",flexDirection:"column",gap:6}}>
                {data.recentSelections.map((s,i)=>(
                  <div key={i} style={{padding:"9px 12px",borderRadius:10,background:`${T.gold}07`,border:`1px solid ${T.gold}20`}}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}>
                      <span style={{fontSize:12,fontWeight:800,color:T.ink}}>{s.student_name||"—"}</span>
                      {s.rank&&<span style={{fontSize:11,fontWeight:700,color:T.gold}}>Rank #{s.rank}</span>}
                    </div>
                    <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
                      {s.exam_name&&<Badge label={s.exam_name} color={T.emerald}/>}
                      {s.year&&<Badge label={s.year} color={T.sky}/>}
                    </div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </>
        )}
        </div>

        {/* ═══ TEACHING ═══════════════════════════════════════ */}
        <div ref={setSectionRef('teaching')} className="dash-section" style={{display: activeSection === 'teaching' ? 'block' : 'none'}}>
          <SectionHeader sectionId="teaching" collapsed={collapsedSections['teaching']} onToggle={toggleSection} icon="🖊️" title="Staff Teaching Analytics"/>
          <InsightPanel insights={insightsBySection['teaching']}/>
        {!collapsedSections['teaching'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('teaching', "Topics Total")} icon="📚" label="Topics Total" value={data.totalTopics} color={T.sky}/>
            <KPI onClick={kpiClick('teaching', "Covered")} icon="✅" label="Covered" value={data.coveredTopics} color={T.emerald} progress={data.coveredTopics} progressMax={data.totalTopics}/>
            <KPI onClick={kpiClick('teaching', "Coverage")} icon="📊" label="Coverage" value={data.overallCoverage} color={data.overallCoverage>=80?T.emerald:data.overallCoverage>=60?T.amber:T.rose} sub={`${data.overallCoverage}%`}/>
          </div>
          <Panel title="🔥 Teacher Accountability Tracker" sub="Streak · Missing days · Late submissions · Avg word count" style={{marginBottom:14}}>
            {(data.teacherStreaks||[]).length===0?<EmptyState msg="No teaching logs yet"/>:(
              <TableWrap>
                <table style={{width:"100%",borderCollapse:"separate",borderSpacing:"0 5px",minWidth:560}}>
                  <thead><tr>{["Teacher","Streak","Logs","Missing","Late","Avg Wds","Status"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>{(data.teacherStreaks||[]).map((t,i)=>{
                    const status=t.missingDays===0&&t.lateCount===0?"Excellent":t.missingDays<=2&&t.lateCount<=1?"Good":t.missingDays<=5?"Warning":"At Risk"
                    const statusCol={Excellent:T.emerald,Good:T.sky,Warning:T.amber,"At Risk":T.rose}[status]
                    return(
                      <tr key={t.name}>
                        <td style={tdFirst}>{t.name}</td>
                        <td style={td()}><span style={{fontSize:13,fontWeight:900,color:t.streak>=7?T.emerald:t.streak>=3?T.amber:T.rose}}>🔥 {t.streak}d</span></td>
                        <td style={td({fontWeight:700})}>{t.totalLogs}</td>
                        <td style={td({color:t.missingDays===0?T.emerald:t.missingDays<=2?T.amber:T.rose,fontWeight:700})}>{t.missingDays}</td>
                        <td style={td({color:t.lateCount===0?T.emerald:t.lateCount<=2?T.amber:T.rose,fontWeight:700})}>{t.lateCount}</td>
                        <td style={td({color:t.avgWc>=100?T.emerald:t.avgWc>=50?T.amber:T.rose,fontWeight:700})}>{t.avgWc}</td>
                        <td style={tdLast}><Badge label={status} color={statusCol}/></td>
                      </tr>
                    )
                  })}</tbody>
                </table>
              </TableWrap>
            )}
          </Panel>
          {data.totalTopics>0&&(
            <Panel title="Teacher Coverage">
              <TableWrap>
                <table style={{width:"100%",borderCollapse:"separate",borderSpacing:"0 5px",minWidth:440}}>
                  <thead><tr>{["Teacher","Subjs","Covered","Coverage","Status"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
                  <tbody>{data.teacherCoverage.map((t,i)=>(
                    <tr key={t.name}>
                      <td style={tdFirst}>{t.name}</td>
                      <td style={td()}>{t.subjects}</td>
                      <td style={td()}>{t.covered}/{t.total}</td>
                      <td style={{...td(),minWidth:130}}>
                        <div style={{display:"flex",alignItems:"center",gap:7}}>
                          <div style={{flex:1}}><ProgressBar value={t.pct} max={100} color={t.pct>=80?T.emerald:t.pct>=60?T.amber:T.rose} height={6}/></div>
                          <span style={{fontSize:11,fontWeight:800,color:t.pct>=80?T.emerald:t.pct>=60?T.amber:T.rose}}>{t.pct}%</span>
                        </div>
                      </td>
                      <td style={tdLast}><Badge label={t.pct>=80?"On Track":t.pct>=60?"Behind":"At Risk"} color={t.pct>=80?T.emerald:t.pct>=60?T.amber:T.rose}/></td>
                    </tr>
                  ))}</tbody>
                </table>
              </TableWrap>
            </Panel>
          )}
        </>
        )}
        </div>

        {/* ═══ FEE SETUP ══════════════════════════════════════ */}
        <div ref={setSectionRef('feesetup')} className="dash-section" style={{display: activeSection === 'feesetup' ? 'block' : 'none'}}>
          <SectionHeader sectionId="feesetup" collapsed={collapsedSections['feesetup']} onToggle={toggleSection} icon="💳" title="Fee Setup & Structure"/>
          <InsightPanel insights={insightsBySection['feesetup']}/>
        {!collapsedSections['feesetup'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('feesetup', "Fee Structures")} icon="📋" label="Fee Structures" value={data.totalFeeStructures} color={T.sky} sub={`${data.activeSessionStructures.length} this session`}/>
            <KPI onClick={kpiClick('feesetup', "Flat Fee Collected")} icon="💰" label="Flat Fee Collected" value={data.flatFeePaid_fs} isMoney color={T.emerald}/>
            <KPI onClick={kpiClick('feesetup', "Flat Fee Total")} icon="📄" label="Flat Fee Total" value={data.flatFeeTotal_fs} isMoney color={T.gold}/>
            <KPI onClick={kpiClick('feesetup', "Course Fee Paid")} icon="📚" label="Course Fee Paid" value={data.courseFeeTotal_fs} isMoney color={T.violet}/>
            <KPI onClick={kpiClick('feesetup', "Overrides")} icon="✏️" label="Overrides" value={data.totalOverrides} color={T.amber}/>
          </div>
          <div className="grid-cols2" style={{marginBottom:14}}>
            <Panel title={`Fee Structure by Course — AY ${CURRENT_YEAR}–${CURRENT_YEAR+1}`}>
              {data.feeStructureByCourse.length===0?<EmptyState msg="No fee_structures data yet"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:9}}>
                  {data.feeStructureByCourse.map(c=>(
                    <div key={c.course} style={{padding:"9px 12px",borderRadius:10,background:T.bgInset,border:`1px solid ${T.border}`}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,fontWeight:700,color:T.ink}}>{c.course}</span><Badge label={`${c.count} rows`} color={c.color}/></div>
                      <div style={{display:"flex",gap:14,fontSize:11,color:T.inkSub}}>
                        <span>Flat: <b style={{color:T.sky}}>{fmt(c.avgFlat)}</b></span>
                        <span>Course: <b style={{color:T.violet}}>{fmt(c.avgCourse)}</b></span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
            <Panel title="Hostel Type Fee Breakdown">
              {data.hostelBreakdown_fs.every(h=>h.avgFlat===0)?<EmptyState msg="No fee structures for current session"/>:(
                <div style={{display:"flex",flexDirection:"column",gap:10}}>
                  {data.hostelBreakdown_fs.map(h=>(
                    <div key={h.hostel}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{h.hostel}</span><span style={{fontSize:13,fontWeight:800,color:h.color}}>{fmt(h.avgFlat)} avg</span></div>
                      <ProgressBar value={h.avgFlat} max={data.hostelBreakdown_fs.reduce((mx,x)=>Math.max(mx,x.avgFlat),1)} color={h.color} height={7}/>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>
          <Panel title="Monthly Flat Fee Collection Trend">
            {data.flatFeeTrend.every(m=>m.amount===0)?<EmptyState msg="No adm_flat_fees data yet"/>:(
              <ResponsiveContainer width="100%" height={180}>
                <AreaChart data={data.flatFeeTrend}>
                  <defs><linearGradient id="ffGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor={T.gold} stopOpacity={0.2}/><stop offset="95%" stopColor={T.gold} stopOpacity={0}/></linearGradient></defs>
                  <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                  <YAxis hide/><Tooltip content={<Tip/>}/>
                  <Area dataKey="amount" name="Flat Fee" stroke={T.gold} strokeWidth={2.5} fill="url(#ffGrad)"/>
                </AreaChart>
              </ResponsiveContainer>
            )}
          </Panel>
        </>
        )}
        </div>

        {/* ═══ FEE LEDGER ══════════════════════════════════════ */}
        <div ref={setSectionRef('feeledger')} className="dash-section" style={{display: activeSection === 'feeledger' ? 'block' : 'none'}}>
          <SectionHeader sectionId="feeledger" collapsed={collapsedSections['feeledger']} onToggle={toggleSection} icon="📒" title="Student Fee Ledger"/>
          <InsightPanel insights={insightsBySection['feeledger']}/>
        {!collapsedSections['feeledger'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('feeledger', "Flat Fee Total")} icon="💰" label="Flat Fee Total" value={data.flatFeeTotal_fs} isMoney color={T.gold}/>
            <KPI onClick={kpiClick('feeledger', "Flat Fee Paid")} icon="✅" label="Flat Fee Paid" value={data.flatFeePaid_fs} isMoney color={T.emerald} progress={data.flatFeePaid_fs} progressMax={data.flatFeeTotal_fs}/>
            <KPI onClick={kpiClick('feeledger', "Course Fee Paid")} icon="📚" label="Course Fee Paid" value={data.courseFeeTotal_fs} isMoney color={T.violet}/>
            <KPI onClick={kpiClick('feeledger', "Fee Overrides")} icon="✏️" label="Fee Overrides" value={data.totalOverrides} color={T.amber}/>
          </div>
          <div className="grid-cols2">
            <Panel title="Flat Fee Collection Status">
              <div style={{display:"flex",alignItems:"center",gap:14,padding:"6px 0"}}>
                <Gauge value={data.flatFeeTotal_fs>0?pct(data.flatFeePaid_fs,data.flatFeeTotal_fs):0} color={T.emerald} size={84}/>
                <div style={{flex:1}}>
                  {[{l:"Paid",v:data.flatFeePaid_fs,c:T.emerald},{l:"Outstanding",v:data.flatFeeTotal_fs-data.flatFeePaid_fs,c:T.rose}].map(x=>(
                    <div key={x.l} style={{marginBottom:8}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:11,color:T.inkSub}}>{x.l}</span><span style={{fontSize:12,fontWeight:700,color:x.c}}>{fmt(x.v)}</span></div>
                      <ProgressBar value={x.v} max={data.flatFeeTotal_fs||1} color={x.c}/>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>
            <Panel title="Fee Overrides / Custom Rates">
              {data.totalOverrides===0?<div style={{color:T.emerald,fontSize:13,fontWeight:600,marginTop:8}}>✅ No student overrides set</div>:(
                <div style={{textAlign:"center",padding:"20px 0"}}>
                  <div style={{fontSize:32,fontWeight:900,color:T.amber}}>{data.totalOverrides}</div>
                  <div style={{fontSize:11,color:T.inkSub,marginTop:4}}>overrides active in student_fee_overrides</div>
                </div>
              )}
            </Panel>
          </div>
        </>
        )}
        </div>

        {/* ═══ ENTRANCE ════════════════════════════════════════ */}
        <div ref={setSectionRef('entrance')} className="dash-section" style={{display: activeSection === 'entrance' ? 'block' : 'none'}}>
          <SectionHeader sectionId="entrance" collapsed={collapsedSections['entrance']} onToggle={toggleSection} icon="🏆" title="Entrance Exam Management"/>
          <InsightPanel insights={insightsBySection['entrance']}/>
        {!collapsedSections['entrance'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('entrance', "Total Exams")} icon="📝" label="Total Exams" value={data.totalEntranceExams} color={T.sky}/>
            <KPI onClick={kpiClick('entrance', "Completed")} icon="✅" label="Completed" value={data.completedExams} color={T.emerald}/>
            <KPI onClick={kpiClick('entrance', "Scheduled")} icon="📅" label="Scheduled" value={data.scheduledExams} color={T.amber}/>
            <KPI onClick={kpiClick('entrance', "Candidates")} icon="👥" label="Candidates" value={data.totalEntranceCandidates} color={T.violet}/>
            <KPI onClick={kpiClick('entrance', "Appeared")} icon="🎯" label="Appeared" value={data.appearedCandidates} color={T.sky} progress={data.appearedCandidates} progressMax={data.totalEntranceCandidates}/>
            <KPI onClick={kpiClick('entrance', "Pass Rate")} icon="✅" label="Pass Rate" value={data.entrancePassRate} color={data.entrancePassRate>=60?T.emerald:T.rose} sub={`${data.passedCandidates} passed`}/>
            <KPI onClick={kpiClick('entrance', "Admitted")} icon="🎓" label="Admitted" value={data.admittedFromEntrance} color={T.gold}/>
          </div>
          {data.totalEntranceExams===0?<Panel><EmptyState msg="No data in entrance_exams table yet."/></Panel>:(
            <>
              <div className="grid-cols2" style={{marginBottom:14}}>
                <Panel title="Exams by Type">
                  {data.entranceByType.length===0?<EmptyState msg="No exam type data"/>:(
                    <div style={{display:"flex",flexDirection:"column",gap:8}}>
                      {data.entranceByType.map(t=>(
                        <div key={t.type}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{t.type}</span><span style={{fontSize:13,fontWeight:800,color:t.color}}>{t.completed}/{t.total}</span></div><ProgressBar value={t.completed} max={t.total||1} color={t.color} height={6}/></div>
                      ))}
                    </div>
                  )}
                </Panel>
                <Panel title="Candidate Status">
                  {data.candidatesByStatus.length===0?<EmptyState msg="No candidate data"/>:(
                    <div style={{display:"flex",flexDirection:"column",gap:7}}>
                      {data.candidatesByStatus.map(s=>(
                        <div key={s.status}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{s.status}</span><span style={{fontSize:12,fontWeight:700,color:s.color}}>{s.count}</span></div><ProgressBar value={s.count} max={data.totalEntranceCandidates||1} color={s.color} height={5}/></div>
                      ))}
                    </div>
                  )}
                </Panel>
              </div>
              <Panel title="Recent Entrance Exams">
                <TableWrap>
                  <table style={{width:"100%",borderCollapse:"separate",borderSpacing:"0 5px",minWidth:440}}>
                    <thead><tr>{["Exam Type","Date","Seats","Venue","Status"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
                    <tbody>{data.recentEntranceExams.map((e,i)=>(
                      <tr key={i}>
                        <td style={tdFirst}>{e.exam_type||"—"}</td>
                        <td style={td()}>{e.exam_date?.slice(0,10)||"—"}</td>
                        <td style={td()}>{e.total_seats||"—"}</td>
                        <td style={td()}>{e.venue?.slice(0,20)||"—"}</td>
                        <td style={tdLast}><Badge label={e.status||"—"} color={statusColor(e.status||"—")}/></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </TableWrap>
              </Panel>
            </>
          )}
        </>
        )}
        </div>

        {/* ═══ STUDY LOCKERS ═══════════════════════════════════ */}
        <div ref={setSectionRef('lockers')} className="dash-section" style={{display: activeSection === 'lockers' ? 'block' : 'none'}}>
          <SectionHeader sectionId="lockers" collapsed={collapsedSections['lockers']} onToggle={toggleSection} icon="🗃️" title="Study Lockers"/>
          <InsightPanel insights={insightsBySection['lockers']}/>
        {!collapsedSections['lockers'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('lockers', "Total Lockers")} icon="🗃️" label="Total Lockers" value={data.totalLockers} color={T.sky}/>
            <KPI onClick={kpiClick('lockers', "Total Materials")} icon="📦" label="Total Materials" value={data.totalLockerMaterials} color={T.violet}/>
            <KPI onClick={kpiClick('lockers', "Courses")} icon="📚" label="Courses" value={data.lockersByCourse.length} color={T.amber}/>
          </div>
          {data.totalLockers===0?<Panel><EmptyState msg="No study_lockers data yet."/></Panel>:(
            <div className="grid-cols3">
              <Panel title="By Course">
                <div style={{display:"flex",flexDirection:"column",gap:7}}>
                  {data.lockersByCourse.map(c=>(<div key={c.course}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{c.course}</span><span style={{fontSize:12,fontWeight:700,color:c.color}}>{c.count}</span></div><ProgressBar value={c.count} max={data.totalLockers||1} color={c.color} height={5}/></div>))}
                </div>
              </Panel>
              <Panel title="Material Types">
                {data.lockerMatByType.length===0?<EmptyState msg="No materials uploaded yet"/>:(
                  <div style={{display:"flex",flexDirection:"column",gap:7}}>
                    {data.lockerMatByType.map(m=>(<div key={m.type}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{m.type}</span><span style={{fontSize:12,fontWeight:700,color:m.color}}>{m.count}</span></div><ProgressBar value={m.count} max={data.totalLockerMaterials||1} color={m.color} height={5}/></div>))}
                  </div>
                )}
              </Panel>
              <Panel title="Top Teachers">
                {data.lockersByTeacher.length===0?<EmptyState msg="No teacher data"/>:(
                  <div style={{display:"flex",flexDirection:"column",gap:7}}>
                    {data.lockersByTeacher.map((t,i)=>(
                      <div key={t.name} style={{display:"flex",alignItems:"center",gap:9,padding:"6px 0",borderBottom:`1px solid ${T.border}`}}>
                        <span style={{fontSize:12,fontWeight:900,color:i===0?T.gold:T.inkSub}}>#{i+1}</span>
                        <span style={{flex:1,fontSize:12,fontWeight:700,color:T.ink}}>{t.name}</span>
                        <span style={{fontSize:12,fontWeight:800,color:t.color}}>{t.count}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            </div>
          )}
        </>
        )}
        </div>

        {/* ═══ SYLLABUS ════════════════════════════════════════ */}
        <div ref={setSectionRef('syllabus')} className="dash-section" style={{display: activeSection === 'syllabus' ? 'block' : 'none'}}>
          <SectionHeader sectionId="syllabus" collapsed={collapsedSections['syllabus']} onToggle={toggleSection} icon="📐" title="Syllabus Manager"/>
          <InsightPanel insights={insightsBySection['syllabus']}/>
        {!collapsedSections['syllabus'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('syllabus', "Total Topics")} icon="📐" label="Total Topics" value={data.totalSyllabusTopics} color={T.sky}/>
            <KPI onClick={kpiClick('syllabus', "Completed")} icon="✅" label="Completed" value={data.completedTopics_st} color={T.emerald} progress={data.completedTopics_st} progressMax={data.totalSyllabusTopics}/>
            <KPI onClick={kpiClick('syllabus', "Overdue")} icon="⚠️" label="Overdue" value={data.overdueTopics_st} color={T.rose}/>
            <KPI onClick={kpiClick('syllabus', "Pending")} icon="⏳" label="Pending" value={data.pendingTopics_st} color={T.amber}/>
            <KPI onClick={kpiClick('syllabus', "Overall")} icon="📊" label="Overall" value={data.syllabusOverallPct} color={data.syllabusOverallPct>=80?T.emerald:data.syllabusOverallPct>=60?T.amber:T.rose} sub={`${data.syllabusOverallPct}%`}/>
          </div>
          {data.totalSyllabusTopics===0?<Panel><EmptyState msg="No data in syllabus_topics table yet."/></Panel>:(
            <>
              <div className="grid-cols2" style={{marginBottom:14}}>
                <Panel title="Completion by Course">
                  <div style={{display:"flex",flexDirection:"column",gap:9}}>
                    {data.syllabusByCourse.map(c=>(<div key={c.course}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:12,color:T.inkSub}}>{c.course}</span><span style={{fontSize:13,fontWeight:800,color:c.pct>=80?T.emerald:c.pct>=60?T.amber:T.rose}}>{c.pct}%</span></div><ProgressBar value={c.pct} max={100} color={c.pct>=80?T.emerald:c.pct>=60?T.amber:T.rose} height={7}/><div style={{fontSize:10,color:T.inkSub,marginTop:2}}>{c.completed}/{c.total} topics</div></div>))}
                  </div>
                </Panel>
                <Panel title="Completion by Subject">
                  <div style={{display:"flex",flexDirection:"column",gap:7}}>
                    {data.syllabusBySubject.map(s=>(<div key={s.subject}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:11,color:T.inkSub}}>{s.subject.slice(0,16)}</span><span style={{fontSize:12,fontWeight:700,color:s.color}}>{s.pct}%</span></div><ProgressBar value={s.pct} max={100} color={s.color} height={4}/></div>))}
                  </div>
                </Panel>
              </div>
              {/* FIX #7: header now correctly says "Subject", data grouped by subject_name */}
              <Panel title="Subject-wise Syllabus Progress">
                <TableWrap>
                  <table style={{width:"100%",borderCollapse:"separate",borderSpacing:"0 5px",minWidth:440}}>
                    <thead><tr>{["Subject","Total","Done","Progress","Status"].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
                    <tbody>{data.syllabusTopicsBySubject.map((t,i)=>(
                      <tr key={i}>
                        <td style={tdFirst}>{t.name||"—"}</td>
                        <td style={td()}>{t.total}</td>
                        <td style={td({color:T.emerald,fontWeight:700})}>{t.completed}</td>
                        <td style={{...td(),minWidth:130}}>
                          <div style={{display:"flex",alignItems:"center",gap:7}}>
                            <div style={{flex:1}}><ProgressBar value={t.pct} max={100} color={t.pct>=80?T.emerald:t.pct>=60?T.amber:T.rose} height={5}/></div>
                            <span style={{fontSize:11,fontWeight:800,color:t.pct>=80?T.emerald:t.pct>=60?T.amber:T.rose}}>{t.pct}%</span>
                          </div>
                        </td>
                        <td style={tdLast}><Badge label={t.pct>=80?"On Track":t.pct>=60?"Behind":"At Risk"} color={t.pct>=80?T.emerald:t.pct>=60?T.amber:T.rose}/></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </TableWrap>
              </Panel>
            </>
          )}
        </>
        )}
        </div>

        {/* ═══ QUESTION BANK ════════════════════════════════════ */}
        <div ref={setSectionRef('qbank')} className="dash-section" style={{display: activeSection === 'qbank' ? 'block' : 'none'}}>
          <SectionHeader sectionId="qbank" collapsed={collapsedSections['qbank']} onToggle={toggleSection} icon="❓" title="Question Bank"/>
          <InsightPanel insights={insightsBySection['qbank']}/>
        {!collapsedSections['qbank'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('qbank', "Total Questions")} icon="❓" label="Total Questions" value={data.totalQBankQuestions} color={T.sky}/>
            <KPI onClick={kpiClick('qbank', "Easy")} icon="✅" label="Easy" value={data.qbankByDifficulty[0]?.count||0} color={T.emerald}/>
            <KPI onClick={kpiClick('qbank', "Medium")} icon="⚡" label="Medium" value={data.qbankByDifficulty[1]?.count||0} color={T.amber}/>
            <KPI onClick={kpiClick('qbank', "Hard")} icon="🔥" label="Hard" value={data.qbankByDifficulty[2]?.count||0} color={T.rose}/>
          </div>
          {data.totalQBankQuestions===0?<Panel><EmptyState msg="No data in qbank_questions yet."/></Panel>:(
            <>
              <div className="grid-cols3" style={{marginBottom:14}}>
                <Panel title="By Course">
                  <div style={{display:"flex",flexDirection:"column",gap:7}}>
                    {data.qbankByCourse.map(c=>(<div key={c.course}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:12,color:T.inkSub}}>{c.course}</span><span style={{fontSize:12,fontWeight:700,color:c.color}}>{c.count}</span></div><ProgressBar value={c.count} max={data.totalQBankQuestions||1} color={c.color} height={5}/></div>))}
                  </div>
                </Panel>
                <Panel title="By Difficulty">
                  <div style={{display:"flex",flexDirection:"column",gap:10,paddingTop:4}}>
                    {data.qbankByDifficulty.map(d=>(<div key={d.difficulty}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:13,fontWeight:700,color:T.ink}}>{d.difficulty}</span><span style={{fontSize:14,fontWeight:900,color:d.color}}>{d.count}</span></div><ProgressBar value={d.count} max={data.totalQBankQuestions||1} color={d.color} height={8}/></div>))}
                  </div>
                </Panel>
                <Panel title="By Question Type">
                  <div style={{display:"flex",flexDirection:"column",gap:7}}>
                    {data.qbankByType.map(t=>(<div key={t.type}><div style={{display:"flex",justifyContent:"space-between",marginBottom:2}}><span style={{fontSize:12,color:T.inkSub}}>{t.type}</span><span style={{fontSize:12,fontWeight:700,color:t.color}}>{t.count}</span></div><ProgressBar value={t.count} max={data.totalQBankQuestions||1} color={t.color} height={5}/></div>))}
                  </div>
                </Panel>
              </div>
              <Panel title="Questions Added Monthly">
                <ResponsiveContainer width="100%" height={160}>
                  <BarChart data={data.qbankTrend}>
                    <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                    <YAxis hide/><Tooltip content={<Tip/>}/>
                    <Bar dataKey="count" name="Questions" fill={T.violet} radius={[4,4,0,0]} barSize={18}/>
                  </BarChart>
                </ResponsiveContainer>
              </Panel>
            </>
          )}
        </>
        )}
        </div>

        {/* ═══ SOCIAL ═══════════════════════════════════════════ */}
        <div ref={setSectionRef('social')} className="dash-section" style={{display: activeSection === 'social' ? 'block' : 'none'}}>
          <SectionHeader sectionId="social" collapsed={collapsedSections['social']} onToggle={toggleSection} icon="📣" title="Social & Marketing"/>
          <InsightPanel insights={insightsBySection['social']}/>
        {!collapsedSections['social'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('social', "Campaigns")} icon="📣" label="Campaigns" value={data.totalCampaigns} color={T.sky} sub={`${data.activeCampaigns} active`}/>
            <KPI onClick={kpiClick('social', "Total Leads")} icon="👥" label="Total Leads" value={data.totalSocialLeads} color={T.violet}/>
            <KPI onClick={kpiClick('social', "New Leads")} icon="🆕" label="New Leads" value={data.newLeads} color={T.amber}/>
            <KPI onClick={kpiClick('social', "Converted")} icon="✅" label="Converted" value={data.convertedLeads} color={T.emerald} progress={data.convertedLeads} progressMax={data.totalSocialLeads}/>
            <KPI onClick={kpiClick('social', "Conv. Rate")} icon="📊" label="Conv. Rate" value={data.socialConvRate} color={data.socialConvRate>=20?T.emerald:T.rose} sub={`${data.socialConvRate}%`}/>
            <KPI onClick={kpiClick('social', "Overdue Follow-ups")} icon="⚠️" label="Overdue Follow-ups" value={data.overdueFollowUps} color={T.rose}/>
            <KPI onClick={kpiClick('social', "Posts")} icon="📝" label="Posts" value={data.totalPosts} color={T.sky} sub={`${data.postedCount} posted`}/>
            <KPI onClick={kpiClick('social', "Budget")} icon="💰" label="Budget" value={data.totalBudget} isMoney color={T.gold}/>
          </div>
          {data.totalSocialLeads===0&&data.totalCampaigns===0?<Panel><EmptyState msg="No social data yet."/></Panel>:(
            <>
              <div className="grid-split" style={{marginBottom:14}}>
                <Panel title="Monthly Leads vs Conversions">
                  <ResponsiveContainer width="100%" height={200}>
                    <ComposedChart data={data.socialTrend}>
                      <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                      <YAxis hide/><Tooltip content={<Tip/>}/>
                      <Bar dataKey="leads" name="Leads" fill={T.sky} radius={[4,4,0,0]} barSize={16}/>
                      <Bar dataKey="converted" name="Converted" fill={T.emerald} radius={[4,4,0,0]} barSize={16}/>
                    </ComposedChart>
                  </ResponsiveContainer>
                </Panel>
                <Panel title="Campaigns by Platform">
                  {data.campaignsByPlatform.length===0?<EmptyState msg="No campaigns"/>:(
                    <div style={{display:"flex",flexDirection:"column",gap:8}}>
                      {data.campaignsByPlatform.map(p=>(<div key={p.platform}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{p.platform}</span><span style={{fontSize:12,fontWeight:700,color:p.color}}>{p.count}</span></div><ProgressBar value={p.count} max={data.totalCampaigns||1} color={p.color} height={5}/></div>))}
                    </div>
                  )}
                </Panel>
              </div>
              {data.leadsBySource.length>0&&(
                <Panel title="Leads by Source">
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))",gap:8}}>
                    {data.leadsBySource.map(s=>(<div key={s.source}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{s.source}</span><span style={{fontSize:12,fontWeight:700,color:s.color}}>{s.count}</span></div><ProgressBar value={s.count} max={data.leadsBySource[0]?.count||1} color={s.color} height={5}/></div>))}
                  </div>
                </Panel>
              )}
            </>
          )}
        </>
        )}
        </div>

        {/* ═══ CONNECT ══════════════════════════════════════════ */}
        <div ref={setSectionRef('connect')} className="dash-section" style={{display: activeSection === 'connect' ? 'block' : 'none'}}>
          <SectionHeader sectionId="connect" collapsed={collapsedSections['connect']} onToggle={toggleSection} icon="🔗" title="Connect — Broadcast & Communication"/>
          <InsightPanel insights={insightsBySection['connect']}/>
        {!collapsedSections['connect'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('connect', "Broadcasts")} icon="📡" label="Broadcasts" value={data.totalBroadcasts} color={T.sky} sub={`${data.sentBroadcasts} sent`}/>
            <KPI onClick={kpiClick('connect', "Recipients")} icon="👥" label="Recipients" value={data.totalRecipients} color={T.violet}/>
            <KPI onClick={kpiClick('connect', "Unread Replies")} icon="📩" label="Unread Replies" value={data.unreadReplies} color={data.unreadReplies>0?T.rose:T.emerald}/>
            <KPI onClick={kpiClick('connect', "Grievances")} icon="📋" label="Grievances" value={data.totalGrievances} color={T.amber} sub={`${data.openGrievances} open`}/>
          </div>
          {data.totalBroadcasts===0?<Panel><EmptyState msg="No data in connect_broadcasts yet."/></Panel>:(
            <div className="grid-cols2" style={{marginBottom:14}}>
              <Panel title="Recent Broadcasts">
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {data.recentBroadcasts.map((b,i)=>(
                    <div key={i} style={{padding:"8px 11px",borderRadius:10,background:T.bgInset,border:`1px solid ${T.border}`}}>
                      <div style={{display:"flex",justifyContent:"space-between",marginBottom:1}}><span style={{fontSize:12,fontWeight:700,color:T.ink}}>{b.title||"—"}</span><Badge label={b.status||"—"} color={statusColor(b.status||"Pending")}/></div>
                      <div style={{fontSize:10,color:T.inkSub}}>{b.channel||"—"} · {b.priority||"Normal"} · {b.created_at?.slice(0,10)||"—"}</div>
                    </div>
                  ))}
                </div>
              </Panel>
              <Panel title="By Channel">
                {data.broadcastsByChannel.length===0?<EmptyState msg="No channel data"/>:(
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {data.broadcastsByChannel.map(c=>(<div key={c.channel}><div style={{display:"flex",justifyContent:"space-between",marginBottom:3}}><span style={{fontSize:12,color:T.inkSub}}>{c.channel}</span><span style={{fontSize:12,fontWeight:700,color:c.color}}>{c.count}</span></div><ProgressBar value={c.count} max={data.totalBroadcasts||1} color={c.color} height={5}/></div>))}
                  </div>
                )}
              </Panel>
            </div>
          )}
          {data.totalGrievances>0&&(
            <Panel title="Grievance Status" accent={data.openGrievances>0?T.amber:T.emerald}>
              <div style={{display:"flex",gap:16,flexWrap:"wrap"}}>
                {[{l:"Total",v:data.totalGrievances,c:T.sky},{l:"Open",v:data.openGrievances,c:T.rose},{l:"Resolved",v:data.resolvedGrievances,c:T.emerald}].map(x=>(
                  <div key={x.l} style={{flex:1,minWidth:100,textAlign:"center",padding:"12px",background:`${x.c}07`,borderRadius:12,border:`1px solid ${x.c}18`}}>
                    <div style={{fontSize:22,fontWeight:900,color:x.c}}>{x.v}</div>
                    <div style={{fontSize:11,color:T.inkSub,marginTop:3}}>{x.l}</div>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </>
        )}
        </div>

        {/* ═══ EXPENSES ═════════════════════════════════════════ */}
        <div ref={setSectionRef('expenses')} className="dash-section" style={{display: activeSection === 'expenses' ? 'block' : 'none'}}>
          <SectionHeader sectionId="expenses" collapsed={collapsedSections['expenses']} onToggle={toggleSection} icon="📉" title="Expenses & P&L"/>
          <InsightPanel insights={insightsBySection['expenses']}/>
        {!collapsedSections['expenses'] && (
        <>
          <div className="grid-kpi" style={{marginBottom:16}}>
            <KPI onClick={kpiClick('expenses', "Total Income")} icon="💰" label="Total Income" value={data.totalFeeCollected} isMoney color={T.emerald}/>
            <KPI onClick={kpiClick('expenses', "Total Expenses")} icon="📉" label="Total Expenses" value={data.totalExpenses} isMoney color={T.rose}/>
            <KPI onClick={kpiClick('expenses', "Net P&L")} icon="📊" label="Net P&L" value={data.netPL} isMoney color={data.netPL>=0?T.emerald:T.rose} sub={data.netPL>=0?"Profitable":"Loss"}/>
            <KPI onClick={kpiClick('expenses', "Salary Bill")} icon="💼" label="Salary Bill" value={data.totalSalaryBill} isMoney color={T.amber}/>
          </div>
          <div className="grid-split" style={{marginBottom:14}}>
            <Panel title="Monthly Income vs Expense vs P&L">
              <ResponsiveContainer width="100%" height={220}>
                <ComposedChart data={data.plTrend}>
                  <XAxis dataKey="month" tick={{fill:T.inkSub,fontSize:11}} axisLine={false} tickLine={false}/>
                  <YAxis hide/><Tooltip content={<Tip/>}/>
                  <Bar dataKey="income" name="Income" fill={T.emerald} radius={[4,4,0,0]} barSize={12}/>
                  <Bar dataKey="expense" name="Expense" fill={T.rose} radius={[4,4,0,0]} barSize={12}/>
                  <Line dataKey="pl" name="Net P&L" stroke={T.gold} strokeWidth={2.5} dot={{fill:T.gold,r:3}}/>
                </ComposedChart>
              </ResponsiveContainer>
            </Panel>
            <Panel title="Expense by Category">
              {data.expenseByCategory.length===0?<EmptyState msg="No expense rows yet"/>:(
                <>
                  <ResponsiveContainer width="100%" height={130}>
                    <PieChart><Pie data={data.expenseByCategory} dataKey="amount" cx="50%" cy="50%" innerRadius={35} outerRadius={54} paddingAngle={4}>
                      {data.expenseByCategory.map((p,i)=><Cell key={i} fill={p.color}/>)}
                    </Pie><Tooltip content={<Tip/>}/></PieChart>
                  </ResponsiveContainer>
                  <div style={{display:"flex",flexDirection:"column",gap:5,marginTop:8}}>
                    {data.expenseByCategory.slice(0,5).map(c=>(
                      <div key={c.name} style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                        <div style={{display:"flex",alignItems:"center",gap:5}}><div style={{width:6,height:6,borderRadius:2,background:c.color}}/><span style={{fontSize:11,color:T.inkSub}}>{c.name}</span></div>
                        <span style={{fontSize:11,fontWeight:700,color:c.color}}>{fmt(c.amount)}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </Panel>
          </div>
          <Panel title="P&L Summary" accent={data.netPL>=0?T.emerald:T.rose}>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(140px,1fr))",gap:14,textAlign:"center"}}>
              {[
                {label:"Total Income",value:data.totalFeeCollected,color:T.emerald,icon:"💰"},
                {label:"Total Expenses",value:data.totalExpenses,color:T.rose,icon:"📉"},
                {label:"Net Profit / Loss",value:data.netPL,color:data.netPL>=0?T.emerald:T.rose,icon:data.netPL>=0?"📈":"📉"},
              ].map(x=>(
                <div key={x.label} style={{padding:"14px",borderRadius:12,background:`${x.color}07`,border:`1px solid ${x.color}18`}}>
                  <div style={{fontSize:20,marginBottom:5}}>{x.icon}</div>
                  <div style={{fontSize:18,fontWeight:900,color:x.color,marginBottom:3}}>{fmt(x.value)}</div>
                  <div style={{fontSize:11,color:T.inkSub}}>{x.label}</div>
                </div>
              ))}
            </div>
          </Panel>
        </>
        )}
        </div>

      </div>
    </div>
  )
}