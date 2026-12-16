// workspaceVersions.js — version history helpers: paragraph list of a document, what changed between two, word count, name colours. Pure.
const textOf = n => (n.type === 'text' ? n.text || '' : n.type === 'hardBreak' ? ' ' : (n.content || []).map(textOf).join(''))

/** Plain paragraphs of a TipTap JSON document (text only). */
export function paragraphsOf(json) {
  const out = []
  const walk = n => {
    if (['paragraph', 'heading', 'codeBlock'].includes(n.type)) { const t = textOf(n).trim(); if (t) out.push(t); return }
    (n.content || []).forEach(walk)
  }
  walk(json || {})
  return out
}
export const wordCount = json => paragraphsOf(json).join(' ').split(/\s+/).filter(Boolean).length

/** { added, removed, same } between an older and a newer document (paragraph level). */
export function diffParagraphs(oldJson, newJson) {
  const a = paragraphsOf(oldJson), b = paragraphsOf(newJson)
  const count = arr => arr.reduce((m, t) => m.set(t, (m.get(t) || 0) + 1), new Map())
  const ca = count(a), cb = count(b)
  const removed = [], added = []
  for (const [t, n] of ca) for (let i = 0; i < n - (cb.get(t) || 0); i++) removed.push(t)
  for (const [t, n] of cb) for (let i = 0; i < n - (ca.get(t) || 0); i++) added.push(t)
  return { added, removed, same: a.length - removed.length }
}

export const AUTO_EVERY_MS = 10 * 60 * 1000
const COLORS = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#be185d', '#65a30d']
export const colorOf = name => { let h = 0; for (const c of String(name || '?')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length] }
export const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || '').join('') || '?'
