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
// The institute's own strip at the top of every slide, like a coaching-institute advertisement.
function InstStrip({ small }) {
  return (
    <div className={'ist' + (small ? ' sm' : '')}>
      <img src="/gnsi-mark.webp" alt="" />
      <div style={{ minWidth: 0 }}>
        <b>Guidance Navodaya &amp; Sainik Institute</b>
        {!small && <small>Khangabok, Thoubal, Manipur</small>}
      </div>
      <em>Since 2016</em>
    </div>)
}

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
        .msx-adb .cv{background:radial-gradient(420px 240px at 50% -20%, rgba(230,195,94,.28), transparent 65%),radial-gradient(360px 240px at -20% 120%, rgba(91,141,239,.32), transparent 60%),linear-gradient(170deg,#0b1d3d,#132a4f 55%,#1e3a6e);padding-bottom:34px}
        .msx-adb .ist{position:relative;z-index:1;display:flex;align-items:center;gap:9px;margin:-18px -16px 0;padding:9px 14px;background:#fff;border-bottom:3px solid #e6c35e;color:#0b1d3d}
        .msx-adb .ist img{width:34px;height:34px;object-fit:contain;flex:none}
        .msx-adb .ist b{display:block;font-family:'Fraunces','Playfair Display',Georgia,serif;font-size:13px;font-weight:800;letter-spacing:.02em;line-height:1.15;text-transform:uppercase}
        .msx-adb .ist small{display:block;font-size:10px;font-weight:700;color:#5a6680;letter-spacing:.04em}
        .msx-adb .ist em{margin-left:auto;flex:none;font-style:normal;font-size:9.5px;font-weight:900;letter-spacing:.1em;text-transform:uppercase;padding:4px 8px;border-radius:6px;background:#0b1d3d;color:#e6c35e}
        .msx-adb .ist.sm{padding:7px 14px}.msx-adb .ist.sm img{width:26px;height:26px}.msx-adb .ist.sm b{font-size:11.5px}
        .msx-adb .rib{position:relative;z-index:1;margin:12px auto 0;width:max-content;max-width:100%;padding:5px 14px;font-size:10px;font-weight:900;letter-spacing:.14em;text-transform:uppercase;color:#0b1d3d;background:linear-gradient(90deg,#b8902f,#f1dca0 50%,#b8902f);clip-path:polygon(8px 0,calc(100% - 8px) 0,100% 50%,calc(100% - 8px) 100%,8px 100%,0 50%)}
        .msx-adb .fac{position:relative;z-index:1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 8px;margin-top:14px}
        .msx-adb .fac figure{margin:0;display:flex;flex-direction:column;align-items:center;text-align:center;min-width:0}
        .msx-adb .fac .ph{display:inline-flex;padding:3px;border-radius:99px;background:linear-gradient(135deg,#f1dca0,#8a6a1f);box-shadow:0 8px 18px -8px rgba(0,0,0,.6)}
        .msx-adb .fac figcaption{margin-top:5px;width:100%}
        .msx-adb .fac b{display:block;font-size:12.5px;font-weight:900;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .msx-adb .fac i{display:block;margin-top:2px;font-style:normal;font-size:9.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#e6c35e;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .msx-adb .foot{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:14px;padding-top:12px;border-top:1px dashed rgba(230,195,94,.4)}
        .msx-adb .foot span{font-size:12px;font-weight:800;color:#f1dca0}
        .msx-adb .foot .cta{margin-top:0}
        .msx-adb .sp{display:flex;flex-direction:column;align-items:center;text-align:center}
        .msx-adb .sp>.ist{align-self:stretch}
        .msx-adb .sp .who{position:relative;z-index:1;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;margin-top:16px;width:100%}
        .msx-adb .sp .who>div{max-width:100%}
        .msx-adb .cta{display:inline-flex;align-items:center;gap:6px;margin-top:12px;padding:8px 14px;border-radius:99px;background:#fff;color:#0b1d3d;font-size:12.5px;font-weight:900;border:0;box-shadow:0 6px 16px -6px rgba(0,0,0,.5)}
      `}</style>
      <div aria-hidden="true" style={{ height: 4, background: 'linear-gradient(90deg,#8a6a1f,#e6c35e 50%,#8a6a1f)' }} />
      <div className="trk" ref={track} onScroll={onScroll}>
        {slides.map((g, si) => {
          if (g.key === '__cover') return (
            <div key="cover" className="sl cv" role="group" aria-roledescription="slide" aria-label={`1 of ${slides.length}`}>
              <span className="shine" aria-hidden="true" />
              <InstStrip />
              <div className="rib">★ Mission Sainik {year} · AISSEE Class VI ★</div>
              <h3 style={{ fontSize: 28, textAlign: 'center', margin: '10px 0 0', letterSpacing: '.01em' }}>Our <span style={{ color: '#e6c35e' }}>Expert</span> Faculty</h3>
              <div style={{ width: 64, height: 3, margin: '6px auto 4px', borderRadius: 99, background: 'linear-gradient(90deg,#8a6a1f,#e6c35e,#8a6a1f)' }} />
              <div style={{ fontSize: 12, textAlign: 'center', color: 'rgba(255,255,255,.78)', fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase' }}>{title}</div>
              <div className="fac">
                {groups.flatMap(gr => gr.members.slice(0, 1).map(m => ({ ...m, subject: gr.label }))).slice(0, 6).map((m, i) => (
                  <figure key={m.name + i}>
                    <span className="ph"><Avatar name={m.name} photoName={m.photoName} size={46} /></span>
                    <figcaption><b>{first(m.name)}</b><i>{m.subject}</i></figcaption>
                  </figure>))}
              </div>
              <div className="foot">
                <span>{people} Teachers · {slides.length - 1} Subjects</span>
                <button type="button" data-ti-skip className="cta" onClick={() => go(1)} disabled={slides.length < 2}>Meet the team ›</button>
              </div>
            </div>)
          const tone = TONES[groups.indexOf(g) % TONES.length]
          const lead = g.members[0]
          return (
            <div key={g.key} className="sl sp" role="group" aria-roledescription="slide" aria-label={`${si + 1} of ${slides.length}: ${g.label}`} style={{
              background: `radial-gradient(380px 260px at 105% 0%, ${tone}55, transparent 62%), linear-gradient(150deg,#0b1d3d 10%,#152f5c)` }}>
              <span className="shine" aria-hidden="true" />
              <div aria-hidden="true" style={{ position: 'absolute', right: -14, bottom: -26, fontSize: 120, fontWeight: 900, color: tone, opacity: .12, lineHeight: 1, fontFamily: 'Georgia,serif' }}>{String(si).padStart(2, '0')}</div>
              <InstStrip small />
              <div className="rib" style={{ background: tone }}>Faculty Spotlight · {g.label}</div>
              <div className="who">
                <span style={{ flex: 'none', borderRadius: 99, padding: 4, background: `conic-gradient(${tone},#e6c35e,${tone})`, display: 'inline-flex', transform: 'scale(1.45)', margin: '26px 0 30px', boxShadow: '0 14px 30px -10px rgba(0,0,0,.7)' }}>
                  <Avatar name={lead.name} photoName={lead.photoName} size={78} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase', color: tone }}>{ROLE[lead.role] || lead.role}</div>
                  <h3 style={{ fontSize: 26, margin: '2px 0 4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lead.full || lead.name}</h3>
                  <div style={{ fontSize: 12.5, fontStyle: 'italic', color: 'rgba(255,255,255,.78)' }}>“{AD_LINES[g.label] || 'Quality questions, every test'}”</div>
                </div>
              </div>
              <div style={{ position: 'relative', zIndex: 1, display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 14, marginBottom: 6, padding: '5px 11px', borderRadius: 99, background: 'rgba(230,195,94,.14)', border: '1px solid rgba(230,195,94,.4)', fontSize: 11.5, fontWeight: 800, color: '#f1dca0' }}>
                ✦ {view === 'pre' ? 'Setting the Pre Mock papers' : 'Building the practice sets'} · {g.members.length} {g.members.length === 1 ? 'teacher' : 'teachers'}
              </div>
              {g.members.length > 1 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, justifyContent: 'center', position: 'relative', zIndex: 1 }}>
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
