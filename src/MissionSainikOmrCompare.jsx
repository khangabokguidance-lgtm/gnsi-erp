// MissionSainikOmrCompare.jsx — compare the checked sheets by the section written on the sheet (Sainik A–E) or by batch / class:
// how many, the average, the best and the lowest, and every subject's average — to see which section or class is strong or weak.
import { useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { groupStats, groupCsv, rollOfWho } from './lib/omrGroupStats'
import { downloadCsv } from './lib/missionSainikExport'
import { printPremium } from './lib/printPremium'

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export default function MissionSainikOmrCompare({ checked, scanMeta, find, maxBy, groupWord = 'Section', test, institute, isMobile }) {
  const [by, setBy] = useState('section')
  const stats = useMemo(() => groupStats(checked, {
    maxBy,
    groupOf: r => (by === 'section' ? (scanMeta.get(rollOfWho(r.who))?.section ? `${groupWord} ${scanMeta.get(rollOfWho(r.who)).section}` : '') : (find(r.who)?.batch || '')),
  }), [checked, by, scanMeta, find, maxBy, groupWord])
  const top = stats.length ? Math.max(...stats.map(g => g.avg), 1) : 1
  const chip = on => ({ padding: '5px 13px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' })
  const labels = [...new Set(stats.flatMap(g => g.subjects.map(s => s.label)))]
  const print = () => printPremium(`<div class="title">${esc(test.id)} · ${by === 'section' ? esc(groupWord) : 'batch'} comparison</div><table class="t"><thead><tr><th>Group</th><th>Sheets</th><th>Average</th><th>Average %</th><th>Highest</th><th>Lowest</th>${labels.map(l => `<th>${esc(l)}</th>`).join('')}</tr></thead><tbody>${stats.map(g => `<tr><td><b>${esc(g.key)}</b></td><td>${g.n}</td><td>${g.avg}</td><td>${g.avgPct ?? '—'}</td><td>${g.best.score} · ${esc(g.best.name)}</td><td>${g.worst.score} · ${esc(g.worst.name)}</td>${labels.map(l => `<td>${g.subjects.find(s => s.label === l)?.avg ?? '—'}</td>`).join('')}</tr>`).join('')}</tbody></table>`, { title: `${test.id} comparison`, institute })
  return (
    <PremiumCard title="Compare sections and batches" subtitle="Which section or class is strong or weak — from the checked sheets shown above"
      right={<span style={{ display: 'flex', gap: 6 }}><button type="button" className="px-hbtn" onClick={print}>🖨 Print</button><button type="button" className="px-hbtn" onClick={() => downloadCsv(`OMR_compare_${test.id}.csv`.replace(/\s+/g, '_'), groupCsv(stats))}>⬇ CSV</button></span>}>
      <div role="tablist" data-ti-skip style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <button type="button" role="tab" aria-selected={by === 'section'} style={chip(by === 'section')} onClick={() => setBy('section')}>By {groupWord.toLowerCase()} on the sheet</button>
        <button type="button" role="tab" aria-selected={by === 'batch'} style={chip(by === 'batch')} onClick={() => setBy('batch')}>By batch / class</button>
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        {stats.map((g, i) => (
          <div key={g.key} style={{ border: `1.5px solid ${i === 0 ? '#e9d9b0' : PX.line}`, borderRadius: 12, background: i === 0 ? '#fffaf0' : '#fff', padding: '10px 14px' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <b style={{ color: PX.navy, fontSize: 15 }}>{i === 0 && stats.length > 1 ? '🥇 ' : ''}{g.key}</b>
              <span style={{ fontSize: 12.5, color: PX.sub }}>{g.n} sheet{g.n === 1 ? '' : 's'}</span>
              <span style={{ marginLeft: 'auto', fontSize: 15, fontWeight: 900, color: PX.navy }}>{g.avg}<small style={{ fontWeight: 600, color: PX.sub }}> avg{g.avgPct != null ? ` · ${g.avgPct}%` : ''}</small></span>
            </div>
            <div style={{ height: 8, borderRadius: 99, background: '#e9edf4', margin: '7px 0', overflow: 'hidden' }}><div style={{ width: `${Math.max(2, (Math.max(0, g.avg) / top) * 100)}%`, height: '100%', background: i === 0 ? 'linear-gradient(90deg,#b8923a,#e6c35e)' : '#1d4f91' }} /></div>
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(auto-fill, minmax(130px, 1fr))', gap: 6, fontSize: 12 }}>
              {g.subjects.map(s => <span key={s.label} style={{ background: '#f4f6fb', borderRadius: 8, padding: '4px 8px' }}>{s.label} <b>{s.avg}</b>{s.pct != null ? <small style={{ color: PX.sub }}> · {s.pct}%</small> : null}</span>)}
            </div>
            <div style={{ fontSize: 12, color: PX.sub, marginTop: 6 }}>Top: {g.top.map(t => `${t.name} ${t.score}`).join(' · ')}{g.n > 3 ? ` · lowest ${g.worst.name} ${g.worst.score}` : ''}</div>
          </div>))}
        {!stats.length && <div style={{ color: PX.sub, fontSize: 13 }}>Nothing to compare yet.</div>}
      </div>
    </PremiumCard>
  )
}
