// MissionSainikRollYear.jsx — the whole academic year of the roll: a day-by-day heat-map per group and a weekly trend of every group.
import { useEffect, useMemo, useState } from 'react'
import { PX } from './premiumUI'
import { supabase } from './supabase'
import { academicYear, heatmapData, weeklyTrend, STATUS_LABEL } from './lib/missionSainikRollcall'

const COLOR = { P: '#2e9e6b', A: '#d64545', D: '#e0a100', H: '#e98a3a', L: '#7f93b8', '': '#eceae3' }
const LINES = ['#132a4f', '#b8923a', '#2e9e6b', '#d64545', '#7f5bb5', '#1f8fb4']
const short = iso => { try { return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) } catch { return iso } }

export default function MissionSainikRollYear({ groups, offDays, date, isMobile, mode }) {
  const { from, to: yearEnd } = academicYear(date), to = date < yearEnd ? date : yearEnd
  const [rows, setRows] = useState(null)
  const [gname, setGname] = useState('')
  useEffect(() => {
    let live = true
    ;(async () => {
      const out = []
      for (let f = 0; ; f += 1000) {
        const { data, error } = await supabase.from('mission_sainik_rollcall').select('roll_date,student_id,status').gte('roll_date', from).lte('roll_date', to).range(f, f + 999)
        if (error) { if (live) setRows({ error: error.message }); return }
        out.push(...data); if (data.length < 1000) break
      }
      if (live) setRows(out)
    })().catch(e => live && setRows({ error: String(e.message || e) }))
    return () => { live = false }
  }, [from, to])
  const g = groups.find(x => x.name === gname) || groups[0]
  const heat = useMemo(() => (Array.isArray(rows) && g ? heatmapData(g.students, rows, from, to, offDays) : null), [rows, g, from, to, offDays])
  const trend = useMemo(() => (Array.isArray(rows) ? weeklyTrend(groups, rows, from, to, offDays) : null), [rows, groups, from, to, offDays])
  if (rows === null) return <div style={{ padding: 20, color: PX.sub }}>Loading the year…</div>
  if (rows.error) return <div style={{ padding: 20, color: PX.bad }}>Could not load the year: {rows.error}</div>
  if (!rows.length) return <div style={{ padding: 20, color: PX.sub }}>No roll has been saved this academic year yet.</div>

  if (mode === 'trend') {
    const W = 640, H = 240, L = 34, B = 26, n = trend.weeks.length, x = i => L + (n <= 1 ? (W - L - 10) / 2 : (i * (W - L - 12)) / (n - 1)), y = v => 10 + (H - 10 - B) * (1 - v / 100)
    return (
      <div>
        <p style={{ fontSize: 13, color: PX.sub, marginTop: 0 }}>Average % present per week, {short(from)} to {short(to)}. Late counts as present, half day as half; leave and holidays are left out.</p>
        <div style={{ overflowX: 'auto', border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', padding: 10 }}>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Weekly attendance trend by group" style={{ width: '100%', minWidth: 420, height: 'auto' }}>
            {[0, 25, 50, 75, 100].map(v => <g key={v}><line x1={L} x2={W - 8} y1={y(v)} y2={y(v)} stroke="#e8e3d8" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#5d6b82">{v}</text></g>)}
            {trend.weeks.map((w, i) => (i % Math.ceil(n / 8) === 0) && <text key={w} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#5d6b82">{short(w)}</text>)}
            {trend.series.map((s, si) => {
              const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)]))
              const path = pts.reduce((d, p) => (p ? d + (d && !d.endsWith('M') ? 'L' : 'M') + p[0] + ' ' + p[1] : d), '')
              return <g key={s.name}><path d={path} fill="none" stroke={LINES[si % LINES.length]} strokeWidth="2.2" />{pts.map((p, i) => p && <circle key={i} cx={p[0]} cy={p[1]} r="3" fill={LINES[si % LINES.length]}><title>{`${s.name} · week of ${short(trend.weeks[i])}: ${s.values[i]}%`}</title></circle>)}</g>
            })}
          </svg>
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10, fontSize: 13 }}>
          {trend.series.map((s, si) => { const v = s.values.filter(q => q != null), last = v[v.length - 1]; return <span key={s.name}><i style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: LINES[si % LINES.length], marginRight: 6, verticalAlign: -1 }} /><b>{s.name}</b> {last != null ? `${last}% latest week` : '—'}</span> })}
        </div>
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'end', marginBottom: 10 }}>
        <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: PX.sub }}>Group<select style={{ padding: isMobile ? 12 : '8px 10px', borderRadius: 10, border: `1.5px solid ${PX.line}`, fontFamily: 'inherit' }} value={g?.name || ''} onChange={e => setGname(e.target.value)}>{groups.map(x => <option key={x.name}>{x.name}</option>)}</select></label>
        <span style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12.5, paddingBottom: 8 }}>{['P', 'A', 'D', 'H', 'L'].map(k => <span key={k}><i style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3, background: COLOR[k], marginRight: 4, verticalAlign: -1 }} />{STATUS_LABEL[k]}</span>)}</span>
      </div>
      {!heat || !heat.dates.length ? <div style={{ padding: 16, color: PX.sub }}>No roll saved for {g?.name} yet.</div> : (
        <div style={{ overflow: 'auto', maxHeight: '70vh', border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff' }}>
          <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: 12 }}>
            <thead><tr><th style={{ position: 'sticky', left: 0, top: 0, zIndex: 3, background: '#f6f8fc', textAlign: 'left', padding: '6px 10px', minWidth: 170 }}>{g.name} · {heat.dates.length} roll days</th>
              {heat.dates.map(d => <th key={d} title={d} style={{ position: 'sticky', top: 0, background: '#f6f8fc', padding: '2px 0', fontWeight: 600, color: PX.sub, fontSize: 9.5, minWidth: 15 }}>{d.slice(8)}</th>)}</tr></thead>
            <tbody>{heat.rows.map(r => (
              <tr key={r.student.id}><td style={{ position: 'sticky', left: 0, background: '#fff', padding: '3px 10px', whiteSpace: 'nowrap', fontWeight: 600, borderTop: `1px solid ${PX.line}` }}>{r.student.name}</td>
                {r.cells.map((c, i) => <td key={i} title={`${r.student.name} · ${short(heat.dates[i])} · ${STATUS_LABEL[c] || 'not marked'}`} style={{ padding: 1, borderTop: `1px solid ${PX.line}` }}><div style={{ width: 13, height: 15, borderRadius: 3, background: COLOR[c] }} /></td>)}</tr>))}</tbody>
          </table>
        </div>)}
    </div>
  )
}
