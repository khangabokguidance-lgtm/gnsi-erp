// MissionSainikBuilder.jsx — Pre Mock Test Builder (PMT, 150 Q) and Mega Mock Test Builder (MT, 125 Q) for Mission Sainik.
// Teachers upload their questions per section; the paper and answer key assemble automatically (no build step).
// Only the section's own setter (or an admin) can upload / delete. Everyone else can only view and print.
// Questions live in `mission_sainik_questions` (migration 20261206_mission_sainik_questions.sql).
import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { supabase } from './supabase'
import { isAdminRole } from './roles'
import { PremiumCard, PX } from './premiumUI'
import MissionSainikQuickAdd from './MissionSainikQuickAdd'
import MissionSainikFileViewer from './MissionSainikFileViewer'
import UploadTypeChooser, { UploadStartDialog } from './UploadTypeChooser'
import { FailureCard, UploadHelpGuide, TextCheck } from './UploadHelp'
import { isFailure } from './lib/uploadHelp.js'
import MultiQuestionAdder, { blankCard, cardsToText, isEmptyCard, cardsProblems, PastePreview, MATH_TOOLS } from './MultiQuestionAdder'
import EquationEditor from './EquationEditor'
import { figFromFile, FIGURE_PIC, OPTION_PIC } from './lib/figImage'
import ScanFigure from './ScanFigure'
import QuestionEditor from './QuestionEditor'
import { mathToHtml, mathPlain, setMathStacked, MATH_CSS, withPicture, withPictureRaw, withoutPictureRaw, pictureOf } from './lib/mathText'
import { CountPill, Pill, MiniBar, Avatar } from './MissionSainikUI'
import { Icon } from './MissionSainikIcons'
import { MSB_CSS } from './lib/msbCss'
import { routePreMock, matchChapter, offPlan, planState } from './lib/missionSainikPlanRule'
import { settersOfRow } from './lib/missionSainikAllot'
import { findNear } from './lib/missionSainikSimilar'
import { splitStatementLines } from './lib/statementQuestions'
import { parseQuestions, fetchAll, dupKey } from './lib/missionSainikQuestions'
import { detectQuestions } from './lib/detectQuestions'
import { extractDocx, docxText, attachFigures, figureSummary, IMG_MARK } from './lib/docxQuestions'
import { kindOf, KIND_HELP, MAX_UPLOAD_BYTES, readErrorText, detectTarget, isKeyOnly, assembleText, giveFigures, shiftMarkers, pdfLines, shapesFromOps, dropRunningHeads, tidyPdfOptions, smartReport } from './lib/smartUpload'
import { applyAnswerKey } from './lib/questionPaste'
import { setterKeyScope, setterKeyNote } from './lib/setterKey'
import { mathPasteText, hasBmeiFont } from './lib/wordMath'
import BmeiDetectBar from './BmeiDetectBar'
import pdfWorkerSrc from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { usedQuestions, pickSummary, contributors, flavours, flavourItems, flavourStatus, mergeTeacherSets } from './lib/missionSainikPick'
import { omrSheetsHtml } from './lib/omrSheet'
import MissionSainikOmrStudents from './MissionSainikOmrStudents'
import MissionSainikDupCheck from './MissionSainikDupCheck'
import { makeVersion, paperHealth, csvToQuestionText, CSV_TEMPLATE, wordWrap, mergePaperConfig, orderedSections, FONT_STACKS } from './lib/missionSainikPaper'
import PaperPreview from './PaperPreview'
import { withPrintAllowed } from './lib/printGuard'
import { bookCss as bookCssOf, previewCss as previewCssOf } from './lib/missionSainikPaperCss'
import { paginateHtml } from './lib/missionSainikPages'
import QuestionFilterBar from './QuestionFilterBar'
import { EMPTY_FILTER, filterQuestions } from './lib/questionFilter'
import MissionSainikStaffBoard from './MissionSainikStaffBoard'
import MissionSainikSmartPick from './MissionSainikSmartPick'
import { getPyqIndex, PYQ_SUBJECT } from './lib/pyqIndex'
import { insertBatches } from './lib/insertBatches'
import { rankByPyq } from './lib/pyqMatch'
import { bankRows, BANK_TABLE } from './lib/instBank'
import { hasClearance, CLEARANCE_KEY } from './lib/missionSainikClearance'
import { TESTS, MOCK_TESTS, SUBJECTS, PANEL, PRACTICE_PANEL, MOCK_SECTIONS, fullName, nameMatches, matchesOne, staffMatching, hasMsAdminRole, isOwnUpload } from './missionSainikData'

const TABLE = 'mission_sainik_questions'
const line = PX.line || '#eef1f6'
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const fmtShort = iso => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

// Which panel subjects may upload each Mega Mock section.
const MEGA_PANEL = { Mathematics: ['maths'], Intelligence: ['reasoning'], 'Grammar + Vocabulary': ['grammar', 'vocab'], 'Science + GK': ['science', 'gk'] }

// The first word of a name that is not a title ("Sir Kabiraj Singh" -> "Kabiraj"), so that every teacher's "Sir" does not match every other teacher's.
const realFirst = n => String(n || '').split(/\s+/).find(w => w && !/^(sir|miss|mr|mrs|ms|dr)\.?$/i.test(w)) || ''
const SUBJ_HUE = { maths: '#1d4f91', reasoning: '#6d28d9', science: '#0f7a4c', gk: '#c2410c', grammar: '#be185d', vocab: '#0e7490' }
const SUBJ = Object.fromEntries(SUBJECTS.map(x => [x.key, x]))
const DAILY_SECTIONS = [['maths', 20, 3], ['reasoning', 10, 2], ['grammar', 10, 2], ['gk', 10, 2]]
  .map(([k, q, marks]) => ({ label: SUBJ[k].label, short: SUBJ[k].short, q, marks, key: k }))
const CFG = {
  daily: {
    name: 'Daily Class Test', prefix: 'T', tests: TESTS.map(t => ({ no: t.no, date: t.date })), noun: 'Test',
    sections: DAILY_SECTIONS, duration: 'as notified', panel: 'practice',
  },
  practice: {
    name: 'Practice Maker', paper: 'Practice Set', prefix: 'PB', noun: 'Test', perTest: true, restart: true, noMarks: true, panel: 'practice',
    tests: TESTS.map(t => ({ no: t.no, date: null, plan: t.date })),   // one practice set for EVERY Pre Mock test, on that test's planned chapter (no embargo: `plan` is only shown)
    sections: SUBJECTS.map(x => ({ label: x.label, short: x.short, q: 25, marks: 0, key: x.key })),   // every subject on every test, as Panel → Practice panel counts it (q comes from the panel's "Per test")
    duration: '',
  },
  pre: {
    name: 'Pre Mock', prefix: 'PMT', tests: TESTS, perQ: 2,
    sections: SUBJECTS.map(s => ({ label: s.label, short: s.short, q: 25, marks: 2, key: s.key })),
    duration: 'as notified',
  },
  mega: {
    name: 'Mega Mock', prefix: 'MT', tests: MOCK_TESTS,
    sections: MOCK_SECTIONS.map(s => ({ label: s.label, short: s.label, q: s.q, marks: s.marks / s.q })),
    duration: '150 minutes',
  },
}

export default function MissionSainikBuilder({ syllabus = null, practiceQ = null, staffNames = [], onSetting = null, series, tasks, saveTask, currentUser, setMsg: toast, isMobile, institute, embargo = false, audit = () => {}, today = '', panel = null, onRemoveSetter = null, startTest, startSection, locks = {}, onLock }) {
  // Practice bank: the admin sets how many questions each teacher sets per practice set, per subject (Panel → Practice panel).
  const cfg0 = CFG[series]
  // Every message goes to the app's toast; a failure also stays on screen with why it happened and what to do.
  const [failure, setFailure] = useState('')
  const setMsg = useCallback(m => { toast?.(m); if (isFailure(m)) setFailure(m); else if (/^✅/.test(String(m))) setFailure('') }, [toast])
  const cfg = useMemo(() => (series === 'practice' && practiceQ ? { ...cfg0, sections: cfg0.sections.map(x => ({ ...x, q: Number(practiceQ[x.key]) || x.q })) } : cfg0), [series, practiceQ]) // eslint-disable-line react-hooks/exhaustive-deps
  // Printed name of the paper: practice sets are "Practice Set PB-NN", never "… Test", so they can't be mistaken for a Pre Mock test.
  const paperName = cfg.paper || `${cfg.name} Test`
  const runHead = `${paperName.toUpperCase()}${cfg.paper ? '' : ' (MODEL SET)'}  ●●  MISSION SAINIK 2027`
  const isPractice = series === 'practice'
    // practice bank: every teacher sets their OWN set of questions for the same practice test; students get the different versions
  // Formulae in the Paste box: symbols and the formula editor insert at the cursor.
  const pasteBox = useRef(null)
  const [pasteEq, setPasteEq] = useState(null)
  const pasteInsert = (ins, caret = ins.length) => {
    const el = pasteBox.current, v = el?.value || '', st = el?.selectionStart ?? v.length, en = el?.selectionEnd ?? st
    setText(v.slice(0, st) + ins + v.slice(en))
    setTimeout(() => { try { el.focus(); el.setSelectionRange(st + caret, st + caret) } catch { /* replaced */ } }, 20)
  }
  // Several sets on the same syllabus: every teacher writes their OWN full set; students get Version A, B, C. Always on for the practice bank; an admin switch for the Pre Mock series.
  const byVersion = isPractice || (series === 'pre' && locks?.pre_versions === 'on')
  const isAdmin = isAdminRole(currentUser?.role) || !!currentUser?.msDelegate
  // Computer staff and admins upload questions FOR a setter: the questions are saved under that setter's name, as if the setter had added them.
  const isComputer = hasMsAdminRole(currentUser?.role) || isAdmin
  const [asSetter, setAsSetter] = useState('')
  const isMe = n => matchesOne(currentUser?.matchName || currentUser?.name, n, staffNames)   // a panel name counts only when it points at exactly one staff member
  // Only admins and the staff the admin named (Admin → Paper access) may preview, print or export papers, keys, OMR sheets and the bank.
  const cleared = hasClearance({ isAdmin, value: locks?.[CLEARANCE_KEY], isMe })
  const noClearance = () => { setMsg?.('🔒 Printing and exporting papers is only for admins and staff the admin has cleared (Admin → Paper access).'); return false }
  const [qs, setQs] = useState([])
  const qsRef = useRef([]); qsRef.current = qs   // what is loaded now, so a failed reload keeps it
  const [loadErr, setLoadErr] = useState('')   // why the question list could not be loaded (shown instead of a blank "no questions")
  const [setup, setSetup] = useState(false)
  const [smart, setSmart] = useState(null)   // the Smart filter window (Practice Maker): { items, max, hasPyq, resolve }
  const [testNo, setTestNo] = useState(() => startTest || (cfg.tests.find(t => (t.date || t.plan) && today && (t.date || t.plan) >= today)?.no ?? (today && cfg.tests.some(t => t.date || t.plan) ? cfg.tests[cfg.tests.length - 1].no : 1)))   // opens on the present test: the next one not yet held
  const [showAll, setShowAll] = useState(false)
  const [showNotes, setShowNotes] = useState(false)   // review notes stay folded unless there are open notes
  const [lim, setLim] = useState({ k: '', n: 10 })   // questions listed before "Show more"   // false: only the present test is listed; true: every test
  const [sectionSel, setSection] = useState(startSection || cfg.sections[0].label)
  const [text, setText] = useState('')
  const [docxImgs, setDocxImgs] = useState([])   // pictures read from an uploaded Word file, by marker number (⟦IMG1⟧ = first); not saved with the draft text
  // The pasted text is kept on this device per test and section, so a reload (pull-down on a phone, a dropped connection) loses nothing
  const textKey = `msb-text:${series}:${testNo}:${sectionSel}`
  useEffect(() => { try { setText(localStorage.getItem(textKey) || '') } catch { setText('') } }, [textKey])
  useEffect(() => {
    const t = setTimeout(() => { try { text ? localStorage.setItem(textKey, text) : localStorage.removeItem(textKey) } catch { /* storage unavailable */ } }, 500)
    return () => clearTimeout(t)
  }, [text, textKey])
  useEffect(() => {   // warn before leaving with pasted questions that are not uploaded yet
    if (!text.trim()) return undefined
    const warn = e => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn)
  }, [text])
  const [addMode, setAddMode] = useState(isMobile ? 'one' : 'cards')   // one (a question at a time, saved as you go) | cards | paste
  const [asked, setAsked] = useState(false)   // the "Add questions" window that opens on entering the builder
  const [start, setStart] = useState(null)   // the type just picked in "What do you want to upload?"
  const pickType = type => { setAddMode(type === 'paste' ? 'paste' : 'cards'); setStart(type === 'paste' ? null : { type }) }
  const [editorInView, setEditorInView] = useState(false)   // the floating "Add questions" button is hidden while the editor itself is on screen
  const [cards, setCards] = useState(() => [blankCard()])
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState('')
  const [signoffs, setSignoffs] = useState([])
  const [bin, setBin] = useState(null)   // deleted questions: loaded only when the recycle bin is opened (null = not loaded yet)
  const [binCount, setBinCount] = useState(0)
  const [showBin, setShowBin] = useState(false)
  const [editQ, setEditQ] = useState(null)   // question being edited (draft copy)
  const [scanEdit, setScanEdit] = useState(false)
  const [studio, setStudio] = useState(null)   // id of the question open in the full-screen editor
  const [ver, setVer] = useState({ sets: 1, shuffleQ: false, shuffleOpts: false, layout: 'book' })   // paper versions (Set A, B, C…)
  const [viewFiles, setViewFiles] = useState(null)   // the files just loaded, shown in the file viewer
  const [preview, setPreview] = useState(null)   // { html, title }
  const LS_PC = 'ms_paper_cfg_' + series
  const [pc, setPc] = useState(() => { try { return mergePaperConfig(cfg.sections, JSON.parse(localStorage.getItem(LS_PC) || 'null')) } catch { return mergePaperConfig(cfg.sections, null) } })
  const [showSettings, setShowSettings] = useState(false)
  const [showTools, setShowTools] = useState(false)   // Paper tools: collapsed on phones
  useEffect(() => {
    supabase.from('mission_sainik_paper_cfg').select('config').eq('series', series).maybeSingle?.().then?.(({ data }) => { if (data?.config) setPc(mergePaperConfig(cfg.sections, data.config)) }, () => {})
  }, [series]) // eslint-disable-line react-hooks/exhaustive-deps
  const savePc = async () => {
    try { localStorage.setItem(LS_PC, JSON.stringify(pc)) } catch { /* storage blocked */ }
    const { error } = await supabase.from('mission_sainik_paper_cfg').upsert({ series, config: pc, updated_by: currentUser?.name || '', updated_at: new Date().toISOString() }, { onConflict: 'series' })
    audit('paper_settings', series, { columns: pc.columns, font: pc.font })
    setMsg(error ? '✅ Saved on this device. Run migration 20261212 to share these settings with everyone.' : '✅ Paper settings saved for everyone')
  }
  const patchSection = (label, patch) => setPc({ ...pc, sections: pc.sections.map(x => (x.label === label ? { ...x, ...patch } : x)) })
  const moveSection = (label, d) => { const a = [...pc.sections], i = a.findIndex(x => x.label === label), j = i + d; if (j < 0 || j >= a.length) return;[a[i], a[j]] = [a[j], a[i]]; setPc({ ...pc, sections: a }) }
  const [picked, setPicked] = useState([])       // ids ticked for bulk actions
  const [moveTo, setMoveTo] = useState({ test: '', section: '' })
  const [reviews, setReviews] = useState([])
  const [newNote, setNewNote] = useState('')
  const [qf, setQf] = useState(EMPTY_FILTER)   // search + advanced filter of the question list
  const qKey = JSON.stringify(qf)
  const [soft, setSoft] = useState(true)   // false until the launch migration (deleted_at column) has been run

  const load = useCallback(async () => {
    let { data, error } = await fetchAll(() => supabase.from(TABLE).select('*').eq('series', series).is('deleted_at', null).order('id'))
    if (error && /deleted_at/.test(error.message || '')) {            // launch migration not run yet → fall back to hard-delete mode
      setSoft(false)
      ;({ data, error } = await fetchAll(() => supabase.from(TABLE).select('*').eq('series', series).order('id')))
    }
    // Rows carry their pictures (figure questions), so a big page can time out or be refused: retry in small pages before giving up.
    if (error && !/deleted_at/.test(error.message || '')) {
      ;({ data, error } = await fetchAll(() => supabase.from(TABLE).select('*').eq('series', series).is('deleted_at', null).order('id'), 100, 2))
    }
    if (error) { setLoadErr(String(error.message || error)); setQs(prev => prev); if (!qsRef.current.length) setSetup(true) } else { setLoadErr(''); setSetup(false); setQs(data || []) }
    const rv = await supabase.from('mission_sainik_reviews').select('*').eq('series', series).order('id')
    setReviews(rv.error ? [] : rv.data || [])
    const so = await supabase.from('mission_sainik_signoffs').select('*').eq('series', series)
    setSignoffs(so.error ? [] : so.data || [])
    const bc = await supabase.from(TABLE).select('id', { count: 'exact', head: true }).eq('series', series).not('deleted_at', 'is', null)   // just the number; the rows load when the bin is opened
    setBinCount(bc.error ? 0 : bc.count || 0)
  }, [series])
  useEffect(() => { load() }, [load]) // eslint-disable-line react-hooks/set-state-in-effect
  useEffect(() => {
    if (!showBin) return undefined
    let live = true
    ;(async () => {
      const b = await fetchAll(() => supabase.from(TABLE).select('*').eq('series', series).not('deleted_at', 'is', null).order('deleted_at', { ascending: false }))
      if (live) setBin(b.error ? [] : b.data || [])
    })()
    return () => { live = false }
  }, [showBin, binCount, series])

  const bySec = useMemo(() => {
    const m = {}; qs.forEach(q => { (m[q.test_no + '|' + q.section] = m[q.test_no + '|' + q.section] || []).push(q) }); return m
  }, [qs])
  const get = (t, s) => bySec[t + '|' + s] || []
  // The syllabus plan (Mission Sainik → Syllabus): the chapter(s) planned for this test and section. Pre Mock and Daily tests follow it.
  const chaptersOf = (t, label) => ((series === 'pre' || series === 'daily' || series === 'practice') && syllabus ? String(syllabus[t + '|' + label] || '').split(';').map(x => x.trim()).filter(Boolean) : [])
  // Pre Mock follows the Syllabus Plan for each test only, and holds exactly the section's 25 questions; extras go to the Practice bank.
  const chapterRule = series === 'pre' || series === 'practice'   // questions must be on the chapter the Syllabus Plan gives that test
  const strictPlan = series === 'pre'                                // Pre Mock only: the paper holds exactly 25 per section; extras go to that test's practice set
  const [chapterPick, setChapterPick] = useState('')
  const avail = (t, s) => !s.sets || t <= s.sets                       // practice: not every subject has a 3rd set
  const live = t => cfg.sections.filter(s => avail(t, s))
  const section = (live(testNo).find(s => s.label === sectionSel) || live(testNo)[0]).label   // falls back when a set lacks this subject
  // The answer key is compulsory everywhere; only the Practice Maker may skip it, for subjects the admin chose (Panel → Practice panel → Answer key).
  const needAnswer = !isPractice || locks?.['practice_noans:' + (cfg.sections.find(s => s.label === section)?.key || '')] !== 'on'
  const testReady = t => live(t).every(s => (byVersion ? flavourStatus(setRows(t, s.label), s.q) === 'ok' : get(t, s.label).length >= s.q))
  const testCount = t => live(t).reduce((a, s) => a + Math.min(get(t, s.label).length, s.q), 0)
  const totalQ = t => live(t).reduce((a, s) => a + s.q, 0)

  const mineAt = (t, s) => !isAdmin && settersOf(t, s.label).some(isMe)
  // Who may upload to a section: its setter (Pre Mock: the allotted setter; Mega Mock: the panel of its subjects) or an admin.
  // Panel → Practice panel decides who sets and who verifies. Once the panel has members it is followed exactly (a subject with nobody on it has nobody here);
  // the built-in practice panel is used only until the first member is added.
  const practicePanelOf = s => { const key = cfg.sections.find(x => x.label === s)?.key; if (panel?.practice) return panel.practice[key] || []; const p = PRACTICE_PANEL[key]; return p ? [p.verifier, ...p.assistants] : [] }   // setters + verifier
  const settersOf = (t, s) => cfg.panel === 'practice'
    ? (() => { const key = cfg.sections.find(x => x.label === s)?.key; if (panel?.practiceSetters) return panel.practiceSetters[key] || []; return PRACTICE_PANEL[key]?.assistants || [] })()   // only the practice SETTERS upload; the verifier does not
    : series === 'pre'
    ? (tasks || []).filter(r => r.kind === 'test' && r.test_no === t && r.subject === s).flatMap(r => [r.setter, ...String(r.co_setters || '').split(';').map(x => x.trim())].filter(Boolean))
    : (MEGA_PANEL[s] || []).flatMap(k => (panel?.setters?.[k] ?? PANEL[k]) || [])
  const isLocked = t => locks?.[`lock:${series}:${t}`] === 'on'
  const setterPick = settersOf(testNo, section).filter((n, i, a) => a.indexOf(n) === i)
  const forSetter = isComputer ? (setterPick.includes(asSetter) ? asSetter : setterPick.find(isMe) || setterPick[0] || '') : ''   // an admin who is a setter here starts on their own name
  const upName = forSetter ? (staffMatching(forSetter, staffNames)[0] || forSetter) : (currentUser?.name || '')
  const canEdit = (t, s) => isAdmin || (!isLocked(t) && settersOf(t, s).some(isMe))
  // Pre Mock, Mock (Mega) and Practice: ONLY the section's own setter can add questions. Admins and Computer staff can also upload FOR a setter (saved under the setter's name).
  const setterOnly = series === 'pre' || series === 'mega' || series === 'practice'
  // Where each teacher writes their OWN set (Practice, and Pre Mock with several sets) only the author — or an admin — may change or delete a question.
  const canModify = q => isAdmin || (canEdit(q.test_no, q.section) && (!byVersion || q.uploaded_by === (currentUser?.name || '')))
  const canUpload = (t, s) => isComputer ? !isLocked(t) && settersOf(t, s).length > 0 : (setterOnly ? !isLocked(t) && settersOf(t, s).some(isMe) : canEdit(t, s))
  // Embargo (admin setting): until the test date only the section's setter and admins can read questions / answers or print.
  const dateOf = t => cfg.tests.find(x => x.no === t)?.date
  const planDate = t => cfg.tests.find(x => x.no === t)?.plan   // Practice: the date of the Pre Mock test it prepares for (shown only)
  const embargoed = (t, s) => !!embargo && !!dateOf(t) && !!today && today < dateOf(t) && !canEdit(t, s)
  const signoff = (t, s) => signoffs.find(x => x.test_no === t && x.section === s)
  // Verifier: a different person from the uploader (admins may always verify). Practice Maker: admins only (see canVerify).
  // Practice: only the practice setters' own sets decide whether a test is complete. A Pre Mock setter's overflow questions sit in the same
  // practice test, but must not make it look unfinished (they are not a set of their own). Without any setter's questions, show what exists.
  const setRows = (t, s) => { const all = get(t, s); if (series !== 'practice') return all; const own = all.filter(q => settersOf(t, s).some(n => matchesOne(q.uploaded_by, n, staffNames))); return own.length ? own : all }
  const verifiersOf = (t, s) => cfg.panel === 'practice' ? practicePanelOf(s) : series === 'mega' ? settersOf(t, s)
    : (tasks || []).filter(r => r.kind === 'test' && r.test_no === t && r.subject === s).map(r => r.verifier).filter(Boolean)
  const notesOf = (t, s) => reviews.filter(r => r.test_no === t && r.section === s)
  const openNotes = (t, s) => notesOf(t, s).filter(r => r.status === 'open').length
  const addNote = async () => {
    const note = newNote.trim(); if (!note) return setMsg('❌ Write the note first.')
    const { error } = await supabase.from('mission_sainik_reviews').insert({ series, test_no: testNo, section, note, author: currentUser?.name || '', status: 'open' })
    if (error) return setMsg('❌ ' + error.message + ' (run migration 20261213)')
    audit('review_note', `${series}:${testNo}:${section}`, null); setNewNote(''); setMsg('✅ Note added — the setter will see it'); load()
  }
  const setNoteStatus = async (r, status) => {
    const { error } = await supabase.from('mission_sainik_reviews').update({ status, resolved_by: status === 'resolved' ? currentUser?.name || '' : null, resolved_at: status === 'resolved' ? new Date().toISOString() : null }).eq('id', r.id)
    if (error) return setMsg('❌ ' + error.message)
    audit('review_' + status, `${series}:${r.test_no}:${r.section}`, { id: r.id }); load()
  }
  const delNote = async r => { if (!window.confirm('Delete this note?')) return; const { error } = await supabase.from('mission_sainik_reviews').delete().eq('id', r.id); if (error) return setMsg('❌ ' + error.message); load() }
  // Who may SEE a section's questions: its setter(s), its verifier, the computer/paper desk (cleared staff) and the admin.
  // Everyone else sees only how many questions are uploaded — no preview of another teacher's section.
  const canPreview = (t, s) => isAdmin || isComputer || cleared || canEdit(t, s) || verifiersOf(t, s).some(isMe)
  const canVerify = (t, s) => {
    const list = get(t, s); if (!list.length) return false
    if (isAdmin) return true
    if (isPractice) return false                              // Practice Maker: only an admin verifies (the panel's verifiers no longer sign off)
    if (openNotes(t, s) > 0) return false                     // unresolved review notes block verification
    const byMe = q => nameMatches(q.uploaded_by, realFirst(currentUser?.matchName || currentUser?.name)) || q.uploaded_by === currentUser?.name
    // Pre Mock and Practice: nobody who wrote any of the section may verify it. Elsewhere it is enough that the section is not ALL their own.
    const mine = chapterRule ? list.some(byMe) : list.every(byMe)
    return verifiersOf(t, s).some(isMe) && !mine
  }
  const clearSignoff = async (t, s) => { if (signoff(t, s)) { const { error } = await supabase.from('mission_sainik_signoffs').delete().eq('series', series).eq('test_no', t).eq('section', s); if (error) return setMsg('❌ The verification could not be reset: ' + error.message); setSignoffs(a => a.filter(x => !(x.test_no === t && x.section === s))) } }
  const verify = async (t, s) => {
    if (!canVerify(t, s)) return setMsg(isPractice ? '❌ Only an admin can verify Practice Maker sets.' : '❌ A different panel member (not the uploader) must verify.')
    if (chapterRule) {
      const pl = chaptersOf(t, s)
      if (planState(pl) === 'multi') return setMsg(`❌ ${tid(t)} · ${s} lists ${pl.length} chapters in the Syllabus Plan; keep just one before verifying.`)
      const off = offPlan(get(t, s), pl)
      if (off.length) return setMsg(`❌ ${off.length} question${off.length === 1 ? ' is' : 's are'} not on the planned chapter “${pl[0]}”. Fix or delete ${off.length === 1 ? 'it' : 'them'} before verifying.`)
    }
    const n = get(t, s).length
    const { error } = await supabase.from('mission_sainik_signoffs').upsert({ series, test_no: t, section: s, verified_by: currentUser?.name || '', verified_at: new Date().toISOString() }, { onConflict: 'series,test_no,section' })
    if (error) return setMsg('❌ ' + error.message)
    audit('verify_section', `${series}:${t}:${s}`, { questions: n }); setMsg('✅ Section verified'); load()
  }

  const tid = n => (cfg.noun === 'Set' ? `Set ${n}` : `${cfg.prefix}-${String(n).padStart(2, '0')}`)
  const parsedBase = useMemo(() => parseQuestions(addMode === 'cards' ? cardsToText(cards) : text, { needAnswer }), [text, cards, addMode, needAnswer])
  // Question cards can carry a picture (figure / passage questions); parsed questions line up with the filled cards in order.
  const figs = useMemo(() => (addMode !== 'cards' && /⟦IMG\d+⟧/.test(text) ? attachFigures(parsedBase.questions, docxImgs) : null), [addMode, text, parsedBase, docxImgs])
  const parsed = useMemo(() => {
    if (addMode !== 'cards') return figs ? { ...parsedBase, questions: figs.questions } : parsedBase
    const filled = cards.filter(c => !isEmptyCard(c))
    const problems = cardsProblems(cards, { needAnswer })
    return { ...parsedBase, errors: problems ? [`${problems} question card${problems === 1 ? ' is' : 's are'} incomplete — each needs the question and four options${needAnswer ? ' and the correct answer (tap its letter)' : ''}. See the red notes on the cards.`] : parsedBase.errors, questions: parsedBase.questions.map((q, i) => (filled[i]?.image && filled[i].type !== 'normal' ? { ...q, image_data: filled[i].image } : q)) }
  }, [parsedBase, cards, addMode, figs, needAnswer])
  // Saves questions that are already parsed (from the paste box, the cards, or one question at a time): duplicates, count warning, insert, sign-off reset, auto-submit.
  const uploadDeniedMsg = (t, sc) => {
    if (setterOnly) {
      const who = [...new Set(settersOf(t, sc).map(fullName))]
      return isLocked(t) && who.length ? '❌ This paper is locked by an admin.' : who.length ? `❌ Only the section setter can upload here: ${who.join(' / ')}.${isAdmin ? ' As an admin you can verify, edit or delete.' : ''}` : '❌ No setter is allotted to this section yet. An admin must allot one first (Panel).'
    }
    return '❌ Only the section setter or an admin can upload here.'
  }
  // Pre Mock <-> Practice of the SAME test and section: a practice set that repeats the paper would give the paper away.
  const otherSeriesTexts = async (t, sc) => {
    const other = series === 'pre' ? 'practice' : series === 'practice' ? 'pre' : null
    if (!other) return { rows: [], texts: new Set() }
    const { data } = await supabase.from(TABLE).select('question,option_a,option_b,option_c,option_d,answer').eq('series', other).eq('test_no', t).eq('section', sc).is('deleted_at', null)
    return { rows: data || [], texts: new Set((data || []).map(dupKey)) }
  }
  const otherName = series === 'pre' ? 'practice set' : 'Pre Mock paper'
  const insertQuestions = async (list, { clear = false } = {}) => {
    if (!canUpload(testNo, section)) { setMsg(uploadDeniedMsg(testNo, section)); return false }
    const ownOf = l => (byVersion ? l.filter(x => x.uploaded_by === upName) : l)   // several sets: each teacher's own set
    const have = ownOf(get(testNo, section)).length
    if (list.length > 200) { setMsg('❌ Upload at most 200 questions at a time.'); return false }
    const seen = new Set(ownOf(get(testNo, section)).map(dupKey))   // wording; for figure questions the options and picture too
    const isDupe = (q, i) => seen.has(dupKey(q)) || list.findIndex(z => dupKey(z) === dupKey(q)) !== i   // same wording AND same options
    const dupes = list.filter(isDupe)
    if (dupes.length) {
      const rest = list.filter((q, i) => !isDupe(q, i))
      const eg = `“${String(dupes[0].question || '').slice(0, 60)}” (${['a', 'b', 'c', 'd'].map(k => dupes[0]['option_' + k]).filter(Boolean).join(' / ').slice(0, 60)})`
      if (!rest.length) { setMsg(`❌ ${dupes.length === 1 ? 'This question is' : `All ${dupes.length} questions are`} already in this section (same question and options), e.g. ${eg}.`); return false }
      if (!window.confirm(`${dupes.length} of these ${list.length} question(s) are already in this section with the same options, e.g. ${eg}.\n\nUpload the other ${rest.length} and skip the duplicate${dupes.length === 1 ? '' : 's'}?`)) return false
      list = rest
    }
    const other = chapterRule ? await otherSeriesTexts(testNo, section) : { rows: [], texts: new Set() }
    if (chapterRule) {
      const clash = list.filter(q => other.texts.has(dupKey(q)))
      // Allowed on purpose (admin decision): the same question may sit in both the paper and the practice set. Just ask first.
      if (clash.length && !window.confirm(`${clash.length} question${clash.length === 1 ? ' is' : 's are'} already in the ${otherName} for ${tid(testNo)} · ${section}, e.g. “${clash[0].question.slice(0, 50)}”.\n\nUpload anyway? (The practice set will then repeat the paper.)`)) return false
    }
    // The same question REWORDED (same options and answer, similar wording) in this section or in the matching practice set / paper: ask first.
    const near = findNear(list, [...ownOf(get(testNo, section)), ...other.rows])
    if (near.length && !window.confirm(`${near.length} of these ${near.length === 1 ? 'looks' : 'look'} like ${near.length === 1 ? 'a question' : 'questions'} already set for ${tid(testNo)} · ${section} (${near[0].why}):\n\n“${near[0].q.question.slice(0, 70)}”\n≈ “${String(near[0].like.question).slice(0, 70)}”\n\nUpload anyway?`)) return false
    // Practice Maker: only the limit the admin set goes into the practice set. The questions that match previous-year questions best are chosen (the teacher can change that);
    // the rest go to the Institute Question bank, which only admins can see.
    let bankItems = [], bankSaved = 0
    const room = Math.max(0, sec.q - have)
    if (isPractice && list.length > room) {
      let index = null; try { index = await getPyqIndex() } catch { /* the PYQ list could not be loaded: the upload order is used */ }
      const items = rankByPyq(list, index, { sid: PYQ_SUBJECT[sec.key] || '', chapters: chaptersOf(testNo, section) })   // PYQs of the same subject only; the planned chapter counts
      const pick = await new Promise(resolve => setSmart({ items, max: room, hasPyq: !!index, resolve }))
      if (!pick) return false
      list = items.filter(x => pick.has(x.i)).map(x => x.q); bankItems = items.filter(x => !pick.has(x.i))
    }
    if (bankItems.length) {
      const { error: be } = await insertBatches(bankRows(bankItems, { section: section || sec?.label, sectionKey: sec?.key, testNo, uploadedBy: upName }), b => supabase.from(BANK_TABLE).insert(b).select('id'), { removeSaved: saved => supabase.from(BANK_TABLE).delete().in('id', saved.map(r => r.id)) })
      if (be) {
        if (!window.confirm(`The Institute Question bank could not be saved (${be.message}${/relation|does not exist|schema cache/i.test(be.message) ? ' — run supabase/migrations/20270109_institute_question_bank.sql' : ''}).\n\nUpload the ${list.length} chosen question${list.length === 1 ? '' : 's'} to the set anyway and leave the other ${bankItems.length} out?`)) return false
      } else bankSaved = bankItems.length
    }
    const bankTxt = bankSaved ? ` · ${bankSaved} more saved to the Institute Question bank (admins only)` : ''
    if (!list.length) { if (clear) { setText(''); setDocxImgs([]); setCards([blankCard()]) } setMsg(`✅ ${tid(testNo)} · ${section} already has its ${sec.q} — all ${bankSaved} went to the Institute Question bank (admins only)`); audit('upload_questions', `${series}:${testNo}:${section}`, { count: 0, to_institute_bank: bankSaved }); return true }
    const chs = chaptersOf(testNo, section), defTopic = chs.includes(chapterPick) ? chapterPick : chs.length === 1 ? chs[0] : ''   // a question without a topic gets the planned chapter
    let paperList = list.map(q => ({ ...q, topic: q.topic || defTopic || q.topic })), extra = []
    if (chapterRule && planState(chs) === 'multi') { setMsg(`❌ ${tid(testNo)} · ${section} has ${chs.length} chapters in the Syllabus Plan. Every teacher must set the one same chapter, so an admin must keep just one (Mission Sainik → Syllabus).`); return false }
    if (chapterRule) {
      let r = routePreMock({ list, chapters: chs, defTopic, room: strictPlan ? sec.q - have : Infinity })   // Practice has no 25-cap: only the chapter rule
      // One planned chapter and some questions carry another topic name (often a sub-topic the rule does not know): the teacher
      // may confirm they belong to the planned chapter, and they are saved under it. Cancel keeps the old refusal.
      if (r.error && chs.length === 1 && r.bad.some(q => q.topic)) {
        const names = [...new Set(r.bad.map(q => String(q.topic || '').trim()).filter(Boolean))]
        if (window.confirm(`${tid(testNo)} · ${section} is planned as “${chs[0]}”.\n\n${r.bad.length} question${r.bad.length === 1 ? ' is' : 's are'} tagged ${names.slice(0, 4).map(n => `“${n}”`).join(', ')}${names.length > 4 ? ' …' : ''}.\n\nAre they part of ${chs[0]}? OK saves them under “${chs[0]}”. Cancel to fix the Topic lines first.`))
          r = routePreMock({ list: list.map(q => ({ ...q, topic: chs[0] })), chapters: chs, defTopic, room: strictPlan ? sec.q - have : Infinity })
      }
      if (r.error) { setMsg(`❌ ${tid(testNo)} · ${section} follows the Syllabus Plan: ${r.planned.join(' / ')}. ${r.bad[0].topic ? `“${r.bad[0].topic}” is not planned for this test.` : 'Choose the chapter first.'}${r.bad.length > 1 ? ` (${r.bad.length} questions)` : ''}`); return false }
      paperList = r.paper; extra = r.extra
      // The practice bank has no upper limit (only a minimum per teacher), so extras from a full Pre Mock paper always fit.
      if (extra.length && list.length > 1 && !window.confirm(`${tid(testNo)} · ${section} has room for ${paperList.length} more (limit ${sec.q}).\n\nThe other ${extra.length} will be saved to the practice set for ${tid(testNo)} (${section}), on the same chapter.\n\nContinue?`)) return false
      if (!strictPlan && !isPractice && have + list.length > sec.q && !window.confirm(`${section} needs ${sec.q} questions; this makes ${have + list.length}. Upload anyway?`)) return false
    } else if (!isPractice && have + list.length > sec.q && !window.confirm(`${section} needs ${sec.q} questions; this makes ${have + list.length}. Upload anyway?`)) return false
    setBusy(true)
    const rows = paperList.map(q => ({ ...q, answer: q.answer || null, series, test_no: testNo, section, uploaded_by: upName }))   // no answer yet → null (Practice only)
    const xrows = extra.map(q => ({ ...q, answer: q.answer || null, series: 'practice', test_no: testNo, section, uploaded_by: upName }))
    const { data: inserted, error } = await insertBatches([...rows, ...xrows], b => supabase.from(TABLE).insert(b).select(), { removeSaved: saved => supabase.from(TABLE).delete().in('id', saved.map(r => r.id)) })   // pictures make rows big: sent in several smaller requests
    setBusy(false)
    if (error) { setMsg('❌ ' + error.message + (/passage|image_data/.test(error.message) ? ' (run migration 20261211 for passages and figures)' : '')); return false }
    if (clear) { setText(''); setDocxImgs([]); setCards([blankCard()]) }
    const xTxt = xrows.length ? `${xrows.length === 1 ? '1 question' : xrows.length + ' questions'} saved to the practice set for ${tid(testNo)} (${section}${xrows[0].topic ? ' · ' + xrows[0].topic : ''})` : ''
    setMsg(rows.length ? (isPractice
      ? `✅ ${rows.length === 1 ? 'Question' : rows.length + ' questions'} added to ${tid(testNo)} · ${section} · ${have + rows.length} of ${sec.q} (the admin's limit)${bankTxt}`
      : `✅ ${rows.length === 1 ? 'Question' : rows.length + ' questions'} added to ${tid(testNo)} · ${section} · ${Math.min(have + rows.length, sec.q)} of ${sec.q}${xTxt ? ' — ' + xTxt : ''}`) : `✅ ${tid(testNo)} · ${section} is full (${sec.q}). ${xTxt}`)
    audit('upload_questions', `${series}:${testNo}:${section}`, { count: rows.length, ...(bankSaved ? { to_institute_bank: bankSaved } : {}), ...(forSetter ? { on_behalf_of: upName } : {}), ...(xrows.length ? { to_practice: xrows.length, practice_test: testNo } : {}) })
    await clearSignoff(testNo, section)
    // Add just the new rows to the screen. Re-downloading the whole question bank after every save is slow once thousands of questions exist.
    if (Array.isArray(inserted) && inserted.length === rows.length + xrows.length) { const mine = inserted.filter(r => r.series === series); if (mine.length) setQs(prev => [...prev, ...mine]) } else await load()
    // Pre Mock: when the section is complete, mark the allotted task as submitted automatically.
    if (series === 'pre' && (byVersion ? flavourStatus([...get(testNo, section), ...rows], sec.q) === 'ok' : have + rows.length >= sec.q)) {
      const task = (tasks || []).find(r => r.kind === 'test' && r.test_no === testNo && r.subject === section)
      if (task && task.status === 'Pending' && saveTask) await saveTask(task, { status: 'Submitted', question_count: have + rows.length })
    }
    // Practice: a practice teacher sets questions for EVERY test. When their full quota is in for all of them, hand in their practice task automatically.
    if (series === 'practice' && saveTask) {
      const me = upName, pool = [...qs, ...(Array.isArray(inserted) ? inserted.filter(r => r.series === series) : rows)]
      const own = t => pool.filter(x => x.test_no === t && x.section === section && x.uploaded_by === me).length
      if (cfg.tests.every(t => own(t.no) >= sec.q)) {
        const task = (tasks || []).find(r => r.kind === 'practice' && r.subject === section && settersOfRow(r).some(isMe))
        if (task && task.status === 'Pending') await saveTask(task, { status: 'Submitted', question_count: pool.filter(x => x.section === section && x.uploaded_by === me).length })
      }
    }
    return true
  }
  const upload = async () => {
    if (!canUpload(testNo, section)) return setMsg(uploadDeniedMsg(testNo, section))
    if (parsed.errors.length) return setMsg('❌ ' + parsed.errors.slice(0, 3).join(' · '))
    if (!parsed.questions.length) return setMsg('❌ No questions found — check the format.')
    await insertQuestions(parsed.questions, { clear: true })
  }
  const removeRows = async (match, label, ids) => {
    if (soft) {
      const { error } = await match(supabase.from(TABLE).update({ deleted_at: new Date().toISOString(), deleted_by: currentUser?.name || '' }))
      if (error) return setMsg('❌ ' + error.message)
    } else {
      const { error } = await match(supabase.from(TABLE).delete())
      if (error) return setMsg('❌ ' + error.message)
    }
    audit('delete_questions', label, { count: ids, recoverable: soft })
    await clearSignoff(testNo, section); load()
    setMsg(soft ? '🗑 Moved to the recycle bin — you can restore it.' : '🗑 Deleted.')
    return true
  }
  // Admin: subject card → × beside a teacher. Their questions in THIS set and subject go to the recycle bin, and (Practice Maker)
  // they come off the subject's Practice panel, so they stop showing on the card and can no longer upload to it.
  const removeTeacher = async (label, name) => {
    if (!isAdmin) return setMsg('❌ Only an admin can remove a teacher.')
    if (isLocked(testNo)) return setMsg('🔒 This paper is locked. Unlock it first.')
    const s = cfg.sections.find(x => x.label === label), onPanel = cfg.panel === 'practice' && settersOf(testNo, label).includes(name)
    const mine = get(testNo, label).filter(q => q.uploaded_by === name || matchesOne(q.uploaded_by, name, staffNames))
    const who = fullName(name) || name
    const what = [mine.length ? `move their ${mine.length} question${mine.length === 1 ? '' : 's'} in ${tid(testNo)} to the recycle bin (you can restore ${mine.length === 1 ? 'it' : 'them'})` : '',
      onPanel ? `take them off the ${s?.short || label} Practice panel, so they can't upload ${s?.short || label} practice questions in any set` : ''].filter(Boolean)
    if (!what.length) return setMsg(`${who} has nothing to remove here.`)
    if (!window.confirm(`Remove ${who} from ${s?.short || label}?\n\nThis will ${what.join(', and ')}.${ver.merge && mine.length ? '\n\nThe merged paper will no longer include their set.' : ''}`)) return
    if (onPanel) { if (!onRemoveSetter) return setMsg('❌ The panel cannot be changed from here.'); if (!(await onRemoveSetter(s.key, name))) return }
    if (mine.length) { if (!(await removeRows(x => x.in('id', mine.map(q => q.id)), `${series}:${testNo}:${label}`, mine.length))) return; await clearSignoff(testNo, label) }
    audit('remove_teacher', `${series}:${testNo}:${label}`, { name, questions: mine.length, panel: onPanel })
    setMsg(`✅ ${who} removed from ${s?.short || label}${mine.length ? ` · ${mine.length} question${mine.length === 1 ? '' : 's'} in the recycle bin` : ''}.`)
  }
  const del = async q => {
    if (!canModify(q)) return setMsg('❌ Only the teacher who set this question (or an admin) can delete it.')
    if (!window.confirm('Delete this question?' + (soft ? ' (it goes to the recycle bin)' : ' This cannot be undone.'))) return
    await removeRows(x => x.eq('id', q.id), `${series}:${q.test_no}:${q.section}`, 1)
  }
  // Questions with NO chapter get the section's one planned chapter in a single step. Questions on a different chapter are never changed: someone must look at those.
  const tagUntagged = async () => {
    const pl = chaptersOf(testNo, section), ids = get(testNo, section).filter(q => !String(q.topic || '').trim()).map(q => q.id)
    if (pl.length !== 1 || !ids.length || !canEdit(testNo, section)) return
    if (!window.confirm(`Tag ${ids.length} question${ids.length === 1 ? '' : 's'} with no chapter as “${pl[0]}”?\n\nQuestions already on another chapter are not changed. Verification is reset.`)) return
    const { error } = await supabase.from(TABLE).update({ topic: pl[0] }).in('id', ids)
    if (error) return setMsg('❌ ' + error.message)
    audit('tag_chapter', `${series}:${testNo}:${section}`, { count: ids.length, chapter: pl[0], ids: ids.slice(0, 500) })   // ids, so it can be undone
    await clearSignoff(testNo, section); setMsg(`✅ ${ids.length} question${ids.length === 1 ? '' : 's'} tagged “${pl[0]}”`); load()
  }
  const clearSection = async () => {
    const all = get(testNo, section)
    if (!all.length || !canEdit(testNo, section)) return
    const list = all.filter(canModify), ids = list.map(q => q.id)   // only the questions this person may delete one by one
    if (!ids.length) return setMsg('❌ None of these questions are yours to delete.')
    const others = all.length - list.length
    if (!window.confirm(`Delete ${others ? 'your' : 'all'} ${list.length} question${list.length === 1 ? '' : 's'} of ${section} for ${tid(testNo)}?${others ? `\n\n${others} question${others === 1 ? '' : 's'} set by others will be kept.` : ''}`)) return
    await removeRows(x => x.in('id', ids), `${series}:${testNo}:${section}`, list.length)
  }
  const saveEdit = async () => {
    let d = editQ
    if (!canModify(d)) return setMsg('❌ Only the teacher who set this question (or an admin) can edit it.')
    if (!d.question.trim() || !d.option_a.trim() || !d.option_b.trim() || !d.option_c.trim() || !d.option_d.trim()) return setMsg('❌ The question and all four options are required.')
    if (needAnswer ? !['A', 'B', 'C', 'D'].includes(d.answer) : d.answer && !['A', 'B', 'C', 'D'].includes(d.answer)) return setMsg('❌ Choose the correct answer.')
    if (get(d.test_no, d.section).some(q => q.id !== d.id && (!byVersion || q.uploaded_by === d.uploaded_by) && dupKey(q) === dupKey(d)))   // several sets (Practice): only the same teacher's own set counts as a duplicate
     return setMsg(byVersion ? '❌ Another question in this set has the same text.' : '❌ Another question in this section has the same text.')
    const planned = chapterRule ? chaptersOf(d.test_no, d.section) : []
    if (planned.length && d.topic?.trim() && !matchChapter(planned, d.topic)) {
      if (planned.length === 1 && window.confirm(`“${d.topic.trim()}” is not the planned chapter. Is it part of “${planned[0]}”? OK saves it under “${planned[0]}”.`)) d = { ...d, topic: planned[0] }
      else return setMsg(`❌ “${d.topic.trim()}” is not planned for this test. Use: ${planned.join(' / ')}`)
    }
    const patch = { question: d.question.trim(), option_a: d.option_a.trim(), option_b: d.option_b.trim(), option_c: d.option_c.trim(), option_d: d.option_d.trim(), answer: d.answer || null, explanation: d.explanation?.trim() || null, topic: (planned.length && matchChapter(planned, d.topic)) || d.topic?.trim() || null, difficulty: d.difficulty || null }
    if ('passage' in d) patch.passage = d.passage?.trim() || null
    if ('image_data' in d) patch.image_data = d.image_data || null
    const { error } = await supabase.from(TABLE).update(patch).eq('id', d.id)
    if (error) return setMsg('❌ ' + error.message)
    audit('edit_question', `${series}:${d.test_no}:${d.section}`, { id: d.id })
    await clearSignoff(d.test_no, d.section); setEditQ(null); setMsg('✅ Question updated (verification reset)'); load()
  }
  // Save one question from the full-screen editor (same rules as the old inline form).
  const saveQuestionPatch = async (q, patch) => {
    if (!canModify(q)) { setMsg('❌ Only the teacher who set this question (or an admin) can edit it.'); return false }
    const planned = chapterRule && 'topic' in patch ? chaptersOf(q.test_no, q.section) : []
    if (planned.length && patch.topic && !matchChapter(planned, patch.topic)) {
      if (planned.length === 1 && window.confirm(`“${patch.topic}” is not the planned chapter. Is it part of “${planned[0]}”? OK saves it under “${planned[0]}”.`)) patch = { ...patch, topic: planned[0] }
      else { setMsg(`❌ “${patch.topic}” is not planned for this test. Use: ${planned.join(' / ')}`); return false }
    }
    if (planned.length && patch.topic) patch = { ...patch, topic: matchChapter(planned, patch.topic) }
    const { error } = await supabase.from(TABLE).update(patch).eq('id', q.id)
    if (error) { setMsg('❌ ' + error.message + (/passage|image_data/.test(error.message) ? ' (run migration 20261211 for passages and figures)' : '')); return false }
    audit('edit_question', `${series}:${q.test_no}:${q.section}`, { id: q.id })
    await clearSignoff(q.test_no, q.section); setMsg('✅ Question saved (verification reset)'); await load(); return true
  }
  const restore = async q => {
    if (!canModify(q)) return setMsg('❌ Only the teacher who set this question (or an admin) can restore it.')
    if (strictPlan) {   // Pre Mock: a restored question counts toward the 25 again
      const cap = cfg.sections.find(x => x.label === q.section)?.q || 25
      const live = get(q.test_no, q.section).filter(x => !byVersion || x.uploaded_by === q.uploaded_by).length
      if (live >= cap) return setMsg(`❌ ${tid(q.test_no)} · ${q.section} already holds ${cap}. Delete another question first, or leave this one in the bin.`)
    }
    const { error } = await supabase.from(TABLE).update({ deleted_at: null, deleted_by: null }).eq('id', q.id)
    if (error) return setMsg('❌ ' + error.message)
    audit('restore_question', `${series}:${q.test_no}:${q.section}`, { id: q.id }); clearSignoff(q.test_no, q.section); load()
  }
  const purge = async q => {
    if (!isAdmin || !window.confirm('Delete this question forever? This cannot be undone.')) return
    const { error } = await supabase.from(TABLE).delete().eq('id', q.id)
    if (error) return setMsg('❌ ' + error.message)
    audit('purge_question', `${series}:${q.test_no}:${q.section}`, { id: q.id }); load()
  }
  // Backup: the whole bank of this series as CSV (answers included), formula-injection safe.
  const exportCsv = () => {
    if (!cleared) return noClearance()
    const cell = v => { const t = String(v ?? ''); return '"' + (/^[=+\-@\t\r]/.test(t) ? "'" + t : t).replace(/"/g, '""') + '"' }
    const head = ['Series', 'Test', 'Section', 'Q no', 'Question', 'A', 'B', 'C', 'D', 'Answer', 'Explanation', 'Topic', 'Level', 'Uploaded by', 'Verified by']
    const lines = [head.map(cell).join(',')]
    cfg.tests.forEach(t => live(t.no).forEach(sc => get(t.no, sc.label).forEach((q, i) => lines.push([cfg.name, tid(t.no), sc.label, startOf(sc.label) + i, q.question, q.option_a, q.option_b, q.option_c, q.option_d, q.answer, q.explanation, q.topic, q.difficulty, q.uploaded_by, signoff(t.no, sc.label)?.verified_by || ''].map(cell).join(',')))))
    const url = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = `Mission_Sainik_${cfg.name.replace(/\s+/g, '_')}_questions.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000)
    audit('export_questions', series, { rows: lines.length - 1 })
  }
  // A Word file: its text becomes the question text and its pictures are attached to the questions they belong to (figure / option pictures).
  // Paste a picture into the paste box: it is saved as the next picture and a ⟦IMG n⟧ mark is typed where the cursor is
  // (inside a question → its figure; on an option line, e.g. "B) " → that option's picture).
  const onPasteBox = async e => {
    // Word equations (fractions, powers, roots) keep their shape instead of turning "1/3" into "13"
    const mt = mathPasteText(e)
    if (mt != null) { e.preventDefault(); const ta = e.target, v = ta.value, at = ta.selectionStart ?? v.length, end = ta.selectionEnd ?? at; setText(v.slice(0, at) + mt + v.slice(end)); setMsg(hasBmeiFont(e.clipboardData?.getData('text/html')) ? '✅ Pasted — the Bmei font text is now Unicode Meetei Mayek, so it shows on every device' : '✅ Pasted with the Word equations kept (fractions, powers, roots)'); return }
    const file = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (!file) return
    e.preventDefault()
    const ta = e.target, at = ta.selectionStart ?? text.length, end = ta.selectionEnd ?? at
    const opt = /(^|\n)\s*\(?[A-Da-d]\s*[.):]\s*$/.test(text.slice(0, at).split('\n').pop() ? '\n' + text.slice(0, at).split('\n').pop() : '')
    try {
      const url = await figFromFile(file, opt ? OPTION_PIC : FIGURE_PIC)
      const n = docxImgs.length + 1
      setDocxImgs([...docxImgs, url])
      setText(text.slice(0, at) + (at && !/\s$/.test(text.slice(0, at)) ? ' ' : '') + `⟦IMG${n}⟧ ` + text.slice(end))
      setMsg(`✅ Picture ${n} pasted${opt ? ' as an option picture' : ' — it becomes the figure of the question it sits in'}`)
    } catch (er) { setMsg('❌ ' + er.message) }
  }
  const loadDocx = async f => {
    setBusy(true)
    try {
      const d = await extractDocx(await f.arrayBuffer())
      const urls = []
      let unusable = 0
      for (const im of d.images) {
        try { if (!im.supported) throw new Error('unsupported'); urls[im.id - 1] = await figFromFile(new File([im.bytes], im.name, { type: im.mime }), FIGURE_PIC) } catch { urls[im.id - 1] = null; unusable++ }
      }
      const t = docxText(d.lines)
      setDocxImgs(urls); setText(t); setViewFiles([f])
      const det = detectQuestions(t.replace(IMG_MARK, ' picture '))
      if (!det.questions) { setBusy(false); return setMsg('⚠ ' + (det.kind === 'empty' ? 'The Word file has no text.' : det.text + ' Nothing to upload from this file. Questions need numbering (1.) and options (A) B) C) D)) and “Ans: B”.')) }
      const rep = attachFigures(parseQuestions(t, { needAnswer }).questions, urls).report
      setMsg('✅ Word file read: ' + figureSummary(rep) + (unusable ? ` — ${unusable} picture(s) were Word WMF/EMF or too large: save them as PNG and add them in the question card.` : ''))
    } catch (er) { setMsg('❌ ' + (er?.message || 'Could not read the Word file.')) }
    setBusy(false)
  }
  // ── Smart upload: drop or pick several files of any kind — Word, PDF, text, CSV, a bank file, pictures. Each file is recognised, a separate answer-key file is
  // paired with the questions, loose pictures go to the questions that talk about a figure, and the test / section it looks meant for is suggested.
  const [dragOn, setDragOn] = useState(false)
  const smartLoad = async fileList => {
    const files = [...fileList]; if (!files.length) return
    const json = files.find(f => kindOf(f) === 'json')
    if (json) return importBank({ target: { files: [json], value: '' } })
    if (text.trim() && !window.confirm('Replace the questions already in the box with these files?')) return
    setBusy(true)
    const texts = [], keys = [], loose = [], skipped = []; let urls = []
    try {
      for (const f of files) {
       try {                                                                    // one bad file is reported and skipped; the others still load
        const k = kindOf(f)
        if (!f.size) { skipped.push(f.name + ' (the file is empty)'); continue }
        if (f.size > MAX_UPLOAD_BYTES) { skipped.push(f.name + ' (over 30 MB — too big)'); continue }
        if (k === 'docx') {
          const d = await extractDocx(await f.arrayBuffer()), off = urls.length
          for (const im of d.images) { try { if (!im.supported) throw new Error('x'); urls[off + im.id - 1] = await figFromFile(new File([im.bytes], im.name, { type: im.mime }), FIGURE_PIC) } catch { urls[off + im.id - 1] = null } }
          const t = shiftMarkers(docxText(d.lines), off); (isKeyOnly(t) ? keys : texts).push(t)
        } else if (k === 'pdf') {
          const pdfjs = await import('pdfjs-dist'); pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerSrc
          const pdf = await pdfjs.getDocument({ data: await f.arrayBuffer() }).promise, lines = []
          const pages = []
          for (let n = 1; n <= pdf.numPages; n++) {
            const pg = await pdf.getPage(n), items = (await pg.getTextContent()).items
            let shapes = null; try { const ol = await pg.getOperatorList(); shapes = shapesFromOps(ol.fnArray, ol.argsArray, pdfjs.OPS) } catch { /* the page's drawing could not be read: text only */ }   // fraction bars and root signs are drawn, not written
            pages.push(pdfLines(items, shapes))
          }
          lines.push(...tidyPdfOptions(dropRunningHeads(pages)))
          const t = lines.join('\n'); if (!t.trim()) skipped.push(f.name + ' (a scanned PDF has no text to read)'); else (isKeyOnly(t) ? keys : texts).push(t)
        } else if (k === 'text' || k === 'csv') {
          const raw = await f.text(), t = k === 'csv' ? csvToQuestionText(raw) : raw; (isKeyOnly(t) ? keys : texts).push(t)
        } else if (k === 'image') { try { loose.push(await figFromFile(f, FIGURE_PIC)) } catch (er) { skipped.push(f.name + ' (' + er.message.slice(0, 40) + ')') } }
        else skipped.push(f.name + ' — ' + (KIND_HELP[k] || KIND_HELP.unknown))
       } catch (er) { skipped.push(f.name + ' (' + readErrorText(er) + ')') }
      }
      let t = applyAnswerKey(assembleText(texts, keys))
      const first = urls.length; urls = [...urls, ...loose]
      const g = giveFigures(t, loose.length, first + 1); t = g.text
      const det = detectQuestions(t.replace(IMG_MARK, ' picture '))
      if (!det.questions) { setBusy(false); return setMsg('⚠ ' + (det.kind === 'empty' ? 'Nothing readable in these files.' : det.text + ' Nothing to upload.') + (skipped.length ? ' Skipped: ' + skipped.join('; ') : '')) }
      setDocxImgs(urls); setText(t); setViewFiles(files.filter(x => ['pdf', 'docx', 'image', 'text', 'csv'].includes(kindOf(x))))
      const tg = detectTarget(t, files[0].name, { tests: cfg.tests, sections: cfg.sections.map(x => x.label) }), tl = tg.test ? tid(tg.test) : ''
      const differs = (tg.test && tg.test !== testNo) || (tg.section && tg.section !== section)
      const wrongSeries = tg.series && (series === 'pre' || series === 'mega') && tg.series !== series
      setMsg('✅ ' + smartReport({ files, questions: det.questions, withAnswers: det.withAnswers, figures: urls.filter(Boolean).length, given: g.given, left: g.left, unmatched: g.unmatched, target: differs ? { testLabel: tl, section: tg.section } : null, skipped })
        + (wrongSeries ? ` · ⚠ the file name says ${tg.series === 'mega' ? 'MEGA' : 'PRE'} Mock Test, but this is the ${series === 'mega' ? 'Mega' : 'Pre'} Mock builder` : ''))
      if (differs) {
        const nt = tg.test || testNo, ns = tg.section || section
        if (canUpload(nt, ns) && window.confirm(`These files look meant for ${tid(nt)} · ${ns}.\n\nSwitch there now?`)) { setTestNo(nt); setSection(ns) }
      }
    } catch (er) { setMsg('❌ ' + (er?.message || 'Could not read the files.')) }
    setBusy(false)
  }
  const loadFile = e => {
    const f = e.target.files?.[0]; if (!f) return
    if (/\.docx$/i.test(f.name)) { e.target.value = ''; return loadDocx(f) }
    const isCsv = /\.csv$/i.test(f.name)
    const r = new FileReader()
    r.onload = () => {
      const t = isCsv ? csvToQuestionText(String(r.result || '')) : String(r.result || '')
      setText(t); setViewFiles([f])
      const det = detectQuestions(t)   // tell the teacher straight away whether the file really holds questions
      setMsg(det.questions ? '✅ ' + det.text : '⚠ ' + (det.kind === 'empty' ? 'The file is empty.' : det.text + ' Nothing to upload from this file.'))
    }
    r.readAsText(f); e.target.value = ''
  }

  // ── automatic assembly → printable paper / key ─────────────────────────
  // Serial numbers are fixed by section (Annexure-II: Maths Q1–25, Reasoning Q26–50, Science Q51–75, GK Q76–100, Grammar Q101–125,
  // Vocabulary Q126–150), so a partly uploaded section never shifts the numbers of the sections after it.
  const ordSecs = orderedSections(cfg.sections, pc)                       // printed order, hidden sections removed
  // keyOnly: while a setter's own answer key is built, only these sections are printed (numbers stay as in the full paper).
  let keyOnly = null
  // ownBook: while a setter's own question book is built, each section holds only the questions they uploaded (all of them)
  let ownBook = null
  const printLive = t => ordSecs.filter(sc => avail(t, sc) && (!keyOnly || keyOnly.includes(sc.label)))
  const printTotal = t => printLive(t).reduce((a, sc) => a + sc.q, 0)
  const startOf = label => {
    if (cfg.restart) return 1
    const i = ordSecs.findIndex(s => s.label === label)
    return i < 0 ? cfg.sections.slice(0, cfg.sections.findIndex(s => s.label === label)).reduce((a, s) => a + s.q, 0) + 1 : ordSecs.slice(0, i).reduce((a, s) => a + s.q, 0) + 1
  }
  const range = s => `Q${startOf(s.label)}–Q${startOf(s.label) + s.q - 1}`
  const SET_LETTERS = ['A', 'B', 'C', 'D']
  // Practice: "merge" puts every teacher's own set of a section into ONE complete paper (Version A's questions, then B's, …),
  // numbered straight through. `mergeNow` lets a button preview the merged paper in the same click that switches it on.
  let mergeNow = byVersion && !!ver.merge
  const mergedOf = (t, label) => { const sc = cfg.sections.find(x => x.label === label); return mergeTeacherSets(setRows(t, label), sc?.q || 0, settersOf(t, label), (who, name) => matchesOne(who, name, staffNames)) }
  const nSets = () => (mergeNow ? 1 : ver.sets)
  const assemble = (t, setIdx = 0) => mergeNow && !ownBook ? (() => {
    let no = 1
    return printLive(t).map(sc => {
      const m = mergedOf(t, sc.label)
      let items = m.items
      if (ver.shuffleQ || ver.shuffleOpts) items = makeVersion(items, { seed: `${series}|${t}|${sc.label}|M`, shuffleQ: ver.shuffleQ, shuffleOpts: ver.shuffleOpts })
      const from = no; no += items.length
      const want = Math.max(items.length, (m.groups.length + m.missing.filter(x => !x.have).length) * sc.q)   // every allotted teacher's full set
      let last = ''
      return { ...sc, q: want, from, missing: m.missing, groups: m.groups, items: items.map((q, i) => { const head = !ver.shuffleQ && q.by !== last ? q.by : ''; last = q.by; return { ...q, no: from + i, head } }) }
    })
  })() : printLive(t).map(sc => {
    // Practice bank: Version A is the first teacher's own set, B the second's … Other series: the admin's chosen questions (or the first q).
    let items = ownBook ? ownBook(t, sc.label) : byVersion ? flavourItems(setRows(t, sc.label), sc.q, setIdx) : usedQuestions(get(t, sc.label), sc.q)
    if (!ownBook && (ver.shuffleQ || ver.shuffleOpts)) items = makeVersion(items, { seed: `${series}|${t}|${sc.label}|${SET_LETTERS[setIdx]}`, shuffleQ: ver.shuffleQ, shuffleOpts: ver.shuffleOpts })
    return { ...sc, from: startOf(sc.label), items: items.map((q, i) => ({ ...q, no: startOf(sc.label) + i })) }
  })
  const qTotal = (t, secs) => (mergeNow ? secs.reduce((a, x) => a + x.q, 0) : printTotal(t))
  const lastNo = x => x.from + (mergeNow ? Math.max(1, x.items.length) : x.q) - 1
  // Merged practice paper: who set each run of questions (printed), and whose set is still missing (screen only).
  const byHead = q => (q.head ? `<div class="by">Set by ${esc(fullName(q.head))}</div>` : '')
  const missHtml = x => (x.missing || []).map(m => `<div class="empty miss">Missing: ${esc(fullName(m.name))} — ${m.have ? `${m.have} of ${m.q} questions uploaded` : 'nothing uploaded yet'}</div>`).join('')
  const blocked = t => embargo && !isAdmin && dateOf(t) && today < dateOf(t)
  const F = FONT_STACKS[pc.font][1]
  // A CSS string literal (for @page margin boxes) and the page footer: the institute's footer line, then the page number.
  const cssStr = v => String(v ?? '').replace(/[\\"]/g, m => '\\' + m).replace(/[\r\n]+/g, ' ')
  const footStr = (pc.brand?.footer?.trim() ? `"${cssStr(pc.brand.footer.trim())}   ·   Page "` : '"Page "') + ' counter(page) " of " counter(pages)'
  const docCss = `@page{size:A4;margin:9mm 9mm 12mm;@bottom-center{content:${footStr};font:600 8pt ${F};color:#333}}body{font-family:${F};color:#111827;font-size:${(pc.size * 1.2).toFixed(1)}px;line-height:${pc.line + 0.15}}
.lh{text-align:center;border-bottom:3px double #132a4f;padding-bottom:6px;margin-bottom:8px}.lh h1{margin:0;font-size:19px;color:#132a4f}.lh div{font-size:11.5px;color:#555}
.meta{display:flex;justify-content:space-between;font-weight:700;margin:6px 0 8px}.note{font-size:11.5px;color:#444;margin-bottom:6px}
.sec{background:#eef1f6;border:1px solid #c9d1de;padding:3px 8px;font-weight:700;margin:6px 0 4px}
.q{margin:0 0 4px;page-break-inside:avoid}.o{display:grid;grid-template-columns:1fr 1fr;gap:1px 14px;margin-left:18px}
table{width:100%;border-collapse:collapse}td,th{border:1px solid #999;padding:2px 5px;text-align:left;vertical-align:top}th{background:#eef1f6}
.conf{margin-top:10px;font-size:10.5px;color:#a00;text-align:center}.pb{page-break-after:always}
.cand{display:flex;gap:18px;align-items:flex-end;margin:0 0 8px;font-weight:700;font-size:12px}.cand span{display:flex;align-items:flex-end;gap:6px;flex:1}.cand span.w{flex:2.2}.cand i{flex:1;border-bottom:1px solid #666;height:14px;min-width:50px}`
  // One document body for one version (Set A/B/…) — paper or answer key.
  // "Exam book" layout (modelled on printed Sainik School papers): two columns, small-caps section boxes, bold numbers,
  // italic (a)(b)(c)(d) options laid out 4-up / 2-up / stacked by length, running header and page badge.
  // Print frame: A4, even margins, a thin ruled running header (not on the first page, which has the banner) and a thin ruled footer
  // (institute line on the left, "Page x of y" on the right). The rules run across the text width only, so nothing touches the paper edge.
  const bookCss = bookCssOf(pc, F, runHead)
  // Paper saver (on by default for Practice): no cover/booklet pages, no big title banner or note — one thin line carries the
  // paper's name and the Name / Roll / Date blanks — and tighter margins and gaps, so a practice set uses fewer sheets.
  const saver = pc.saver ?? isPractice
  const saverCss = `@page{margin:8mm 8mm 9mm 8mm;@top-left{content:none;border:none}@top-center{content:none;border:none}@top-right{content:none;border:none}}
.run{display:none}.sv{display:flex;align-items:flex-end;gap:4mm;margin:0 0 1.6mm;padding:0 0 1mm;border-bottom:1.2pt solid var(--ac,#132a4f);font:800 8.6pt ${F};color:var(--ac,#132a4f)}.sv b{flex:2.4;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sv span{display:flex;align-items:flex-end;gap:1.4mm;flex:1;color:#2b3550;font-weight:700}.sv i{flex:1;border-bottom:.7pt solid #8a93a8;height:3.4mm;min-width:10mm}
.cols{column-gap:5mm}.sec{margin:1.8mm 0 1mm;padding:.5mm 2.4mm .4mm;font-size:9.4pt}.q{margin:0 0 .8mm;padding-bottom:.4mm}.o{margin:0}.pass{margin:0 0 1mm}.ins,.note{margin:1mm 0;padding:.8mm 2.4mm;line-height:1.3}.ins:before,.note:before{display:none}.fig{margin:.8mm 0 .5mm}.fig img{max-height:36mm}
.conf{margin-top:1.2mm;font-size:7.5pt}.draft{margin:0 0 1.5mm;padding:1mm 2mm;font-size:8pt}.lh,.meta{margin-bottom:1.5mm}.lh{padding-bottom:2px}.lh h1{font-size:14px}.q{margin-bottom:2px}`
  // Answers marked inside the paper for chosen sections (Practice default: GK, Science, Vocabulary — facts to learn); the other
  // sections stay unmarked for the student to practise, and the answer key page still has every answer.
  const markKeys = Array.isArray(pc.markSecs) ? pc.markSecs : (isPractice ? ['gk', 'science', 'vocab'] : [])
  const markOf = x => !!x?.key && markKeys.includes(x.key)
  // ── Branding: logo, name, tagline, cover page, watermark, footer ──
  const brand = pc.brand || {}
  const instName = brand.name?.trim() || institute?.name || 'Guidance Navodaya & Sainik Institute'
  const accent = /^#[0-9a-f]{6}$/i.test(brand.accent || '') ? brand.accent : '#ef5a2b'
  const logoImg = brand.logo && /^data:image\//.test(brand.logo) ? `<img class="logo" src="${brand.logo}" alt="">` : ''
  const brandCss = `:root{--ac:${accent};--tint:color-mix(in srgb,${accent} 30%,#fff)}${MATH_CSS}.logo{max-height:18mm;max-width:34mm;object-fit:contain;flex:none}.bn-t{font:600 8.5pt ${F};color:#444;margin-top:1mm}.o>span.ok{font-weight:800;color:#0b6b3a;background:#e3f4ea;border-radius:2pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}.o>span.ok i{color:#0b6b3a}
.cover{display:flex;flex-direction:column;align-items:stretch;text-align:center;padding:0 2mm;position:relative}
.cover .logo{max-height:20mm;max-width:50mm;margin:0 auto 2mm}.cover .brandname{font:800 21pt ${F};color:#141414;line-height:1.1}.cover .brandname b{color:var(--ac,#132a4f)}
.cover .tagrow{display:flex;align-items:center;gap:4mm;justify-content:center;margin:2mm 0 0;font:600 10.5pt ${F};color:#333}.cover .tagrow i{flex:0 1 26mm;height:1.4pt;background:var(--ac,#132a4f)}
.cover .exam{font:800 20pt ${F};color:var(--ac,#132a4f);margin:3mm 0 1.5mm}.cover .rule{display:flex;align-items:center;gap:3mm;margin:0 6mm 3.5mm}.cover .rule i{flex:1;height:1.4pt;background:var(--ac,#132a4f)}.cover .rule u{width:2.2mm;height:2.2mm;background:var(--ac,#132a4f);transform:rotate(45deg);text-decoration:none}
.cover .panel{margin:0 4mm;padding:5mm 8mm 9mm;border-radius:7mm;background:linear-gradient(160deg,#16243d,#0b1424);border-bottom:2.2mm solid var(--ac,#132a4f);box-shadow:0 2mm 5mm rgba(11,20,36,.35)}
.cover .panel b{display:block;font:800 24pt ${F};letter-spacing:.03em;color:#fff;line-height:1.05;text-transform:uppercase}
.cover .pill{align-self:center;margin:-6mm auto 0;position:relative;padding:2.2mm 14mm;border-radius:3.5mm;background:linear-gradient(180deg,var(--ac,#132a4f),color-mix(in srgb,var(--ac,#132a4f) 78%,#000));color:#fff;font:800 18pt ${F};letter-spacing:.06em;border:1.2mm solid #fff;box-shadow:0 1.5mm 4mm rgba(0,0,0,.25)}
.cover .tiles{display:flex;gap:3mm;margin:4mm 4mm 0;justify-content:center}.cover .tile{flex:1;padding:1.8mm 3mm;border:.8pt solid #e1e5ee;border-left:2.2mm solid var(--ac,#132a4f);border-radius:3mm;background:#fff;text-align:left;box-shadow:0 1mm 3mm rgba(19,42,79,.08)}.cover .tile b{display:block;font:800 13pt ${F};color:#141414}.cover .tile span{font:600 8.6pt ${F};color:#555;letter-spacing:.04em;text-transform:uppercase}
.cover .dn{margin:4mm 0 0;padding:1.8mm 4mm;background:var(--tint,#e9edf5);border-top:1.6pt solid var(--ac,#132a4f);font:800 10.5pt ${F};color:#8a1c1c;letter-spacing:.08em}
.bk{margin-top:4mm;font-family:${F};color:#111}.bk .top{display:flex;justify-content:space-between;align-items:flex-start;gap:6mm}.bk .mid{flex:1;text-align:center}.bk .mid small{display:block;font:700 11pt ${F};letter-spacing:.06em}.bk .codebox{display:inline-block;margin:1mm 0;border:1.6pt solid #111;padding:1.4mm 10mm;font:800 17pt ${F};letter-spacing:.04em}.bk .mid h3{margin:0;font:700 15pt ${F};color:var(--ac,#132a4f)}
.bk .side{text-align:right;font:700 9.5pt ${F}}.bk .side .no{display:block;font:600 13pt ${F};color:var(--ac,#132a4f);border-bottom:.7pt solid #777;min-width:34mm;height:5mm;margin-bottom:1.5mm}.bk .setbox{display:inline-flex;align-items:center;justify-content:center;width:17mm;height:17mm;border:1.8pt solid #111;font:800 30pt ${F};margin-top:1mm}
.bk .roll{margin:2mm 0 2.4mm;display:flex;align-items:center;gap:4mm;font:700 11.5pt ${F}}.bk .roll span{display:inline-flex;border:1.2pt solid #111}.bk .roll span i{width:8mm;height:8mm;border-right:1pt solid #111}.bk .roll span i:last-child{border-right:none}
.bk .fld{display:flex;align-items:center;gap:5mm;margin:0 0 2.4mm;font:700 11pt ${F}}.bk .fld b{flex:none;width:52mm}.bk .fld i{flex:1;height:7mm;border:1.2pt solid #111;border-radius:1mm}
.bk .tm{display:flex;justify-content:space-between;font:800 11.5pt ${F};border-top:1.6pt solid var(--ac,#132a4f);border-bottom:.6pt solid var(--ac,#132a4f);padding:1.4mm 0;margin:3mm 0 3.5mm}
.bk h4{margin:0 0 3mm;text-align:center;font:800 12pt ${F};letter-spacing:.04em;background:var(--tint,#e9edf5);padding:1.4mm 4mm}.bk ol{margin:0;padding-left:6mm;font:9.4pt ${F};line-height:1.36}.bk ol li{margin-bottom:.9mm;text-align:justify}
.bk table{border-collapse:collapse;margin:3mm auto 0;font:9.8pt ${F}}.bk th{background:var(--tint,#e9edf5);font-weight:800}.bk th,.bk td{border:.8pt solid #333;padding:.8mm 4mm;text-align:left}.bk td.n,.bk th.n{text-align:center}.bk tr.tot td{font-weight:800}
.pgb{position:fixed;inset:4mm;border:${pc.border === 'double' ? '3pt double' : '1pt solid'} #222;pointer-events:none;z-index:2}
.wm{position:fixed;left:0;right:0;top:42%;text-align:center;font:800 64pt ${F};color:rgba(19,42,79,.07);transform:rotate(-28deg);z-index:0;pointer-events:none;white-space:nowrap;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.ftr{position:fixed;left:0;right:0;bottom:0;text-align:center;font:600 8pt ${F};color:#555;border-top:.5pt solid #bbb;padding-top:1mm}`
  const coverHtml = (t, key, setIdx) => {
    if (saver || brand.cover === false || key) return ''   // on unless an admin turns it off (Paper saver never prints a cover)
    const secs = assemble(t, setIdx)
    const id = `${cfg.prefix}-${String(t).padStart(2, '0')}${series === 'practice' ? ` (for PMT-${String(t).padStart(2, '0')})` : ''}`
    const date = cfg.tests.find(x => x.no === t)?.date
    const setTag = mergeNow ? ' · All teachers' : nSets() > 1 ? ` · Set ${SET_LETTERS[setIdx]}` : ''
    const marks = secs.reduce((a, x) => a + x.q * x.marks, 0)
    const lines = String(brand.instructions || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)
    const nQ = qTotal(t, secs), setLetter = nSets() > 1 ? SET_LETTERS[setIdx] : 'A'
    const defaults = [`This Test Booklet contains ${nQ} questions, numbered serially from 1 to ${nQ}. Check that the booklet is complete and in order; if it is not, report it to the invigilator at once.`, 'Answers are to be marked only on the OMR Answer Sheet. Darken only one circle for each question.', 'For each question four probable answers (A), (B), (C) and (D) are given, of which only one is correct.', 'Use only a blue / black ball-point pen on the OMR Answer Sheet. Use of a pencil is strictly prohibited.', 'All questions are to be attempted. There is no negative marking.', 'Do not do rough work on the OMR Answer Sheet; use the blank space in this booklet.']
    const rules = lines.length ? lines : defaults
    const total = secs.reduce((a, x) => a + x.q * x.marks, 0)
    const tbl = `<table><tr><th>Section</th><th>Questions</th><th class="n">No.</th>${cfg.noMarks ? '' : '<th class="n">Marks</th>'}</tr>${secs.map(x => `<tr><td>${esc(x.title)}</td><td>From ${x.from} to ${lastNo(x)}</td><td class="n">${mergeNow ? Math.max(1, x.items.length) : x.q}</td>${cfg.noMarks ? '' : `<td class="n">${x.q * x.marks}</td>`}</tr>`).join('')}<tr class="tot"><td colspan="2">Total</td><td class="n">${nQ}</td>${cfg.noMarks ? '' : `<td class="n">${total}</td>`}</tr></table>`
    const facts = [[nQ, 'Questions'], cfg.noMarks ? null : [marks, 'Marks'], cfg.noMarks ? null : [cfg.duration, 'Duration'], date ? [fmtShort(date), 'Date'] : null].filter(Boolean)
    return `<div class="cover">${logoImg}<div class="brandname">${esc(instName)}</div><div class="tagrow"><i></i>${brand.tagline ? esc(brand.tagline) : 'Excellence in Guidance'}<i></i></div>
<div class="exam">${esc(paperName)} 2027</div><div class="rule"><i></i><u></u><i></i></div>
<div class="panel"><b>${esc(cfg.paper ? 'Practice Paper' : 'Model Paper')}</b></div><div class="pill">${esc(id)}${esc(setTag)}</div>
<div class="tiles">${facts.map(([v, l]) => `<div class="tile"><b>${esc(String(v))}</b><span>${esc(l)}</span></div>`).join('')}</div>
<div class="dn">DO NOT OPEN THIS BOOKLET UNTIL YOU ARE TOLD TO DO SO</div></div>
<div class="bk"><div class="top"><div class="mid"><small>TEST BOOKLET</small><span class="codebox">${esc(id)}</span><h3>${esc(paperName)}</h3></div><div class="side">Test Booklet No.<span class="no"></span>Test Booklet Code<br><span class="setbox">${esc(setLetter)}</span></div></div>
<div class="roll">Roll Number <span>${'<i></i>'.repeat(8)}</span></div><div class="fld"><b>Name of the Candidate</b><i></i></div>${isPractice ? '<div class="fld"><b>GCC Number</b><i></i></div>' : ''}<div class="fld"><b>Signature of the Candidate</b><i></i></div>
<div class="tm"><span>Time: ${esc(cfg.duration || '')}</span><span>${cfg.noMarks ? '' : `Maximum Marks: ${total}`}</span></div>
<h4>GENERAL INSTRUCTIONS FOR CANDIDATES</h4><ol>${rules.map(x => `<li>${esc(x)}</li>`).join('')}</ol>${tbl}</div>`
  }
  const optLayout = (q, mark = false) => {
    const o = (q.opts || ['A', 'B', 'C', 'D'].map(k => ({ k, text: q['option_' + k.toLowerCase()] }))).map(x => ({ k: x.k.toLowerCase(), text: String(x.text ?? '') }))
    const len = Math.max(...o.map(x => mathPlain(x.text).length))
    const wide = pc.columns === 1 || ver.layout !== 'book'   // a one-column page has about twice the room per option
    // Automatic: options in 2 rows (a b / c d) wherever they fit in half the column; one per line only when an option is too long.
    const hasPic = o.some(x => /\[\[img:/.test(x.text))
    const cls = hasPic ? 'pic' : ['two', 'one', 'four'].includes(pc.optStyle) ? pc.optStyle : len <= (wide ? 50 : 24) ? 'two' : 'one'
    const right = mark && q.answer ? String(q.answer).trim().toLowerCase() : ''
    return `<div class="o ${cls}">${o.map(x => `<span${right && x.k === right ? ' class="ok"' : ''}><i>(${x.k})</i> ${mathToHtml(x.text)}${right && x.k === right ? ' ✓' : ''}</span>`).join('')}</div>`
  }
  // Passage header for the first question of a run that shares a passage, plus the figure under a stem.
  const passageHtml = (items, i) => {
    const q = items[i]; if (!q.passage || (i > 0 && items[i - 1].passage === q.passage)) return ''
    let j = i; while (j + 1 < items.length && items[j + 1].passage === q.passage) j++
    return `<div class="ins">Read the following passage and answer the questions (Q. ${q.no}${j > i ? '–' + items[j].no : ''}):</div><div class="pass">${esc(q.passage)}</div>`
  }
  // Only a real base64 image is printed, and the link is escaped: a crafted image_data must never add markup to the print window.
  const figHtml = q => (/^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(String(q.image_data || '')) ? `<div class="fig"><img src="${esc(q.image_data)}" alt="Figure"></div>` : '')
  // Shown at the TOP of an incomplete paper, naming each section that has no (or too few) questions yet.
  const draftTop = secs => {
    const short = secs.filter(x => x.items.length < x.q)
    if (!short.length) return ''
    return `<div class="draft">INCOMPLETE PAPER — ${short.map(x => `${esc(x.title || x.label)}: ${x.items.length ? `${x.items.length} of ${x.q}` : 'no'} questions`).join(' · ')}. Shown here only: a section with no questions is left out of the printed paper.</div>`
  }
  const bookBody = (t, key, setIdx, first) => {
    const secs = assemble(t, setIdx); const count = secs.reduce((a, x) => a + x.items.length, 0)
    const allVerified = live(t).every(x => signoff(t, x.label))
    const id = `${cfg.prefix}-${String(t).padStart(2, '0')}${series === 'practice' ? ` (for PMT-${String(t).padStart(2, '0')})` : ''}`
    const setTag = mergeNow ? ' · All teachers' : nSets() > 1 ? ` · Set ${SET_LETTERS[setIdx]}` : ''
    const date = cfg.tests.find(x => x.no === t)?.date
    const letter = i => String.fromCharCode(65 + i)
  // Non-verbal "figure series" questions (a question strip + four picture options) print like the Navodaya sheets:
  // question figures on the left, answer figures A-D on the right, one row per question.
  const optTexts = q => (q.opts || ['A', 'B', 'C', 'D'].map(k => ({ k, text: q['option_' + k.toLowerCase()] }))).map(x => String(x.text ?? ''))
  const IMG_OPT = /^\[\[img:(data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+)\]\]/
  const isFigQ = q => /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(String(q.image_data || '')) && optTexts(q).length >= 2 && optTexts(q).every(t => IMG_OPT.test(t))
  const figRow = q => `<div class="fgr"><b class="fgn">${q.no}.</b><div class="fgq"><img src="${esc(q.image_data)}" alt="Question figure"></div><div class="fgo">${optTexts(q).map((t, i) => `<figure><img src="${esc(IMG_OPT.exec(t)[1])}" alt=""><figcaption>(${letter(i)})</figcaption></figure>`).join('')}</div></div>`
  const figStacked = !['medium', 'large'].includes(pc.figSize)
  const renderItems = x => {
    const out = []; let run = []
    const flush = () => { if (!run.length) return; const same = run.every(q => q.question === run[0].question), ins = same && String(run[0].question || '').trim()
      const dir = !run.some(q => String(q.question || '').trim()) ? `<div class="fgi"><b>Directions:</b> In each question the figures ${figStacked ? 'in the strip' : 'on the left'} form a series; the last box is empty (?). Choose from the answer figures (A)–(D) ${figStacked ? 'below it' : 'on the right'} the one that completes the series.</div>` : ''
      out.push(`<div class="figgrid">${dir}${ins ? `<div class="fgi">${mathToHtml(splitStatementLines(run[0].question))}</div>` : ''}<div class="fgh"><span></span><span>Question figures</span><span>Answer figures</span></div>${run.map(q => (!same && String(q.question || '').trim() ? `<div class="fgi" style="margin:0 0 1mm">${mathToHtml(splitStatementLines(q.question))}</div>` : '') + figRow(q)).join('')}</div>`); run = [] }
    x.items.forEach((q, i) => {
      if (isFigQ(q)) { run.push(q); return }
      flush()
      out.push(`${byHead(q)}${passageHtml(x.items, i)}<div class="q"><b>${q.no}.</b><span class="t">${mathToHtml(splitStatementLines(q.question))}</span>${figHtml(q)}${optLayout(q, markOf(x))}</div>`)
    })
    flush(); return out.join('')
  }
    const banner = `<div class="banner">${logoImg}<div class="badge"><b>${cfg.noun === 'Set' ? t : String(t).padStart(2, '0')}</b><i>${key ? 'KEY' : cfg.paper ? 'PRACTICE' : 'MODEL SET'}</i></div><div><h1>${esc(instName)}<br>${esc(paperName)} — ${esc(id)}${esc(setTag)}${key ? ' · Answer Key' : ''}</h1>${brand.tagline ? `<div class="bn-t">${esc(brand.tagline)}</div>` : ''}<div class="s">Mission Sainik 2027${date ? ' · ' + esc(fmtShort(date)) : ''}${cfg.noMarks ? '' : ` · ${qTotal(t, secs)} questions · ${secs.reduce((a, x) => a + x.q * x.marks, 0)} marks · ${esc(cfg.duration)}`}</div></div></div>`
    let li = 0   // section letters count only the sections that are printed (an empty one is left out)
    const sections = secs.map(x => {
      const head = `<div class="sec">${x.items.length ? `Section–${letter(li++)}: ` : ''}${esc(x.title)}</div>${x.instruction && !key ? `<div class="ins">${esc(x.instruction)}</div>` : ''}`
      if (key) return head + x.items.map(q => `<div class="sol"><b>${q.no}.</b><span><b>(${q.answer ? q.answer.toLowerCase() : '—'})</b> ${mathToHtml(q.explanation || '')}${q.topic || q.difficulty ? ` <span class="m">[${esc([q.topic, q.difficulty].filter(Boolean).join(' · '))}]</span>` : ''}</span></div>`).join('')
      if (!x.items.length) return `<div class="emptysec">${head}<div class="empty">No questions uploaded yet for this section${mergeNow ? '' : ` (Q${x.from}–Q${lastNo(x)})`}. It is left out of the printed paper.</div>${missHtml(x)}</div>`
      return head + renderItems(x) + missHtml(x)
    }).join('')
    const bannerShown = first && pc.banner && !(brand.cover !== false && !key)
    const svLine = `<div class="sv"><b>${esc(paperName)} · ${esc(id)}${esc(setTag)}${key ? ' · ANSWER KEY' : ''}</b>${key ? '' : `<span>Candidate Name<i></i></span><span>${isPractice ? 'GCC Number' : 'Roll No.'}<i></i></span><span>Date<i></i></span>`}</div>`
    return `${saver ? (first ? svLine : '') : `${bannerShown ? banner : ''}${key || !(bannerShown || (isPractice && first)) ? '' : candRow}`}${draftTop(secs)}${saver || key || !pc.note || brand.cover !== false ? '' : '<div class="note">Read each question carefully. Each question has four options; choose the one correct answer and darken its bubble on the OMR sheet. There is no negative marking.</div>'}
<div class="cols">${sections}</div>
${saver ? `<div class="conf">${[count < qTotal(t, secs) ? `DRAFT — ${count} of ${qTotal(t, secs)} questions uploaded so far` : '', allVerified ? '' : 'NOT FULLY VERIFIED', 'Confidential until the test is held'].filter(Boolean).join(' · ')}</div>` : `${count < qTotal(t, secs) ? `<div class="conf">DRAFT — ${count} of ${qTotal(t, secs)} questions uploaded so far.</div>` : ''}${allVerified ? '' : '<div class="conf">NOT FULLY VERIFIED — some sections have no verification sign-off.</div>'}
<div class="conf">All questions are confidential until the test is held.</div>`}`
  }
  const docBody = (t, key, setIdx) => {
    const secs = assemble(t, setIdx); const count = secs.reduce((a, x) => a + x.items.length, 0)
    const allVerified = live(t).every(x => signoff(t, x.label))
    const id = `${cfg.prefix}-${String(t).padStart(2, '0')}${series === 'practice' ? ` (for PMT-${String(t).padStart(2, '0')})` : ''}`
    const date = cfg.tests.find(x => x.no === t)?.date
    const setTag = mergeNow ? ' · ALL TEACHERS' : nSets() > 1 ? ` · SET ${SET_LETTERS[setIdx]}` : ''
    const opts = (q, mark = false) => (q.opts || ['A', 'B', 'C', 'D'].map(k => ({ k, text: q['option_' + k.toLowerCase()] }))).map(o => { const ok = mark && q.answer && String(q.answer).trim().toLowerCase() === String(o.k).toLowerCase(); return `<span${ok ? ' class="ok"' : ''}>(${o.k}) ${mathToHtml(o.text)}${ok ? ' ✓' : ''}</span>` }).join('')
    const body = key
      ? `<table><tr><th>Q</th><th>Ans</th><th>Topic</th><th>Level</th><th>Explanation</th></tr>${secs.flatMap(x => [`<tr><td colspan="5" class="sec">${esc(x.label)} · Q${x.from}–Q${lastNo(x)}</td></tr>`, ...x.items.map(q => `<tr><td>${q.no}</td><td><b>${q.answer || '—'}</b></td><td>${esc(q.topic || '')}</td><td>${esc(q.difficulty || '')}</td><td>${mathToHtml(q.explanation || '')}</td></tr>`)]).join('')}</table>`
      : secs.map(x => (x.items.length ? s => s : s => `<div class="emptysec">${s}</div>`)(`<div class="sec">${esc(x.title)} · Q${x.from}–Q${lastNo(x)} — ${x.q} question(s)${cfg.noMarks ? '' : ' × ' + x.marks + ' mark(s)'}</div>${x.items.length || key ? '' : '<div class="empty">No questions uploaded yet for this section</div>'}${missHtml(x)}${x.items.map((q, i) => `${byHead(q)}${passageHtml(x.items, i).replace('class="pass"', 'class="pass" style="font-size:12px;margin:0 0 6px;text-align:justify"')}<div class="q"><b>${q.no}.</b> ${mathToHtml(q.question)}${figHtml(q)}<div class="o">${opts(q, markOf(x))}</div></div>`).join('')}`)).join('')
    if (saver) return `<div class="sv"><b>${esc(paperName)} · ${id}${esc(setTag)}${key ? ' · ANSWER KEY' : ''}</b>${key ? '' : `<span>Candidate Name<i></i></span><span>${isPractice ? 'GCC Number' : 'Roll No.'}<i></i></span><span>Date<i></i></span>`}</div>
${draftTop(secs)}${body}<div class="conf">${[count < qTotal(t, secs) ? `DRAFT — ${count} of ${qTotal(t, secs)} questions uploaded so far` : '', allVerified ? '' : 'NOT FULLY VERIFIED', 'Confidential until the test is held'].filter(Boolean).join(' · ')}</div>`
    return `<div class="lh">${logoImg}<h1>${esc(instName)}</h1>${brand.tagline ? `<div>${esc(brand.tagline)}</div>` : ''}<div>Mission Sainik 2027 · ${esc(paperName)}${esc(setTag)} ${key ? '· ANSWER KEY (CONFIDENTIAL)' : ''}</div></div>
${draftTop(secs)}<div class="meta"><span>${id}${date ? ' · ' + esc(fmtShort(date)) : ''}${esc(setTag)}</span>${cfg.noMarks ? '' : `<span>Marks: ${secs.reduce((a, x) => a + x.q * x.marks, 0)}</span><span>Time: ${esc(cfg.duration)}</span>`}</div>
${key || !isPractice ? '' : candRow}
${key || brand.cover !== false ? '' : '<div class="note">Each question has four options. Choose the one correct answer and darken the bubble on the OMR sheet. There is no negative marking.</div>'}
${body}${count < qTotal(t, secs) ? `<div class="conf">DRAFT — ${count} of ${qTotal(t, secs)} questions uploaded so far.</div>` : ''}${allVerified ? '' : '<div class="conf">NOT FULLY VERIFIED — some sections have no verification sign-off.</div>'}
<div class="conf">All questions are confidential until the test is held.</div>`
  }
  const allBodies = (t, key) => Array.from({ length: nSets() }, (_, i) => coverHtml(t, key, i) + (ver.layout === 'book' ? bookBody(t, key, i, true) : docBody(t, key, i)))
  // On screen (the preview) the print CSS is shown as an A4 sheet on a grey desk — margins, running header and page frame
  // that @page rules only give when printing. Print output is unchanged.
  const previewCss = previewCssOf(F)
  // Every Practice set carries blanks for the candidate's name and GCC number (other series: name and roll number).
  const candRow = `<div class="cand"><span class="w">Candidate Name<i></i></span><span>${isPractice ? 'GCC Number' : 'Roll No.'}<i></i></span><span>Date<i></i></span></div>`
  // Figure-series rows. Compact: the rows stay inside the paper's columns (two questions side by side on a 2-column page),
  // with the question strip above its answer figures so both are readable in a narrow column;
  // Medium / Large: each row runs the full width of the page.
  const FIG = { compact: { span: false, q: 22, o: 16, gap: 2 }, medium: { span: true, q: 24, o: 19, gap: 2.4 }, large: { span: true, q: 30, o: 26, gap: 3.2 } }[pc.figSize] || { span: false, q: 22, o: 16, gap: 2 }
  const figCols = FIG.span ? '10mm minmax(0,1fr) minmax(0,1.05fr)' : '7mm minmax(0,1fr)'
  const stackCss = `.fgh{display:none}.fgr{row-gap:1.2mm;margin-bottom:${FIG.gap + 1.5}mm}.fgn{grid-row:1/span 2;align-self:start}.fgq img{max-height:${FIG.o}mm}.fgo{grid-column:2;border-left:0;padding-left:0}`
  const figCss = `.figgrid{${FIG.span ? 'column-span:all;' : ''}margin:0 0 ${FIG.gap}mm}.fgi{font-size:.95em;margin:0 0 1.5mm;break-after:avoid}.fgh{display:grid;grid-template-columns:${figCols};column-gap:${FIG.span ? 6 : 3}mm;font:700 7pt ${F};letter-spacing:.1em;text-transform:uppercase;text-align:center;color:#4a5366;border-bottom:.5pt solid #b9c0cf;padding-bottom:.8mm;margin-bottom:${FIG.gap}mm;break-after:avoid}
.fgr{display:grid;grid-template-columns:${figCols};width:100%;box-sizing:border-box;overflow:hidden;column-gap:${FIG.span ? 6 : 3}mm;align-items:center;break-inside:avoid;margin:0 0 ${FIG.gap}mm}.fgn{font-size:1.05em;color:var(--ac,#132a4f)}.fgq img{width:100%;max-height:${FIG.q}mm;object-fit:contain;display:block}
.fgo{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:${FIG.span ? 2 : 1.4}mm;border-left:.6pt solid #999;padding-left:${FIG.span ? 5 : 2.5}mm}.fgo figure{margin:0;text-align:center}.fgo img{box-sizing:border-box;width:100%;height:auto;max-height:${FIG.o}mm;object-fit:contain;display:block;border:.6pt solid #333;background:#fff}.fgo figcaption{font-size:${FIG.span ? 8.5 : 7.5}pt;margin-top:.5mm}${FIG.span ? '' : stackCss}`
  const shell = (bodies, title, auto) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${ver.layout === 'book' ? bookCss : docCss}${figCss}${brandCss}${previewCss}${saver ? saverCss : ''}</style></head><body>${pc.border && pc.border !== 'none' ? '<div class="pgb"></div>' : ''}${brand.watermark?.trim() ? `<div class="wm">${esc(brand.watermark.trim())}</div>` : ''}${bodies.map((b, i) => `<div class="sheet"><div class="run">${esc(runHead)}</div><div class="${i < bodies.length - 1 ? 'pb' : ''}">${b}</div><div class="pgno">${brand.footer?.trim() ? esc(brand.footer.trim()) + ' · ' : ''}P-${i + 1}</div></div>`).join('')}${auto ? '<script>window.onload=()=>window.print()</script>' : ''}</body></html>`
  const docTitle = (t, key) => `${cfg.prefix}-${String(t).padStart(2, '0')} ${key ? 'Answer Key' : 'Question Paper'}${mergeNow ? ' (all teachers)' : ''}`
  const ready0 = t => { if (blocked(t)) { setMsg(`🔒 Locked until ${fmtShort(dateOf(t))} (embargo). Ask an admin.`); return false } if (!live(t).some(x => get(t, x.label).length)) { setMsg(loadErr ? `❌ The questions could not be loaded (${loadErr}). Reload the page and try again.` : `❌ No questions uploaded for this test yet (${tid(t)}: 0 of ${qs.length} loaded questions belong to it). If it should have questions, reload the page.`); return false } return true }
  // Sections with no questions are left out of a printed paper; say so first.
  const okToPrint = t => {
    const empty = printLive(t).filter(sc => !get(t, sc.label).length).map(sc => sc.title || sc.label)
    return !empty.length || window.confirm(`${empty.join(', ')} ${empty.length > 1 ? 'have' : 'has'} no questions yet and will be left out of the printed paper. Print anyway?`)
  }
  // Page format: "booklet" lays the paper out in exactly 8 or 12 pages (blank ROUGH WORK pages fill the rest) — see lib/missionSainikPages.
  // Practice defaults to it. The answer key and the simple one-column layout are left as they are.
  const pageMode = pc.pageMode ?? (isPractice ? 'booklet' : 'free')
  const paged = async (html, key) => {
    if (key || pageMode !== 'booklet' || ver.layout !== 'book') return html
    try {
      const r = await paginateHtml(html)
      setMsg?.(r.ok ? `📄 Booklet format: ${r.target} pages${String(r.pages) !== String(r.target) ? ` (${r.pages} of content)` : ''}.` : `⚠ This paper needs ${r.pages} pages — more than 12 even at the smallest readable size. Remove some questions.`)
      return r.html
    } catch { return html }   // the page layout could not be measured: show the paper the normal way
  }
  const printDoc = (t, key) => {
    if (!cleared) return noClearance()
    if (!ready0(t) || (!key && !okToPrint(t))) return
    audit(key ? 'print_key' : 'print_paper', `${series}:${t}`, { verified: live(t).every(x => signoff(t, x.label)), sets: ver.sets, shuffled: ver.shuffleQ || ver.shuffleOpts })
    const w = window.open('', '_blank'); if (!w) return setMsg('❌ Allow pop-ups to print')
    const raw = shell(allBodies(t, key), docTitle(t, key), false)   // built now: merge/set switches are read at this moment
    paged(raw, key).then(h => { w.document.write(h.replace('</body>', '<script>window.onload=()=>window.print()</script></body>')); w.document.close() })
  }
  const previewDoc = (t, key) => {
    if (!cleared) return noClearance(); if (!ready0(t)) return
    const raw = shell(allBodies(t, key), docTitle(t, key), false)
    paged(raw, key).then(h => setPreview({ html: h, title: docTitle(t, key), t, key }))
  }
  // Subject card → "Merge sets": every teacher's set goes into ONE paper (Version A's questions, then B's…), numbered straight through.
  // Turning it on opens Paper tools and, for staff cleared to print, previews the merged paper in the same click; tapping again goes back to separate sets.
  const mergeSetsNow = label => {
    if (ver.merge) { setVer(v => ({ ...v, merge: false })); setMsg?.('Back to separate sets (Version A, B…).'); return }
    mergeNow = true; setVer(v => ({ ...v, merge: true })); setShowTools(true); setSection(label)
    const m = mergedOf(testNo, label)
    setMsg?.(`🔗 Merged: ${m.groups.map(g => `${fullName(g.by)} ${g.count}`).join(' + ')} = ${m.items.length} questions in one paper${m.groups.some(g => g.dropped) ? ` (${m.groups.reduce((a, g) => a + g.dropped, 0)} repeat(s) left out)` : ''}.${cleared ? '' : ' Preview and print need Paper access.'}`)
    if (cleared) previewDoc(testNo, false)
  }
  // A setter's answer key (no Paper access needed): the answers of their own section(s); from the test date on, the whole test's key.
  const myKey = t => isPractice ? { sections: [], full: false } : setterKeyScope({ mine: live(t).filter(s => settersOf(t, s.label).some(isMe)).map(s => s.label), all: printLive(t).map(s => s.label), testDate: dateOf(t) || '', today })
  const setterKey = t => {
    const sc = myKey(t)
    if (!sc.sections.length) return setMsg('🔒 Only a setter of this test can see its answer key here.')
    if (!sc.sections.some(l => get(t, l).length)) return setMsg('❌ No questions uploaded in your section yet.')
    keyOnly = sc.sections
    try {
      const title = docTitle(t, true) + (sc.full ? '' : ' — ' + sc.sections.join(', '))
      audit('view_key_setter', `${series}:${t}`, { sections: sc.sections, full: sc.full })
      setPreview({ html: shell(allBodies(t, true), title, false), title, t, key: true })
    } finally { keyOnly = null }
  }
  // 📖 A setter's own questions as a printed book: GNSI logo cover, the questions in the two-column exam-book style, then their
  // answer key. Only the setter of a section (never other staff) — printing stays switched off for everything else.
  const mySections = t => live(t).filter(s => settersOf(t, s.label).some(isMe)).map(s => s.label)
  const mineOf = (t, label) => get(t, label).filter(q => q.uploaded_by === myName || isOwnUpload(myName, q.uploaded_by, staffNames))
  const setterBook = t => {
    const secs0 = mySections(t)
    if (!secs0.length) return setMsg('🔒 Only the setter of a section can print its questions.')
    const n = secs0.reduce((a, l) => a + mineOf(t, l).length, 0)
    if (!n) return setMsg('❌ You have not uploaded any questions in your section yet.')
    const gnsiLogo = `${location.origin}/gnsi-logo-top.webp`, mark = `${location.origin}/gnsi-mark.webp`
    const id = `${cfg.prefix}-${String(t).padStart(2, '0')}${series === 'practice' ? ` (for PMT-${String(t).padStart(2, '0')})` : ''}`
    const date = cfg.tests.find(x => x.no === t)?.date
    const secTitles = secs0.map(l => cfg.sections.find(x => x.label === l)?.title || l)
    const who = fullName(myName) || myName
    let qBody, kBody
    keyOnly = secs0; ownBook = mineOf
    try { qBody = bookBody(t, false, 0, false); kBody = bookBody(t, true, 0, false) } finally { keyOnly = null; ownBook = null }
    const cover = `<div class="sbk-cover"><img class="sbk-logo" src="${esc(gnsiLogo)}" alt="GNSI" onerror="this.src='${esc(mark)}'">
<div class="sbk-inst">${esc(instName)}</div><div class="sbk-tag">${esc(brand.tagline || 'Excellence in Guidance')}</div>
<div class="sbk-title">QUESTION BOOK</div><div class="sbk-sub">${esc(paperName)} 2027 · ${esc(id)}</div>
<div class="sbk-sec">${secTitles.map(esc).join(' · ')}</div>
<div class="sbk-tiles"><div><b>${n}</b><span>Questions</span></div><div><b>${esc(who)}</b><span>Question setter</span></div>${date ? `<div><b>${esc(fmtShort(date))}</b><span>Test date</span></div>` : ''}</div>
<div class="sbk-conf">CONFIDENTIAL · FOR THE SETTER'S OWN USE · NOT TO BE SHARED BEFORE THE TEST</div></div>`
    const bookShell = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(`${id} · ${secTitles.join(', ')} · Question book`)}</title><style>${bookCss}${figCss}${brandCss}
.sbk-cover{min-height:255mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:4mm;font-family:${F};page-break-after:always}
.sbk-logo{max-width:120mm;max-height:42mm;object-fit:contain}.sbk-inst{font:800 20pt ${F};color:#132a4f}.sbk-tag{font:600 11pt ${F};color:#8a6a1c;letter-spacing:.08em}
.sbk-title{margin-top:10mm;padding:5mm 18mm;border-radius:6mm;background:linear-gradient(160deg,#16243d,#0b1424);color:#fff;font:800 30pt ${F};letter-spacing:.08em;border-bottom:2mm solid #c9a24a;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sbk-sub{font:800 15pt ${F};color:#132a4f}.sbk-sec{font:700 13pt ${F};color:#333;padding:2mm 8mm;border:1.4pt solid #132a4f;border-radius:3mm}
.sbk-tiles{display:flex;gap:4mm;margin-top:6mm}.sbk-tiles div{padding:3mm 6mm;border:.8pt solid #dde3ee;border-left:2mm solid #132a4f;border-radius:3mm;text-align:left}.sbk-tiles b{display:block;font:800 13pt ${F}}.sbk-tiles span{font:600 8.5pt ${F};color:#5d6b82;text-transform:uppercase;letter-spacing:.06em}
.sbk-conf{margin-top:10mm;font:800 9.5pt ${F};color:#8a1c1c;letter-spacing:.08em}
.sbk-run{display:flex;align-items:center;gap:3mm;border-bottom:1.2pt solid #132a4f;padding-bottom:1.5mm;margin-bottom:3mm;font:700 9pt ${F};color:#132a4f}.sbk-run img{height:8mm}
.sbk-key{page-break-before:always}</style></head><body>${cover}
<div class="sbk-run"><img src="${esc(mark)}" alt=""><span>${esc(instName)} · ${esc(id)} · ${secTitles.map(esc).join(', ')} · set by ${esc(who)}</span></div>${qBody}
<div class="sbk-key"><div class="sbk-run"><img src="${esc(mark)}" alt=""><span>Answer key · ${esc(id)} · ${secTitles.map(esc).join(', ')}</span></div>${kBody}</div>
<script>window.onload=function(){setTimeout(function(){window.print()},500)}</script></body></html>`
    audit('print_setter_book', `${series}:${t}`, { sections: secs0, questions: n })
    withPrintAllowed(() => { const w = window.open('', '_blank'); if (!w) { setMsg('❌ Allow pop-ups to print'); return } w.document.write(bookShell); w.document.close() })
  }
  // Word (.docx): the paper (or the answer key) as a real Word file — letterhead, sections, questions, figures, sets one after another.
  const exportWord = async (t, key, o = {}) => {
    if (!cleared) return noClearance()
    if (!ready0(t)) return
    if (!key && !okToPrint(t)) return
    try {
      const { buildPaperDocx } = await import('./lib/questionsDocx'), { downloadDocx } = await import('./lib/missionSainikDocx'), { watermarkImage } = await import('./lib/docxWatermark')
      const card = q => { const op = q.opts ? Object.fromEntries(q.opts.map((x, i) => ['abcd'[i], x.text])) : { a: q.option_a, b: q.option_b, c: q.option_c, d: q.option_d }; return { no: q.no, question: q.question, ...op, ans: q.answer, topic: q.topic, level: q.difficulty, exp: q.explanation, image: q.image_data, passage: q.passage, head: q.head ? fullName(q.head) : '' } }
      const sets = nSets(), count = {}, groups = Array.from({ length: sets }, (_, i) => {
        const secs = assemble(t, i); count.n = (count.n || 0) + secs.reduce((a, x) => a + x.items.length, 0)
        return { heading: mergeNow ? 'ALL TEACHERS' : sets > 1 ? `SET ${SET_LETTERS[i]}` : '', sections: secs.map(x => ({ title: `${x.title} · Q${x.from}–Q${lastNo(x)}${key ? '' : ` — ${x.q} question(s)${cfg.noMarks ? '' : ' × ' + x.marks + ' mark(s)'}`}`, items: x.items.map(card) })) }
      })
      const secs0 = assemble(t, 0), date = cfg.tests.find(x => x.no === t)?.date, idTxt = `${cfg.prefix}-${String(t).padStart(2, '0')}`
      const notes = []; const need = qTotal(t, secs0) * sets
      if (count.n < need) notes.push(`DRAFT — ${count.n} of ${need} questions uploaded so far.`)
      if (!live(t).every(x => signoff(t, x.label))) notes.push('NOT FULLY VERIFIED — some sections have no verification sign-off.')
      notes.push('All questions are confidential until the test is held.')
      const showAnswers = !!o.answers && !key
      const blob = await buildPaperDocx({
        title: docTitle(t, key) + (showAnswers ? ' with answers' : ''), key: !!key,
        letterhead: [instName, brand.tagline, `Mission Sainik 2027 · ${paperName}${key ? ' · ANSWER KEY (CONFIDENTIAL)' : ''}`].filter(Boolean),
        meta: [idTxt + (date ? ' · ' + fmtShort(date) : ''), cfg.noMarks ? '' : `Marks: ${secs0.reduce((a, x) => a + x.q * x.marks, 0)}`, cfg.noMarks ? '' : `Time: ${cfg.duration}`].filter(Boolean).join('     '),
        note: 'Each question has four options. Choose the one correct answer and darken the bubble on the OMR sheet. There is no negative marking.',
        groups, showAns: showAnswers, notes, pageBorder: pc.border || 'none', watermarkPng: brand.watermark?.trim() ? watermarkImage(brand.watermark.trim()) : '',
        style: { font: 'Times New Roman', size: 11, cols: pc.columns > 1 && !key ? 2 : 1, margin: 'narrow', align: 'left', opts: 'auto', pageNum: 'full', header: `${paperName.toUpperCase()}  ●●  MISSION SAINIK 2027`, },
        footer: brand.footer || institute?.name || '',
      })
      downloadDocx(docTitle(t, key).replace(/\s+/g, '_') + (showAnswers ? '_with_answers' : ''), blob)
      audit('export_word', `${series}:${t}`, { key, docx: true, answers: showAnswers })
    } catch (e) { setMsg('❌ Could not make the Word file: ' + (e?.message || e)) }
  }
  const printOmr = (t, students = []) => {
    if (!cleared) return noClearance()
    if (blocked(t)) return setMsg('🔒 Locked until the test date (embargo).')
    const w = window.open('', '_blank'); if (!w) return setMsg('❌ Allow pop-ups to print')
    const total = mergeNow ? assemble(t).reduce((n, x) => n + x.items.length, 0) || totalQ(t) : totalQ(t)   // a merged paper is longer than one set
    const day = cfg.tests.find(x => x.no === t)?.date, stamp = day ? new Date(day + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : ''
    const secs = mergeNow ? [{ label: 'Questions', q: total }] : cfg.sections.map(x => ({ label: x.label, q: x.q }))
    const heads = { pre: ['GUIDANCE PRE MOCK TEST SERIES OMR SHEET FOR SAINIK', 'PRE MOCK TEST NO.'], mega: ['GUIDANCE MEGA MOCK TEST SERIES OMR SHEET FOR SAINIK', 'MEGA MOCK TEST NO.'], daily: ['GUIDANCE DAILY CLASS TEST OMR SHEET FOR SAINIK', 'TEST NO.'], practice: ['GUIDANCE PRACTICE MAKER OMR SHEET FOR SAINIK', 'TEST NO.'] }[series] || ['GUIDANCE OMR SHEET FOR SAINIK', 'TEST NO.']
    w.document.write(omrSheetsHtml({ headline: heads[0], testLabel: heads[1], testCount: cfg.tests.length, testNo: t, title: [docTitle(t, false).replace(' Question Paper', ''), stamp].filter(Boolean).join(' · '), institute: institute?.name || '', sections: secs, setLabel: nSets() > 1 ? '____' : '' }, students))
    w.document.close()
    audit(students.length ? 'print_omr_students' : 'print_omr', `${series}:${t}`, students.length ? { sheets: students.length } : null)
  }
  // ── Portable question bank (JSON): back up, share between institutes, reuse in another series ──
  const bankRows = scope => {
    const out = []
    const tests = scope === 'all' ? cfg.tests : cfg.tests.filter(t => t.no === testNo)
    tests.forEach(t => cfg.sections.forEach(sc => {
      if (scope === 'section' && !(t.no === testNo && sc.label === section)) return
      get(t.no, sc.label).forEach(q => out.push({ test_no: t.no, section: sc.label, question: q.question, option_a: q.option_a, option_b: q.option_b, option_c: q.option_c, option_d: q.option_d, answer: q.answer, explanation: q.explanation || '', topic: q.topic || '', difficulty: q.difficulty || null, ...(q.passage ? { passage: q.passage } : {}) }))
    }))
    return out
  }
  const exportBank = scope => {
    if (!cleared) return noClearance()
    if (embargo && !isAdmin) return setMsg('🔒 Bank export is locked until the test dates (embargo).')
    if (!isAdmin && (scope !== 'section' || !canEdit(testNo, section))) return setMsg('🔒 Staff can export only their own section. Ask an admin for a full export.')
    const list = bankRows(scope)
    if (!list.length) return setMsg('❌ Nothing to export here yet.')
    const data = { format: 'gnsi-qbank', version: 1, series, institute: instName, exported_at: new Date().toISOString(), count: list.length, questions: list }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = `QBank_${series}_${scope === 'all' ? 'all' : scope === 'test' ? tid(testNo) : tid(testNo) + '_' + sec.short}.json`.replace(/\s+/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000)
    audit('bank_export', `${series}:${scope}`, { count: list.length }); setMsg(`✅ ${list.length} question(s) exported`)
  }
  // Computer staff import FOR setters: each question goes under a setter of its own test and section (the file's own "uploaded_by" if it names one of them,
  // else the setter chosen above for the open section, else the first allotted setter). Everyone else is stamped by the database.
  const setterForImport = (t, sc, q) => {
    const names = [...new Set(settersOf(t, sc))]
    const pick = names.find(n => q.uploaded_by && matchesOne(q.uploaded_by, n, staffNames)) || (t === testNo && sc === section && forSetter) || names[0]
    return pick ? (staffMatching(pick, staffNames)[0] || pick) : ''
  }
  const importBank = async e => {
    const file = e.target.files?.[0]; e.target.value = ''
    if (!file) return
    let data
    try { data = JSON.parse(await file.text()) } catch { return setMsg('❌ That file is not valid JSON.') }
    if (data?.format !== 'gnsi-qbank' || !Array.isArray(data.questions)) return setMsg('❌ Not a question-bank file (expected format “gnsi-qbank”).')
    const ok = x => x && String(x.question || '').trim() && ['option_a', 'option_b', 'option_c', 'option_d'].every(k => String(x[k] || '').trim()) && (x.series === 'practice' && !x.answer || /^[A-D]$/i.test(String(x.answer || '')))
    const list = data.questions.filter(ok)
    if (!list.length) return setMsg('❌ No valid questions in the file.')
    if (list.length > 600) return setMsg('❌ Import at most 600 questions at a time.')
    const places = new Set(list.map(q => `${q.test_no}|${q.section}`))
    const keep = places.size > 1 && window.confirm(`The file has ${list.length} questions from ${places.size} places.\n\nOK = keep their original test and section.\nCancel = add all of them to ${tid(testNo)} · ${section}.`)
    const seen = new Map(), others = new Map(), added = {}, rows = [], extraRows = [], poolAll = []; let dupes = 0, denied = 0, offChap = 0
    for (const q of list) {
      const t = keep ? Number(q.test_no) : testNo, sc = keep ? q.section : section
      if (!cfg.tests.some(x => x.no === t) || !cfg.sections.some(x => x.label === sc)) { denied++; continue }
      if (!canUpload(t, sc)) { denied++; continue }
      let planTopic
      if (chapterRule) {   // Pre Mock: only the one planned chapter of that test and section
        const pl = chaptersOf(t, sc)
        if (pl.length > 1) { offChap++; continue }
        if (pl.length) { planTopic = matchChapter(pl, q.topic); if (!planTopic) { offChap++; continue } }
      }
      const key = `${t}|${sc}`
      if (!seen.has(key)) { seen.set(key, new Set(get(t, sc).map(dupKey))); poolAll.push(...get(t, sc)) }
      const set = seen.get(key), n = dupKey(q)
      if (set.has(n)) { dupes++; continue }
      if (chapterRule) { if (!others.has(key)) { const o = await otherSeriesTexts(t, sc); others.set(key, o); poolAll.push(...o.rows) } if (others.get(key).texts.has(n)) { dupes++; continue } }
      set.add(n)
      const row = { question: String(q.question).trim(), option_a: String(q.option_a).trim(), option_b: String(q.option_b).trim(), option_c: String(q.option_c).trim(), option_d: String(q.option_d).trim(), answer: q.answer ? String(q.answer).toUpperCase() : null, explanation: q.explanation || '', topic: planTopic || q.topic || '', difficulty: ['Easy', 'Medium', 'Hard'].includes(q.difficulty) ? q.difficulty : null, ...(q.passage ? { passage: String(q.passage) } : {}), series, test_no: t, section: sc, uploaded_by: currentUser?.name || '' }
      const upBy = isComputer ? setterForImport(t, sc, q) : (currentUser?.name || '')
      if (isComputer) row.uploaded_by = upBy
      const capHere = cfg.sections.find(x => x.label === sc)?.q || 25
      const haveHere = (byVersion ? get(t, sc).filter(x => x.uploaded_by === upBy) : get(t, sc)).length + (added[key] || 0)
      if (strictPlan && haveHere >= capHere) extraRows.push({ ...row, series: 'practice' })   // the paper is full: it goes to that test's practice set
      else { rows.push(row); added[key] = (added[key] || 0) + 1 }
    }
    if (!rows.length && !extraRows.length) return setMsg(`❌ Nothing imported — ${dupes} duplicate(s), ${denied} not allowed or not matching this series${offChap ? `, ${offChap} not on the planned chapter` : ''}.`)
    const nearImp = findNear([...rows, ...extraRows], poolAll)
    if (!window.confirm(`Import ${rows.length} question(s)?${nearImp.length ? `\n${nearImp.length} may be reworded copies of questions already set (they are imported anyway; check them afterwards).` : ''}${extraRows.length ? `\n${extraRows.length} more do not fit (the paper holds only ${25} per section) and go to the practice set of their test.` : ''}${dupes ? `\n${dupes} duplicate(s) will be skipped.` : ''}${denied ? `\n${denied} not allowed here will be skipped.` : ''}${offChap ? `\n${offChap} not on the planned chapter of their test will be skipped.` : ''}`)) return
    setBusy(true)
    const { error } = await supabase.from(TABLE).insert([...rows, ...extraRows])
    setBusy(false)
    if (error) return setMsg('❌ ' + error.message + (/passage|image_data/.test(error.message) ? ' (run migration 20261211 for passages)' : ''))
    audit('bank_import', series, { ...(isComputer ? { on_behalf_of: [...new Set([...rows, ...extraRows].map(r => r.uploaded_by))] } : {}), count: rows.length, to_practice: extraRows.length, dupes, denied, off_chapter: offChap, keep })
    for (const key of seen.keys()) { const [t, sc] = key.split('|'); await clearSignoff(Number(t), sc) }
    setMsg(`✅ ${rows.length} question(s) imported${dupes ? ` · ${dupes} duplicate(s) skipped` : ''}`); load()
  }
  const downloadTemplate = () => { const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv' })); const a = document.createElement('a'); a.href = url; a.download = 'Mission_Sainik_questions_template.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000) }
  // Bulk actions on the ticked questions of the current section
  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  const moveSelected = async copy => {
    const rowsSel = secList.filter(q => picked.includes(q.id) && (copy || canModify(q))); if (!rowsSel.length) return
    const tt = Number(moveTo.test || testNo), ss = moveTo.section || section
    if (!canUpload(tt, ss)) return setMsg(setterOnly ? uploadDeniedMsg(tt, ss) : '❌ Only the target section’s setter or an admin can add questions there.')
    if (tt === testNo && ss === section) return setMsg('❌ Choose a different test or section.')
    if (chapterRule) {
      const pl = chaptersOf(tt, ss)
      if (planState(pl) === 'multi') return setMsg(`❌ ${tid(tt)} · ${ss} lists ${pl.length} chapters in the Syllabus Plan; keep just one first.`)
      const off = offPlan(rowsSel, pl)
      if (off.length) return setMsg(`❌ ${tid(tt)} · ${ss} is planned for “${pl[0]}”. ${off.length} of the selected question${off.length === 1 ? ' is' : 's are'} on a different chapter, so ${off.length === 1 ? 'it' : 'they'} cannot go there.`)
    }
    if (strictPlan) {   // Pre Mock: the target section holds 25 (per teacher while several sets are on)
      const cap = cfg.sections.find(x => x.label === ss)?.q || 25
      const have = (byVersion ? get(tt, ss).filter(x => x.uploaded_by === (currentUser?.name || '')) : get(tt, ss)).length
      if (have + rowsSel.length > cap) return setMsg(`❌ ${tid(tt)} · ${ss} holds ${cap} and already has ${have}. It has room for ${Math.max(0, cap - have)} more.`)
    }
    if (chapterRule) {
      const other = await otherSeriesTexts(tt, ss), clash = rowsSel.filter(q => other.texts.has(dupKey(q)))
      if (clash.length) return setMsg(`❌ ${clash.length} of these ${clash.length === 1 ? 'is' : 'are'} already in the ${otherName} for ${tid(tt)} · ${ss}.`)
    }
    const nq = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim()
    const haveTxt = new Set(get(tt, ss).map(x => nq(x.question)))
    const dup = rowsSel.filter(q => haveTxt.has(nq(q.question)))
    if (dup.length) return setMsg(`❌ ${dup.length} of these ${dup.length === 1 ? 'is' : 'are'} already in ${tid(tt)} · ${ss}, e.g. “${dup[0].question.slice(0, 50)}”. Untick ${dup.length === 1 ? 'it' : 'them'} first.`)
    if (!window.confirm(`${copy ? 'Copy' : 'Move'} ${rowsSel.length} question(s) to ${tid(tt)} · ${ss}?`)) return
    let error
    if (copy) ({ error } = await supabase.from(TABLE).insert(rowsSel.map(({ id, created_at, deleted_at, deleted_by, in_paper, in_paper_by, ...r }) => ({ ...r, test_no: tt, section: ss, uploaded_by: currentUser?.name || '' }))))  // eslint-disable-line no-unused-vars
    else ({ error } = await supabase.from(TABLE).update({ test_no: tt, section: ss }).in('id', rowsSel.map(q => q.id)))
    if (error) return setMsg('❌ ' + error.message)
    audit(copy ? 'copy_questions' : 'move_questions', `${series}:${testNo}:${section}`, { to: `${tt}:${ss}`, count: rowsSel.length })
    await clearSignoff(tt, ss); await clearSignoff(testNo, section); setPicked([]); setMsg(`✅ ${copy ? 'Copied' : 'Moved'} ${rowsSel.length} question(s)`); load()
  }
  const deletePicked = async () => {
    const ids = picked.filter(id => secList.some(q => q.id === id && canModify(q))); if (!ids.length || !canEdit(testNo, section)) return
    if (!window.confirm(`Delete ${ids.length} selected question(s)?${soft ? ' They go to the recycle bin.' : ''}`)) return
    await removeRows(x => x.in('id', ids), `${series}:${testNo}:${section}`, ids.length); setPicked([])
  }
  // Admin: choose the best questions when several teachers have set the same paper / set.
  const savePicks = async (ids, on, label) => {
    if (!isAdmin || !ids.length) return
    const { error } = await supabase.from(TABLE).update({ in_paper: on, in_paper_by: on ? (currentUser?.name || '') : null }).in('id', ids)
    if (error) return setMsg('❌ ' + error.message + ' (run supabase/migrations/20261219_mission_sainik_question_pick.sql)')
    audit('question_pick', `${series}:${testNo}:${section}`, { ids: ids.length, on, how: label }); await load()
  }
  const toggleInPaper = q => savePicks([q.id], !q.in_paper, 'toggle')
  const pickFirst = () => { const list = get(testNo, section), keep = new Set(list.slice(0, sec.q).map(x => x.id)); const clear = list.filter(x => x.in_paper && !keep.has(x.id)).map(x => x.id); return savePicks(list.filter(x => keep.has(x.id) && !x.in_paper).map(x => x.id), true, 'first').then(() => clear.length && savePicks(clear, false, 'first-clear')) }
  const clearPicks = () => savePicks(get(testNo, section).filter(x => x.in_paper).map(x => x.id), false, 'clear')
  // Practice bank: print one version per teacher's set (up to 4) so students get different flavours; the admin can still change it in Paper tools.
  const flavourCount = byVersion ? Math.max(1, ...live(testNo).map(x => flavours(setRows(testNo, x.label), x.q).filter(f => f.complete).length)) : 1
  useEffect(() => { if (byVersion && flavourCount > 1) setVer(v => (v.sets < Math.min(4, flavourCount) ? { ...v, sets: Math.min(4, flavourCount) } : v)) }, [byVersion, flavourCount, testNo]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!isMobile || typeof IntersectionObserver === 'undefined') return undefined
    const el = document.getElementById('msb-editor'); if (!el) return undefined
    const io = new IntersectionObserver(([e]) => setEditorInView(e.isIntersecting), { rootMargin: '-30% 0px -15% 0px', threshold: 0 })   // "on screen" = reaches the middle of the screen
    io.observe(el)
    return () => io.disconnect()
  }, [isMobile, testNo, section, addMode])
  const secStatus = (t, s) => { if (byVersion) return flavourStatus(setRows(t, s.label), s.q); const n = get(t, s.label).length; return n >= s.q ? 'ok' : n ? 'part' : 'none' }
  const sec = cfg.sections.find(s => s.label === section)
  const secList = get(testNo, sec.label)
  const mayEdit = canEdit(testNo, sec.label)
  const pickInfo = pickSummary(secList, sec.q), contribs = contributors(secList, sec.q)
  const usedList = usedQuestions(secList, sec.q), usedIds = new Set(usedList.map(x => x.id))
  const multiTeachers = contribs.length > 1
  const myName = currentUser?.name || ''
  // Practice: every practice teacher sets questions for EVERY test. Which tests has this teacher finished (all their subjects)?
  const mySecs = series === 'practice' ? cfg.sections.filter(x => settersOf(testNo, x.label).some(isMe)) : []
  const myDone = t => mySecs.length > 0 && mySecs.every(x => get(t, x.label).filter(q => q.uploaded_by === myName).length >= x.q)
  const myDoneN = mySecs.length ? cfg.tests.filter(t => myDone(t.no)).length : 0
  const chapters = chaptersOf(testNo, sec.label)
  // Practice, admin: questions saved in the old "Set 1–3" days sit on the wrong test. Each moves to the test whose planned chapter is its own topic,
  // but only when exactly ONE test has that chapter (a chapter used by two tests is ambiguous, so it is left for a person to decide).
  const refile = (() => {
    const out = { by: {}, n: 0, amb: 0 }
    if (series !== 'practice' || !isAdmin) return out
    qs.filter(q => q.section === section).forEach(q => {
      if (!String(q.topic || '').trim() || matchChapter(chaptersOf(q.test_no, section), q.topic)) return
      const tg = cfg.tests.filter(t => matchChapter(chaptersOf(t.no, section), q.topic))
      if (tg.length === 1) { (out.by[tg[0].no] = out.by[tg[0].no] || []).push(q); out.n++ } else out.amb++
    })
    return out
  })()
  const refileNow = async () => {
    if (!refile.n || !isAdmin) return
    if (!window.confirm(`Move ${refile.n} question${refile.n === 1 ? '' : 's'} of ${section} to the test whose planned chapter they are on?${refile.amb ? `\n\n${refile.amb} more are on a chapter used by several tests, or have none; they stay where they are.` : ''}\n\nVerification of the tests involved is reset.`)) return
    for (const [t, list] of Object.entries(refile.by)) {
      const { error } = await supabase.from(TABLE).update({ test_no: Number(t) }).in('id', list.map(q => q.id))
      if (error) return setMsg('❌ ' + error.message)
      await clearSignoff(Number(t), section)
    }
    for (const t of new Set(Object.values(refile.by).flat().map(q => q.test_no))) await clearSignoff(t, section)
    audit('refile_practice', `practice:${section}`, { moved: refile.n, left: refile.amb, moves: Object.entries(refile.by).flatMap(([to, l]) => l.map(q => [q.id, q.test_no, Number(to)])).slice(0, 500) })   // ids and old tests, so it can be undone
    setMsg(`✅ ${refile.n} question${refile.n === 1 ? '' : 's'} moved to the right test${refile.amb ? ` · ${refile.amb} left for you to decide` : ''}`); load()
  }
  const offList = chapterRule && chapters.length === 1 ? offPlan(secList, chapters) : []   // questions here that are not on the planned chapter
  const normT = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim()
  const chapterCount = ch => secList.filter(q => normT(q.topic) === normT(ch)).length
  const untagged = chapters.length ? secList.filter(q => !chapters.some(ch => normT(ch) === normT(q.topic))).length : 0
  const flav = flavours(setRows(testNo, sec.label), sec.q)
  const secHue = SUBJ_HUE[sec.key] || Object.values(SUBJ_HUE)[Math.max(0, cfg.sections.indexOf(sec)) % 6]
  const myCount = byVersion ? secList.filter(x => x.uploaded_by === myName).length : secList.length   // what the logged-in teacher has set in this practice section
  const mayAddTo = asked ? [] : live(testNo).map(s => s.label).filter(s => canUpload(testNo, s))
  const mayAdd = canUpload(testNo, sec.label)   // may add questions (setter only on Pre Mock, Mock and Practice)
  const overview = !mayAdd || (!isComputer && byVersion && myCount === 0 && secList.length > 0 && !settersOf(testNo, section).some(isMe))   // an admin / verifier looking at the section, not a setter with a set of their own
  // Practice: several teachers share a subject; each previews only their own set (the admin, desk and verifier see all).
  const ownOnly = isPractice && !(isAdmin || isComputer || cleared || verifiersOf(testNo, section).some(isMe))
  // The recycle bin shows only what you could see before it was deleted (your sections; in the Practice Maker, your own set).
  const binSeen = (bin || []).filter(q => canPreview(q.test_no, q.section) && (!(isPractice && !(isAdmin || isComputer || cleared || verifiersOf(q.test_no, q.section).some(isMe))) || q.uploaded_by === myName || isOwnUpload(myName, q.uploaded_by, staffNames)))
  const listShown = (() => { const at = new Map(secList.map((q, i) => [q.id, i])); return filterQuestions(secList, qf, { offIds: new Set(offList.map(q => q.id)) }).filter(q => !ownOnly || q.uploaded_by === myName || isOwnUpload(myName, q.uploaded_by, staffNames)).map(q => ({ q, i: at.get(q.id) })) })()
  const limN = lim.k === `${testNo}|${section}|${qKey}` ? lim.n : 10
  const ready = testReady(testNo)
  const health = paperHealth(live(testNo).map(x => ({ label: x.label, q: x.q, items: get(testNo, x.label) })), qs, testNo)
  const lvl = { Easy: 0, Medium: 0, Hard: 0 }; secList.forEach(q => { if (lvl[q.difficulty] != null) lvl[q.difficulty]++ })

  const jump = id => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const stepTest = d => { const i = cfg.tests.findIndex(t => t.no === testNo); const n = cfg.tests[i + d]; if (n) setTestNo(n.no) }
  const msbCss = MATH_CSS + MSB_CSS
  const nextMine = (() => { for (const t of cfg.tests) for (const s of live(t.no)) if (mineAt(t.no, s) && get(t.no, s.label).length < s.q) return { t: t.no, s }; return null })()
  return (
    <div className="msb">
      {smart && <MissionSainikSmartPick items={smart.items} max={smart.max} hasPyq={smart.hasPyq} label={`${tid(testNo)} · ${section}`} isMobile={isMobile} onConfirm={sel => { smart.resolve(sel); setSmart(null) }} onCancel={() => { smart.resolve(null); setSmart(null) }} />}
      <style>{msbCss}</style>
      <FailureCard who={currentUser?.name} where="Sainik builder" message={failure} onClose={() => setFailure('')} />
      {mayAddTo.length > 0 && <UploadStartDialog sections={mayAddTo} initial={section} onClose={() => setAsked(true)}
        onPick={(label, type) => { setAsked(true); setSection(label); pickType(type) }} />}
      {setup && <div style={{ padding: 12, marginBottom: 12, borderRadius: 12, background: PX.warnBg, color: PX.warn, fontSize: 13 }}>Run <b>supabase/migrations/20261206_mission_sainik_questions.sql</b> in Supabase to enable the builders.</div>}
      <div className="msb-wrap">
        <div className={'msb-hero' + (ready ? ' ready' : '')}>
          <div className="l">
            <div className="k">{isPractice ? 'Practice Maker · practice sets, not Pre Mock tests' : `${cfg.name} ${cfg.noun === 'Set' ? 'bank' : 'builder'}`}</div>
            <h2>{tid(testNo)}{ready && <span className="rd"><Icon name="check" size={14} stroke={2.6} />Ready to print</span>}</h2>
            <div className="chips">
              {(dateOf(testNo) || planDate(testNo)) && <span className="ch"><Icon name="schedule" size={15} />{series === 'practice' ? 'Test on ' : ''}{new Date((dateOf(testNo) || planDate(testNo)) + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>}
              {(dateOf(testNo) || planDate(testNo)) && today && (() => { const d = Math.round((new Date((dateOf(testNo) || planDate(testNo)) + 'T00:00:00') - new Date(today + 'T00:00:00')) / 864e5); return <span className={'ch' + (d >= 0 && d <= 3 ? ' hot' : '')}><Icon name="clock" size={15} />{d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d > 0 ? `In ${d} days` : `${-d} day${d === -1 ? '' : 's'} ago`}</span> })()}
              <span className="ch"><Icon name="practice" size={15} />{live(testNo).length} {cfg.noun === 'Set' ? 'subjects' : 'sections'}</span>
              {series === 'practice' && mySecs.length > 0 && <span className={'ch' + (myDoneN === cfg.tests.length ? '' : ' hot')} title="Practice teachers set questions for every test"><Icon name="check" size={15} stroke={2.4} />You: {myDoneN} of {cfg.tests.length} tests done</span>}
            </div>
            {cleared && <div className="acts">
              {(!embargo || isAdmin) && <button type="button" onClick={exportCsv}><Icon name="upload" size={16} style={{ transform: 'rotate(180deg)' }} />Export bank</button>}
              <button type="button" onClick={() => previewDoc(testNo, false)} title="Preview the paper, edit it in the paper editor, then print or export"><Icon name="print" size={16} />Question paper</button>
              <button type="button" className="gold" onClick={() => previewDoc(testNo, true)} title="Preview the answer key, edit it in the paper editor, then print or export"><Icon name="certs" size={16} />Answer key</button>
              {(!embargo || isAdmin) && <>
                <button type="button" onClick={() => exportWord(testNo, false)} title="The question paper as a Word (.docx) file"><Icon name="print" size={16} />Paper .docx</button>
                <button type="button" onClick={() => exportWord(testNo, true)} title="The answer key as a Word (.docx) file"><Icon name="certs" size={16} />Key .docx</button>
                <button type="button" onClick={() => exportWord(testNo, false, { answers: true })} title="Every question of this test with its answer, as a Word (.docx) file"><Icon name="upload" size={16} style={{ transform: 'rotate(180deg)' }} />Bank .docx</button>
              </>}
            </div>}
            {mySections(testNo).length > 0 && <div className="acts">
              <button type="button" onClick={() => setterBook(testNo)} title="Print the questions you set, as a book with the GNSI logo (cover, questions in two columns, your answer key)"><Icon name="print" size={16} />📖 Print my questions (book)</button>
            </div>}
            {!cleared && myKey(testNo).sections.length > 0 && <div className="acts">
              <button type="button" className="gold" onClick={() => setterKey(testNo)} title="The answers of the questions you set for this test"><Icon name="certs" size={16} />Answer key</button>
              <span style={{ alignSelf: 'center', fontSize: 12, opacity: 0.85 }}>{setterKeyNote({ ...myKey(testNo), testDate: dateOf(testNo) || '' }, fmtShort)}</span>
            </div>}
          </div>
          <div className="r" role="img" aria-label={`${testCount(testNo)} of ${totalQ(testNo)} questions uploaded`}>
            {(() => { const n = testCount(testNo), tot = totalQ(testNo), pct = tot ? Math.min(100, (n / tot) * 100) : 0, R = 52, C = 2 * Math.PI * R; return (
              <div className="ring"><svg width="132" height="132" viewBox="0 0 132 132" style={{ transform: 'rotate(-90deg)' }}>
                <circle cx="66" cy="66" r={R} fill="none" stroke="rgba(255,255,255,.16)" strokeWidth="11" />
                <circle cx="66" cy="66" r={R} fill="none" stroke="url(#msbg)" strokeWidth="11" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct / 100)} style={{ transition: 'stroke-dashoffset .9s ease' }} />
                <defs><linearGradient id="msbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#b8923a" /><stop offset="1" stopColor="#f6e3a8" /></linearGradient></defs></svg>
                <div className="c"><b>{n}</b><span>of {tot}</span></div></div>) })()}
            <div className="cap">questions in</div>
          </div>
        </div>
        {isMobile && showAll && (
          <div className="msb-strip" data-ti-skip role="tablist" aria-label={cfg.noun === 'Set' ? 'Choose a set' : 'Choose a test'} style={{ padding: '12px 12px 4px' }}>
            {cfg.tests.map(t => {
              const n = testCount(t.no), tot = totalQ(t.no), done = testReady(t.no)
              return (
                <button key={t.no} type="button" role="tab" aria-selected={t.no === testNo} className={'msb-chip' + (t.no === testNo ? ' on' : '')} onClick={() => setTestNo(t.no)} ref={el => { if (el && t.no === testNo) el.scrollIntoView?.({ inline: 'center', block: 'nearest' }) }}>
                  <div style={{ fontWeight: 800, color: PX.navy, fontSize: 14 }}>{tid(t.no)}</div>
                  <div style={{ fontSize: 11, color: PX.sub }}>{t.date ? fmtShort(t.date) : cfg.noun === 'Set' ? 'one set per subject' : ' '}</div>
                  <div style={{ height: 5, borderRadius: 99, background: '#f1ede3', margin: '6px 0 3px', overflow: 'hidden' }}><div style={{ width: Math.min(100, tot ? (n / tot) * 100 : 0) + '%', height: '100%', background: done ? PX.ok : PX.gold }} /></div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: done ? PX.ok : PX.sub }}>{done ? '✓ Ready' : `${n}/${tot}`}</div>
                </button>
              )
            })}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '12px 16px', borderBottom: `1px solid ${PX.line}`, background: PX.tint }}>
          <button type="button" className="px-btn ghost" aria-label={`Previous ${(cfg.noun || 'Test').toLowerCase()}`} disabled={cfg.tests[0].no === testNo} onClick={() => stepTest(-1)} style={{ minWidth: 44 }}>‹</button>
          <select aria-label={`Choose a ${(cfg.noun || 'Test').toLowerCase()}`} value={testNo} onChange={e => setTestNo(Number(e.target.value))} style={{ flex: '1 1 180px', maxWidth: 320, fontWeight: 700 }}>
            {cfg.tests.map(t => <option key={t.no} value={t.no}>{tid(t.no)}{(t.date || t.plan) ? ` · ${fmtShort(t.date || t.plan)}` : ''}{testReady(t.no) ? ' · ready' : ''}{series === 'practice' && myDone(t.no) ? ' · ✓ yours done' : ''}</option>)}
          </select>
          <button type="button" className="px-btn ghost" aria-label={`Next ${(cfg.noun || 'Test').toLowerCase()}`} disabled={cfg.tests[cfg.tests.length - 1].no === testNo} onClick={() => stepTest(1)} style={{ minWidth: 44 }}>›</button>
          <button type="button" className="px-btn ghost" style={{ marginLeft: 'auto' }} aria-pressed={showAll} onClick={() => setShowAll(v => !v)}>{showAll ? `Show present ${(cfg.noun || 'Test').toLowerCase()} only` : `Show all ${cfg.tests.length} ${(cfg.noun || 'Test').toLowerCase()}s`}</button>
        </div>
        {nextMine && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 16px', background: PX.goldBg, borderBottom: `1px solid ${PX.goldLine}` }}>
            <span style={{ flex: '1 1 220px', fontSize: 13, color: PX.ink }}>⭐ <b>Yours:</b> {tid(nextMine.t)} · {nextMine.s.short} — {get(nextMine.t, nextMine.s.label).length}/{nextMine.s.q} questions in</span>
            <button type="button" className="px-btn gold" onClick={() => { setTestNo(nextMine.t); setSection(nextMine.s.label) }}>Continue →</button>
          </div>)}
        {!isMobile && showAll && <table className="px-table" style={{ minWidth: 640 }}>
          <thead><tr><th>{cfg.noun === 'Set' ? 'Set' : 'Test'}</th>{cfg.sections.map(s => <th key={s.label}>{s.short}</th>)}<th>Total</th><th /></tr></thead>
          <tbody>{cfg.tests.filter(t => showAll || t.no === testNo).map(t => (
            <tr key={t.no} style={t.no === testNo ? { background: PX.tint } : undefined}>
              <td><button style={{ all: 'unset', cursor: 'pointer', fontWeight: 700, color: PX.navy }} onClick={() => setTestNo(t.no)}>{tid(t.no)}</button><div style={{ fontSize: 11, color: PX.sub }}>{t.date ? fmtShort(t.date) : ''}</div></td>
              {cfg.sections.map(s => avail(t.no, s) ? <td key={s.label} style={mineAt(t.no, s) ? { boxShadow: `inset 0 0 0 2px ${PX.gold}`, borderRadius: 8 } : undefined} title={mineAt(t.no, s) ? 'Your section' : undefined}><CountPill n={get(t.no, s.label).length} q={s.q} /></td> : <td key={s.label} style={{ color: PX.faint || '#9aa5b8' }}>—</td>)}
              <td><b>{testCount(t.no)}/{totalQ(t.no)}</b></td>
              <td>{testReady(t.no) ? <Pill tone="ok">Ready</Pill> : null}</td>
            </tr>))}
          </tbody>
        </table>}
        <div className="msb-tiles" style={{ padding: isMobile ? '12px' : '16px 18px 18px', '--cols': isMobile ? 2 : live(testNo).length }}>
          {live(testNo).map((s, si) => {
            const n = get(testNo, s.label).length, st = secStatus(testNo, s)
            const ups = [...new Set(get(testNo, s.label).map(q => q.uploaded_by).filter(Boolean))]
            const hue = SUBJ_HUE[s.key] || Object.values(SUBJ_HUE)[si % 6], on = s.label === section
            const verified = !!signoff(testNo, s.label), full = byVersion ? flavourStatus(setRows(testNo, s.label), s.q) === 'ok' : n >= s.q
            const label = byVersion ? (() => { const f = flavours(setRows(testNo, s.label), s.q); return f.length > 1 ? `${f.filter(x => x.complete).length}/${f.length} sets` : `${n}/${s.q}` })() : `${n}/${s.q}`
            const who = ups.length ? ups.map(fullName).join(', ') : settersOf(testNo, s.label).map(fullName).join(', ') || '—'
            // each staff member's share and the combined total, so two setters on one subject can be checked at a glance
            const rowsHere = get(testNo, s.label), assigned = settersOf(testNo, s.label)
            const parts = assigned.map(a => ({ name: a, n: rowsHere.filter(q => matchesOne(q.uploaded_by, a, staffNames)).length }))
            const other = rowsHere.filter(q => !assigned.some(a => matchesOne(q.uploaded_by, a, staffNames)))
            if (other.length) ups.filter(u => !assigned.some(a => matchesOne(u, a, staffNames))).forEach(u => parts.push({ name: u, n: other.filter(q => q.uploaded_by === u).length }))
            const combined = rowsHere.length
            const split = parts.length > 1
            const nFl = byVersion ? flavours(setRows(testNo, s.label), s.q).length : 0   // how many teachers' own sets this subject holds
            return (
              <button key={s.label} type="button" className={'msb-tile' + (on ? ' on' : '')} aria-pressed={on} onClick={() => setSection(s.label)} style={{ '--c': hue }}>
                <div className="top"><span className="mk">{String(s.short).slice(0, 2)}</span><span className="rg">{s.short}<small>{range(s)}</small></span></div>
                <div className="num" style={{ color: st === 'none' ? '#8a93a6' : undefined }}>{label}</div>
                <div className="tr"><i style={{ width: Math.min(100, s.q ? (n / s.q) * 100 : 0) + '%' }} /></div>
                <div className="st">
                  {verified ? <span className="p ok"><Icon name="check" size={12} stroke={2.6} />Verified</span> : full ? <span className="p warn">Awaiting verification</span> : n ? <span className="p info">In progress</span> : <span className="p mute">Not started</span>}
                  {openNotes(testNo, s.label) > 0 && <span className="p warn">{openNotes(testNo, s.label)} note{openNotes(testNo, s.label) > 1 ? 's' : ''}</span>}
                </div>
                {split
                  ? <div className="split" title={parts.map(x => `${fullName(x.name)}: ${x.n}`).join(' · ')}>
                      {parts.map(x => <span key={x.name} className={x.n ? '' : 'zero'}><span className="face"><Avatar name={fullName(x.name)} size={20} />{fullName(x.name)}</span> <b>{x.n}</b>{isAdmin && byVersion && !isLocked(testNo) && (
                        // a <span role="button"> because a <button> may not sit inside the tile's own <button>
                        <span role="button" tabIndex={0} aria-label={`Remove ${fullName(x.name)} from ${s.short}`} title={`Remove ${fullName(x.name)} from ${s.short}`}
                          onClick={e => { e.stopPropagation(); removeTeacher(s.label, x.name) }}
                          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); removeTeacher(s.label, x.name) } }}
                          style={{ marginLeft: 6, padding: '0 6px', borderRadius: 8, cursor: 'pointer', color: '#b42318', fontWeight: 900, fontSize: 15, lineHeight: '20px' }}>×</span>)}</span>)}
                      <em className={combined >= s.q ? 'ok' : ''}>{combined >= s.q ? '✓ ' : ''}Combined {combined}/{s.q}</em>
                    </div>
                  : <div className="who faces" title={who}>{(ups.length ? ups : assigned).slice(0, 3).map(n => <Avatar key={n} name={fullName(n)} size={22} />)}<span>{who}</span></div>}
                {nFl > 1 && (
                  // a <span role="button"> because a <button> may not sit inside the tile's own <button>
                  <span role="button" tabIndex={0} aria-pressed={!!ver.merge}
                    title={ver.merge ? 'Printing one merged paper: every teacher\'s set, numbered straight through. Tap to go back to separate sets.' : `Put the ${nFl} teachers' sets into one paper, numbered straight through`}
                    onClick={e => { e.stopPropagation(); mergeSetsNow(s.label) }}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); mergeSetsNow(s.label) } }}
                    style={{ display: 'block', marginTop: 8, padding: '7px 10px', borderRadius: 10, fontSize: 12.5, fontWeight: 800, textAlign: 'center', cursor: 'pointer', border: `1.5px solid ${ver.merge ? '#16794a' : hue}`, color: ver.merge ? '#fff' : hue, background: ver.merge ? '#16794a' : '#fff' }}>
                    {ver.merge ? '✓ Merged into one paper · tap to split' : `🔗 Merge ${nFl} sets into one paper`}
                  </span>)}
              </button>
            )
          })}
        </div>
      </div>

      {(series === 'practice' || series === 'pre') && <MissionSainikStaffBoard label={series === 'practice' ? 'Practice Maker' : 'Pre Mock'} unit={series === 'practice' ? 'set' : 'test'} storageKey={'ms_staff_board_' + series} tests={cfg.tests} currentTest={testNo} tid={tid} sectionsOf={live} settersOf={settersOf} byVersion={byVersion}
        rows={qs} signoffs={signoffs} same={(who, name) => matchesOne(who, name, staffNames)} displayName={n => (/\s/.test(n) ? n : fullName(n))} photoOf={n => (staffMatching(n, staffNames).length === 1 ? staffMatching(n, staffNames)[0] : n)} isMobile={isMobile} />}

      {!showTools && <button type="button" className="px-btn ghost" style={{ width: '100%', justifyContent: 'space-between', display: 'flex', margin: '0 0 12px', padding: '14px 16px', textAlign: 'left' }} onClick={() => setShowTools(true)}><span><b>🖨 Paper tools</b> <span style={{ color: PX.sub, fontSize: 12.5 }}>· {health.score}% healthy{isMobile ? '' : ' · versions, preview, Word, OMR'}</span></span><span>▸</span></button>}
      {showTools && <PremiumCard title="Paper tools" subtitle={`${tid(testNo)} · health check, shuffled sets, OMR, Word and preview`}
        right={<span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>{isAdmin && onLock && <button className="px-hbtn" onClick={() => onLock(`lock:${series}:${testNo}`, !isLocked(testNo))}>{isLocked(testNo) ? '🔓 Unlock paper' : '🔒 Lock paper'}</button>}<span className="px-hbtn" style={{ pointerEvents: 'none' }}>{health.score}% healthy</span><button className="px-hbtn" onClick={() => setShowTools(false)}>Hide</button></span>}>
        {isLocked(testNo) && <div role="status" style={{ padding: '8px 12px', marginBottom: 12, borderRadius: 12, background: '#fff6dc', border: '1px solid #e9d9b0', color: '#5c4510', fontSize: 13, fontWeight: 600 }}>🔒 This paper is locked by an admin. It can be viewed and printed but not changed{isAdmin ? ' (you can, as an admin)' : ''}.</div>}
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1.3fr 1fr', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}><MiniBar pct={health.score} tone={health.score >= 85 ? 'ok' : health.score >= 55 ? 'gold' : 'bad'} width={140} /><b style={{ fontSize: 13 }}>Paper health</b></div>
            {[...health.checks, ...(chapterRule && chapters.length === 1 ? [{ id: 'plan', ok: offList.length === 0, text: offList.length ? `${offList.length} question${offList.length === 1 ? '' : 's'} not on the planned chapter “${chapters[0]}”` : `Every question is on the planned chapter (${chapters[0]})` }] : [])].map(c => (
              <div key={c.id} style={{ display: 'flex', gap: 8, fontSize: 13, padding: '4px 0', color: c.ok ? PX.ink : PX.warn }}>
                <span style={{ width: 18 }}>{c.ok ? '✅' : '⚠️'}</span><span>{c.text}</span>
              </div>))}
            {health.dupAcross.length > 0 && <div style={{ fontSize: 12, color: PX.sub, marginTop: 4 }}>Reused: {health.dupAcross.slice(0, 3).map(d => `“${d.question.slice(0, 30)}…” (test ${d.test})`).join(', ')}</div>}
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8 }}>Paper versions</div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: PX.sub, marginBottom: 8 }}>Print layout
              <select className="px-input" value={ver.layout} onChange={e => setVer({ ...ver, layout: e.target.value })} style={{ marginTop: 4 }}><option value="book">Exam book style (2 columns, like printed Sainik papers)</option><option value="simple">Simple (1 column)</option></select>
            </label>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: PX.sub }}>Number of sets
              <select className="px-input" disabled={byVersion && !!ver.merge} value={ver.sets} onChange={e => setVer({ ...ver, sets: Number(e.target.value) })} style={{ marginTop: 4 }}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n === 1 ? '1 (single paper)' : `${n} sets (A${n > 1 ? '–' + SET_LETTERS[n - 1] : ''})`}</option>)}</select>
            </label>
            {byVersion && <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, marginTop: 8, fontWeight: 700 }}><input type="checkbox" checked={!!ver.merge} onChange={e => setVer({ ...ver, merge: e.target.checked })} />Merge all teachers into one complete paper (instead of Version A, B, C)</label>}
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, marginTop: 8 }}><input type="checkbox" checked={ver.shuffleQ} onChange={e => setVer({ ...ver, shuffleQ: e.target.checked })} />Shuffle question order inside each section</label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, marginTop: 6 }}><input type="checkbox" checked={ver.shuffleOpts} onChange={e => setVer({ ...ver, shuffleOpts: e.target.checked })} />Shuffle the options A–D</label>
            <div style={{ fontSize: 11.5, color: PX.sub, marginTop: 6 }}>{ver.sets > 1 && !ver.shuffleQ && !ver.shuffleOpts ? '⚠ Several sets without shuffling will be identical. ' : ''}The same shuffle is reproduced every time you print, and each answer key matches its set.</div>
          </div>
        </div>
        <div style={{ marginTop: 14 }}>
          <button className="px-hbtn" aria-expanded={showSettings} onClick={() => setShowSettings(v => !v)}>{showSettings ? '▾' : '▸'} Layout, fonts &amp; section builder</button>
        </div>
        {showSettings && (
          <div style={{ marginTop: 12, padding: 14, borderRadius: 16, background: PX.tint, border: `1px solid ${line}` }}>
            {(() => {
              const lab = { display: 'block', fontSize: 12, fontWeight: 700, color: PX.sub }
              const chk = (k, text) => <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={pc[k]} onChange={e => setPc({ ...pc, [k]: e.target.checked })} />{text}</label>
              return (
                <>
                  <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 8 }}>Layout &amp; fonts</div>
                  <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, 1fr)', gap: 10 }}>
                    <label style={lab}>Columns<select className="px-input" value={pc.columns} onChange={e => setPc({ ...pc, columns: Number(e.target.value) })}><option value={2}>2 columns</option><option value={1}>1 column</option></select></label>
                    <label style={lab}>Font<select className="px-input" value={pc.font} onChange={e => setPc({ ...pc, font: e.target.value })}>{Object.entries(FONT_STACKS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></label>
                    <label style={lab}>Size ({pc.size} pt)<input type="range" min="8" max="14" step="0.2" value={pc.size} onChange={e => setPc({ ...pc, size: Number(e.target.value) })} style={{ width: '100%' }} /></label>
                    <label style={lab}>Line spacing<select className="px-input" value={pc.line} onChange={e => setPc({ ...pc, line: Number(e.target.value) })}>{[1.1, 1.2, 1.28, 1.4, 1.6, 1.8].map(v => <option key={v} value={v}>{v}</option>)}</select></label>
                    <label style={lab}>Options<select className="px-input" value={pc.optStyle} onChange={e => setPc({ ...pc, optStyle: e.target.value })}><option value="auto">Automatic (2 rows where they fit)</option><option value="two">Always 2 rows (2 × 2)</option><option value="four">All 4 in one row</option><option value="one">One per line</option></select></label>
                    <label style={lab}>Page format<select className="px-input" value={pageMode} onChange={e => setPc({ ...pc, pageMode: e.target.value })}><option value="booklet">Booklet — exactly 8 or 12 pages (rough-work pages fill the rest)</option><option value="free">Free — as many pages as it needs</option></select></label>
                    <label style={lab}>Figure questions<select className="px-input" value={pc.figSize || 'compact'} onChange={e => setPc({ ...pc, figSize: e.target.value })}><option value="compact">Compact — 2 per row, saves paper</option><option value="medium">Medium — full width</option><option value="large">Large — full width, big figures</option></select></label>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, justifyContent: 'center' }}>{chk('rule', 'Line between columns')}{chk('banner', 'Title banner')}{chk('note', 'Instruction note')}
                      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 700 }} title="No cover page, banner or note — one thin header line — and tighter margins and gaps, so the paper uses fewer sheets"><input type="checkbox" checked={saver} onChange={e => setPc({ ...pc, saver: e.target.checked })} />📄 Paper saver (no cover / banner, tight layout)</label></div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <div style={{ fontSize: 12, fontWeight: 800, color: PX.sub, marginBottom: 4 }}>✓ Mark the correct answer in the paper for:</div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', alignItems: 'center' }}>
                        {cfg.sections.map(sc => <label key={sc.label} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={markOf(sc)} onChange={e => setPc({ ...pc, markSecs: e.target.checked ? [...new Set([...markKeys, sc.key])] : markKeys.filter(k => k !== sc.key) })} />{sc.short || sc.label}</label>)}
                        <button type="button" className="px-btn ghost" style={{ padding: '3px 10px', fontSize: 12 }} onClick={() => setPc({ ...pc, markSecs: ['gk', 'science', 'vocab'] })}>GK + Science + Vocabulary</button>
                        <button type="button" className="px-btn ghost" style={{ padding: '3px 10px', fontSize: 12 }} onClick={() => setPc({ ...pc, markSecs: [] })}>None (all for practice)</button>
                      </div>
                      <div style={{ fontSize: 11.5, color: PX.sub, marginTop: 3 }}>Marked sections show the right option in bold green with a ✓ — facts to learn. Unticked sections stay blank for practice. The answer key still has every answer.</div>
                    </div>
                  </div>
                  <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 10, background: '#fff', border: `1px solid ${line}`, fontFamily: FONT_STACKS[pc.font][1], fontSize: `${pc.size}pt`, lineHeight: pc.line }}>
                    <b>1.</b> Sample question — what is the value of 3/4 + 1/4?&nbsp;&nbsp;<i>(a) 1/2&nbsp;&nbsp;(b) 1&nbsp;&nbsp;(c) 3/4&nbsp;&nbsp;(d) 2</i>
                  </div>
                  {isAdmin ? <><div style={{ fontWeight: 800, fontSize: 13, margin: '14px 0 6px' }}>Branding, cover page &amp; watermark</div>
                  <div style={{ fontSize: 12, color: PX.sub, marginBottom: 8 }}>Make printed papers carry your institute's identity — also lets another institute use the portal with its own name and logo. Leave a box empty to use the default.</div>
                  {(() => {
                    const b = pc.brand || {}, setB = patch => setPc({ ...pc, brand: { ...b, ...patch } })
                    return (
                      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10 }}>
                        <label style={lab}>Institute name on papers<input className="px-input" value={b.name || ''} onChange={e => setB({ name: e.target.value })} placeholder={institute?.name || 'Institute name'} /></label>
                        <label style={lab}>Tagline<input className="px-input" value={b.tagline || ''} onChange={e => setB({ tagline: e.target.value })} placeholder="e.g. Coaching for Sainik · Navodaya · RMS" /></label>
                        <label style={lab}>Watermark (printed faintly on every page)<input className="px-input" value={b.watermark || ''} onChange={e => setB({ watermark: e.target.value })} placeholder="e.g. CONFIDENTIAL or institute name" /></label>
                        <label style={lab}>Page border (printed and in Word)<select className="px-input" value={pc.border || 'none'} onChange={e => setPc({ ...pc, border: e.target.value })}><option value="none">No border</option><option value="thin">Thin line</option><option value="double">Double line</option></select></label>
                        <label style={lab}>Footer line<input className="px-input" value={b.footer || ''} onChange={e => setB({ footer: e.target.value })} placeholder="e.g. Khangabok, Thoubal · Ph 98xxxxxx" /></label>
                        <div style={{ ...lab, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <span>Logo</span>
                          {b.logo && <img src={b.logo} alt="Logo" style={{ maxHeight: 44, maxWidth: 90, objectFit: 'contain', borderRadius: 6, border: `1px solid ${line}`, background: '#fff' }} />}
                          <input type="file" accept="image/*" aria-label="Upload logo" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { setB({ logo: await figFromFile(f) }) } catch (er) { setMsg('❌ ' + er.message) } e.target.value = '' }} />
                          {b.logo && <button type="button" className="px-btn ghost" onClick={() => setB({ logo: '' })}>Remove</button>}
                        </div>
                        <label style={lab}>Accent colour<input type="color" value={accent} onChange={e => setB({ accent: e.target.value })} style={{ display: 'block', width: 56, height: 36, border: `1px solid ${line}`, borderRadius: 8, padding: 2, background: '#fff' }} /></label>
                        <label style={{ ...lab, gridColumn: '1 / -1', display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: PX.ink }}><input type="checkbox" checked={b.cover !== false} onChange={e => setB({ cover: e.target.checked })} />Print a cover page (name, roll no., instructions, “do not open”) before the questions</label>
                        {b.cover !== false && <label style={{ ...lab, gridColumn: '1 / -1' }}>Cover-page instructions (one per line)<textarea className="px-input" rows={5} value={b.instructions || ''} onChange={e => setB({ instructions: e.target.value })} /></label>}
                      </div>
                    )
                  })()}
                  </> : <div style={{ fontSize: 12, color: PX.sub, margin: '12px 0 0' }}>🔒 Institute name, logo, watermark and cover page are set by an admin.</div>}
                  <div style={{ fontWeight: 800, fontSize: 13, margin: '14px 0 6px' }}>Section builder</div>
                  <div style={{ fontSize: 12, color: PX.sub, marginBottom: 6 }}>Rename, reorder or hide sections and add an instruction line under each heading. Question serials (Q1, Q2…) follow this order.</div>
                  {pc.sections.map((x, i) => (
                    <div key={x.label} style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'auto auto 1.2fr 1.6fr', gap: 8, alignItems: 'center', padding: '6px 0', borderTop: i ? `1px solid ${line}` : 'none', opacity: x.include ? 1 : 0.55 }}>
                      <span style={{ display: 'inline-flex', gap: 4 }}>
                        <button className="px-hbtn" aria-label={`Move ${x.label} up`} disabled={i === 0} onClick={() => moveSection(x.label, -1)}>↑</button>
                        <button className="px-hbtn" aria-label={`Move ${x.label} down`} disabled={i === pc.sections.length - 1} onClick={() => moveSection(x.label, 1)}>↓</button>
                      </span>
                      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, fontWeight: 700 }}><input type="checkbox" checked={x.include} onChange={e => patchSection(x.label, { include: e.target.checked })} />Print</label>
                      <input className="px-input" aria-label={`Title for ${x.label}`} value={x.title} onChange={e => patchSection(x.label, { title: e.target.value })} placeholder={x.label} />
                      <input className="px-input" aria-label={`Instruction for ${x.label}`} value={x.instruction} onChange={e => patchSection(x.label, { instruction: e.target.value })} placeholder="Instruction line (optional), e.g. Read the passage and answer Q.1–5" />
                    </div>))}
                  <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                    <button className="px-btn gold" onClick={savePc}>Save for everyone</button>
                    <button className="px-btn ghost" onClick={() => setPc(mergePaperConfig(cfg.sections, null))}>Reset to default</button>
                  </div>
                </>
              )
            })()}
          </div>
        )}
        {byVersion && (() => {
          const rowsM = live(testNo).map(s => ({ s, m: mergedOf(testNo, s.label) }))
          const miss = rowsM.flatMap(r => r.m.missing.map(x => ({ ...x, sec: r.s.short })))
          const total = rowsM.reduce((a, r) => a + r.m.items.length, 0)
          const go = key => { mergeNow = true; setVer(v => ({ ...v, merge: true })); previewDoc(testNo, key) }
          return (
            <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 14, border: `1px solid ${PX.line}`, background: PX.tint }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <b style={{ fontSize: 13.5, color: PX.navy, flex: '1 1 220px' }}>Teachers' practice · {tid(testNo)} · {total} questions from {new Set(rowsM.flatMap(r => r.m.groups.map(g => g.by))).size} teachers</b>
                {cleared && <><button className="px-hbtn" onClick={() => go(false)}>📚 Preview complete material</button>
                <button className="px-hbtn" onClick={() => go(true)}>🔑 Merged key</button></>}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(230px, 1fr))', gap: 6, marginTop: 8 }}>
                {rowsM.map(({ s, m }) => (
                  <div key={s.label} style={{ fontSize: 12.5, background: '#fff', border: `1px solid ${m.missing.length ? '#f3c4bf' : '#bfe3cc'}`, borderRadius: 10, padding: '6px 9px' }}>
                    <b>{s.short}</b> · {m.items.length} merged{m.groups.some(g => g.dropped) ? ` · ${m.groups.reduce((a, g) => a + g.dropped, 0)} repeat${m.groups.reduce((a, g) => a + g.dropped, 0) === 1 ? '' : 's'} left out` : ''}
                    <div style={{ color: PX.sub }}>{m.groups.map(g => `${g.letter}: ${fullName(g.by)} ${g.count}`).join(' · ') || 'No sets yet'}</div>
                    {m.missing.map(x => <div key={x.name} style={{ color: PX.bad, fontWeight: 700 }}>Missing: {fullName(x.name)} {x.have ? `(${x.have}/${x.q})` : '(nothing yet)'}</div>)}
                  </div>))}
              </div>
              <div style={{ fontSize: 12, color: miss.length ? PX.bad : PX.ok, marginTop: 6, fontWeight: 700 }}>{miss.length ? `${miss.length} teacher set${miss.length === 1 ? ' is' : 's are'} missing or short: ${miss.map(x => `${fullName(x.name)} (${x.sec})`).join(', ')}` : 'Every allotted teacher has a full set in.'}</div>
            </div>)
        })()}
        {cleared ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
          <button className="px-hbtn" onClick={() => previewDoc(testNo, false)}>👁 Preview paper</button>
          <button className="px-hbtn" onClick={() => previewDoc(testNo, true)}>👁 Preview key</button>
          <button className="px-hbtn" onClick={() => exportWord(testNo, false)}>📝 Word paper (.docx)</button>
          <button className="px-hbtn" onClick={() => exportWord(testNo, true)}>📝 Word key (.docx)</button>
          <button className="px-hbtn" onClick={() => printOmr(testNo)}>⭕ OMR sheet</button>
          <MissionSainikOmrStudents isMobile={isMobile} onPrint={students => printOmr(testNo, students)} />
        </div> : <div style={{ marginTop: 14, fontSize: 12.5, color: PX.sub }}>🔒 Previewing, printing and exporting papers is for admins and staff the admin has cleared.</div>}
      </PremiumCard>}

      <div id="msb-editor" style={{ scrollMarginTop: 'calc(var(--app-bar, 56px) + var(--msx-top, 72px) + 12px)' }}>
      <PremiumCard title={`${section} · ${range(sec)}`} subtitle={`${byVersion && flav.length > 1 ? `${flav.length} teachers · yours ${myCount}/${sec.q}` : (secList.length > sec.q ? `${secList.length} uploaded · ${sec.q} needed` : `${secList.length}/${sec.q} questions`)} · Easy ${lvl.Easy} · Medium ${lvl.Medium} · Hard ${lvl.Hard} (aim ≈ 40/40/20)`}
        right={<span style={{ display: 'flex', gap: 8 }}>{(byVersion ? flavourStatus(setRows(testNo, sec.label), sec.q) === 'ok' : secList.length >= sec.q) && !signoff(testNo, section) && canVerify(testNo, section) && <button className="px-hbtn" onClick={() => verify(testNo, section)}>✓ Mark verified</button>}{mayEdit && secList.length ? <button className="px-hbtn" onClick={clearSection}>🗑 Clear section</button> : null}</span>}>
            {overview ? (
              <div className="msb-prog" style={{ '--c': secHue }}>
                <div className="hd"><span className="ttl">{sec.short || section} · section overview</span><span className="cnt"><b>{secList.length}</b> uploaded · {sec.q} needed</span></div>
                {(byVersion ? flav.length > 0 : contribs.length > 0) && <div className="chipsrow">{byVersion
                  ? flav.map(f => <span key={f.by} className={f.complete ? 'ok' : 'part'}><i>{f.letter}</i>{fullName(f.by)} · {Math.min(f.count, sec.q)}/{sec.q}{f.complete ? <Icon name="check" size={12} stroke={3} /> : null}</span>)
                  : contribs.map(c => <span key={c.name} className="ok"><i>{String(fullName(c.name)).replace(/^Sir |^Miss /, '').charAt(0)}</i>{fullName(c.name)} · {c.n}</span>)}</div>}
                <div className="msg">{signoff(testNo, section) ? <><Icon name="check" size={15} stroke={2.6} />Verified — this section is locked in.</>
                  : (byVersion ? flav.length > 0 && flav.every(f => f.complete) : secList.length >= sec.q) ? <><Icon name="check" size={15} stroke={2.6} />{byVersion && flav.length > 1 ? `All ${flav.length} sets are complete` : 'The section is complete'} — ready for {isPractice ? 'the admin to verify' : 'verification'}.</>
                    : secList.length === 0 ? <>Nothing uploaded yet. Waiting for {[...new Set(settersOf(testNo, section).map(fullName))].join(' / ') || 'a setter to be allotted'}.</>
                      : byVersion ? <>{flav.filter(f => f.complete).length} of {flav.length} set{flav.length === 1 ? '' : 's'} complete.</> : <>{secList.length} of {sec.q} questions in so far.</>}</div>
              </div>
            ) : (
            <div className="msb-prog" style={{ '--c': secHue }}>
              <div className="hd"><span className="ttl">Your progress in {sec.short || section}</span><span className="cnt"><b>{Math.min(myCount, sec.q)}</b> of {sec.q}</span></div>
              {sec.q <= 60 ? <div className="dots" role="img" aria-label={`${Math.min(myCount, sec.q)} of ${sec.q} questions added`}>{Array.from({ length: sec.q }, (_, i) => <i key={i} className={i < myCount ? 'on' : i === myCount ? 'next' : ''} />)}</div>
                : <MiniBar pct={(myCount / sec.q) * 100} width={'100%'} />}
              <div className="msg">{signoff(testNo, section) ? <><Icon name="check" size={15} stroke={2.6} />Verified — this section is locked in. Well done.</>
                : myCount >= sec.q ? <><Icon name="check" size={15} stroke={2.6} />Section complete — it is ready for {isPractice ? 'the admin to verify' : 'verification'}.{strictPlan ? ` New questions you add now go to the practice set for ${tid(testNo)} (${section}).` : ''}</>
                  : myCount === 0 ? <>Let's begin. Choose how you want to add questions below — your first one takes about a minute.</>
                    : myCount < sec.q / 2 ? <>Good start. {sec.q - myCount} more to go — every question is saved the moment you add it.</>
                      : <>Over halfway. Just {sec.q - myCount} more.</>}</div>
            </div>)}
            {refile.n + refile.amb > 0 && <div className="msb-rule warn" role="alert"><Icon name="alert" size={18} /><span><b>{refile.n + refile.amb} {section} practice question{refile.n + refile.amb === 1 ? ' is' : 's are'} on the wrong test</b> (saved before practice became one set per test). {refile.n > 0 ? `${refile.n} can be moved automatically to the test whose planned chapter they are on.` : ''}{refile.amb > 0 ? ` ${refile.amb} are on a chapter used by several tests, or have no chapter, so someone must decide.` : ''}</span>{refile.n > 0 && <button type="button" className="px-btn ghost" style={{ marginLeft: 'auto', flex: 'none' }} onClick={refileNow}>Move {refile.n} to the right test</button>}</div>}
            {chapterRule && planState(chapters) === 'multi' && <div className="msb-rule warn" role="alert"><Icon name="alert" size={18} /><span><b>The plan lists {chapters.length} chapters for {tid(testNo)} · {sec.short || section}.</b> Every teacher must set the one same chapter, so uploads are paused. An admin must keep just one in Mission Sainik → Syllabus.</span></div>}
            {isPractice && myCount >= sec.q && <div role="note" style={{ margin: '10px 0', padding: '10px 14px', borderRadius: 12, background: '#fff8e6', border: '1px solid #f1d58a', color: '#7a5a00', fontSize: 13.5, lineHeight: 1.45 }}>
              ⭐ <b>Minimum reached ({myCount} of at least {sec.q}).</b> You can keep adding questions — add only <b>quality</b> ones: a correct answer key, clear wording, AISSEE level, and no copies of questions already set.
            </div>}
            {isPractice && <MissionSainikDupCheck testNo={testNo} section={sec.label} list={secList} all={qs} tid={tid} canModify={canModify} onDelete={del} isMobile={isMobile} />}
            {offList.length > 0 && <div className="msb-rule warn" role="alert"><Icon name="alert" size={18} /><span><b>{offList.length} question{offList.length === 1 ? ' is' : 's are'} not on the planned chapter “{chapters[0]}”.</b> They are marked <i>Off plan</i> below. Fix or delete {offList.length === 1 ? 'it' : 'them'}; the section cannot be verified until then.</span>{mayEdit && offList.some(q => !String(q.topic || '').trim()) && <button type="button" className="px-btn ghost" style={{ marginLeft: 'auto', flex: 'none' }} onClick={tagUntagged}>Tag {offList.filter(q => !String(q.topic || '').trim()).length} untagged as this chapter</button>}</div>}
            {chapterRule && (chapters.length ? (
              <div className="msb-rule" role="note"><Icon name="syllabus" size={18} />{strictPlan
                ? <span><b>The paper holds {sec.q} questions per section.</b> Only {chapters.length === 1 ? 'the planned chapter is' : 'the planned chapters are'} accepted. Extra questions are saved to the practice set for {tid(testNo)} ({section}) under the same chapter.</span>
                : <span><b>Practice for {tid(testNo)} · {sec.short || section}.</b> Every practice teacher sets questions for every test, on that test's planned chapter — the same chapter as the Pre Mock test. Other chapters are not accepted.</span>}</div>
            ) : (
              <div className="msb-rule warn" role="note"><Icon name="alert" size={18} /><span><b>No chapter is planned yet</b> for {tid(testNo)} · {sec.short || section} (Mission Sainik → Syllabus). Any chapter is accepted until it is.{strictPlan ? ` The paper holds ${sec.q}; extras go to the practice set for ${tid(testNo)}.` : ''}</span></div>
            ))}
        <UploadHelpGuide who={currentUser?.name} where="Sainik builder" />
        {mayAdd ? (
          <>
            {isComputer && setterPick.length > 0 && (
              <label role="note" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '0 0 12px', padding: '10px 12px', borderRadius: 14, background: '#eef7ff', border: '1px solid #c9def5', fontSize: 13, color: PX.navy }}>
                <b>Upload on behalf of</b>
                <select className="px-input" style={{ width: 'auto', minWidth: 180 }} value={forSetter} onChange={e => setAsSetter(e.target.value)}>
                  {setterPick.map(n => <option key={n} value={n}>{fullName(n)}</option>)}
                </select>
                <span style={{ fontSize: 12, color: PX.sub }}>Questions you add here are saved under this setter’s name. Your upload is recorded in the audit log.</span>
              </label>
            )}
            {chapters.length > 0 && (
              <div role="note" style={{ margin: '0 0 12px', padding: '10px 12px', borderRadius: 14, background: '#f6f1ff', border: '1px solid #d9ccf5' }}>
                <datalist id="msb-chapters">{chapters.map(ch => <option key={ch} value={ch} />)}</datalist>
                <b style={{ fontSize: 13, color: PX.navy }}>📘 Syllabus plan · {tid(testNo)} · {section}</b>
                <div style={{ fontSize: 12.5, color: PX.sub, margin: '2px 0 8px' }}>Set the questions on {chapters.length === 1 ? 'this chapter' : 'these chapters'}. {chapters.length > 1 ? 'Tap a chapter to tag the next upload with it. ' : 'New questions are tagged with it automatically. '}The number shows how many questions you already have on each.</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {chapters.map(ch => { const on = chapterPick === ch || chapters.length === 1; return (
                    <button key={ch} type="button" aria-pressed={on} onClick={() => setChapterPick(chapterPick === ch ? '' : ch)} style={{ padding: '5px 12px', borderRadius: 99, border: `1.5px solid ${on ? '#7c3aed' : '#d9ccf5'}`, background: on ? '#ede4ff' : '#fff', color: '#4c1d95', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>{ch} · {chapterCount(ch)}</button>) })}
                </div>
                {untagged > 0 && <div style={{ fontSize: 12, color: PX.warn, marginTop: 6 }}>{untagged} question{untagged === 1 ? '' : 's'} not tagged with a planned chapter.</div>}
              </div>)}
            <UploadTypeChooser id="upload-types" picked={addMode === 'paste' ? 'paste' : addMode === 'cards' ? cards[cards.length - 1]?.type : null} onPick={pickType} />
            <div className="msb-meth" data-ti-skip role="tablist" aria-label="How to add questions">
              {[['one', 'marks', 'One by one', 'Type a question, tap the answer. Saved instantly.', isMobile ? 'Best on a phone' : 'Easy to start'], ['cards', 'practice', 'Many at once', 'Fill several question cards, then upload together.', isMobile ? '' : 'Fastest on a computer'], ['paste', 'material', 'Paste or file', 'Bring questions from Word, a .txt or a .csv file.', 'Already typed?']].map(([k, ic, t, d, tag]) => (
                <button key={k} type="button" role="tab" aria-selected={addMode === k} className={addMode === k ? 'on' : ''} onClick={() => setAddMode(k)}>
                  <span className="ic"><Icon name={ic} size={20} /></span><b>{t}</b><small>{d}</small>{tag ? <em>{tag}</em> : null}
                </button>))}
            </div>
            {addMode !== 'one' && <div className="msb-how" aria-label="How it works">
              {(addMode === 'cards' ? ['Fill one card per question', 'Mark the answer (Alt + A to D)', 'Upload all cards together'] : ['Paste text or load a file', 'Check the preview it builds', 'Upload when it looks right']).map((t, i) => <span key={t}><i>{i + 1}</i>{t}</span>)}
            </div>}
            {addMode === 'one' ? (
              <MissionSainikQuickAdd atLeast={isPractice} needAnswer={needAnswer} key={`${testNo}:${section}`} chapters={chaptersOf(testNo, section)} strict={chapterRule && chaptersOf(testNo, section).length > 0} overflowLabel={strictPlan ? `${section} · practice for ${tid(testNo)}` : ''} count={myCount} need={sec.q} startNo={startOf(section) + myCount} busy={busy} isMobile={isMobile} onSave={q => insertQuestions([q])} />
            ) : addMode === 'cards' ? (
              <>
                <MultiQuestionAdder who={currentUser?.name} where="Sainik builder" start={start} onStarted={() => setStart(null)} needAnswer={needAnswer} noExplanation chapters={chaptersOf(testNo, section)} key={`${series}:${testNo}:${section}`} draftKey={`msb-draft:${series}:${testNo}:${section}`} cards={cards} setCards={setCards} remaining={sec.q - myCount} atLeast={isPractice} startNo={startOf(section) + myCount} title={`Section: ${sec.title || section}`} existing={secList.map(dupKey)} isMobile={isMobile} />
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 12, position: 'sticky', bottom: isMobile ? 'calc(72px + env(safe-area-inset-bottom))' : 0, zIndex: 4, background: '#fff', padding: '10px 0', borderTop: `1px solid ${line}` }}>
                  <span style={{ fontSize: 12.5, color: parsed.errors.length ? PX.bad : PX.sub }}>{parsed.errors.length ? parsed.errors.slice(0, 2).join(' · ') : `${parsed.questions.length} question(s) ready to upload`}</span>
                  <button className="px-btn ghost" onClick={() => setCards([blankCard()])} disabled={cards.length === 1 && !cards[0].question}>Clear all</button>
                  <button className="px-btn gold" style={{ marginLeft: 'auto' }} disabled={busy || !parsed.questions.length || parsed.errors.length > 0} onClick={upload}>{busy ? 'Uploading…' : `⬆ Upload ${parsed.questions.length || ''} question${parsed.questions.length === 1 ? '' : 's'}`}</button>
                </div>
              </>
            ) : (
              <>
            <div style={{ fontSize: 12.5, color: PX.sub, marginBottom: 8 }}>
              Paste your questions in this format (or load a .txt / .csv file). For a reading passage, put a “Passage: …” line before its questions and “End passage” after them; attach figures with ✎ on a question:
              <pre style={{ background: PX.tint, padding: 8, borderRadius: 8, fontSize: 12, margin: '6px 0', whiteSpace: 'pre-wrap' }}>{`Q1. What is 3/4 + 1/4?\nA) 1/2\nB) 1\nC) 3/4\nD) 2\nAns: B\nExp: Same denominator, add numerators.\nTopic: Fractions\nLevel: Easy`}</pre>
            </div>
            <label onDragOver={e => { e.preventDefault(); setDragOn(true) }} onDragLeave={() => setDragOn(false)} onDrop={e => { e.preventDefault(); setDragOn(false); smartLoad(e.dataTransfer.files) }}
              style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', cursor: 'pointer', padding: '12px 14px', margin: '0 0 10px', borderRadius: 14, border: `2px dashed ${dragOn ? PX.navy : PX.line}`, background: dragOn ? '#eef4ff' : '#faf8f3' }}>
              <b style={{ fontSize: 13.5 }}>✨ Smart upload</b>
              <span style={{ flex: 1, minWidth: 200, fontSize: 12.5, color: PX.sub }}>Drop or choose files of any kind: Word, PDF, text, CSV, a question-bank file, pictures. Answer-key files are matched to the questions, loose pictures go to diagram questions, and the test and section are suggested.</span>
              <input type="file" multiple aria-label="Smart upload: choose files" accept=".docx,.pdf,.txt,.csv,.json,image/*" style={{ display: 'none' }} onChange={e => { const f = [...(e.target.files || [])]; if (f.length) smartLoad(f); e.target.value = '' }} />
              <span className="px-hbtn">Choose files</span>
            </label>
            {viewFiles?.length > 0 && <MissionSainikFileViewer key={viewFiles.map(x => x.name + x.size).join('|')} files={viewFiles} isMobile={isMobile} onClose={() => setViewFiles(null)} />}
            <div role="toolbar" aria-label="Maths formulae" style={{ display: 'flex', alignItems: 'center', gap: 4, overflowX: 'auto', margin: '0 0 6px', padding: '6px 8px', borderRadius: 12, background: '#fffaf0', border: '1px solid #ead9a8' }}>
              <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', color: '#8a6118', flexShrink: 0, marginRight: 4 }}>Formula</span>
              <button type="button" data-ti-skip title="Formula editor: fractions, roots, powers, sets, geometry, formulas" onMouseDown={e => e.preventDefault()} onClick={() => { const el = pasteBox.current, st = el?.selectionStart ?? 0, en = el?.selectionEnd ?? st; setPasteEq({ text: st !== en ? (el?.value || '').slice(st, en) : '' }) }}
                style={{ flexShrink: 0, height: 34, padding: '0 12px', borderRadius: 9, border: '1.5px solid #b8923a', background: '#fff', fontSize: 13, fontWeight: 800, cursor: 'pointer', color: '#7a5a00', fontFamily: 'inherit' }}>∑ Editor</button>
              {MATH_TOOLS.map(([label, ins, caret, title]) => (
                <button key={title} type="button" data-ti-skip title={title} aria-label={title} onMouseDown={e => e.preventDefault()} onClick={() => pasteInsert(ins, caret)}
                  style={{ flexShrink: 0, minWidth: 34, height: 34, padding: '0 8px', borderRadius: 9, border: `1px solid ${PX.line}`, background: '#fff', fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: "Georgia,'Times New Roman',serif", color: PX.ink }}>{label}</button>))}
            </div>
            {pasteEq && <EquationEditor initial={pasteEq.text} isMobile={isMobile} onClose={() => setPasteEq(null)} onInsert={t => { setPasteEq(null); pasteInsert(t, t.length) }} />}
            <textarea ref={pasteBox} className="px-input" rows={9} value={text} onChange={e => setText(e.target.value)} onPaste={onPasteBox} aria-label="Paste questions here" placeholder="Paste questions here… (you can also paste a figure with Ctrl+V)" style={{ resize: 'vertical', fontFamily: 'monospace', fontSize: 12 }} />
            <BmeiDetectBar text={text} onConvert={t => { setText(t); setMsg('✅ Changed to Unicode Meetei Mayek — check the preview') }} />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 10 }}>
              <button className="px-hbtn" onClick={downloadTemplate} type="button">⬇ CSV template</button>
              <input type="file" aria-label="Load questions from a Word, .txt or .csv file" accept=".docx,.txt,.csv,text/plain,text/csv,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={loadFile} style={{ fontSize: 12 }} />
              <small style={{ flex: '1 1 100%', color: PX.sub, fontSize: 11.5 }}>Word (.docx): number the questions (1. …), list options A) B) C) D) and end with “Ans: B”. A picture in the question becomes its figure; a picture in an option becomes that option’s picture. Save WMF/EMF pictures as PNG first.</small>
              <span style={{ fontSize: 12.5, color: parsed.errors.length ? PX.bad : PX.sub }}>
                {text.trim() ? (parsed.errors.length ? parsed.errors.slice(0, 2).join(' · ') : parsed.questions.length ? (figs ? figureSummary(figs.report) + ' — ready to upload' : `${parsed.questions.length} question(s) ready to upload`) : '⚠ ' + detectQuestions(text).text) : ''}
              </span>
              <button className="px-btn gold" style={{ marginLeft: 'auto' }} disabled={busy || !parsed.questions.length || parsed.errors.length > 0} onClick={upload}>{busy ? 'Uploading…' : '⬆ Upload questions'}</button>
            </div>
            <TextCheck who={currentUser?.name} where="Sainik builder" text={text} parsed={parsed} />
            <PastePreview needAnswer={needAnswer} questions={parsed.questions} errors={parsed.errors} startNo={startOf(section) + get(testNo, section).length} title={`Section: ${sec.title || section}`} />
              </>
            )}
            <details className="msb-more" open={byVersion || secList.length > sec.q || multiTeachers}>
              <summary>More about this section <small>· teachers, versions, backup &amp; restore</small></summary>
              <div className="in">
            {byVersion && flav.length > 0 && (
              <div role="note" style={{ margin: '0 0 12px', padding: '10px 12px', borderRadius: 14, background: '#f3f8ff', border: '1px solid #c9dcf7' }}>
                <b style={{ fontSize: 13, color: PX.navy }}>{flav.length > 1 ? `${flav.length} teachers each set their own ${sec.q} questions` : 'Each teacher sets their own set'}</b>
                <div style={{ fontSize: 12.5, color: PX.sub, marginTop: 2 }}>Every teacher writes at least {sec.q} questions for this practice test (no upper limit), so students receive different versions. Version A is the first teacher's set, B the second's, and so on. Printed versions take {sec.q} questions each; the rest stay in the Study material bank.</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {flav.map(f => <span key={f.by} style={{ padding: '3px 10px', borderRadius: 99, background: '#fff', border: `1px solid ${f.complete ? '#bfe3cc' : '#f1c9c4'}`, fontSize: 12, fontWeight: 700, color: f.complete ? PX.ok : PX.bad }}>Version {f.letter} · {fullName(f.by)} · {Math.min(f.count, sec.q)}/{sec.q}{f.complete ? ' ✓' : ''}</span>)}
                </div>
              </div>)}
            {!byVersion && (secList.length > sec.q || multiTeachers) && secList.length > 0 && (
              <div role="note" style={{ margin: '0 0 12px', padding: '10px 12px', borderRadius: 14, background: '#fffaf0', border: '1px solid #ecdcae' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 13, color: PX.navy }}>{multiTeachers ? `${contribs.length} teachers set this ${cfg.noun === 'Set' ? 'set' : 'paper'}` : 'More questions than needed'}</b>
                  <span style={{ fontSize: 12.5, color: PX.sub }}>{secList.length} uploaded · the paper uses {Math.min(sec.q, secList.length)}{pickInfo.chosen ? ` · ${pickInfo.chosen} chosen by the admin` : ''}</span>
                  {isAdmin && secList.length > sec.q && <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                    <button type="button" className="px-hbtn" onClick={pickFirst} title={`Mark the first ${sec.q} questions as In paper`}>★ Pick first {sec.q}</button>
                    {pickInfo.chosen > 0 && <button type="button" className="px-hbtn" onClick={clearPicks}>Clear choices</button>}
                  </span>}
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  {contribs.map(c => <span key={c.name} style={{ padding: '3px 10px', borderRadius: 99, background: '#fff', border: `1px solid ${line}`, fontSize: 12, fontWeight: 700, color: PX.ink }}>{fullName(c.name)} · {c.n}{pickInfo.chosen || secList.length > sec.q ? <span style={{ color: PX.ok }}> · {c.used} in paper</span> : null}</span>)}
                </div>
                {secList.length > sec.q && <div style={{ fontSize: 12, color: pickInfo.over ? PX.bad : PX.sub, marginTop: 8 }}>
                  {isAdmin
                    ? (pickInfo.over ? `⚠ ${pickInfo.chosen} chosen but the paper needs ${sec.q}: only the first ${sec.q} chosen are used. Un-star the extras.`
                      : pickInfo.short ? `★ ${pickInfo.chosen} chosen; the other ${pickInfo.filled} places are filled with the earliest unchosen questions until you choose more.`
                        : `Star ★ the best ${sec.q} questions below. Until you do, the first ${sec.q} uploaded are used.`)
                    : 'The admin chooses which questions go into the paper.'}
                </div>}
              </div>)}
            {series === 'pre' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', margin: '0 0 12px', padding: '9px 12px', borderRadius: 14, background: byVersion ? '#f3f8ff' : '#fff', border: `1px solid ${byVersion ? '#c9dcf7' : line}`, cursor: isAdmin && onSetting ? 'pointer' : 'default' }}>
                <input type="checkbox" checked={byVersion} disabled={!isAdmin || !onSetting} onChange={e => onSetting?.('pre_versions', e.target.checked)} />
                <span style={{ flex: '1 1 260px' }}><b style={{ fontSize: 13, color: PX.navy }}>Multiple sets on the same syllabus</b><span style={{ display: 'block', fontSize: 12.5, color: PX.sub }}>{byVersion ? 'Each teacher writes their own full set of questions for the same chapter. The paper prints as Version A, B, C so students get different versions.' : (isAdmin ? 'Off: teachers share one set (the admin picks the best questions). Turn on to let each teacher write a full set.' : 'Off: teachers share one set.')}</span></span>
              </label>)}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '0 0 12px', padding: '8px 10px', borderRadius: 12, background: '#faf8f3', border: `1px solid ${line}` }}>
              <b style={{ fontSize: 12.5 }}>📦 Question bank</b>
              {cleared && <button type="button" className="px-hbtn" onClick={() => exportBank('section')}>⬇ This section</button>}
              {isAdmin && <button type="button" className="px-hbtn" onClick={() => exportBank('test')}>⬇ This {cfg.noun === 'Set' ? 'set' : 'test'}</button>}
              {isAdmin && <button type="button" className="px-hbtn" onClick={() => exportBank('all')}>⬇ Everything</button>}
              <label className="px-hbtn" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>⬆ Import JSON<input type="file" accept=".json,application/json" aria-label="Import a question bank file" onChange={importBank} style={{ display: 'none' }} /></label>
              <span style={{ fontSize: 11.5, color: PX.sub }}>{isComputer ? 'Import saves each question under a setter of its test and section (the file’s uploaded_by if it names one). Duplicates are skipped.' : isAdmin ? 'Back up, move to another series, or share with another institute. Duplicates are skipped.' : 'You can export or import your own section. Duplicates are skipped.'}</span>
            </div>
              </div>
            </details>
          </>
        ) : (
          <div style={{ padding: '8px 12px', borderRadius: 10, background: PX.tint, fontSize: 13, color: PX.sub }}>
            🔒 {setterOnly ? <>Only the section setter can upload here: <b>{[...new Set(settersOf(testNo, section).map(fullName))].join(' / ') || 'none allotted yet — an admin must allot one in Panel'}</b>.{isAdmin ? ' As an admin you can also upload on behalf of a setter, verify, edit, delete, lock and choose questions.' : ''}</> : <>View only. Only {settersOf(testNo, section).map(fullName).join(' / ') || 'the section setter'} (or an admin) can upload to this section.</>}
          </div>
        )}
      </PremiumCard>
      </div>

      {!(showNotes || openNotes(testNo, section) > 0) ? <button type="button" className="px-btn ghost" style={{ display: 'flex', width: '100%', justifyContent: 'space-between', margin: '0 0 14px', padding: '12px 16px', textAlign: 'left' }} onClick={() => setShowNotes(true)}><span><b>💬 Review notes ({notesOf(testNo, section).length})</b> <span style={{ color: PX.sub, fontSize: 12.5 }}>· ask a verifier for changes</span></span><span>▸</span></button> : <PremiumCard title={`Review notes (${notesOf(testNo, section).length})`} subtitle={`${tid(testNo)} · ${section} — a verifier can ask for changes here; open notes block verification until they are resolved`}>
        {openNotes(testNo, section) === 0 && <div style={{ textAlign: 'right', marginBottom: 6 }}><button type="button" className="px-hbtn" onClick={() => setShowNotes(false)}>Hide</button></div>}
        {notesOf(testNo, section).length === 0 && <div style={{ fontSize: 13, color: PX.sub, marginBottom: 8 }}>No notes yet.</div>}
        {notesOf(testNo, section).map(r => (
          <div key={r.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '8px 0', borderTop: `1px solid ${line}`, opacity: r.status === 'resolved' ? 0.65 : 1 }}>
            <span style={{ fontSize: 18 }}>{r.status === 'resolved' ? '✅' : '💬'}</span>
            <div style={{ flex: 1, fontSize: 13.5 }}>
              <div style={{ whiteSpace: 'pre-wrap' }}>{r.note}</div>
              <div style={{ fontSize: 11.5, color: PX.sub, marginTop: 2 }}>{r.author}{r.status === 'resolved' ? ` · resolved by ${r.resolved_by || '?'}` : ''}</div>
            </div>
            {r.status === 'open' ? <button className="px-hbtn" onClick={() => setNoteStatus(r, 'resolved')}>Resolve</button> : isAdmin ? <button className="px-hbtn" onClick={() => setNoteStatus(r, 'open')}>Reopen</button> : null}
            {(isAdmin || nameMatches(r.author, realFirst(currentUser?.matchName || currentUser?.name))) && <button className="px-hbtn" onClick={() => delNote(r)} aria-label="Delete note">🗑</button>}
          </div>))}
        <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <input className="px-input" style={{ flex: '1 1 240px' }} value={newNote} onChange={e => setNewNote(e.target.value)} onKeyDown={e => e.key === 'Enter' && addNote()} placeholder="e.g. Q7 has two correct answers; Q12 needs an explanation" aria-label="New review note" />
          <button className="px-btn gold" onClick={addNote}>Add note</button>
        </div>
      </PremiumCard>}

      <PremiumCard title="Questions in this section" subtitle={secList.length ? 'Click a question to see its options and answer' : ''}
        right={mayEdit && secList.length ? <button className="px-hbtn" onClick={() => setPicked(picked.length === secList.filter(canModify).length ? [] : secList.filter(canModify).map(q => q.id))}>{picked.length === secList.filter(canModify).length ? 'Clear selection' : 'Select all'}</button> : null}>
        {secList.length > 2 && (
          <QuestionFilterBar list={secList} value={qf} onChange={setQf} shown={listShown.length} showChosen={isAdmin && !byVersion} showOffPlan={offList.length > 0} />)}
        {mayEdit && picked.length > 0 && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '8px 10px', margin: '0 0 8px', borderRadius: 12, background: '#fff6dc', border: '1px solid #e9d9b0', position: 'sticky', top: 0, zIndex: 3 }}>
            <b style={{ fontSize: 13 }}>{picked.length} selected</b>
            <select className="px-input" style={{ width: 'auto' }} aria-label="Target test" value={moveTo.test || testNo} onChange={e => setMoveTo({ ...moveTo, test: e.target.value })}>{cfg.tests.map(t => <option key={t.no} value={t.no}>{tid(t.no)}</option>)}</select>
            <select className="px-input" style={{ width: 'auto' }} aria-label="Target section" value={moveTo.section || section} onChange={e => setMoveTo({ ...moveTo, section: e.target.value })}>{cfg.sections.map(x => <option key={x.label} value={x.label}>{x.short}</option>)}</select>
            <button className="px-btn gold" onClick={() => moveSelected(false)}>Move</button>
            <button className="px-btn ghost" onClick={() => moveSelected(true)}>Copy</button>
            <button className="px-btn ghost" style={{ color: PX.bad }} onClick={deletePicked}>🗑 Delete</button>
          </div>)}
        {!canPreview(testNo, section) ? <div style={{ padding: 16, color: PX.sub, fontSize: 13 }}>🔒 {secList.length} question(s) uploaded by {[...new Set(settersOf(testNo, section).map(fullName))].join(' / ') || 'the setter'}. Only the setter of this section (and its verifier and the admin) can preview its questions.</div>
          : embargoed(testNo, section) ? <div style={{ padding: 16, color: PX.sub, fontSize: 13 }}>🔒 {secList.length} question(s) uploaded. The questions stay hidden from other staff until {fmtShort(dateOf(testNo))} (embargo).</div>
          : !secList.length ? <div style={{ padding: 16, color: PX.sub, fontSize: 13 }}>Nothing uploaded yet.</div> : listShown.slice(0, limN).map(({ q, i }) => (
          <div key={q.id} className="msb-q" style={{ borderTop: i ? `1px solid ${line}` : 'none', padding: isMobile ? '12px 0' : '8px 0' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: isMobile ? 'center' : 'flex-start', flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
              {canModify(q) && <input type="checkbox" aria-label={`Select question ${i + 1}`} checked={picked.includes(q.id)} onChange={() => toggle(q.id)} style={{ marginTop: 4 }} />}
              <button style={{ all: 'unset', cursor: 'pointer', flex: isMobile ? '1 1 calc(100% - 36px)' : 1, fontSize: isMobile ? 14.5 : 13.5, lineHeight: 1.45 }} onClick={() => setOpen(open === q.id ? '' : q.id)}><b>Q{startOf(section) + i}.</b> {q.passage ? <span title="Has a reading passage">📖 </span> : null}{q.image_data ? <span title="Has a figure">🖼 </span> : null}<span dangerouslySetInnerHTML={{ __html: mathToHtml(q.question) }} /></button>
              {secList.length > sec.q || multiTeachers ? <span title={q.uploaded_by ? `Set by ${fullName(q.uploaded_by)}` : ''} style={{ fontSize: 11, color: PX.sub, whiteSpace: 'nowrap' }}>{q.uploaded_by ? fullName(q.uploaded_by) : ''}</span> : null}
              {byVersion && flav.length > 0 && (() => { const f = flav.find(x => x.by === (String(q.uploaded_by || '').trim() || '(unknown)')); const idx = f ? f.items.findIndex(x => x.id === q.id) : -1; return f && <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 99, whiteSpace: 'nowrap', background: idx < sec.q ? '#e8f0fe' : '#f1f3f7', color: idx < sec.q ? '#1d4ed8' : '#7b8799' }}>{idx < sec.q ? `Version ${f.letter} · Q${idx + 1}` : 'Extra'}</span> })()}
              {!byVersion && (secList.length > sec.q || pickInfo.chosen > 0) && <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 99, whiteSpace: 'nowrap', background: usedIds.has(q.id) ? '#e6f5ec' : '#f1f3f7', color: usedIds.has(q.id) ? '#0f7a4c' : '#7b8799' }}>{usedIds.has(q.id) ? `In paper · Q${startOf(section) + usedList.findIndex(x => x.id === q.id)}` : 'Not used'}</span>}
              {isAdmin && !byVersion && (secList.length > sec.q || pickInfo.chosen > 0) && <button type="button" className="px-hbtn" onClick={() => toggleInPaper(q)} aria-pressed={!!q.in_paper} aria-label={q.in_paper ? 'Remove from the paper' : 'Use this question in the paper'} title={q.in_paper ? 'Chosen for the paper. Click to un-choose' : 'Choose this question for the paper'} style={{ color: q.in_paper ? '#b8923a' : undefined, fontSize: 16 }}>{q.in_paper ? '★' : '☆'}</button>}
              {chapterRule && chapters.length === 1 && !matchChapter(chapters, q.topic) && <span className="msb-off" title={`Planned chapter: ${chapters[0]}`}>Off plan</span>}
              {q.difficulty && <span style={{ fontSize: 11, color: PX.sub }}>{q.difficulty}</span>}
              {<button className="px-hbtn" onClick={() => { setStudio(q.id); setOpen('') }} aria-label={canModify(q) ? 'Edit question' : 'Open question'}>{canModify(q) ? '✎' : '👁'}</button>}
              {canModify(q) && <button className="px-hbtn" onClick={() => { setOpen(''); setEditQ(editQ?.id === q.id ? null : { ...q }) }} aria-label="Quick edit here" aria-pressed={editQ?.id === q.id} title="Quick edit right here (Ctrl+Enter saves, Esc cancels)">⚡</button>}
              {canModify(q) && <button className="px-hbtn" onClick={() => del(q)} aria-label="Delete question">🗑</button>}
            </div>
            {editQ && editQ.id === q.id && (
              <div onPaste={async e => {
                const file = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type)); if (!file) return
                e.preventDefault()
                if (!('image_data' in editQ)) return setMsg('❌ Run migration 20261211 to add pictures to questions.')
                const m = /^Option ([A-D])$/.exec(e.target?.getAttribute?.('aria-label') || '')
                try {
                  if (m) { const u = await figFromFile(file, OPTION_PIC); setEditQ(d => ({ ...d, ['option_' + m[1].toLowerCase()]: withPicture(d['option_' + m[1].toLowerCase()], u) })) }
                  else { const u = await figFromFile(file, FIGURE_PIC); setEditQ(d => ({ ...d, image_data: u })) }
                } catch (er) { setMsg('❌ ' + er.message) }
              }} onKeyDown={e => { if (e.key === 'Escape') setEditQ(null); else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit() } }} style={{ marginTop: 8, padding: 12, borderRadius: 14, background: PX.tint, border: `1px solid ${line}` }}>
                {(() => {
                  const set = patch => setEditQ({ ...editQ, ...patch }), lab = { display: 'block', fontSize: 12, fontWeight: 700, color: PX.sub, marginTop: 8 }
                  return (
                    <>
                      <label style={{ ...lab, marginTop: 0 }}>Question<textarea className="px-input" rows={3} autoFocus value={editQ.question} onChange={e => set({ question: e.target.value })} /></label>
                      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 8 }}>
                        {['a', 'b', 'c', 'd'].map(k => <label key={k} style={lab}>Option {k.toUpperCase()}{pictureOf(editQ['option_' + k]) ? <span style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '2px 0' }}><img src={pictureOf(editQ['option_' + k])} alt={`Option ${k.toUpperCase()}`} style={{ height: 34, maxWidth: 80, objectFit: 'contain', border: `1px solid ${PX.line}`, borderRadius: 6, background: '#fff' }} /><button type="button" className="px-hbtn" onClick={() => set({ ['option_' + k]: withoutPictureRaw(editQ['option_' + k]) })}>Remove picture</button></span> : null}<input className="px-input" aria-label={`Option ${k.toUpperCase()}`} placeholder="Type, or paste a picture (Ctrl+V)" value={withoutPictureRaw(editQ['option_' + k])} onChange={e => set({ ['option_' + k]: withPictureRaw(e.target.value, pictureOf(editQ['option_' + k])) })} /></label>)}
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : '1fr 1fr 2fr 1fr', gap: 8 }}>
                        <label style={lab}>Answer<select className="px-input" value={editQ.answer || ''} onChange={e => set({ answer: e.target.value || null })}>{!needAnswer && <option value="">— not set yet</option>}{['A', 'B', 'C', 'D'].map(k => <option key={k}>{k}</option>)}</select></label>
                        <label style={lab}>Level<select className="px-input" value={editQ.difficulty || ''} onChange={e => set({ difficulty: e.target.value })}><option value="">—</option><option>Easy</option><option>Medium</option><option>Hard</option></select></label>
                        <label style={lab}>Topic<input className="px-input" list="msb-chapters" value={editQ.topic || ''} onChange={e => set({ topic: e.target.value })} /></label>
                      </div>
                      {('passage' in editQ || 'image_data' in editQ) ? (
                        <>
                          <label style={lab}>Reading passage (printed once above a run of questions that share it)<textarea className="px-input" rows={3} value={editQ.passage || ''} onChange={e => set({ passage: e.target.value })} /></label>
                          <div style={{ ...lab, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span>Figure</span>
                            {editQ.image_data && <img src={editQ.image_data} alt="Figure" style={{ maxHeight: 70, borderRadius: 8, border: `1px solid ${line}` }} />}
                            <input type="file" accept="image/*" aria-label="Attach a figure" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { set({ image_data: await figFromFile(f, FIGURE_PIC) }) } catch (er) { setMsg('❌ ' + er.message) } e.target.value = '' }} />
                            <button className="px-btn ghost" type="button" onClick={() => setScanEdit(true)}>📷 Scan figure</button>
                            {editQ.image_data && <button className="px-btn ghost" type="button" onClick={() => set({ image_data: '' })}>Remove figure</button>}
                          </div>
                        </>
                      ) : <div style={{ fontSize: 12, color: PX.sub, marginTop: 8 }}>Run migration 20261211 to add passages and figures.</div>}
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}><button className="px-btn ghost" onClick={() => setEditQ(null)}>Cancel</button><button className="px-btn gold" onClick={saveEdit}>Save question</button></div>
                    </>
                  )
                })()}
              </div>
            )}
            {open === q.id && (
              <div style={{ marginTop: 6, marginLeft: 18, fontSize: 13, lineHeight: 1.55 }}>
                {['A', 'B', 'C', 'D'].map(k => <div key={k} style={{ fontWeight: q.answer === k ? 700 : 400, color: q.answer === k ? PX.ok : undefined }}>({k}) <span dangerouslySetInnerHTML={{ __html: mathToHtml(q['option_' + k.toLowerCase()]) }} />{q.answer === k ? ' ✓' : ''}</div>)}
                {q.explanation && <div style={{ color: PX.sub }}>Exp: <span dangerouslySetInnerHTML={{ __html: mathToHtml(q.explanation) }} /></div>}
                <div style={{ color: PX.sub, fontSize: 12 }}>{[q.topic, q.uploaded_by].filter(Boolean).join(' · ')}</div>
              </div>
            )}
          </div>
        ))}
        {listShown.length > limN && <div style={{ textAlign: 'center', paddingTop: 10, borderTop: `1px solid ${line}` }}><button type="button" className="px-btn ghost" onClick={() => setLim({ k: `${testNo}|${section}|${qKey}`, n: limN + 15 })}>Show {Math.min(15, listShown.length - limN)} more · {limN} of {listShown.length} shown</button></div>}
      </PremiumCard>
      {binCount > 0 && (!showBin ? <button type="button" className="px-btn ghost" style={{ display: 'flex', width: '100%', justifyContent: 'space-between', margin: '0 0 14px', padding: '12px 16px', textAlign: 'left' }} onClick={() => setShowBin(true)}><span><b>🗑 Recycle bin ({binCount})</b> <span style={{ color: PX.sub, fontSize: 12.5 }}>· restore deleted questions</span></span><span>▸</span></button> : <PremiumCard title={`Recycle bin (${binCount})`} subtitle="Deleted questions can be restored by the setter or an admin" right={<button className="px-hbtn" onClick={() => setShowBin(v => !v)}>{showBin ? 'Hide' : 'Show'}</button>}>
        {showBin && (bin === null ? <div style={{ padding: 12, color: PX.sub, fontSize: 13 }}>Loading…</div> : !binSeen.length ? <div style={{ padding: 12, color: PX.sub, fontSize: 13 }}>{bin.length ? 'Nothing of yours here — deleted questions of other sections are visible only to their setters and the admin.' : 'Empty.'}</div> : binSeen.slice(0, 100).map(q => (
          <div key={q.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 0', borderTop: `1px solid ${line}`, fontSize: 13 }}>
            <span style={{ flex: 1 }}>{embargoed(q.test_no, q.section) ? '(hidden until test date)' : q.question.slice(0, 90)} <span style={{ color: PX.sub, fontSize: 11 }}>· {tid(q.test_no)} · {q.section} · deleted by {q.deleted_by || '?'}</span></span>
            {canModify(q) && <button className="px-hbtn" onClick={() => restore(q)}>↩ Restore</button>}
            {isAdmin && <button className="px-hbtn" onClick={() => purge(q)} aria-label="Delete forever">✖</button>}
          </div>)))}
      </PremiumCard>)}
      {preview && (
        <PaperPreview html={preview.html} title={preview.title} isAdmin={isAdmin} restart={!!cfg.restart} onClose={() => setPreview(null)}
          onPrint={out => { if (!preview.key && !okToPrint(preview.t)) return; audit(preview.key ? 'print_key' : 'print_paper', `${series}:${preview.t}`, { from: 'preview' }); const w = window.open('', '_blank'); if (!w) return setMsg('❌ Allow pop-ups to print'); w.document.write(out.replace('</body>', '<script>window.onload=()=>window.print()</script></body>')); w.document.close() }} />
      )}
      {studio != null && secList.some(x => x.id === studio) && (
        <QuestionEditor needAnswer={needAnswer} chapters={chapterRule ? chaptersOf(testNo, section) : []} list={secList} startIndex={secList.findIndex(x => x.id === studio)} startNo={startOf(section)} title={`${sec.title || section}`} subtitle={`${tid(testNo)} · ${section}`}
          canEdit={(() => { const sq = secList.find(x => x.id === studio); return !!sq && canModify(sq) && !embargoed(testNo, section) })()} hasPictureCols={secList.some(x => 'passage' in x || 'image_data' in x)} isMobile={isMobile} onSave={saveQuestionPatch} onDelete={del} onClose={() => setStudio(null)} setMsg={setMsg} />
      )}
      {scanEdit && editQ && <ScanFigure onDone={u => { setEditQ(q => ({ ...q, image_data: u })); setScanEdit(false) }} onClose={() => setScanEdit(false)} />}
      {isMobile && mayAdd && !editorInView && !embargoed(testNo, section) && <button type="button" className="msb-fab" onClick={() => jump('msb-editor')}>＋ Add questions</button>}
    </div>
  )
}
