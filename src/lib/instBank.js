// instBank.js — the Institute Question bank (admin only): the rows a teacher's extra questions become, and the file formats for taking them out (pure, unit-tested).
export const BANK_TABLE = 'institute_question_bank'

// items: [{ q, score, ref }] left over from an upload → rows for the table
export function bankRows(items, { section, sectionKey = '', series = 'practice', testNo = null, uploadedBy = '', reason = 'extra on upload' } = {}) {
  return (items || []).map(({ q, score, ref }) => ({
    subject: section, subject_key: sectionKey || null, question: q.question, option_a: q.option_a || null, option_b: q.option_b || null, option_c: q.option_c || null, option_d: q.option_d || null,
    answer: /^[ABCD]$/.test(q.answer || '') ? q.answer : null, explanation: q.explanation || null, topic: q.topic || null, difficulty: q.difficulty || null, passage: q.passage || null, image_data: q.image_data || null,
    series, test_no: testNo, section, uploaded_by: uploadedBy || null, pyq_score: Number.isFinite(score) ? Math.round(score) : null, pyq_ref: ref || null, reason,
  }))
}

// the same file the builders' “Import JSON” reads (gnsi-qbank), so a bank question can be brought back into any test and section
export function bankToJson(rows, { institute = '' } = {}) {
  return { format: 'gnsi-qbank', version: 1, series: 'practice', institute, exported_at: new Date().toISOString(), count: rows.length,
    questions: rows.map(r => ({ test_no: r.test_no || 1, section: r.section || r.subject, question: r.question, option_a: r.option_a || '', option_b: r.option_b || '', option_c: r.option_c || '', option_d: r.option_d || '', answer: r.answer || '', explanation: r.explanation || '', topic: r.topic || '', difficulty: r.difficulty || null, passage: r.passage || null, image_data: r.image_data || null })) }
}
export const bankCsv = rows => [['Subject', 'Question', 'A', 'B', 'C', 'D', 'Answer', 'Explanation', 'Topic', 'PYQ match %', 'PYQ', 'Uploaded by', 'Date'],
  ...rows.map(r => [r.subject, r.question, r.option_a, r.option_b, r.option_c, r.option_d, r.answer, r.explanation, r.topic, r.pyq_score, r.pyq_ref, r.uploaded_by, String(r.created_at || '').slice(0, 10)])]

// Every question a teacher has uploaded (the live question table: Pre, Mega, Daily and Practice) shown as bank rows, next to the overflow rows.
// `key` is unique across both tables; `live` rows are read-only here (deleting them would pull a question out of a paper).
export const SERIES_LABEL = { pre: 'Pre Mock', mega: 'Mega Mock', daily: 'Daily practice', practice: 'Practice' }
export function liveToBank(rows) {
  return (rows || []).filter(r => !r.deleted_at).map(r => ({ ...r, key: 'q' + r.id, live: true, subject: r.section, source: SERIES_LABEL[r.series] || r.series || '', pyq_score: null, pyq_ref: null }))
}
export const withKey = rows => (rows || []).map(r => ({ ...r, key: 'b' + r.id, live: false, source: 'Extra (over the limit)' }))
export const teacherCounts = rows => [...(rows || []).reduce((m, r) => m.set(r.uploaded_by || '—', (m.get(r.uploaded_by || '—') || 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))

// filter + search over the loaded rows
export function filterBank(rows, { subject = '', q = '', minPyq = 0, teacher = '', source = '' } = {}) {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean)
  return (rows || []).filter(r => (!subject || r.subject === subject) && (!teacher || (r.uploaded_by || '—') === teacher) && (!source || r.source === source) && (Number(r.pyq_score) || 0) >= minPyq
    && (!words.length || words.every(w => [r.question, r.option_a, r.option_b, r.option_c, r.option_d, r.topic, r.uploaded_by, r.pyq_ref].join(' ').toLowerCase().includes(w))))
}
export const subjectCounts = rows => [...(rows || []).reduce((m, r) => m.set(r.subject, (m.get(r.subject) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
