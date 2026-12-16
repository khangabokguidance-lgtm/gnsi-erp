// updateBanner.js — "New version available" bar (Himan, 12 Dec 2026): staff kept old ERP tabs open after an update and saw
// the old form. Every few minutes, and whenever the tab comes back into view, fetch index.html and compare its entry file
// with the one this page loaded. If it changed, show a bar with a Refresh button. Never reloads by itself, so nothing typed
// into an open form is lost.
import { entryScript, isNewVersion } from './lib/updateCheck'

const EVERY_MS = 3 * 60 * 1000

function loadedEntry() {
  const s = [...document.querySelectorAll('script[type="module"][src]')].find(x => /\/assets\/[^/]+\.js$/.test(new URL(x.src).pathname))
  return s ? new URL(s.src).pathname : ''
}

function showBar() {
  if (document.getElementById('gnsi-update-bar')) return
  const bar = document.createElement('div')
  bar.id = 'gnsi-update-bar'
  bar.setAttribute('role', 'status')
  bar.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:14px;'
    + 'background:linear-gradient(135deg,#081F45,#0E3266);color:#fff;padding:12px 14px 12px 18px;border-radius:14px;border:1.5px solid #F2C14E;'
    + 'box-shadow:0 14px 34px -10px rgba(8,31,69,.65);font:600 14px/1.3 Montserrat,system-ui,sans-serif;width:max-content;max-width:calc(100vw - 24px)'
  bar.innerHTML = '<span style="white-space:nowrap">✨ New version ready</span>'
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.textContent = 'Refresh now'
  btn.style.cssText = 'border:0;border-radius:10px;padding:9px 16px;background:linear-gradient(180deg,#F2C14E,#C9950C);color:#081F45;font:800 13px Montserrat,system-ui,sans-serif;cursor:pointer;white-space:nowrap'
  btn.onclick = () => window.location.reload()
  const later = document.createElement('button')
  later.type = 'button'
  later.textContent = '✕'
  later.setAttribute('aria-label', 'Later')
  later.style.cssText = 'border:0;background:transparent;color:rgba(255,255,255,.7);font-size:15px;cursor:pointer;padding:4px'
  later.onclick = () => bar.remove()
  bar.append(btn, later)
  document.body.appendChild(bar)
}

export function startUpdateCheck() {
  const loaded = loadedEntry()
  if (!loaded) return            // dev server: no hashed entry file
  let busy = false
  const check = async () => {
    if (busy || document.visibilityState === 'hidden') return
    busy = true
    try {
      const res = await fetch('/index.html?v=' + Date.now(), { cache: 'no-store' })
      if (res.ok && isNewVersion(loaded, entryScript(await res.text()))) showBar()
    } catch { /* offline: try again later */ }
    busy = false
  }
  setInterval(check, EVERY_MS)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
  window.addEventListener('focus', check)
}
