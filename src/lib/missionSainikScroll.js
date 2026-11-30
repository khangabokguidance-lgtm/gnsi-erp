// missionSainikScroll.js — scroll a Mission Sainik screen back to the top.
// The page normally scrolls the window, but in the shell's Full screen mode the .msx root is the scroller (.msx:fullscreen { overflow:auto }),
// so window.scrollTo alone leaves the screen scrolled down after a section change. Scroll both.
export function scrollToTop(smooth = false) {
  const opts = { top: 0, behavior: smooth ? 'smooth' : 'auto' }
  try { window.scrollTo?.(opts) } catch { /* not supported */ }
  try { document.querySelector('.msx')?.scrollTo?.(opts) } catch { /* not supported */ }
}
