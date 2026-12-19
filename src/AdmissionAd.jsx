// AdmissionAd.jsx — the admission advertisement shown across the public website.
//
//  • A navy & gold announcement bar at the top of every public page
//    (landing page, online apply, entrance-test registration, admit card, store).
//  • A pop-up with the admission poster and the admission video, with Call,
//    WhatsApp and Apply buttons. On the landing page it opens by itself once
//    per visit; on every page the bar's "Poster & video" button opens it.
//
// Everything is editable from Website Manager → Settings → "Admission
// Advertisement" (rows in website_settings, so no new table is needed).
// Left empty, each setting falls back to the built-in 2027-28 content below,
// and the poster/video files shipped in /public/ads/.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getSettings } from './websiteApi';
import { buildAd } from './lib/admissionAd';
import './AdmissionAd.css';

const SEEN_KEY = 'gnsi_admission_ad_seen';
const HIDE_BAR_KEY = 'gnsi_admission_bar_hidden';

// One settings request per page load, shared by every caller.
let _cfgPromise = null;
function loadCfg() {
  if (!_cfgPromise) _cfgPromise = getSettings().catch(() => ({}));
  return _cfgPromise;
}

const WA_TEXT = encodeURIComponent('Hello Guidance Khangabok, I would like to know about admission for the 2027-28 session.');

function PhoneIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/></svg>;
}
function WaIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.5 3.5A11 11 0 0 0 3.2 17.1L2 22l5-1.2A11 11 0 1 0 20.5 3.5zM12 20a8 8 0 0 1-4.1-1.1l-.3-.2-3 .7.7-2.9-.2-.3A8 8 0 1 1 12 20zm4.4-6c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.7-1.7c-.2-.4-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 5 5 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6.5-.1 1.4-.6 1.6-1.1.2-.5.2-1 .1-1.1l-.5-.3z"/></svg>;
}

function AdPopup({ ad, onClose, startOn }) {
  const [view, setView] = useState(startOn === 'video' && ad.video ? 'video' : 'poster');
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  return (
    <div className="aad-ov" onClick={onClose}>
      <div className="aad-modal" role="dialog" aria-modal="true" aria-labelledby="aad-title" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="aad-x" onClick={onClose} aria-label="Close">×</button>
        <div className="aad-head">
          <span className="aad-pill">Admission Open</span>
          <h2 id="aad-title">{ad.title}</h2>
          <p>{ad.text}</p>
        </div>
        {ad.video && (
          <div className="aad-tabs" role="tablist" aria-label="Poster or video">
            <button type="button" role="tab" aria-selected={view === 'poster'} className={view === 'poster' ? 'on' : ''} onClick={() => setView('poster')}>Poster</button>
            <button type="button" role="tab" aria-selected={view === 'video'} className={view === 'video' ? 'on' : ''} onClick={() => setView('video')}>▶ Watch video</button>
          </div>
        )}
        <div className="aad-media">
          {view === 'video' && ad.video ? (
            ad.video.kind === 'youtube' ? (
              <div className="aad-vid"><iframe src={ad.video.src + (ad.video.src.includes('?') ? '&' : '?') + 'autoplay=1&rel=0'} title="Guidance admission video" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen /></div>
            ) : (
              <div className="aad-vid"><video src={ad.video.src} poster={ad.videoPoster} controls autoPlay playsInline preload="metadata" /></div>
            )
          ) : (
            <a href={ad.image} target="_blank" rel="noopener noreferrer" className="aad-img" title="Open the full poster">
              <img src={ad.imageSmall} srcSet={ad.imageSmall !== ad.image ? `${ad.imageSmall} 720w, ${ad.image} 1080w` : undefined} sizes="(max-width: 600px) 92vw, 520px" alt={ad.title + ' — Guidance Navodaya & Sainik Institute, Khangabok'} width={720} height={720} decoding="async" />
            </a>
          )}
        </div>
        <div className="aad-actions">
          {ad.phones.map((p) => (
            <a key={p.digits} className="aad-btn aad-call" href={'tel:+' + p.digits}><PhoneIcon /> {p.label}</a>
          ))}
          {ad.wa && <a className="aad-btn aad-wa" href={`https://wa.me/${ad.wa}?text=${WA_TEXT}`} target="_blank" rel="noopener noreferrer"><WaIcon /> WhatsApp</a>}
          {ad.apply && <a className="aad-btn aad-apply" href={ad.apply}>Apply online →</a>}
        </div>
        <button type="button" className="aad-later" onClick={onClose}>Not now</button>
      </div>
    </div>
  );
}

/**
 * Admission bar + pop-up.
 * props:
 *   cfg        website_settings map, when the page already has it (landing page);
 *              null while the page is still loading it; left out, it is
 *              fetched once here.
 *   autoPopup  open the pop-up by itself once per visit (landing page only).
 *   onAutoOpen called when the pop-up opens by itself, so the page can hold
 *              back its own pop-ups for this visit.
 */
export default function AdmissionAd({ cfg, autoPopup = false, onAutoOpen }) {
  const [fetched, setFetched] = useState(null);
  useEffect(() => {
    if (cfg !== undefined) return undefined;     // the page passes its own settings
    let alive = true;
    loadCfg().then((c) => { if (alive) setFetched(c || {}); });
    // On a slow network show the built-in content after 3 s; saved settings replace it when they arrive.
    const t = setTimeout(() => { if (alive) setFetched((f) => f || {}); }, 3000);
    return () => { alive = false; clearTimeout(t); };
  }, [cfg]);
  // null = the page is still loading its settings, so nothing shows yet
  const loaded = cfg !== undefined ? cfg : fetched;
  const ad = useMemo(() => (loaded ? buildAd(loaded) : null), [loaded]);
  const [open, setOpen] = useState(null); // null | 'poster' | 'video'
  const close = useCallback(() => setOpen(null), []);
  const [barHidden, setBarHidden] = useState(() => {
    try { return sessionStorage.getItem(HIDE_BAR_KEY) === '1'; } catch { return false; }
  });

  useEffect(() => {
    if (!ad || !ad.on || !ad.popup || !autoPopup) return undefined;
    let seen = false;
    try { seen = sessionStorage.getItem(SEEN_KEY) === '1'; } catch { /* storage blocked */ }
    if (seen) return undefined;
    const tm = setTimeout(() => {
      setOpen('poster');
      try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ }
      onAutoOpen?.();
    }, 3500);
    return () => clearTimeout(tm);
  }, [ad, autoPopup, onAutoOpen]);

  if (!ad || !ad.on) return null;
  const path = typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') : '';
  const onApplyPage = ad.apply.startsWith('/') && path === ad.apply.replace(/\/+$/, '');
  const hideBar = () => { setBarHidden(true); try { sessionStorage.setItem(HIDE_BAR_KEY, '1'); } catch { /* ignore */ } };

  return (
    <>
      {!barHidden && (
        <div className="aad-bar" role="region" aria-label="Admission announcement">
          <div className="aad-bar-in">
            <span className="aad-dot" aria-hidden="true" />
            <button type="button" className="aad-bar-txt" onClick={() => setOpen('poster')}>
              <b>{ad.title}</b><span className="aad-bar-sub"> · {ad.text}</span>
            </button>
            <div className="aad-bar-btns">
              {ad.video && <button type="button" className="aad-b aad-b-vid" onClick={() => setOpen('video')}>▶<span className="aad-hide-sm"> Video</span></button>}
              {ad.phones[0] && <a className="aad-b aad-b-call" href={'tel:+' + ad.phones[0].digits} aria-label={'Call ' + ad.phones[0].label}><PhoneIcon /><span className="aad-hide-sm"> Call</span></a>}
              {ad.wa && <a className="aad-b aad-b-wa" href={`https://wa.me/${ad.wa}?text=${WA_TEXT}`} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp"><WaIcon /><span className="aad-hide-sm"> WhatsApp</span></a>}
              {!onApplyPage && ad.apply && <a className="aad-b aad-b-apply" href={ad.apply}>Apply</a>}
              <button type="button" className="aad-bar-x" onClick={hideBar} aria-label="Hide announcement">×</button>
            </div>
          </div>
        </div>
      )}
      {open && <AdPopup ad={ad} startOn={open} onClose={close} />}
    </>
  );
}
