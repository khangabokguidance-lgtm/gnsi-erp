// navIcons.jsx — line icons for the module menu (24×24, stroke = currentColor).
const P = {
  dashboard: <><rect x="3" y="3" width="7" height="8" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="15" width="7" height="6" rx="1.5"/></>,
  students: <><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/><path d="M22 9v5"/></>,
  admissions: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v2h6V3"/><path d="M9 11h6M9 15h4"/></>,
  formcollection: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v2h6V3"/><path d="M8.5 12.5l2 2 4-4"/><path d="M9 17h6"/></>,
  bulkadmission: <><path d="M12 3v11"/><path d="M7.5 9.5L12 14l4.5-4.5"/><path d="M4 15v3a2 2 0 002 2h12a2 2 0 002-2v-3"/></>,
  fees: <><path d="M7 5h10M7 9h10"/><path d="M9 5c4 0 5 2 5 4s-2 4-5 4H7l8 7"/></>,
  accounts: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/></>,
  studentfeeledger: <><path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 21a2 2 0 012-2h13v2"/><path d="M9 8h6M9 12h4"/></>,
  feesetup: <><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></>,
  construction: <><path d="M3 21h18"/><path d="M5 21V10l7-5 7 5v11"/><path d="M9 21v-6h6v6"/></>,
  attendance: <><rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 9h18"/><path d="M8.5 15l2.5 2.5 4.5-5"/></>,
  exams: <><path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6"/><path d="M8 14l2 2 4-4"/></>,
  timetable: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  teaching: <><path d="M2 5h8a3 3 0 013 3v13a2 2 0 00-2-2H2z"/><path d="M22 5h-8a3 3 0 00-3 3v13a2 2 0 012-2h9z"/></>,
  courses: <><path d="M12 3L2 8l10 5 10-5z"/><path d="M2 13l10 5 10-5"/></>,
  questionbank: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 3.5"/><path d="M12 17h.01"/></>,
  questionbankviewer: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></>,
  modelsets: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h6"/><circle cx="9" cy="12" r="1.3"/><circle cx="9" cy="16.5" r="1.3"/><path d="M12.5 12h3M12.5 16.5h3"/></>,
  setmaker: <><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/><path d="M10 17.5h4"/></>,
  entrance: <><path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 01-10 0z"/><path d="M7 6H4a3 3 0 003 4M17 6h3a3 3 0 01-3 4"/></>,
  studymaterial: <><path d="M4 19V5a2 2 0 012-2h12v14H6a2 2 0 00-2 2zm0 0a2 2 0 002 2h12"/><path d="M9 7h6"/></>,
  teachingaids: <><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/></>,
  learninghub: <><path d="M12 3L2 8l10 5 10-5z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/><path d="M22 8v6"/><path d="M12 13v4"/></>,
  studentshub: <><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/><path d="M22 9v5"/></>,
  feeshub: <><path d="M7 5h10M7 9h10"/><path d="M9 5c4 0 5 2 5 4s-2 4-5 4H7l8 7"/></>,
  examshub: <><path d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9z"/><path d="M14 3v6h6"/><path d="M8 14l2 2 4-4"/></>,
  commshub: <><path d="M3 11v2a1 1 0 001 1h3l6 4V6L7 10H4a1 1 0 00-1 1z"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/></>,
  adminhub: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></>,
  studylockers: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/><path d="M8 10v2M16 10v2"/></>,
  kitchen: <><path d="M5 3v7a2 2 0 002 2h0a2 2 0 002-2V3M7 12v9"/><path d="M17 21V3c-2 1-3 4-3 7h3"/></>,
  staff: <><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14c2.6.3 4.5 2.4 4.5 5"/></>,
  hr: <><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2"/><path d="M3 12h18"/></>,
  leave: <><path d="M12 3v2M5.6 5.6l1.4 1.4M3 12h2M19 12h2M17 7l1.4-1.4"/><path d="M7 14a5 5 0 0110 0"/><path d="M3 18h18M6 21h12"/></>,
  hostel: <><path d="M3 21V8l9-5 9 5v13"/><path d="M3 21h18"/><path d="M9 21v-5h6v5"/><path d="M8 11h.01M16 11h.01"/></>,
  awards: <><circle cx="12" cy="9" r="6"/><path d="M8.5 14L7 22l5-3 5 3-1.5-8"/></>,
  faceattendance: <><path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2"/><circle cx="12" cy="10" r="2.5"/><path d="M8 17c.6-2 2.1-3 4-3s3.4 1 4 3"/></>,
  reception: <><path d="M4 18h16"/><path d="M6 18a6 6 0 0112 0"/><path d="M12 8V6M10 6h4"/><path d="M3 21h18"/></>,
  notice: <><path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 003.4 0"/></>,
  social: <><path d="M3 11v2a1 1 0 001 1h3l6 4V6L7 10H4a1 1 0 00-1 1z"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/></>,
  connect: <><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/></>,
  website: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 010 18M12 3a14 14 0 000 18"/></>,
  store: <><path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0"/><path d="M5 12v9h14v-9"/><path d="M10 21v-5h4v5"/></>,
  reports: <><path d="M3 3v18h18"/><path d="M8 17v-5M12 17V8M16 17v-8M20 17V5"/></>,
  checklist: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 9l1.5 1.5L12 8M8 15l1.5 1.5L12 14M14 9h2M14 15h2"/></>,
  invitation: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></>,
  certificate: <><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 8h10M7 11h6"/><circle cx="16" cy="17" r="3"/><path d="M14.5 19.5L14 23l2-1 2 1-.5-3.5"/></>,
  admin: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></>,
  student360: <><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/><path d="M8 11h6M11 8v6"/></>,
  system: <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></>,
  adminlink: <><circle cx="8" cy="8" r="3.5"/><path d="M2 20c0-3.3 2.7-6 6-6 1.3 0 2.5.4 3.5 1"/><path d="M15 17h6M18 14v6"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 3.5"/><path d="M12 17h.01"/></>,
  overview: <><path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-4"/></>,
  intel: <><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.7 1.8L21.5 19.5l-1.8.7L19 22l-.7-1.8-1.8-.7 1.8-.7z"/></>,
  dropout: <><path d="M22 17l-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/></>,
  batches: <><path d="M12 3L2 8l10 5 10-5z"/><path d="M2 13l10 5 10-5"/><path d="M2 17.5l10 5 10-5"/></>,
  doubts: <><path d="M21 12a8 8 0 01-11.8 7L4 20l1.2-4.6A8 8 0 1121 12z"/><path d="M9 11h6M9 14h3"/></>,
  parents: <><circle cx="8" cy="7" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M15 15c3 .2 5.5 2 5.5 5"/></>,
  syllabus: <><path d="M3 17L17 3l4 4L7 21H3z"/><path d="M13 7l4 4M6 14l2 2"/></>,
  expenses: <><path d="M22 17l-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></>,
  close: <><path d="M6 6l12 12M18 6L6 18"/></>,
  chevron: <><path d="M9 6l6 6-6 6"/></>,
  logout: <><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></>,
  home: <><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></>,
  star: <><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></>,
  // Fees hub
  card: <><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/><path d="M6 15h4"/></>,
  pulse: <><path d="M3 12h4l2.5-6 5 12 2.5-6h4"/></>,
  shield: <><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v5M12 16h.01"/></>,
  export: <><path d="M12 15V3"/><path d="M7.5 7.5L12 3l4.5 4.5"/><path d="M4 13v6a2 2 0 002 2h12a2 2 0 002-2v-6"/></>,
  door: <><path d="M14 3H6a1 1 0 00-1 1v17h10"/><path d="M14 3l5 2v16l-5-1z"/><path d="M11 12h.01"/></>,
  remind: <><path d="M6 9a6 6 0 0112 0c0 6 2 7 2 7H4s2-1 2-7"/><path d="M10 20a2 2 0 004 0"/></>,
  daycalc: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/></>,
  instal: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 15h3"/></>,
  scholar: <><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"/></>,
  refund: <><path d="M3 12a9 9 0 109-9 9 9 0 00-6.4 2.6L3 8"/><path d="M3 3v5h5"/><path d="M9.5 10h4M9.5 13h4M10 10c2.2 0 2.5 1 2.5 1.8S11.5 13.5 10 13.5l2.5 2.5"/></>,
  digest: <><path d="M4 4h16v16H4z"/><path d="M8 15v-3M12 15V8M16 15v-5"/></>,
  verifyqr: <><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M20 20h-3v-2M14 20v.01"/></>,
  health: <><path d="M3 12h4l2-5 4 10 2-5h6"/></>,
  rollover: <><path d="M4 12a8 8 0 0114-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 01-14 5.3L4 15"/><path d="M4 20v-5h5"/></>,
  radar: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l6-6"/><circle cx="12" cy="12" r="1"/></>,
  history: <><path d="M3 12a9 9 0 103-6.7"/><path d="M3 4v5h5"/><path d="M12 7v5l3 2"/></>,
  warning: <><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></>,
  stamp: <><path d="M9 12V8a3 3 0 016 0v4"/><path d="M5 12h14v4H5z"/><path d="M4 20h16"/></>,
  rupeeSearch: <><circle cx="10.5" cy="10.5" r="7"/><path d="M21 21l-5.5-5.5"/><path d="M8 7.5h5M8 10h5M9.5 7.5c2 0 2.5 1 2.5 2.5s-1 2.5-2.5 2.5H8l4 3"/></>,
  designstudio: <><path d="M12 3a9 9 0 100 18c1.4 0 2-1 1.6-2.2-.4-1.2.3-2.3 1.6-2.3H17a4 4 0 004-4c0-5-4-9.5-9-9.5z"/><circle cx="7.5" cy="11" r=".9"/><circle cx="10" cy="7" r=".9"/><circle cx="14.5" cy="7" r=".9"/></>,
  teachersday: <><path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5"/><path d="M22 9v5"/></>,
  grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
}

export function NavIcon({ id, size = 24, stroke = 1.8 }) {
  const body = P[id] || <><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 12h6"/></>
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {body}
    </svg>
  )
}


// ── App-style icons (rounded colour tile + white glyph, like WhatsApp / phone home screens) ──
const C = {
  dashboard: ['#818cf8', '#4f46e5'], students: ['#fbbf24', '#d97706'], admissions: ['#38bdf8', '#0369a1'], bulkadmission: ['#22d3ee', '#0e7490'],
  fees: ['#4ade80', '#15803d'], accounts: ['#2dd4bf', '#0f766e'], studentfeeledger: ['#a3e635', '#4d7c0f'], feesetup: ['#94a3b8', '#475569'],
  construction: ['#fb923c', '#c2410c'], attendance: ['#34d399', '#047857'], exams: ['#f87171', '#b91c1c'], timetable: ['#a78bfa', '#6d28d9'],
  teaching: ['#f472b6', '#be185d'], courses: ['#60a5fa', '#1d4ed8'], learninghub: ['#c084fc', '#7e22ce'], studylockers: ['#facc15', '#a16207'],
  kitchen: ['#fdba74', '#ea580c'], staff: ['#38bdf8', '#0284c7'], hr: ['#818cf8', '#4338ca'], leave: ['#f9a8d4', '#db2777'], hostel: ['#22d3ee', '#0891b2'],
  awards: ['#fcd34d', '#b45309'], faceattendance: ['#67e8f9', '#0e7490'], reception: ['#6ee7b7', '#059669'], notice: ['#fb7185', '#be123c'],
  social: ['#e879f9', '#a21caf'], connect: ['#4ade80', '#128c7e'], website: ['#60a5fa', '#2563eb'], store: ['#fb923c', '#ea580c'],
  reports: ['#a78bfa', '#7c3aed'], checklist: ['#2dd4bf', '#0d9488'], invitation: ['#fb7185', '#e11d48'], certificate: ['#fbbf24', '#d97706'],
  teachersday: ['#fbbf24', '#b45309'], designstudio: ['#f472b6', '#7c3aed'], admin: ['#64748b', '#1e293b'], student360: ['#38bdf8', '#0369a1'],
  system: ['#94a3b8', '#334155'], adminlink: ['#a78bfa', '#6d28d9'], help: ['#38bdf8', '#0284c7'], questionbank: ['#c084fc', '#7e22ce'],
  studymaterial: ['#fbbf24', '#b45309'], teachingaids: ['#60a5fa', '#1d4ed8'], entrance: ['#fcd34d', '#b45309'],
  modelsets: ['#5eead4', '#0f766e'], setmaker: ['#67e8f9', '#0f5f66'], classmaterial: ['#fbbf24', '#b45309'],
  studentshub: ['#fbbf24', '#d97706'], feeshub: ['#4ade80', '#15803d'], examshub: ['#f87171', '#b91c1c'], commshub: ['#e879f9', '#a21caf'], adminhub: ['#64748b', '#1e293b'],
}
const FALLBACK = [['#60a5fa', '#2563eb'], ['#34d399', '#059669'], ['#f472b6', '#db2777'], ['#fbbf24', '#d97706'], ['#a78bfa', '#7c3aed'], ['#fb923c', '#ea580c']]
const pick = id => C[id] || FALLBACK[[...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0) % FALLBACK.length]

export function AppIcon({ id, size = 28 }) {
  const [a, b] = pick(id)
  const body = P[id] || <><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 12h6"/></>
  const gid = 'ai-' + id
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" style={{ display: 'block', flexShrink: 0, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.35))' }}>
      <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a}/><stop offset="1" stopColor={b}/></linearGradient></defs>
      <rect width="40" height="40" rx="11" fill={`url(#${gid})`}/>
      <path d="M0 14C0 6 5 0 14 0h12c9 0 14 6 14 14v2C28 10 12 10 0 16z" fill="#fff" opacity=".14"/>
      <g transform="translate(8 8)" fill="rgba(255,255,255,.22)" stroke="#fff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{body}</g>
    </svg>
  )
}
