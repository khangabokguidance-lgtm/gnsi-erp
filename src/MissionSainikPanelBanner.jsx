// MissionSainikPanelBanner.jsx — the banner at the top of Mission Sainik → Panel: the panel's title, a few figures, and every member's
// photo grouped by subject (Pre Mock setters, or Practice setters + verifiers). Tapping a photo opens it large (Avatar does that).
import { useEffect, useRef, useState } from 'react'
import { Avatar } from './MissionSainikUI'
import { Emblem } from './MissionSainikIcons'

const TONES = ['#7fb2ff', '#c9a7ff', '#7ee2a8', '#ffc978', '#ff9cc8', '#7fe0ef']
const ROLE = { setter: 'Setter', verifier: 'Verifier', assistant: 'Practice setter' }
const first = n => String(n || '').replace(/^(Sir|Madam|Mr\.?|Mrs\.?|Ms\.?|Miss)\s+/i, '').split(/\s+/)[0]

// groups: [{ key, label, members: [{ name, role, photoName }] }]
export default function MissionSainikPanelBanner(props) {
  return props.isMobile ? <PhoneAdBanner {...props} /> : <DeskBanner {...props} />
}

const AD_LINES = {
  Mathematics: 'Sharp sums, smart shortcuts',
  Reasoning: 'Patterns, puzzles & logic',
  Science: 'Why the world works',
  'General Knowledge': 'India and the world, every week',
  'English Grammar': 'Rules that score marks',
  Vocabulary: 'Words that win',
}

// Phone: an advertisement-style carousel — a cover slide, then one swipeable "promo" slide per subject team, auto-playing.
function PhoneAdBanner({ view, groups, year = '2027' }) {
  const all = groups.flatMap(g => g.members)
  const people = new Set(all.map(m => String(m.name).toLowerCase())).size
  const slides = [{ key: '__cover' }, ...groups.filter(g => g.members.length)]
  const [at, setAt] = useState(0)
  const track = useRef(null), paused = useRef(false)
  const go = i => { const el = track.current; if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' }) }
  useEffect(() => {
    if (slides.length < 2) return undefined
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) return undefined
    const t = setInterval(() => { if (!paused.current) go((at + 1) % slides.length) }, 4200)
    return () => clearInterval(t)
  }, [at, slides.length])
  const onScroll = e => { const el = e.currentTarget; const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (i !== at) setAt(i) }
  const title = view === 'pre' ? 'Question Setting Panel' : 'Practice Setting Panel'
  return (
    <section aria-label={title} aria-roledescription="carousel" className="msx-adb"
      onTouchStart={() => { paused.current = true }} onTouchEnd={() => { setTimeout(() => { paused.current = false }, 5000) }}>
      <style>{`
        .msx-adb{position:relative;margin:0 0 16px;border-radius:20px;overflow:hidden;color:#fff;background:#0b1d3d;box-shadow:0 20px 40px -20px rgba(11,29,61,.8),0 0 0 1px rgba(230,195,94,.35)}
        .msx-adb .trk{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch}
        .msx-adb .trk::-webkit-scrollbar{display:none}
        .msx-adb .sl{flex:0 0 100%;min-width:0;scroll-snap-align:start;position:relative;min-height:214px;padding:18px 16px 38px;box-sizing:border-box;overflow:hidden}
        .msx-adb .sl::after{content:"";position:absolute;inset:0;opacity:.07;pointer-events:none;background:repeating-linear-gradient(45deg,#fff 0 1px,transparent 1px 14px)}
        .msx-adb .tag{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:99px;font-size:9.5px;font-weight:900;letter-spacing:.16em;text-transform:uppercase;background:linear-gradient(90deg,#8a6a1f,#e6c35e);color:#0b1d3d}
        .msx-adb h3{margin:10px 0 4px;font-family:'Fraunces','Playfair Display',Georgia,serif;font-weight:800;line-height:1.08;color:#fff}
        .msx-adb .shine{position:absolute;top:-40%;left:-60%;width:40%;height:180%;transform:rotate(18deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.16),transparent);animation:msxShine 4.2s ease-in-out infinite;pointer-events:none}
        @keyframes msxShine{0%{left:-60%}60%,100%{left:130%}}
        @media (prefers-reduced-motion:reduce){.msx-adb .shine{animation:none;display:none}}
        .msx-adb .dots{position:absolute;left:0;right:0;bottom:8px;display:flex;justify-content:center;gap:6px;z-index:2}
        .msx-adb .dots{gap:0}
        .msx-adb .dots button{all:unset;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;width:auto;min-width:0;min-height:0;height:20px;padding:0 3px}
        .msx-adb .dots button::before{content:"";display:block;width:7px;height:7px;border-radius:99px;background:rgba(255,255,255,.4);transition:width .25s}
        .msx-adb .dots button[aria-current="true"]::before{width:22px;background:#e6c35e}
        .msx-adb .cta{display:inline-flex;align-items:center;gap:6px;margin-top:12px;padding:8px 14px;border-radius:99px;background:#fff;color:#0b1d3d;font-size:12.5px;font-weight:900;border:0;box-shadow:0 6px 16px -6px rgba(0,0,0,.5)}
      `}</style>
      <div aria-hidden="true" style={{ height: 4, background: 'linear-gradient(90deg,#8a6a1f,#e6c35e 50%,#8a6a1f)' }} />
      <div className="trk" ref={track} onScroll={onScroll}>
        {slides.map((g, si) => {
          if (g.key === '__cover') return (
            <div key="cover" className="sl" role="group" aria-roledescription="slide" aria-label={`1 of ${slides.length}`} style={{
              background: 'radial-gradient(420px 220px at 110% -10%, rgba(230,195,94,.35), transparent 60%), radial-gradient(360px 240px at -20% 120%, rgba(91,141,239,.35), transparent 60%), linear-gradient(140deg,#0b1d3d,#1e3a6e)' }}>
              <span className="shine" aria-hidden="true" />
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.4))' }}><Emblem size={40} /></span>
                <span className="tag">★ Mission Sainik {year}</span>
              </div>
              <h3 style={{ fontSize: 27 }}>{title}</h3>
              <div style={{ fontSize: 13, color: 'rgba(255,255,255,.8)', maxWidth: 300 }}>
                {view === 'pre' ? 'Meet the teachers behind every Pre Mock paper.' : 'Meet the teachers who build and check every practice set.'}
              </div>
              <div style={{ display: 'flex', marginTop: 14, alignItems: 'center' }}>
                {all.slice(0, 7).map((m, i) => (
                  <span key={m.name + i} style={{ marginLeft: i ? -10 : 0, borderRadius: 99, boxShadow: '0 0 0 2px #e6c35e', display: 'inline-flex' }}>
                    <Avatar name={m.name} photoName={m.photoName} size={34} />
                  </span>))}
                <span style={{ marginLeft: 10, fontSize: 12.5, fontWeight: 800, color: '#f1dca0' }}>{people} teachers · {slides.length - 1} subjects</span>
              </div>
              <button type="button" data-ti-skip className="cta" onClick={() => go(1)} disabled={slides.length < 2}>Meet the team ›</button>
            </div>)
          const tone = TONES[groups.indexOf(g) % TONES.length]
          const lead = g.members[0]
          return (
            <div key={g.key} className="sl" role="group" aria-roledescription="slide" aria-label={`${si + 1} of ${slides.length}: ${g.label}`} style={{
              background: `radial-gradient(380px 260px at 105% 0%, ${tone}55, transparent 62%), linear-gradient(150deg,#0b1d3d 10%,#152f5c)` }}>
              <span className="shine" aria-hidden="true" />
              <div aria-hidden="true" style={{ position: 'absolute', right: -14, bottom: -26, fontSize: 120, fontWeight: 900, color: tone, opacity: .12, lineHeight: 1, fontFamily: 'Georgia,serif' }}>{String(si).padStart(2, '0')}</div>
              <span className="tag" style={{ background: tone, color: '#0b1d3d' }}>{g.label}</span>
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginTop: 12 }}>
                <span style={{ flex: 'none', borderRadius: 99, padding: 3, background: `conic-gradient(${tone},#e6c35e,${tone})`, display: 'inline-flex' }}>
                  <Avatar name={lead.name} photoName={lead.photoName} size={78} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase', color: tone }}>{ROLE[lead.role] || lead.role}</div>
                  <h3 style={{ fontSize: 22, margin: '2px 0 3px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lead.full || lead.name}</h3>
                  <div style={{ fontSize: 12.5, fontStyle: 'italic', color: 'rgba(255,255,255,.78)' }}>“{AD_LINES[g.label] || 'Quality questions, every test'}”</div>
                </div>
              </div>
              <div style={{ position: 'relative', zIndex: 1, display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 14, padding: '5px 11px', borderRadius: 99, background: 'rgba(230,195,94,.14)', border: '1px solid rgba(230,195,94,.4)', fontSize: 11.5, fontWeight: 800, color: '#f1dca0' }}>
                ✦ {view === 'pre' ? 'Setting the Pre Mock papers' : 'Building the practice sets'} · {g.members.length} {g.members.length === 1 ? 'teacher' : 'teachers'}
              </div>
              {g.members.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                  {g.members.slice(1).map((m, i) => (
                    <span key={m.name + i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px 3px 3px', borderRadius: 99, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.18)', maxWidth: '100%' }}>
                      <Avatar name={m.name} photoName={m.photoName} size={26} />
                      <span style={{ fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap' }}>{first(m.name)}</span>
                      <span style={{ fontSize: 10, fontWeight: 700, color: m.role === 'verifier' ? '#7ee2a8' : '#f1dca0' }}>{m.role === 'verifier' ? 'Verifier' : 'Setter'}</span>
                    </span>))}
                </div>)}
            </div>)
        })}
      </div>
      {slides.length > 1 && (
        <div className="dots">
          {slides.map((g, i) => <button key={g.key} type="button" data-ti-skip aria-label={`Show slide ${i + 1}`} aria-current={i === at ? 'true' : undefined} onClick={() => go(i)} />)}
        </div>)}
    </section>
  )
}

function DeskBanner({ view, groups, isMobile, year = '2027' }) {
  const all = groups.flatMap(g => g.members)
  const people = new Set(all.map(m => String(m.name).toLowerCase())).size
  const setters = all.filter(m => m.role === 'setter' || m.role === 'assistant').length
  const verifiers = all.filter(m => m.role === 'verifier').length
  const stats = view === 'pre'
    ? [[people, 'Teachers'], [groups.filter(g => g.members.length).length, 'Subjects'], [setters, 'Setter seats']]
    : [[people, 'Teachers'], [setters, 'Practice setters'], [verifiers, 'Verifiers']]
  return (
    <section aria-label={view === 'pre' ? 'Pre Mock question setting panel' : 'Practice setting panel'}
      style={{ position: 'relative', overflow: 'hidden', borderRadius: 14, marginBottom: 18, color: '#fff', border: '1px solid #0b1d3d',
        background: 'radial-gradient(700px 260px at 100% -10%, rgba(230,195,94,.22), transparent 60%), radial-gradient(500px 300px at -10% 120%, rgba(91,141,239,.25), transparent 60%), linear-gradient(135deg,#0b1d3d 0%,#132a4f 55%,#1e3a6e 100%)',
        boxShadow: '0 18px 40px -22px rgba(11,29,61,.75)' }}>
      <div aria-hidden="true" style={{ height: 4, background: 'linear-gradient(90deg,#8a6a1f,#e6c35e 50%,#8a6a1f)' }} />
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, opacity: .07, pointerEvents: 'none',
        backgroundImage: 'repeating-linear-gradient(45deg,#fff 0 1px,transparent 1px 14px)' }} />
      <div style={{ position: 'relative', padding: isMobile ? '18px 16px 16px' : '24px 28px 22px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <span style={{ flex: 'none', filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.35))' }}><Emblem size={isMobile ? 46 : 56} /></span>
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '.18em', textTransform: 'uppercase', color: '#e6c35e' }}>Mission Sainik {year} · AISSEE Class VI</div>
            <h2 style={{ margin: '4px 0 2px', fontFamily: "'Fraunces','Playfair Display',Georgia,serif", fontSize: isMobile ? 23 : 30, fontWeight: 700, lineHeight: 1.15, color: '#fff' }}>
              {view === 'pre' ? 'Question Setting Panel' : 'Practice Setting Panel'}
            </h2>
            <div style={{ fontSize: 13.5, color: 'rgba(255,255,255,.78)' }}>
              {view === 'pre' ? 'The teachers who set the Pre Mock test papers, subject by subject.' : 'The teachers who set and verify the Practice question bank.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {stats.map(([n, l]) => (
              <div key={l} style={{ minWidth: 86, padding: '8px 12px', borderRadius: 10, background: 'rgba(255,255,255,.08)', border: '1px solid rgba(230,195,94,.35)', textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.1, color: '#f1dca0' }}>{n}</div>
                <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: 'rgba(255,255,255,.7)' }}>{l}</div>
              </div>))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2,minmax(0,1fr))' : 'repeat(auto-fit,minmax(260px,1fr))', gap: isMobile ? 8 : 14, marginTop: isMobile ? 16 : 20 }}>
          {groups.map((g, gi) => (
            <div key={g.key} style={{ padding: isMobile ? '8px 8px 10px' : '10px 12px 12px', borderRadius: 12, background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.12)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <i aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 99, background: TONES[gi % TONES.length], boxShadow: `0 0 0 3px ${TONES[gi % TONES.length]}33` }} />
                <b style={{ fontSize: isMobile ? 10.5 : 12.5, letterSpacing: isMobile ? '.04em' : '.08em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, textTransform: 'uppercase', color: '#fff' }}>{g.label}</b>
                <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'rgba(255,255,255,.6)' }}>{g.members.length}</span>
              </div>
              {g.members.length === 0 ? <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,.55)' }}>No one yet</div> : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: isMobile ? '8px 4px' : '10px 12px', justifyContent: isMobile ? 'space-around' : 'flex-start' }}>
                  {g.members.map((m, i) => (
                    <figure key={m.name + i} title={`${m.full || m.name} · ${ROLE[m.role] || m.role}`} style={{ margin: 0, width: isMobile ? 62 : 72, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, textAlign: 'center' }}>
                      <Avatar name={m.name} photoName={m.photoName} size={isMobile ? 30 : 52} />
                      <figcaption style={{ width: '100%' }}>
                        <div style={{ fontSize: isMobile ? 11.5 : 12.5, fontWeight: 800, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{first(m.name)}</div>
                        {view === 'practice' && <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.04em', color: m.role === 'verifier' ? '#7ee2a8' : '#f1dca0' }}>{m.role === 'verifier' ? 'Verifier' : 'Setter'}</div>}
                      </figcaption>
                    </figure>))}
                </div>)}
            </div>))}
        </div>
      </div>
    </section>
  )
}
