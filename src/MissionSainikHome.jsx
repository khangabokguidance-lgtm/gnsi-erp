// MissionSainikHome.jsx — the Mission Sainik home screen, in a food-delivery-app style (Zomato-like): a red header with greeting and
// search, a swipeable row of offer banners (countdown, next test, deadline, notice), round "What's on your mind?" shortcuts, filter
// chips, a featured "today's task" card, upcoming tests as cards with a green score chip, and a Gold-style recognition card.
// Same props and data as before; only the look changed.
import { useMemo, useState } from 'react'
import { Icon, hasIcon } from './MissionSainikIcons'
import { NAV_GROUPS } from './lib/missionSainikNav'

const CSS = `
.zh{--red:#e23744;--red2:#cb202d;--ink:#1c1c1c;--sub:#696969;--line:#e8e8e8;--green:#24963f;--soft:#f8f8f8;display:grid;gap:22px;font-family:'Plus Jakarta Sans','Inter',system-ui,sans-serif;color:var(--ink)}
.zh *{box-sizing:border-box}
.zh{grid-template-columns:minmax(0,1fr);min-width:0;max-width:100%}.zh>*{min-width:0}
.zh button{font-family:inherit}
.zh-head{position:relative;border-radius:22px;padding:22px 22px 70px;color:#fff;overflow:visible;background:radial-gradient(500px 220px at 100% 0%,rgba(255,255,255,.18),transparent 60%),linear-gradient(135deg,#e23744 0%,#cb202d 60%,#a3121e 100%);box-shadow:0 18px 40px -24px rgba(203,32,45,.9)}
.zh-deco{position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none}.zh-deco::after{content:'';position:absolute;right:-40px;bottom:-60px;width:220px;height:220px;border-radius:50%;background:rgba(255,255,255,.08)}
.zh-loc,.zh-hello,.zh-sub{position:relative}.zh-loc{display:flex;align-items:center;gap:8px;font-size:13px;opacity:.95}
.zh-loc b{font-size:15px}
.zh-hello{margin:10px 0 2px;font-size:28px;font-weight:800;letter-spacing:-.02em;line-height:1.15}
.zh-sub{font-size:14px;opacity:.9}
.zh-search{position:absolute;left:18px;right:18px;bottom:-26px;z-index:2}
.zh-search .box{display:flex;align-items:center;gap:10px;height:52px;padding:0 16px;border-radius:14px;background:#fff;box-shadow:0 10px 30px -10px rgba(28,28,28,.35);border:1px solid var(--line)}
.zh-search .box svg{color:var(--red);flex:none}
.zh-search input{flex:1;min-width:0;border:0;outline:0;font-size:15px;font-family:inherit;color:var(--ink);background:transparent}
.zh-search input::placeholder{color:#9c9c9c}
.zh-results{position:absolute;left:0;right:0;top:58px;background:#fff;border-radius:14px;border:1px solid var(--line);box-shadow:0 18px 40px -16px rgba(28,28,28,.35);overflow:hidden;max-height:320px;overflow-y:auto}
.zh-results button{display:flex;align-items:center;gap:12px;width:100%;padding:12px 16px;border:0;border-bottom:1px solid var(--soft);background:#fff;text-align:left;cursor:pointer;font-size:14.5px;color:var(--ink)}
.zh-results button:hover,.zh-results button:focus-visible{background:#fff5f6}
.zh-results small{display:block;color:var(--sub);font-size:12px}
.zh-gap{height:18px}
.zh-h{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:0 2px 12px}
.zh-h h3{margin:0;font-size:20px;font-weight:800;letter-spacing:-.01em;color:var(--ink)}
.zh-h button{border:0;background:none;color:var(--red);font-weight:700;font-size:14px;cursor:pointer;padding:4px}
.zh-rail{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding:2px 2px 10px;-webkit-overflow-scrolling:touch;scrollbar-width:none}
.zh-rail::-webkit-scrollbar{display:none}
.zh-offer{flex:0 0 min(86%,340px);scroll-snap-align:start;position:relative;min-height:138px;border-radius:18px;padding:18px;color:#fff;overflow:hidden;border:0;text-align:left;cursor:pointer}
.zh-offer::after{content:'';position:absolute;right:-30px;top:-30px;width:130px;height:130px;border-radius:50%;background:rgba(255,255,255,.12)}
.zh-offer .tag{display:inline-block;font-size:10.5px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;background:rgba(255,255,255,.2);padding:4px 8px;border-radius:6px}
.zh-offer b{display:block;font-size:30px;font-weight:900;line-height:1.05;margin:10px 0 4px;letter-spacing:-.02em}
.zh-offer span.s{font-size:13.5px;opacity:.92;line-height:1.35;display:block;max-width:85%}
.zh-offer .em{position:absolute;right:14px;bottom:10px;font-size:46px;opacity:.95}
.zh-cats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 8px}
@media (min-width:900px){.zh-cats{grid-template-columns:repeat(8,minmax(0,1fr))}}
.zh-cat{display:flex;flex-direction:column;align-items:center;gap:8px;border:0;background:none;cursor:pointer;padding:0;color:var(--ink);font-size:13px;font-weight:600;text-align:center;line-height:1.2}
.zh-cat .c{width:72px;height:72px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:32px;box-shadow:inset 0 -6px 12px rgba(0,0,0,.06),0 6px 14px -10px rgba(0,0,0,.4);transition:transform .15s}
.zh-cat:hover .c,.zh-cat:focus-visible .c{transform:translateY(-3px)}
.zh-cat{position:relative}.zh-cat .bd{position:absolute;top:-4px;left:calc(50% + 18px)}
.zh-cat .bd i{font-style:normal;display:inline-block;min-width:20px;padding:2px 6px;border-radius:99px;background:var(--red);color:#fff;font-size:11px;font-weight:800;border:2px solid #fff}
.zh-chips{display:flex;gap:10px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
.zh-chips::-webkit-scrollbar{display:none}
.zh-chip{flex:none;display:inline-flex;align-items:center;gap:6px;padding:9px 14px;border-radius:10px;border:1px solid #d6d6d6;background:#fff;color:var(--ink);font-size:13.5px;font-weight:600;cursor:pointer;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.zh-chip.on{border-color:var(--red);color:var(--red);background:#fff5f6}
.zh-chip b{font-weight:800}
.zh-card{display:block;width:100%;border:0;padding:0;text-align:left;background:#fff;border-radius:20px;overflow:hidden;cursor:pointer;box-shadow:0 2px 10px rgba(28,28,28,.08);transition:transform .15s,box-shadow .15s}
.zh-card:hover{transform:translateY(-2px);box-shadow:0 10px 26px -12px rgba(28,28,28,.35)}
.zh-card .img{position:relative;height:150px;display:flex;align-items:flex-end;padding:14px;color:#fff;overflow:hidden}
.zh-card .img .big{position:absolute;right:14px;top:8px;font-size:64px;font-weight:900;letter-spacing:-.04em;opacity:.22;line-height:1}
.zh-card .img .ribbon{position:absolute;left:0;bottom:14px;padding:5px 12px 5px 14px;background:#256fef;color:#fff;font-size:12px;font-weight:800;border-radius:0 6px 6px 0;letter-spacing:.02em}
.zh-card .img .ribbon.red{background:var(--red)}
.zh-card .img .ribbon.green{background:var(--green)}
.zh-card .bd{padding:12px 14px 14px}
.zh-card .row{display:flex;align-items:center;justify-content:space-between;gap:10px}
.zh-card h4{margin:0;font-size:17px;font-weight:800;color:var(--ink);letter-spacing:-.01em}
.zh-rate{flex:none;display:inline-flex;align-items:center;gap:3px;padding:3px 7px;border-radius:7px;background:var(--green);color:#fff;font-size:13px;font-weight:800}
.zh-rate.mid{background:#e1a10a}.zh-rate.low{background:#e23744}
.zh-meta{display:flex;flex-wrap:wrap;gap:4px 10px;margin-top:4px;font-size:13px;color:var(--sub)}
.zh-meta i{font-style:normal}
.zh-strip{margin-top:10px;padding-top:10px;border-top:1px dashed var(--line);display:flex;align-items:center;gap:8px;font-size:12.5px;color:#256fef;font-weight:700}
.zh-strip.red{color:var(--red)}.zh-strip.green{color:var(--green)}
.zh-grid{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
@media (min-width:700px){.zh-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (min-width:1100px){.zh-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
.zh-gold{border-radius:20px;padding:18px;color:#fff;background:radial-gradient(400px 180px at 100% 0%,rgba(230,195,94,.3),transparent 60%),linear-gradient(135deg,#1c1c1c,#2d2416);border:1px solid #5a4a22}
.zh-gold .top{display:flex;align-items:center;gap:14px}
.zh-gold .badge{width:54px;height:54px;border-radius:14px;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#f6d77a,#b8923a);color:#1c1c1c;flex:none}
.zh-gold .lv{font-size:11px;font-weight:800;letter-spacing:.16em;color:#e6c35e;text-transform:uppercase}
.zh-gold h4{color:#fff;margin:2px 0 0;font-size:19px;font-weight:800}
.zh-gold .bar{height:8px;border-radius:99px;background:rgba(255,255,255,.12);margin:14px 0 6px;overflow:hidden}.zh-gold .bar i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#b8923a,#f6d77a)}
.zh-gold small{color:rgba(255,255,255,.7);font-size:12.5px}
.zh-gold .week{display:flex;gap:6px;margin-top:12px}.zh-gold .week i{flex:1;height:30px;border-radius:8px;background:rgba(255,255,255,.08);display:flex;align-items:center;justify-content:center;color:#ff8a3d}
.zh-gold .week i.on{background:rgba(255,138,61,.18)}
.zh-gold .bdg{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.zh-gold .bdg span{padding:5px 10px;border-radius:99px;font-size:12px;font-weight:700;background:rgba(255,255,255,.08);color:rgba(255,255,255,.55)}.zh-gold .bdg span.on{background:rgba(230,195,94,.18);color:#f1dca0}
.zh-two{display:grid;gap:22px;grid-template-columns:minmax(0,1fr)}
@media (min-width:1000px){.zh-two{grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);align-items:start}}
.zh-roles{display:flex;flex-wrap:wrap;gap:8px}
.zh-role{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:99px;border:1px solid #f3c5ca;background:#fff5f6;color:var(--red2);font-weight:700;font-size:13px;cursor:pointer}
.zh-done{display:flex;align-items:center;gap:12px;padding:18px;border-radius:20px;background:#effaf2;color:var(--green);font-weight:700;border:1px solid #c9ebd2}
.zh-notice{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:14px;background:#fff8e6;border:1px solid #ffe2a3;color:#6b4a00;font-size:14px}
.zh-notice b{flex:none;color:#b07a00}
@media (max-width:899px){.zh{gap:20px}.zh-head{border-radius:0 0 22px 22px;margin:-14px -12px 0;padding:18px 16px 66px}.zh-hello{font-size:24px}.zh-search{left:12px;right:12px}.zh-cat .c{width:64px;height:64px;font-size:28px}.zh-card .img{height:132px}}
`

// "What's on your mind?" — round shortcuts (emoji on a pastel circle).
const CATS = [
  ['prebuilder', 'Upload', '⬆️', '#ffe9e3'], ['practicebuilder', 'Practice', '🧩', '#e6f4ff'], ['mine', 'My tasks', '✅', '#e9f9ee'], ['syllabus', 'Syllabus', '📘', '#fff3d6'],
  ['pyq', 'PYQs', '📚', '#f1eaff'], ['league', 'League', '🏆', '#fff0e0'], ['marks', 'Marks', '📝', '#e7f6f8'], ['guide', 'Help', '💬', '#ffe8f0'],
]
const IMG = [['#ff7e5f', '#e23744'], ['#4facfe', '#256fef'], ['#43cea2', '#185a9d'], ['#f7971e', '#e23744'], ['#8e2de2', '#4a00e0'], ['#11998e', '#24963f']]
const Ic = ({ id, size = 20, fallback }) => (hasIcon(id) ? <Icon name={id} size={size} /> : <span aria-hidden="true">{fallback}</span>)

export default function MissionSainikHome({ upcoming = [], announcement, name, stats, game, nextTask, onGo, onOpenTask, quick = [], flow, myPanel = [], showLeague = false }) {
  const [q, setQ] = useState('')
  const hour = new Date().getHours()
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const first = String(name || '').replace(/^(sir|miss|mr|mrs)\s+/i, '').split(' ')[0] || 'Teacher'
  const sections = useMemo(() => NAV_GROUPS.flatMap(g => g.items.map(([id, ic, label]) => ({ id, ic, label, group: g.title }))).filter(x => x.id !== 'league' || showLeague), [showLeague])
  const cats = CATS.filter(c => c[0] !== 'league' || showLeague)
  const needle = q.trim().toLowerCase()
  const results = needle ? sections.filter(s => (s.label + ' ' + s.group + ' ' + s.id).toLowerCase().includes(needle)).slice(0, 8) : []
  const examDays = parseInt(stats.examLabel, 10)
  const badgeOf = id => quick.find(x => x.id === id)?.badge

  const offers = [
    Number.isFinite(examDays) && { k: 'countdown', tag: 'AISSEE 2027', big: `${examDays} days`, s: 'to the Sainik School entrance exam. Every question counts.', em: '⏳', c: IMG[0], go: 'schedule' },
    stats.nextTest && stats.nextTest !== 'Done' && { k: 'next', tag: 'Next Pre Mock', big: `PMT-${String(stats.nextTest).padStart(2, '0')}`, s: `${stats.inLabel} sections in · ${stats.approved} approved`, em: '🎯', c: IMG[1], go: 'prebuilder' },
    { k: 'deadline', tag: 'Submission', big: stats.deadlineLabel, s: 'Finish your sections and upload before the deadline.', em: '⏰', c: IMG[3], go: 'mine' },
    showLeague && { k: 'league', tag: 'Teacher League', big: 'Climb the board', s: 'Accepted work, early uploads and quality questions earn points.', em: '🏆', c: IMG[4], go: 'league' },
    announcement && { k: 'notice', tag: 'Notice', big: 'From the office', s: announcement, em: '📣', c: IMG[2], go: null },
  ].filter(Boolean)

  const chips = [
    ['overdue', `Overdue`, stats.overdue, 'mine', Number(stats.overdue) > 0],
    ['in', 'Sections in', stats.inLabel, 'mine', false],
    ['approved', 'Approved', stats.approved, 'mine', false],
    ['pct', 'Programme', `${stats.pct}%`, 'insights', false],
  ]
  const rate = p => (p >= 70 ? '' : p >= 35 ? ' mid' : ' low')

  return (
    <div className="zh" data-ti-skip>
      <style>{CSS}</style>

      <header className="zh-head">
        <span className="zh-deco" aria-hidden="true" />
        <div className="zh-loc"><span aria-hidden="true">📍</span><span><b>GNSI · Khangabok</b> · Mission Sainik 2027</span></div>
        <div className="zh-hello">{hello}, {first} 👋</div>
        <div className="zh-sub">{stats.pct}% of the programme approved · {stats.deadlineLabel}</div>
        <div className="zh-search">
          <div className="box"><Icon name="search" size={20} />
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search “upload”, “PYQs”, “marks”…" aria-label="Search Mission Sainik"
              onKeyDown={e => { if (e.key === 'Enter' && results[0]) { onGo(results[0].id); setQ('') } else if (e.key === 'Escape') setQ('') }} />
          </div>
          {results.length > 0 && (
            <div className="zh-results" role="listbox" aria-label="Sections">
              {results.map(r => (
                <button key={r.id} type="button" role="option" aria-selected="false" onClick={() => { onGo(r.id); setQ('') }}>
                  <span style={{ width: 22, textAlign: 'center' }}><Ic id={r.id} fallback={r.ic} /></span>
                  <span>{r.label}<small>{r.group}</small></span>
                </button>))}
            </div>)}
        </div>
      </header>
      <div className="zh-gap" aria-hidden="true" />

      <section aria-label="Highlights">
        <div className="zh-rail">
          {offers.map(o => (
            <button key={o.k} type="button" className="zh-offer" data-ti-skip style={{ background: `linear-gradient(135deg,${o.c[0]},${o.c[1]})`, cursor: o.go ? 'pointer' : 'default' }} onClick={o.go ? () => onGo(o.go) : undefined}>
              <span className="tag">{o.tag}</span><b>{o.big}</b><span className="s">{o.s}</span><span className="em" aria-hidden="true">{o.em}</span>
            </button>))}
        </div>
      </section>

      <section aria-label="Shortcuts">
        <div className="zh-h"><h3>{first}, what’s on your mind?</h3></div>
        <div className="zh-cats">
          {cats.map(([id, label, em, bg]) => (
            <button key={id} type="button" className="zh-cat" data-ti-skip onClick={() => onGo(id)}>
              <span className="c" style={{ background: bg }} aria-hidden="true">{em}</span>
              {badgeOf(id) ? <span className="bd"><i>{badgeOf(id)}</i></span> : null}
              {label}
            </button>))}
        </div>
      </section>

      <div className="zh-chips" role="group" aria-label="At a glance">
        {chips.map(([k, l, v, go, alert]) => (
          <button key={k} type="button" className={'zh-chip' + (alert ? ' on' : '')} data-ti-skip onClick={() => onGo(go)}>{alert ? '⚠️ ' : ''}{l} <b>{v}</b></button>))}
      </div>

      <div className="zh-two">
        <div style={{ display: 'grid', gap: 22, minWidth: 0 }}>
          <section aria-label="Today's task">
            <div className="zh-h"><h3>Today’s pick for you</h3><button type="button" onClick={() => onGo('mine')}>All tasks ›</button></div>
            {nextTask ? (
              <button type="button" className="zh-card" onClick={() => onOpenTask(nextTask.row)}>
                <div className="img" style={{ background: `linear-gradient(135deg,${(nextTask.late ? IMG[0] : IMG[1])[0]},${(nextTask.late ? IMG[0] : IMG[1])[1]})` }}>
                  <span className="big" aria-hidden="true">{nextTask.late ? '!' : '✎'}</span>
                  <span className={'ribbon' + (nextTask.late ? ' red' : '')}>{nextTask.late ? 'OVERDUE · do it first' : 'NEXT UP'}</span>
                </div>
                <div className="bd">
                  <div className="row"><h4>{nextTask.title}</h4><span className="zh-rate low" style={nextTask.late ? undefined : { background: '#256fef' }}>{nextTask.late ? 'Late' : 'Open'}</span></div>
                  <div className="zh-meta"><i>{nextTask.sub}</i></div>
                  <div className={'zh-strip' + (nextTask.late ? ' red' : '')}><span aria-hidden="true">{nextTask.late ? '⏰' : '⚡'}</span>{nextTask.late ? (showLeague ? 'Overdue sections cost League points — submit to win them back' : 'This section is overdue — please submit it today') : (showLeague ? 'Submit early: +10 bonus points in the Teacher League' : 'Submit early — it helps the whole team')}</div>
                </div>
              </button>
            ) : <div className="zh-done"><span aria-hidden="true" style={{ fontSize: 24 }}>🎉</span>You are all caught up. Help a colleague verify, or add practice questions.</div>}
          </section>

          {flow}

          {upcoming.length > 0 && (
            <section aria-label="Upcoming tests">
              <div className="zh-h"><h3>Upcoming tests</h3><button type="button" onClick={() => onGo('schedule')}>Full schedule ›</button></div>
              <div className="zh-grid">
                {upcoming.map((u, i) => {
                  const pct = u.total ? Math.round((u.done / u.total) * 100) : 0, c = IMG[(i + 1) % IMG.length]
                  const when = u.days === 0 ? 'Today' : u.days === 1 ? 'Tomorrow' : `In ${u.days} days`
                  return (
                    <button key={u.id} type="button" className="zh-card" onClick={() => onGo('schedule')}>
                      <div className="img" style={{ background: `linear-gradient(135deg,${c[0]},${c[1]})` }}>
                        <span className="big" aria-hidden="true">{String(u.id).replace(/\D/g, '')}</span>
                        <span className={'ribbon' + (u.days <= 1 ? ' red' : u.days <= 5 ? '' : ' green')}>{when}</span>
                      </div>
                      <div className="bd">
                        <div className="row"><h4>{u.id}</h4><span className={'zh-rate' + rate(pct)}>{pct}% ★</span></div>
                        <div className="zh-meta"><i>{u.date} · {u.day}</i><i>•</i><i>{u.done}/{u.total} sections in</i></div>
                        <div className={'zh-strip' + (pct >= 100 ? ' green' : '')}><span aria-hidden="true">{pct >= 100 ? '✅' : '📝'}</span>{pct >= 100 ? 'Every section is in' : `Drafts due ${u.drafts}`}</div>
                      </div>
                    </button>)
                })}
              </div>
            </section>)}
        </div>

        <aside style={{ display: 'grid', gap: 22, minWidth: 0 }} aria-label="You">
          <section className="zh-gold" aria-label="Recognition">
            <div className="top">
              <span className="badge"><Icon name="certs" size={28} /></span>
              <span style={{ flex: 1, minWidth: 0 }}><span className="lv">Mission Gold · Level {game.level + 1}</span><h4>{game.levelTitle}</h4></span>
              <span style={{ textAlign: 'center', color: '#ff8a3d' }}><Icon name="flame" size={26} fill="currentColor" stroke={1.2} /><b style={{ display: 'block', color: '#fff', fontSize: 18 }}>{game.streak}</b><small>day{game.streak === 1 ? '' : 's'}</small></span>
            </div>
            <div className="bar"><i style={{ width: game.levelPct + '%' }} /></div>
            <small>{game.xp} XP · {game.toNext} XP to the next level</small>
            <div className="week" aria-label="Last 7 days">{game.week.map(d => <i key={d.d} title={d.d} className={d.on ? 'on' : ''}>{d.on ? <Icon name="flame" size={15} fill="currentColor" stroke={1.2} /> : null}</i>)}</div>
            <div className="bdg">{game.badges.map(b => <span key={b.id} className={b.on ? 'on' : ''} title={b.on ? 'Unlocked' : 'Locked'}>{b.icon} {b.label}</span>)}</div>
            {showLeague && <button type="button" onClick={() => onGo('league')} style={{ marginTop: 14, width: '100%', padding: '11px 14px', borderRadius: 12, border: 0, background: 'linear-gradient(90deg,#b8923a,#f6d77a)', color: '#1c1c1c', fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>See the Teacher League 🏆</button>}
          </section>

          {myPanel.length > 0 && (
            <section aria-label="Your place on the panel">
              <div className="zh-h"><h3>Your subjects</h3></div>
              <div className="zh-roles">
                {myPanel.map((m, i) => (
                  <button key={m.subject + m.role + i} type="button" className="zh-role" onClick={() => onGo(m.role === 'setter' ? 'mine' : 'practice')}>
                    <Icon name={m.role === 'setter' ? 'prebuilder' : 'practice'} size={16} />{m.subject}<span style={{ fontWeight: 500, color: '#9c4a52' }}>· {m.role}</span>
                  </button>))}
              </div>
            </section>)}

          {quick.length > 0 && (
            <section aria-label="Quick access">
              <div className="zh-h"><h3>Quick access</h3></div>
              <div className="zh-chips" style={{ flexWrap: 'wrap' }}>
                {quick.map(x => (
                  <button key={x.id} type="button" className="zh-chip" data-ti-skip onClick={() => onGo(x.id)}>
                    <Ic id={x.id} size={16} fallback={x.icon} />{x.label}{x.badge ? <b style={{ color: '#e23744' }}>{x.badge}</b> : null}
                  </button>))}
              </div>
            </section>)}
        </aside>
      </div>
    </div>
  )
}
