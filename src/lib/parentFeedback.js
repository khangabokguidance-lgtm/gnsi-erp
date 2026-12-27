// parentFeedback.js — the Parents Portal feedback form: its questions and the row it saves (pure, unit-tested).
// Saved in `grievances` (source parent_portal) so staff read and close it where they already handle parents' messages.
export const FEEDBACK_CATEGORY = 'Parent Feedback'
// One rating only: the form is kept short so that parents finish it.
export const RATINGS = [{ key: 'overall', label: 'Overall' }]
// What parents most often ask about. Ticked topics are counted for staff.
export const TOPICS = ['Studies', 'Test results', 'Fees', 'Hostel and food', 'Health and behaviour', 'Other']
const ASKS = 'Wants to know about: '

export const RATING_WORDS = ['Very poor', 'Poor', 'Average', 'Good', 'Very good']

export function feedbackError({ ratings = {}, name = '', contact = '', callBack = false }) {
  if (RATINGS.some(r => !ratings[r.key])) return 'Please tap the stars to rate us.'
  if (!name.trim()) return 'Please enter your name.'
  if (callBack && contact.replace(/\D/g, '').length < 10) return 'Please enter a 10-digit phone number so we can call you.'
  return ''
}

export function feedbackRow({ studentId, ratings, topics = [], message = '', name, contact = '', callBack = false }) {
  const lines = RATINGS.map(r => `${r.label}: ${ratings[r.key]}/5 (${RATING_WORDS[ratings[r.key] - 1]})`)
  if (topics.length) lines.push(ASKS + topics.join('; '))
  if (callBack) lines.push(`CALL REQUESTED: ${contact.trim()}`)
  if (message.trim()) lines.push(`Message: ${message.trim()}`)
  return {
    student_id: studentId || null, subject: callBack ? `${FEEDBACK_CATEGORY} — call requested` : FEEDBACK_CATEGORY, category: FEEDBACK_CATEGORY,
    description: lines.join('\n'), source: 'parent_portal', filed_by_name: name.trim(), filed_by_contact: contact.trim() || null, status: 'Open',
  }
}

// What the saved feedback says as a whole: how many replies, what parents ask about (most first), the average for each
// rating, and how many still wait for a call. null when there is no feedback.
export function feedbackSummary(rows) {
  const list = (rows || []).filter(r => r.category === FEEDBACK_CATEGORY)
  if (!list.length) return null
  const sum = {}, count = {}, asked = {}
  let calls = 0
  for (const r of list) {
    const answers = String(r.description || '').split('\nMessage: ')[0].split('\n')   // the parent's own words are not read as answers
    for (const line of answers) {
      const q = RATINGS.find(x => line.startsWith(`${x.label}: `))
      if (q) { const n = Number(line.slice(q.label.length + 2).split('/')[0]); if (n) { sum[q.key] = (sum[q.key] || 0) + n; count[q.key] = (count[q.key] || 0) + 1 } }
      else if (line.startsWith(ASKS)) for (const t of line.slice(ASKS.length).split('; ')) asked[t] = (asked[t] || 0) + 1
    }
    if (/call requested/i.test(r.subject || '') && (r.status === 'Open' || r.status === 'In Progress')) calls++
  }
  return {
    total: list.length, calls,
    topics: Object.entries(asked).map(([topic, n]) => ({ topic, n })).sort((a, b) => b.n - a.n || a.topic.localeCompare(b.topic)),
    ratings: RATINGS.map(q => ({ label: q.label, average: count[q.key] ? Math.round((sum[q.key] / count[q.key]) * 10) / 10 : null })),
  }
}
