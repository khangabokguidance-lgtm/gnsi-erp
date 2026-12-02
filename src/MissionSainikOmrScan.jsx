// MissionSainikOmrScan.jsx — scan candidates' answer sheets from photos, scans or a PDF: roll number, name, test, section and every marked answer are
// read automatically, matched to the student by GCC number, checked against the answer key, and can be corrected before they are used.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { PX } from './premiumUI'
import { measureOmrLayout } from './lib/omrLayout'
import { scanPage, apply, scaleOf } from './lib/omrScan'
import { scoreSheet, parseResponses } from './lib/omrCheck'
import { downloadCsv } from './lib/missionSainikExport'
import { studentIndex, studentsWithoutSheet, nameMatchesSheet, duplicateRolls } from './lib/omrMarks'
import { filterItems, isActive, scanFacts } from './lib/omrFilter'
import { omrColumns } from './lib/omrSheet'

const MAX_W = 2200                                             // pixels across: about 10 per mm, plenty for 3 mm bubbles
const THUMB_W = 760

// One page at a time: a PDF page is drawn, read and let go before the next one, so a 150-page class scan never holds
// 150 full-size pages in memory at once (it used to draw them all first, which can run a phone or laptop out of memory).
async function* pagesOf(file, onProgress) {
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    const pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerSrc
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
    try {
      for (let p = 1; p <= pdf.numPages; p++) {
        const label = pdf.numPages > 1 ? `${file.name} · p.${p}` : file.name
        onProgress?.(`${file.name} · page ${p} of ${pdf.numPages}`, p, pdf.numPages)
        let canvas = null, error = ''
        try {
          const page = await pdf.getPage(p), base = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: Math.min(MAX_W / base.width, 4) })
          canvas = document.createElement('canvas'); canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height)
          const g = canvas.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height)
          await page.render({ canvasContext: g, viewport: vp }).promise
          page.cleanup()
        } catch (e) { error = `This page could not be opened (${e?.message || e}).`; canvas = null }
        yield { canvas, label, error }
      }
    } finally { pdf.destroy() }
  } else {
    const url = URL.createObjectURL(file)
    try {
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file is not a picture or PDF we can read.')); i.src = url })
      const k = Math.min(1, MAX_W / img.naturalWidth), c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
      const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
      yield { canvas: c, label: file.name, error: '' }
    } finally { URL.revokeObjectURL(url) }
  }
}
const freeCanvas = c => { if (c) { c.width = 0; c.height = 0 } }     // hand the pixel memory back at once

const ansString = a => a.map(x => x || '-').join('')

export default function MissionSainikOmrScan({ opts, total, sections, keyArr, marks, testNo, onUse, isMobile, roster, onPrintStudents, setMsg, filter, maxBy = {}, onMeta, onReport }) {
  const input = useRef(null)
  const [rows, setRows] = useState([]), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [open, setOpen] = useState(null)
  const find = useMemo(() => studentIndex(roster || []), [roster])

  const stopRef = useRef(false)
  const run = async files => {
    const list = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))   // a copy: the input is cleared straight after
    if (!list.length) return
    setErr(''); stopRef.current = false
    let done = 0, read = 0, bad = 0, buf = []
    const flush = () => { if (buf.length) { const add = buf; buf = []; setRows(rs => [...rs, ...add]) } }   // results appear as they are read
    try {
      setBusy('Preparing…'); const layout = await measureOmrLayout(opts)
      for (const f of list) {
        if (stopRef.current) break
        try {
          for await (const pg of pagesOf(f, msg => setBusy(`Reading ${msg} · ${done} sheet${done === 1 ? '' : 's'} done`))) {
            if (stopRef.current) { freeCanvas(pg.canvas); break }
            await new Promise(r => setTimeout(r, 0))     // let the screen update between pages
            const row = { id: Math.random().toString(36).slice(2), label: pg.label, ok: false, error: pg.error }
            const { canvas } = pg
            if (canvas) {
              try {
                const g = canvas.getContext('2d', { willReadFrequently: true }), id = g.getImageData(0, 0, canvas.width, canvas.height)
                const r = scanPage(id.data, canvas.width, canvas.height, layout)
                const k = THUMB_W / canvas.width, t = document.createElement('canvas'); t.width = THUMB_W; t.height = Math.round(canvas.height * k)
                t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height)
                Object.assign(row, { ok: r.ok, error: r.error, thumb: t.toDataURL('image/jpeg', 0.7), k })
                freeCanvas(t)
                if (r.ok) Object.assign(row, { roll: r.roll, name: r.name, test: r.test, section: r.section, answers: Array.from({ length: total }, (_, i) => r.answers[i] || ''), faint: r.faint, flipped: r.flipped, T: r.T, fitError: r.fitError, layout })
              } catch (e) { row.error = `This page could not be read (${e?.message || e}).` }
              freeCanvas(canvas)
            }
            done++; if (row.ok) read++; else bad++
            buf.push(row); if (buf.length >= 10) flush()
          }
        } catch (e) { buf.push({ id: Math.random().toString(36).slice(2), label: f.name, ok: false, error: e?.message || String(e) }); bad++ }
      }
    } catch (e) { setErr(e.message || String(e)) }
    flush(); setBusy('')
    if (done) setMsg?.(`${stopRef.current ? '⏹ Stopped — ' : '✅ '}${read} sheet${read === 1 ? '' : 's'} read${bad ? ` · ⚠ ${bad} page${bad === 1 ? '' : 's'} could not be read` : ''}`)
  }

  const patch = (id, p) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  const setAnswers = (id, text) => patch(id, { answers: parseResponses(text, total) })
  // click a bubble to correct one answer (click the same letter again to clear it; “2” marks a double mark)
  const setOne = (id, q, v) => setRows(rs => rs.map(r => (r.id === id ? { ...r, answers: r.answers.map((a, i) => (i === q - 1 ? (a === v ? '' : v) : a)) } : r)))
  const cols = useMemo(() => omrColumns(sections), [sections])
  const student = r => (r.roll && /^\d{4}$/.test(r.roll) ? find(r.roll) : null)
  const scored = r => (r.ok && keyArr.some(Boolean) ? scoreSheet(r.answers, keyArr, sections, marks) : null)
  const counts = r => ({ multi: r.answers.filter(a => a === '*').length, blank: r.answers.filter(a => !a).length })
  const good = rows.filter(r => r.ok)
  const dups = useMemo(() => duplicateRolls(good.map(r => r.roll)), [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const nameDiff = r => { const st = student(r); return !!st && nameMatchesSheet(r.name, st.name) === false }
  // the advanced filter (details on the sheet, batch, how it was read, how it scored): the table and every action below it use what is shown
  const factsOf = r => (r.ok ? scanFacts(r, student(r), scored(r), { total, maxBy, flags: { nameDiff: nameDiff(r), dup: dups.has(r.roll) } }) : { text: String(r.label).toLowerCase(), roll: null, section: '', test: null, batch: '', matched: false, score: null, pct: null, multi: 0, blank: 0, review: true, flipped: false, subjectPct: {} })
  const shown = useMemo(() => (filter && isActive(filter, { testNo }) ? filterItems(rows, factsOf, filter, { testNo }) : rows), [rows, filter, testNo, find, keyArr, marks, dups]) // eslint-disable-line react-hooks/exhaustive-deps
  const shownGood = shown.filter(r => r.ok)
  useEffect(() => { onReport?.({ shown: shown.length, total: rows.length }) }, [shown.length, rows.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onMeta?.(new Map(good.filter(r => /^\d{4}$/.test(r.roll)).map(r => [r.roll, { section: r.section, test: r.test, name: r.name, flipped: r.flipped, faint: r.faint.length }]))) }, [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  // students of the scanned batches who have no sheet in this scan (absent, or a sheet that could not be matched)
  const seenIds = useMemo(() => [...new Set(good.map(r => student(r)).filter(Boolean).map(s => s.id))], [rows, find]) // eslint-disable-line react-hooks/exhaustive-deps
  const missing = useMemo(() => studentsWithoutSheet(roster || [], seenIds), [roster, seenIds])
  const unmatched = good.filter(r => !student(r)).length
  const useAll = () => onUse(shownGood.map(r => { const st = student(r); return `${st ? `${st.name.replace(/[,:;\[\]]/g, ' ')} [${r.roll}]` : r.roll || r.label}: ${ansString(r.answers)}` }).join('\n'))
  const csv = () => downloadCsv(`OMR_scanned_${opts.title || 'sheets'}.csv`.replace(/[^\w.\-]+/g, '_'), [
    ['Source', 'Roll', 'Name on sheet', 'Matched student', 'GCC', 'Test no.', 'Section', ...Array.from({ length: total }, (_, i) => 'Q' + (i + 1))],
    ...shownGood.map(r => { const st = student(r); return [r.label, r.roll, r.name, st?.name || '', st?.gcc || '', r.test, r.section, ...r.answers] }),
  ])

  // the preview of one page: the picture with a ring round every bubble that was read as marked
  const overlay = useRef(null)
  useEffect(() => {
    const r = rows.find(x => x.id === open); const cv = overlay.current
    if (!r || !cv || !r.ok) return
    const img = new Image(); img.onload = () => {
      cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0)
      const s = scaleOf(r.T) * r.k
      for (const b of r.layout.bubbles) {
        let on = false, kind = 'ok'
        if (b.k === 'a') { const a = r.answers[b.q - 1]; on = a === b.v || a === '*'; if (a === '*') kind = 'multi'; else if (r.faint.includes(b.q)) kind = 'faint' }
        else if (b.k === 'r') on = r.roll[b.c] === b.v
        if (!on) continue
        const [u, v] = apply(r.T, b.x, b.y); g.beginPath(); g.arc(u * r.k, v * r.k, 2.2 * s, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = kind === 'multi' ? '#dc2626' : kind === 'faint' ? '#f59e0b' : '#16a34a'; g.stroke()
      }
    }; img.src = r.thumb
  }, [open, rows])

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        <input ref={input} type="file" accept="image/*,application/pdf,.pdf" multiple style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; if (fs.length) run(fs); e.target.value = '' }} aria-label="Choose scanned answer sheets" />
        <button type="button" className="px-btn gold" disabled={!!busy} onClick={() => input.current?.click()}>📄 Scan sheets (photos, scans or a PDF)</button>
        {isMobile && <label className="px-btn ghost" style={{ cursor: 'pointer' }}>📷 Take a photo<input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; if (fs.length) run(fs); e.target.value = '' }} /></label>}
        {rows.length > 0 && <button type="button" className="px-hbtn" onClick={() => { setRows([]); setOpen(null) }}>Clear</button>}
        {busy && <span style={{ fontSize: 13, color: PX.sub, fontWeight: 700 }}>⏳ {busy}</span>}
        {busy && busy !== 'Preparing…' && <button type="button" className="px-hbtn" onClick={() => { stopRef.current = true }} title="Stop after this page; the sheets read so far are kept">⏹ Stop</button>}
      </div>
      <div style={{ fontSize: 12, color: PX.sub, lineHeight: 1.5, marginBottom: 8 }}>One sheet per page. A flat scan at 150–300 dpi works best; phone photos are fine if the whole page and all the black edge marks are in the picture and it is not in shadow. Upside-down pages are turned automatically. Pink printing is ignored, so only the pen marks are read.</div>
      {err && <div role="alert" style={{ color: '#b42318', fontSize: 13, marginBottom: 8 }}>❌ {err}</div>}

      {rows.length > 0 && <>
        {shown.length === 0 && <div style={{ padding: 10, color: PX.sub, fontSize: 13 }}>No sheet matches the filter.</div>}
        <div style={{ overflowX: 'auto', border: `1px solid ${PX.line}`, borderRadius: 10 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ background: '#f2f5fa', textAlign: 'left' }}><th style={{ padding: '6px 8px' }}>Sheet</th><th style={{ padding: '6px 8px' }}>Roll</th><th style={{ padding: '6px 8px' }}>Student</th><th style={{ padding: '6px 8px' }}>Read</th>{keyArr.some(Boolean) && <th style={{ padding: '6px 8px' }}>Score</th>}<th style={{ padding: '6px 8px' }}>Check</th></tr></thead>
            <tbody>{shown.map(r => {
              if (!r.ok) return <tr key={r.id} style={{ borderTop: `1px solid ${PX.line}`, background: '#fff5f5' }}><td style={{ padding: '6px 8px', fontWeight: 700 }}>{r.label}</td><td colSpan={5} style={{ padding: '6px 8px', color: '#b42318' }}>⚠ {r.error}</td></tr>
              const st = student(r), c = counts(r), sc = scored(r), wrongTest = r.test && testNo && Number(r.test) !== Number(testNo)
              return <Fragment key={r.id}>
                <tr style={{ borderTop: `1px solid ${PX.line}` }}>
                  <td style={{ padding: '4px 8px', fontWeight: 700 }}>{r.label}{r.flipped ? <span title="Scanned upside down — turned automatically"> ↻</span> : null}</td>
                  <td style={{ padding: '4px 8px' }}><input className="px-input" style={{ width: 70, fontWeight: 800 }} value={r.roll} onChange={e => patch(r.id, { roll: e.target.value.replace(/[^0-9?]/g, '').slice(0, 4) })} aria-label="Roll number" /></td>
                  <td style={{ padding: '4px 8px' }}>{st ? <span style={{ color: '#0f7a4c', fontWeight: 700 }}>✓ {st.name}</span> : <span style={{ color: '#8a5a00' }}>{r.name || '—'} <small>(no student with this roll)</small></span>}{r.section && <small style={{ color: PX.sub }}> · sec {r.section}</small>}</td>
                  <td style={{ padding: '4px 8px', color: PX.sub }}>{total - c.blank - c.multi} answered{c.blank ? ` · ${c.blank} blank` : ''}{c.multi ? <b style={{ color: '#b42318' }}> · {c.multi} double</b> : ''}</td>
                  {keyArr.some(Boolean) && <td style={{ padding: '4px 8px', fontWeight: 900, color: PX.navy }}>{sc ? sc.score : '—'}{sc && <small style={{ fontWeight: 500, color: PX.sub }}> ({sc.right}✓ {sc.wrong}✗)</small>}</td>}
                  <td style={{ padding: '4px 8px' }}>
                    {wrongTest && <span title={`The sheet has test ${r.test}`} style={{ color: '#b42318', fontWeight: 700 }}>⚠ test {r.test} </span>}
                    {dups.has(r.roll) && <span title="Another sheet has the same roll number" style={{ color: '#b42318', fontWeight: 700 }}>⚠ duplicate roll </span>}
                    {nameDiff(r) && <span title={`The name written on the sheet is ${r.name || '(blank)'}`} style={{ color: '#b42318', fontWeight: 700 }}>⚠ name differs </span>}
                    {r.faint.length > 0 && <span style={{ color: '#8a5a00' }}>{r.faint.length} to look at </span>}
                    <button type="button" className="px-hbtn" onClick={() => setOpen(open === r.id ? null : r.id)}>{open === r.id ? 'Hide' : 'View / fix'}</button>
                  </td>
                </tr>
                {open === r.id && <tr><td colSpan={6} style={{ padding: 10, background: '#fbfcfe' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(260px, 1fr) minmax(0, 1.2fr)', gap: 14 }}>
                    <div><canvas ref={overlay} style={{ width: '100%', border: `1px solid ${PX.line}`, borderRadius: 6 }} /><div style={{ fontSize: 11.5, color: PX.sub, marginTop: 4 }}>Rings: <b style={{ color: '#16a34a' }}>green</b> read, <b style={{ color: '#dc2626' }}>red</b> two bubbles, <b style={{ color: '#f59e0b' }}>amber</b> a faint mark.</div></div>
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: PX.sub, marginBottom: 4 }}>Click a bubble to correct an answer</div>
                      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', maxHeight: 330, overflow: 'auto', padding: 4, border: `1px solid ${PX.line}`, borderRadius: 8, background: '#fff' }}>
                        {cols.map(c => <div key={c.from} style={{ minWidth: 150 }}>
                          <div style={{ fontSize: 10.5, fontWeight: 800, color: PX.navy, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 2 }}>{c.label}</div>
                          {Array.from({ length: c.count }, (_, i) => { const q = c.from + i, a = r.answers[q - 1] || '', weak = r.faint.includes(q)
                            return <div key={q} style={{ display: 'flex', alignItems: 'center', gap: 2, marginBottom: 1, background: weak ? '#fff8e1' : undefined, borderRadius: 4 }}>
                              <span style={{ width: 24, textAlign: 'right', fontSize: 11, color: PX.sub, marginRight: 2 }}>{q}</span>
                              {['A', 'B', 'C', 'D'].map(l => <button key={l} type="button" onClick={() => setOne(r.id, q, l)} aria-label={`Question ${q} ${l}`} aria-pressed={a === l} style={{ width: 20, height: 20, borderRadius: '50%', border: `1.3px solid ${a === l ? '#111' : '#e6007e'}`, background: a === l ? '#111' : '#fff', color: a === l ? '#fff' : '#e6007e', fontSize: 9.5, fontWeight: 700, cursor: 'pointer', padding: 0 }}>{l}</button>)}
                              <button type="button" onClick={() => setOne(r.id, q, '*')} title="Two bubbles marked" aria-label={`Question ${q} two bubbles`} aria-pressed={a === '*'} style={{ width: 18, height: 18, borderRadius: 4, border: `1.3px solid ${a === '*' ? '#b91c1c' : '#cbd5e1'}`, background: a === '*' ? '#b91c1c' : '#fff', color: a === '*' ? '#fff' : '#94a3b8', fontSize: 9, fontWeight: 800, cursor: 'pointer', padding: 0 }}>2</button>
                            </div> })}
                        </div>)}
                      </div>
                      <label style={{ fontSize: 12, fontWeight: 700, color: PX.sub, display: 'block', marginTop: 8 }}>Or type all {total} answers ( - blank, * two bubbles):
                        <textarea className="px-input" rows={4} style={{ width: '100%', marginTop: 3, fontFamily: 'ui-monospace,Consolas,monospace', letterSpacing: '.06em' }} value={ansString(r.answers)} onChange={e => setAnswers(r.id, e.target.value)} />
                      </label>
                      {r.faint.length > 0 && <div style={{ fontSize: 12.5, color: '#8a5a00', marginTop: 6 }}>Look at question{r.faint.length > 1 ? 's' : ''}: {r.faint.join(', ')}</div>}
                      <div style={{ fontSize: 12, color: PX.sub, marginTop: 6 }}>Name on the sheet: <b>{r.name || '—'}</b> · test {r.test || '—'}{r.fitError > 0.25 ? ' · the page is not flat, read carefully' : ''}</div>
                    </div>
                  </div>
                </td></tr>}
              </Fragment>
            })}</tbody>
          </table>
        </div>
        {(missing.length > 0 || unmatched > 0) && <div style={{ marginTop: 10, border: `1px solid #f1d98a`, background: '#fffbe6', borderRadius: 10, padding: '8px 12px', fontSize: 12.5 }}>
          <div style={{ fontWeight: 800, color: '#8a5a00' }}>⚠ {missing.length > 0 && <>{missing.length} student{missing.length > 1 ? 's' : ''} of the scanned batch{new Set(missing.map(s => s.batchKey)).size > 1 ? 'es' : ''} {missing.length > 1 ? 'have' : 'has'} no sheet in this scan</>}{missing.length > 0 && unmatched > 0 ? ' · ' : ''}{unmatched > 0 && <>{unmatched} sheet{unmatched > 1 ? 's' : ''} could not be matched to a student (check the roll number)</>}</div>
          {missing.length > 0 && <>
            <div style={{ color: '#5c4400', margin: '4px 0 6px', lineHeight: 1.5, maxHeight: 96, overflow: 'auto' }}>{missing.map(s => `${s.name} (${s.gcc || 'no GCC'})`).join(' · ')}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="px-hbtn" onClick={async () => { try { await navigator.clipboard.writeText(missing.map(s => `${s.name}\t${s.gcc || ''}\t${s.batch}`).join('\n')); setMsg?.('✅ List copied') } catch { setMsg?.('❌ The browser blocked copying') } }}>📋 Copy the list</button>
              <button type="button" className="px-hbtn" title="A short message for each parent: the student was absent" onClick={async () => { const t = opts.title || 'the test', inst = opts.institute || ''; try { await navigator.clipboard.writeText(missing.map(s => `Dear Parent, ${s.name} was absent in ${t}.${inst ? ` — ${inst}` : ''}`).join('\n\n──────────\n\n')); setMsg?.(`✅ ${missing.length} absent message${missing.length === 1 ? '' : 's'} copied`) } catch { setMsg?.('❌ The browser blocked copying') } }}>📱 Copy absent messages</button>
              <button type="button" className="px-hbtn" onClick={() => downloadCsv(`OMR_no_sheet_${opts.title || ''}.csv`.replace(/[^\w.\-]+/g, '_'), [['Name', 'GCC', 'Batch'], ...missing.map(s => [s.name, s.gcc || '', s.batch])])}>⬇ CSV</button>
              {onPrintStudents && <button type="button" className="px-btn ghost" onClick={() => onPrintStudents(missing)}>🖨 Print fresh sheets for these {missing.length}</button>}
            </div></>}
        </div>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <button type="button" className="px-btn gold" disabled={!shownGood.length} onClick={useAll}>➜ Send {shownGood.length}{shown.length !== rows.length ? ' filtered' : ''} sheet{shownGood.length === 1 ? '' : 's'} to the checker below</button>
          <button type="button" className="px-btn ghost" disabled={!shownGood.length} onClick={csv}>⬇ Download what was read (CSV)</button>
        </div>
      </>}
    </div>
  )
}
