// MissionSainikPyqLinks.jsx — on the Syllabus plan, the AISSEE previous-year questions for the chapters typed in a cell.
// Each chip opens Sainik PYQs filtered to that chapter.
import { matchChapters, PYQ_TONE } from './lib/sainikPyq'

export default function PyqLinks({ data, subject, value, onOpen, compact }) {
  if (!data || !value) return null
  const seen = new Set(), hits = []
  for (const t of String(value).split(';').map(x => x.trim()).filter(Boolean))
    for (const h of matchChapters(data, subject, t)) { const k = h.sid + h.c.no; if (!seen.has(k)) { seen.add(k); hits.push(h) } }
  if (!hits.length) return null
  return (
    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
      {hits.map(({ sid, c }) => (
        <button key={sid + c.no} type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); onOpen({ sid, ch: c.no }) }}
          title={`Open the ${c.count} AISSEE previous-year questions of “${c.title}”`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: compact ? '1px 7px' : '2px 8px', borderRadius: 99, border: `1px solid ${PYQ_TONE[sid]}44`, background: '#fff', color: PYQ_TONE[sid], fontSize: compact ? 10.5 : 11.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', lineHeight: 1.5 }}>
          📚 {compact ? '' : c.title + ' · '}{c.count} PYQ{c.count === 1 ? '' : 's'}
        </button>))}
    </span>)
}
