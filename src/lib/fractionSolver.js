// ✨ Smart solution for fraction & decimal questions (Class VI level).
// Reads a question and its four options (in the portal's maths markup: \frac{a}{b}, 2\frac{1}{3}, ½, 0.25, 3/4 …),
// works the answer out with exact fractions and writes a step-by-step explanation in the same markup.
// solveFractionQuestion(question, [a, b, c, d]) → { answer: 'A'–'D' | null, explanation, kind } | null (not a question it can solve)

// ── exact fractions ──
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1 }
const lcm2 = (a, b) => Math.abs(a * b) / gcd(a, b)
export const R = (n, d = 1) => { if (d === 0) throw new Error('÷0'); if (d < 0) { n = -n; d = -d } const g = gcd(n, d); return { n: n / g, d: d / g } }
const add = (a, b) => R(a.n * b.d + b.n * a.d, a.d * b.d)
const sub = (a, b) => R(a.n * b.d - b.n * a.d, a.d * b.d)
const mul = (a, b) => R(a.n * b.n, a.d * b.d)
const div = (a, b) => R(a.n * b.d, a.d * b.n)
const eq = (a, b) => a.n === b.n && a.d === b.d
const cmp = (a, b) => a.n * b.d - b.n * a.d
const val = a => a.n / a.d
const TOO_BIG = 1e12

// ── writing numbers in the markup ──
const fr = (n, d) => `\\frac{${n}}{${d}}`
export function show(r, how = 'auto') {                    // how: auto (proper/improper), mixed, dec
  const neg = r.n < 0, n = Math.abs(r.n), s = neg ? '-' : ''
  if (r.d === 1) return s + n
  if (how === 'dec' && isTerminating(r)) return s + decStr({ n, d: r.d })
  if (how === 'mixed' && n > r.d) return `${s}${Math.floor(n / r.d)}${fr(n % r.d, r.d)}`
  return s + fr(n, r.d)
}
const isTerminating = r => { let d = r.d; while (d % 2 === 0) d /= 2; while (d % 5 === 0) d /= 5; return d === 1 }
function decStr(r) {                                         // exact for terminating decimals, else 4 places
  if (!isTerminating(r)) return String(Math.round(val(r) * 10000) / 10000)
  let p = 0; while ((10 ** p) % r.d !== 0) p++
  const str = String(Math.abs(r.n) * (10 ** p / r.d)).padStart(p + 1, '0')
  return (r.n < 0 ? '-' : '') + (p ? `${str.slice(0, -p)}.${str.slice(-p)}` : str)
}
const both = r => r.d === 1 ? show(r) : Math.abs(r.n) > r.d ? `${show(r)} = ${show(r, 'mixed')}` : show(r)

// ── reading text ──
const WORDNUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1 }
const WORDDEN = { half: 2, halves: 2, third: 3, thirds: 3, fourth: 4, fourths: 4, quarter: 4, quarters: 4, fifth: 5, fifths: 5, sixth: 6, sixths: 6, seventh: 7, sevenths: 7, eighth: 8, eighths: 8, ninth: 9, ninths: 9, tenth: 10, tenths: 10 }
const UNI = { '½': [1, 2], '⅓': [1, 3], '⅔': [2, 3], '¼': [1, 4], '¾': [3, 4], '⅕': [1, 5], '⅖': [2, 5], '⅗': [3, 5], '⅘': [4, 5], '⅙': [1, 6], '⅚': [5, 6], '⅛': [1, 8], '⅜': [3, 8], '⅝': [5, 8], '⅞': [7, 8], '⅐': [1, 7], '⅑': [1, 9], '⅒': [1, 10] }
export function normalize(t) {
  let s = String(t || '').replace(/\[\[img:[^\]]*\]\]/g, ' ')
  s = s.replace(/\\[dt]frac/g, '\\frac').replace(/\$/g, ' ').replace(/\\left|\\right/g, '').replace(/\\[,;: !]/g, ' ').replace(/\\times|\\cdot/g, '×').replace(/\\div/g, '÷')
  s = s.replace(/\\(?:mathbf|textbf|mathrm|text|boldsymbol)\{([^{}]*)\}/g, '$1').replace(/\\lbrack/g, '[').replace(/\\rbrack/g, ']')
  s = s.replace(/\\frac\s*(\d)\s*(\d)/g, '\\frac{$1}{$2}')                       // \frac12
  s = s.replace(/\\frac\{(\d*\.\d+|\d+)\}\{(\d*\.\d+|\d+)\}/g, (m, a, b) => (a.includes('.') || b.includes('.') ? `(${a} ÷ ${b})` : m))   // \frac{9.6}{5}
  s = s.replace(/²/g, '^{2}').replace(/³/g, '^{3}')
  s = s.replace(/(\d)\s*([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⅐⅑⅒])/g, (m, w, u) => `${w}\\frac{${UNI[u][0]}}{${UNI[u][1]}}`)
  s = s.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞⅐⅑⅒]/g, u => fr(UNI[u][0], UNI[u][1]))
  s = s.replace(/[−–]/g, '-').replace(/\*/g, '×').replace(/\s+/g, ' ')
  // word fractions: "one-third", "two thirds", "half", "a quarter"
  s = s.replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|a)[\s-]+(half|halves|thirds?|fourths?|quarters?|fifths?|sixths?|sevenths?|eighths?|ninths?|tenths?)\b/gi, (m, a, b) => fr(WORDNUM[a.toLowerCase()], WORDDEN[b.toLowerCase()]))
  s = s.replace(/\bhalf\b/gi, fr(1, 2))
  return s
}

// tokens: {t:'num', r, kind:'int'|'frac'|'mixed'|'dec', raw:{n,d,w}} | {t:'op', v} | {t:'(' } | {t:')'} | {t:'x'} | {t:'=' } | {t:'cmp', v} | {t:'w', v} (any other word) | {t:',' }
export function tokenize(text) {
  const s = normalize(text), out = []; let i = 0
  const m = re => { re.lastIndex = i; const r = re.exec(s); return r && r.index === i ? r : null }
  while (i < s.length) {
    const c = s[i]; let r
    if (c === ' ') { i++; continue }
    if ((r = m(/(\d+)\s*\\frac\{(\d+)\}\{(\d+)\}/y))) { const w = +r[1], n = +r[2], d = +r[3]; if (d) out.push({ t: 'num', r: R(w * d + n, d), kind: 'mixed', raw: { w, n, d } }); i += r[0].length; continue }
    if ((r = m(/\\frac\{(\d+)\}\{(\d+)\}/y))) { const n = +r[1], d = +r[2]; if (d) out.push({ t: 'num', r: R(n, d), kind: 'frac', raw: { n, d } }); i += r[0].length; continue }
    if ((r = m(/(\d+) (\d+)\/(\d+)(?![\d.])/y))) { const w = +r[1], n = +r[2], d = +r[3]; if (d && n < d) { out.push({ t: 'num', r: R(w * d + n, d), kind: 'mixed', raw: { w, n, d } }); i += r[0].length; continue } }
    if ((r = m(/(\d+)\/(\d+)(?![\d.])/y))) { const n = +r[1], d = +r[2]; if (d) out.push({ t: 'num', r: R(n, d), kind: 'frac', raw: { n, d } }); i += r[0].length; continue }
    if ((r = m(/\d*\.\d+|\d+(?:,\d{3})*(?!\d)/y))) {
      const v = r[0].replace(/,/g, ''); if (v.includes('.')) { const p = v.split('.')[1].length; out.push({ t: 'num', r: R(Math.round(parseFloat(v) * 10 ** p), 10 ** p), kind: 'dec', raw: { s: v, p } }) } else out.push({ t: 'num', r: R(+v), kind: 'int' })
      i += r[0].length; continue
    }
    if ((r = m(/\^\{?(\d)\}?/y))) { out.push({ t: 'pow', v: +r[1] }); i += r[0].length; continue }
    if ('+-×÷/'.includes(c)) { out.push({ t: 'op', v: c === '/' ? '÷' : c }); i++; continue }
    if ('([{'.includes(c)) { out.push({ t: '(' }); i++; continue }
    if (')]}'.includes(c)) { out.push({ t: ')' }); i++; continue }
    if ((r = m(/>=|<=|≥|≤|>|<|≠/y))) { out.push({ t: 'cmp', v: { '>=': '≥', '<=': '≤' }[r[0]] || r[0] }); i += r[0].length; continue }
    if (c === '=') { out.push({ t: '=' }); i++; continue }
    if (c === ',' || c === ';') { out.push({ t: ',' }); i++; continue }
    if ((r = m(/[A-Za-z]+/y))) { const w = r[0].toLowerCase(); const prev = out[out.length - 1], nextNum = /^\s*[\d(.\\]/.test(s.slice(i + r[0].length)); out.push(w === 'x' && (prev?.t === 'num' || prev?.t === ')') && nextNum ? { t: 'op', v: '×' } : w === 'x' ? { t: 'x' } : w === 'of' ? { t: 'op', v: '×', of: true } : { t: 'w', v: w }); i += r[0].length; continue }
    out.push({ t: 'w', v: c }); i++
  }
  return out
}

// ── parsing (BODMAS) into a tree ──
function parse(toks) {
  let p = 0
  const peek = () => toks[p]
  const primary = () => {
    const k = peek(); if (!k) throw new Error('end')
    if (k.t === 'num') { p++; return { num: k } }
    if (k.t === 'x') { p++; return { x: true } }
    if (k.t === '(') { p++; const e = expr(); if (peek()?.t !== ')') throw new Error(')'); p++; return { paren: e } }
    if (k.t === 'op' && k.v === '-') { p++; return { neg: primary() } }
    throw new Error('bad')
  }
  const powered = () => { let b = primary(); while (peek()?.t === 'pow') b = { pow: toks[p++].v, b }; return b }
  // "of" is worked out before ÷ and × (the O of BODMAS)
  const ofed = () => { let b = powered(); while (peek()?.t === 'op' && peek().of) { p++; b = { op: '×', of: true, l: b, r: powered() } } return b }
  const term = () => {
    let l = ofed()
    while (peek()?.t === 'op' && (peek().v === '×' || peek().v === '÷')) { const op = toks[p++].v; l = { op, l, r: ofed() } }
    // "2(…)" or "(…)(…)" multiplication without a sign
    while (peek()?.t === '(' ) { l = { op: '×', l, r: ofed() } }
    return l
  }
  const expr = () => {
    let l = term()
    while (peek()?.t === 'op' && (peek().v === '+' || peek().v === '-')) { const op = toks[p++].v; l = { op, l, r: term() } }
    return l
  }
  const e = expr(); if (p !== toks.length) throw new Error('rest')
  return e
}
const hasX = e => !!e && (e.x || hasX(e.l) || hasX(e.r) || hasX(e.paren) || hasX(e.neg) || hasX(e.b))
function evalE(e) {
  if (e.num) return e.num.r
  if (e.paren) return evalE(e.paren)
  if (e.neg) { const v = evalE(e.neg); return R(-v.n, v.d) }
  if (e.pow) { const v = evalE(e.b); return R(v.n ** e.pow, v.d ** e.pow) }
  const a = evalE(e.l), b = evalE(e.r)
  const v = e.op === '+' ? add(a, b) : e.op === '-' ? sub(a, b) : e.op === '×' ? mul(a, b) : div(a, b)
  if (Math.abs(v.n) > TOO_BIG || v.d > TOO_BIG) throw new Error('big')
  return v
}
// linear form a + b·x (for "find x"); x must not be divided by
function lin(e) {
  if (e.num) return [e.num.r, R(0)]
  if (e.x) return [R(0), R(1)]
  if (e.pow) { const [a, b] = lin(e.b); if (b.n) throw new Error('x^'); return [R(a.n ** e.pow, a.d ** e.pow), R(0)] }
  if (e.paren) return lin(e.paren)
  if (e.neg) { const [a, b] = lin(e.neg); return [R(-a.n, a.d), R(-b.n, b.d)] }
  const [a1, b1] = lin(e.l), [a2, b2] = lin(e.r)
  if (e.op === '+') return [add(a1, a2), add(b1, b2)]
  if (e.op === '-') return [sub(a1, a2), sub(b1, b2)]
  if (e.op === '×') { if (b1.n && b2.n) throw new Error('x²'); return [mul(a1, a2), add(mul(a1, b2), mul(b1, a2))] }
  if (b2.n) throw new Error('x below'); return [div(a1, a2), div(b1, a2)]
}
const src = e => e.pow ? `${src(e.b)}^{${e.pow}}` : e.num ? showTok(e.num) : e.x ? 'x' : e.paren ? `(${src(e.paren)})` : e.neg ? `-${src(e.neg)}` : `${src(e.l)} ${e.op} ${src(e.r)}`
const showTok = k => k.kind === 'mixed' ? `${k.raw.w}${fr(k.raw.n, k.raw.d)}` : k.kind === 'frac' ? fr(k.raw.n, k.raw.d) : k.kind === 'dec' ? k.raw.s : String(k.r.n)
const numsOf = (e, out = []) => { if (!e) return out; if (e.num) out.push(e.num); numsOf(e.l, out); numsOf(e.r, out); numsOf(e.paren, out); numsOf(e.neg, out); numsOf(e.b, out); return out }

// ── step-by-step working of an expression ──
function chainTerms(e, sign = 1, out = []) {           // flatten a + b - c … (same level only)
  if (e.op === '+' || e.op === '-') { chainTerms(e.l, sign, out); chainTerms(e.r, e.op === '-' ? -sign : sign, out); return out }
  out.push({ e, sign }); return out
}
function working(e, lines, decMode) {
  if (e.num) return e.num.r
  if (e.paren) return working(e.paren, lines, decMode)
  if (e.neg) { const v = working(e.neg, lines, decMode); return R(-v.n, v.d) }
  if (e.pow) { const b = working(e.b, lines, decMode), v = R(b.n ** e.pow, b.d ** e.pow); lines.push(`${show(b, 'dec')}^{${e.pow}} = ${show(v, b.d === 1 || !isTerminating(b) ? 'auto' : 'dec')}`); return v }
  if (e.op === '+' || e.op === '-') {
    const terms = chainTerms(e), vals = terms.map(t => working(t.e, lines, decMode))
    const res = terms.reduce((acc, t, i) => (t.sign > 0 ? add : sub)(acc, vals[i]), R(0))
    const signed = (v, i) => `${i === 0 ? (terms[i].sign < 0 ? '-' : '') : terms[i].sign < 0 ? ' - ' : ' + '}${show(v)}`
    const head = vals.map(signed).join('')
    if (decMode && vals.every(isTerminating)) {
      lines.push(`Write each part as a decimal: ${vals.map((v, i) => `${i ? (terms[i].sign < 0 ? ' - ' : ' + ') : terms[i].sign < 0 ? '-' : ''}${decStr(R(Math.abs(v.n), v.d))}`).join('')} = ${decStr(res)}`)
      return res
    }
    const dens = [...new Set(vals.map(v => v.d))]
    if (dens.length === 1 && dens[0] === 1) { lines.push(`${head} = ${show(res)}`); return res }
    const numer = k => vals.map((v, i) => `${i ? (terms[i].sign < 0 ? ' - ' : ' + ') : terms[i].sign < 0 ? '-' : ''}${Math.abs(v.n) * k(v)}`).join('')
    if (dens.length === 1) { lines.push(`${head} = ${fr(numer(() => 1), dens[0])} = ${both(res)}`); return res }
    const L = vals.reduce((a, v) => lcm2(a, v.d), 1)
    lines.push(`LCM of the denominators ${dens.filter(d => d > 1).join(', ')} = ${L}`)
    const top = numer(v => L / v.d)
    const topVal = vals.reduce((a, v, i) => a + terms[i].sign * v.n * (L / v.d), 0)
    lines.push(`${head} = ${fr(top.trim(), L)} = ${fr(topVal, L)}${eq(res, R(topVal, L)) && res.d === L ? '' : ` = ${show(res)}`}${Math.abs(res.n) > res.d && res.d > 1 ? ` = ${show(res, 'mixed')}` : ''}`)
    return res
  }
  const a = working(e.l, lines, decMode), b = working(e.r, lines, decMode)
  if (e.op === '×') {
    const v = mul(a, b), ofW = e.of ? `${show(a)} of ${show(b)} = ` : ''
    lines.push(a.d === 1 && b.d === 1 ? `${ofW}${show(a)} × ${show(b)} = ${show(v)}` : `${ofW}${show(a)} × ${show(b)} = ${fr(`${a.n} × ${b.n}`, a.d === 1 ? b.d : b.d === 1 ? a.d : `${a.d} × ${b.d}`)} = ${both(v)}`)
    return v
  }
  if (!b.n) throw new Error('÷0')
  const v = div(a, b), rb = R(b.d, b.n)
  lines.push(`${show(a)} ÷ ${show(b)} = ${show(a)} × ${show(rb)} = ${both(v)}`)
  return v
}

// ── options ──
const STRIP = /\b(m|cm|km|mm|kg|g|l|ml|litres?|liters?|metres?|meters?|pages?|rs|rupees?|hours?|hrs?|minutes?|mins?|days?|balls?|students?|km\/h)\b\.?/gi
const lead = t => String(t).replace(/^\s*[.:]\s+/, '')
function optValue(text) {                    // a single number / expression → {r, toks} or null
  const t = lead(normalize(text)).replace(/₹/g, ' ').replace(STRIP, ' ')
  const toks = tokenize(t).filter(k => k.t !== 'w' || !/^[.:]$/.test(k.v))
  if (!toks.length || toks.some(k => k.t === 'w' || k.t === ',' || k.t === 'x' || k.t === 'cmp' || k.t === '=')) return null
  try { return { r: evalE(parse(toks)), toks } } catch { return null }
}
function optList(text) {                     // "a, b, c" → [r…] or null
  const parts = normalize(text).split(/,|;/).map(x => x.trim()).filter(Boolean)
  if (parts.length < 2) return null
  const vs = parts.map(p => optValue(p)); return vs.every(Boolean) ? vs.map(v => v.r) : null
}
const L4 = ['A', 'B', 'C', 'D']
const near = (r, text) => {                  // an option written as a rounded decimal (1/3 ≈ 0.33)
  const m = /^-?\d*\.(\d+)$/.exec(String(text).trim()); if (!m) return false
  return Math.abs(parseFloat(text) - val(r)) < 0.5 * 10 ** -m[1].length + 1e-12
}
function pick(result, opts) {
  const vs = opts.map(optValue)
  let i = vs.findIndex(v => v && eq(v.r, result)); if (i >= 0) return i
  let best = -1, bp = -1
  opts.forEach((o, k) => { const t = lead(normalize(o)).replace(STRIP, '').trim(); if (near(result, t)) { const p = t.split('.')[1].length; if (p > bp) { bp = p; best = k } } })
  return best
}
const finish = (lines, i, opts, kind) => {
  if (i >= 0) lines.push(`∴ The answer is (${L4[i]}) ${lead(String(opts[i]).replace(/\$/g, '').replace(/\\(?:mathbf|textbf)\{([^{}]*)\}/g, '$1').replace(/\s+/g, ' ')).trim()}`)
  else lines.push('None of the options matches this answer — please check the options.')
  return { answer: i >= 0 ? L4[i] : null, explanation: lines.join('\n'), kind }
}

// ── the expression inside a question ──
function longestExpr(toks) {
  // the longest run of maths tokens (numbers, + − × ÷, brackets, x, =) that parses; "= ?" / "= ....." end it
  let best = null
  for (let a = 0; a < toks.length; a++) {
    if (!['num', '(', 'x'].includes(toks[a].t) && !(toks[a].t === 'op' && toks[a].v === '-')) continue
    let b = a; while (b < toks.length && ['num', 'op', '(', ')', 'x', '='].includes(toks[b].t)) b++
    for (let e = b; e > a; e--) {
      let run = toks.slice(a, e); while (run.length && run[run.length - 1].t === '=') run = run.slice(0, -1)
      if (!run.length) continue
      const eqs = run.filter(k => k.t === '=').length; if (eqs > 1) continue
      try {
        let tree
        if (eqs) { const k = run.findIndex(t => t.t === '='); tree = { eq: true, l: parse(run.slice(0, k)), r: parse(run.slice(k + 1)) } } else tree = parse(run)
        const ops = run.filter(k => k.t === 'op').length
        if (!best || run.length > best.run.length) best = { run, tree, ops }
        break
      } catch { /* shorter */ }
    }
  }
  return best
}

// ── the solver ──
// "the difference between A and B", "dividing A by B", "subtract A from B" … → an expression
const NUM = String.raw`(\d+\s*\\frac\{\d+\}\{\d+\}|\\frac\{\d+\}\{\d+\}|\d+ \d+\/\d+|\d+\/\d+|\d*\.\d+|\d+)`
function wordsToMaths(s) {
  const v = t => { const x = optValue(t); return x ? x.r : null }
  return s
    .replace(new RegExp(String.raw`(?:the )?difference (?:between|of) ${NUM} and ${NUM}`, 'i'), (m, a, b) => { const x = v(a), y = v(b); return x && y && cmp(x, y) < 0 ? `${b} - ${a}` : `${a} - ${b}` })
    .replace(new RegExp(String.raw`(?:the )?sum of ${NUM} and ${NUM}`, 'i'), '$1 + $2')
    .replace(new RegExp(String.raw`(?:the )?product of ${NUM} and ${NUM}`, 'i'), '$1 × $2')
    .replace(new RegExp(String.raw`(?:on )?divid(?:e|ing) ${NUM} by ${NUM}`, 'i'), '$1 ÷ $2')
    .replace(new RegExp(String.raw`${NUM} divided by ${NUM}`, 'i'), '$1 ÷ $2')
    .replace(new RegExp(String.raw`${NUM} multiplied by ${NUM}`, 'i'), '$1 × $2')
    .replace(new RegExp(String.raw`(?:subtract|take away) ${NUM} from ${NUM}`, 'i'), '$2 - $1')
    .replace(new RegExp(String.raw`add ${NUM} (?:to|and) ${NUM}`, 'i'), '$1 + $2')
}

export function solveFractionQuestion(question, options) {
  const opts = (options || []).map(o => String(o ?? ''))
  if (opts.filter(o => o.trim()).length < 2) return null
  const qn0 = normalize(question), q = qn0.toLowerCase(), qn = /reciprocal/.test(q) ? qn0 : wordsToMaths(qn0), toks = tokenize(qn)
  const lines = []
  const single = opts.map(optValue), lists = opts.map(optList)

  // 1. statements: "which is incorrect / correct", options like \frac23 > \frac25
  const stmts = opts.map(o => { const t = tokenize(o), k = t.findIndex(x => x.t === 'cmp' || x.t === '='); if (k < 1) return null; try { const a = evalE(parse(t.slice(0, k))), b = evalE(parse(t.slice(k + 1))), op = t[k].t === '=' ? '=' : t[k].v; const c = cmp(a, b); return { a, b, op, ok: op === '>' ? c > 0 : op === '<' ? c < 0 : op === '=' ? c === 0 : op === '≥' ? c >= 0 : op === '≤' ? c <= 0 : c !== 0, c } } catch { return null } })
  if (stmts.filter(Boolean).length >= 3) {
    const wantFalse = /\b(in ?correct|wrong|false|not (true|correct))\b/.test(q)
    lines.push('Check each statement (cross-multiply or use a common denominator):')
    stmts.forEach((s, i) => { if (s) lines.push(`(${L4[i]}) ${show(s.a)} ${s.c > 0 ? '>' : s.c < 0 ? '<' : '='} ${show(s.b)}, so the statement is ${s.ok ? 'true ✓' : 'false ✗'}`) })
    const hits = stmts.map((s, i) => (s && s.ok !== wantFalse ? i : -1)).filter(i => i >= 0)
    return finish(lines, hits.length === 1 ? hits[0] : -1, opts, 'statements')
  }

  // 2. ascending / descending order
  const asc = /ascending|increasing|smallest to (the )?(largest|greatest)|least to greatest/.test(q), desc = /descending|decreasing|(largest|greatest) to (the )?smallest|greatest to least/.test(q)
  if ((asc || desc) && lists.filter(Boolean).length >= 2) {
    const all = []; lists.forEach(l => l && l.forEach(v => { if (!all.some(x => eq(x, v))) all.push(v) }))
    lines.push('Change every number to a decimal to compare them:')
    lines.push(all.map(v => `${show(v)} = ${decStr(v)}`).join(',  '))
    const sorted = all.slice().sort((a, b) => (asc ? cmp(a, b) : cmp(b, a)))
    lines.push(`${asc ? 'Ascending (smallest first)' : 'Descending (largest first)'}: ${sorted.map(v => show(v)).join(', ')}`)
    const ok = lists.map(l => !!l && l.every((v, i) => i === 0 || (asc ? cmp(l[i - 1], v) <= 0 : cmp(l[i - 1], v) >= 0)))
    const hits = ok.map((x, i) => (x ? i : -1)).filter(i => i >= 0)
    return finish(lines, hits.length === 1 ? hits[0] : -1, opts, 'order')
  }

  // 3. like / unlike fractions
  if (/\blike fractions?\b/.test(q)) {
    const unlike = /\bunlike\b/.test(q)
    const dens = opts.map(o => { const t = tokenize(o).filter(k => k.t === 'num'); return t.length >= 2 && t.every(k => k.kind === 'frac') ? t.map(k => k.raw.d) : null })
    lines.push(unlike ? 'Unlike fractions have different denominators.' : 'Like fractions have the same denominator.')
    dens.forEach((d, i) => d && lines.push(`(${L4[i]}) denominators ${d.join(', ')}`))
    const hits = dens.map((d, i) => (d && (new Set(d).size === 1) !== unlike ? i : -1)).filter(i => i >= 0)
    return finish(lines, hits.length === 1 ? hits[0] : -1, opts, 'like')
  }

  // 4. lowest terms / proper / improper — they need the fraction as written, not its value
  const raw = opts.map(o => { const t = tokenize(normalize(o).replace(STRIP, ' ')).filter(k => k.t !== 'w'); return t.length === 1 && t[0].t === 'num' ? t[0] : null })
  if (/lowest terms?|simplest form|simplest terms/.test(q) && raw.filter(k => k && k.kind === 'frac').length >= 3 && !toks.some(k => k.t === 'num' && k.kind === 'dec')) {
    lines.push('A fraction is in its lowest terms when the HCF of the numerator and denominator is 1.')
    raw.forEach((k, i) => { if (k && k.kind === 'frac') lines.push(`(${L4[i]}) HCF(${k.raw.n}, ${k.raw.d}) = ${gcd(k.raw.n, k.raw.d)}`) })
    const hits = raw.map((k, i) => (k && k.kind === 'frac' && gcd(k.raw.n, k.raw.d) === 1 ? i : -1)).filter(i => i >= 0)
    return finish(lines, hits.length === 1 ? hits[0] : -1, opts, 'lowest')
  }
  if (/\b(im)?proper fraction\b/.test(q) && !/mixed/.test(q) && raw.filter(Boolean).length >= 3 && !/numerator is|denominator is/.test(q)) {
    const want = /improper/.test(q)
    lines.push(want ? 'An improper fraction has numerator ≥ denominator.' : 'A proper fraction has numerator < denominator.')
    raw.forEach((k, i) => { if (k) lines.push(k.kind === 'frac' ? `(${L4[i]}) ${showTok(k)}: ${k.raw.n} ${k.raw.n >= k.raw.d ? '≥' : '<'} ${k.raw.d} → ${k.raw.n >= k.raw.d ? 'improper' : 'proper'}` : `(${L4[i]}) ${showTok(k)} is ${k.kind === 'mixed' ? 'a mixed number' : 'not a fraction'}`) })
    const hits = raw.map((k, i) => (k && k.kind === 'frac' && (k.raw.n >= k.raw.d) === want ? i : -1)).filter(i => i >= 0)
    return finish(lines, hits.length === 1 ? hits[0] : -1, opts, 'proper')
  }

  // 5. greatest / smallest of the options
  const big = /\b(greatest|largest|biggest|maximum|highest)\b/.test(q), small = /\b(smallest|least|minimum)\b/.test(q) && !/least common|lowest terms/.test(q)
  if ((big || small) && single.filter(Boolean).length >= 3 && !/ order/.test(q)) {
    const vs = single.map(v => v && v.r), fracs = vs.filter(Boolean)
    const sameN = fracs.every(v => v.n === fracs[0].n), sameD = fracs.every(v => v.d === fracs[0].d)
    if (sameN && !sameD) lines.push('The numerators are the same, so the fraction with the smaller denominator is bigger.')
    else if (sameD) lines.push('The denominators are the same, so compare the numerators.')
    else if (raw.some((k, i) => single[i] && (!k || k.kind === 'dec'))) {
      lines.push('Work out each option as a decimal:')
      opts.forEach((o, i) => { if (vs[i]) { const t = lead(normalize(o)).replace(/\s+/g, ' ').trim(), d = decStr(vs[i]); lines.push(`(${L4[i]}) ${t === d ? d : `${t} = ${d}`}`) } })
    } else {
      const L = fracs.reduce((a, v) => lcm2(a, v.d), 1)
      if (L <= 10000) lines.push(`Make the denominators equal (LCM = ${L}): ${vs.map((v, i) => v ? `(${L4[i]}) ${fr(v.n * (L / v.d), L)}` : '').filter(Boolean).join(',  ')}`)
      else lines.push(`Compare as decimals: ${vs.map((v, i) => v ? `(${L4[i]}) ${decStr(v)}` : '').filter(Boolean).join(',  ')}`)
    }
    let bi = -1; vs.forEach((v, i) => { if (v && (bi < 0 || (big ? cmp(v, vs[bi]) > 0 : cmp(v, vs[bi]) < 0))) bi = i })
    const tie = vs.filter(v => v && eq(v, vs[bi])).length > 1
    return finish(lines, tie ? -1 : bi, opts, big ? 'greatest' : 'smallest')
  }

  // 6. reciprocal(s)
  const recM = /(sum|difference|product) of (?:the )?reciprocals? of/.exec(q)
  if (/reciprocal/.test(q)) {
    const nums = toks.filter(k => k.t === 'num')
    if (recM && nums.length >= 2) {
      const [a, b] = nums, ra = R(a.r.d, a.r.n), rb = R(b.r.d, b.r.n)
      const v = recM[1] === 'sum' ? add(ra, rb) : recM[1] === 'difference' ? sub(ra, rb) : mul(ra, rb)
      lines.push(`Reciprocal of ${showTok(a)} = ${show(ra)}, reciprocal of ${showTok(b)} = ${show(rb)}`)
      const w = []; const sign = recM[1] === 'sum' ? '+' : recM[1] === 'difference' ? '-' : '×'
      working({ op: sign, l: { num: { r: ra, kind: 'frac', raw: ra } }, r: { num: { r: rb, kind: 'frac', raw: rb } } }, w); lines.push(...w)
      const res = R(Math.abs(v.n), v.d)
      return finish(lines, pick(recM[1] === 'difference' ? res : v, opts), opts, 'reciprocal')
    }
    const after = qn.split(/reciprocal(?:s)? of/i)[1]
    const ex = after && longestExpr(tokenize(after))
    if (ex && !ex.tree.eq) {
      const w = []; const v = working(ex.tree, w)
      if (numsOf(ex.tree).some(k => k.kind === 'mixed')) lines.push(`${src(ex.tree)} = ${show(v)}`)
      else if (w.length) lines.push(...w)
      if (!v.n) return null
      const rec = R(v.d, v.n)
      lines.push(`Reciprocal: turn the fraction upside down → ${show(v)} becomes ${both(rec)}${/decimal/.test(q) || opts.every(o => /^\s*[.:]?\s*\d*\.\d+\s*$/.test(o)) ? ` = ${decStr(rec)}` : ''}`)
      return finish(lines, pick(rec, opts), opts, 'reciprocal')
    }
  }

  // 7. decimal → simplest fraction (and "sum of numerator and denominator")
  const decTok = toks.find(k => k.t === 'num' && k.kind === 'dec')
  const distinct = toks.filter(k => k.t === 'num').filter((k, i, a) => a.findIndex(j => eq(j.r, k.r)) === i)
  if (decTok && /fraction/.test(q) && distinct.length === 1) {
    const v = decTok.r, p = decTok.raw.p, n0 = Math.round(parseFloat(decTok.raw.s) * 10 ** p), g = gcd(n0, 10 ** p)
    lines.push(`${decTok.raw.s} = ${fr(n0, 10 ** p)}${g > 1 ? ` = ${fr(`${n0} ÷ ${g}`, `${10 ** p} ÷ ${g}`)} = ${show(v)}` : ''}`)
    if (/sum of (?:the )?(?:its )?numerator and (?:the )?denominator|sum of (?:the )?denominator and (?:the )?numerator/.test(q)) {
      lines.push(`Sum of numerator and denominator = ${v.n} + ${v.d} = ${v.n + v.d}`); return finish(lines, pick(R(v.n + v.d), opts), opts, 'dec→fraction')
    }
    if (/difference (?:between|of) (?:the )?(?:its )?(numerator and (?:the )?denominator|denominator and (?:the )?numerator)/.test(q)) {
      lines.push(`Difference = ${v.d} - ${v.n} = ${Math.abs(v.d - v.n)}`); return finish(lines, pick(R(Math.abs(v.d - v.n)), opts), opts, 'dec→fraction')
    }
    if (/product of (?:the )?(?:its )?numerator and/.test(q)) { lines.push(`Product = ${v.n} × ${v.d} = ${v.n * v.d}`); return finish(lines, pick(R(v.n * v.d), opts), opts, 'dec→fraction') }
    return finish(lines, pick(v, opts), opts, 'dec→fraction')
  }

  // 8. an expression or equation in the question
  const ex = longestExpr(toks)
  if (!ex) return null
  const decOpt = opts.map((o, i) => single[i] && /^\s*-?\d*\.\d+\s*$/.test(lead(normalize(o)).replace(STRIP, ''))).filter((x, i) => single[i])
  const wantDec = /decimal/.test(q) || (decOpt.length >= 2 && decOpt.every(Boolean))
  const wantMixed = /mixed/.test(q) || opts.some(o => tokenize(o).some(k => k.kind === 'mixed'))

  if (ex.tree.eq) {                                             // find x
    if (!hasX(ex.tree.l) && !hasX(ex.tree.r)) return null
    try {
      const [a1, b1] = lin(ex.tree.l), [a2, b2] = lin(ex.tree.r)
      const b = sub(b1, b2), a = sub(a2, a1); if (!b.n) return null
      const x = div(a, b)
      lines.push(`${src(ex.tree.l)} = ${src(ex.tree.r)}`)
      if (eq(b1, R(1)) && !b2.n) lines.push(`x = ${show(a2)}${a1.n ? ` - ${a1.n < 0 ? `(${show(a1)})` : show(a1)}` : ''}`)
      else lines.push(`Collect x on one side: ${eq(b, R(1)) ? '' : show(b)}x = ${show(a)}`)
      if (a1.n && a1.d !== 1 || a2.d !== 1) {
        const L = lcm2(a2.d, a1.d)
        if (eq(b, R(1)) && a1.n && L > 1 && a2.d !== a1.d) lines.push(`LCM = ${L}: x = ${fr(`${a2.n * (L / a2.d)} - ${a1.n < 0 ? `(${a1.n * (L / a1.d)})` : a1.n * (L / a1.d)}`, L)}`)
      }
      lines.push(`x = ${both(x)}`)
      return finish(lines, pick(x, opts), opts, 'find x')
    } catch { return null }
  }
  if (hasX(ex.tree)) return null
  const nums = numsOf(ex.tree)
  if (ex.ops === 0) {
    // one number: change its form (improper ↔ mixed ↔ decimal)
    const k = nums[0], v = k.r
    if (k.kind === 'frac' && wantMixed && v.n > v.d) { lines.push(`${v.n} ÷ ${v.d} = ${Math.floor(v.n / v.d)}, remainder ${v.n % v.d}`); lines.push(`So ${fr(k.raw.n, k.raw.d)} = ${show(v, 'mixed')}`); return finish(lines, pick(v, opts), opts, 'mixed') }
    if (k.kind === 'mixed' && !wantDec) { lines.push(`${showTok(k)} = ${fr(`${k.raw.w} × ${k.raw.d} + ${k.raw.n}`, k.raw.d)} = ${show(v)}`); return finish(lines, pick(v, opts), opts, 'improper') }
    if (k.kind === 'dec' && single.filter(Boolean).length >= 3) {             // expanded form, or a decimal matched to fractions
      const [w, f] = k.raw.s.split('.'), parts = []
      String(+w || '').split('').forEach((dg, j, a) => { if (+dg) parts.push(`${dg} × ${10 ** (a.length - 1 - j)}`) })
      f.split('').forEach((dg, j) => { if (+dg) parts.push(`${dg} × ${fr(1, 10 ** (j + 1))}`) })
      lines.push(/expand/.test(q) ? `By place value: ${k.raw.s} = ${parts.join(' + ')}` : `${k.raw.s} = ${fr(Math.round(parseFloat(k.raw.s) * 10 ** k.raw.p), 10 ** k.raw.p)} = ${show(v)}`)
      return finish(lines, pick(v, opts), opts, /expand/.test(q) ? 'expanded form' : 'decimal')
    }
    if ((k.kind === 'mixed' || k.kind === 'frac') && (wantDec || /decimal/.test(q))) {
      const f = R(k.raw.n, k.raw.d), w = k.kind === 'mixed' ? k.raw.w : 0
      const p10 = [10, 100, 1000, 10000, 100000].find(t => t % k.raw.d === 0)
      if (p10 && p10 !== k.raw.d) lines.push(`${fr(k.raw.n, k.raw.d)} = ${fr(`${k.raw.n} × ${p10 / k.raw.d}`, `${k.raw.d} × ${p10 / k.raw.d}`)} = ${fr(k.raw.n * p10 / k.raw.d, p10)} = ${decStr(f)}`)
      else if (p10) lines.push(`${fr(k.raw.n, k.raw.d)} = ${decStr(f)}  (${k.raw.d} has ${String(k.raw.d).length - 1} zero${k.raw.d > 10 ? 's' : ''}, so ${String(k.raw.d).length - 1} decimal place${k.raw.d > 10 ? 's' : ''})`)
      else lines.push(`${fr(k.raw.n, k.raw.d)} = ${k.raw.n} ÷ ${k.raw.d} = ${decStr(f)}`)
      if (w) lines.push(`${showTok(k)} = ${w} + ${decStr(f)} = ${decStr(v)}`)
      return finish(lines, pick(v, opts), opts, 'decimal')
    }
    return null
  }
  if (nums.length < 2) return null
  // only fraction-ish questions: some fraction / mixed / decimal in it, or a fraction in the options
  if (!nums.some(k => k.kind !== 'int') && !opts.some(o => /\\frac|\/|\./.test(normalize(o))) && !/simplif|value of|evaluate|bodmas|solve|calculate|\?|=/.test(q)) return null
  if (/of/.test(q) && ex.run.some(k => k.of)) lines.push('BODMAS: work out "of" first, then ÷ ×, then + −.')
  const mixedOnes = nums.filter(k => k.kind === 'mixed'), decMode0 = wantDec && nums.every(k => k.kind === 'int' || k.kind === 'dec' || (k.raw && [10, 100, 1000, 10000, 100000].includes(k.raw.d)))
  if (mixedOnes.length && !decMode0) lines.push(`Change mixed numbers to improper fractions: ${mixedOnes.map(k => `${showTok(k)} = ${show(k.r)}`).join(',  ')}`)
  const pow10 = nums.every(k => k.kind === 'int' || k.kind === 'dec' || (k.raw && [10, 100, 1000, 10000, 100000].includes(k.raw.d)))
  const decMode = wantDec && pow10
  let v
  try { v = working(ex.tree, lines, decMode) } catch { return null }
  if (wantDec && !decMode) lines.push(`${show(v)} = ${decStr(v)}`)
  return finish(lines, pick(v, opts), opts, decMode ? 'decimal sum' : 'simplify')
}

// The answer letter the teacher marked vs the worked one: a short note, or '' when they agree.
export const answerNote = (sol, marked) => (!sol?.answer ? '' : marked && marked.toUpperCase() !== sol.answer ? `⚠ You marked (${marked.toUpperCase()}) but the working gives (${sol.answer}).` : '')
