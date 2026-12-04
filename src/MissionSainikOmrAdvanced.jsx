// MissionSainikOmrAdvanced.jsx — "Advanced checks" card of the OMR desk: ten checks on the checked sheets (see lib/omrAdvanced.js),
// shown as tiles with a count; open a tile to see the questions or students to look at. Download every finding as one CSV.
import { useMemo, useState } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { ADVANCED_CHECKS, advancedChecks, advancedMatrix } from './lib/omrAdvanced'
import { downloadCsv } from './lib/missionSainikExport'

export default function MissionSainikOmrAdvanced({ rows, keyArr, find, testId = '', isMobile }) {
  const keyCount = (keyArr || []).filter(Boolean).length
  const found = useMemo(() => (keyCount && rows.length ? advancedChecks({ rows, key: keyArr, info: who => { const s = find(who); return s ? { name: s.name, gcc: s.gcc } : null } }) : null), [rows, keyArr, keyCount, find])
  const [open, setOpen] = useState(null)
  const total = found ? ADVANCED_CHECKS.reduce((a, [id]) => a + found[id].length, 0) : 0
  const csv = () => downloadCsv(`OMR_advanced_checks_${testId}.csv`.replace(/\s+/g, '_'), advancedMatrix(found))

  return (
    <PremiumCard title="Advanced checks" subtitle="Ten checks on the checked sheets shown above — the key, the questions and every sheet. Each finding is something to look at, never proof."
      right={found && total ? <button type="button" className="px-hbtn" onClick={csv}>⬇ CSV</button> : null}>
      {!found ? <div style={{ color: PX.sub, fontSize: 13 }}>Load the answer key and check some sheets first.</div> : <>
        <div role="status" style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 10, fontSize: 13, fontWeight: 700, background: total ? '#fff5e0' : '#e8f5ee', color: total ? '#9a5b00' : '#0f7a4c' }}>
          {total ? `${total} thing${total === 1 ? '' : 's'} to look at across ${ADVANCED_CHECKS.filter(([id]) => found[id].length).length} checks · ${rows.length} sheets checked` : `✓ All ten checks passed on ${rows.length} sheets`}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 2 : 5}, minmax(0,1fr))`, gap: 8 }}>
          {ADVANCED_CHECKS.map(([id, icon, title], i) => {
            const c = found[id].length, on = open === id
            return (
              <button key={id} type="button" aria-pressed={on} onClick={() => setOpen(on ? null : id)} disabled={!c}
                style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 12, cursor: c ? 'pointer' : 'default', fontFamily: 'inherit', minHeight: 74,
                  border: `1.5px solid ${on ? PX.navy : c ? '#f0d9a8' : PX.line}`, background: on ? '#f4f6fb' : c ? '#fffaf0' : '#fff' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: PX.sub }}>{i + 1}. {icon}</span>
                  <span style={{ minWidth: 26, textAlign: 'center', padding: '1px 8px', borderRadius: 99, fontSize: 12, fontWeight: 800, background: c ? '#9a5b00' : '#e8f5ee', color: c ? '#fff' : '#0f7a4c' }}>{c || '✓'}</span>
                </div>
                <div style={{ marginTop: 6, fontSize: 13, fontWeight: 800, color: PX.ink }}>{title}</div>
              </button>)
          })}
        </div>
        {open && found[open]?.length > 0 && (() => {
          const [, icon, title, why] = ADVANCED_CHECKS.find(([id]) => id === open), list = found[open], isQ = list[0].q != null
          return (
            <div style={{ marginTop: 12, border: `1px solid ${PX.line}`, borderRadius: 12, overflow: 'hidden' }}>
              <div style={{ padding: '10px 14px', background: '#f7f8fb', borderBottom: `1px solid ${PX.line}` }}>
                <b style={{ fontSize: 14 }}>{icon} {title}</b>
                <div style={{ fontSize: 12.5, color: PX.sub, marginTop: 2 }}>{why}</div>
              </div>
              <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                  <thead><tr style={{ textAlign: 'left', background: '#fff' }}><th style={{ padding: '6px 10px' }}>{isQ ? 'Question' : 'Student'}</th>{!isQ && <th style={{ padding: '6px 10px' }}>GCC No.</th>}<th style={{ padding: '6px 10px' }}>What was found</th></tr></thead>
                  <tbody>{list.map((x, i) => <tr key={i} style={{ borderTop: `1px solid ${PX.line}` }}>
                    <td style={{ padding: '5px 10px', fontWeight: 700 }}>{isQ ? `Q${x.q}` : x.who}</td>
                    {!isQ && <td style={{ padding: '5px 10px', fontVariantNumeric: 'tabular-nums' }}>{x.gcc || '—'}</td>}
                    <td style={{ padding: '5px 10px', color: PX.ink2 }}>{x.detail}</td></tr>)}</tbody>
                </table>
              </div>
            </div>)
        })()}
      </>}
    </PremiumCard>
  )
}
