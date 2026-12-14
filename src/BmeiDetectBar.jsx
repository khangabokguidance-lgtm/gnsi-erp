// BmeiDetectBar.jsx — under a paste box: "N lines look like Bmei font letters → Convert to Meetei Mayek".
// Catches BMEI04 text that came without its font (Notepad, WhatsApp, a web page), which paste cannot convert by itself.
import { useMemo } from 'react'
import { findBmeiLines, convertBmeiText } from './lib/bmeiDetect'

export default function BmeiDetectBar({ text, onConvert, style }) {
  const found = useMemo(() => findBmeiLines(text), [text])
  if (!found.count) return null
  return (
    <div role="alert" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', margin: '8px 0', padding: '9px 12px', borderRadius: 12, background: '#fff7e6', border: '1px solid #f1d9a8', fontSize: 13.5, ...style }}>
      <span>⚠️ <b>{found.count} line{found.count === 1 ? '' : 's'}</b> look like <b>Bmei font</b> letters (for example “pesej Asigi”). They will show as English letters on phones and in the paper.</span>
      <button type="button" className="px-btn" onClick={() => onConvert(convertBmeiText(text))} style={{ marginLeft: 'auto' }}>ꯃ Convert to Meetei Mayek</button>
    </div>
  )
}
