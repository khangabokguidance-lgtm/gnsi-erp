// MissionFoundationPaper.jsx — Question maker for the combined Mission Foundation paper.
// All six subjects are written in one sitting, so every subject's questions go into one booklet:
// Section A Mathematics I, Section B Mathematics II … numbered straight through, one total time, one answer key, one OMR sheet.
import { useState, useEffect, useMemo } from 'react'
import { supabase } from './supabase'
import { PremiumCard, PX } from './premiumUI'
import { Pill } from './MissionSainikUI'
import MultiQuestionAdder, { blankCard, cardsToText, isEmptyCard, cardsProblems, questionsToCards } from './MultiQuestionAdder'
import MissionFoundationSmartUpload from './MissionFoundationSmartUpload'
import { parseQuestions, fetchAll } from './lib/missionSainikQuestions'
import { omrHtml, wordWrap } from './lib/missionSainikPaper'
import { bankToJson, bankRows, BANK_TABLE } from './lib/instBank'
import { getPyqIndex, PYQ_SUBJECT } from './lib/pyqIndex'
import { rankByPyq } from './lib/pyqMatch'
import MissionSainikSmartPick from './MissionSainikSmartPick'
import { mathToHtml } from './lib/mathText'
import { paperModel, paperHtml, answerKeyHtml, nextPosition, PAPER_INSTRUCTIONS, auditPaper, brandOf } from './lib/missionFoundationPaper'
import { figFromFile } from './lib/figImage'
import { TestPicker } from './MissionFoundationWork'
import { MISSION_NAME, DEFAULT_TEST_MINUTES, isSetter, settersOf, nameMatches, titled, subjectByLabel } from './missionFoundationData'
import MissionSainikStaffBoard from './MissionSainikStaffBoard'
import PaperPreview from './PaperPreview'
import QuestionFilterBar from './QuestionFilterBar'
import { EMPTY_FILTER, filterQuestions } from './lib/questionFilter'

const T_QUESTIONS = 'mission_foundation_questions'
const INSTITUTE = 'Guidance Navodaya & Sainik Institute'
const Btn = ({ kind = 'ghost', children, ...p }) => <button type="button" className={'px-btn ' + kind} {...p}>{children}</button>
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

export function QuestionMakerTab({ tests, testId, setTestId, papersByTest, me, isAdmin, flash, savePaper, lockTest, settings = {}, putSetting, isMobile }) {
  const test = tests.find(t => t.id === testId)
  const papers = useMemo(() => papersByTest[testId] || [], [papersByTest, testId])
  const [data, setData] = useState({ id: null, rows: [] })   // questions of the test that was loaded last
  const [missing, setMissing] = useState(false)
  const [adding, setAdding] = useState(null)        // subject being typed
  const [viewing, setViewing] = useState(null)      // subject whose questions are listed
  const [cards, setCards] = useState([blankCard()])
  const [busy, setBusy] = useState(false)
  const [opt, setOpt] = useState({ set: 'A', columns: 2, size: 13, options: 'auto', instructions: PAPER_INSTRUCTIONS, explanations: false })
  const [preview, setPreview] = useState(false)
  const [notes, setNotes] = useState({ id: null, rows: [], off: false })   // review notes of this test (off: the table is not set up yet)
  const [noteText, setNoteText] = useState('')
  const [showTrash, setShowTrash] = useState(false)
  const [smart, setSmart] = useState(null)   // the Smart filter window when more questions are added than the paper needs: { items, max, hasPyq, resolve }
  const [notesFor, setNotesFor] = useState(null)   // subject whose review notes are open
  const [editQ, setEditQ] = useState(null)      // the saved question being edited in place
  const [qf, setQf] = useState(EMPTY_FILTER)        // search + advanced filter of the listed section
  const [editor, setEditor] = useState(false)       // admin: the advanced editor over the printable paper
  const [allQ, setAllQ] = useState([])              // every test's questions (who, level), for the staff board
  const [tick, setTick] = useState(0)
  const reload = () => setTick(n => n + 1)
  const loading = data.id !== testId
  const allRows = useMemo(() => (data.id === testId ? data.rows : []), [data, testId])
  const rows = useMemo(() => allRows.filter(r => !r.deleted_at), [allRows])        // the live questions
  const trash = useMemo(() => allRows.filter(r => r.deleted_at), [allRows])        // deleted ones, kept so they can be restored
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
    if (!testId) return
    let live = true
    supabase.from('mission_foundation_notes').select('*').eq('test_id', testId).order('created_at').then(({ data: list, error }) => {
      if (!live) return
      setNotes({ id: testId, rows: error ? [] : (list || []), off: !!error })
    })
    return () => { live = false }
  }, [testId, tick])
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
  const audit = useMemo(() => auditPaper(model), [model])   // what the paper really holds: sections, options, answers, repeats
  const printModel = useMemo(() => (opt.set === 'A' ? model : paperModel(papers, rows, { set: opt.set, seed: testId })), [model, papers, rows, opt.set, testId])
  const locked = !!test?.locked
  const canEdit = p => isAdmin || (!locked && isSetter(me, p))
  const pct = model.wanted ? Math.min(100, Math.round((model.total / model.wanted) * 100)) : 0
  const title = test ? (test.title || 'Test ' + String(test.test_no).padStart(2, '0')) : ''
  const minutes = test?.duration_min || DEFAULT_TEST_MINUTES
  // paper identity (logo, name, tagline, cover page, watermark, footer): one admin setting shared by every teacher's prints
  const brand = useMemo(() => { try { return brandOf(JSON.parse(settings.foundation_paper_brand || '{}')) } catch { return brandOf({}) } }, [settings.foundation_paper_brand])
  const [brandDraft, setBrandDraft] = useState(null)
  const setB = patch => setBrandDraft(d => ({ ...(d || brand), ...patch }))
  const saveBrand = async () => { if (putSetting && await putSetting('foundation_paper_brand', JSON.stringify(brandDraft || brand))) { setBrandDraft(null); flash('Paper identity saved.') } }
  const head = { institute: INSTITUTE, title: `${MISSION_NAME} · ${title}`, subtitle: 'Combined paper · ' + papers.map(p => p.subject).join(', '), date: fmtLong(test?.test_date), minutes, columns: opt.columns, size: opt.size, options: opt.options, set: opt.set, instructions: opt.instructions, explanations: opt.explanations, brand }
  const fileBase = `Mission-Foundation-${title.replace(/[^\w]+/g, '-')}${opt.set !== 'A' ? '-Set-' + opt.set : ''}`

  // ── adding questions to one subject ──
  const section = adding ? model.sections.find(s => s.subject === adding) : null
  const parsed = useMemo(() => {
    const base = parseQuestions(cardsToText(cards))
    const filled = cards.filter(c => !isEmptyCard(c))
    const problems = cardsProblems(cards)
    return { errors: problems && !base.errors.length ? [`${problems} question card(s) are not complete. See the red notes.`] : base.errors, questions: base.questions.map((q, i) => (filled[i]?.image && filled[i].type !== 'normal' ? { ...q, image_data: filled[i].image } : q)) }
  }, [cards])
  const startAdding = subject => { setCards([blankCard()]); setViewing(null); setAdding(subject) }
  const saveCards = async () => {
    if (parsed.errors.length) return flash(parsed.errors.slice(0, 2).join(' · '), true)
    if (!parsed.questions.length) return flash('Type at least one question first.', true)
    const have = new Set(rows.filter(r => r.subject === adding).map(r => norm(r.question)))
    const dup = parsed.questions.find((q, i) => have.has(norm(q.question)) || parsed.questions.findIndex(z => norm(z.question) === norm(q.question)) !== i)
    // Allowed on purpose (admin decision): a repeat is fine, just ask first.
    if (dup && !window.confirm(`This question is already in ${adding}: “${dup.question.slice(0, 60)}”.\n\nSave anyway?`)) return
    // More questions than the paper needs: the ones that match previous-year questions best go in the paper (the teacher can change that),
    // the rest are kept in the Institute Question bank (admin only) instead of being lost.
    let toSave = parsed.questions, extras = []
    const wanted = section?.wanted || 0, room = wanted ? Math.max(0, wanted - section.items.length) : Infinity
    if (wanted && parsed.questions.length > room) {
      let index = null; try { index = await getPyqIndex() } catch { /* the PYQ list could not be loaded: the typed order is used */ }
      const items = rankByPyq(parsed.questions, index, { sid: PYQ_SUBJECT[subjectByLabel(adding)?.key] || '', chapters: [] })
      const pick = await new Promise(resolve => setSmart({ items, max: room, hasPyq: !!index, resolve }))
      if (!pick) return
      toSave = items.filter(x => pick.has(x.i)).map(x => x.q); extras = items.filter(x => !pick.has(x.i))
    }
    setBusy(true)
    if (extras.length) {
      const { error: be } = await supabase.from(BANK_TABLE).insert(bankRows(extras, { section: adding, sectionKey: subjectByLabel(adding)?.key || '', series: 'foundation', testNo: test?.test_no ?? null, uploadedBy: me }))
      if (be && !window.confirm(`The Institute Question bank could not be saved (${be.message}${/relation|does not exist|schema cache/i.test(be.message) ? ' — run supabase/migrations/20270109_institute_question_bank.sql' : ''}).\n\nSave the ${toSave.length} chosen question${toSave.length === 1 ? '' : 's'} to the paper anyway and leave the other ${extras.length} out?`)) { setBusy(false); return }
    }
    let pos = nextPosition(rows, adding)
    const ins = toSave.map(q => ({ ...q, test_id: testId, subject: adding, position: pos++, uploaded_by: me }))
    let error = null
    if (ins.length) ({ error } = await supabase.from(T_QUESTIONS).insert(ins))
    setBusy(false)
    if (error) return flash('Not saved: ' + error.message, true)
    try { localStorage.removeItem(`mf-draft:${testId}:${adding}`) } catch { /* storage unavailable */ }
    flash(`${ins.length} question(s) saved to ${adding}.` + (extras.length ? ` ${extras.length} extra${extras.length === 1 ? '' : 's'} kept in the Institute Question bank.` : ''))
    setCards([blankCard()]); setAdding(null)
    reload()
  }
  const saveEdit = async () => {
    const e = editQ; if (!e) return
    const miss = [!String(e.question || '').trim() && !e.image_data && 'question', ...['a', 'b', 'c', 'd'].map(k => !String(e['option_' + k] || '').trim() && 'option ' + k.toUpperCase())].filter(Boolean)
    if (miss.length) return flash('Missing: ' + miss.join(', '), true)
    if (!/^[ABCD]$/.test(e.answer || '')) return flash('Pick the correct answer (A–D).', true)
    const patch = { question: String(e.question || '').trim() || (e.image_data ? 'Choose the correct option from the figure.' : ''), option_a: e.option_a, option_b: e.option_b, option_c: e.option_c, option_d: e.option_d, answer: e.answer, topic: e.topic || null, difficulty: e.difficulty || null, explanation: e.explanation || null }
    const { error } = await supabase.from(T_QUESTIONS).update(patch).eq('id', e.id)
    if (error) return flash('Not saved: ' + error.message, true)
    setRows(rs => rs.map(r => (r.id === e.id ? { ...r, ...patch } : r)))
    setEditQ(null); flash('Question updated.'); reload()
  }
  const removeQ = async q => {
    if (!window.confirm('Delete this question? An admin or setter can restore it from "Deleted".')) return
    const { error } = await supabase.from(T_QUESTIONS).update({ deleted_at: new Date().toISOString(), deleted_by: me }).eq('id', q.id)
    if (error && /deleted_at|deleted_by|schema cache/i.test(error.message)) {   // the recycle-bin columns are not in the database yet: delete for good
      if (!window.confirm('The recycle bin is not set up yet (run supabase/migrations/20270110_mission_foundation_notes_trash.sql), so this delete is permanent. Delete anyway?')) return
      const r = await supabase.from(T_QUESTIONS).delete().eq('id', q.id)
      if (r.error) return flash('Not deleted: ' + r.error.message, true)
      return setRows(rs => rs.filter(x => x.id !== q.id))
    }
    if (error) return flash('Not deleted: ' + error.message, true)
    setRows(rs => rs.map(x => (x.id === q.id ? { ...x, deleted_at: new Date().toISOString(), deleted_by: me } : x)))
  }
  const restoreQ = async q => {
    const { error } = await supabase.from(T_QUESTIONS).update({ deleted_at: null, deleted_by: null, position: nextPosition(rows, q.subject) }).eq('id', q.id)
    if (error) return flash('Not restored: ' + error.message, true)
    flash('Question restored.'); reload()
  }
  const purgeQ = async q => {
    if (!window.confirm('Delete this question for good? This cannot be undone.')) return
    const { error } = await supabase.from(T_QUESTIONS).delete().eq('id', q.id)
    if (error) return flash('Not deleted: ' + error.message, true)
    setRows(rs => rs.filter(x => x.id !== q.id))
  }
  // review notes: a checker asks for a change, the setter resolves it
  const noteRows = notes.id === testId ? notes.rows : []
  const openNotes = subject => noteRows.filter(n => n.subject === subject && n.status === 'open').length
  const addNote = async subject => {
    const text = noteText.trim(); if (!text) return
    const { error } = await supabase.from('mission_foundation_notes').insert({ test_id: testId, subject, note: text, created_by: me })
    if (error) return flash('Note not saved: ' + error.message, true)
    setNoteText(''); reload()
  }
  const setNote = async (n, status) => {
    const { error } = await supabase.from('mission_foundation_notes').update({ status, resolved_by: status === 'resolved' ? me : null, resolved_at: status === 'resolved' ? new Date().toISOString() : null }).eq('id', n.id)
    if (error) return flash('Note not updated: ' + error.message, true); reload()
  }
  const delNote = async n => { const { error } = await supabase.from('mission_foundation_notes').delete().eq('id', n.id); if (error) return flash('Note not deleted: ' + error.message, true); reload() }
  // question bank file (the same "gnsi-qbank" file Mission Sainik exports): export this section or the whole test, or bring one in as cards
  const exportBank = subject => {
    const list = rows.filter(r => !subject || r.subject === subject)
    if (!list.length) return flash('No questions to export.', true)
    const json = bankToJson(list.map(r => ({ ...r, test_no: test?.test_no || 1, section: r.subject })), { institute: INSTITUTE })
    const url = URL.createObjectURL(new Blob([JSON.stringify(json, null, 1)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = `${fileBase}-${subject || 'all'}.json`.replace(/\s+/g, '_'); a.click(); setTimeout(() => URL.revokeObjectURL(url), 4000)
  }
  const importBank = async file => {
    if (!file) return
    try {
      const j = JSON.parse(await file.text()), list = Array.isArray(j?.questions) ? j.questions : []
      if (j?.format !== 'gnsi-qbank' || !list.length) return flash('That is not a question bank file (gnsi-qbank).', true)
      const mine = list.filter(q => !q.section || q.section === adding)
      const use = mine.length ? mine : list
      setCards(cs => [...cs.filter(c => !isEmptyCard(c)), ...questionsToCards(use.map(q => ({ ...q, image_data: q.image_data || q.image || '' })))])
      flash(`${use.length} question(s) loaded from the bank file${mine.length ? '' : ' (none were for ' + adding + ', so all were loaded)'}. Check the cards, then save.`)
    } catch { flash('Could not read that file.', true) }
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

  // ── outputs ──
  const needAll = () => {
    if (!model.total) { flash('Add questions first.', true); return false }
    if (!audit.ready && !window.confirm(`The paper is not ready: ${audit.text}\n\nPrint anyway?`)) return false
    return true
  }
  const printPaper = () => { if (needAll() && !openDoc(paperHtml(printModel, { ...head, autoPrint: true }))) flash('Allow pop-ups to print.', true) }
  const printKey = () => { if (model.total && !openDoc(answerKeyHtml(printModel, { ...head, autoPrint: true }))) flash('Allow pop-ups to print.', true) }
  const printOmr = () => { if (!openDoc(omrHtml({ title: `${MISSION_NAME} · ${title}`, institute: INSTITUTE, total: model.total || model.wanted, setLabel: opt.set !== 'A' ? opt.set : '' }))) flash('Allow pop-ups to print.', true) }
  const wordFile = () => {
    if (!needAll()) return
    const html = paperHtml(printModel, head)
    const inner = html.slice(html.indexOf('<body>') + 6, html.lastIndexOf('</body>'))
    const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>') + 8)
    download(fileBase + '.doc', wordWrap(style + inner, title), 'application/msword')
  }

  if (!tests.length) return <PremiumCard title="Question maker" subtitle="Create the 8 tests in Schedule first." />
  if (missing) return (
    <PremiumCard title="One step to switch this on" subtitle="Run the Mission Foundation SQL file again in the Supabase SQL Editor. It adds the question table.">
      <code>supabase/migrations/20261216_mission_foundation.sql</code>
    </PremiumCard>
  )

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <PremiumCard title="Question maker · combined paper" subtitle="All subjects in one booklet and one sitting. Each teacher adds their section; the paper numbers itself."
        right={<span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <button type="button" className="px-btn ghost" aria-label="Previous test" disabled={tests.findIndex(t => t.id === testId) <= 0} onClick={() => setTestId(tests[tests.findIndex(t => t.id === testId) - 1].id)} style={{ minWidth: 40 }}>‹</button>
          <TestPicker tests={tests} value={testId} onChange={setTestId} />
          <button type="button" className="px-btn ghost" aria-label="Next test" disabled={tests.findIndex(t => t.id === testId) >= tests.length - 1} onClick={() => setTestId(tests[tests.findIndex(t => t.id === testId) + 1].id)} style={{ minWidth: 40 }}>›</button>
        </span>}>
        {locked && <div role="status" style={{ padding: '8px 12px', marginBottom: 10, borderRadius: 12, background: '#fff6dc', border: '1px solid #e9d9b0', color: '#5c4510', fontSize: 13, fontWeight: 600 }}>🔒 This paper is locked by an admin. It can be viewed and printed but not changed{isAdmin ? ' (you can, as an admin)' : ''}.</div>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
          <div style={{ flex: '1 1 260px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: PX.sub, marginBottom: 6 }}>
              <span><b style={{ color: PX.ink, fontSize: 18 }}>{model.total}</b> / {model.wanted} questions</span>
              <span>{minutes} min · {model.sections.reduce((n, s) => n + s.wanted * s.marksEach, 0)} marks</span>
            </div>
            <div style={{ height: 10, borderRadius: 5, background: PX.line, overflow: 'hidden' }}><div style={{ width: pct + '%', height: '100%', background: pct >= 100 ? PX.ok : PX.gold, transition: 'width .3s' }} /></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn kind="gold" onClick={() => setPreview(v => !v)} disabled={!model.total}>{preview ? 'Hide paper' : '👁 See full paper'}</Btn>
            {isAdmin && <Btn onClick={() => setEditor(true)} disabled={!model.total}>✏️ Advanced editor</Btn>}
            {isAdmin && lockTest && <Btn onClick={() => lockTest(testId, !locked)}>{locked ? '🔓 Unlock paper' : '🔒 Lock paper'}</Btn>}
            <Btn onClick={() => exportBank('')} disabled={!model.total}>⬇ Bank file</Btn>
            <Btn onClick={printPaper}>🖨 Print paper</Btn>
            <Btn onClick={printKey}>🔑 Answer key</Btn>
            <Btn onClick={printOmr}>🟢 OMR sheet</Btn>
            <Btn onClick={wordFile}>📄 Word</Btn>
          </div>
        </div>
        {loading && <div style={{ marginTop: 8, color: PX.sub, fontSize: 13 }}>Loading questions…</div>}
        {!loading && (
          <div role="status" aria-label="Question detection" style={{ marginTop: 12, padding: '10px 12px', borderRadius: 12, fontSize: 13, lineHeight: 1.5, background: audit.ready ? '#f0fdf4' : '#fffbeb', border: `1px solid ${audit.ready ? '#bbf7d0' : '#fde68a'}`, color: audit.ready ? '#166534' : '#92400e' }}>
            <b>🔎 Detected:</b> {audit.text}
            {audit.kind !== 'empty' && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {audit.sections.map(x => { const ok = x.state === 'full' && !x.noOptions && !x.noAnswer && !x.dups; return <span key={x.subject} style={{ fontSize: 11.5, fontWeight: 700, padding: '2px 9px', borderRadius: 99, background: ok ? '#dcfce7' : x.state === 'empty' ? '#fee2e2' : '#fef3c7', color: ok ? '#166534' : x.state === 'empty' ? '#991b1b' : '#92400e' }}>{ok ? '✓' : x.state === 'empty' ? '✕' : '!'} {x.subject} {x.have}/{x.wanted}{(x.state === 'empty' || x.state === 'short') && (() => { const who = settersOf(papers.find(p => p.subject === x.subject)); return who.length ? ` · missing: ${who.map(titled).join(' / ')}` : ' · no setter allotted' })()}</span> })}
            </div>}
            {audit.issues.length > 0 && <div style={{ marginTop: 6, fontSize: 12.5 }}>{audit.issues.slice(0, 8).map(i => `Q${i.no} (${i.subject}) ${i.problem}`).join(' · ')}{audit.issues.length > 8 ? ` · +${audit.issues.length - 8} more` : ''}</div>}
          </div>
        )}
      </PremiumCard>

      <MissionSainikStaffBoard label={MISSION_NAME} unit="test" storageKey="mf_staff_board" tests={tests.map(t => ({ no: String(t.id) }))} currentTest={String(testId)} tid={testName}
        sectionsOf={id => [...new Map((papersByTest[id] || []).map(p => [p.subject, { label: p.subject, q: Number(p.questions) || 0 }])).values()]}
        settersOf={(id, subject) => (papersByTest[id] || []).filter(p => p.subject === subject).flatMap(settersOf)}
        byVersion={false} rows={boardRows} signoffs={boardSignoffs} same={(who, name) => nameMatches(who, name)} displayName={titled} isMobile={isMobile} />

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
        {model.sections.map(s => {
          const p = papers.find(x => x.subject === s.subject)
          const done = s.wanted && s.items.length >= s.wanted
          const edit = canEdit(p)
          return (
            <div key={s.subject} style={{ border: `1.5px solid ${adding === s.subject ? PX.gold : done ? '#bfe5cf' : PX.line}`, borderRadius: 16, padding: 14, background: done ? PX.okBg : '#fff' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 30, height: 30, borderRadius: 10, background: '#132a4f', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>{s.letter}</span>
                <div style={{ flex: 1 }}>
                  <b>{s.subject}</b>
                  <div style={{ fontSize: 12, color: PX.sub }}>{s.items.length ? `Q ${s.start}–${s.end}` : 'No questions yet'} · {s.marksEach} mark{s.marksEach === 1 ? '' : 's'} each · {p?.setter || 'no setter'}</div>
                </div>
                <Pill tone={done ? 'ok' : s.items.length ? 'warn' : 'mute'}>{s.items.length}/{s.wanted}</Pill>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: PX.line, margin: '10px 0', overflow: 'hidden' }}><div style={{ width: (s.wanted ? Math.min(100, (s.items.length / s.wanted) * 100) : 0) + '%', height: '100%', background: done ? PX.ok : PX.gold }} /></div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {edit && <Btn kind={adding === s.subject ? 'gold' : 'ghost'} onClick={() => (adding === s.subject ? setAdding(null) : startAdding(s.subject))}>{adding === s.subject ? 'Close' : '＋ Add questions'}</Btn>}
                <Btn onClick={() => { setAdding(null); setViewing(v => (v === s.subject ? null : s.subject)) }} disabled={!s.items.length}>{viewing === s.subject ? 'Hide' : `View (${s.items.length})`}</Btn>
                {!notes.off && <Btn onClick={() => { setNotesFor(v => (v === s.subject ? null : s.subject)); setNoteText('') }}>{`💬 Notes${openNotes(s.subject) ? ` (${openNotes(s.subject)} open)` : ''}`}</Btn>}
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
          <div style={{ marginBottom: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><label className="px-btn ghost" style={{ cursor: 'pointer' }} title="A question bank file (.json) exported from Mission Foundation or Mission Sainik">⬆ Bank file (.json)<input type="file" accept=".json,application/json" hidden onChange={e => { importBank(e.target.files?.[0]); e.target.value = '' }} /></label><MissionFoundationSmartUpload flash={flash} onQuestions={(qs, errs) => { setCards(cs => [...cs.filter(c => !isEmptyCard(c)), ...questionsToCards(qs)]); if (errs?.length) flash(errs.slice(0, 2).join(' · '), true) }} /></div>
          <MultiQuestionAdder noExplanation key={`${testId}:${adding}`} draftKey={`mf-draft:${testId}:${adding}`} cards={cards} setCards={setCards}
            remaining={Math.max(0, section.wanted - section.items.length)} startNo={section.start + section.items.length}
            title={`Section ${section.letter}: ${adding}`} existing={section.items.map(q => q.question)} isMobile={isMobile} />
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
            <Btn kind="gold" onClick={saveCards} disabled={busy || !parsed.questions.length}>{busy ? 'Saving…' : `💾 Save ${parsed.questions.length || ''} question${parsed.questions.length === 1 ? '' : 's'} to ${adding}`}</Btn>
            {parsed.errors.length > 0 && <span style={{ color: PX.bad, fontSize: 13 }}>{parsed.errors[0]}</span>}
          </div>
        </PremiumCard>
      )}

      {notesFor && !notes.off && (() => {
        const list = noteRows.filter(n => n.subject === notesFor)
        const p = papers.find(x => x.subject === notesFor)
        return (
          <PremiumCard title={`Review notes · ${notesFor}`} subtitle="A checker asks for a change here; the setter fixes it and presses Resolve." right={<Btn onClick={() => setNotesFor(null)}>Close</Btn>}>
            <div style={{ display: 'grid', gap: 8 }}>
              {!list.length && <div style={{ color: PX.sub, fontSize: 13 }}>No notes yet.</div>}
              {list.map(n => (
                <div key={n.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: 10, borderRadius: 12, border: `1px solid ${PX.line}`, background: n.status === 'open' ? '#fffbeb' : '#f0fdf4' }}>
                  <div style={{ flex: 1, minWidth: 0, fontSize: 13.5 }}>{n.note}<div style={{ fontSize: 11.5, color: PX.faint, marginTop: 3 }}>{[n.created_by && 'by ' + n.created_by, String(n.created_at || '').slice(0, 10), n.status === 'resolved' && n.resolved_by ? 'resolved by ' + n.resolved_by : ''].filter(Boolean).join(' · ')}</div></div>
                  {n.status === 'open' ? <Btn onClick={() => setNote(n, 'resolved')}>Resolve</Btn> : <Btn onClick={() => setNote(n, 'open')}>Reopen</Btn>}
                  {(isAdmin || n.created_by === me) && <button type="button" className="px-btn ghost" aria-label="Delete note" onClick={() => delNote(n)} style={{ color: PX.bad }}>🗑</button>}
                </div>))}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <textarea className="px-input" rows={2} style={{ flex: '1 1 260px' }} placeholder={`Ask for a change in ${notesFor}${p?.verifier ? ` (checker: ${p.verifier})` : ''}…`} value={noteText} onChange={e => setNoteText(e.target.value)} />
                <Btn kind="gold" onClick={() => addNote(notesFor)} disabled={!noteText.trim()}>Add note</Btn>
              </div>
            </div>
          </PremiumCard>)
      })()}

      {viewing && (() => {
        const s = model.sections.find(x => x.subject === viewing)
        const p = papers.find(x => x.subject === viewing)
        const edit = canEdit(p)
        if (!s) return null
        const shown = filterQuestions(s.items, qf).map(q => ({ q, i: s.items.indexOf(q) }))
        return (
          <PremiumCard title={`Section ${s.letter} · ${s.subject}`} subtitle={`${s.items.length} questions · Q ${s.start}–${s.end}`} right={<Btn onClick={() => setViewing(null)}>Close</Btn>}>
            {s.items.length > 2 && <QuestionFilterBar list={s.items} value={qf} onChange={setQf} shown={shown.length} />}
            <div style={{ display: 'grid', gap: 8 }}>
              {shown.map(({ q, i }) => (
                <div key={q.id} style={{ border: `1px solid ${PX.line}`, borderRadius: 12, padding: 10, display: 'flex', gap: 10 }}>
                  <b style={{ minWidth: 28 }}>{s.start + i}.</b>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {q.passage && (i === 0 || s.items[i - 1].passage !== q.passage) && <div style={{ fontSize: 12.5, color: PX.sub, borderLeft: `3px solid ${PX.line}`, paddingLeft: 8, marginBottom: 4 }} dangerouslySetInnerHTML={{ __html: mathToHtml(q.passage) }} />}
                    {editQ?.id === q.id ? (
                      <div style={{ display: 'grid', gap: 6 }}>
                        <textarea className="px-input" rows={2} aria-label="Question" value={editQ.question || ''} onChange={e => setEditQ({ ...editQ, question: e.target.value })} placeholder={editQ.image_data ? 'Optional: the picture carries the question' : 'Question'} />
                        {['a', 'b', 'c', 'd'].map(k => (
                          <label key={k} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                            <input type="radio" name={'ans-' + q.id} checked={editQ.answer === k.toUpperCase()} onChange={() => setEditQ({ ...editQ, answer: k.toUpperCase() })} aria-label={`Correct answer ${k.toUpperCase()}`} />
                            <b>{k.toUpperCase()}</b><input className="px-input" style={{ flex: 1 }} value={editQ['option_' + k] || ''} onChange={e => setEditQ({ ...editQ, ['option_' + k]: e.target.value })} aria-label={`Option ${k.toUpperCase()}`} />
                          </label>))}
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <input className="px-input" style={{ flex: '1 1 140px' }} placeholder="Topic / chapter" value={editQ.topic || ''} onChange={e => setEditQ({ ...editQ, topic: e.target.value })} />
                          <select className="px-input" style={{ width: 'auto' }} value={editQ.difficulty || ''} onChange={e => setEditQ({ ...editQ, difficulty: e.target.value })} aria-label="Level"><option value="">Level</option><option>Easy</option><option>Medium</option><option>Hard</option></select>
                        </div>
                        <textarea className="px-input" rows={2} placeholder="Explanation (optional)" value={editQ.explanation || ''} onChange={e => setEditQ({ ...editQ, explanation: e.target.value })} />
                        <div style={{ display: 'flex', gap: 6 }}><Btn kind="gold" onClick={saveEdit}>Save</Btn><Btn onClick={() => setEditQ(null)}>Cancel</Btn></div>
                      </div>
                    ) : <div dangerouslySetInnerHTML={{ __html: mathToHtml(q.question) }} />}
                    {q.image_data && /^data:image\//.test(q.image_data) && <img src={q.image_data} alt="Figure" style={{ maxWidth: 220, maxHeight: 140, display: 'block', margin: '4px 0' }} />}
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr 1fr' : 'repeat(4, 1fr)', gap: 4, fontSize: 13, marginTop: 4 }}>
                      {q.opts.map(o => <span key={o.k} style={{ padding: '2px 6px', borderRadius: 6, background: o.k === q.answer ? PX.okBg : 'transparent', fontWeight: o.k === q.answer ? 700 : 400 }} dangerouslySetInnerHTML={{ __html: `(${o.k}) ${mathToHtml(o.text)}` }} />)}
                    </div>
                    <div style={{ fontSize: 11.5, color: PX.faint, marginTop: 3 }}>{[q.topic, q.difficulty, q.uploaded_by && 'by ' + q.uploaded_by].filter(Boolean).join(' · ')}</div>
                  </div>
                  {edit && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <button type="button" className="px-btn ghost" aria-label="Edit question" title="Edit this question" onClick={() => setEditQ(editQ?.id === q.id ? null : { ...q })}>✏️</button>
                      <button type="button" className="px-btn ghost" aria-label="Move up" onClick={() => move(q, -1)} disabled={i === 0}>↑</button>
                      <button type="button" className="px-btn ghost" aria-label="Move down" onClick={() => move(q, 1)} disabled={i === s.items.length - 1}>↓</button>
                      <button type="button" className="px-btn ghost" aria-label="Delete question" onClick={() => removeQ(q)} style={{ color: PX.bad }}>✕</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {(() => {
              const gone = trash.filter(q => q.subject === s.subject)
              if (!gone.length) return null
              return (
                <div style={{ marginTop: 12 }}>
                  <button type="button" className="px-btn ghost" onClick={() => setShowTrash(v => !v)} aria-expanded={showTrash}>{showTrash ? '▾' : '▸'} 🗑 Deleted ({gone.length})</button>
                  {showTrash && <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                    {gone.map(q => (
                      <div key={q.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 8, borderRadius: 10, border: `1px dashed ${PX.line}`, opacity: .85 }}>
                        <div style={{ flex: 1, minWidth: 0, fontSize: 13 }} dangerouslySetInnerHTML={{ __html: mathToHtml(String(q.question || '').slice(0, 140)) }} />
                        {edit && <><Btn onClick={() => restoreQ(q)}>↩ Restore</Btn><button type="button" className="px-btn ghost" aria-label="Delete forever" onClick={() => purgeQ(q)} style={{ color: PX.bad }}>✖</button></>}
                      </div>))}
                  </div>}
                </div>)
            })()}
          </PremiumCard>
        )
      })()}

      {smart && <MissionSainikSmartPick items={smart.items} max={smart.max} hasPyq={smart.hasPyq} label={`${title} · ${adding}`} isMobile={isMobile} onConfirm={sel => { smart.resolve(sel); setSmart(null) }} onCancel={() => { smart.resolve(null); setSmart(null) }} />}

      {editor && <PaperPreview html={paperHtml(printModel, head)} title={`${MISSION_NAME} · ${title}${opt.set !== 'A' ? ' · Set ' + opt.set : ''}`} isAdmin={isAdmin} onClose={() => setEditor(false)} />}

      {preview && (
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
          </div>
          <details style={{ marginBottom: 10 }}>
            <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>Instructions on the paper</summary>
            <textarea className="px-input" rows={5} value={opt.instructions} onChange={e => setOpt({ ...opt, instructions: e.target.value })} style={{ width: '100%', marginTop: 6 }} />
          </details>
          {isAdmin && putSetting && (() => {
            const b = brandDraft || brand
            const lab = { display: 'grid', gap: 3, fontSize: 12, fontWeight: 700, color: PX.sub }
            return (
              <details style={{ marginBottom: 10 }}>
                <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>Paper identity & cover page (admin)</summary>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 10, marginTop: 8 }}>
                  <label style={lab}>Institute name on papers<input className="px-input" value={b.name} onChange={e => setB({ name: e.target.value })} placeholder={INSTITUTE} /></label>
                  <label style={lab}>Tagline<input className="px-input" value={b.tagline} onChange={e => setB({ tagline: e.target.value })} placeholder="Excellence in Guidance" /></label>
                  <label style={lab}>Watermark (printed faintly on every page)<input className="px-input" value={b.watermark} onChange={e => setB({ watermark: e.target.value })} /></label>
                  <label style={lab}>Footer line<input className="px-input" value={b.footer} onChange={e => setB({ footer: e.target.value })} /></label>
                  <label style={lab}>Accent colour<input type="color" value={b.accent} onChange={e => setB({ accent: e.target.value })} style={{ height: 38, width: 80 }} /></label>
                  <label style={lab}>Logo<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input type="file" accept="image/*" aria-label="Upload logo" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { setB({ logo: await figFromFile(f) }) } catch (er) { flash('Logo not added: ' + er.message, true) } e.target.value = '' }} />
                    {b.logo && <><img src={b.logo} alt="Logo" style={{ maxHeight: 36 }} /><button type="button" className="px-btn ghost" onClick={() => setB({ logo: '' })}>Remove</button></>}</span></label>
                  <label style={{ ...lab, display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={b.cover} onChange={e => setB({ cover: e.target.checked })} />Print a cover page first</label>
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}><Btn kind="gold" onClick={saveBrand} disabled={!brandDraft}>Save for everyone</Btn>{brandDraft && <Btn onClick={() => setBrandDraft(null)}>Discard</Btn>}</div>
              </details>)
          })()}
          <iframe title="Combined paper preview" srcDoc={paperHtml(printModel, head)} style={{ width: '100%', height: isMobile ? 520 : 760, border: `1px solid ${PX.line}`, borderRadius: 12, background: '#fff' }} />
        </PremiumCard>
      )}
    </div>
  )
}
