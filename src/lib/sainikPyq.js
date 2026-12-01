// sainikPyq.js — shared logic for Mission Sainik → Sainik PYQs (AISSEE Class VI 2018–2026).
// Pure helpers (no React, no Supabase) so they can be unit-tested: loading the data, question ids, chapter frequency and
// "must-teach" ranking, matching Syllabus-plan chapters to PYQ chapters, the paper maker and the weak-area report.
import { topicMatchesChapter, subjectFamily } from '../officialSyllabus.js'

// http(s): the app is served from the site root; Electron/Capacitor (file:) use the relative build base.
const ROOT = typeof location !== 'undefined' && location.protocol?.startsWith('http') ? '/' : (import.meta.env?.BASE_URL || './')
export const PYQ_DIR = ROOT + 'sainik-pyq/'
export const PYQ_YEARS = [2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]
export const PYQ_TONE = { maths: '#1e3a6e', intelligence: '#8a6118', language: '#0f7a4c', gk: '#9b2c5a' }
// AISSEE Class VI pattern; the paper order is A Language, B Mathematics, C Intelligence, D GK (bulletin 2027).
export const PYQ_PATTERN = [
  { sid: 'language', sec: 'A', n: 25, marks: 2 }, { sid: 'maths', sec: 'B', n: 50, marks: 3 },
  { sid: 'intelligence', sec: 'C', n: 25, marks: 2 }, { sid: 'gk', sec: 'D', n: 25, marks: 2 },
]
export const DIFFICULTY = [['easy', 'Easy', '#0f7a4c'], ['medium', 'Medium', '#8a5a00'], ['expert', 'Expert', '#b42318']]

let cache = null, pending = null
export function loadPyq() {
  if (cache) return Promise.resolve(cache)
  if (!pending) pending = fetch(PYQ_DIR + 'pyq.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json() })
    .then(d => (cache = d)).catch(e => { pending = null; throw e })
  return pending
}
export const cachedPyq = () => cache

export const qid = (year, no) => `${year}-${no}`
export const imgUrl = src => (typeof location !== 'undefined' ? new URL(PYQ_DIR + src, location.href).href : PYQ_DIR + src)
export const qText = q => [q.t, ...(q.extra || []), ...(q.opts || []).map(o => o.t)].join(' ').toLowerCase()

// Every question as a flat row: { id, sid, subject, chNo, chapter, year, no, q, note } — note is the passage/directions before it.
export function flatten(data) {
  const out = []
  for (const s of data?.subjects || []) for (const c of s.chapters) for (const y of c.years) {
    let note = null
    for (const it of y.items) {
      if (!it.q) { note = it; continue }
      out.push({ id: qid(y.y, it.q.no), sid: s.id, subject: s.title, chNo: c.no, chapter: c.title, year: y.y, no: it.q.no, q: it.q, note })
    }
  }
  return out
}

// Frequency of a chapter: counts per year, total, years asked, last year asked, and a recency-weighted score
// (a 2026 question counts twice a 2018 one) that decides the "must-teach" order.
export function chapterStats(c) {
  const per = Object.fromEntries(PYQ_YEARS.map(y => [y, 0]))
  for (const y of c.years) per[y.y] = y.items.filter(it => it.q).length
  const total = PYQ_YEARS.reduce((n, y) => n + per[y], 0)
  const asked = PYQ_YEARS.filter(y => per[y] > 0)
  const recent3 = [2024, 2025, 2026].filter(y => per[y] > 0).length
  const score = Math.round(PYQ_YEARS.reduce((n, y) => n + per[y] * (1 + (y - 2018) / 8), 0) * 10) / 10
  return { per, total, yearsAsked: asked.length, last: asked.length ? asked[asked.length - 1] : null, recent3, score }
}

// Chapters of one subject ranked for teaching: score, then years asked. Tiers: the top quarter is "Must teach",
// anything asked in at least two of the last three years (or the next quarter) is "Important", the rest "Occasional".
export function rankChapters(subject) {
  const rows = subject.chapters.map(c => ({ c, ...chapterStats(c) })).sort((a, b) => b.score - a.score || b.yearsAsked - a.yearsAsked || a.c.no - b.c.no)
  const q1 = Math.ceil(rows.length / 4), q2 = Math.ceil(rows.length / 2)
  return rows.map((r, i) => ({ ...r, rank: i + 1, tier: i < q1 ? 'must' : (i < q2 || r.recent3 >= 2) ? 'important' : 'occasional' }))
}
export const TIER = { must: ['Must teach', '#b42318', '#fdecea'], important: ['Important', '#8a5a00', '#fff5e0'], occasional: ['Occasional', '#5d6b82', '#f1f3f7'] }

// Which PYQ subject a Mission Sainik / mock subject name belongs to.
export function pyqSubjectOf(name) {
  const f = subjectFamily(name)
  return f === 'maths' ? 'maths' : f === 'reasoning' ? 'intelligence' : f === 'english' ? 'language' : (f === 'gk' || f === 'science' || f === 'social') ? 'gk' : null
}

// chapter text without brackets, "&" read as "and", and each word made singular (analogies → analogy, decimals → decimal)
const stem = w => (w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + 'y' : w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : w)
const core = t => String(t || '').replace(/\(.*?\)/g, ' ').replace(/&/g, ' and ').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map(stem).join(' ')
// Names teachers use that differ from the booklet's chapter names (the booklet groups the reasoning types into 7 chapters).
// [pattern, [booklet chapter title starts with …]]
const ALIASES = {
  intelligence: [
    [/mirror|water image|venn|embedded|paper (fold|cut)|counting|dice|cube|figure (matching|series)|space visual/, ['visual and logical']],
    [/mathematical operation|coding|decoding|rank|direction|dictionary|word order|word formation|clock|calendar|sitting|arrangement|logical order|puzzle|problem solving|critical/, ['critical thinking']],
    [/odd|classification/, ['classification']], [/blood|famil/, ['familial']], [/analog/, ['analogies']],
    [/pattern|completion/, ['pattern']], [/series|sequence/, ['series and sequences']],
  ],
  language: [
    [/tense/, ['tense forms']], [/singular|plural|noun.*number|number.*noun/, ['number and singular']], [/collective/, ['collective nouns']], [/\bnouns?\b/, ['kinds of nouns']],
    [/pronoun/, ['kinds of pronouns']], [/one.?word/, ['vocabulary']], [/jumbled|word order|ordering/, ['ordering of words']], [/\bverbs?\b/, ['verbs']],
    [/homonym|homophone|confusing/, ['confusing words']], [/spelling/, ['correct spelling']], [/idiom|phrase/, ['idioms']], [/comprehension|passage|unseen/, ['comprehension']],
  ],
  gk: [
    [/monument/, ['historical monuments']], [/dance|music|\bart\b|\barts\b|culture|festival|painting/, ['art and culture']], [/book|author|award|prize/, ['indian literary']],
    [/first in india|superl|superat|at a glance|largest|longest|highest|state|capital/, ['india at a glance']], [/organi[sz]ation|united nations/, ['national and international organisations']],
    [/disaster|calamit|earthquake|flood|climate|weather/, ['climate']], [/energy|fuel/, ['energy']], [/animal/, ['relationship between humans', 'super senses', 'function of plant']],
    [/cook|preserv|food|digest|taste/, ['tasting']], [/earth|gravitation|planet|solar|moon|space/, ['solar system']], [/personalit|famous people|leader/, ['national and international personalities']],
    [/defence|army|navy|air force|military/, ['indian defence']], [/sport|game|olympic/, ['sports']], [/symbol/, ['national symbols']], [/religion/, ['major religions']],
    [/farm|seed|crop|agricult/, ['life of farmers']], [/tribe|tribal|forest/, ['tribal']], [/device|instrument|invention|discover/, ['scientific devices']],
    [/disease|pollution|microb|health/, ['water pollution']], [/plant|human body|\borgans?\b/, ['function of plant']], [/mountain|terrain|desert|island/, ['mountain']],
    [/polity|constitution|history|world/, ['polity']], [/science|technology|matter|light|sound|force/, ['general science']],
  ],
}

// PYQ chapters that a typed syllabus chapter (e.g. "LCM & HCF", "Fractions") refers to, in that subject.
export function matchChapters(data, subjectName, text) {
  const sid = pyqSubjectOf(subjectName)
  const s = data?.subjects.find(x => x.id === sid)
  const t = core(text)
  if (!s || !t) return []
  const raw = String(text).toLowerCase()
  const starts = (ALIASES[sid] || []).filter(([re]) => re.test(raw)).flatMap(([, l]) => l)
  return s.chapters.filter(c => topicMatchesChapter(t, core(c.title)) || topicMatchesChapter(core(c.title), t) || starts.some(p => c.title.toLowerCase().startsWith(p)))
    .map(c => ({ sid, c }))
}

// Seeded shuffle so "New paper" gives a different but repeatable mix.
export function rng(seed) { let x = (seed >>> 0) || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 } }
function shuffle(list, rand) { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }

// Paper maker. opts: { counts: {sid: n}, chapters: {sid: Set(chNo)|null}, from, to, diff: Set|null, meta: {id: {difficulty}},
// noFigures, spread: 'weighted' | 'random', seed }. Questions sharing a passage stay together. Returns sections in AISSEE order.
export function buildPaper(data, opts) {
  const rand = rng(opts.seed || 1)
  const all = flatten(data)
  const sections = []
  for (const p of PYQ_PATTERN) {
    const want = Number(opts.counts?.[p.sid]) || 0
    if (!want) continue
    const chs = opts.chapters?.[p.sid]
    const pool = all.filter(r => r.sid === p.sid && (!chs || chs.has(r.chNo)) && r.year >= (opts.from || 2018) && r.year <= (opts.to || 2026)
      && (!opts.diff || opts.diff.has(opts.meta?.[r.id]?.difficulty || '')) && !(opts.noFigures && r.q.img?.length && !r.q.t))
    let picked
    if (opts.spread === 'weighted') {
      // share the questions across chapters in proportion to how often each chapter is asked
      const by = new Map(); for (const r of pool) { if (!by.has(r.chNo)) by.set(r.chNo, []); by.get(r.chNo).push(r) }
      const groups = [...by.values()].map(l => shuffle(l, rand)), tot = pool.length || 1
      picked = []
      const quota = groups.map(g => Math.floor((g.length / tot) * want))
      groups.forEach((g, i) => picked.push(...g.slice(0, quota[i])))
      const rest = shuffle(groups.flatMap((g, i) => g.slice(quota[i])), rand)
      picked.push(...rest.slice(0, Math.max(0, want - picked.length)))
    } else picked = shuffle(pool, rand).slice(0, want)
    // keep passage questions together, and order by chapter then year so related questions sit side by side
    picked.sort((a, b) => a.chNo - b.chNo || a.year - b.year || a.no - b.no)
    sections.push({ ...p, title: data.subjects.find(s => s.id === p.sid)?.title || p.sid, rows: picked, short: picked.length < want ? want - picked.length : 0 })
  }
  let n = 0
  for (const s of sections) for (const r of s.rows) r.serial = ++n
  return sections
}

// The original paper of one year: all 125 questions in the printed order, grouped into the subject blocks they belong to.
export function yearPaper(data, year) {
  const rows = flatten(data).filter(r => r.year === year).sort((a, b) => a.no - b.no)
  const blocks = []
  for (const r of rows) { const last = blocks[blocks.length - 1]; if (last && last.sid === r.sid) last.rows.push(r); else blocks.push({ sid: r.sid, title: r.subject, rows: [r] }) }
  return blocks
}

// Weak-area report. results: saved mock rows { series, test_no, gcc_no, student_name, batch, marks:{label:n}, max_marks:{label:n} };
// syl: { 'testNo|Subject label': 'chapter; chapter' } (Pre Mock syllabus plan). Below `cut` % in a subject of a Pre Mock test,
// that test's chapters for the subject are weak; a Mega Mock (full syllabus) points to the subject's must-teach chapters instead.
export function weakAreas(data, results, syl, cut = 50) {
  const ranked = Object.fromEntries((data?.subjects || []).map(s => [s.id, rankChapters(s)]))
  const sylBy = {}   // `${testNo}|${sid}` -> [chapter text]
  for (const [k, v] of Object.entries(syl || {})) {
    const [no, label] = k.split('|'); const sid = pyqSubjectOf(label)
    if (sid && v) (sylBy[`${no}|${sid}`] ||= []).push(...String(v).split(';').map(x => x.trim()).filter(Boolean).map(text => ({ label, text })))
  }
  const students = new Map()
  for (const r of results || []) {
    const key = String(r.gcc_no || r.student_name || '').trim().toLowerCase(); if (!key) continue
    const st = students.get(key) || { key, name: r.student_name || '', gcc: r.gcc_no || '', batch: r.batch || '', subj: {}, chapters: new Map(), tests: 0 }
    st.tests++
    const mega = /mega/i.test(r.series || '')
    for (const [label, got] of Object.entries(r.marks || {})) {
      const max = Number(r.max_marks?.[label]) || 0, sid = pyqSubjectOf(label); if (!max || !sid) continue
      const e = st.subj[sid] || (st.subj[sid] = { got: 0, max: 0 }); e.got += Number(got) || 0; e.max += max
      const pct = ((Number(got) || 0) / max) * 100
      if (pct >= cut) continue
      const src = `${mega ? 'Mega' : 'Pre'} ${r.test_no}`
      let hits = []
      if (!mega) for (const x of sylBy[`${r.test_no}|${sid}`] || []) hits.push(...matchChapters(data, x.label, x.text))
      if (!hits.length) hits = (ranked[sid] || []).filter(x => x.tier === 'must').slice(0, 3).map(x => ({ sid, c: x.c, general: true }))
      for (const h of hits) {
        const k = `${h.sid}|${h.c.no}`
        const e2 = st.chapters.get(k) || { sid: h.sid, no: h.c.no, title: h.c.title, count: 0, from: new Set(), low: 100, general: !!h.general }
        e2.count++; e2.from.add(src); e2.low = Math.min(e2.low, Math.round(pct)); if (!h.general) e2.general = false
        st.chapters.set(k, e2)
      }
    }
    students.set(key, st)
  }
  const list = [...students.values()].map(st => ({
    ...st,
    subj: Object.fromEntries(Object.entries(st.subj).map(([k, e]) => [k, Math.round((e.got / e.max) * 1000) / 10])),
    chapters: [...st.chapters.values()].map(c => ({ ...c, from: [...c.from] })).sort((a, b) => Number(a.general) - Number(b.general) || b.count - a.count || a.low - b.low),
  })).filter(st => st.chapters.length).sort((a, b) => b.chapters.length - a.chapters.length || a.name.localeCompare(b.name))
  const classWide = new Map()
  for (const st of list) for (const c of st.chapters) { const k = `${c.sid}|${c.no}`; const e = classWide.get(k) || { sid: c.sid, no: c.no, title: c.title, students: 0, general: c.general }; e.students++; if (!c.general) e.general = false; classWide.set(k, e) }
  return { students: list, classWide: [...classWide.values()].sort((a, b) => b.students - a.students || a.title.localeCompare(b.title)) }
}

// Keep only the first `lim` questions of a chapter → year → items list (passages travel with their questions), so a phone
// never has to draw thousands of questions at once. Returns the trimmed list and how many questions are left out.
export function limitBrowse(list, lim) {
  let left = lim, hidden = 0
  const out = []
  for (const [c, ys] of list) {
    const ys2 = []
    for (const y of ys) {
      const items = []
      for (const it of y.items) {
        if (!it.q) { if (left > 0) items.push(it); continue }
        if (left > 0) { items.push(it); left-- } else hidden++
      }
      while (items.length && !items[items.length - 1].q) items.pop()   // no passage left hanging without its questions
      if (items.length) ys2.push({ ...y, items })
    }
    if (ys2.length) out.push([c, ys2])
  }
  return { list: out, hidden }
}
