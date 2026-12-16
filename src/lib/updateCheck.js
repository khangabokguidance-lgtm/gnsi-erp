// updateCheck.js — notice when a new version of the site is published while a page is open.
// The entry file name (/assets/index-<hash>.js) changes on every deploy, so comparing the one this page loaded with the
// one in a fresh index.html tells us an update is waiting. Pure helper here; the bar itself is in src/updateBanner.js.
export function entryScript(html) {
  const m = /<script[^>]+type="module"[^>]+src="([^"]*\/assets\/[^"]+\.js)"/i.exec(String(html || ''))
    || /<script[^>]+src="([^"]*\/assets\/[^"]+\.js)"[^>]*type="module"/i.exec(String(html || ''))
  return m ? new URL(m[1], 'https://x').pathname : ''
}
export const isNewVersion = (loaded, latest) => !!loaded && !!latest && loaded !== latest
