// LandingBrochure.jsx — "Download Brochure" band on the Home tab.
// Shows the cover of the 2027-28 prospectus with a download button.
// The PDF and cover image live in public/brochure/, so they are served
// from the website itself (no outside storage needed).
import './LandingBrochure.css';

export const BROCHURE_PDF = '/brochure/GNSI-Prospectus-2027-28.pdf';
const BROCHURE_COVER = '/brochure/prospectus-2027-28-cover.webp';

export function BrochureBand({ href = BROCHURE_PDF }) {
  return (
    <section className="brx" id="brochure" aria-labelledby="brxTitle">
      <div className="brx-wrap">
        <a className="brx-cover" href={href} target="_blank" rel="noopener noreferrer" aria-label="Open the GNSI Prospectus 2027-28">
          <img src={BROCHURE_COVER} alt="Cover of the GNSI Prospectus 2027-28" width={640} height={906} loading="lazy" />
        </a>
        <div className="brx-text">
          <span className="brx-kicker">Celebrating 11 Years of Success</span>
          <h2 id="brxTitle">Prospectus <em>2027–28</em></h2>
          <p className="brx-lead">
            Courses, results, hostel life, daily routine and admission details for
            Navodaya (JNVST), Sainik School (AISSEE), RMS CET and Foundation, all in one brochure.
          </p>
          <ul className="brx-meta">
            <li>16 pages</li>
            <li>PDF · 14 MB</li>
            <li>11th Batch</li>
          </ul>
          <div className="brx-actions">
            <a className="brx-btn brx-btn-gold" href={href} download="GNSI-Prospectus-2027-28.pdf">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12"/><polyline points="7 10 12 15 17 10"/><path d="M5 21h14"/></svg>
              Download Brochure
            </a>
            <a className="brx-btn brx-btn-line" href={href} target="_blank" rel="noopener noreferrer">
              View Online
            </a>
          </div>
          <p className="brx-call">
            Questions? Call <a href="tel:+917630944831">76309 44831</a> or <a href="tel:+919856269094">98562 69094</a>
          </p>
          <p className="brx-close">Your child's dream. Our guidance.</p>
        </div>
      </div>
    </section>
  );
}
