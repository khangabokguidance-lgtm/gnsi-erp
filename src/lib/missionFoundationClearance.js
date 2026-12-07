// missionFoundationClearance.js — who may print and download whole Mission Foundation papers (pure, unit-tested).
// The admin ticks staff by name in Allotment → Paper access; the names are one mission_sainik_settings row, split by "|".
import { parseClearance } from './missionSainikClearance.js'

export const FOUNDATION_CLEARANCE_KEY = 'foundation_paper_clearance'

// A name on the list counts only when it is exactly the signed-in person's staff name (no first-name guessing).
export const hasFoundationClearance = ({ isAdmin, value, me }) => {
  if (isAdmin) return true
  const low = x => String(x || '').trim().toLowerCase()
  return !!low(me) && parseClearance(value).some(n => low(n) === low(me))
}
