// Answer key for question setters (Mission Sainik Pre Mock / Mock tests and Mission Foundation tests).
// A setter always sees the answers of the section(s) they set. From the test date on, they see the whole test's key.
// Before the test date the other sections' answers stay hidden, so the full key cannot leak before the test.
//   mine: the section labels this person sets in the test; all: every section of the test, in paper order;
//   testDate / today: 'YYYY-MM-DD' (local). → { sections, full }
export function setterKeyScope({ mine = [], all = [], testDate = '', today = '' } = {}) {
  const own = all.filter(s => mine.includes(s))
  if (!own.length) return { sections: [], full: false }
  const held = !!testDate && !!today && today >= testDate
  return held ? { sections: [...all], full: true } : { sections: own, full: own.length === all.length }
}

// The short note shown under the setter's answer-key button.
export function setterKeyNote({ sections = [], full = false, testDate = '' } = {}, fmt = d => d) {
  if (!sections.length) return ''
  if (full) return 'Answer key of the whole test.'
  return `Answer key of your section${sections.length > 1 ? 's' : ''} (${sections.join(', ')}). The whole key opens${testDate ? ' on ' + fmt(testDate) : ' on the test date'}.`
}
