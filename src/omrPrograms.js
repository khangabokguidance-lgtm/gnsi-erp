// omrPrograms.js — what differs between the OMR desks of Mission Sainik and Mission Foundation, in one place. The desk (OmrDesk.jsx) only talks to
// this interface:   kinds · tests(kind) · sections(kind, test) · groups · marks(kind, right, wrong, test) · planOf(kind, test) · keyLocked(...)
//                   loadKey(...) · canSave(kind) · canTrend(kind) · loadHistory(...) · prepareSave(...)
import { supabase } from './supabase'
import { DESK_SERIES } from './lib/missionSainikDesk'
import { EXAM_KINDS } from './lib/missionSainikExam'
import { loadAll, saveRows } from './lib/mockTestStore'
import { answerKeyFromBank } from './lib/omrKey'
import { orderedSections, mergePaperConfig } from './lib/missionSainikPaper'
import { planMockSave, planDailySave } from './lib/omrMarks'
import { historyFor } from './lib/omrReport'
import { readPlan } from './lib/missionSainikSeating'
import { MOCK_SECTIONS } from './missionSainikData'
import { foundationKit } from './lib/omrFoundation'
import { BATCHES as F_BATCHES, questionsForSet } from './missionFoundationData'

// the key is secret until the test day (admins may always see it)
const lockedUntilDay = (test, today, isAdmin) => !(isAdmin || (test.date && today >= test.date))

// ───────────────────────────── Mission Sainik ─────────────────────────────
export function sainikProgram({ settings = {} } = {}) {
  const kinds = [
    { id: 'pre', label: 'Pre Mock', headline: 'GUIDANCE PRE MOCK TEST SERIES OMR SHEET FOR SAINIK', testLabel: 'PRE MOCK TEST NO.' },
    { id: 'mega', label: 'Mega Mock', headline: 'GUIDANCE MEGA MOCK TEST SERIES OMR SHEET FOR SAINIK', testLabel: 'MEGA MOCK TEST NO.' },
    { id: 'daily', label: 'Daily Test', headline: 'GUIDANCE DAILY CLASS TEST OMR SHEET FOR SAINIK', testLabel: 'TEST NO.' },
  ]
  return {
    id: 'sainik', noun: 'marks', kinds, defaultRight: 2, setLetters: ['A', 'B', 'C', 'D'], shuffleChoice: true,
    groups: ['A', 'B', 'C', 'D', 'E'], groupLabel: 'SAINIK SECTION', groupWord: 'Sainik section', autoGroup: () => '',
    tests: kind => DESK_SERIES[kind].tests(),
    sections: kind => DESK_SERIES[kind].sections(),
    firstTest: (tests, t) => tests.find(x => x.date >= t) || tests[0],
    marks(kind, right, wrong) {
      if (kind === 'mega') return { right, wrong, by: Object.fromEntries(MOCK_SECTIONS.map(s => [s.label, { right: s.marks / s.q, wrong }])) }
      if (kind === 'daily') return { right, wrong, by: { Mathematics: { right: 3, wrong }, Reasoning: { right: 2, wrong }, 'English Grammar': { right: 2, wrong }, 'General Knowledge': { right: 2, wrong } } }
      return { right, wrong }
    },
    planOf: (kind, test) => (kind === 'daily' ? null : readPlan(settings[`arrange:${kind}:${test.no}`])),
    keyLocked: lockedUntilDay,
    canSave: () => true, canTrend: kind => kind !== 'daily',
    // the subjects in the order the paper is printed, with unticked ones left out (paper settings of the builder)
    async loadPaperOrder(kind) {
      const { data, error } = await supabase.from('mission_sainik_paper_cfg').select('config').eq('series', kind).maybeSingle()
      return error ? null : data?.config || null
    },
    arrangeSections: (sections, config) => (config ? orderedSections(sections, mergePaperConfig(sections, config)) : sections),
    async loadKey({ kind, test, sections, set, shuffleQ, shuffleOpts }) {
      const sel = () => supabase.from('mission_sainik_questions').select('*').eq('series', kind).eq('test_no', test.no).order('id')
      let { data, error } = await sel().is('deleted_at', null)
      if (error && /deleted_at/.test(error.message || '')) ({ data, error } = await sel())
      if (error) throw error
      return answerKeyFromBank(sections, data || [], { series: kind, testNo: test.no, set, shuffleQ, shuffleOpts, byVersion: kind === 'pre' && settings.pre_versions === 'on' })
    },
    async loadHistory(kind, test, roster) { const r = await loadAll(); return historyFor(r.rows, roster || [], { series: EXAM_KINDS[kind].series, testNo: test.no }) },
    // → { matchedCount, unmatched, summary (for the confirm box), commit() }
    // The class each student was in for this test, from the marks already saved for it (a student promoted or moved since
    // keeps the class they sat the test in). Returns a lookup: student → class, or '' when nothing was saved for them.
    async classAtTest(kind, test) {
      if (kind === 'daily') return () => ''
      const series = EXAM_KINDS[kind].series, byG = new Map(), byN = new Map()
      const gk = x => String(x || '').trim().toLowerCase(), nk = x => String(x || '').toLowerCase().replace(/[^a-z]/g, '')
      const { rows } = await loadAll()
      for (const r of rows) {
        if (r.series !== series || Number(r.test_no) !== Number(test.no) || !r.batch) continue
        if (gk(r.gcc_no)) byG.set(gk(r.gcc_no), r.batch)
        if (nk(r.student_name)) byN.set(nk(r.student_name), r.batch)
      }
      return s => (s && (byG.get(gk(s.gcc)) || byN.get(nk(s.name)))) || ''
    },
    async prepareSave({ kind, test, roster, checked, who }) {
      // Daily Class Test marks are kept per batch: the batch average of the scanned students, per subject
      if (kind === 'daily') {
        const { data, error } = await supabase.from('mission_sainik_marks').select('*').eq('test_no', test.no)
        if (error) throw error
        const plan = planDailySave({ test, roster: roster || [], existing: data || [], results: checked, who })
        const summary = plan.batches.map(b => `• ${b.batch}: average of ${b.scanned} sheet${b.scanned === 1 ? '' : 's'} (Maths ${b.row.maths ?? '—'}/60, Reasoning ${b.row.reasoning ?? '—'}, Grammar ${b.row.grammar ?? '—'}, GK ${b.row.gk ?? '—'})${b.replaced ? ' — replaces the saved row' : ''}`).join('\n')
        return { matchedCount: plan.matchedCount, unmatched: plan.unmatched, summary: `Class test marks keep one row per batch, so the batch average is saved.\n${summary}`,
          commit: async () => { const { error: e } = await supabase.from('mission_sainik_marks').upsert(plan.rows, { onConflict: 'test_no,batch' }); if (e) throw e } }
      }
      const stored = await loadAll(), plan = planMockSave({ kind, series: EXAM_KINDS[kind].series, test, roster: roster || [], existing: stored.rows, results: checked, who })
      const summary = plan.batches.map(b => `• ${b.batch}: ${b.scanned} scanned${b.replaced ? ` (${b.replaced} already had marks — replaced)` : ''}, ${b.kept} other saved marks kept`).join('\n')
      return { matchedCount: plan.matchedCount, unmatched: plan.unmatched, summary, commit: () => saveRows(plan.batches.flatMap(b => b.rows), stored.mode, who) }
    },
  }
}

// ───────────────────────────── Mission Foundation ─────────────────────────────
// tests: mission_foundation_tests rows · papersByTest: { [testId]: [papers] } · allMarks: mission_foundation_marks rows · onSaved: reload the marks after a save
export function foundationProgram({ tests = [], papersByTest = {}, allPapersByTest = null, allMarks = [], onSaved = () => {} } = {}) {
  const K = foundationKit({ tests, papersByTest, allMarks, allPapersByTest })
  return {
    id: 'foundation', noun: 'Foundation marks', defaultRight: 2, setLetters: ['A', 'B', 'C'], shuffleChoice: false,
    kinds: [{ id: 'weekly', label: 'Weekly test', headline: 'GUIDANCE MISSION FOUNDATION WEEKLY TEST OMR SHEET', testLabel: 'WEEKLY TEST NO.' }],
    groups: [...F_BATCHES], groupLabel: 'BATCH', groupWord: 'Batch', autoGroup: s => s.batch || '',
    tests: K.tests, sections: (kind, test) => K.sections(test),
    firstTest: (list, t) => list.find(x => x.date >= t) || list[list.length - 1] || list[0],
    marks: (kind, right, wrong, test, cls) => K.marks(right, wrong, test, cls),
    planOf: () => null, keyLocked: lockedUntilDay, canSave: () => true, canTrend: () => true,
    async loadKey({ test, sections, set, cls }) {
      const { data, error } = await supabase.from('mission_foundation_questions').select('*').eq('test_id', test.tid).order('position').order('id')
      if (error) throw error
      return K.key(test, sections, set, questionsForSet(data || [], { cls: cls || '' }))   // the test paper only (never practice); a class's own set when a class is chosen
    },
    async loadHistory(kind, test, roster) { return K.history(test, roster) },
    async prepareSave(args) {
      const plan = K.plan(args), test = args.test
      return {
        matchedCount: plan.matchedCount, unmatched: plan.unmatched, summary: plan.summary, noSubjects: plan.sectionsSkipped,
        commit: async () => {
          const { error } = await supabase.from('mission_foundation_marks').upsert(plan.rows, { onConflict: 'test_id,student_id,subject' })
          if (error) throw error
          onSaved?.()
        },
      }
    },
  }
}
