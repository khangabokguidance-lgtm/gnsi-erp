// MissionSainikPanelBanner.jsx — the banner at the top of Mission Sainik → Panel: the panel's title, a few figures, and every member's
// photo grouped by subject (Pre Mock setters, or Practice setters + verifiers). Tapping a photo opens it large (Avatar does that).
import { Avatar } from './MissionSainikUI'
import { Emblem } from './MissionSainikIcons'

const TONES = ['#7fb2ff', '#c9a7ff', '#7ee2a8', '#ffc978', '#ff9cc8', '#7fe0ef']
const ROLE = { setter: 'Setter', verifier: 'Verifier', assistant: 'Practice setter' }
const first = n => String(n || '').replace(/^(Sir|Madam|Mr\.?|Mrs\.?|Ms\.?|Miss)\s+/i, '').split(/\s+/)[0]

// groups: [{ key, label, members: [{ name, role, photoName }] }]
export default function MissionSainikPanelBanner({ view, groups, isMobile, year = '2027' }) {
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
