// OmrDesk.jsx — the OMR tab, shared by Mission Sainik and Mission Foundation. Everything that differs between the two (series, tests, sections, marks,
// where the key comes from, where marks are saved) comes from the program adapter `P` (see omrPrograms.js).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { GUESTS_KEY, parseGuests } from './lib/missionSainikStudents'
import { withPhotoLinks } from './useSainikRoster'
import { RESULT_CLASS_KEYS, studentKey, placeStudents, parseSetting, RESULT_CLASSES_KEY, autoPlaceFromScan } from './lib/resultClasses'
import { studentIndex } from './lib/omrMarks'
import { loadAll } from './lib/mockTestStore'
import { withOnlyOmr } from './lib/missionSainikExam'
import { toSainikClasses, CLASS_LABELS } from './useSainikRoster'
import { listFolders, loadFolder, saveFolder, uploadSheetPic, sheetPicUrls, keepSheet, sheetsForTest, removeSheetPics, loadPrivateKey, savePrivateKey } from './lib/omrFolders'
import { PremiumCard, PX } from './premiumUI'
import { keyToText } from './lib/omrKey'
import { omrSheetsHtml, rollFromGcc } from './lib/omrSheet'
import { OmrStudentsPanel } from './MissionSainikOmrStudents'
import MissionSainikOmrScan from './MissionSainikOmrScan'
import MissionSainikOmrResults from './MissionSainikOmrResults'
import MissionSainikOmrCompare from './MissionSainikOmrCompare'
import MissionSainikOmrFilter from './MissionSainikOmrFilter'
import MissionSainikOmrAdvanced from './MissionSainikOmrAdvanced'
import { emptyFilter, isActive, filterItems, checkedFacts } from './lib/omrFilter'
import { subjectToppersHtml, classComparisonHtml, gradeDistributionHtml, absenteesHtml, resultSlipsHtml, markRegisterHtml, resultPackHtml } from './lib/omrPrintPack'
import { buildReports, reportCardsHtml, classSummaryHtml, meritListHtml, sectionMax, byClassHtml, filterReports } from './lib/omrReport'
import { similarPairs, similarityMatrix, similarityHtml } from './lib/omrSimilarity'
import { analyseItems, analysisMatrix, analysisHtml, messagesOf, FLAG_TEXT } from './lib/omrAnalysis'
import { roomOfStudent } from './lib/missionSainikSeating'
import { splitKeys, packKeys } from './lib/omrClassKeys'
import { parseKey, parseBatch, scoreSheet, resultsMatrix } from './lib/omrCheck'
import { downloadCsv } from './lib/missionSainikExport'
import { readSel, writeSel } from './lib/omrSync'
import { mergeSheetLines } from './lib/omrFix'
import { applyKeyFix, fixImpact, fixText } from './lib/omrKeyFix'

const fmtDay = iso => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '')
const PAGE_W = 794, PAGE_H = 1123      // A4 at 96 dpi

// a colour per class, so Achiever, Leader and Champion are easy to tell apart
const CLASS_TONES = { achiever: ['#e8eefb', '#1e3a8a'], leader: ['#e8f5ee', '#0f6b43'], champion: ['#fff5e0', '#8a5300'], combined: ['#f3e8fb', '#6b21a8'] }
const classTone = b => { const k = Object.keys(CLASS_TONES).find(x => String(b || '').toLowerCase().includes(x)); const [bg, fg] = CLASS_TONES[k] || ['#eef1f6', '#2e3b52']; return { bg, fg } }

export default function OmrDesk({ P, roster: rosterNow, institute, isMobile, setMsg, today = '', audit = () => {}, isAdmin = false, who = '', onGo = null }) {
  // Each student's class AT THE TEST (from the marks already saved for it), not today's class: a student promoted or moved
  // since then is shown, filtered, printed and saved under the class they sat the test in (today's class is kept as batchNow).
  const [atTest, setAtTest] = useState(null)
  // students added from the scan (➕ new students) join the list at once, before the roster is loaded again
  const [addedStudents, setAddedStudents] = useState([])
  const rosterAll = useMemo(() => (rosterNow && addedStudents.length ? [...rosterNow.filter(s => !addedStudents.some(a => a.id === s.id)), ...addedStudents] : rosterNow), [rosterNow, addedStudents])
  const rosterT = useMemo(() => (!rosterAll || !atTest ? rosterAll : rosterAll.map(s => { const b = s.resultClass ? null : atTest(s); return b && b !== s.batch ? { ...s, batch: b, batchNow: s.batch } : s })), [rosterAll, atTest])
  // Mission Sainik results are given out in Achiever, Champion and Leader only: a student in another class today (e.g. Combined)
  // who is not in the old class lists is put in their PREVIOUS class (the latest of the three they were saved in)
  const [prevClass, setPrevClass] = useState(null)
  useEffect(() => { if (P.id !== 'sainik') return undefined; let on = true; loadAll().then(r => toSainikClasses(withOnlyOmr(r))).then(x => { if (on) setPrevClass(x.previous || new Map()) }).catch(() => {}); return () => { on = false } }, [P.id])
  const rosterP = useMemo(() => (P.id !== 'sainik' || !rosterT || !prevClass ? rosterT : rosterT.map(s => {
    if (RESULT_CLASS_KEYS.includes(s.batchKey) || RESULT_CLASS_KEYS.some(k => String(s.batch || '').toLowerCase().startsWith(k))) return s
    const k = prevClass.get(studentKey(s.gcc, s.name))
    return k ? { ...s, batch: CLASS_LABELS[k] || k, batchKey: k, batchNow: s.batchNow || s.batch, classFrom: 'previous' } : s
  })), [P.id, rosterT, prevClass])
  // ✎ the class chosen by hand on a scanned sheet (saved in the old class division, so every result screen follows it)
  const [classSet, setClassSet] = useState({})
  const roster = useMemo(() => (!rosterP || !Object.keys(classSet).length ? rosterP : rosterP.map(s => { const k = classSet[s.id]; return k && k !== s.batchKey ? { ...s, batch: CLASS_LABELS[k] || k, batchKey: k, batchNow: s.batchNow || s.batch, resultClass: true, classFrom: 'set' } : (k ? { ...s, classFrom: 'set' } : s) })), [rosterP, classSet])
  const [flt, setFlt] = useState(emptyFilter), [scanMeta, setScanMeta] = useState(() => new Map()), [scanCount, setScanCount] = useState({ shown: 0, total: 0 })
  const [repGrid, setRepGrid] = useState(true), [repAvg, setRepAvg] = useState(true)
  const [cut, setCut] = useState({ total: '', section: '' }), [showTrend, setShowTrend] = useState(false), [history, setHistory] = useState(null)
  const sel0 = useMemo(() => (onGo ? readSel() : null), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [kind, setKind] = useState(() => (sel0 && P.kinds.some(k => k.id === sel0.kind) ? sel0.kind : P.kinds[0].id))
  const tests = useMemo(() => P.tests(kind), [P, kind])
  const [testNo, setTestNo] = useState(() => { const l = P.tests(sel0 && P.kinds.some(k => k.id === sel0.kind) ? sel0.kind : P.kinds[0].id); return (sel0 && l.find(t => t.no === sel0.testNo)) ? sel0.testNo : P.firstTest(l, today).no })
  useEffect(() => { setTestNo(n => (tests.some(t => t.no === n) ? n : P.firstTest(tests, today).no)) }, [tests]) // eslint-disable-line react-hooks/exhaustive-deps
  const test = tests.find(t => t.no === Number(testNo)) || tests[0]
  const [paperCfg, setPaperCfg] = useState(null)   // { kind, config }: the order the paper is printed in
  useEffect(() => {
    let live = true
    P.loadPaperOrder?.(kind).then(config => { if (live) setPaperCfg({ kind, config }) }, () => {})
    return () => { live = false }
  }, [P.id, kind]) // eslint-disable-line react-hooks/exhaustive-deps
  const sections = useMemo(() => {
    const base = P.sections(kind, test)
    return paperCfg?.kind === kind && P.arrangeSections ? P.arrangeSections(base, paperCfg.config) : base
  }, [P, kind, test, paperCfg])
  useEffect(() => { if (onGo && test) writeSel(kind, test.no) }, [onGo, kind, test])
  const [savedTo, setSavedTo] = useState(null), [fixQ, setFixQ] = useState(''), [fixTo, setFixTo] = useState(''), [fixLog, setFixLog] = useState([])
  useEffect(() => { setFixLog([]) }, [kind, testNo])
  useEffect(() => { setSavedTo(null) }, [kind, testNo])
  const [prefill, setPrefill] = useState(true), [bookletSets, setBookletSets] = useState(false), [barcode, setBarcode] = useState(true), [spares, setSpares] = useState(1)
  const [keyText, setKeyText] = useState(''), [respText, setRespText] = useState(''), [mRight, setMRight] = useState(P.defaultRight), [mWrong, setMWrong] = useState(0), [kSet, setKSet] = useState('A'), [kShufQ, setKShufQ] = useState(false), [kShufO, setKShufO] = useState(false), [kBusy, setKBusy] = useState(false), [saving, setSaving] = useState(false), [openRow, setOpenRow] = useState(null)
  const total = sections.reduce((n, s) => n + s.q, 0)

  const opts = useMemo(() => ({
    ...P.kinds.find(k => k.id === kind), groups: P.groups, groupLabel: P.groupLabel, testCount: tests.length, testNo: test.no, prefill, bookletSets, barcode, sections, institute: institute?.name || '',
    title: [test.id, fmtDay(test.date)].filter(Boolean).join(' · '),
  }), [P, kind, tests, test, prefill, bookletSets, barcode, sections, institute])
  const preview = useMemo(() => omrSheetsHtml({ ...opts, autoPrint: false }), [opts])

  // fit the A4 preview to the width of its box
  const box = useRef(null), [scale, setScale] = useState(0.6)
  useEffect(() => {
    const el = box.current; if (!el) return
    const m = () => setScale(Math.max(0.3, Math.min(1, (el.clientWidth - 2) / PAGE_W)))
    m(); const ro = new ResizeObserver(m); ro.observe(el); return () => ro.disconnect()
  }, [])

  // the seating plan of this test (Exam arrangement), if one was saved: room and seat of each student
  const plan = useMemo(() => P.planOf(kind, test), [P, kind, test])
  const hasPlan = !!plan && Object.keys(plan.assign || {}).length > 0
  const placeOf = useMemo(() => (hasPlan ? id => roomOfStudent(plan, id) : null), [hasPlan, plan])
  const find = useMemo(() => studentIndex(roster || []), [roster])
  const keyParts = useMemo(() => splitKeys(keyText), [keyText])           // the common key + each class's own key, all inside keyText
  const key = useMemo(() => parseKey(keyParts.common, total), [keyParts, total])
  const classKeys = keyParts.classes
  const classKeyArrs = useMemo(() => Object.fromEntries(Object.entries(keyParts.classes).map(([c, t]) => [c, parseKey(t, total)])), [keyParts, total])
  const [keyTab, setKeyTab] = useState('')                                   // which key the box below edits: '' = common, or a class
  const setKeyPart = v => setKeyText(packKeys(keyTab ? keyParts.common : v, keyTab ? { ...keyParts.classes, [keyTab]: v } : keyParts.classes))
  const keyCount = Math.max(key.filter(Boolean).length, ...Object.values(classKeyArrs).map(a => a.filter(Boolean).length))
  // the key a sheet is checked against: its student's class key when that class has one, else the common key
  const classKeyFor = batch => { const b = String(batch || '').trim().toLowerCase(); if (!b) return null; if (classKeyArrs[b]) return classKeyArrs[b]; const hit = Object.keys(classKeyArrs).filter(c => b.startsWith(c) || c.startsWith(b)); return hit.length === 1 ? classKeyArrs[hit[0]] : null }  // "Pragati A" still finds the Pragati key
  const keyOfWho = who => { const st = find(who); return (st && classKeyFor(st.batch)) || key }
  // marks per question: Pre Mock is one value for every section; Mega Mock and Daily tests carry their own marks per question in each section
  const marksCfg = useMemo(() => P.marks(kind, Number(mRight) || 0, Number(mWrong) || 0, test), [P, kind, test, mRight, mWrong])
  // a class with its own paper (own marks per question) is marked with its own marks
  const marksOfWho = who => { const st = find(who); return (st?.batch && P.id === 'foundation' && P.marks(kind, Number(mRight) || 0, Number(mWrong) || 0, test, st.batch)) || marksCfg }
  const checkedAll = useMemo(() => parseBatch(respText, total).map(r => ({ who: r.who, resp: r.resp, result: scoreSheet(r.resp, keyOfWho(r.who), sections, marksOfWho(r.who)) })), [respText, key, classKeyArrs, find, total, sections, marksCfg, P, kind, test, mRight, mWrong])
  // the advanced filter: details on the sheet (from the scan), the student record, and the score. What is shown is what is printed, saved and downloaded.
  const maxBy = useMemo(() => Object.fromEntries(sectionMax(sections, marksCfg)), [sections, marksCfg])
  const factsOfChecked = row => { const st = find(row.who), roll = st ? rollFromGcc(st.gcc).roll : /^\d+$/.test(String(row.who)) ? rollFromGcc(row.who).roll : ''; return checkedFacts(row, st, scanMeta.get(roll), { maxBy }) }
  const filterOn = isActive(flt, { testNo: test.no })
  const checked = useMemo(() => (filterOn ? filterItems(checkedAll, factsOfChecked, flt, { testNo: test.no }) : checkedAll), [checkedAll, flt, filterOn, scanMeta, find, maxBy, test.no]) // eslint-disable-line react-hooks/exhaustive-deps
  // the student's own class (Achiever, Leader, Champion …) from the Students module, for the results table and its chips
  useEffect(() => {
    if (!P.classAtTest) return undefined
    let live = true; P.classAtTest(kind, test).then(f => live && setAtTest(() => f)).catch(() => live && setAtTest(null))
    return () => { live = false }
  }, [P, kind, test, savedTo])
  const clsOrder = b => { const i = ['achiever', 'champion', 'leader'].findIndex(k => String(b || '').toLowerCase().startsWith(k)); return i < 0 ? 9 : i }
  const classCounts = useMemo(() => { const m = new Map(); checkedAll.forEach(r => { const b = find(r.who)?.batch; if (b) m.set(b, (m.get(b) || 0) + 1) }); return [...m.entries()].sort((a, b) => clsOrder(a[0]) - clsOrder(b[0]) || a[0].localeCompare(b[0])).map(([b, n]) => [b, b, n]) }, [checkedAll, find])
  const batchNames = useMemo(() => [...new Set((roster || []).map(s => s.batch).filter(Boolean))].sort(), [roster])
  // progress from the earlier tests: reads the saved Mock marks once, when switched on
  useEffect(() => {
    if (!showTrend || !P.canTrend(kind)) { setHistory(null); return undefined }
    let live = true; P.loadHistory(kind, test, roster || []).then(h => live && setHistory(h)).catch(() => live && setHistory(new Map()))
    return () => { live = false }
  }, [showTrend, P, kind, test, roster])
  const reports = useMemo(() => buildReports({ rows: checked, roster: roster || [], sections, marks: marksCfg, cutoffs: cut, history, test: { no: test.no, id: test.id } }), [checked, roster, sections, marksCfg, cut, history, test])
  // answers that are alike: the same wrong options on many questions (a hint for a person to look at, never proof)
  const sim = useMemo(() => {
    if (!keyCount || checked.length < 6) return null
    const rowsS = checked.map((r, i) => { const st = find(r.who); return { id: st?.id ?? `row${i}`, name: st?.name || String(r.who), resp: r.resp } })
    return similarPairs(rowsS, key, placeOf ? id => placeOf(id) : null)
  }, [checked, key, keyCount, find, placeOf])
  // question analysis of what is shown, and result messages for parents
  const analysis = useMemo(() => (keyCount && checked.length ? analyseItems(checked, key, sections) : null), [checked, key, sections, keyCount])
  const [anOpen, setAnOpen] = useState(false)
  const reportOpts = () => ({ institute: institute?.name || '', title: opts.title ? `${opts.title} · result` : 'Test result' })
  const copyMessages = async () => {
    const list = messagesOf(reports.cards, reportOpts()); if (!list.length) return setMsg?.('There are no checked sheets.')
    try { await navigator.clipboard.writeText(list.map(m => m.text).join('\n\n──────────\n\n')); setMsg?.(`✅ ${list.length} message${list.length === 1 ? '' : 's'} copied — paste them into WhatsApp`) } catch { setMsg?.('❌ The browser blocked copying') }
  }
  const messagesCsv = () => downloadCsv(`Result_messages_${test.id}.csv`.replace(/\s+/g, '_'), [['Name', 'GCC', 'Phone', 'Message'], ...messagesOf(reports.cards, reportOpts()).map(m => [m.name, m.gcc, m.phone, m.text])])
  const printAnalysis = () => {
    const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print')
    w.document.write(analysisHtml(analysis, { title: `${opts.title || ''} · question analysis`, institute: institute?.name || '' })); w.document.close()
  }
  // keep your work: the key and the marked answers are saved in this browser, so a refresh or a closed tab does not lose them
  const draftKey = `gnsi_omr_draft:${kind}:${test.no}`
  const [draft, setDraft] = useState(null)
  useEffect(() => { try { const d = JSON.parse(localStorage.getItem(draftKey) || 'null'); setDraft(d && (d.keyText || d.respText) ? d : null) } catch { setDraft(null) } }, [draftKey])
  useEffect(() => {
    if (!keyText && !respText) return undefined
    const t = setTimeout(() => { try { localStorage.setItem(draftKey, JSON.stringify({ keyText, respText, mRight, mWrong, at: Date.now() })) } catch { /* storage full or blocked */ } }, 800)
    return () => clearTimeout(t)
  }, [keyText, respText, mRight, mWrong, draftKey])
  // 📁 A FOLDER PER TEST, kept in the cloud (table omr_test_folders + private bucket omr-sheets): the answer key, the marks
  // rule, the checked answers and every scanned sheet with its picture. Choosing a test opens its folder on any staff device;
  // every change is saved to it a moment later, and to the old folder before another test is opened.
  const fKey = `${kind}:${test.no}`
  const [folder, setFolder] = useState({ for: '', data: null, urls: {}, missing: false })
  const [folders, setFolders] = useState({ rows: [], missing: false, error: '' })
  const [fSaving, setFSaving] = useState(''), [fOpen, setFOpen] = useState(false)
  const scanRows = useRef([]), loaded = useRef(''), pics = useRef(new Map()), dirty = useRef(false), timer = useRef(null), live = useRef({})
  useEffect(() => { live.current = { fKey, kind, no: test.no, label: test.id, keyText, respText, mRight, mWrong, checked: checkedAll.length, keyed: keyCount > 0, keyOk: !P.keyLocked(test, today, isAdmin) } })
  const refreshFolders = useCallback(async () => setFolders(await listFolders(P.id)), [P.id])
  useEffect(() => { let on = true; listFolders(P.id).then(r => { if (on) setFolders(r) }); return () => { on = false } }, [P.id])
  const flush = useCallback(async (s = live.current, rows = scanRows.current) => {
    if (!dirty.current || !s.fKey) return
    dirty.current = false; clearTimeout(timer.current)
    setFSaving('saving')
    const mine = sheetsForTest(rows, s.no)
    // checked = sheets scored against the key: every read sheet once a key is there (the scan scores them), else the checker's list
    // the key: an admin's goes to the admin-only key table (the folder is readable by all staff); a teacher's only on/after the test day
    let keyInFolder = s.keyOk && !isAdmin
    if (isAdmin) {
      const k = await savePrivateKey(P.id, s.kind, s.no, s.keyText, who)
      if (k.missing) keyInFolder = true   // table not made yet: as before
      else if (!k.ok) { setFSaving('❌ answer key not saved'); setMsg?.('❌ The answer key could not be saved: ' + (k.error || 'unknown error') + '. Nothing was lost on screen; it will retry on the next change.'); dirty.current = true; return }   // never report "saved" (or blank the folder's key) when it failed
    }
    const patch = { test_label: s.label, ...(keyInFolder ? { key_text: s.keyText } : isAdmin ? { key_text: '' } : {}), resp_text: s.respText, m_right: Number(s.mRight) || 0, m_wrong: Number(s.mWrong) || 0, checked_count: Math.max(s.checked, s.keyed ? mine.length : 0) }
    if (mine.length) {
      const sheets = []
      for (const r of mine) {
        const k = `${s.fKey}|${r.id}`
        let p = pics.current.get(k)
        if (r.thumb && /^data:/.test(r.thumb) && (!p || p.thumb !== r.thumb)) {
          const path = await uploadSheetPic(P.id, s.kind, s.no, r.id, r.thumb).catch(() => '')
          p = { thumb: r.thumb, path: path || p?.path || '' }; pics.current.set(k, p)
        }
        sheets.push(keepSheet(r, p?.path || r.pic || ''))
      }
      patch.sheets = sheets; patch.sheet_count = sheets.length
    }
    const res = await saveFolder(P.id, s.kind, s.no, patch, who)
    if (res.ok && s.fKey === live.current.fKey) loaded.current = JSON.stringify([s.keyText, s.respText, Number(s.mRight), Number(s.mWrong)])
    setFSaving(res.ok ? `saved ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : res.missing ? '' : '❌ not saved')
    if (res.ok) refreshFolders()
  }, [P.id, who, refreshFolders, isAdmin])
  const touch = useCallback(() => { dirty.current = true; clearTimeout(timer.current); timer.current = setTimeout(() => flush(), 2500) }, [flush])
  // open the folder of the chosen test (the old one is saved first, by the clean-up just below)
  useEffect(() => {
    let on = true
    loadFolder(P.id, kind, test.no).then(async r => {
      const d = r.folder
      const urls = d?.sheets?.length ? await sheetPicUrls(d.sheets.map(x => x.pic)).catch(() => ({})) : {}
      if (!on) return
      if (!r.missing && !r.error) {
        const keyOk = !P.keyLocked(test, today, isAdmin)   // the answer key stays secret until the test day (admins always)
        let keyTxt = keyOk ? d?.key_text || '' : ''
        if (isAdmin) { const pk = await loadPrivateKey(P.id, kind, test.no); if (!on) return; if (pk.key) keyTxt = pk.key }   // admins: the private key table
        setKeyText(keyTxt); setRespText(d?.resp_text || '')
        r.keyTxt = keyTxt
        setMRight(d?.m_right != null ? Number(d.m_right) : P.defaultRight); setMWrong(d?.m_wrong != null ? Number(d.m_wrong) : 0)
      }
      loaded.current = !r.missing && !r.error ? JSON.stringify([r.keyTxt ?? '', d?.resp_text || '', d?.m_right != null ? Number(d.m_right) : Number(P.defaultRight), d?.m_wrong != null ? Number(d.m_wrong) : 0]) : ''
      dirty.current = false
      setFolder({ for: `${kind}:${test.no}`, data: d, urls, missing: r.missing })
    })
    return () => { on = false; if (dirty.current) flush() }
  }, [P.id, kind, test.no]) // eslint-disable-line react-hooks/exhaustive-deps
  const folderBy = useMemo(() => new Map(folders.rows.map(f => [`${f.kind}:${f.test_no}`, f])), [folders])
  const folderReady = folder.for === fKey && !folder.missing
  // a change is anything that differs from what the folder held when it was opened
  const snap = () => JSON.stringify([keyText, respText, Number(mRight), Number(mWrong)])
  useEffect(() => {
    if (!folderReady) return
    if (snap() !== loaded.current) touch()
  }, [keyText, respText, mRight, mWrong, folderReady]) // eslint-disable-line react-hooks/exhaustive-deps
  const [scanVer, setScanVer] = useState(0)
  const onRows = useCallback(rows => { const had = scanRows.current.length; scanRows.current = rows; setScanVer(v => v + 1); if (folderReady && (rows.length || had)) touch() }, [folderReady, touch])
  useEffect(() => () => { if (dirty.current) flush() }, [flush])
  // students of another course found on Mission Sainik sheets: kept in the Mission Sainik list (mission_sainik_settings 'sainik_guests')
  const saveGuests = async add => {
    const { data, error: e1 } = await supabase.from('mission_sainik_settings').select('value').eq('key', GUESTS_KEY).maybeSingle()
    if (e1) throw e1
    const map = new Map(parseGuests(data?.value).map(g => [g.id, g])); add.forEach(g => map.set(g.id, g))
    const { error } = await supabase.from('mission_sainik_settings').upsert({ key: GUESTS_KEY, value: JSON.stringify([...map.values()]), updated_by: who, updated_at: new Date().toISOString() }, { onConflict: 'key' })
    if (error) throw error
    audit('omr_keep_guests', `${kind}:${test.no}`, { students: add.length })
  }
  const setResultClass = async (st, key) => {
    if (!isAdmin) return setMsg?.('Only an admin can change a student’s class.')
    try {
      const { data, error: e1 } = await supabase.from('mission_sainik_settings').select('value').eq('key', RESULT_CLASSES_KEY).maybeSingle()
      if (e1) throw e1
      const cur = parseSetting(data?.value) || { classes: {} }
      const value = { ...cur, on: true, at: new Date().toISOString(), by: who, classes: placeStudents(cur.classes || {}, [{ s: st, key }]) }
      const { error } = await supabase.from('mission_sainik_settings').upsert({ key: RESULT_CLASSES_KEY, value: JSON.stringify(value), updated_by: who, updated_at: new Date().toISOString() }, { onConflict: 'key' })
      if (error) throw error
      setClassSet(m => ({ ...m, [st.id]: key }))
      audit('omr_set_class', `${kind}:${test.no}`, { student: st.name, to: key })
      setMsg?.(`✅ ${st.name} → ${CLASS_LABELS[key] || key} (results and reports use this class)`)
    } catch (e) { setMsg?.('❌ Could not change the class: ' + (e.message || e)) }
  }
  // 🔀 automatic: every scanned student outside Achiever / Champion / Leader (e.g. Combined) is placed — their previous class,
  // else the class of their section on this scan — and added to the old class division, so it stays for every result
  const autoDone = useRef(new Set())
  useEffect(() => {
    if (P.id !== 'sainik' || !isAdmin || !roster || !prevClass) return undefined
    const t = setTimeout(async () => {
      const find = studentIndex(roster)
      const list = autoPlaceFromScan(scanRows.current, r => (/^\d{4}$/.test(r.roll || '') ? find(r.roll) : null), autoDone.current)
      if (!list.length) return
      list.forEach(x => autoDone.current.add(x.s.id))
      try {
        const { data, error: e1 } = await supabase.from('mission_sainik_settings').select('value').eq('key', RESULT_CLASSES_KEY).maybeSingle()
        if (e1) throw e1
        const cur = parseSetting(data?.value) || { classes: {} }
        const value = { ...cur, on: true, at: new Date().toISOString(), by: who, classes: placeStudents(cur.classes || {}, list.map(x => ({ s: x.s, key: x.key }))) }
        const { error } = await supabase.from('mission_sainik_settings').upsert({ key: RESULT_CLASSES_KEY, value: JSON.stringify(value), updated_by: who, updated_at: new Date().toISOString() }, { onConflict: 'key' })
        if (error) throw error
        setClassSet(m => ({ ...m, ...Object.fromEntries(list.map(x => [x.s.id, x.key])) }))
        audit('omr_auto_class', `${kind}:${test.no}`, { students: list.length })
        const n = k => list.filter(x => x.key === k).length
        setMsg?.(`🔀 ${list.length} student${list.length === 1 ? '' : 's'} outside the three classes placed and added to the old class list — Achiever ${n('achiever')} · Champion ${n('champion')} · Leader ${n('leader')}. Change any with the class box on the sheet.`)
      } catch (e) { list.forEach(x => autoDone.current.delete(x.s.id)); setMsg?.('❌ Could not place the Combined students: ' + (e.message || e)) }
    }, 1500)
    return () => clearTimeout(t)
  }, [scanVer, roster, prevClass]) // eslint-disable-line react-hooks/exhaustive-deps
  const classChoices = useMemo(() => RESULT_CLASS_KEYS.map(k => ({ key: k, label: CLASS_LABELS[k] || k })), [])
  const emptyFolder = async (k, no) => {
    if (!isAdmin) return
    if (!window.confirm(`Empty the folder of this test?\n\nIts saved sheets, pictures, answer key and checked answers are removed from the cloud. Marks already saved stay.`)) return
    const { folder: d } = await loadFolder(P.id, k, no)
    await removeSheetPics((d?.sheets || []).map(x => x.pic)).catch(() => {})
    await saveFolder(P.id, k, no, { sheets: [], sheet_count: 0, key_text: '', resp_text: '', checked_count: 0 }, who)
    audit('omr_folder_empty', `${k}:${no}`, null)
    if (k === kind && no === test.no) { dirty.current = false; setKeyText(''); setRespText(''); setFolder(f => ({ ...f, data: null })) }
    refreshFolders(); setMsg?.('🗑 Folder emptied')
  }
  const [byClass, setByClass] = useState(P.id === 'sainik')   // class summary and merit list: one section per class (Achiever, Champion, Leader)
  const [pf, setPf] = useState({ result: '', top: 0, topN: 5 })
  const PACK = [['comparison', 'Class comparison'], ['grades', 'Grade distribution'], ['toppers', 'Subject toppers'], ['register', 'Mark register'], ['absent', 'Absentees'], ['slips', 'Result slips']]
  const [packParts, setPackParts] = useState({ comparison: true, grades: true, toppers: true, register: true, absent: true, slips: false })   // print filters (the class comes from the CLASS chips)
  const [withPhotos, setWithPhotos] = useState(true)   // student photos from the ERP on the printouts
  const printReports = async (kind2) => {
    if (!keyCount) return setMsg?.('Type or load the answer key first.')
    if (!checked.length) return setMsg?.('There are no checked sheets to print.')
    const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print')
    const o = { institute: institute?.name || '', title: opts.title ? `${opts.title} · subject-wise report` : 'Subject-wise report', date: fmtDay(test.date), classAvg: repAvg, grid: repGrid,
      marksNote: `${marksCfg.by ? 'each section has its own marks per right answer' : `${marksCfg.right} mark${marksCfg.right === 1 ? '' : 's'} for a right answer`}${marksCfg.wrong ? `, ${marksCfg.wrong} for a wrong answer` : ', no negative marking'}` }
    o.cutText = [cut.total !== '' ? `overall cut-off ${cut.total}%` : '', cut.section !== '' ? `each subject ${cut.section}%` : ''].filter(Boolean).join(', ')
    // the class chips and the print filters choose the students; By class prints each class on its own (report cards in class order)
    let rep = filterReports(reports, { result: pf.result, top: Number(pf.top) || 0, byClass })
    // 📷 the students' photos from the ERP (private storage: short-lived links made now, for this print)
    if (withPhotos && rep.count) {
      try { w.document.write('<p style="font:14px Arial;padding:20px">Loading photos…</p>') } catch { /* ignore */ }
      const byId = new Map((roster || []).map(x => [x.id, x]))
      const people = await withPhotoLinks(rep.cards.map(c => byId.get(c.id)).filter(Boolean).map(x => ({ id: x.id, photo: x.photo || '', photoPath: x.photoPath || '' })))
      const ph = new Map(people.filter(x => x.photo).map(x => [x.id, x.photo]))
      rep = { ...rep, cards: rep.cards.map(c => (ph.get(c.id) ? { ...c, photo: ph.get(c.id) } : c)) }
      try { w.document.open() } catch { /* ignore */ }
    }
    if (!rep.count) { w.close(); return setMsg?.('No student matches the print filters.') }
    const sel = [flt.batch || (byClass ? 'class-wise' : 'all classes'), pf.result === 'qualified' ? 'qualified' : pf.result === 'not' ? 'not qualified' : '', Number(pf.top) > 0 ? `top ${pf.top}${byClass || flt.batch ? ' of each class' : ''}` : ''].filter(Boolean).join(' · ')
    o.title = `${o.title} · ${sel}`; o.photos = withPhotos
    // students of the list (the chosen class) with no checked sheet
    const seen = new Set(reports.cards.map(c => c.id).filter(v => v != null))
    const absent = (roster || []).filter(x => !seen.has(x.id) && (!flt.batch || x.batch === flt.batch)).map(x => ({ name: x.name, gcc: x.gcc, batch: x.batch, phone: x.phone }))
    const html = {
      summary: () => (byClass ? byClassHtml('summary', rep, o) : classSummaryHtml(rep, o)),
      merit: () => (byClass ? byClassHtml('merit', rep, o) : meritListHtml(rep, o)),
      cards: () => reportCardsHtml(rep, o),
      toppers: () => subjectToppersHtml(rep, o, { byClass, n: Number(pf.topN) || 5 }),
      comparison: () => classComparisonHtml(rep, o),
      grades: () => gradeDistributionHtml(rep, o),
      absent: () => absenteesHtml(absent, o),
      slips: () => resultSlipsHtml(rep, o),
      register: () => markRegisterHtml(rep, o),
      pack: () => resultPackHtml(rep, o, { parts: PACK.filter(([k]) => packParts[k]).map(([k]) => k), absent, byClass, n: Number(pf.topN) || 5 }),
    }[kind2] || (() => reportCardsHtml(rep, o))
    w.document.write(html()); w.document.close()
    audit(kind2 === 'summary' ? 'print_omr_summary' : kind2 === 'cards' || kind2 === 'merit' ? 'print_omr_reports' : 'print_omr_' + kind2, `${kind}:${test.no}`, { students: rep.count, filters: sel })
  }
  // the key is secret until the test day: only an admin may load it from the question bank before then
  const canKey = !P.keyLocked(test, today, isAdmin)
  const loadKey = async () => {
    if (!canKey) return setMsg?.('🔒 The answer key is locked until the test date.')
    setKBusy(true)
    try {
      const { key: k, short } = await P.loadKey({ kind, test, sections, set: kSet, shuffleQ: kShufQ, shuffleOpts: kShufO, cls: flt.batch || "" })
      if (!k.some(Boolean)) setMsg?.('❌ No questions with answers are saved for this test yet.')
      else { setKeyText(keyToText(k)); setMsg?.(short.length ? `✅ Key loaded — still missing: ${short.map(x => `${x.label} (${x.have}/${x.need})`).join(', ')}` : `✅ Key loaded from the question bank (${total} answers, Set ${kSet})`) }
    } catch (e) { setMsg?.('❌ Could not load the questions: ' + (e.message || e)) }
    setKBusy(false)
  }
  // Foundation: load every class's own key (Udaan, Pragati …) so each class's sheets are checked against its own questions
  const loadClassKeys = async () => {
    if (!canKey) return setMsg?.('🔒 The answer key is locked until the test date.')
    setKBusy(true)
    try {
      const next = {}, lines = []
      for (const g of P.groups) {
        const { key: k, short } = await P.loadKey({ kind, test, sections, set: kSet, shuffleQ: kShufQ, shuffleOpts: kShufO, cls: g })
        if (k.some(Boolean)) next[String(g).toLowerCase()] = keyToText(k)
        lines.push(`${g}: ${k.filter(Boolean).length}/${total}${short.length ? ' (missing ' + short.map(x => x.label).join(', ') + ')' : ''}`)
      }
      setKeyText(packKeys(keyParts.common, next))  // never copy one class's key into the common key — a class without its own key would silently be marked against it
      setMsg?.(Object.keys(next).length ? `✅ Class keys loaded — ${lines.join(' · ')}. Each sheet is now checked against its own class.` : '❌ No questions with answers are saved for any class yet.')
    } catch (e) { setMsg?.('❌ Could not load the class keys: ' + (e.message || e)) }
    setKBusy(false)
  }
  // checked scores → Mock marks (only the scanned students change; everyone else's saved marks stay)
  const canSaveMarks = isAdmin && P.canSave(kind)
  const savingNow = useRef(false)   // OK pressed again during a save must not start a second one
  const saveMarks = async () => {
    if (!keyCount) return setMsg?.('Type or load the answer key first.')
    if (savingNow.current) return setMsg?.('⏳ The marks are still being saved. Press OK again when this save is finished.')
    savingNow.current = true
    try { await saveChecked() } finally { savingNow.current = false }
  }
  const saveChecked = async () => {
    setSaving(true)
    try {
      const plan = await P.prepareSave({ kind, test, roster: roster || [], checked, who })
      if (plan.noSubjects) { setMsg?.('❌ Students matched, but none of the OMR sections match this test\'s subject papers, so nothing can be saved. Open Mission Foundation → this test → Papers and check the subject names.'); setSaving(false); return }
      if (!plan.matchedCount) { setMsg?.(`❌ None of the ${checked.length} sheets matched a student${plan.unmatched.length ? ' (' + plan.unmatched.slice(0, 3).join(', ') + '…)' : ''}.`); setSaving(false); return }
      if (!window.confirm(`Save to ${kind === 'daily' ? 'Class test marks' : P.noun === 'marks' ? 'Mock marks' : P.noun} · ${test.id}?\n\n${plan.summary}${plan.unmatched.length ? `\n\n${plan.unmatched.length} sheet(s) could not be matched and are skipped.` : ''}`)) { setSaving(false); return }
      await plan.commit()
      audit('omr_save_marks', `${kind}:${test.no}`, { students: plan.matchedCount }); setSavedTo(test.id)
      saveFolder(P.id, kind, test.no, { marks_saved_at: new Date().toISOString(), marks_saved_by: who }, who).then(r => { if (r.ok) refreshFolders() })
      setMsg?.(`✅ ${plan.matchedCount} student${plan.matchedCount === 1 ? '' : 's'} saved to ${kind === 'daily' ? 'Class test marks' : P.noun === 'marks' ? 'Mock marks' : P.noun} for ${test.id}${plan.unmatched.length ? ` · ${plan.unmatched.length} skipped (not matched)` : ''} · fix or replace any sheet and press OK again to save the corrected marks`)
    } catch (e) { setMsg?.('❌ ' + (e.message || e)) }
    setSaving(false)
  }
  // ✔ OK on the scanned sheets: they go to the checker, the answer key is loaded from the question bank when none is typed, and the marks are saved to Mock marks
  const [pendingSave, setPendingSave] = useState(false)
  const okAndSave = async lines => {
    setRespText(t => mergeSheetLines(t, lines))
    if (!canSaveMarks) { setMsg?.(`✅ Sent to the checker below — only an admin can save to ${P.noun === 'marks' ? 'Mock marks' : P.noun}`); return }
    if (!keyCount) {
      if (!canKey) { setMsg?.('🔒 The answer key is locked until the test date. Type it in the card below and press OK again.'); return }
      try {
        const { key: k } = await P.loadKey({ kind, test, sections, set: kSet, shuffleQ: kShufQ, shuffleOpts: kShufO, cls: flt.batch || "" })
        if (!k.some(Boolean)) { setMsg?.('❌ No answer key yet: type it in the card below (or save the questions with answers) and press OK again.'); return }
        setKeyText(keyToText(k))
      } catch (e) { setMsg?.('❌ Could not load the answer key: ' + (e.message || e)); return }
    }
    setPendingSave(true)
  }
  useEffect(() => { if (pendingSave && keyCount && checked.length) { setPendingSave(false); saveMarks() } }, [pendingSave, keyCount, checked]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!pendingSave) return undefined; const t = setTimeout(() => setPendingSave(false), 8000); return () => clearTimeout(t) }, [pendingSave])
  // auto detect: when (almost) every scanned sheet carries the same test number, switch to that test (once per batch of new sheets)
  const scanSize = useRef(0)
  useEffect(() => {
    if (!scanMeta.size) { scanSize.current = 0; return }
    if (scanMeta.size === scanSize.current) return       // an edit of a sheet already read must not switch the test again
    scanSize.current = scanMeta.size
    const count = new Map(); scanMeta.forEach(m => { const t = Number(m.test); if (t) count.set(t, (count.get(t) || 0) + 1) })
    const top = [...count].sort((a, b) => b[1] - a[1])[0]
    if (!top || top[0] === test.no || !tests.some(x => x.no === top[0]) || top[1] < Math.ceil(scanMeta.size * 0.8)) return
    const t = tests.find(x => x.no === top[0])
    if (keyCount && !window.confirm(`${top[1]} of ${scanMeta.size} sheets say they are for ${t.id}, but you are on ${test.id} with an answer key loaded.\n\nSwitch to ${t.id}? (Its answer key must then be loaded again.)`)) return
    setTestNo(t.no)
    setMsg?.(`🎯 ${top[1]} of ${scanMeta.size} sheets are for ${t.id}: switched to it`)
  }, [scanMeta]) // eslint-disable-line react-hooks/exhaustive-deps
  const printKey = () => {
    if (!keyCount) return setMsg?.('Type the answer key first.')
    const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print')
    w.document.write(omrSheetsHtml({ ...opts, prefill: true, keyLabel: 'MASTER KEY — DO NOT HAND OUT', key, autoPrint: true })); w.document.close()
    audit('print_omr_key', `${kind}:${test.no}`, null)
  }
  // a wrong key found after checking: change one answer (or make it either / bonus) and every sheet is re-scored at once
  const applyFix = () => {
    // fix the key of the tab being edited: a class key only changes that class's sheets, the common key the rest
    const base = keyTab ? classKeyArrs[keyTab] || [] : key
    const f = applyKeyFix(base, { q: fixQ, to: fixTo }, total)
    if (!f.ok) return setMsg?.('❌ ' + f.error)
    const mine = checkedAll.filter(r => keyOfWho(r.who) === base)
    const im = fixImpact(mine.map(r => ({ resp: r.resp })), base, f.key, sections, marksCfg)
    const label = keyTab ? keyTab[0].toUpperCase() + keyTab.slice(1) + ' ' : ''
    setFixLog(l => [...l, { text: label + fixText(f), prev: keyText, im }])
    setKeyText(keyTab ? packKeys(keyParts.common, { ...keyParts.classes, [keyTab]: keyToText(f.key) }) : packKeys(keyToText(f.key), keyParts.classes))
    setFixQ(''); setFixTo('')
    setMsg?.(`✅ ${label}${fixText(f)} — ${im.total ? `${im.up} student${im.up === 1 ? '' : 's'} gain, ${im.down} lose` : 'no sheets checked yet'}`)
    audit('omr_key_fix', `${kind}:${test.no}`, { q: f.q, to: f.to, cls: keyTab || null })
  }
  const undoFix = () => { const last = fixLog[fixLog.length - 1]; if (!last) return; setKeyText(last.prev); setFixLog(l => l.slice(0, -1)) }
  const print = (students = []) => {
    const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print')
    w.document.write(omrSheetsHtml({ ...opts, autoPrint: true }, students)); w.document.close()
    audit(students.length ? 'print_omr_students' : 'print_omr', `${kind}:${test.no}`, students.length ? { sheets: students.length } : null)
  }
  const chip = on => ({ padding: '6px 14px', borderRadius: 99, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.navy, fontWeight: 800, fontSize: 13, cursor: 'pointer' })

  // The OMR page in five steps, so staff see one job at a time (the work of every step stays as it is when you switch)
  const OMR_STEPS = [['print', '1', 'Print sheets'], ['scan', '2', 'Scan'], ['check', '3', 'Key & check'], ['results', '4', 'Results & print'], ['analysis', '5', 'Analysis']]
  const [step, setStepRaw] = useState(() => { try { return localStorage.getItem(`omr-step:${P.id}`) || 'scan' } catch { return 'scan' } })
  const setStep = v => { setStepRaw(v); try { localStorage.setItem(`omr-step:${P.id}`, v) } catch { /* storage blocked */ } }
  const show = (...ids) => (ids.includes(step) ? undefined : { display: 'none' })
  return (
    <>
      <div className="omr-steps" style={{ position: 'sticky', top: 'calc(var(--app-bar, 56px) + 4px)', zIndex: 5, background: '#fff', border: `1px solid ${PX.line}`, borderRadius: 16, padding: isMobile ? '10px' : '12px 16px', marginBottom: 14, boxShadow: '0 8px 20px -14px rgba(19,42,79,.45)' }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
          {P.kinds.length > 1 && P.kinds.map(k => <button key={k.id} type="button" style={chip(kind === k.id)} onClick={() => setKind(k.id)}>{k.label}</button>)}
          <select className="px-input" aria-label="Test" style={{ width: 'auto', minWidth: isMobile ? 0 : 220, flex: isMobile ? '1 1 100%' : '0 1 auto', fontWeight: 800 }} value={test.no} onChange={e => setTestNo(Number(e.target.value))}>
            {tests.map(t => <option key={t.no} value={t.no}>{t.id} · {fmtDay(t.date)}</option>)}
          </select>
          {!isMobile && <span style={{ fontSize: 12.5, color: PX.sub }}>{total} questions · {checkedAll.length} checked{savedTo ? ' · ✅ marks saved' : ''}</span>}
        </div>
        <div role="tablist" aria-label="OMR steps" style={{ display: 'grid', gridTemplateColumns: `repeat(${OMR_STEPS.length}, minmax(0, 1fr))`, gap: 6 }}>
          {OMR_STEPS.map(([id, n, label]) => { const on = step === id
            const badge = id === 'check' && checkedAll.length ? checkedAll.length : id === 'results' && keyCount && checked.length ? '✓' : ''
            return <button key={id} type="button" role="tab" aria-selected={on} onClick={() => setStep(id)} style={{ padding: isMobile ? '8px 4px' : '9px 10px', borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'center', border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? PX.navy : '#fff', color: on ? '#fff' : PX.ink, lineHeight: 1.15 }}>
              <b style={{ display: 'block', fontSize: isMobile ? 15 : 13 }}>{n}{badge ? <span style={{ marginLeft: 5, fontSize: 10.5, padding: '1px 6px', borderRadius: 99, background: on ? 'rgba(255,255,255,.2)' : PX.goldBg, color: on ? '#fff' : PX.navy }}>{badge}</span> : null}</b>
              <span style={{ fontSize: isMobile ? 10.5 : 12.5, fontWeight: 700 }}>{label}</span></button> })}
        </div>
      </div>
      <PremiumCard style={show('print')} title="OMR answer sheets" subtitle={`The same sheet layout as the printed Pre Mock sheet: name, roll number, test number, ${P.groupWord.toLowerCase()} and the answer boxes.`}>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(280px, 1fr) minmax(0, 1.1fr)', gap: 18, alignItems: 'start' }}>
          <div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, marginBottom: 12 }}>
              <input type="checkbox" checked={prefill} onChange={e => setPrefill(e.target.checked)} /> Darken this test’s number on the sheet
            </label>
            <div style={{ fontSize: 12.5, color: PX.sub, marginBottom: 12, lineHeight: 1.5 }}>
              <b style={{ color: PX.navy }}>{total} questions</b> in {sections.length} section{sections.length === 1 ? '' : 's'}:<br />{sections.map(s => `${s.label} (${s.q})`).join(' · ')}
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 12, fontSize: 13, fontWeight: 700 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={bookletSets} onChange={e => setBookletSets(e.target.checked)} /> Booklet set bubbles (A–D)</label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={barcode} onChange={e => setBarcode(e.target.checked)} /> Barcode on student sheets</label>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button type="button" className="px-btn gold" onClick={() => print(Array(Math.max(1, Math.min(500, Number(spares) || 1))).fill(null))}>🖨 Print {Math.max(1, Number(spares) || 1) === 1 ? 'a blank sheet' : `${Math.max(1, Math.min(500, Number(spares) || 1))} blank sheets`}</button>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: PX.sub }}>Copies <input className="px-input" type="number" min="1" max="500" style={{ width: 70 }} value={spares} onChange={e => setSpares(e.target.value)} aria-label="Number of blank sheets" /></label>
            </div>
            <div style={{ fontSize: 12, color: PX.sub, marginTop: 8, lineHeight: 1.5 }}>Use the browser’s “Save as PDF” to keep a copy. Print at 100% (actual size) with “Background graphics” on, and scan one printed sheet to check it against your OMR software.</div>
          </div>
          <div ref={box} style={{ minWidth: 0 }}>
            <div style={{ height: PAGE_H * scale, border: `1px solid ${PX.line}`, borderRadius: 8, overflow: 'hidden', background: '#e8e8e8' }}>
              <iframe title="OMR sheet preview" srcDoc={preview} sandbox="" style={{ width: PAGE_W, height: PAGE_H, border: 0, transform: `scale(${scale})`, transformOrigin: 'top left', background: '#fff', pointerEvents: 'none' }} />
            </div>
          </div>
        </div>
      </PremiumCard>

      <PremiumCard style={show('print')} title="OMR sheet for each student" subtitle={`${test.id} · roll number from the GCC number and the name already written and darkened`}>
        <OmrStudentsPanel onPrint={print} isMobile={isMobile} placeOf={placeOf} roster={roster} groups={P.groups} groupWord={P.groupWord} autoGroup={P.autoGroup} simple={P.id !== 'sainik'} />
        {!hasPlan && P.id === 'sainik' && kind !== 'daily' && <div style={{ fontSize: 12, color: PX.sub, marginTop: 8 }}>Tip: save a seating plan for this test in <b>Exam arrangement</b> and the room and seat can be printed on each sheet, and the sheets sorted in seating order.</div>}
      </PremiumCard>

      <PremiumCard style={show('scan', 'check', 'results')} title="Filter" subtitle="Narrow the scanned sheets and the checked results by the details on the sheet — what you see here is what the report cards, CSV downloads and Mock marks save use">
        <MissionSainikOmrFilter groups={P.groups} groupWord={P.groupWord} value={flt} onChange={setFlt} batches={batchNames} sections={[...new Set(sections.map(s => s.label))]} testNo={test.no} isMobile={isMobile}
          shown={scanCount.total ? scanCount.shown : checked.length} total={scanCount.total || checkedAll.length} />
      </PremiumCard>

      {P.id === 'sainik' && onGo && step === 'results' && <MissionSainikOmrResults kind={kind} test={test} checkedCount={checkedAll.length} savedTo={savedTo} onGo={onGo} isMobile={isMobile} />}

      <div id="omr-folders" style={{ scrollMarginTop: 80 }} />
      <PremiumCard style={show('scan')} title="📁 Test folders" subtitle="Every test keeps its own folder in the cloud: scanned sheets with their pictures, the answer key, the checked answers and whether the marks were saved. Open a folder to carry on from any device.">
        {folders.missing || folder.missing
          ? <div style={{ fontSize: 13, color: '#8a5a00', background: '#fff8d6', border: '1px solid #e6c84a', borderRadius: 10, padding: '9px 12px' }}>The test folders are not set up yet: an admin must run <b>supabase/migrations/20270112_omr_test_folders.sql</b> once in the Supabase SQL editor. Until then the work is kept only in this browser.</div>
          : <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10, fontSize: 12.5, color: PX.sub, fontWeight: 700 }}>
              <span>Open now: <b style={{ color: PX.navy }}>{test.id}</b></span>
              <span style={{ padding: '2px 10px', borderRadius: 99, background: fSaving.startsWith('❌') ? '#fde8e8' : '#e9f7ef', color: fSaving.startsWith('❌') ? '#b42318' : '#0f7a4c' }}>{!folderReady ? '⏳ opening…' : fSaving === 'saving' ? '⏳ saving…' : fSaving ? `☁ ${fSaving}` : '☁ kept in the cloud'}</span>
              <button type="button" className="px-hbtn" onClick={() => { dirty.current = true; flush() }} disabled={!folderReady}>💾 Save now</button>
              <button type="button" className="px-hbtn" onClick={() => setFOpen(o => !o)}>{fOpen ? 'Hide all folders' : `Show all folders (${folders.rows.filter(f => f.kind === kind).length})`}</button>
              {folders.error && <span style={{ color: '#b42318' }}>❌ {folders.error}</span>}
            </div>
            {fOpen && <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10 }}>
                {tests.map(t => {
                  const f = folderBy.get(`${kind}:${t.no}`), on = t.no === test.no, has = f && (f.sheet_count || f.checked_count)
                  return <div key={t.no} style={{ borderRadius: 12, border: `1.5px solid ${on ? PX.navy : PX.line}`, background: on ? '#f1f5ff' : has ? '#fff' : '#fafbfc', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <button type="button" onClick={() => { setTestNo(t.no); setTimeout(() => document.getElementById('omr-folders')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60) }} style={{ all: 'unset', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 3 }} title={`Open the folder of ${t.id}`}>
                      <span style={{ fontSize: 22, lineHeight: 1 }}>{has ? '📂' : '📁'}</span>
                      <b style={{ color: PX.navy, fontSize: 13.5 }}>{t.id}</b>
                      <span style={{ fontSize: 11.5, color: PX.sub }}>{fmtDay(t.date) || '—'}</span>
                      <span style={{ fontSize: 12, color: has ? '#0f4c81' : PX.sub, fontWeight: 700 }}>{f ? `${f.sheet_count || 0} sheet${f.sheet_count === 1 ? '' : 's'} · ${f.checked_count || 0} checked` : 'empty'}</span>
                      {f?.marks_saved_at && <span style={{ fontSize: 11.5, color: '#0f7a4c', fontWeight: 700 }}>✅ marks saved {new Date(f.marks_saved_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>}
                      {f?.updated_at && <span style={{ fontSize: 11, color: PX.sub }}>updated {new Date(f.updated_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{f.updated_by ? ` · ${f.updated_by}` : ''}</span>}
                    </button>
                    {isAdmin && has && <button type="button" className="px-hbtn" style={{ alignSelf: 'flex-start', fontSize: 11.5 }} onClick={() => emptyFolder(kind, t.no)}>🗑 Empty</button>}
                  </div>
                })}
              </div>}
          </>}
      </PremiumCard>

      <PremiumCard style={show('scan')} title="Scan answer sheets" subtitle="Read candidates’ filled sheets from photos, scans or a PDF — roll number, name and every answer">
        <MissionSainikOmrScan opts={opts} total={total} sections={sections} keyArr={key} classKeyOf={Object.keys(classKeyArrs).length ? keyOfWho : null} marks={marksCfg} testNo={test.no} isMobile={isMobile} roster={roster} setMsg={setMsg} filter={flt} maxBy={maxBy} onMeta={setScanMeta} onReport={setScanCount} groups={P.groups} groupWord={P.groupWord} onFilter={patch => setFlt(f => ({ ...f, ...patch }))} onOkSave={okAndSave} folder={folder.for === fKey ? folder : null} onRows={onRows} jobKey={`omr:${P.id}`} canAddStudents={isAdmin} saveGuests={P.id === 'sainik' ? saveGuests : null} onlyClasses={P.id === 'sainik' ? RESULT_CLASS_KEYS : null} onSetClass={P.id === 'sainik' && isAdmin ? setResultClass : null} classChoices={classChoices} onAddStudents={list => { setAddedStudents(a => [...a, ...list]); audit('omr_add_students', `${kind}:${test.no}`, { students: list.length }) }}
          onPrintStudents={list => print(list.map(s => { const p = placeOf ? placeOf(s.id) : null; return { name: s.name, gcc: s.gcc, section: P.autoGroup(s), ...(p ? { room: p.room, seat: p.seat } : {}) } }))}
          onUse={lines => { setRespText(t => mergeSheetLines(t, lines)); setMsg?.('✅ Sent to the checker below'); setTimeout(() => document.getElementById('omr-checker')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }} />
        {keyCount === 0 && <div style={{ fontSize: 12, color: PX.sub, marginTop: 8 }}>Tip: type the answer key in the card below first and each sheet is scored as soon as it is read.</div>}
      </PremiumCard>

      {draft && <div role="status" style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 12, background: '#fff8d6', border: '1px solid #e6c84a', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
        💾 Saved work found for {test.id} ({new Date(draft.at).toLocaleString('en-GB')}): {draft.keyText ? 'answer key' : ''}{draft.keyText && draft.respText ? ' and ' : ''}{draft.respText ? `${parseBatch(draft.respText, total).length} student sheet(s)` : ''}.
        <button type="button" className="px-btn gold" onClick={() => { setKeyText(draft.keyText || ''); setRespText(draft.respText || ''); if (draft.mRight != null) setMRight(draft.mRight); if (draft.mWrong != null) setMWrong(draft.mWrong); setDraft(null) }}>Restore</button>
        <button type="button" className="px-hbtn" onClick={() => { try { localStorage.removeItem(draftKey) } catch { /* ignore */ } setDraft(null) }}>Discard</button>
      </div>}
      <div id="omr-checker" style={{ scrollMarginTop: 80 }} />
      {step === 'scan' && checkedAll.length > 0 && <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px', borderRadius: 14, background: PX.okBg, border: '1px solid #bfe5cf', marginBottom: 14, fontSize: 13 }}>✅ {checkedAll.length} sheet{checkedAll.length === 1 ? '' : 's'} sent to the checker. <button type="button" className="px-btn gold" onClick={() => setStep(keyCount ? 'results' : 'check')}>{keyCount ? 'Next: 4 · Results & print →' : 'Next: 3 · Key & check →'}</button></div>}
      <PremiumCard style={show('check', 'results')} title={step === 'results' ? 'Results & printouts' : 'Answer key & checker'} subtitle={step === 'results' ? 'Choose who to print with the Print filters, then print report cards, the class summary, merit list and more. Save the marks when they are right.' : 'Type or load the answer key, then check the marked answers (scan sheets in step 2, or type / paste them here)'}>
        <div style={show('check')}>
        {P.id === 'foundation' && P.groups.length > 1 && <div role="tablist" aria-label="Answer key of" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '2px 0 6px' }}>
          {[['', 'Common key'], ...P.groups.map(g => [String(g).toLowerCase(), g + ' key'])].map(([k, label]) => <button key={k || 'all'} type="button" role="tab" aria-selected={keyTab === k} className={'px-btn ' + (keyTab === k ? 'gold' : 'ghost')} onClick={() => setKeyTab(k)}>{label}{k && classKeys[k] ? ' ✓' : ''}</button>)}
        </div>}
        <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: PX.sub }}>Answer key{keyTab ? ' — ' + keyTab[0].toUpperCase() + keyTab.slice(1) : ''} — {total} questions
          <textarea className="px-input" rows={2} style={{ width: '100%', marginTop: 3, fontFamily: 'ui-monospace,Consolas,monospace' }} placeholder="1B 2C 3A 4D …   or just   BCAD…   ·   12*  = bonus (everyone gets it)   ·   15AB = either A or B is right" value={keyTab ? keyParts.classes[keyTab] || '' : keyParts.common} onChange={e => setKeyPart(e.target.value)} />
        </label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0 14px', fontSize: 13 }}>
          <span style={{ color: keyCount === total ? '#0f7a4c' : PX.sub, fontWeight: 700 }}>{keyCount} of {total} answers read{Object.keys(classKeys).length ? ` · own keys: ${Object.keys(classKeys).map(c => c[0].toUpperCase() + c.slice(1)).join(', ')}` : ''}</span>
          <button type="button" className="px-btn ghost" disabled={!keyCount} onClick={printKey}>🖨 Print master key sheet</button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '-6px 0 14px', fontSize: 12.5, fontWeight: 700, color: PX.sub }}>
          Key correction{keyTab ? ' (' + keyTab[0].toUpperCase() + keyTab.slice(1) + ' key)' : ''}: question <input className="px-input" type="number" min="1" max={total} style={{ width: 80 }} value={fixQ} onChange={e => setFixQ(e.target.value)} aria-label="Question number" />
          new answer <input className="px-input" style={{ width: 80 }} placeholder="C, AB, *" value={fixTo} onChange={e => setFixTo(e.target.value.toUpperCase().slice(0, 4))} aria-label="New answer" />
          <button type="button" className="px-btn ghost" disabled={!keyCount || !fixQ || !fixTo} onClick={applyFix}>Correct &amp; re-score</button>
          {fixLog.length > 0 && <button type="button" className="px-hbtn" onClick={undoFix}>↶ Undo last</button>}
          <span style={{ fontWeight: 500 }}>AB = either is right · * = bonus for everyone. Every checked sheet is re-scored at once.</span>
          {fixLog.map((l, i) => <span key={i} style={{ flexBasis: '100%', fontWeight: 600, color: '#8a5a00' }}>• {l.text} — {l.im.total ? `${l.im.up} gained (+${l.im.gain} marks), ${l.im.down} lost (−${l.im.loss})` : 'before any sheet was checked'}</span>)}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', margin: '-6px 0 14px', fontSize: 12.5, fontWeight: 700, color: PX.sub }}>
          <button type="button" className="px-btn gold" disabled={kBusy || !canKey} onClick={loadKey} title={canKey ? 'Fill the key from the answers saved with the questions' : 'The key is locked until the test date'}>{kBusy ? 'Loading…' : '⬇ Load key from the question bank'}</button>
          {P.id === 'foundation' && P.groups.length > 1 && <button type="button" className="px-btn ghost" disabled={kBusy || !canKey} onClick={loadClassKeys} title="Udaan and Pragati can sit different questions: load each class's own key">⬇ Load key for each class</button>}
          <label>Booklet set <select className="px-input" style={{ width: 70 }} value={kSet} onChange={e => setKSet(e.target.value)}>{P.setLetters.map(x => <option key={x}>{x}</option>)}</select></label>
          {P.shuffleChoice && <><label style={{ display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={kShufQ} onChange={e => setKShufQ(e.target.checked)} /> questions shuffled</label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={kShufO} onChange={e => setKShufO(e.target.checked)} /> options shuffled</label></>}
          {!canKey && <span style={{ color: '#8a5a00', fontWeight: 600 }}>🔒 locked until {fmtDay(test.date)}</span>}
          {P.shuffleChoice && <span style={{ fontWeight: 500 }}>Tick the shuffles only if the printed paper used them — the letters then match that set’s booklet.</span>}
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, fontWeight: 700, color: PX.sub, marginBottom: 6 }}>
          Marks for a right answer{marksCfg.by ? ' (used only where a section has no marks of its own)' : ''} <input className="px-input" type="number" step="0.25" style={{ width: 80 }} value={mRight} onChange={e => setMRight(e.target.value)} />
          for a wrong answer <input className="px-input" type="number" step="0.25" style={{ width: 80 }} value={mWrong} onChange={e => setMWrong(e.target.value)} />
          <span style={{ fontWeight: 500 }}>(blank = 0; a double mark counts as wrong)</span>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', fontSize: 13, fontWeight: 700, color: PX.sub, marginBottom: 6 }}>
          Cut-off: overall <input className="px-input" type="number" min="0" max="100" style={{ width: 70 }} placeholder="%" value={cut.total} onChange={e => setCut(c => ({ ...c, total: e.target.value }))} aria-label="Overall cut-off percent" />
          each subject <input className="px-input" type="number" min="0" max="100" style={{ width: 70 }} placeholder="%" value={cut.section} onChange={e => setCut(c => ({ ...c, section: e.target.value }))} aria-label="Subject cut-off percent" />
          <span style={{ fontWeight: 500 }}>(blank = none; cards and the merit list then show Qualified / Not qualified)</span>
          {P.canTrend(kind) && <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={showTrend} onChange={e => setShowTrend(e.target.checked)} /> Show progress from earlier tests <span style={{ fontWeight: 500 }}>(reads saved marks)</span></label>}
        </div>
        <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: PX.sub }}>Marked answers — one student per line
          <textarea className="px-input" rows={5} style={{ width: '100%', marginTop: 3, fontFamily: 'ui-monospace,Consolas,monospace' }} placeholder={'1114 BCADA-BC…\n0809,B,C,A,D,-,B …\nABHINAV LAISHRAM: BCAD…   (use - for blank, * for two bubbles)'} value={respText} onChange={e => setRespText(e.target.value)} />
        </label>
        </div>
        {step === 'results' && !checked.length && <div style={{ padding: 14, borderRadius: 12, background: PX.warnBg, color: PX.warn, fontSize: 13 }}>No checked sheets yet. Scan the sheets in <b>step 2</b> and set the answer key in <b>step 3</b>; the results appear here.</div>}
        {checkedAll.length > 0 && classCounts.length > 1 && <div role="group" aria-label="Results by class" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: PX.sub, letterSpacing: '.08em' }}>CLASS</span>
          {[['', 'All', checkedAll.length], ...classCounts].map(([b, label, n]) => { const on = (flt.batch || '') === b, t = classTone(b)
            return <button key={b || 'all'} type="button" aria-pressed={on} onClick={() => setFlt(f => ({ ...f, batch: b }))}
              style={{ padding: '5px 12px', borderRadius: 99, fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', border: `1.5px solid ${on ? t.fg : PX.line}`, background: on ? t.bg : '#fff', color: on ? t.fg : PX.ink2 }}>{label} <span style={{ opacity: .7 }}>· {n}</span></button> })}
        </div>}
        {checked.length > 0 && <>
          <div style={{ overflowX: 'auto', marginTop: 10, border: `1px solid ${PX.line}`, borderRadius: 10 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead><tr style={{ background: '#f2f5fa', textAlign: 'left' }}><th style={{ padding: '6px 8px' }}>Student</th><th style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>GCC No.</th><th style={{ padding: '6px 8px' }}>Class</th>{(checked[0].result.sections).map(s => <th key={s.label} style={{ padding: '6px 8px' }}>{s.label}</th>)}<th style={{ padding: '6px 8px' }}>Right</th><th style={{ padding: '6px 8px' }}>Wrong</th><th style={{ padding: '6px 8px' }}>Blank</th><th style={{ padding: '6px 8px' }}>Total</th></tr></thead>
              <tbody>{checked.map((r, i) => <tr key={i} style={{ borderTop: `1px solid ${PX.line}`, cursor: 'pointer', background: openRow === i ? '#fffaf0' : undefined }} onClick={() => setOpenRow(openRow === i ? null : i)} title="Click to see every question">
                <td style={{ padding: '4px 8px', fontWeight: 700 }}>{r.who}</td><td style={{ padding: '4px 8px', fontWeight: 700, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{find(r.who)?.gcc || <span style={{ color: PX.sub }}>—</span>}</td><td style={{ padding: '4px 8px', whiteSpace: 'nowrap' }}>{(() => { const b = find(r.who)?.batch; if (!b) return <span style={{ color: PX.sub }}>—</span>; const t = classTone(b), now = find(r.who)?.batchNow; return <><span title={now ? `Class at the test · now ${now}` : 'Class at the test'} style={{ padding: '2px 10px', borderRadius: 99, fontSize: 11.5, fontWeight: 800, background: t.bg, color: t.fg }}>{b}</span>{now && <small style={{ color: PX.sub, marginLeft: 5 }}>now {now}</small>}</> })()}</td>{r.result.sections.map(s => <td key={s.label} style={{ padding: '4px 8px' }}>{s.right}/{s.q} · {s.marks}</td>)}
                <td style={{ padding: '4px 8px', color: '#0f7a4c', fontWeight: 700 }}>{r.result.right}</td><td style={{ padding: '4px 8px', color: '#b42318', fontWeight: 700 }}>{r.result.wrong}</td><td style={{ padding: '4px 8px' }}>{r.result.blank}</td><td style={{ padding: '4px 8px', fontWeight: 900, color: PX.navy }}>{r.result.score}</td></tr>)}</tbody>
            </table>
          </div>
          {openRow != null && checked[openRow] && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
            {checked[openRow].result.status.map((st, i) => <span key={i} title={`Q${i + 1}: key ${key[i] || '—'}`} style={{ width: 28, textAlign: 'center', borderRadius: 6, padding: '2px 0', fontSize: 11, fontWeight: 700, background: st === 'right' ? '#dcfce7' : st === 'wrong' ? '#fde8e8' : '#f1f5f9', color: st === 'right' ? '#166534' : st === 'wrong' ? '#b42318' : '#64748b' }}>{i + 1}</span>)}
          </div>}
          {step === 'check' && keyCount > 0 && <div style={{ marginTop: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 12px', borderRadius: 12, background: PX.okBg, fontSize: 13 }}>✅ {checked.length} sheet{checked.length === 1 ? '' : 's'} checked. <button type="button" className="px-btn gold" onClick={() => setStep('results')}>Next: 4 · Results & print →</button></div>}
          <div style={show('results')}>
          <div role="group" aria-label="Print filters" style={{ marginTop: 12, padding: '9px 12px', borderRadius: 12, background: '#f6f8fc', border: `1px solid ${PX.line}`, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 12.5 }}>
            <b style={{ color: PX.navy }}>🖨 Print</b>
            <label style={{ display: 'inline-flex', gap: 5, alignItems: 'center', fontWeight: 700, color: PX.sub }}>Class
              <select className="px-input" style={{ width: 'auto', padding: '4px 8px' }} value={flt.batch || ''} onChange={e => setFlt(f => ({ ...f, batch: e.target.value }))}>
                <option value="">All classes ({checkedAll.length})</option>{classCounts.map(([b, label, n]) => <option key={b} value={b}>{label} ({n})</option>)}</select></label>
            <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 700, color: PX.sub }} title="Report cards, result slips, merit list and mark register show each student's photo from the ERP"><input type="checkbox" checked={withPhotos} onChange={e => setWithPhotos(e.target.checked)} /> 📷 Photos</label>
            <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 700, color: PX.sub }}><input type="checkbox" checked={byClass} onChange={e => setByClass(e.target.checked)} /> Class-wise (each class separately, class rank)</label>
            {(cut.total !== '' || cut.section !== '') && <label style={{ display: 'inline-flex', gap: 5, alignItems: 'center', fontWeight: 700, color: PX.sub }}>Result
              <select className="px-input" style={{ width: 'auto', padding: '4px 8px' }} value={pf.result} onChange={e => setPf(p => ({ ...p, result: e.target.value }))}><option value="">Everyone</option><option value="qualified">Qualified only</option><option value="not">Not qualified only</option></select></label>}
            <label style={{ display: 'inline-flex', gap: 5, alignItems: 'center', fontWeight: 700, color: PX.sub }}>Top
              <input className="px-input" type="number" min="0" inputMode="numeric" style={{ width: 70, padding: '4px 8px' }} value={pf.top || ''} placeholder="all" onChange={e => setPf(p => ({ ...p, top: Math.max(0, parseInt(e.target.value, 10) || 0) }))} />{(byClass || flt.batch) && Number(pf.top) > 0 && <span>of each class</span>}</label>
            <span style={{ color: PX.sub }}>{(() => { const n = filterReports(reports, { result: pf.result, top: Number(pf.top) || 0, byClass }).count; return `${n} student${n === 1 ? '' : 's'} will print` })()}</span>
            {(flt.batch || pf.result || pf.top > 0) && <button type="button" className="px-hbtn" onClick={() => { setFlt(f => ({ ...f, batch: '' })); setPf({ result: '', top: 0 }) }}>✕ Clear</button>}
          </div>
          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="px-btn gold" disabled={!keyCount || !checked.length} onClick={() => printReports('cards')} title="One page per student: marks, right / wrong / blank, percentage, rank, class average and the question grid, subject by subject. Class-wise: in class order, by class rank">🧾 Report cards</button>
            <button type="button" className="px-btn ghost" disabled={!keyCount || !checked.length} onClick={() => printReports('summary')}>📄 Class summary</button>
            <button type="button" className="px-btn ghost" disabled={!keyCount || !checked.length} onClick={() => printReports('merit')} title="Rank, batch rank, percentile and (with cut-offs) qualified or not">🏅 Merit list</button>
            <button type="button" className="px-btn ghost" disabled={!keyCount || !checked.length} onClick={copyMessages} title="A short result message for each student, ready to paste into WhatsApp">📱 Copy result messages</button>
            {isAdmin && <button type="button" className="px-hbtn" disabled={!keyCount || !checked.length} onClick={messagesCsv} title="Name, GCC, phone and message — for a bulk-message tool">⬇ Messages CSV</button>}
            {canSaveMarks && <button type="button" className="px-btn gold" disabled={saving || !keyCount} onClick={saveMarks} title="Writes each matched student's marks per subject into the saved marks">{saving ? 'Saving…' : '💾 Save to ' + (P.id === 'sainik' ? (kind === 'daily' ? 'Class test marks' : 'Mock marks') : P.noun)}</button>}
            <button type="button" className="px-btn ghost" onClick={() => downloadCsv(`OMR_results_${test.id}.csv`.replace(/\s+/g, '_'), resultsMatrix(checked, sections))}>⬇ Download results (CSV)</button>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700 }}><input type="checkbox" checked={repGrid} onChange={e => setRepGrid(e.target.checked)} /> question grid</label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700 }}><input type="checkbox" checked={repAvg} onChange={e => setRepAvg(e.target.checked)} /> class average</label>
            {canSaveMarks && savedTo && onGo && <button type="button" className="px-btn ghost" onClick={() => onGo(kind === 'daily' ? 'marks' : 'mockmarks')}>✍️ Open {savedTo} in {kind === 'daily' ? 'Class test marks' : 'Mock marks'} →</button>}
            {canSaveMarks && <span style={{ fontSize: 12, color: PX.sub }}>Matches students by roll number (GCC) or name. Only these students change; everyone else’s saved marks stay.</span>}
          </div>
          <div role="group" aria-label="More printouts" style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, border: `1px solid ${PX.line}`, background: '#fff' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <b style={{ fontSize: 12.5, color: PX.navy }}>📚 More printouts</b>
              {[['toppers', '🥇 Subject toppers'], ['comparison', '📊 Class comparison'], ['grades', '🎚 Grade distribution'], ['register', '📋 Mark register'], ['slips', '✂ Result slips (4 a page)'], ['absent', '🚫 Absentees']].map(([k, l]) =>
                <button key={k} type="button" className="px-btn ghost" disabled={!keyCount || !checked.length} onClick={() => printReports(k)}>{l}</button>)}
              <label style={{ display: 'inline-flex', gap: 5, alignItems: 'center', fontSize: 12, fontWeight: 700, color: PX.sub }}>toppers per subject <input className="px-input" type="number" min="1" max="50" style={{ width: 58, padding: '3px 6px' }} value={pf.topN} onChange={e => setPf(p => ({ ...p, topN: Math.max(1, parseInt(e.target.value, 10) || 5) }))} /></label>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8, paddingTop: 8, borderTop: `1px dashed ${PX.line}` }}>
              <b style={{ fontSize: 12.5, color: PX.navy }}>📦 Result pack</b>
              {PACK.map(([k, l]) => <label key={k} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 12.5, fontWeight: 600 }}><input type="checkbox" checked={!!packParts[k]} onChange={e => setPackParts(p => ({ ...p, [k]: e.target.checked }))} />{l}</label>)}
              <button type="button" className="px-btn gold" disabled={!keyCount || !checked.length || !Object.values(packParts).some(Boolean)} onClick={() => printReports('pack')} title="The ticked printouts in one print, each on a new page">🖨 Print the pack</button>
            </div>
            <div style={{ fontSize: 11.5, color: PX.sub, marginTop: 6 }}>Every printout follows the Print filters above (class, class-wise, result, top N).</div>
          </div>
          </div>
        </>}
      </PremiumCard>

      <PremiumCard style={show('analysis')} title="Question analysis" subtitle="Which questions were hard, skipped or look wrong — from the checked sheets shown above"
        right={analysis ? <span style={{ display: 'flex', gap: 6 }}><button type="button" className="px-hbtn" onClick={printAnalysis}>🖨 Print</button><button type="button" className="px-hbtn" onClick={() => downloadCsv(`Question_analysis_${test.id}.csv`.replace(/\s+/g, '_'), analysisMatrix(analysis))}>⬇ CSV</button></span> : null}>
        {!analysis ? <div style={{ color: PX.sub, fontSize: 13 }}>Check some sheets first (type or load the answer key, then scan or paste the marked answers). At least 10 sheets give a reliable picture.</div> : <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            {analysis.sections.map(s => <div key={s.label} style={{ padding: '8px 12px', borderRadius: 10, background: '#f7f9fc', border: `1px solid ${PX.line}` }}><div style={{ fontSize: 11, fontWeight: 800, color: PX.sub, textTransform: 'uppercase', letterSpacing: '.06em' }}>{s.label}</div><div style={{ fontSize: 18, fontWeight: 900, color: s.avgRight < 40 ? '#b42318' : s.avgRight >= 70 ? '#0f7a4c' : PX.navy }}>{s.avgRight}%</div><div style={{ fontSize: 11, color: PX.sub }}>avg right</div></div>)}
          </div>
          {(() => { const look = analysis.items.filter(q => q.flags.some(f => f === 'check key' || f === 'weak' || f === 'hard' || f === 'skipped')); return look.length ? <div style={{ border: '1px solid #f1d98a', background: '#fffbe6', borderRadius: 10, padding: '8px 12px', fontSize: 12.5, marginBottom: 10 }}><b style={{ color: '#8a5a00' }}>Look at these {look.length} question{look.length > 1 ? 's' : ''}:</b><div style={{ marginTop: 4, lineHeight: 1.7 }}>{look.map(q => <span key={q.no} title={q.flags.map(f => FLAG_TEXT[f]).join(' · ')} style={{ display: 'inline-block', margin: '0 6px 2px 0', padding: '1px 8px', borderRadius: 99, background: q.flags.includes('check key') || q.flags.includes('weak') ? '#fde8e8' : '#fff', border: '1px solid #e6c97a', fontWeight: 700 }}>Q{q.no}{q.flags.includes('check key') ? ' · check key' : q.flags.includes('weak') ? ' · weak' : q.flags.includes('skipped') ? ' · skipped' : ' · hard'}</span>)}</div></div> : <div style={{ fontSize: 12.5, color: '#0f7a4c', marginBottom: 10 }}>✓ No question stands out.</div> })()}
          <button type="button" className="px-hbtn" onClick={() => setAnOpen(o => !o)}>{anOpen ? '▾ Hide' : '▸ Show'} every question</button>
          {anOpen && <div style={{ overflowX: 'auto', marginTop: 8, border: `1px solid ${PX.line}`, borderRadius: 10, maxHeight: 420, overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ position: 'sticky', top: 0, background: '#f2f5fa', textAlign: 'center' }}><th style={{ padding: '5px 6px' }}>Q</th><th style={{ padding: '5px 6px', textAlign: 'left' }}>Section</th><th>Key</th><th>Right</th><th>Blank</th><th>A</th><th>B</th><th>C</th><th>D</th><th style={{ textAlign: 'left', padding: '5px 6px' }}>Note</th></tr></thead>
              <tbody>{analysis.items.map(q => <tr key={q.no} style={{ borderTop: `1px solid ${PX.line}`, textAlign: 'center', background: q.flags.length ? '#fffdf5' : undefined }}><td style={{ padding: '3px 6px', fontWeight: 700 }}>{q.no}</td><td style={{ textAlign: 'left', padding: '3px 6px', color: PX.sub }}>{q.section}</td><td style={{ fontWeight: 800 }}>{q.key || '—'}</td><td style={{ fontWeight: 700, color: (q.pctRight ?? 100) < 25 ? '#b42318' : (q.pctRight ?? 0) >= 75 ? '#0f7a4c' : '#8a5a00' }}>{q.pctRight ?? '—'}{q.pctRight != null ? '%' : ''}</td><td>{q.pctBlank ?? '—'}{q.pctBlank != null ? '%' : ''}</td>
                {['A', 'B', 'C', 'D'].map(l => <td key={l} style={{ background: q.key && q.key !== '*' && q.key.includes(l) ? '#dcfce7' : undefined, fontWeight: q.key.includes(l) && q.key !== '*' ? 800 : 400 }}>{q.counts[l] ?? 0}</td>)}
                <td style={{ textAlign: 'left', padding: '3px 6px', fontSize: 11, color: '#b45309' }}>{q.flags.map(f => FLAG_TEXT[f]).join(' · ')}</td></tr>)}</tbody>
            </table></div>}
        </>}
      </PremiumCard>

      <div style={show('analysis')}>{step === 'analysis' && !(keyCount > 0 && checked.length) && <div className="px-card" style={{ padding: 16, color: PX.sub, fontSize: 13 }}>The analysis appears once sheets are checked against the answer key (steps 2 and 3).</div>}
      {keyCount > 0 && checked.length >= 2 && <MissionSainikOmrCompare checked={checked} scanMeta={scanMeta} find={find} maxBy={maxBy} groupWord={P.groupWord} test={test} institute={institute} isMobile={isMobile} />}

      <MissionSainikOmrAdvanced rows={checked} keyArr={key} find={find} testId={test.id} isMobile={isMobile} /></div>
      <PremiumCard style={show('analysis')} title="Answer similarity" subtitle="Pairs of students who chose the same WRONG answers on many questions — an indicator to look at, never proof"
        right={sim ? <span style={{ display: 'flex', gap: 6 }}><button type="button" className="px-hbtn" onClick={() => { const w = window.open('', '_blank'); if (!w) return setMsg?.('❌ Allow pop-ups to print'); w.document.write(similarityHtml(sim, { title: `${opts.title || ''} · answer similarity`, institute: institute?.name || '' })); w.document.close() }}>🖨 Print</button><button type="button" className="px-hbtn" onClick={() => downloadCsv(`Answer_similarity_${test.id}.csv`.replace(/\s+/g, '_'), similarityMatrix(sim))}>⬇ CSV</button></span> : null}>
        {!sim ? <div style={{ color: PX.sub, fontSize: 13 }}>Needs the answer key and at least 6 checked sheets.</div> : sim.pairs.length === 0 ? <div style={{ color: '#0f7a4c', fontSize: 13 }}>✓ No pair of the {sim.students} sheets stands out.</div> : <>
          <div style={{ fontSize: 12.5, color: PX.sub, marginBottom: 8 }}>{sim.total} pair{sim.total === 1 ? '' : 's'} stand out among {sim.students} sheets{placeOf ? '; seating comes from the saved plan' : ' (save a seating plan in Exam arrangement to see who sat together)'}.</div>
          <div style={{ overflowX: 'auto', border: `1px solid ${PX.line}`, borderRadius: 10 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead><tr style={{ background: '#f2f5fa', textAlign: 'left' }}><th style={{ padding: '6px 8px' }}>Student</th><th style={{ padding: '6px 8px' }}>Student</th><th style={{ padding: '6px 8px' }}>Same wrong answers</th><th style={{ padding: '6px 8px' }}>By chance</th><th style={{ padding: '6px 8px' }}>Strength</th><th style={{ padding: '6px 8px' }}>Longest run</th>{placeOf && <th style={{ padding: '6px 8px' }}>Seats</th>}</tr></thead>
              <tbody>{sim.pairs.map((p, i) => <tr key={i} style={{ borderTop: `1px solid ${PX.line}`, background: p.near ? '#fff5f5' : undefined }}><td style={{ padding: '4px 8px', fontWeight: 700 }}>{p.a.name}</td><td style={{ padding: '4px 8px', fontWeight: 700 }}>{p.b.name}</td><td style={{ padding: '4px 8px', fontWeight: 800, color: '#b42318' }}>{p.common}</td><td style={{ padding: '4px 8px' }}>{p.expected}</td><td style={{ padding: '4px 8px', fontWeight: 700 }}>{p.z}</td><td style={{ padding: '4px 8px' }}>{p.run}</td>{placeOf && <td style={{ padding: '4px 8px', color: p.near ? '#b42318' : PX.sub, fontWeight: p.near ? 800 : 400 }}>{p.seats ? (p.near ? `next to each other (${p.seats[0].seat} / ${p.seats[1].seat})` : `${p.seats[0].room} ${p.seats[0].seat} / ${p.seats[1].room} ${p.seats[1].seat}`) : '—'}</td>}</tr>)}</tbody>
            </table></div>
        </>}
      </PremiumCard>
    </>
  )
}
