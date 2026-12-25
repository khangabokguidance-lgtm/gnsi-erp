// ── Admission 2027-28 advertisement pop-up (home page) ─────────────────────
// Replaces the "LIVE NOW – CBT Online Exam" pop-up on the public website.
// The CBT exam itself is untouched: students still reach it from the slim
// CBT banner (when the admin has it on), the menu and the Quick Services tile.
// Shown once per browser session, a moment after the page opens.
// Facts come from the 2027-28 prospectus (single source of truth). Anything
// not yet decided is a yellow placeholder — never guess a date or a fee here.
import { useEffect, useState } from 'react';
import './AdmissionAdPopup.css';

const SEEN_KEY = 'gnsi_admission_ad_2027_28';

// Seat numbers are left out on purpose (owner, Dec 2026: no seat mentions in public items).
const COURSES = [
  { n: 'Foundation', s: 'Class 4', test: 'Personal Test' },
  { n: 'Navodaya', s: 'JNVST', test: 'GCET' },
  { n: 'Sainik School', s: 'AISSEE', test: 'GCET' },
  { n: 'RMS', s: 'Rashtriya Military School', test: 'GCET' },
  { n: 'Combined', s: 'Sainik + Navodaya', test: 'Entrance test' },
];

export default function AdmissionAdPopup({ brochure, suppress = false }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (suppress) return undefined;
    let seen = false;
    try { seen = sessionStorage.getItem(SEEN_KEY) === '1'; } catch { /* storage blocked: show once per page load */ }
    if (seen) return undefined;
    const t = setTimeout(() => setOpen(true), 1200);
    return () => clearTimeout(t);
  }, [suppress]);

  const close = () => { setOpen(false); try { sessionStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } };

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const onKey = (e) => {
      if (e.key === 'Escape') { close(); return; }
      if (e.key !== 'Tab') return;                        // keep Tab inside the dialog
      const box = document.querySelector('.ad27');
      const items = box ? [...box.querySelectorAll('a[href], button:not([disabled])')] : [];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (box && !box.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); try { if (opener && opener.isConnected && opener.focus) opener.focus({ preventScroll: true }); } catch { /* ignore */ } };
  }, [open]);

  if (!open || suppress) return null;

  return (
    <div className="ad27-ov" onClick={close}>
      <div className="ad27" role="dialog" aria-modal="true" aria-label="Admission open 2027-28" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ad27-x" aria-label="Close" onClick={close} autoFocus>×</button>

        <div className="ad27-head">
          <img src="/gnsi-mark.webp" alt="" width="46" height="47" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
          <div>
            <div className="ad27-inst">Guidance Navodaya &amp; Sainik Institute</div>
            <div className="ad27-place">Khangabok · Since 2016</div>
          </div>
        </div>

        <div className="ad27-title">
          <span className="ad27-adm">Admission</span> <span className="ad27-open">Open</span>
        </div>
        <div className="ad27-session">Session 2027-28 · 11th Batch</div>

        <figure className="ad27-photo">
          <img src="/ads/admission-2027-28-group.webp" alt="GNSI students and teachers at the Freshers' Meet" width="1100" height="499" />
          <figcaption>Celebrating 11 Years of Success · 574 selections in Navodaya &amp; Sainik schools</figcaption>
        </figure>

        <ul className="ad27-courses">
          {COURSES.map((c) => (
            <li key={c.n}>
              <b>{c.n}</b>
              <small>{c.s}</small>
              <em>{c.test}</em>
            </li>
          ))}
        </ul>

        <div className="ad27-dates">
          <div><small>Forms till</small><b>30 Dec 2026</b></div>
          <div><small>GCET</small><b>3 Jan 2027</b></div>
          <div><small>Class 4 test</small><b>4 – 8 Jan 2027</b></div>
        </div>

        <p className="ad27-gcet">GCET: Guidance Common Entrance Test, 10 AM at Guidance, Khangabok</p>

        <div className="ad27-offers">
          <div><b>FREE</b><span>admission fee, certificate and memento for <strong>GCET Rank 1 to 5</strong></span></div>
          <div><b>FREE</b><span>admission fee, certificate and memento for the <strong>Foundation Top 3</strong></span></div>
        </div>

        <p className="ad27-note">91 cleared the Sainik entrance · 22 selected in Navodaya, 2026<br />Special incentives for IDP students</p>

        <div className="ad27-cta">
          {brochure && (
            <a className="ad27-go" href={brochure}>
              <span>Prospectus 2027-28 · ₹200</span>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </a>
          )}
          <a className="ad27-apply" href="/exam-registration">Apply online</a>
        </div>

        <div className="ad27-phones">
          <a href="tel:+917630944831">📞 76309 44831</a>
          <a href="tel:+919856269094">📞 98562 69094</a>
        </div>

        <div className="ad27-close-line">Your child's dream. Our guidance.</div>
        <div className="ad27-web">www.guidancekhangabok.in</div>

        <button type="button" className="ad27-later" onClick={close}>Maybe later</button>
      </div>
    </div>
  );
}
