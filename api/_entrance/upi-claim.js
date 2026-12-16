// POST /api/entrance?action=upi-claim  { applicationNo, dob, utr }
// The applicant paid the application fee by GPay / UPI to the institute's number and reports the transaction ID.
// It is saved as the fee reference; the fee stays Unpaid until staff check it against the GPay history.
import { db, send, only, body, findCandidate, updateTolerant } from './_lib.js'
import { feeFor } from './entranceReg.js'
import { utrOk, utrRef, cleanUtr } from './upiPay.js'

export default async function handler(req, res) {
  if (!only(req, res, 'POST')) return
  try {
    const { applicationNo, dob, utr } = body(req)
    if (!utrOk(utr)) return send(res, 400, { error: 'Enter the UPI transaction ID (UTR) shown in your payment app after paying — usually 12 digits.' })
    const found = await findCandidate(applicationNo, dob)
    if (!found) return send(res, 404, { error: 'No application matches that number and date of birth.' })
    const { candidate: c, exam } = found
    if (feeFor(exam) === 0 || ['Paid', 'Waived'].includes(c.fee_status)) return send(res, 409, { error: 'The fee for this application is already settled.' })
    const ref = utrRef(utr)
    const { data: used } = await db().from('entrance_candidates').select('id').eq('fee_ref', ref).neq('id', c.id).limit(1)
    if (used?.length) return send(res, 409, { error: 'This transaction ID has already been used for another application. Check the number, or contact the office.' })
    const { error } = await updateTolerant('entrance_candidates', { fee_ref: ref }, { id: c.id })
    if (error) throw new Error(error.message)
    return send(res, 200, { ok: true, utr: cleanUtr(utr) })
  } catch (e) {
    console.error('entrance/upi-claim', e)
    return send(res, 500, { error: 'Could not save the payment details. Please try again.' })
  }
}
