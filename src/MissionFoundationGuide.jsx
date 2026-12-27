// MissionFoundationGuide.jsx — "How to use" for Mission Foundation: what every tab is for, who uses it and the steps, in the order the work happens.
import { useState } from 'react'
import { PremiumCard, PX } from './premiumUI'

// id (the tab id) · title · who · what · steps · tip
const GUIDE = [
  ['home', 'Home', 'Everyone', 'The dashboard: next test, progress of papers and marks, what needs you.', ['Read the tiles for what is due.', 'Open the test that is next.'], 'Start the day here.'],
  ['notices', 'Notices', 'Everyone', 'The latest institute notices; the newest unread one flashes when you open Mission Foundation.', ['Open Notices to read them all.', 'Admins write a new one with the Notice Maker.'], 'The same notices as Mission Sainik.'],
  ['schedule', 'Schedule', 'Admin / in-charge', 'The Monday tests, their chapters and the paper pattern (subjects, questions, marks, time).', ['Open a test, or use “Add a test” for one that is missing (a past date is fine).', 'Set the chapters and the pattern.', 'Use “Copy format” to give other tests the same setup.'], 'A class can have its own paper for a subject; the rest share the common paper.'],
  ['teachers', 'Allotment', 'Admin', 'Who teaches and who sets and verifies each subject.', ['Add the teachers of each subject.', 'Pick setter and verifier on the schedule.'], 'Names must be specific enough to point at one person.'],
  ['students', 'Students', 'Everyone', 'Every Udaan and Pragati student, live from the Students module.', ['Check the batch of each student.', 'Students with no batch show as “unplaced”: fix them in Students.'], 'Nothing is copied here; a new admission appears by itself.'],
  ['teaching', 'Syllabus', 'Teachers', 'Tick chapters as they are taught, so the test covers only what was taught.', ['Open your subject.', 'Tick each chapter when finished.'], 'Home shows the coverage.'],
  ['material', 'Study material', 'Everyone', 'Notes, worksheets and links for the students.', ['Type, upload or link the material.', 'Print typed notes on A4.'], 'Attach it to a test or a subject.'],
  ['mine', 'Tasks', 'Setters and verifiers', 'The papers you set or check.', ['Open a paper.', 'Add the questions, then mark it submitted.', 'Verifier checks and approves.'], 'Approved papers are locked for other editors.'],
  ['maker', 'Foundation paper', 'Setters', 'One combined paper for all subjects: type, paste or load a Word file of questions, check them, print the question paper and the answer key. Only a section’s setter, its checker and the admin can preview its questions; the whole paper and key are for the admin and checker.', ['Pick the test.', 'Add questions (paste a whole list; figures can be added).', 'Check the paper health, then print the paper and key.'], 'Sets B and C shuffle questions and options; the OMR key follows the same set. A setter’s Answer key button shows their own section, and the whole test’s key from the test date on.'],
  ['practice', 'Practice Maker', 'Setters', 'Practice questions for each test: for every class (common) or only Udaan or only Pragati. They are never put in the test paper or its OMR answer key.', ['Pick the test and the set (Common, Udaan or Pragati).', 'Open your subject and press + Add questions — cards, paste, or a Word / text file.', 'Print the practice set, its answer key or a Word file.'], 'Any number of practice questions can be added; there is no limit per subject.'],
  ['conduct', 'Test day', 'In-charge', 'Checklist, attendance and the marks sheets for the day.', ['Print the attendance and marks sheets.', 'Tick the checklist as the day goes.'], 'Admit cards are in the next tab.'],
  ['arrange', 'Exam arrangement', 'In-charge / Admin', 'Rooms, benches and invigilators for a test: the seating plan, door lists and the invigilator duty chart with staff photos, the same screen as Mission Sainik.', ['Pick the test.', 'Add the rooms and benches; it saves by itself.', 'Name the invigilators of each room.', 'Print the seating plan, door signs and duty chart.'], 'Save the seating before printing admit cards.'],
  ['admit', 'Admit cards', 'In-charge', 'Admit cards for a test, one per student, with the subjects and full marks of their class paper.', ['Pick the test; set the time and room.', 'Tick the students.', 'Print.'], 'Use “Preview one” first.'],
  ['marks', 'Marks entry', 'Teachers', 'Enter the marks of every subject for one batch; mark Absent for those who did not come.', ['Pick the test and batch.', 'Type the marks (Enter moves down).', 'Save.'], 'A locked test can be changed by an admin only.'],
  ['omr', 'OMR sheets', 'In-charge', 'Print OMR sheets (roll number from the GCC number, name and batch pre-filled), scan filled sheets, check them against the key and save the marks.', ['Pick the test; print sheets for the students.', 'Scan the filled sheets (photos or PDF); fix doubtful ones.', 'Load the key from the question maker (or type it).', 'Print report cards or the merit list; admins save to Foundation marks.'], 'Correct a wrong key answer with “Key correction” and every sheet is re-scored.'],
  ['results', 'Results', 'Everyone', 'Rank list for a test, with Excel and print.', ['Pick the test.', 'Print or download.'], 'Ties share a rank.'],
  ['studentres', 'Student results', 'Teachers', 'One student’s whole record: every test, rank, subject strengths, progress and tests missed.', ['Search and pick a student.', 'Read the summary and the table.', 'Print the record or copy the parent message.'], 'A test shows “Absent” when the batch sat it and the student has no marks.'],
  ['analyser', 'Analyser', 'Teachers', 'Subjects, batches, weak areas and progress across tests.', ['Pick what to compare.', 'Open a student or subject for detail.'], 'Weak subjects tell what to re-teach.'],
  ['prizes', 'Prizes', 'Admin', 'Winners (toppers, subject toppers, most improved, full attendance), certificates and the ceremony list.', ['Pick one test or the whole series.', 'Tick when a prize is given.', 'Print certificates.'], 'Prizes follow the saved marks.'],
  ['chat', 'Group chat', 'Teachers', 'Messages, files and links for everyone working on Mission Foundation.', ['Type and press Enter.', 'Attach a file with 📎.'], 'New messages appear by themselves.'],
  ['audit', 'Audit log', 'Admin', 'Who changed what and when.', ['Scan the latest changes.'], 'Marks saves, locks and paper changes are listed.'],
]

export default function MissionFoundationGuide({ onGo, isMobile, isAdmin }) {
  const [open, setOpen] = useState('')
  const list = GUIDE.filter(g => g[0] !== 'audit' || isAdmin)
  return (
    <>
      <PremiumCard title="How Mission Foundation works" subtitle="Plan → set papers → teach → test day → marks → results and prizes.">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {['1 Plan', '2 My work', '3 Practice Maker', '4 Build papers', '5 Results', '6 Help'].map((x, i) => <span key={x} style={{ padding: '8px 14px', borderRadius: 99, background: i === 4 ? PX.goldBg : PX.tint, border: `1px solid ${i === 4 ? PX.gold : PX.line}`, fontWeight: 800, color: PX.navy, fontSize: 13 }}>{x}</span>)}
        </div>
      </PremiumCard>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: 12 }}>
        {list.map(g => (
          <PremiumCard key={g[0]} title={g[1]} subtitle={g[2]} style={{ marginBottom: 0 }}>
            <div style={{ fontSize: 13.5, marginBottom: 6 }}>{g[3]}</div>
            <button type="button" className="px-hbtn" aria-expanded={open === g[0]} onClick={() => setOpen(open === g[0] ? '' : g[0])}>{open === g[0] ? 'Hide steps' : 'Show steps'}</button>
            {open === g[0] && <div style={{ marginTop: 8 }}>
              <ol style={{ margin: '0 0 8px 18px', padding: 0, fontSize: 13, lineHeight: 1.6 }}>{g[4].map((x, i) => <li key={i}>{x}</li>)}</ol>
              <div style={{ fontSize: 12.5, color: PX.sub, fontStyle: 'italic' }}>Tip: {g[5]}</div>
            </div>}
            {onGo && <div style={{ marginTop: 10 }}><button type="button" className="px-btn gold" onClick={() => onGo(g[0])}>Open {g[1]}</button></div>}
          </PremiumCard>))}
      </div>
    </>
  )
}
