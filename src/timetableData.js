// ─── GNSI Time Table — shared data source ────────────────────────────────
// Final (corrected) academic time table: periods 1–6 for Sainik A–E, Udaan and Pragati,
// plus the boarder routine for the rest of the day.
// Used by Timetable.jsx (grid seed, reports) and anything that needs the
// recurring Mon–Sat schedule without a database round-trip.

// Column order follows the printed time table. `sub` is the course: Sainik A–E are the five
// Mission Sainik groups (30 students each); Udaan and Pragati are the Mission Foundation batches.
export const BATCHES = [
  { name: 'Sainik A', sub: 'Sainik',     color: '#1F4E79', light: '#D9E6F2' },
  { name: 'Sainik B', sub: 'Sainik',     color: '#2E5E4E', light: '#DCEDE7' },
  { name: 'Sainik C', sub: 'Sainik',     color: '#6A2C70', light: '#E8DCEB' },
  { name: 'Sainik D', sub: 'Sainik',     color: '#A05A00', light: '#F5E3CC' },
  { name: 'Sainik E', sub: 'Sainik',     color: '#B23A48', light: '#F5DADE' },
  { name: 'Udaan',    sub: 'Foundation', color: '#1B5E5E', light: '#D6EDED' },
  { name: 'Pragati',  sub: 'Foundation', color: '#4A4A00', light: '#EFEFCC' },
]

// Boarder self-study slots are set per group: Sainik A–E (5 batches) and Foundation (Udaan, Pragati).
const group = (sainik, foundation) => [
  [sainik, null], [sainik, null], [sainik, null], [sainik, null], [sainik, null],
  [foundation, null], [foundation, null],
]
// A slot the whole institute keeps together (assembly, meals, breaks, lights off).
// The grid draws these as a single dark band across every batch.
const whole = (from, to, label) => ({ wholeInstitute: true, from, to, label })

// Each row: from/to + one [subject, teacher] pair per batch (null = no class that slot),
// or a whole-institute row (see whole() above). `to` is null for a point in time (Lights Off).
export const TIMETABLE_ROWS = [
  // ── Boarder: early morning ──
  {
    from: '6:20 AM', to: '7:10 AM',
    cells: group('Meitei Mayek & EVS Class (Combined Group) · Mathematics Practice', 'Meitei Mayek Practice'),
  },
  whole('7:10 AM', '7:25 AM', 'Morning Assembly'),
  // ── Academic periods 1–6 (Sainik A–E, Udaan, Pragati) ──
  {
    from: '8:00 AM', to: '8:50 AM',
    cells: [
      ['Mathematics', 'Sir Sunder'], ['GK', 'Sir Deepak'], ['Vocabulary', 'Sir Pawan'], ['Grammar', 'Sir Bidyachandra'], ['Science', 'Sir Basanta'],
      ['Reasoning', 'Sir Roshan'], ['EVS (Nav)', 'Sir Arjun'],
    ],
  },
  {
    from: '8:50 AM', to: '9:40 AM',
    cells: [
      ['Reasoning', 'Sir Johny'], ['Grammar', 'Sir Manglemba'], ['Grammar', 'Sir Chetan'], ['Reasoning', 'Sir Roshan'], ['Mathematics', 'Sir Sumanta'],
      ['Maths I', 'Sir Lenin'], ['Meitei Mayek', 'Madam Sandhya'],
    ],
  },
  {
    from: '9:40 AM', to: '10:30 AM',
    cells: [
      ['GK', 'Sir Deepak'], ['Vocabulary', 'Sir Pawan'], ['Science', 'Sir Arunkumar'], ['GK', 'Sir Sunder'], ['Grammar', 'Sir Chetan'],
      ['Meitei Mayek', 'Madam Sandhya'], ['Maths I', 'Sir Lenin'],
    ],
  },
  whole('10:30 AM', '11:30 AM', 'Interval'),
  {
    from: '11:30 AM', to: '12:20 PM',
    cells: [
      ['Vocabulary', 'Sir Pawan'], ['Mathematics', 'Sir Sumanta'], ['Reasoning', 'Sir Johny'], ['Science', 'Sir Chetan'], ['Reasoning', 'Sir Roshan'],
      ['Grammar', 'Sir Manglemba'], ['Maths II', 'Sir Kabiraj'],
    ],
  },
  {
    from: '12:20 PM', to: '1:10 PM',
    cells: [
      ['Science', 'Sir Arunkumar'], ['Reasoning', 'Sir Johny'], ['GK', 'Sir Sunder'], ['Mathematics', 'Sir Kabiraj'], ['GK', 'Sir Deepak'],
      ['EVS (Nav)', 'Sir Arjun'], ['Grammar', 'Sir Adison'],
    ],
  },
  {
    from: '1:10 PM', to: '2:00 PM',
    cells: [
      ['Grammar', 'Sir Manglemba'], ['Science', 'Sir Arunkumar'], ['Mathematics', 'Sir Sumanta'], ['Vocabulary', 'Sir Lenin'], ['Vocabulary', 'Sir Arjun'],
      ['Maths II', 'Sir Kabiraj'], ['Reasoning', 'Sir Umesh'],
    ],
  },
  // ── Boarder Time Table (Winter Session) ──
  whole('2:00 PM', '2:30 PM', 'Lunch Time'),
  whole('2:30 PM', '3:30 PM', 'Refresh Hour'),
  { from: '3:30 PM', to: '4:30 PM', cells: group('Pre Mock Test Daily', 'Mathematics I Practice') },
  { from: '4:30 PM', to: '5:30 PM', cells: group('Mathematics I & II Practice (Sainik Group)', 'Recreation') },
  whole('5:30 PM', '6:00 PM', 'Tea Break'),
  { from: '6:00 PM', to: '7:30 PM', cells: group('EVS & Passage (Combined Group) · Reasoning & Science, GK (Sainik Group)', 'EVS & English Grammar') },
  whole('7:30 PM', '8:30 PM', 'Dinner Time'),
  whole('8:30 PM', '9:00 PM', 'Refresh / Duty / Boarder Staff Dinner Time'),
  { from: '9:00 PM', to: '10:30 PM', cells: group('Maths Practice (Combined Group) · English Grammar, Vocabulary (Sainik Group)', 'Reasoning / Maths II') },
  whole('10:30 PM', null, 'Lights Off'),
]

// "7:10 AM–7:25 AM", or just "10:30 PM" for a point in time. Matches timetable_master.period_name.
export const periodName = row => row.to ? `${row.from}–${row.to}` : row.from

// True for a timetable_master entry that belongs to the whole institute rather than one batch.
// Seeded whole-institute rows use class_name 'ALL'; the subject check keeps older break rows
// (and any hand-entered ones) drawn as a band too.
export const isWholeInstituteEntry = entry =>
  !!entry && (entry.class_name === 'ALL' || /TEA BREAK|LUNCH|DINNER|BREAK/i.test(entry.subject_name || ''))

// Flattened helper: every (batch, period, subject, teacher) tuple for a given weekday's grid.
// Used to seed the attendance-marking list without re-deriving structure in the component.
// Whole-institute rows and teacher-less self-study slots are left out.
export function flattenPeriods() {
  const out = []
  for (const row of TIMETABLE_ROWS) {
    if (row.wholeInstitute) continue
    row.cells.forEach((cell, i) => {
      if (!cell || !cell[1]) return
      const [subject, teacher] = cell
      out.push({
        batch: BATCHES[i].name,
        period_from: row.from,
        period_to: row.to,
        subject,
        teacher_name: teacher,
      })
    })
  }
  return out
}
