// missionSainikClearance.js — who may print and export papers (pure, unit-tested).
// The admin ticks, by name, the staff who have clearance to preview, print and export question papers, answer keys, OMR sheets and the bank.
// Everyone else who is not an admin never sees those buttons. The names are kept in one setting, separated by “|”.
export const CLEARANCE_KEY = 'paper_clearance'
export const parseClearance = value => [...new Set(String(value || '').split('|').map(x => x.trim()).filter(Boolean))]
export const serializeClearance = names => parseClearance((names || []).join('|')).sort((a, b) => a.localeCompare(b)).join('|')
// isMe: tells whether a name on the list is the signed-in person (the Builder's own matching rule)
export const hasClearance = ({ isAdmin, value, isMe }) => !!isAdmin || parseClearance(value).some(n => isMe(n))
