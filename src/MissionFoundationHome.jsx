// MissionFoundationHome.jsx — Mission Foundation's home screen in a food-delivery-app style (Swiggy-like): an orange header with location
// and search, a big offer-style banner for the next Monday test with its next step, round "What's on your mind?" circles for the six
// steps of the test cycle (each with a progress ring), the teacher's to-do as swipeable "order" cards, and the 8 tests as
// restaurant-style list cards. Same data and props as the old HomeDashboard (plus `sections` for search).
import { useMemo, useState } from 'react'
import { Faces } from './MissionFoundationFaces'
import { BATCHES, focusTest, cycleFor, nameMatches, isSetter, settersOf } from './missionFoundationData'

const fmt = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '—')
const STEP_TAB = { teach: 'teaching', papers: 'mine', conduct: 'conduct', marks: 'marks', results: 'analyser', prizes: 'prizes' }
const STEP = { teach: ['📖', '#fff1e6'], papers: ['📝', '#e9f3ff'], conduct: ['🏫', '#eafaf0'], marks: ['✍️', '#fff7d6'], results: ['📊', '#f2ecff'], prizes: ['🏆', '#ffeef3'] }
const NEXT_TEXT = {
  teach: 'Tick the chapters you have taught for this test.', papers: 'Setters finish papers, checkers check, an admin approves.',
  conduct: 'Work through the test-day checklist and print the sheets.', marks: 'Enter every student’s marks, subject by subject.',
  results: 'See the analysis, then publish the results.', prizes: 'Hand over the prizes and print the certificates.',
}
const IMG = [['#fc8019', '#e85d04'], ['#ff6f61', '#e23744'], ['#ffb347', '#fc8019'], ['#4facfe', '#2563eb'], ['#43cea2', '#16a34a'], ['#a18cd1', '#7c3aed'], ['#f7971e', '#d97706'], ['#ff758c', '#ff7eb3']]

const CSS = `
.sw{--or:#fc8019;--or2:#e85d04;--ink:#02060c;--sub:#686b78;--line:#e9e9eb;--green:#1ba672;display:grid;grid-template-columns:minmax(0,1fr);gap:24px;font-family:'Plus Jakarta Sans','Inter',system-ui,sans-serif;color:var(--ink)}
.sw *{box-sizing:border-box}.sw>*{min-width:0}.sw button{font-family:inherit}
.sw-head{position:relative;padding:18px 18px 74px;border-radius:24px;color:#fff;background:linear-gradient(160deg,#ff9a3c 0%,#fc8019 45%,#e85d04 100%);box-shadow:0 18px 40px -24px rgba(232,93,4,.9)}
.sw-deco{position:absolute;inset:0;border-radius:inherit;overflow:hidden;pointer-events:none}
.sw-deco::before{content:'';position:absolute;left:-50px;bottom:-80px;width:200px;height:200px;border-radius:50%;background:rgba(255,255,255,.1)}
.sw-deco::after{content:'';position:absolute;right:-30px;top:-50px;width:170px;height:170px;border-radius:50%;background:rgba(255,255,255,.12)}
.sw-loc{position:relative;display:flex;align-items:center;gap:8px}
.sw-loc .pin{width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.22);display:flex;align-items:center;justify-content:center;font-size:17px}
.sw-loc b{display:block;font-size:17px;font-weight:800}.sw-loc small{display:block;font-size:12.5px;opacity:.9}
.sw-hi{position:relative;margin:14px 0 0;font-size:26px;font-weight:800;letter-spacing:-.02em;line-height:1.15}
.sw-search{position:absolute;left:16px;right:16px;bottom:-26px;z-index:2}
.sw-search .box{display:flex;align-items:center;gap:10px;height:52px;padding:0 16px;border-radius:14px;background:#fff;border:1px solid var(--line);box-shadow:0 10px 28px -12px rgba(2,6,12,.35);color:var(--sub)}
.sw-search input{flex:1;min-width:0;border:0;outline:0;font-size:15px;font-family:inherit;color:var(--ink);background:transparent}
.sw-res{position:absolute;left:0;right:0;top:58px;max-height:320px;overflow-y:auto;background:#fff;border-radius:14px;border:1px solid var(--line);box-shadow:0 18px 40px -16px rgba(2,6,12,.35)}
.sw-res button{display:block;width:100%;text-align:left;padding:12px 16px;border:0;border-bottom:1px solid #f4f4f5;background:#fff;cursor:pointer;font-size:14.5px;color:var(--ink)}
.sw-res button:hover,.sw-res button:focus-visible{background:#fff4ec}.sw-res small{display:block;color:var(--sub);font-size:12px}
.sw-gap{height:16px}
.sw-banner{position:relative;display:block;width:100%;border:0;text-align:left;cursor:pointer;border-radius:22px;padding:22px;overflow:hidden;color:#fff;background:linear-gradient(120deg,#2b1055 0%,#7597de 140%)}
.sw-banner::after{content:'';position:absolute;right:-40px;bottom:-60px;width:220px;height:220px;border-radius:50%;background:rgba(255,255,255,.08)}
.sw-banner .k{display:inline-block;font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#ffd08a}
.sw-banner .big{display:block;margin:8px 0 2px;font-size:34px;font-weight:900;letter-spacing:-.03em;line-height:1.05}
.sw-banner .s{display:block;font-size:14px;opacity:.9;max-width:520px}
.sw-banner .cta{position:relative;z-index:1;display:inline-flex;align-items:center;gap:8px;margin-top:14px;padding:10px 16px;border-radius:12px;background:var(--or);color:#fff;font-weight:800;font-size:14px;box-shadow:0 8px 18px -8px rgba(252,128,25,.9)}
.sw-banner .em{position:absolute;right:18px;top:18px;font-size:64px;line-height:1}
.sw-h{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:0 2px 12px}
.sw-h h3{margin:0;font-size:20px;font-weight:800;letter-spacing:-.02em}.sw-h button{border:0;background:none;color:var(--or2);font-weight:800;font-size:14px;cursor:pointer}
.sw-mind{display:flex;gap:18px;overflow-x:auto;scrollbar-width:none;padding:4px 2px 6px}.sw-mind::-webkit-scrollbar{display:none}
.sw-step{flex:none;width:86px;display:flex;flex-direction:column;align-items:center;gap:8px;border:0;background:none;cursor:pointer;padding:0;color:var(--ink);font-size:13px;font-weight:700;text-align:center;line-height:1.2}
.sw-ring{position:relative;width:80px;height:80px;border-radius:50%;display:flex;align-items:center;justify-content:center}
.sw-ring .in{width:68px;height:68px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:30px;background:#fff}
.sw-ring .ok{position:absolute;right:0;bottom:2px;width:24px;height:24px;border-radius:50%;background:var(--green);color:#fff;font-size:13px;display:flex;align-items:center;justify-content:center;border:2px solid #fff}
.sw-step small{display:block;font-size:11px;font-weight:700;color:var(--sub)}
.sw-step.now .in{box-shadow:0 0 0 3px #fff,0 0 0 5px var(--or)}
.sw-orders{display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:2px 2px 8px}.sw-orders::-webkit-scrollbar{display:none}
.sw-order{flex:0 0 min(84%,300px);scroll-snap-align:start;border:1px solid var(--line);border-radius:18px;background:#fff;padding:14px;text-align:left;cursor:pointer;box-shadow:0 4px 14px -8px rgba(2,6,12,.2)}
.sw-order .st{display:inline-block;padding:3px 8px;border-radius:6px;font-size:11px;font-weight:800;letter-spacing:.06em;text-transform:uppercase}
.sw-order h4{margin:8px 0 2px;font-size:17px;font-weight:800}
.sw-order .m{font-size:13px;color:var(--sub)}
.sw-order .ft{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:12px;padding-top:10px;border-top:1px dashed var(--line);font-size:13px;font-weight:800;color:var(--or2)}
.sw-list{display:grid;gap:18px}
@media (min-width:900px){.sw-list{grid-template-columns:repeat(2,minmax(0,1fr))}}
.sw-rest{display:grid;grid-template-columns:132px minmax(0,1fr);gap:16px;align-items:center;border:0;background:none;padding:0;text-align:left;cursor:pointer;color:var(--ink)}
.sw-rest .img{position:relative;height:132px;border-radius:18px;overflow:hidden;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 18px -12px rgba(2,6,12,.5)}
.sw-rest .img .no{font-size:54px;font-weight:900;color:rgba(255,255,255,.92);letter-spacing:-.04em}
.sw-rest .img .off{position:absolute;left:0;right:0;bottom:0;padding:22px 10px 8px;background:linear-gradient(180deg,transparent,rgba(0,0,0,.75));color:#fff;font-size:14px;font-weight:900;letter-spacing:-.01em;text-transform:uppercase;line-height:1.05}
.sw-rest h4{margin:0;font-size:17px;font-weight:800;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-rate{display:flex;align-items:center;gap:6px;margin-top:3px;font-size:14.5px;font-weight:800}
.sw-rate .star{width:18px;height:18px;border-radius:50%;background:var(--green);color:#fff;font-size:10px;display:inline-flex;align-items:center;justify-content:center}
.sw-rate .star.mid{background:#f2a20c}.sw-rate .star.low{background:#e23744}
.sw-rest .m{margin-top:2px;font-size:13.5px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sw-bars{display:grid;grid-template-columns:repeat(6,1fr);gap:3px;margin-top:8px}.sw-bars i{height:6px;border-radius:3px;background:#ececee}.sw-bars i.done{background:var(--green)}.sw-bars i.now{background:var(--or)}
.sw-rest.cur .img{outline:3px solid var(--or);outline-offset:3px}
.sw-empty{padding:18px;border-radius:18px;background:#effaf4;border:1px solid #c7ecd8;color:var(--green);font-weight:700}
.sw-start{border-radius:22px;padding:22px;background:#fff7f0;border:1px solid #ffd9bd}
.sw-start ol{margin:8px 0 0;padding-left:20px;line-height:1.9}
.sw-start .b{display:inline-block;margin:14px 8px 0 0;padding:10px 16px;border-radius:12px;border:0;background:var(--or);color:#fff;font-weight:800;cursor:pointer}
.sw-start .b.g{background:#fff;color:var(--or2);border:1.5px solid var(--or)}
@media (max-width:899px){.sw{gap:22px}.sw-head{border-radius:0 0 24px 24px;margin:-14px -12px 0;padding:16px 16px 70px}.sw-hi{font-size:22px}.sw-search{left:12px;right:12px}.sw-banner .big{font-size:28px}.sw-banner .em{font-size:48px}.sw-rest{grid-template-columns:112px minmax(0,1fr);gap:12px}.sw-rest .img{height:112px}.sw-rest .img .no{font-size:44px}}
`

export function HomeDashboard({ photoOf = x => x, tests, ctx, today, me, isAdmin, papers, testById, setTab, setOpenTest, sections = [] }) {
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const results = needle ? sections.filter(s => (s.label + ' ' + (s.hint || '')).toLowerCase().includes(needle)).slice(0, 8) : []
  const firstName = String(me || '').replace(/^(sir|madam|miss|mr|mrs)\s+/i, '').split(' ')[0]
  const hour = new Date().getHours()
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const cycles = useMemo(() => Object.fromEntries(tests.map(t => [t.id, cycleFor(t, ctx)])), [tests, ctx])

  const head = (
    <header className="sw-head">
      <span className="sw-deco" aria-hidden="true" />
      <div className="sw-loc"><span className="pin" aria-hidden="true">📍</span><span><b>Mission Foundation ▾</b><small>GNSI · Khangabok · Udaan &amp; Pragati</small></span></div>
      <div className="sw-hi">{hello}{firstName ? `, ${firstName}` : ''}! 👋</div>
      <div className="sw-search">
        <div className="box"><span aria-hidden="true">🔍</span>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search for “marks”, “papers”, “prizes”…" aria-label="Search Mission Foundation"
            onKeyDown={e => { if (e.key === 'Enter' && results[0]) { setTab(results[0].id); setQ('') } else if (e.key === 'Escape') setQ('') }} />
        </div>
        {results.length > 0 && <div className="sw-res" role="listbox" aria-label="Sections">
          {results.map(r => <button key={r.id} type="button" role="option" aria-selected="false" onClick={() => { setTab(r.id); setQ('') }}>{r.label}<small>{r.hint}</small></button>)}
        </div>}
      </div>
    </header>)

  if (!tests.length) return (
    <div className="sw" data-ti-skip><style>{CSS}</style>{head}<div className="sw-gap" />
      <section className="sw-start">
        <div className="sw-h"><h3>Welcome to Mission Foundation 🚀</h3></div>
        <ol>
          <li><b>Teachers</b>: check who teaches each subject. The timetable teachers are already filled in.</li>
          <li><b>Schedule</b>: {isAdmin ? 'press "Create schedule" to make the 8 Monday tests.' : 'an admin makes the 8 Monday tests.'}</li>
          <li>Every teacher then uses <b>Tasks</b>, <b>Foundation paper</b> and <b>Syllabus</b>. This screen shows what to do next.</li>
        </ol>
        <button type="button" className="b" data-ti-skip onClick={() => setTab('schedule')}>Open Schedule</button>
        <button type="button" className="b g" data-ti-skip onClick={() => setTab('teachers')}>Open Teachers</button>
      </section>
    </div>)

  const focus = focusTest(tests, today)
  const cycle = cycles[focus.id]
  const next = cycle.steps[cycle.current]
  const days = Math.round((new Date(focus.test_date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000)
  const when = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days > 1 ? `In ${days} days` : `${-days} days ago`
  const myTodo = papers.filter(p => (isSetter(me, p) && p.status === 'Pending') || (nameMatches(me, p.verifier) && p.status === 'Submitted'))
    .map(p => ({ ...p, test: testById[p.test_id] })).filter(p => p.test).sort((a, b) => a.test.test_date.localeCompare(b.test.test_date)).slice(0, 8)
  const goStep = key => { if (key === 'teach' || key === 'conduct') setOpenTest(focus.id); setTab(STEP_TAB[key]) }
  const pctOf = c => Math.round((c.steps.reduce((a, s) => a + Math.min(1, s.value), 0) / c.steps.length) * 100)

  return (
    <div className="sw" data-ti-skip>
      <style>{CSS}</style>
      {head}
      <div className="sw-gap" aria-hidden="true" />

      <button type="button" className="sw-banner" data-ti-skip onClick={() => (next ? goStep(next.key) : setTab('results'))}>
        <span className="k">{focus.title || 'Test ' + focus.test_no} · {fmt(focus.test_date)}</span>
        <span className="big">{when.toUpperCase()}</span>
        <span className="s">{(focus.batches || BATCHES).join(' & ')}{focus.venue ? ' · ' + focus.venue : ''}{focus.start_time ? ' · ' + focus.start_time : ''}{next ? ` — next: ${next.label}. ${NEXT_TEXT[next.key]}` : ' — complete, prizes included 🎉'}</span>
        <span className="cta">{next ? `${STEP[next.key][0]} ${next.label} →` : 'See results →'}</span>
        <span className="em" aria-hidden="true">{next ? STEP[next.key][0] : '🎉'}</span>
      </button>

      <section aria-label="Test cycle">
        <div className="sw-h"><h3>{firstName ? `${firstName}, what’s on your mind?` : 'What’s on your mind?'}</h3></div>
        <div className="sw-mind">
          {cycle.steps.map((s, i) => {
            const v = Math.round(Math.min(1, s.value) * 100), now = i === cycle.current, done = s.value >= 1
            return (
              <button key={s.key} type="button" className={'sw-step' + (now ? ' now' : '')} data-ti-skip onClick={() => goStep(s.key)} title={s.note}>
                <span className="sw-ring" style={{ background: `conic-gradient(${done ? '#1ba672' : '#fc8019'} ${v * 3.6}deg, ${STEP[s.key][1]} 0)` }}>
                  <span className="in" style={{ background: STEP[s.key][1] }} aria-hidden="true">{STEP[s.key][0]}</span>
                  {done && <span className="ok" aria-hidden="true">✓</span>}
                </span>
                {s.label}<small>{done ? 'Done' : now ? 'Now' : `${v}%`}</small>
              </button>)
          })}
        </div>
      </section>

      <section aria-label="My to-do">
        <div className="sw-h"><h3>Your to-do {myTodo.length ? `(${myTodo.length})` : ''}</h3><button type="button" data-ti-skip onClick={() => setTab('mine')}>All my papers ›</button></div>
        {!me ? <div className="sw-empty">Sign in to see your papers.</div> : !myTodo.length ? <div className="sw-empty">✅ Nothing waiting for you. Enjoy your chai!</div> : (
          <div className="sw-orders">
            {myTodo.map(p => {
              const set = isSetter(me, p) && p.status === 'Pending'
              return (
                <button key={p.id} type="button" className="sw-order" data-ti-skip onClick={() => setTab('mine')}>
                  <span className="st" style={{ background: set ? '#fff1e6' : '#e9f3ff', color: set ? '#e85d04' : '#2563eb' }}>{set ? 'Set paper' : 'Check paper'}</span>
                  <h4>{p.subject}</h4>
                  <div className="m">{p.test.title || 'Test ' + p.test.test_no} · {fmt(p.test.test_date)}</div>
                  <div style={{ marginTop: 10 }}><Faces names={[...settersOf(p), p.verifier]} photoOf={photoOf} size={30} /></div>
                  <div className="ft"><span>{set ? 'Write the paper' : 'Check and pass it'}</span><span>Open →</span></div>
                </button>)
            })}
          </div>)}
      </section>

      <section aria-label="All tests">
        <div className="sw-h"><h3>All {tests.length} tests</h3><button type="button" data-ti-skip onClick={() => setTab('schedule')}>Schedule ›</button></div>
        <div className="sw-list">
          {tests.map((t, i) => {
            const c = cycles[t.id], pct = pctOf(c), d = Math.round((new Date(t.test_date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000)
            const off = c.current >= c.steps.length ? 'Completed' : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d > 1 ? `In ${d} days` : `Next: ${c.steps[c.current]?.label || ''}`
            return (
              <button key={t.id} type="button" className={'sw-rest' + (t.id === focus.id ? ' cur' : '')} data-ti-skip onClick={() => { setOpenTest(t.id); setTab('conduct') }}>
                <span className="img" style={{ background: `linear-gradient(135deg,${IMG[i % IMG.length][0]},${IMG[i % IMG.length][1]})` }}>
                  <span className="no" aria-hidden="true">{t.test_no}</span><span className="off">{off}</span>
                </span>
                <span style={{ minWidth: 0 }}>
                  <h4>{t.title || 'Test ' + t.test_no}</h4>
                  <span className="sw-rate"><span className={'star' + (pct >= 70 ? '' : pct >= 35 ? ' mid' : ' low')} aria-hidden="true">★</span>{pct}% <span style={{ color: '#686b78', fontWeight: 600 }}>• {fmt(t.test_date)}</span></span>
                  <span className="m" style={{ display: 'block' }}>{(t.batches || BATCHES).join(', ')}{t.venue ? ' · ' + t.venue : ''}</span>
                  <span className="sw-bars" aria-label={`${pct}% through the test cycle`}>{c.steps.map((s, k) => <i key={s.key} className={s.value >= 1 ? 'done' : k === c.current ? 'now' : ''} />)}</span>
                </span>
              </button>)
          })}
        </div>
      </section>
    </div>
  )
}
