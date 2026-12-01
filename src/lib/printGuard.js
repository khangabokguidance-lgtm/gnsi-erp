// printGuard.js — switches printing off inside a module (Exams, Mission Sainik) for everyone except admins.
// While such a module is open for a non-admin: the print helpers (report cards, admit cards, certificates, papers, merit lists,
// Mock Analyzer reports…) refuse to print, Ctrl/Cmd+P is blocked, the browser's own print of the page comes out blank,
// and any blank print window (window.open('') — how most screens print) is refused. The block is released the moment
// the module closes, so Fees, Accounts etc. still print.
let blocked = 0
let message = ''
let pass = false   // true only while an admin-approved print runs (withPrintAllowed)
export const isPrintBlocked = () => blocked > 0
export const PRINT_BLOCKED_MESSAGE = 'Printing in Exams is switched off for your account. Ask an admin to print this for you.'
export const MISSION_SAINIK_PRINT_MESSAGE = 'Printing in Mission Sainik is switched off for your account. Ask an admin to print this for you.'

// Use at the top of any print function: `if (denyPrint()) return`.
export function denyPrint() {
  if (!blocked || pass) return false
  try { window.alert(message || PRINT_BLOCKED_MESSAGE) } catch { /* ignore */ }
  return true
}

// A stand-in window for a refused print popup: every property and call is a harmless no-op, so the screen's own
// print code (w.document.write(...), w.document.close(), w.print()) runs without errors and without a "pop-up blocked" message.
const sink = typeof Proxy === 'undefined' ? null : new Proxy(function () {}, {
  get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : sink),
  apply: () => sink, construct: () => sink, set: () => true,
})
const isPrintWindow = url => url == null || url === '' || /^about:blank/i.test(String(url))

const STYLE_ID = 'gnsi-print-block'
let origOpen = null, origPrint = null, style = null
const onKey = e => { if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'p') { e.preventDefault(); e.stopPropagation(); denyPrint() } }

// → cleanup function. Nested blocks are counted; printing comes back when the last one is released.
export function blockPrinting(msg = PRINT_BLOCKED_MESSAGE) {
  if (typeof window === 'undefined') return () => {}
  message = msg
  if (blocked++ === 0) {
    window.addEventListener('keydown', onKey, true)
    origOpen = window.open
    window.open = function (url, ...rest) {
      if (blocked && !pass && isPrintWindow(url)) { denyPrint(); return sink }
      return origOpen.call(window, url, ...rest)
    }
    origPrint = window.print
    window.print = () => { denyPrint() }
    if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
      style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = '@media print{html,body{visibility:hidden!important;background:#fff!important}body *{display:none!important}}'
      document.head.appendChild(style)
    }
  }
  let done = false
  return () => {
    if (done) return; done = true
    if (--blocked > 0) return
    blocked = 0; message = ''
    window.removeEventListener('keydown', onKey, true)
    if (origOpen) window.open = origOpen
    if (origPrint) window.print = origPrint
    origOpen = origPrint = null
    style?.remove(); style = null
  }
}

export const blockExamPrinting = () => blockPrinting(PRINT_BLOCKED_MESSAGE)

// Runs one print that an admin approved (e.g. a teacher's own subject in Mission Sainik → Study material), while the block stays on
// for everything else. Synchronous: the print window must be opened inside `fn`.
export function withPrintAllowed(fn) {
  const prev = pass
  pass = true
  try { return fn() } finally { pass = prev }
}
