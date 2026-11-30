// MissionFoundationOmr.jsx — the OMR tab of Mission Foundation: the same desk as Mission Sainik (sheets per student, scanning, key and checker,
// report cards, filter, analysis, similarity), with the Foundation tests, subjects and marks table behind it.
import { useMemo } from 'react'
import OmrDesk from './OmrDesk'
import { foundationProgram } from './omrPrograms'
import { PremiumCard, PX } from './premiumUI'

// students: [{ id, name, gcc, phone, batch }] · tests: mission_foundation_tests rows · papersByTest: { [testId]: papers } · allMarks: mission_foundation_marks rows
export default function MissionFoundationOmr({ students = [], tests = [], papersByTest = {}, allPapersByTest = null, allMarks = [], onSaved, ...rest }) {
  const roster = useMemo(() => (students || []).map(s => ({ id: s.id, name: s.name, gcc: s.gcc || '', phone: s.phone || '', batch: s.batch || '', batchKey: String(s.batch || '').toLowerCase(), group: 'foundation' })), [students])
  const P = useMemo(() => foundationProgram({ tests, papersByTest, allPapersByTest, allMarks, onSaved }), [tests, papersByTest, allPapersByTest, allMarks, onSaved])
  if (!tests.length) return <PremiumCard title="OMR answer sheets"><div style={{ color: PX.sub, fontSize: 13 }}>Create a test in the <b>Tests</b> tab first — the OMR sheet takes its subjects and question counts from it.</div></PremiumCard>
  return <OmrDesk P={P} roster={roster} {...rest} />
}
