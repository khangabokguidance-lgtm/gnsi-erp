// MissionSainikFlashAd.jsx — a flash advertisement popup, shown once each time the app is opened (once per browser tab session).
// Edit AD below to change the wording or the link. No offer details are made up: put the real offer text in `line`.
import { useEffect, useState } from 'react'

const AD = {
  tag: 'SPONSORED',
  flash: '⚡ FLASH',
  title: 'Hungry?',
  brand: 'Zomato',
  line: 'Study break? Get food delivered to your door.',
  cta: 'Order now →',
  href: 'https://www.zomato.com',
}
const KEY = 'ms-flash-ad-seen'

const CSS = `
.fad-scrim{position:fixed;inset:0;z-index:2000;display:grid;place-items:center;padding:16px;background:rgba(5,12,30,.6);animation:fad-in .25s ease both}
.fad{position:relative;width:min(520px,100%);border-radius:26px;overflow:hidden;color:#fff;background:linear-gradient(135deg,#e23744,#b5121f);box-shadow:0 0 0 4px rgba(255,255,255,.2),0 0 60px 10px rgba(226,55,68,.55),0 30px 60px -20px #000;animation:fad-pop .5s cubic-bezier(.2,1.2,.3,1) both}
.fad::before{content:'';position:absolute;inset:0;background:repeating-conic-gradient(from 0deg at 80% 30%,rgba(255,255,255,.12) 0 6deg,transparent 6deg 16deg);animation:fad-pulse 2.2s ease-in-out infinite}
.fad .in{position:relative;padding:30px 30px 26px}
.fad .tag{display:inline-block;padding:5px 12px;border-radius:99px;background:#fff;color:#b5121f;font:800 11px/1 inherit;letter-spacing:.18em}
.fad .flash{position:absolute;right:-8px;top:18px;background:#ffd23f;color:#5a1200;font-weight:900;font-size:13px;line-height:1;padding:8px 22px;transform:rotate(8deg);letter-spacing:.08em;box-shadow:0 6px 14px rgba(0,0,0,.4);animation:fad-blink 1s steps(2,jump-none) infinite}
.fad h2{margin:16px 0 6px;font:900 42px/1.02 Georgia,'Times New Roman',serif;text-shadow:0 4px 0 rgba(0,0,0,.2)}.fad h2 em{font-style:normal;color:#ffd23f}
.fad p{margin:0 0 18px;max-width:340px;font-size:15px;color:#ffe6e8}
.fad .row{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.fad .cta{all:unset;box-sizing:border-box;cursor:pointer;padding:13px 24px;border-radius:14px;background:#fff;color:#b5121f;font-weight:900;font-size:15px;box-shadow:0 8px 0 rgba(0,0,0,.2);transition:transform .1s}
.fad .cta:active{transform:translateY(3px)}.fad .cta:focus-visible,.fad .later:focus-visible,.fad .x:focus-visible{outline:3px solid #ffd23f;outline-offset:2px}
.fad .later{all:unset;cursor:pointer;font-size:13px;color:#ffd9dc;text-decoration:underline}
.fad .x{all:unset;cursor:pointer;position:absolute;right:12px;top:10px;z-index:2;width:34px;height:34px;border-radius:50%;background:rgba(0,0,0,.3);display:grid;place-items:center;font-size:15px}
.fad .em{position:absolute;right:22px;bottom:14px;font-size:84px;line-height:1;transform:rotate(-8deg);filter:drop-shadow(0 10px 8px rgba(0,0,0,.4))}
@keyframes fad-in{from{opacity:0}to{opacity:1}}
@keyframes fad-pop{from{opacity:0;transform:scale(.85) rotate(-3deg)}to{opacity:1;transform:none}}
@keyframes fad-pulse{0%,100%{opacity:.6}50%{opacity:1}}
@keyframes fad-blink{50%{filter:brightness(1.25)}}
@media (max-width:520px){.fad h2{font-size:34px}.fad .em{font-size:64px}}
@media (prefers-reduced-motion:reduce){.fad,.fad::before,.fad .flash,.fad-scrim{animation:none}}
`

export default function MissionSainikFlashAd() {
  const [open, setOpen] = useState(() => { try { return sessionStorage.getItem(KEY) !== '1' } catch { return true } })
  const close = () => { setOpen(false); try { sessionStorage.setItem(KEY, '1') } catch { /* private mode */ } }
  useEffect(() => {
    if (!open) return
    const k = e => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [open])
  if (!open) return null
  return (
    <div className="fad-scrim" onClick={e => { if (e.target === e.currentTarget) close() }} data-ti-skip>
      <style>{CSS}</style>
      <div className="fad" role="dialog" aria-modal="true" aria-label={`Advertisement: ${AD.brand}`}>
        <button type="button" className="x" onClick={close} aria-label="Close advertisement">✕</button>
        <div className="in">
          <span className="tag">{AD.tag}</span><span className="flash" aria-hidden="true">{AD.flash}</span>
          <h2>{AD.title}<br />Order with <em>{AD.brand}</em></h2>
          <p>{AD.line}</p>
          <div className="row">
            <button type="button" className="cta" onClick={() => { window.open(AD.href, '_blank', 'noopener,noreferrer'); close() }}>{AD.cta}</button>
            <button type="button" className="later" onClick={close}>Maybe later</button>
          </div>
          <span className="em" aria-hidden="true">🍕</span>
        </div>
      </div>
    </div>)
}
