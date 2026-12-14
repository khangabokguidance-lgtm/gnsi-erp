// MissionFoundationPaper.jsx — Question maker for the combined Mission Foundation paper.
// All six subjects are written in one sitting, so every subject's questions go into one booklet:
// Section A Mathematics I, Section B Mathematics II … numbered straight through, one total time, one answer key, one OMR sheet.
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { Pill, Avatar } from './MissionSainikUI'
import MultiQuestionAdder, { blankCard, cardsToText, isEmptyCard, cardsProblems, PastePreview } from './MultiQuestionAdder'
import UploadTypeChooser, { UploadStartDialog } from './UploadTypeChooser'
import { FailureCard, UploadHelpGuide, TextCheck } from './UploadHelp'
import { applyAnswerKey } from './lib/questionPaste'
import { setterKeyScope, setterKeyNote } from './lib/setterKey'
import { extractDocx } from './lib/docxQuestions'
import { mathPasteText, hasBmeiFont } from './lib/wordMath'
import { bmeiRowFix } from './lib/bmeiDetect'
import BmeiDetectBar from './BmeiDetectBar'
import { cleanFigureUrl, redrawFigureUrl } from './lib/figImage'
import { hasPicture, pictureOf, withPicture } from './lib/mathText'
import { parseQuestions, fetchAll } from './lib/missionSainikQuestions'
import { omrHtml, wordWrap } from './lib/missionSainikPaper'
import { mathToHtml, MATH_CSS } from './lib/mathText'
import { MSB_CSS } from './lib/msbCss'
import { paperModel, paperHtml, answerKeyHtml, nextPosition, PAPER_INSTRUCTIONS, auditPaper, figureUrls, swapFigures, repeatPairKey, legacyEditFits } from './lib/missionFoundationPaper'
import { TestPicker } from './MissionFoundationWork'
import { MISSION_NAME, DEFAULT_TEST_MINUTES, isSetter, settersOf, nameMatches, titled, papersForClass, questionsForSet } from './missionFoundationData'
import MissionSainikStaffBoard from './MissionSainikStaffBoard'
import PaperPreview from './PaperPreview'
import { withEdits } from './PaperStudio'
import { loadPaperEdit } from './lib/paperEdits'
import { getInstitute } from './systemSettings'
import gnsiCrest from './gnsi-crest.png'
import QuestionFilterBar from './QuestionFilterBar'
import { EMPTY_FILTER, filterQuestions } from './lib/questionFilter'

const T_QUESTIONS = 'mission_foundation_questions'
const TILE_COLORS = ['#2f6fe0', '#17b37b', '#f08a24', '#e8477e', '#7c3aed', '#0e7490']   // one colour per section, as in the Mission Sainik builder
const INSTITUTE = 'Guidance Navodaya & Sainik Institute'
const Btn = ({ kind = 'ghost', children, ...p }) => <button type="button" className={'px-btn ' + kind} {...p}>{children}</button>
// the printed paper's letterhead crest and self-hosted fonts, as absolute URLs (the paper opens in a new window or an iframe)
const absUrl = u => { try { return new URL(u, window.location.href).href } catch { return u } }
const printAssets = () => ({ crest: absUrl(gnsiCrest), fontBase: absUrl(`${import.meta.env.BASE_URL || '/'}design-studio/fonts/`) })
const fmtLong = iso => iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''
const norm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim()

function openDoc(html) {
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.write(html); w.document.close()
  return true
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function QuestionMakerTab({ ask = false, onAsked, tests, testId, setTestId, papersByTest, allPapersByTest = {}, classNames = [], initialSet = null, photoOf = n => n, me, isAdmin, paperCleared = false, flash: toast, savePaper, isMobile }) {
  // Every message goes to the app's toast; a failure also stays on screen with why it happened and what to do.
  const [failure, setFailure] = useState('')
  const flash = useCallback((m, bad) => { toast(m, bad); setFailure(bad ? m : '') }, [toast])
  const test = tests.find(t => t.id === testId)
  // 📚 which question set: the common paper or a class's own set (Udaan, Pragati…), and the test paper or practice questions
  const [qset, setQset] = useState(() => ({ cls: '', kind: 'test', ...(initialSet || {}) }))
  const papers = useMemo(() => (qset.cls ? papersForClass(allPapersByTest[testId] || papersByTest[testId] || [], qset.cls) : papersByTest[testId] || []), [papersByTest, allPapersByTest, testId, qset.cls])
  const [data, setData] = useState({ id: null, rows: [] })   // questions of the test that was loaded last
  const [missing, setMissing] = useState(false)
  const [adding, setAdding] = useState(null)        // subject being typed
  const [viewing, setViewing] = useState(null)      // subject whose questions are listed
  const [cards, setCards] = useState([blankCard()])
  const [addMode, setAddMode] = useState('cards')   // 'cards' | 'paste' (paste text or load a Word / text file), as in Mission Sainik
  const [start, setStart] = useState(null)   // the type just picked in "What do you want to upload?"
  const pickType = type => { setAddMode(type === 'paste' ? 'paste' : 'cards'); setStart(type === 'paste' ? null : { type }) }
  const [pasteText, setPasteText] = useState('')
  const [busy, setBusy] = useState(false)
  const [opt, setOpt] = useState({ set: 'A', columns: 2, size: 14, options: 'auto', instructions: PAPER_INSTRUCTIONS, explanations: false, figs: 'clean' })
  const [preview, setPreview] = useState(false)
  const [qf, setQf] = useState(EMPTY_FILTER)        // search + advanced filter of the listed section
  const [editor, setEditor] = useState(false)       // admin: the advanced editor over the printable paper
  const [paperEdit, setPaperEdit] = useState(null)   // changes saved in the paper editor: shown in the preview, print and Word file
  const [allQ, setAllQ] = useState([])              // every test's questions (who, level), for the staff board
  const [tick, setTick] = useState(0)
  const reload = () => setTick(n => n + 1)
  const loading = data.id !== testId
  const allRows = useMemo(() => (data.id === testId ? data.rows : []), [data, testId])
  // the questions of the chosen set: a class sits its own questions for a subject when it has any, otherwise the common ones
  const rows = useMemo(() => questionsForSet(allRows, qset), [allRows, qset])
  const ownRows = useMemo(() => questionsForSet(allRows, { ...qset, fallback: false }), [allRows, qset])
  const setCount = (cls, kind) => questionsForSet(allRows, { cls, kind, fallback: false }).length
  const isPractice = qset.kind === 'practice'
  const setTag = `${qset.cls ? qset.cls : 'Common'}${isPractice ? ' · Practice' : ''}`
  const setRows = f => setData(d => ({ ...d, rows: f(d.rows) }))

  useEffect(() => {
    if (!testId) return
    let live = true
    fetchAll(() => supabase.from(T_QUESTIONS).select('*').eq('test_id', testId).order('position').order('created_at')).then(({ data: list, error }) => {
      if (!live) return
      if (error) { if (/does not exist|schema cache/i.test(error.message)) setMissing(true); else flash('Could not load questions: ' + error.message, true); return }
      setMissing(false); setData({ id: testId, rows: list || [] })
    })
    return () => { live = false }
  }, [testId, tick, flash])
  useEffect(() => {
    let live = true
    fetchAll(() => supabase.from(T_QUESTIONS).select('id, test_id, subject, difficulty, explanation, uploaded_by').order('id')).then(({ data: list, error }) => { if (live && !error) setAllQ(list || []) })
    return () => { live = false }
  }, [tick])
  // Staff board: Mission Foundation's own tests, papers and questions only (never Mission Sainik's).
  const boardRows = useMemo(() => allQ.map(q => ({ ...q, test_no: String(q.test_id), section: q.subject })), [allQ])
  const boardSignoffs = useMemo(() => Object.entries(papersByTest || {}).flatMap(([tid, ps]) => (ps || []).filter(p => p.status === 'Checked' || p.status === 'Approved').map(p => ({ test_no: String(tid), section: p.subject }))), [papersByTest])
  const testName = id => { const t = tests.find(x => String(x.id) === String(id)); return t ? (t.title || 'Test ' + String(t.test_no).padStart(2, '0')) : '' }

  const model = useMemo(() => paperModel(papers, rows), [papers, rows])
  // Pairs the person marked "not a repeat" (kept on this device, per test).
  const keepKey = `mf-repeat-ok:${testId}`
  const [keepVer, setKeepVer] = useState(0)
  const keepPairs = useMemo(() => { try { return new Set(JSON.parse(localStorage.getItem(keepKey) || '[]')) } catch { return new Set() } }, [keepKey, keepVer]) // eslint-disable-line react-hooks/exhaustive-deps
  const keepRepeat = list => { const n = new Set(keepPairs); list.forEach(r => n.add(repeatPairKey(r.id, r.of))); try { localStorage.setItem(keepKey, JSON.stringify([...n])) } catch { /* storage unavailable */ } setKeepVer(v => v + 1) }
  const [fixOpen, setFixOpen] = useState(false)
  const audit = useMemo(() => auditPaper(model, { keep: keepPairs }), [model, keepPairs])   // what the paper really holds: sections, options, answers, repeats
  const repeats = audit.issues.filter(i => i.repeat)
  const rowById = useMemo(() => new Map(rows.map(r => [String(r.id), r])), [rows])
  const rawPrintModel = useMemo(() => (opt.set === 'A' ? model : paperModel(papers, rows, { set: opt.set, seed: testId })), [model, papers, rows, opt.set, testId])
  // Figures are cleaned (or redrawn) for the printed paper only, in the background; the saved questions keep their pictures.
  const figCache = useRef(new Map()), [figDone, setFigDone] = useState(() => new Map())   // key (mode|url) → new url
  const figList = useMemo(() => (opt.figs === 'saved' ? [] : figureUrls(rawPrintModel)), [rawPrintModel, opt.figs])
  useEffect(() => {
    let on = true
    ;(async () => {
      for (const f of figList) {
        const key = opt.figs + '|' + f.url
        if (!on) return
        if (figCache.current.has(key)) continue
        const size = f.opt ? { maxW: 420, outW: 420, cap: 90000 } : {}
        const u = await (opt.figs === 'redraw' ? redrawFigureUrl(f.url, size).catch(() => f.url) : cleanFigureUrl(f.url, size))
        figCache.current.set(key, u)
        if (on) setFigDone(new Map(figCache.current))
      }
    })()
    return () => { on = false }
  }, [figList, opt.figs])
  const figPending = figList.filter(f => !figDone.has(opt.figs + '|' + f.url)).length
  const figMap = useMemo(() => {
    const map = new Map()
    for (const f of figList) { const u = figDone.get(opt.figs + '|' + f.url); if (u && u !== f.url) map.set(f.url, u) }
    return map
  }, [figList, opt.figs, figDone])
  const printModel = useMemo(() => swapFigures(rawPrintModel, figMap), [rawPrintModel, figMap])
  // a paper changed in the advanced editor keeps its own copy of the page: swap its pictures too
  const swapHtml = html => { let h = html; for (const [a, b] of figMap) h = h.split(a).join(b); return h }
  const canEdit = p => isAdmin || paperCleared || isSetter(me, p)   // staff with Paper access may also fix any section's errors
  // As in Mission Sainik: a section's questions are seen only by its setter(s), its checker and the admin; the whole paper and
  // its key only by the admin and the checker. Other teachers see how many questions are in, nothing more.
  const canSee = p => canEdit(p) || (!!p?.verifier && nameMatches(me, p.verifier))
  const canSeeAll = isAdmin || paperCleared || papers.some(p => p?.verifier && nameMatches(me, p.verifier))
  // A setter's answer key: their own section(s) always; from the test date on, the whole test's key (as in Mission Sainik).
  const keyScope = setterKeyScope({ mine: papers.filter(p => isSetter(me, p)).map(p => p.subject), all: papers.map(p => p.subject), testDate: test?.test_date || '', today: new Date().toLocaleDateString('en-CA') })
  const title = test ? (test.title || 'Test ' + String(test.test_no).padStart(2, '0')) : ''
  const minutes = test?.duration_min || DEFAULT_TEST_MINUTES
  const head = { institute: INSTITUTE, title: `${MISSION_NAME} · ${title}${qset.cls ? ' · ' + qset.cls : ''}${isPractice ? ' · Practice questions' : ''}`, subtitle: 'Combined paper · ' + papers.map(p => p.subject).join(', '), date: fmtLong(test?.test_date), minutes, columns: opt.columns, size: opt.size, options: opt.options, set: opt.set, instructions: opt.instructions, explanations: opt.explanations,
    mission: MISSION_NAME, testName: title, batch: qset.cls || '', note: isPractice ? 'Practice questions' : '', inst: getInstitute(), ...printAssets() }
  const fileBase = `Mission-Foundation-${title.replace(/[^\w]+/g, '-')}${qset.cls ? '-' + qset.cls : ''}${isPractice ? '-Practice' : ''}${opt.set !== 'A' ? '-Set-' + opt.set : ''}`

  // ── adding questions to one subject ──
  const section = adding ? model.sections.find(s => s.subject === adding) : null
  const parsedCards = useMemo(() => {
    const base = parseQuestions(cardsToText(cards))
    const filled = cards.filter(c => !isEmptyCard(c))
    const problems = cardsProblems(cards)
    return { errors: problems && !base.errors.length ? [`${problems} question card(s) are not complete. See the red notes.`] : base.errors, questions: base.questions.map((q, i) => (filled[i]?.image && filled[i].type !== 'normal' ? { ...q, image_data: filled[i].image } : q)) }
  }, [cards])
  // Paste or file: the same reader as Mission Sainik (A–D or (1)–(4) options, Ans:, an answer key at the end, passages).
  const parsedPaste = useMemo(() => parseQuestions(applyAnswerKey(pasteText)), [pasteText])
  const loadFile = async f => {
    if (!f) return
    try {
      const text = /\.docx$/i.test(f.name) ? (await extractDocx(await f.arrayBuffer())).lines.join('\n') : await f.text()
      setPasteText(t => (t.trim() ? t.trimEnd() + '\n\n' : '') + text)
      flash(`Loaded ${f.name}. Check the preview, then save.`)
    } catch (e) { flash('Could not read the file: ' + (e?.message || e), true) }
  }
  const parsed = addMode === 'paste' ? parsedPaste : parsedCards
  const startAdding = subject => { setCards([blankCard()]); setPasteText(''); setViewing(null); setAdding(subject) }
  const saveCards = async () => {
    if (parsed.errors.length) return flash(parsed.errors.slice(0, 2).join(' · '), true)
    if (!parsed.questions.length) return flash(addMode === 'paste' ? 'Paste or load at least one question first.' : 'Type at least one question first.', true)
    const have = new Set(ownRows.filter(r => r.subject === adding).map(r => norm(r.question)))
    const dup = parsed.questions.find((q, i) => have.has(norm(q.question)) || parsed.questions.findIndex(z => norm(z.question) === norm(q.question)) !== i)
    // Allowed on purpose (admin decision): a repeat is fine, just ask first.
    if (dup && !window.confirm(`This question is already in ${adding}: “${dup.question.slice(0, 60)}”.\n\nSave anyway?`)) return
    const wanted = section?.wanted || 0
    if (!isPractice && wanted && section.items.length + parsed.questions.length > wanted && !window.confirm(`${adding} needs ${wanted} questions. This makes ${section.items.length + parsed.questions.length}. Save anyway?`)) return
    setBusy(true)
    let pos = nextPosition(ownRows, adding)
    const ins = parsed.questions.map(q => ({ ...q, test_id: testId, subject: adding, position: pos++, uploaded_by: me, ...(qset.cls ? { class_name: qset.cls } : {}), ...(isPractice ? { set_kind: 'practice' } : {}) }))
    const { error } = await supabase.from(T_QUESTIONS).insert(ins)
    setBusy(false)
    if (error) return flash(/class_name|set_kind/.test(error.message) ? 'Not saved: class sets and practice questions need the database update 20270114_foundation_class_sets_practice.sql (run it once in the Supabase SQL editor).' : 'Not saved: ' + error.message, true)
    try { localStorage.removeItem(`mf-draft:${testId}:${setTag}:${adding}`) } catch { /* storage unavailable */ }
    flash(`${ins.length} question(s) saved to ${adding}.`)
    setCards([blankCard()]); setPasteText(''); setAdding(null)
    reload()
  }
  const removeQ = async q => {
    if (!window.confirm('Delete this question?')) return
    const { error } = await supabase.from(T_QUESTIONS).delete().eq('id', q.id)
    if (error) return flash('Not deleted: ' + error.message, true)
    setRows(rs => rs.filter(r => r.id !== q.id))
  }
  // Saved questions whose Manipuri is still BMEI04 letters ("pesej Asigi"): convert them in place to Unicode Meetei Mayek.
  const fixBmeiSaved = async list => {
    if (!list.length || !window.confirm(`Change the Bmei letters in ${list.length} saved question(s) to Unicode Meetei Mayek?`)) return
    setBusy(true); let done = 0, err = null
    for (const { id, patch } of list) {
      const { error } = await supabase.from(T_QUESTIONS).update(patch).eq('id', id)
      if (error) { err = error; break }
      done++; setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)))
    }
    setBusy(false)
    if (err) flash(`${done} changed, then stopped: ${err.message}`, true); else flash(`${done} question(s) changed to Unicode Meetei Mayek.`)
  }
  // Saved figure questions (often phone photos: grey paper, shadows, a strip of page around): clean every picture in place.
  // redraw: false = clean (white paper, trimmed); true = clean, straighten and trace into fresh sharp lines
  const cleanFigures = async (list, redraw = false) => {
    if (!list.length || !window.confirm(redraw
      ? `Redraw the pictures of ${list.length} figure question(s)? Each picture is straightened and drawn again with clean, sharp lines. Check them after: a very faint or tiny detail can be lost.`
      : `Clean up the pictures of ${list.length} figure question(s)? Grey paper and shadows become white, and empty borders are cut off.`)) return
    const fix = (u, opt) => (redraw ? redrawFigureUrl(u, opt ? { outW: 420, cap: 90000 } : {}).catch(() => u) : cleanFigureUrl(u, opt ? { maxW: 420, cap: 90000 } : {}))
    setBusy(true); let done = 0, err = null
    for (const r of list) {
      const patch = {}
      if (/^data:image\//.test(r.image_data || '')) { const u = await fix(r.image_data, false); if (u !== r.image_data) patch.image_data = u }
      for (const k of ['option_a', 'option_b', 'option_c', 'option_d']) {
        if (!hasPicture(r[k])) continue
        const old = pictureOf(r[k]), u = await fix(old, true)
        if (u !== old) patch[k] = withPicture(r[k], u)
      }
      if (!Object.keys(patch).length) continue
      const { error } = await supabase.from(T_QUESTIONS).update(patch).eq('id', r.id)
      if (error) { err = error; break }
      done++; setRows(rs => rs.map(x => (x.id === r.id ? { ...x, ...patch } : x)))
    }
    setBusy(false)
    const verb = redraw ? 'redrawn' : 'cleaned'
    if (err) flash(`${done} ${verb}, then stopped: ${err.message}`, true); else flash(`${done} figure question(s) ${verb}.`)
  }
  const move = async (q, dir) => {
    const list = rows.filter(r => r.subject === q.subject).sort((a, b) => a.position - b.position)
    const i = list.findIndex(r => r.id === q.id), j = i + dir
    if (j < 0 || j >= list.length) return
    const other = list[j]
    const a = { id: q.id, position: other.position }, b = { id: other.id, position: q.position === other.position ? q.position + dir : q.position }
    setRows(rs => rs.map(r => (r.id === a.id ? { ...r, position: a.position } : r.id === b.id ? { ...r, position: b.position } : r)))
    const r1 = await supabase.from(T_QUESTIONS).update({ position: a.position }).eq('id', a.id)
    const r2 = await supabase.from(T_QUESTIONS).update({ position: b.position }).eq('id', b.id)
    if (r1.error || r2.error) { flash('Order not saved: ' + (r1.error || r2.error).message, true); reload() }
  }

  // a class's own set can start as a copy of the common questions (then the setter changes what should differ)
  const copyCommon = async () => {
    if (!qset.cls) return
    const have = new Set(ownRows.map(r => r.subject))
    const src = questionsForSet(allRows, { kind: qset.kind }).filter(r => !have.has(r.subject) && papers.some(p => p.subject === r.subject && canEdit(p)))
    if (!src.length) return flash('Nothing to copy: every subject you set already has its own ' + qset.cls + ' questions.', true)
    if (!window.confirm(`Copy ${src.length} common question(s) into ${qset.cls}'s own set? You can then change them for ${qset.cls}.`)) return
    setBusy(true)
    const ins = src.map(({ id, created_at, ...q }) => ({ ...q, class_name: qset.cls, set_kind: qset.kind, uploaded_by: me })) // eslint-disable-line no-unused-vars
    const { error } = await supabase.from(T_QUESTIONS).insert(ins)
    setBusy(false)
    if (error) return flash(/class_name|set_kind/.test(error.message) ? 'Run the database update 20270114_foundation_class_sets_practice.sql first.' : 'Not copied: ' + error.message, true)
    flash(`${ins.length} question(s) copied into ${qset.cls}.`); reload()
  }

  // 📖 a setter's own questions: their section(s) as a paper, then their answer key, in one print
  const myBookSections = papers.filter(p => isSetter(me, p)).map(p => p.subject)
  const myBook = () => {
    const m = { ...printModel, sections: printModel.sections.filter(sec => myBookSections.includes(sec.subject)) }
    if (!m.sections.some(sec => sec.items.length)) return flash('You have not added questions in your section yet.', true)
    const h = { ...head, title: `${head.title} · ${myBookSections.join(', ')} · set by ${me}`, note: [head.note, `${myBookSections.join(', ')} · set by ${me}`].filter(Boolean).join(' · ') }
    const a = paperHtml(m, h), k = answerKeyHtml(m, h)
    const body = x => x.slice(x.indexOf('<body>') + 6, x.lastIndexOf('</body>'))
    const style = x => x.slice(x.indexOf('<style>'), x.indexOf('</style>') + 8)
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${h.title}</title>${style(a)}${style(k)}</head><body>${body(a)}<div style="page-break-before:always"></div>${body(k)}<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script></body></html>`
    if (!openDoc(html)) flash('Allow pop-ups to print.', true)
  }

  // ── outputs ──
  // The paper editor's saved copy belongs to one class's paper (Udaan, Pragati …), test or practice set, and Set A/B/C.
  // Older copies were saved without the class, so one class's edited paper printed for every class: such a copy is still used,
  // but only for the class (or common paper) whose name it carries.
  const classEditKey = [MISSION_NAME, title, qset.cls, isPractice ? 'Practice' : '', opt.set !== 'A' ? 'Set ' + opt.set : ''].filter(Boolean).join(' · ')
  const legacyEditKey = `${MISSION_NAME} · ${title}${opt.set !== 'A' ? ' · Set ' + opt.set : ''}`
  const [editKey, setEditKey] = useState(classEditKey)
  const loadEdit = useCallback(async () => {
    const r = await loadPaperEdit(classEditKey)
    if (r.rec || classEditKey === legacyEditKey) return { key: classEditKey, rec: r.rec || null }
    const old = await loadPaperEdit(legacyEditKey)
    return old.rec?.h && legacyEditFits(old.rec.h, qset.cls, isPractice) ? { key: legacyEditKey, rec: old.rec } : { key: classEditKey, rec: null }
  }, [classEditKey, legacyEditKey, qset.cls, isPractice])
  useEffect(() => { let on = true; loadEdit().then(x => { if (on) { setEditKey(x.key); setPaperEdit(x.rec) } }); return () => { on = false } }, [loadEdit])
  const needAll = () => {
    if (!model.total) { flash('Add questions first.', true); return false }
    if (figPending) { flash(`Cleaning the figures for print: ${figPending} left. Press again in a moment.`, true); return false }
    if (!audit.ready && !window.confirm(`The paper is not ready: ${audit.text}\n\nPrint anyway?`)) return false
    return true
  }
  const AUTO_PRINT = '<script>window.onload=()=>(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>setTimeout(()=>window.print(),300))<' + '/script>'
  const shownHtml = (auto = false) => paperEdit?.h ? swapHtml(withEdits(paperHtml(printModel, head), paperEdit)).replace('</body>', (auto ? AUTO_PRINT : '') + '</body>') : paperHtml(printModel, auto ? { ...head, autoPrint: true } : head)
  const printPaper = () => { if (needAll() && !openDoc(shownHtml(true))) flash('Allow pop-ups to print.', true) }
  const myKey = () => {
    const m = { ...printModel, sections: printModel.sections.filter(s => keyScope.sections.includes(s.subject)) }
    if (!m.sections.some(s => s.items.length)) return flash('No questions in your section yet.', true)
    if (!openDoc(answerKeyHtml(m, { ...head, title: head.title + (keyScope.full ? '' : ' · ' + keyScope.sections.join(', ')) }))) flash('Allow pop-ups to see the answer key.', true)
  }
  const printKey = () => { if (model.total && !openDoc(answerKeyHtml(printModel, { ...head, autoPrint: true }))) flash('Allow pop-ups to print.', true) }
  const printOmr = () => { if (!openDoc(omrHtml({ title: `${MISSION_NAME} · ${title}`, institute: INSTITUTE, total: model.total || model.wanted, setLabel: opt.set !== 'A' ? opt.set : '' }))) flash('Allow pop-ups to print.', true) }
  const wordFile = () => {
    if (!needAll()) return
    const html = shownHtml()
    const inner = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'))
    const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>') + 8)
    download(fileBase + '.doc', wordWrap(style + inner, title), 'application/msword')
  }

  const mayAddTo = ask && test && !loading && !missing ? model.sections.map(s => s.subject).filter(s => papers.some(p => p.subject === s && canEdit(p))) : []

  if (!tests.length) return <PremiumCard title="Foundation paper" subtitle="Create the tests in Plan → Schedule first." />
  if (missing) return (
    <PremiumCard title="One step to switch this on" subtitle="Run the Mission Foundation SQL file again in the Supabase SQL Editor. It adds the question table.">
      <code>supabase/migrations/20261216_mission_foundation.sql</code>
    </PremiumCard>
  )

  return (
    <div className="msb" style={{ display: 'grid', gap: 14 }}>
      <style>{MATH_CSS + MSB_CSS}</style>
      <FailureCard who={me} where="Navodaya builder" message={failure} onClose={() => setFailure('')} />
      <UploadHelpGuide who={me} where="Navodaya builder" />
      {mayAddTo.length > 0 && <UploadStartDialog sections={mayAddTo} initial={adding || mayAddTo[0]} onClose={() => onAsked?.()}
        onPick={(subject, type) => { onAsked?.(); startAdding(subject); pickType(type) }} />}
      <div className="msb-wrap" style={{ marginBottom: 0 }}>
        <div className={'msb-hero' + (audit.ready ? ' ready' : '')}>
          <div className="l">
            <div className="k">{isPractice ? 'Practice Maker · practice questions, not the test paper' : `${MISSION_NAME} · paper builder`}</div>
            <h2>{title || 'Choose a test'}{qset.cls && <span style={{ fontSize: 22, opacity: .85 }}>· {qset.cls}</span>}{audit.ready && !isPractice && <span className="rd">✓ Ready to print</span>}</h2>
            <div className="chips">
              {test?.test_date && <span className="ch">📅 {new Date(test.test_date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>}
              {(() => { if (!test?.test_date) return null; const d = Math.round((new Date(test.test_date + 'T00:00:00') - new Date(new Date().toLocaleDateString('en-CA') + 'T00:00:00')) / 864e5); return <span className={'ch' + (d >= 0 && d <= 3 ? ' hot' : '')}>⏱ {d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d > 1 ? `In ${d} days` : `${-d} days ago`}</span> })()}
              <span className="ch">🧩 {model.sections.length} sections</span>
              <span className="ch">⏳ {minutes} min · {model.sections.reduce((n, s) => n + s.wanted * s.marksEach, 0)} marks</span>
              <span className="ch">📚 {setTag}</span>
            </div>
            <div className="acts">
              {canSeeAll && <button type="button" className="gold" onClick={() => setPreview(v => !v)} disabled={!model.total}>👁 {preview ? 'Hide paper' : 'Question paper'}</button>}
              {canSeeAll && <button type="button" onClick={printPaper} title={opt.figs === 'saved' ? 'Figures print as saved' : `Figures are ${opt.figs === 'redraw' ? 'redrawn' : 'cleaned'} for print`}>🖨 Print paper{figPending ? ` (✨ ${figPending})` : ''}</button>}
              {canSeeAll && <button type="button" className="gold" onClick={printKey}>🔑 Answer key</button>}
              {!canSeeAll && keyScope.sections.length > 0 && <button type="button" className="gold" onClick={myKey} disabled={!model.total}>🔑 Answer key</button>}
              {canSeeAll && <button type="button" onClick={wordFile}>📄 Paper .doc</button>}
              {!isPractice && <button type="button" onClick={printOmr}>🟢 OMR sheet</button>}
              {(isAdmin || paperCleared) && <button type="button" onClick={() => setEditor(true)} disabled={!model.total}>✏️ Advanced editor</button>}
            </div>
            {myBookSections.length > 0 && <div className="acts" style={{ marginTop: 8 }}>
              <button type="button" onClick={myBook} title="Print the questions you set, with your answer key">📖 Print my questions (book)</button>
            </div>}
          </div>
          <div className="r" role="img" aria-label={`${model.total} of ${model.wanted} questions in`}>
            {(() => { const pctR = model.wanted ? Math.min(100, (model.total / model.wanted) * 100) : 0, R = 52, C = 2 * Math.PI * R; return (
              <div className="ring"><svg width="132" height="132" viewBox="0 0 132 132" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="66" cy="66" r={R} fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="11" />
                <circle cx="66" cy="66" r={R} fill="none" stroke="url(#mfg)" strokeWidth="11" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pctR / 100)} style={{ transition: 'stroke-dashoffset .9s ease' }} />
                <defs><linearGradient id="mfg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#b8923a" /><stop offset="1" stopColor="#f6e3a8" /></linearGradient></defs></svg>
                <div className="c"><b>{model.total}</b><span>of {model.wanted}</span></div></div>) })()}
            <div className="cap">questions in</div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '12px 16px', borderBottom: `1px solid ${PX.line}`, background: PX.tint }}>
          <b style={{ fontSize: 13, color: PX.ink }}>Test</b>
          <TestPicker tests={tests} value={testId} onChange={setTestId} />
        </div>
      <div role="group" aria-label="Question set" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '12px 16px', borderBottom: `1px solid ${PX.line}`, background: '#fff' }}>
        <b style={{ fontSize: 13, color: PX.ink }}>📚 Question set</b>
        {[['', 'Common paper'], ...classNames.map(c => [c, c])].map(([c, l]) => { const on = qset.cls === c
          return <button key={c || 'common'} type="button" aria-pressed={on} onClick={() => { setQset(q => ({ ...q, cls: c })); setAdding(null); setViewing(null) }} style={{ padding: '6px 14px', borderRadius: 99, fontWeight: 800, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', border: `1.5px solid ${on ? '#132a4f' : PX.line}`, background: on ? '#132a4f' : '#fff', color: on ? '#fff' : PX.ink }}>{l} <span style={{ opacity: .7 }}>· {setCount(c, qset.kind)}</span></button> })}
        <span style={{ width: 1, height: 22, background: PX.line, margin: '0 4px' }} />
        {[['test', '📝 Test paper'], ['practice', '🏋 Practice questions']].map(([k, l]) => { const on = qset.kind === k
          return <button key={k} type="button" aria-pressed={on} onClick={() => { setQset(q => ({ ...q, kind: k })); setAdding(null); setViewing(null) }} style={{ padding: '6px 14px', borderRadius: 99, fontWeight: 800, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', border: `1.5px solid ${on ? PX.gold : PX.line}`, background: on ? '#fff7e0' : '#fff', color: PX.ink }}>{l}</button> })}
        {qset.cls && <Btn onClick={copyCommon} disabled={busy}>⧉ Copy common {isPractice ? 'practice' : 'questions'} into {qset.cls}</Btn>}
        <span style={{ flexBasis: '100%', fontSize: 12, color: PX.sub }}>{qset.cls ? `${qset.cls} sits its own questions in a subject once any are added here; until then it sits the common ones.` : 'The common paper is sat by every class that has no own questions in a subject.'}{isPractice ? ' Practice questions never go into the test paper or its OMR key.' : ''}</span>
      </div>
        <div style={{ padding: '0 16px 14px' }}>
        {!canSeeAll && keyScope.sections.length > 0 && <div style={{ marginTop: 8, color: PX.sub, fontSize: 12.5 }}>{setterKeyNote({ ...keyScope, testDate: test?.test_date || '' }, fmtLong)}</div>}
        {loading && <div style={{ marginTop: 8, color: PX.sub, fontSize: 13 }}>Loading questions…</div>}
        {!loading && (
          <div role="status" aria-label="Question detection" style={{ marginTop: 12, padding: '10px 12px', borderRadius: 12, fontSize: 13, lineHeight: 1.5, background: audit.ready ? '#f0fdf4' : '#fffbeb', border: `1px solid ${audit.ready ? '#bbf7d0' : '#fde68a'}`, color: audit.ready ? '#166534' : '#92400e' }}>
            <b>🔎 Detected:</b> {audit.text}
            {audit.kind !== 'empty' && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {audit.sections.map(x => { const ok = x.state === 'full' && !x.noOptions && !x.noAnswer && !x.dups; return <span key={x.subject} style={{ fontSize: 11.5, fontWeight: 700, padding: '2px 9px', borderRadius: 99, background: ok ? '#dcfce7' : x.state === 'empty' ? '#fee2e2' : '#fef3c7', color: ok ? '#166534' : x.state === 'empty' ? '#991b1b' : '#92400e' }}>{ok ? '✓' : x.state === 'empty' ? '✕' : '!'} {x.subject} {x.have}/{x.wanted}{(x.state === 'empty' || x.state === 'short') && (() => { const who = settersOf(papers.find(p => p.subject === x.subject)); return who.length ? ` · missing: ${who.map(titled).join(' / ')}` : ' · no setter allotted' })()}</span> })}
            </div>}
            {audit.issues.length > 0 && <div style={{ marginTop: 6, fontSize: 12.5 }}>{audit.issues.slice(0, 8).map(i => `Q${i.no} (${i.subject}) ${i.problem}`).join(' · ')}{audit.issues.length > 8 ? ` · +${audit.issues.length - 8} more` : ''}</div>}
            {repeats.length > 0 && <div style={{ marginTop: 8 }}><Btn kind="gold" onClick={() => setFixOpen(v => !v)}>🛠 {fixOpen ? 'Hide fixer' : `Fix ${repeats.length} repeat${repeats.length === 1 ? '' : 's'}`}</Btn></div>}
            {fixOpen && repeats.length > 0 && <div role="group" aria-label="Repeat fixer" style={{ marginTop: 8, padding: '8px 10px', borderRadius: 10, background: '#fff', border: '1px solid #fde68a', color: PX.ink }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 6, fontSize: 12.5 }}>
                <span style={{ flex: 1, minWidth: 220 }}>Same question text, same figure and same four options. If one is a real repeat, delete it or open its section to change it. If they only look alike, keep both.</span>
                <Btn onClick={() => keepRepeat(repeats.map(i => i.repeat))}>✓ Keep all as they are</Btn>
              </div>
              {repeats.map(i => { const r = rowById.get(String(i.repeat.id)), p = papers.find(x => x.subject === i.subject), txt = String(r?.question || '').replace(/\[\[img:[^\]]+\]\]/g, '🖼️').slice(0, 90)
                return <div key={i.repeat.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: '6px 0', borderTop: `1px solid ${PX.line}`, fontSize: 12.5 }}>
                  <span style={{ flex: 1, minWidth: 220 }}><b>Q{i.no}</b> = <b>Q{i.repeat.ofNo}</b> ({i.subject}){txt ? ` · ${txt}${String(r?.question || '').length > 90 ? '…' : ''}` : ''}</span>
                  {r && canEdit(p) && <Btn onClick={() => removeQ(r)} disabled={busy}>🗑 Delete Q{i.no}</Btn>}
                  <Btn onClick={() => { setAdding(null); setViewing(i.subject) }}>✏️ Open {i.subject}</Btn>
                  <Btn onClick={() => keepRepeat([i.repeat])}>Not a repeat</Btn>
                </div> })}
            </div>}
          </div>
        )}
        </div>
      </div>

      <MissionSainikStaffBoard label={MISSION_NAME} unit="test" storageKey="mf_staff_board" tests={tests.map(t => ({ no: String(t.id) }))} currentTest={String(testId)} tid={testName}
        sectionsOf={id => [...new Map((papersByTest[id] || []).map(p => [p.subject, { label: p.subject, q: Number(p.questions) || 0 }])).values()]}
        settersOf={(id, subject) => (papersByTest[id] || []).filter(p => p.subject === subject).flatMap(settersOf)}
        byVersion={false} rows={boardRows} signoffs={boardSignoffs} same={(who, name) => nameMatches(who, name)} displayName={titled} isMobile={isMobile} />

      <div className="msb-tiles" style={{ '--cols': isMobile ? 1 : Math.min(3, Math.max(1, model.sections.length)) }}>
        {model.sections.map(s => {
          const p = papers.find(x => x.subject === s.subject)
          const done = s.wanted && s.items.length >= s.wanted
          const edit = canEdit(p)
          return (
            <div key={s.subject} className={'msb-tile' + (adding === s.subject || viewing === s.subject ? ' on' : '')} style={{ '--c': TILE_COLORS[model.sections.indexOf(s) % TILE_COLORS.length], cursor: 'default' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="mk">{s.letter}</span>
                <div style={{ flex: 1 }}>
                  <b>{s.subject}</b>
                  <div style={{ fontSize: 12, color: PX.sub }}>{s.items.length ? `Q ${s.start}–${s.end}` : 'No questions yet'} · {s.marksEach} mark{s.marksEach === 1 ? '' : 's'} each{p && !settersOf(p).length ? ' · no setter' : ''}</div>
                </div>
                <Pill tone={done ? 'ok' : s.items.length ? 'warn' : 'mute'}>{s.items.length}/{s.wanted}</Pill>
              </div>
              {p && settersOf(p).length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                {settersOf(p).map(n => <span key={n} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px 3px 3px', borderRadius: 99, background: '#f4f6fa', border: `1px solid ${PX.line}`, fontSize: 12, fontWeight: 700, color: PX.ink }}><Avatar name={titled(n)} photoName={photoOf(n)} size={26} />{titled(n)}<small style={{ color: PX.sub, fontWeight: 600 }}>setter</small></span>)}
                {p.verifier && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px 3px 3px', borderRadius: 99, background: '#f0fdf4', border: '1px solid #bbf7d0', fontSize: 12, fontWeight: 700, color: PX.ink }}><Avatar name={titled(p.verifier)} photoName={photoOf(p.verifier)} size={26} />{titled(p.verifier)}<small style={{ color: PX.sub, fontWeight: 600 }}>checker</small></span>}
              </div>}
              <div style={{ height: 6, borderRadius: 3, background: PX.line, margin: '10px 0', overflow: 'hidden' }}><div style={{ width: (s.wanted ? Math.min(100, (s.items.length / s.wanted) * 100) : 0) + '%', height: '100%', background: done ? PX.ok : PX.gold }} /></div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {edit && <Btn kind={adding === s.subject ? 'gold' : 'ghost'} onClick={() => (adding === s.subject ? setAdding(null) : startAdding(s.subject))}>{adding === s.subject ? 'Close' : '＋ Add questions'}</Btn>}
                {canSee(p) ? <Btn onClick={() => { setAdding(null); setViewing(v => (v === s.subject ? null : s.subject)) }} disabled={!s.items.length}>{viewing === s.subject ? 'Hide' : `View (${s.items.length})`}</Btn>
                  : s.items.length > 0 && <span style={{ fontSize: 12, color: PX.sub, alignSelf: 'center' }}>🔒 Only the setter and checker can preview</span>}
                {edit && done && p?.status === 'Pending' && <Btn kind="gold" onClick={() => savePaper(p.id, { status: 'Submitted', questions: s.wanted })}>Send for checking</Btn>}
                {p && p.status !== 'Pending' && <Pill tone={p.status === 'Approved' ? 'ok' : 'info'}>{p.status}</Pill>}
              </div>
              {!edit && <div style={{ fontSize: 12, color: PX.faint, marginTop: 6 }}>Only {p ? (settersOf(p).join(' or ') || 'the setter') : 'the setter'} or an admin can add here.</div>}
            </div>
          )
        })}
      </div>

      {adding && section && (
        <PremiumCard title={`Section ${section.letter} · ${adding}`} subtitle={`Numbering continues from Q${section.start + section.items.length}. ${Math.max(0, section.wanted - section.items.length)} more needed.`}
          right={<Btn onClick={() => setAdding(null)}>Close</Btn>}>
          <UploadTypeChooser id="upload-types" picked={addMode === 'paste' ? 'paste' : addMode === 'cards' ? cards[cards.length - 1]?.type : null} onPick={pickType} />
          {addMode === 'cards' ? <MultiQuestionAdder who={me} where="Navodaya builder" start={start} onStarted={() => setStart(null)} noExplanation key={`${testId}:${adding}`} draftKey={`mf-draft:${testId}:${setTag}:${adding}`} cards={cards} setCards={setCards}
            remaining={Math.max(0, section.wanted - section.items.length)} startNo={section.start + section.items.length}
            title={`Section ${section.letter}: ${adding}`} existing={section.items.map(q => q.question)} isMobile={isMobile} />
          : <>
            <div style={{ fontSize: 12.5, color: PX.sub, marginBottom: 8 }}>Paste the questions, or load a Word (.docx) or text file. Options may be A–D, (1)–(4) or (i)–(iv); an answer key at the end (1-B 2-D …) is matched to the questions. For a reading passage, start with “Passage: …”, then its questions, then “End passage”.
              <pre style={{ background: PX.tint, padding: 8, borderRadius: 8, fontSize: 12, margin: '6px 0', whiteSpace: 'pre-wrap' }}>{'Q1. What is 3/4 + 1/4?\nA) 1/2\nB) 1\nC) 3/4\nD) 2\nAns: B'}</pre>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 8, cursor: 'pointer' }}>
              <input type="file" accept=".docx,.txt,.csv" style={{ display: 'none' }} onChange={e => { loadFile(e.target.files?.[0]); e.target.value = '' }} />
              <span className="px-btn ghost">📄 Load a Word or text file</span>
            </label>
            <textarea className="px-input" aria-label="Paste questions" rows={10} style={{ width: '100%', fontFamily: 'ui-monospace,Consolas,monospace' }} value={pasteText} onChange={e => setPasteText(e.target.value)} onPaste={e => {
              // Word text in the old Bmei font becomes Unicode Meetei Mayek (and Word equations keep their fractions)
              const mt = mathPasteText(e); if (mt == null) return
              e.preventDefault(); const ta = e.target, v = ta.value, at = ta.selectionStart ?? v.length, end = ta.selectionEnd ?? at
              setPasteText(v.slice(0, at) + mt + v.slice(end)); if (hasBmeiFont(e.clipboardData?.getData('text/html'))) flash('Bmei font text changed to Unicode Meetei Mayek, so it shows on every device.')
            }} placeholder="Paste questions here…" />
            <BmeiDetectBar text={pasteText} onConvert={t => { setPasteText(t); flash('Changed to Unicode Meetei Mayek. Check the preview, then save.') }} />
            <TextCheck who={me} where="Navodaya builder" text={pasteText} parsed={parsedPaste} />
            {pasteText.trim() && <div style={{ marginTop: 10 }}><PastePreview questions={parsedPaste.questions} errors={parsedPaste.errors} startNo={section.start + section.items.length} title={`Section ${section.letter}: ${adding}`} /></div>}
          </>}
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
            <Btn kind="gold" onClick={saveCards} disabled={busy || !parsed.questions.length}>{busy ? 'Saving…' : `💾 Save ${parsed.questions.length || ''} question${parsed.questions.length === 1 ? '' : 's'} to ${adding}`}</Btn>
            {parsed.errors.length > 0 && <span style={{ color: PX.bad, fontSize: 13 }}>{parsed.errors[0]}</span>}
          </div>
        </PremiumCard>
      )}

      {viewing && (() => {
        const s = model.sections.find(x => x.subject === viewing)
        const p = papers.find(x => x.subject === viewing)
        const edit = canEdit(p)
        if (!s || !canSee(p)) return null
        const shown = filterQuestions(s.items, qf).map(q => ({ q, i: s.items.indexOf(q) }))
        const ids = new Set(s.items.map(q => q.id))
        const figRows = edit ? rows.filter(r => ids.has(r.id) && (/^data:image\//.test(r.image_data || '') || ['option_a', 'option_b', 'option_c', 'option_d'].some(k => hasPicture(r[k])))) : []
        const bmeiFixes = edit ? rows.filter(r => ids.has(r.id)).map(r => ({ id: r.id, patch: bmeiRowFix(r) })).filter(x => x.patch) : []
        return (
          <PremiumCard title={`Section ${s.letter} · ${s.subject}`} subtitle={`${s.items.length} questions · Q ${s.start}–${s.end}`} right={<Btn onClick={() => setViewing(null)}>Close</Btn>}>
            {bmeiFixes.length > 0 && <div role="alert" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 10, padding: '9px 12px', borderRadius: 12, background: '#fff7e6', border: '1px solid #f1d9a8', fontSize: 13.5 }}>
              <span>⚠️ <b>{bmeiFixes.length} saved question{bmeiFixes.length === 1 ? '' : 's'}</b> still have <b>Bmei font</b> letters (for example “pesej Asigi”), which show as English letters on phones and in the paper.</span>
              <Btn kind="gold" onClick={() => fixBmeiSaved(bmeiFixes)} disabled={busy}>ꯃ Convert {bmeiFixes.length} to Meetei Mayek</Btn>
            </div>}
            {figRows.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 10, padding: '9px 12px', borderRadius: 12, background: '#f3f8ff', border: '1px solid #c9dcf7', fontSize: 13.5 }}>
              <span>🖼️ <b>{figRows.length} figure question{figRows.length === 1 ? '' : 's'}</b> here. Photos and scans print grey and rough. <b>Clean up</b> whitens the paper; <b>Redraw</b> also straightens each figure and draws it again with sharp lines (✏️ on a question redraws just that one).</span>
              <Btn onClick={() => cleanFigures(figRows)} disabled={busy}>✨ Clean up figures</Btn>
              <Btn kind="gold" onClick={() => cleanFigures(figRows, true)} disabled={busy}>✏️ Redraw all figures</Btn>
            </div>}
            {s.items.length > 2 && <QuestionFilterBar list={s.items} value={qf} onChange={setQf} shown={shown.length} />}
            <div style={{ display: 'grid', gap: 8 }}>
              {shown.map(({ q, i }) => (
                <div key={q.id} style={{ border: `1px solid ${PX.line}`, borderRadius: 12, padding: 10, display: 'flex', gap: 10 }}>
                  <b style={{ minWidth: 28 }}>{s.start + i}.</b>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {q.passage && (i === 0 || s.items[i - 1].passage !== q.passage) && <div style={{ fontSize: 12.5, color: PX.sub, borderLeft: `3px solid ${PX.line}`, paddingLeft: 8, marginBottom: 4 }} dangerouslySetInnerHTML={{ __html: mathToHtml(q.passage) }} />}
                    <div dangerouslySetInnerHTML={{ __html: mathToHtml(q.question) }} />
                    {q.image_data && /^data:image\//.test(q.image_data) && <img src={q.image_data} alt="Figure" style={{ maxWidth: 220, maxHeight: 140, display: 'block', margin: '4px 0' }} />}
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, 1fr)', gap: 4, fontSize: 13, marginTop: 4 }}>
                      {q.opts.map(o => <span key={o.k} style={{ padding: '2px 6px', borderRadius: 6, background: o.k === q.answer ? PX.okBg : 'transparent', fontWeight: o.k === q.answer ? 700 : 400 }} dangerouslySetInnerHTML={{ __html: `(${o.k}) ${mathToHtml(o.text)}` }} />)}
                    </div>
                    <div style={{ fontSize: 11.5, color: PX.faint, marginTop: 3 }}>{[q.topic, q.difficulty, q.uploaded_by && 'by ' + q.uploaded_by].filter(Boolean).join(' · ')}</div>
                  </div>
                  {edit && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <button type="button" className="px-btn ghost" aria-label="Move up" onClick={() => move(q, -1)} disabled={i === 0}>↑</button>
                      <button type="button" className="px-btn ghost" aria-label="Move down" onClick={() => move(q, 1)} disabled={i === s.items.length - 1}>↓</button>
                      <button type="button" className="px-btn ghost" aria-label="Delete question" onClick={() => removeQ(q)} style={{ color: PX.bad }}>✕</button>
                      {figRows.some(r => r.id === q.id) && <button type="button" className="px-btn ghost" aria-label="Redraw this figure" title="Redraw this question's figures with clean, sharp lines" onClick={() => cleanFigures(figRows.filter(r => r.id === q.id), true)} disabled={busy}>✏️</button>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </PremiumCard>
        )
      })()}

      {editor && <PaperPreview html={paperHtml(printModel, head)} title={editKey} isAdmin={isAdmin || paperCleared} onClose={() => { setEditor(false); loadEdit().then(x => { setEditKey(x.key); setPaperEdit(x.rec) }) }} />}

      {preview && canSeeAll && (
        <PremiumCard title="Full paper" subtitle="This is what prints. Change the layout here.">
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10, fontSize: 13 }}>
            <label>Set <select className="px-input" style={{ width: 'auto' }} value={opt.set} onChange={e => setOpt({ ...opt, set: e.target.value })}>
              <option value="A">A (as typed)</option><option value="B">B (shuffled)</option><option value="C">C (shuffled)</option></select></label>
            <label>Columns <select className="px-input" style={{ width: 'auto' }} value={opt.columns} onChange={e => setOpt({ ...opt, columns: Number(e.target.value) })}>
              <option value={1}>1</option><option value={2}>2</option></select></label>
            <label>Text size <select className="px-input" style={{ width: 'auto' }} value={opt.size} onChange={e => setOpt({ ...opt, size: Number(e.target.value) })}>
              {[11, 12, 13, 14, 15, 16].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
            <label>Options <select className="px-input" style={{ width: 'auto' }} value={opt.options} onChange={e => setOpt({ ...opt, options: e.target.value })}>
              <option value="auto">Automatic (2 rows where they fit)</option><option value="two">Always 2 rows (2 × 2)</option><option value="four">All 4 in one row</option><option value="one">One per line</option></select></label>
            <label title="Only the printed paper changes; the saved questions keep their pictures">Figures <select className="px-input" style={{ width: 'auto' }} value={opt.figs} onChange={e => setOpt({ ...opt, figs: e.target.value })}>
              <option value="clean">✨ Clean up when printing</option><option value="redraw">✏️ Redraw when printing</option><option value="saved">As saved</option></select></label>
            {figPending > 0 && <span style={{ color: PX.sub }}>Preparing {figPending} figure{figPending === 1 ? '' : 's'}…</span>}
          </div>
          <details style={{ marginBottom: 10 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>Instructions on the paper</summary>
            <textarea className="px-input" rows={5} value={opt.instructions} onChange={e => setOpt({ ...opt, instructions: e.target.value })} style={{ width: '100%', marginTop: 6 }} />
          </details>
          <iframe title="Combined paper preview" srcDoc={shownHtml()} style={{ width: '100%', height: isMobile ? 520 : 760, border: `1px solid ${PX.line}`, borderRadius: 12, background: '#fff' }} />
        </PremiumCard>
      )}
    </div>
  )
}
