// Maths in question text: fractions, powers, roots and picture options, rendered to safe HTML for the paper, preview and Word.
//   \frac{3}{4}   → stacked fraction        x^2, x^{10}, 10^{-3} → superscript       H_2O, a_{n} → subscript
//   \sqrt{16}     → √ with a bar            [[img:data:image/jpeg;base64,…]] → a picture (used for picture options)
//   \times \div \pm \le \ge \ne \pi \deg \angle \therefore \rightarrow \approx \infty \triangle \perp \parallel → symbols
// The input is escaped first, so question text can never inject HTML.

const SYMBOLS = {
  times: '×', div: '÷', pm: '±', mp: '∓', le: '≤', ge: '≥', leq: '≤', geq: '≥', ne: '≠', neq: '≠', ll: '≪', gg: '≫', pi: 'π', deg: '°', degree: '°', circ: '°', prime: '′',
  angle: '∠', therefore: '∴', because: '∵', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftrightarrow: '⇔', uparrow: '↑', downarrow: '↓',
  approx: '≈', cong: '≅', sim: '∼', propto: '∝', infty: '∞', triangle: '△', perp: '⊥', parallel: '∥', cdot: '·', dots: '…', ldots: '…', rupee: '₹',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩', emptyset: '∅', forall: '∀', exists: '∃', sum: '∑', prod: '∏', int: '∫', lim: 'lim', log: 'log', ln: 'ln', sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'cosec',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', sigma: 'σ', phi: 'φ', omega: 'ω', rho: 'ρ', tau: 'τ',
  Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', Theta: 'Θ', Phi: 'Φ', Pi: 'Π', Lambda: 'Λ',
}
const BB = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ' }
const IMG_RE = /\[\[img:(data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+)\]\]/g
let stackedMode = true
export const setMathStacked = v => { stackedMode = !!v }   // Word cannot stack fractions with CSS, so exports switch this off

const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export const hasPicture = text => { IMG_RE.lastIndex = 0; const r = IMG_RE.test(String(text || '')); IMG_RE.lastIndex = 0; return r }
export const pictureOf = text => { IMG_RE.lastIndex = 0; const m = IMG_RE.exec(String(text || '')); IMG_RE.lastIndex = 0; return m ? m[1] : '' }
export const withPicture = (text, dataUrl) => (dataUrl ? `[[img:${dataUrl}]]` : '') + String(text || '').replace(IMG_RE, '').trim()
export const withoutPicture = text => String(text || '').replace(IMG_RE, '').trim()
// For a box someone is typing into: the same, but spaces are kept (a trimmed box swallows the space after every word).
export const withPictureRaw = (text, dataUrl) => (dataUrl ? `[[img:${dataUrl}]]` : '') + String(text || '').replace(IMG_RE, '')
export const withoutPictureRaw = text => String(text || '').replace(IMG_RE, '')

// Approximate printed length (used to choose 4-up / 2-up / stacked options): markup and pictures count as short.
export function mathPlain(text) { return ts(String(text || '').replace(IMG_RE, 'IMG'), 'plain') }

// ── the typesetter: a small recursive scanner, so fractions, roots, powers and the like can hold each other (x^{\frac{1}{2}}, \frac{\sqrt{a}}{b}) ──
//   \frac{a}{b}  \sqrt{a}  \sqrt[n]{a}  \overline{AB}  \vec{AB}  \hat{A}  \underline{a}  \text{words}  \mathbb{R}  ^{…}  _{…}  and the symbols above.
// `s` is already HTML-escaped (mode 'html') or raw text (mode 'plain'); every tag below is fixed, so nothing typed can become markup.
const group = (s, i) => {   // s[i] === '{' → { inner, end } for the matching '}' (nested braces counted), or null
  if (s[i] !== '{') return null
  let d = 0
  for (let j = i; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) return { inner: s.slice(i + 1, j), end: j + 1 } }
  return null
}
const MARK = { overline: '\u0305', bar: '\u0305', vec: '\u20D7', hat: '\u0302', underline: '\u0332' }
function ts(s, mode = 'html', depth = 0) {
  const plain = mode === 'plain', word = mode === 'word'   // word: Word cannot stack fractions or draw bars, so it gets inline forms
  if (depth > 12) return s
  let out = ''
  for (let i = 0; i < s.length;) {
    const ch = s[i]
    if (ch === '\\') {
      if (/[{}%#_$]/.test(s[i + 1] || '')) { out += s[i + 1]; i += 2; continue }   // \\{ \\} \\% … : the character itself
      const m = /^\\([A-Za-z]+)/.exec(s.slice(i, i + 24))
      if (!m) { out += ch; i++; continue }
      const cmd = m[1], j = i + m[0].length
      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const a = group(s, j), b = a && group(s, a.end)
        if (b) { const A = ts(a.inner, mode, depth + 1), B = ts(b.inner, mode, depth + 1); out += plain ? `${A}/${B}` : stackedMode && !word ? `<span class="fr"><span>${A}</span><span>${B}</span></span>` : `<sup>${A}</sup>⁄<sub>${B}</sub>`; i = b.end; continue }
      } else if (cmd === 'sqrt') {
        let k = j, idx = ''
        if (s[k] === '[') { const e = s.indexOf(']', k); if (e > 0 && e - k < 12) { idx = s.slice(k + 1, e); k = e + 1 } }
        const a = group(s, k)
        if (a) {
          const A = ts(a.inner, mode, depth + 1), I = idx ? ts(idx, mode, depth + 1) : ''
          out += plain ? `${I ? '' : ''}√${A}` : stackedMode && !word ? `${I ? `<sup class="ix">${I}</sup>` : ''}√<span class="rt">${A}</span>` : `${I ? `<sup>${I}</sup>` : ''}√(${A})`
          i = a.end; continue
        }
      } else if (cmd === 'textbf' || cmd === 'bf' || cmd === 'textit' || cmd === 'emph') {   // bold / italic words, made by the editor's B and I
        const a = group(s, j)
        if (a) { const A = ts(a.inner, mode, depth + 1), t = cmd === 'textit' || cmd === 'emph' ? 'i' : 'b'; out += plain ? A : `<${t}>${A}</${t}>`; i = a.end; continue }
      } else if (MARK[cmd] || cmd === 'text' || cmd === 'mathrm' || cmd === 'textrm' || cmd === 'mathbb') {
        const a = group(s, j)
        if (a) {
          if (cmd === 'text' || cmd === 'mathrm' || cmd === 'textrm') out += a.inner
          else if (cmd === 'mathbb') out += BB[a.inner] || a.inner
          else {
            const A = ts(a.inner, mode, depth + 1)
            if (plain) out += A
            else if (cmd === 'underline' && (word || !stackedMode)) out += `<u>${A}</u>`
            else if (word || !stackedMode) out += A.replace(/<[^>]*>/g, '').replace(/(.)$/u, `$1${MARK[cmd]}`)
            else out += cmd === 'underline' ? `<span class="ul">${A}</span>` : `<span class="${cmd === 'vec' ? 'vc' : cmd === 'hat' ? 'ht' : 'ov'}">${A}</span>`
          }
          i = a.end; continue
        }
      }
      out += SYMBOLS[cmd] ?? '\\' + cmd; i = j; continue
    }
    if (ch === '^' || ch === '_') {
      const g = group(s, i + 1), tag = ch === '^' ? 'sup' : 'sub'
      if (g) { const A = ts(g.inner, mode, depth + 1); out += plain ? A : `<${tag}>${A}</${tag}>`; i = g.end; continue }
      const prev = s[i - 1] || '', rest = s.slice(i + 1, i + 5)
      const hit = ch === '^'
        ? (/[A-Za-z0-9)\]]/.test(prev) ? /^(-?[0-9a-z]{1,3})(?![0-9a-z])/i.exec(rest) : null)
        : (/[A-Za-z0-9)]/.test(prev) ? /^([0-9](?!_)|[a-z](?![_0-9A-Za-z]))/.exec(rest) : null)
      if (hit) { out += plain ? hit[1] : `<${tag}>${hit[1]}</${tag}>`; i += 1 + hit[1].length; continue }
    }
    out += ch; i++
  }
  return out
}
const typeset = raw => ts(escHtml(raw), 'html')
// the same, in the forms Word can show (no stacked fractions or drawn bars) — used by the exporters
export const mathToWord = text => { const src = String(text ?? ''); return src.replace(IMG_RE, ' ').split('\n').map(l => ts(escHtml(l), 'word')).join('\n') }

export function mathToHtml(text) {
  const src = String(text ?? '')
  let out = '', last = 0
  IMG_RE.lastIndex = 0
  const ts2 = t => typeset(t).replace(/\n/g, '<br>')   // a question may hold numbered statements, one per line
  for (let m; (m = IMG_RE.exec(src));) {
    out += ts2(src.slice(last, m.index)) + `<img class="oi" src="${m[1]}" alt="">`
    last = m.index + m[0].length
  }
  IMG_RE.lastIndex = 0
  return out + ts2(src.slice(last))
}

export const MATH_CSS = `.fr{display:inline-block;text-indent:0;vertical-align:middle;text-align:center;line-height:1.15;margin:0 1px}.fr>span{display:block;padding:0 2px}.fr>span:first-child{border-bottom:1px solid currentColor}
.rt{border-top:1px solid currentColor;padding:0 1px;margin-left:1px}.ix{font-size:60%;margin-right:-1px}.ov{border-top:1px solid currentColor}.ul{border-bottom:1px solid currentColor}.vc,.ht{display:inline-block;position:relative}.vc::before{content:'→';position:absolute;top:-.8em;left:0;right:0;text-align:center;font-size:.7em;line-height:1}.ht::before{content:'^';position:absolute;top:-.55em;left:0;right:0;text-align:center;font-size:.8em;line-height:1}sup,sub{line-height:0;font-size:72%}img.oi{max-height:24mm;max-width:100%;vertical-align:middle;display:inline-block}`
