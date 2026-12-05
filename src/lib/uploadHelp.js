// uploadHelp.js — turns an upload failure message into plain words: why it happened and what to do. Pure, unit-tested.
import { normalizeOptionLabels } from './optionLabels.js'

const P = (id, match, title, why, fix) => ({ id, match, title, why, fix })
// Order matters: the first match wins, so the specific reasons come before the general ones.
export const UPLOAD_PROBLEMS = [
  P('popup', /pop-?ups?/i, 'The browser blocked a new window', 'Printing and previews open in a new window.', ['Allow pop-ups for this site in the browser settings.', 'Tap the button again.']),
  P('scanned', /scanned pdf|no text to read/i, 'This PDF is a picture, not text', 'A scanned or photographed page has no text that can be read.', ['Type or paste the questions, or use the Word file.', 'For figure questions, use the figure page buttons on the question cards.']),
  P('password', /password/i, 'The file is locked with a password', 'A protected file cannot be opened.', ['Save a copy without the password.', 'Upload the copy.']),
  P('filetype', /cannot be (read|opened|used)|not supported|not valid json|wmf|damaged|corrupt|central directory|zip file|invalid pdf|not a (real|picture)|gnsi-qbank|could not (open|read) the/i, 'This file could not be read', 'The file type is not supported, or the file is damaged.', ['Use Word (.docx), text, CSV, a PDF with selectable text, or a JPG / PNG picture.', 'Old .doc, Excel or PowerPoint: save it as .docx, CSV or PDF first.']),
  P('network', /failed to fetch|network|load failed|timed? ?out|offline|internet/i, 'The internet connection failed', 'The ERP could not reach the server.', ['Check the internet connection.', 'Do not close the page; your typed questions stay in the cards. Try again.']),
  P('login', /jwt|not authenticated|session (has )?expired|invalid token|\b401\b/i, 'Your login has expired', 'The server no longer accepts this sign-in.', ['Copy any unsaved text first.', 'Log out, log in again, and upload.']),
  P('setup', /does not exist|schema cache|run (the )?(supabase\/)?migration/i, 'The database needs an update', 'A table or column this feature needs is missing. A teacher cannot fix this.', ['Send these details to the ERP admin.', 'Admin: run the database file named in the message, in Supabase.']),
  P('rights', /row-level security|permission denied|\b42501\b|\b403\b/i, 'The database refused permission', 'Your account is not allowed to save this.', ['Check that you are logged in with your own account.', 'Send these details to the admin.']),
  P('locked', /locked/i, 'This paper is locked', 'An admin has locked it, or it is not yet open to you.', ['Ask an admin to unlock it.']),
  P('setter', /setter|only an admin|panel member|only the teacher/i, 'You are not assigned to do this', 'Only the allotted teacher (or, for some actions, an admin or panel member) may do it.', ['Check the test and section you have chosen.', 'Ask an admin to allot you as the setter.']),
  P('chapter', /planned chapter|not planned|syllabus plan|choose the chapter/i, 'The chapter does not match the plan', 'This test accepts only the chapter given in the Syllabus Plan.', ['Check the topic written on each question.', 'Choose the planned chapter, or ask the admin to correct the plan.']),
  P('duplicate', /already (in|holds)|duplicate|same text/i, 'These questions are already there', 'The same question with the same options was found, or the section is full.', ['Remove or change the repeated question.', 'If the section is full, delete one first or choose another test.']),
  P('limit', /at most \d+/i, 'Too many at one time', 'There is a limit on one upload.', ['Upload in smaller groups.']),
  P('size', /too (large|big)|over \d+ ?mb|payload|\b413\b|out of memory/i, 'The file or picture is too big', 'Large files and pictures cannot be saved.', ['Crop the picture, or save it smaller as JPG.', 'Split a long file into parts.']),
  P('figures', /no rows|rows of figures/i, 'No figure rows were found on the picture', 'The page reader needs one column of clear rows in a set layout.', ['Crop to one column, without headings or directions.', 'For one question only, use ✂ Strip → 4 options on its card.']),
  P('incomplete', /not complete|missing|correct answer|four options|question and all/i, 'A question is not complete', 'Each question needs its text, four options and a correct answer (and its picture, for figure questions).', ['Find the card or question number named in the message.', 'Fill what is missing, then upload again.']),
  P('empty', /no (valid )?questions|nothing (to|readable|imported)|has no text|file is empty|at least one question|add questions first/i, 'No questions were found', 'Nothing in it looked like a question.', ['Number each question: 1. 2. 3. (English digits).', 'Give options as A) B) C) D), each answer as “Ans: B”.', 'For a passage, start it with “Passage:” and finish with “End passage”.']),
  P('database', /violates|duplicate key|invalid input|constraint/i, 'The database rejected a value', 'Something in the question is not in the allowed form.', ['Check for unusual symbols or an empty field.', 'Send these details to the admin.']),
]
const UNKNOWN = P('unknown', null, 'The upload did not work', 'The reason is not one the ERP recognises.', ['Try once more.', 'If it fails again, press “Copy details” and send them to the admin.'])

export const explainFailure = message => {
  const text = String(message || '').replace(/^\s*(❌|⚠️?|🔒)\s*/u, '').trim()
  return { ...(UPLOAD_PROBLEMS.find(p => p.match.test(text)) || UNKNOWN), message: text }
}
// Which toast messages are failures (✅ and plain notices are not).
export const isFailure = message => /^\s*❌/u.test(String(message || '')) || /^\s*(⚠|🔒).*(nothing to upload|nothing readable|no text|upload)/iu.test(String(message || ''))

// Why pasted or loaded text gives no (or faulty) questions. → a list of plain sentences; empty when nothing is wrong.
export function diagnoseText(text, parsed = { questions: [], errors: [] }) {
  const lines = String(normalizeOptionLabels(String(text || '')) || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)
  if (!lines.length) return []
  const found = parsed.questions?.length || 0, errors = parsed.errors || []
  if (found && !errors.length) return []
  const out = []
  if (lines.some(l => /^(?:Q\s*)?[꯰-꯹]+\s*[.)꫰:-]/i.test(l))) out.push('Question numbers are in Meitei Mayek digits. Use 1. 2. 3.')
  if (!lines.some(l => /^(?:Q(?:uestion)?\s*\d*|\d+)\s*[.):-]/i.test(l))) out.push('No line starts with a question number such as “1.”.')
  if (!lines.some(l => /(?:^|\s)\(?[A-Da-d]\s*[.):]/.test(l))) out.push('No options were found. Write them as A) B) C) D).')
  if (!lines.some(l => /\b(?:ans(?:wer)?(?:\s*key)?|correct)\b/i.test(l))) out.push('No answers were found. Add “Ans: B” under each question, or an answer key at the end.')
  return [...out, ...errors.slice(0, 5)]
}

// WhatsApp number that receives teachers' upload problems (India, +91). wa.me only prepares the message; the teacher presses send.
export const HELP_WHATSAPP = '918974298074'
export function whatsappLink({ who = '', where = '', title = '', details = [] } = {}) {
  const text = ['GNSI ERP upload problem', `Teacher: ${who || '(write your name)'}`, where && `Page: ${where}`, title && `Problem: ${title}`, ...details.filter(Boolean).map(d => String(d).slice(0, 300))].filter(Boolean).join('\n')
  return `https://wa.me/${HELP_WHATSAPP}?text=${encodeURIComponent(text)}`
}
