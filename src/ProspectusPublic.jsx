// ProspectusPublic.jsx — public page /prospectus: the 2027-28 prospectus is sold for ₹200 (no free download).
// Parents pay by GPay / UPI to the institute's payment number, then send the payment screenshot to the office
// and get the prospectus (PDF on phone, or a printed copy at the office). Every "Prospectus / Brochure" link on
// the website points here.
import { useState } from 'react'
import { UPI_PAY } from './lib/upiPay'
import './LandingBrochure.css'

export const PROSPECTUS_PRICE = 200
export const PROSPECTUS_PAGE = '/prospectus'
const COVER = '/brochure/prospectus-2027-28-cover.webp'

export default function ProspectusPublic() {
  const [copied, setCopied] = useState(false)
  const copy = () => { navigator.clipboard?.writeText(UPI_PAY.number).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000) }).catch(() => {}) }
  return (
    <main className="prx">
      <a className="prx-home" href="/">← www.guidancekhangabok.in</a>
      <section className="brx prx-band" aria-labelledby="prxTitle">
        <div className="brx-wrap">
          <div className="brx-cover prx-cover">
            <img src={COVER} alt="Cover of the GNSI Prospectus 2027-28" width={640} height={906} />
          </div>
          <div className="brx-text">
            <span className="brx-kicker">Celebrating 11 Years of Success</span>
            <h1 id="prxTitle" className="prx-h">Prospectus <em>2027–28</em></h1>
            <p className="prx-price">₹{PROSPECTUS_PRICE}</p>
            <p className="brx-lead">
              Courses, results, hostel life, daily routine and admission details for Navodaya (JNVST),
              Sainik School (AISSEE), RMS CET and Foundation. 16 pages.
            </p>
            <ol className="prx-steps">
              <li>Open {UPI_PAY.apps}.</li>
              <li>
                Send <b>₹{PROSPECTUS_PRICE}</b> to <b className="prx-num">{UPI_PAY.number}</b>{' '}
                <button type="button" className="prx-copy" onClick={copy}>{copied ? 'Copied ✓' : 'Copy number'}</button>
                <br /><small>In the payment note, write the student's name and “Prospectus”.</small>
              </li>
              <li>Send the payment screenshot with the student's name to the office: <a href="tel:+917630944831">76309 44831</a> or <a href="tel:+919856269094">98562 69094</a>.</li>
              <li>After the office checks the payment, you get the prospectus PDF on your phone, or collect a printed copy at the office.</li>
            </ol>
            <p className="brx-call">
              Questions? Call <a href="tel:+917630944831">76309 44831</a> or <a href="tel:+919856269094">98562 69094</a>
            </p>
            <p className="brx-close">Your child's dream. Our guidance.</p>
          </div>
        </div>
      </section>
    </main>
  )
}
