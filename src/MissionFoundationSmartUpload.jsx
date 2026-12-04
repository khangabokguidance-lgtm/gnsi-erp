// MissionFoundationSmartUpload.jsx — "Load from file" for the Foundation Question maker: Word (.docx), PDF, text, CSV and loose pictures are read with
// the same readers Mission Sainik's Smart upload uses, and the questions found come back as cards to check before saving. Nothing is saved here.
import { useRef, useState } from 'react'
import { parseQuestions } from './lib/missionSainikQuestions'
import { extractDocx, docxText, attachFigures, figureSummary, IMG_MARK } from './lib/docxQuestions'
import { kindOf, KIND_HELP, MAX_UPLOAD_BYTES, readErrorText, isKeyOnly, assembleText, giveFigures, shiftMarkers, pdfLines, shapesFromOps, dropRunningHeads, tidyPdfOptions, smartReport } from './lib/smartUpload'
import { applyAnswerKey } from './lib/questionPaste'
import { csvToQuestionText } from './lib/missionSainikPaper'
import { detectQuestions } from './lib/detectQuestions'
import { figFromFile } from './lib/figImage'
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export default function MissionFoundationSmartUpload({ onQuestions, flash }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  const run = async fileList => {
    const files = [...fileList]; if (!files.length) return
    setBusy(true)
    const texts = [], keys = [], loose = [], skipped = []; let urls = []
    try {
      for (const f of files) {
        try {   // one bad file is reported and skipped; the others still load
          const k = kindOf(f)
          if (!f.size) { skipped.push(f.name + ' (the file is empty)'); continue }
          if (f.size > MAX_UPLOAD_BYTES) { skipped.push(f.name + ' (over 30 MB — too big)'); continue }
          if (k === 'docx') {
            const d = await extractDocx(await f.arrayBuffer()), off = urls.length
            for (const im of d.images) { try { if (!im.supported) throw new Error('x'); urls[off + im.id - 1] = await figFromFile(new File([im.bytes], im.name, { type: im.mime })) } catch { urls[off + im.id - 1] = null } }
            const t = shiftMarkers(docxText(d.lines), off); (isKeyOnly(t) ? keys : texts).push(t)
          } else if (k === 'pdf') {
            const pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerSrc
            const pdf = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise, pages = []
            for (let n = 1; n <= pdf.numPages; n++) {
              const pg = await pdf.getPage(n), items = (await pg.getTextContent()).items
              let shapes = null; try { const ol = await pg.getOperatorList(); shapes = shapesFromOps(ol.fnArray, ol.argsArray, pdfjs.OPS) } catch { /* text only */ }
              pages.push(pdfLines(items, shapes))
            }
            const t = tidyPdfOptions(dropRunningHeads(pages)).join('\n')
            if (!t.trim()) skipped.push(f.name + ' (a scanned PDF has no text to read)'); else (isKeyOnly(t) ? keys : texts).push(t)
          } else if (k === 'text' || k === 'csv') {
            const raw = await f.text(), t = k === 'csv' ? csvToQuestionText(raw) : raw; (isKeyOnly(t) ? keys : texts).push(t)
          } else if (k === 'image') { try { loose.push(await figFromFile(f)) } catch (er) { skipped.push(f.name + ' (' + er.message.slice(0, 40) + ')') } }
          else skipped.push(f.name + ' — ' + (KIND_HELP[k] || KIND_HELP.unknown))
        } catch (er) { skipped.push(f.name + ' (' + readErrorText(er) + ')') }
      }
      let t = applyAnswerKey(assembleText(texts, keys))
      const first = urls.length; urls = [...urls, ...loose]
      const g = giveFigures(t, loose.length, first + 1); t = g.text
      const det = detectQuestions(t.replace(IMG_MARK, ' '))
      if (!det.questions) return flash('⚠ ' + (det.kind === 'empty' ? 'Nothing readable in these files.' : det.text + ' Nothing to add.') + (skipped.length ? ' Skipped: ' + skipped.join('; ') : ''), true)
      const parsed = parseQuestions(t, { needAnswer: false })
      const att = attachFigures(parsed.questions, urls)
      onQuestions(att.questions || parsed.questions, parsed.errors)
      flash('✅ ' + smartReport({ files, questions: det.questions, withAnswers: det.withAnswers, figures: urls.filter(Boolean).length, given: g.given, left: g.left, unmatched: g.unmatched, target: null, skipped })
        + (att.report ? ' · ' + figureSummary(att.report) : '') + ' Check the cards, then save.')
    } catch (er) { flash('Could not read the files: ' + (er?.message || er), true) }
    finally { setBusy(false); if (input.current) input.current.value = '' }
  }
  return (
    <>
      <input ref={input} type="file" multiple hidden accept=".docx,.pdf,.txt,.csv,image/*" onChange={e => run(e.target.files)} />
      <button type="button" className="px-btn gold" disabled={busy} onClick={() => input.current?.click()} title="Word, PDF, text or CSV files, and loose pictures for figure questions. The questions come back as cards to check.">{busy ? 'Reading…' : '✨ Smart upload (Word / PDF / text)'}</button>
    </>)
}
