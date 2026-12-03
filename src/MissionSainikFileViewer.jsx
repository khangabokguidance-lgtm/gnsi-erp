// MissionSainikFileViewer.jsx — the files that were just loaded (Smart upload / Load file), shown so they can be checked against the questions read from them:
// PDFs in the browser's own viewer, pictures, Word files as text with their pictures, text / CSV as text. Open in a new tab or save a copy.
import { useEffect, useMemo, useState } from 'react'
import { PX } from './premiumUI'
import { kindOf } from './lib/smartUpload'
import { extractDocx, docxText } from './lib/docxQuestions'

const size = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB')
const ICON = { pdf: '📕', docx: '📘', image: '🖼', text: '📄', csv: '📊', json: '🗂' }

export default function MissionSainikFileViewer({ files, onClose, isMobile }) {
  const [idx, setIdx] = useState(0), [url, setUrl] = useState(''), [body, setBody] = useState(null)   // body: { text, images } for text-like files
  const [zoom, setZoom] = useState(1)
  const list = useMemo(() => [...(files || [])], [files])
  const f = list[Math.min(idx, list.length - 1)]
  const kind = f ? kindOf(f) : ''
  useEffect(() => {
    if (!f) return undefined
    let dead = false, made = []
    const mk = blob => { const u = URL.createObjectURL(blob); made.push(u); return u }
    setBody(null); setUrl(''); setZoom(1)
    ;(async () => {
      try {
        if (kind === 'pdf' || kind === 'image') { if (!dead) setUrl(mk(f)) }
        else if (kind === 'docx') {
          const d = await extractDocx(await f.arrayBuffer())
          const imgs = d.images.filter(i => i.supported).slice(0, 40).map(i => ({ name: i.name, url: mk(new Blob([i.bytes], { type: i.mime })) }))
          if (!dead) setBody({ text: docxText(d.lines), images: imgs, shown: d.images.length })
        } else if (kind === 'text' || kind === 'csv') { const t = await f.text(); if (!dead) setBody({ text: t.length > 60000 ? t.slice(0, 60000) + '\n… (the rest is not shown)' : t, images: [] }) }
        else if (!dead) setBody({ text: '', images: [], none: true })
      } catch (e) { if (!dead) setBody({ text: '', images: [], error: String(e?.message || e).slice(0, 120) }) }
    })()
    return () => { dead = true; made.forEach(u => URL.revokeObjectURL(u)) }
  }, [f, kind])
  if (!list.length) return null
  const btn = { padding: '5px 12px', borderRadius: 99, fontWeight: 800, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }
  const h = isMobile ? 380 : 520
  return (
    <div role="region" aria-label="Loaded files" style={{ margin: '0 0 10px', border: `1px solid ${PX.line}`, borderRadius: 14, background: '#fff', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 12px', background: '#f3f6fb', borderBottom: `1px solid ${PX.line}` }}>
        <b style={{ fontSize: 13 }}>📂 Files you loaded</b><span style={{ fontSize: 12, color: PX.sub }}>{list.length} file{list.length === 1 ? '' : 's'} — check them against the preview below</span>
        <button type="button" className="px-hbtn" style={{ marginLeft: 'auto' }} onClick={onClose} aria-label="Close the file viewer">✕ Close</button>
      </div>
      <div role="tablist" aria-label="Loaded files" style={{ display: 'flex', gap: 6, overflowX: 'auto', padding: '8px 12px 0' }}>
        {list.map((x, i) => (
          <button key={x.name + i} type="button" role="tab" aria-selected={i === idx} onClick={() => setIdx(i)} title={`${x.name} · ${size(x.size)}`}
            style={{ ...btn, flex: 'none', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', border: `1.5px solid ${i === idx ? PX.navy : PX.line}`, background: i === idx ? PX.navy : '#fff', color: i === idx ? '#fff' : PX.navy }}>{ICON[kindOf(x)] || '📎'} {x.name}</button>))}
      </div>
      <div style={{ padding: 12 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8, fontSize: 12, color: PX.sub }}>
          <span><b style={{ color: PX.navy }}>{f.name}</b> · {size(f.size)} · {kind.toUpperCase()}</span>
          {kind === 'image' && <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center', marginLeft: 'auto' }}>
            <button type="button" className="px-hbtn" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => setZoom(z => Math.max(0.5, +(z - 0.25).toFixed(2)))}>−</button><span style={{ minWidth: 38, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
            <button type="button" className="px-hbtn" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(z => Math.min(3, +(z + 0.25).toFixed(2)))}>+</button></span>}
          {url && <a className="px-hbtn" style={{ marginLeft: kind === 'image' ? 0 : 'auto', textDecoration: 'none' }} href={url} target="_blank" rel="noreferrer">↗ Open in a new tab</a>}
          {url && <a className="px-hbtn" style={{ textDecoration: 'none' }} href={url} download={f.name}>⬇ Save</a>}
        </div>
        {kind === 'pdf' && (url ? <iframe title={f.name} src={url} style={{ width: '100%', height: h, border: `1px solid ${PX.line}`, borderRadius: 8 }} /> : <div style={{ color: PX.sub }}>Opening…</div>)}
        {kind === 'image' && (url ? <div style={{ maxHeight: h, overflow: 'auto', border: `1px solid ${PX.line}`, borderRadius: 8, background: '#f4f6fa', textAlign: 'center' }}><img src={url} alt={f.name} style={{ width: `${zoom * 100}%`, maxWidth: zoom <= 1 ? '100%' : 'none', height: 'auto' }} /></div> : <div style={{ color: PX.sub }}>Opening…</div>)}
        {kind !== 'pdf' && kind !== 'image' && (body === null ? <div style={{ color: PX.sub }}>Opening…</div>
          : body.error ? <div role="alert" style={{ color: PX.bad, fontSize: 13 }}>Could not show this file: {body.error}</div>
          : body.none ? <div style={{ color: PX.sub, fontSize: 13 }}>This kind of file cannot be shown here.</div>
          : (
            <>
              <pre style={{ margin: 0, maxHeight: h, overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 12.5, lineHeight: 1.55, padding: 12, borderRadius: 8, border: `1px solid ${PX.line}`, background: '#fbfaf6', fontFamily: 'ui-monospace,Menlo,Consolas,monospace' }}>{body.text || '(no text in this file)'}</pre>
              {body.images.length > 0 && <div style={{ marginTop: 8 }}><div style={{ fontSize: 12, color: PX.sub, marginBottom: 4 }}>{body.shown} picture{body.shown === 1 ? '' : 's'} in this file{body.shown > body.images.length ? ` (first ${body.images.length} shown)` : ''}</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{body.images.map((im, i) => <img key={im.url} src={im.url} alt={`Picture ${i + 1}`} title={`Picture ${i + 1}`} style={{ height: 70, maxWidth: 160, objectFit: 'contain', border: `1px solid ${PX.line}`, borderRadius: 6, background: '#fff' }} />)}</div></div>}
            </>))}
      </div>
    </div>
  )
}
