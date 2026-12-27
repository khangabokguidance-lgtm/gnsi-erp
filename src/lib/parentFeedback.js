// parentFeedback.js — the Parents Portal feedback form: its questions and the row it saves (pure, unit-tested).
// Saved in `grievances` (source parent_portal) so staff read and close it where they already handle parents' messages.
export const FEEDBACK_CATEGORY = 'Parent Feedback'
export const RATINGS = [
  { key: 'teaching', label: 'Teaching' },
  { key: 'progress', label: 'My child’s progress' },
  { key: 'care', label: 'Discipline and care' },
  { key: 'contact', label: 'Communication with parents' },
]
export const RATING_WORDS = ['Very poor', 'Poor', 'Average', 'Good', 'Very good']
export const CALL_TIMES = ['Morning', 'Afternoon', 'Evening']

export function feedbackError({ ratings = {}, name = '', contact = '', callBack = false }) {
  if (RATINGS.some(r => !ratings[r.key])) return 'Please give a rating for every point.'
  if (!name.trim()) return 'Please enter your name.'
  if (callBack && contact.replace(/\D/g, '').length < 10) return 'Please enter a 10-digit phone number so we can call you.'
  return ''
}

export function feedbackRow({ studentId, ratings, message = '', name, contact = '', callBack = false, callTime = CALL_TIMES[0] }) {
  const lines = RATINGS.map(r => `${r.label}: ${ratings[r.key]}/5 (${RATING_WORDS[ratings[r.key] - 1]})`)
  if (callBack) lines.push(`CALL REQUESTED — ${callTime}: ${contact.trim()}`)
  if (message.trim()) lines.push(`Message: ${message.trim()}`)
  return {
    student_id: studentId || null, subject: callBack ? `${FEEDBACK_CATEGORY} — call requested` : FEEDBACK_CATEGORY, category: FEEDBACK_CATEGORY,
    description: lines.join('\n'), source: 'parent_portal', filed_by_name: name.trim(), filed_by_contact: contact.trim() || null, status: 'Open',
  }
}
