// missionSainikData.js — fixed plan for "Mission Sainik 2027 – Search for Extra Ordinary".
// Office Order No. GNSI/MS-2027/PMT/2026/01 dated 2026-11-16.
// 20 Pre Mock Tests (PMT-01 … PMT-20), 150 questions / 300 marks each, six sections of 25 questions × 2 marks.
// Only the progress of each task (status, dates, remarks) is stored in Supabase (`mission_sainik_tasks`);
// the schedule, panel and allotment rules live here so they are versioned with the code.
import { memo2 } from './lib/memo.js'

export const ORDER_NO = 'GNSI/MS-2027/PMT/2026/01'
export const ORDER_DATE = '2026-11-16'
export const SUBMISSION_DEADLINE = '2026-11-28' // all study material at the Head of the Institute's office

// key → label stored in the database `subject` column
export const SUBJECTS = [
  { key: 'maths',     label: 'Mathematics',       short: 'Maths' },
  { key: 'reasoning', label: 'Reasoning',         short: 'Reasoning' },
  { key: 'science',   label: 'Science',           short: 'Science' },
  { key: 'gk',        label: 'General Knowledge', short: 'GK' },
  { key: 'grammar',   label: 'English Grammar',   short: 'Grammar' },
  { key: 'vocab',     label: 'Vocabulary',        short: 'Vocab' },
]

// Question Setting Panel — one Question Setter per subject for the Pre Mock Tests (the Practice Setters are in PRACTICE_PANEL below).
// Names are the staff first names; they must match the staff list exactly (see nameMatches).
export const PANEL = {
  maths:     ['Sumanta'],
  reasoning: ['Johny'],
  science:   ['Arunkumar'],
  gk:        ['Deepak'],
  grammar:   ['Manglemba'],
  vocab:     ['Pawan'],
}

// Practice Question Setting Panel (Annexure-II, second table): verifier + assistants per subject, and the number of
// practice sets (25 questions each) per chapter — three sets (25+25+25) for every subject.
// Daily Class Test (Annexure-V): Maths 20 Q × 3 marks, Reasoning / Grammar / GK 10 Q × 2 marks each = 120 marks.
export const PRACTICE_PANEL = {
  maths:     { verifier: 'Sumanta',   assistants: ['Kabiraj', 'Bronson'], sets: 3 },
  reasoning: { verifier: 'Johny',     assistants: ['Roshan', 'Umesh'], sets: 3 },
  science:   { verifier: 'Arunkumar', assistants: ['Basanta'], sets: 3 },
  gk:        { verifier: 'Deepak',    assistants: ['Sunder'], sets: 3 },
  grammar:   { verifier: 'Manglemba', assistants: ['Chetan', 'Adison'], sets: 3 },
  vocab:     { verifier: 'Pawan',     assistants: ['Arjun'], sets: 3 },
}

// Verifier rule: the paper is checked by someone other than its setter. With several setters on a subject they check each other (A→B→C→A);
// GK is checked by Sir Arunkumar (or the Principal); otherwise the first Practice Setter of the subject checks it.
export function verifierFor(subjectKey, setter) {
  if (subjectKey === 'gk') return 'Arunkumar'
  const list = PANEL[subjectKey] || []
  if (list.length > 1) {
    const i = list.indexOf(setter)
    return i < 0 ? '' : list[(i + 1) % list.length]
  }
  return ((PRACTICE_PANEL[subjectKey]?.assistants) || []).find(n => n !== setter) || ''
}

export const SETTER_TITLES = { Fedrava: 'Miss Fedrava' } // everyone else is "Sir …"
export const fullName = n => (SETTER_TITLES[n] || 'Sir ' + n)

// [test_no, test date, drafts due, verification, final & print]
const RAW = [
  [1,  '2026-11-30', '2026-11-23', '2026-11-24', '2026-11-25'],
  [2,  '2026-12-02', '2026-11-25', '2026-11-30', '2026-12-01'],
  [3,  '2026-12-04', '2026-11-28', '2026-12-02', '2026-12-03'],
  [4,  '2026-12-06', '2026-11-28', '2026-12-04', '2026-12-05'],
  [5,  '2026-12-08', '2026-11-28', '2026-12-06', '2026-12-07'],
  [6,  '2026-12-10', '2026-11-28', '2026-12-08', '2026-12-09'],
  [7,  '2026-12-12', '2026-11-28', '2026-12-10', '2026-12-11'],
  [8,  '2026-12-14', '2026-11-28', '2026-12-11', '2026-12-12'],
  [9,  '2026-12-16', '2026-11-28', '2026-12-14', '2026-12-15'],
  [10, '2026-12-18', '2026-11-28', '2026-12-16', '2026-12-17'],
  [11, '2026-12-20', '2026-11-28', '2026-12-18', '2026-12-19'],
  [12, '2026-12-22', '2026-11-28', '2026-12-20', '2026-12-21'],
  [13, '2026-12-24', '2026-11-28', '2026-12-22', '2026-12-23'],
  [14, '2026-12-26', '2026-11-28', '2026-12-24', '2026-12-25'],
  [15, '2026-12-28', '2026-11-28', '2026-12-26', '2026-12-26'],
  [16, '2026-12-30', '2026-11-28', '2026-12-28', '2026-12-29'],
  [17, '2027-01-02', '2026-11-28', '2026-12-30', '2026-12-31'],
  [18, '2027-01-04', '2026-11-28', '2027-01-02', '2027-01-03'],
  [19, '2027-01-06', '2026-11-28', '2027-01-04', '2027-01-05'],
  [20, '2027-01-08', '2026-11-28', '2027-01-06', '2027-01-07'],
]
export const TESTS = RAW.map(([no, date, drafts, verify, print]) => ({ no, id: 'PMT-' + String(no).padStart(2, '0'), date, drafts, verify, print }))

// Holidays inside the window (no test or deadline): 2nd/4th Sundays 13 & 27 Dec, New Year's Day. JNVST 26–29 Nov.
export const HOLIDAYS = ['2026-12-13', '2026-12-27', '2027-01-01']
export const JNVST = ['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29']

// Practice question bank — [subject, setter, count]. Every Question Setter also sets practice questions (25 each);
// a subject with a single Practice Setter gives that teacher 50, so each subject totals 75 questions (three sets of 25).
export const PRACTICE = [
  ['Mathematics',       'Sumanta',   25],
  ['Mathematics',       'Kabiraj',   25],
  ['Mathematics',       'Bronson',   25],
  ['Reasoning',         'Johny',     25],
  ['Reasoning',         'Roshan',    25],
  ['Reasoning',         'Umesh',     25],
  ['Science',           'Arunkumar', 25],
  ['Science',           'Basanta',   50],
  ['General Knowledge', 'Deepak',    25],
  ['General Knowledge', 'Sunder',    50],
  ['English Grammar',   'Manglemba', 25],
  ['English Grammar',   'Chetan',    25],
  ['English Grammar',   'Adison',    25],
  ['Vocabulary',        'Pawan',     25],
  ['Vocabulary',        'Arjun',     50],
].map(([subject, setter, count]) => {
  const key = SUBJECTS.find(s => s.label === subject)?.key
  // Practice sets are checked by the subject's Question Setter; the Question Setter's own set by the first Practice Setter.
  const pp = key && PRACTICE_PANEL[key]
  const verifier = pp ? (pp.verifier !== setter ? pp.verifier : (pp.assistants[0] || '')) : 'Arunkumar'
  return { subject, setter, count, verifier }
})

// Rows to create in `mission_sainik_tasks`: 20 tests × 6 sections + 15 practice sets.
export function buildSeedRows() {
  const rows = []
  TESTS.forEach((t, i) => {
    SUBJECTS.forEach(s => {
      const list = PANEL[s.key]
      const setter = list[i % list.length]
      rows.push({ kind: 'test', test_no: t.no, subject: s.label, setter, verifier: verifierFor(s.key, setter), question_count: 25, status: 'Pending' })
    })
  })
  PRACTICE.forEach(p => rows.push({ kind: 'practice', test_no: 0, subject: p.subject, setter: p.setter, verifier: p.verifier, question_count: p.count, status: 'Pending' }))
  return rows
}

export const STATUS_FLOW = ['Pending', 'Submitted', 'Verified', 'Approved']

// Sainik Mock Test Series (Annexure-III, second table) — 20 tests, 10–30 Jan 2027; AISSEE Class VI on 31 Jan 2027.
export const EXAM_DATE = '2027-01-31'
export const MOCK_DATES = [
  '2027-01-10', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17', '2027-01-18', '2027-01-19',
  '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24', '2027-01-25', '2027-01-27', '2027-01-28', '2027-01-29', '2027-01-30',
]
export const MOCK_TESTS = MOCK_DATES.map((date, i) => ({ no: i + 1, id: 'MT-' + String(i + 1).padStart(2, '0'), date }))
// AISSEE pattern: 125 questions, 300 marks, 150 minutes, no negative marking.
export const MOCK_SECTIONS = [
  { label: 'Mathematics', q: 50, marks: 150 }, { label: 'Intelligence', q: 25, marks: 50 },
  { label: 'Grammar + Vocabulary', q: 25, marks: 50 }, { label: 'Science + GK', q: 25, marks: 50 },
]


// Whole-word, case-insensitive match of a panel name ("Sumanta") inside a login / display name ("Sir Sumanta Singh").
// Stricter than String.includes so "Boy" never matches "Boyd" and "Johny" never matches "Johnyson".
export const nameMatches = memo2(nameMatchesRaw)   // pure: cached, as screens compare the same names thousands of times
function nameMatchesRaw(who, name) {
  if (!who || !name) return false
  const words = String(who).toLowerCase().split(/[^a-z0-9]+/), want = String(name).toLowerCase()
  // a short panel name ("Sandhya") also matches a longer login name ("Sandhyarani")
  return words.includes(want) || (want.length >= 4 && words.some(x => x.startsWith(want)))
}
// Staff whose full name matches a panel name. A panel name must point at exactly ONE person: if "Singh" or "Sandhya" matches several staff
// members, it identifies nobody, so no one gets setter rights from it until an admin makes the name specific.
const STAFF_CACHE = new WeakMap()   // directory array → token → matching names
export function staffMatching(token, directory = []) {
  const dir = directory || []
  let m = STAFF_CACHE.get(dir)
  if (!m) { m = new Map(); if (typeof dir === 'object') STAFF_CACHE.set(dir, m) }
  const k = String(token ?? '')
  if (m.has(k)) return m.get(k)
  const names = dir.map(x => (typeof x === 'string' ? x : x?.name)).filter(Boolean)
  const out = names.filter(n => nameMatches(n, token))
  m.set(k, out)
  return out
}
export function matchesOne(who, token, directory = []) {
  if (!nameMatches(who, token)) return false
  if (!(directory || []).length) return true            // no staff list to check against: behave as before
  return staffMatching(token, directory).length <= 1
}
// Is this question uploader (uploaded_by: a full staff name like "Pawan Nongthombam", or a panel name like "Pawan") the
// logged-in person? Titles (Sir, Miss …) are ignored; the shorter name's words must all appear in the longer one, and a
// one-word name only counts when it points at a single staff member. (matchesOne alone never matched full two-word names.)
const TITLE_WORD = /^(sir|miss|mr|mrs|ms|dr|madam)\.?$/i
const nameWords = n => String(n || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !TITLE_WORD.test(w))
export function isOwnUpload(me, uploadedBy, directory = []) {
  const a = nameWords(me), b = nameWords(uploadedBy)
  if (!a.length || !b.length) return false
  if (a.join(' ') === b.join(' ')) return true
  const [short, long] = a.length <= b.length ? [a, b] : [b, a]
  if (!short.every(w => long.includes(w))) return false
  return short.length > 1 || !(directory || []).length || staffMatching(short[0], directory).length <= 1
}
// Only http(s) links may be stored or opened (blocks javascript: / data: URLs).
export function safeUrl(u) {
  try { const x = new URL(String(u || '').trim()); return x.protocol === 'http:' || x.protocol === 'https:' ? x.href : '' } catch { return '' }
}

// Staff who get Mission Sainik admin tools (settings, panel, syllabus plan, mark/task deletion, audit) without holding the Admin role.
// Each token must identify exactly ONE staff member (matchesOne); add or remove names here.
export const MS_DELEGATES = ['Johnson', 'Sumanta']
export const isMsDelegate = (who, directory = []) => MS_DELEGATES.some(t => matchesOne(who, t, directory))

// Role that gets every Mission Sainik admin function (same as the delegates above).
export const MS_ADMIN_ROLES = ['Computer Staffs']
export const hasMsAdminRole = role => MS_ADMIN_ROLES.includes(role)
