import { supabase } from './supabase'

// fetch() for our own /api endpoints: attaches the signed-in user's access token so the server can
// verify who is calling. Falls back to a plain request when nobody is signed in (public endpoints).
export async function authFetch(url, opts = {}) {
  let token = ''
  try { token = (await supabase.auth.getSession())?.data?.session?.access_token || '' } catch { /* no session */ }
  // Inside the Android/desktop app the page is not served from the website, so a bare "/api/…" has nowhere
  // to go: VITE_API_BASE (the deployed site's address) is put in front. Empty on the website itself.
  const base = String(import.meta.env.VITE_API_BASE || '').replace(/\/$/, '')
  if (base && typeof url === 'string' && url.startsWith('/api/')) url = base + url
  const headers = { ...(opts.headers || {}) }
  if (token) headers.Authorization = `Bearer ${token}`
  return fetch(url, { ...opts, headers })
}
