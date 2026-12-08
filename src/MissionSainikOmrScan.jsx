// MissionSainikOmrScan.jsx — scan candidates' answer sheets from photos, scans or a PDF: roll number, name, test, section and every marked answer are
// read automatically, matched to the student by GCC number, checked against the answer key, and can be corrected before they are used.
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { PX } from './premiumUI'
import { useScanJob, scanJob, setJob, yieldNow, keepAwake, queueFiles, doneFile, waitingFiles, dropWaiting } from './lib/omrScanJobs'
import { measureOmrLayout } from './lib/omrLayout'
import { scanPage, apply, scaleOf } from './lib/omrScan'
import { scoreSheet, parseResponses } from './lib/omrCheck'
import { downloadCsv } from './lib/missionSainikExport'
import { studentIndex, studentsWithoutSheet, nameMatchesSheet, duplicateRolls } from './lib/omrMarks'
import { filterItems, isActive, scanFacts } from './lib/omrFilter'
import { omrColumns } from './lib/omrSheet'
import { attentionOf, suggestStudents, autoMatches, mergeScanRows } from './lib/omrFix'
import MissionSainikOmrStudio from './MissionSainikOmrStudio'
import MissionSainikOmrAddStudents from './MissionSainikOmrAddStudents'
import { rollFromGcc } from './lib/omrSheet'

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

// ── keeping the page, turning it, reading it again ──
const toBlob = c => new Promise(res => { try { c.toBlob(b => res(b), 'image/jpeg', 0.85) } catch { res(null) } })   // the page is kept (as a JPEG) so it can be turned and read again
function turnCanvas(src, turns) {                                    // a quarter turn per step, clockwise
  const t = ((turns % 4) + 4) % 4; if (!t) return src
  const c = document.createElement('canvas'), odd = t % 2 === 1; c.width = odd ? src.height : src.width; c.height = odd ? src.width : src.height
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
  g.translate(c.width / 2, c.height / 2); g.rotate(t * Math.PI / 2); g.drawImage(src, -src.width / 2, -src.height / 2)
  return c
}
async function canvasOfBlob(blob) {
  const url = URL.createObjectURL(blob)
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('The saved page could not be opened.')); i.src = url })
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
    const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0)
    return c
  } finally { URL.revokeObjectURL(url) }
}
// which quarter turn (1 or 3), if any, makes the page readable — tried on a small copy of it
function probeTurn(canvas, layout) {
  const k = Math.min(1, 700 / Math.max(canvas.width, 1)), small = document.createElement('canvas'); small.width = Math.max(1, Math.round(canvas.width * k)); small.height = Math.max(1, Math.round(canvas.height * k))
  const g = small.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, small.width, small.height); g.drawImage(canvas, 0, 0, small.width, small.height)
  try {
    for (const t of [1, 3]) {
      const tc = turnCanvas(small, t), id = tc.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, tc.width, tc.height)
      const ok = scanPage(id.data, tc.width, tc.height, layout).ok; freeCanvas(tc)
      if (ok) return t
    }
  } finally { freeCanvas(small) }
  return 0
}
// read one canvas → the fields of a row. dark: how dark the black edge marks must be (a higher number accepts paler marks)
function readCanvas(canvas, layout, total, dark) {
  const g = canvas.getContext('2d', { willReadFrequently: true }), id = g.getImageData(0, 0, canvas.width, canvas.height)
  const r = scanPage(id.data, canvas.width, canvas.height, layout, dark ? { dark } : {})
  const k = THUMB_W / canvas.width, t = document.createElement('canvas'); t.width = THUMB_W; t.height = Math.round(canvas.height * k)
  t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height)
  const out = { ok: r.ok, error: r.error || '', thumb: t.toDataURL('image/jpeg', 0.7), k, fw: canvas.width, manual: false }
  freeCanvas(t)
  if (r.ok) Object.assign(out, { roll: r.roll, name: r.name, test: r.test, section: r.section, answers: Array.from({ length: total }, (_, i) => r.answers[i] || ''), faint: r.faint, flipped: r.flipped, T: r.T, fitError: r.fitError, layout })
  return out
}

export default function MissionSainikOmrScan({ classKeyOf = null, opts, total, sections, keyArr, marks, testNo, onUse, isMobile, roster, onPrintStudents, setMsg, filter, maxBy = {}, onMeta, onReport, groups = [], groupWord = 'Section', onFilter, onOkSave, folder = null, onRows, jobKey = 'omr', canAddStudents = false, onAddStudents, saveGuests = null, onlyClasses = null, onSetClass = null, classChoices = null }) {
  const input = useRef(null)
  // the scan lives in a background job (lib/omrScanJobs): leaving this screen does not stop it or lose what is read
  const job = useScanJob(jobKey)
  const rows = job.rows, busy = job.busy, err = job.err
  const setRows = useCallback(r => setJob(jobKey, { rows: r }), [jobKey])
  const setBusy = useCallback(b => setJob(jobKey, { busy: b }), [jobKey])
  const setErr = useCallback(e => setJob(jobKey, { err: e }), [jobKey])
  const [open, setOpen] = useState(null)
  const find = useMemo(() => studentIndex(roster || []), [roster])

  const layoutRef = useRef(null)
  const replaceInput = useRef(null), replaceTarget = useRef(null)
  const run = async (files, { replaceId = null, qids = null } = {}) => {
    const list = qids ? [...files] : [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))   // a copy: the input is cleared straight after
    if (!list.length) return
    const J = scanJob(jobKey)
    if (J.running) { setMsg?.('⏳ A scan is already running — wait for it to finish or press Stop.'); return }
    const ids = qids || await queueFiles(jobKey, list)       // kept in this browser until read, so a closed tab can carry on later
    setWaiting([])
    setJob(jobKey, { err: '', stop: false, running: true, note: '' }); keepAwake(true)
    let done = 0, read = 0, bad = 0, buf = [], replaced = 0, first = true
    // results appear as they are read; a sheet scanned again replaces the earlier one with the same roll number (or the row being replaced)
    const flush = () => { if (buf.length) { const add = buf, rid = first ? replaceId : null; buf = []; first = false; setRows(rs => { const m = mergeScanRows(rs, add, { replaceId: rid }); replaced += m.replaced; return m.rows }) } }
    try {
      setBusy('Preparing…'); const layout = layoutRef.current = await measureOmrLayout(opts)
      for (const [fi, f] of list.entries()) {
        if (J.stop) break
        try {
          for await (const pg of pagesOf(f, msg => setBusy(`Reading ${msg} · ${done} sheet${done === 1 ? '' : 's'} done`))) {
            if (J.stop) { freeCanvas(pg.canvas); break }
            await yieldNow()     // let the screen update between pages (a pause that is not held back in a background tab)
            const row = { id: Math.random().toString(36).slice(2), label: pg.label, ok: false, error: pg.error }
            const { canvas } = pg
            if (canvas) {
              try {
                row.src = await toBlob(canvas); row.turns = 0
                let res = readCanvas(canvas, layout, total)
                if (!res.ok && /black edge marks/.test(res.error || '')) {   // marks not found: maybe a sideways page (a folded or curved page is not helped by turning)
                  const t = probeTurn(canvas, layout)                           // looked for on a small copy first, so a blank page costs little
                  if (t) { const tc = turnCanvas(canvas, t), r2 = readCanvas(tc, layout, total); freeCanvas(tc); if (r2.ok) { res = r2; row.turns = t } }
                }
                Object.assign(row, res)
              } catch (e) { row.error = `This page could not be read (${e?.message || e}).` }
              freeCanvas(canvas)
            }
            done++; if (row.ok) read++; else bad++
            buf.push(row); if (buf.length >= 10) flush()
          }
        } catch (e) { buf.push({ id: Math.random().toString(36).slice(2), label: f.name, ok: false, error: e?.message || String(e) }); bad++ }
        if (!J.stop) { flush(); await doneFile(ids[fi]) }   // this file is finished: its sheets are saved, it need not be read again
      }
    } catch (e) { setErr(e.message || String(e)) }
    flush(); setBusy(''); setJob(jobKey, { running: false }); keepAwake(false)
    if (J.stop) dropWaiting(jobKey)
    await yieldNow()
    const note = `${J.stop ? '⏹ Stopped — ' : '✅ '}${read} sheet${read === 1 ? '' : 's'} read${bad ? ` · ⚠ ${bad} could not be read` : ''}`
    if (done) setJob(jobKey, { note })
    if (done) setMsg?.(`${J.stop ? '⏹ Stopped — ' : '✅ '}${read} sheet${read === 1 ? '' : 's'} read${replaced ? ` · 🔄 ${replaced} replaced the earlier scan of the same sheet` : ''}${bad ? ` · ⚠ ${bad} page${bad === 1 ? '' : 's'} could not be read` : ''}`)
  }

  // an edit after “OK” takes the OK back: the person has to look again
  // The sheets read so far are kept in this browser (without the pictures) so a closed tab or a reload does not lose the work.
  const saveKey = `gnsi_omr_scan:${opts?.title || ''}:${testNo}`
  const [saved, setSaved] = useState(null)
  useEffect(() => { try { const d = JSON.parse(localStorage.getItem(saveKey) || 'null'); setSaved(d && Array.isArray(d.rows) && d.rows.length && Date.now() - d.at < 7 * 864e5 ? d : null) } catch { setSaved(null) } }, [saveKey])
  useEffect(() => { scanJob(jobKey).draftKey = saveKey }, [jobKey, saveKey])   // the job keeps the read sheets as a draft under this name
  // files left unread when the browser tab was closed: offer to carry on
  const [waiting, setWaiting] = useState([])
  useEffect(() => { let on = true; if (!scanJob(jobKey).running) waitingFiles(jobKey).then(w => { if (on) setWaiting(w) }); return () => { on = false } }, [jobKey])
  const carryOn = () => { const w = waiting; setWaiting([]); run(w.map(x => x.file), { qids: w.map(x => x.qid) }) }
  const dropRest = async () => { setWaiting([]); await dropWaiting(jobKey) }
  const revive = (r, thumb = null) => ({ ...r, ok: true, error: '', thumb, src: null, turns: 0, T: null, layout: null, k: 1, fw: 0, fitError: 0, faint: r.faint || [], answers: Array.from({ length: total }, (_, i) => r.answers?.[i] || '') })
  const restore = () => { setRows(saved.rows.map(r => revive(r))); setSaved(null); setMsg?.('✅ Sheets from your last session restored (without their pictures)') }
  // 📁 the test's folder in the cloud: its saved sheets (with their pictures) open by themselves when nothing is on screen
  useEffect(() => { onRows?.(rows) }, [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const fromFolder = job.fromFolder, setFromFolder = v => setJob(jobKey, { fromFolder: v })
  const folderSheets = folder?.data?.sheets || []
  const openFolder = () => { setRows(folderSheets.map(r => revive(r, folder.urls?.[r.pic] || null))); setOpen(null); setFromFolder(folder.for); setSaved(null); setMsg?.(`📁 ${folderSheets.length} sheet${folderSheets.length === 1 ? '' : 's'} opened from this test’s folder`) }
  useEffect(() => { if (folder?.for && folderSheets.length && fromFolder !== folder.for && !rows.length) openFolder() }, [folder]) // eslint-disable-line react-hooks/exhaustive-deps
  const discard = () => { try { localStorage.removeItem(saveKey) } catch { /* ignore */ } setSaved(null) }
  const patch = (id, p) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p, ...('confirmed' in p ? {} : { confirmed: false }) } : r)))
  const setAnswers = (id, text) => patch(id, { answers: parseResponses(text, total) })
  // click a bubble to correct one answer (click the same letter again to clear it; “2” marks a double mark)
  const setOne = (id, q, v) => setRows(rs => rs.map(r => (r.id === id ? { ...r, answers: r.answers.map((a, i) => (i === q - 1 ? (a === v ? '' : v) : a)), confirmed: false } : r)))
  const cols = useMemo(() => omrColumns(sections), [sections])
  const student = r => (r.roll && /^\d{4}$/.test(r.roll) ? find(r.roll) : null)
  const scored = r => { const k = (classKeyOf && r.roll && /^\d{4}$/.test(r.roll) ? classKeyOf(r.roll) : null) || keyArr; return r.ok && k.some(Boolean) ? scoreSheet(r.answers, k, sections, marks) : null }
  const counts = r => ({ multi: r.answers.filter(a => a === '*').length, blank: r.answers.filter(a => !a).length })
  const good = rows.filter(r => r.ok)
  const dups = useMemo(() => duplicateRolls(good.map(r => r.roll)), [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const nameDiff = r => { const st = student(r); return !!st && nameMatchesSheet(r.name, st.name) === false }
  // the advanced filter (details on the sheet, batch, how it was read, how it scored): the table and every action below it use what is shown
  const factsOf = r => (r.ok ? scanFacts(r, student(r), scored(r), { total, maxBy, flags: { nameDiff: nameDiff(r), dup: dups.has(r.roll) } }) : { text: String(r.label).toLowerCase(), roll: null, section: '', test: null, batch: '', matched: false, score: null, pct: null, multi: 0, blank: 0, review: true, flipped: false, subjectPct: {} })
  // 🔍 search by GCC / roll number or name (the name read on the sheet or the student it is matched to)
  const [q, setQ] = useState('')
  const hit = useCallback(r => {
    const t = q.trim().toLowerCase(); if (!t) return true
    const st = r.ok ? student(r) : null, d = t.replace(/\D/g, '')
    if (d && d.length === t.replace(/\s/g, '').length) return [r.roll, st?.gcc].some(v => String(v || '').replace(/\D/g, '').replace(/^0+(?=\d)/, '').includes(d.replace(/^0+(?=\d)/, '')))
    const words = t.split(/\s+/).filter(Boolean), hay = [r.name, st?.name, r.label].join(' ').toLowerCase()
    return words.every(w => hay.includes(w))
  }, [q, find]) // eslint-disable-line react-hooks/exhaustive-deps
  const shownAll = useMemo(() => (filter && isActive(filter, { testNo }) ? filterItems(rows, factsOf, filter, { testNo }) : rows), [rows, filter, testNo, find, keyArr, marks, dups]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => (q.trim() ? shownAll.filter(hit) : shownAll), [shownAll, q, hit])
  const shownGood = shown.filter(r => r.ok)
  useEffect(() => { onReport?.({ shown: shown.length, total: rows.length }) }, [shown.length, rows.length]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onMeta?.(new Map(good.filter(r => /^\d{4}$/.test(r.roll)).map(r => [r.roll, { section: r.section, test: r.test, name: r.name, flipped: r.flipped, faint: r.faint.length }]))) }, [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  // students of the scanned batches who have no sheet in this scan (absent, or a sheet that could not be matched)
  const seenIds = useMemo(() => [...new Set(good.map(r => student(r)).filter(Boolean).map(s => s.id))], [rows, find]) // eslint-disable-line react-hooks/exhaustive-deps
  const missing = useMemo(() => studentsWithoutSheet(roster || [], seenIds), [roster, seenIds])
  const unmatched = good.filter(r => !student(r)).length
  const lines = () => shownGood.map(r => { const st = student(r); return `${st ? `${st.name.replace(/[,:;\[\]]/g, ' ')} [${r.roll}]` : r.roll || r.label}: ${ansString(r.answers)}` }).join('\n')
  const useAll = () => onUse(lines())
  const csv = () => downloadCsv(`OMR_scanned_${opts.title || 'sheets'}.csv`.replace(/[^\w.\-]+/g, '_'), [
    ['Source', 'Roll', 'Name on sheet', 'Matched student', 'GCC', 'Test no.', 'Section', ...Array.from({ length: total }, (_, i) => 'Q' + (i + 1))],
    ...shownGood.map(r => { const st = student(r); return [r.label, r.roll, r.name, st?.name || '', st?.gcc || '', r.test, r.section, ...r.answers] }),
  ])

  // ── the studio: turn a page and read it again, read it with other contrast, or fill it in by hand ──
  const reread = async (id, { turns, dark } = {}) => {
    const r = rows.find(x => x.id === id); if (!r?.src) return false
    const t = turns ?? r.turns ?? 0
    try {
      const layout = layoutRef.current || (layoutRef.current = await measureOmrLayout(opts))
      const base = await canvasOfBlob(r.src), canvas = turnCanvas(base, t)
      const res = readCanvas(canvas, layout, total, dark)
      if (canvas !== base) freeCanvas(canvas); freeCanvas(base)
      setRows(rs => rs.map(x => (x.id === id ? { id: x.id, label: x.label, src: x.src, turns: t, ...res } : x)))
      return res.ok
    } catch (e) { setRows(rs => rs.map(x => (x.id === id ? { ...x, ok: false, error: `This page could not be read (${e?.message || e}).` } : x))); return false }
  }
  const rotateIds = async (ids, step) => {
    let n = 0, okN = 0
    for (const id of ids) {
      const r = rowsRef.current.find(x => x.id === id); if (!r?.src) continue
      setBusy(`Turning sheet ${++n} of ${ids.length}…`); await new Promise(res => setTimeout(res, 0))
      if (await reread(id, { turns: (r.turns || 0) + step })) okN++
    }
    setBusy(''); setMsg?.(`↻ ${n} sheet${n === 1 ? '' : 's'} turned and read again · ${okN} read`)
  }
  const rotate = (id, step) => rotateIds([id], step)
  const retry = async id => {
    setBusy('Reading again…'); let ok = false
    for (const d of [150, 100, 180, 90]) { if (await reread(id, { dark: d })) { ok = true; break } }
    setBusy(''); setMsg?.(ok ? '✅ Read — please check the details' : '⚠ Still could not be read. Turn the page or fill it in by hand.')
  }
  // the bypass: no automatic reading; the details and answers are typed with the page beside them
  const manual = id => patch(id, { ok: true, manual: true, error: '', roll: '????', name: '', test: testNo ? String(testNo) : '', section: '', answers: Array.from({ length: total }, () => ''), faint: [], flipped: false, T: null, layout: null, fitError: 0 })
  const rowsRef = useRef(rows); rowsRef.current = rows
  const turnAll = async step => {
    const ids = shown.filter(r => r.src).map(r => r.id)
    if (!ids.length) return
    if (ids.length > 1 && !window.confirm(`Turn ${ids.length} sheet${ids.length === 1 ? '' : 's'} ${step === 2 ? 'upside down' : step > 0 ? 'a quarter turn to the right' : 'a quarter turn to the left'} and read them again? What you corrected by hand on them is replaced.`)) return
    await rotateIds(ids, step)
  }
  const ctxOf = r => ({ student: student(r), dup: dups.has(r.roll), nameDiff: nameDiff(r), wrongTest: !!(r.test && testNo && Number(r.test) !== Number(testNo)) })
  const attention = r => attentionOf(r, r.ok ? ctxOf(r) : {})
  const idx = shown.findIndex(r => r.id === open)
  const go = d => { const n = shown[idx + d]; if (n) setOpen(n.id) }
  // the best guess for an unmatched sheet, kept per roll and name so typing in one row does not search the register again for every other row
  const sugCache = useMemo(() => new Map(), [roster])
  const sugOf = r => { const k = r.roll + '|' + r.name; if (!sugCache.has(k)) sugCache.set(k, suggestStudents(roster || [], { roll: r.roll, name: r.name }, 1)[0] || null); return sugCache.get(k) }
  // ➕ sheets of students not in the list: add them as new students (admin), in the class guessed from the other sheets
  const [adding, setAdding] = useState(null)
  const newSheets = useMemo(() => good.filter(r => !student(r) && (r.name || r.roll)), [good, find]) // eslint-disable-line react-hooks/exhaustive-deps
  const addedNow = list => {
    onAddStudents?.(list.map(x => x.student))
    setRows(rs => rs.map(r => { const a = list.find(x => x.sheetId === r.id); if (!a) return r; const roll = rollFromGcc(a.student.gcc).roll; return roll ? { ...r, roll, confirmed: false } : r }))
  }
  const matchTo = (id, st) => { const roll = rollFromGcc(st.gcc).roll; if (roll) setRows(rs => rs.map(r => (r.id === id ? { ...r, roll, confirmed: false } : r))) }
  // match the unmatched sheets by name in one go (only the sure ones), and a list of every sheet that still has something to look at
  const unmatchedN = good.filter(r => !student(r)).length
  const matchByName = () => {
    const list = autoMatches(rows, roster || [], { studentOf: student })
    if (!list.length) return setMsg?.(`No sheet can be matched safely by name${unmatchedN ? ` — ${unmatchedN} still need a person to choose` : ''}`)
    if (!window.confirm(`Match ${list.length} sheet${list.length === 1 ? '' : 's'} to the student whose name (and roll digits) fit?\n\n${list.slice(0, 8).map(x => `${rows.find(r => r.id === x.id)?.name || '?'} → ${x.student.name} (${x.roll})`).join('\n')}${list.length > 8 ? '\n…' : ''}`)) return
    setRows(rs => rs.map(r => { const m = list.find(x => x.id === r.id); return m ? { ...r, roll: m.roll, confirmed: false } : r }))
    setMsg?.(`✅ ${list.length} sheet${list.length === 1 ? '' : 's'} matched by name${unmatchedN > list.length ? ` · ${unmatchedN - list.length} still need a look` : ''}`)
  }
  const exceptionsCsv = () => downloadCsv(`OMR_to_check_${opts.title || 'sheets'}.csv`.replace(/[^\w.\-]+/g, '_'), [['Sheet', 'Roll', 'Name on sheet', 'Matched student', 'GCC', 'Problems', 'Faint questions'],
    ...shown.filter(r => attention(r).length).map(r => { const st = r.ok ? student(r) : null; return [r.label, r.roll || '', r.name || '', st?.name || '', st?.gcc || '', attention(r).join('; '), (r.faint || []).join(' ')] })])
  const okOne = () => { patch(open, { confirmed: true }); nextCheck() }
  // quick filter by the section (Sainik A–E) or batch / class bubble the sheet carries; counts are of every scanned sheet
  const secCounts = useMemo(() => { const m = new Map(); rows.filter(r => r.ok).forEach(r => { const k = r.section || ''; m.set(k, (m.get(k) || 0) + 1) }); return m }, [rows])
  const secNow = filter?.section || ''
  const unchecked = useMemo(() => shownGood.filter(r => attention(r).length).length, [shownGood, find, dups, testNo]) // eslint-disable-line react-hooks/exhaustive-deps
  const okAll = () => {
    if (!shownGood.length) return
    if (unchecked && !window.confirm(`${unchecked} sheet${unchecked === 1 ? ' still needs' : 's still need'} a look (shown in yellow). Check and save them anyway?`)) return
    onOkSave?.(lines())
  }
  const nextCheck = () => { for (let i = 1; i <= shown.length; i++) { const r = shown[(idx + i) % shown.length]; if (r.id !== open && attention(r).length) { setOpen(r.id); return } } setMsg?.('✅ Nothing else needs a look') }
  const needLook = useMemo(() => shown.filter(r => attention(r).length).length, [shown, find, dups, testNo]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        <input ref={input} type="file" accept="image/*,application/pdf,.pdf" multiple style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; if (fs.length) run(fs); e.target.value = '' }} aria-label="Choose scanned answer sheets" />
        <input ref={replaceInput} type="file" accept="image/*,application/pdf,.pdf" style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])].slice(0, 1); if (fs.length && replaceTarget.current) { setOpen(null); run(fs, { replaceId: replaceTarget.current }) } replaceTarget.current = null; e.target.value = '' }} aria-label="Choose the corrected answer sheet" />
        <button type="button" className="px-btn gold" disabled={!!busy} onClick={() => input.current?.click()}>📄 Scan sheets (photos, scans or a PDF)</button>
        {isMobile && <label className="px-btn ghost" style={{ cursor: 'pointer' }}>📷 Take a photo<input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; if (fs.length) run(fs); e.target.value = '' }} /></label>}
        {rows.length > 0 && <button type="button" className="px-hbtn" onClick={() => { setRows([]); setOpen(null); discard() }}>Clear</button>}
        {busy && <span style={{ fontSize: 13, color: PX.sub, fontWeight: 700 }}>⏳ {busy}</span>}
        {busy && busy !== 'Preparing…' && <button type="button" className="px-hbtn" onClick={() => setJob(jobKey, { stop: true })} title="Stop after this page; the sheets read so far are kept">⏹ Stop</button>}
      </div>
      <div style={{ fontSize: 12, color: PX.sub, lineHeight: 1.5, marginBottom: 8 }}>One sheet per page. A flat scan at 150–300 dpi works best; phone photos are fine if the whole page and all the black edge marks are in the picture and it is not in shadow. Upside-down and sideways pages are turned automatically; open 🛠 Studio to turn a page by hand, correct who it belongs to, fix any answer, or fill in a page that cannot be read. Pink printing is ignored, so only the pen marks are read.</div>
      {waiting.length > 0 && !busy && <div role="status" style={{ marginBottom: 8, padding: '9px 12px', borderRadius: 10, background: '#fff1e6', border: '1px solid #f0a86a', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
        ⏸ {waiting.length} file{waiting.length === 1 ? ' was' : 's were'} not finished (the page was closed while reading).
        <button type="button" className="px-btn gold" onClick={carryOn}>▶ Carry on reading</button>
        <button type="button" className="px-hbtn" onClick={dropRest}>Discard</button>
      </div>}
      {busy && <div role="status" style={{ marginBottom: 8, fontSize: 12, color: PX.sub }}>🔄 Reading runs in the background — you may close this card or open another tab; the sheets will be here when you come back. Keep this browser page open.</div>}
      {!busy && job.note && <div role="status" style={{ marginBottom: 8, fontSize: 12.5, fontWeight: 700, color: '#0f4c81', display: 'flex', gap: 8, alignItems: 'center' }}>{job.note}<button type="button" className="px-hbtn" style={{ fontSize: 11 }} onClick={() => setJob(jobKey, { note: '' })}>✕</button></div>}
      {rows.length > 0 && folderSheets.length > 0 && folder?.for && fromFolder !== folder.for && <div role="status" style={{ marginBottom: 8, padding: '9px 12px', borderRadius: 10, background: '#eaf3ff', border: '1px solid #9cc3f5', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
        📁 This test’s folder has {folderSheets.length} saved sheet{folderSheets.length === 1 ? '' : 's'}.
        <button type="button" className="px-btn gold" onClick={openFolder}>Open them</button>
        <span style={{ color: PX.sub, fontSize: 12 }}>(replaces the sheets on screen)</span>
      </div>}
      {!rows.length && saved && <div role="status" style={{ marginBottom: 8, padding: '9px 12px', borderRadius: 10, background: '#fff8d6', border: '1px solid #e6c84a', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>💾 {saved.rows.length} sheet{saved.rows.length === 1 ? '' : 's'} from your last session on this test ({new Date(saved.at).toLocaleString('en-GB')}) — the details and answers are kept, the pictures are not.
        <button type="button" className="px-btn gold" onClick={restore}>Restore</button><button type="button" className="px-hbtn" onClick={discard}>Discard</button></div>}
      {err && <div role="alert" style={{ color: '#b42318', fontSize: 13, marginBottom: 8 }}>❌ {err}</div>}

      {rows.length > 0 && <>
        {shown.length === 0 && <div style={{ padding: 10, color: PX.sub, fontSize: 13 }}>No sheet matches the filter.</div>}
        <div aria-label="Scan summary" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8, fontSize: 12 }}>
          {[[`${good.length} read`, '#0f7a4c'], rows.length - good.length ? [`${rows.length - good.length} not read`, '#b42318'] : null, rows.filter(r => r.turns).length ? [`${rows.filter(r => r.turns).length} turned`, PX.sub] : null, good.filter(r => r.confirmed).length ? [`${good.filter(r => r.confirmed).length} checked ✔`, '#0f7a4c'] : null, needLook ? [`${needLook} to look at`, '#8a5a00'] : null, dups.size ? [`${dups.size} duplicate roll${dups.size === 1 ? '' : 's'}`, '#b42318'] : null, unmatchedN ? [`${unmatchedN} unmatched`, '#8a5a00'] : null].filter(Boolean).map(([t, c]) => <span key={t} style={{ padding: '3px 10px', borderRadius: 99, background: '#f4f6fb', border: `1px solid ${PX.line}`, color: c, fontWeight: 800 }}>{t}</span>)}
        </div>
        {onFilter && groups.length > 0 && <div role="group" aria-label={`Filter by ${groupWord.toLowerCase()}`} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: PX.sub }}>{groupWord}:</span>
          {[['', 'All', rows.filter(r => r.ok).length], ...groups.map(g => [g, g, secCounts.get(g) || 0]), ['none', 'None marked', secCounts.get('') || 0]].filter(([k, , n]) => k !== 'none' || n > 0 || secNow === k).map(([k, l, n]) => (
            <button key={k || 'all'} type="button" aria-pressed={secNow === k} onClick={() => onFilter({ section: secNow === k ? '' : k })} style={{ padding: '5px 12px', borderRadius: 99, border: `1.5px solid ${secNow === k ? PX.navy : PX.line}`, background: secNow === k ? PX.navy : '#fff', color: secNow === k ? '#fff' : PX.navy, fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>{l} <span style={{ opacity: .7, fontWeight: 700 }}>{n}</span></button>))}
        </div>}
        <div role="search" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 420 }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', fontSize: 14, opacity: .6 }}>🔍</span>
            <input className="px-input" type="search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQ('') }} placeholder="Search GCC / roll number or name…" aria-label="Search the sheets by GCC number or name" style={{ width: '100%', paddingLeft: 32 }} />
          </div>
          {q && <><span style={{ fontSize: 12.5, fontWeight: 700, color: shown.length ? PX.navy : '#b42318' }}>{shown.length ? `${shown.length} of ${shownAll.length} sheet${shownAll.length === 1 ? '' : 's'}` : 'No sheet found'}</span>
            {shown.length === 1 && <button type="button" className="px-btn gold" onClick={() => setOpen(shown[0].id)}>🛠 Open it</button>}
            <button type="button" className="px-hbtn" onClick={() => setQ('')}>✕ Clear</button></>}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: PX.sub }}>Turn all shown:</span>
          {canAddStudents && newSheets.length > 0 && <button type="button" className="px-btn gold" disabled={!!busy} onClick={() => setAdding(newSheets)} title="These sheets match no student in the list: add them as new students in the right class">➕ Add {newSheets.length} new student{newSheets.length === 1 ? '' : 's'} to the list</button>}
          {unmatchedN > 0 && <button type="button" className="px-btn ghost" disabled={!!busy} onClick={matchByName} title="Match the unmatched sheets to the student whose name and roll digits fit (only the sure ones)">✨ Match by name ({unmatchedN})</button>}
          {needLook > 0 && <button type="button" className="px-hbtn" onClick={exceptionsCsv} title="A list of every sheet that still has something to look at">⬇ To-check list</button>}
          <button type="button" className="px-hbtn" disabled={!!busy} onClick={() => turnAll(-1)} title="A quarter turn to the left, then read again">⟲ 90°</button>
          <button type="button" className="px-hbtn" disabled={!!busy} onClick={() => turnAll(1)} title="A quarter turn to the right, then read again">⟳ 90°</button>
          <button type="button" className="px-hbtn" disabled={!!busy} onClick={() => turnAll(2)} title="Upside down, then read again">↻ 180°</button>
          {needLook > 0 && <button type="button" className="px-btn ghost" onClick={() => { const r = shown.find(x => attention(x).length); if (r) setOpen(r.id) }}>🛠 Open the studio at the first of {needLook} sheet{needLook === 1 ? '' : 's'} to check</button>}
        </div>
        <div style={{ overflowX: 'auto', border: `1px solid ${PX.line}`, borderRadius: 10 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead><tr style={{ background: '#f2f5fa', textAlign: 'left' }}>{['Sheet', 'Roll', 'GCC no.', 'Candidate', 'Name on sheet', 'Read'].concat(keyArr.some(Boolean) ? ['Score'] : [], ['']).map((h, i) => <th key={i} style={{ padding: '6px 8px' }}>{h}</th>)}</tr></thead>
            <tbody>{shown.map(r => {
              if (!r.ok) return <tr key={r.id} style={{ borderTop: `1px solid ${PX.line}`, background: '#fff5f5' }}>
                <td style={{ padding: '6px 8px', fontWeight: 700 }}>{r.label}</td>
                <td colSpan={keyArr.some(Boolean) ? 6 : 5} style={{ padding: '6px 8px', color: '#b42318' }}>⚠ {r.error}</td>
                <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>{r.src && <><button type="button" className="px-hbtn" disabled={!!busy} onClick={() => rotate(r.id, 1)} title="Turn it a quarter turn to the right and read it again">⟳</button> </>}<button type="button" className="px-btn gold" onClick={() => setOpen(r.id)}>Fix in studio</button> <button type="button" className="px-hbtn" disabled={!!busy} title="Upload a clearer scan or the re-filled sheet in place of this one" onClick={() => { replaceTarget.current = r.id; replaceInput.current?.click() }}>🔄 Replace</button> <button type="button" className="px-hbtn" aria-label={`Remove ${r.label}`} onClick={() => setRows(rs => rs.filter(x => x.id !== r.id))}>✕</button></td>
              </tr>
              const st = student(r), c = counts(r), sc = scored(r), why = attention(r), wrongTest = r.test && testNo && Number(r.test) !== Number(testNo)
              const sg = !st ? sugOf(r) : null
              return <tr key={r.id} style={{ borderTop: `1px solid ${PX.line}`, background: why.length ? '#fffdf5' : undefined }}>
                <td style={{ padding: '4px 8px', fontWeight: 700 }}>{r.label}{r.flipped ? <span title="Scanned upside down — turned automatically"> ↻</span> : null}{r.turns ? <span title="Turned (by itself or by hand)"> ⟳</span> : null}</td>
                <td style={{ padding: '4px 8px' }}><input className="px-input" style={{ width: 70, fontWeight: 800 }} value={r.roll} onChange={e => patch(r.id, { roll: e.target.value.replace(/[^0-9?]/g, '').slice(0, 4) })} aria-label="Roll number" /></td>
                <td style={{ padding: '4px 8px', fontWeight: 700, whiteSpace: 'nowrap' }}>{st ? (st.gcc || <span style={{ color: PX.sub }}>—</span>) : <span style={{ color: PX.sub }}>—</span>}</td>
                <td style={{ padding: '4px 8px' }}>{st
                  ? <span style={{ color: '#0f7a4c', fontWeight: 700 }}>✓ {st.name}{onSetClass && classChoices?.length
                    ? <> · <select value={classChoices.some(c => c.key === st.batchKey) ? st.batchKey : ''} onChange={e => e.target.value && onSetClass(st, e.target.value)} onClick={e => e.stopPropagation()} title={st.batchNow ? `Today in ${st.batchNow}` : 'The class this student’s result goes in'} aria-label={`Result class of ${st.name}`}
                        style={{ fontSize: 11.5, fontWeight: 700, color: PX.navy, border: `1px solid ${PX.line}`, borderRadius: 6, padding: '1px 4px', background: '#fff' }}>
                        {!classChoices.some(c => c.key === st.batchKey) && <option value="">{st.batch || 'choose…'}</option>}
                        {classChoices.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select></>
                    : st.batch && <small style={{ color: PX.sub, fontWeight: 600 }}> · {st.batch}</small>}</span>
                  : <span style={{ color: '#8a5a00' }}>no student with this roll{sg && <> · <button type="button" className="px-hbtn" title={`Fits the ${sg.why}`} onClick={() => { patch(r.id, { roll: sg.roll }) }}>Is it {sg.s.name} ({sg.roll})?</button></>}</span>}{r.section && <small style={{ color: PX.sub }}> · sec {r.section}</small>}</td>
                <td style={{ padding: '4px 8px', color: PX.sub }}>{r.name || '—'}</td>
                <td style={{ padding: '4px 8px', color: PX.sub }}>{total - c.blank - c.multi} answered{c.blank ? ` · ${c.blank} blank` : ''}{c.multi ? <b style={{ color: '#b42318' }}> · {c.multi} double</b> : ''}</td>
                {keyArr.some(Boolean) && <td style={{ padding: '4px 8px', fontWeight: 900, color: PX.navy }}>{sc ? sc.score : '—'}{sc && <small style={{ fontWeight: 500, color: PX.sub }}> ({sc.right}✓ {sc.wrong}✗)</small>}</td>}
                <td style={{ padding: '4px 8px', whiteSpace: 'nowrap' }}>
                  {wrongTest && <span title={`The sheet has test ${r.test}`} style={{ color: '#b42318', fontWeight: 700 }}>⚠ test {r.test} </span>}
                  {dups.has(r.roll) && <span title="Another sheet has the same roll number" style={{ color: '#b42318', fontWeight: 700 }}>⚠ duplicate roll </span>}
                  {nameDiff(r) && <span title={`The name written on the sheet is ${r.name || '(blank)'}`} style={{ color: '#b42318', fontWeight: 700 }}>⚠ name differs </span>}
                  {r.manual && !r.confirmed && <span style={{ color: '#8a5a00', fontWeight: 700 }}>✍ by hand </span>}{r.confirmed && <span style={{ color: '#0f7a4c', fontWeight: 700 }}>✔ checked </span>}
                  {r.faint.length > 0 && <span style={{ color: '#8a5a00' }}>{r.faint.length} to look at </span>}
                  <button type="button" className="px-hbtn" onClick={() => setOpen(r.id)}>🛠 Studio</button>{' '}
                  <button type="button" className="px-hbtn" disabled={!!busy} title="Upload the corrected or re-filled sheet in place of this one" onClick={() => { replaceTarget.current = r.id; replaceInput.current?.click() }}>🔄 Replace</button>{' '}
                  <button type="button" className="px-hbtn" title="Remove this sheet from the list" aria-label={`Remove ${r.label}`} onClick={() => { if (window.confirm(`Remove ${r.label} from the list?`)) setRows(rs => rs.filter(x => x.id !== r.id)) }}>✕</button>
                </td>
              </tr>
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
          {onOkSave && <button type="button" className="px-btn gold" disabled={!shownGood.length || !!busy} onClick={okAll} title="Everything is right: check the sheets against the key and save the marks to Mock marks">✔ OK — check &amp; save to Mock marks</button>}
          <button type="button" className="px-btn ghost" disabled={!shownGood.length} onClick={useAll}>➜ Send {shownGood.length}{shown.length !== rows.length ? ' filtered' : ''} sheet{shownGood.length === 1 ? '' : 's'} to the checker below</button>
          <button type="button" className="px-btn ghost" disabled={!shownGood.length} onClick={csv}>⬇ Download what was read (CSV)</button>
        </div>
      </>}
      {adding && <MissionSainikOmrAddStudents list={adding} sheets={good} studentOf={student} roster={roster} preferKey={filter?.batch || ''} isMobile={isMobile} setMsg={setMsg} onClose={() => setAdding(null)} onAdded={addedNow} onMatch={matchTo} saveGuests={saveGuests} onlyClasses={onlyClasses} />}
      {open && shown[idx] && <MissionSainikOmrStudio row={shown[idx]} index={idx} count={shown.length} cols={cols} total={total} roster={roster || []} student={student} score={scored} attention={attention} busy={busy} isMobile={isMobile}
        onClose={() => setOpen(null)} onPrev={() => go(-1)} onNext={() => go(1)} onNextCheck={nextCheck} onOk={okOne} patch={patch} setOne={setOne} setAnswers={setAnswers} rotate={rotate} retry={retry} manual={manual} />}
    </div>
  )
}
