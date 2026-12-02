// JarvisHUD.jsx — the admin dashboard as one "J.A.R.V.I.S." command screen: everything that matters on a single page,
// in a dark heads-up-display style (glowing gauges, scan grid, live clock) with a spoken briefing ("🔊 Brief me").
// Read only. Every panel opens its report section (onOpenSection) or module (onNavigate).
import { useEffect, useId, useMemo, useState } from 'react'
import { isAdminRole } from './roles'
import { getSessionYear } from './feeEngine'
import { getDuesSnapshot } from './duesStore'

const CY = '#3de0ff', CY2 = '#0aa6d6', GOLD = '#e6c35e', RED = '#ff5d6c', AMB = '#ffb547', GRN = '#3ef2a1'
const MONO = "'JetBrains Mono','SFMono-Regular',Menlo,Consolas,monospace"
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')
const compact = n => { const v = Number(n) || 0, a = Math.abs(v); return (v < 0 ? '-' : '') + (a >= 1e7 ? '₹' + (a / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? '₹' + (a / 1e5).toFixed(2) + ' L' : a >= 1e3 ? '₹' + (a / 1e3).toFixed(1) + 'k' : '₹' + Math.round(a)) }
const pc = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null)
const LEVEL = { critical: [RED, 'CRITICAL'], warning: [AMB, 'WARNING'], info: [CY, 'INFO'], good: [GRN, 'NOMINAL'] }

const CSS = `
.jv{position:relative;overflow:hidden;border-radius:22px;color:#cfeefe;font-family:Inter,system-ui,sans-serif;padding:clamp(14px,2.2vw,26px);
  background:radial-gradient(900px 500px at 50% -10%,rgba(61,224,255,.16),transparent 60%),radial-gradient(600px 400px at 100% 100%,rgba(230,195,94,.10),transparent 60%),linear-gradient(180deg,#040d1c,#020812);
  box-shadow:inset 0 0 0 1px rgba(61,224,255,.18),0 30px 60px -30px rgba(2,8,18,.9)}
.jv:before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.5;
  background-image:linear-gradient(rgba(61,224,255,.06) 1px,transparent 1px),linear-gradient(90deg,rgba(61,224,255,.06) 1px,transparent 1px);background-size:32px 32px}
.jv:after{content:"";position:absolute;left:0;right:0;height:120px;top:-120px;pointer-events:none;background:linear-gradient(180deg,transparent,rgba(61,224,255,.07),transparent);animation:jvScan 7s linear infinite}
@keyframes jvScan{to{top:110%}}
@keyframes jvSpin{to{transform:rotate(360deg)}}
@keyframes jvPulse{0%,100%{opacity:.55}50%{opacity:1}}
@keyframes jvType{from{width:0}to{width:100%}}
@media (prefers-reduced-motion:reduce){.jv:after,.jv .spin,.jv .pulse{animation:none!important}}
.jv>*{position:relative;z-index:1}
.jv .mono{font-family:${MONO};letter-spacing:.14em;text-transform:uppercase}
.jv .panel{background:linear-gradient(180deg,rgba(9,32,58,.72),rgba(4,16,32,.72));border:1px solid rgba(61,224,255,.22);border-radius:16px;padding:14px 16px;
  box-shadow:inset 0 0 24px rgba(61,224,255,.06),0 0 0 1px rgba(2,8,18,.6);backdrop-filter:blur(2px);min-width:0}
.jv .panel.click{cursor:pointer;transition:border-color .15s,box-shadow .15s,transform .15s}
.jv .panel.click:hover{border-color:rgba(61,224,255,.6);box-shadow:inset 0 0 24px rgba(61,224,255,.12),0 0 22px -6px rgba(61,224,255,.5);transform:translateY(-1px)}
.jv .ph{display:flex;align-items:center;gap:8px;font:700 10.5px ${MONO};letter-spacing:.18em;text-transform:uppercase;color:${CY};margin-bottom:10px}
.jv .ph:before{content:"";width:7px;height:7px;border-radius:2px;background:${CY};box-shadow:0 0 8px ${CY}}
.jv .ph em{margin-left:auto;font-style:normal;color:rgba(207,238,254,.5);letter-spacing:.08em}
.jv .big{font:700 clamp(26px,3.4vw,40px)/1 ${MONO};color:#eafaff;text-shadow:0 0 18px rgba(61,224,255,.45)}
.jv .sub{font-size:12px;color:rgba(207,238,254,.62);margin-top:6px}
.jv .grid{display:grid;gap:14px}
.jv .g-top{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr) minmax(0,1.15fr)}
.jv .g-gauges{grid-template-columns:repeat(4,minmax(0,1fr))}
.jv .g-stats{grid-template-columns:repeat(6,minmax(0,1fr))}
.jv .g-bot{grid-template-columns:minmax(0,1.25fr) minmax(0,1fr)}
@media (max-width:1100px){.jv .g-top{grid-template-columns:1fr 1fr}.jv .g-top .core{grid-column:1/-1;order:-1}.jv .g-stats{grid-template-columns:repeat(3,minmax(0,1fr))}.jv .g-bot{grid-template-columns:1fr}}
@media (max-width:640px){.jv .g-top{grid-template-columns:1fr}.jv .g-gauges{grid-template-columns:repeat(2,minmax(0,1fr))}.jv .g-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
.jv .stat .v{font:700 24px/1 ${MONO};color:#eafaff}
.jv .stat .l{font:700 9.5px ${MONO};letter-spacing:.14em;text-transform:uppercase;color:rgba(207,238,254,.6);margin-top:7px}
.jv .stat .s{font-size:11px;color:rgba(207,238,254,.5);margin-top:3px}
.jv .alert{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px dashed rgba(61,224,255,.16);font-size:13px;line-height:1.4}
.jv .alert:first-of-type{border-top:0}
.jv .tag{flex:none;font:800 9px ${MONO};letter-spacing:.12em;padding:3px 6px;border-radius:5px;border:1px solid currentColor;margin-top:1px}
.jv .btn{display:inline-flex;align-items:center;gap:7px;padding:8px 14px;border-radius:99px;border:1px solid rgba(61,224,255,.5);background:rgba(61,224,255,.08);color:#dff8ff;
  font:700 11.5px ${MONO};letter-spacing:.1em;text-transform:uppercase;cursor:pointer;white-space:nowrap}
.jv .btn:hover{background:rgba(61,224,255,.18);box-shadow:0 0 18px -4px ${CY}}
.jv .btn.gold{border-color:rgba(230,195,94,.6);color:#fbe7a6;background:rgba(230,195,94,.1)}
.jv .jump{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:8px}
.jv .jump button{all:unset;cursor:pointer;box-sizing:border-box;padding:10px 12px;border-radius:12px;border:1px solid rgba(61,224,255,.2);background:rgba(61,224,255,.05);
  font:700 10.5px ${MONO};letter-spacing:.08em;text-transform:uppercase;color:#cfeefe;text-align:center}
.jv .jump button:hover,.jv .jump button:focus-visible{border-color:${CY};box-shadow:0 0 16px -6px ${CY};outline:none}
.jv .bars{display:flex;align-items:flex-end;gap:4px;height:64px;margin-top:12px}
.jv .bars i{flex:1;min-width:0;border-radius:3px 3px 0 0;background:linear-gradient(180deg,${CY},rgba(10,166,214,.25));box-shadow:0 0 10px -2px rgba(61,224,255,.6)}
.jv .bars i.now{background:linear-gradient(180deg,${GOLD},rgba(230,195,94,.25));box-shadow:0 0 12px -2px rgba(230,195,94,.7)}
.jv .bl{display:flex;gap:4px;margin-top:4px}.jv .bl span{flex:1;min-width:0;text-align:center;font:600 8.5px ${MONO};color:rgba(207,238,254,.45);overflow:hidden}
`

// A glowing ring gauge. value: 0–100 or null (no data).
function Ring({ value, size = 120, stroke = 9, color = CY, label, sub, spin = false }) {
  const r = (size - stroke) / 2 - 6, c = 2 * Math.PI * r, v = value == null ? 0 : Math.max(0, Math.min(100, value))
  const id = 'g' + useId().replace(/:/g, '')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 0 }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          <defs><filter id={id}><feGaussianBlur stdDeviation="2.6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
          <circle cx={size / 2} cy={size / 2} r={r + 6} fill="none" stroke="rgba(61,224,255,.25)" strokeWidth="1" strokeDasharray="2 6" className={spin ? 'spin' : ''}
            style={spin ? { transformOrigin: 'center', animation: 'jvSpin 18s linear infinite' } : undefined} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(61,224,255,.12)" strokeWidth={stroke} />
          {v > 0 && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" filter={`url(#${id})`}
            strokeDasharray={`${(v / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray .8s ease' }} />}
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ font: `700 ${Math.round(size / 4.6)}px/1 ${MONO}`, color: '#eafaff', textShadow: `0 0 14px ${color}` }}>{value == null ? '—' : `${Math.round(value)}%`}</div>
          {sub && <div style={{ font: `600 ${Math.max(8, Math.round(size / 15))}px ${MONO}`, color: 'rgba(207,238,254,.55)', marginTop: 4, letterSpacing: '.06em', textAlign: 'center', maxWidth: Math.round(size * 0.62), lineHeight: 1.35, whiteSpace: 'pre-line' }}>{sub}</div>}
        </div>
      </div>
      {label && <div className="mono" style={{ fontSize: 10, color: 'rgba(207,238,254,.75)', textAlign: 'center' }}>{label}</div>}
    </div>
  )
}

export default function JarvisHUD({ data, briefing = [], currentUser, onNavigate, onOpenSection, onClassic }) {
  const [now, setNow] = useState(() => new Date())
  const [dues, setDues] = useState(null)
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  useEffect(() => () => { try { window.speechSynthesis?.cancel() } catch { /* ignore */ } }, [])

  const d = data || {}
  const name = String(currentUser?.name || '').split(/\s+/).filter(w => !/^(sir|mr|mrs|ms|dr)\.?$/i.test(w))
  const firstName = name.length > 1 && /^moirangthem$/i.test(name[0]) ? name[1] : name[0] || ''
  const hr = now.getHours()
  const greet = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'
  const att = pc(d.presentToday, d.totalToday)
  const months = d.monthlyFees || []
  const curKey = now.toLocaleDateString('en-IN', { month: 'short' })
  const curIdx = months.findIndex(m => String(m.month || '').toLowerCase().startsWith(curKey.toLowerCase().slice(0, 3)))
  const thisMonth = curIdx >= 0 ? months[curIdx].collected : 0
  const maxM = Math.max(1, ...months.map(m => m.collected || 0))
  const syllabus = d.totalSyllabusTopics > 0 ? d.syllabusOverallPct : d.totalTopics > 0 ? d.overallCoverage : null
  const hostel = pc(d.hostelOccupied, d.hostelTotalRooms)
  const score = d.totalTestEntries > 0 || d.passRate != null ? d.avgScore : null
  const enqConv = d.totalEnquiries > 0 ? d.conversionRate : null
  const alerts = useMemo(() => {
    const rank = { critical: 0, warning: 1, info: 2, good: 3 }
    return [...briefing].sort((a, b) => (rank[a.level] ?? 2) - (rank[b.level] ?? 2))
  }, [briefing])
  const todo = [
    d.followUpDue > 0 && [`${d.followUpDue} enquiry follow-up${d.followUpDue === 1 ? '' : 's'} open`, () => onOpenSection?.('enquiry')],
    d.taskOverdue > 0 && [`${d.taskOverdue} staff task${d.taskOverdue === 1 ? '' : 's'} overdue`, () => onOpenSection?.('staff')],
    d.unresolvedDoubts > 0 && [`${d.unresolvedDoubts} student doubt${d.unresolvedDoubts === 1 ? '' : 's'} unanswered`, () => onOpenSection?.('doubts')],
    d.atRisk > 0 && [`${d.atRisk} student${d.atRisk === 1 ? '' : 's'} scoring below 35%`, () => onOpenSection?.('academic')],
    d.openGrievances > 0 && [`${d.openGrievances} parent grievance${d.openGrievances === 1 ? '' : 's'} open`, () => onOpenSection?.('connect')],
    d.overdueFollowUps > 0 && [`${d.overdueFollowUps} social lead${d.overdueFollowUps === 1 ? '' : 's'} past follow-up`, () => onOpenSection?.('social')],
    d.overdueTopics_st > 0 && [`${d.overdueTopics_st} syllabus topic${d.overdueTopics_st === 1 ? '' : 's'} overdue`, () => onOpenSection?.('syllabus')],
    !d.totalToday && ['Attendance not marked yet today', () => onNavigate?.('attendance')],
  ].filter(Boolean)

  const brief = () => {
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : null
    if (!synth) return
    if (speaking) { synth.cancel(); setSpeaking(false); return }
    const lines = [
      `${greet}${firstName ? ', ' + firstName : ''}. Here is the institute at a glance.`,
      `${Number(d.activeStudentCount ?? d.totalStudents ?? 0)} students are active.`,
      att == null ? 'Attendance has not been marked yet today.' : `Attendance today is ${att} percent, ${d.presentToday} of ${d.totalToday} present.`,
      `Fees collected this session: ${Math.round((d.totalFeeCollected || 0) / 1000)} thousand rupees${thisMonth ? `, of which ${Math.round(thisMonth / 1000)} thousand this month` : ''}.`,
      todo.length ? `You have ${todo.length} item${todo.length === 1 ? '' : 's'} needing attention. ${todo.slice(0, 3).map(t => t[0]).join('. ')}.` : 'Nothing needs your attention right now.',
      ...alerts.filter(a => a.level === 'critical').slice(0, 2).map(a => a.text),
    ]
    const u = new SpeechSynthesisUtterance(lines.join(' '))
    u.lang = 'en-IN'; u.rate = 1.02; u.pitch = 0.95
    const v = synth.getVoices().find(x => /en-(IN|GB)/i.test(x.lang) && /male|daniel|rishi|google uk english male/i.test(x.name)) || synth.getVoices().find(x => /en-(IN|GB)/i.test(x.lang))
    if (v) u.voice = v
    u.onend = u.onerror = () => setSpeaking(false)
    synth.cancel(); synth.speak(u); setSpeaking(true)
  }
  const workOutDues = async () => {
    setDues({ busy: true, done: 0, total: 0 })
    try { const r = await getDuesSnapshot({ onProgress: p => setDues({ busy: true, ...p }) }); setDues({ total: r.total, count: r.count, of: r.of }) }
    catch (e) { setDues({ error: e.message || 'Could not work out dues' }) }
  }

  if (currentUser && !isAdminRole(currentUser.role)) return <div style={{ padding: 24, textAlign: 'center' }}>🔒 This command screen is for administrators.</div>
  const sec = id => () => onOpenSection?.(id)
  const stat = (v, l, s, go) => (
    <div className="panel click stat" role="button" tabIndex={0} onClick={go} onKeyDown={e => { if (e.key === 'Enter') go?.() }}>
      <div className="v">{v}</div><div className="l">{l}</div>{s && <div className="s">{s}</div>}
    </div>)

  return (
    <div className="jv">
      <style>{CSS}</style>
      {/* ── Header: identity, greeting, live clock ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 16 }}>
        <div style={{ position: 'relative', width: 46, height: 46, flex: 'none' }} aria-hidden="true">
          <div className="spin" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: `1.5px dashed ${CY}`, animation: 'jvSpin 10s linear infinite' }} />
          <div className="pulse" style={{ position: 'absolute', inset: 9, borderRadius: '50%', background: `radial-gradient(circle,#eafaff,${CY} 45%,rgba(61,224,255,.1) 70%)`, boxShadow: `0 0 22px ${CY}`, animation: 'jvPulse 2.4s ease-in-out infinite' }} />
        </div>
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <div className="mono" style={{ fontSize: 11, color: CY }}>J.A.R.V.I.S. · GNSI command · session {getSessionYear()}</div>
          <div style={{ fontSize: 'clamp(18px,2.4vw,24px)', fontWeight: 700, color: '#eafaff', marginTop: 3 }}>{greet}{firstName ? `, ${firstName}` : ''}. <span style={{ color: 'rgba(207,238,254,.7)', fontWeight: 500 }}>All systems online.</span></div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ font: `700 22px ${MONO}`, color: '#eafaff', textShadow: `0 0 12px ${CY}` }}>{now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
          <div className="mono" style={{ fontSize: 10, color: 'rgba(207,238,254,.6)' }}>{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {'speechSynthesis' in (typeof window !== 'undefined' ? window : {}) && <button type="button" data-ti-skip className="btn" onClick={brief} aria-pressed={speaking}>{speaking ? '■ Stop' : '🔊 Brief me'}</button>}
          {onClassic && <button type="button" data-ti-skip className="btn gold" onClick={onClassic}>Checks & reports</button>}
        </div>
      </div>

      {/* ── Top row: money · core ring · alerts ── */}
      <div className="grid g-top">
        <div className="panel click" role="button" tabIndex={0} onClick={sec('finance')} onKeyDown={e => { if (e.key === 'Enter') sec('finance')() }}>
          <div className="ph">Fees collected<em>session</em></div>
          <div className="big" style={{ color: '#fbe7a6', textShadow: '0 0 18px rgba(230,195,94,.45)' }}>{compact(d.totalFeeCollected)}</div>
          <div className="sub">This month {inr(thisMonth)} · Admission {compact(d.admFeeTotal)} · Flat {compact(d.flatFeeTotal)} · Course {compact(d.courseFeeTotal)}</div>
          <div className="bars" aria-label="Fees by month">{months.map((m, i) => <i key={m.month} className={i === curIdx ? 'now' : ''} style={{ height: `${Math.max(3, ((m.collected || 0) / maxM) * 100)}%` }} title={`${m.month}: ${inr(m.collected)}`} />)}</div>
          <div className="bl">{months.map(m => <span key={m.month}>{String(m.month).slice(0, 3)}</span>)}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 12, fontSize: 12.5 }}>
            <span>Net P&amp;L <b style={{ color: (d.netPL || 0) < 0 ? RED : GRN, fontFamily: MONO }}>{compact(d.netPL)}</b></span>
            <span>Expenses <b style={{ fontFamily: MONO }}>{compact(d.totalExpenses)}</b></span>
          </div>
        </div>

        <div className="panel core" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
          <div className="ph" style={{ alignSelf: 'stretch' }}>Attendance today<em>{d.totalToday ? `${d.presentToday}/${d.totalToday}` : 'not marked'}</em></div>
          <Ring value={att} size={190} stroke={12} spin color={att == null ? CY2 : att < 75 ? RED : att < 85 ? AMB : GRN} sub={att == null ? 'NO ROLL CALL YET' : `${d.absentToday || 0} ABSENT\n${d.lateToday || 0} LATE`} />
          <div style={{ display: 'flex', gap: 18, fontSize: 12, color: 'rgba(207,238,254,.7)' }}>
            <span><b style={{ color: '#eafaff', fontFamily: MONO }}>{Number(d.activeStudentCount ?? d.totalStudents ?? 0)}</b> students</span>
            <span><b style={{ color: '#eafaff', fontFamily: MONO }}>{d.activeStaffCnt ?? d.totalStaff ?? 0}</b> staff</span>
          </div>
          <button type="button" data-ti-skip className="btn" onClick={() => onNavigate?.('attendance')}>Open attendance</button>
        </div>

        <div className="panel">
          <div className="ph">Priority alerts<em>{alerts.filter(a => a.level === 'critical' || a.level === 'warning').length} active</em></div>
          {alerts.length ? alerts.slice(0, 7).map((a, i) => {
            const [col, tag] = LEVEL[a.level] || LEVEL.info
            return <div key={i} className="alert"><span className="tag" style={{ color: col }}>{tag}</span><span style={{ color: '#dff4ff' }}>{a.text}</span></div>
          }) : <div className="alert"><span className="tag" style={{ color: GRN }}>NOMINAL</span><span>No alerts. Everything is within normal range.</span></div>}
        </div>
      </div>

      {/* ── Gauges ── */}
      <div className="grid g-gauges" style={{ marginTop: 14 }}>
        {[
          [syllabus, 'Syllabus covered', d.totalSyllabusTopics ? `${d.completedTopics_st}/${d.totalSyllabusTopics} TOPICS` : '', 'syllabus', CY],
          [score, 'Average score', d.totalTests ? `${d.totalTests} TESTS` : 'NO MARKS YET', 'academic', GOLD],
          [hostel, 'Hostel occupied', d.hostelTotalRooms ? `${d.hostelOccupied}/${d.hostelTotalRooms} ROOMS` : '', 'hostel', '#9d8bff'],
          [enqConv, 'Enquiry → admission', d.totalEnquiries ? `${d.totalEnquiries} LEADS` : 'NO LEADS', 'enquiry', GRN],
        ].map(([v, l, s, id, col]) => (
          <div key={l} className="panel click" role="button" tabIndex={0} onClick={sec(id)} onKeyDown={e => { if (e.key === 'Enter') sec(id)() }} style={{ display: 'flex', justifyContent: 'center', padding: '16px 8px' }}>
            <Ring value={v} size={118} color={col} label={l} sub={s} />
          </div>))}
      </div>

      {/* ── Stats strip ── */}
      <div className="grid g-stats" style={{ marginTop: 14 }}>
        {stat(d.openEnquiries ?? 0, 'Open enquiries', `${d.totalEnquiries ?? 0} total`, sec('enquiry'))}
        {stat(d.unresolvedDoubts ?? 0, 'Doubts open', `${d.totalDoubts ?? 0} raised`, sec('doubts'))}
        {stat(d.taskOverdue ?? 0, 'Tasks overdue', `${d.taskPending ?? 0} pending`, sec('staff'))}
        {stat(d.activeBatches ?? 0, 'Active batches', `${d.totalBatches ?? 0} total`, sec('batches'))}
        {stat(d.totalEntranceCandidates ?? 0, 'Entrance candidates', `${d.totalEntranceExams ?? 0} exams`, sec('entrance'))}
        {stat(d.totalQBankQuestions ?? 0, 'Question bank', 'questions', sec('qbank'))}
      </div>

      {/* ── Action list + dues + quick jump ── */}
      <div className="grid g-bot" style={{ marginTop: 14 }}>
        <div className="panel">
          <div className="ph">Needs your attention<em>{todo.length} item{todo.length === 1 ? '' : 's'}</em></div>
          {todo.length ? todo.map(([t, go], i) => (
            <button key={i} type="button" data-ti-skip onClick={go} style={{ all: 'unset', boxSizing: 'border-box', width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderTop: i ? '1px dashed rgba(61,224,255,.16)' : 0, cursor: 'pointer', fontSize: 13.5, color: '#dff4ff' }}>
              <span style={{ color: AMB, fontFamily: MONO }}>▸</span><span style={{ flex: 1 }}>{t}</span><span className="mono" style={{ fontSize: 10, color: CY }}>Open</span>
            </button>)) : <div style={{ fontSize: 13, color: GRN }}>✓ Nothing pending. Good day, {firstName || 'Sir'}.</div>}
          <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(61,224,255,.2)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span className="mono" style={{ fontSize: 10.5, color: GOLD }}>Fee dues</span>
            {!dues && <button type="button" data-ti-skip className="btn gold" onClick={workOutDues}>Work out dues</button>}
            {dues?.busy && <span style={{ fontSize: 12.5 }}>Scanning… {dues.done || 0}{dues.total ? ` / ${dues.total}` : ''}</span>}
            {dues?.error && <span style={{ fontSize: 12.5, color: RED }}>{dues.error}</span>}
            {dues && !dues.busy && !dues.error && <>
              <b style={{ font: `700 20px ${MONO}`, color: '#fbe7a6' }}>{compact(dues.total)}</b>
              <span style={{ fontSize: 12 }}>{dues.count} of {dues.of} students owe</span>
              <button type="button" data-ti-skip className="btn" onClick={() => onNavigate?.('fees')}>Open fees</button></>}
          </div>
        </div>
        <div className="panel">
          <div className="ph">Quick jump</div>
          <div className="jump">
            {[['Fees', () => onNavigate?.('fees')], ['Students', () => onNavigate?.('students')], ['Attendance', () => onNavigate?.('attendance')], ['Accounts', () => onNavigate?.('accounts')],
              ['Finance report', sec('finance')], ['Students report', sec('students')], ['Dropout', sec('dropout')], ['Staff & HR', sec('staff')],
              ['Tests', sec('tests')], ['Syllabus', sec('syllabus')], ['Enquiry', sec('enquiry')], ['Connect', sec('connect')]].map(([l, go]) => (
              <button key={l} type="button" data-ti-skip onClick={go}>{l}</button>))}
          </div>
        </div>
      </div>
    </div>
  )
}
