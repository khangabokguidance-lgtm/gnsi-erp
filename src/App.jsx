import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { supabase } from './supabase'
import { ENFORCE_KEY, isOn as crudIsOn } from './lib/crudEnforce'
import { useVerifiedAdmin } from './useVerifiedAdmin'
import { startStudentsSyncBridge } from './studentsSync'
import { loadSystemSettings, useSystemSettings, loginPolicy, sysValue } from './systemSettings'
import './privateFiles'

import Login              from './Login'
const Students = React.lazy(() => import('./Students'))
const Admissions = React.lazy(() => import('./Admissions'))
const Sessions = React.lazy(() => import('./Sessions'))
const AdmissionSessions = React.lazy(() => import('./AdmissionSessions'))
const FormCollectionModule = React.lazy(() => import('./FormCollectionModule'))
const BulkAdmission = React.lazy(() => import('./BulkAdmission'))
const Fees = React.lazy(() => import('./Fees'))
import WhatsNewBanner     from './WhatsNewBanner'
const HelpCenter = React.lazy(() => import('./HelpCenter'))
const Accounts = React.lazy(() => import('./Accounts'))
const Salary = React.lazy(() => import('./Salary'))
const Staff = React.lazy(() => import('./Staff'))
const HR = React.lazy(() => import('./DAILY_ATTENDANCE_TRACKER_COMPLETE'))
const Hostel = React.lazy(() => import('./Hostel'))
const Reception = React.lazy(() => import('./Reception'))
const Social = React.lazy(() => import('./Social'))
const Connect = React.lazy(() => import('./Connect'))
const Reports = React.lazy(() => import('./Reports'))
const Checklist = React.lazy(() => import('./Checklist'))
const MissionSainik = React.lazy(() => import('./MissionSainik'))
const MissionFoundation = React.lazy(() => import('./MissionFoundation'))
const Workspace = React.lazy(() => import('./Workspace'))
const SystemSettings = React.lazy(() => import('./SystemSettingsPage'))
const AdminPage = React.lazy(() => import('./AdminPage'))
const StudentFeeLedger = React.lazy(() => import('./StudentFeeLedger'))
import MobileNavHome from './MobileNavHome'
const LearningHub = React.lazy(() => import('./LearningHub'))
import ModuleHub from './ModuleHub'
import CommandPalette from './CommandPalette'
import { openPalette } from './paletteEvents'
import { MODULE_HUBS, HUB_BY_ID, HUB_OF, visibleHubTabs } from './moduleHubs'
import { HUB_ID, HUB_TABS, isHubTab, canSeeHub, hubTabAllowed } from './learningHubTabs'
import { NavIcon, AppIcon } from './navIcons'
import TabIcons from './TabIcons'
import MultiLoginWatch from './MultiLoginWatch'
import { OPEN_LEDGER_EVENT, ledgerGccFromUrl } from './ledgerLink'
import GNSIDashboard      from './GNSIDashboard'
const Courses = React.lazy(() => import('./Courses'))
const Teaching = React.lazy(() => import('./Teaching'))
const Attendance = React.lazy(() => import('./Attendance'))
// Every module screen loads only when it is opened (keeps the first download small).
// Exams is the largest module.
const Exams = React.lazy(() => import('./Exams'))
const Cbt = React.lazy(() => import('./Cbt'))
const CbtPublic = React.lazy(() => import('./CbtPublic'))
import ResponsiveTables   from './ResponsiveTables'
const FeeSetup = React.lazy(() => import('./FeeSetup'))
const Kitchen = React.lazy(() => import('./Kitchen.jsx'))
const Transport = React.lazy(() => import('./Transport.jsx'))
const Library = React.lazy(() => import('./Library.jsx'))
const ConstructionMaintenance = React.lazy(() => import('./ConstructionMaintenance'))
const Store = React.lazy(() => import('./Store'))
const StorePublic = React.lazy(() => import('./StorePublic'))
const ExamRegistrationPublic = React.lazy(() => import('./ExamRegistrationPublic'))
const ProspectusPublic = React.lazy(() => import('./ProspectusPublic'))
const AdmissionPortalPublic = React.lazy(() => import('./AdmissionPortalPublic'))
import { LOGO_BASE64 }    from './logo'
import { crossModuleSync } from './CrossModuleSync'
const LandingPage = React.lazy(() => import('./LandingPage'))
const AdmissionAd = React.lazy(() => import('./AdmissionAd'))
const WebsiteTab = React.lazy(() => import('./WebsiteTab'))
const StudentSelfService = React.lazy(() => import('./LeaveTab').then(m => ({ default: m.StudentSelfService })))
const GatePassVerifyPage = React.lazy(() => import('./LeaveTab').then(m => ({ default: m.GatePassVerifyPage })))
const AdminLinkStaff = React.lazy(() => import('./AdminLinkStaff'))
const InvitationGenerator = React.lazy(() => import('./InvitationGenerator'))
const CertificateGenerator = React.lazy(() => import('./CertificateGenerator'))
const TeachersDayFrame = React.lazy(() => import('./TeachersDayFrame'))
const DesignStudio = React.lazy(() => import('./DesignStudio'))
const CastReceiver = React.lazy(() => import('./CastReceiver'))
const Awards = React.lazy(() => import('./Awards'))
const FaceAttendance = React.lazy(() => import('./FaceAttendance'))
const Student360 = React.lazy(() => import('./Student360'))
import { useMismatchAutoScan } from './mismatchScanner'
import { ADMIN_ROLES, isAdminRole } from './roles'
import { canUseWorkspace } from './lib/workspaceDocs'
import ReadOnlyShield from './ReadOnlyShield'
import { hasWriteRights } from './lib/readOnlyShield'

// ─────────────────────────────────────────────────────────────
//  FIX 1: Unified admin role check — consistent everywhere
// ─────────────────────────────────────────────────────────────
// Moved to roles.js (no dependencies of its own) to avoid a circular
// import now that module screens App.jsx renders (e.g. Fees.jsx) also
// need isAdminRole — imported above alongside the other top-level
// imports, and re-exported here so any existing `import { isAdminRole }
// from './App'` elsewhere in the codebase keeps working unchanged; new
// imports should prefer './roles' directly.
export { ADMIN_ROLES, isAdminRole }

// Roles that manage Face Attendance for other staff (coverage, approvals,
// enrollment) without necessarily having their own linked staff_profile_id —
// unlike an ordinary staff member, who only sees this module to check
// themselves in and therefore does need that link.
const FACE_ATTENDANCE_MANAGER_ROLES = ['Staff Manager']
const canSeeFaceAttendance = (currentUser, isAdmin) =>
  isAdmin ||
  !!currentUser?.staff_profile_id ||
  FACE_ATTENDANCE_MANAGER_ROLES.includes(currentUser?.role)

// ─────────────────────────────────────────────────────────────
//  NAV GROUPS
// ─────────────────────────────────────────────────────────────
const ALL_GROUPS = [
  {
    group: 'CORE',
    items: [
      { id: 'dashboard',      label: 'Dashboard',      icon: '⊞' },
      // Hubs (moduleHubs.js): one entry for modules with overlapping features; each tab keeps its permission key
      { id: 'studentshub',    label: 'Students & Admissions', icon: '🎓' },
      // Own menu entry: every staff member can open it (view only); data entry is limited inside the module.
      { id: 'formcollection', label: 'Form Collection 2027-28', icon: '📝', keywords: 'forms admission form taken submitted entrance roll admit card' },
    ],
  },
  {
    group: 'FINANCE',
    items: [
      { id: 'feeshub',          label: 'Fees',               icon: '💰' },
      { id: 'accounts',         label: 'Accounts',           icon: '🧾' },
      // Salary/Payroll moved into Face Attendance's own "Payroll" tab
      // (admins get the full register there now — Salary.jsx itself is
      // unchanged, just no longer mounted as a separate top-level page).
      // Student Fee Ledger and Fee Setup are tabs of the Fees hub
      { id: 'construction',     label: 'Construction & Maintenance', icon: '🏗️' },
    ],
  },
  {
    group: 'ACADEMIC',
    items: [
      { id: 'attendance',    label: 'Attendance',      icon: '📅' },
      { id: 'examshub',      label: 'Exams & CBT',     icon: '📝' },
      { id: 'teaching',      label: 'Teaching',        icon: '📚' },
      { id: 'courses',       label: 'Courses',         icon: '🎓' },
      // Study Materials, Teaching Aids, Study Lockers, Question Bank (+ Viewer), Entrance Exam
      // and Model Sets are tabs of this one module; each keeps its own permission key.
      { id: 'learninghub',   label: 'Learning Hub',    icon: '🎓' },
    ],
  },
  {
    group: 'PEOPLE',
    items: [
      // HR is a core module (gold CORE tag, listed first on the staff home). It includes the Staff
      // directory, Time Table, Leave and Notice as sections, each with its own permission key
      // (HR_SECTIONS below); keywords let the menu search find them under HR.
      { id: 'hr',      label: 'HR', icon: '🗂️', core: true, keywords: 'staff directory timetable time table leave notice circular attendance' },
      { id: 'kitchen', label: 'Kitchen', icon: '🍽️' },
      { id: 'hostel',  label: 'Hostel',  icon: '🏨' },
      { id: 'awards',  label: 'Awards',  icon: '🏅' },
      { id: 'faceattendance', label: 'Face Attendance', icon: '🧑‍💼' },
    ],
  },
  {
    group: 'OPERATIONS',
    items: [
      { id: 'reception', label: 'Reception', icon: '🛎️' },
      { id: 'commshub',  label: 'Communication', icon: '📣' },
      { id: 'store',     label: 'Store',     icon: '🏬' },
      { id: 'transport', label: 'Transport', icon: '🚌', keywords: 'bus route vehicle driver van' },
      { id: 'library',   label: 'Library',   icon: '📚', keywords: 'books issue return fine' },
    ],
  },
  {
    group: 'MANAGEMENT',
    items: [
      { id: 'reports',     label: 'Reports',      icon: '📊' },
      { id: 'checklist',   label: 'Checklist',    icon: '✅' },
      { id: 'missionsainik', label: 'Mission Sainik', icon: '🎖️' },
      { id: 'missionfoundation', label: 'Mission Foundation', icon: '🚀' },
      { id: 'navodayamayek', label: 'Navodaya Mayek Workspace', icon: '🪷' },
      { id: 'designstudio', label: 'Design Studio', icon: '🎨' },
      { id: 'adminhub',    label: 'Admin & System', icon: '🔐' },
    ],
  },
  {
    group: 'HELP',
    items: [
      { id: 'help', label: 'Help & Training', icon: '📖' },
    ],
  },
]

// hub entries carry their tabs' names as search keywords
MODULE_HUBS.forEach(h => { const it = ALL_GROUPS.flatMap(g => g.items).find(i => i.id === h.id); if (it) it.keywords = h.keywords })
const ALL_ITEMS = ALL_GROUPS.flatMap(g => g.items)
// Modules that now live inside HR: module id (and permission key) → HR section
const HR_SECTIONS = { staff: 'staffdir', timetable: 'timetable', leave: 'leavedesk', notice: 'notice' }
// HR and the hubs show in the menu when the user may open at least one of their sections
function addContainers(set) {
  if (Object.keys(HR_SECTIONS).some(k => set.has(k))) set.add('hr')
  MODULE_HUBS.forEach(h => { if (visibleHubTabs(h, k => set.has(k), false).length) set.add(h.id) })
  return set
}
const LEARNING_LABELS = { studymaterial: 'Study Materials', teachingaids: 'Teaching Aids', studylockers: 'Study Lockers', questionbank: 'Question Bank', questionbankviewer: 'Question Bank Viewer', modelsets: 'Model Sets', setmaker: 'Model Set Maker', classmaterial: 'Class Material' }
const readRecents = () => { try { return JSON.parse(localStorage.getItem('gnsi_nav_recents') || '[]') } catch { return [] } }
const navMatches = (item, q) => !q || item.label.toLowerCase().includes(q) || !!item.keywords?.includes(q)

const BADGES = {
  fees:   { count: 3, color: '#fcd34d', bg: '#78350f' },
  leave:  { count: 2, color: '#fcd34d', bg: '#78350f' },
  notice: { count: 5, color: '#fcd34d', bg: '#78350f' },
}

const FULL_CRUD = { read: true,  add: true,  edit: true,  delete: true  }
const NO_CRUD   = { read: false, add: false, edit: false, delete: false }

function buildPermMap(rows) {
  const map = {}
  ;(rows || []).forEach(r => {
    map[r.module_key] = {
      read:   r.can_read   ?? r.allowed ?? false,
      add:    r.can_add    ?? false,
      edit:   r.can_edit   ?? false,
      delete: r.can_delete ?? false,
    }
  })
  return map
}

function getModulePerms(permMap, moduleKey, isAdmin) {
  if (isAdmin) return FULL_CRUD
  return permMap[moduleKey] ?? NO_CRUD
}

// ─────────────────────────────────────────────────────────────
//  FIX 2: Login attempt rate limiting
// ─────────────────────────────────────────────────────────────
const LOGIN_ATTEMPTS_KEY = 'gnsi_login_attempts'
const LOGIN_LOCKOUT_KEY  = 'gnsi_login_lockout'
// Max attempts and lockout length come from System Settings → Security
// (defaults 5 attempts, 5 minutes).

function checkLoginLock() {
  try {
    const lockUntil = parseInt(localStorage.getItem(LOGIN_LOCKOUT_KEY) || '0')
    if (Date.now() < lockUntil) return { locked: true, until: lockUntil }
    return { locked: false }
  } catch { return { locked: false } }
}

function recordLoginAttempt() {
  try {
    const attempts = parseInt(localStorage.getItem(LOGIN_ATTEMPTS_KEY) || '0') + 1
    localStorage.setItem(LOGIN_ATTEMPTS_KEY, String(attempts))
    const { maxAttempts, lockoutMs } = loginPolicy()
    if (attempts >= maxAttempts) {
      const until = Date.now() + lockoutMs
      localStorage.setItem(LOGIN_LOCKOUT_KEY, String(until))
      localStorage.setItem(LOGIN_ATTEMPTS_KEY, '0')
      return { locked: true, until }
    }
    return { locked: false, attempts }
  } catch { return { locked: false } }
}

function clearLoginAttempts() {
  try {
    localStorage.removeItem(LOGIN_ATTEMPTS_KEY)
    localStorage.removeItem(LOGIN_LOCKOUT_KEY)
  } catch {}
}

const D = {
  // Premium navy + brass-gold shell (matches website, portal and login)
  // Sidebar and accent colours follow System Settings → Appearance when set.
  get bg() { return sysValue('sidebar_color') || '#0B1E3D' },
  bgDeep:       '#081629',
  bgSurface:    '#132B52',
  bgHover:      'rgba(255,255,255,0.06)',
  bgActive:     'rgba(201,162,75,0.14)',
  border:       'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.14)',
  get accent() { return sysValue('accent_color') || '#C9A24B' },
  accentLight:  '#E2C57E',
  accentGlow:   'rgba(201,162,75,0.14)',
  accentBorder: 'rgba(226,197,126,0.38)',
  textPrimary:  '#F5F1E6',
  textSecondary:'#B9C3D6',
  textMuted:    '#8E9AB2',
  textFaint:    '#65728C',
  green:        '#22c55e',
}
const UI_FONT = "'Inter','Segoe UI',system-ui,sans-serif"
const SERIF_FONT = "'Playfair Display','Source Serif 4',Georgia,serif"

const LS = {
  get: (k, fb) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb } catch { return fb } },
  set: (k, v)  => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} },
}

const SIDEBAR_FULL = 262
const SIDEBAR_MINI = 62

// ─────────────────────────────────────────────────────────────
//  FIX 4: Mobile drawer stacking
// ─────────────────────────────────────────────────────────────
// Module screens use sticky/fixed tab bars and floating buttons with
// their own (often very high) z-index values. Because those elements
// sat in the root stacking context alongside the mobile drawer (z 299),
// any with a higher z-index painted over the open sidebar.
//
// While the drawer is open, Sidebar adds DRAWER_OPEN_CLASS to <body>,
// and the rule below turns <main> into an isolated stacking context at
// z-index 0 — so nothing inside any module can rise above the drawer or
// its backdrop, whatever z-index it uses. It's applied ONLY while the
// drawer is open, so module modals/overlays behave exactly as before at
// all other times (they still sit above the top bar / desktop sidebar).
const DRAWER_OPEN_CLASS = 'gnsi-drawer-open'
// One type system on every module screen: older modules name their own fonts inline
// (Playfair, Source Serif, Iowan for titles; Inter, DM Sans, Outfit for text). Inside
// the app's content area those map to the portal's Fraunces / Plus Jakarta Sans, so
// every module reads the same on phone and desktop. Print windows are separate
// documents and keep their own fonts.
const SERIF_UI = "'Fraunces','Playfair Display',Georgia,serif"
const SANS_UI = "'Plus Jakarta Sans','Inter',system-ui,sans-serif"
const SHELL_CSS = `
main.app-content [style*="Playfair Display"], main.app-content [style*="Source Serif"], main.app-content [style*="Iowan Old Style"] { font-family: ${SERIF_UI} !important; }
main.app-content [style*="font-family: Inter"], main.app-content [style*="'Inter'"],
main.app-content [style*="DM Sans"], main.app-content [style*="Outfit"] { font-family: ${SANS_UI} !important; }
body.${DRAWER_OPEN_CLASS} main.app-content {
  position: relative;
  z-index: 0;
  isolation: isolate;
}
`

function useIsMobile() {
  const [mobile, setMobile] = useState(() => window.innerWidth <= 768)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)')
    const h = e => setMobile(e.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [])
  return mobile
}

function CollapsedNav({ activePage, onNavigate, allowedModules }) {
  return (
    <nav style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '6px 0',
      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, scrollbarWidth: 'none' }}>
      {ALL_ITEMS.filter(i => allowedModules.has(i.id)).map(item => {
        const isActive = activePage === item.id
        const badge = BADGES[item.id]
        return (
          <button key={item.id} onClick={() => onNavigate(item.id)} title={item.label}
            style={{ width: 44, height: 40, borderRadius: 9, flexShrink: 0,
              border: isActive ? `1px solid ${D.accentBorder}` : '1px solid transparent',
              background: isActive ? D.bgActive : 'transparent',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 18, position: 'relative', transition: 'all .12s' }}
            onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = D.bgHover }}
            onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent' }}>
            <AppIcon id={item.id} size={30} />
            {isActive && <span style={{ position: 'absolute', left: 0, top: '50%', transform: 'translateY(-50%)', width: 3, height: 16, borderRadius: '0 3px 3px 0', background: D.accent }} />}
            {badge && <span style={{ position: 'absolute', top: 4, right: 4, width: 7, height: 7, borderRadius: '50%', background: D.accent, border: `1.5px solid ${D.bg}` }} />}
          </button>
        )
      })}
    </nav>
  )
}

function NavItem({ item, isActive, onClick, onPin, isPinned, compact = false }) {
  const badge = BADGES[item.id]
  const [hov, setHov] = useState(false)
  const [pinHov, setPinHov] = useState(false)
  return (
    <div style={{ position: 'relative' }} onMouseEnter={() => setHov(true)} onMouseLeave={() => { setHov(false); setPinHov(false) }}>
      <button onClick={onClick} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: compact ? '5px 10px 5px 12px' : '7px 10px 7px 14px', borderRadius: 8, marginBottom: 1, border: isActive ? `1px solid ${D.accentBorder}` : `1px solid ${hov ? D.border : 'transparent'}`, cursor: 'pointer', textAlign: 'left', fontSize: compact ? 12.5 : 13.5, fontWeight: isActive ? 600 : 400, background: isActive ? `linear-gradient(90deg, rgba(201,162,75,0.20) 0%, rgba(201,162,75,0.04) 100%)` : hov ? D.bgHover : 'transparent', color: isActive ? D.accentLight : hov ? D.textPrimary : D.textSecondary, position: 'relative', transition: 'background .12s, border-color .12s, color .12s', fontFamily: UI_FONT }}>
        {isActive && <span style={{ position: 'absolute', left: 0, top: '50%', transform: 'translateY(-50%)', width: 3, height: 20, borderRadius: '0 3px 3px 0', background: D.accent, boxShadow: `0 0 8px ${D.accent}` }} />}
        <span style={{ display: 'flex', flexShrink: 0 }}><AppIcon id={item.id} size={compact ? 24 : 28} /></span>
        <span style={{ flex: 1, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.label}</span>
        {item.core && !compact && <span title="Core module" style={{ fontSize: 8.5, fontWeight: 800, letterSpacing: '.12em', padding: '2px 6px', borderRadius: 99, background: 'linear-gradient(180deg,#e2c57e,#b8923a)', color: '#1a1406', flexShrink: 0 }}>CORE</span>}
        {badge && <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 99, background: badge.bg, color: badge.color, flexShrink: 0 }}>{badge.count}</span>}
        {isPinned && !hov && <span style={{ fontSize: 9, color: D.accent, flexShrink: 0, opacity: 0.6 }}>📌</span>}
      </button>
      {hov && onPin && (
        <button onClick={e => { e.stopPropagation(); onPin(item.id) }} onMouseEnter={() => setPinHov(true)} onMouseLeave={() => setPinHov(false)} title={isPinned ? 'Unpin' : 'Pin to top'} style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', background: pinHov ? D.accentGlow : 'transparent', border: `1px solid ${pinHov ? D.accentBorder : 'transparent'}`, borderRadius: 5, padding: '2px 5px', cursor: 'pointer', fontSize: 11, color: isPinned ? D.accent : D.textFaint, transition: 'all .12s' }}>{isPinned ? '📌' : '📍'}</button>
      )}
    </div>
  )
}

function GroupHeader({ label, collapsed, onToggle, count }) {
  const [hov, setHov] = useState(false)
  return (
    <button onClick={onToggle} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)} style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: '5px 10px 4px 12px', background: hov ? 'rgba(255,255,255,0.03)' : 'transparent', border: 'none', cursor: 'pointer', borderRadius: 6, transition: 'background .1s', marginBottom: 2 }}>
      <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '.11em', color: hov ? D.textMuted : D.textFaint, textTransform: 'uppercase', fontFamily: UI_FONT, flex: 1, textAlign: 'left', transition: 'color .1s' }}>{label}</span>
      {count > 0 && <span style={{ fontSize: 9, color: D.textFaint, background: 'rgba(255,255,255,0.06)', padding: '1px 5px', borderRadius: 99 }}>{count}</span>}
      <span style={{ fontSize: 9, color: D.textFaint, transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)', transition: 'transform .2s', display: 'inline-block' }}>▾</span>
    </button>
  )
}

function PinnedItems({ pins, activePage, onNavigate, onPin }) {
  if (!pins.length) return null
  return (
    <div style={{ marginBottom: 4 }}>
      <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '.11em', color: D.accentBorder, padding: '4px 12px 5px', textTransform: 'uppercase', fontFamily: UI_FONT }}>📌 PINNED</div>
      {pins.map(id => { const item = ALL_ITEMS.find(i => i.id === id); if (!item) return null; return <NavItem key={id} item={item} isActive={activePage === id} onClick={() => onNavigate(id)} onPin={onPin} isPinned compact /> })}
    </div>
  )
}

function RecentItems({ recents, activePage, onNavigate }) {
  if (!recents.length) return null
  return (
    <div style={{ marginBottom: 4 }}>
      <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '.11em', color: D.textFaint, padding: '4px 12px 5px', textTransform: 'uppercase', fontFamily: UI_FONT }}>RECENT</div>
      {recents.map(id => { const item = ALL_ITEMS.find(i => i.id === id); if (!item) return null; return <NavItem key={id} item={item} isActive={activePage === id} onClick={() => onNavigate(id)} compact /> })}
    </div>
  )
}

function LogoutButton({ onLogout }) {
  const [hov, setHov] = useState(false)
  return (
    <button onClick={onLogout} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 9, padding: '8px 12px', borderRadius: 8, border: `1px solid ${hov ? D.accentBorder : D.border}`, cursor: 'pointer', textAlign: 'left', fontSize: 13, fontWeight: 500, background: hov ? D.accentGlow : D.bgSurface, color: hov ? D.accentLight : D.textMuted, transition: 'all .15s', fontFamily: UI_FONT }}>
      <span style={{ fontSize: 14 }}>🚪</span><span>Sign Out</span>
    </button>
  )
}

// Portal title and logo from System Settings → Appearance (default GNSI ERP).
const brandLogo = () => (/^https:\/\//.test(sysValue('logo_url')) ? sysValue('logo_url') : `data:image/png;base64,${LOGO_BASE64}`)
function BrandTitle({ accent }) {
  const title = sysValue('portal_title')
  return title ? <>{title}</> : <>GNSI <span style={{ color: accent }}>ERP</span></>
}

function LogoHeader({ isMobile, onClose, collapsed, onToggleCollapse }) {
  const [hov, setHov] = useState(false)
  return (
    <div style={{ padding: '0 10px 0 14px', height: 60, display: 'flex', alignItems: 'center', gap: collapsed ? 0 : 11, borderBottom: `1px solid ${D.border}`, flexShrink: 0, background: `linear-gradient(90deg, ${D.bgDeep} 0%, ${D.bg} 100%)`, position: 'relative', overflow: 'hidden', justifyContent: collapsed ? 'center' : 'flex-start' }}>
      <div style={{ position: 'absolute', bottom: 0, left: 14, right: 14, height: 1, background: `linear-gradient(90deg, ${D.accent}44, transparent)` }} />
      <img src={brandLogo()} alt="Logo" style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, background: '#fff', boxShadow: `0 0 0 2px ${D.accent}` }} />
      {!collapsed && (
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 17, fontWeight: 700, color: D.textPrimary, lineHeight: 1.1, fontFamily: SERIF_FONT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><BrandTitle accent={D.accentLight} /></div>
          <div style={{ fontSize: 9.5, color: D.textFaint, letterSpacing: '.1em', textTransform: 'uppercase', marginTop: 2, fontFamily: UI_FONT }}>School Management</div>
        </div>
      )}
      {isMobile
        ? <button onClick={onClose} style={{ background: 'rgba(255,255,255,0.06)', border: `1px solid ${D.border}`, borderRadius: 6, cursor: 'pointer', color: D.textMuted, fontSize: 14, lineHeight: 1, padding: '5px 8px', flexShrink: 0 }}>✕</button>
        : <button onClick={onToggleCollapse} title={collapsed ? 'Expand' : 'Collapse'} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)} style={{ flexShrink: 0, marginLeft: collapsed ? 0 : 'auto', background: hov ? D.accentGlow : 'rgba(255,255,255,0.05)', border: `1px solid ${hov ? D.accentBorder : D.border}`, borderRadius: 6, cursor: 'pointer', color: hov ? D.accentLight : D.textMuted, fontSize: 13, lineHeight: 1, padding: '5px 7px', transition: 'all .15s', zIndex: 1 }}>{collapsed ? '»' : '«'}</button>
      }
    </div>
  )
}

function SidebarContent({ activePage, setActivePage, onLogout, currentUser, onNavClick, permMap }) {
  const [search,    setSearch]    = useState('')
  const [collapsed, setCollapsed] = useState(() => LS.get('gnsi_nav_collapsed', {}))
  const [pins,      setPins]      = useState(() => LS.get('gnsi_nav_pins', []))
  const [recents,   setRecents]   = useState(() => LS.get('gnsi_nav_recents', []))
  const searchRef = useRef(null)
  const role    = currentUser?.role || 'Teacher'
  // FIX 1: use unified isAdminRole
  const isAdmin = isAdminRole(role)

  const allowedModules = useMemo(() => {
    if (isAdmin) return new Set(ALL_ITEMS.map(i => i.id))
    const set = new Set(['dashboard', 'formcollection'])
    if (canSeeFaceAttendance(currentUser, isAdmin)) set.add('faceattendance')
    Object.entries(permMap).forEach(([key, crud]) => { if (crud.read) set.add(key) })
    if (canSeeHub(k => hubTabAllowed(k, permMap[k]))) set.add(HUB_ID)
    return addContainers(set)
  }, [permMap, isAdmin, currentUser])

  useEffect(() => {
    const handler = e => { if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); searchRef.current?.focus() } }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const handleNavigate = useCallback((id) => {
    setActivePage(id); onNavClick?.()
    setRecents(prev => { const next = [id, ...prev.filter(r => r !== id)].slice(0, 5); LS.set('gnsi_nav_recents', next); return next })
  }, [setActivePage, onNavClick])

  const handlePin = useCallback((id) => {
    setPins(prev => { const next = prev.includes(id) ? prev.filter(p => p !== id) : [...prev, id]; LS.set('gnsi_nav_pins', next); return next })
  }, [])

  const toggleGroup = (group) => {
    setCollapsed(prev => { const next = { ...prev, [group]: !prev[group] }; LS.set('gnsi_nav_collapsed', next); return next })
  }

  const initials = currentUser?.name ? currentUser.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) : 'US'

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase()
    return ALL_GROUPS.map(g => ({
      ...g,
      items: g.items.filter(i => allowedModules.has(i.id) && !pins.includes(i.id) && navMatches(i, q))
    })).filter(g => g.items.length > 0)
  }, [allowedModules, search, pins])

  const visibleRecents = useMemo(() => recents.filter(id => allowedModules?.has(id) && !pins.includes(id)).slice(0, 4), [recents, allowedModules, pins])
  const totalBadges = Object.values(BADGES).reduce((s, b) => s + b.count, 0)

  return (
    <>
      <div style={{ margin: '10px 10px 0', background: `linear-gradient(135deg, ${D.bgSurface} 0%, rgba(15,40,60,0.8) 100%)`, border: `1px solid ${D.border}`, borderRadius: 10, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0, position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 60, background: `radial-gradient(ellipse at left center, ${D.accentGlow} 0%, transparent 70%)`, pointerEvents: 'none' }} />
        <div style={{ width: 36, height: 36, borderRadius: 9, flexShrink: 0, background: D.accentGlow, border: `1.5px solid ${D.accentBorder}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: D.accentLight, fontFamily: UI_FONT, zIndex: 1 }}>{initials}</div>
        <div style={{ minWidth: 0, flex: 1, zIndex: 1 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: D.textPrimary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.3, fontFamily: UI_FONT }}>{currentUser?.name || 'User'}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 4 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: D.accentGlow, border: `1px solid ${D.accentBorder}`, borderRadius: 4, padding: '2px 7px' }}>
              <span style={{ width: 4, height: 4, borderRadius: '50%', background: D.accent, flexShrink: 0 }} />
              <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: D.accent }}>{role}</span>
            </span>
            {totalBadges > 0 && <span style={{ fontSize: 9.5, fontWeight: 700, color: '#fcd34d', background: '#78350f', padding: '2px 6px', borderRadius: 99 }}>{totalBadges} pending</span>}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, zIndex: 1 }}>
          <div style={{ width: 7, height: 7, borderRadius: '50%', background: D.green, boxShadow: `0 0 6px ${D.green}` }} />
          <span style={{ fontSize: 8, color: D.textFaint }}>online</span>
        </div>
      </div>

      <div style={{ padding: '8px 10px 4px', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, background: D.bgDeep, border: `1px solid ${D.borderStrong}`, borderRadius: 8, padding: '7px 11px' }}>
          <span style={{ fontSize: 12, color: D.textMuted, flexShrink: 0 }}>🔍</span>
          <input ref={searchRef} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search modules…" style={{ flex: 1, background: 'transparent', border: 'none', outline: 'none', fontSize: 13, color: D.textPrimary, fontFamily: UI_FONT }} />
          {search ? <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: D.textMuted, fontSize: 12, padding: 0, lineHeight: 1 }}>✕</button> : <span style={{ fontSize: 10, color: D.textFaint, background: 'rgba(255,255,255,0.07)', border: `1px solid ${D.border}`, borderRadius: 4, padding: '2px 5px', fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", flexShrink: 0 }}>/</span>}
        </div>
      </div>

      <nav style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '4px 8px 8px', scrollbarWidth: 'thin', scrollbarColor: `${D.border} transparent` }}>
        {!search && <PinnedItems pins={pins} activePage={activePage} onNavigate={handleNavigate} onPin={handlePin} />}
        {!search && visibleRecents.length > 0 && (<><RecentItems recents={visibleRecents} activePage={activePage} onNavigate={handleNavigate} /><div style={{ height: 1, background: D.border, margin: '6px 4px 10px' }} /></>)}
        {filteredGroups.length === 0 && <div style={{ padding: '24px 12px', textAlign: 'center', color: D.textFaint, fontSize: 12 }}>No modules found</div>}
        {filteredGroups.map((grp, gi) => {
          const isCollapsed = !!collapsed[grp.group] && !search
          return (
            <div key={grp.group} style={{ marginBottom: 2 }}>
              {gi > 0 && <div style={{ height: 1, background: D.border, margin: '4px 4px 8px' }} />}
              <GroupHeader label={grp.group} collapsed={isCollapsed} count={grp.items.length} onToggle={() => toggleGroup(grp.group)} />
              {!isCollapsed && grp.items.map(item => <NavItem key={item.id} item={item} isActive={activePage === item.id} onClick={() => handleNavigate(item.id)} onPin={handlePin} isPinned={pins.includes(item.id)} />)}
            </div>
          )
        })}
      </nav>

      <div style={{ padding: '8px 8px 12px', borderTop: `1px solid ${D.border}`, flexShrink: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 10px 7px' }}>
          <span style={{ fontSize: 10, color: D.textFaint }}><span style={{ background: 'rgba(255,255,255,0.07)', border: `1px solid ${D.border}`, borderRadius: 3, padding: '1px 4px', fontFamily: "'IBM Plex Mono','SF Mono',Menlo,monospace", fontSize: 9 }}>/</span>{' '}to search</span>
          <span style={{ fontSize: 10, color: D.textFaint }}>v2.2 · © {new Date().getFullYear()} GNSI</span>
        </div>
        <LogoutButton onLogout={onLogout} />
      </div>
    </>
  )
}

function MiniLogout({ onLogout }) {
  const [hov, setHov] = useState(false)
  return (
    <div style={{ padding: '8px 0 12px', borderTop: `1px solid ${D.border}`, display: 'flex', justifyContent: 'center' }}>
      <button onClick={onLogout} title="Sign Out" onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)} style={{ width: 40, height: 36, borderRadius: 8, border: `1px solid ${hov ? D.accentBorder : D.border}`, cursor: 'pointer', background: hov ? D.accentGlow : D.bgSurface, color: hov ? D.accentLight : D.textMuted, fontSize: 16, transition: 'all .15s', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🚪</button>
    </div>
  )
}

function Sidebar({ activePage, setActivePage, onLogout, currentUser, permMap, collapsed, onToggleCollapse, onBackToMenu }) {
  const isMobile    = useIsMobile()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const totalBadges = Object.values(BADGES).reduce((s, b) => s + b.count, 0)
  // FIX 1: unified admin check
  const isAdmin = isAdminRole(currentUser?.role)

  const allowedModules = useMemo(() => {
    if (isAdmin) return new Set(ALL_ITEMS.map(i => i.id))
    const set = new Set(['dashboard', 'formcollection'])
    if (canSeeFaceAttendance(currentUser, isAdmin)) set.add('faceattendance')
    Object.entries(permMap).forEach(([key, crud]) => { if (crud.read) set.add(key) })
    if (canSeeHub(k => hubTabAllowed(k, permMap[k]))) set.add(HUB_ID)
    return addContainers(set)
  }, [permMap, isAdmin, currentUser])

  useEffect(() => { setDrawerOpen(false) }, [activePage])
  // Close the drawer if the viewport grows past the mobile breakpoint
  // while it's open, so the body lock/class don't get stuck on desktop.
  useEffect(() => { if (!isMobile) setDrawerOpen(false) }, [isMobile])
  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : ''
    // FIX 4: isolate <main> while the drawer is open (see SHELL_CSS)
    document.body.classList.toggle(DRAWER_OPEN_CLASS, drawerOpen)
    return () => {
      document.body.style.overflow = ''
      document.body.classList.remove(DRAWER_OPEN_CLASS)
    }
  }, [drawerOpen])

  const sidebarStyles = {
    background: 'linear-gradient(180deg, #0B1E3D 0%, #0A1A35 55%, #081629 100%)', display: 'flex', flexDirection: 'column',
    fontFamily: UI_FONT,
    borderRight: '1px solid rgba(226,197,126,0.18)',
    boxShadow: '6px 0 24px rgba(8,22,41,0.18)',
  }

  if (!isMobile) {
    const w = collapsed ? SIDEBAR_MINI : SIDEBAR_FULL
    return (
      <div style={{ ...sidebarStyles, width: w, height: '100vh', position: 'fixed', left: 0, top: 0, zIndex: 100, overflow: 'hidden', transition: 'width 0.22s cubic-bezier(0.4,0,0.2,1)' }}>
        <LogoHeader isMobile={false} collapsed={collapsed} onToggleCollapse={onToggleCollapse} />
        {collapsed
          ? <><CollapsedNav activePage={activePage} onNavigate={setActivePage} allowedModules={allowedModules} /><MiniLogout onLogout={onLogout} /></>
          : <SidebarContent activePage={activePage} setActivePage={setActivePage} onLogout={onLogout} currentUser={currentUser} permMap={permMap} />
        }
      </div>
    )
  }

  return (
    <>
      <div className={onBackToMenu && activePage !== 'missionsainik' && activePage !== 'missionfoundation' ? 'mtb-chip-on' : undefined} style={{ position: 'fixed', top: 0, left: 0, right: 0, height: 56, background: `linear-gradient(90deg,${D.bg},#132B52)`, borderBottom: `2px solid ${D.accent}`, boxShadow: '0 6px 18px rgba(8,22,41,0.25)', display: 'flex', alignItems: 'center', gap: 10, padding: '0 12px', zIndex: 200 }}>
        <button onClick={() => setDrawerOpen(true)} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 5, padding: 4, position: 'relative', flexShrink: 0 }}>
          {[0,1,2].map(i => <span key={i} style={{ display: 'block', width: 22, height: 2, borderRadius: 2, background: D.textMuted }} />)}
          {totalBadges > 0 && <span style={{ position: 'absolute', top: 0, right: 0, width: 8, height: 8, borderRadius: '50%', background: D.accent, border: `1.5px solid ${D.bg}` }} />}
        </button>
        {onBackToMenu && (
          <button onClick={onBackToMenu} aria-label="Back to the main menu" title="Back to the main menu" style={{ background: D.accentGlow, border: `1px solid ${D.accentBorder}`, borderRadius: 8, padding: '6px 10px', cursor: 'pointer', color: D.accentLight, fontSize: 12, fontWeight: 700, flexShrink: 0 }}>← Menu</button>
        )}
        {/* On a phone the module name takes the brand's place — both do not fit beside the buttons. */}
        <style>{`@media (max-width:520px){.mtb-chip-on .mtb-brand{display:none!important}.mtb-chip{flex:1 1 0;min-width:0;max-width:none!important}}`}</style>
        <img className="mtb-brand" src={brandLogo()} alt="Logo" style={{ width: 30, height: 30, borderRadius: 7, objectFit: 'cover', flexShrink: 0 }} />
        <div className="mtb-brand" style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: D.textPrimary, lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><BrandTitle accent={D.accent} /></div>
          <div style={{ fontSize: 9, color: D.textFaint, textTransform: 'uppercase', letterSpacing: '.07em', whiteSpace: 'nowrap' }}>School Management</div>
        </div>
        {activePage !== 'missionsainik' && activePage !== 'missionfoundation' && <div className="mtb-chip" style={{ fontSize: 11, color: D.accentLight, fontWeight: 600, background: D.accentGlow, border: `1px solid ${D.accentBorder}`, borderRadius: 6, padding: '3px 8px', maxWidth: 80, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexShrink: 0 }}>
          <span style={{ display: 'inline-flex', verticalAlign: 'middle', marginRight: 6 }}><NavIcon id={activePage} size={14} /></span>{ALL_ITEMS.find(i => i.id === activePage)?.label || activePage}
        </div>}
        <button type="button" onClick={e => refreshModule(e)} aria-label="Refresh this module" title="Refresh this module" style={{ background: D.accentGlow, border: `1px solid ${D.accentBorder}`, borderRadius: 8, padding: '6px 9px', cursor: 'pointer', color: D.accentLight, fontSize: 16, flexShrink: 0, lineHeight: 1 }}>⟳</button>
        <button type="button" onClick={openPalette} aria-label="Go to a module or action" title="Go to…" style={{ background: D.accentGlow, border: `1px solid ${D.accentBorder}`, borderRadius: 8, padding: '6px 8px', cursor: 'pointer', color: D.accentLight, flexShrink: 0, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><NavIcon id="search" size={18} /></button>
        <button onClick={onLogout} style={{ background: 'rgba(220,38,38,.12)', border: '1px solid rgba(220,38,38,.25)', borderRadius: 8, padding: '7px 10px', cursor: 'pointer', color: '#fca5a5', fontSize: 16, flexShrink: 0, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>🚪</button>
      </div>
      {/* Phone menu — payments-app style home screen of module icons */}
      <MobileNavHome
        open={drawerOpen} onClose={() => setDrawerOpen(false)}
        groups={ALL_GROUPS} allowedModules={allowedModules} activePage={activePage}
        onNavigate={setActivePage} badges={BADGES} currentUser={currentUser} onLogout={onLogout}
        logoSrc={brandLogo()}
      />
    </>
  )
}

const fmt = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)

function StatCard({ icon, label, value, sub, trend, accent }) {
  const accents = {
    blue:   { bg: '#eff6ff', border: '#1e3a5f', text: '#1e3a5f' },
    green:  { bg: '#dcfce7', border: '#16a34a', text: '#16a34a' },
    amber:  { bg: '#fef9c3', border: '#b45309', text: '#b45309' },
    purple: { bg: '#f3e8ff', border: '#7c3aed', text: '#7c3aed' },
    pink:   { bg: '#fce7f3', border: '#db2777', text: '#db2777' },
    cyan:   { bg: '#e0f2fe', border: '#0891b2', text: '#0891b2' },
    teal:   { bg: '#ccfbf1', border: '#0d9488', text: '#0d9488' },
    orange: { bg: '#ffedd5', border: '#ea580c', text: '#ea580c' },
    indigo: { bg: '#e0e7ff', border: '#4f46e5', text: '#4f46e5' },
  }
  const c = accents[accent] || accents.blue
  return (
    <div style={{ background: c.bg, borderRadius: 10, padding: '11px 14px', borderLeft: `3px solid ${c.border}`, display: 'flex', flexDirection: 'column', gap: 2, transition: 'transform .15s' }}
      onMouseEnter={e => e.currentTarget.style.transform = 'translateY(-2px)'}
      onMouseLeave={e => e.currentTarget.style.transform = ''}>
      <div style={{ fontSize: 18 }}>{icon}</div>
      <p style={{ fontSize: 10, color: c.text, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em', margin: 0 }}>{label}</p>
      <h2 style={{ fontSize: 20, fontWeight: 800, color: c.text, margin: 0, lineHeight: 1.1 }}>{value}</h2>
      <p style={{ fontSize: 11, color: '#64748b', margin: 0 }}>{sub}</p>
      {trend !== undefined && (
        <div style={{ marginTop: 4 }}>
          <div style={{ height: 3, background: '#fff', borderRadius: 99, overflow: 'hidden' }}><div style={{ width: `${trend}%`, height: '100%', background: c.border, borderRadius: 99 }} /></div>
          <p style={{ fontSize: 9, color: c.text, marginTop: 2 }}>{trend}% of target</p>
        </div>
      )}
    </div>
  )
}

function AccessDenied() {
  return (
    <div style={{ padding: 48, display: 'flex', justifyContent: 'center' }}>
      <div style={{ background: '#fff', border: '1px solid #E8E1D0', borderRadius: 20, padding: '36px 32px', textAlign: 'center', maxWidth: 420, boxShadow: '0 18px 40px rgba(11,30,61,.08)' }}>
        <div style={{ width: 64, height: 64, borderRadius: '50%', margin: '0 auto 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28, background: '#FDF2F3', border: '1px solid #F3C6CD' }}>🔒</div>
        <h2 style={{ color: '#0B1E3D', fontFamily: SERIF_FONT, margin: '0 0 6px' }}>Access restricted</h2>
        <p style={{ color: '#7A8398', margin: 0, fontSize: 13.5 }}>You don't have permission to open this module. Ask an admin if you need it.</p>
      </div>
    </div>
  )
}

// Every login ends automatically 24 hours after it started (hard limit —
// using the ERP does not extend it). Staff must log in again.
const SESSION_MAX_MS = 24 * 60 * 60 * 1000

function AppInner() {
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const s = localStorage.getItem('gnsi_session')
      if (!s) return null
      const p = JSON.parse(s)
      if (p.expiry < Date.now()) { localStorage.removeItem('gnsi_session'); supabase.auth.signOut().catch(() => {}); return null }
      return p.user
    } catch { return null }
  })
  const [active,           setActiveRaw]        = useState(() => {
    // Public, unauthenticated pages must resolve correctly on a cold page
    // load (no prior in-app navigation) — e.g. a QR code, a shared link, or
    // a Chromecast/Android TV opening this URL directly via the
    // Presentation API for cast-receiver. Everything else still defaults
    // to 'dashboard' and is reached via in-app setActive(...) calls only.
    const path = window.location.pathname.replace(/^\/+|\/+$/g, '')
    const publicPages = ['student-leave', 'verify', 'cast-receiver', 'store', 'exam-registration', 'admit-card', 'apply', 'apply-status', 'exam', 'prospectus']
    // 'store' is deliberately both the public storefront route (cold load,
    // no session) and the staff-side nav item id (POS module, logged in).
    // Only take the public branch on a genuine cold load with no session —
    // once logged in, 'store' in `active` always means the staff module,
    // handled via moduleMap below, never StorePublic.
    if (publicPages.includes(path)) {
      if (path === 'store') {
        try {
          const s = localStorage.getItem('gnsi_session')
          if (s && JSON.parse(s).expiry > Date.now()) return 'dashboard'
        } catch {}
      }
      return path
    }
    // Shared fee-ledger link (…/?ledger=<GCC>) opens that student's ledger.
    if (ledgerGccFromUrl()) return 'studentfeeledger'
    // A reload (refresh button, pull-to-refresh, browser reload) opens the module that was open, while still signed in.
    try {
      const sess = JSON.parse(localStorage.getItem('gnsi_session') || 'null'), last = JSON.parse(sessionStorage.getItem('gnsi_open') || 'null')
      if (sess?.expiry > Date.now() && last?.active) return last.active
    } catch { /* storage unavailable */ }
    return 'dashboard'
  })
  // Learning Hub: the five academic-content modules are tabs of one page. Any
  // navigation to one of their old ids ('questionbank', 'entrance', …) opens the
  // hub on that tab, so existing links and deep links keep working.
  const lastOpen = (() => { try { return JSON.parse(sessionStorage.getItem('gnsi_open') || 'null') || {} } catch { return {} } })()
  const [hubTab, setHubTab] = useState(() => (HUB_TABS.includes(lastOpen.hubTab) ? lastOpen.hubTab : HUB_TABS[0]))
  // hubHome: the hub opens on its home screen from the menu, but straight on a tab for deep links
  const [hubHome, setHubHome] = useState(() => lastOpen.hubHome ?? true)
  // HR: Staff, Time Table, Leave and Notice are its sections; links to those old modules open them there.
  const [hrSection, setHrSection] = useState(() => lastOpen.hrSection ?? null)
  // Form Collection module: 'forms' or 'entrance' (the Entrance Exam tab)
  const [fcTab, setFcTab] = useState(() => (lastOpen.fcTab === 'entrance' ? 'entrance' : 'forms'))
  // Module hubs (moduleHubs.js): the open tab of each; links to a tab's old module id open it there
  const [hubSections, setHubSections] = useState(() => lastOpen.hubSections || {})
  useEffect(() => { try { sessionStorage.setItem('gnsi_open', JSON.stringify({ active, hubTab, hubHome, hrSection, hubSections, fcTab })) } catch { /* storage unavailable */ } }, [active, hubTab, hubHome, hrSection, hubSections, fcTab])
  // Soft refresh: remount the open module so it loads its data again (refresh buttons and pull-to-refresh).
  const [reloadKey, setReloadKey] = useState(0)
  // The open screen loads again when the secure database session arrives or changes user (a first login, or a session that was
  // still being restored / refreshed when the screen first asked for its data and so got nothing back).
  const [authEpoch, setAuthEpoch] = useState(0)
  useEffect(() => {
    let lastUser, started = Date.now()
    supabase.auth.getSession().then(({ data }) => { if (lastUser === undefined) lastUser = data?.session?.user?.id || null }).catch(() => {})
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      const uid = session?.user?.id || null
      const changed = lastUser !== undefined && uid && uid !== lastUser
      lastUser = uid
      if (changed && Date.now() - started > 800) setTimeout(() => setAuthEpoch(n => n + 1), 0)   // outside the auth callback
    })
    return () => sub?.subscription?.unsubscribe?.()
  }, [])
  // Live student changes from other devices reach every open screen (needs migration 20270121_students_realtime.sql).
  useEffect(() => { if (!currentUser) return; return startStudentsSyncBridge(supabase) }, [currentUser])
  useEffect(() => { const on = () => setReloadKey(k => k + 1); window.addEventListener('gnsi:refresh', on); return () => window.removeEventListener('gnsi:refresh', on) }, [])
  const setActive = useCallback(id => {
    if (isHubTab(id)) { setHubTab(id); setHubHome(false); setActiveRaw(HUB_ID) }
    // Entrance Exam lives inside the Form Collection module (its second tab); old links to 'entrance' open it there.
    else if (id === 'entrance') { setFcTab('entrance'); setActiveRaw('formcollection') }
    else if (HR_SECTIONS[id]) { setHrSection(HR_SECTIONS[id]); setActiveRaw('hr') }
    else if (HUB_OF[id]) { setHubSections(s => ({ ...s, [HUB_OF[id]]: id })); setActiveRaw(HUB_OF[id]) }
    else {
      if (id === HUB_ID) setHubHome(true)
      if (id === 'formcollection') setFcTab('forms')
      if (id === 'hr') setHrSection(null)
      if (HUB_BY_ID[id]) setHubSections(s => ({ ...s, [id]: null }))
      setActiveRaw(id)
    }
  }, [])
  // "Open ledger" links anywhere in the app (ledgerLink.js) switch here.
  useEffect(() => {
    const open = () => setActive('studentfeeledger')
    window.addEventListener(OPEN_LEDGER_EVENT, open)
    return () => window.removeEventListener(OPEN_LEDGER_EVENT, open)
  }, [setActive])
  // Teaching hub links (StudyMaterialBridge.openChapterIn) name hub targets
  // rather than pages: 'hub' / 'logs' / 'syllabusmgr' live inside Teaching.
  const navigateTo = useCallback(id => setActive(({ hub: 'teaching', logs: 'teaching', syllabusmgr: 'teaching' })[id] || id), [setActive])
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => LS.get('gnsi_sidebar_collapsed', false))
  // While a module is open the sidebar tucks into its icon rail so the module gets the room; the main
  // menu keeps the width the user chose. Toggling inside a module is temporary (reset when you go back
  // or open the next module from the menu).
  const inModule = active !== 'dashboard'
  const [railOverride, setRailOverride] = useState(null)
  useEffect(() => { setRailOverride(null) }, [inModule])
  const railCollapsed = railOverride ?? (inModule ? true : sidebarCollapsed)
  // /staff-login opens the staff sign-in screen directly (linked from the landing header, menu and pop-up)
  const [showLogin,        setShowLogin]        = useState(() => window.location.pathname.replace(/^\/+|\/+$/g, '') === 'staff-login')
  const [permMap,          setPermMap]          = useState({})
  const [permLoading,      setPermLoading]      = useState(false)
  const isMobile = useIsMobile()
  // System Settings drive branding, security and defaults across the
  // portal; re-render when an admin saves them, and refresh on each login.
  const sysSettings = useSystemSettings()
  useEffect(() => { loadSystemSettings() }, [currentUser?.username])
  const portalTitle = sysSettings.portal_title?.trim()
  useEffect(() => {
    if (!currentUser || !portalTitle) return
    const prev = document.title
    document.title = portalTitle
    return () => { document.title = prev }
  }, [currentUser, portalTitle])
  const [sharedStaff, setSharedStaff] = useState([])
  // FIX 1: unified admin check — and the database must agree (a login edited in the browser is not an admin).
  const isAdmin = useVerifiedAdmin(isAdminRole(currentUser?.role))

  // Background cross-module mismatch scan — runs hourly while any admin
  // has the portal open, independent of which tab they're viewing. Only
  // pushes a notification for NEWLY detected issues (mismatchLog.js
  // dedupes against student_mismatch_log), so this can't spam admins by
  // re-flagging something already open from a previous scan. See
  // mismatchScanner.js / mismatchDetector.js / mismatchLog.js.
  useMismatchAutoScan({ enabled: !!currentUser && isAdmin, intervalMinutes: 24 * 60 })

  useEffect(() => { LS.set('gnsi_sidebar_collapsed', sidebarCollapsed) }, [sidebarCollapsed])

  // Full screen for the whole portal (works for every module). Entering full screen
  // opens the sidebar with every module visible, and leaving restores its previous width.
  const [isFs, setIsFs] = useState(false)
  const fsPrevCollapsed = useRef(null)
  useEffect(() => {
    const onFs = () => {
      const on = !!document.fullscreenElement
      setIsFs(on)
      if (on) { setSidebarCollapsed(c => { fsPrevCollapsed.current = c; return false }); setRailOverride(false) }
      else { if (fsPrevCollapsed.current !== null) { setSidebarCollapsed(fsPrevCollapsed.current); fsPrevCollapsed.current = null }; setRailOverride(null) }
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {})
    else document.documentElement.requestFullscreen?.().catch(() => {})
  }, [])
  useEffect(() => {
    const onKey = e => { if (e.key === 'F11' && document.documentElement.requestFullscreen) { e.preventDefault(); toggleFullscreen() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleFullscreen])

  const sidebarW = isMobile ? 0 : (railCollapsed ? SIDEBAR_MINI : SIDEBAR_FULL)

  const fetchSharedStaff = useCallback(async () => {
    const columns = isAdmin ? '*' : 'id, name, designation, department, role, phone, joining_date, status'
    const { data } = await supabase.from('staff_profiles').select(columns).order('name')
    if (data) setSharedStaff(data)
  }, [currentUser?.role])

  useEffect(() => { if (currentUser) fetchSharedStaff() }, [currentUser])

  // Role permissions, then this user's own overrides (Admin → Overrides) on
  // top — an override replaces the role's access for that module until it
  // expires. The overrides table is optional: if it can't be read the role
  // permissions stand alone.
  // After login the whole app waits on this ("Loading your workspace…"). It must always finish: a request that fails or never answers used to
  // leave that splash on screen for ever. Now each lookup has a time limit, a failure keeps access closed (nothing is granted), and the
  // screen is always released.
  const permCall = useRef(0)
  const [enforceCrud, setEnforceCrud] = useState(false)
  useEffect(() => {
    if (!currentUser) return
    let live = true
    Promise.resolve(supabase.from('system_settings').select('value').eq('key', ENFORCE_KEY).maybeSingle()).then(({ data }) => { if (live) setEnforceCrud(crudIsOn(data?.value)) }).catch(() => {})
    return () => { live = false }
  }, [currentUser])
  const withLimit = (p, ms) => Promise.race([Promise.resolve(p), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])
  const loadPermissions = async (role, userId = currentUser?.id) => {
    if (isAdminRole(role)) { setPermMap({}); return }
    const call = ++permCall.current
    setPermLoading(true)
    try {
      const [{ data }, ov] = await withLimit(Promise.all([
        supabase.from('role_permissions').select('module_key, allowed, can_read, can_add, can_edit, can_delete').eq('role', role),
        userId != null && userId !== 'admin'
          ? supabase.from('user_module_overrides').select('module_key, allowed, can_read, can_add, can_edit, can_delete, expires_at').eq('user_id', userId)
          : Promise.resolve({ data: [] }),
      ]), 15000)
      if (call !== permCall.current) return                       // a newer load is in charge
      const now = Date.now()
      const live = (ov?.data || []).filter(o => !o.expires_at || new Date(o.expires_at).getTime() > now)
      setPermMap({ ...buildPermMap(data), ...buildPermMap(live) })
    } catch (e) {
      if (call === permCall.current) console.warn('Could not load permissions:', e?.message || e)
    } finally {
      if (call === permCall.current) setPermLoading(false)
    }
  }

  const handleLogin = async (user) => {
    // FIX 2: clear lockout on successful login
    clearLoginAttempts()
    // The hardcoded VITE_ADMIN_USERNAME login (see Login.jsx) has id:
    // 'admin' — a literal string, not a real portal_users row id — and
    // already resolves its own staff_profile_id before calling onLogin.
    // Re-querying portal_users by that fake id here would always return
    // no row and silently overwrite a real staff_profile_id back to null,
    // which is exactly what was happening: this line clobbered the fix
    // in Login.jsx on every single login. Only do the portal_users
    // lookup for real numeric-id logins that didn't already resolve one.
    let staffProfileId = user.staff_profile_id ?? null
    if (staffProfileId == null && typeof user.id === 'number') {
      // best effort, with a time limit: a slow or failing lookup must never stop a successful login from opening the app
      try {
        const { data } = await withLimit(supabase.from('portal_users').select('staff_profile_id').eq('id', user.id).maybeSingle(), 6000)
        staffProfileId = data?.staff_profile_id ?? null
      } catch (e) { console.warn('Could not look up the staff profile:', e?.message || e) }
    }
    const enriched = { ...user, staff_profile_id: staffProfileId }
    localStorage.setItem('gnsi_session', JSON.stringify({ user: enriched, expiry: Date.now() + SESSION_MAX_MS, loginAt: Date.now() }))
    if (!isAdminRole(user.role)) setPermLoading(true)          // show the loading screen from the first frame; the effect below clears it
    setCurrentUser(enriched); setActive(ledgerGccFromUrl() ? 'studentfeeledger' : 'dashboard')   // permissions load from the effect on currentUser
  }

  const handleLogout = () => {
    localStorage.removeItem('gnsi_session')
    // End the Supabase Auth session too (Security Phase 1)
    supabase.auth.signOut().catch(() => {})
    try { sessionStorage.removeItem('gnsi_open') } catch { /* storage unavailable */ }
    setCurrentUser(null); setActive('dashboard'); setPermMap({})
  }

  // Don't trust the role stored in the browser: anyone can edit localStorage and make themselves "Admin". Once a secure
  // session exists, ask the database for the real role of this login (qbank_actor_role) and use that everywhere.
  // When the database can't tell (no session, function missing, offline) the stored role stays; the database still
  // checks every protected write on its own.
  useEffect(() => {
    if (!currentUser?.username) return undefined
    let live = true
    supabase.auth.getSession()
      .then(({ data }) => (data?.session ? supabase.rpc('qbank_actor_role') : null))
      .then(r => {
        if (!live || !r || r.error || !r.data || r.data === currentUser.role) return
        setCurrentUser(u => (u ? { ...u, role: r.data } : u))
        try { const p = JSON.parse(localStorage.getItem('gnsi_session') || 'null'); if (p?.user) { p.user.role = r.data; localStorage.setItem('gnsi_session', JSON.stringify(p)) } } catch { /* storage blocked */ }
      })
      .catch(() => {})
    return () => { live = false }
  }, [currentUser?.username, currentUser?.role]) // eslint-disable-line react-hooks/exhaustive-deps

  // 24-hour auto lock-out: checked every minute and whenever the tab
  // becomes visible again (e.g. phone unlocked next morning).
  useEffect(() => {
    if (!currentUser) return
    const check = () => {
      try {
        const p = JSON.parse(localStorage.getItem('gnsi_session') || 'null')
        const started = p?.loginAt ?? (p?.expiry ? p.expiry - SESSION_MAX_MS : 0)
        if (!p || Date.now() >= Math.min(p.expiry, started + SESSION_MAX_MS)) {
          handleLogout()
          alert('Your session has ended (24-hour limit). Please log in again.')
        }
      } catch { handleLogout() }
    }
    check()
    const t = setInterval(check, 60 * 1000)
    const onVis = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('storage', onVis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('storage', onVis) }
  }, [currentUser?.username])

  // Idle logout (System Settings → Security → Session Timeout). Off unless
  // an admin sets it. Activity in any open tab counts (shared timestamp).
  const idleMs = loginPolicy().idleMs
  useEffect(() => {
    if (!currentUser || !idleMs) return
    const KEY = 'gnsi_last_active'
    const touch = () => { try { localStorage.setItem(KEY, String(Date.now())) } catch { /* private mode */ } }
    let lastWrite = 0
    const onActivity = () => { if (Date.now() - lastWrite > 15000) { lastWrite = Date.now(); touch() } }
    touch()
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']
    events.forEach(e => window.addEventListener(e, onActivity, { passive: true, capture: true }))
    const check = () => {
      const last = parseInt(localStorage.getItem(KEY) || '0') || Date.now()
      if (Date.now() - last >= idleMs) {
        handleLogout()
        alert(`You were logged out after ${Math.round(idleMs / 60000)} minutes without activity.`)
      }
    }
    const t = setInterval(check, 30 * 1000)
    const onVis = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', onVis)
      events.forEach(e => window.removeEventListener(e, onActivity, { capture: true }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleLogout is stable in effect
  }, [currentUser?.username, idleMs])

  // Secure-session watch: every staff table is private to a signed-in
  // (Supabase Auth) staff session. Without one, queries don't fail — they
  // return ZERO rows, so Fees shows ₹0 and 0 students, rosters look empty,
  // etc. That happens if linking failed at login or the session expired and
  // couldn't refresh. Show it plainly instead of silently empty data.
  // A session can also exist WITHOUT being linked to a staff account (the
  // link step refused, or the browser holds another account's session, such
  // as a parent's): then reading works but every save is refused with
  // "row-level security". is_staff() is the check the fee tables' policies
  // use, so the banner asks it too.
  const [secureOff, setSecureOff] = useState(false)   // false | 'off' (no session) | 'unlinked'
  useEffect(() => {
    if (!currentUser) return
    let live = true
    const check = async (session) => {
      if (!session) { if (live) setSecureOff('off'); return }
      const { data, error } = await supabase.rpc('is_staff')
      if (live) setSecureOff(!error && data === false ? 'unlinked' : false)
    }
    supabase.auth.getSession().then(({ data }) => check(data?.session)).catch(() => {})
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => { check(session).catch(() => {}) })
    return () => { live = false; sub?.subscription?.unsubscribe?.() }
  }, [currentUser])

  // Security: a staff session restored from an old login that never got
  // a secure (Supabase Auth) session is logged out ONCE per device, so the
  // next login links it automatically. The flag stops a loop if linking
  // fails for some reason — they'd then keep working as before.
  useEffect(() => {
    if (!currentUser) return
    let cancelled = false
    ;(async () => {
      try {
        if (localStorage.getItem('gnsi_relogin_v1:' + currentUser.username) === 'done') return
        const { data } = await supabase.auth.getSession()
        if (cancelled) return
        if (data?.session) { localStorage.setItem('gnsi_relogin_v1:' + currentUser.username, 'done'); return }
        localStorage.setItem('gnsi_relogin_v1:' + currentUser.username, 'done')
        alert('Security update: please log in again once to continue.')
        handleLogout()
      } catch {}
    })()
    return () => { cancelled = true }
  }, [currentUser?.username])

  // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the signed-in user changes
  useEffect(() => { if (currentUser) loadPermissions(currentUser.role, currentUser.id) }, [currentUser])

  // Module visit log for Admin → Analytics / Access Logs: one row per module
  // per sign-in session. Best-effort; stops trying if the table is missing.
  const accessLogged = useRef({ uid: null, seen: new Set() })
  const accessLogOff = useRef(false)
  useEffect(() => {
    if (!currentUser || !active || accessLogOff.current) return
    const uid = currentUser.id ?? currentUser.username
    if (accessLogged.current.uid !== uid) accessLogged.current = { uid, seen: new Set() }
    if (accessLogged.current.seen.has(active)) return
    accessLogged.current.seen.add(active)
    supabase.from('module_access_logs').insert({ module_key: active, role: currentUser.role || null, username: currentUser.username || currentUser.name || null, accessed_at: new Date().toISOString() })
      .then(({ error }) => { if (error) accessLogOff.current = true })
  }, [active, currentUser])

  useEffect(() => {
    if (currentUser) {
      crossModuleSync.init()
      return () => crossModuleSync.destroy()
    }
  }, [currentUser])

  useEffect(() => { window.history.pushState({ page: active }, '', window.location.href) }, [active])

  useEffect(() => {
    const handleBack = (e) => {
      if (e.state?.page && e.state.page !== active) {
        setActive(e.state.page)
        window.history.pushState({ page: e.state.page }, '', window.location.href)
      } else {
        window.history.pushState(null, '', window.location.href)
      }
    }
    window.addEventListener('popstate', handleBack)
    return () => window.removeEventListener('popstate', handleBack)
  }, [active, setActive])

  // These pages are intentionally public and must render even with no
  // logged-in session — e.g. a QR code (verify), a student self-service
  // link (student-leave), or a Chromecast/Android TV opening this URL cold
  // via the Presentation API (cast-receiver). They must be checked before
  // the login gate below, or a logged-out visitor/device just gets bounced
  // to the landing page instead.
  if (active === 'student-leave') return <StudentSelfService />
  if (active === 'verify')        return <GatePassVerifyPage />
  if (active === 'cast-receiver') return <CastReceiver />
  // Entrance-exam registration and admit card: public, no login (candidates and parents use these).
  // The admission advertisement bar (AdmissionAd.jsx) sits on top of these public pages too.
  if (active === 'exam-registration' || active === 'admit-card') return <><React.Suspense fallback={null}><AdmissionAd /></React.Suspense><ExamRegistrationPublic page={active} /></>
  if (active === 'apply' || active === 'apply-status') return <><React.Suspense fallback={null}><AdmissionAd /></React.Suspense><AdmissionPortalPublic page={active} /></>
  // Prospectus 2027-28: sold for ₹200 (GPay steps), no free PDF.
  if (active === 'prospectus') return <><React.Suspense fallback={null}><AdmissionAd /></React.Suspense><ProspectusPublic /></>
  // Online CBT exam: candidates open the link from anywhere, no login (…/exam?t=<test id>).
  if (active === 'exam') return <CbtPublic />
  // Public storefront — only reachable here when there's no session yet
  // (see the cold-load check above); once logged in, 'store' always means
  // the staff POS module below, never this page.
  if (active === 'store' && !currentUser) return <><React.Suspense fallback={null}><AdmissionAd /></React.Suspense><StorePublic /></>

  if (!currentUser) {
    if (showLogin) return <Login onLogin={(user) => { setShowLogin(false); handleLogin(user) }} onLoginFailed={recordLoginAttempt} checkLock={checkLoginLock} />
    return <LandingPage onLogin={() => setShowLogin(true)} />
  }
  if (permLoading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'radial-gradient(120% 90% at 50% 0%, #16335F, #0B1E3D 60%, #081629)', fontFamily: UI_FONT }}>
      <div style={{ textAlign: 'center' }}>
        <img src={`data:image/png;base64,${LOGO_BASE64}`} alt="GNSI" style={{ width: 64, height: 64, borderRadius: '50%', background: '#fff', boxShadow: '0 0 0 3px #C9A24B, 0 16px 36px rgba(0,0,0,.35)' }} />
        <div style={{ color: '#E2C57E', fontSize: 11, fontWeight: 800, letterSpacing: '.18em', marginTop: 16 }}>LOADING YOUR WORKSPACE…</div>
      </div>
    </div>
  )

  // FIX 1: use unified isAdminRole in canAccess
  const canAccess = (key) => {
    // Form Collection: every staff member may open it (view only); who may enter data is decided inside it.
    if (key === 'dashboard' || key === 'help' || key === 'missionsainik' || key === 'missionfoundation' || key === 'formcollection') return true
    // Face Attendance check-in must be reachable by any staff member with a
    // linked profile, not gated by the permission matrix like admin tools —
    // the component itself only exposes enrollment management to admins.
    if (key === 'faceattendance') return canSeeFaceAttendance(currentUser, isAdmin)
    if (key === 'navodayamayek') return canUseWorkspace(currentUser)   // admins and Computer Staffs
    if (isAdmin) return true
    if (key === HUB_ID) return canSeeHub(k => hubTabAllowed(k, permMap[k]))
    // Learning Hub tabs: staff get view tabs on read access; tabs that create / run things need edit-type rights too
    if (isHubTab(key)) return hubTabAllowed(key, permMap[key])
    // Entrance Exam (a tab of Form Collection): needs add / edit / delete rights, as it did in the Learning Hub
    if (key === 'entrance') return hubTabAllowed('entrance', permMap.entrance)
    if (key === 'hr') return ['hr', ...Object.keys(HR_SECTIONS)].some(k => permMap[k]?.read === true)
    if (HUB_BY_ID[key]) return visibleHubTabs(HUB_BY_ID[key], k => permMap[k]?.read === true, false).length > 0
    return permMap[key]?.read === true
  }
  const perms = (key) => getModulePerms(permMap, key, isAdmin)

  // Older modules never read their `perms` prop, so "read" used to mean full edit rights there. For the sensitive ones,
  // a non-admin without add / edit / delete rights now gets a view-only screen.
  const viewOnly = (key, label, node) => (!isAdmin && !hasWriteRights(permMap[key]) ? <ReadOnlyShield label={label}>{node}</ReadOnlyShield> : node)
  // Add / Edit / Delete switches for the older modules: only when an admin has turned enforcement on (Admin → Permissions).
  const guard = (key, label, node) => (enforceCrud ? viewOnly(key, label, node) : node)
  const moduleMap = {
    // onNavigate: Students is edit-only now — its "New Admission" button sends staff to Admissions.
    students:          guard('students', 'Students', <Students          currentUser={currentUser} perms={perms('students')} onNavigate={setActive} />),
    admissions:        <Admissions        currentUser={currentUser} perms={perms('admissions')} onNavigate={setActive} />,
    formcollection:    <FormCollectionModule currentUser={currentUser} onNavigate={setActive} tab={fcTab} onTab={setFcTab} canEntrance={canAccess('entrance')} entrancePerms={perms('entrance')} />,
    // FIX: sessions/admissionsessions — admin only explicitly
    sessions:          isAdmin ? <Sessions          currentUser={currentUser} perms={perms('sessions')}          /> : <AccessDenied />,
    admissionsessions: isAdmin ? <AdmissionSessions currentUser={currentUser} perms={perms('admissionsessions')} /> : <AccessDenied />,
    bulkadmission:     <BulkAdmission     currentUser={currentUser} perms={perms('bulkadmission')}     />,
    fees:              guard('fees', 'Fees', <Fees              currentUser={currentUser} perms={perms('fees')}              />),
    accounts:          guard('accounts', 'Accounts', <Accounts          role={currentUser.role?.toLowerCase()} perms={perms('accounts')} />),
    salary:            viewOnly('salary', 'Salary', <Salary            currentUser={currentUser} perms={perms('salary')} staff={sharedStaff} onStaffChange={fetchSharedStaff} />),
    staff:             <Staff             currentUser={currentUser} perms={perms('staff')}  staff={sharedStaff} onStaffChange={fetchSharedStaff} />,
    hr:                <HR                currentUser={currentUser} perms={perms('hr')} staff={sharedStaff} canAccess={canAccess} modulePerms={perms} section={hrSection} onSection={setHrSection}
                          staffDirectory={<Staff currentUser={currentUser} perms={perms('staff')} staff={sharedStaff} onStaffChange={fetchSharedStaff} />} />,
    hostel:            guard('hostel', 'Hostel', <Hostel            currentUser={currentUser} perms={perms('hostel')}            />),
    awards:            viewOnly('awards', 'Awards', <Awards            currentUser={currentUser} perms={perms('awards')}            />),
    faceattendance:    <FaceAttendance currentUser={currentUser} isAdmin={isAdmin} staff={sharedStaff}
                          loggedInStaff={currentUser?.staff_profile_id ? sharedStaff.find(s => s.id === currentUser.staff_profile_id) || null : null}
                          onNavigate={setActive} onLogout={handleLogout} onStaffChange={fetchSharedStaff} />,
    reception:         guard('reception', 'Reception', <Reception         currentUser={currentUser} perms={perms('reception')}         />),
    social:            <Social            currentUser={currentUser} perms={perms('social')}            />,
    learninghub:       <LearningHub       currentUser={currentUser} tab={hubTab} home={hubHome} onHome={() => setHubHome(true)} onNavigate={setActive} perms={perms} canAccess={canAccess} />,
    connect:           <Connect           currentUser={currentUser} perms={perms('connect')}           />,
    website:           <WebsiteTab        />,
    reports:           guard('reports', 'Reports', <Reports           currentUser={currentUser} perms={perms('reports')}           />),
    checklist:         <Checklist         currentUser={currentUser} perms={perms('checklist')}         />,
    missionsainik:     <MissionSainik     currentUser={currentUser} perms={perms('missionsainik')}     />,
    missionfoundation: <MissionFoundation currentUser={currentUser} />,
    navodayamayek:     <Workspace currentUser={currentUser} />,
    system:            <SystemSettings    currentUser={currentUser} perms={perms('system')}            />,
    studentfeeledger:  <StudentFeeLedger  currentUser={currentUser} perms={perms('studentfeeledger')} canSeeAccounts={canAccess('accounts')} />,
    // FIX: removed feeledger duplicate alias
    courses:           <Courses           currentUser={currentUser} perms={perms('courses')}           />,
    teaching:          guard('teaching', 'Teaching', <Teaching          currentUser={currentUser} perms={perms('teaching')} onNavigate={navigateTo} />),
    // onNavigate: Attendance ⇄ Students links (see courseMap.js hand-off)
    attendance:        guard('attendance', 'Attendance', <Attendance        currentUser={currentUser} isAdmin={isAdmin} perms={perms('attendance')} onNavigate={setActive} />),
    exams:             <React.Suspense fallback={<div style={{ padding: 60, textAlign: 'center', color: '#5d6b82', fontFamily: 'inherit' }}>Opening Exams…</div>}><Exams currentUser={currentUser} perms={perms('exams')} /></React.Suspense>,
    cbt:               <Cbt               currentUser={currentUser} perms={perms('cbt')}               />,
    // FIX: feesetup now admin-only explicitly (was hidden but reachable)
    feesetup:          isAdmin ? <FeeSetup userRole={currentUser.role} perms={perms('feesetup')} /> : <AccessDenied />,
    construction:      viewOnly('construction', 'Construction', <ConstructionMaintenance />),
    transport:         <Transport         currentUser={currentUser} perms={perms('transport')}         />,
    library:           <Library           currentUser={currentUser} perms={perms('library')}           />,
    kitchen:           guard('kitchen', 'Kitchen', <Kitchen           currentUser={currentUser} perms={perms('kitchen')}           />),
    store:             guard('store', 'Store', <Store             currentUser={currentUser} perms={perms('store')}             />),
    // FIX: invitation now uses permission system, not hardcoded Manager bypass
    invitation:        canAccess('invitation') ? <InvitationGenerator currentUser={currentUser} /> : <AccessDenied />,
    admin:             isAdmin ? <AdminPage currentUser={currentUser} onLogout={handleLogout} allStaff={sharedStaff} /> : <AccessDenied />,
    student360:        isAdmin ? <Student360        currentUser={currentUser} isAdmin={isAdmin} onNavigate={setActive} /> : <AccessDenied />,
    adminlink:         isAdmin ? <AdminLinkStaff /> : <AccessDenied />,
    certificate:       <CertificateGenerator currentUser={currentUser} perms={perms('certificate')} />,
    teachersday:       canAccess('teachersday') ? <TeachersDayFrame /> : <AccessDenied />,
    designstudio:      canAccess('designstudio') || canAccess('invitation') || canAccess('certificate') || canAccess('teachersday') ? <DesignStudio currentUser={currentUser} perms={perms} canAccess={canAccess} /> : <AccessDenied />,
    help:              <HelpCenter currentUser={currentUser} canAccess={canAccess} onNavigate={setActive} />,
  }
  for (const hub of MODULE_HUBS) {
    const visible = visibleHubTabs(hub, canAccess, isAdmin)
    moduleMap[hub.id] = <ModuleHub hub={hub} visible={visible} views={Object.fromEntries(visible.map(id => [id, moduleMap[id]]))}
      section={hubSections[hub.id] || null} onSection={id => setHubSections(s => ({ ...s, [hub.id]: id }))} />
  }

  const renderContent = () => {
    // FIX 3: student-leave is public by design (student self-service portal)
    // verify is public by design (gate pass QR verification)
    // Both are intentionally unauthenticated — documented here
    if (active === 'student-leave') return <StudentSelfService />
    if (active === 'verify')        return <GatePassVerifyPage />
    if (active === 'cast-receiver') return <CastReceiver />
    // Every table in every module becomes stacked cards on phones (see ResponsiveTables)
    if (active === 'dashboard') return <ResponsiveTables>{isAdmin
      ? <GNSIDashboard onNavigate={setActive} currentUser={currentUser} />
      : <UserDashboard onNavigate={setActive} currentUser={currentUser} modules={ALL_ITEMS.filter(i => i.id !== 'dashboard' && canAccess(i.id))} />}</ResponsiveTables>
    if (!canAccess(active)) return <AccessDenied />
    return <ResponsiveTables>{moduleMap[active] || (
      <div style={{ padding: 32, textAlign: 'center', color: '#94a3b8' }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>🚧</div>
        <h2 style={{ color: '#1e3a5f' }}>Module coming soon</h2>
      </div>
    )}</ResponsiveTables>
  }

  // Command palette (Ctrl+K): modules, sections inside hubs, and everyday actions this user may open
  const openHrSection = sec => { setHrSection(sec); setActiveRaw('hr') }
  const groupOf = id => ALL_GROUPS.find(g => g.items.some(i => i.id === id))?.group || ''
  const paletteItems = currentUser ? [
    ...[
      ['a-fee', 'Collect a fee', 'fees', 'fees', 'Fees → collection desk', 'payment receipt'],
      ['a-adm', 'New admission', 'admissions', 'admissions', 'Admissions → counter form', 'apply enrol'],
      ['a-att', 'Mark student attendance', 'attendance', 'attendance', 'Attendance → roll call', 'roll call present absent'],
      ['a-staff', 'Mark staff attendance', 'hr', 'hr', 'HR → Daily Attendance', 'staff present absent', () => openHrSection('daily')],
      ['a-leave', 'Approve staff leave', 'hr', 'leave', 'HR → Leave Approvals', 'leave approve reject', () => openHrSection('leave')],
      ['a-cover', 'Arrange a substitute', 'timetable', 'timetable', 'HR → Timetable → Today', 'cover substitute absent teacher'],
      ['a-notice', 'Post a notice', 'notice', 'notice', 'HR → Notices', 'circular announcement'],
      ['a-marks', 'Enter exam marks', 'exams', 'exams', 'Exams → mark entry', 'marks results'],
      ['a-report', 'Make a report', 'reports', 'reports', 'Reports → generator', 'pdf excel export'],
    ].filter(([, , perm]) => canAccess(perm)).map(([key, label, perm, icon, hint, keywords, run]) => ({ key, label, icon, hint, keywords, group: 'Actions', run: run || (() => setActive(perm)) })),
    ...ALL_ITEMS.filter(i => canAccess(i.id)).map(i => ({ key: 'm-' + i.id, label: i.label, icon: i.id, hint: groupOf(i.id).charAt(0) + groupOf(i.id).slice(1).toLowerCase(), keywords: i.keywords, group: 'Modules', run: () => setActive(i.id) })),
    ...MODULE_HUBS.flatMap(h => visibleHubTabs(h, canAccess, isAdmin).map(id => {
      const t = h.groups.flatMap(g => g.tabs).find(x => x.id === id)
      return { key: 's-' + id, label: t.label, icon: id, hint: `${h.label} · ${t.hint}`, group: 'Sections', run: () => setActive(id) }
    })),
    ...[['staff', 'Staff Directory'], ['timetable', 'Timetable'], ['leave', 'Leave Requests'], ['notice', 'Notices']]
      .filter(([id]) => canAccess(id)).map(([id, label]) => ({ key: 's-' + id, label, icon: id, hint: 'HR', group: 'Sections', run: () => setActive(id) })),
    ...(canAccess('hr') && perms('hr').read ? [['daily', 'Daily Staff Attendance'], ['absent', 'Absentees'], ['leave', 'Leave Approvals'], ['shift', 'Shifts'], ['risk', 'Absence Risk'], ['performance', 'Staff Performance'], ['compliance', 'Compliance'], ['geo', 'Geo Check-in'], ['bulk', 'Bulk Staff Marking']] : [])
      .map(([sec, label]) => ({ key: 'hr-' + sec, label, icon: 'hr', hint: 'HR', group: 'Sections', run: () => openHrSection(sec) })),
    ...HUB_TABS.filter(id => canAccess(id)).map(id => ({ key: 's-' + id, label: LEARNING_LABELS[id] || id, icon: id, hint: 'Learning Hub', group: 'Sections', run: () => setActive(id) })),
  ] : []

  return (
    <div style={{ display: 'flex', fontFamily: UI_FONT, minHeight: '100vh', background: '#F4F1EA' }}>
      <style>{SHELL_CSS}</style>
      <TabIcons />
      {currentUser && <CommandPalette items={paletteItems} recentIds={readRecents()} />}
      {currentUser && <MultiLoginWatch currentUser={currentUser} />}
      {isFs && (
        <button type="button" onClick={toggleFullscreen} title="Return to normal view (Esc / F11)"
          style={{ position: 'fixed', bottom: 16, right: 16, zIndex: 9999, background: '#0B1E3D', color: '#E2C57E', border: '1px solid #E2C57E', borderRadius: 999, padding: '9px 16px', cursor: 'pointer', fontSize: 12.5, fontWeight: 700, boxShadow: '0 4px 14px rgba(0,0,0,.35)' }}>🗗 Return to app</button>
      )}
      <Sidebar
        activePage={active}
        setActivePage={setActive}
        onLogout={handleLogout}
        currentUser={currentUser}
        permMap={permMap}
        collapsed={railCollapsed}
        onToggleCollapse={() => { const next = !railCollapsed; setRailOverride(next); if (!inModule) setSidebarCollapsed(next) }}
        onBackToMenu={inModule ? () => setActive('dashboard') : null}
      />
      {!isMobile && (
        <div style={{ position: 'fixed', top: 0, right: 0, left: sidebarW, height: 60, background: 'rgba(255,255,255,0.88)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', borderBottom: '1px solid #E8E1D0', boxShadow: '0 4px 18px rgba(11,30,61,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px', zIndex: 99, transition: 'left 0.22s cubic-bezier(0.4,0,0.2,1)', fontFamily: UI_FONT }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {inModule && (
              <button type="button" onClick={() => setActive('dashboard')} title="Back to the main menu"
                style={{ background: '#fff', border: '1px solid #E8E1D0', borderRadius: 999, padding: '7px 13px', cursor: 'pointer', color: '#0B1E3D', fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0 }}>← Main menu</button>
            )}
            <span style={{ width: 34, height: 34, borderRadius: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: '#0B1E3D', fontSize: 16, boxShadow: 'inset 0 0 0 1px rgba(226,197,126,0.4)' }}><span style={{ color: D.accentLight, display: 'flex' }}><NavIcon id={active} size={18} /></span></span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.16em', textTransform: 'uppercase', color: '#A87A1F' }}>{ALL_GROUPS.find(g => g.items.some(i => i.id === active))?.group || 'CORE'}</div>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#0B1E3D', fontFamily: SERIF_FONT, lineHeight: 1.15 }}>{ALL_ITEMS.find(i => i.id === active)?.label || 'Dashboard'}</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button type="button" onClick={openPalette} title="Go to any module, section or action (Ctrl+K)"
              style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#F6F3EC', border: '1px solid #E8E1D0', borderRadius: 999, padding: '7px 10px 7px 13px', cursor: 'pointer', color: '#5d6b82', fontSize: 12.5, fontWeight: 600, minWidth: 200 }}>
              <span style={{ color: '#A87A1F', display: 'flex' }}><NavIcon id="search" size={15} /></span>Go to…
              <kbd style={{ marginLeft: 'auto', font: '700 10.5px inherit', fontFamily: 'inherit', color: '#7A8398', border: '1px solid #E8E1D0', borderRadius: 6, padding: '2px 6px', background: '#fff' }}>Ctrl K</kbd>
            </button>
            <button type="button" onClick={toggleFullscreen} title={isFs ? 'Exit full screen (F11 / Esc)' : 'Full screen (F11)'} aria-label={isFs ? 'Exit full screen' : 'Full screen'}
              data-ti-skip className="tb-btn" style={{ background: '#fff', border: '1px solid #E8E1D0', borderRadius: 999, padding: '7px 13px', cursor: 'pointer', color: '#0B1E3D', fontSize: 12.5, fontWeight: 700 }}>{isFs ? <>🗗<span className="tbx"> Exit full screen</span></> : <>⛶<span className="tbx"> Full screen</span></>}</button>
            <button type="button" onClick={e => refreshModule(e)} title="Refresh this module (Shift-click: reload the whole page)" aria-label="Refresh this module"
              data-ti-skip className="tb-btn" style={{ background: '#fff', border: '1px solid #E8E1D0', borderRadius: 999, padding: '7px 13px', cursor: 'pointer', color: '#0B1E3D', fontSize: 12.5, fontWeight: 700 }}>⟳<span className="tbx"> Refresh</span></button>
            {active !== 'help' && (
              <button type="button" title="Step-by-step guide for this page" aria-label="Help for this page" onClick={() => { try { sessionStorage.setItem('gnsi_help_open', active) } catch { /* storage unavailable */ } setActive('help') }}
                data-ti-skip className="tb-btn" style={{ background: '#fff', border: '1px solid #E8E1D0', borderRadius: 999, padding: '7px 13px', cursor: 'pointer', color: '#0B1E3D', fontSize: 12.5, fontWeight: 700 }}>📖<span className="tbx"> Help for this page</span></button>
            )}
            <style>{'.tb-btn{white-space:nowrap;flex:none}@media (max-width:1499px){.tbx,.tb-date{display:none}}'}</style>
            <span className="tb-date" style={{ fontSize: 12, color: '#7A8398', fontWeight: 600, whiteSpace: 'nowrap' }}>{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '5px 12px 5px 5px', borderRadius: 999, background: '#F6F3EC', border: '1px solid #E8E1D0' }}>
              <span style={{ width: 30, height: 30, borderRadius: '50%', background: 'linear-gradient(150deg,#16335F,#0B1E3D)', color: '#E2C57E', fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: SERIF_FONT }}>{(currentUser?.name || 'U').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}</span>
              <div style={{ lineHeight: 1.15 }}>
                <div title={currentUser?.name} style={{ fontSize: 12.5, fontWeight: 700, color: '#0B1E3D', maxWidth: 150, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{currentUser?.name}</div>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#A87A1F', textTransform: 'uppercase', letterSpacing: '.08em' }}>{currentUser?.role}</div>
              </div>
            </div>
            <button onClick={handleLogout} style={{ background: '#fff', border: '1px solid #E8E1D0', borderRadius: 999, padding: '8px 14px', cursor: 'pointer', color: '#b3273f', fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', flex: 'none' }} onMouseEnter={e => { e.currentTarget.style.background = '#FDF2F3'; e.currentTarget.style.borderColor = '#F3C6CD' }} onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.borderColor = '#E8E1D0' }}>🚪 Sign Out</button>
          </div>
        </div>
      )}
      <main className="app-content" style={{ flex: 1, ...(active === 'missionsainik' || active === 'missionfoundation' ? { overflowX: 'clip' } : { overflowY: 'auto' }), '--app-bar': (isMobile ? 56 : 60) + 'px', minHeight: '100vh', paddingLeft: isMobile ? 0 : sidebarW, paddingTop: isMobile ? 56 : 60, transition: 'padding-left 0.22s cubic-bezier(0.4,0,0.2,1)' }}>
        {secureOff && currentUser && (
          <div role="alert" style={{ margin: isMobile ? '10px 12px 0' : '16px 28px 0', padding: '12px 16px', borderRadius: 14, background: '#fff4e5', border: '1px solid #f5c26b', color: '#7a4a00', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontFamily: UI_FONT }}>
            <span style={{ fontSize: 20 }}>⚠️</span>
            <div style={{ flex: '1 1 260px', minWidth: 0, fontSize: 13.5, lineHeight: 1.45 }}>
              {secureOff === 'unlinked' ? <>
                <b>Your login is not linked to your staff account in the database</b> — you can view records, but saving (fees, attendance, edits) will be refused with a “row-level security” error. Sign in again to link it.
                {currentUser.username === import.meta.env.VITE_ADMIN_USERNAME && ' For the admin account the database links it only after the admin password has been changed from the default.'}
              </> : <>
                <b>Secure database connection is off</b> — records will show as empty or ₹0 until you sign in again. Your data is safe; it just can't be read from this session.
              </>}
            </div>
            <button onClick={handleLogout} style={{ padding: '9px 16px', borderRadius: 999, border: 'none', background: 'linear-gradient(180deg,#132B52,#0B1E3D)', color: '#E2C57E', fontWeight: 800, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              Sign in again
            </button>
          </div>
        )}
        {currentUser && (
          <WhatsNewBanner isAdmin={isAdminRole(currentUser.role)} onOpenPage={setActive}
            onOpenFeesTab={tabId => { try { sessionStorage.setItem('gnsi_fees_open_tab', tabId) } catch { /* storage unavailable */ } window.dispatchEvent(new CustomEvent('gnsi:fees-tab', { detail: tabId })); setActive('fees') }} />
        )}
        <PullToRefresh />
        <React.Fragment key={active + ':' + reloadKey + ':' + authEpoch}>{renderContent()}</React.Fragment>
      </main>
    </div>
  )
}

// Staff (non-admin) home — premium welcome + one-tap tiles for the
// modules this person is allowed to open.
// Refresh = reload the OPEN module's data and stay on it (App remounts the module). Shift-click reloads the whole page,
// which also comes back to the same module (it is remembered for this browser tab).
// Pull down at the top of any module (phones/tablets) to refresh it — the module stays open.
function PullToRefresh() {
  const [pull, setPull] = useState(0)
  const st = useRef({ y: 0, on: false, d: 0 })
  useEffect(() => {
    const atTop = el => { for (let n = el; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0) return false; return (window.scrollY || document.documentElement.scrollTop) <= 0 }
    const start = e => { if (e.touches.length !== 1 || !atTop(e.target) || e.target.closest?.('input,textarea,select,[contenteditable="true"],canvas,[data-no-pull]')) return; st.current = { y: e.touches[0].clientY, on: true, d: 0 } }
    const move = e => { if (!st.current.on) return; const d = e.touches[0].clientY - st.current.y; if (d <= 0) { st.current.d = 0; setPull(0); return } st.current.d = d; setPull(Math.min(90, d * 0.45)) }
    const end = () => { if (!st.current.on) return; const go = st.current.d > 150; st.current.on = false; setPull(go ? 60 : 0); if (go) { refreshModule(); setTimeout(() => setPull(0), 650) } }
    document.addEventListener('touchstart', start, { passive: true }); document.addEventListener('touchmove', move, { passive: true })
    document.addEventListener('touchend', end); document.addEventListener('touchcancel', end)
    const prev = document.documentElement.style.overscrollBehaviorY; document.documentElement.style.overscrollBehaviorY = 'contain'   // our refresh, not the browser's full reload
    return () => { document.removeEventListener('touchstart', start); document.removeEventListener('touchmove', move); document.removeEventListener('touchend', end); document.removeEventListener('touchcancel', end); document.documentElement.style.overscrollBehaviorY = prev }
  }, [])
  if (!pull) return null
  const ready = pull >= 60
  return (
    <div role="status" aria-live="polite" style={{ position: 'fixed', top: 64 + pull - 40, left: '50%', transform: 'translateX(-50%)', zIndex: 2000, width: 40, height: 40, borderRadius: '50%', background: '#fff', boxShadow: '0 6px 18px rgba(11,30,61,.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: ready ? '#b8923a' : '#5d6b82', fontSize: 20, fontWeight: 800, transition: 'color .15s' }}>
      <span style={{ display: 'inline-block', transform: `rotate(${pull * 4}deg)` }} aria-hidden="true">⟳</span>
      <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{ready ? 'Release to refresh' : 'Pull to refresh'}</span>
    </div>
  )
}

function refreshModule(e) {
  if (e?.shiftKey) { window.location.reload(); return }
  window.dispatchEvent(new CustomEvent('gnsi:refresh'))
}

// Staff home: a phone-style app launcher on every screen size — colourful app icons with the name underneath,
// a dock of the first few modules, one section per group, and a search that filters the icons.
const UD_CSS = `
.ud-search{display:flex;align-items:center;gap:10px;background:#fff;color:#5d6b82;border-radius:14px;padding:0 14px;height:46px;margin-top:16px;max-width:520px;box-shadow:0 8px 20px -10px rgba(0,0,0,.5)}
.ud-search input{flex:1;min-width:0;border:0;outline:0;background:none;font:500 14px 'Plus Jakarta Sans',system-ui,sans-serif;color:#0f1b2e}
.ud-dock{display:flex;justify-content:center;gap:clamp(10px,3vw,28px);padding:14px 16px 12px;margin:0 auto 22px;max-width:620px;border-radius:26px;
  background:rgba(255,255,255,.72);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border:1px solid rgba(232,227,216,.9);box-shadow:0 14px 34px -18px rgba(19,42,79,.45)}
.ud-sec{margin:0 0 22px}
.ud-sec-h{display:flex;align-items:center;gap:8px;font:800 11px 'Plus Jakarta Sans',system-ui,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#8a6a24;margin:0 4px 10px}
.ud-sec-h i{flex:1;height:1px;background:linear-gradient(90deg,#e2d3a8,transparent)}
.ud-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:14px 8px;background:#fff;border:1px solid #ece6d8;border-radius:22px;padding:18px 10px 12px;box-shadow:0 2px 14px rgba(19,42,79,.06)}
.ud-app{background:none;border:0;padding:4px 2px;display:flex;flex-direction:column;align-items:center;gap:8px;cursor:pointer;font:600 12px/1.25 'Plus Jakarta Sans',system-ui,sans-serif;color:#0f1b2e;text-align:center;border-radius:14px;min-width:0}
.ud-app .ic{position:relative;display:block;border-radius:15px;transition:transform .15s ease,box-shadow .15s ease;box-shadow:0 8px 16px -8px rgba(11,30,61,.55)}
.ud-app .nm{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;max-width:96px}
.ud-app .star{position:absolute;top:-5px;right:-5px;width:18px;height:18px;border-radius:50%;background:#e2c57e;color:#0b1e3d;font-size:10px;display:flex;align-items:center;justify-content:center;border:2px solid #fff}
.ud-app:hover .ic{transform:translateY(-3px) scale(1.04);box-shadow:0 14px 22px -10px rgba(11,30,61,.6)}
.ud-app:active .ic{transform:scale(.92)}
.ud-app:focus-visible{outline:2px solid #b8923a;outline-offset:3px}
.ud-dock .ud-app .nm{font-size:11px;max-width:74px}
@media (max-width:767px){
  .ud-hero{padding:18px 16px 22px!important;border-radius:0 0 26px 26px!important;margin:-14px -14px 16px!important}
  .ud-grid{grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 2px;padding:16px 6px 10px;border-radius:20px}
  .ud-app{font-size:11px}
  .ud-dock{position:sticky;bottom:10px;z-index:5;margin:0 auto 16px;gap:6px;justify-content:space-around;padding:10px 8px 8px}
}`

function UserDashboard({ onNavigate, currentUser, modules: allowed = [] }) {
  // core modules (HR) lead the list
  const modules = [...allowed.filter(m => m.core), ...allowed.filter(m => !m.core)]
  const [udQ, setUdQ] = useState('')
  const udNeedle = udQ.trim().toLowerCase()
  const udIds = new Set(modules.map(m => m.id))
  const udGroups = ALL_GROUPS.map(g => ({ group: g.group, items: g.items.filter(i => udIds.has(i.id) && navMatches(i, udNeedle)) })).filter(g => g.items.length)
  const udDock = modules.slice(0, 5)
  const now = new Date()
  const greet = now.getHours() < 12 ? 'Good Morning' : now.getHours() < 17 ? 'Good Afternoon' : 'Good Evening'
  const appIcon = (m, size = 58) => (
    <button key={m.id} type="button" className="ud-app" onClick={() => onNavigate(m.id)} title={m.label}>
      <span className="ic"><AppIcon id={m.id} size={size} />{m.core && <span className="star" aria-label="Core module">★</span>}</span>
      <span className="nm">{m.label}</span>
    </button>
  )
  return (
    <div style={{ padding: 'clamp(14px,2.4vw,28px)', maxWidth: 1300, margin: '0 auto', fontFamily: UI_FONT }}>
      <style>{UD_CSS}</style>
      <div className="ud-hero" style={{ position: 'relative', overflow: 'hidden', borderRadius: 22, padding: '26px 26px 24px', marginBottom: 18, background: 'radial-gradient(120% 140% at 100% 0%, #1F4E8C 0%, #132B52 40%, #0B1E3D 100%)', boxShadow: '0 20px 44px -22px rgba(11,30,61,.7)' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 3, background: 'linear-gradient(90deg,#B8913F,#E2C57E,#B8913F)' }} />
        <div style={{ position: 'absolute', right: -80, top: -80, width: 260, height: 260, borderRadius: '50%', background: 'radial-gradient(circle, rgba(226,197,126,.22), transparent 70%)' }} />
        <div style={{ position: 'relative' }}>
          <div style={{ fontSize: 10.5, fontWeight: 800, color: '#E2C57E', letterSpacing: '.18em', textTransform: 'uppercase', marginBottom: 8 }}>{currentUser?.role || 'Staff'} · GNSI ERP</div>
          <h1 style={{ margin: 0, color: '#fff', fontFamily: SERIF_FONT, fontSize: 'clamp(24px,4vw,34px)', fontWeight: 700, lineHeight: 1.15 }}>{greet}, {(currentUser?.name || '').split(' ')[0] || 'there'}</h1>
          <p style={{ margin: '6px 0 0', color: 'rgba(255,255,255,.72)', fontSize: 13 }}>{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · {modules.length} app{modules.length === 1 ? '' : 's'}</p>
          <label className="ud-search">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></svg>
            <input value={udQ} onChange={e => setUdQ(e.target.value)} placeholder="Search your apps…" aria-label="Search your apps" />
          </label>
        </div>
      </div>
      {modules.length === 0 ? (
        <div style={{ background: '#fff', border: '1px dashed #D9CFB8', borderRadius: 16, padding: 28, textAlign: 'center', color: '#7A8398', fontSize: 13 }}>No modules assigned yet — ask the admin to grant access.</div>
      ) : <>
        {!udNeedle && udDock.length > 1 && <nav className="ud-dock" aria-label="Favourite apps">{udDock.map(m => appIcon(m, 52))}</nav>}
        {udGroups.map(g => (
          <section key={g.group} className="ud-sec" aria-label={g.group}>
            <div className="ud-sec-h">{g.group}<i /></div>
            <div className="ud-grid">{g.items.map(m => appIcon({ ...m, core: modules.find(x => x.id === m.id)?.core }))}</div>
          </section>
        ))}
        {!udGroups.length && <div style={{ textAlign: 'center', color: '#5d6b82', fontSize: 13, padding: '18px 0' }}>No app matches “{udQ}”.</div>}
      </>}
    </div>
  )
}

// One Suspense around the whole app: any screen that loads on demand shows this while it arrives.
export default function App() {
  return (
    <React.Suspense fallback={<div style={{ padding: 60, textAlign: 'center', color: '#5d6b82', fontFamily: 'inherit' }}>Loading…</div>}>
      <AppInner />
    </React.Suspense>
  )
}
