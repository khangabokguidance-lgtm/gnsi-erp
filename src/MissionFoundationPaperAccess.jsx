// MissionFoundationPaperAccess.jsx — Admin → Allotment → "Paper access" for Mission Foundation.
// The admin ticks, by name, the staff (for example computer staff) who may see, fix, print and download the whole Foundation paper (edit any section's questions),
// its answer key and the .doc file from the Foundation paper and Practice Maker builders. Everyone else keeps the old rule
// (only their own section, or the whole paper if they are its checker). Kept as one mission_sainik_settings row, names split by "|".
import { useMemo } from 'react'
import { PremiumCard, PX } from './premiumUI'
import { parseClearance, serializeClearance } from './lib/missionSainikClearance'
import { FOUNDATION_CLEARANCE_KEY } from './lib/missionFoundationClearance'

export default function MissionFoundationPaperAccess({ staffDir = [], value = '', putSetting, delSetting }) {
  const picked = useMemo(() => parseClearance(value), [value])
  const names = useMemo(() => [...new Set([...(staffDir || []).map(s => s.name).filter(Boolean), ...picked])].sort((a, b) => a.localeCompare(b)), [staffDir, picked])
  const toggle = async (n, on) => {
    const next = serializeClearance(on ? [...picked, n] : picked.filter(x => x !== n))
    if (next) await putSetting(FOUNDATION_CLEARANCE_KEY, next); else await delSetting(FOUNDATION_CLEARANCE_KEY)
  }
  return (
    <PremiumCard title="Paper access" subtitle="Staff who may see, fix, print and download the whole Foundation paper: edit or correct questions in any section, open the paper editor, and download the answer key and .doc file (Foundation paper and Practice Maker). Admins always can.">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {names.map(n => {
          const on = picked.includes(n)
          return (
            <label key={n} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 999, border: `1px solid ${on ? '#9cc9a8' : PX.line}`, background: on ? '#eaf7ef' : '#fff', fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={on} onChange={e => toggle(n, e.target.checked)} />{n}
            </label>
          )
        })}
      </div>
      <div style={{ fontSize: 12, color: PX.sub, marginTop: 8 }}>{picked.length ? `${picked.length} staff cleared.` : 'No staff are cleared yet: only admins and each paper’s checker can download the whole paper.'}</div>
    </PremiumCard>
  )
}
