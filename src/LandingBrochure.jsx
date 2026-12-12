// LandingBrochure.jsx — "Prospectus 2027-28" band on the Home tab.
// The prospectus is sold for ₹200 (owner, 11 Dec 2026), so there is no free PDF on the site:
// the band shows the cover and the price, and its buttons open the /prospectus page with the GPay steps.
import './LandingBrochure.css';
import { PROSPECTUS_PAGE, PROSPECTUS_PRICE } from './ProspectusPublic';

export const BROCHURE_PDF = PROSPECTUS_PAGE; // kept name: every brochure link now opens the paid page
const BROCHURE_COVER = '/brochure/prospectus-2027-28-cover.webp';

export function BrochureBand({ href = PROSPECTUS_PAGE }) {
  return (
    <section className="brx" id="brochure" aria-labelledby="brxTitle">
      <div className="brx-wrap">
        <a className="brx-cover" href={href} aria-label="Get the GNSI Prospectus 2027-28">
          <img src={BROCHURE_COVER} alt="Cover of the GNSI Prospectus 2027-28" width={640} height={906} loading="lazy" />
        </a>
        <div className="brx-text">
          <span className="brx-kicker">Celebrating 11 Years of Success</span>
          <h2 id="brxTitle">Prospectus <em>2027–28</em></h2>
          <span className="brx-price">₹{PROSPECTUS_PRICE}</span>
          <p className="brx-lead">
            Courses, results, hostel life, daily routine and admission details for
            Navodaya (JNVST), Sainik School (AISSEE), RMS CET and Foundation, all in one book.
          </p>
          <ul className="brx-meta">
            <li>16 pages</li>
            <li>11th Batch</li>
          </ul>
          <div className="brx-actions">
            <a className="brx-btn brx-btn-gold" href={href}>
              Get Prospectus · ₹{PROSPECTUS_PRICE}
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
